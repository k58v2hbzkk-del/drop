import http from 'node:http'
import { PublicKey } from '@solana/web3.js'
import { getAssociatedTokenAddressSync } from '@solana/spl-token'
import nacl from 'tweetnacl'
import bs58 from 'bs58'
import { asNet, ENV, Net } from './config.js'
import { CgError } from './coingecko.js'
import { dropAddress, dropKeypair, isDropId, newDropId, registryAddress } from './keys.js'
import {
  bearing,
  claimInstructions,
  claimMessage,
  DropMeta,
  DropRecord,
  fundInstructions,
  MAX_SLOTS,
  metres,
  NATIVE,
  shareFor,
  solBuffer,
} from './drops.js'
import { buildTx, conn, dropState, findSgt, forgetState, getDropRecord, listDropRecords, mintInfo, sendSigned } from './chain.js'
import { assetsFor, currencies, priceUsd, safetyOf, searchTokens, usdTo } from './market.js'

const ATTRIBUTION = 'Data by Coingecko API'

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
  res.end(JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)))
}
const readBody = (req: http.IncomingMessage) =>
  new Promise<string>((ok, bad) => {
    let s = ''
    req.on('data', (c) => {
      s += c
      if (s.length > 20_000) bad(new Error('body too large'))
    })
    req.on('end', () => ok(s))
    req.on('error', bad)
  })
const isAddr = (s: unknown): s is string => {
  try {
    return typeof s === 'string' && new PublicKey(s).toBase58() === s
  } catch {
    return false
  }
}
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v))
const validLatLng = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

/** A drop as the app sees it: where it is, what's left, and what it's worth in your money right now. */
async function view(net: Net, d: DropRecord, vs: string, here?: { lat: number; lng: number }) {
  const st = await dropState(net, d)
  const decimals = st.decimals
  const def = assetsFor('mainnet').find((a) => a.mint === d.mint)
  const remainingSlots = Math.max(0, d.slots - st.claims.length)
  const remaining = d.mint === NATIVE ? (st.claims.length >= d.slots ? 0n : BigInt(d.amount) - st.claims.reduce((s, c) => s + BigInt(c.amount), 0n)) : st.tokenAmount
  const share = remainingSlots > 0 ? shareFor(remaining < 0n ? 0n : remaining, remainingSlots) : 0n
  let price = 0
  let rate = 1
  let nowUsd = 0
  let change24h: number | null = null
  try {
    const px = await priceUsd(d.mint)
    rate = await usdTo(vs)
    nowUsd = px.usd
    price = px.usd * rate
    change24h = px.change24h
  } catch {}
  // What the prize was worth when it was hidden, and how much that has moved while people walk to it.
  const priceAtDrop = d.usdAtDrop ? d.usdAtDrop * rate : null
  const changeSinceDrop = d.usdAtDrop && nowUsd > 0 ? (nowUsd / d.usdAtDrop - 1) * 100 : null
  const meta = def ? null : await safetyOf(d.mint).catch(() => null)
  const ui = (x: bigint) => Number(x) / 10 ** decimals
  return {
    id: d.id,
    address: dropAddress(net, d.id).toBase58(),
    creator: d.creator,
    createdAt: d.createdAt,
    note: d.note,
    lat: d.lat,
    lng: d.lng,
    mint: d.mint,
    symbol: def?.symbol ?? meta?.symbol ?? 'TOKEN',
    name: def?.name ?? meta?.name ?? '',
    image: meta?.image ?? null,
    card: def?.card ?? 'onyx',
    decimals,
    sgt: d.sgt,
    slots: d.slots,
    claimed: st.claims.length,
    remainingSlots,
    total: ui(BigInt(d.amount)),
    perClaim: ui(share),
    valueEach: ui(share) * price,
    valueTotal: ui(BigInt(d.amount)) * price,
    vs,
    price,
    change24h,
    priceAtDrop,
    changeSinceDrop,
    valueEachAtDrop: priceAtDrop != null ? ui(share) * priceAtDrop : null,
    claims: st.claims.map((c) => ({ to: c.to, at: c.at, signature: c.signature })),
    status: remainingSlots === 0 ? 'empty' : 'live',
    distance: here ? metres(here, d) : null,
    bearing: here ? bearing(here, d) : null,
    signature: d.signature,
  }
}

const claimLocks = new Set<string>()
const faucetLog = new Map<string, number>()

async function api(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
  const p = url.pathname
  const q = url.searchParams
  const net = asNet(q.get('net'))
  const vs = (q.get('vs') || 'usd').toLowerCase()

  if (p === '/api/health') return send(res, 200, { ok: true, coingecko: Boolean(ENV.CG_KEY), secret: Boolean(ENV.DROP_SECRET) })

  if (p === '/api/currencies') return send(res, 200, { currencies: await currencies(), attribution: ATTRIBUTION })

  // The metal cards on the "make a drop" screen: SOL, USDC and SKR priced in your money, with their safety check.
  if (p === '/api/assets') {
    const rate = await usdTo(vs)
    const assets = await Promise.all(
      assetsFor(net).map(async (a) => {
        const [px, safety] = await Promise.all([priceUsd(a.mint), safetyOf(a.mint).catch(() => null)])
        return { ...a, price: px.usd * rate, priceUsd: px.usd, change24h: px.change24h, safety }
      }),
    )
    return send(res, 200, { net, vs, assets, attribution: ATTRIBUTION })
  }

  // Check any token before dropping it.
  if (p === '/api/check') {
    const mint = q.get('mint') ?? ''
    if (!isAddr(mint)) return send(res, 400, { error: 'Paste a token address' })
    const [safety, px] = await Promise.all([safetyOf(mint), priceUsd(mint).catch(() => ({ usd: 0, change24h: null }))])
    return send(res, 200, { mint, safety, price: px.usd * (await usdTo(vs)), priceUsd: px.usd, change24h: px.change24h, vs, attribution: ATTRIBUTION })
  }

  // Long tail: search any Solana token by name, symbol or address (Coingecko onchain pools). Empty query = trending on Solana.
  if (p === '/api/tokens') {
    const query = (q.get('q') ?? '').trim()
    const rate = await usdTo(vs)
    let hits = isAddr(query) ? [] : await searchTokens(query)
    if (isAddr(query)) {
      const safety = await safetyOf(query).catch(() => null)
      const px = await priceUsd(query).catch(() => ({ usd: 0, change24h: null }))
      if (safety) hits = [{ mint: query, symbol: safety.symbol ?? '?', name: safety.name ?? '', image: safety.image, priceUsd: px.usd, change24h: px.change24h, liquidityUsd: safety.liquidityUsd ?? 0 }]
    }
    return send(res, 200, { vs, tokens: hits.map((t) => ({ ...t, price: t.priceUsd * rate })), trending: !query, attribution: ATTRIBUTION })
  }

  // Wallet balances for the assets you can drop, plus whether this wallet holds a Seeker Genesis Token.
  if (p === '/api/wallet') {
    const owner = q.get('address') ?? ''
    if (!isAddr(owner)) return send(res, 400, { error: 'bad address' })
    const pk = new PublicKey(owner)
    const balances: Record<string, number> = { native: (await conn(net).getBalance(pk)) / 1e9 }
    const extra = (q.get('mints') ?? '').split(',').filter((m) => m && isAddr(m)).slice(0, 3)
    const mints = [...new Set([...assetsFor(net).map((a) => a.mint), ...(net === 'mainnet' ? extra : [])])]
    for (const m of mints) {
      const a = { mint: m }
      if (a.mint === NATIVE) continue
      try {
        const info = await mintInfo(net, a.mint)
        const ata = getAssociatedTokenAddressSync(new PublicKey(a.mint), pk, true, info.program)
        const b = await conn(net).getTokenAccountBalance(ata)
        balances[a.mint] = Number(b.value.uiAmount ?? 0)
      } catch {
        balances[a.mint] = 0
      }
    }
    const sgt = net === 'mainnet' ? await findSgt(owner).catch(() => undefined) : undefined
    return send(res, 200, { net, balances, seeker: Boolean(sgt) })
  }

  if (p === '/api/drops' && req.method === 'GET') {
    const lat = num(q.get('lat'))
    const lng = num(q.get('lng'))
    const here = validLatLng(lat, lng) ? { lat, lng } : undefined
    const records = (await listDropRecords(net)).slice(0, 60)
    const views = await Promise.all(records.map((d) => view(net, d, vs, here).catch(() => null)))
    const list = views.filter(Boolean) as Awaited<ReturnType<typeof view>>[]
    list.sort((a, b) => (a.status === b.status ? (a.distance ?? 0) - (b.distance ?? 0) : a.status === 'live' ? -1 : 1))
    return send(res, 200, { net, vs, drops: list, radius: ENV.CLAIM_RADIUS_M, attribution: ATTRIBUTION })
  }

  const one = p.match(/^\/api\/drops\/([^/]+)$/)
  if (one && req.method === 'GET') {
    if (!isDropId(one[1])) return send(res, 400, { error: 'bad id' })
    const d = await getDropRecord(net, one[1])
    if (!d) return send(res, 404, { error: 'Drop not found' })
    const lat = num(q.get('lat'))
    const lng = num(q.get('lng'))
    return send(res, 200, { drop: await view(net, d, vs, validLatLng(lat, lng) ? { lat, lng } : undefined), radius: ENV.CLAIM_RADIUS_M, attribution: ATTRIBUTION })
  }

  // Step 1 of making a drop: the server builds the transaction, the creator signs and sends it with their wallet.
  if (p === '/api/drops/prepare' && req.method === 'POST') {
    const b = JSON.parse(await readBody(req))
    const n = asNet(b.net)
    if (!isAddr(b.creator)) return send(res, 400, { error: 'Connect your wallet first' })
    const lat = num(b.lat)
    const lng = num(b.lng)
    if (!validLatLng(lat, lng)) return send(res, 400, { error: 'We need your location to place the drop' })
    if (b.mocked) return send(res, 400, { error: 'Turn off fake-location apps to place a drop' })
    const slots = Math.floor(num(b.slots))
    if (!(slots >= 1 && slots <= MAX_SLOTS)) return send(res, 400, { error: `Between 1 and ${MAX_SLOTS} people can claim a drop` })
    const mint = b.mint === NATIVE ? NATIVE : String(b.mint)
    if (mint !== NATIVE && !isAddr(mint)) return send(res, 400, { error: 'Unknown token' })
    if (n === 'devnet' && mint !== NATIVE) return send(res, 400, { error: 'Test mode drops SOL only' })
    if (!/^\d+$/.test(String(b.amount))) return send(res, 400, { error: 'Bad amount' })
    const amount = BigInt(b.amount)
    if (amount < BigInt(slots)) return send(res, 400, { error: 'Amount too small for that many people' })
    // Coingecko gate: only tokens with real liquidity and no mint/freeze tricks can be dropped.
    const safety = await safetyOf(mint)
    if (!safety.ok) return send(res, 400, { error: 'This token failed the safety check', safety })
    const usdAtDrop = (await priceUsd(mint).catch(() => ({ usd: 0 }))).usd || undefined
    const meta: DropMeta = { id: newDropId(), lat, lng, mint, amount: amount.toString(), slots, sgt: n === 'mainnet' && Boolean(b.sgt), note: String(b.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80), usdAtDrop }
    const creator = new PublicKey(b.creator)
    const drop = dropAddress(n, meta.id)
    let tokenProgram: PublicKey | undefined
    let decimals: number | undefined
    if (mint !== NATIVE) ({ program: tokenProgram, decimals } = await mintInfo(n, mint))
    const ixs = fundInstructions({ creator, drop, registry: registryAddress(n), meta, tokenProgram, decimals })
    const { tx } = await buildTx(n, creator, ixs)
    return send(res, 200, {
      id: meta.id,
      address: drop.toBase58(),
      transaction: Buffer.from(tx.serialize()).toString('base64'),
      feesLamports: solBuffer(meta),
      meta,
    })
  }

  // Claiming: you sign a message (no fee), we check where you are, then the drop wallet pays you.
  const cl = p.match(/^\/api\/drops\/([^/]+)\/claim$/)
  if (cl && req.method === 'POST') {
    const id = cl[1]
    if (!isDropId(id)) return send(res, 400, { error: 'bad id' })
    const b = JSON.parse(await readBody(req))
    const n = asNet(b.net)
    const wallet = String(b.wallet ?? '')
    if (!isAddr(wallet)) return send(res, 400, { error: 'Connect your wallet first' })
    const lat = num(b.lat)
    const lng = num(b.lng)
    const ts = Math.floor(num(b.ts))
    if (!validLatLng(lat, lng)) return send(res, 400, { error: 'Location missing' })
    if (Math.abs(Date.now() / 1000 - ts) > 180) return send(res, 400, { error: 'That signature is too old, try again' })
    if (b.mocked) return send(res, 403, { error: 'Fake location detected. Turn off mock-location apps.' })
    const accuracy = num(b.accuracy)
    if (Number.isFinite(accuracy) && accuracy > ENV.MAX_ACCURACY_M) return send(res, 400, { error: `GPS is too rough (±${Math.round(accuracy)} m). Step outside for a better fix.` })
    const message = claimMessage({ net: n, id, wallet, lat, lng, ts })
    let sigOk = false
    try {
      sigOk = nacl.sign.detached.verify(new TextEncoder().encode(message), bs58.decode(String(b.signature)), new PublicKey(wallet).toBytes())
    } catch {}
    if (!sigOk) return send(res, 401, { error: 'Wallet signature did not match' })

    const d = await getDropRecord(n, id)
    if (!d) return send(res, 404, { error: 'Drop not found' })
    const dist = metres({ lat, lng }, d)
    const allowed = ENV.CLAIM_RADIUS_M + Math.min(Number.isFinite(accuracy) ? accuracy : 0, 20)
    if (dist > allowed) return send(res, 403, { error: `You're ${Math.round(dist)} m away. Get within ${ENV.CLAIM_RADIUS_M} m.`, distance: dist })
    if (n === 'mainnet' && wallet === d.creator) return send(res, 403, { error: "You can't claim your own drop" })

    if (claimLocks.has(id)) return send(res, 409, { error: 'Someone is claiming this drop right now. Try again in a moment.' })
    claimLocks.add(id)
    try {
      forgetState(n, id)
      const st = await dropState(n, d, 0)
      const left = d.slots - st.claims.length
      if (left <= 0) return send(res, 410, { error: 'This drop has been fully claimed' })
      if (st.claims.some((c) => c.to === wallet)) return send(res, 409, { error: 'You already claimed this drop' })
      let sgt: string | undefined
      if (d.sgt) {
        sgt = await findSgt(wallet)
        if (!sgt) return send(res, 403, { error: 'This drop is for Seeker owners only (needs a Seeker Genesis Token)' })
        if (st.claims.some((c) => c.sgt === sgt)) return send(res, 409, { error: 'This Seeker already claimed this drop' })
      }
      const claimer = new PublicKey(wallet)
      const dropKp = dropKeypair(n, id)
      const last = left === 1
      let pay: bigint
      let claimerAtaExists = true
      let ataRent: number | undefined
      if (d.mint === NATIVE) {
        const paid = st.claims.reduce((s, c) => s + BigInt(c.amount), 0n)
        pay = shareFor(BigInt(d.amount) - paid, left)
      } else {
        pay = shareFor(st.tokenAmount, left)
        const ata = getAssociatedTokenAddressSync(new PublicKey(d.mint), claimer, true, st.tokenProgram)
        claimerAtaExists = Boolean(await conn(n).getAccountInfo(ata))
        if (!claimerAtaExists) {
          const size = st.tokenProgram?.toBase58() === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' ? 170 : 165
          ataRent = await conn(n).getMinimumBalanceForRentExemption(size)
        }
      }
      const ixs = claimInstructions({ meta: d, drop: dropKp.publicKey, claimer, pay, last, dropLamports: st.lamports, tokenProgram: st.tokenProgram, decimals: st.decimals, claimerAtaExists, ataRent, sgt })
      const signature = await sendSigned(n, ixs, dropKp)
      forgetState(n, id)
      return send(res, 200, { ok: true, signature, amount: (Number(pay) / 10 ** st.decimals).toString(), last })
    } finally {
      claimLocks.delete(id)
    }
  }

  // Test mode only: free devnet SOL so judges can make a drop without money.
  if (p === '/api/faucet' && req.method === 'POST') {
    const b = JSON.parse(await readBody(req))
    if (!isAddr(b.wallet)) return send(res, 400, { error: 'bad address' })
    const last = faucetLog.get(b.wallet) ?? 0
    if (Date.now() - last < 60_000) return send(res, 429, { error: 'One top-up a minute' })
    faucetLog.set(b.wallet, Date.now())
    try {
      const sig = await conn('devnet').requestAirdrop(new PublicKey(b.wallet), 1e9)
      return send(res, 200, { ok: true, signature: sig })
    } catch (e) {
      return send(res, 503, { error: 'The devnet faucet is busy. Try faucet.solana.com', detail: (e as Error).message })
    }
  }

  return send(res, 404, { error: 'not found' })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x')
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST' })
    return res.end()
  }
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url)
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end('<!doctype html><title>Drop</title><body style="font-family:system-ui;padding:40px"><h1>Drop API</h1><p>Server for the Drop Android app. Data by Coingecko API.</p></body>')
  } catch (e) {
    const err = e as Error
    const status = e instanceof CgError ? 502 : 500
    const msg = ENV.CG_KEY ? err.message.split(ENV.CG_KEY).join('***') : err.message
    console.error(req.method, url.pathname, msg)
    send(res, status, { error: msg })
  }
})

if (!ENV.DROP_SECRET) console.warn('DROP_SECRET is not set: making and claiming drops will fail')
server.listen(ENV.PORT, () => console.log(`drop server on :${ENV.PORT}`))

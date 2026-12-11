import { cg } from './coingecko.js'
import { ENV, Net } from './config.js'
import { NATIVE } from './drops.js'
import { mintInfo, MintFacts } from './chain.js'

export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SKR = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

export type AssetDef = { key: string; mint: string; symbol: string; name: string; decimals: number; cgId?: string; card: 'onyx' | 'silver' | 'gold' }

const MAINNET: AssetDef[] = [
  { key: 'sol', mint: NATIVE, symbol: 'SOL', name: 'Solana', decimals: 9, cgId: 'solana', card: 'onyx' },
  { key: 'usdc', mint: USDC, symbol: 'USDC', name: 'US Dollar', decimals: 6, cgId: 'usd-coin', card: 'silver' },
  { key: 'skr', mint: SKR, symbol: 'SKR', name: 'Seeker', decimals: 6, card: 'gold' },
]
// Test mode: free devnet SOL, priced at the real SOL price so the numbers still mean something.
const DEVNET: AssetDef[] = [MAINNET[0]]

export const assetsFor = (net: Net) => (net === 'devnet' ? DEVNET : MAINNET)

/** Coingecko's exchange rates are quoted against BTC; dividing two of them gives any fiat per US dollar. */
export async function usdTo(vs: string): Promise<number> {
  const v = vs.toLowerCase()
  if (v === 'usd') return 1
  const r = await cg<{ rates: Record<string, { value: number }> }>('/exchange_rates', {}, 3600)
  const a = r.rates[v]?.value
  const b = r.rates.usd?.value
  if (!a || !b) throw new Error(`Unsupported currency: ${vs}`)
  return a / b
}

export async function currencies(): Promise<{ code: string; name: string; symbol: string }[]> {
  const r = await cg<{ rates: Record<string, { name: string; unit: string; type: string }> }>('/exchange_rates', {}, 3600)
  return Object.entries(r.rates)
    .filter(([, x]) => x.type === 'fiat')
    .map(([code, x]) => ({ code, name: x.name, symbol: x.unit }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

type Px = { usd: number; change24h: number | null }

/** USD price and 24h change for a mint ('native' = SOL). */
export async function priceUsd(mint: string): Promise<Px> {
  const def = MAINNET.find((a) => a.mint === mint)
  if (def?.cgId) {
    const r = await cg<Record<string, { usd: number; usd_24h_change?: number }>>('/simple/price', { ids: def.cgId, vs_currencies: 'usd', include_24hr_change: true }, 30)
    const p = r[def.cgId]
    return { usd: p?.usd ?? 0, change24h: p?.usd_24h_change ?? null }
  }
  const r = await cg<{ data: { attributes: { token_prices: Record<string, string>; h24_price_change_percentage?: Record<string, string> } } }>(
    `/onchain/simple/networks/solana/token_price/${mint}`,
    { include_24hr_price_change: true },
    30,
  )
  const attrs = r.data.attributes
  const usd = Number(attrs.token_prices[mint] ?? Object.values(attrs.token_prices)[0] ?? 0)
  const ch = attrs.h24_price_change_percentage ? Number(Object.values(attrs.h24_price_change_percentage)[0]) : null
  return { usd, change24h: Number.isFinite(ch as number) ? ch : null }
}

export type SafetyCheck = { label: string; ok: boolean; detail: string }
export type Safety = { ok: boolean; checks: SafetyCheck[]; name?: string; symbol?: string; image?: string; decimals?: number; liquidityUsd?: number }

// Some well-known tokens keep a mint or freeze key by design; everything else must have given both up.
// USDC and USDT are regulated stablecoins. SKR is Seeker's own token, issued by Solana Mobile.
const TRUSTED_AUTHORITY = new Map<string, string>([
  [USDC, 'regulated stablecoin'],
  ['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'regulated stablecoin'],
  [SKR, "Seeker's own token, issued by Solana Mobile"],
])
const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n.toFixed(0)}`)

/** Can this token be dropped? Checked with Coingecko's onchain data before anyone can fund a drop with it. */
// Token-2022 features that could stop a claim or let someone take the tokens back out of a drop.
const RISKY_EXTENSIONS: Record<string, string> = {
  transferHook: 'runs custom code on every transfer',
  transferFeeConfig: 'takes a fee on every transfer',
  permanentDelegate: 'someone can move anyone\'s tokens',
  nonTransferable: "can't be sent",
  defaultAccountState: 'new holders start frozen',
  pausableConfig: 'transfers can be paused',
  confidentialTransferMint: 'balances can be hidden',
}

export async function safetyOf(mint: string): Promise<Safety> {
  if (mint === NATIVE) return { ok: true, checks: [{ label: 'Native SOL', ok: true, detail: "Solana's own coin" }], symbol: 'SOL', name: 'Solana', decimals: 9 }
  const [tok, info, chain] = await Promise.all([
    cg<any>(`/onchain/networks/solana/tokens/${mint}`, {}, 300),
    cg<any>(`/onchain/networks/solana/tokens/${mint}/info`, {}, 900).catch(() => null),
    mintInfo('mainnet', mint).catch(() => null as MintFacts | null),
  ])
  const t = tok?.data?.attributes ?? {}
  const i = info?.data?.attributes ?? {}
  const liq = Number(t.total_reserve_in_usd ?? 0)
  const checks: SafetyCheck[] = []
  checks.push({ label: 'Real liquidity', ok: liq >= ENV.MIN_LIQUIDITY_USD, detail: `${fmtUsd(liq)} in Solana pools (needs ${fmtUsd(ENV.MIN_LIQUIDITY_USD)})` })
  const why = TRUSTED_AUTHORITY.get(mint)
  const trusted = Boolean(why)
  // Coingecko says who holds the mint and freeze keys; the mint account on Solana must agree.
  const none = (v: unknown) => v == null || v === 'no' || v === ''
  const mintAuth = none(i.mint_authority) && chain ? chain.mintAuthority : i.mint_authority
  const freezeAuth = none(i.freeze_authority) && chain ? chain.freezeAuthority : i.freeze_authority
  checks.push({ label: 'No new supply', ok: trusted || none(mintAuth), detail: none(mintAuth) ? 'Nobody can mint more' : trusted ? `Issuer can mint (${why})` : 'Someone can still mint more' })
  checks.push({ label: "Can't be frozen", ok: trusted || none(freezeAuth), detail: none(freezeAuth) ? 'Nobody can freeze it' : trusted ? `Issuer can freeze (${why})` : 'Someone can freeze your tokens' })
  const score = Number(i.gt_score)
  checks.push(
    Number.isFinite(score)
      ? { label: 'Trust score', ok: score >= 40, detail: `GeckoTerminal score ${score.toFixed(0)}/100 (needs 40)` }
      : { label: 'Trust score', ok: trusted, detail: trusted ? `No score yet (${why})` : 'Coingecko has no trust score for it yet' },
  )
  if (!chain) checks.push({ label: 'Real token', ok: false, detail: "Couldn't read this token on Solana" })
  else {
    const risky = chain.extensions.filter((e) => RISKY_EXTENSIONS[e])
    checks.push({ label: 'Plain transfers', ok: risky.length === 0 || trusted, detail: risky.length ? `This token ${RISKY_EXTENSIONS[risky[0]]}` : 'No transfer tricks' })
  }
  return {
    ok: checks.every((c) => c.ok),
    checks,
    name: t.name,
    symbol: t.symbol,
    image: t.image_url && t.image_url !== 'missing.png' ? t.image_url : i.image_url,
    decimals: chain?.decimals ?? (t.decimals != null ? Number(t.decimals) : undefined),
    liquidityUsd: liq,
  }
}

export type TokenHit = { mint: string; symbol: string; name: string; image?: string; priceUsd: number; change24h: number | null; liquidityUsd: number; listed?: boolean }

const WSOL = 'So11111111111111111111111111111111111111112'

/** Pools from Coingecko's onchain data, folded into one row per token (the pool's base token). */
function tokensFromPools(r: any): TokenHit[] {
  const inc = new Map<string, any>()
  for (const x of r?.included ?? []) if (x?.type === 'token') inc.set(x.id, x.attributes ?? {})
  const by = new Map<string, TokenHit>()
  for (const pool of r?.data ?? []) {
    const a = pool?.attributes ?? {}
    const id = pool?.relationships?.base_token?.data?.id as string | undefined
    if (!id || !id.startsWith('solana_')) continue
    const mint = id.slice('solana_'.length)
    if (mint === WSOL) continue
    const t = inc.get(id) ?? {}
    const liq = Number(a.reserve_in_usd ?? 0)
    const ch = Number(a.price_change_percentage?.h24)
    const hit = by.get(mint)
    if (hit) {
      hit.liquidityUsd += liq
      continue
    }
    by.set(mint, {
      mint,
      symbol: String(t.symbol ?? '?').slice(0, 12),
      name: String(t.name ?? '').slice(0, 40),
      image: t.image_url && t.image_url !== 'missing.png' ? t.image_url : undefined,
      priceUsd: Number(a.base_token_price_usd ?? 0),
      change24h: Number.isFinite(ch) ? ch : null,
      liquidityUsd: liq,
    })
  }
  return [...by.values()].sort((x, y) => y.liquidityUsd - x.liquidityUsd)
}

/** Any Solana token by name, symbol or address. With no query: what's trending on Solana right now. */
export async function searchTokens(query: string): Promise<TokenHit[]> {
  const q = query.trim().slice(0, 60)
  const r = q
    ? await cg<any>('/onchain/search/pools', { query: q, network: 'solana', include: 'base_token' }, 120)
    : await cg<any>('/onchain/networks/solana/trending_pools', { include: 'base_token', duration: '24h' }, 300)
  const hits = tokensFromPools(r).slice(0, 30)
  if (!hits.length) return hits
  // A pool's reserve counts both sides, so a fake token paired with real SOL can look rich.
  // Rank by the token's own liquidity across all its Solana pools, the same number the safety check uses.
  try {
    const m = await cg<any>(`/onchain/networks/solana/tokens/multi/${hits.map((h) => h.mint).join(',')}`, {}, 300)
    const own = new Map<string, any>()
    for (const t of m?.data ?? []) if (t?.attributes?.address) own.set(t.attributes.address, t.attributes)
    for (const h of hits) {
      const t = own.get(h.mint)
      if (!t) continue
      const liq = Number(t.total_reserve_in_usd)
      if (Number.isFinite(liq)) h.liquidityUsd = liq
      if (t.coingecko_coin_id) h.listed = true
      if (!h.image && t.image_url && t.image_url !== 'missing.png') h.image = t.image_url
    }
  } catch {
    // Keep the pool numbers if this call fails; the safety check still runs before any drop.
  }
  return hits
    .filter((h) => h.liquidityUsd >= 1000)
    .sort((x, y) => Number(!!y.listed) - Number(!!x.listed) || y.liquidityUsd - x.liquidityUsd)
    .slice(0, 20)
}

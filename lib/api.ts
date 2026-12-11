import Constants from 'expo-constants'

// The app only knows the server's URL. The Coingecko key lives on the server and never ships in the APK.
export const API_URL: string =
  (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'https://drop-api-qpbl.onrender.com'

export type Net = 'devnet' | 'mainnet'

export type SafetyCheck = { label: string; ok: boolean; detail: string }
export type Safety = { ok: boolean; checks: SafetyCheck[]; name?: string; symbol?: string; image?: string; liquidityUsd?: number; decimals?: number }

export type TokenHit = { mint: string; symbol: string; name: string; image?: string; price: number; priceUsd: number; change24h: number | null; liquidityUsd: number }

export type Asset = {
  key: string
  mint: string
  symbol: string
  name: string
  decimals: number
  card: 'onyx' | 'silver' | 'gold'
  price: number
  priceUsd: number
  change24h: number | null
  safety: Safety | null
  image?: string
}

export type Drop = {
  id: string
  address: string
  creator: string
  createdAt: number
  note: string
  lat: number
  lng: number
  mint: string
  symbol: string
  name?: string
  image?: string | null
  card: 'onyx' | 'silver' | 'gold'
  decimals: number
  sgt: boolean
  slots: number
  claimed: number
  remainingSlots: number
  total: number
  perClaim: number
  valueEach: number
  valueTotal: number
  vs: string
  price: number
  change24h: number | null
  priceAtDrop?: number | null
  changeSinceDrop?: number | null
  valueEachAtDrop?: number | null
  claims: { to: string; at: number; signature: string }[]
  status: 'live' | 'empty'
  distance: number | null
  bearing: number | null
  signature: string
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) {
    const err = new Error(body?.error ?? `Server error ${r.status}`) as Error & { body?: any; status?: number }
    err.body = body
    err.status = r.status
    throw err
  }
  return body as T
}

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')

export const api = {
  assets: (net: Net, vs: string) => call<{ assets: Asset[] }>(`/api/assets?${qs({ net, vs })}`),
  drops: (net: Net, vs: string, lat?: number, lng?: number) =>
    call<{ drops: Drop[]; radius: number }>(`/api/drops?${qs({ net, vs, lat, lng })}`),
  drop: (net: Net, id: string, vs: string, lat?: number, lng?: number) =>
    call<{ drop: Drop; radius: number }>(`/api/drops/${id}?${qs({ net, vs, lat, lng })}`),
  wallet: (net: Net, address: string, mints?: string) =>
    call<{ balances: Record<string, number>; seeker: boolean }>(`/api/wallet?${qs({ net, address, mints })}`),
  tokens: (q: string, vs: string) => call<{ tokens: TokenHit[]; trending: boolean }>(`/api/tokens?${qs({ q, vs })}`),
  check: (mint: string, vs: string) =>
    call<{ mint: string; safety: Safety; price: number; priceUsd: number; change24h: number | null }>(`/api/check?${qs({ mint, vs })}`),
  currencies: () => call<{ currencies: { code: string; name: string; symbol: string }[] }>(`/api/currencies`),
  prepare: (body: Record<string, unknown>) =>
    call<{ id: string; address: string; transaction: string; feesLamports: number }>(`/api/drops/prepare`, { method: 'POST', body: JSON.stringify(body) }),
  claim: (id: string, body: Record<string, unknown>) =>
    call<{ ok: true; signature: string; amount: string; last: boolean }>(`/api/drops/${id}/claim`, { method: 'POST', body: JSON.stringify(body) }),
  faucet: (wallet: string) => call<{ ok: true; signature: string }>(`/api/faucet`, { method: 'POST', body: JSON.stringify({ wallet }) }),
}

/** Must match the server's claimMessage() byte for byte. */
export function claimMessage(p: { net: Net; id: string; wallet: string; lat: number; lng: number; ts: number }): string {
  return [
    'Drop: claim a drop',
    `drop: ${p.id}`,
    `wallet: ${p.wallet}`,
    `at: ${p.lat.toFixed(6)},${p.lng.toFixed(6)}`,
    `time: ${p.ts}`,
    `network: ${p.net}`,
  ].join('\n')
}

export function money(v: number, vs: string): string {
  const code = vs.toUpperCase()
  const big = Math.abs(v) >= 100
  // Long-tail tokens can cost a tiny fraction of a cent: keep 3 significant digits instead of showing 0.00.
  const tiny = v !== 0 && Math.abs(v) < 0.01
  try {
    return new Intl.NumberFormat(
      'en',
      tiny
        ? { style: 'currency', currency: code, maximumSignificantDigits: 3 }
        : { style: 'currency', currency: code, maximumFractionDigits: big ? 0 : 2, minimumFractionDigits: big ? 0 : 2 },
    ).format(v)
  } catch {
    return `${tiny ? v.toPrecision(3) : v.toFixed(big ? 0 : 2)} ${code}`
  }
}

export function tokens(v: number, symbol: string): string {
  if (!Number.isFinite(v)) return `0 ${symbol}`
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e8 ? 0 : 2)}M ${symbol}`
  if (v >= 1e4) return `${Math.round(v).toLocaleString('en')} ${symbol}`
  const d = v >= 100 ? 2 : v >= 1 ? 3 : v >= 0.01 ? 4 : 6
  return `${Number(v.toFixed(d))} ${symbol}`
}

export function distanceText(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 1000) return `${Math.round(m)} m`
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

export function explorer(net: Net, sig: string) {
  return `https://solscan.io/tx/${sig}${net === 'devnet' ? '?cluster=devnet' : ''}`
}

/** "+4.2%" / "-1.0%", or '' when unknown. */
export function pct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return ''
  return `${v >= 0 ? '+' : ''}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`
}

/** "$12K" style liquidity. */
export function usdShort(n: number): string {
  if (!Number.isFinite(n)) return '$0'
  return n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n.toFixed(0)}`
}

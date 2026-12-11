import { cg } from './coingecko.js'
import { ENV, Net } from './config.js'
import { NATIVE } from './drops.js'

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
export async function safetyOf(mint: string): Promise<Safety> {
  if (mint === NATIVE) return { ok: true, checks: [{ label: 'Native SOL', ok: true, detail: "Solana's own coin" }], symbol: 'SOL', name: 'Solana', decimals: 9 }
  const [tok, info] = await Promise.all([
    cg<any>(`/onchain/networks/solana/tokens/${mint}`, {}, 300),
    cg<any>(`/onchain/networks/solana/tokens/${mint}/info`, {}, 900).catch(() => null),
  ])
  const t = tok?.data?.attributes ?? {}
  const i = info?.data?.attributes ?? {}
  const liq = Number(t.total_reserve_in_usd ?? 0)
  const checks: SafetyCheck[] = []
  checks.push({ label: 'Real liquidity', ok: liq >= ENV.MIN_LIQUIDITY_USD, detail: `${fmtUsd(liq)} in Solana pools (needs ${fmtUsd(ENV.MIN_LIQUIDITY_USD)})` })
  const why = TRUSTED_AUTHORITY.get(mint)
  const trusted = Boolean(why)
  const mintAuth = i.mint_authority
  const freezeAuth = i.freeze_authority
  const none = (v: unknown) => v == null || v === 'no' || v === ''
  checks.push({ label: 'No new supply', ok: trusted || none(mintAuth), detail: none(mintAuth) ? 'Nobody can mint more' : trusted ? `Issuer can mint (${why})` : 'Someone can still mint more' })
  checks.push({ label: "Can't be frozen", ok: trusted || none(freezeAuth), detail: none(freezeAuth) ? 'Nobody can freeze it' : trusted ? `Issuer can freeze (${why})` : 'Someone can freeze your tokens' })
  const score = Number(i.gt_score)
  if (Number.isFinite(score)) checks.push({ label: 'Trust score', ok: score >= 40, detail: `GeckoTerminal score ${score.toFixed(0)}/100` })
  return {
    ok: checks.every((c) => c.ok),
    checks,
    name: t.name,
    symbol: t.symbol,
    image: t.image_url && t.image_url !== 'missing.png' ? t.image_url : i.image_url,
    decimals: t.decimals != null ? Number(t.decimals) : undefined,
    liquidityUsd: liq,
  }
}

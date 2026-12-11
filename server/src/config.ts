// Every setting comes from environment variables. Values are trimmed because pastes from a phone often add a newline.
const raw = (k: string, d = '') => (process.env[k] ?? d).trim()
const num = (k: string, d: number) => {
  const v = Number(raw(k))
  return Number.isFinite(v) && raw(k) !== '' ? v : d
}

export const ENV = {
  PORT: num('PORT', 3000),
  // Coingecko API key (Analyst / Pro or Demo). It stays on this server and never ships in the APK.
  CG_KEY: raw('COINGECKO_API_KEY'),
  CG_BASE: raw('COINGECKO_API_URL', 'https://pro-api.coingecko.com/api/v3'),
  RPC_MAINNET: raw('SOLANA_RPC_MAINNET', 'https://api.mainnet-beta.solana.com'),
  RPC_DEVNET: raw('SOLANA_RPC_DEVNET', 'https://api.devnet.solana.com'),
  // Secret that every drop wallet is derived from. Losing it loses access to unclaimed drops, so keep it safe.
  DROP_SECRET: raw('DROP_SECRET'),
  // How close (metres) you must stand to a drop to claim it, and the worst GPS accuracy we accept.
  CLAIM_RADIUS_M: num('CLAIM_RADIUS_M', 40),
  MAX_ACCURACY_M: num('MAX_ACCURACY_M', 60),
  // A token can only be dropped if its Solana pools hold at least this much (USD).
  MIN_LIQUIDITY_USD: num('MIN_LIQUIDITY_USD', 50_000),
}

export const isPro = () => /pro-api/.test(ENV.CG_BASE)
export type Net = 'mainnet' | 'devnet'
export const asNet = (v: unknown): Net => (v === 'devnet' ? 'devnet' : 'mainnet')

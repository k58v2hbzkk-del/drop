// The wallet library keeps the connected account in storage as JSON. After the app
// restarts, `account.address` comes back as a plain base58 string, not a PublicKey,
// so calling `.toBase58()` on it throws "undefined is not a function". `publicKey`
// is revived properly, but we accept every shape to be safe.
type AnyKey = string | { toBase58?: () => string; toString?: () => string } | null | undefined

export function addrOf(account: { address?: AnyKey; publicKey?: AnyKey } | null | undefined): string | undefined {
  if (!account) return undefined
  for (const k of [account.publicKey, account.address]) {
    if (!k) continue
    if (typeof k === 'string') return k
    try {
      if (typeof k.toBase58 === 'function') return k.toBase58()
      if (typeof k.toString === 'function') {
        const s = k.toString()
        if (s && s !== '[object Object]') return s
      }
    } catch {}
  }
  return undefined
}

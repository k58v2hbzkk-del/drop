import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import type { Net } from './config.js'

// SPL Memo v2, the memo program every explorer and RPC parser knows.
export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
export function createMemoInstruction(text: string, signers: PublicKey[]): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: signers.map((pubkey) => ({ pubkey, isSigner: true, isWritable: false })),
    data: Buffer.from(text, 'utf8'),
  })
}

export const FEE = 5000 // one signature
export const RENT_MIN = 890_880 // a plain wallet with no data must hold at least this, or exactly zero
export const ATA_BUFFER = 2_100_000 // covers a token account for each claimer (Token-2022 accounts are a bit bigger)
export const MAX_SLOTS = 50
export const NATIVE = 'native'

export type DropMeta = {
  id: string
  lat: number
  lng: number
  mint: string // 'native' for SOL
  amount: string // base units, as a string so big numbers survive JSON
  slots: number
  sgt: boolean // one claim per Seeker (Seeker Genesis Token)
  note: string
  usdAtDrop?: number // price of one token in USD when it was hidden (Coingecko), for "change since hidden"
}

export type DropRecord = DropMeta & { creator: string; createdAt: number; signature: string }

const MEMO_DROP = 'drop:v1:'
const MEMO_CLAIM = 'claim:v1:'
const round = (x: number) => Math.round(x * 1e5) / 1e5 // ~1 m, keeps the memo short

export function encodeDropMemo(m: DropMeta): string {
  return MEMO_DROP + JSON.stringify({ id: m.id, la: round(m.lat), lo: round(m.lng), m: m.mint, a: m.amount, n: m.slots, s: m.sgt ? 1 : 0, t: m.note, ...(m.usdAtDrop ? { p: Number(m.usdAtDrop.toPrecision(6)) } : {}) })
}

export function decodeDropMemo(text: string): DropMeta | null {
  const at = text.indexOf(MEMO_DROP)
  if (at < 0) return null
  try {
    const j = JSON.parse(text.slice(at + MEMO_DROP.length))
    const meta: DropMeta = { id: String(j.id), lat: Number(j.la), lng: Number(j.lo), mint: String(j.m), amount: String(j.a), slots: Number(j.n), sgt: j.s === 1, note: String(j.t ?? '').slice(0, 80) }
    const p = Number(j.p)
    if (Number.isFinite(p) && p > 0) meta.usdAtDrop = p
    if (!Number.isFinite(meta.lat) || !Number.isFinite(meta.lng) || !(meta.slots >= 1 && meta.slots <= MAX_SLOTS) || !/^\d+$/.test(meta.amount)) return null
    return meta
  } catch {
    return null
  }
}

export type ClaimRecord = { id: string; to: string; sgt?: string; amount: string; signature: string; at: number }

export function encodeClaimMemo(c: { id: string; to: string; sgt?: string; amount: string }): string {
  return MEMO_CLAIM + JSON.stringify({ id: c.id, to: c.to, g: c.sgt ?? '', a: c.amount })
}

export function decodeClaimMemo(text: string): Omit<ClaimRecord, 'signature' | 'at'> | null {
  const at = text.indexOf(MEMO_CLAIM)
  if (at < 0) return null
  try {
    const j = JSON.parse(text.slice(at + MEMO_CLAIM.length))
    return { id: String(j.id), to: String(j.to), sgt: j.g ? String(j.g) : undefined, amount: String(j.a ?? '0') }
  } catch {
    return null
  }
}

/** SOL the creator sends along so the drop can pay every claim's network fee (and token accounts for token drops). */
export function solBuffer(meta: Pick<DropMeta, 'mint' | 'slots'>): number {
  return RENT_MIN + meta.slots * FEE + (meta.mint === NATIVE ? 0 : meta.slots * ATA_BUFFER)
}

/** Instructions for the creator's one transaction: fund the drop wallet and record the drop on chain. */
export function fundInstructions(p: {
  creator: PublicKey
  drop: PublicKey
  registry: PublicKey
  meta: DropMeta
  tokenProgram?: PublicKey
  decimals?: number
}): TransactionInstruction[] {
  const { creator, drop, registry, meta } = p
  const lamports = BigInt(solBuffer(meta)) + (meta.mint === NATIVE ? BigInt(meta.amount) : 0n)
  const fund = SystemProgram.transfer({ fromPubkey: creator, toPubkey: drop, lamports })
  // The registry rides along as an extra read-only account, so getSignaturesForAddress(registry) lists every drop.
  fund.keys.push({ pubkey: registry, isSigner: false, isWritable: false })
  const ixs: TransactionInstruction[] = [fund]
  if (meta.mint !== NATIVE) {
    const mint = new PublicKey(meta.mint)
    const program = p.tokenProgram!
    const from = getAssociatedTokenAddressSync(mint, creator, true, program)
    const to = getAssociatedTokenAddressSync(mint, drop, true, program)
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(creator, to, drop, mint, program))
    ixs.push(createTransferCheckedInstruction(from, mint, to, creator, BigInt(meta.amount), p.decimals!, [], program))
  }
  ixs.push(createMemoInstruction(encodeDropMemo(meta), [creator]))
  return ixs
}

/** How much one claim pays: equal shares, and the last claimer also gets any rounding left over. */
export function shareFor(totalRemaining: bigint, slotsRemaining: number): bigint {
  if (slotsRemaining <= 1) return totalRemaining
  return totalRemaining / BigInt(slotsRemaining)
}

/** Instructions for one claim. The drop wallet signs and pays the fee, so the claimer needs no SOL. */
export function claimInstructions(p: {
  meta: DropMeta
  drop: PublicKey
  claimer: PublicKey
  pay: bigint // base units of the dropped asset
  last: boolean
  dropLamports: number
  tokenProgram?: PublicKey
  decimals?: number
  claimerAtaExists?: boolean
  ataRent?: number
  sgt?: string
}): TransactionInstruction[] {
  const { meta, drop, claimer, pay, last } = p
  const ixs: TransactionInstruction[] = []
  if (meta.mint === NATIVE) {
    // Last claim: sweep everything so the drop wallet ends at exactly zero.
    const lamports = last ? BigInt(p.dropLamports - FEE) : pay
    ixs.push(SystemProgram.transfer({ fromPubkey: drop, toPubkey: claimer, lamports }))
  } else {
    const mint = new PublicKey(meta.mint)
    const program = p.tokenProgram!
    const from = getAssociatedTokenAddressSync(mint, drop, true, program)
    const to = getAssociatedTokenAddressSync(mint, claimer, true, program)
    let spent = FEE
    if (!p.claimerAtaExists) {
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(drop, to, claimer, mint, program))
      spent += p.ataRent ?? ATA_BUFFER
    }
    ixs.push(createTransferCheckedInstruction(from, mint, to, drop, pay, p.decimals!, [], program))
    if (last) {
      // Close the drop's token account (its rent goes to the claimer) and sweep the leftover SOL.
      ixs.push(createCloseAccountInstruction(from, claimer, drop, [], program))
      const sweep = p.dropLamports - spent
      if (sweep > 0) ixs.push(SystemProgram.transfer({ fromPubkey: drop, toPubkey: claimer, lamports: BigInt(sweep) }))
    }
  }
  ixs.push(createMemoInstruction(encodeClaimMemo({ id: meta.id, to: claimer.toBase58(), sgt: p.sgt, amount: (meta.mint === NATIVE && last ? BigInt(p.dropLamports - FEE) : pay).toString() }), [drop]))
  return ixs
}

/** The exact text a claimer signs in their wallet. The server rebuilds it from the request and checks the signature. */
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

/** Distance in metres between two points (haversine). */
export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Compass bearing from a to b, in degrees (0 = north). */
export function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat))
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

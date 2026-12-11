import {
  Connection,
  Keypair,
  ParsedTransactionWithMeta,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { ENV, Net } from './config.js'
import { dropAddress, registryAddress } from './keys.js'
import { ClaimRecord, decodeClaimMemo, decodeDropMemo, DropRecord, NATIVE } from './drops.js'

const conns: Partial<Record<Net, Connection>> = {}
export const conn = (net: Net) => (conns[net] ??= new Connection(net === 'devnet' ? ENV.RPC_DEVNET : ENV.RPC_MAINNET, 'confirmed'))

// Seeker Genesis Token: every Seeker phone holds one, all members of this token group.
export const SGT_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'

const MEMO_PROGRAMS = new Set(['MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo'])

function memosOf(tx: ParsedTransactionWithMeta): string[] {
  const out: string[] = []
  for (const ix of tx.transaction.message.instructions) {
    if (MEMO_PROGRAMS.has(ix.programId.toBase58()) && 'parsed' in ix && typeof ix.parsed === 'string') out.push(ix.parsed)
  }
  return out
}

async function parsedTxs(net: Net, sigs: string[]): Promise<(ParsedTransactionWithMeta | null)[]> {
  const out: (ParsedTransactionWithMeta | null)[] = []
  // Small batches keep public RPCs happy.
  for (let i = 0; i < sigs.length; i += 10) {
    const part = await conn(net).getParsedTransactions(sigs.slice(i, i + 10), { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })
    out.push(...part)
  }
  return out
}

/** All drops ever made on this network, read straight from the chain (cached for a few seconds). */
const dropIndex: Record<Net, { at: number; byId: Map<string, DropRecord>; seen: Set<string> }> = {
  mainnet: { at: 0, byId: new Map(), seen: new Set() },
  devnet: { at: 0, byId: new Map(), seen: new Set() },
}

export async function listDropRecords(net: Net, maxAgeMs = 8000): Promise<DropRecord[]> {
  const idx = dropIndex[net]
  if (Date.now() - idx.at > maxAgeMs) {
    idx.at = Date.now()
    const sigs = await conn(net).getSignaturesForAddress(registryAddress(net), { limit: 500 })
    const fresh = sigs.filter((s) => !s.err && !idx.seen.has(s.signature)).map((s) => s.signature)
    const txs = await parsedTxs(net, fresh)
    txs.forEach((tx, i) => {
      idx.seen.add(fresh[i])
      if (!tx || tx.meta?.err) return
      for (const memo of memosOf(tx)) {
        const meta = decodeDropMemo(memo)
        if (!meta) continue
        // Only trust a drop if this transaction really funded the wallet derived from its id.
        const addr = dropAddress(net, meta.id).toBase58()
        const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58())
        const at = keys.indexOf(addr)
        if (at < 0) continue
        const pre = tx.meta?.preBalances[at] ?? 0
        const post = tx.meta?.postBalances[at] ?? 0
        if (post <= pre) continue
        // ...and with at least the amount its memo claims.
        if (meta.mint === NATIVE) {
          if (BigInt(post - pre) < BigInt(meta.amount)) continue
        } else {
          const got = (tx.meta?.postTokenBalances ?? []).find((b) => b.owner === addr && b.mint === meta.mint)
          if (!got || BigInt(got.uiTokenAmount.amount) < BigInt(meta.amount)) continue
        }
        const creator = keys[0]
        idx.byId.set(meta.id, { ...meta, creator, createdAt: tx.blockTime ?? Math.floor(Date.now() / 1000), signature: fresh[i] })
      }
    })
  }
  return [...idx.byId.values()].sort((a, b) => b.createdAt - a.createdAt)
}

export async function getDropRecord(net: Net, id: string): Promise<DropRecord | undefined> {
  const hit = dropIndex[net].byId.get(id)
  if (hit) return hit
  return (await listDropRecords(net, 0)).find((d) => d.id === id)
}

export type DropState = { lamports: number; tokenAmount: bigint; claims: ClaimRecord[]; tokenProgram?: PublicKey; decimals: number }
const stateCache = new Map<string, { at: number; state: DropState }>()

export async function dropState(net: Net, d: DropRecord, maxAgeMs = 6000): Promise<DropState> {
  const key = `${net}:${d.id}`
  const hit = stateCache.get(key)
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.state
  const c = conn(net)
  const addr = dropAddress(net, d.id)
  const [lamports, sigs] = await Promise.all([c.getBalance(addr), c.getSignaturesForAddress(addr, { limit: 200 })])
  const txs = await parsedTxs(net, sigs.filter((s) => !s.err).map((s) => s.signature))
  const claims: ClaimRecord[] = []
  txs.forEach((tx, i) => {
    if (!tx || tx.meta?.err) return
    for (const memo of memosOf(tx)) {
      const c = decodeClaimMemo(memo)
      if (c && c.id === d.id) claims.push({ ...c, signature: sigs[i].signature, at: tx.blockTime ?? 0 })
    }
  })
  let tokenAmount = d.mint === NATIVE ? BigInt(Math.max(0, lamports)) : 0n
  let tokenProgram: PublicKey | undefined
  let decimals = 9
  if (d.mint !== NATIVE) {
    const info = await mintInfo(net, d.mint)
    tokenProgram = info.program
    decimals = info.decimals
    const ata = getAssociatedTokenAddressSync(new PublicKey(d.mint), addr, true, info.program)
    const bal = await c.getTokenAccountBalance(ata).catch(() => null)
    tokenAmount = bal ? BigInt(bal.value.amount) : 0n
  }
  const state = { lamports, tokenAmount, claims, tokenProgram, decimals }
  stateCache.set(key, { at: Date.now(), state })
  return state
}
export const forgetState = (net: Net, id: string) => stateCache.delete(`${net}:${id}`)

export type MintFacts = { program: PublicKey; decimals: number; mintAuthority: string | null; freezeAuthority: string | null; extensions: string[] }
const mintCache = new Map<string, MintFacts>()
export async function mintInfo(net: Net, mint: string): Promise<MintFacts> {
  const key = `${net}:${mint}`
  const hit = mintCache.get(key)
  if (hit) return hit
  const acc = await conn(net).getParsedAccountInfo(new PublicKey(mint))
  if (!acc.value) throw new Error('That token does not exist on this network')
  const program = acc.value.owner
  if (!program.equals(TOKEN_PROGRAM_ID) && !program.equals(TOKEN_2022_PROGRAM_ID)) throw new Error('Not a token mint')
  const data = acc.value.data as any
  const info = data?.parsed?.info ?? {}
  const decimals = Number(info.decimals ?? 0)
  const extensions: string[] = Array.isArray(info.extensions) ? info.extensions.map((e: any) => String(e?.extension ?? '')).filter(Boolean) : []
  const out = { program, decimals, mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null, extensions }
  mintCache.set(key, out)
  return out
}

/** Returns the Seeker Genesis Token mint this wallet holds, if any (mainnet only). */
export async function findSgt(owner: string): Promise<string | undefined> {
  const c = conn('mainnet')
  const res = await c.getParsedTokenAccountsByOwner(new PublicKey(owner), { programId: TOKEN_2022_PROGRAM_ID })
  const candidates = res.value
    .map((a) => (a.account.data as any).parsed?.info)
    .filter((i) => i && i.tokenAmount?.amount === '1' && i.tokenAmount?.decimals === 0)
    .map((i) => String(i.mint))
  for (let i = 0; i < candidates.length; i += 50) {
    const accs = await c.getMultipleParsedAccounts(candidates.slice(i, i + 50).map((m) => new PublicKey(m)))
    for (let j = 0; j < accs.value.length; j++) {
      const exts: any[] = (accs.value[j]?.data as any)?.parsed?.info?.extensions ?? []
      const member = exts.find((e) => e.extension === 'tokenGroupMember')
      if (member?.state?.group === SGT_GROUP) return candidates[i + j]
    }
  }
  return undefined
}

export async function buildTx(net: Net, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn(net).getLatestBlockhash('confirmed')
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToLegacyMessage()
  return { tx: new VersionedTransaction(msg), blockhash, lastValidBlockHeight }
}

export async function sendSigned(net: Net, ixs: TransactionInstruction[], signer: Keypair): Promise<string> {
  const c = conn(net)
  const { tx, blockhash, lastValidBlockHeight } = await buildTx(net, signer.publicKey, ixs)
  tx.sign([signer])
  const sim = await c.simulateTransaction(tx, { sigVerify: false })
  if (sim.value.err) throw new Error(`Simulation failed: ${JSON.stringify(sim.value.err)} ${(sim.value.logs ?? []).slice(-3).join(' | ')}`)
  const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 })
  const res = await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed')
  if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`)
  return sig
}

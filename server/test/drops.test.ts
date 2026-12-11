import test from 'node:test'
import assert from 'node:assert/strict'
import { LiteSVM } from 'litesvm'
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  getMintLen,
  unpackAccount,
} from '@solana/spl-token'
import nacl from 'tweetnacl'
import {
  claimInstructions,
  claimMessage,
  decodeClaimMemo,
  decodeDropMemo,
  DropMeta,
  encodeDropMemo,
  fundInstructions,
  metres,
  NATIVE,
  shareFor,
  bearing,
} from '../src/drops.ts'

process.env.DROP_SECRET = 'test-secret'
const { dropKeypair, registryAddress } = await import('../src/keys.ts')

// LiteSVM ships without the memo program; memos only log text, so tests leave them out.
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
function send(svm: LiteSVM, payer: Keypair, ixsIn: TransactionInstruction[], signers: Keypair[] = [payer]) {
  const ixs = ixsIn.filter((ix) => !ix.programId.toBase58().startsWith('Memo'))
  const msg = new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: svm.latestBlockhash(), instructions: ixs }).compileToLegacyMessage()
  const tx = new VersionedTransaction(msg)
  tx.sign(signers)
  const r = svm.sendTransaction(tx)
  if ('err' in r && typeof (r as any).err === 'function') throw new Error(`tx failed: ${String((r as any).err())} ixs=${ixs.map((i) => i.programId.toBase58().slice(0, 6)).join(",")}\n${(r as any).meta?.().logs?.().join('\n')}`)
  svm.expireBlockhash()
  return r
}

function makeMint(svm: LiteSVM, payer: Keypair, program: PublicKey, decimals: number) {
  const mint = Keypair.generate()
  const len = getMintLen([])
  send(svm, payer, [
    SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: mint.publicKey, lamports: Number(svm.minimumBalanceForRentExemption(BigInt(len))), space: len, programId: program }),
    createInitializeMint2Instruction(mint.publicKey, decimals, payer.publicKey, null, program),
  ], [payer, mint])
  return mint.publicKey
}

function tokenBal(svm: LiteSVM, owner: PublicKey, mint: PublicKey, program: PublicKey): bigint {
  const ata = getAssociatedTokenAddressSync(mint, owner, true, program)
  const acc = svm.getAccount(ata)
  if (!acc) return 0n
  return unpackAccount(ata, { ...acc, data: Buffer.from(acc.data), owner: new PublicKey(acc.owner) } as any, program).amount
}

const baseMeta = (over: Partial<DropMeta> = {}): DropMeta => ({ id: 'AbCdEf123', lat: 6.524379, lng: 3.379206, mint: NATIVE, amount: '30000000', slots: 3, sgt: false, note: 'Happy hunting 🎁', ...over })

test('memo round-trips and rejects junk', () => {
  const m = baseMeta()
  const back = decodeDropMemo(encodeDropMemo(m))!
  assert.equal(back.id, m.id)
  assert.equal(back.amount, m.amount)
  assert.equal(back.slots, 3)
  assert.ok(Math.abs(back.lat - m.lat) < 1e-4)
  assert.equal(decodeDropMemo('drop:v1:{bad'), null)
  assert.equal(decodeDropMemo(encodeDropMemo({ ...m, slots: 999 })), null)
  assert.ok(encodeDropMemo(m).length < 300)
})

test('geometry: distance and bearing', () => {
  const a = { lat: 0, lng: 0 }
  assert.ok(Math.abs(metres(a, { lat: 0.001, lng: 0 }) - 111.2) < 1)
  assert.ok(Math.abs(bearing(a, { lat: 1, lng: 0 })) < 1e-6)
  assert.ok(Math.abs(bearing(a, { lat: 0, lng: 1 }) - 90) < 1e-6)
})

test('shares split evenly and the last claimer gets the rest', () => {
  assert.equal(shareFor(100n, 3), 33n)
  assert.equal(shareFor(67n, 2), 33n)
  assert.equal(shareFor(34n, 1), 34n)
})

test('claim message is signed by the wallet and verifiable', () => {
  const w = Keypair.generate()
  const msg = claimMessage({ net: 'devnet', id: 'AbCdEf123', wallet: w.publicKey.toBase58(), lat: 1.5, lng: 2.25, ts: 1765400000 })
  const sig = nacl.sign.detached(new TextEncoder().encode(msg), w.secretKey)
  assert.ok(nacl.sign.detached.verify(new TextEncoder().encode(msg), sig, w.publicKey.toBytes()))
  assert.match(msg, /at: 1\.500000,2\.250000/)
})

test('drop keys are stable per id and network, registry differs per network', () => {
  assert.equal(dropKeypair('devnet', 'x1').publicKey.toBase58(), dropKeypair('devnet', 'x1').publicKey.toBase58())
  assert.notEqual(dropKeypair('devnet', 'x1').publicKey.toBase58(), dropKeypair('mainnet', 'x1').publicKey.toBase58())
  assert.notEqual(registryAddress('devnet').toBase58(), registryAddress('mainnet').toBase58())
})

test('SOL drop: fund with the registry attached, 3 people claim, wallet ends at zero', () => {
  const svm = new LiteSVM()
  const creator = Keypair.generate()
  svm.airdrop(creator.publicKey, BigInt(2 * LAMPORTS_PER_SOL))
  const meta = baseMeta()
  const drop = dropKeypair('devnet', meta.id)
  send(svm, creator, fundInstructions({ creator: creator.publicKey, drop: drop.publicKey, registry: registryAddress('devnet'), meta }))
  const funded = Number(svm.getBalance(drop.publicKey))
  assert.equal(funded, 30_000_000 + 890_880 + 3 * 5000)

  let paid = 0n
  const claimers = [Keypair.generate(), Keypair.generate(), Keypair.generate()]
  claimers.forEach((c, i) => {
    const left = 3 - i
    const pay = shareFor(BigInt(meta.amount) - paid, left)
    const ixs = claimInstructions({ meta, drop: drop.publicKey, claimer: c.publicKey, pay, last: left === 1, dropLamports: Number(svm.getBalance(drop.publicKey)) })
    send(svm, drop, ixs)
    paid += pay
  })
  assert.equal(svm.getBalance(claimers[0].publicKey), 10_000_000n)
  assert.equal(svm.getBalance(claimers[1].publicKey), 10_000_000n)
  // The last one also gets the rent reserve back
  assert.equal(svm.getBalance(claimers[2].publicKey), 10_000_000n + 890_880n)
  assert.equal(svm.getBalance(drop.publicKey) ?? 0n, 0n)
})

for (const [label, program] of [['classic SPL', TOKEN_PROGRAM_ID], ['Token-2022', TOKEN_2022_PROGRAM_ID]] as const) {
  test(`${label} drop: 2 claims, new token accounts paid by the drop, everything swept`, () => {
    const svm = new LiteSVM()
    const creator = Keypair.generate()
    svm.airdrop(creator.publicKey, BigInt(2 * LAMPORTS_PER_SOL))
    const mint = makeMint(svm, creator, program, 6)
    const creatorAta = getAssociatedTokenAddressSync(mint, creator.publicKey, false, program)
    send(svm, creator, [
      createAssociatedTokenAccountIdempotentInstruction(creator.publicKey, creatorAta, creator.publicKey, mint, program),
      createMintToInstruction(mint, creatorAta, creator.publicKey, 5_000_000n, [], program),
    ])
    const meta = baseMeta({ id: 'Tok' + label.length, mint: mint.toBase58(), amount: '5000000', slots: 2 })
    const drop = dropKeypair('mainnet', meta.id)
    send(svm, creator, fundInstructions({ creator: creator.publicKey, drop: drop.publicKey, registry: registryAddress('mainnet'), meta, tokenProgram: program, decimals: 6 }))
    assert.equal(tokenBal(svm, drop.publicKey, mint, program), 5_000_000n)

    const a = Keypair.generate()
    const b = Keypair.generate()
    const ataRent = Number(svm.minimumBalanceForRentExemption(program.equals(TOKEN_2022_PROGRAM_ID) ? 170n : 165n))
    for (const [c, last] of [[a, false], [b, true]] as const) {
      const remaining = tokenBal(svm, drop.publicKey, mint, program)
      const pay = shareFor(remaining, last ? 1 : 2)
      send(svm, drop, claimInstructions({ meta, drop: drop.publicKey, claimer: c.publicKey, pay, last, dropLamports: Number(svm.getBalance(drop.publicKey)), tokenProgram: program, decimals: 6, claimerAtaExists: false, ataRent }))
    }
    assert.equal(tokenBal(svm, a.publicKey, mint, program), 2_500_000n)
    assert.equal(tokenBal(svm, b.publicKey, mint, program), 2_500_000n)
    assert.equal(svm.getBalance(drop.publicKey) ?? 0n, 0n)
    // The drop's token account was closed
    assert.equal(svm.getAccount(getAssociatedTokenAddressSync(mint, drop.publicKey, true, program)), null)
  })
}

test('claim memo decodes', () => {
  const m = decodeClaimMemo('claim:v1:{"id":"abc","to":"xyz","g":"","a":"5"}')!
  assert.equal(m.to, 'xyz')
  assert.equal(m.sgt, undefined)
})

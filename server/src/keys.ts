import { createHmac, randomBytes } from 'node:crypto'
import { Keypair, PublicKey } from '@solana/web3.js'
import bs58 from 'bs58'
import { ENV, Net } from './config.js'

/**
 * Every drop has its own wallet. Its key is derived from DROP_SECRET and the drop id, so the server keeps no key file
 * and no database: if it restarts, it can still pay out every drop it ever made.
 */
function seed(label: string): Uint8Array {
  if (!ENV.DROP_SECRET) throw new Error('DROP_SECRET is not set')
  return new Uint8Array(createHmac('sha256', ENV.DROP_SECRET).update(label).digest())
}

export const dropKeypair = (net: Net, id: string) => Keypair.fromSeed(seed(`drop:v1:${net}:${id}`))
export const dropAddress = (net: Net, id: string) => dropKeypair(net, id).publicKey

/** A public address that every drop-funding transaction mentions, so drops can be listed straight from the chain. */
export const registryAddress = (net: Net): PublicKey => Keypair.fromSeed(seed(`registry:v1:${net}`)).publicKey

export const newDropId = () => bs58.encode(randomBytes(8))
export const isDropId = (s: unknown): s is string => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{6,16}$/.test(s)

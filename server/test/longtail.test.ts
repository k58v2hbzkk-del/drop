import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeDropMemo, encodeDropMemo, DropMeta } from '../src/drops.js'

const base: DropMeta = { id: 'abc123', lat: 9.08, lng: 7.49, mint: 'native', amount: '1000', slots: 2, sgt: false, note: 'by the gate' }

test('price at drop survives the memo round trip', () => {
  const m = decodeDropMemo(encodeDropMemo({ ...base, usdAtDrop: 187.123456789 }))
  assert.equal(m?.usdAtDrop, 187.123)
})

test('older drops without a price still decode', () => {
  const m = decodeDropMemo(encodeDropMemo(base))
  assert.equal(m?.usdAtDrop, undefined)
  assert.equal(m?.note, 'by the gate')
})

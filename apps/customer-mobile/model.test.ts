import { expect, it } from 'vitest'
import { Buffer } from 'buffer'
import { tlv, cost, dishes, sizes } from './model'
it('encodes all five ZATCA tags with Arabic UTF-8 byte lengths', () => {
  const values = [
    'مخبز',
    '300000000000003',
    '2026-12-17T09:00:00Z',
    '115.00',
    '15.00',
  ] as const
  const bytes = Buffer.from(tlv(...values), 'base64')
  let offset = 0
  values.forEach((v, i) => {
    expect(bytes[offset++]).toBe(i + 1)
    const length = bytes[offset++]
    expect(length).toBe(Buffer.byteLength(v))
    expect(bytes.subarray(offset, offset + length).toString()).toBe(v)
    offset += length
  })
  expect(offset).toBe(bytes.length)
})
it('prices addons per unit in halalas', () => {
  expect(
    cost({
      dish: dishes('0')[0],
      options: [sizes[0].options[1]],
      qty: 3,
      note: '',
    }),
  ).toBe(8700)
})

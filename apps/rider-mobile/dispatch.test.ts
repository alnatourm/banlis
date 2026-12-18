import { expect, it } from 'vitest'
import { deadline, remaining, validProof } from './dispatch'
import { coordinates } from '@banlis/mobile/geo'
it('honors the earlier of the server expiry and 30 seconds', () => {
  expect(deadline(null, 100)).toBe(30100)
  expect(deadline(new Date(5100).toISOString(), 100)).toBe(5100)
  expect(remaining(5100, 5099)).toBe(1)
  expect(remaining(5100, 5200)).toBe(0)
})
it('requires exactly four digits and blocks local photo paths on live submissions', () => {
  expect(validProof('0123', '', false)).toBe(true)
  expect(validProof('123', '', false)).toBe(false)
  expect(validProof('1234', 'file:///sample', false)).toBe(false)
  expect(validProof('1234', 'https://example.org/photo.jpg', false)).toBe(true)
})
it('orders map coordinates latitude first', () => {
  expect(coordinates({ coordinates: [46, 24] })).toBe('24,46')
  expect(coordinates('invalid')).toBeUndefined()
})

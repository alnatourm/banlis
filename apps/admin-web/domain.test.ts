import { it, expect } from 'vitest'
import { demo } from '@banlis/ui/portal'
import { approvable, overdue, refundable, validFees } from './domain'
const d = demo(),
  ticket = d.orders[12]!
it('restricts refunds to paid delivered or cancelled orders', () => {
  expect(refundable(ticket)).toBe(true)
  expect(
    refundable({
      ...ticket,
      status: 'cancelled',
      payment_status: 'partially_refunded',
    }),
  ).toBe(true)
  for (const o of d.orders.slice(0, 12)) expect(refundable(o)).toBe(false)
  expect(refundable({ ...ticket, status: 'refunded' })).toBe(false)
  expect(refundable({ ...ticket, payment_status: 'failed' })).toBe(false)
})
it('flags only active orders past a known ETA', () => {
  const o = d.orders[0]!,
    eta = Date.parse(o.estimated_delivery_at!)
  expect(overdue(o, eta)).toBe(false)
  expect(overdue(o, eta + 1)).toBe(true)
  expect(overdue({ ...o, estimated_delivery_at: null }, eta + 1)).toBe(false)
  expect(overdue(ticket, eta + 1)).toBe(false)
})
it('blocks incomplete, expired or suspended KYC', () => {
  const r = d.rider_profiles[6]!
  expect(approvable(r, '2027-01-01')).toBe(true)
  expect(approvable(r, '2032-01-01')).toBe(false)
  expect(approvable({ ...r, iqama_expiry_date: null }, '2027-01-01')).toBe(
    false,
  )
  expect(approvable({ ...r, kyc_status: 'suspended' }, '2027-01-01')).toBe(
    false,
  )
})
it('guards against invalid zone pricing', () => {
  expect(validFees(0, 2, 1)).toBe(true)
  expect(validFees(-1, 2, 1)).toBe(false)
  expect(validFees(8, 2, 0.9)).toBe(false)
  expect(validFees(8, NaN, 1)).toBe(false)
  expect(validFees(8, 1, 100)).toBe(false)
})
it('covers the three launch cities and all four seed offers', () => {
  expect(d.cities.map((x) => x.name_en)).toEqual(['Riyadh', 'Jeddah', 'Dammam'])
  expect(d.promo_codes.map((x) => x.code)).toEqual([
    'BANLIS15',
    'FREEDEL',
    'AHLAN10',
    'RIYADH20',
  ])
})

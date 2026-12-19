import { describe, expect, it } from 'vitest'
import {
  allowedTransitions, canTransition, cartItemSchema, computeRiderPayoutSar, crSchema, halalasToSar,
  isStagingEnv, localize, normalizeSaudiPhone, orderStatusSchema, phoneSchema, roleSchema, sarToHalalas,
  shortAddressSchema, vatBreakdown, vatNumberSchema,
} from '../src'

describe('order permissions', () => {
  it('follows the fulfilment sequence without skipping steps', () => {
    expect(allowedTransitions('pending_payment', 'admin')).toContain('placed')
    for (const role of ['merchant_owner', 'merchant_staff'] as const) {
      expect(canTransition('placed', 'accepted', role)).toBe(true)
      expect(canTransition('accepted', 'preparing', role)).toBe(true)
      expect(canTransition('preparing', 'ready_for_pickup', role)).toBe(true)
      expect(canTransition('ready_for_pickup', 'picked_up', role)).toBe(false)
    }
    expect(allowedTransitions('ready_for_pickup', 'rider')).toEqual(['picked_up'])
    expect(allowedTransitions('picked_up', 'rider')).toEqual(['arriving'])
    expect(allowedTransitions('arriving', 'rider')).toEqual(['delivered'])
    expect(canTransition('placed', 'delivered', 'admin')).toBe(false)
  })

  it('restricts cancellation, payment confirmation and refunds', () => {
    expect(allowedTransitions('pending_payment', 'customer')).toEqual(['cancelled'])
    expect(allowedTransitions('placed', 'customer')).toEqual(['cancelled'])
    expect(allowedTransitions('accepted', 'customer')).toEqual([])
    expect(canTransition('preparing', 'cancelled', 'merchant_owner')).toBe(true)
    expect(canTransition('preparing', 'refunded', 'admin')).toBe(false)
    for (const state of ['delivered', 'cancelled'] as const)
      expect(canTransition(state, 'refunded', 'admin')).toBe(true)
    for (const role of roleSchema.options) {
      for (const state of orderStatusSchema.options) {
        if (role !== 'admin') expect(canTransition(state, 'refunded', role)).toBe(false)
        expect(canTransition(state, state, role)).toBe(false)
      }
      for (const end of ['delivered', 'cancelled', 'refunded'] as const)
        expect(allowedTransitions(end, role)).toEqual(role === 'admin' && end !== 'refunded' ? ['refunded'] : [])
    }
  })
})

describe('rider payout in SAR', () => {
  it.each([[0, 0, 8], [2, 500, 8], [10, 2000, 8], [20.01, 1000, 16.01], [4, 3010, 9.52], [0, 2010, 8.02]])(
    'pays the greatest of floor, fee share and distance for %s SAR and %i metres', (fee, distance, expected) => {
      expect(computeRiderPayoutSar(fee, distance)).toBe(expected)
    })
})

describe('SAR numeric(10,2)', () => {
  it.each(['0.00', '0.01', '0.29', '123.45', '99999999.99'])('round trips %s', value => {
    expect(halalasToSar(sarToHalalas(value))).toBe(value)
  })
  it('accepts numeric input and pads tenths', () => {
    expect(sarToHalalas(0.29)).toBe(29)
    expect(sarToHalalas('1.5')).toBe(150)
  })
  it.each(['-1', '1.003', '1e2', '100000000', '', 'NaN'])('rejects %s', input => {
    expect(() => sarToHalalas(input)).toThrow(RangeError)
  })
  it('taxes net merchandise and fees, excluding tips', () => {
    expect(vatBreakdown({ subtotal: 10000, discount: 1500, deliveryFee: 1000, serviceFee: 500, tip: 200 }))
      .toEqual({ merchandise: 8500, taxable: 10000, vat: 1500, total: 11700 })
  })
  it('caps discounts at merchandise and rounds half up', () => {
    expect(vatBreakdown({ subtotal: 1, discount: 50, deliveryFee: 10 }).total).toBe(12)
    expect(vatBreakdown({ subtotal: 100, vatBasisPoints: 750 }).vat).toBe(8)
    expect(vatBreakdown({ subtotal: 100, vatBasisPoints: 0 }).vat).toBe(0)
  })
  it('rejects fractional halalas, overflow and invalid rates', () => {
    expect(() => halalasToSar(0.1)).toThrow()
    expect(() => vatBreakdown({ subtotal: 9999999999 })).toThrow()
    expect(() => vatBreakdown({ subtotal: 0, vatBasisPoints: 10001 })).toThrow()
    expect(() => vatBreakdown({ subtotal: 0, tip: -1 })).toThrow()
  })
})

describe('Saudi formats and localization', () => {
  it.each([
    [phoneSchema, '+966512345678', '0512345678'],
    [phoneSchema, '+966112345678', '+966212345678'],
    [shortAddressSchema, 'ABCD1234', 'abcd1234'],
    [crSchema, '0123456789', '123456789'],
    [vatNumberSchema, '312345678901233', '312345678901234'],
  ] as const)('validates %s with %s', (schema, valid, invalid) => {
    expect(schema.safeParse(valid).success).toBe(true)
    expect(schema.safeParse(invalid).success).toBe(false)
    expect(schema.safeParse(valid + '0').success).toBe(false)
  })
  it('normalizes local and prefixed Saudi mobile inputs cleanly', () => {
    expect(normalizeSaudiPhone('500000101')).toBe('+966500000101')
    expect(normalizeSaudiPhone('0500000101')).toBe('+966500000101')
    expect(normalizeSaudiPhone('+966500000101')).toBe('+966500000101')
    expect(normalizeSaudiPhone('966 50-000-0101')).toBe('+966500000101')
  })
  it('enables staging helpers only in demo or non-production environments', () => {
    expect(isStagingEnv('production', true)).toBe(false)
    expect(isStagingEnv(undefined, true)).toBe(false)
    expect(isStagingEnv('staging', true)).toBe(true)
    expect(isStagingEnv('preview', true)).toBe(true)
    expect(isStagingEnv('development', true)).toBe(true)
    expect(isStagingEnv('production', false)).toBe(true)
  })
  it('uses Arabic RTL by default with English parity', () => {
    expect(localize().direction).toBe('rtl')
    expect(localize('en').direction).toBe('ltr')
    expect(Object.keys(localize().strings)).toEqual(Object.keys(localize('en').strings))
  })
  it('bounds cart quantities', () => {
    expect(cartItemSchema.shape.quantity.safeParse(99).success).toBe(true)
    expect(cartItemSchema.shape.quantity.safeParse(100).success).toBe(false)
  })
})

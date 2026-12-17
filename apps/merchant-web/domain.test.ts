import { describe, it, expect } from 'vitest'
import { demo } from '@banlis/ui/portal'
import { scopedBranches, settlement } from '@banlis/api-client'
import { advance, branchMode, allergens, invoiceQR, inQueue } from './domain'
const data = demo(),
  ticket = data.orders[12]!
describe('Merchant', () => {
  it('ends preparation at pickup and removes cancellations', () => {
    expect(advance).toEqual({
      placed: 'accepted',
      accepted: 'preparing',
      preparing: 'ready_for_pickup',
    })
    expect(inQueue({ ...ticket, status: 'ready_for_pickup' })).toBe(true)
    expect(inQueue({ ...ticket, status: 'cancelled' })).toBe(false)
  })
  it('pauses intake when busy and clears busy on close', () => {
    expect(branchMode('busy')).toEqual({
      is_busy: true,
      is_accepting_orders: false,
    })
    expect(branchMode('closed')).toEqual({
      is_busy: false,
      is_accepting_orders: false,
    })
    expect(branchMode('open').is_accepting_orders).toBe(true)
  })
  it('normalizes Arabic and English allergen delimiters', () =>
    expect(allergens('Milk،سمك, Milk,')).toEqual(['Milk', 'سمك']))
  it('uses UTF-8 byte lengths and all five TLV fields', () => {
    const seller = 'البيت النجدي',
      vat = '310123456700003'
    const bytes = Uint8Array.from(atob(invoiceQR(seller, vat, ticket)!), (x) =>
      x.charCodeAt(0),
    )
    let n = 0
    for (const [i, value] of [
      seller,
      vat,
      ticket.zatca_issued_at,
      ticket.total_sar.toFixed(2),
      ticket.vat_amount_sar.toFixed(2),
    ].entries()) {
      expect(bytes[n++]).toBe(i + 1)
      const len = bytes[n++]!
      expect(new TextDecoder().decode(bytes.slice(n, n + len))).toBe(value)
      n += len
    }
    expect(n).toBe(bytes.length)
    expect(invoiceQR(seller, null, ticket)).toBeNull()
    expect(invoiceQR(seller, vat, data.orders[0]!)).toBeNull()
    expect(invoiceQR('ع'.repeat(128), vat, ticket)).toBeNull()
  })
  it('scopes owner and staff access to authorized branches', () => {
    const member = {
      id: 's',
      merchant_id: '0',
      branch_id: '0',
      user_id: 'staff',
      is_active: true,
    }
    expect(scopedBranches(data, 'demo')).toHaveLength(4)
    expect(
      scopedBranches({ ...data, merchant_members: [member] }, 'staff'),
    ).toEqual([data.merchant_branches[0]])
    expect(
      scopedBranches(
        { ...data, merchant_members: [{ ...member, is_active: false }] },
        'staff',
      ),
    ).toEqual([])
    expect(
      scopedBranches(
        { ...data, merchant_members: [{ ...member, branch_id: '1' }] },
        'staff',
      ),
    ).toEqual([])
  })
  it('settles only captured deliveries in halalas', () => {
    expect(
      settlement({
        ...ticket,
        subtotal_sar: 9.99,
        promo_discount_sar: 1.1,
        commission_amount_sar: 0.03,
      }),
    ).toBe(8.86)
    expect(settlement({ ...ticket, status: 'refunded' })).toBe(0)
    expect(settlement({ ...ticket, payment_status: 'pending' })).toBe(0)
  })
})

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { completeDeliveryWithPod, transitionOrderStatus, type BanlisClient, type Enums } from '@banlis/api-client'
import { canTransition, orderStatusSchema, type OrderStatus, type Role } from '@banlis/shared'
import { extract, setup, sql } from './migrations'
import { pricingTests } from './pricing'

const db = new PGlite()
beforeAll(() => setup(db), 30000)
afterAll(() => db.close())

describe('order and delivery lifecycle', () => {
  async function valid(from: OrderStatus, to: OrderStatus) {
    const result = await db.query<{ ok: boolean }>(
      'select public.is_valid_order_transition($1, $2) as ok', [from, to])
    return result.rows[0]?.ok
  }

  it('routes merchant and rider actions through the client and SQL guard', async () => {
    const rpc = vi.fn()
    const client = { rpc } as unknown as BanlisClient
    const route: [OrderStatus, Role][] = [
      ['accepted', 'merchant_owner'], ['preparing', 'merchant_staff'],
      ['ready_for_pickup', 'merchant_staff'], ['picked_up', 'rider'],
      ['arriving', 'rider'], ['delivered', 'rider'],
    ]
    let from: OrderStatus = 'placed'
    for (const [to, role] of route) {
      expect(canTransition(from, to, role)).toBe(true)
      expect(canTransition(from, to, 'customer')).toBe(false)
      expect(await valid(from, to)).toBe(true)
      expect(await valid(to, from)).toBe(false)
      if (to === 'delivered') {
        const proof = { p_delivery_id: 'delivery', p_otp: '1234', p_cod_collected_sar: 115 }
        await completeDeliveryWithPod(client, proof)
        expect(rpc).toHaveBeenLastCalledWith('complete_delivery_with_pod', { ...proof })
      } else {
        await transitionOrderStatus(client, 'order', to)
        expect(rpc).toHaveBeenLastCalledWith('transition_order_status',
          { p_order_id: 'order', p_next_status: to, p_reason: null })
      }
      from = to
    }
  })

  it('accepts en_route on the delivery while the order is picked up or arriving', async () => {
    const status: Enums['delivery_status'] = 'en_route'
    expect(orderStatusSchema.safeParse(status).success).toBe(false)
    const pod = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.complete_delivery_with_pod'))
    const allowed = extract(pod, /IF v_delivery.status NOT IN (\([^)]*\))/)
    const orders = extract(pod, /IF v_order.status NOT IN (\([^)]*\))/)
    expect((await db.query(`select $1 in ${allowed} as delivery, 'arriving' in ${orders} as arrival,
      'picked_up' in ${orders} as pickup, 'placed' in ${orders} as early`, [status])).rows)
      .toEqual([{ delivery: true, arrival: true, pickup: true, early: false }])
  })

  it('guards cancellation, skipped preparation and terminal states', async () => {
    expect(canTransition('placed', 'cancelled', 'customer')).toBe(true)
    expect(await valid('placed', 'cancelled')).toBe(true)
    expect(canTransition('accepted', 'cancelled', 'customer')).toBe(false)
    expect(canTransition('preparing', 'cancelled', 'merchant_owner')).toBe(true)
    expect(await valid('preparing', 'cancelled')).toBe(true)
    expect(await valid('placed', 'picked_up')).toBe(false)
    for (const state of orderStatusSchema.options) {
      expect(await valid('refunded', state)).toBe(false)
      expect(await valid(state, state)).toBe(false)
    }
  })

  it('records the existing admin refund mismatch between role hints and the SQL gate', async () => {
    for (const state of orderStatusSchema.options) {
      const resolved = state === 'cancelled' || state === 'delivered'
      expect(await valid(state, 'refunded')).toBe(resolved)
      expect(canTransition(state, 'refunded', 'admin')).toBe(!resolved && state !== 'refunded')
      expect(canTransition(state, 'refunded', 'customer')).toBe(false)
    }
  })
})

pricingTests(db)

describe('ZATCA Phase 1', () => {
  it.each(['Banlis Market', 'متجر بانليس بالرياض', 'ب'.repeat(128)])('round-trips UTF-8 invoice %#', async seller => {
    const result = await db.query<{ qr: string }>(`select public.build_zatca_phase1_tlv_base64(
      $1, '300000000000003', '2026-01-02 01:02:03+03', 115, 15.005) as qr`, [seller])
    const qr = result.rows[0]!.qr
    const bytes = Buffer.from(qr, 'base64')
    expect(bytes.toString('base64')).toBe(qr)
    const fields = []
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let offset = 0
    for (let tag = 1; tag <= 5; tag++) {
      expect(bytes.readUInt8(offset++)).toBe(tag)
      const size = bytes.readUInt8(offset++)
      fields.push(decoder.decode(bytes.subarray(offset, offset + size)))
      offset += size
    }
    expect(offset).toBe(bytes.length)
    expect(fields).toEqual([seller.slice(0, 127), '300000000000003', '2026-01-01T22:02:03Z', '115.00', '15.01'])
  })

  it('rejects oversized raw tags', async () => {
    await expect(db.query('select public.zatca_tlv_tag(1, $1)', ['ب'.repeat(128)])).rejects.toThrow(/255 bytes/)
  })
})

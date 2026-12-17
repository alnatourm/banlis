import { expect, it } from 'vitest'
import {
  createBanlisClient,
  readPortal,
  transitionOrderStatus,
} from '@banlis/api-client'
import { demo } from '@banlis/ui/portal'
function mockPortal(role: string, is_active = true) {
  const calls: URL[] = [],
    bodies: unknown[] = []
  const rows = demo()
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    calls.push(url)
    if (init?.body) bodies.push(JSON.parse(String(init.body)))
    const table = url.pathname.split('/').pop()!
    if (table === 'profiles') return Response.json({ role, is_active })
    if (table === 'transition_order_status')
      return Response.json(rows.orders[0])
    const data = rows[table as keyof typeof rows] ?? []
    if (table === 'merchants') return Response.json([rows.merchants[0]])
    return Response.json(data)
  }
  const db = createBanlisClient('https://banlis.invalid', 'test', {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { db, calls, bodies }
}
it('rejects wrong role and disabled accounts before requesting marketplace records', async () => {
  for (const mock of [
    mockPortal('merchant_owner'),
    mockPortal('admin', false),
  ]) {
    await expect(readPortal(mock.db, 'demo', true)).rejects.toThrow('role')
    expect(mock.calls).toHaveLength(1)
  }
})
it('filters merchant requests and omits sensitive order columns', async () => {
  const { db, calls } = mockPortal('merchant_owner')
  const result = await readPortal(db, 'demo', false)
  expect(result.merchant_branches).toHaveLength(1)
  const orders = calls.find((u) => u.pathname.endsWith('/orders'))!
  expect(orders.searchParams.get('branch_id')).toBe('in.(0)')
  expect(orders.searchParams.get('select')).not.toMatch(
    /delivery_address|customer_id/,
  )
  expect(calls.some((u) => u.pathname.endsWith('/rider_profiles'))).toBe(false)
})
it('loads fleet and campaigns for an active admin', async () => {
  const { db } = mockPortal('admin')
  const result = await readPortal(db, 'demo', true)
  expect(result.rider_profiles).toHaveLength(9)
  expect(result.promo_codes).toHaveLength(4)
})
it('passes the order and dispute reason to the transition RPC', async () => {
  const { db, bodies, calls } = mockPortal('admin')
  await transitionOrderStatus(db, 'order', 'refunded', 'missing item')
  expect(calls[0]?.pathname).toBe('/rest/v1/rpc/transition_order_status')
  expect(bodies).toEqual([
    {
      p_order_id: 'order',
      p_next_status: 'refunded',
      p_reason: 'missing item',
    },
  ])
})

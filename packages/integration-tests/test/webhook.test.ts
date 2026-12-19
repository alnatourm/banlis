import { createHmac, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }))
vi.mock('../../../supabase/functions/_shared/supabase.ts', () => ({ createServiceClient: () => client }))

const secret = randomUUID()
type Handler = (request: Request) => Promise<Response>
let handle: Handler
beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: (name: string) => name === 'PAYMENT_WEBHOOK_SECRET' ? secret : undefined },
    serve: (handler: Handler) => { handle = handler },
  })
  // Load the Deno entry point at runtime with its service client mocked.
  const entry = '../../../supabase/functions/payment-webhook/index.ts'
  await import(new URL(entry, import.meta.url).href)
})
afterAll(() => vi.unstubAllGlobals())

function refund() {
  const body = JSON.stringify({ id: 'test-payment', type: 'refunded', amount: 1000, refunded: 1000 })
  return handle(new Request('https://example.test/payment-webhook', {
    method: 'POST', body,
    headers: { 'x-moyasar-signature': createHmac('sha256', secret).update(body).digest('hex') },
  }))
}

it.each(['placed', 'accepted', 'preparing', 'ready_for_pickup', 'picked_up', 'arriving'])(
  'retries a failed refund from %s without cancelling twice', async status => {
    const order = { id: 'order', status, payment_status: 'captured' }
    const payment = { id: 'payment', order_id: order.id, status: 'captured', amount_sar: 10, gateway_response: {} }
    client.from.mockImplementation((table: string) => {
      const row = table === 'orders' ? order : payment
      return {
        select() { return this },
        eq() { return this },
        maybeSingle: () => ({ data: row }),
        update: (values: object) => ({ eq: () => { Object.assign(row, values); return {} } }),
      }
    })
    const calls: string[] = []
    client.rpc.mockImplementation((name: string, args: { p_next_status: string }) => {
      expect(name).toBe('transition_order_status')
      calls.push(args.p_next_status)
      if (calls.length === 2) return { error: { message: 'retry' } }
      order.status = args.p_next_status
      return { data: order }
    })
    expect((await refund()).status).toBe(409)
    expect(payment.gateway_response).toEqual({})
    expect(payment.status).toBe('captured')
    expect(order.status).toBe('cancelled')
    expect(await (await refund()).json()).toMatchObject({ idempotent: false, order_status: 'refunded' })
    expect(await (await refund()).json()).toMatchObject({ idempotent: true })
    expect(calls).toEqual(['cancelled', 'refunded', 'refunded'])
  })

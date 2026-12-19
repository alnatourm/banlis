import { describe, expect, it } from 'vitest'
import {
  buildNotificationDedupeKey,
  canSendOnChannel,
  containsRawCardData,
  createBanlisClient,
  dispatchRider,
  EdgeFunctionError,
  formatBilingualNotificationPreview,
  invokePaymentWebhook,
  isLaunchCitySlug,
  LAUNCH_CITIES,
  LAUNCH_ZONE_CODES,
  sendNotification,
} from './index'

function createMockEdgeClient(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: Array<{
    url: URL
    headers: Headers
    body: unknown
  }> = []

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const body =
      typeof init?.body === 'string' && init.body.length > 0
        ? JSON.parse(init.body)
        : undefined
    calls.push({ url, headers, body })
    return handler(url, init)
  }

  const db = createBanlisClient('https://banlis.invalid', 'public-anon-test', {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return { db, calls }
}

describe('Edge API clients — dispatch-rider', () => {
  it('supports Riyadh, Jeddah, and Dammam launch cities and zones', () => {
    expect(LAUNCH_CITIES).toEqual(['riyadh', 'jeddah', 'dammam'])
    expect(LAUNCH_ZONE_CODES.riyadh).toContain('RUH-CENTRAL')
    expect(LAUNCH_ZONE_CODES.jeddah).toContain('JED-CENTRAL')
    expect(LAUNCH_ZONE_CODES.dammam).toContain('DMM-CENTRAL')
    expect(isLaunchCitySlug('riyadh')).toBe(true)
    expect(isLaunchCitySlug('abha')).toBe(false)
  })

  it('invokes dispatch-rider and returns offered assignment metadata', async () => {
    const { db, calls } = createMockEdgeClient(() =>
      Response.json({
        ok: true,
        outcome: 'offered',
        order_id: 'ord-1',
        delivery_id: 'del-1',
        rider_id: 'rid-1',
        city_slug: 'riyadh',
        zone_code: 'RUH-CENTRAL',
        distance_meters: 2450,
        pickup_approach_meters: 620,
        rider_payout_sar: 9.6,
        offer_expires_at: '2026-12-17T18:30:00Z',
        attempt_count: 1,
        candidates_evaluated: 3,
      }),
    )

    const result = await dispatchRider(db, {
      order_id: 'ord-1',
      city_slug: 'riyadh',
      zone_code: 'RUH-CENTRAL',
      offer_ttl_seconds: 45,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url.pathname).toBe('/functions/v1/dispatch-rider')
    expect(calls[0]?.body).toEqual({
      order_id: 'ord-1',
      city_slug: 'riyadh',
      zone_code: 'RUH-CENTRAL',
      offer_ttl_seconds: 45,
    })
    expect(result.outcome).toBe('offered')
    expect(result.rider_payout_sar).toBe(9.6)
  })

  it('handles escalation responses and rejects invalid city or empty order_id', async () => {
    const { db, calls } = createMockEdgeClient(() =>
      Response.json({
        ok: true,
        outcome: 'escalated',
        order_id: 'ord-2',
        city_slug: 'dammam',
        zone_code: 'DMM-CENTRAL',
        distance_meters: 4100,
        rider_payout_sar: 11.15,
        attempt_count: 3,
        candidates_evaluated: 0,
        escalation_reason: 'Max automated dispatch attempts (3) exhausted in dammam',
        requires_manual_dispatch: true,
      }),
    )

    const escalated = await dispatchRider(db, {
      order_id: 'ord-2',
      city_slug: 'dammam',
      action: 'escalate',
    })
    expect(escalated.outcome).toBe('escalated')
    expect(escalated.requires_manual_dispatch).toBe(true)

    await expect(dispatchRider(db, { order_id: '  ' })).rejects.toMatchObject({
      name: 'EdgeFunctionError',
      code: 'VALIDATION_ERROR',
      functionName: 'dispatch-rider',
    })
    await expect(
      dispatchRider(db, {
        order_id: 'ord-3',
        city_slug: 'tabuk' as 'riyadh',
      }),
    ).rejects.toMatchObject({
      name: 'EdgeFunctionError',
      code: 'UNSUPPORTED_LAUNCH_CITY',
    })
    expect(calls).toHaveLength(1)
  })

  it('surfaces structured Edge Function HTTP errors as EdgeFunctionError', async () => {
    const { db } = createMockEdgeClient(() =>
      Response.json(
        {
          ok: false,
          error: {
            code: 'ORDER_NOT_DISPATCHABLE',
            message: 'Order is still pending payment',
          },
        },
        { status: 409 },
      ),
    )

    await expect(
      dispatchRider(db, { order_id: 'ord-pending', city_slug: 'jeddah' }),
    ).rejects.toEqual(
      expect.objectContaining({
        name: 'EdgeFunctionError',
        functionName: 'dispatch-rider',
        code: 'ORDER_NOT_DISPATCHABLE',
        status: 409,
      }),
    )
  })
})

describe('Edge API clients — send-notification', () => {
  it('enforces channel consent rules for transactional and marketing messages', () => {
    expect(canSendOnChannel('transactional', 'push')).toBe(true)
    expect(canSendOnChannel('transactional', 'sms', { sms: false })).toBe(false)
    expect(canSendOnChannel('transactional', 'whatsapp')).toBe(false)
    expect(
      canSendOnChannel('transactional', 'whatsapp', { whatsapp: true }),
    ).toBe(true)
    expect(canSendOnChannel('marketing', 'push')).toBe(false)
    expect(canSendOnChannel('marketing', 'push', { push: true })).toBe(true)
  })

  it('formats Arabic default and English parity previews without leaking phone PII', () => {
    const ar = formatBilingualNotificationPreview('order_refunded', 'ar', {
      orderNumber: 'BNL-20261217-100001 +966512345678',
      amountSar: 42.5,
    })
    const en = formatBilingualNotificationPreview('order_refunded', 'en', {
      orderNumber: 'BNL-20261217-100001',
      amountSar: 42.5,
    })

    expect(ar.title).toBe('تم معالجة الاسترداد')
    expect(ar.body).toContain('42.50 ر.س')
    expect(ar.body).not.toContain('512345678')
    expect(en.title).toBe('Refund processed')
    expect(en.body).toContain('42.50 SAR')
  })

  it('builds deterministic deduplication keys', () => {
    expect(
      buildNotificationDedupeKey({
        recipient_id: 'user-1',
        event_type: 'order_placed',
        order_id: 'ord-1',
        channel: 'push',
      }),
    ).toBe('banlis:notif:user-1:order_placed:ord-1:push')

    expect(
      buildNotificationDedupeKey({
        recipient_id: 'user-1',
        event_type: 'order_placed',
        idempotency_key: 'custom-key-42',
      }),
    ).toBe('custom-key-42')
  })

  it('blocks OTP or raw PII variables before calling send-notification', async () => {
    const { db, calls } = createMockEdgeClient(() => Response.json({ ok: true }))

    await expect(
      sendNotification(db, {
        recipient_id: 'user-1',
        event_type: 'order_arriving',
        channels: ['push'],
        variables: { delivery_otp_code: '4821' },
      }),
    ).rejects.toBeInstanceOf(EdgeFunctionError)

    await expect(
      sendNotification(db, {
        recipient_id: 'user-1',
        event_type: 'order_arriving',
        channels: [],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    expect(calls).toHaveLength(0)
  })

  it('invokes send-notification and returns deduplication & retry metadata', async () => {
    const { db, calls } = createMockEdgeClient(() =>
      Response.json({
        ok: true,
        deduplicated: false,
        dedupe_key: 'banlis:notif:user-1:order_accepted:ord-1',
        locale: 'ar',
        recipient_id: 'user-1',
        title: 'تم قبول طلبك',
        body: 'قبل المتجر طلبك رقم BNL-100001 وسيبدأ التحضير قريبًا.',
        channels: [
          {
            channel: 'push',
            status: 'sent',
            provider: 'expo',
            attempt: 1,
            max_attempts: 3,
            retryable: false,
            next_retry_at: null,
            dedupe_key: 'banlis:notif:user-1:order_accepted:ord-1:push',
          },
          {
            channel: 'whatsapp',
            status: 'skipped_no_consent',
            provider: 'whatsapp',
            attempt: 1,
            max_attempts: 3,
            retryable: false,
            next_retry_at: null,
            dedupe_key: 'banlis:notif:user-1:order_accepted:ord-1:whatsapp',
          },
        ],
      }),
    )

    const res = await sendNotification(db, {
      recipient_id: 'user-1',
      event_type: 'order_accepted',
      channels: ['push', 'whatsapp'],
      order_id: 'ord-1',
      order_number: 'BNL-100001',
      consent: { push: true, whatsapp: false },
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url.pathname).toBe('/functions/v1/send-notification')
    expect(res.locale).toBe('ar')
    expect(res.channels[1]?.status).toBe('skipped_no_consent')
  })
})

describe('Edge API clients — payment-webhook', () => {
  it('detects raw card PAN/CVV payloads and allows masked last4 metadata', () => {
    expect(
      containsRawCardData({
        data: { source: { number: '4111222233334444' } },
      }),
    ).toBe(true)
    expect(containsRawCardData({ card: { cvv: '123' } })).toBe(true)
    expect(
      containsRawCardData({
        data: {
          source: { type: 'creditcard', company: 'mada', number: '411111******1111', last4: '1111' },
        },
      }),
    ).toBe(false)
  })

  it('rejects raw card payloads client-side before sending', async () => {
    const { db, calls } = createMockEdgeClient(() => Response.json({ ok: true }))

    await expect(
      invokePaymentWebhook(db, {
        provider: 'moyasar',
        data: { source: { pan: '4111111111111111' } },
      }),
    ).rejects.toMatchObject({
      name: 'EdgeFunctionError',
      code: 'PCI_RAW_CARD_DATA_REJECTED',
    })

    expect(calls).toHaveLength(0)
  })

  it('forwards provider, HMAC signature, and idempotency headers to payment-webhook', async () => {
    const { db, calls } = createMockEdgeClient(() =>
      Response.json({
        ok: true,
        idempotent: false,
        order_id: 'ord-1',
        payment_id: 'pay-1',
        provider: 'hyperpay',
        payment_status: 'partially_refunded',
        order_status: 'delivered',
        refunded_amount_sar: 25,
        idempotency_key: 'hp-rf-001',
      }),
    )

    const result = await invokePaymentWebhook(
      db,
      {
        payload: {
          id: 'hp-tx-99',
          paymentType: 'RF',
          amount: '100.00',
          refundedAmount: '25.00',
          currency: 'SAR',
          result: { code: '000.100.110' },
          customParameters: { order_id: 'ord-1' },
        },
      },
      {
        provider: 'hyperpay',
        signature: 'sha256=deadbeef',
        idempotencyKey: 'hp-rf-001',
      },
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url.pathname).toBe('/functions/v1/payment-webhook')
    expect(calls[0]?.headers.get('x-payment-provider')).toBe('hyperpay')
    expect(calls[0]?.headers.get('x-webhook-signature')).toBe('sha256=deadbeef')
    expect(calls[0]?.headers.get('idempotency-key')).toBe('hp-rf-001')
    expect(result.payment_status).toBe('partially_refunded')
    expect(result.refunded_amount_sar).toBe(25)
  })
})

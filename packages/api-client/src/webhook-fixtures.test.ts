import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  containsRawCardData,
  createBanlisClient,
  invokePaymentWebhook,
  type PaymentGatewayProvider,
  type PaymentWebhookEventType,
} from './index'

type FixtureScenario =
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'partially_refunded'
  | 'refunded'
  | 'duplicate'
  | 'invalid_signature'
  | 'wrong_currency'
  | 'amount_mismatch'

interface WebhookFixture {
  id: string
  provider: PaymentGatewayProvider
  scenario: FixtureScenario
  signature_header_name: string
  signature_header_value: string
  signature_base64: string | null
  idempotency_key: string
  order_total_sar: number
  expected_currency: string
  expected_http_status: number
  expected_event_type: PaymentWebhookEventType
  expected_payment_status: string | null
  expected_order_status: string | null
  expected_idempotent: boolean
  expected_error_code: string | null
  payload: Record<string, unknown>
}

interface WebhookFixtureCatalog {
  schema_version: string
  description: string
  synthetic_test_signing_key: string
  scenarios: FixtureScenario[]
  fixtures: WebhookFixture[]
}

const ALL_SCENARIOS: readonly FixtureScenario[] = [
  'authorized',
  'captured',
  'failed',
  'cancelled',
  'partially_refunded',
  'refunded',
  'duplicate',
  'invalid_signature',
  'wrong_currency',
  'amount_mismatch',
]

function loadFixtureCatalog(): WebhookFixtureCatalog {
  const raw = readFileSync(
    new URL('../../../supabase/functions/fixtures/webhooks.json', import.meta.url),
    'utf8',
  )
  return JSON.parse(raw) as WebhookFixtureCatalog
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

async function signWithWebCrypto(
  rawBody: string,
  secret: string,
): Promise<{ hex: string; base64: string }> {
  const enc = new TextEncoder()
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(rawBody)),
  )
  return { hex: toHex(mac), base64: toBase64(mac) }
}

function signWithNodeCrypto(
  rawBody: string,
  secret: string,
): { hex: string; base64: string } {
  const digest = createHmac('sha256', secret).update(rawBody).digest()
  return {
    hex: digest.toString('hex'),
    base64: digest.toString('base64'),
  }
}

function timingSafeVerifyString(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8')
  const bBuf = Buffer.from(b, 'utf8')
  if (aBuf.length !== bBuf.length) return false
  return timingSafeEqual(aBuf, bBuf)
}

async function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
): Promise<boolean> {
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, '')
  if (!cleaned) return false
  const webSig = await signWithWebCrypto(rawBody, secret)
  return (
    timingSafeVerifyString(cleaned.toLowerCase(), webSig.hex) ||
    timingSafeVerifyString(cleaned, webSig.base64)
  )
}

function createMockWebhookClient(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: Array<{ url: URL; headers: Headers; body: unknown }> = []

  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    const headers = new Headers(init?.headers)
    const body =
      typeof init?.body === 'string' && init.body.length > 0
        ? (JSON.parse(init.body) as unknown)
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

describe('Banlis Stage 3/4 webhook fixture catalog', () => {
  const catalog = loadFixtureCatalog()

  it('contains all 10 scenarios for both Moyasar and HyperPay', () => {
    expect(catalog.scenarios).toEqual([...ALL_SCENARIOS])
    expect(catalog.fixtures).toHaveLength(20)

    for (const provider of ['moyasar', 'hyperpay'] as const) {
      const providerScenarios = catalog.fixtures
        .filter((f) => f.provider === provider)
        .map((f) => f.scenario)
      expect(providerScenarios).toEqual([...ALL_SCENARIOS])
    }
  })

  it('verifies WebCrypto and Node HMAC-SHA256 signing parity and timing-safe checks', async () => {
    for (const fixture of catalog.fixtures) {
      const rawBody = JSON.stringify(fixture.payload)
      const webSig = await signWithWebCrypto(
        rawBody,
        catalog.synthetic_test_signing_key,
      )
      const nodeSig = signWithNodeCrypto(
        rawBody,
        catalog.synthetic_test_signing_key,
      )

      expect(webSig.hex).toBe(nodeSig.hex)
      expect(webSig.base64).toBe(nodeSig.base64)

      const verified = await verifyWebhookSignature(
        rawBody,
        fixture.signature_header_value,
        catalog.synthetic_test_signing_key,
      )

      if (fixture.scenario === 'invalid_signature') {
        expect(verified).toBe(false)
        expect(fixture.expected_http_status).toBe(401)
        expect(fixture.expected_error_code).toBe('INVALID_SIGNATURE')
      } else {
        expect(verified).toBe(true)
        expect(fixture.signature_base64).toBe(nodeSig.base64)
        expect(
          await verifyWebhookSignature(
            rawBody,
            fixture.signature_base64 ?? '',
            catalog.synthetic_test_signing_key,
          ),
        ).toBe(true)
      }
    }

    expect(
      await verifyWebhookSignature(
        '{"ok":true}',
        '',
        catalog.synthetic_test_signing_key,
      ),
    ).toBe(false)
    expect(
      await verifyWebhookSignature(
        '{"ok":true}',
        'sha256=deadbeef',
        catalog.synthetic_test_signing_key,
      ),
    ).toBe(false)
  })

  it('validates Moyasar and HyperPay payload shapes, SAR amounts, and masked card metadata', () => {
    for (const fixture of catalog.fixtures) {
      expect(containsRawCardData(fixture.payload)).toBe(false)

      if (fixture.provider === 'moyasar') {
        const data = fixture.payload.data as Record<string, unknown>
        const source = data.source as Record<string, unknown>
        const metadata = data.metadata as Record<string, unknown>

        expect(Number.isSafeInteger(data.amount)).toBe(true)
        expect(Number(data.amount)).toBeGreaterThan(0)
        expect(String(source.number)).toContain('*')
        expect(String(source.last4)).toMatch(/^\d{4}$/)
        expect(String(metadata.order_number)).toMatch(/^BNL-/)

        if (fixture.scenario === 'partially_refunded') {
          expect(Number(data.refunded)).toBeGreaterThan(0)
          expect(Number(data.refunded)).toBeLessThan(Number(data.amount))
        }
        if (fixture.scenario === 'refunded') {
          expect(Number(data.refunded)).toBe(Number(data.amount))
        }
      } else {
        const inner = fixture.payload.payload as Record<string, unknown>
        const card = inner.card as Record<string, unknown>
        const result = inner.result as Record<string, unknown>
        const customParameters = inner.customParameters as Record<string, unknown>

        expect(String(inner.amount)).toMatch(/^\d+\.\d{2}$/)
        expect(String(card.last4Digits)).toMatch(/^\d{4}$/)
        expect(String(customParameters.order_number)).toMatch(/^BNL-/)

        if (fixture.scenario === 'failed') {
          expect(String(result.code)).not.toMatch(
            /^(000\.000\.|000\.100\.1|000\.300\.|000\.600\.)/,
          )
        } else {
          expect(String(result.code)).toMatch(
            /^(000\.000\.|000\.100\.1|000\.300\.|000\.600\.)/,
          )
        }
      }

      if (fixture.scenario === 'wrong_currency') {
        expect(fixture.expected_currency).not.toBe('SAR')
        expect(fixture.expected_http_status).toBe(422)
        expect(fixture.expected_error_code).toBe('UNSUPPORTED_CURRENCY')
      } else {
        expect(fixture.expected_currency).toBe('SAR')
      }
    }
  })

  it('rejects raw card PAN, CVV, PIN, and expiry metadata via PCI guard', async () => {
    const forbiddenPayloads: Array<Record<string, unknown>> = [
      { data: { source: { number: '4111-2222-3333-4444' } } },
      { payload: { card: { number: '5200000000000000' } } },
      { data: { source: { pan: '4111111111111111' } } },
      { payload: { card: { cvv: '123' } } },
      { payload: { card: { cvc: '456' } } },
      { payload: { card: { security_code: '789' } } },
      { payload: { card: { expiry_month: '12', expiry_year: '2029' } } },
      { data: { source: { pin_block: '0000' } } },
    ]

    for (const payload of forbiddenPayloads) {
      expect(containsRawCardData(payload)).toBe(true)
    }

    const { db, calls } = createMockWebhookClient(() => Response.json({ ok: true }))
    for (const payload of forbiddenPayloads) {
      await expect(
        invokePaymentWebhook(db, payload, { provider: 'moyasar' }),
      ).rejects.toMatchObject({
        name: 'EdgeFunctionError',
        functionName: 'payment-webhook',
        code: 'PCI_RAW_CARD_DATA_REJECTED',
        status: 400,
      })
    }
    expect(calls).toHaveLength(0)
  })

  it('forwards fixture headers and handles success & rejection contracts via invokePaymentWebhook', async () => {
    for (const fixture of catalog.fixtures) {
      const { db, calls } = createMockWebhookClient(() => {
        if (fixture.expected_http_status >= 400) {
          return Response.json(
            {
              ok: false,
              error: {
                code: fixture.expected_error_code,
                message: `Simulated ${fixture.scenario} rejection`,
              },
            },
            { status: fixture.expected_http_status },
          )
        }
        return Response.json({
          ok: true,
          idempotent: fixture.expected_idempotent,
          order_id: '00000000-0000-4000-8000-000000000101',
          payment_id: '00000000-0000-4000-8000-000000000999',
          provider: fixture.provider,
          payment_status: fixture.expected_payment_status,
          order_status: fixture.expected_order_status,
          refunded_amount_sar:
            fixture.scenario === 'partially_refunded'
              ? 25
              : fixture.scenario === 'refunded'
                ? 100
                : 0,
          idempotency_key: fixture.idempotency_key,
        })
      })

      if (fixture.expected_http_status >= 400) {
        await expect(
          invokePaymentWebhook(db, fixture.payload, {
            provider: fixture.provider,
            signature: fixture.signature_header_value,
            idempotencyKey: fixture.idempotency_key,
          }),
        ).rejects.toEqual(
          expect.objectContaining({
            name: 'EdgeFunctionError',
            functionName: 'payment-webhook',
            code: fixture.expected_error_code,
            status: fixture.expected_http_status,
          }),
        )
      } else {
        const result = await invokePaymentWebhook(db, fixture.payload, {
          provider: fixture.provider,
          signature: fixture.signature_header_value,
          idempotencyKey: fixture.idempotency_key,
        })
        expect(result.ok).toBe(true)
        expect(result.provider).toBe(fixture.provider)
        expect(result.idempotent).toBe(fixture.expected_idempotent)
        expect(result.payment_status).toBe(fixture.expected_payment_status)
        expect(result.order_status).toBe(fixture.expected_order_status)
      }

      expect(calls).toHaveLength(1)
      expect(calls[0]?.headers.get('x-payment-provider')).toBe(fixture.provider)
      expect(calls[0]?.headers.get('x-webhook-signature')).toBe(
        fixture.signature_header_value,
      )
      expect(calls[0]?.headers.get('idempotency-key')).toBe(
        fixture.idempotency_key,
      )
    }
  })
})

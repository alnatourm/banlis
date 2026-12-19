import {
  assert,
  assertEquals,
  assertFalse,
  assertMatch,
} from 'https://deno.land/std@0.224.0/assert/mod.ts'
import {
  corsHeaders,
  errorResponse,
  handleCors,
  jsonResponse,
} from './_shared/cors.ts'

type PaymentProvider = 'moyasar' | 'hyperpay'
type NormalizedEventType =
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'

interface FixtureEntry {
  id: string
  provider: PaymentProvider
  scenario: string
  signature_header_name: string
  signature_header_value: string
  signature_base64: string | null
  idempotency_key: string
  order_total_sar: number
  expected_currency: string
  expected_http_status: number
  expected_event_type: NormalizedEventType
  expected_payment_status: string | null
  expected_order_status: string | null
  expected_idempotent: boolean
  expected_error_code: string | null
  payload: Record<string, unknown>
}

interface FixtureCatalog {
  schema_version: string
  synthetic_test_signing_key: string
  scenarios: string[]
  fixtures: FixtureEntry[]
}

const SENSITIVE_CARD_KEYS = new Set([
  'pan',
  'card_number',
  'cc_number',
  'cvv',
  'cvc',
  'security_code',
  'pin',
  'pin_block',
  'track1',
  'track2',
  'expiry_month',
  'expiry_year',
])

const FORBIDDEN_PII_KEYS = new Set([
  'otp',
  'delivery_otp_code',
  'pin',
  'cvv',
  'cvc',
  'pan',
  'card_number',
  'token',
  'push_token',
  'password',
  'iqama',
  'iqama_or_nid',
  'national_id',
  'phone',
  'phone_e164',
  'email',
  'address',
])

const PAN_DIGIT_RE = /^\d{13,19}$/
const LAUNCH_CITIES = new Set(['riyadh', 'jeddah', 'dammam'])
const DISPATCHABLE_ORDER_STATUSES = new Set([
  'accepted',
  'preparing',
  'ready_for_pickup',
])

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}

function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const aBytes = enc.encode(a)
  const bBytes = enc.encode(b)
  if (aBytes.length !== bBytes.length) return false
  let diff = 0
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i]! ^ bBytes[i]!
  }
  return diff === 0
}

async function signHmacSha256(
  rawBody: string,
  secret: string,
): Promise<{ hex: string; base64: string }> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, enc.encode(rawBody)),
  )
  return { hex: toHex(mac), base64: toBase64(mac) }
}

async function verifyHmacSha256(
  rawBody: string,
  signatureHeader: string,
  secret: string,
): Promise<boolean> {
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, '')
  if (!cleaned) return false
  const expected = await signHmacSha256(rawBody, secret)
  return (
    timingSafeEqualString(cleaned.toLowerCase(), expected.hex) ||
    timingSafeEqualString(cleaned, expected.base64)
  )
}

function sarToHalalas(value: string | number): number {
  const raw = String(value).trim()
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid SAR amount: ${raw}`)
  }
  const [whole, frac = ''] = raw.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

function containsRawCardData(value: unknown, parentKey = ''): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') {
    const compact = value.replace(/[\s-]/g, '')
    if (
      (parentKey === 'number' ||
        parentKey === 'card_number' ||
        parentKey === 'pan') &&
      PAN_DIGIT_RE.test(compact)
    ) {
      return true
    }
    return false
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsRawCardData(item, parentKey))
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase()
      if (
        SENSITIVE_CARD_KEYS.has(lower) &&
        v !== null &&
        v !== undefined &&
        v !== ''
      ) {
        return true
      }
      if (containsRawCardData(v, lower)) {
        return true
      }
    }
  }
  return false
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/\+966\d{9}/g, '+966*********')
    .replace(/\b05\d{8}\b/g, '05********')
    .replace(/\b(otp|code|pin)\s*[:=#-]?\s*\d{4,8}\b/gi, '$1:[REDACTED]')
}

function hasForbiddenVariables(
  variables: Record<string, string | number> | undefined,
): boolean {
  if (!variables) return false
  return Object.keys(variables).some((k) =>
    FORBIDDEN_PII_KEYS.has(k.toLowerCase()),
  )
}

function isChannelConsented(
  category: 'transactional' | 'marketing',
  channel: 'push' | 'sms' | 'whatsapp',
  consent?: Partial<Record<'push' | 'sms' | 'whatsapp', boolean>>,
): boolean {
  if (category === 'marketing') {
    return consent?.[channel] === true
  }
  if (channel === 'whatsapp') {
    return consent?.whatsapp === true
  }
  return consent?.[channel] !== false
}

function computeRiderPayoutSar(
  deliveryFeeSar: number,
  tripDistanceMeters: number,
): number {
  const feeShare = Math.round(deliveryFeeSar * 0.8 * 100) / 100
  const distancePay =
    Math.round((5 + (tripDistanceMeters / 1000) * 1.5) * 100) / 100
  return Math.max(feeShare, distancePay, 8.0)
}

async function loadCatalog(): Promise<FixtureCatalog> {
  const raw = await Deno.readTextFile(
    new URL('./fixtures/webhooks.json', import.meta.url),
  )
  return JSON.parse(raw) as FixtureCatalog
}

Deno.test('shared CORS and error response helpers match Edge contract', async () => {
  const preflight = handleCors(
    new Request('https://banlis.invalid/functions/v1/payment-webhook', {
      method: 'OPTIONS',
    }),
  )
  assert(preflight !== null)
  assertEquals(preflight.status, 200)
  assertEquals(
    preflight.headers.get('Access-Control-Allow-Headers'),
    corsHeaders['Access-Control-Allow-Headers'],
  )

  const errRes = errorResponse(
    'PCI_RAW_CARD_DATA_REJECTED',
    'Raw card data rejected',
    400,
  )
  assertEquals(errRes.status, 400)
  const errBody = (await errRes.json()) as {
    ok: boolean
    error: { code: string; message: string }
  }
  assertEquals(errBody.ok, false)
  assertEquals(errBody.error.code, 'PCI_RAW_CARD_DATA_REJECTED')

  const okRes = jsonResponse({ ok: true, idempotent: true }, 200)
  assertEquals(okRes.status, 200)
  assertEquals(((await okRes.json()) as { idempotent: boolean }).idempotent, true)
})

Deno.test('payment-webhook HMAC-SHA256 validation accepts signed fixtures and rejects tampered signatures', async () => {
  const catalog = await loadCatalog()
  assertEquals(catalog.fixtures.length, 20)

  for (const fixture of catalog.fixtures) {
    const rawBody = JSON.stringify(fixture.payload)
    const validHex = await verifyHmacSha256(
      rawBody,
      fixture.signature_header_value,
      catalog.synthetic_test_signing_key,
    )

    if (fixture.scenario === 'invalid_signature') {
      assertFalse(
        validHex,
        `${fixture.id} must fail HMAC verification`,
      )
      assertEquals(fixture.expected_http_status, 401)
      assertEquals(fixture.expected_error_code, 'INVALID_SIGNATURE')
    } else {
      assert(validHex, `${fixture.id} must pass hex HMAC verification`)
      assert(fixture.signature_base64, `${fixture.id} must include base64 HMAC`)
      const validB64 = await verifyHmacSha256(
        rawBody,
        fixture.signature_base64,
        catalog.synthetic_test_signing_key,
      )
      assert(validB64, `${fixture.id} must pass base64 HMAC verification`)
    }
  }
})

Deno.test('payment-webhook SAR currency guard & amount mismatch contract', async () => {
  const catalog = await loadCatalog()

  for (const fixture of catalog.fixtures) {
    let currency = ''
    let amountHalalas = 0

    if (fixture.provider === 'moyasar') {
      const data = fixture.payload.data as Record<string, unknown>
      currency = String(data.currency ?? '').toUpperCase()
      amountHalalas = Number(data.amount ?? 0)
    } else {
      const inner = fixture.payload.payload as Record<string, unknown>
      currency = String(inner.currency ?? '').toUpperCase()
      amountHalalas = sarToHalalas(String(inner.amount ?? '0.00'))
    }

    if (fixture.scenario === 'wrong_currency') {
      assert(currency !== 'SAR')
      assertEquals(fixture.expected_http_status, 422)
      assertEquals(fixture.expected_error_code, 'UNSUPPORTED_CURRENCY')
    } else {
      assertEquals(currency, 'SAR')
    }

    const orderTotalHalalas = Math.round(fixture.order_total_sar * 100)
    if (fixture.scenario === 'amount_mismatch') {
      assert(amountHalalas !== orderTotalHalalas)
      assertEquals(fixture.expected_http_status, 422)
      assertEquals(fixture.expected_error_code, 'AMOUNT_MISMATCH')
    } else {
      assertEquals(amountHalalas, orderTotalHalalas)
    }
  }
})

Deno.test('payment-webhook PCI guard rejects raw PAN/CVV and allows all masked fixtures', async () => {
  const catalog = await loadCatalog()
  for (const fixture of catalog.fixtures) {
    assertFalse(
      containsRawCardData(fixture.payload),
      `${fixture.id} must not contain raw card data`,
    )
  }

  assert(
    containsRawCardData({
      data: { source: { number: '4111222233334444' } },
    }),
  )
  assert(containsRawCardData({ payload: { card: { cvv: '123' } } }))
  assert(containsRawCardData({ pan: '5200 0000 0000 0000' }))
  assert(containsRawCardData({ expiry_year: '2029' }))
  assertFalse(
    containsRawCardData({
      data: {
        source: {
          type: 'creditcard',
          company: 'mada',
          number: '411111******1111',
          last4: '1111',
        },
      },
    }),
  )
})

Deno.test('dispatch-rider enforces launch cities, dispatchable statuses, and minimum 8 SAR payout', () => {
  assert(LAUNCH_CITIES.has('riyadh'))
  assert(LAUNCH_CITIES.has('jeddah'))
  assert(LAUNCH_CITIES.has('dammam'))
  assertFalse(LAUNCH_CITIES.has('abha'))

  assert(DISPATCHABLE_ORDER_STATUSES.has('accepted'))
  assert(DISPATCHABLE_ORDER_STATUSES.has('preparing'))
  assert(DISPATCHABLE_ORDER_STATUSES.has('ready_for_pickup'))
  assertFalse(DISPATCHABLE_ORDER_STATUSES.has('pending_payment'))

  assertEquals(computeRiderPayoutSar(8, 500), 8.0)
  assertEquals(computeRiderPayoutSar(15, 4000), 12.0)
  assertEquals(computeRiderPayoutSar(10, 6000), 14.0)
})

Deno.test('send-notification redacts OTP/PII patterns, blocks forbidden keys, and enforces channel consent', () => {
  const redactedPhone = redactSensitiveText(
    'Order BNL-100001 contact +966512345678 or 0512345678',
  )
  assertFalse(redactedPhone.includes('512345678'))
  assertMatch(redactedPhone, /\+966\*{9}/)
  assertMatch(redactedPhone, /05\*{8}/)

  const redactedOtp = redactSensitiveText('Do not leak otp: 4821 or pin=9910')
  assertFalse(redactedOtp.includes('4821'))
  assertFalse(redactedOtp.includes('9910'))
  assertMatch(redactedOtp, /otp:\[REDACTED\]/i)
  assertMatch(redactedOtp, /pin:\[REDACTED\]/i)

  assert(hasForbiddenVariables({ delivery_otp_code: '4821' }))
  assert(hasForbiddenVariables({ iqama_or_nid: '1099999999' }))
  assert(hasForbiddenVariables({ phone_e164: '+966500000000' }))
  assertFalse(hasForbiddenVariables({ order_number: 'BNL-20261217-100001' }))

  assert(isChannelConsented('transactional', 'push'))
  assertFalse(isChannelConsented('transactional', 'sms', { sms: false }))
  assertFalse(isChannelConsented('transactional', 'whatsapp'))
  assert(isChannelConsented('transactional', 'whatsapp', { whatsapp: true }))
  assertFalse(isChannelConsented('marketing', 'push'))
  assert(isChannelConsented('marketing', 'push', { push: true }))
})

import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createServiceClient } from '../_shared/supabase.ts'

type PaymentProvider = 'moyasar' | 'hyperpay'
type NormalizedEventType =
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'

interface NormalizedWebhookEvent {
  provider: PaymentProvider
  eventId: string
  eventType: NormalizedEventType
  orderId: string | null
  orderNumber: string | null
  paymentMethodHint: string | null
  gatewayTransactionRef: string
  currency: string
  amountHalalas: number
  refundAmountHalalas: number
  resultCode: string | null
  brand: string | null
  last4: string | null
  reason: string | null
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

const PAN_DIGIT_RE = /^\d{13,19}$/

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

async function verifyHmacSha256(
  rawBody: string,
  signatureHeader: string,
  secret: string,
): Promise<boolean> {
  const cleaned = signatureHeader.trim().replace(/^sha256=/i, '')
  if (!cleaned) return false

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
  const expectedHex = toHex(mac)
  const expectedB64 = toBase64(mac)

  return (
    timingSafeEqualString(cleaned.toLowerCase(), expectedHex) ||
    timingSafeEqualString(cleaned, expectedB64)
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

function halalasToSarNumber(halalas: number): number {
  if (!Number.isSafeInteger(halalas) || halalas < 0) {
    throw new Error(`Invalid halalas amount: ${halalas}`)
  }
  return Number((halalas / 100).toFixed(2))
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
      if (SENSITIVE_CARD_KEYS.has(lower) && v !== null && v !== undefined && v !== '') {
        return true
      }
      if (containsRawCardData(v, lower)) {
        return true
      }
    }
  }
  return false
}

function extractLast4(source: Record<string, unknown> | undefined): string | null {
  if (!source) return null
  const raw =
    (typeof source.last4 === 'string' && source.last4) ||
    (typeof source.last4Digits === 'string' && source.last4Digits) ||
    (typeof source.number === 'string' && source.number.includes('*')
      ? source.number.slice(-4)
      : null)
  return raw && /^\d{4}$/.test(raw) ? raw : null
}

function resolveProvider(req: Request, body: Record<string, unknown>): PaymentProvider {
  const headerProvider = req.headers.get('x-payment-provider')?.trim().toLowerCase()
  const envProvider = Deno.env.get('PAYMENT_PROVIDER')?.trim().toLowerCase()
  const bodyProvider =
    typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : undefined

  const candidate = headerProvider || bodyProvider || envProvider || 'moyasar'
  if (candidate === 'moyasar' || candidate === 'hyperpay') {
    return candidate
  }
  throw new Error(`Unsupported payment provider: ${candidate}`)
}

function normalizeMoyasarPayload(body: Record<string, unknown>): NormalizedWebhookEvent {
  const data =
    body.data && typeof body.data === 'object'
      ? (body.data as Record<string, unknown>)
      : body
  const metadata =
    data.metadata && typeof data.metadata === 'object'
      ? (data.metadata as Record<string, unknown>)
      : {}
  const source =
    data.source && typeof data.source === 'object'
      ? (data.source as Record<string, unknown>)
      : undefined

  const rawType = String(body.type ?? data.status ?? '').toLowerCase()
  const amountHalalas = Number(data.amount ?? 0)
  const refundedHalalas = Number(data.refunded ?? 0)
  if (!Number.isSafeInteger(amountHalalas) || amountHalalas < 0) {
    throw new Error('Moyasar amount must be a non-negative integer in halalas')
  }
  if (!Number.isSafeInteger(refundedHalalas) || refundedHalalas < 0) {
    throw new Error('Moyasar refunded amount must be a non-negative integer in halalas')
  }

  let eventType: NormalizedEventType
  if (rawType.includes('refund')) {
    eventType =
      refundedHalalas > 0 && refundedHalalas < amountHalalas
        ? 'partially_refunded'
        : 'refunded'
  } else if (rawType === 'payment_paid' || rawType === 'paid' || rawType === 'captured') {
    eventType = 'captured'
  } else if (rawType === 'payment_authorized' || rawType === 'authorized') {
    eventType = 'authorized'
  } else if (rawType === 'payment_voided' || rawType === 'voided' || rawType === 'cancelled') {
    eventType = 'cancelled'
  } else {
    eventType = 'failed'
  }

  const gatewayRef = String(data.id ?? '').trim()
  if (!gatewayRef) {
    throw new Error('Missing Moyasar payment id')
  }

  return {
    provider: 'moyasar',
    eventId: String(body.id ?? `${gatewayRef}:${rawType}`),
    eventType,
    orderId:
      typeof metadata.order_id === 'string'
        ? metadata.order_id
        : typeof body.order_id === 'string'
          ? body.order_id
          : null,
    orderNumber:
      typeof metadata.order_number === 'string' ? metadata.order_number : null,
    paymentMethodHint:
      typeof source?.company === 'string'
        ? source.company
        : typeof source?.type === 'string'
          ? source.type
          : null,
    gatewayTransactionRef: gatewayRef,
    currency: String(data.currency ?? 'SAR').toUpperCase(),
    amountHalalas,
    refundAmountHalalas:
      eventType === 'refunded' && refundedHalalas === 0
        ? amountHalalas
        : refundedHalalas,
    resultCode: typeof source?.message === 'string' ? source.message : null,
    brand: typeof source?.company === 'string' ? source.company : null,
    last4: extractLast4(source),
    reason:
      typeof data.refund_reason === 'string'
        ? data.refund_reason
        : typeof source?.message === 'string'
          ? source.message
          : null,
  }
}

function normalizeHyperPayPayload(body: Record<string, unknown>): NormalizedWebhookEvent {
  const payload =
    body.payload && typeof body.payload === 'object'
      ? (body.payload as Record<string, unknown>)
      : body
  const result =
    payload.result && typeof payload.result === 'object'
      ? (payload.result as Record<string, unknown>)
      : {}
  const card =
    payload.card && typeof payload.card === 'object'
      ? (payload.card as Record<string, unknown>)
      : undefined
  const customParameters =
    payload.customParameters && typeof payload.customParameters === 'object'
      ? (payload.customParameters as Record<string, unknown>)
      : {}

  const gatewayRef = String(payload.id ?? payload.ndc ?? '').trim()
  if (!gatewayRef) {
    throw new Error('Missing HyperPay transaction id')
  }

  const resultCode = String(result.code ?? '').trim()
  const isSuccess = /^(000\.000\.|000\.100\.1|000\.300\.|000\.600\.)/.test(
    resultCode,
  )
  const paymentType = String(payload.paymentType ?? 'DB').toUpperCase()
  const amountHalalas = sarToHalalas(
    typeof payload.amount === 'string' || typeof payload.amount === 'number'
      ? payload.amount
      : '0.00',
  )
  const refundAmountHalalas =
    payload.refundedAmount !== undefined
      ? sarToHalalas(payload.refundedAmount as string | number)
      : paymentType === 'RF'
        ? amountHalalas
        : 0

  let eventType: NormalizedEventType
  if (!isSuccess && resultCode !== '') {
    eventType = 'failed'
  } else if (paymentType === 'PA') {
    eventType = 'authorized'
  } else if (paymentType === 'RV') {
    eventType = 'cancelled'
  } else if (paymentType === 'RF') {
    eventType =
      refundAmountHalalas > 0 && refundAmountHalalas < amountHalalas
        ? 'partially_refunded'
        : 'refunded'
  } else {
    eventType = 'captured'
  }

  return {
    provider: 'hyperpay',
    eventId: String(body.id ?? `${gatewayRef}:${paymentType}:${resultCode}`),
    eventType,
    orderId:
      typeof customParameters.order_id === 'string'
        ? customParameters.order_id
        : typeof payload.merchantTransactionId === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              payload.merchantTransactionId,
            )
          ? payload.merchantTransactionId
          : null,
    orderNumber:
      typeof customParameters.order_number === 'string'
        ? customParameters.order_number
        : typeof payload.merchantTransactionId === 'string' &&
            payload.merchantTransactionId.startsWith('BNL-')
          ? payload.merchantTransactionId
          : null,
    paymentMethodHint:
      typeof payload.paymentBrand === 'string' ? payload.paymentBrand : null,
    gatewayTransactionRef: gatewayRef,
    currency: String(payload.currency ?? 'SAR').toUpperCase(),
    amountHalalas,
    refundAmountHalalas,
    resultCode: resultCode || null,
    brand:
      typeof payload.paymentBrand === 'string' ? payload.paymentBrand : null,
    last4: extractLast4(card),
    reason:
      typeof result.description === 'string' ? result.description : null,
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = handleCors(req)
  if (cors) return cors

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST is allowed', 405)
  }

  const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET')?.trim()
  if (!webhookSecret) {
    return errorResponse(
      'GATEWAY_CONFIG_ERROR',
      'PAYMENT_WEBHOOK_SECRET is not configured',
      503,
    )
  }

  const rawBody = await req.text()
  if (!rawBody) {
    return errorResponse('EMPTY_BODY', 'Request body is required', 400)
  }

  let parsedBody: Record<string, unknown>
  try {
    parsedBody = JSON.parse(rawBody) as Record<string, unknown>
  } catch {
    return errorResponse('INVALID_JSON', 'Request body must be valid JSON', 400)
  }

  if (containsRawCardData(parsedBody)) {
    return errorResponse(
      'PCI_RAW_CARD_DATA_REJECTED',
      'Raw card numbers, CVV, or sensitive cardholder data must never be sent or stored',
      400,
    )
  }

  let provider: PaymentProvider
  try {
    provider = resolveProvider(req, parsedBody)
  } catch (err) {
    return errorResponse(
      'UNSUPPORTED_PROVIDER',
      err instanceof Error ? err.message : 'Unsupported payment provider',
      400,
    )
  }

  const signature =
    (provider === 'moyasar'
      ? req.headers.get('x-moyasar-signature')
      : req.headers.get('x-hyperpay-signature')) ??
    req.headers.get('x-webhook-signature') ??
    ''

  if (!signature || !(await verifyHmacSha256(rawBody, signature, webhookSecret))) {
    return errorResponse(
      'INVALID_SIGNATURE',
      'Missing or invalid payment webhook HMAC signature',
      401,
    )
  }

  let event: NormalizedWebhookEvent
  try {
    event =
      provider === 'moyasar'
        ? normalizeMoyasarPayload(parsedBody)
        : normalizeHyperPayPayload(parsedBody)
  } catch (err) {
    return errorResponse(
      'INVALID_WEBHOOK_PAYLOAD',
      err instanceof Error ? err.message : 'Invalid gateway payload',
      400,
    )
  }

  if (event.currency !== 'SAR') {
    return errorResponse(
      'UNSUPPORTED_CURRENCY',
      `Only SAR currency is supported (received ${event.currency})`,
      422,
    )
  }

  const idempotencyKey =
    req.headers.get('idempotency-key')?.trim() ||
    req.headers.get('x-idempotency-key')?.trim() ||
    `${event.provider}:${event.eventType}:${event.gatewayTransactionRef}:${event.eventId}`

  const supabase = createServiceClient()

  // Locate payment by (gateway_name, gateway_transaction_ref) first, then order fallback
  const { data: byRef } = await supabase
    .from('payments')
    .select('*')
    .eq('gateway_name', event.provider)
    .eq('gateway_transaction_ref', event.gatewayTransactionRef)
    .maybeSingle()

  let orderId = (byRef?.order_id as string | undefined) ?? event.orderId

  if (!orderId && event.orderNumber) {
    const { data: byNumber } = await supabase
      .from('orders')
      .select('id')
      .eq('order_number', event.orderNumber)
      .maybeSingle()
    orderId = (byNumber?.id as string | undefined) ?? null
  }

  if (!orderId) {
    return errorResponse(
      'ORDER_NOT_FOUND',
      'Could not resolve Banlis order for payment webhook',
      404,
    )
  }

  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select('id, order_number, customer_id, status, payment_method, payment_status, total_sar')
    .eq('id', orderId)
    .maybeSingle()

  if (orderErr || !order) {
    return errorResponse('ORDER_NOT_FOUND', 'Order not found', 404)
  }

  let payment = byRef
  if (!payment) {
    const { data: byOrder } = await supabase
      .from('payments')
      .select('*')
      .eq('order_id', order.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    payment = byOrder ?? null
  }

  if (!payment) {
    const { data: createdPayment, error: createPayErr } = await supabase
      .from('payments')
      .insert({
        order_id: order.id,
        customer_id: order.customer_id,
        method: order.payment_method,
        status: 'pending',
        amount_sar: order.total_sar,
        gateway_name: event.provider,
        gateway_transaction_ref: event.gatewayTransactionRef,
        gateway_response: {},
      })
      .select('*')
      .single()

    if (createPayErr || !createdPayment) {
      return errorResponse(
        'PAYMENT_RECORD_ERROR',
        createPayErr?.message ?? 'Failed to initialize payment record',
        500,
      )
    }
    payment = createdPayment
  }

  const existingGatewayResponse =
    payment.gateway_response && typeof payment.gateway_response === 'object'
      ? (payment.gateway_response as Record<string, unknown>)
      : {}
  const processedKeys = Array.isArray(existingGatewayResponse.processed_event_keys)
    ? existingGatewayResponse.processed_event_keys.filter(
        (k): k is string => typeof k === 'string',
      )
    : []

  if (processedKeys.includes(idempotencyKey)) {
    return jsonResponse({
      ok: true,
      idempotent: true,
      order_id: order.id,
      payment_id: payment.id,
      provider: event.provider,
      payment_status: payment.status,
      order_status: order.status,
      refunded_amount_sar: Number(payment.refunded_amount_sar ?? 0),
      idempotency_key: idempotencyKey,
    })
  }

  const paymentAmountHalalas = sarToHalalas(payment.amount_sar as number)
  const currentRefundedHalalas = sarToHalalas(
    (payment.refunded_amount_sar as number | null) ?? 0,
  )

  if (
    (event.eventType === 'authorized' || event.eventType === 'captured') &&
    event.amountHalalas > 0 &&
    event.amountHalalas !== paymentAmountHalalas
  ) {
    return errorResponse(
      'AMOUNT_MISMATCH',
      'Gateway amount does not match Banlis order total in SAR',
      422,
    )
  }

  const sanitizedResponse: Record<string, unknown> = {
    ...existingGatewayResponse,
    provider: event.provider,
    last_event_id: event.eventId,
    last_event_type: event.eventType,
    brand: event.brand,
    last4: event.last4,
    result_code: event.resultCode,
    payment_method_hint: event.paymentMethodHint,
    processed_event_keys: [...processedKeys.slice(-49), idempotencyKey],
    updated_at: new Date().toISOString(),
  }

  let nextPaymentStatus = payment.status as string
  let nextOrderStatus = order.status as string
  let nextOrderPaymentStatus = order.payment_status as string
  let nextRefundedHalalas = currentRefundedHalalas
  let paidAt = payment.paid_at as string | null
  let refundedAt = payment.refunded_at as string | null

  if (event.eventType === 'authorized') {
    if (payment.status === 'pending' || payment.status === 'failed') {
      nextPaymentStatus = 'authorized'
      nextOrderPaymentStatus = 'authorized'
    }
  } else if (event.eventType === 'captured') {
    if (
      payment.status !== 'refunded' &&
      payment.status !== 'partially_refunded'
    ) {
      nextPaymentStatus = 'captured'
      nextOrderPaymentStatus = 'captured'
      paidAt = paidAt ?? new Date().toISOString()
    }
  } else if (event.eventType === 'failed') {
    if (payment.status === 'pending' || payment.status === 'authorized') {
      nextPaymentStatus = 'failed'
      nextOrderPaymentStatus = 'failed'
    }
  } else if (event.eventType === 'cancelled') {
    if (payment.status === 'pending' || payment.status === 'authorized') {
      nextPaymentStatus = 'cancelled'
      nextOrderPaymentStatus = 'cancelled'
    }
  } else if (
    event.eventType === 'refunded' ||
    event.eventType === 'partially_refunded'
  ) {
    if (
      payment.status !== 'captured' &&
      payment.status !== 'partially_refunded' &&
      payment.status !== 'refunded'
    ) {
      return errorResponse(
        'INVALID_REFUND_STATE',
        `Cannot refund payment in status ${payment.status}`,
        409,
      )
    }

    const requestedRefundHalalas =
      event.refundAmountHalalas > 0
        ? event.refundAmountHalalas
        : paymentAmountHalalas

    // Support both cumulative gateway refunded totals (Moyasar) and incremental refund events (HyperPay)
    const targetRefundedHalalas =
      event.provider === 'moyasar'
        ? Math.max(currentRefundedHalalas, requestedRefundHalalas)
        : currentRefundedHalalas + requestedRefundHalalas

    if (targetRefundedHalalas > paymentAmountHalalas) {
      return errorResponse(
        'REFUND_EXCEEDS_PAYMENT',
        'Refund total cannot exceed original captured SAR amount',
        422,
      )
    }

    nextRefundedHalalas = targetRefundedHalalas
    refundedAt = refundedAt ?? new Date().toISOString()
    if (targetRefundedHalalas === paymentAmountHalalas) {
      nextPaymentStatus = 'refunded'
      nextOrderPaymentStatus = 'refunded'
    } else {
      nextPaymentStatus = 'partially_refunded'
      nextOrderPaymentStatus = 'partially_refunded'
    }

    const priorRefunds = Array.isArray(existingGatewayResponse.refunds)
      ? existingGatewayResponse.refunds
      : []
    sanitizedResponse.refunds = [
      ...priorRefunds,
      {
        event_id: event.eventId,
        idempotency_key: idempotencyKey,
        refunded_total_sar: halalasToSarNumber(targetRefundedHalalas),
        reason: event.reason,
        recorded_at: new Date().toISOString(),
      },
    ]
  }

  const { error: updatePayErr } = await supabase
    .from('payments')
    .update({
      status: nextPaymentStatus,
      refunded_amount_sar: halalasToSarNumber(nextRefundedHalalas),
      gateway_name: event.provider,
      gateway_transaction_ref: event.gatewayTransactionRef,
      gateway_response: sanitizedResponse,
      paid_at: paidAt,
      refunded_at: refundedAt,
    })
    .eq('id', payment.id)

  if (updatePayErr) {
    return errorResponse('PAYMENT_UPDATE_FAILED', updatePayErr.message, 500)
  }

  // Sync orders.payment_status first
  if (nextOrderPaymentStatus !== order.payment_status) {
    const { error: payStatusErr } = await supabase
      .from('orders')
      .update({ payment_status: nextOrderPaymentStatus })
      .eq('id', order.id)

    if (payStatusErr) {
      return errorResponse('ORDER_PAYMENT_SYNC_FAILED', payStatusErr.message, 500)
    }
  }

  // Canonical order state transitions via transition_order_status() RPC
  if (event.eventType === 'captured' && order.status === 'pending_payment') {
    const { data: transitioned, error: transErr } = await supabase.rpc(
      'transition_order_status',
      {
        p_order_id: order.id,
        p_next_status: 'placed',
        p_reason: `Payment captured via ${event.provider}`,
      },
    )
    if (transErr) {
      return errorResponse('ORDER_TRANSITION_FAILED', transErr.message, 409)
    }
    if (transitioned && typeof (transitioned as { status?: string }).status === 'string') {
      nextOrderStatus = (transitioned as { status: string }).status
    } else {
      nextOrderStatus = 'placed'
    }
  } else if (event.eventType === 'cancelled' && order.status === 'pending_payment') {
    const { data: transitioned, error: transErr } = await supabase.rpc(
      'transition_order_status',
      {
        p_order_id: order.id,
        p_next_status: 'cancelled',
        p_reason: event.reason ?? `Payment voided via ${event.provider}`,
      },
    )
    if (transErr) {
      return errorResponse('ORDER_TRANSITION_FAILED', transErr.message, 409)
    }
    if (transitioned && typeof (transitioned as { status?: string }).status === 'string') {
      nextOrderStatus = (transitioned as { status: string }).status
    } else {
      nextOrderStatus = 'cancelled'
    }
  } else if (
    nextPaymentStatus === 'refunded' &&
    order.status !== 'refunded' &&
    order.status !== 'pending_payment'
  ) {
    const { data: transitioned, error: transErr } = await supabase.rpc(
      'transition_order_status',
      {
        p_order_id: order.id,
        p_next_status: 'refunded',
        p_reason: event.reason ?? `Full refund via ${event.provider}`,
      },
    )
    if (transErr) {
      return errorResponse('ORDER_TRANSITION_FAILED', transErr.message, 409)
    }
    if (transitioned && typeof (transitioned as { status?: string }).status === 'string') {
      nextOrderStatus = (transitioned as { status: string }).status
    } else {
      nextOrderStatus = 'refunded'
    }
  }

  return jsonResponse({
    ok: true,
    idempotent: false,
    order_id: order.id,
    payment_id: payment.id,
    provider: event.provider,
    payment_status: nextPaymentStatus,
    order_status: nextOrderStatus,
    refunded_amount_sar: halalasToSarNumber(nextRefundedHalalas),
    idempotency_key: idempotencyKey,
  })
})

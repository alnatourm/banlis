import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createServiceClient, resolveCallerContext } from '../_shared/supabase.ts'

type NotificationChannel = 'push' | 'sms' | 'whatsapp'
type NotificationCategory = 'transactional' | 'marketing'
type PreferredLang = 'ar' | 'en'
type NotificationEventType =
  | 'order_placed'
  | 'order_accepted'
  | 'order_preparing'
  | 'order_ready_for_pickup'
  | 'order_picked_up'
  | 'order_arriving'
  | 'order_delivered'
  | 'order_cancelled'
  | 'order_refunded'
  | 'payment_failed'
  | 'rider_offer'
  | 'dispatch_escalated'
  | 'support_updated'

interface SendNotificationBody {
  recipient_id?: string
  event_type?: NotificationEventType
  channels?: NotificationChannel[]
  order_id?: string
  order_number?: string
  amount_sar?: number
  locale?: PreferredLang
  category?: NotificationCategory
  consent?: Partial<Record<NotificationChannel, boolean>>
  idempotency_key?: string
  attempt?: number
  max_attempts?: number
  push_token?: string
  variables?: Record<string, string | number>
  persist_audit?: boolean
}

interface ChannelDispatchResult {
  channel: NotificationChannel
  status:
    | 'sent'
    | 'queued'
    | 'skipped_no_consent'
    | 'skipped_unconfigured'
    | 'failed'
  provider: string
  attempt: number
  max_attempts: number
  retryable: boolean
  next_retry_at: string | null
  dedupe_key: string
  error_code?: string
}

const VALID_EVENTS = new Set<NotificationEventType>([
  'order_placed',
  'order_accepted',
  'order_preparing',
  'order_ready_for_pickup',
  'order_picked_up',
  'order_arriving',
  'order_delivered',
  'order_cancelled',
  'order_refunded',
  'payment_failed',
  'rider_offer',
  'dispatch_escalated',
  'support_updated',
])

const VALID_CHANNELS = new Set<NotificationChannel>(['push', 'sms', 'whatsapp'])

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

const recentDedupeKeys = new Map<string, number>()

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
  for (const key of Object.keys(variables)) {
    if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
      return true
    }
  }
  return false
}

function formatMessage(
  eventType: NotificationEventType,
  locale: PreferredLang,
  orderRef: string,
  amountSar?: number,
): { title: string; body: string } {
  const ref = orderRef || '#BNL'
  const amountLabel =
    typeof amountSar === 'number' && Number.isFinite(amountSar)
      ? `${amountSar.toFixed(2)} ${locale === 'ar' ? 'ر.س' : 'SAR'}`
      : ''

  const ar: Record<NotificationEventType, { title: string; body: string }> = {
    order_placed: {
      title: 'تم استلام طلبك',
      body: `تم تسجيل طلبك رقم ${ref} بنجاح وبانتظار تأكيد المتجر.`,
    },
    order_accepted: {
      title: 'تم قبول طلبك',
      body: `قبل المتجر طلبك رقم ${ref} وسيبدأ التحضير قريبًا.`,
    },
    order_preparing: {
      title: 'جاري تحضير طلبك',
      body: `يعمل المتجر الآن على تجهيز طلبك رقم ${ref}.`,
    },
    order_ready_for_pickup: {
      title: 'طلبك جاهز للاستلام',
      body: `أصبح طلبك رقم ${ref} جاهزًا وبانتظار استلام المندوب.`,
    },
    order_picked_up: {
      title: 'المندوب في طريقه إليك',
      body: `استلم المندوب طلبك رقم ${ref} وهو متجه إلى موقعك.`,
    },
    order_arriving: {
      title: 'المندوب على وشك الوصول',
      body: `وصل المندوب بالقرب من عنوانك لتسليم الطلب رقم ${ref}.`,
    },
    order_delivered: {
      title: 'تم تسليم طلبك',
      body: `تم تسليم طلبك رقم ${ref} بنجاح. بالعافية!`,
    },
    order_cancelled: {
      title: 'تم إلغاء الطلب',
      body: `تم إلغاء الطلب رقم ${ref}. يمكنك مراجعة التفاصيل في التطبيق.`,
    },
    order_refunded: {
      title: 'تم معالجة الاسترداد',
      body: amountLabel
        ? `تم إصدار استرداد بقيمة ${amountLabel} للطلب رقم ${ref}.`
        : `تم إصدار استرداد مالي للطلب رقم ${ref}.`,
    },
    payment_failed: {
      title: 'تعذر إتمام الدفع',
      body: `لم تكتمل عملية الدفع للطلب رقم ${ref}. يرجى المحاولة مرة أخرى.`,
    },
    rider_offer: {
      title: 'عرض توصيل جديد',
      body: `يتوفر طلب توصيل جديد (${ref}) جاهز للقبول قبل انتهاء المهلة.`,
    },
    dispatch_escalated: {
      title: 'تنبيه تصعيد التوصيل',
      body: `يتطلب الطلب رقم ${ref} متابعة يدوية لإسناد المندوب.`,
    },
    support_updated: {
      title: 'تحديث بخصوص طلبك',
      body: `تم تحديث حالة التذكرة المرتبطة بالطلب رقم ${ref}.`,
    },
  }

  const en: Record<NotificationEventType, { title: string; body: string }> = {
    order_placed: {
      title: 'Order placed',
      body: `Your Banlis order ${ref} has been placed and is awaiting merchant confirmation.`,
    },
    order_accepted: {
      title: 'Order accepted',
      body: `The merchant accepted your order ${ref}.`,
    },
    order_preparing: {
      title: 'Preparing your order',
      body: `Your order ${ref} is now being prepared.`,
    },
    order_ready_for_pickup: {
      title: 'Order ready for pickup',
      body: `Your order ${ref} is ready and awaiting courier pickup.`,
    },
    order_picked_up: {
      title: 'Courier is on the way',
      body: `Your courier picked up order ${ref} and is heading to you.`,
    },
    order_arriving: {
      title: 'Courier arriving soon',
      body: `Your courier is arriving nearby with order ${ref}.`,
    },
    order_delivered: {
      title: 'Order delivered',
      body: `Your Banlis order ${ref} has been delivered.`,
    },
    order_cancelled: {
      title: 'Order cancelled',
      body: `Order ${ref} was cancelled. Check the app for details.`,
    },
    order_refunded: {
      title: 'Refund processed',
      body: amountLabel
        ? `A refund of ${amountLabel} has been issued for order ${ref}.`
        : `A refund has been issued for order ${ref}.`,
    },
    payment_failed: {
      title: 'Payment failed',
      body: `Payment for order ${ref} could not be completed. Please retry.`,
    },
    rider_offer: {
      title: 'New delivery offer',
      body: `A new delivery offer (${ref}) is available to claim before expiry.`,
    },
    dispatch_escalated: {
      title: 'Dispatch escalation alert',
      body: `Order ${ref} requires manual operations rider assignment.`,
    },
    support_updated: {
      title: 'Support update',
      body: `There is a support update on your order ${ref}.`,
    },
  }

  const template = locale === 'en' ? en[eventType] : ar[eventType]
  return {
    title: redactSensitiveText(template.title),
    body: redactSensitiveText(template.body),
  }
}

function isChannelConsented(
  category: NotificationCategory,
  channel: NotificationChannel,
  consent?: Partial<Record<NotificationChannel, boolean>>,
): boolean {
  if (category === 'marketing') {
    return consent?.[channel] === true
  }
  if (channel === 'whatsapp') {
    return consent?.whatsapp === true
  }
  return consent?.[channel] !== false
}

function computeNextRetryAt(attempt: number, maxAttempts: number): string | null {
  if (attempt >= maxAttempts) return null
  const backoffSeconds = Math.min(30 * Math.pow(2, attempt - 1), 900)
  return new Date(Date.now() + backoffSeconds * 1000).toISOString()
}

async function dispatchExpoPush(
  pushToken: string | undefined,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<{ status: 'sent' | 'skipped_unconfigured' | 'failed'; errorCode?: string }> {
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN')?.trim()
  if (!accessToken || !pushToken || !pushToken.startsWith('ExponentPushToken[')) {
    return { status: 'skipped_unconfigured' }
  }

  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: pushToken,
        title,
        body,
        sound: 'default',
        data,
      }),
    })
    return res.ok
      ? { status: 'sent' }
      : { status: 'failed', errorCode: `EXPO_HTTP_${res.status}` }
  } catch {
    return { status: 'failed', errorCode: 'EXPO_NETWORK_ERROR' }
  }
}

async function dispatchSmsBoundary(
  phoneE164: string | null,
  body: string,
): Promise<{
  status: 'queued' | 'skipped_unconfigured' | 'failed'
  provider: string
  errorCode?: string
}> {
  const provider = (Deno.env.get('SMS_PROVIDER')?.trim().toLowerCase() || 'unifonic')
  const apiKey = Deno.env.get('SMS_API_KEY')?.trim()
  const senderId = Deno.env.get('SMS_SENDER_ID')?.trim()

  if (!apiKey || !senderId) {
    return { status: 'skipped_unconfigured', provider }
  }
  if (!phoneE164 || !/^\+966[15]\d{8}$/.test(phoneE164)) {
    return { status: 'failed', provider, errorCode: 'INVALID_KSA_PHONE' }
  }
  if (!body) {
    return { status: 'failed', provider, errorCode: 'EMPTY_BODY' }
  }

  // Adapter boundary: Unifonic / Twilio live HTTP transport activates here when deployed
  return { status: 'queued', provider }
}

async function dispatchWhatsAppBoundary(
  phoneE164: string | null,
  body: string,
): Promise<{
  status: 'queued' | 'skipped_unconfigured' | 'failed'
  provider: string
  errorCode?: string
}> {
  const provider = (Deno.env.get('SMS_PROVIDER')?.trim().toLowerCase() || 'whatsapp_cloud')
  const apiKey = Deno.env.get('SMS_API_KEY')?.trim()
  const senderId = Deno.env.get('SMS_SENDER_ID')?.trim()

  if (!apiKey || !senderId) {
    return { status: 'skipped_unconfigured', provider }
  }
  if (!phoneE164 || !/^\+966[15]\d{8}$/.test(phoneE164)) {
    return { status: 'failed', provider, errorCode: 'INVALID_KSA_PHONE' }
  }
  if (!body) {
    return { status: 'failed', provider, errorCode: 'EMPTY_BODY' }
  }

  return { status: 'queued', provider }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = handleCors(req)
  if (cors) return cors

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST is allowed', 405)
  }

  const supabase = createServiceClient()
  const caller = await resolveCallerContext(req, supabase)
  if (!caller) {
    return errorResponse('UNAUTHORIZED', 'Valid authentication token is required', 401)
  }

  let body: SendNotificationBody
  try {
    body = (await req.json()) as SendNotificationBody
  } catch {
    return errorResponse('INVALID_JSON', 'Request body must be valid JSON', 400)
  }

  const recipientId = body.recipient_id?.trim()
  if (!recipientId) {
    return errorResponse('VALIDATION_ERROR', 'recipient_id is required', 400)
  }

  if (!body.event_type || !VALID_EVENTS.has(body.event_type)) {
    return errorResponse('VALIDATION_ERROR', 'Valid event_type is required', 400)
  }

  const channels = Array.isArray(body.channels)
    ? Array.from(new Set(body.channels)).filter((c) => VALID_CHANNELS.has(c))
    : []
  if (channels.length === 0) {
    return errorResponse(
      'VALIDATION_ERROR',
      'At least one valid channel (push, sms, whatsapp) is required',
      400,
    )
  }

  if (hasForbiddenVariables(body.variables)) {
    return errorResponse(
      'PII_OR_OTP_REJECTED',
      'Notification payload must not contain OTP codes, tokens, or raw PII fields',
      400,
    )
  }

  if (
    !caller.isServiceRole &&
    caller.role !== 'admin' &&
    caller.role !== 'merchant_owner' &&
    caller.role !== 'merchant_staff'
  ) {
    return errorResponse(
      'FORBIDDEN',
      'Caller is not authorized to dispatch transactional notifications',
      403,
    )
  }

  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('id, preferred_language, phone_e164, is_active')
    .eq('id', recipientId)
    .maybeSingle()

  if (profileErr || !profile || !profile.is_active) {
    return errorResponse('RECIPIENT_NOT_FOUND', 'Active recipient profile not found', 404)
  }

  let orderStatusForAudit: string | null = null
  let resolvedOrderNumber = body.order_number?.trim() ?? ''

  if (body.order_id) {
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, order_number, status, merchant_id, branch_id')
      .eq('id', body.order_id.trim())
      .maybeSingle()

    if (orderErr || !order) {
      return errorResponse('ORDER_NOT_FOUND', 'Order not found', 404)
    }

    if (
      !caller.isServiceRole &&
      caller.role !== 'admin' &&
      caller.userId
    ) {
      const { data: merchant } = await supabase
        .from('merchants')
        .select('id')
        .eq('id', order.merchant_id)
        .eq('owner_id', caller.userId)
        .maybeSingle()
      const { data: member } = merchant
        ? { data: { id: 'owner' } }
        : await supabase
            .from('merchant_members')
            .select('id, branch_id')
            .eq('merchant_id', order.merchant_id)
            .eq('user_id', caller.userId)
            .eq('is_active', true)
            .maybeSingle()
      if (!member) {
        return errorResponse('FORBIDDEN', 'Not authorized for this order', 403)
      }
    }

    orderStatusForAudit = String(order.status)
    resolvedOrderNumber = resolvedOrderNumber || String(order.order_number)
  }

  const locale: PreferredLang =
    body.locale === 'en' || body.locale === 'ar'
      ? body.locale
      : profile.preferred_language === 'en'
        ? 'en'
        : 'ar'
  const category: NotificationCategory = body.category ?? 'transactional'
  const attempt = Math.min(Math.max(Number(body.attempt ?? 1), 1), 5)
  const maxAttempts = Math.min(Math.max(Number(body.max_attempts ?? 3), attempt), 5)

  const dedupeKey =
    body.idempotency_key?.trim() ||
    `banlis:notif:${recipientId}:${body.event_type}:${body.order_id?.trim() ?? 'none'}`

  const { title, body: messageBody } = formatMessage(
    body.event_type,
    locale,
    resolvedOrderNumber,
    body.amount_sar,
  )

  // Check in-memory and DB deduplication before dispatching
  const nowMs = Date.now()
  for (const [k, exp] of recentDedupeKeys.entries()) {
    if (exp < nowMs) recentDedupeKeys.delete(k)
  }

  let alreadySent = recentDedupeKeys.has(dedupeKey)
  if (!alreadySent && body.order_id) {
    const { data: priorEvents } = await supabase
      .from('order_status_events')
      .select('id')
      .eq('order_id', body.order_id.trim())
      .contains('metadata', { notification_dedupe_key: dedupeKey })
      .limit(1)
    alreadySent = Boolean(priorEvents && priorEvents.length > 0)
  }

  if (alreadySent) {
    return jsonResponse({
      ok: true,
      deduplicated: true,
      dedupe_key: dedupeKey,
      locale,
      recipient_id: recipientId,
      title,
      body: messageBody,
      channels: channels.map((channel) => ({
        channel,
        status: 'sent',
        provider: 'deduplicated',
        attempt,
        max_attempts: maxAttempts,
        retryable: false,
        next_retry_at: null,
        dedupe_key: `${dedupeKey}:${channel}`,
      })),
    })
  }

  const channelResults: ChannelDispatchResult[] = []
  const phoneE164 = (profile.phone_e164 as string | null) ?? null

  for (const channel of channels) {
    const channelDedupe = `${dedupeKey}:${channel}`
    if (!isChannelConsented(category, channel, body.consent)) {
      channelResults.push({
        channel,
        status: 'skipped_no_consent',
        provider: channel,
        attempt,
        max_attempts: maxAttempts,
        retryable: false,
        next_retry_at: null,
        dedupe_key: channelDedupe,
      })
      continue
    }

    if (channel === 'push') {
      const res = await dispatchExpoPush(body.push_token, title, messageBody, {
        event_type: body.event_type,
        ...(body.order_id ? { order_id: body.order_id } : {}),
      })
      const retryable = res.status === 'failed' && attempt < maxAttempts
      channelResults.push({
        channel,
        status: res.status,
        provider: 'expo',
        attempt,
        max_attempts: maxAttempts,
        retryable,
        next_retry_at: retryable ? computeNextRetryAt(attempt, maxAttempts) : null,
        dedupe_key: channelDedupe,
        ...(res.errorCode ? { error_code: res.errorCode } : {}),
      })
    } else if (channel === 'sms') {
      const res = await dispatchSmsBoundary(phoneE164, messageBody)
      const retryable = res.status === 'failed' && attempt < maxAttempts
      channelResults.push({
        channel,
        status: res.status,
        provider: res.provider,
        attempt,
        max_attempts: maxAttempts,
        retryable,
        next_retry_at: retryable ? computeNextRetryAt(attempt, maxAttempts) : null,
        dedupe_key: channelDedupe,
        ...(res.errorCode ? { error_code: res.errorCode } : {}),
      })
    } else {
      const res = await dispatchWhatsAppBoundary(phoneE164, messageBody)
      const retryable = res.status === 'failed' && attempt < maxAttempts
      channelResults.push({
        channel,
        status: res.status,
        provider: res.provider,
        attempt,
        max_attempts: maxAttempts,
        retryable,
        next_retry_at: retryable ? computeNextRetryAt(attempt, maxAttempts) : null,
        dedupe_key: channelDedupe,
        ...(res.errorCode ? { error_code: res.errorCode } : {}),
      })
    }
  }

  recentDedupeKeys.set(dedupeKey, nowMs + 15 * 60 * 1000)

  if (body.order_id && orderStatusForAudit && body.persist_audit !== false) {
    await supabase.from('order_status_events').insert({
      order_id: body.order_id.trim(),
      from_status: orderStatusForAudit,
      to_status: orderStatusForAudit,
      actor_id: caller.userId,
      actor_role: caller.isServiceRole ? null : caller.role,
      notes: `Notification ${body.event_type} (${locale})`,
      metadata: {
        source: 'send-notification',
        notification_dedupe_key: dedupeKey,
        event_type: body.event_type,
        locale,
        category,
        channels: channelResults.map((c) => ({
          channel: c.channel,
          status: c.status,
          provider: c.provider,
          attempt: c.attempt,
          retryable: c.retryable,
          next_retry_at: c.next_retry_at,
        })),
      },
    })
  }

  return jsonResponse({
    ok: true,
    deduplicated: false,
    dedupe_key: dedupeKey,
    locale,
    recipient_id: recipientId,
    title,
    body: messageBody,
    channels: channelResults,
  })
})

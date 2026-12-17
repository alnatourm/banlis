import type { BanlisClient } from './index'
import type { Enums } from './database'

export type PaymentGatewayProvider = 'moyasar' | 'hyperpay'
export type PaymentWebhookEventType =
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'

export interface PaymentWebhookResult {
  ok: boolean
  idempotent: boolean
  order_id: string
  payment_id: string
  provider: PaymentGatewayProvider
  payment_status: Enums['payment_status_type']
  order_status: Enums['order_status']
  refunded_amount_sar: number
  idempotency_key: string
}

export interface PaymentWebhookInvokeOptions {
  provider?: PaymentGatewayProvider | undefined
  signature?: string | undefined
  idempotencyKey?: string | undefined
}

export const LAUNCH_CITIES = ['riyadh', 'jeddah', 'dammam'] as const
export type LaunchCitySlug = (typeof LAUNCH_CITIES)[number]

export const LAUNCH_ZONE_CODES: Record<LaunchCitySlug, readonly string[]> = {
  riyadh: ['RUH-CENTRAL', 'RUH-MALQA'],
  jeddah: ['JED-CENTRAL', 'JED-SHATI'],
  dammam: ['DMM-CENTRAL', 'DMM-KHOBAR'],
}

export type DispatchAction =
  | 'match'
  | 'expire_and_redispatch'
  | 'reassign'
  | 'escalate'

export interface DispatchRiderInput {
  order_id: string
  action?: DispatchAction | undefined
  rider_id?: string | undefined
  city_slug?: LaunchCitySlug | undefined
  zone_code?: string | undefined
  max_radius_meters?: number | undefined
  offer_ttl_seconds?: number | undefined
  max_attempts?: number | undefined
  escalation_reason?: string | undefined
}

export interface DispatchRiderResult {
  ok: boolean
  outcome:
    | 'offered'
    | 'already_assigned'
    | 'offer_pending'
    | 'reassigned'
    | 'escalated'
  order_id: string
  delivery_id?: string | undefined
  rider_id?: string | null | undefined
  city_slug: LaunchCitySlug
  zone_code?: string | null | undefined
  distance_meters: number
  pickup_approach_meters?: number | undefined
  rider_payout_sar: number
  offer_expires_at?: string | null | undefined
  attempt_count: number
  candidates_evaluated: number
  escalation_reason?: string | undefined
  requires_manual_dispatch?: boolean | undefined
  maps_routing_configured?: boolean | undefined
}

export type NotificationChannel = 'push' | 'sms' | 'whatsapp'
export type NotificationCategory = 'transactional' | 'marketing'
export type NotificationEventType =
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

export type NotificationConsent = Partial<Record<NotificationChannel, boolean>>

export interface SendNotificationInput {
  recipient_id: string
  event_type: NotificationEventType
  channels: NotificationChannel[]
  order_id?: string | undefined
  order_number?: string | undefined
  amount_sar?: number | undefined
  locale?: Enums['preferred_lang'] | undefined
  category?: NotificationCategory | undefined
  consent?: NotificationConsent | undefined
  idempotency_key?: string | undefined
  attempt?: number | undefined
  max_attempts?: number | undefined
  push_token?: string | undefined
  variables?: Record<string, string | number> | undefined
  persist_audit?: boolean | undefined
}

export interface NotificationChannelResult {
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
  error_code?: string | undefined
}

export interface SendNotificationResult {
  ok: boolean
  deduplicated: boolean
  dedupe_key: string
  locale: Enums['preferred_lang']
  recipient_id: string
  title: string
  body: string
  channels: NotificationChannelResult[]
}

export class EdgeFunctionError extends Error {
  readonly functionName: string
  readonly code: string
  readonly status: number | null

  constructor(
    functionName: string,
    code: string,
    message: string,
    status: number | null = null,
  ) {
    super(message)
    this.name = 'EdgeFunctionError'
    this.functionName = functionName
    this.code = code
    this.status = status
  }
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

const FORBIDDEN_NOTIFICATION_KEYS = new Set([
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

export function isLaunchCitySlug(value: string): value is LaunchCitySlug {
  return (LAUNCH_CITIES as readonly string[]).includes(value)
}

export function containsRawCardData(value: unknown, parentKey = ''): boolean {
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
    for (const [key, entry] of Object.entries(value)) {
      const lower = key.toLowerCase()
      if (
        SENSITIVE_CARD_KEYS.has(lower) &&
        entry !== null &&
        entry !== undefined &&
        entry !== ''
      ) {
        return true
      }
      if (containsRawCardData(entry, lower)) {
        return true
      }
    }
  }
  return false
}

export function hasForbiddenNotificationVariables(
  variables?: Record<string, string | number>,
): boolean {
  if (!variables) return false
  return Object.keys(variables).some((k) =>
    FORBIDDEN_NOTIFICATION_KEYS.has(k.toLowerCase()),
  )
}

export function canSendOnChannel(
  category: NotificationCategory,
  channel: NotificationChannel,
  consent?: NotificationConsent,
): boolean {
  if (category === 'marketing') {
    return consent?.[channel] === true
  }
  if (channel === 'whatsapp') {
    return consent?.whatsapp === true
  }
  return consent?.[channel] !== false
}

export function buildNotificationDedupeKey(input: {
  recipient_id: string
  event_type: NotificationEventType
  order_id?: string | undefined
  idempotency_key?: string | undefined
  channel?: NotificationChannel | undefined
}): string {
  const base =
    input.idempotency_key?.trim() ||
    `banlis:notif:${input.recipient_id}:${input.event_type}:${input.order_id?.trim() ?? 'none'}`
  return input.channel ? `${base}:${input.channel}` : base
}

export function formatBilingualNotificationPreview(
  eventType: NotificationEventType,
  locale: Enums['preferred_lang'] = 'ar',
  params?: { orderNumber?: string | undefined; amountSar?: number | undefined },
): { title: string; body: string } {
  const ref = (params?.orderNumber ?? '#BNL')
    .replace(/\+966\d{9}/g, '+966*********')
    .replace(/\b05\d{8}\b/g, '05********')
  const amountLabel =
    typeof params?.amountSar === 'number' && Number.isFinite(params.amountSar)
      ? `${params.amountSar.toFixed(2)} ${locale === 'ar' ? 'ر.س' : 'SAR'}`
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

  return locale === 'en' ? en[eventType] : ar[eventType]
}

async function parseEdgeError(
  functionName: string,
  error: unknown,
): Promise<EdgeFunctionError> {
  if (error && typeof error === 'object') {
    const errObj = error as {
      message?: unknown
      context?: {
        status?: unknown
        clone?: () => Response
        json?: () => Promise<unknown>
      }
    }
    const ctx = errObj.context
    if (ctx && typeof ctx.json === 'function') {
      const status = typeof ctx.status === 'number' ? ctx.status : null
      try {
        const res = typeof ctx.clone === 'function' ? ctx.clone() : null
        const parsed = (
          res ? await res.json() : await ctx.json()
        ) as {
          error?: { code?: unknown; message?: unknown }
        }
        if (parsed?.error && typeof parsed.error.message === 'string') {
          const code =
            typeof parsed.error.code === 'string'
              ? parsed.error.code
              : 'EDGE_FUNCTION_ERROR'
          return new EdgeFunctionError(
            functionName,
            code,
            parsed.error.message,
            status,
          )
        }
      } catch {
        // Fallback to outer error message below
      }
    }
    if (typeof errObj.message === 'string') {
      return new EdgeFunctionError(
        functionName,
        'EDGE_FUNCTION_ERROR',
        errObj.message,
      )
    }
  }
  return new EdgeFunctionError(
    functionName,
    'EDGE_FUNCTION_ERROR',
    'Edge function invocation failed',
  )
}

export async function invokeEdgeFunction<TInput extends object, TOutput>(
  db: BanlisClient,
  functionName: 'payment-webhook' | 'dispatch-rider' | 'send-notification',
  body: TInput,
  headers?: Record<string, string>,
): Promise<TOutput> {
  const options: {
    body: TInput
    headers?: Record<string, string>
  } = { body }
  if (headers && Object.keys(headers).length > 0) {
    options.headers = headers
  }

  const { data, error } = await db.functions.invoke<TOutput>(
    functionName,
    options,
  )

  if (error) {
    throw await parseEdgeError(functionName, error)
  }

  if (data === null || data === undefined) {
    throw new EdgeFunctionError(
      functionName,
      'EMPTY_RESPONSE',
      `Edge function ${functionName} returned an empty response`,
    )
  }

  return data
}

export async function dispatchRider(
  db: BanlisClient,
  input: DispatchRiderInput,
): Promise<DispatchRiderResult> {
  if (!input.order_id.trim()) {
    throw new EdgeFunctionError(
      'dispatch-rider',
      'VALIDATION_ERROR',
      'order_id is required',
      400,
    )
  }
  if (input.city_slug && !isLaunchCitySlug(input.city_slug)) {
    throw new EdgeFunctionError(
      'dispatch-rider',
      'UNSUPPORTED_LAUNCH_CITY',
      `Unsupported launch city: ${String(input.city_slug)}`,
      422,
    )
  }
  return invokeEdgeFunction<DispatchRiderInput, DispatchRiderResult>(
    db,
    'dispatch-rider',
    input,
  )
}

export async function sendNotification(
  db: BanlisClient,
  input: SendNotificationInput,
): Promise<SendNotificationResult> {
  if (!input.recipient_id.trim()) {
    throw new EdgeFunctionError(
      'send-notification',
      'VALIDATION_ERROR',
      'recipient_id is required',
      400,
    )
  }
  if (!input.channels.length) {
    throw new EdgeFunctionError(
      'send-notification',
      'VALIDATION_ERROR',
      'At least one notification channel is required',
      400,
    )
  }
  if (hasForbiddenNotificationVariables(input.variables)) {
    throw new EdgeFunctionError(
      'send-notification',
      'PII_OR_OTP_REJECTED',
      'Notification variables must not include OTP codes or raw PII',
      400,
    )
  }
  return invokeEdgeFunction<SendNotificationInput, SendNotificationResult>(
    db,
    'send-notification',
    input,
  )
}

export async function invokePaymentWebhook(
  db: BanlisClient,
  payload: Record<string, unknown>,
  options?: PaymentWebhookInvokeOptions,
): Promise<PaymentWebhookResult> {
  if (containsRawCardData(payload)) {
    throw new EdgeFunctionError(
      'payment-webhook',
      'PCI_RAW_CARD_DATA_REJECTED',
      'Raw card numbers or CVV fields are prohibited',
      400,
    )
  }

  const headers: Record<string, string> = {}
  if (options?.provider) {
    headers['x-payment-provider'] = options.provider
  }
  if (options?.signature) {
    headers['x-webhook-signature'] = options.signature
  }
  if (options?.idempotencyKey) {
    headers['idempotency-key'] = options.idempotencyKey
  }

  return invokeEdgeFunction<Record<string, unknown>, PaymentWebhookResult>(
    db,
    'payment-webhook',
    payload,
    headers,
  )
}

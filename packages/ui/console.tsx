'use client'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react'
import {
  BANLIS_MEDIA_MAX_BYTES,
  BANLIS_MEDIA_MIME_TYPES,
  createBanlisClient,
  portalTables,
  readPortal,
  settlement,
  transitionOrderStatus,
  uploadMedia,
  validateMediaFile,
  type BanlisClient,
  type Editable,
  type NamedRow,
  type PortalData,
  type PortalRows,
  type Ticket,
} from '@banlis/api-client'
import { demo, labels } from './src/portal'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const client = url && key ? createBanlisClient(url, key) : null

type Translate = (ar: string, en: string) => string

export function useConsole(admin: boolean) {
  const [ar, language] = useState(true),
    [live, mode] = useState(!!client),
    [data, set] = useState<PortalData | null>(() => (client ? null : demo())),
    [user, identify] = useState(''),
    [error, fail] = useState(false),
    [busy, lock] = useState(false),
    [page, go] = useState(0),
    [now, tick] = useState(0)
  const epoch = useRef(0)
  const t: Translate = (a, e) => (ar ? a : e)
  const name = (r?: NamedRow) => (r ? t(r.name_ar, r.name_en) : '—')
  const status = (s: string) => t(labels[s] ?? s, s.replaceAll('_', ' '))
  const money = (n: number) => n.toFixed(2) + t(' ر.س', ' SAR')

  useEffect(() => {
    document.documentElement.dir = ar ? 'rtl' : 'ltr'
    document.documentElement.lang = ar ? 'ar' : 'en'
  }, [ar])

  useEffect(() => {
    tick(Date.now())
    const timer = setInterval(() => tick(Date.now()), 15000)
    const sub = client?.auth.onAuthStateChange((_, session) =>
      identify(session?.user.id ?? ''),
    )
    return () => {
      clearInterval(timer)
      sub?.data.subscription.unsubscribe()
    }
  }, [])

  async function refresh() {
    if (!live || !client || !user) return
    const id = ++epoch.current
    try {
      const next = await readPortal(client, user, admin)
      if (id === epoch.current) {
        set(next)
        fail(false)
      }
    } catch {
      if (id === epoch.current) {
        set(null)
        fail(true)
      }
    }
  }

  useEffect(() => {
    epoch.current++
    fail(false)
    set(live ? null : demo(Date.now()))
    if (!live || !user) return
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, 30000)
    return () => {
      epoch.current++
      clearInterval(timer)
    }
  }, [live, user])

  async function run(action: () => Promise<void>) {
    if (busy) return
    lock(true)
    fail(false)
    try {
      await action()
      await refresh()
    } catch {
      fail(true)
    } finally {
      lock(false)
    }
  }

  function save<K extends Editable>(
    table: K,
    row: PortalRows[K],
    patch: Partial<PortalRows[K]>,
    insert = false,
  ) {
    return run(async () => {
      if (live && client) {
        const q = portalTables(client).from(table)
        const result = await (
          insert
            ? q.insert(row as Parameters<typeof q.insert>[0])
            : q
                .update(patch as Parameters<typeof q.update>[0])
                .filter('id', 'eq', row.id)
        )
          .select('id')
          .single()
        if (result.error) throw result.error
      } else
        set(
          (d) =>
            d && {
              ...d,
              [table]: insert
                ? [...d[table], row]
                : d[table].map((r) =>
                    r.id === row.id ? { ...r, ...patch } : r,
                  ),
            },
        )
    })
  }

  function link(
    menu_item_id: string,
    modifier_group_id: string,
    remove: boolean,
  ) {
    const pair = { menu_item_id, modifier_group_id }
    return run(async () => {
      if (live && client) {
        const q = portalTables(client).from('menu_item_modifier_groups')
        const result = await (remove ? q.delete().match(pair) : q.insert(pair))
          .select()
          .single()
        if (result.error) throw result.error
      } else
        set(
          (d) =>
            d && {
              ...d,
              menu_item_modifier_groups: remove
                ? d.menu_item_modifier_groups.filter(
                    (x) =>
                      x.menu_item_id !== menu_item_id ||
                      x.modifier_group_id !== modifier_group_id,
                  )
                : [...d.menu_item_modifier_groups, pair],
            },
        )
    })
  }

  function move(o: Ticket, next: Ticket['status'], reason = '') {
    if ((next === 'refunded' || next === 'cancelled') && !reason.trim()) return
    return run(async () => {
      if (live && client) {
        const result = await transitionOrderStatus(
          client,
          o.id,
          next,
          reason.trim() || undefined,
        )
        if (result.error) throw result.error
      } else
        set(
          (d) =>
            d && {
              ...d,
              orders: d.orders.map((r) =>
                r.id === o.id
                  ? {
                      ...r,
                      status: next,
                      payment_status:
                        next === 'refunded' ? 'refunded' : r.payment_status,
                    }
                  : r,
              ),
              order_status_events: [
                ...d.order_status_events,
                {
                  id: crypto.randomUUID(),
                  order_id: o.id,
                  to_status: next,
                  notes: reason,
                  created_at: new Date().toISOString(),
                },
              ],
            },
        )
    })
  }

  function frame(tabs: string[], body: ReactNode, banner?: ReactNode) {
    return (
      <>
        <header className="console-header">
          <div className="console-header-inner">
            <div className="brand-group">
              <span className="brand-pill">{t('بانليس', 'Banlis')}</span>
              <span className="role-badge">
                {admin
                  ? t('إدارة المنصة', 'Operations')
                  : t('بوابة التاجر', 'Merchant')}
              </span>
            </div>
            <div className="console-header-actions">
              <span className={`mode-pill ${live ? 'is-live' : 'is-demo'}`}>
                {live
                  ? t('مباشر · تحديث كل ٣٠ ثانية', 'Live · 30s refresh')
                  : t('تجريبي · التغييرات مؤقتة', 'Demo · temporary changes')}
              </span>
              {live && user && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={refresh}
                  >
                    {t('تحديث', 'Refresh')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => client?.auth.signOut()}
                  >
                    {t('خروج', 'Sign out')}
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                disabled={!client || busy}
                onClick={() => {
                  set(null)
                  go(0)
                  mode(!live)
                }}
              >
                {live
                  ? t('عرض تجريبي', 'Demo')
                  : client
                    ? t('الوضع المباشر', 'Live')
                    : t('المباشر غير مهيأ', 'Live unavailable')}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => language(!ar)}
              >
                {t('English', 'العربية')}
              </button>
            </div>
          </div>
        </header>
        <main>
          {error && (
            <p role="alert" className="danger-alert">
              {t(
                'تعذر التحقق أو التحديث. راجع الصلاحيات والبيانات ثم حدّث الصفحة.',
                'Access or update failed. Check permissions and values, then refresh.',
              )}
            </p>
          )}
          {live && !user ? (
            <article className="portal-card">
              <h2>{t('تسجيل الدخول', 'Sign in')}</h2>
              <form
                className="form-grid"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  void run(async () => {
                    const r = await client!.auth.signInWithPassword({
                      email: String(f.get('email')),
                      password: String(f.get('password')),
                    })
                    if (r.error) throw r.error
                  })
                }}
              >
                <label>
                  {t('البريد الإلكتروني', 'Email')}
                  <input
                    required
                    name="email"
                    type="email"
                    autoComplete="username"
                  />
                </label>
                <label>
                  {t('كلمة المرور', 'Password')}
                  <input
                    required
                    name="password"
                    type="password"
                    autoComplete="current-password"
                  />
                </label>
                <div className="form-actions">
                  <button className="btn btn-primary">
                    {t('دخول', 'Sign in')}
                  </button>
                </div>
              </form>
            </article>
          ) : data ? (
            <>
              <nav className="console-nav" aria-label={t('التنقل', 'Navigation')}>
                {tabs.map((x, i) => (
                  <button
                    key={i}
                    type="button"
                    className="console-tab"
                    aria-pressed={page === i}
                    onClick={() => go(i)}
                  >
                    {x}
                  </button>
                ))}
              </nav>
              <fieldset disabled={busy} key={String(live) + user}>
                {banner}
                <h1>{tabs[page]}</h1>
                {body}
              </fieldset>
            </>
          ) : (
            !error && <p>{t('جار التحميل…', 'Loading…')}</p>
          )}
        </main>
      </>
    )
  }

  return {
    t,
    name,
    money,
    status,
    frame,
    page,
    go,
    save,
    move,
    data,
    now,
    link,
    ar,
    live,
    client: client as BanlisClient | null,
  }
}

export type Console = ReturnType<typeof useConsole>

export function normalizeImageUrl(
  value: FormDataEntryValue | string | null | undefined,
): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

export function monogram(label?: string): string {
  const clean = label?.trim() ?? ''
  if (!clean) return '🏪'
  return clean.slice(0, 2).toUpperCase()
}

export type ImageMediaTarget =
  | { kind: 'merchant-logo' | 'merchant-cover'; merchantId: string }
  | { kind: 'menu-item'; branchId: string; itemId: string }

export type ImageFieldProps = {
  name: string
  label: string
  value: string | null | undefined
  shape: 'square' | 'circle' | 'cover'
  target: ImageMediaTarget
  fallbackLabel?: string | undefined
  onChange?: ((url: string | null) => void) | undefined
  c: Console
}

export function ImageField({
  name,
  label,
  value,
  shape,
  target,
  fallbackLabel,
  onChange,
  c,
}: ImageFieldProps) {
  const { t } = c
  const [currentUrl, setCurrentUrl] = useState<string | null>(value ?? null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [demoPreview, setDemoPreview] = useState(
    Boolean(value?.startsWith('blob:')),
  )
  const [imgError, setImgError] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const inputId = useId()

  useEffect(() => {
    setCurrentUrl(value ?? null)
    setImgError(false)
    setDemoPreview(Boolean(value?.startsWith('blob:')))
  }, [value])

  const maxMb = Math.round(BANLIS_MEDIA_MAX_BYTES / (1024 * 1024))
  const aspectHint = shape === 'cover' ? '16:9' : '1:1'

  function updateUrl(next: string | null, isDemoBlob = false) {
    setCurrentUrl(next)
    setImgError(false)
    setDemoPreview(isDemoBlob)
    setUploadError(null)
    onChange?.(next)
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadError(null)

    try {
      validateMediaFile({ size: file.size, type: file.type })
    } catch {
      setUploadError(
        t(
          `يرجى اختيار صورة PNG أو JPG أو WebP بحجم لا يتجاوز ${maxMb} ميجابايت.`,
          `Choose a PNG, JPG, or WebP image up to ${maxMb} MB.`,
        ),
      )
      e.target.value = ''
      return
    }

    if (c.live && c.client) {
      setUploading(true)
      try {
        const uploaded = await uploadMedia(c.client, {
          ...target,
          file,
        })
        updateUrl(uploaded.publicUrl, false)
      } catch {
        setUploadError(
          t(
            'تعذر رفع الصورة. تحقق من الاتصال والصلاحيات ثم أعد المحاولة.',
            'Failed to upload image. Check permissions and try again.',
          ),
        )
      } finally {
        setUploading(false)
      }
      return
    }

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const localUrl = URL.createObjectURL(file)
      updateUrl(localUrl, true)
    }
  }

  const fallbackGlyph =
    shape === 'circle'
      ? monogram(fallbackLabel)
      : shape === 'cover'
        ? '🏪'
        : '🍽️'

  return (
    <div className="image-field">
      <input type="hidden" name={name} value={currentUrl ?? ''} />
      <div
        className={`image-field-preview image-field-preview--${shape}`}
        aria-label={label}
      >
        {currentUrl && !imgError ? (
          <img
            src={currentUrl}
            alt={label}
            onError={() => setImgError(true)}
          />
        ) : (
          <span aria-hidden="true">{fallbackGlyph}</span>
        )}
      </div>
      <div className="image-field-body">
        <div className="image-field-title">{label}</div>
        <div className="image-field-actions">
          <input
            ref={fileRef}
            id={inputId}
            className="image-field-file-input"
            type="file"
            accept={BANLIS_MEDIA_MIME_TYPES.join(',')}
            disabled={uploading}
            onChange={(e) => void handleFileChange(e)}
          />
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            {uploading
              ? t('جارٍ الرفع…', 'Uploading…')
              : t('رفع صورة', 'Upload')}
          </button>
          {currentUrl && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={uploading}
              onClick={() => {
                if (fileRef.current) fileRef.current.value = ''
                updateUrl(null, false)
              }}
            >
              × {t('إزالة', 'Clear')}
            </button>
          )}
        </div>
        <label>
          {t('رابط الصورة (HTTPS)', 'HTTPS URL')}
          <input
            type={currentUrl?.startsWith('blob:') ? 'text' : 'url'}
            dir="ltr"
            placeholder="https://..."
            value={currentUrl ?? ''}
            onChange={(e) => {
              const next = normalizeImageUrl(e.target.value)
              updateUrl(next, Boolean(next?.startsWith('blob:')))
            }}
          />
        </label>
        <div className="image-field-hint">
          {`PNG / JPG / WebP · ${t(`الحد الأقصى ${maxMb} ميجابايت`, `Max ${maxMb} MB`)} · ${t('المقاس المقترح', 'Recommended')} ${aspectHint}`}
          {demoPreview && ` · ${t('معاينة تجريبية', 'Demo preview')}`}
        </div>
        {uploadError && (
          <div role="alert" className="image-field-error">
            {uploadError}
          </div>
        )}
      </div>
    </div>
  )
}

export function History({ c, o }: { c: Console; o: Ticket }) {
  const { t, data: d, status } = c
  return (
    <>
      {o.customer_notes && <p>{o.customer_notes}</p>}
      {d?.order_items
        .filter((i) => i.order_id === o.id)
        .map((i) => (
          <p key={i.id}>
            {i.quantity} × {t(i.item_name_ar, i.item_name_en)}{' '}
            {i.special_instructions}
            {d.order_item_modifiers
              .filter((m) => m.order_item_id === i.id)
              .map((m) => (
                <small key={m.id}>
                  {' '}
                  + {m.quantity} × {t(m.option_name_ar, m.option_name_en)}
                </small>
              ))}
          </p>
        ))}
      <details>
        <summary>{t('سجل الطلب', 'Order history')}</summary>
        {o.created_at} · {status(o.payment_status)}
        {d?.order_status_events
          .filter((e) => e.order_id === o.id)
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((e) => (
            <p key={e.id}>
              {e.created_at} · {status(e.to_status)} {e.notes}
            </p>
          ))}
      </details>
    </>
  )
}

export function Ledger({ orders, c }: { orders: Ticket[]; c: Console }) {
  const { money, t, name, data } = c
  const rows = orders.filter(
    (o) => o.status === 'delivered' && o.payment_status === 'captured',
  )
  const sum = (fn: (o: Ticket) => number) =>
    money(rows.reduce((s, o) => s + Math.round(fn(o) * 100), 0) / 100)
  return (
    <article className="portal-card">
      <h2>
        {t('صافي مستحقات التجار التقديرية', 'Estimated merchant proceeds')} ·{' '}
        {sum(settlement)}
      </h2>
      <p>
        {t(
          'طلبات مسلّمة ومدفوعة فقط، بعد الخصم والعمولة. لا يؤكد التحويل البنكي.',
          'Captured deliveries after discounts and commission. Bank transfer unconfirmed.',
        )}
      </p>
      <p>
        {t('إجمالي العمولة', 'Total commission')} ·{' '}
        {sum((o) => o.commission_amount_sar)}
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {[
                t('الطلب', 'Order'),
                t('الفرع', 'Branch'),
                t('العمولة', 'Commission'),
                t('الصافي', 'Net'),
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td>{o.order_number}</td>
                <td>
                  {name(
                    data?.merchant_branches.find((b) => b.id === o.branch_id),
                  )}
                </td>
                <td>{money(o.commission_amount_sar)}</td>
                <td>{money(settlement(o))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  )
}

export function Names() {
  return (
    <>
      <label>
        العربية
        <input required name="ar" dir="rtl" pattern=".*\S.*" />
      </label>
      <label>
        English
        <input required name="en" dir="ltr" pattern=".*\S.*" />
      </label>
    </>
  )
}

export const names = (f: FormData, id = crypto.randomUUID()) => ({
  name_ar: String(f.get('ar')).trim(),
  name_en: String(f.get('en')).trim(),
  id,
})

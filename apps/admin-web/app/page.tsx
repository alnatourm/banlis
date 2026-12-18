'use client'
import { useEffect, useState } from 'react'
import {
  History,
  ImageField,
  Ledger,
  Names,
  monogram,
  names,
  normalizeImageUrl,
  useConsole,
  type Console,
} from '@banlis/ui/console'
import { approvable, overdue, refundable, validFees } from '../domain'

const CITY_COORDS: Record<string, string> = {
  Riyadh: '24.7136° N, 46.6753° E',
  Jeddah: '21.4858° N, 39.1925° E',
  Dammam: '26.4207° N, 50.0888° E',
}

function MediaThumb({
  src,
  alt,
  className,
  fallback,
}: {
  src: string | null | undefined
  alt: string
  className: string
  fallback: string
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])
  return (
    <div className={className} aria-label={alt}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            borderRadius: 'inherit',
            display: 'block',
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{fallback}</span>
      )}
    </div>
  )
}

export default function Admin() {
  const c = useConsole(true),
    { t, data: d, frame, name, status, page, now, money, move, save } = c
  const [city, choose] = useState(''),
    [query, search] = useState(''),
    [state, filter] = useState('')
  const orders = d?.orders.filter((o) => !city || city === o.city_id) ?? []
  const today = new Date(now + 10800000).toISOString().slice(0, 10)
  const enabled = (active: boolean) =>
    active ? t('إيقاف', 'Disable') : t('تفعيل', 'Enable')

  const activeOrders = orders.filter(
    (o) => !['delivered', 'cancelled', 'refunded'].includes(o.status),
  )
  const lateOrders = activeOrders.filter((o) => overdue(o, now))
  const onlineRiders =
    d?.rider_profiles.filter(
      (r) =>
        (!city || r.city_id === city) &&
        r.is_active &&
        r.availability === 'online',
    ) ?? []
  const activeBranches =
    d?.merchant_branches.filter(
      (b) => (!city || b.city_id === city) && b.is_active,
    ) ?? []

  return frame(
    [
      t('نظرة عامة', 'Overview'),
      t('الطلبات والنزاعات', 'Orders & disputes'),
      t('التجار والفروع', 'Partners'),
      t('المناديب', 'Fleet'),
      t('المناطق والرسوم', 'Zones & fees'),
      t('العروض', 'Promotions'),
      t('التسويات', 'Settlements'),
    ],
    d && (
      <>
        {[0, 1, 3, 4, 6].includes(page) && (
          <div className="row">
            <label>
              {t('المدينة', 'City')}
              <select value={city} onChange={(e) => choose(e.target.value)}>
                <option value="">{t('كل المدن', 'All cities')}</option>
                {d.cities.map((x) => (
                  <option key={x.id} value={x.id}>
                    {name(x)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {page === 0 && (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <span className="kpi-label">
                  {t('الطلبات النشطة', 'Active orders')}
                </span>
                <span className="kpi-value">{activeOrders.length}</span>
              </div>
              <div
                className={`kpi-card ${lateOrders.length > 0 ? 'is-alert' : ''}`}
              >
                <span className="kpi-label">
                  {t('تنبيهات SLA المتأخرة', 'Late SLA alerts')}
                </span>
                <div className="row-between">
                  <span className="kpi-value">{lateOrders.length}</span>
                  <span
                    className={`badge ${lateOrders.length > 0 ? 'badge-closed' : 'badge-open'}`}
                  >
                    {lateOrders.length > 0
                      ? t('تجاوز SLA', 'SLA breach')
                      : t('ضمن الوقت', 'On track')}
                  </span>
                </div>
              </div>
              <div className="kpi-card is-emerald">
                <span className="kpi-label">
                  {t('المناديب المتصلون', 'Online riders')}
                </span>
                <span className="kpi-value">{onlineRiders.length}</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">
                  {t('الفروع النشطة', 'Active branches')}
                </span>
                <span className="kpi-value">{activeBranches.length}</span>
              </div>
            </div>

            <section
              className="ops-map-shell"
              aria-label={t('خريطة العمليات المباشرة', 'Live Ops Map')}
            >
              <div className="row-between">
                <div>
                  <h2 style={{ margin: 0 }}>
                    {t('خريطة العمليات المباشرة', 'Live Ops Map')}
                  </h2>
                  <small style={{ color: '#475569' }}>
                    {t(
                      'توزيع الفروع النشطة والمناديب وتنبيهات التأخير حسب المدينة',
                      'Active branches, rider availability, and SLA alerts by city',
                    )}
                  </small>
                </div>
                <div className="ops-map-legend">
                  <span className="badge badge-open">
                    <span
                      className="ops-legend-dot"
                      style={{ background: '#0B5D4B' }}
                    />
                    {t('متصل', 'Online')}
                  </span>
                  <span className="badge badge-busy">
                    <span
                      className="ops-legend-dot"
                      style={{ background: '#F59E0B' }}
                    />
                    {t('مشغول', 'Busy')}
                  </span>
                  <span className="badge badge-closed">
                    <span
                      className="ops-legend-dot"
                      style={{ background: '#991B1B' }}
                    />
                    {t('متأخر', 'Late')}
                  </span>
                </div>
              </div>

              <div className="ops-map-canvas">
                {d.cities
                  .filter((x) => !city || city === x.id)
                  .map((x) => {
                    const localActive = d.orders.filter(
                      (o) =>
                        o.city_id === x.id &&
                        !['delivered', 'cancelled', 'refunded'].includes(
                          o.status,
                        ),
                    )
                    const localLate = localActive.filter((o) =>
                      overdue(o, now),
                    ).length
                    const localOnline = d.rider_profiles.filter(
                      (r) =>
                        r.city_id === x.id &&
                        r.is_active &&
                        r.availability === 'online',
                    ).length
                    const localBusy = d.rider_profiles.filter(
                      (r) =>
                        r.city_id === x.id &&
                        r.is_active &&
                        r.availability === 'busy',
                    ).length
                    const localBranches = d.merchant_branches.filter(
                      (b) => b.city_id === x.id && b.is_active,
                    ).length
                    return (
                      <div
                        key={x.id}
                        className={`ops-city-node ${localLate > 0 ? 'has-late' : ''}`}
                      >
                        <div className="row-between">
                          <strong>{name(x)}</strong>
                          <span className="badge badge-info" dir="ltr">
                            {CITY_COORDS[x.name_en] ?? 'KSA'}
                          </span>
                        </div>
                        <div className="row" style={{ margin: 0, gap: 6 }}>
                          <span className="badge badge-open">
                            {localOnline} {t('متصل', 'online')}
                          </span>
                          <span className="badge badge-busy">
                            {localBusy} {t('مشغول', 'busy')}
                          </span>
                          <span
                            className={`badge ${localLate > 0 ? 'badge-closed' : 'badge-neutral'}`}
                          >
                            {localLate} {t('متأخر', 'late')}
                          </span>
                        </div>
                        <div className="row-between">
                          <small style={{ color: '#475569' }}>
                            {localBranches} {t('فروع نشطة', 'active branches')}
                          </small>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => {
                              choose(x.id)
                              search('')
                              filter('')
                              c.go(1)
                            }}
                          >
                            {t('فتح الطلبات', 'Open orders')}
                          </button>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </section>

            <div className="grid">
              {d.cities
                .filter((x) => !city || city === x.id)
                .map((x) => {
                  const local = d.orders.filter((o) => o.city_id === x.id),
                    active = local.filter(
                      (o) =>
                        !['delivered', 'cancelled', 'refunded'].includes(
                          o.status,
                        ),
                    ),
                    late = active.filter((o) => overdue(o, now)).length,
                    riders = d.rider_profiles.filter(
                      (r) =>
                        r.city_id === x.id &&
                        r.is_active &&
                        r.availability === 'online',
                    ).length,
                    branches = d.merchant_branches.filter(
                      (b) => b.city_id === x.id && b.is_active,
                    ).length
                  return (
                    <article key={x.id}>
                      <div className="row-between">
                        <h2>{name(x)}</h2>
                        <span className="badge badge-brand">
                          {active.length} {t('طلبات نشطة', 'active')}
                        </span>
                      </div>
                      <div className="kpi-row">
                        <span>{t('متأخر', 'Late')}</span>
                        <span
                          className={`badge ${late > 0 ? 'badge-closed' : 'badge-open'}`}
                        >
                          {late}
                        </span>
                      </div>
                      <div className="kpi-row">
                        <span>{t('مناديب متصلون', 'Online riders')}</span>
                        <b>{riders}</b>
                      </div>
                      <div className="kpi-row">
                        <span>{t('فروع نشطة', 'Active branches')}</span>
                        <b>{branches}</b>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-block"
                        onClick={() => {
                          choose(x.id)
                          search('')
                          filter('')
                          c.go(1)
                        }}
                      >
                        {t('عرض الطلبات', 'View orders')}
                      </button>
                    </article>
                  )
                })}
            </div>
          </>
        )}

        {page === 1 && (
          <>
            <div className="form-grid">
              <label>
                {t('رقم الطلب أو الفرع', 'Order or branch')}
                <input value={query} onChange={(e) => search(e.target.value)} />
              </label>
              <label>
                {t('حالة الطلب', 'Status')}
                <select value={state} onChange={(e) => filter(e.target.value)}>
                  <option value="">{t('الكل', 'All')}</option>
                  <option value="late">{t('متأخر', 'Late')}</option>
                  {Array.from(new Set(d.orders.map((o) => o.status))).map(
                    (s) => (
                      <option key={s} value={s}>
                        {status(s)}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
            <div className="grid">
              {orders.map((o) => {
                const branch = name(
                    d.merchant_branches.find((b) => b.id === o.branch_id),
                  ),
                  late = overdue(o, now)
                if (
                  (state && !(state === 'late' ? late : state === o.status)) ||
                  !(o.order_number + ' ' + branch)
                    .toLowerCase()
                    .includes(query.toLowerCase())
                )
                  return null
                return (
                  <article key={o.id}>
                    <div className="row-between">
                      <b>
                        {o.order_number} · {branch}
                      </b>
                      {late && (
                        <span className="badge badge-closed">
                          {t('متأخر', 'Late')}
                        </span>
                      )}
                    </div>
                    <h3 className="tabular-price">
                      {status(o.status)} · {money(o.total_sar)}
                    </h3>
                    <p>
                      {t('موعد التوصيل', 'Delivery SLA')} ·{' '}
                      {o.estimated_delivery_at
                        ? new Date(o.estimated_delivery_at).toISOString()
                        : '—'}
                    </p>
                    <History c={c} o={o} />
                    {refundable(o) && (
                      <details>
                        <summary>
                          {t(
                            'تسوية النزاع واسترداد المتبقي',
                            'Resolve dispute & refund balance',
                          )}
                        </summary>
                        <p>
                          {t(
                            'سيتم تسجيل الاسترداد بالكامل. تحقّق من بوابة الدفع الخارجية بشكل منفصل.',
                            'Records a full refund. Verify external payment processing separately.',
                          )}
                        </p>
                        <form
                          className="form-grid"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void move(
                              o,
                              'refunded',
                              String(
                                new FormData(e.currentTarget).get('reason'),
                              ),
                            )
                          }}
                        >
                          <label className="form-span-full">
                            {t('سبب النزاع', 'Dispute reason')}
                            <input required pattern=".*\S.*" name="reason" />
                          </label>
                          <div className="form-actions">
                            <button className="btn btn-danger">
                              {t('تأكيد الاسترداد', 'Confirm refund')}
                            </button>
                          </div>
                        </form>
                      </details>
                    )}
                  </article>
                )
              })}
            </div>
          </>
        )}

        {page === 2 && <Partners c={c} />}

        {page === 3 && (
          <div className="grid">
            {d.rider_profiles
              .filter((r) => !city || r.city_id === city)
              .map((r) => (
                <article key={r.id}>
                  <div className="row-between">
                    <b>
                      {name(d.cities.find((x) => x.id === r.city_id))} ·{' '}
                      {r.id.slice(0, 8)}
                    </b>
                    <span
                      className={`badge ${r.availability === 'online' ? 'badge-open' : r.availability === 'busy' ? 'badge-busy' : 'badge-neutral'}`}
                    >
                      {status(r.availability)}
                    </span>
                  </div>
                  <h3>{status(r.kyc_status)}</h3>
                  <p>
                    {t('انتهاء الرخصة', 'License expires')} ·{' '}
                    {r.license_expiry_date ?? '—'}
                  </p>
                  <p>
                    {t('انتهاء الهوية', 'ID expires')} ·{' '}
                    {r.iqama_expiry_date ?? '—'}
                  </p>
                  {['pending', 'under_review'].includes(r.kyc_status) && (
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!approvable(r, today)}
                        onClick={() =>
                          save('rider_profiles', r, {
                            kyc_status: 'approved',
                            is_active: true,
                          })
                        }
                      >
                        {t('اعتماد الهوية', 'Approve KYC')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() =>
                          save('rider_profiles', r, {
                            kyc_status: 'rejected',
                            is_active: false,
                            availability: 'offline',
                          })
                        }
                      >
                        {t('رفض', 'Reject')}
                      </button>
                    </div>
                  )}
                </article>
              ))}
          </div>
        )}

        {page === 4 &&
          d.delivery_zones
            .filter((z) => !city || z.city_id === city)
            .map((z) => (
              <article key={JSON.stringify(z)} className="portal-card">
                <div className="row-between">
                  <h2>
                    {name(z)} · {name(d.cities.find((x) => x.id === z.city_id))}
                  </h2>
                  <button
                    type="button"
                    className={`btn btn-sm ${z.is_active ? 'btn-danger' : 'btn-secondary'}`}
                    onClick={() =>
                      save('delivery_zones', z, { is_active: !z.is_active })
                    }
                  >
                    {enabled(z.is_active)}
                  </button>
                </div>
                <form
                  className="form-grid"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget),
                      base = Number(f.get('base')),
                      km = Number(f.get('km')),
                      surge = Number(f.get('surge'))
                    if (validFees(base, km, surge))
                      void save('delivery_zones', z, {
                        base_delivery_fee_sar: base,
                        per_km_fee_sar: km,
                        surge_multiplier: surge,
                      })
                  }}
                >
                  <label>
                    {t('الأساس', 'Base')} SAR
                    <input
                      type="number"
                      name="base"
                      min="0"
                      step=".01"
                      required
                      defaultValue={z.base_delivery_fee_sar}
                    />
                  </label>
                  <label>
                    SAR / km
                    <input
                      type="number"
                      name="km"
                      min="0"
                      step=".01"
                      required
                      defaultValue={z.per_km_fee_sar}
                    />
                  </label>
                  <label>
                    {t('معامل الذروة', 'Surge multiplier')}
                    <input
                      type="number"
                      name="surge"
                      min="1"
                      max="99.99"
                      step=".01"
                      required
                      defaultValue={z.surge_multiplier}
                    />
                  </label>
                  <div className="form-actions">
                    <button className="btn btn-primary">
                      {t('حفظ', 'Save')}
                    </button>
                  </div>
                </form>
              </article>
            ))}

        {page === 5 &&
          d.promo_codes.map((p) => (
            <article key={JSON.stringify(p)} className="portal-card">
              <div className="row-between">
                <h2>
                  {p.code} ·{' '}
                  {p.city_id
                    ? name(d.cities.find((x) => x.id === p.city_id))
                    : t('كل المدن', 'All cities')}
                </h2>
                <button
                  type="button"
                  className={`btn btn-sm ${p.is_active ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={() =>
                    save('promo_codes', p, { is_active: !p.is_active })
                  }
                >
                  {enabled(p.is_active)}
                </button>
              </div>
              <form
                className="form-grid"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  void save('promo_codes', p, {
                    discount_value: Number(f.get('discount')),
                    min_order_sar: Number(f.get('min')),
                  })
                }}
              >
                {p.discount_type === 'free_delivery' ? (
                  <span className="badge badge-open">
                    {t('توصيل مجاني', 'Free delivery')}
                  </span>
                ) : (
                  <label>
                    {t('الخصم', 'Discount')}{' '}
                    {p.discount_type === 'percentage' ? '%' : 'SAR'}
                    <input
                      required
                      name="discount"
                      type="number"
                      min=".01"
                      max={p.discount_type === 'percentage' ? 100 : undefined}
                      step=".01"
                      defaultValue={p.discount_value}
                    />
                  </label>
                )}
                <label>
                  {t('الحد الأدنى', 'Minimum')} SAR
                  <input
                    required
                    type="number"
                    min="0"
                    step=".01"
                    name="min"
                    defaultValue={p.min_order_sar}
                  />
                </label>
                <div className="form-actions">
                  <button className="btn btn-primary">
                    {t('حفظ', 'Save')}
                  </button>
                </div>
              </form>
            </article>
          ))}

        {page === 6 && <Ledger c={c} orders={orders} />}
      </>
    ),
  )
}

function RegisterMerchantForm({ c }: { c: Console }) {
  const { t, save } = c
  const [draftMerchantId, setDraftMerchantId] = useState(() =>
    crypto.randomUUID(),
  )

  return (
    <form
      key={draftMerchantId}
      className="form-grid"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const f = new FormData(form)
        const id = draftMerchantId
        void save(
          'merchants',
          {
            ...names(f, id),
            owner_id: String(f.get('owner')),
            slug: String(f.get('slug')),
            logo_url: normalizeImageUrl(f.get('logo_url')),
            cover_url: normalizeImageUrl(f.get('cover_url')),
            is_verified: false,
            is_active: false,
            vat_registration_number: String(f.get('vat')) || null,
          },
          {},
          true,
        )
        setDraftMerchantId(crypto.randomUUID())
        form.reset()
      }}
    >
      <Names />
      <label>
        {t('معرّف المالك', 'Owner UUID')}
        <input name="owner" required />
      </label>
      <label>
        {t('الاسم المختصر', 'Slug')}
        <input name="slug" required pattern="[a-z0-9\-]+" />
      </label>
      <label>
        {t('الرقم الضريبي', 'VAT ID')}
        <input name="vat" pattern="3[0-9]{13}3" />
      </label>
      <div className="form-span-full">
        <ImageField
          name="logo_url"
          shape="circle"
          label={t('شعار التاجر', 'Merchant Logo')}
          value={null}
          target={{ kind: 'merchant-logo', merchantId: draftMerchantId }}
          c={c}
        />
      </div>
      <div className="form-span-full">
        <ImageField
          name="cover_url"
          shape="cover"
          label={t('صورة الغلاف (16:9)', 'Merchant Cover (16:9)')}
          value={null}
          target={{ kind: 'merchant-cover', merchantId: draftMerchantId }}
          c={c}
        />
      </div>
      <div className="form-actions">
        <button className="btn btn-primary">{t('تسجيل', 'Register')}</button>
      </div>
    </form>
  )
}

function Partners({ c }: { c: Console }) {
  const { name, t, save } = c,
    d = c.data!
  return (
    <>
      <article className="portal-card">
        <details>
          <summary>{t('تسجيل تاجر', 'Register merchant')}</summary>
          <RegisterMerchantForm c={c} />
        </details>
      </article>
      {d.merchants.map((m) => (
        <article key={m.id} className="portal-card">
          <div className="row-between">
            <div className="merchant-brand-preview">
              <MediaThumb
                src={m.logo_url}
                alt={name(m)}
                className="merchant-logo-sm"
                fallback={monogram(name(m))}
              />
              <MediaThumb
                src={m.cover_url}
                alt={name(m)}
                className="merchant-cover-sm"
                fallback="🏪"
              />
              <div>
                <h2 style={{ margin: 0 }}>{name(m)}</h2>
                <small style={{ color: '#475569' }}>
                  {t('الرقم الضريبي', 'VAT ID')} ·{' '}
                  {m.vat_registration_number ?? '—'}
                </small>
              </div>
            </div>
            {m.is_verified && m.is_active ? (
              <span className="badge badge-open">{t('معتمد', 'Approved')}</span>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  save('merchants', m, { is_verified: true, is_active: true })
                }
              >
                {t('اعتماد التاجر', 'Approve merchant')}
              </button>
            )}
          </div>

          <details>
            <summary>{t('تعديل الصور والهوية', 'Edit branding')}</summary>
            <form
              key={m.id + String(m.logo_url) + String(m.cover_url)}
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                void save('merchants', m, {
                  logo_url: normalizeImageUrl(f.get('logo_url')),
                  cover_url: normalizeImageUrl(f.get('cover_url')),
                })
              }}
            >
              <div className="form-span-full">
                <ImageField
                  name="logo_url"
                  shape="circle"
                  label={t('شعار التاجر', 'Merchant Logo')}
                  value={m.logo_url}
                  target={{ kind: 'merchant-logo', merchantId: m.id }}
                  fallbackLabel={name(m)}
                  c={c}
                />
              </div>
              <div className="form-span-full">
                <ImageField
                  name="cover_url"
                  shape="cover"
                  label={t('صورة الغلاف (16:9)', 'Merchant Cover (16:9)')}
                  value={m.cover_url}
                  target={{ kind: 'merchant-cover', merchantId: m.id }}
                  fallbackLabel={name(m)}
                  c={c}
                />
              </div>
              <div className="form-actions">
                <button className="btn btn-primary">
                  {t('حفظ الهوية', 'Save branding')}
                </button>
              </div>
            </form>
          </details>

          <section>
            {d.merchant_branches
              .filter((b) => b.merchant_id === m.id)
              .map((b) => (
                <div key={b.id} className="kpi-row">
                  <span>
                    {name(b)} · {t(b.address_line_ar, b.address_line_en)}
                  </span>
                  {b.is_active ? (
                    <span className="badge badge-open">{t('نشط', 'Active')}</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      disabled={!m.is_verified || !m.is_active}
                      onClick={() =>
                        save('merchant_branches', b, { is_active: true })
                      }
                    >
                      {t('اعتماد الفرع', 'Approve branch')}
                    </button>
                  )}
                </div>
              ))}
          </section>

          <details>
            <summary>{t('تسجيل فرع', 'Register branch')}</summary>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const f = new FormData(form)
                void save(
                  'merchant_branches',
                  {
                    ...names(f),
                    merchant_id: m.id,
                    city_id: String(f.get('city')),
                    address_line_ar: String(f.get('addr')),
                    address_line_en: String(f.get('address')),
                    location:
                      'POINT(' + f.get('lon') + ' ' + f.get('lat') + ')',
                    is_active: false,
                    is_busy: false,
                    is_accepting_orders: false,
                    avg_prep_time_minutes: 20,
                  },
                  {},
                  true,
                )
                form.reset()
              }}
            >
              <Names />
              <label>
                {t('المدينة', 'City')}
                <select required name="city">
                  {d.cities.map((x) => (
                    <option key={x.id} value={x.id}>
                      {name(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                العنوان
                <input required name="addr" />
              </label>
              <label>
                Address
                <input required name="address" />
              </label>
              <label>
                {t('خط العرض', 'Latitude')}
                <input
                  required
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  name="lat"
                />
              </label>
              <label>
                {t('خط الطول', 'Longitude')}
                <input
                  required
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  name="lon"
                />
              </label>
              <div className="form-actions">
                <button className="btn btn-primary">
                  {t('تسجيل', 'Register')}
                </button>
              </div>
            </form>
          </details>
        </article>
      ))}
    </>
  )
}

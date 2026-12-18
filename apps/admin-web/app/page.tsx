'use client'
import { useState } from 'react'
import {
  useConsole,
  History,
  Names,
  names,
  Ledger,
  type Console,
} from '@banlis/ui/console'
import { approvable, overdue, refundable, validFees } from '../domain'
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
        {page === 0 && (
          <div className="grid">
            {d.cities.map((x) => {
              const local = d.orders.filter((o) => o.city_id === x.id),
                active = local.filter(
                  (o) =>
                    !['delivered', 'cancelled', 'refunded'].includes(o.status),
                )
              return (
                <article key={x.id}>
                  <h2>{name(x)}</h2>
                  <strong>{active.length}</strong>{' '}
                  {t('طلبات نشطة', 'active orders')}
                  <p>
                    {t('متأخر', 'Late')} ·{' '}
                    {active.filter((o) => overdue(o, now)).length}
                  </p>
                  <p>
                    {t('مناديب متصلون', 'Online riders')} ·{' '}
                    {
                      d.rider_profiles.filter(
                        (r) =>
                          r.city_id === x.id &&
                          r.is_active &&
                          r.availability === 'online',
                      ).length
                    }
                  </p>
                  <p>
                    {t('فروع نشطة', 'Active branches')} ·{' '}
                    {
                      d.merchant_branches.filter(
                        (b) => b.city_id === x.id && b.is_active,
                      ).length
                    }
                  </p>
                  <button
                    onClick={() => {
                      choose(x.id)
                      search('')
                      filter('')
                      c.go(1)
                    }}
                  >
                    {t('عرض الطلبات', 'View orders')} ←
                  </button>
                </article>
              )
            })}
          </div>
        )}
        {[1, 3, 4, 6].includes(page) && (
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
        )}
        {page === 1 && (
          <>
            <div className="row">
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
                    <b>
                      {o.order_number} · {branch}
                    </b>
                    <h3>
                      {status(o.status)} · {money(o.total_sar)}
                    </h3>
                    {late && (
                      <mark className="danger">{t('متأخر', 'Late')}</mark>
                    )}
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
                          <label>
                            {t('سبب النزاع', 'Dispute reason')}
                            <input required pattern=".*\S.*" name="reason" />
                          </label>
                          <button className="danger">
                            {t('تأكيد الاسترداد', 'Confirm refund')}
                          </button>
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
                  <b>
                    {name(d.cities.find((x) => x.id === r.city_id))} ·{' '}
                    {r.id.slice(0, 8)}
                  </b>
                  <h2>
                    {status(r.availability)} · {status(r.kyc_status)}
                  </h2>
                  <p>
                    {t('انتهاء الرخصة', 'License expires')} ·{' '}
                    {r.license_expiry_date ?? '—'}
                  </p>
                  <p>
                    {t('انتهاء الهوية', 'ID expires')} ·{' '}
                    {r.iqama_expiry_date ?? '—'}
                  </p>
                  {['pending', 'under_review'].includes(r.kyc_status) && (
                    <>
                      <button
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
                    </>
                  )}
                </article>
              ))}
          </div>
        )}
        {page === 4 &&
          d.delivery_zones
            .filter((z) => !city || z.city_id === city)
            .map((z) => (
              <article key={JSON.stringify(z)}>
                <h2>
                  {name(z)} · {name(d.cities.find((x) => x.id === z.city_id))}
                </h2>
                <form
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
                  <button>{t('حفظ', 'Save')}</button>
                </form>
                <button
                  onClick={() =>
                    save('delivery_zones', z, { is_active: !z.is_active })
                  }
                >
                  {enabled(z.is_active)}
                </button>
              </article>
            ))}
        {page === 5 &&
          d.promo_codes.map((p) => (
            <article key={JSON.stringify(p)}>
              <h2>
                {p.code} ·{' '}
                {p.city_id
                  ? name(d.cities.find((x) => x.id === p.city_id))
                  : t('كل المدن', 'All cities')}
              </h2>
              <form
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
                  t('توصيل مجاني', 'Free delivery')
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
                <button>{t('حفظ', 'Save')}</button>
              </form>
              <button
                onClick={() =>
                  save('promo_codes', p, { is_active: !p.is_active })
                }
              >
                {enabled(p.is_active)}
              </button>
            </article>
          ))}
        {page === 6 && <Ledger c={c} orders={orders} />}
      </>
    ),
  )
}
function Partners({ c }: { c: Console }) {
  const { name, t, save } = c,
    d = c.data!
  return (
    <>
      <article>
        <details>
          <summary>{t('تسجيل تاجر', 'Register merchant')}</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              void save(
                'merchants',
                {
                  ...names(f),
                  owner_id: String(f.get('owner')),
                  slug: String(f.get('slug')),
                  logo_url: null,
                  cover_url: null,
                  is_verified: false,
                  is_active: false,
                  vat_registration_number: String(f.get('vat')) || null,
                },
                {},
                true,
              )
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
            <button>{t('تسجيل', 'Register')}</button>
          </form>
        </details>
      </article>
      {d.merchants.map((m) => (
        <article key={m.id}>
          <h2>
            {name(m)} · {m.vat_registration_number ?? '—'}
          </h2>
          {m.is_verified && m.is_active ? (
            <mark>{t('معتمد', 'Approved')}</mark>
          ) : (
            <button
              onClick={() =>
                save('merchants', m, { is_verified: true, is_active: true })
              }
            >
              {t('اعتماد التاجر', 'Approve merchant')}
            </button>
          )}
          {d.merchant_branches
            .filter((b) => b.merchant_id === m.id)
            .map((b) => (
              <p key={b.id}>
                {name(b)} · {t(b.address_line_ar, b.address_line_en)}{' '}
                {b.is_active ? (
                  t('نشط', 'Active')
                ) : (
                  <button
                    disabled={!m.is_verified || !m.is_active}
                    onClick={() =>
                      save('merchant_branches', b, { is_active: true })
                    }
                  >
                    {t('اعتماد الفرع', 'Approve branch')}
                  </button>
                )}
              </p>
            ))}
          <details>
            <summary>{t('تسجيل فرع', 'Register branch')}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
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
              <button>{t('تسجيل', 'Register')}</button>
            </form>
          </details>
        </article>
      ))}
    </>
  )
}

'use client'
import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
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
import { advance, allergens, branchMode, inQueue, invoiceQR } from '../domain'
import type { PortalRows } from '@banlis/api-client'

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

function orderBadgeClass(status: string): string {
  if (status === 'placed') return 'badge badge-brand'
  if (status === 'accepted' || status === 'preparing') return 'badge badge-busy'
  if (status === 'ready_for_pickup') return 'badge badge-open'
  return 'badge badge-neutral'
}

export default function Merchant() {
  const c = useConsole(false),
    { t, frame, name, data: d, page, money, status, move, save } = c
  const [branch, pick] = useState('')
  const b =
    d?.merchant_branches.find((x) => x.id === branch) ?? d?.merchant_branches[0]
  const merchant = d?.merchants.find((m) => m.id === b?.merchant_id)
  const orders = d?.orders.filter((o) => o.branch_id === b?.id) ?? [],
    queue = orders.filter(inQueue)

  const branchModeKey = b
    ? b.is_busy
      ? 'busy'
      : b.is_accepting_orders
        ? 'open'
        : 'closed'
    : 'closed'
  const branchBadgeClass =
    branchModeKey === 'open'
      ? 'badge badge-open'
      : branchModeKey === 'busy'
        ? 'badge badge-busy'
        : 'badge badge-closed'

  const banner =
    b && d && merchant ? (
      <section
        className="branch-banner"
        aria-label={t('الفرع النشط حالياً', 'Active Branch')}
      >
        <div className="branch-banner-brand">
          <MediaThumb
            src={merchant.logo_url}
            alt={name(merchant)}
            className="branch-banner-avatar"
            fallback={monogram(name(merchant))}
          />
          <div>
            <div style={{ fontWeight: 800, color: '#0f172a' }}>
              {name(merchant)}
            </div>
            <div className="row" style={{ margin: '4px 0 0', gap: 8 }}>
              <span className={branchBadgeClass}>
                {branchModeKey === 'open'
                  ? t('مفتوح', 'Open')
                  : branchModeKey === 'busy'
                    ? t('مشغول', 'Busy')
                    : t('مغلق', 'Closed')}
              </span>
              <span style={{ fontSize: '0.85rem', color: '#0b5d4b' }}>
                {b.avg_prep_time_minutes} {t('دقيقة تحضير', 'min prep')}
              </span>
            </div>
          </div>
        </div>
        <div className="branch-banner-controls">
          <label>
            <strong style={{ color: '#0b5d4b' }}>
              {t('الفرع النشط حالياً', 'Active Branch')}
            </strong>
            <select
              className="branch-banner-select"
              value={b.id}
              onChange={(e) => pick(e.target.value)}
            >
              {d.merchant_branches.map((x) => (
                <option key={x.id} value={x.id}>
                  {name(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('حالة الفرع', 'Status')}
            <select
              disabled={!b.is_active}
              value={branchModeKey}
              onChange={(e) =>
                save('merchant_branches', b, branchMode(e.target.value))
              }
            >
              <option value="open">{t('مفتوح', 'Open')}</option>
              <option value="busy">{t('مشغول', 'Busy')}</option>
              <option value="closed">{t('مغلق', 'Closed')}</option>
            </select>
          </label>
          <form
            key={b.id}
            className="branch-banner-prep"
            onSubmit={(e) => {
              e.preventDefault()
              void save('merchant_branches', b, {
                avg_prep_time_minutes: Number(
                  new FormData(e.currentTarget).get('prep'),
                ),
              })
            }}
          >
            <label>
              {t('التحضير بالدقائق', 'Prep minutes')}
              <input
                required
                type="number"
                name="prep"
                min="1"
                defaultValue={b.avg_prep_time_minutes}
              />
            </label>
            <button className="btn btn-secondary">{t('حفظ', 'Save')}</button>
          </form>
        </div>
      </section>
    ) : undefined

  return frame(
    [
      t('الطلبات الواردة', 'Incoming orders'),
      t('القائمة والإضافات', 'Menu & modifiers'),
      t('الفواتير', 'Invoices'),
      t('المستحقات', 'Payouts'),
    ],
    b && d && merchant ? (
      <section key={b.id}>
        {page === 0 && (
          <>
            <h2>
              {queue.length} · {t('طلبات نشطة', 'Active orders')}
            </h2>
            <div className="grid">
              {queue.map((o) => {
                const next = advance[o.status]
                return (
                  <article
                    key={o.id}
                    className={`order-card status-${o.status}`}
                  >
                    <div className="row-between">
                      <b>{o.order_number}</b>
                      <span className={orderBadgeClass(o.status)}>
                        {status(o.status)}
                      </span>
                    </div>
                    <h2 className="tabular-price">{money(o.total_sar)}</h2>
                    <History o={o} c={c} />
                    {next && (
                      <button
                        type="button"
                        className="btn btn-primary btn-block"
                        onClick={() => move(o, next)}
                      >
                        {next === 'accepted'
                          ? t('قبول', 'Accept')
                          : next === 'preparing'
                            ? t('بدء التحضير', 'Start preparation')
                            : t('جاهز للاستلام', 'Ready for pickup')}
                      </button>
                    )}
                    <details>
                      <summary>{t('رفض أو إلغاء', 'Reject or cancel')}</summary>
                      <form
                        className="form-grid"
                        onSubmit={(e) => {
                          e.preventDefault()
                          void move(
                            o,
                            'cancelled',
                            String(new FormData(e.currentTarget).get('reason')),
                          )
                        }}
                      >
                        <label className="form-span-full">
                          {t('سبب الإلغاء', 'Cancellation reason')}
                          <input name="reason" required pattern=".*\S.*" />
                        </label>
                        <div className="form-actions">
                          <button className="btn btn-danger">
                            {t('تأكيد الإلغاء', 'Confirm cancellation')}
                          </button>
                        </div>
                      </form>
                    </details>
                  </article>
                )
              })}
            </div>
          </>
        )}
        {page === 1 && <Menu c={c} branch={b} merchant={merchant} />}
        {page === 2 && (
          <>
            <p>
              {t(
                'معاينة الفاتورة الضريبية المبسطة · الفواتير الصادرة فقط',
                'Simplified tax invoice preview · issued invoices only',
              )}
            </p>
            <div className="grid">
              {orders
                .filter((o) => o.zatca_issued_at)
                .map((o) => {
                  const qr = invoiceQR(
                    merchant.name_ar,
                    merchant.vat_registration_number,
                    o,
                  )
                  return (
                    <article key={o.id}>
                      <h2>{merchant.name_ar}</h2>
                      <b>
                        {o.zatca_invoice_number} · {o.order_number}
                      </b>
                      <p>
                        {t('الرقم الضريبي', 'VAT ID')} ·{' '}
                        {merchant.vat_registration_number}
                      </p>
                      <p dir="ltr">{o.zatca_issued_at}</p>
                      <History c={c} o={o} />
                      <p>
                        {t('الضريبة', 'VAT')} · {money(o.vat_amount_sar)}
                      </p>
                      <h2 className="tabular-price">
                        {t('الإجمالي', 'Total')} · {money(o.total_sar)}
                      </h2>
                      {qr ? (
                        <QRCodeSVG
                          value={qr}
                          size={192}
                          marginSize={4}
                          title="ZATCA TLV"
                        />
                      ) : (
                        t('بيانات ضريبية ناقصة', 'Missing tax details')
                      )}
                    </article>
                  )
                })}
            </div>
          </>
        )}
        {page === 3 && <Ledger c={c} orders={orders} />}
      </section>
    ) : (
      <p>{t('لا يوجد فرع مرتبط', 'No linked branch')}</p>
    ),
    banner,
  )
}

function StoreBrandingCard({
  c,
  merchant,
}: {
  c: Console
  merchant: PortalRows['merchants']
}) {
  const { t, name, save } = c
  const [logoPreview, setLogoPreview] = useState<string | null>(
    merchant.logo_url,
  )
  const [coverPreview, setCoverPreview] = useState<string | null>(
    merchant.cover_url,
  )

  useEffect(() => {
    setLogoPreview(merchant.logo_url)
    setCoverPreview(merchant.cover_url)
  }, [merchant.id, merchant.logo_url, merchant.cover_url])

  return (
    <article className="portal-card">
      <details open>
        <summary>{t('هوية المتجر والصور', 'Store Branding & Media')}</summary>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 18,
            alignItems: 'start',
            marginTop: 12,
          }}
        >
          <form
            key={merchant.id}
            className="form-grid"
            style={{ margin: 0 }}
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              void save('merchants', merchant, {
                logo_url: normalizeImageUrl(f.get('logo_url')),
                cover_url: normalizeImageUrl(f.get('cover_url')),
              })
            }}
          >
            <div className="form-span-full">
              <ImageField
                name="logo_url"
                shape="circle"
                label={t('شعار المتجر', 'Store Logo')}
                value={logoPreview}
                onChange={setLogoPreview}
                target={{ kind: 'merchant-logo', merchantId: merchant.id }}
                fallbackLabel={name(merchant)}
                c={c}
              />
            </div>
            <div className="form-span-full">
              <ImageField
                name="cover_url"
                shape="cover"
                label={t('صورة الغلاف (16:9)', 'Store Cover (16:9)')}
                value={coverPreview}
                onChange={setCoverPreview}
                target={{ kind: 'merchant-cover', merchantId: merchant.id }}
                fallbackLabel={name(merchant)}
                c={c}
              />
            </div>
            <div className="form-actions">
              <button className="btn btn-primary">
                {t('حفظ هوية المتجر', 'Save store branding')}
              </button>
            </div>
          </form>

          <div className="storefront-mini-preview">
            <MediaThumb
              src={coverPreview}
              alt={name(merchant)}
              className="storefront-mini-cover"
              fallback="🏪"
            />
            <div className="storefront-mini-body">
              <MediaThumb
                src={logoPreview}
                alt={name(merchant)}
                className="merchant-logo-sm"
                fallback={monogram(name(merchant))}
              />
              <div>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>
                  {name(merchant)}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                  {t(
                    'معاينة بطاقة المتجر في تطبيق العميل',
                    'Customer app storefront card preview',
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </details>
    </article>
  )
}

function Menu({
  c,
  branch,
  merchant,
}: {
  c: Console
  branch: PortalRows['merchant_branches']
  merchant: PortalRows['merchants']
}) {
  const { t, data, name, save, link, money } = c
  const d = data!,
    cats = d.menu_categories.filter((x) => x.branch_id === branch.id),
    items = d.menu_items.filter((x) => x.branch_id === branch.id),
    groups = d.modifier_groups.filter((x) => x.branch_id === branch.id)
  const [draftItemId, setDraftItemId] = useState(() => crypto.randomUUID())

  const toggle = (active: boolean) =>
    active ? t('إيقاف', 'Pause') : t('تفعيل', 'Enable')
  const branchChip = (
    <span className="branch-context-chip">
      {t('الفرع المحدد', 'Editing branch')}: {name(branch)}
    </span>
  )

  function itemForm(item?: PortalRows['menu_items']) {
    const noCategories = !item && cats.length === 0
    return (
      <form
        key={item ? item.id + String(item.image_url) : draftItemId}
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          if (noCategories) return
          const form = e.currentTarget
          const f = new FormData(form)
          const values = {
            category_id: String(f.get('category')),
            price_sar: Number(f.get('price')),
            calories: Number(f.get('cal')),
            allergens: allergens(String(f.get('allergens'))),
            image_url: normalizeImageUrl(f.get('image_url')),
          }
          if (item) {
            void save('menu_items', item, values)
          } else {
            const newId = draftItemId
            void save(
              'menu_items',
              {
                ...names(f, newId),
                ...values,
                branch_id: branch.id,
                is_available: true,
              },
              {},
              true,
            )
            setDraftItemId(crypto.randomUUID())
            form.reset()
          }
        }}
      >
        {noCategories && (
          <p role="alert" className="alert-warning form-span-full">
            {t(
              'أضف قسماً أولاً — الأصناف تتطلب قسماً',
              'Add a category first — menu items require a category',
            )}
          </p>
        )}
        {!item && <Names />}
        <label>
          {t('القسم', 'Category')}
          <select
            required
            name="category"
            disabled={noCategories}
            defaultValue={item?.category_id ?? cats[0]?.id ?? ''}
          >
            {cats.map((x) => (
              <option key={x.id} value={x.id}>
                {name(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('السعر', 'Price')} SAR
          <input
            type="number"
            min="0"
            step=".01"
            required
            disabled={noCategories}
            name="price"
            defaultValue={item?.price_sar}
          />
        </label>
        <label>
          {t('السعرات', 'Calories')}
          <input
            required
            type="number"
            min="0"
            disabled={noCategories}
            name="cal"
            defaultValue={item?.calories ?? ''}
          />
        </label>
        <label>
          {t('مسببات الحساسية (بفواصل)', 'Allergens (comma separated)')}
          <input
            name="allergens"
            disabled={noCategories}
            defaultValue={item?.allergens.join(', ')}
          />
        </label>
        <div className="form-span-full">
          <ImageField
            name="image_url"
            shape="square"
            label={t('صورة الصنف', 'Item image')}
            value={item?.image_url ?? null}
            target={{
              kind: 'menu-item',
              branchId: branch.id,
              itemId: item?.id ?? draftItemId,
            }}
            fallbackLabel={item ? name(item) : undefined}
            c={c}
          />
        </div>
        <div className="form-actions">
          <button className="btn btn-primary" disabled={noCategories}>
            {item ? t('حفظ التعديلات', 'Save item') : t('إضافة صنف', 'Add item')}
          </button>
        </div>
      </form>
    )
  }

  return (
    <>
      <StoreBrandingCard c={c} merchant={merchant} />

      <article className="portal-card">
        <div className="row-between">
          <h2>{t('الأقسام', 'Categories')}</h2>
          {branchChip}
        </div>
        <div className="row">
          {cats.map((x) => (
            <button
              key={x.id}
              type="button"
              className="btn btn-sm pill-toggle"
              aria-pressed={x.is_active}
              onClick={() =>
                save('menu_categories', x, { is_active: !x.is_active })
              }
            >
              {name(x)} · {toggle(x.is_active)}
            </button>
          ))}
        </div>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            void save(
              'menu_categories',
              {
                ...names(new FormData(form)),
                branch_id: branch.id,
                is_active: true,
              },
              {},
              true,
            )
            form.reset()
          }}
        >
          <Names />
          <div className="form-actions">
            <button className="btn btn-primary">
              {t('إضافة قسم', 'Add category')}
            </button>
          </div>
        </form>
      </article>

      <article className="portal-card">
        <div className="row-between">
          <h2>{t('الأصناف', 'Items')}</h2>
          {branchChip}
        </div>
        {itemForm()}
        {items.map((x) => {
          const cat = cats.find((ct) => ct.id === x.category_id)
          return (
            <div key={x.id} className="menu-item-row">
              <div className="menu-item-header">
                <div className="menu-item-lead">
                  <MediaThumb
                    src={x.image_url}
                    alt={name(x)}
                    className="menu-item-thumb"
                    fallback="🍽️"
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>
                      {name(x)}
                    </div>
                    <div className="row" style={{ margin: '4px 0 0', gap: 6 }}>
                      {cat && (
                        <span className="badge badge-neutral">{name(cat)}</span>
                      )}
                      <span className="badge badge-brand">
                        {money(x.price_sar)}
                      </span>
                      {x.calories != null && (
                        <span className="badge badge-info">
                          {x.calories} {t('سعرة', 'kcal')}
                        </span>
                      )}
                      <span
                        className={
                          x.is_available
                            ? 'badge badge-open'
                            : 'badge badge-closed'
                        }
                      >
                        {x.is_available
                          ? t('متاح', 'Available')
                          : t('متوقف', 'Paused')}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${x.is_available ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={() =>
                    save('menu_items', x, { is_available: !x.is_available })
                  }
                >
                  {toggle(x.is_available)}
                </button>
              </div>

              {groups.length > 0 && (
                <div className="row" style={{ margin: 0, gap: 6 }}>
                  {groups.map((g) => {
                    const linked = d.menu_item_modifier_groups.some(
                      (l) =>
                        l.menu_item_id === x.id && l.modifier_group_id === g.id,
                    )
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className="btn btn-sm pill-toggle"
                        aria-pressed={linked}
                        onClick={() => link(x.id, g.id, linked)}
                      >
                        {linked ? '− ' : '+ '}
                        {name(g)}
                      </button>
                    )
                  })}
                </div>
              )}

              <details>
                <summary>{t('تعديل الصنف والصورة', 'Edit item & image')}</summary>
                {itemForm(x)}
              </details>
            </div>
          )
        })}
      </article>

      <article className="portal-card">
        <div className="row-between">
          <h2>{t('مجموعات الإضافات', 'Modifier groups')}</h2>
          {branchChip}
        </div>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            void save(
              'modifier_groups',
              {
                ...names(new FormData(form)),
                branch_id: branch.id,
                is_active: true,
              },
              {},
              true,
            )
            form.reset()
          }}
        >
          <Names />
          <div className="form-actions">
            <button className="btn btn-primary">
              {t('إضافة مجموعة', 'Add group')}
            </button>
          </div>
        </form>
        {groups.map((g) => (
          <section key={g.id}>
            <div className="row-between">
              <h3>{name(g)}</h3>
              <button
                type="button"
                className={`btn btn-sm ${g.is_active ? 'btn-danger' : 'btn-secondary'}`}
                onClick={() =>
                  save('modifier_groups', g, { is_active: !g.is_active })
                }
              >
                {toggle(g.is_active)}
              </button>
            </div>
            <div className="row">
              {d.modifier_options
                .filter((x) => x.modifier_group_id === g.id)
                .map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className="btn btn-sm pill-toggle"
                    aria-pressed={x.is_available}
                    onClick={() =>
                      save('modifier_options', x, {
                        is_available: !x.is_available,
                      })
                    }
                  >
                    {name(x)} · {money(x.price_delta_sar)} ·{' '}
                    {toggle(x.is_available)}
                  </button>
                ))}
            </div>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const f = new FormData(form)
                void save(
                  'modifier_options',
                  {
                    ...names(f),
                    modifier_group_id: g.id,
                    price_delta_sar: Number(f.get('delta')),
                    is_available: true,
                  },
                  {},
                  true,
                )
                form.reset()
              }}
            >
              <Names />
              <label>
                + SAR
                <input name="delta" required type="number" step=".01" min="0" />
              </label>
              <div className="form-actions">
                <button className="btn btn-secondary">
                  {t('إضافة خيار', 'Add option')}
                </button>
              </div>
            </form>
          </section>
        ))}
      </article>
    </>
  )
}

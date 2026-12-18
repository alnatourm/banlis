'use client'
import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  useConsole,
  History,
  Ledger,
  Names,
  names,
  type Console,
} from '@banlis/ui/console'
import { advance, inQueue, invoiceQR, branchMode, allergens } from '../domain'
import type { PortalRows } from '@banlis/api-client'
export default function Merchant() {
  const c = useConsole(false),
    { t, frame, name, data: d, page, money, status, move, save } = c
  const [branch, pick] = useState('')
  const b =
    d?.merchant_branches.find((x) => x.id === branch) ?? d?.merchant_branches[0]
  const merchant = d?.merchants.find((m) => m.id === b?.merchant_id)
  const orders = d?.orders.filter((o) => o.branch_id === b?.id) ?? [],
    queue = orders.filter(inQueue)
  return frame(
    [
      t('الطلبات الواردة', 'Incoming orders'),
      t('القائمة والإضافات', 'Menu & modifiers'),
      t('الفواتير', 'Invoices'),
      t('المستحقات', 'Payouts'),
    ],
    b && d && merchant ? (
      <section key={b.id}>
        <article>
          <div className="row">
            <label>
              {t('الفرع', 'Branch')}
              <select value={b.id} onChange={(e) => pick(e.target.value)}>
                {d.merchant_branches.map((x) => (
                  <option key={x.id} value={x.id}>
                    {name(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('الحالة', 'Status')}
              <select
                disabled={!b.is_active}
                value={
                  b.is_busy ? 'busy' : b.is_accepting_orders ? 'open' : 'closed'
                }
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
              <button>{t('حفظ', 'Save')}</button>
            </form>
          </div>
        </article>
        {page === 0 && (
          <>
            <h2>
              {queue.length} · {t('طلبات نشطة', 'Active orders')}
            </h2>
            <div className="grid">
              {queue.map((o) => {
                const next = advance[o.status]
                return (
                  <article key={o.id}>
                    <div className="row">
                      <b>{o.order_number}</b>
                      <mark>{status(o.status)}</mark>
                    </div>
                    <h2>{money(o.total_sar)}</h2>
                    <History o={o} c={c} />
                    {next && (
                      <button className="primary" onClick={() => move(o, next)}>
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
                        onSubmit={(e) => {
                          e.preventDefault()
                          void move(
                            o,
                            'cancelled',
                            String(new FormData(e.currentTarget).get('reason')),
                          )
                        }}
                      >
                        <label>
                          {t('سبب الإلغاء', 'Cancellation reason')}
                          <input name="reason" required pattern=".*\S.*" />
                        </label>
                        <button className="danger">
                          {t('تأكيد الإلغاء', 'Confirm cancellation')}
                        </button>
                      </form>
                    </details>
                  </article>
                )
              })}
            </div>
          </>
        )}
        {page === 1 && <Menu c={c} branch={b.id} />}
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
                      <h2>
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
      t('لا يوجد فرع مرتبط', 'No linked branch')
    ),
  )
}
function Menu({ c, branch }: { c: Console; branch: string }) {
  const { t, data, name, save, link, money } = c
  const d = data!,
    cats = d.menu_categories.filter((x) => x.branch_id === branch),
    items = d.menu_items.filter((x) => x.branch_id === branch),
    groups = d.modifier_groups.filter((x) => x.branch_id === branch)
  const toggle = (active: boolean) =>
    active ? t('إيقاف', 'Pause') : t('تفعيل', 'Enable')
  function itemForm(item?: PortalRows['menu_items']) {
    return (
      <form
        key={JSON.stringify(item)}
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const values = {
            category_id: String(f.get('category')),
            price_sar: Number(f.get('price')),
            calories: Number(f.get('cal')),
            allergens: allergens(String(f.get('allergens'))),
          }
          if (item) void save('menu_items', item, values)
          else
            void save(
              'menu_items',
              {
                ...names(f),
                ...values,
                branch_id: branch,
                image_url: null,
                is_available: true,
              },
              {},
              true,
            )
        }}
      >
        {!item && <Names />}
        <label>
          {t('القسم', 'Category')}
          <select
            required
            name="category"
            defaultValue={item?.category_id ?? ''}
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
            name="cal"
            defaultValue={item?.calories ?? ''}
          />
        </label>
        <label>
          {t('مسببات الحساسية (بفواصل)', 'Allergens (comma separated)')}
          <input name="allergens" defaultValue={item?.allergens.join(', ')} />
        </label>
        <button>{item ? t('حفظ', 'Save') : t('إضافة صنف', 'Add item')}</button>
      </form>
    )
  }
  return (
    <>
      <article>
        <h2>{t('الأقسام', 'Categories')}</h2>
        {cats.map((x) => (
          <button
            key={x.id}
            onClick={() =>
              save('menu_categories', x, { is_active: !x.is_active })
            }
          >
            {name(x)} · {toggle(x.is_active)}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save(
              'menu_categories',
              {
                ...names(new FormData(e.currentTarget)),
                branch_id: branch,
                is_active: true,
              },
              {},
              true,
            )
          }}
        >
          <Names />
          <button>{t('إضافة قسم', 'Add category')}</button>
        </form>
      </article>
      <article>
        <h2>{t('الأصناف', 'Items')}</h2>
        {itemForm()}
        {items.map((x) => (
          <section key={x.id}>
            <h3>
              {name(x)} · {money(x.price_sar)}{' '}
              <button
                onClick={() =>
                  save('menu_items', x, { is_available: !x.is_available })
                }
              >
                {toggle(x.is_available)}
              </button>
            </h3>
            {itemForm(x)}
            {groups.map((g) => {
              const linked = d.menu_item_modifier_groups.some(
                (l) => l.menu_item_id === x.id && l.modifier_group_id === g.id,
              )
              return (
                <button
                  key={g.id}
                  aria-pressed={linked}
                  onClick={() => link(x.id, g.id, linked)}
                >
                  {linked ? '− ' : '+ '}
                  {name(g)}
                </button>
              )
            })}
          </section>
        ))}
      </article>
      <article>
        <h2>{t('مجموعات الإضافات', 'Modifier groups')}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save(
              'modifier_groups',
              {
                ...names(new FormData(e.currentTarget)),
                branch_id: branch,
                is_active: true,
              },
              {},
              true,
            )
          }}
        >
          <Names />
          <button>{t('إضافة مجموعة', 'Add group')}</button>
        </form>
        {groups.map((g) => (
          <section key={g.id}>
            <h3>
              {name(g)}{' '}
              <button
                onClick={() =>
                  save('modifier_groups', g, { is_active: !g.is_active })
                }
              >
                {toggle(g.is_active)}
              </button>
            </h3>
            {d.modifier_options
              .filter((x) => x.modifier_group_id === g.id)
              .map((x) => (
                <button
                  key={x.id}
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
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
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
              }}
            >
              <Names />
              <label>
                + SAR
                <input name="delta" required type="number" step=".01" min="0" />
              </label>
              <button>{t('إضافة خيار', 'Add option')}</button>
            </form>
          </section>
        ))}
      </article>
    </>
  )
}

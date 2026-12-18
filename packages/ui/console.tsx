'use client'
import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  createBanlisClient,
  readPortal,
  portalTables,
  transitionOrderStatus,
  settlement,
  type PortalRows,
  type PortalData,
  type Editable,
  type NamedRow,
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
  function frame(tabs: string[], body: ReactNode) {
    return (
      <main>
        <header>
          <strong>{t('بانليس', 'Banlis')}</strong>
          <b>
            {admin
              ? t('إدارة المنصة', 'Operations')
              : t('بوابة التاجر', 'Merchant')}
          </b>
          <button onClick={() => language(!ar)}>
            {t('English', 'العربية')}
          </button>
        </header>
        <aside>
          <b>
            {live
              ? t('مباشر · تحديث كل ٣٠ ثانية', 'Live · refreshes every 30s')
              : t('تجريبي · التغييرات مؤقتة', 'Demo · temporary changes')}
          </b>
          <button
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
          {live && user && (
            <>
              <button onClick={refresh}>{t('تحديث', 'Refresh')}</button>
              <button onClick={() => client?.auth.signOut()}>
                {t('خروج', 'Sign out')}
              </button>
            </>
          )}
        </aside>
        {error && (
          <p role="alert">
            {t(
              'تعذر التحقق أو التحديث. راجع الصلاحيات والبيانات ثم حدّث الصفحة.',
              'Access or update failed. Check permissions and values, then refresh.',
            )}
          </p>
        )}
        {live && !user ? (
          <form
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
            <button>{t('دخول', 'Sign in')}</button>
          </form>
        ) : data ? (
          <>
            <nav>
              {tabs.map((x, i) => (
                <button key={i} aria-pressed={page === i} onClick={() => go(i)}>
                  {x}
                </button>
              ))}
            </nav>
            <h1>{tabs[page]}</h1>
            <fieldset disabled={busy} key={String(live) + user}>
              {body}
            </fieldset>
          </>
        ) : (
          !error && t('جار التحميل…', 'Loading…')
        )}
      </main>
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
  }
}
export type Console = ReturnType<typeof useConsole>
export function History({ c, o }: { c: Console; o: Ticket }) {
  const { t, data: d, status } = c
  return (
    <>
      <p>{o.customer_notes}</p>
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
    <article>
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
export const names = (f: FormData) => ({
  name_ar: String(f.get('ar')).trim(),
  name_en: String(f.get('en')).trim(),
  id: crypto.randomUUID(),
})

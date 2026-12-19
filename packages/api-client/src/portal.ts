import type { BanlisClient } from './index'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Order, Enums } from './database'
export type NamedRow = { id: string; name_ar: string; name_en: string }
export type Ticket = Pick<
  Order,
  | 'id'
  | 'order_number'
  | 'merchant_id'
  | 'city_id'
  | 'branch_id'
  | 'status'
  | 'payment_status'
  | 'subtotal_sar'
  | 'promo_discount_sar'
  | 'commission_amount_sar'
  | 'total_sar'
  | 'vat_amount_sar'
  | 'created_at'
  | 'estimated_delivery_at'
  | 'zatca_invoice_number'
  | 'zatca_issued_at'
  | 'customer_notes'
>
export type PortalRows = {
  profiles: { id: string; role: Enums['user_role']; is_active: boolean }
  merchant_members: {
    id: string
    user_id: string
    merchant_id: string
    branch_id: string | null
    is_active: boolean
  }
  cities: NamedRow
  merchants: NamedRow & {
    owner_id: string
    slug: string
    logo_url: string | null
    cover_url: string | null
    is_verified: boolean
    is_active: boolean
    vat_registration_number: string | null
  }
  merchant_branches: NamedRow & {
    merchant_id: string
    city_id: string
    is_active: boolean
    is_busy: boolean
    is_accepting_orders: boolean
    avg_prep_time_minutes: number
    address_line_ar: string
    address_line_en: string
    location?: string
  }
  orders: Ticket
  order_items: {
    id: string
    order_id: string
    item_name_ar: string
    item_name_en: string
    quantity: number
    special_instructions: string | null
  }
  order_item_modifiers: {
    id: string
    order_item_id: string
    option_name_ar: string
    option_name_en: string
    quantity: number
  }
  order_status_events: {
    id: string
    order_id: string
    to_status: Ticket['status']
    notes: string | null
    created_at: string
  }
  menu_categories: NamedRow & { branch_id: string; is_active: boolean }
  menu_items: NamedRow & {
    branch_id: string
    category_id: string | null
    image_url: string | null
    price_sar: number
    calories: number | null
    allergens: string[]
    is_available: boolean
  }
  modifier_groups: NamedRow & { branch_id: string; is_active: boolean }
  modifier_options: NamedRow & {
    modifier_group_id: string
    price_delta_sar: number
    is_available: boolean
  }
  menu_item_modifier_groups: { menu_item_id: string; modifier_group_id: string }
  rider_profiles: {
    id: string
    city_id: string
    kyc_status: Enums['rider_kyc_status']
    availability: Enums['rider_availability']
    is_active: boolean
    license_expiry_date: string | null
    iqama_expiry_date: string | null
  }
  delivery_zones: NamedRow & {
    city_id: string
    base_delivery_fee_sar: number
    per_km_fee_sar: number
    surge_multiplier: number
    is_active: boolean
  }
  promo_codes: {
    id: string
    code: string
    discount_type: Enums['promo_discount_type']
    discount_value: number
    min_order_sar: number
    is_active: boolean
    city_id: string | null
  }
}
export type PortalData = { [K in keyof PortalRows]: PortalRows[K][] }
type Schema = {
  public: {
    Tables: {
      [K in keyof PortalRows]: {
        Row: PortalRows[K]
        Insert: PortalRows[K]
        Update: Partial<PortalRows[K]>
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: Record<never, never>
  }
}
export type Editable = Exclude<
  keyof PortalRows,
  | 'profiles'
  | 'merchant_members'
  | 'cities'
  | 'orders'
  | 'order_items'
  | 'order_item_modifiers'
  | 'order_status_events'
  | 'menu_item_modifier_groups'
>
// Narrow read projections keep customer addresses and identity documents out of the console.
export const portalTables = (client: BanlisClient) =>
  client as unknown as SupabaseClient<Schema>
export function scopedBranches(data: PortalData, user: string) {
  return data.merchant_branches.filter(
    (b) =>
      data.merchants.some(
        (m) => m.id === b.merchant_id && m.owner_id === user,
      ) ||
      data.merchant_members.some(
        (m) =>
          m.user_id === user &&
          m.is_active &&
          m.merchant_id === b.merchant_id &&
          (!m.branch_id || m.branch_id === b.id),
      ),
  )
}
export function settlement(o: Ticket) {
  if (o.status !== 'delivered' || o.payment_status !== 'captured') return 0
  return (
    Math.max(
      0,
      Math.round(o.subtotal_sar * 100) -
        Math.round(o.promo_discount_sar * 100) -
        Math.round(o.commission_amount_sar * 100),
    ) / 100
  )
}
export async function readPortal(
  client: BanlisClient,
  user: string,
  admin: boolean,
) {
  const db = portalTables(client)
  const { data: profile, error } = await db
    .from('profiles')
    .select('role,is_active')
    .eq('id', user)
    .single()
  if (
    error ||
    !profile?.is_active ||
    !(admin
      ? profile.role === 'admin'
      : ['merchant_owner', 'merchant_staff'].includes(profile.role))
  )
    throw Error('role')
  const fields: Record<keyof PortalRows, string> = {
    profiles: 'id,role,is_active',
    merchant_members: 'id,user_id,merchant_id,branch_id,is_active',
    cities: 'id,name_ar,name_en',
    merchants:
      'id,name_ar,name_en,owner_id,slug,logo_url,cover_url,is_verified,is_active,vat_registration_number',
    merchant_branches:
      'id,name_ar,name_en,merchant_id,city_id,is_active,is_busy,is_accepting_orders,avg_prep_time_minutes,address_line_ar,address_line_en',
    orders:
      'id,order_number,merchant_id,city_id,branch_id,status,payment_status,subtotal_sar,promo_discount_sar,commission_amount_sar,total_sar,vat_amount_sar,created_at,estimated_delivery_at,zatca_invoice_number,zatca_issued_at,customer_notes',
    order_items:
      'id,order_id,item_name_ar,item_name_en,quantity,special_instructions',
    order_item_modifiers:
      'id,order_item_id,option_name_ar,option_name_en,quantity',
    order_status_events: 'id,order_id,to_status,notes,created_at',
    menu_categories: 'id,branch_id,name_ar,name_en,is_active',
    menu_items:
      'id,branch_id,category_id,name_ar,name_en,image_url,price_sar,calories,allergens,is_available',
    modifier_groups: 'id,branch_id,name_ar,name_en,is_active',
    modifier_options:
      'id,modifier_group_id,name_ar,name_en,price_delta_sar,is_available',
    menu_item_modifier_groups: 'menu_item_id,modifier_group_id',
    rider_profiles:
      'id,city_id,kyc_status,availability,is_active,license_expiry_date,iqama_expiry_date',
    delivery_zones:
      'id,city_id,name_ar,name_en,base_delivery_fee_sar,per_km_fee_sar,surge_multiplier,is_active',
    promo_codes:
      'id,code,discount_type,discount_value,min_order_sar,is_active,city_id',
  }
  const data = {} as PortalData
  async function load(k: keyof PortalRows, filter?: [string, string[]]) {
    const rows: unknown[] = []
    // Bound PostgREST URL length even for large catalogs.
    const ids = filter?.[1] ?? ['']
    for (let offset = 0; offset < ids.length; offset += 80) {
      for (let start = 0; ; start += 500) {
        let q = db.from(k).select(fields[k])
        if (filter) q = q.in(filter[0], ids.slice(offset, offset + 80))
        if (k === 'merchant_members') q = q.in('user_id', [user])
        if (k === 'orders') q = q.order('created_at', { ascending: false })
        q = q.order(k === 'menu_item_modifier_groups' ? 'menu_item_id' : 'id')
        if (k === 'menu_item_modifier_groups') q = q.order('modifier_group_id')
        const result = await q.range(start, start + 499)
        if (result.error) throw result.error
        rows.push(...result.data)
        if (result.data.length < 500) break
      }
    }
    Object.assign(data, { [k]: rows })
  }
  await Promise.all([
    load('cities'),
    load('merchants'),
    load('merchant_branches'),
    load('merchant_members'),
  ])
  if (admin)
    await Promise.all([
      load('rider_profiles'),
      load('delivery_zones'),
      load('promo_codes'),
      load('orders'),
    ])
  else {
    data.merchant_branches = scopedBranches(data, user)
    const ids = data.merchant_branches.map((b) => b.id)
    await Promise.all(
      (
        ['orders', 'menu_categories', 'menu_items', 'modifier_groups'] as const
      ).map((k) => load(k, ['branch_id', ids])),
    )
    await Promise.all([
      load('modifier_options', [
        'modifier_group_id',
        data.modifier_groups.map((g) => g.id),
      ]),
      load('menu_item_modifier_groups', [
        'menu_item_id',
        data.menu_items.map((i) => i.id),
      ]),
    ])
  }
  const orderIds = data.orders.map((o) => o.id)
  await Promise.all([
    load('order_items', admin ? undefined : ['order_id', orderIds]),
    load('order_status_events', admin ? undefined : ['order_id', orderIds]),
  ])
  await load(
    'order_item_modifiers',
    admin ? undefined : ['order_item_id', data.order_items.map((i) => i.id)],
  )
  for (const k of Object.keys(fields))
    if (!(k in data)) Object.assign(data, { [k]: [] })
  return data
}

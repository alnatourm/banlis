import type { BanlisClient } from './index'
import type {
  Database,
  Checkout,
  Proof,
  Order,
  RiderLocation,
  CartItemModifier,
} from './database'

export const placeOrderFromCart = (db: BanlisClient, args: Checkout) =>
  db.rpc('place_order_from_cart', args)
export const transitionOrderStatus = (
  db: BanlisClient,
  id: string,
  status: Order['status'],
  reason?: string,
) =>
  db.rpc('transition_order_status', {
    p_order_id: id,
    p_next_status: status,
    p_reason: reason ?? null,
  })
export const claimDeliveryOffer = (db: BanlisClient, id: string) =>
  db.rpc('claim_delivery_offer', { p_order_id: id })
export const completeDeliveryWithPod = (db: BanlisClient, args: Proof) =>
  db.rpc('complete_delivery_with_pod', args)
export const createCart = (
  db: BanlisClient,
  customer_id: string,
  branch_id: string,
) => db.from('carts').insert({ customer_id, branch_id }).select().single()
export const addCartItem = (
  db: BanlisClient,
  item: Database['public']['Tables']['cart_items']['Insert'],
) => db.from('cart_items').insert(item).select().single()
export const updateCartItem = (
  db: BanlisClient,
  id: string,
  quantity: number,
) => db.from('cart_items').update({ quantity }).eq('id', id)
export const removeCartItem = (db: BanlisClient, id: string) =>
  db.from('cart_items').delete().eq('id', id)
export const setCartModifier = (db: BanlisClient, row: CartItemModifier) =>
  db.from('cart_item_modifiers').upsert(row)
export const removeCartModifier = (
  db: BanlisClient,
  item: string,
  option: string,
) =>
  db
    .from('cart_item_modifiers')
    .delete()
    .eq('cart_item_id', item)
    .eq('modifier_option_id', option)
export const merchants = (db: BanlisClient) =>
  db
    .from('merchants')
    .select('id,name_ar,name_en,logo_url,cover_url,vat_registration_number')
    .eq('is_active', true)
export const menu = (db: BanlisClient, branch: string) =>
  db
    .from('menu_items')
    .select(
      'id,branch_id,name_ar,name_en,image_url,price_sar,calories,is_available,is_active,sort_order',
    )
    .eq('branch_id', branch)
    .eq('is_active', true)
    .eq('is_available', true)
    .order('sort_order')
export async function modifiers(db: BanlisClient, item: string) {
  const links = await db
    .from('menu_item_modifier_groups')
    .select('modifier_group_id')
    .eq('menu_item_id', item)
    .throwOnError()
  const ids = links.data.map((l) => l.modifier_group_id)
  if (!ids.length) return []
  const [groups, options] = await Promise.all([
    db
      .from('modifier_groups')
      .select('*')
      .in('id', ids)
      .eq('is_active', true)
      .throwOnError(),
    db
      .from('modifier_options')
      .select('*')
      .in('modifier_group_id', ids)
      .eq('is_available', true)
      .throwOnError(),
  ])
  return groups.data.map((g) => ({
    ...g,
    options: options.data.filter((o) => o.modifier_group_id === g.id),
  }))
}

export function watchOrder(
  db: BanlisClient,
  id: string,
  receive: (order: Order) => void,
) {
  const channel = db
    .channel('order-' + id)
    .on<Order>(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'orders',
        filter: 'id=eq.' + id,
      },
      (e) => receive(e.new),
    )
    .subscribe()
  return () => {
    void db.removeChannel(channel)
  }
}
export function watchRiderLocation(
  db: BanlisClient,
  id: string,
  receive: (row: RiderLocation) => void,
) {
  const channel = db
    .channel('location-' + id)
    .on<RiderLocation>(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'rider_locations',
        filter: 'rider_id=eq.' + id,
      },
      (e) => {
        if (e.eventType !== 'DELETE') receive(e.new)
      },
    )
    .subscribe()
  return () => {
    void db.removeChannel(channel)
  }
}

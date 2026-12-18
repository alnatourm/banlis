import { createClient, type SupabaseClientOptions, type SupabaseClient } from '@supabase/supabase-js'
import type { Coordinates, Database, NearbyArgs } from './database'
export type * from './database'

export type BanlisClient = SupabaseClient<Database>

export function createBanlisClient(url: string, publicKey: string, options?: SupabaseClientOptions<'public'>) {
  return createClient<Database>(url, publicKey, options)
}

// Keep Supabase error, cancellation and pagination semantics available to callers.
export const nearbyBranches = (db: BanlisClient, args: NearbyArgs) =>
  db.rpc('nearby_branches', args)

export const checkDeliveryZone = (db: BanlisClient, args: Coordinates) =>
  db.rpc('check_delivery_zone', args)

export const getCart = (db: BanlisClient, customerId: string, branchId: string) =>
  db.from('carts').select('*').eq('customer_id', customerId).eq('branch_id', branchId).maybeSingle()

export const cartItems = (db: BanlisClient, cartId: string) =>
  db.from('cart_items').select('*').eq('cart_id', cartId)

export const cartModifiers = (db: BanlisClient, itemId: string) =>
  db.from('cart_item_modifiers').select('*').eq('cart_item_id', itemId)

export const getOrder = (db: BanlisClient, orderId: string) =>
  db.from('orders').select('id,order_number,status,payment_status,subtotal_sar,promo_discount_sar,delivery_fee_sar,service_fee_sar,tip_sar,vat_rate,vat_amount_sar,total_sar,estimated_delivery_at')
    .eq('id', orderId).maybeSingle()

export const orderItems = (db: BanlisClient, orderId: string) =>
  db.from('order_items').select('*').eq('order_id', orderId)

export const customerOrders = (db: BanlisClient, customerId: string) =>
  db.from('orders').select('id,order_number,branch_id,status,total_sar,created_at')
    .eq('customer_id', customerId).order('created_at', { ascending: false })

export const getRider = (db: BanlisClient, riderId: string) =>
  db.from('rider_profiles').select('id,city_id,vehicle_type,availability,rating_avg,total_deliveries')
    .eq('id', riderId).maybeSingle()

export const riderDeliveries = (db: BanlisClient, riderId: string) =>
  db.from('deliveries').select('id,order_id,status,distance_meters,rider_payout_sar,offer_expires_at')
    .eq('rider_id', riderId).order('created_at', { ascending: false })

export * from './mobile'
export * from './portal'
export * from './edge'
export * from './media'

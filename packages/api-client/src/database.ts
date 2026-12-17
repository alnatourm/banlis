// Read models derived from migration 0001. Writes require separate server-side guards.
import type { OrderStatus, Role } from '@banlis/shared'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type Enums = {
  user_role: Role
  preferred_lang: 'ar' | 'en'
  merchant_type: 'restaurant' | 'grocery' | 'pharmacy' | 'bakery' | 'coffee' | 'sweets' | 'essentials'
  merchant_member_role: 'owner' | 'manager' | 'staff'
  modifier_selection_type: 'single' | 'multiple'
  order_status: OrderStatus
  payment_method_type: 'mada' | 'apple_pay' | 'stc_pay' | 'card' | 'cod' | 'wallet'
  payment_status_type: 'pending' | 'authorized' | 'captured' | 'failed' | 'cancelled' | 'refunded' | 'partially_refunded'
  rider_vehicle_type: 'motorcycle' | 'car' | 'bicycle' | 'van'
  rider_kyc_status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended'
  rider_availability: 'offline' | 'online' | 'busy'
  delivery_status: 'pending_assignment' | 'offered' | 'accepted' | 'arrived_at_merchant' | 'picked_up' | 'en_route' | 'arrived_at_customer' | 'delivered' | 'rejected' | 'cancelled' | 'expired' | 'failed'
  wallet_tx_type: 'topup' | 'payment' | 'refund' | 'cashback' | 'adjustment' | 'rider_payout' | 'withdrawal'
  promo_discount_type: 'percentage' | 'fixed_sar' | 'free_delivery'
  zatca_clearance_status: 'pending' | 'reported' | 'cleared' | 'failed' | 'not_required'
}

export type Cart = {
  id: string
  customer_id: string
  branch_id: string
  delivery_address_id: string | null
  promo_code_id: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export type CartItem = {
  id: string
  cart_id: string
  menu_item_id: string
  quantity: number
  special_instructions: string | null
  created_at: string
  updated_at: string
}

export type CartItemModifier = {
  cart_item_id: string
  modifier_option_id: string
  quantity: number
}

export type Order = {
  id: string
  order_number: string
  customer_id: string
  merchant_id: string
  branch_id: string
  city_id: string
  delivery_address_id: string | null
  delivery_address_snapshot: Json
  delivery_location: unknown
  status: Enums['order_status']
  payment_method: Enums['payment_method_type']
  payment_status: Enums['payment_status_type']
  currency_code: string
  subtotal_sar: number
  promo_code_id: string | null
  promo_discount_sar: number
  delivery_fee_sar: number
  service_fee_sar: number
  vat_rate: number
  vat_amount_sar: number
  tip_sar: number
  total_sar: number
  commission_pct: number
  commission_amount_sar: number
  zatca_invoice_uuid: string
  zatca_invoice_number: string | null
  zatca_icv: number
  zatca_invoice_type: string
  zatca_qr_tlv_base64: string | null
  zatca_invoice_hash: string | null
  zatca_clearance_status: Enums['zatca_clearance_status']
  zatca_issued_at: string | null
  customer_notes: string | null
  cancellation_reason: string | null
  cancelled_by: string | null
  estimated_prep_minutes: number | null
  estimated_delivery_at: string | null
  placed_at: string | null
  accepted_at: string | null
  prepared_at: string | null
  picked_up_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  created_at: string
  updated_at: string
}

export type OrderItem = {
  id: string
  order_id: string
  menu_item_id: string | null
  item_name_ar: string
  item_name_en: string
  unit_price_sar: number
  modifiers_unit_sar: number
  quantity: number
  line_total_sar: number
  special_instructions: string | null
  created_at: string
}

export type RiderProfile = {
  id: string
  city_id: string | null
  vehicle_type: Enums['rider_vehicle_type']
  vehicle_plate_number: string | null
  iqama_or_nid_last4: string | null
  iqama_or_nid_hash: string | null
  iqama_expiry_date: string | null
  license_number: string | null
  license_expiry_date: string | null
  kyc_status: Enums['rider_kyc_status']
  availability: Enums['rider_availability']
  max_concurrent_deliveries: number
  rating_avg: number
  total_deliveries: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export type Delivery = {
  id: string
  order_id: string
  rider_id: string | null
  status: Enums['delivery_status']
  pickup_location: unknown
  dropoff_location: unknown
  distance_meters: number | null
  delivery_otp_code: string
  otp_verified_at: string | null
  pod_photo_url: string | null
  pod_notes: string | null
  rider_payout_sar: number
  offered_at: string | null
  offer_expires_at: string | null
  accepted_at: string | null
  arrived_merchant_at: string | null
  picked_up_at: string | null
  arrived_customer_at: string | null
  delivered_at: string | null
  created_at: string
  updated_at: string
}

export type NearbyBranch = {
  branch_id: string
  merchant_id: string
  merchant_name_ar: string
  merchant_name_en: string
  branch_name_ar: string
  branch_name_en: string
  merchant_type: Enums['merchant_type']
  logo_url: string | null
  cover_url: string | null
  avg_prep_time_minutes: number
  min_order_sar: number
  base_delivery_fee_sar: number
  free_delivery_threshold_sar: number | null
  rating_avg: number
  rating_count: number
  is_accepting_orders: boolean
  is_busy: boolean
  distance_meters: number
}

export type DeliveryZone = {
  zone_id: string
  city_id: string
  zone_code: string
  zone_name_ar: string
  zone_name_en: string
  base_delivery_fee_sar: number
  per_km_fee_sar: number
  surge_multiplier: number
}

export type Coordinates = { p_lat: number; p_lng: number }
export type NearbyArgs = Coordinates & {
  p_radius_meters?: number
  p_merchant_type?: Enums['merchant_type'] | null
  p_limit?: number
  p_offset?: number
}

type ReadTable<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] }
export type Database = {
  public: {
    Tables: {
      carts: ReadTable<Cart>
      cart_items: ReadTable<CartItem>
      cart_item_modifiers: ReadTable<CartItemModifier>
      orders: ReadTable<Order>
      order_items: ReadTable<OrderItem>
      rider_profiles: ReadTable<RiderProfile>
      deliveries: ReadTable<Delivery>
    }
    Views: Record<never, never>
    Functions: {
      nearby_branches: { Args: NearbyArgs; Returns: NearbyBranch[] }
      check_delivery_zone: { Args: Coordinates; Returns: DeliveryZone[] }
    }
    Enums: Enums
    CompositeTypes: Record<never, never>
  }
}

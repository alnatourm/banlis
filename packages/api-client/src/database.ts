// Read models derived from migration 0001. Writes require separate server-side guards.
import type { OrderStatus, Role } from '@banlis/shared'

export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json }
export type Enums = {
  user_role: Role
  preferred_lang: 'ar' | 'en'
  merchant_type:
    | 'restaurant'
    | 'grocery'
    | 'pharmacy'
    | 'bakery'
    | 'coffee'
    | 'sweets'
    | 'essentials'
  merchant_member_role: 'owner' | 'manager' | 'staff'
  modifier_selection_type: 'single' | 'multiple'
  order_status: OrderStatus
  payment_method_type:
    | 'mada'
    | 'apple_pay'
    | 'stc_pay'
    | 'card'
    | 'cod'
    | 'wallet'
  payment_status_type:
    | 'pending'
    | 'authorized'
    | 'captured'
    | 'failed'
    | 'cancelled'
    | 'refunded'
    | 'partially_refunded'
  rider_vehicle_type: 'motorcycle' | 'car' | 'bicycle' | 'van'
  rider_kyc_status:
    | 'pending'
    | 'under_review'
    | 'approved'
    | 'rejected'
    | 'suspended'
  rider_availability: 'offline' | 'online' | 'busy'
  delivery_status:
    | 'pending_assignment'
    | 'offered'
    | 'accepted'
    | 'arrived_at_merchant'
    | 'picked_up'
    | 'en_route'
    | 'arrived_at_customer'
    | 'delivered'
    | 'rejected'
    | 'cancelled'
    | 'expired'
    | 'failed'
  wallet_tx_type:
    | 'topup'
    | 'payment'
    | 'refund'
    | 'cashback'
    | 'adjustment'
    | 'rider_payout'
    | 'withdrawal'
  promo_discount_type: 'percentage' | 'fixed_sar' | 'free_delivery'
  zatca_clearance_status:
    | 'pending'
    | 'reported'
    | 'cleared'
    | 'failed'
    | 'not_required'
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

export type Named = { id: string; name_ar: string; name_en: string }
export type Dish = Named & {
  branch_id: string
  image_url: string | null
  price_sar: number
  calories: number | null
  is_active: boolean
  is_available: boolean
  sort_order: number
}
export type Option = Named & {
  modifier_group_id: string
  price_delta_sar: number
  calories: number | null
  is_available: boolean
}
export type Group = Named & {
  min_selections: number
  max_selections: number
  is_active: boolean
}
export type Address = {
  user_id: string
  city_id: string
  location: string
  short_address: string
  building_number: string
  postal_code: string
  district_ar?: string
  district_en?: string
  street_name_ar?: string
  street_name_en?: string
}
export type Review = {
  order_id: string
  customer_id: string
  merchant_id: string
  branch_id: string
  rider_id: string | null
  merchant_rating: number
  rider_rating: number
}
export type Checkout = {
  p_cart_id: string
  p_address_id: string
  p_payment_method: Enums['payment_method_type']
  p_promo_code?: string | null
  p_tip_sar?: number
  p_notes?: string | null
}
export type Proof = {
  p_delivery_id: string
  p_otp: string
  p_pod_photo_url?: string | null
  p_cod_collected_sar?: number | null
}
export type RiderLocation = {
  rider_id: string
  location: unknown
  recorded_at: string
}
type Write<Row, Insert, Update = Partial<Insert>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}
type ReadTable<Row> = {
  Row: Row
  Insert: never
  Update: never
  Relationships: []
}
export type Database = {
  public: {
    Tables: {
      cities: ReadTable<Named & { slug: string }>
      user_addresses: Write<Address & { id: string }, Address>
      merchants: ReadTable<
        Named & {
          logo_url: string | null
          cover_url: string | null
          vat_registration_number: string | null
          is_active: boolean
        }
      >
      menu_items: ReadTable<Dish>
      modifier_groups: ReadTable<Group>
      modifier_options: ReadTable<Option>
      menu_item_modifier_groups: ReadTable<{
        menu_item_id: string
        modifier_group_id: string
      }>
      rider_locations: Write<RiderLocation, RiderLocation>
      reviews: Write<Review, Review>
      wallets: ReadTable<{ user_id: string; balance_sar: number }>
      carts: Write<Cart, Pick<Cart, 'customer_id' | 'branch_id'>>
      cart_items: Write<
        CartItem,
        Pick<
          CartItem,
          'cart_id' | 'menu_item_id' | 'quantity' | 'special_instructions'
        >
      >
      cart_item_modifiers: Write<CartItemModifier, CartItemModifier>
      orders: ReadTable<Order>
      order_items: ReadTable<OrderItem>
      order_item_modifiers: ReadTable<{
        order_item_id: string
        modifier_option_id: string | null
      }>
      rider_profiles: Write<
        RiderProfile,
        never,
        Pick<RiderProfile, 'availability'>
      >
      deliveries: ReadTable<Delivery>
    }
    Views: Record<never, never>
    Functions: {
      place_order_from_cart: { Args: Checkout; Returns: Order }
      transition_order_status: {
        Args: {
          p_order_id: string
          p_next_status: OrderStatus
          p_reason?: string | null
        }
        Returns: Order
      }
      claim_delivery_offer: { Args: { p_order_id: string }; Returns: Delivery }
      complete_delivery_with_pod: { Args: Proof; Returns: Delivery }
      nearby_branches: { Args: NearbyArgs; Returns: NearbyBranch[] }
      check_delivery_zone: { Args: Coordinates; Returns: DeliveryZone[] }
    }
    Enums: Enums
    CompositeTypes: Record<never, never>
  }
}

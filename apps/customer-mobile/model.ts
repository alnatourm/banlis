import { Buffer } from 'buffer'
import type {
  Dish,
  Option,
  NearbyBranch,
  Order,
  modifiers,
} from '@banlis/api-client'
import { sarToHalalas } from '@banlis/shared'
export type Shop = Pick<
  NearbyBranch,
  | 'branch_id'
  | 'merchant_name_ar'
  | 'merchant_name_en'
  | 'rating_avg'
  | 'base_delivery_fee_sar'
  | 'avg_prep_time_minutes'
  | 'is_accepting_orders'
  | 'merchant_type'
  | 'min_order_sar'
>
export type Line = { dish: Dish; options: Option[]; qty: number; note: string }
export type Groups = Awaited<ReturnType<typeof modifiers>>
export type Receipt = Pick<
  Order,
  | 'id'
  | 'order_number'
  | 'status'
  | 'total_sar'
  | 'vat_amount_sar'
  | 'zatca_qr_tlv_base64'
  | 'estimated_delivery_at'
  | 'branch_id'
  | 'merchant_id'
> & { lines?: Line[] }
export const cities = [
  ['الرياض', 'Riyadh', 24.7136, 46.6753],
  ['جدة', 'Jeddah', 21.5433, 39.1728],
  ['الدمام', 'Dammam', 26.4207, 50.0888],
] as const
export const shops: Shop[] = ['بيت الكبسة', 'بن وحلا', 'مخبز الحي'].map(
  (merchant_name_ar, i) => ({
    merchant_name_ar,
    merchant_name_en: ['Kabsa House', 'Bean & Sweet', 'District Bakery'][i],
    branch_id: String(i),
    rating_avg: 4.9 - i * 0.2,
    base_delivery_fee_sar: i * 4,
    avg_prep_time_minutes: 15 + 10 * i,
    is_accepting_orders: true,
    merchant_type: i === 0 ? 'restaurant' : i === 1 ? 'coffee' : 'bakery',
    min_order_sar: 0,
  }),
)
export function dishes(branch_id: string): Dish[] {
  return [
    [
      ['كبسة دجاج', 'Chicken kabsa'],
      ['سلطة', 'Salad'],
    ],
    [
      ['لاتيه', 'Latte'],
      ['قهوة سعودية', 'Saudi coffee'],
    ],
    [
      ['فطيرة جبنة', 'Cheese pie'],
      ['كرواسون', 'Croissant'],
    ],
  ][Number(branch_id)].map(([name_ar, name_en], i) => ({
    name_ar,
    name_en,
    id: branch_id + '-' + i,
    branch_id,
    image_url: null,
    is_active: true,
    is_available: true,
    price_sar: i ? 12 : 24,
    calories: i ? 180 : 410,
    sort_order: i,
  }))
}
export const sizes: Groups = [
  {
    id: 'size',
    name_ar: 'الحجم',
    name_en: 'Size',
    is_active: true,
    min_selections: 1,
    max_selections: 1,
    options: ['عادي', 'كبير'].map((name_ar, i) => ({
      name_ar,
      name_en: i ? 'Large' : 'Regular',
      id: String(i),
      modifier_group_id: 'size',
      is_available: true,
      price_delta_sar: i * 5,
      calories: i * 100,
    })),
  },
]
export const cost = (l: Line) =>
  l.qty *
  (sarToHalalas(l.dish.price_sar) +
    l.options.reduce((n, o) => n + sarToHalalas(o.price_delta_sar), 0))
export function tlv(
  seller: string,
  vat: string,
  time: string,
  total: string,
  tax: string,
) {
  return Buffer.concat(
    [seller, vat, time, total, tax].map((value, i) => {
      const bytes = Buffer.from(value, 'utf8')
      if (bytes.length > 255) throw RangeError()
      return Buffer.concat([Buffer.from([i + 1, bytes.length]), bytes])
    }),
  ).toString('base64')
}
export const statuses = {
  pending_payment: ['بانتظار الدفع', 'Awaiting payment'],
  placed: ['تم الطلب', 'Placed'],
  accepted: ['مقبول', 'Accepted'],
  preparing: ['قيد التحضير', 'Preparing'],
  ready_for_pickup: ['جاهز للاستلام', 'Ready for pickup'],
  picked_up: ['مع المندوب', 'Picked up'],
  arriving: ['على وشك الوصول', 'Arriving'],
  delivered: ['تم التوصيل', 'Delivered'],
  cancelled: ['ملغي', 'Cancelled'],
  refunded: ['مسترد', 'Refunded'],
} as const
export const payments = {
  apple_pay: 'Apple Pay',
  mada: 'Mada',
  stc_pay: 'STC Pay',
  card: 'Card',
  cod: 'COD',
  wallet: 'Wallet',
} as const

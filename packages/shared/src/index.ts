import { z } from 'zod'
export * from './order-state'
export * from './money'

export const phoneSchema = z.string().regex(/^\+966[15]\d{8}$/)
export const shortAddressSchema = z.string().regex(/^[A-Z]{4}\d{4}$/)
export const crSchema = z.string().regex(/^\d{10}$/)
export const vatNumberSchema = z.string().regex(/^3\d{13}3$/)
export const cartItemSchema = z.object({
  menu_item_id: z.uuid(),
  quantity: z.number().int().min(1).max(99),
  special_instructions: z.string().nullable().optional(),
})

export function normalizeSaudiPhone(input: string) {
  const stripped = input
    .replace(/[\s()-]/g, '')
    .replace(/^\+?966/, '')
    .replace(/^0/, '')
  return '+966' + stripped
}

export function isStagingEnv(env: string | undefined, hasClient: boolean) {
  return !hasClient || ['staging', 'preview', 'development'].includes(env ?? '')
}

export const localeSchema = z.enum(['ar', 'en']).default('ar')
export type Locale = z.infer<typeof localeSchema>
export const directions = { ar: 'rtl', en: 'ltr' } as const
const ar = {
  home: 'الرئيسية', search: 'بحث', orders: 'طلباتي', account: 'حسابي',
  cart: 'السلة', addToCart: 'أضف إلى السلة', checkout: 'إتمام الطلب',
  subtotal: 'المجموع الفرعي', deliveryFee: 'رسوم التوصيل', serviceFee: 'رسوم الخدمة',
  vat: 'ضريبة القيمة المضافة', total: 'الإجمالي', currency: 'ر.س',
  placeOrder: 'تأكيد الطلب', trackOrder: 'تتبع الطلب', cancel: 'إلغاء', retry: 'حاول مجددًا',
}
export const strings = {
  ar,
  en: {
    home: 'Home', search: 'Search', orders: 'My orders', account: 'Account',
    cart: 'Cart', addToCart: 'Add to cart', checkout: 'Checkout',
    subtotal: 'Subtotal', deliveryFee: 'Delivery fee', serviceFee: 'Service fee',
    vat: 'VAT', total: 'Total', currency: 'SAR',
    placeOrder: 'Place order', trackOrder: 'Track order', cancel: 'Cancel', retry: 'Try again',
  },
} satisfies Record<Locale, typeof ar>

export function localize(locale: Locale = 'ar') {
  return { locale, direction: directions[locale], strings: strings[locale] }
}

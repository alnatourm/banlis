import type { PortalData, Ticket } from '@banlis/api-client'
export function demo(now = 0): PortalData {
  const cities = ['Riyadh', 'Jeddah', 'Dammam'].map((name_en, i) => ({
    id: String(i),
    name_en,
    name_ar: ['الرياض', 'جدة', 'الدمام'][i]!,
  }))
  const merchants = [
    'Al Bait Al Najdi',
    'Marsa Jeddah Seafood',
    'Sharqiyah Grill',
    'Al Deerah Baqala',
  ].map((name_en, i) => ({
    id: String(i),
    name_en,
    name_ar: [
      'البيت النجدي',
      'مرسى جدة للمأكولات البحرية',
      'مشويات الشرقية',
      'بقالة الديرة',
    ][i]!,
    slug: name_en.toLowerCase().replaceAll(' ', '-'),
    owner_id: 'demo',
    logo_url: null,
    cover_url: null,
    is_active: i !== 3,
    is_verified: i !== 3,
    vat_registration_number: [
      '310123456700003',
      '310234567800003',
      '310345678900003',
      '310456789000003',
    ][i]!,
  }))
  const merchant_branches = merchants.map((m, i) => ({
    ...m,
    merchant_id: m.id,
    city_id: String(i % 3),
    address_line_ar: cities[i % 3]!.name_ar,
    address_line_en: cities[i % 3]!.name_en,
    is_busy: false,
    is_accepting_orders: true,
    avg_prep_time_minutes: 20,
  }))
  const iso = (minutes: number) => new Date(now + minutes * 60000).toISOString()
  const orders = Array.from({ length: 18 }, (_, i): Ticket => {
    const id = String(i),
      branch_id = String(i % 3),
      subtotal_sar = 40 + i * 2,
      status = (
        [
          'placed',
          'accepted',
          'preparing',
          'ready_for_pickup',
          'delivered',
          'cancelled',
        ] as const
      )[Math.floor(i / 3)]!
    return {
      id,
      branch_id,
      merchant_id: branch_id,
      city_id: branch_id,
      status,
      order_number: 'BN-' + (8420 - i),
      subtotal_sar,
      commission_amount_sar: +(
        subtotal_sar * (branch_id === '2' ? 0.175 : 0.18)
      ).toFixed(2),
      total_sar: +((subtotal_sar + 8) * 1.15).toFixed(2),
      vat_amount_sar: +((subtotal_sar + 8) * 0.15).toFixed(2),
      payment_status: 'captured',
      promo_discount_sar: 0,
      created_at: iso(-i * 5 - 1),
      estimated_delivery_at: iso(35 - i * 5),
      zatca_invoice_number: status === 'delivered' ? 'INV-' + i : null,
      zatca_issued_at: status === 'delivered' ? iso(-15) : null,
      customer_notes: null,
    }
  })
  const menu_items = cities.flatMap((c) =>
    [
      [
        ['كبسة دجاج', 'Chicken kabsa'],
        ['سمك مشوي', 'Grilled fish'],
        ['مشاوي مشكلة', 'Mixed grill'],
      ][+c.id]!,
      ['لبن', 'Laban'],
    ].map(([ar, en], i) => ({
      id: c.id + i,
      branch_id: c.id,
      category_id: c.id + i,
      name_ar: ar!,
      name_en: en!,
      image_url: null,
      price_sar: i ? 6 : 32,
      calories: i ? 110 : 680,
      allergens: i ? ['Milk'] : c.id === '1' ? ['Fish'] : [],
      is_available: true,
    })),
  )
  return {
    cities,
    merchants,
    merchant_branches,
    orders,
    profiles: [],
    merchant_members: [],
    order_status_events: [],
    order_item_modifiers: [],
    order_items: orders.map((o) => {
      const item = menu_items[+o.branch_id * 2]!
      return {
        id: o.id,
        order_id: o.id,
        item_name_ar: item.name_ar,
        item_name_en: item.name_en,
        quantity: 1,
        special_instructions: null,
      }
    }),
    menu_items,
    menu_categories: cities.flatMap((c) =>
      [0, 1].map((i) => ({
        id: c.id + i,
        branch_id: c.id,
        name_ar: i ? 'مشروبات' : 'أطباق رئيسية',
        name_en: i ? 'Drinks' : 'Mains',
        is_active: true,
      })),
    ),
    modifier_groups: cities.map((c) => ({
      id: c.id,
      branch_id: c.id,
      name_ar: 'إضافات',
      name_en: 'Extras',
      is_active: true,
    })),
    modifier_options: cities.map((c) => ({
      id: c.id,
      modifier_group_id: c.id,
      name_ar: 'صلصة إضافية',
      name_en: 'Extra sauce',
      price_delta_sar: 2,
      is_available: true,
    })),
    menu_item_modifier_groups: cities.map((c) => ({
      menu_item_id: c.id + '0',
      modifier_group_id: c.id,
    })),
    rider_profiles: Array.from({ length: 9 }, (_, i) => ({
      id: 'R-' + (101 + i),
      city_id: String(i % 3),
      kyc_status: i < 6 ? 'approved' : 'pending',
      availability: i < 3 ? 'online' : i < 6 ? 'busy' : 'offline',
      is_active: i < 6,
      license_expiry_date: '2031-01-01',
      iqama_expiry_date: '2030-05-01',
    })),
    delivery_zones: cities.map((c) => ({
      ...c,
      city_id: c.id,
      base_delivery_fee_sar: 8,
      per_km_fee_sar: 1.5,
      surge_multiplier: 1,
      is_active: true,
    })),
    promo_codes: ['BANLIS15', 'FREEDEL', 'AHLAN10', 'RIYADH20'].map(
      (code, i) => ({
        code,
        id: code,
        discount_type:
          i === 1 ? 'free_delivery' : i === 3 ? 'fixed_sar' : 'percentage',
        discount_value: [15, 0, 10, 20][i]!,
        min_order_sar: [40, 35, 25, 75][i]!,
        city_id: i === 3 ? '0' : null,
        is_active: true,
      }),
    ),
  }
}
export const labels: Record<string, string> = {
  placed: 'جديد',
  accepted: 'مقبول',
  preparing: 'قيد التحضير',
  ready_for_pickup: 'جاهز للاستلام',
  picked_up: 'تم الاستلام',
  arriving: 'اقترب المندوب',
  delivered: 'تم التوصيل',
  cancelled: 'ملغى',
  refunded: 'مسترد',
  pending_payment: 'بانتظار الدفع',
  offline: 'غير متصل',
  online: 'متصل',
  busy: 'مشغول',
  approved: 'معتمد',
  pending: 'معلق',
  under_review: 'قيد المراجعة',
  rejected: 'مرفوض',
  suspended: 'موقوف',
  captured: 'مدفوع',
  partially_refunded: 'مسترد جزئياً',
  authorized: 'مصرح',
  failed: 'فشل',
}

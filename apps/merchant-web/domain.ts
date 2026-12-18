import type { Ticket } from '@banlis/api-client'
export const advance: Partial<Record<Ticket['status'], Ticket['status']>> = {
  placed: 'accepted',
  accepted: 'preparing',
  preparing: 'ready_for_pickup',
}
export const inQueue = (o: Ticket) =>
  !!advance[o.status] || o.status === 'ready_for_pickup'
export function branchMode(mode: string) {
  return { is_busy: mode === 'busy', is_accepting_orders: mode === 'open' }
}
export function invoiceQR(seller: string, vat: string | null, o: Ticket) {
  if (!vat || !/^3\d{13}3$/.test(vat) || !o.zatca_issued_at || !seller.trim())
    return null
  const bytes: number[] = []
  for (const [i, s] of [
    seller,
    vat,
    new Date(o.zatca_issued_at).toISOString(),
    o.total_sar.toFixed(2),
    o.vat_amount_sar.toFixed(2),
  ].entries()) {
    const b = new TextEncoder().encode(s)
    if (b.length > 255) return null
    bytes.push(i + 1, b.length, ...b)
  }
  return btoa(String.fromCharCode(...bytes))
}
export const allergens = (s: string) =>
  Array.from(
    new Set(
      s
        .split(/[,،]/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  )

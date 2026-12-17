import type { Ticket, PortalRows } from '@banlis/api-client'
export function refundable(o: Ticket) {
  return (
    ['delivered', 'cancelled'].includes(o.status) &&
    ['captured', 'partially_refunded'].includes(o.payment_status)
  )
}
export function overdue(o: Ticket, now: number) {
  if (['delivered', 'cancelled', 'refunded'].includes(o.status)) return false
  return !!o.estimated_delivery_at && Date.parse(o.estimated_delivery_at) < now
}
export function approvable(r: PortalRows['rider_profiles'], today: string) {
  return (
    ['pending', 'under_review'].includes(r.kyc_status) &&
    [r.license_expiry_date, r.iqama_expiry_date].every(
      (d) => d !== null && d >= today,
    )
  )
}
export function validFees(base: number, km: number, surge: number) {
  return (
    [base, km, surge].every(Number.isFinite) &&
    base >= 0 &&
    km >= 0 &&
    surge >= 1 &&
    surge <= 99.99
  )
}

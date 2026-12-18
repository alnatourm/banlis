import type { BanlisClient, Delivery } from '@banlis/api-client'
export type Job = Pick<
  Delivery,
  | 'id'
  | 'order_id'
  | 'status'
  | 'rider_payout_sar'
  | 'distance_meters'
  | 'offer_expires_at'
  | 'pickup_location'
  | 'dropoff_location'
>
export const cap = 500
export const remaining = (end: number, now: number) =>
  Math.max(0, Math.ceil((end - now) / 1000))
export const deadline = (expires: string | null, now: number) =>
  Math.min(now + 30000, expires ? Date.parse(expires) : Infinity)
export const validProof = (otp: string, uri: string, demo: boolean) =>
  /^\d{4}$/.test(otp) &&
  validPhoto(uri, demo)
export const validPhoto = (uri: string, demo: boolean) =>
  (!uri ||
    /^https:\/\/[^\s]+$/i.test(uri) ||
    (demo && /^(file:|blob:|data:image\/|content:)/.test(uri)))
export async function jobs(db: BanlisClient, user: string) {
  const { data } = await db
    .from('deliveries')
    .select(
      'id,order_id,status,rider_payout_sar,distance_meters,offer_expires_at,pickup_location,dropoff_location',
    )
    .or('rider_id.eq.' + user + ',status.eq.pending_assignment')
    .in('status', [
      'offered',
      'pending_assignment',
      'accepted',
      'arrived_at_merchant',
      'picked_up',
      'en_route',
      'arrived_at_customer',
    ])
    .order('created_at')
    .throwOnError()
  return data
}
export const isOffer = (job: Job) =>
  ['pending_assignment', 'offered'].includes(job.status)

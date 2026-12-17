import { z } from 'zod'

export const orderStatusSchema = z.enum([
  'pending_payment', 'placed', 'accepted', 'preparing', 'ready_for_pickup',
  'picked_up', 'arriving', 'delivered', 'cancelled', 'refunded',
])
export type OrderStatus = z.infer<typeof orderStatusSchema>
export const roleSchema = z.enum(['customer', 'merchant_owner', 'merchant_staff', 'rider', 'admin'])
export type Role = z.infer<typeof roleSchema>

const merchants = ['merchant_owner', 'merchant_staff', 'admin'] as const
const dispatch = ['rider', 'admin'] as const
const resolution = ['admin'] as const

// Role eligibility only. The backend verifies ownership, assignment, payment,
// policy and audit requirements. Partial refunds belong to payment_status.
type Next = Partial<Record<OrderStatus, readonly Role[]>>
const transitions: Record<OrderStatus, Next> = {
  pending_payment: { placed: resolution, cancelled: ['customer', 'admin'], refunded: resolution },
  placed: { accepted: merchants, cancelled: ['customer', ...merchants], refunded: resolution },
  accepted: { preparing: merchants, cancelled: merchants, refunded: resolution },
  preparing: { ready_for_pickup: merchants, cancelled: merchants, refunded: resolution },
  ready_for_pickup: { picked_up: dispatch, refunded: resolution },
  picked_up: { arriving: dispatch, refunded: resolution },
  arriving: { delivered: dispatch, refunded: resolution },
  delivered: {},
  cancelled: {},
  refunded: {},
}

export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return transitions[from][to]?.includes(role) ?? false
}

export function allowedTransitions(from: OrderStatus, role: Role): OrderStatus[] {
  return orderStatusSchema.options.filter(to => canTransition(from, to, role))
}

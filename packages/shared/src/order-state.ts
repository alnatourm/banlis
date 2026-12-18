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
  pending_payment: { placed: resolution, cancelled: ['customer', 'admin'] },
  placed: { accepted: merchants, cancelled: ['customer', ...merchants] },
  accepted: { preparing: merchants, cancelled: merchants },
  preparing: { ready_for_pickup: merchants, cancelled: merchants },
  ready_for_pickup: { picked_up: dispatch },
  picked_up: { arriving: dispatch },
  arriving: { delivered: dispatch },
  delivered: { refunded: resolution },
  cancelled: { refunded: resolution },
  refunded: {},
}

export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return transitions[from][to]?.includes(role) ?? false
}

export function allowedTransitions(from: OrderStatus, role: Role): OrderStatus[] {
  return orderStatusSchema.options.filter(to => canTransition(from, to, role))
}

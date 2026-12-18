// Nonnegative order amounts in PostgreSQL numeric(10,2).
function checked(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 9_999_999_999)
    throw new RangeError('Amount outside SAR numeric(10,2)')
  return value
}

export function sarToHalalas(sar: string | number): number {
  const raw = String(sar)
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) throw new RangeError('Invalid SAR amount')
  const [whole, fraction = ''] = raw.split('.')
  return checked(Number(whole) * 100 + Number(fraction.padEnd(2, '0')))
}

export function halalasToSar(amount: number): string {
  return Math.floor(checked(amount) / 100) + '.' + String(amount % 100).padStart(2, '0')
}

export type OrderAmounts = {
  subtotal: number
  discount?: number
  deliveryFee?: number
  serviceFee?: number
  tip?: number
  vatBasisPoints?: number
}

// Matches compute_order_totals_and_vat. All intermediates fit safe integers.
export function vatBreakdown({
  subtotal, discount = 0, deliveryFee = 0, serviceFee = 0, tip = 0, vatBasisPoints = 1500,
}: OrderAmounts) {
  if (!Number.isInteger(vatBasisPoints) || vatBasisPoints < 0 || vatBasisPoints > 10000)
    throw new RangeError('VAT must be between 0 and 10000 basis points')
  const merchandise = Math.max(0, checked(subtotal) - checked(discount))
  const taxable = checked(merchandise + checked(deliveryFee) + checked(serviceFee))
  const vat = Math.floor((taxable * vatBasisPoints + 5000) / 10000)
  return { merchandise, taxable, vat, total: checked(taxable + vat + checked(tip)) }
}

export function computeRiderPayoutSar(deliveryFeeSar: number, tripDistanceMeters: number): number {
  // Round in halalas using integer metres to preserve SQL half-up ties.
  const feeShare = Math.round(deliveryFeeSar * 80)
  const distancePay = 500 + Math.round(tripDistanceMeters * 15 / 100)
  return Math.max(feeShare, distancePay, 800) / 100
}

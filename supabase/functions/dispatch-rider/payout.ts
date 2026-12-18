// Keep in sync with @banlis/shared and migration 0002 for standalone Edge bundling.
export function computeRiderPayoutSar(deliveryFeeSar: number, tripDistanceMeters: number): number {
  // Round in halalas using integer metres to preserve SQL half-up ties.
  const feeShare = Math.round(deliveryFeeSar * 80)
  const distancePay = 500 + Math.round(tripDistanceMeters * 15 / 100)
  return Math.max(feeShare, distancePay, 800) / 100
}

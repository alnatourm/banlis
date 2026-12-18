import { storage } from '@banlis/mobile/storage'
import type { Coordinates } from '@banlis/api-client'
import { shortAddressSchema } from '@banlis/shared'
import { cities } from './model'

export type Address = {
  city: number
  pin: Coordinates
  short: string
  district: string
  street: string
  building: string
  postal: string
}

const key = (id: string) => 'banlis:address:v1:' + id
export const clearAddress = (id: string) => storage.removeItem(key(id))
export const saveAddress = (id: string, address: Address) =>
  storage.setItem(key(id), JSON.stringify(address))

export async function readAddress(id: string): Promise<Address | undefined> {
  try {
    const raw = await storage.getItem(key(id))
    if (!raw) return
    const a: Address = JSON.parse(raw)
    if (
      Number.isInteger(a.city) && cities[a.city] &&
      Number.isFinite(a.pin?.p_lat) && Math.abs(a.pin.p_lat) <= 90 &&
      Number.isFinite(a.pin?.p_lng) && Math.abs(a.pin.p_lng) <= 180 &&
      shortAddressSchema.safeParse(a.short).success &&
      typeof a.street === 'string' && a.street.trim() &&
      typeof a.district === 'string' && a.district.trim() &&
      typeof a.building === 'string' && /^\d{4}$/.test(a.building) &&
      typeof a.postal === 'string' && /^\d{5}$/.test(a.postal)
    ) return a
  } catch {
    // Missing or damaged storage must not block address entry.
  }
}

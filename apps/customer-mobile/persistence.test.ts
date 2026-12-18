import { expect, it } from 'vitest'
import { createBanlisClient } from '@banlis/api-client'
import { storage } from '@banlis/mobile/storage'
import { saveAddress, readAddress, clearAddress } from './address'

const address = {
  city: 0,
  pin: { p_lat: 24.71, p_lng: 46.67 },
  short: 'ABCD1234',
  district: 'Test district',
  street: 'Test street',
  building: '0123',
  postal: '12345',
}

it('reads a saved session on client startup without native bindings', async () => {
  const storageKey = 'test-session'
  await storage.setItem(storageKey, JSON.stringify({
    user: { id: 'customer' },
    access_token: 'fixture',
    refresh_token: 'fixture',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }))
  const client = createBanlisClient('https://banlis.invalid', 'test', {
    auth: { storage, storageKey, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  })
  expect((await client.auth.getSession()).data.session?.user.id).toBe('customer')
  await storage.removeItem(storageKey)
  expect((await client.auth.getSession()).data.session).toBeNull()
})

it('isolates saved addresses by account and clears them on logout', async () => {
  await saveAddress('first', address)
  expect(await readAddress('first')).toEqual(address)
  expect(await readAddress('second')).toBeUndefined()
  await clearAddress('first')
  expect(await readAddress('first')).toBeUndefined()
})

it('rejects corrupt addresses, unknown cities and invalid pins', async () => {
  await storage.setItem('banlis:address:v1:bad', '{')
  expect(await readAddress('bad')).toBeUndefined()
  await saveAddress('bad', { ...address, city: -1 })
  expect(await readAddress('bad')).toBeUndefined()
  await saveAddress('bad', { ...address, pin: { p_lat: 91, p_lng: 0 } })
  expect(await readAddress('bad')).toBeUndefined()
})

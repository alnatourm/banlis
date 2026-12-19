import { expect, it, vi } from 'vitest'
import { quickLogin } from '../../packages/mobile/src/quickLogin'
import { addressBack, afterLogin, entryPage, loginDestination } from './navigation'

it('opens the intro once and returns to login after logout', () => {
  expect(entryPage('', 0)).toBe('intro')
  expect(entryPage('', 1)).toBe('login')
  expect(entryPage('user', 1)).toBe('restoring')
})

it('returns guests to login and prevents a back loop for a required address', () => {
  expect(addressBack(false, false)).toBe('login')
  expect(addressBack(true, false)).toBeNull()
  expect(addressBack(false, true)).toBe('home')
  expect(addressBack(true, true)).toBe('home')
})

it('lets a changed session restore and resumes guest checkout even with no nearby shops', () => {
  expect(loginDestination('', 'new', true, 2)).toBeNull()
  expect(loginDestination('old', 'new', false, 0)).toBeNull()
  expect(afterLogin(true, 2)).toBe('cart')
  expect(afterLogin(true, 0)).toBe('home')
  expect(afterLogin(false, 2)).toBe('address')
})

it('finishes same-user verification without waiting for an auth change', () => {
  expect(loginDestination('a', 'a', false, 0)).toBe('address')
  expect(loginDestination('a', 'a', true, 0)).toBe('home')
  expect(loginDestination('a', 'a', true, 1)).toBe('cart')
})

function fakeAuth() {
  return {
    signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
    verifyOtp: vi.fn().mockResolvedValue({ data: { user: { id: 'test' } }, error: null }),
  }
}

it.each(['500000101', '500000301'])('requests then verifies the configured test phone %s', async (number) => {
  const auth = fakeAuth()
  const phone = '+966' + number
  await expect(quickLogin(true, number, auth)).resolves.toBe('test')
  expect(auth.signInWithOtp).toHaveBeenCalledWith({ phone })
  expect(auth.signInWithOtp).toHaveBeenCalledBefore(auth.verifyOtp)
  expect(auth.verifyOtp).toHaveBeenCalledWith({ phone, token: '123456', type: 'sms' })
})

it('requires staging and a test phone even for offline demo', async () => {
  const auth = fakeAuth()
  await expect(quickLogin(false, '500000101', auth)).rejects.toThrow()
  await expect(quickLogin(true, undefined, auth)).rejects.toThrow()
  expect(auth.signInWithOtp).not.toHaveBeenCalled()
  await expect(quickLogin(false, '500000101')).rejects.toThrow()
  await expect(quickLogin(true, '500000101')).resolves.toBe('demo')
})

it('never falls back to demo when the provider fails or returns no user', async () => {
  const auth = fakeAuth()
  auth.signInWithOtp.mockResolvedValueOnce({ error: Error('send') })
  await expect(quickLogin(true, '500000101', auth)).rejects.toThrow('send')
  expect(auth.verifyOtp).not.toHaveBeenCalled()
  auth.verifyOtp.mockResolvedValueOnce({ data: {}, error: Error('verify') })
  await expect(quickLogin(true, '500000101', auth)).rejects.toThrow('verify')
  auth.verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: null })
  await expect(quickLogin(true, '500000101', auth)).rejects.toThrow('Missing test user')
})

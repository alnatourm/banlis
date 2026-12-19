import type { createBanlisClient } from '@banlis/api-client'
import { normalizeSaudiPhone } from '@banlis/shared'

type Auth = Pick<ReturnType<typeof createBanlisClient>['auth'], 'signInWithOtp' | 'verifyOtp'>

export async function quickLogin(staging: boolean, testPhone: string | undefined, auth?: Auth) {
  if (!staging || !testPhone) throw new Error('Test sign-in unavailable')
  if (!auth) return 'demo'
  const phone = normalizeSaudiPhone(testPhone)
  const sent = await auth.signInWithOtp({ phone })
  if (sent.error) throw sent.error
  const { data, error } = await auth.verifyOtp({ phone, token: '123456', type: 'sms' })
  if (error || !data.user) throw error ?? new Error('Missing test user')
  return data.user.id
}

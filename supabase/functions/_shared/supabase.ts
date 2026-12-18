import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export type UserRole =
  | 'customer'
  | 'merchant_owner'
  | 'merchant_staff'
  | 'rider'
  | 'admin'

export interface CallerContext {
  isServiceRole: boolean
  userId: string | null
  role: UserRole | 'service_role'
}

export function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

export function createServiceClient(): SupabaseClient {
  const url = getRequiredEnv('SUPABASE_URL')
  const serviceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY')
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

function decodeJwtRoleClaim(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const normalized = parts[1]!.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { role?: unknown }
    return typeof payload.role === 'string' ? payload.role : null
  } catch {
    return null
  }
}

export async function resolveCallerContext(
  req: Request,
  serviceClient: SupabaseClient,
): Promise<CallerContext | null> {
  const authHeader = req.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  if (!match) return null
  const token = match[1]!.trim()
  if (!token) return null

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (serviceRoleKey && token === serviceRoleKey) {
    return { isServiceRole: true, userId: null, role: 'service_role' }
  }

  // Fallback check if token is a signed service_role JWT verified via auth check or exact key match
  if (decodeJwtRoleClaim(token) === 'service_role' && serviceRoleKey && token === serviceRoleKey) {
    return { isServiceRole: true, userId: null, role: 'service_role' }
  }

  const { data: userData, error: userErr } = await serviceClient.auth.getUser(token)
  if (userErr || !userData.user) {
    return null
  }

  const { data: profile, error: profileErr } = await serviceClient
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (profileErr || !profile || !profile.is_active) {
    return null
  }

  return {
    isServiceRole: false,
    userId: profile.id as string,
    role: profile.role as UserRole,
  }
}

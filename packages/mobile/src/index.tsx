import {
  useState,
  useEffect,
  createContext,
  useContext,
  type ReactNode,
} from 'react'
import {
  AppState,
  Platform,
  Text,
  Pressable,
  View,
  TextInput,
  ScrollView,
  StatusBar,
  ActivityIndicator,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Location from 'expo-location'
import { createBanlisClient } from '@banlis/api-client'
import { banlisTheme } from '@banlis/ui'
import { localize, type Locale } from '@banlis/shared'

import { storage } from './storage'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
if (Boolean(url) !== Boolean(key))
  throw new Error('Incomplete Supabase configuration')
export const db =
  url && key
    ? createBanlisClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storage,
        },
      })
    : null
export function useMobileSession(demoUser = '', onLogout?: (id: string) => Promise<void>) {
  const [session, setSession] = useState({
    user: db ? undefined : demoUser,
    generation: 0,
  })
  useEffect(() => {
    if (!db) return
    const { auth } = db
    let mounted = true
    let current: string | undefined
    function update(user: string) {
      if (!mounted || current === user) return
      const previous = current
      current = user
      if (previous && onLogout) void onLogout(previous).catch(() => {})
      // Reset private component state on logout or a direct account switch.
      setSession(old => ({ user, generation: old.generation + (previous ? 1 : 0) }))
    }
    const { data: { subscription } } = auth.onAuthStateChange((_, session) => {
      update(session?.user.id ?? '')
    })
    // A newer auth event takes precedence over a delayed initial read.
    void auth.getSession().then(
      ({ data }) => { if (current === undefined) update(data.session?.user.id ?? '') },
      () => { if (current === undefined) update('') },
    )
    const listener = Platform.OS !== 'web'
      ? AppState.addEventListener('change', state => {
          if (state === 'active') void auth.startAutoRefresh()
          else void auth.stopAutoRefresh()
        })
      : undefined
    return () => {
      mounted = false
      subscription.unsubscribe()
      listener?.remove()
    }
  }, [onLogout])
  return session
}

export async function gps() {
  if (!(await Location.requestForegroundPermissionsAsync()).granted)
    throw Error()
  const { coords } = await Location.getCurrentPositionAsync({})
  return { p_lat: coords.latitude, p_lng: coords.longitude }
}
export const point = ({ p_lat, p_lng }: { p_lat: number; p_lng: number }) =>
  'POINT(' + p_lng + ' ' + p_lat + ')'
const colors = banlisTheme.colors
function palette(locale: Locale, dark: boolean) {
  const ar = locale === 'ar'
  return {
    ...localize(locale),
    ar,
    dark,
    t: (a: string, b: string) => (ar ? a : b),
    bg: dark ? colors.surface.darkCanvas : colors.surface.canvas,
    card: dark ? colors.surface.darkCard : colors.surface.card,
    ink: dark ? colors.ink.darkPrimary : colors.ink.primary,
    muted: dark ? colors.ink.darkSecondary : colors.ink.secondary,
    edge: dark ? colors.border.dark : colors.border.default,
    accent: dark ? '#FF6A2B' : colors.brand.primary,
  }
}
const Theme = createContext(palette('ar', false))
export const useTheme = () => useContext(Theme)
type Children = { children: ReactNode }
export function Label({
  children,
  big = false,
  muted = false,
}: Children & { big?: boolean; muted?: boolean }) {
  const c = useTheme()
  return (
    <Text
      style={{
        writingDirection: c.direction,
        textAlign: c.ar ? 'right' : 'left',
        color: muted ? c.muted : c.ink,
        fontSize: big ? 23 : 15,
        lineHeight: big ? 34 : 24,
        fontWeight: big ? '800' : '500',
        fontVariant: ['tabular-nums'],
      }}
    >
      {children}
    </Text>
  )
}
export function Row({ children }: Children) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
      }}
    >
      {children}
    </View>
  )
}
export function Card({ children }: Children) {
  const c = useTheme()
  return (
    <View
      style={{
        padding: 16,
        gap: 10,
        borderRadius: 20,
        backgroundColor: c.card,
        borderWidth: 1,
        borderColor: c.edge,
      }}
    >
      {children}
    </View>
  )
}
export function Button({
  children,
  on,
  primary = false,
  disabled = false,
}: Children & { on: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={on}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 12,
        justifyContent: 'center',
        borderRadius: 14,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        backgroundColor: primary ? c.accent : c.dark ? '#1C2434' : '#FFF2EC',
      })}
    >
      <Text
        style={{
          color: primary
            ? c.dark
              ? '#0B0F17'
              : 'white'
            : c.dark
              ? '#FFAB80'
              : '#B83200',
          fontSize: 15,
          fontWeight: '700',
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        }}
      >
        {children}
      </Text>
    </Pressable>
  )
}
export function Field({
  title,
  value,
  set,
  ltr = false,
  numeric = false,
  otp = false,
}: {
  title: string
  value: string
  set: (s: string) => void
  ltr?: boolean
  numeric?: boolean
  otp?: boolean
}) {
  const c = useTheme()
  return (
    <View>
      <Label muted>{title}</Label>
      <TextInput
        accessibilityLabel={title}
        value={value}
        onChangeText={set}
        autoComplete={otp ? 'one-time-code' : 'off'}
        keyboardType={numeric ? 'number-pad' : 'default'}
        style={{
          minHeight: 50,
          color: c.ink,
          fontSize: 17,
          padding: 12,
          borderColor: c.edge,
          borderRadius: 12,
          borderWidth: 1,
          writingDirection: ltr ? 'ltr' : c.direction,
          textAlign: ltr || !c.ar ? 'left' : 'right',
        }}
      />
    </View>
  )
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Notice ? e.message : '!')
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, setError }
}
export class Notice extends Error {}
export function Shell({
  children,
  dark = false,
  task,
  footer,
}: Children & {
  dark?: boolean
  task: ReturnType<typeof useTask>
  footer?: ReactNode
}) {
  const [lang, setLang] = useState<Locale>('ar')
  const c = palette(lang, dark)
  return (
    <Theme.Provider value={c}>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: c.bg, direction: c.direction }}
      >
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
        <View
          style={{
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            flex: 1,
            paddingHorizontal: 16,
          }}
        >
          <Row>
            <Label big>{dark ? 'BANLIS  /  RIDER' : 'BANLIS  •  بانلس'}</Label>
            {!db && <Label muted>{c.t('تجريبي', 'Demo')}</Label>}
            <Button on={() => setLang(c.ar ? 'en' : 'ar')}>
              {c.ar ? 'English' : 'العربية'}
            </Button>
          </Row>
          {task.busy && <ActivityIndicator color={c.accent} />}
          {!!task.error && (
            <Button on={() => task.setError('')}>
              {task.error === '!'
                ? c.t(
                    'تعذر إتمام العملية، تحقق من البيانات والاتصال',
                    'Check your details and connection, then retry',
                  )
                : task.error}{' '}
              ×
            </Button>
          )}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14, paddingVertical: 20 }}
          >
            {children}
          </ScrollView>
          {footer}
        </View>
      </SafeAreaView>
    </Theme.Provider>
  )
}
export function Login({
  done,
  guest,
  task,
}: {
  done?: (id: string) => void
  guest?: () => void
  task: ReturnType<typeof useTask>
}) {
  const { t } = useTheme()
  const [phone, setPhone] = useState(''),
    [code, setCode] = useState(''),
    [sent, setSent] = useState(false),
    [left, setLeft] = useState(0)
  useEffect(() => {
    if (!left) return
    const id = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(id)
  }, [left])
  const number = '+966' + phone.replace(/^0/, '')
  function send() {
    return task.run(async () => {
      if (!/^\+9665\d{8}$/.test(number))
        throw new Notice(t('تحقق من رقم الجوال', 'Invalid mobile number'))
      if (db && (await db.auth.signInWithOtp({ phone: number })).error)
        throw Error()
      setSent(true)
      setLeft(45)
    })
  }
  return (
    <Card>
      <Label big>{t('تسجيل الدخول', 'Sign in')}</Label>
      {!sent ? (
        <>
          <Field title="+966 • 5X XXX XXXX" numeric ltr value={phone} set={setPhone} />
          <Button primary on={send}>
            {t('إرسال رمز التحقق', 'Send verification code')}
          </Button>
        </>
      ) : (
        <>
          <Label>{number}</Label>
          <Field
            title={t('رمز التحقق', 'Verification code')}
            otp
            numeric
            ltr
            value={code}
            set={setCode}
          />
          <Button
            disabled={!/^\d{4,6}$/.test(code)}
            primary
            on={() =>
              task.run(async () => {
                if (!db) return done?.('demo')
                const { data, error } = await db.auth.verifyOtp({
                  phone: number,
                  token: code,
                  type: 'sms',
                })
                if (error || !data.user)
                  throw new Notice(t('رمز غير صالح', 'Invalid code'))
                done?.(data.user.id)
              })
            }
          >
            {t('تحقق', 'Verify')}
          </Button>
          <Button disabled={left > 0} on={send}>
            {t('إعادة الإرسال', 'Resend')} {left || ''}
          </Button>
          <Button
            on={() => {
              setSent(false)
              setCode('')
            }}
          >
            {t('تعديل الرقم', 'Change phone')}
          </Button>
        </>
      )}
      {!db && (
        <Button on={() => done?.('demo')}>
          {t('بدء التجربة بدون رسالة', 'Try demo without SMS')}
        </Button>
      )}
      {guest && <Button on={guest}>{t('تصفح كضيف', 'Browse as guest')}</Button>}
    </Card>
  )
}

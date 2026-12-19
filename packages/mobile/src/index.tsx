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
  Image,
  type ViewStyle,
  type TextStyle,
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
import { banlisTheme, darkColors } from '@banlis/ui'
import { isStagingEnv, localize, normalizeSaudiPhone, type Locale } from '@banlis/shared'

import { quickLogin } from './quickLogin'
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
export const isStaging = isStagingEnv(process.env.EXPO_PUBLIC_ENV, Boolean(db))
export function useMobileSession(
  demoUser = '',
  onLogout?: (id: string) => Promise<void>,
) {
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
      setSession((old) => ({
        user,
        generation: old.generation + (previous ? 1 : 0),
      }))
    }
    const {
      data: { subscription },
    } = auth.onAuthStateChange((_, session) => {
      update(session?.user.id ?? '')
    })
    // A newer auth event takes precedence over a delayed initial read.
    void auth.getSession().then(
      ({ data }) => {
        if (current === undefined) update(data.session?.user.id ?? '')
      },
      () => {
        if (current === undefined) update('')
      },
    )
    const listener =
      Platform.OS !== 'web'
        ? AppState.addEventListener('change', (state) => {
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
    accent: dark ? darkColors.primary : colors.brand.primary,
    surface: dark ? darkColors.card : colors.surface.card,
    elevated: dark ? darkColors.elevated : colors.surface.subtle,
    subtleInk: colors.ink.muted,
    accentDark: dark ? '#FFAB80' : colors.brand.primaryDark,
    accentSoft: dark ? '#2A1810' : colors.brand.primarySoft,
    emerald: dark ? '#34D399' : colors.brand.secondary,
    emeraldSoft: dark
      ? darkColors.status.successBg
      : colors.brand.secondarySoft,
    warning: dark ? darkColors.status.warningText : colors.status.warningText,
    warningSoft: dark ? darkColors.status.warningBg : colors.status.warningBg,
    danger: dark ? darkColors.status.dangerText : colors.status.dangerText,
    dangerSoft: dark ? darkColors.status.dangerBg : colors.status.dangerBg,
    info: dark ? darkColors.status.infoText : colors.status.infoText,
    gold: colors.brand.gold,
    onAccent: dark ? darkColors.canvas : colors.surface.card,
  }
}
const Theme = createContext(palette('ar', false))
export const useTheme = () => useContext(Theme)
type Children = { children: ReactNode }
export function Label({
  children,
  big = false,
  muted = false,
  style,
  lines,
}: Children & {
  big?: boolean
  muted?: boolean
  style?: TextStyle
  lines?: number
}) {
  const c = useTheme()
  return (
    <Text
      numberOfLines={lines}
      style={{
        writingDirection: c.direction,
        textAlign: c.ar ? 'right' : 'left',
        color: muted ? c.muted : c.ink,
        fontSize: big ? 23 : 15,
        lineHeight: big ? 34 : 24,
        fontWeight: big ? '800' : '500',
        fontVariant: ['tabular-nums'],
        ...style,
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
export function Card({
  children,
  noPad,
  tone = 'default',
  onPress,
  style,
}: Children & {
  noPad?: boolean
  tone?: 'default' | 'urgent' | 'elevated'
  onPress?: () => void
  style?: ViewStyle
}) {
  const c = useTheme(),
    urgent = tone === 'urgent'
  const frame: ViewStyle = {
    padding: noPad ? 0 : 16,
    gap: noPad ? 0 : 10,
    borderRadius: urgent ? 20 : 16,
    overflow: 'hidden',
    borderWidth: urgent ? 2 : 1,
    borderColor: urgent ? c.accent : c.edge,
    backgroundColor: tone === 'elevated' ? c.elevated : c.card,
    ...(!c.dark && {
      shadowColor: c.ink,
      shadowOpacity: 0.05,
      shadowRadius: 8,
      elevation: 2,
    }),
    ...style,
  }
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [frame, pressed && { opacity: 0.8 }]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={frame}>{children}</View>
  )
}
export function Button({
  children,
  on,
  primary,
  disabled,
  variant = primary ? 'primary' : 'secondary',
  size = 'md',
  pill,
  icon,
  style,
  color,
}: Children & {
  on: () => void
  primary?: boolean
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  pill?: boolean
  icon?: ReactNode
  style?: ViewStyle
  color?: string
}) {
  const c = useTheme()
  const [backgroundColor, ink] = {
    primary: [c.accent, c.onAccent],
    secondary: [c.dark ? c.elevated : c.accentSoft, c.accentDark],
    outline: [c.card, c.ink],
    ghost: ['transparent', c.accentDark],
    danger: [c.dangerSoft, c.danger],
  }[variant]
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={size === 'sm' ? 6 : undefined}
      onPress={on}
      style={({ pressed }) => ({
        minHeight: { sm: 36, md: 46, lg: 52 }[size],
        borderRadius: pill ? 9999 : { sm: 10, md: 12, lg: 14 }[size],
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 5,
        borderWidth: variant === 'outline' ? 1 : 0,
        borderColor: c.edge,
        backgroundColor,
        ...style,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
      })}
    >
      {icon}
      <Text
        style={{
          flexShrink: 1,
          color: color ?? ink,
          fontSize: { sm: 13, md: 15, lg: 16 }[size],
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
export function RemoteImage({
  uri,
  width = '100%',
  height,
  radius = 0,
  fallbackIcon = '🍽️',
  fallbackLabel,
  style,
}: {
  uri?: string | null
  width?: ViewStyle['width']
  height: number
  radius?: number
  fallbackIcon?: string
  fallbackLabel?: string
  style?: ViewStyle
}) {
  const c = useTheme(),
    [failed, fail] = useState<string>()
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.elevated,
        ...style,
      }}
    >
      {uri && failed !== uri ? (
        <Image
          key={uri}
          source={{ uri }}
          resizeMode="cover"
          style={{ width: '100%', height: '100%' }}
          onError={() => fail(uri)}
        />
      ) : (
        <Text
          style={{
            fontSize: height > 100 ? 42 : 21,
            fontWeight: '800',
            color: c.accentDark,
          }}
        >
          {fallbackLabel?.trim().slice(0, 2) || fallbackIcon}
        </Text>
      )}
    </View>
  )
}
export function Badge({
  label,
  tone = 'neutral',
  dot,
  large,
}: {
  label: string
  tone?: 'brand' | 'emerald' | 'gold' | 'danger' | 'neutral'
  dot?: boolean
  large?: boolean
}) {
  const c = useTheme()
  const [backgroundColor, color] = {
    brand: [c.accentSoft, c.accentDark],
    emerald: [c.emeraldSoft, c.emerald],
    gold: [c.warningSoft, c.warning],
    danger: [c.dangerSoft, c.danger],
    neutral: [c.elevated, c.muted],
  }[tone]
  return (
    <View
      style={{
        backgroundColor,
        borderRadius: 9999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        maxWidth: '100%',
      }}
    >
      {dot && (
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: color,
          }}
        />
      )}
      <Text
        style={{
          color,
          fontWeight: large ? '800' : '700',
          fontSize: large ? 16 : 12,
          fontVariant: ['tabular-nums'],
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
    </View>
  )
}
export function BottomNav<K extends string>({
  items,
  active,
  onSelect,
}: {
  items: { key: K; label: string; icon: string; badge?: number }[]
  active: string
  onSelect: (k: K) => void
}) {
  const c = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        height: 60,
        borderTopWidth: 1,
        borderColor: c.edge,
        backgroundColor: c.card,
        paddingHorizontal: 6,
      }}
    >
      {items.map(({ key, label, icon, badge }) => {
        const selected = active === key,
          color = selected ? c.accent : c.subtleInk
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(key)}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              borderTopWidth: 2,
              borderColor: selected ? c.accent : 'transparent',
            }}
          >
            <Text style={{ fontSize: 20, color }}>{icon}</Text>
            <Text style={{ fontSize: 11, fontWeight: '700', color }}>
              {label}
            </Text>
            {!!badge && (
              <View style={{ position: 'absolute', end: 0 }}>
                <Badge tone="brand" label={String(badge)} />
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}
export function StickyBar({
  label,
  meta,
  badge,
  onPress,
  tone = 'brand',
}: {
  label: string
  meta?: string
  badge?: string | number
  onPress: () => void
  tone?: 'brand' | 'emerald'
}) {
  const c = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        height: 54,
        marginHorizontal: 16,
        marginBottom: 10,
        borderRadius: 14,
        backgroundColor: tone === 'brand' ? c.accent : c.emerald,
        paddingHorizontal: 16,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'space-between',
        elevation: 4,
      }}
    >
      {badge != null && <Badge label={String(badge)} />}
      <Label style={{ flex: 1, fontWeight: '800', color: c.onAccent }}>
        {label}
      </Label>
      <Label style={{ color: c.onAccent, fontWeight: '700' }}>
        {meta} {c.ar ? '‹' : '›'}
      </Label>
    </Pressable>
  )
}
export function Divider() {
  const c = useTheme()
  return <View style={{ height: 1, backgroundColor: c.edge }} />
}
export function Field({
  title,
  value,
  set,
  ltr = false,
  numeric = false,
  otp = false,
  pin = false,
}: {
  title: string
  value: string
  set: (s: string) => void
  ltr?: boolean
  numeric?: boolean
  otp?: boolean
  pin?: boolean
}) {
  const c = useTheme()
  return (
    <View>
      <Label muted>{title}</Label>
      <TextInput
        maxLength={pin ? 4 : undefined}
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
          ...(pin
            ? {
                textAlign: 'center' as const,
                fontSize: 24,
                letterSpacing: 8,
                fontVariant: ['tabular-nums' as const],
              }
            : {}),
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
const noToggle = () => undefined
const Language = createContext<() => void>(noToggle)
export function MobileTheme({
  children,
  dark = false,
}: Children & { dark?: boolean }) {
  const [lang, setLang] = useState<Locale>('ar')
  return (
    <Language.Provider value={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
      <Theme.Provider value={palette(lang, dark)}>{children}</Theme.Provider>
    </Language.Provider>
  )
}
export function Shell({
  children,
  dark = false,
  task,
  footer,
  headerSlot,
  stickyBar,
  bottomNav,
  hideHeader,
  screenKey,
  banner,
}: Children & {
  dark?: boolean
  task: ReturnType<typeof useTask>
  footer?: ReactNode
  headerSlot?: ReactNode
  stickyBar?: ReactNode
  bottomNav?: ReactNode
  hideHeader?: boolean
  screenKey?: string
  banner?: ReactNode
}) {
  const inherited = useTheme(),
    toggle = useContext(Language)
  const [lang, setLang] = useState<Locale>('ar')
  const c = toggle === noToggle ? palette(lang, dark) : inherited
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
          }}
        >
          {!hideHeader && (
            <View
              style={{
                minHeight: 52,
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderBottomWidth: 1,
                borderColor: c.edge,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <View style={{ alignItems: 'center' }}>
                <Badge
                  tone={c.dark ? 'neutral' : 'brand'}
                  label={c.dark ? 'BANLIS / RIDER' : 'BANLIS • بانلس'}
                />
                {!db && (
                  <Text style={{ color: c.muted, fontSize: 10 }}>
                    {c.t('تجريبي', 'Demo')}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>{headerSlot}</View>
              <Button
                size="sm"
                pill
                variant="outline"
                on={
                  toggle === noToggle
                    ? () => setLang(c.ar ? 'en' : 'ar')
                    : toggle
                }
              >
                {c.ar ? 'EN' : 'العربية'}
              </Button>
            </View>
          )}
          {banner}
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
            key={screenKey}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              gap: 14,
              paddingHorizontal: 16,
              paddingTop: 14,
              paddingBottom: stickyBar ? 88 : 24,
            }}
          >
            {children}
          </ScrollView>
          {footer}
          {stickyBar}
          {bottomNav}
        </View>
      </SafeAreaView>
    </Theme.Provider>
  )
}
export function Login({
  done,
  guest,
  task,
  testPhone,
}: {
  done?: (id: string) => void
  guest?: () => void
  task: ReturnType<typeof useTask>
  testPhone?: string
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
  const allowTest = isStaging && process.env.EXPO_PUBLIC_ENV !== 'production'
  const number = normalizeSaudiPhone(phone)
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
          <Field
            title="+966 • 5X XXX XXXX"
            numeric
            ltr
            value={phone}
            set={setPhone}
          />
          <Button primary on={send}>
            {t('إرسال رمز التحقق', 'Send verification code')}
          </Button>
          {allowTest && testPhone && (
            <>
              <Button
                disabled={task.busy}
                on={() =>
                  task.run(async () => {
                    const id = await quickLogin(allowTest, testPhone, db?.auth)
                    done?.(id)
                  })
                }
              >
                {t('دخول تجريبي فوري', 'Quick fake sign-in')}
              </Button>
              <Button on={() => setPhone(testPhone)}>
                {t('تعبئة رقم تجريبي', 'Use test phone')}
              </Button>
            </>
          )}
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
          {allowTest && (
            <Button on={() => setCode('123456')}>
              {t('إدخال رمز الاختبار 123456', 'Use test code 123456')}
            </Button>
          )}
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
      {allowTest && !db && (
        <Button on={() => done?.('demo')}>
          {t('بدء التجربة بدون رسالة', 'Try demo without SMS')}
        </Button>
      )}
      {guest && <Button on={guest}>{t('تصفح كضيف', 'Browse as guest')}</Button>}
    </Card>
  )
}

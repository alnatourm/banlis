import { coordinates } from '@banlis/mobile/geo'
import { useState, useEffect, useRef } from 'react'
import { ActivityIndicator, Modal, View, Linking } from 'react-native'
import * as Camera from 'expo-image-picker'
import {
  Shell,
  MobileTheme,
  Badge,
  RemoteImage,
  Card,
  Row,
  Label,
  Button,
  Field,
  useTheme,
  db,
  isStaging,
  gps,
  point,
  Login,
  useTask,
  useMobileSession,
  Notice,
} from '@banlis/mobile'
import * as api from '@banlis/api-client'
import {
  cap,
  remaining,
  deadline,
  validProof,
  validPhoto,
  type Job,
  jobs,
  isOffer,
} from '../dispatch'

export default function App() {
  const task = useTask()
  const { user } = useMobileSession('demo')
  return (
    <MobileTheme dark>
      {user ? (
        <Rider key={user} user={user} task={task} />
      ) : (
        <Shell dark task={task}>
          {user === undefined ? <ActivityIndicator /> : <Login task={task} testPhone="500000301" />}
        </Shell>
      )}
    </MobileTheme>
  )
}
function Meter({ value, color }: { value: number; color: string }) {
  const c = useTheme()
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{
        min: 0,
        max: 100,
        now: Math.min(100, Math.round(value * 100)),
      }}
      style={{
        height: 6,
        borderRadius: 6,
        overflow: 'hidden',
        backgroundColor: c.edge,
      }}
    >
      <View
        style={{
          height: 6,
          borderRadius: 6,
          backgroundColor: color,
          width: `${Math.min(100, value * 100)}%`,
        }}
      />
    </View>
  )
}
function Rider({
  task,
  user,
}: {
  user: string
  task: ReturnType<typeof useTask>
}) {
  const c = useTheme(),
    { t, direction, strings: s } = c,
    { run } = task
  const [online, setOnline] = useState(false),
    [zone, setZone] = useState(''),
    [job, setJob] = useState<Job>(),
    [end, setEnd] = useState(0),
    [now, setNow] = useState(Date.now())
  const [otp, setOtp] = useState(''),
    [photo, setPhoto] = useState(''),
    [modal, setModal] = useState(false),
    [ledger, setLedger] = useState(false)
  const [cash, setCash] = useState(db ? 0 : 279),
    [earned, setEarned] = useState(db ? 0 : 86),
    [cod, setCod] = useState<number | null>(),
    [count, setCount] = useState(db ? 0 : 5)
  const ignored = useRef(new Set<string>())
  const left = remaining(end, now)
  const offer = job && isOffer(job)
  const pickup = job && ['accepted', 'arrived_at_merchant'].includes(job.status)
  const pod = job?.status === 'arrived_at_customer'
  const destination = coordinates(
    pickup ? job?.pickup_location : job?.dropoff_location,
  )
  function dismiss() {
    if (job) ignored.current.add(job.id)
    setJob(undefined)
    setCod(undefined)
    setOtp('')
    setPhoto('')
    setModal(false)
  }
  useEffect(() => {
    if (!offer) return
    const id = setInterval(() => setNow(Date.now()), 250)
    if (!left && !task.busy) dismiss()
    return () => clearInterval(id)
  }, [offer, left, task.busy])
  useEffect(() => {
    if (!db || !online) return
    const client = db
    const timer = setInterval(async () => {
      try {
        const coords = await gps()
        await client
          .from('rider_locations')
          .upsert({
            rider_id: user,
            location: point(coords),
            recorded_at: new Date().toISOString(),
          })
          .throwOnError()
      } catch {
        task.setError(t('تعذر تحديث الموقع', 'Location update failed'))
      }
    }, 15000)
    return () => clearInterval(timer)
  }, [user, online])
  async function info(order: string) {
    if (!db) {
      setCod(62.1)
      return
    }
    const { data } = await db
      .from('orders')
      .select('payment_method,total_sar')
      .eq('id', order)
      .single()
      .throwOnError()
    setCod(data.payment_method === 'cod' ? data.total_sar : null)
  }
  async function find() {
    const list: Job[] = db
      ? await jobs(db, user)
      : [
          {
            id: String(Date.now()),
            order_id: 'BNL-' + (3400 + count),
            status: 'offered',
            rider_payout_sar: 18.5,
            distance_meters: 4200,
            offer_expires_at: null,
            pickup_location: { coordinates: [46.675, 24.713] },
            dropoff_location: { coordinates: [46.691, 24.739] },
          },
        ]
    const next =
      list.find((j) => !isOffer(j)) ??
      list.find(
        (j) =>
          !ignored.current.has(j.id) &&
          deadline(j.offer_expires_at, Date.now()) > Date.now(),
      )
    if (!next) throw new Notice(t('لا توجد عروض حالياً', 'No offers right now'))
    setNow(Date.now())
    setEnd(deadline(next.offer_expires_at, Date.now()))
    setJob(next)
    setLedger(false)
    if (!isOffer(next) || !db) await info(next.order_id)
    else {
      // Pending offers may be visible before order details are readable.
      const { data } = await db
        .from('orders')
        .select('payment_method,total_sar')
        .eq('id', next.order_id)
        .maybeSingle()
      if (data) setCod(data.payment_method === 'cod' ? data.total_sar : null)
    }
  }
  async function toggle() {
    if (db) {
      if (!online) {
        const profile = (
          await db
            .from('rider_profiles')
            .select('kyc_status,is_active,availability')
            .eq('id', user)
            .single()
            .throwOnError()
        ).data
        if (profile.kyc_status !== 'approved' || !profile.is_active)
          throw new Notice(
            t('الحساب بانتظار التفعيل', 'Rider approval required'),
          )
        let pin: api.Coordinates
        try {
          pin = await gps()
        } catch (err) {
          if (!isStaging) throw err
          pin = { p_lat: 24.7136, p_lng: 46.6753 }
        }
        let zone = (await api.checkDeliveryZone(db, pin).throwOnError())
          .data[0]
        if (!zone && isStaging) {
          pin = { p_lat: 24.7136, p_lng: 46.6753 }
          zone = (await api.checkDeliveryZone(db, pin).throwOnError()).data[0]
        }
        if (!zone)
          throw new Notice(t('خارج نطاق الخدمة', 'Outside service area'))
        setZone(t(zone.zone_name_ar, zone.zone_name_en))
        await db
          .from('rider_locations')
          .upsert({
            rider_id: user,
            location: point(pin),
            recorded_at: new Date().toISOString(),
          })
          .throwOnError()
        if (profile.availability === 'busy') {
          setOnline(true)
          await find()
          return
        }
      }
      await db
        .from('rider_profiles')
        .update({ availability: online ? 'offline' : 'online' })
        .eq('id', user)
        .select('id')
        .single()
        .throwOnError()
    } else setZone(t('الملقا · الرياض', 'Al Malqa · Riyadh'))
    setOnline(!online)
    if (!online && cash < cap) await find()
  }
  async function accept() {
    if (!job || Date.now() >= end || cash >= cap) return
    const accepted: Job = db
      ? (await api.claimDeliveryOffer(db, job.order_id).throwOnError()).data
      : { ...job, status: 'accepted' }
    setJob(accepted)
    await info(job.order_id)
  }
  async function advance() {
    if (!job) return
    if (db)
      await api
        .transitionOrderStatus(
          db,
          job.order_id,
          pickup ? 'picked_up' : 'arriving',
        )
        .throwOnError()
    setJob({ ...job, status: pickup ? 'picked_up' : 'arrived_at_customer' })
  }
  async function finish(confirmed: boolean) {
    setModal(false)
    if (
      !job ||
      !pod ||
      cod === undefined ||
      !validProof(otp, photo, !db) ||
      (cod !== null && !confirmed)
    )
      return
    if (db)
      await api
        .completeDeliveryWithPod(db, {
          p_delivery_id: job.id,
          p_otp: otp,
          p_pod_photo_url: photo || null,
          p_cod_collected_sar: cod,
        })
        .throwOnError()
    setCash(cash + (cod ?? 0))
    setEarned(earned + job.rider_payout_sar)
    setCount(count + 1)
    dismiss()
    setLedger(true)
  }
  const meterColor =
    cash >= cap ? c.danger : cash >= cap * 0.8 ? c.gold : c.emerald
  const step = pickup ? 0 : pod ? 2 : 1
  const status = (
    <Card
      style={{
        marginHorizontal: 16,
        marginTop: 8,
        padding: 10,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: online ? c.emerald : c.subtleInk,
        }}
      />
      <Label style={{ flex: 1, fontWeight: '700' }}>
        {online ? t('متصل', 'Online') + ' · ' + zone : t('غير متصل', 'Offline')}
      </Label>
      <Button
        size="sm"
        pill
        primary={!online}
        color={online ? c.danger : c.bg}
        style={{ minHeight: 40, borderWidth: 1 }}
        disabled={!!job || task.busy}
        on={() => run(toggle)}
      >
        {online ? t('قطع الاتصال', 'Go offline') : t('بدء العمل', 'Go online')}
      </Button>
    </Card>
  )
  return (
    <Shell dark task={task} banner={status} screenKey={job?.status ?? 'idle'}>
      {!job && (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[
              t('أرباح الوردية', 'Shift earnings'),
              t('التوصيلات', 'Deliveries'),
              t('العهدة النقدية', 'Cash cap'),
            ].map((title, i) => (
              <Card
                key={title}
                tone="elevated"
                style={{ flex: 1, padding: 8, gap: 5 }}
              >
                <Label muted style={{ fontSize: 12, lineHeight: 18 }}>
                  {title}
                </Label>
                <Label
                  style={{
                    color: i === 0 ? c.emerald : c.ink,
                    fontSize: i === 2 ? 14 : 20,
                    fontWeight: '800',
                  }}
                >
                  {
                    [
                      earned.toFixed(2) + ' ' + s.currency,
                      count,
                      cash.toFixed(0) + ' / ' + cap + ' ' + s.currency,
                    ][i]
                  }
                </Label>
                {i === 2 && <Meter value={cash / cap} color={meterColor} />}
              </Card>
            ))}
          </View>
          {cash >= cap && (
            <Card style={{ backgroundColor: c.dangerSoft }}>
              <Label style={{ color: c.danger }}>
                {t(
                  'بلغت حد النقد، سدّد العهدة قبل استلام عروض جديدة',
                  'Cash cap reached. Settle cash before accepting more jobs.',
                )}
              </Label>
            </Card>
          )}
          {online ? (
            <Button
              primary
              size="lg"
              disabled={cash >= cap || task.busy}
              on={() => run(find)}
            >
              {t('بحث عن عروض', 'Check offers')}
            </Button>
          ) : (
            <Label muted>
              {t(
                'فعّل الموقع لاستقبال الطلبات',
                'Go online with location to receive jobs',
              )}
            </Label>
          )}
          {db && (
            <Button
              disabled={task.busy}
              on={() =>
                run(async () => {
                  if (!db) return
                  if (online) await toggle()
                  const { error } = await db.auth.signOut({ scope: 'local' })
                  if (error) throw error
                })
              }
            >
              {t('تسجيل الخروج', 'Sign out')}
            </Button>
          )}
          <Button on={() => setLedger(!ledger)}>
            {t('الأرباح والعهدة', 'Earnings & cash')}
          </Button>
        </>
      )}
      {job && offer && (
        <Card tone="urgent">
          <Row>
            <Label style={{ fontSize: 18, fontWeight: '800' }}>
              ⚡ {t('عرض توصيل جديد', 'New delivery offer')}
            </Label>
            <Badge large tone="gold" label={'⏱ ' + left + t('ث', 's')} />
          </Row>
          <Meter value={left / 30} color={c.accent} />
          <Card tone="elevated" style={{ padding: 14, borderRadius: 14 }}>
            <Label muted>{t('أرباحك المضمونة', 'Guaranteed payout')}</Label>
            <Row>
              <Label big style={{ fontSize: 28 }}>
                {job.rider_payout_sar.toFixed(2)} {s.currency}
              </Label>
              <Label muted>
                {job.distance_meters == null
                  ? '—'
                  : (job.distance_meters / 1000).toFixed(1)}{' '}
                {t('كم', 'km')}
              </Label>
            </Row>
            <Row>
              {cod === undefined ? (
                <Badge
                  label={t('تفاصيل الدفع عند القبول', 'Payment on acceptance')}
                />
              ) : cod === null ? (
                <Badge
                  tone="emerald"
                  label={t('✓ مدفوع مسبقاً', '✓ Prepaid')}
                />
              ) : (
                <Badge
                  tone="gold"
                  label={
                    t('💵 تحصيل نقدي ', '💵 COD ') +
                    cod.toFixed(2) +
                    ' ' +
                    s.currency
                  }
                />
              )}
            </Row>
          </Card>
          <View>
            {[job.pickup_location, job.dropoff_location].map((loc, i) => (
              <View
                key={i}
                style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
              >
                <View style={{ alignItems: 'center' }}>
                  <View
                    style={{
                      height: 20,
                      width: 2,
                      backgroundColor: i ? c.edge : 'transparent',
                    }}
                  />
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: i ? c.emerald : c.accent,
                    }}
                  />
                  <View
                    style={{
                      height: 20,
                      width: 2,
                      backgroundColor: i ? 'transparent' : c.edge,
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Label>
                    {i ? t('التسليم', 'Drop-off') : t('الاستلام', 'Pickup')}
                  </Label>
                  <Label muted style={{ fontSize: 13 }}>
                    {coordinates(loc) ??
                      (i
                        ? t('موقع العميل', 'Customer')
                        : t('المتجر', 'Merchant'))}
                  </Label>
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Button
              primary
              size="lg"
              style={{ flex: 2, minHeight: 54 }}
              disabled={!left || cash >= cap || task.busy}
              on={() => run(accept)}
            >
              {t('قبول الطلب', 'Accept')}
            </Button>
            <Button
              variant="outline"
              style={{ flex: 1, minHeight: 48, backgroundColor: c.elevated }}
              disabled={task.busy}
              on={dismiss}
            >
              {t('رفض', 'Decline')}
            </Button>
          </View>
        </Card>
      )}
      {job && !offer && (
        <Card>
          <Label muted>#{job.order_id}</Label>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[
              t('الاستلام', 'Pickup'),
              t('التوصيل', 'Drop-off'),
              t('الإثبات', 'Proof'),
            ].map((label, i) => (
              <View
                key={label}
                style={{
                  flex: 1,
                  borderTopWidth: 4,
                  borderColor:
                    step === i ? c.accent : i < step ? c.emerald : c.edge,
                }}
              >
                <Label
                  style={{
                    fontSize: 12,
                    color: step === i ? c.accent : c.muted,
                  }}
                >
                  {i + 1} {label}
                </Label>
              </View>
            ))}
          </View>
          <Label big>
            {pickup
              ? t('1 · استلام من المتجر', '1 · Pickup')
              : pod
                ? t('3 · إثبات التسليم', '3 · Proof of delivery')
                : t('2 · التوصيل للعميل', '2 · Drop-off')}
          </Label>
          {destination && (
            <>
              <Label muted>{destination}</Label>
              <Button
                variant="outline"
                color={c.info}
                style={{ borderColor: c.info, backgroundColor: c.elevated }}
                on={() =>
                  Linking.openURL(
                    'https://maps.google.com/?daddr=' + destination,
                  )
                }
              >
                {t('فتح الملاحة في الخرائط', 'Open directions')} ↗
              </Button>
            </>
          )}
          {cod === undefined ? (
            <Button on={() => run(() => info(job.order_id))}>{s.retry}</Button>
          ) : (
            <Label>
              {cod === null
                ? t('مدفوع مسبقاً', 'Prepaid')
                : 'COD · ' + cod.toFixed(2) + ' ' + s.currency}
            </Label>
          )}
          {!pod ? (
            <Button
              primary
              disabled={cod === undefined}
              on={() => run(advance)}
            >
              {pickup
                ? t('تأكيد الاستلام', 'Confirm pickup')
                : t('وصلت للعميل', 'Arrived at customer')}
            </Button>
          ) : (
            <>
              <Field
                ltr
                numeric
                otp
                pin
                title={t('رمز التسليم · 4 أرقام', 'Delivery PIN · 4 digits')}
                value={otp}
                set={(v) => setOtp(v.replace(/[^0-9]/g, ''))}
              />
              <Field
                ltr
                title={t(
                  'رابط صورة الإثبات الاختياري HTTPS',
                  'Optional proof photo URL · HTTPS',
                )}
                value={photo}
                set={setPhoto}
              />
              <View
                style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
              >
                {!!photo && (
                  <RemoteImage
                    uri={validPhoto(photo, !db) ? photo : null}
                    width={88}
                    height={88}
                    radius={12}
                    fallbackIcon="📷"
                  />
                )}
                <View style={{ flex: 1, gap: 8 }}>
                  {!!photo && (
                    <Button size="sm" variant="danger" on={() => setPhoto('')}>
                      {t('إزالة الصورة', 'Clear photo')}
                    </Button>
                  )}
                  {!db && (
                    <Button
                      on={() =>
                        run(async () => {
                          if (
                            !(await Camera.requestCameraPermissionsAsync())
                              .granted
                          )
                            throw Error()
                          const result = await Camera.launchCameraAsync()
                          if (!result.canceled) setPhoto(result.assets[0].uri)
                        })
                      }
                    >
                      {t('التقاط صورة تجريبية', 'Capture demo photo')}
                    </Button>
                  )}
                </View>
              </View>
              <Button
                size="lg"
                primary
                disabled={
                  !validProof(otp, photo, !db) || cod === undefined || task.busy
                }
                on={() =>
                  cod !== null ? setModal(true) : run(() => finish(false))
                }
              >
                {t('إتمام التسليم', 'Complete delivery')}
              </Button>
              <Modal
                transparent
                visible={modal}
                onRequestClose={() => setModal(false)}
              >
                <View
                  style={{
                    flex: 1,
                    backgroundColor: '#000A',
                    justifyContent: 'center',
                    padding: 22,
                    direction,
                  }}
                >
                  <Card>
                    <Label big style={{ fontSize: 24, color: c.warning }}>
                      {t('تحصيل نقدي', 'Collect cash')} · {cod?.toFixed(2)}{' '}
                      {s.currency}
                    </Label>
                    <Button
                      primary
                      size="lg"
                      style={{ minHeight: 54, backgroundColor: c.emerald }}
                      disabled={task.busy}
                      on={() => run(() => finish(true))}
                    >
                      {t('استلمت المبلغ كاملاً', 'I collected the full amount')}
                    </Button>
                    <Button on={() => setModal(false)}>{s.cancel}</Button>
                  </Card>
                </View>
              </Modal>
            </>
          )}
        </Card>
      )}
      {ledger && (
        <Card>
          <Label big>
            {t('أرباح الوردية', 'Shift earnings')} · {earned.toFixed(2)}{' '}
            {s.currency}
          </Label>
          <Label>
            {t('التوصيلات', 'Deliveries')} · {count}
          </Label>
          <Label>
            {t('النقد المحصل في الجلسة', 'Cash collected this session')} ·{' '}
            {cash.toFixed(2)} / {cap} {s.currency}
          </Label>
          <Meter value={cash / cap} color={meterColor} />
          {cash >= cap * 0.8 && (
            <Label>
              {t(
                'اقتربت من حد النقد · سدد عبر مدى أو STC Pay',
                'Near cash cap · settle via Mada or STC Pay',
              )}
            </Label>
          )}
        </Card>
      )}
    </Shell>
  )
}

import { coordinates } from '@banlis/mobile/geo'
import { useState, useEffect, useRef } from 'react'
import { ActivityIndicator, Modal, View, Linking } from 'react-native'
import * as Camera from 'expo-image-picker'
import {
  Shell,
  Card,
  Row,
  Label,
  Button,
  Field,
  useTheme,
  db,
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
  type Job,
  jobs,
  isOffer,
} from '../dispatch'

export default function App() {
  const task = useTask()
  const { user } = useMobileSession('demo')
  return (
    <Shell dark task={task}>
      {user === undefined ? <ActivityIndicator /> : user ? (
        <Rider key={user} user={user} task={task} />
      ) : <Login task={task} />}
    </Shell>
  )
}
function Rider({ task, user }: { user: string; task: ReturnType<typeof useTask> }) {
  const { t, direction, strings: s } = useTheme(),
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
        const pin = await gps()
        const zone = (await api.checkDeliveryZone(db, pin).throwOnError())
          .data[0]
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
    if (!online) await find()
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
  return (
    <>
      {!job && (
        <Card>
          <Label big>
            {online ? t('متصل', 'Online') : t('غير متصل', 'Offline')}
          </Label>
          <Label muted>
            {online
              ? zone
              : t(
                  'فعّل الموقع لاستقبال الطلبات',
                  'Go online with location to receive jobs',
                )}
          </Label>
          <Button primary on={() => run(toggle)}>
            {online
              ? t('قطع الاتصال', 'Go offline')
              : t('بدء العمل', 'Go online')}
          </Button>
          {online && (
            <Button disabled={cash >= cap} on={() => run(find)}>
              {t('بحث عن عروض', 'Check offers')}
            </Button>
          )}
          {db && (
            <Button disabled={task.busy} on={() => run(async () => {
              if (!db) return
              if (online) await toggle()
              const { error } = await db.auth.signOut({ scope: 'local' })
              if (error) throw error
            })}>
              {t('تسجيل الخروج', 'Sign out')}
            </Button>
          )}
          <Button on={() => setLedger(!ledger)}>
            {t('الأرباح والعهدة', 'Earnings & cash')}
          </Button>
        </Card>
      )}
      {job && offer && (
        <Card>
          <Row>
            <Label big>{t('عرض توصيل', 'Delivery offer')}</Label>
            <Label big>{left} s</Label>
          </Row>
          <View
            style={{
              height: 5,
              backgroundColor: '#FF6A2B',
              width: ((left / 30) * 100 + '%') as `${number}%`,
            }}
          />
          <Label big>
            {job.rider_payout_sar.toFixed(2)} {s.currency}
          </Label>
          <Label>
            {((job.distance_meters ?? 0) / 1000).toFixed(1)} {t('كم', 'km')}
          </Label>
          <Button
            primary
            disabled={!left || cash >= cap || task.busy}
            on={() => run(accept)}
          >
            {t('قبول', 'Accept')}
          </Button>
          <Button disabled={task.busy} on={dismiss}>
            {t('رفض', 'Decline')}
          </Button>
        </Card>
      )}
      {job && !offer && (
        <Card>
          <Label muted>#{job.order_id}</Label>
          <Label big>
            {pickup
              ? t('1 · استلام من المتجر', '1 · Pickup')
              : pod
                ? t('3 · إثبات التسليم', '3 · Proof of delivery')
                : t('2 · التوصيل للعميل', '2 · Drop-off')}
          </Label>
          {destination && (
            <Button
              on={() =>
                Linking.openURL('https://maps.google.com/?daddr=' + destination)
              }
            >
              {t('الملاحة', 'Navigate')} ↗
            </Button>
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
                title={t('رمز التسليم · 4 أرقام', 'Delivery PIN · 4 digits')}
                value={otp}
                set={setOtp}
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
              {!db && (
                <Button
                  on={() =>
                    run(async () => {
                      if (
                        !(await Camera.requestCameraPermissionsAsync()).granted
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
              <Button
                primary
                disabled={
                  !validProof(otp, photo, !db) || cod === undefined || task.busy
                }
                on={() => (cod !== null ? setModal(true) : run(() => finish(false)))}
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
                    <Label big>
                      {t('تحصيل نقدي', 'Collect cash')} · {cod?.toFixed(2)}{' '}
                      {s.currency}
                    </Label>
                    <Button
                      primary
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
          <View
            style={{
              height: 8,
              borderRadius: 8,
              backgroundColor: cash > cap * 0.8 ? '#F59E0B' : '#34D399',
              width: (Math.min(100, (cash / cap) * 100) + '%') as `${number}%`,
            }}
          />
          {cash > cap * 0.8 && (
            <Label>
              {t(
                'اقتربت من حد النقد · سدد عبر مدى أو STC Pay',
                'Near cash cap · settle via Mada or STC Pay',
              )}
            </Label>
          )}
        </Card>
      )}
    </>
  )
}

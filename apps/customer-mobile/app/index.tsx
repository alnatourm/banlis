import { coordinates } from '@banlis/mobile/geo'
import { useState, useEffect, useRef } from 'react'
import { ActivityIndicator, Pressable, View, Linking } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import {
  Shell,
  MobileTheme,
  RemoteImage,
  BottomNav,
  StickyBar,
  Divider,
  Card,
  Row,
  Label,
  Button,
  Field,
  Login,
  useTheme,
  useTask,
  useMobileSession,
  db,
  isStaging,
  gps,
  point,
  Notice,
} from '@banlis/mobile'
import {
  shortAddressSchema,
  vatBreakdown,
  sarToHalalas,
  halalasToSar,
} from '@banlis/shared'
import * as api from '@banlis/api-client'
import {
  shops,
  storefront,
  type MenuDish,
  dishes,
  sizes,
  cost,
  tlv,
  statuses,
  payments,
  cities,
  type Line,
  type Receipt,
  type Shop,
  type Groups,
} from '../model'
import { Categories, Chips, Merchant, SearchBar } from '../Discovery'
import { Item, Stepper } from '../Item'
import { submit, rebuild } from '../live'

import {
  clearAddress,
  readAddress,
  saveAddress,
  type Address,
} from '../address'

type Page =
  | 'restoring'
  | 'intro'
  | 'login'
  | 'address'
  | 'home'
  | 'search'
  | 'store'
  | 'cart'
  | 'track'
  | 'orders'
  | 'wallet'
  | 'account'
export default function App() {
  const task = useTask()
  const { user, generation } = useMobileSession('', clearAddress)
  return (
    <MobileTheme>
      {user === undefined ? (
        <Shell task={task}>
          <ActivityIndicator />
        </Shell>
      ) : (
        <Customer key={generation} task={task} account={user} />
      )}
    </MobileTheme>
  )
}
function Customer({
  task,
  account,
}: {
  account: string
  task: ReturnType<typeof useTask>
}) {
  const c = useTheme(),
    { t, ar, strings: s } = c,
    { run } = task
  const [page, go] = useState<Page>(account ? 'restoring' : 'intro'),
    [returnPage, setReturnPage] = useState<Page>('home'),
    [storeOrigin, setStoreOrigin] = useState<Page>('home'),
    [selectedCategory, setSelectedCategory] = useState(''),
    [voucher, setVoucher] = useState(''),
    [demo, setDemo] = useState(''),
    [city, setCity] = useState(0),
    [pin, setPin] = useState<api.Coordinates>()
  const [short, setShort] = useState(''),
    [building, setBuilding] = useState(''),
    [postal, setPostal] = useState(''),
    [district, setDistrict] = useState(''),
    [street, setStreet] = useState(''),
    [zone, setZone] = useState('')
  const [feed, setFeed] = useState<Shop[]>([]),
    [shop, setShop] = useState<Shop>(),
    [menu, setMenu] = useState<MenuDish[]>([]),
    [selected, setSelected] = useState<{ dish: api.Dish; groups: Groups }>()
  const [query, setQuery] = useState(''),
    [filters, filter] = useState<string[]>([]),
    [category, setCategory] = useState('')
  const [cart, setCart] = useState<Line[]>([]),
    [payment, pay] = useState<keyof typeof payments>('cod'),
    [promo, setPromo] = useState(''),
    [tip, setTip] = useState('0')
  const [history, setHistory] = useState<Receipt[]>([]),
    [active, setActive] = useState<Receipt>(),
    [balance, setBalance] = useState(db ? 0 : 120),
    [rider, setRider] = useState(''),
    [location, setLocation] = useState<api.RiderLocation>()
  const [ratings, setRatings] = useState<Record<string, number[]>>({}),
    [stars, rate] = useState([5, 5])
  const [vatNumber, setVat] = useState(''),
    [deliveryCode, setCode] = useState('')
  const name = (v: api.Named) => t(v.name_ar, v.name_en)
  const money = (n: number) => halalasToSar(n) + ' ' + s.currency
  const store = feed.find((f) => f.branch_id === cart[0]?.dish.branch_id)
  const subtotal = cart.reduce((n, l) => n + cost(l), 0),
    fee = sarToHalalas(store?.base_delivery_fee_sar ?? 0)
  const discount = !db && promo === 'WELCOME' ? Math.min(1000, subtotal) : 0
  const tipOk = /^\d{1,4}(\.\d{1,2})?$/.test(tip)
  const totals = vatBreakdown({
    subtotal,
    discount,
    deliveryFee: fee,
    tip: tipOk ? sarToHalalas(tip) : 0,
  })
  const user = db ? account : demo
  const logged = !!user
  const address = { city, pin, short, building, postal, district, street }
  const confirmed = useRef<typeof address | null>(null)
  function navigate(next: Page) {
    task.setError('')
    go(next)
  }
  async function loadAccount(id: string) {
    if (!db) return
    const rows = await db
      .from('orders')
      .select(
        'id,order_number,status,total_sar,vat_amount_sar,zatca_qr_tlv_base64,estimated_delivery_at,branch_id,merchant_id',
      )
      .eq('customer_id', id)
      .order('created_at', { ascending: false })
      .throwOnError()
    setHistory(rows.data)
    const wallet = await db
      .from('wallets')
      .select('balance_sar')
      .eq('user_id', id)
      .maybeSingle()
      .throwOnError()
    setBalance(wallet.data?.balance_sar ?? 0)
  }
  useEffect(() => {
    if (!user) return
    let live = true
    void loadAccount(user).catch(() => {
      if (live) task.setError(t('تعذر تحميل الحساب', 'Could not load account'))
    })
    if (!db) return
    async function restore() {
      const guest = confirmed.current
      if (guest?.pin) {
        // Keep a guest's confirmed delivery point and cart after OTP login.
        go(cart.length ? 'cart' : 'home')
        await saveAddress(user, { ...guest, pin: guest.pin })
        return
      }
      go('restoring')
      const saved = await readAddress(user)
      if (!live) return
      if (!saved) return go('address')
      setCity(saved.city)
      setPin(saved.pin)
      setShort(saved.short)
      setDistrict(saved.district)
      setStreet(saved.street)
      setBuilding(saved.building)
      setPostal(saved.postal)
      await discover(saved.pin, saved.city)
      if (live) confirmed.current = saved
    }
    void restore().catch((error) => {
      if (!live) return
      if (!confirmed.current) go('address')
      task.setError(
        error instanceof Notice
          ? error.message
          : t('تعذر تحميل العنوان', 'Address unavailable'),
      )
    })
    return () => {
      live = false
    }
  }, [user])
  useEffect(() => {
    setLocation(undefined)
    setRider('')
    setVat('')
    setCode('')
    if (!db || !active || page !== 'track') return
    const client = db,
      id = active.id
    let mounted = true
    function update(row: Receipt) {
      if (mounted) {
        setActive(row)
        setHistory((h) => h.map((r) => (r.id === id ? row : r)))
      }
    }
    const stop = api.watchOrder(client, id, update)
    async function reload() {
      const { data } = await client
        .from('orders')
        .select('*')
        .eq('id', id)
        .single()
      if (data) update(data)
      const delivery = await client
        .from('deliveries')
        .select('rider_id,delivery_otp_code')
        .eq('order_id', id)
        .maybeSingle()
      if (mounted) {
        setRider(delivery.data?.rider_id ?? '')
        setCode(delivery.data?.delivery_otp_code ?? '')
      }
    }
    void reload()
    void client
      .from('merchants')
      .select('vat_registration_number')
      .eq('id', active.merchant_id)
      .single()
      .then(({ data }) => {
        if (mounted) setVat(data?.vat_registration_number ?? '')
      })
    const timer = setInterval(reload, 15000)
    return () => {
      mounted = false
      stop()
      clearInterval(timer)
    }
  }, [active?.id, page])
  useEffect(() => {
    if (db && rider) {
      let live = true
      const stop = api.watchRiderLocation(db, rider, setLocation)
      void db
        .from('rider_locations')
        .select('rider_id,location,recorded_at')
        .eq('rider_id', rider)
        .maybeSingle()
        .then(({ data }) => {
          if (live && data) setLocation(data)
        })
      return () => {
        live = false
        stop()
      }
    }
  }, [rider])
  function cancelAddress() {
    const saved = confirmed.current
    if (!saved) return
    setCity(saved.city)
    setPin(saved.pin)
    setShort(saved.short)
    setBuilding(saved.building)
    setPostal(saved.postal)
    setDistrict(saved.district)
    setStreet(saved.street)
  }
  async function discover(pin: api.Coordinates | undefined, city: number) {
    if (!pin && db)
      throw new Notice(t('حدد موقعك أولاً', 'Set your location first'))
    if (db && pin) {
      const zone = (await api.checkDeliveryZone(db, pin).throwOnError()).data[0]
      if (!zone)
        throw new Notice(t('خارج نطاق التوصيل', 'Outside delivery area'))
      const match = await db
        .from('cities')
        .select('slug')
        .eq('id', zone.city_id)
        .single()
        .throwOnError()
      if (match.data.slug !== cities[city][1].toLowerCase())
        throw new Notice(t('تحقق من المدينة', 'Check selected city'))
      const nearby = await api.nearbyBranches(db, pin).throwOnError()
      setZone(zone.city_id)
      setFeed(nearby.data)
    } else setFeed(shops)
    navigate('home')
  }
  async function checkout() {
    if (!user) return navigate('login')
    if (
      !store ||
      !store.is_accepting_orders ||
      subtotal < store.min_order_sar * 100
    )
      throw new Notice(
        t(
          'تحقق من المتجر والحد الأدنى',
          'Check availability and minimum order',
        ),
      )
    let receipt: Receipt
    if (db && pin) {
      receipt = await submit(
        db,
        user,
        {
          user_id: user,
          city_id: zone,
          location: point(pin),
          short_address: short,
          postal_code: postal,
          building_number: building,
          ...(ar
            ? { district_ar: district, street_name_ar: street }
            : { district_en: district, street_name_en: street }),
        },
        cart,
        payment,
        promo,
        Number(tip),
      )
    } else if (!db) {
      if (payment === 'wallet' && balance * 100 < totals.total)
        throw new Notice(t('الرصيد غير كاف', 'Insufficient funds'))
      if (payment === 'wallet') setBalance(balance - totals.total / 100)
      const now = new Date()
      receipt = {
        id: String(now.getTime()),
        order_number: 'BNL-' + (1001 + history.length),
        status: 'placed',
        branch_id: store.branch_id,
        merchant_id: store.branch_id,
        total_sar: totals.total / 100,
        vat_amount_sar: totals.vat / 100,
        estimated_delivery_at: new Date(+now + 1800000).toISOString(),
        lines: cart,
        zatca_qr_tlv_base64: tlv(
          store.merchant_name_ar,
          '300000000000003',
          now.toISOString(),
          halalasToSar(totals.total),
          halalasToSar(totals.vat),
        ),
      }
    } else throw Error()
    setHistory([receipt, ...history])
    setActive(receipt)
    setCart([])
    setTip('0')
    setPromo('')
    setVoucher('')
    navigate('track')
  }
  const tabs = {
    home: t('الرئيسية', 'Home'),
    search: s.search,
    orders: t('طلباتي', 'Orders'),
    wallet: t('المحفظة', 'Wallet'),
    account: s.account,
  }
  const visible = feed.filter(
    (f) =>
      (!category || f.merchant_type === category) &&
      (page !== 'search' ||
        ((!filters.includes('open') || f.is_accepting_orders) &&
          (!filters.includes('fast') || f.avg_prep_time_minutes <= 25) &&
          (!filters.includes('free') || !f.base_delivery_fee_sar) &&
          (!filters.includes('rating') || f.rating_avg >= 4.7) &&
          [
            f.merchant_name_ar,
            f.merchant_name_en,
            f.merchant_type,
            ...(!db ? dishes(f.branch_id).map(name) : []),
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase()))),
  )

  const icons = {
    home: '⌂',
    search: '⌕',
    orders: '☷',
    wallet: '▤',
    account: '◎',
  }
  const root = Object.hasOwn(tabs, page)
  const discovery = page === 'home' || page === 'search'
  const back = () => {
    if (page === 'address') cancelAddress()
    navigate(
      page === 'store'
        ? storeOrigin
        : page === 'track'
          ? 'orders'
          : page === 'cart'
            ? returnPage
            : feed.length
              ? 'home'
              : user
                ? 'address'
                : 'intro',
    )
  }
  const titles: Partial<Record<Page, string>> = {
    login: t('دخول', 'Sign in'),
    ...(feed.length || !user ? { address: t('العنوان', 'Address') } : {}),
    cart: s.checkout,
    track: t('تتبع الطلب', 'Track order'),
  }
  const openCart = () => {
    if (page === 'address') cancelAddress()
    setReturnPage(page === 'address' || page === 'login' ? 'home' : page)
    go('cart')
  }
  const changeQty = (line: Line, qty: number) =>
    setCart((lines) =>
      lines
        .map((l) => (l === line ? { ...l, qty } : l))
        .filter((l) => l.qty > 0),
    )
  const categories = [
    ...new Map(
      menu.flatMap((d) =>
        d.category ? [[d.category.id, d.category] as const] : [],
      ),
    ).values(),
  ].sort((a, b) => a.sort_order - b.sort_order)
  function content() {
    if (page === 'restoring') return <ActivityIndicator />
    if (page === 'intro')
      return (
        <Card>
          <Label big>
            {t('من حيّك إلى بابك', 'From your neighborhood to your door')}
          </Label>
          <Label>
            {t(
              'اكتشف المطاعم والمخابز والقهوة في مدينتك.',
              'Explore local restaurants, bakeries and coffee.',
            )}
          </Label>
          <Button primary on={() => go('login')}>
            {t('ابدأ', 'Get started')}
          </Button>
        </Card>
      )
    if (page === 'login')
      return (
        <Login
          task={task}
          testPhone="500000101"
          done={(id) => {
            if (db) {
              if (user === id)
                go(cart.length ? 'cart' : feed.length ? 'home' : 'address')
              return
            }
            setDemo(id)
            go(cart.length ? 'cart' : feed.length ? 'home' : 'address')
          }}
          guest={() => go(feed.length ? 'home' : 'address')}
        />
      )
    if (page === 'address')
      return (
        <Card>
          <Label big>{t('عنوان التوصيل', 'Delivery address')}</Label>
          <Row>
            {cities.map(([a, e], i) => (
              <Button
                primary={city === i}
                key={e}
                on={() => {
                  setCity(i)
                  setPin(undefined)
                }}
              >
                {t(a, e)}
              </Button>
            ))}
          </Row>
          <Label>
            {t(
              'نستخدم موقعك للتحقق من تغطية التوصيل',
              'Location helps check delivery coverage',
            )}
          </Label>
          <Button on={() => run(async () => setPin(await gps()))}>
            {pin
              ? pin.p_lat.toFixed(4) + ', ' + pin.p_lng.toFixed(4)
              : t('استخدم موقعي', 'Use my location')}
          </Button>
          {isStaging && (
            <Button
              on={() => {
                const [, , p_lat, p_lng] = cities[city]
                setPin({ p_lat, p_lng })
                setShort('RNAD2471')
                setBuilding('2471')
                setPostal('13524')
                setDistrict(t('الملقا', 'Al Malqa'))
                setStreet(t('طريق أنس بن مالك', 'Anas Ibn Malik Rd'))
              }}
            >
              {t('تعبئة عنوان تجريبي', 'Use sample address')}
            </Button>
          )}
          <Field
            ltr
            title={t('العنوان المختصر', 'Short address')}
            value={short}
            set={(v) => setShort(v.toUpperCase())}
          />
          <Field
            title={t('الحي', 'District')}
            value={district}
            set={setDistrict}
          />
          <Field title={t('الشارع', 'Street')} value={street} set={setStreet} />
          <Field
            numeric
            ltr
            title={t('المبنى', 'Building')}
            value={building}
            set={setBuilding}
          />
          <Field
            numeric
            ltr
            title={t('الرمز البريدي', 'Postal code')}
            value={postal}
            set={setPostal}
          />
          <Button
            primary
            disabled={
              !shortAddressSchema.safeParse(short).success ||
              !/^\d{4}$/.test(building) ||
              !/^\d{5}$/.test(postal) ||
              !street.trim() ||
              !district.trim()
            }
            on={() =>
              run(async () => {
                await discover(pin, city)
                confirmed.current = address
                if (db && pin && user) {
                  const saved: Address = { ...address, pin }
                  await saveAddress(user, saved)
                }
              })
            }
          >
            {t('تأكيد العنوان', 'Confirm address')}
          </Button>
          {logged && !feed.length && (
            <Button
              variant="ghost"
              on={() =>
                run(async () => {
                  if (db) {
                    const { error } = await db.auth.signOut({ scope: 'local' })
                    if (error) throw error
                    await clearAddress(user)
                    return
                  }
                  setDemo('')
                  go('login')
                })
              }
            >
              {t('تسجيل الخروج', 'Sign out')}
            </Button>
          )}
        </Card>
      )
    return (
      <>
        {(page === 'home' || page === 'search') && (
          <>
            <Label big>
              {page === 'home'
                ? t('ماذا تشتهي اليوم؟', 'What are you craving?')
                : s.search}
            </Label>
            <SearchBar
              value={query}
              change={setQuery}
              open={page === 'home' ? () => go('search') : undefined}
            />
            <Categories value={category} select={setCategory} />
            {!db && (
              <Card
                style={{
                  backgroundColor: c.accentSoft,
                  borderColor: '#FFD6C4',
                  padding: 12,
                  borderRadius: 14,
                }}
              >
                <Row>
                  <Label style={{ color: c.accentDark, fontWeight: '700' }}>
                    {t('خصم 10 ر.س على طلبك', 'Save SAR 10 on your order')}
                  </Label>
                  <Button
                    size="sm"
                    pill
                    variant="outline"
                    color={c.accentDark}
                    on={() => {
                      setVoucher('WELCOME')
                      setPromo('WELCOME')
                    }}
                  >
                    {promo === 'WELCOME' ? '✓ ' : ''}WELCOME
                  </Button>
                </Row>
              </Card>
            )}
            {page === 'search' && (
              <Chips>
                {Object.entries({
                  open: t('مفتوح', 'Open'),
                  fast: t('حتى 25 دقيقة', '≤25 min'),
                  free: t('توصيل مجاني', 'Free delivery'),
                  rating: '★ 4.7+',
                }).map(([k, v]) => (
                  <Button
                    key={k}
                    pill
                    size="sm"
                    primary={filters.includes(k)}
                    on={() =>
                      filter(
                        filters.includes(k)
                          ? filters.filter((f) => f !== k)
                          : [...filters, k],
                      )
                    }
                  >
                    {v}
                  </Button>
                ))}
              </Chips>
            )}
            {!visible.length && (
              <Button
                on={() => {
                  filter([])
                  setQuery('')
                  setCategory('')
                }}
              >
                {t('لا نتائج · مسح الفلاتر', 'No matches · Reset filters')}
              </Button>
            )}
            {visible.map((f) => (
              <Merchant
                key={f.branch_id}
                shop={f}
                onPress={() =>
                  run(async () => {
                    setMenu(
                      db
                        ? await storefront(db, f.branch_id)
                        : dishes(f.branch_id),
                    )
                    setSelectedCategory('')
                    setStoreOrigin(page)
                    setShop(f)
                    go('store')
                  })
                }
              />
            ))}
          </>
        )}
        {page === 'store' && shop && (
          <>
            <Merchant shop={shop} back={back} />
            <Chips>
              <Button
                size="sm"
                pill
                primary={!selectedCategory}
                on={() => setSelectedCategory('')}
              >
                {t('الكل', 'All')}
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat.id}
                  size="sm"
                  pill
                  primary={selectedCategory === cat.id}
                  on={() => setSelectedCategory(cat.id)}
                >
                  {name(cat)}
                </Button>
              ))}
            </Chips>
            {!menu.length && (
              <Label muted>
                {t('لا توجد أصناف متاحة', 'No items available')}
              </Label>
            )}
            {menu
              .filter(
                (d) => !selectedCategory || d.category?.id === selectedCategory,
              )
              .map((d) => {
                const line = cart.find((l) => l.plain && l.dish.id === d.id)
                const description = t(
                  d.description_ar || d.description_en || '',
                  d.description_en || d.description_ar || '',
                )
                const choose = () =>
                  run(async () => {
                    if (cart.length && cart[0].dish.branch_id !== d.branch_id)
                      throw new Notice(
                        t(
                          'أفرغ السلة قبل تغيير المتجر',
                          'Clear cart before changing store',
                        ),
                      )
                    setSelected({
                      dish: d,
                      groups: db
                        ? await api.modifiers(db, d.id)
                        : d.sort_order === 0
                          ? sizes
                          : [],
                    })
                  })
                return (
                  <Card
                    key={d.id}
                    style={{
                      flexDirection: 'row',
                      padding: 12,
                      gap: 12,
                      alignItems: 'center',
                      borderRadius: 14,
                    }}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Label
                        lines={2}
                        style={{ fontWeight: '700', fontSize: 16 }}
                      >
                        {name(d)}
                      </Label>
                      {!!description && (
                        <Label lines={2} muted style={{ fontSize: 13 }}>
                          {description}
                        </Label>
                      )}
                      <Label style={{ color: c.subtleInk, fontSize: 12 }}>
                        🔥 {d.calories ?? '—'} {t('سعرة', 'kcal')}
                      </Label>
                      <Row>
                        <Label style={{ fontWeight: '800' }}>
                          {d.price_sar.toFixed(2)} {s.currency}
                        </Label>
                        {line && shop.is_accepting_orders ? (
                          <Stepper
                            qty={line.qty}
                            change={(n) => changeQty(line, n)}
                          />
                        ) : (
                          <Button
                            size="sm"
                            pill
                            disabled={!shop.is_accepting_orders || task.busy}
                            on={choose}
                          >
                            ＋ {t('إضافة', 'Add')}
                          </Button>
                        )}
                      </Row>
                    </View>
                    <RemoteImage
                      uri={d.image_url}
                      width={80}
                      height={80}
                      radius={12}
                      style={{ borderWidth: 1, borderColor: c.edge }}
                    />
                  </Card>
                )
              })}
            {selected && (
              <Item
                {...selected}
                close={() => setSelected(undefined)}
                add={(line) => {
                  setCart([...cart, line])
                  setSelected(undefined)
                }}
              />
            )}
          </>
        )}

        {page === 'cart' && (
          <>
            <Card>
              <Row>
                <Label big>{s.cart}</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  on={() => {
                    setCart([])
                    go('home')
                  }}
                >
                  {t('إفراغ', 'Clear')}
                </Button>
              </Row>
              {!cart.length && (
                <Button on={back}>
                  {t(
                    'السلة فارغة · متابعة التسوق',
                    'Cart empty · Continue shopping',
                  )}
                </Button>
              )}
              {cart.map((l, i) => (
                <View
                  key={i}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <RemoteImage
                    uri={l.dish.image_url}
                    width={56}
                    height={56}
                    radius={12}
                  />
                  <View style={{ flex: 1 }}>
                    <Label style={{ fontWeight: '700' }}>{name(l.dish)}</Label>
                    {!!l.options.length && (
                      <Label muted>{l.options.map(name).join(' + ')}</Label>
                    )}
                    {!!l.note && <Label muted>{l.note}</Label>}
                    <Row>
                      <Label>{money(cost(l))}</Label>
                      <Stepper qty={l.qty} change={(n) => changeQty(l, n)} />
                    </Row>
                  </View>
                </View>
              ))}
            </Card>
            {cart.length > 0 && (
              <>
                <Card>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'flex-end',
                      gap: 8,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Field
                        ltr
                        title={t('قسيمة', 'Voucher')}
                        value={voucher}
                        set={(v) => {
                          setVoucher(v)
                          setPromo('')
                        }}
                      />
                    </View>
                    <Button on={() => setPromo(voucher.trim().toUpperCase())}>
                      {t('تطبيق', 'Apply')}
                    </Button>
                  </View>
                  {!!promo && (
                    <Label muted>
                      {db
                        ? t('يتم التحقق عند الطلب', 'Checked at placement')
                        : discount
                          ? t('تم تطبيق الخصم', 'Discount applied')
                          : t('رمز غير صالح', 'Invalid voucher')}
                    </Label>
                  )}
                  <Row>
                    {['0', '5', '10'].map((n) => (
                      <Button
                        key={n}
                        size="sm"
                        pill
                        primary={tip === n}
                        on={() => setTip(n)}
                      >
                        {n} {s.currency}
                      </Button>
                    ))}
                  </Row>
                  <Field
                    ltr
                    title={t('إكرامية', 'Tip')}
                    value={tip}
                    set={setTip}
                  />
                </Card>
                <Card>
                  <Label style={{ fontWeight: '800' }}>
                    {t('طريقة الدفع', 'Payment method')}
                  </Label>
                  <Row>
                    {(Object.keys(payments) as (keyof typeof payments)[]).map(
                      (p) => (
                        <Button
                          key={p}
                          variant="outline"
                          style={{
                            width: '48%',
                            borderWidth: 1.5,
                            borderColor: p === payment ? c.accent : c.edge,
                            backgroundColor:
                              p === payment ? c.accentSoft : c.card,
                          }}
                          on={() => pay(p)}
                        >
                          {t(
                            {
                              card: 'بطاقة',
                              cod: 'نقداً',
                              wallet: 'المحفظة',
                              mada: 'مدى',
                              apple_pay: 'Apple Pay',
                              stc_pay: 'STC Pay',
                            }[p],
                            payments[p],
                          )}
                        </Button>
                      ),
                    )}
                  </Row>
                </Card>
                <Card>
                  {[
                    [s.subtotal, subtotal],
                    [t('خصم', 'Discount'), discount],
                    [s.deliveryFee, fee],
                    [s.serviceFee, 0],
                    [s.vat + ' 15%', totals.vat],
                    [t('إكرامية', 'Tip'), tipOk ? sarToHalalas(tip) : 0],
                  ].map(([key, n]) => (
                    <Row key={key}>
                      <Label>{key}</Label>
                      <Label>{money(Number(n))}</Label>
                    </Row>
                  ))}
                  <Divider />
                  <Row>
                    <Label style={{ fontSize: 18, fontWeight: '800' }}>
                      {s.total}
                    </Label>
                    <Label style={{ fontSize: 18, fontWeight: '800' }}>
                      {money(totals.total)}
                    </Label>
                  </Row>
                  <Label muted>
                    {t(
                      'تقديري · يحدد المتجر الرسوم النهائية عند التأكيد',
                      'Estimate · final fees calculated at placement',
                    )}
                  </Label>
                  {db && !['cod', 'wallet'].includes(payment) && (
                    <Label>
                      {t(
                        'سيبقى الطلب بانتظار الدفع الإلكتروني',
                        'Order will remain pending external payment',
                      )}
                    </Label>
                  )}
                  <Button
                    primary
                    size="lg"
                    disabled={!tipOk || task.busy}
                    on={() => run(checkout)}
                  >
                    {logged ? s.placeOrder : t('تسجيل الدخول', 'Sign in')}
                  </Button>
                </Card>
              </>
            )}
          </>
        )}
        {page === 'track' && active && (
          <Card>
            <Label big>#{active.order_number}</Label>
            <Label>
              {statuses[active.status][ar ? 0 : 1]} ·{' '}
              {active.estimated_delivery_at &&
                new Date(active.estimated_delivery_at).toLocaleTimeString(
                  'en-GB',
                )}
            </Label>
            {!!deliveryCode && active.status === 'arriving' && (
              <Label>
                {t('رمز التسليم', 'Delivery PIN')} · {deliveryCode}
              </Label>
            )}
            {location && (
              <>
                <Label>
                  {t('آخر تحديث', 'Last update')}{' '}
                  {new Date(location.recorded_at).toLocaleTimeString('en-GB')}
                </Label>
                {coordinates(location.location) ? (
                  <Button
                    on={() =>
                      Linking.openURL(
                        'https://maps.google.com/?q=' +
                          coordinates(location.location),
                      )
                    }
                  >
                    {t('موقع المندوب', 'Courier map')}
                  </Button>
                ) : null}
              </>
            )}
            {!db && active.status !== 'delivered' && (
              <Button
                primary
                on={() => {
                  const steps = Object.keys(statuses) as api.Order['status'][]
                  const next = {
                    ...active,
                    status: steps[steps.indexOf(active.status) + 1],
                  }
                  setActive(next)
                  setHistory(history.map((o) => (o.id === next.id ? next : o)))
                }}
              >
                {t('محاكاة الخطوة التالية', 'Simulate next step')}
              </Button>
            )}
            <Label>
              {s.total} · {active.total_sar.toFixed(2)} {s.currency}
            </Label>
            <Label>
              {s.vat} 15% · {active.vat_amount_sar.toFixed(2)} {s.currency}
            </Label>
            <Label>
              {t('الرقم الضريبي', 'VAT number')} ·{' '}
              {db ? vatNumber : '300000000000003'}
            </Label>
            {active.zatca_qr_tlv_base64 && (
              <View
                style={{
                  alignSelf: 'center',
                  padding: 14,
                  backgroundColor: 'white',
                }}
              >
                <QRCode size={180} value={active.zatca_qr_tlv_base64} />
              </View>
            )}
          </Card>
        )}
        {page === 'orders' && (
          <>
            <Button
              on={() => (logged ? run(() => loadAccount(user)) : go('login'))}
            >
              {logged
                ? t('تحديث الطلبات', 'Refresh orders')
                : t('تسجيل الدخول', 'Sign in')}
            </Button>
            {history.map((o) => (
              <Card key={o.id}>
                <Label big>
                  #{o.order_number} · {o.total_sar} {s.currency}
                </Label>
                <Button
                  on={() => {
                    setActive(o)
                    go('track')
                  }}
                >
                  {statuses[o.status][ar ? 0 : 1]} ↗
                </Button>
                <Button
                  disabled={!!cart.length}
                  on={() =>
                    run(async () => {
                      if (!feed.some((f) => f.branch_id === o.branch_id))
                        throw new Notice(
                          t('المتجر غير متاح', 'Store unavailable'),
                        )
                      setCart(db ? await rebuild(db, o) : (o.lines ?? []))
                      setReturnPage('orders')
                      go('cart')
                    })
                  }
                >
                  {t('إعادة الطلب', 'Reorder')}
                </Button>
                {o.status === 'delivered' &&
                  (ratings[o.id] ? (
                    <Label>★ {ratings[o.id].join(' / ')}</Label>
                  ) : (
                    <>
                      {[t('المتجر', 'Store'), t('المندوب', 'Rider')].map(
                        (label, i) => (
                          <Row key={label}>
                            <Label>{label}</Label>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Button
                                key={n}
                                primary={stars[i] === n}
                                on={() =>
                                  rate(stars.map((v, j) => (i === j ? n : v)))
                                }
                              >
                                {n}
                              </Button>
                            ))}
                          </Row>
                        ),
                      )}
                      <Button
                        on={() =>
                          run(async () => {
                            if (db) {
                              const delivery = await db
                                .from('deliveries')
                                .select('rider_id')
                                .eq('order_id', o.id)
                                .single()
                                .throwOnError()
                              await db
                                .from('reviews')
                                .insert({
                                  order_id: o.id,
                                  customer_id: user,
                                  merchant_id: o.merchant_id,
                                  branch_id: o.branch_id,
                                  rider_id: delivery.data.rider_id,
                                  merchant_rating: stars[0],
                                  rider_rating: stars[1],
                                })
                                .throwOnError()
                            }
                            setRatings({ ...ratings, [o.id]: stars })
                          })
                        }
                      >
                        {t('إرسال التقييم', 'Rate order')}
                      </Button>
                    </>
                  ))}
              </Card>
            ))}
          </>
        )}
        {page === 'wallet' && (
          <Card>
            <Label big>
              {tabs.wallet} · {balance.toFixed(2)} {s.currency}
            </Label>
            {!db && (
              <Button
                on={() => {
                  setPromo('WELCOME')
                  setVoucher('WELCOME')
                  go(cart.length ? 'cart' : 'home')
                }}
              >
                WELCOME · −10 {s.currency}
              </Button>
            )}
            <Field
              ltr
              title={t('رمز القسيمة', 'Voucher code')}
              value={voucher}
              set={(v) => {
                setVoucher(v)
                setPromo(v.trim().toUpperCase())
              }}
            />
          </Card>
        )}
        {page === 'account' && (
          <Card>
            <Label big>{s.account}</Label>
            <Label>
              {t('غيّر اللغة من أعلى الشاشة', 'Switch languages at the top')}
            </Label>
            <Button on={() => go('address')}>
              {short} · {street}
            </Button>
            <Button
              on={() =>
                run(async () => {
                  if (!user) return navigate('login')
                  if (db) {
                    const { error } = await db.auth.signOut({ scope: 'local' })
                    if (error) throw error
                    await clearAddress(user)
                    return
                  }
                  setDemo('')
                  setHistory([])
                  setPin(undefined)
                  confirmed.current = null
                  setFeed([])
                  setShort('')
                  setDistrict('')
                  setStreet('')
                  setPostal('')
                  setBuilding('')
                  setRatings({})
                  setPromo('')
                  setVoucher('')
                  setTip('0')
                  setCart([])
                  setActive(undefined)
                  setBalance(db ? 0 : 120)
                  go('login')
                })
              }
            >
              {logged
                ? t('تسجيل الخروج', 'Sign out')
                : t('تسجيل الدخول', 'Sign in')}
            </Button>
          </Card>
        )}
      </>
    )
  }
  return (
    <Shell
      task={task}
      screenKey={page}
      headerSlot={
        discovery ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => go('address')}
            style={{
              minHeight: 40,
              borderRadius: 9999,
              backgroundColor: c.accentSoft,
              paddingHorizontal: 12,
              alignItems: 'center',
              gap: 3,
              flexDirection: 'row',
            }}
          >
            <Label style={{ fontSize: 12 }}>📍</Label>
            <Label
              lines={1}
              style={{
                flex: 1,
                fontSize: 13,
                fontWeight: '700',
                color: c.accentDark,
              }}
            >
              {t('التوصيل إلى: ', 'Deliver to: ')}
              {district || t('حدد الحي', 'District')} ·{' '}
              {cities[city][ar ? 0 : 1]}
            </Label>
            <Label>▾</Label>
          </Pressable>
        ) : titles[page] ? (
          <Button pill size="sm" variant="ghost" on={back}>
            {ar ? '→' : '←'} {titles[page]}
          </Button>
        ) : null
      }
      bottomNav={
        root && (
          <BottomNav
            active={page}
            items={(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => ({
              key,
              label: tabs[key],
              icon: icons[key],
            }))}
            onSelect={navigate}
          />
        )
      }
      stickyBar={
        cart.length > 0 &&
        page !== 'cart' &&
        page !== 'track' && (
          <StickyBar
            badge={cart.reduce((n, l) => n + l.qty, 0)}
            label={t('عرض السلة', 'View cart')}
            meta={money(subtotal)}
            onPress={openCart}
          />
        )
      }
    >
      {content()}
    </Shell>
  )
}

import type { ReactNode } from 'react'
import { View, ScrollView, Pressable, TextInput, Text } from 'react-native'
import {
  Card,
  Label,
  RemoteImage,
  Badge,
  Button,
  Row,
  useTheme,
} from '@banlis/mobile'
import type { Shop } from './model'

const types = {
  restaurant: ['🍽️', 'مطاعم', 'Restaurants'],
  coffee: ['☕', 'قهوة', 'Coffee'],
  bakery: ['🥐', 'مخابز', 'Bakeries'],
  grocery: ['🛒', 'بقالة', 'Grocery'],
  pharmacy: ['⚕', 'صيدلية', 'Pharmacy'],
  sweets: ['🍰', 'حلويات', 'Sweets'],
  essentials: ['🛍️', 'أساسيات', 'Essentials'],
}
export function Chips({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
    >
      {children}
    </ScrollView>
  )
}
export function Categories({
  value,
  select,
}: {
  value: string
  select: (k: string) => void
}) {
  const { t } = useTheme()
  return (
    <Chips>
      {Object.entries({ '': ['', 'الكل', 'All'], ...types }).map(
        ([k, [icon, a, e]]) => (
          <Button
            key={k}
            size="sm"
            style={{ minHeight: 38 }}
            pill
            variant={k === value ? 'primary' : 'outline'}
            on={() => select(k)}
          >
            {icon} {t(a, e)}
          </Button>
        ),
      )}
    </Chips>
  )
}
export function SearchBar({
  value,
  change,
  open,
}: {
  value: string
  change: (v: string) => void
  open?: () => void
}) {
  const c = useTheme(),
    hint = c.t(
      'ابحث عن مطعم، قهوة، أو صنف...',
      'Search restaurants, coffee or dishes…',
    )
  const style = {
    flex: 1,
    color: c.ink,
    fontSize: 14,
    textAlign: c.ar ? ('right' as const) : ('left' as const),
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 46,
        borderRadius: 14,
        backgroundColor: c.elevated,
        borderWidth: 1,
        borderColor: c.edge,
        paddingHorizontal: 14,
        gap: 8,
      }}
    >
      <Text>🔍</Text>
      {open ? (
        <Pressable
          accessibilityRole="button"
          style={{ flex: 1, justifyContent: 'center', height: 44 }}
          onPress={open}
        >
          <Text
            numberOfLines={1}
            style={{ ...style, flex: undefined, color: c.muted }}
          >
            {hint}
          </Text>
        </Pressable>
      ) : (
        <TextInput
          autoFocus
          accessibilityLabel={hint}
          placeholderTextColor={c.subtleInk}
          placeholder={hint}
          style={{ ...style, height: 44 }}
          value={value}
          onChangeText={change}
        />
      )}
    </View>
  )
}
export function Merchant({
  shop,
  onPress,
  back,
}: {
  shop: Shop
  onPress?: () => void
  back?: () => void
}) {
  const c = useTheme(),
    { t, strings: s } = c,
    [icon, a, e] = types[shop.merchant_type],
    title = t(shop.merchant_name_ar, shop.merchant_name_en),
    open = shop.is_accepting_orders,
    size = back ? 56 : 52
  return (
    <Card noPad onPress={onPress} style={{ opacity: open || back ? 1 : 0.65 }}>
      <RemoteImage
        uri={shop.cover_url}
        height={back ? 164 : 156}
        fallbackIcon={icon}
      />
      <View style={{ position: 'absolute', top: 12, start: 12, end: 12 }}>
        <Row>
          {back ? (
            <Button
              size="sm"
              variant="outline"
              pill
              style={{ width: 38, minHeight: 38, paddingHorizontal: 0 }}
              on={back}
            >
              {c.ar ? '→' : '←'}
            </Button>
          ) : (
            <Badge
              dot
              tone={open ? 'emerald' : 'danger'}
              label={open ? t('مفتوح', 'Open') : t('مغلق', 'Closed')}
            />
          )}
          <Badge
            tone={shop.base_delivery_fee_sar ? 'neutral' : 'emerald'}
            label={
              shop.base_delivery_fee_sar
                ? '🛵 ' + shop.base_delivery_fee_sar + ' ' + s.currency
                : t('توصيل مجاني', 'Free delivery')
            }
          />
        </Row>
      </View>
      <View
        style={{
          backgroundColor: c.card,
          marginTop: back ? -16 : 0,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingHorizontal: 14,
          paddingBottom: 14,
          gap: 6,
        }}
      >
        <RemoteImage
          uri={shop.logo_url}
          height={size}
          width={size}
          radius={size / 2}
          fallbackLabel={title}
          style={{
            marginTop: -size / 2,
            borderColor: c.card,
            borderWidth: 3,
            elevation: 3,
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Label
            lines={2}
            style={{
              flex: 1,
              fontSize: back ? 22 : 18,
              fontWeight: '800',
              lineHeight: 29,
            }}
          >
            {title}
          </Label>
          <Badge tone="gold" label={'★ ' + shop.rating_avg.toFixed(1)} />
        </View>
        <Label muted style={{ fontSize: 13, lineHeight: 21 }}>
          {t(a, e)} · 🕒 {shop.avg_prep_time_minutes} {t('د', 'min')} ·{' '}
          {s.deliveryFee} {shop.base_delivery_fee_sar} {s.currency} ·{' '}
          {t('أدنى', 'Min')} {shop.min_order_sar} {s.currency}
        </Label>
        {back && !open && <Badge tone="danger" label={t('مغلق', 'Closed')} />}
      </View>
    </Card>
  )
}

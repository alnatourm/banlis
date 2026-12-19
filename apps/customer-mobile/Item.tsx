import { useState } from 'react'
import { Modal, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  RemoteImage,
  Badge,
  Button,
  Label,
  Row,
  Field,
  useTheme,
} from '@banlis/mobile'
import { halalasToSar } from '@banlis/shared'
import type { Dish, Option } from '@banlis/api-client'
import { cost, type Groups, type Line } from './model'
export function Stepper({
  qty,
  change,
  min = 0,
  size = 34,
}: {
  qty: number
  change: (qty: number) => void
  min?: number
  size?: number
}) {
  const style = { width: size, minHeight: size, paddingHorizontal: 0 }
  return (
    <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
      <Button
        pill
        size="sm"
        style={style}
        disabled={qty <= min}
        on={() => change(qty - 1)}
      >
        −
      </Button>
      <Label>{qty}</Label>
      <Button
        pill
        size="sm"
        style={style}
        disabled={qty >= 99}
        on={() => change(qty + 1)}
      >
        ＋
      </Button>
    </View>
  )
}
export function Item({
  dish,
  groups,
  close,
  add,
}: {
  dish: Dish
  groups: Groups
  close: () => void
  add: (l: Line) => void
}) {
  const c = useTheme(),
    { t } = c
  const [options, set] = useState<Option[]>([]),
    [qty, setQty] = useState(1),
    [note, setNote] = useState('')
  const line = {
    dish,
    qty,
    note,
    options,
    plain: !groups.length && !note.trim(),
  }
  const valid = groups.every(
    (g) =>
      options.filter((o) => o.modifier_group_id === g.id).length >=
      g.min_selections,
  )
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: '#0007',
          direction: c.direction,
        }}
      >
        <SafeAreaView
          edges={['bottom']}
          style={{
            maxHeight: '90%',
            backgroundColor: c.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, gap: 14 }}
          >
            {dish.image_url && (
              <RemoteImage uri={dish.image_url} height={168} radius={16} />
            )}
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              {!dish.image_url && (
                <RemoteImage height={64} width={64} radius={12} />
              )}
              <Label big style={{ flex: 1 }}>
                {t(dish.name_ar, dish.name_en)}
              </Label>
              <Button on={close}>×</Button>
            </View>
            <Label>
              {dish.calories == null
                ? '—'
                : dish.calories +
                  options.reduce((n, o) => n + (o.calories ?? 0), 0)}{' '}
              {t('سعرة حرارية', 'kcal')}
            </Label>
            {groups.map((g) => {
              const done =
                options.filter((o) => o.modifier_group_id === g.id).length >=
                g.min_selections
              return (
                <View key={g.id}>
                  <Row>
                    {g.min_selections > 0 && (
                      <Badge
                        tone={done ? 'emerald' : 'brand'}
                        label={
                          done ? t('✓ تم', '✓ Done') : t('مطلوب', 'Required')
                        }
                      />
                    )}
                    <Label>
                      {t(g.name_ar, g.name_en)} · {g.min_selections}–
                      {g.max_selections}
                    </Label>
                  </Row>
                  <Row>
                    {g.options.map((o) => (
                      <Button
                        key={o.id}
                        primary={options.includes(o)}
                        on={() => {
                          if (options.includes(o))
                            return set(options.filter((v) => v !== o))
                          const rest = options.filter(
                            (v) => v.modifier_group_id !== g.id,
                          )
                          if (g.max_selections === 1) set([...rest, o])
                          else if (
                            options.length - rest.length <
                            g.max_selections
                          )
                            set([...options, o])
                        }}
                      >
                        {t(o.name_ar, o.name_en)} +{o.price_delta_sar}
                      </Button>
                    ))}
                  </Row>
                </View>
              )
            })}
            <Field
              title={t('ملاحظات', 'Instructions')}
              value={note}
              set={setNote}
            />
            {!valid && (
              <Label>
                {t('أكمل الاختيارات المطلوبة', 'Complete required selections')}
              </Label>
            )}
          </ScrollView>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 12,
              borderTopWidth: 1,
              borderColor: c.edge,
            }}
          >
            <Stepper qty={qty} min={1} size={40} change={setQty} />
            <Button
              primary
              size="lg"
              style={{ flex: 1 }}
              disabled={!valid}
              on={() => add(line)}
            >
              {c.strings.addToCart} · {halalasToSar(cost(line))}{' '}
              {c.strings.currency}
            </Button>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

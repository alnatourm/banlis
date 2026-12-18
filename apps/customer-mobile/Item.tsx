import { useState } from 'react'
import { Modal, ScrollView, View } from 'react-native'
import { Button, Label, Row, Field, useTheme } from '@banlis/mobile'
import { halalasToSar } from '@banlis/shared'
import type { Dish, Option } from '@banlis/api-client'
import { cost, type Groups, type Line } from './model'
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
  const line = { dish, qty, note, options }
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
        <ScrollView
          style={{
            maxHeight: '90%',
            backgroundColor: c.card,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
          }}
          contentContainerStyle={{ padding: 24, gap: 14, paddingBottom: 44 }}
        >
          <Row>
            <Label big>{t(dish.name_ar, dish.name_en)}</Label>
            <Button on={close}>×</Button>
          </Row>
          <Label>
            {dish.calories == null
              ? '—'
              : dish.calories +
                options.reduce((n, o) => n + (o.calories ?? 0), 0)}{' '}
            {t('سعرة حرارية', 'kcal')}
          </Label>
          {groups.map((g) => (
            <View key={g.id}>
              <Label>
                {t(g.name_ar, g.name_en)} · {g.min_selections}–
                {g.max_selections}
              </Label>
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
                      else if (options.length - rest.length < g.max_selections)
                        set([...options, o])
                    }}
                  >
                    {t(o.name_ar, o.name_en)} +{o.price_delta_sar}
                  </Button>
                ))}
              </Row>
            </View>
          ))}
          <Field title={t('ملاحظات', 'Instructions')} value={note} set={setNote} />
          <Row>
            <Button disabled={qty === 1} on={() => setQty(qty - 1)}>
              −
            </Button>
            <Label>{qty}</Label>
            <Button disabled={qty >= 99} on={() => setQty(qty + 1)}>
              ＋
            </Button>
          </Row>
          {!valid && (
            <Label>
              {t('أكمل الاختيارات المطلوبة', 'Complete required selections')}
            </Label>
          )}
          <Button primary disabled={!valid} on={() => add(line)}>
            {c.strings.addToCart} · {halalasToSar(cost(line))}{' '}
            {c.strings.currency}
          </Button>
        </ScrollView>
      </View>
    </Modal>
  )
}

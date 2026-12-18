import * as api from '@banlis/api-client'
import type { Line, Receipt } from './model'

// Stage a new cart only. Never overwrite a cart created on another device.
export async function submit(
  db: api.BanlisClient,
  user: string,
  address: api.Address,
  lines: Line[],
  payment: api.Order['payment_method'],
  promo: string,
  tip: number,
) {
  const saved = (
    await db
      .from('user_addresses')
      .insert(address)
      .select('id')
      .single()
      .throwOnError()
  ).data
  const cart = (
    await api.createCart(db, user, lines[0].dish.branch_id).throwOnError()
  ).data
  try {
    for (const line of lines) {
      const item = (
        await api
          .addCartItem(db, {
            cart_id: cart.id,
            menu_item_id: line.dish.id,
            quantity: line.qty,
            special_instructions: line.note,
          })
          .throwOnError()
      ).data
      for (const o of line.options)
        await api
          .setCartModifier(db, {
            cart_item_id: item.id,
            modifier_option_id: o.id,
            quantity: 1,
          })
          .throwOnError()
    }
    return (
      await api
        .placeOrderFromCart(db, {
          p_cart_id: cart.id,
          p_address_id: saved.id,
          p_payment_method: payment,
          p_promo_code: promo || null,
          p_tip_sar: tip,
        })
        .throwOnError()
    ).data
  } catch (error) {
    // Only discard the transient cart this attempt created. Successful RPCs consume it.
    await db.from('carts').delete().eq('id', cart.id)
    throw error
  }
}
export async function rebuild(db: api.BanlisClient, order: Receipt) {
  const rows = (await api.orderItems(db, order.id).throwOnError()).data
  const dishes = (await api.menu(db, order.branch_id).throwOnError()).data
  return Promise.all(
    rows.map(async (r) => {
      const dish = dishes.find((d) => d.id === r.menu_item_id)
      if (!dish) throw Error()
      const groups = await api.modifiers(db, dish.id)
      const ids = (
        await db
          .from('order_item_modifiers')
          .select('modifier_option_id')
          .eq('order_item_id', r.id)
          .throwOnError()
      ).data.map((o) => o.modifier_option_id)
      const options = groups.flatMap((g) => {
        const chosen = g.options.filter((o) => ids.includes(o.id))
        if (
          chosen.length < g.min_selections ||
          chosen.length > g.max_selections
        )
          throw Error()
        return chosen
      })
      if (options.length !== ids.length) throw Error()
      return {
        dish,
        options,
        qty: r.quantity,
        note: r.special_instructions ?? '',
      }
    }),
  )
}

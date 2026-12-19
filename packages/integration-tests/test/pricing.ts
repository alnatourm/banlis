import { computeRiderPayoutSar as dispatchPayout } from '../../../supabase/functions/dispatch-rider/payout'
import type { PGlite } from '@electric-sql/pglite'
import { describe, expect, it } from 'vitest'
import { computeRiderPayoutSar, halalasToSar, sarToHalalas, vatBreakdown } from '@banlis/shared'
import { extract, sql } from './migrations'

export function pricingTests(db: PGlite) {
  describe('SAR checkout and settlement', () => {
    it('preserves halalas and rounds a half halala up', () => {
      for (const amount of ['0.01', '10.10', '99999999.99'])
        expect(halalasToSar(sarToHalalas(amount))).toBe(amount)
      expect(() => sarToHalalas('0.001')).toThrow(RangeError)
      expect(() => vatBreakdown({ subtotal: 1.5 })).toThrow(RangeError)
      expect(vatBreakdown({ subtotal: 10 }).vat).toBe(2)
    })

    it.each([
      ['percentage', 20, 12, 1200, 1000],
      ['fixed_sar', 150, null, 10000, 1000],
      ['free_delivery', 0, 6, 0, 400],
    ] as const)('matches SQL for %s, fees and untaxed tips', async (kind, value, cap, discount, deliveryFee) => {
      const promo = extract(sql, /(IF v_promo\.discount_type = 'percentage'[\s\S]*?END IF;)\s+END IF;\s+(?:--[^\n]*\s+)?v_vat_rate/)
      const totals = extract(sql, /v_vat_rate\s*:= COALESCE[\s\S]*?v_expected_total\s*:= [^;]+;/)
      await db.exec(`create or replace function checkout(kind text, amount numeric, cap numeric)
        returns numeric[] language plpgsql as $$
        declare
          v_promo record; v_zone record;
          v_subtotal_sar numeric := 100; v_delivery_fee_sar numeric := 10;
          v_service_fee_sar numeric := 2; v_tip_sar numeric := 5;
          v_promo_discount_sar numeric := 0; v_promo_saved_sar numeric;
          v_vat_rate numeric; v_net_merchandise numeric; v_taxable_base numeric;
          v_expected_vat numeric; v_expected_total numeric;
        begin
          select kind as discount_type, amount as discount_value, cap as max_discount_sar into v_promo;
          select null::numeric as default_vat_rate into v_zone;
          ${promo}
          ${totals}
          return array[v_promo_discount_sar, v_delivery_fee_sar, v_expected_vat, v_expected_total];
        end $$;`)
      const result = await db.query<{ amounts: string[] }>('select checkout($1,$2,$3) as amounts', [kind, value, cap])
      const shared = vatBreakdown({ subtotal: 10000, discount, deliveryFee, serviceFee: 200, tip: 500 })
      expect(result.rows[0]?.amounts.map(sarToHalalas)).toEqual([discount, deliveryFee, shared.vat, shared.total])
    })

    it('checks COD collection before capture and preserves card settlement', async () => {
      const guard = extract(sql, /(IF v_order.payment_method = 'cod' THEN\s+IF v_cod_collected[\s\S]*?)UPDATE public.payments/)
      const settlement = extract(sql, /payment_status\s*=\s*(CASE\s+WHEN payment_method = 'cod'[\s\S]*?END)/)
      await db.exec(`create function settle(payment_method text, payment_status text, v_cod_collected numeric)
        returns text language plpgsql as $$
        declare v_order record;
        begin
          select payment_method, 115.00 as total_sar into v_order;
          ${guard} end if;
          return ${settlement};
        end $$;`)
      for (const amount of [null, 114.99, 115.01])
        await expect(db.query("select settle('cod','pending',$1)", [amount])).rejects.toThrow(/COD/)
      expect((await db.query(`select settle('cod','pending',115) as cash,
        settle('card','authorized',null) as card`)).rows).toEqual([{ cash: 'captured', card: 'authorized' }])
      expect(sql).toMatch(/IF p_payment_method = 'cod' THEN\s+v_initial_status\s*:= 'placed';\s+v_initial_pay_status\s*:= 'pending'/)
      expect(sql).toMatch(/ELSE\s+v_initial_status\s*:= 'pending_payment';\s+v_initial_pay_status\s*:= 'pending'/)
    })

    it.each([[0, 0, 800], [0, 2010, 802], [2, 500, 800], [20.01, 1000, 1601], [4, 3010, 952]])(
      'checks both rider payout paths for %s SAR and %i metres', async (fee, distance, expected) => {
        const payout = computeRiderPayoutSar(fee, distance)
        expect(dispatchPayout(fee, distance)).toBe(payout)
        expect(sarToHalalas(payout)).toBe(expected)
        const formulas = [...sql.matchAll(/v_rider_payout\s*:=\s*(GREATEST\([^;]+);/g)]
        expect(formulas).toHaveLength(2)
        for (const [, formula] of formulas) {
          const expression = formula!.replace(/v_(?:updated_)?order\.delivery_fee_sar/, '$1::numeric')
            .replace('v_distance_m', '$2::integer')
          const result = await db.query<{ payout: string }>(`select ${expression} as payout`, [fee, distance])
          expect(sarToHalalas(result.rows[0]!.payout)).toBe(expected)
        }
      })
  })
}

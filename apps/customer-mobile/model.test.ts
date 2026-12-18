import { expect, it } from 'vitest'
import { Buffer } from 'buffer'
import { createBanlisClient } from '@banlis/api-client'
import { tlv, cost, dishes, sizes, storefront, shops } from './model'
it('encodes all five ZATCA tags with Arabic UTF-8 byte lengths', () => {
  const values = [
    'مخبز',
    '300000000000003',
    '2026-12-17T09:00:00Z',
    '115.00',
    '15.00',
  ] as const
  const bytes = Buffer.from(tlv(...values), 'base64')
  let offset = 0
  values.forEach((v, i) => {
    expect(bytes[offset++]).toBe(i + 1)
    const length = bytes[offset++]
    expect(length).toBe(Buffer.byteLength(v))
    expect(bytes.subarray(offset, offset + length).toString()).toBe(v)
    offset += length
  })
  expect(offset).toBe(bytes.length)
})
it('prices addons per unit in halalas', () => {
  expect(
    cost({
      dish: dishes('0')[0],
      options: [sizes[0].options[1]],
      qty: 3,
      note: '',
    }),
  ).toBe(8700)
})

it('loads branch images and bilingual menu data while excluding inactive categories', async () => {
  const [item, hidden] = dishes('0')
  const image_url = 'https://banlis.invalid/kabsa.jpg'
  const client = createBanlisClient('https://banlis.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const params = new URL(String(input)).searchParams
        expect(params.get('branch_id')).toBe('eq.0')
        expect(params.get('is_available')).toBe('eq.true')
        expect(params.get('is_active')).toBe('eq.true')
        for (const key of [
          'image_url',
          'description_ar',
          'description_en',
          'category:menu_categories',
        ])
          expect(params.get('select')).toContain(key)
        return Response.json([
          { ...item, image_url },
          { ...hidden, category: { ...hidden.category, is_active: false } },
        ])
      },
    },
  })
  expect(await storefront(client, '0')).toEqual([{ ...item, image_url }])
})
it('provides explicit image fallbacks for demo branches and dishes', () => {
  for (const shop of shops) {
    expect(shop).toMatchObject({ cover_url: null, logo_url: null })
    for (const dish of dishes(shop.branch_id)) expect(dish.image_url).toBeNull()
  }
})

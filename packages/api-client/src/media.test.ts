import { describe, expect, it } from 'vitest'
import {
  BANLIS_MEDIA_BUCKET,
  BANLIS_MEDIA_MAX_BYTES,
  BANLIS_MEDIA_MIME_TYPES,
  buildMediaPath,
  createBanlisClient,
  getMediaPublicUrl,
  menu,
  merchants,
  portalTables,
  readPortal,
  removeMedia,
  uploadMedia,
  validateMediaFile,
} from './index'

function createMockStorageClient(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: Array<{ url: URL; method: string; headers: Headers }> = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(String(input))
    calls.push({
      url,
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
    })
    return handler(url, init)
  }
  const db = createBanlisClient('https://banlis.invalid', 'public-anon-test', {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { db, calls }
}

describe('banlis-media storage & API client helpers', () => {
  it('matches migration 0003 bucket constraints', () => {
    expect(BANLIS_MEDIA_BUCKET).toBe('banlis-media')
    expect(BANLIS_MEDIA_MAX_BYTES).toBe(5242880)
    expect(BANLIS_MEDIA_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ])
  })

  it('builds deterministic storage paths and rejects unsafe segments', () => {
    expect(
      buildMediaPath({
        kind: 'merchant-logo',
        merchantId: 'merch-1',
        mimeType: 'image/png',
        version: 'v1',
      }),
    ).toBe('merchants/merch-1/logo-v1.png')

    expect(
      buildMediaPath({
        kind: 'merchant-cover',
        merchantId: 'merch-1',
        mimeType: 'image/webp',
        version: 'v2',
      }),
    ).toBe('merchants/merch-1/cover-v2.webp')

    expect(
      buildMediaPath({
        kind: 'menu-item',
        branchId: 'br-1',
        itemId: 'item-9',
        mimeType: 'image/jpeg',
        version: 'v3',
      }),
    ).toBe('branches/br-1/menu-items/item-9/v3.jpg')

    expect(() =>
      buildMediaPath({
        kind: 'merchant-logo',
        merchantId: '../escape',
        mimeType: 'image/png',
        version: 'v1',
      }),
    ).toThrow(/Invalid merchantId/)
  })

  it('validates media mime types and size limits', () => {
    expect(() =>
      validateMediaFile({ size: 1024, type: 'image/webp' }),
    ).not.toThrow()
    expect(() =>
      validateMediaFile({ size: 0, type: 'image/png' }),
    ).toThrow(/empty/)
    expect(() =>
      validateMediaFile({
        size: BANLIS_MEDIA_MAX_BYTES + 1,
        type: 'image/jpeg',
      }),
    ).toThrow(/maximum size/)
    expect(() =>
      validateMediaFile({ size: 1024, type: 'image/svg+xml' }),
    ).toThrow(/Unsupported media type/)
  })

  it('uploads media to banlis-media, returns public URL, and removes objects', async () => {
    const { db, calls } = createMockStorageClient((url, init) => {
      if (init?.method === 'POST' || init?.method === 'PUT') {
        return Response.json({ Key: `${BANLIS_MEDIA_BUCKET}/test` })
      }
      if (init?.method === 'DELETE') {
        return Response.json([])
      }
      return Response.json({ url })
    })

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: 'image/webp',
    })
    const uploaded = await uploadMedia(db, {
      kind: 'menu-item',
      branchId: 'br-1',
      itemId: 'item-1',
      version: 'img1',
      file: blob,
    })

    expect(uploaded.path).toBe('branches/br-1/menu-items/item-1/img1.webp')
    expect(uploaded.publicUrl).toBe(
      getMediaPublicUrl(db, 'branches/br-1/menu-items/item-1/img1.webp'),
    )
    expect(uploaded.publicUrl).toContain(
      '/storage/v1/object/public/banlis-media/branches/br-1/menu-items/item-1/img1.webp',
    )
    expect(calls.some((c) => c.url.pathname.includes('/storage/v1/object/banlis-media/'))).toBe(true)

    await removeMedia(db, [uploaded.path])
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true)
  })

  it('selects image_url, logo_url, and cover_url in mobile & portal queries', async () => {
    const { db, calls } = createMockStorageClient((url) => {
      if (url.pathname.endsWith('/rest/v1/profiles')) {
        return Response.json({ role: 'admin', is_active: true })
      }
      return Response.json([])
    })

    await menu(db, 'branch-1')
    await merchants(db)
    await readPortal(db, 'user-1', true)

    // Compile-time verification that logo_url, cover_url, and image_url are updatable via portalTables
    const pt = portalTables(db)
    void pt
      .from('merchants')
      .update({ logo_url: 'https://example.com/logo.png', cover_url: null })
    void pt
      .from('menu_items')
      .update({ image_url: 'https://example.com/dish.webp' })

    const menuSelect = calls
      .find((c) => c.url.pathname.endsWith('/rest/v1/menu_items') && c.url.searchParams.get('branch_id') === 'eq.branch-1')
      ?.url.searchParams.get('select')
    expect(menuSelect).toContain('image_url')

    const mobileMerchantsSelect = calls
      .find((c) => c.url.pathname.endsWith('/rest/v1/merchants') && c.url.searchParams.get('is_active') === 'eq.true')
      ?.url.searchParams.get('select')
    expect(mobileMerchantsSelect).toContain('logo_url')
    expect(mobileMerchantsSelect).toContain('cover_url')

    const portalMerchantsSelect = calls
      .find((c) => c.url.pathname.endsWith('/rest/v1/merchants') && !c.url.searchParams.has('is_active'))
      ?.url.searchParams.get('select')
    expect(portalMerchantsSelect).toContain('logo_url')
    expect(portalMerchantsSelect).toContain('cover_url')
  })
})

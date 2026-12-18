import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Merchant from './app/page'
import {
  ImageField,
  monogram,
  normalizeImageUrl,
  type Console,
} from '@banlis/ui/console'

function mockConsole(live = false): Console {
  return {
    t: (ar, en) => en || ar,
    name: (r) => r?.name_en ?? '—',
    money: (n) => `${n.toFixed(2)} SAR`,
    status: (s) => s,
    frame: (_tabs, body, banner) => (
      <>
        {banner}
        {body}
      </>
    ),
    page: 0,
    go: () => {},
    save: async () => {},
    move: async () => {},
    data: null,
    now: 0,
    link: async () => {},
    ar: false,
    live,
    client: null,
  }
}

describe('Merchant Portal UI & ImageField', () => {
  it('renders the active branch banner above the page heading and styles order cards by status', () => {
    const html = renderToStaticMarkup(<Merchant />)
    const bannerIdx = html.indexOf('class="branch-banner"')
    const h1Idx = html.indexOf('<h1>')
    expect(bannerIdx).toBeGreaterThan(-1)
    expect(h1Idx).toBeGreaterThan(bannerIdx)
    expect(html).toContain('class="branch-banner-select"')
    expect(html).toContain('name="prep"')
    expect(html).toContain('class="order-card status-placed"')
    expect(html).toContain('class="btn btn-primary btn-block"')
  })

  it('renders ImageField for circle, cover, and square targets with hidden input and banlis-media constraints', () => {
    const c = mockConsole(false)
    const withImage = renderToStaticMarkup(
      <ImageField
        name="image_url"
        label="Item image"
        value="https://cdn.example.com/kabsa.webp"
        shape="square"
        target={{ kind: 'menu-item', branchId: 'b1', itemId: 'i1' }}
        c={c}
      />,
    )
    expect(withImage).toContain(
      'type="hidden" name="image_url" value="https://cdn.example.com/kabsa.webp"',
    )
    expect(withImage).toContain('accept="image/jpeg,image/png,image/webp"')
    expect(withImage).toContain('src="https://cdn.example.com/kabsa.webp"')
    expect(withImage).toContain('Max 5 MB')
    expect(withImage).toContain('dir="ltr"')

    const circleFallback = renderToStaticMarkup(
      <ImageField
        name="logo_url"
        label="Logo"
        value={null}
        shape="circle"
        target={{ kind: 'merchant-logo', merchantId: 'm1' }}
        fallbackLabel="Al Bait"
        c={c}
      />,
    )
    expect(circleFallback).toContain('image-field-preview--circle')
    expect(circleFallback).toContain('>AL<')
    expect(circleFallback).not.toContain('<img')

    const coverFallback = renderToStaticMarkup(
      <ImageField
        name="cover_url"
        label="Cover"
        value={null}
        shape="cover"
        target={{ kind: 'merchant-cover', merchantId: 'm1' }}
        c={c}
      />,
    )
    expect(coverFallback).toContain('image-field-preview--cover')
    expect(coverFallback).toContain('16:9')
  })

  it('normalizes image URLs and generates fallback monograms cleanly', () => {
    expect(normalizeImageUrl('  https://example.com/a.png  ')).toBe(
      'https://example.com/a.png',
    )
    expect(normalizeImageUrl('   ')).toBeNull()
    expect(normalizeImageUrl(null)).toBeNull()
    expect(monogram('Banlis')).toBe('BA')
    expect(monogram('')).toBe('🏪')
  })
})

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Admin from './app/page'

describe('Admin Portal Stage 4 Overview UI', () => {
  it('renders the 4-card KPI strip, live ops map shell, and city pulse cards', () => {
    const html = renderToStaticMarkup(<Admin />)
    expect(html).toContain('class="kpi-grid"')
    expect(html.match(/class="kpi-card/g)?.length).toBe(4)
    expect(html).toContain('class="ops-map-shell"')
    expect(html).toContain('class="ops-map-canvas"')
    expect(html).toContain('class="ops-city-node')
    expect(html).toContain('class="kpi-row"')
  })
})

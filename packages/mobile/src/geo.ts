export function coordinates(value: unknown) {
  if (
    typeof value === 'object' &&
    value &&
    'coordinates' in value &&
    Array.isArray(value.coordinates)
  ) {
    const [lng, lat] = value.coordinates
    if (Number.isFinite(lat) && Number.isFinite(lng)) return lat + ',' + lng
  }
  // PostGIS geography can also arrive as little-endian EWKB with SRID.
  if (typeof value === 'string' && /^0101000020[0-9a-f]{40}$/i.test(value)) {
    const view = new DataView(
      Uint8Array.from(value.match(/../g)!, (b) => parseInt(b, 16)).buffer,
    )
    return view.getFloat64(17, true) + ',' + view.getFloat64(9, true)
  }
}

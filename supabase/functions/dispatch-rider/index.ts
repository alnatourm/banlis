import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts'
import { createServiceClient, resolveCallerContext } from '../_shared/supabase.ts'

type LaunchCitySlug = 'riyadh' | 'jeddah' | 'dammam'
type DispatchAction = 'match' | 'expire_and_redispatch' | 'reassign' | 'escalate'

interface DispatchRequestBody {
  order_id?: string
  action?: DispatchAction
  rider_id?: string
  city_slug?: LaunchCitySlug
  zone_code?: string
  max_radius_meters?: number
  offer_ttl_seconds?: number
  max_attempts?: number
  escalation_reason?: string
}

interface LatLng {
  lat: number
  lng: number
}

const LAUNCH_CITY_SLUGS = new Set<LaunchCitySlug>(['riyadh', 'jeddah', 'dammam'])
const ACTIVE_DELIVERY_STATUSES = [
  'pending_assignment',
  'offered',
  'accepted',
  'arrived_at_merchant',
  'picked_up',
  'en_route',
  'arrived_at_customer',
] as const
const RIDER_BUSY_STATUSES = new Set([
  'offered',
  'accepted',
  'arrived_at_merchant',
  'picked_up',
  'en_route',
  'arrived_at_customer',
])
const CLAIMED_DELIVERY_STATUSES = new Set([
  'accepted',
  'arrived_at_merchant',
  'picked_up',
  'en_route',
  'arrived_at_customer',
  'delivered',
])
const DISPATCHABLE_ORDER_STATUSES = new Set([
  'accepted',
  'preparing',
  'ready_for_pickup',
])

function parseGeographyPoint(value: unknown): LatLng | null {
  if (!value) return null
  if (
    typeof value === 'object' &&
    'coordinates' in value &&
    Array.isArray((value as { coordinates?: unknown }).coordinates)
  ) {
    const coords = (value as { coordinates: unknown[] }).coordinates
    const lng = Number(coords[0])
    const lat = Number(coords[1])
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng }
    }
  }
  if (typeof value === 'string') {
    const wktMatch = /POINT\s*\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\)/i.exec(
      value,
    )
    if (wktMatch) {
      const lng = Number(wktMatch[1])
      const lat = Number(wktMatch[2])
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng }
      }
    }
    if (/^0101000020[0-9a-f]{40}$/i.test(value)) {
      const bytes = Uint8Array.from(value.match(/../g)!, (b) => parseInt(b, 16))
      const view = new DataView(bytes.buffer)
      const lng = view.getFloat64(9, true)
      const lat = view.getFloat64(17, true)
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng }
      }
    }
  }
  return null
}

function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const earthRadiusMeters = 6_371_000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return Math.round(2 * earthRadiusMeters * Math.asin(Math.min(1, Math.sqrt(h))))
}

function computeRiderPayoutSar(
  deliveryFeeSar: number,
  tripDistanceMeters: number,
): number {
  const feeShare = Math.round(deliveryFeeSar * 0.8 * 100) / 100
  const distancePay =
    Math.round((5 + (tripDistanceMeters / 1000) * 1.5) * 100) / 100
  return Math.max(feeShare, distancePay, 8.0)
}

async function isAuthorizedForOrder(
  supabase: ReturnType<typeof createServiceClient>,
  caller: NonNullable<Awaited<ReturnType<typeof resolveCallerContext>>>,
  merchantId: string,
  branchId: string,
): Promise<boolean> {
  if (caller.isServiceRole || caller.role === 'admin') return true
  if (
    !caller.userId ||
    (caller.role !== 'merchant_owner' && caller.role !== 'merchant_staff')
  ) {
    return false
  }

  const { data: merchant } = await supabase
    .from('merchants')
    .select('id')
    .eq('id', merchantId)
    .eq('owner_id', caller.userId)
    .maybeSingle()
  if (merchant) return true

  const { data: member } = await supabase
    .from('merchant_members')
    .select('id, branch_id')
    .eq('merchant_id', merchantId)
    .eq('user_id', caller.userId)
    .eq('is_active', true)
    .maybeSingle()

  return Boolean(member && (!member.branch_id || member.branch_id === branchId))
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = handleCors(req)
  if (cors) return cors

  if (req.method !== 'POST') {
    return errorResponse('METHOD_NOT_ALLOWED', 'Only POST is allowed', 405)
  }

  const supabase = createServiceClient()
  const caller = await resolveCallerContext(req, supabase)
  if (!caller) {
    return errorResponse('UNAUTHORIZED', 'Valid authentication token is required', 401)
  }

  let body: DispatchRequestBody
  try {
    body = (await req.json()) as DispatchRequestBody
  } catch {
    return errorResponse('INVALID_JSON', 'Request body must be valid JSON', 400)
  }

  const orderId = body.order_id?.trim()
  if (!orderId) {
    return errorResponse('VALIDATION_ERROR', 'order_id is required', 400)
  }

  const action: DispatchAction = body.action ?? 'match'
  const maxRadiusMeters = Math.min(
    Math.max(Number(body.max_radius_meters ?? 12000), 500),
    50000,
  )
  const offerTtlSeconds = Math.min(
    Math.max(Number(body.offer_ttl_seconds ?? 45), 15),
    300,
  )
  const maxAttempts = Math.min(Math.max(Number(body.max_attempts ?? 3), 1), 10)
  const mapsRoutingConfigured = Boolean(Deno.env.get('MAPS_SERVER_API_KEY')?.trim())

  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select(
      'id, order_number, merchant_id, branch_id, city_id, status, delivery_fee_sar, delivery_location',
    )
    .eq('id', orderId)
    .maybeSingle()

  if (orderErr || !order) {
    return errorResponse('ORDER_NOT_FOUND', 'Order not found', 404)
  }

  const authorized = await isAuthorizedForOrder(
    supabase,
    caller,
    order.merchant_id as string,
    order.branch_id as string,
  )
  if (!authorized) {
    return errorResponse(
      'FORBIDDEN',
      'Not authorized to dispatch riders for this order',
      403,
    )
  }

  if (action === 'reassign' && !caller.isServiceRole && caller.role !== 'admin') {
    return errorResponse(
      'FORBIDDEN',
      'Only administrators or dispatch services can reassign active riders',
      403,
    )
  }

  if (!DISPATCHABLE_ORDER_STATUSES.has(order.status as string)) {
    return errorResponse(
      'ORDER_NOT_DISPATCHABLE',
      `Order ${order.order_number} cannot be dispatched in status ${order.status}`,
      409,
    )
  }

  const [{ data: city }, { data: branch }] = await Promise.all([
    supabase
      .from('cities')
      .select('id, slug, name_ar, name_en, is_active')
      .eq('id', order.city_id)
      .maybeSingle(),
    supabase
      .from('merchant_branches')
      .select('id, city_id, delivery_zone_id, location, name_ar, name_en')
      .eq('id', order.branch_id)
      .maybeSingle(),
  ])

  if (!city || !city.is_active) {
    return errorResponse('CITY_INACTIVE', 'Order city is inactive', 422)
  }

  const citySlug = String(city.slug) as LaunchCitySlug
  if (!LAUNCH_CITY_SLUGS.has(citySlug)) {
    return errorResponse(
      'UNSUPPORTED_LAUNCH_CITY',
      `Dispatch is limited to Riyadh, Jeddah, and Dammam zones (got ${citySlug})`,
      422,
    )
  }

  if (body.city_slug && body.city_slug !== citySlug) {
    return errorResponse(
      'CITY_MISMATCH',
      `Order belongs to ${citySlug}, not ${body.city_slug}`,
      422,
    )
  }

  if (!branch) {
    return errorResponse('BRANCH_NOT_FOUND', 'Merchant branch not found', 404)
  }

  let zoneCode: string | null = body.zone_code?.trim() ?? null
  if (!zoneCode && branch.delivery_zone_id) {
    const { data: zone } = await supabase
      .from('delivery_zones')
      .select('code')
      .eq('id', branch.delivery_zone_id)
      .eq('is_active', true)
      .maybeSingle()
    zoneCode = (zone?.code as string | undefined) ?? null
  }

  const branchPoint = parseGeographyPoint(branch.location)
  const dropoffPoint = parseGeographyPoint(order.delivery_location)
  const tripDistanceMeters =
    branchPoint && dropoffPoint ? haversineMeters(branchPoint, dropoffPoint) : 0
  const riderPayoutSar = computeRiderPayoutSar(
    Number(order.delivery_fee_sar ?? 0),
    tripDistanceMeters,
  )

  const { data: orderDeliveries, error: delivErr } = await supabase
    .from('deliveries')
    .select(
      'id, order_id, rider_id, status, distance_meters, rider_payout_sar, offered_at, offer_expires_at, created_at',
    )
    .eq('order_id', order.id)
    .order('created_at', { ascending: false })

  if (delivErr) {
    return errorResponse('DELIVERIES_QUERY_FAILED', delivErr.message, 500)
  }

  const deliveriesList = orderDeliveries ?? []
  const activeDelivery = deliveriesList.find((d) =>
    (ACTIVE_DELIVERY_STATUSES as readonly string[]).includes(String(d.status)),
  )

  const priorAttempts = deliveriesList.filter((d) =>
    ['rejected', 'expired', 'failed'].includes(String(d.status)),
  )
  const excludedRiderIds = new Set(
    priorAttempts
      .map((d) => d.rider_id as string | null)
      .filter((id): id is string => Boolean(id)),
  )

  if (
    activeDelivery &&
    CLAIMED_DELIVERY_STATUSES.has(String(activeDelivery.status)) &&
    action !== 'reassign' &&
    action !== 'escalate'
  ) {
    return jsonResponse({
      ok: true,
      outcome: 'already_assigned',
      order_id: order.id,
      delivery_id: activeDelivery.id,
      rider_id: activeDelivery.rider_id,
      city_slug: citySlug,
      zone_code: zoneCode,
      distance_meters: activeDelivery.distance_meters ?? tripDistanceMeters,
      rider_payout_sar: Number(activeDelivery.rider_payout_sar ?? riderPayoutSar),
      offer_expires_at: activeDelivery.offer_expires_at,
      attempt_count: priorAttempts.length,
      candidates_evaluated: 0,
      maps_routing_configured: mapsRoutingConfigured,
    })
  }

  const nowMs = Date.now()
  if (
    activeDelivery &&
    activeDelivery.status === 'offered' &&
    action === 'match' &&
    activeDelivery.offer_expires_at &&
    Date.parse(String(activeDelivery.offer_expires_at)) > nowMs
  ) {
    return jsonResponse({
      ok: true,
      outcome: 'offer_pending',
      order_id: order.id,
      delivery_id: activeDelivery.id,
      rider_id: activeDelivery.rider_id,
      city_slug: citySlug,
      zone_code: zoneCode,
      distance_meters: activeDelivery.distance_meters ?? tripDistanceMeters,
      rider_payout_sar: Number(activeDelivery.rider_payout_sar ?? riderPayoutSar),
      offer_expires_at: activeDelivery.offer_expires_at,
      attempt_count: priorAttempts.length + 1,
      candidates_evaluated: 0,
      maps_routing_configured: mapsRoutingConfigured,
    })
  }

  // Expire or cancel stale offer before selecting next rider / escalating
  let reusablePendingDeliveryId: string | null =
    activeDelivery?.status === 'pending_assignment' ? String(activeDelivery.id) : null
  let totalAttempts = priorAttempts.length

  if (activeDelivery && activeDelivery.status !== 'pending_assignment') {
    const closeStatus = action === 'reassign' ? 'cancelled' : 'expired'
    if (activeDelivery.rider_id) {
      excludedRiderIds.add(String(activeDelivery.rider_id))
    }
    await supabase
      .from('deliveries')
      .update({ status: closeStatus })
      .eq('id', activeDelivery.id)
    totalAttempts += 1
    reusablePendingDeliveryId = null
  }

  const escalateDispatch = async (escalationReason: string, candidatesEvaluated: number) => {
    let pendingId = reusablePendingDeliveryId
    if (!pendingId) {
      const { data: pendingRow } = await supabase
        .from('deliveries')
        .insert({
          order_id: order.id,
          status: 'pending_assignment',
          pickup_location: branch.location,
          dropoff_location: order.delivery_location,
          distance_meters: tripDistanceMeters,
          rider_payout_sar: riderPayoutSar,
          offered_at: new Date().toISOString(),
        })
        .select('id')
        .maybeSingle()
      pendingId = (pendingRow?.id as string | undefined) ?? null
    }

    await supabase.from('order_status_events').insert({
      order_id: order.id,
      from_status: order.status,
      to_status: order.status,
      actor_id: caller.userId,
      actor_role: caller.isServiceRole ? null : caller.role,
      notes: escalationReason,
      metadata: {
        source: 'dispatch-rider',
        escalation: true,
        escalation_reason: escalationReason,
        city_slug: citySlug,
        zone_code: zoneCode,
        attempts: totalAttempts,
        requires_manual_dispatch: true,
      },
    })

    return jsonResponse({
      ok: true,
      outcome: 'escalated',
      order_id: order.id,
      ...(pendingId ? { delivery_id: pendingId } : {}),
      city_slug: citySlug,
      zone_code: zoneCode,
      distance_meters: tripDistanceMeters,
      rider_payout_sar: riderPayoutSar,
      attempt_count: totalAttempts,
      candidates_evaluated: candidatesEvaluated,
      escalation_reason: escalationReason,
      requires_manual_dispatch: true,
      maps_routing_configured: mapsRoutingConfigured,
    })
  }

  if (action === 'escalate') {
    return await escalateDispatch(
      body.escalation_reason?.trim() || 'Manual operations escalation requested',
      0,
    )
  }

  if (action !== 'reassign' && totalAttempts >= maxAttempts) {
    return await escalateDispatch(
      `Max automated dispatch attempts (${maxAttempts}) exhausted in ${citySlug}`,
      0,
    )
  }

  // Query approved active online riders in the order's city
  let riderQuery = supabase
    .from('rider_profiles')
    .select(
      'id, city_id, vehicle_type, kyc_status, availability, max_concurrent_deliveries, rating_avg, total_deliveries, is_active',
    )
    .eq('city_id', order.city_id)
    .eq('is_active', true)
    .eq('kyc_status', 'approved')

  if (action === 'reassign' && body.rider_id) {
    riderQuery = riderQuery.eq('id', body.rider_id.trim())
  } else {
    riderQuery = riderQuery.eq('availability', 'online')
  }

  const { data: candidateRiders, error: ridersErr } = await riderQuery
  if (ridersErr) {
    return errorResponse('RIDER_QUERY_FAILED', ridersErr.message, 500)
  }

  const riders = (candidateRiders ?? []).filter((r) =>
    action === 'reassign' && body.rider_id
      ? true
      : !excludedRiderIds.has(String(r.id)),
  )

  if (riders.length === 0) {
    return await escalateDispatch(
      action === 'reassign'
        ? 'Requested rider is unavailable or not KYC-approved for this city'
        : `No eligible online riders available in ${citySlug}${zoneCode ? ` (${zoneCode})` : ''}`,
      0,
    )
  }

  const candidateIds = riders.map((r) => String(r.id))
  const [{ data: activeRiderDeliveries }, { data: riderLocations }] = await Promise.all([
    supabase
      .from('deliveries')
      .select('rider_id, status')
      .in('rider_id', candidateIds)
      .in('status', Array.from(RIDER_BUSY_STATUSES)),
    supabase
      .from('rider_locations')
      .select('rider_id, location, recorded_at')
      .in('rider_id', candidateIds),
  ])

  const loadByRider = new Map<string, number>()
  for (const row of activeRiderDeliveries ?? []) {
    const rid = String(row.rider_id)
    loadByRider.set(rid, (loadByRider.get(rid) ?? 0) + 1)
  }

  const locationByRider = new Map<string, { point: LatLng; recordedAtMs: number }>()
  for (const row of riderLocations ?? []) {
    const pt = parseGeographyPoint(row.location)
    if (pt) {
      locationByRider.set(String(row.rider_id), {
        point: pt,
        recordedAtMs: Date.parse(String(row.recorded_at ?? 0)) || 0,
      })
    }
  }

  const ranked = riders
    .map((r) => {
      const rid = String(r.id)
      const activeCount = loadByRider.get(rid) ?? 0
      const maxConcurrent = Number(r.max_concurrent_deliveries ?? 1)
      if (activeCount >= maxConcurrent) return null

      const loc = locationByRider.get(rid)
      const pickupApproachMeters =
        branchPoint && loc ? haversineMeters(loc.point, branchPoint) : 0

      if (action !== 'reassign' && branchPoint && loc && pickupApproachMeters > maxRadiusMeters) {
        return null
      }

      return {
        rider_id: rid,
        pickup_approach_meters: pickupApproachMeters,
        has_fresh_gps: Boolean(loc && nowMs - loc.recordedAtMs <= 15 * 60 * 1000),
        rating_avg: Number(r.rating_avg ?? 5),
        active_deliveries: activeCount,
        vehicle_type: String(r.vehicle_type),
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (a.has_fresh_gps !== b.has_fresh_gps) return a.has_fresh_gps ? -1 : 1
      if (a.pickup_approach_meters !== b.pickup_approach_meters) {
        return a.pickup_approach_meters - b.pickup_approach_meters
      }
      if (b.rating_avg !== a.rating_avg) return b.rating_avg - a.rating_avg
      return a.active_deliveries - b.active_deliveries
    })

  const selected = ranked[0]
  if (!selected) {
    return await escalateDispatch(
      `No online riders within ${maxRadiusMeters}m radius or capacity in ${citySlug}`,
      riders.length,
    )
  }

  const offeredAt = new Date().toISOString()
  const offerExpiresAt = new Date(nowMs + offerTtlSeconds * 1000).toISOString()

  let savedDeliveryId: string | null = null
  if (reusablePendingDeliveryId) {
    const { data: updated, error: updErr } = await supabase
      .from('deliveries')
      .update({
        rider_id: selected.rider_id,
        status: 'offered',
        distance_meters: tripDistanceMeters,
        rider_payout_sar: riderPayoutSar,
        offered_at: offeredAt,
        offer_expires_at: offerExpiresAt,
      })
      .eq('id', reusablePendingDeliveryId)
      .select('id')
      .single()

    if (updErr || !updated) {
      return errorResponse(
        'DISPATCH_ASSIGN_FAILED',
        updErr?.message ?? 'Failed to assign delivery offer',
        409,
      )
    }
    savedDeliveryId = String(updated.id)
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('deliveries')
      .insert({
        order_id: order.id,
        rider_id: selected.rider_id,
        status: 'offered',
        pickup_location: branch.location,
        dropoff_location: order.delivery_location,
        distance_meters: tripDistanceMeters,
        rider_payout_sar: riderPayoutSar,
        offered_at: offeredAt,
        offer_expires_at: offerExpiresAt,
      })
      .select('id')
      .single()

    if (insErr || !inserted) {
      return errorResponse(
        'DISPATCH_INSERT_FAILED',
        insErr?.message ?? 'Failed to create delivery offer',
        409,
      )
    }
    savedDeliveryId = String(inserted.id)
  }

  return jsonResponse({
    ok: true,
    outcome: action === 'reassign' ? 'reassigned' : 'offered',
    order_id: order.id,
    delivery_id: savedDeliveryId,
    rider_id: selected.rider_id,
    city_slug: citySlug,
    zone_code: zoneCode,
    distance_meters: tripDistanceMeters,
    pickup_approach_meters: selected.pickup_approach_meters,
    rider_payout_sar: riderPayoutSar,
    offer_expires_at: offerExpiresAt,
    attempt_count: totalAttempts + 1,
    candidates_evaluated: riders.length,
    maps_routing_configured: mapsRoutingConfigured,
  })
})

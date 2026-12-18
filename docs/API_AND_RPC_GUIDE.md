# Banlis API and RPC Guide

This guide is a code-verified reference for migrations `0001_banlis_core_schema.sql` and `0002_banlis_rpc_and_transitions.sql`, plus the `@banlis/api-client` sources. The Stage 3 Edge additions are documented from commit `9591e17` on `feature/stage3-supabase-edge-functions`.

## Database tables

Migration 0001 creates these public application tables:

`profiles`, `cities`, `delivery_zones`, `user_addresses`, `merchants`, `merchant_branches`, `merchant_members`, `menu_categories`, `menu_items`, `modifier_groups`, `menu_item_modifier_groups`, `modifier_options`, `promo_codes`, `carts`, `cart_items`, `cart_item_modifiers`, `orders`, `order_items`, `order_item_modifiers`, `order_status_events`, `rider_profiles`, `rider_locations`, `deliveries`, `payments`, `wallets`, `wallet_transactions`, `promo_redemptions`, and `reviews`.

All application tables are protected by RLS in the migration. Use the generated `Database` type in `packages/api-client/src/database.ts` instead of duplicating row shapes.

## RPC and database functions

The public functions defined by the migrations are:

- `set_updated_at`, `prevent_profile_privilege_escalation`, `compute_order_totals_and_vat`, `compute_order_item_line_total`, `sync_order_item_modifiers_total`, `sync_order_subtotal_from_items`, `log_order_status_change`, `prevent_rider_kyc_self_approval`, `increment_promo_usage`, `update_branch_rating_on_review`, `current_user_role`, `is_admin`, `is_merchant_member`, `is_assigned_rider_for_order`, `can_access_order`, `can_view_active_rider`, `handle_new_user` — triggers or authorization helpers.
- `nearby_branches` and `check_delivery_zone` — customer discovery and delivery-zone checks.
- `zatca_tlv_tag`, `build_zatca_phase1_tlv_base64`, and `refresh_order_zatca_qr` — ZATCA Phase 1 TLV generation and order QR refresh.
- `is_valid_order_transition`, `transition_order_status`, `place_order_from_cart`, `claim_delivery_offer`, and `complete_delivery_with_pod` — transactional order/delivery workflows.

The typed wrappers use the exact RPC argument names from the client and migrations:

```ts
import {
  nearbyBranches,
  checkDeliveryZone,
  placeOrderFromCart,
  transitionOrderStatus,
  claimDeliveryOffer,
  completeDeliveryWithPod,
} from '@banlis/api-client'
```

`transitionOrderStatus` sends `p_order_id`, `p_next_status`, and `p_reason`. The other workflow wrappers pass their typed `Checkout`, `Proof`, `NearbyArgs`, and `Coordinates` values through unchanged.

## `@banlis/api-client` exports

`src/index.ts` exports `createBanlisClient`, `BanlisClient`, generated database types, `nearbyBranches`, `checkDeliveryZone`, cart/order/rider reads, and re-exports `mobile.ts`, `portal.ts`, and the Stage 3 `edge.ts` module.

`src/mobile.ts` exports `placeOrderFromCart`, `transitionOrderStatus`, `claimDeliveryOffer`, `completeDeliveryWithPod`, `createCart`, `addCartItem`, `updateCartItem`, `removeCartItem`, `setCartModifier`, `removeCartModifier`, `merchants`, `menu`, `modifiers`, `watchOrder`, and `watchRiderLocation`.

`src/portal.ts` exports `NamedRow`, `Ticket`, `PortalRows`, `PortalData`, `Editable`, `portalTables`, `scopedBranches`, `settlement`, and `readPortal`. Portal reads deliberately use narrow projections and role checks.

`src/edge.ts` exports `PaymentWebhookResult`, `PaymentWebhookInvokeOptions`, launch-city and dispatch types, notification types, `EdgeFunctionError`, `isLaunchCitySlug`, `containsRawCardData`, `hasForbiddenNotificationVariables`, `invokeEdgeFunction`, `dispatchRider`, `sendNotification`, and `invokePaymentWebhook`.

## Stage 3 Edge Functions

All three functions use the shared CORS and service-client helpers. They accept JSON and return structured JSON errors; callers should handle `EdgeFunctionError`.

### `payment-webhook`

Accepts Moyasar and HyperPay webhook payloads. The wrapper can send `x-payment-provider`, `x-webhook-signature`, and `idempotency-key`. The function verifies `PAYMENT_WEBHOOK_SECRET`, rejects raw PAN/CVV fields, records payment state, and transitions the related order through `transition_order_status`. The result includes `ok`, `idempotent`, `order_id`, `payment_id`, provider, payment/order statuses, refunded SAR amount, and idempotency key.

### `dispatch-rider`

Actions are `match`, `expire_and_redispatch`, `reassign`, and `escalate`. Launch cities are `riyadh`, `jeddah`, and `dammam`; the typed client also declares zone codes `RUH-CENTRAL`, `RUH-MALQA`, `JED-CENTRAL`, `JED-SHATI`, `DMM-CENTRAL`, and `DMM-KHOBAR`. Matching considers active riders, location, load, zone, radius, offer TTL, and attempts. Results report outcome, rider/delivery IDs, distance, payout, expiry, attempt count, candidate count, and escalation/manual-dispatch state.

### `send-notification`

Channels are `push`, `sms`, and `whatsapp`; categories are `transactional` and `marketing`. Events cover order lifecycle, payment failure, rider offers, dispatch escalation, and support updates. Arabic is the default locale. Consent, deduplication, retry metadata, and audit persistence are handled by the function. OTP, raw PII, card, password, and token variables are rejected.

## Security boundaries

Use the public Supabase key only in client applications. `SUPABASE_SERVICE_ROLE_KEY` is server-only for Edge Functions/CI and must never be bundled into mobile or web public prefixes. Do not send raw card data, OTPs, or raw PII in webhook/notification payloads.

# Banlis Stage 3 Product Acceptance & Stage 4 Launch Checklist

**Document owner:** Product Management  
**Scope:** Saudi Arabia MVP — Riyadh, Jeddah, and Dammam/Khobar  
**Baseline reviewed:** `origin/feature/stage2b-web-apps` (`1ecb3f7`) plus the Stage 1 Stitch, Stage 3 Edge Functions, E2E contracts, and developer-docs branches.  
**Release rule:** every launch gate below requires evidence and named owner sign-off. This checklist does not authorize production deployment.

## 1. PM acceptance rulings

| Decision | Product ruling | Required implementation / evidence |
|---|---|---|
| Refund state | `refunded` is an audited order-resolution state after the order is `cancelled` or `delivered`. An active order requiring a refund must first be cancelled under the applicable policy. Payment refund/partial-refund status remains the financial source of truth and is not inferred from delivery state. | SQL `public.is_valid_order_transition` is authoritative for the MVP. Before `dev` merge, align `@banlis/shared` so admin `canTransition` permits `refunded` only from `cancelled`/`delivered`; add a regression test for every order state and for payment-status independence. |
| Partial refunds | A partial refund is a payment resolution and must not force the order status to `refunded` unless the business policy explicitly closes the order. | Persist gateway event, amount, actor, reason, and audit record; verify idempotency and reconciliation. |
| `arriving` vs `en_route` | Accepted domain split. `orders.status = arriving` means the customer-facing order milestone; `deliveries.status = en_route` means the rider's delivery movement. They may coexist. | Keep the contract test that permits delivery `en_route` while order is `picked_up` or `arriving`, and reject early order states. Show both labels correctly in each locale. |
| Rider payout | The payout formula in `dispatch-rider` is MVP policy and must be shared, deterministic, and testable. | Move/implement `computeRiderPayoutSar(deliveryFeeSar, tripDistanceMeters)` in `@banlis/shared`, use it from dispatch and reconciliation, round to 2 SAR decimals, and add parity tests against the Edge Function. |
| VAT and ZATCA | Prices and totals are SAR; VAT is configured server-side at 15% for the MVP. Phase 1 TLV QR metadata is required; Phase 2 compliance and final tax interpretation require Saudi tax/legal sign-off. | Validate order snapshots, invoice fields, QR decoding, rounding, seller tax data, timestamp, total, and VAT in UAT. Never place gateway or service-role secrets in client code or Git. |
| Payment methods | COD plus the selected card gateway (Moyasar or HyperPay) may launch only after commercial onboarding and webhook certification. The unselected gateway is not represented as live. | Record provider decision, merchant account, supported method matrix, signed webhook fixtures, duplicate/out-of-order event tests, refund tests, and reconciliation evidence. |

## 2. PRD-to-implementation gap and acceptance matrix

Status meanings: **Accept** requires executable evidence in the target environment; **Gap** means the product requirement is not yet proven by the reviewed branches; **Blocker** means it stops launch.

### 2.1 Platform and launch scope

| Requirement | Acceptance evidence | Current PM assessment / owner |
|---|---|---|
| Riyadh, Jeddah, Dammam/Khobar | Seeded cities and zones; one complete customer-to-delivery order per city; out-of-zone rejection; city-specific ETA/fees. | Data is seeded; live UAT is **Gap**. Operations + QA |
| Arabic RTL default | New customer, rider, merchant, and admin sessions default to Arabic; direction, truncation, numbers, maps, errors, and notifications are correct. | UI specs are RTL-first; runtime parity is **Gap**. UI + QA |
| English LTR parity | Repeat the same critical scenarios in English with equivalent actions, validation, totals, and status meanings. | Required; **Gap** until bilingual UAT evidence exists. UI + QA |
| SAR and 15% VAT | Server-side calculation, stored order snapshot, line-item display, rounding, refund amount, and reconciliation agree. | Schema/RPC support exists; live finance sign-off is **Gap**. Finance + Backend |
| ZATCA Phase 1 TLV QR | Decode five TLV fields and compare seller, TIN, UTC timestamp, total, and VAT to the invoice. | Contract test covers UTF-8/rounding; merchant tax data and live invoice UAT are **Gap**. Finance |
| COD | Customer selects COD; rider sees cash due; delivery records collection/shortage; payout and reconciliation show COD ledger. | Screens/contracts exist; operational cash-control rehearsal is **Gap**. Operations |
| Moyasar/HyperPay webhooks | Verify signature, normalize events, reject card data, handle idempotency and refunds, and reconcile captured amount. | Edge source supports both adapters; provider certification and secrets are **Blocker**. Payments + Backend |
| Four surfaces | A single order is observable and actionable with role-appropriate access in Customer, Rider, Merchant, and Admin surfaces. | App shells and domain tests exist; production-like end-to-end run is **Gap**. QA |

### 2.2 Stitch screen acceptance coverage (26 screens)

Each row requires visual comparison to the Stitch reference, working controls, loading/empty/error states, Arabic RTL and English LTR checks, and evidence from the corresponding role session.

| # | Stitch screen | Surface | Minimum acceptance scenario | Status |
|---:|---|---|---|---|
| 1 | Home (RTL) | Customer | Select city/location; show eligible merchants and service state. | Gap |
| 2 | Merchant Portal (RTL) | Merchant | Authenticate, see branch-scoped queue, and preserve role boundaries. | Gap |
| 3 | C-01 Onboarding (RTL) | Customer | Complete onboarding with Arabic default and language switch. | Gap |
| 4 | C-02 Phone OTP Login (RTL) | Customer | +966 OTP success, failure, retry, rate-limit, and session persistence. | Gap |
| 5 | C-03 Delivery Location Picker (RTL) | Customer | Pin/save address; validate service zone and refresh ETA/fees. | Gap |
| 6 | C-05 Search & Filters (RTL) | Customer | Search Arabic/English names and filter by category/availability. | Gap |
| 7 | C-06 Merchant Storefront & Menu (RTL) | Customer | Render bilingual catalog, price, availability, and sold-out state. | Gap |
| 8 | C-07 Item Detail & Modifiers (RTL) | Customer | Required modifiers, Arabic/English text, quantity, and price math. | Gap |
| 9 | C-08 Cart & Checkout (RTL) | Customer | Single-store guard; fees, discount, tip, VAT, payment/COD, total, and duplicate-submit protection. | Gap / Blocker if totals fail |
| 10 | C-09 Live Order Tracking (RTL) | Customer | Show order milestone, rider movement, ETA, support, and notifications. | Gap |
| 11 | C-10 Orders History & Reorder (RTL) | Customer | History, receipt, reorder availability, and refund/cancellation state. | Gap |
| 12 | C-11 Wallet & Vouchers (RTL) | Customer | Ledger, voucher rules, wallet payment/refund, and balance consistency. | Gap |
| 13 | C-12 Profile & Settings (RTL) | Customer | Language, addresses, notification preferences, and account controls. | Gap |
| 14 | R-01 Go Online & Demand Heatmap (Dark RTL) | Rider | KYC-approved rider toggles online and sees permitted city/zone demand. | Gap |
| 15 | R-02 Incoming Job Offer (Dark RTL) | Rider | Offer TTL, accept/decline, assignment ownership, and redispatch. | Gap |
| 16 | R-03 Navigation & Pickup Confirmation (Dark RTL) | Rider | Navigate, arrive, pick up, and transition delivery/order milestones correctly. | Gap |
| 17 | R-04 Delivery, POD & COD Collection Modal (Dark RTL) | Rider | OTP/photo/signature policy, COD amount, shortage handling, and completion guard. | Gap / Blocker if COD unsafe |
| 18 | R-05 Earnings Summary & COD Cash Ledger (Dark RTL) | Rider | Payout formula, cash ledger, reconciliation status, and bilingual amounts. | Gap / Blocker until payout parity |
| 19 | M-02 Accept / Prep-Time / Reject Order Modal (RTL) | Merchant | Accept with prep time, reject with reason, SLA countdown, and audit event. | Gap |
| 20 | M-03 Menu & Modifier Manager (RTL) | Merchant | Arabic/English catalog edits, availability, modifiers, and customer sync. | Gap |
| 21 | M-04 Store Hours, Busy Mode & Pause Toggle (RTL) | Merchant | Hours, busy increment, pause, and customer-facing availability/ETA. | Gap |
| 22 | A-01 Live Ops Map & City Pulse (RTL) | Admin | Filter city/zone, inspect orders/riders, and show live operational health. | Gap |
| 23 | A-02 Orders Monitor & Intervention Console (RTL) | Admin | Timeline, reassignment, cancellation/refund policy, reason, and audit. | Gap / Blocker if refund contract differs |
| 24 | A-03 Merchant Onboarding & Approval Queue (RTL) | Admin | Review KSA merchant records, tax fields, branch, and approval history. | Gap |
| 25 | A-04 Delivery Zones & Dynamic Fee Rules (RTL) | Admin | Configure zones/fees, preview customer impact, and audit changes. | Gap |
| 26 | A-05 Payouts & Financial Reconciliation (RTL) | Admin | Reconcile GMV, commission, fee, VAT, gateway, COD, refunds, and payable SAR. | Gap / Blocker until finance sign-off |

## 3. Stage 3 contract and product checks

- [ ] Run the integration contract suite against the reviewed migrations. Preserve coverage for the normal lifecycle, invalid/skipped transitions, terminal states, ZATCA TLV UTF-8, and webhook/payment amount rounding.
- [ ] Resolve the refund mismatch before `dev` merge: update `@banlis/shared` to match SQL's `cancelled|delivered -> refunded` rule, or obtain an approved product change that changes both contracts together. No branch may ship with the current contradictory role hint and SQL gate.
- [ ] Add shared payout helper and parity tests. A changed payout formula requires PM + Finance approval and a migration/reconciliation impact note.
- [ ] Verify `payment-webhook`, `dispatch-rider`, and `send-notification` use server-only credentials, validate input, redact sensitive data, and return safe structured errors.
- [ ] Verify webhook idempotency for duplicate, delayed, and out-of-order provider events; confirm refunds cannot exceed captured amount.
- [ ] Verify dispatch accepts only launch cities and valid zones, prevents double assignment, expires offers, and records escalation.
- [ ] Verify notification locale selection, consent, retry/dedupe behavior, and no OTP/card/address leakage in logs.

## 4. Stage 4 pre-launch UAT and operational readiness

### 4.1 Environment and data

- [ ] **Owner: Project Owner / DevOps** — Create/select the correct live Supabase project; record project reference privately; verify backups, PITR/retention, RLS, auth redirect URLs, and audit-log retention.
- [ ] **Owner: Database Engineer** — Apply migrations in order; run migration lint; verify RPC grants, indexes, triggers, seeded cities/zones, VAT configuration, ZATCA fields, and a read-only smoke query.
- [ ] **Owner: DevOps** — Configure environment names in the platform secret store only: Supabase URL/anon key, service-role key, gateway secrets, notification keys, maps server key, and CI deployment credentials. Never commit or paste values into tickets.
- [ ] **Owner: Operations** — Configure Riyadh, Jeddah, and Dammam/Khobar service zones, hours, fees, COD caps, cancellation/refund policies, escalation contacts, and test merchant/rider accounts.

### 4.2 Payments, tax, COD, and reconciliation

- [ ] **Owner: Payments + Finance** — Select Moyasar or HyperPay for launch; complete merchant onboarding, KYC/business verification, settlement account, callback allow-list, supported methods (including Mada/Apple Pay/STC Pay where applicable), and test credentials.
- [ ] **Owner: Backend** — Register and certify signed webhook fixtures for authorized, captured, failed, cancelled, partial refund, full refund, duplicate, invalid signature, wrong currency, and amount mismatch.
- [ ] **Owner: Finance / Saudi tax adviser** — Approve taxable basis, VAT display, seller/buyer tax fields, invoice numbering, Phase 1 QR payload, credit/debit note handling, and production legal wording.
- [ ] **Owner: Operations + Finance** — Rehearse COD: cash due, collection confirmation, shortage/overage, failed delivery, rider handover, payout, refund, and end-of-day reconciliation.
- [ ] **Owner: Finance** — Reconcile one order in each city from placement through settlement; totals must agree across customer receipt, payment, merchant payout, rider payout, VAT report, and admin export.

### 4.3 Notifications and maps

- [ ] **Owner: Operations** — Configure and test SMS sender/provider, push credentials, templates, Arabic/English content, consent, retry, and escalation alerts.
- [ ] **Owner: Mobile/Maps owner** — Configure Android/iOS maps keys with package restrictions and server maps key with API restrictions; test pin, geocoding, route, ETA, stale location, and permission denial in all cities.
- [ ] **Owner: QA** — Confirm logs contain no secrets, raw card data, OTPs, push tokens, or unnecessary PII; capture safe log evidence for each Edge Function.

### 4.4 Store and support readiness

- [ ] **Owner: Mobile release owner** — Complete App Store and Google Play developer/account compliance, privacy policy, terms, data-safety declarations, account deletion path, permissions disclosures, screenshots, Arabic/English metadata, signing, and release tracks.
- [ ] **Owner: Support lead** — Publish Arabic/English macros for payment failure, late order, cancellation, refund, COD discrepancy, missing item, and account/OTP issues; train escalation and refund authorization.
- [ ] **Owner: Operations** — Confirm merchant and rider onboarding/KYC playbooks, SLA dashboards, on-call coverage, incident bridge, rollback owner, and customer communication templates.

## 5. Required bilingual UAT scenarios

Execute each scenario in Arabic RTL and English LTR, in Riyadh, Jeddah, and Dammam/Khobar where applicable. Record build/commit, account role, city, expected result, actual result, screenshot/log evidence, defect ID, and sign-off.

1. New customer selects a service address, finds an eligible merchant, searches in both scripts, and sees correct availability.
2. Customer builds a cart with modifiers, discount, delivery fee, service fee if configured, tip, 15% VAT, and final SAR total.
3. Customer pays with the live-selected gateway; repeat with COD; prove no duplicate order after retry or refresh.
4. Merchant accepts, sets prep time, marks ready; rider accepts, navigates, picks up, travels `en_route`, and marks order `arriving`.
5. Rider completes delivery with configured proof; for COD, record exact collection and ledger movement; verify customer receipt and notifications.
6. Exercise payment failure, timeout, duplicate webhook, partial refund, full refund after cancellation/delivery, and reconciliation.
7. Admin searches the order, observes the full event timeline, reassigns/escalates safely, and confirms audit records and permissions.
8. Repeat critical flows under offline/poor-network, expired offer, denied location permission, unavailable merchant, invalid address, and notification failure conditions.

## 6. Launch decision and blockers

**Go** only when all critical scenarios pass in both languages, all three launch areas have an operational owner, the selected gateway is certified, VAT/ZATCA and COD are Finance-approved, the refund and payout contracts are aligned, and rollback/on-call coverage is tested.

Current launch blockers from this review:

1. The refund contract mismatch between `@banlis/shared` and SQL must be aligned before `dev` merge.
2. `computeRiderPayoutSar` parity in `@banlis/shared` and reconciliation tests is not yet evidenced.
3. Live Supabase, payment-provider onboarding/webhook certification, SMS/Push/Maps configuration, and store compliance require owner sign-off.
4. Production-like Arabic/English end-to-end UAT across all four surfaces and all three launch areas remains unexecuted.
5. Saudi tax/legal approval of the final VAT/ZATCA operating interpretation remains required for production.

**Final decision owner:** Project Owner, with Product, Engineering, QA, Operations, Finance, and Support sign-offs attached to the release record.

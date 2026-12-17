# Banlis (بانليس) — Product Requirements Document

**Document:** MVP Product Requirements & Specification  
**Product:** Banlis (بانليس), Saudi Arabia food and essentials delivery marketplace  
**Status:** Product specification / Stage 1 — no application code  
**Owner:** OTECH Product Management  
**Version:** 1.0  
**Date:** 2026-12-17  

## 1. Executive summary

Banlis is a bilingual Saudi delivery marketplace connecting customers with restaurants, baqalas/grocery stores, pharmacies, and other approved essentials merchants. It combines customer discovery and checkout, merchant order operations, courier dispatch and navigation, and a central operations console.

The MVP is designed for a controlled launch in Riyadh, Jeddah, and Dammam/Khobar. Its initial success criterion is reliable end-to-end fulfilment: a customer can discover a nearby store, place a compliant order in SAR, follow its status, receive it, and obtain support; merchants and riders can process the same order with clear state transitions and auditability.

Banlis uses HungerStation as a category benchmark, but differentiates through a focused, operationally disciplined launch, strong Arabic RTL parity, transparent fee/VAT presentation, merchant tooling, and a common platform for restaurants, groceries, pharmacies, and essentials.

## 2. Product vision and objectives

### Vision

Make everyday delivery in Saudi Arabia simple, trustworthy, and locally fluent: the right store, the right price, and a reliably tracked delivery in a few taps.

### Business objectives

1. Launch a compliant marketplace in three priority urban markets.
2. Establish repeatable merchant onboarding, menu/catalog management, dispatch, delivery, support, refund, and reconciliation operations.
3. Reach dependable order completion and transparent customer communication before expanding category or geographic breadth.
4. Build a foundation that supports multi-store discovery while keeping checkout and fulfilment operationally predictable.

### Product principles

- Arabic is a first-class experience, not a translated afterthought; every customer-facing MVP flow has Arabic RTL and English LTR parity.
- Trust is visible: show delivery estimates, fee/VAT breakdowns, merchant status, order state, and support paths.
- One order has one source of truth and an auditable state history.
- Design for Saudi realities: +966 phone authentication, local addresses and map pins, SAR, local payment methods, COD, and local operating hours.
- Operations can recover: every exception has a clear owner, reason code, and next action.

## 3. Scope and target surfaces

### 3.1 Customer Mobile App

**Platforms:** iOS and Android; React Native / Expo is the target implementation direction.  
**Primary users:** customers ordering food, groceries, pharmacy products, and household essentials.

Core responsibilities: location and address, discovery, store/menu browsing, cart, checkout, payment, order tracking, support, rating, wallet and promotions.

### 3.2 Merchant / Restaurant Order and Menu Portal

**Platforms:** responsive web and tablet-friendly interface.  
**Primary users:** merchant owner, branch manager, kitchen/store operator, cashier/order operator.

Core responsibilities: onboarding data, store hours and availability, catalog/menu and modifiers, incoming orders, acceptance/rejection, preparation states, item substitutions where enabled, branch reporting, and issue handling.

### 3.3 Rider / Courier Mobile App

**Platforms:** iOS and Android.  
**Primary users:** Banlis-employed or contracted couriers.

Core responsibilities: availability, dispatch offers, pickup and delivery navigation, customer/store contact through masked channels, proof of pickup/delivery, cash collection, earnings, and incident reporting.

### 3.4 Super Admin and Operations Dashboard

**Platform:** secure web application.  
**Primary users:** operations, customer support, finance, risk, catalog administrators, city managers, and authorized administrators.

Core responsibilities: users and roles, merchant/rider approval, zones and fees, dispatch oversight, order intervention, refunds and disputes, promotions, wallet controls, content, analytics, audit logs, and configuration by city/zone.

## 4. Personas and primary journeys

| Persona | Need | Primary journey | MVP success signal |
|---|---|---|---|
| Customer | Convenient, predictable delivery | Browse → select store → customize → pay/COD → track → receive → rate | Completed order with low support friction |
| Merchant operator | Control over availability and incoming work | Open branch → manage menu → accept order → prepare → hand off | Fast acceptance and low merchant cancellation |
| Rider | Clear assignments and route information | Go online → accept job → pickup → navigate → proof of delivery | On-time, correctly completed delivery |
| Support agent | Resolve exceptions quickly | Search order → see timeline/payment → contact parties → refund/escalate | Resolution within SLA with audit trail |
| Operations manager | Protect marketplace reliability | Monitor city/zone → intervene in exceptions → review KPIs | Healthy completion, ETA, and supply coverage |

## 5. Saudi Arabia localization, compliance, and configuration

### 5.1 Language, direction, and content

- Arabic (RTL) is the default launch locale; English (LTR) is available from onboarding and settings.
- Localized strings must cover navigation, validation, empty/error states, notifications, payment labels, support, receipts, and legal/privacy text.
- Direction changes at screen/layout level; numbers, phone numbers, dates, currency, and map labels must remain legible in both directions.
- Merchant-entered names/descriptions support Arabic and English fields, with an admin fallback when one language is missing.

### 5.2 Currency, tax, and invoices

- Currency is Saudi Riyal: SAR / ر.س.
- Show item subtotal, discounts, delivery fee, service fee if configured, tip, VAT, and total as separate line items before confirmation.
- Apply 15% Saudi VAT according to the configured taxable basis; do not hard-code tax behavior in the client. Store tax rate and tax treatment on the order snapshot.
- Order, refund, merchant, and finance records preserve immutable monetary amounts in minor units plus display currency.
- Prepare for ZATCA Phase 1 e-invoicing and Phase 2 integration: invoice numbering, seller/buyer tax fields where applicable, timestamps, tax totals, QR/e-invoice payload readiness, credit/debit note linkage, and audit retention. Final tax and e-invoicing interpretation must be validated by Saudi tax/legal advisers before production launch.

### 5.3 Authentication, profile, and addresses

- Saudi phone OTP is the primary account authentication method; format and validate +966 numbers.
- Guest users can browse stores and menus, but must authenticate before placing an order.
- Users can save multiple Saudi delivery addresses with label, recipient, phone, building/street/district/city fields, delivery instructions, and GPS pin.
- Address capture supports map pin drop and reverse geocoding, with manual correction and service-zone validation.
- Never expose OTPs or credentials in logs, support views, or analytics.

### 5.4 Payments and stored value

Supported MVP methods:

- Mada.
- Visa and Mastercard.
- Apple Pay where device and gateway eligibility permit.
- STC Pay where enabled by the selected gateway.
- Cash on Delivery (COD), subject to merchant/category/zone/risk configuration.
- Banlis Wallet balance and promo codes.

Payment processing uses a gateway adapter boundary, with the initial integration selected from Moyasar or HyperPay after commercial and technical validation. The application must not store raw card data. Payment intent, authorization, capture, failure, timeout, refund, and reconciliation statuses are idempotent and auditable.

Wallet requirements: balance ledger, credit/debit reason, expiry policy if used, refund destination rules, promotional restrictions, and admin-adjustment audit trail. COD requires order-level cash due, collection confirmation, change/shortage handling, and rider reconciliation.

### 5.5 Cities, zones, and delivery coverage

Launch configuration:

- Riyadh.
- Jeddah.
- Dammam / Khobar.

Operations can define service zones, store/rider coverage, minimum order, delivery fee, ETA bands, surge/peak rules, COD availability, and opening hours by city and zone. Users outside an active zone can browse, but checkout must explain that delivery is unavailable.

### 5.6 Privacy and data protection

- Apply Saudi PDPL principles: purpose limitation, data minimization, transparency, access/correction/deletion workflows where applicable, retention controls, and security safeguards.
- Document data classifications for identity/contact, location, payment tokens, order history, support content, and operational telemetry.
- Keep Saudi data residency and cross-border processing requirements as a launch gate decision with legal counsel and hosting/payment providers.
- Obtain consent where required for marketing, precise location, push notifications, and optional WhatsApp/SMS communications; transactional messages remain separately controlled.
- Provide privacy policy, terms, consent records, data export/deletion request workflow, vendor/subprocessor register, breach response process, and role-based access.
- Do not place secrets, provider keys, or raw payment credentials in this PRD or source repositories.

## 6. MVP functional requirements

### 6.1 Customer discovery

- Home supports location selection, search, cuisine/category filters, promotional banners, recently used stores, and curated collections.
- Store cards show name, category, rating, delivery ETA range, delivery fee, minimum order where applicable, open/closed status, and distance or service coverage indicator.
- Filters include cuisine/category, open now, rating, ETA, delivery fee, price range, halal/approved attributes where configured, and grocery/pharmacy/essentials category.
- Search covers stores, cuisines, and menu items; results respect location, availability, language, and zone.
- Store operating hours and temporary closure status are visible.

### 6.2 Storefront and menu/catalog

- Store profile includes cover/logo, rating, address/zone, hours, ETA, fee, terms, and categories.
- Menu/catalog supports categories, item name/description/image, price, tax configuration, availability, sold-out state, and Arabic/English content.
- Item modifiers support optional and required groups, minimum/maximum selections, quantity, price deltas, and modifier availability.
- Customer can add item notes subject to merchant configuration; unsafe or unsupported content is not promised to merchants.
- Merchant can pause a whole store, category, or item and set expected preparation time.

### 6.3 Cart and checkout

- Cart is single-store for MVP. Adding another store triggers a clear cart replacement guard.
- Customer selects saved address or adds a new address, delivery instructions, ASAP or scheduled delivery where the store/zone supports it, and optional tip.
- Checkout validates store open state, item availability, delivery zone, minimum order, fees, promo eligibility, payment method, and address before order placement.
- Checkout presents item subtotal, modifier totals, discount, delivery fee, service fee if configured, tip, VAT, wallet credit, and final total.
- Promo codes show eligibility and exact discount or failure reason; no silent changes.
- Payment retry does not create duplicate orders; client retries use an idempotency key.
- Confirmation shows order number, merchant, expected delivery window, payment method, amount, and next status.

### 6.4 Order lifecycle and state machine

Canonical order states:

```text
pending_payment
  → placed
  → accepted
  → preparing
  → ready_for_pickup
  → picked_up
  → arriving
  → delivered
```

Terminal or exception transitions:

```text
pending_payment → cancelled / payment_failed
placed → cancelled / rejected
accepted → cancelled (policy-controlled)
preparing → cancelled (operations/merchant policy)
any non-terminal state → refunded or partial_refund through an audited resolution flow
```

Rules:

- Every transition records actor, timestamp, source surface, reason code, and optional note.
- Invalid transitions are rejected server-side and shown as a recoverable error.
- Customer-facing labels are localized; internal state names remain stable for reporting.
- Merchant acceptance timeout and rider assignment timeout create operational alerts and follow configured escalation.
- Refunds may be full or partial; refund status is separate from delivery state and linked to payment transaction.

### 6.5 Dispatch, map tracking, and notifications

- Operations can assign or reassign a rider; automated dispatch is preferred but manual intervention is required for MVP recovery.
- Rider and customer see an appropriate live map view, route/ETA when location is available, and last-updated timestamp.
- Customer sees order timeline, merchant preparation status, rider assignment when available, contact options, and delivery instructions.
- Push notifications cover placement, acceptance, preparation, pickup, arriving, delivery, cancellation, refund, and support updates.
- SMS and/or WhatsApp transactional notifications are configurable by event, consent, delivery status, and provider availability.
- Notification delivery is retryable, deduplicated, localized, and recorded without exposing private data unnecessarily.

### 6.6 Support, disputes, ratings, and reviews

- Customer can open support from an order and select a reason: late delivery, missing item, wrong item, damaged item, payment issue, merchant issue, rider issue, or other.
- Support sees complete order timeline, line items, payment/refund state, parties, relevant communications, and prior cases.
- Case workflow: new → assigned → investigating → awaiting customer/merchant → resolved/closed, with escalation and SLA.
- Support can issue policy-controlled full/partial refunds, credits, wallet adjustments, or merchant/rider escalation; every adjustment requires reason and audit record.
- Customer can rate order, merchant, and delivery after completion; one rating per order with edit window if configured.
- Reviews support Arabic/English text, moderation state, report/hidden controls, and merchant response where enabled.

## 7. Surface-specific requirements and user stories

### 7.1 Customer Mobile App

**CUST-01 — Browse by location**  
As a customer, I want to select a saved address or map pin so I only see stores that can deliver to me.  
**Acceptance criteria:** Given a valid service address, available stores are filtered to its zone; an outside-zone address explains unavailability; changing address refreshes ETA, fees, and availability; Arabic and English layouts are equivalent.

**CUST-02 — Discover a store**  
As a customer, I want search and filters so I can find a suitable restaurant, grocery, pharmacy, or essentials store.  
**Acceptance criteria:** Search returns relevant store/menu results; open-now, category, ETA, rating, and fee filters work together; cards show the required decision information; empty results provide a clear recovery action.

**CUST-03 — Customize an item**  
As a customer, I want to choose required and optional modifiers before adding an item.  
**Acceptance criteria:** Required selections block add-to-cart with localized validation; quantity and price update correctly; notes are retained; item availability is revalidated before checkout.

**CUST-04 — Place a compliant order**  
As a customer, I want a transparent checkout in SAR so I understand exactly what I will pay.  
**Acceptance criteria:** Single-store guard works; address, schedule, tip, promo, wallet, payment, subtotal, VAT, fees, and total are visible; successful placement shows an order number; payment retry cannot duplicate the order.

**CUST-05 — Track and resolve an order**  
As a customer, I want status, ETA, map tracking, notifications, and support from one order view.  
**Acceptance criteria:** Timeline reflects canonical states; map has last-updated indication; notification deep-links to the order; support case can be created with a reason and receives a case reference.

### 7.2 Merchant / Restaurant Portal

**MER-01 — Manage branch availability**  
As a merchant operator, I want to set hours and pause a branch or item so customers cannot order unavailable products.  
**Acceptance criteria:** Changes apply to discovery and checkout; scheduled opening/closing is supported; pause requires optional reason and is auditable.

**MER-02 — Manage catalog**  
As a merchant operator, I want Arabic/English menu items, categories, modifiers, prices, and availability.  
**Acceptance criteria:** Required modifier rules validate; item/category availability is visible; price changes do not rewrite historical orders; unauthorized roles cannot edit catalog.

**MER-03 — Process an order**  
As a merchant operator, I want to accept, reject, and progress orders so the customer and rider have accurate status.  
**Acceptance criteria:** New order alert is visible; accept/reject requires a valid action and rejection reason; accepted orders progress to preparing and ready_for_pickup; timeout is surfaced to operations.

**MER-04 — Handle exceptions**  
As a merchant operator, I want to flag an unavailable item or delay before handoff.  
**Acceptance criteria:** Merchant can use configured substitution/partial-cancel flow where enabled; customer impact and refund calculation are shown; all changes are timestamped and visible to support.

### 7.3 Rider / Courier App

**RIDER-01 — Go online and receive work**  
As a rider, I want to set availability and receive nearby dispatch offers.  
**Acceptance criteria:** Online status is explicit; offer shows pickup, delivery zone, estimated distance/time, and cash due if COD; acceptance/expiry is recorded; dispatch does not expose unnecessary customer data.

**RIDER-02 — Complete pickup**  
As a rider, I want clear pickup instructions and a confirmation step.  
**Acceptance criteria:** Rider sees merchant location and order summary; pickup cannot be marked complete before assignment; merchant handoff/proof is recorded; exceptions can be reported.

**RIDER-03 — Complete delivery**  
As a rider, I want navigation, customer contact, cash instructions, and proof of delivery.  
**Acceptance criteria:** Rider can update picked_up and arriving; delivery requires configured proof (OTP, photo, signature, or confirmation); COD collection is recorded; failed delivery requires a reason and next action.

**RIDER-04 — Reconcile earnings and cash**  
As a rider, I want to see completed jobs, earnings, tips, and COD due/settled amounts.  
**Acceptance criteria:** Totals match completed order records; COD reconciliation cannot be silently edited; disputed entries show status and support path.

### 7.4 Super Admin and Operations Dashboard

**OPS-01 — Monitor the network**  
As an operations user, I want a city/zone view of active orders, late orders, merchant issues, and rider supply.  
**Acceptance criteria:** Filters by city, zone, state, merchant, and time work; stale/late orders are highlighted; dashboard links to the order timeline; access is role-controlled.

**OPS-02 — Intervene safely**  
As an authorized operator, I want to reassign, cancel, refund, or escalate an order with a reason.  
**Acceptance criteria:** Allowed actions depend on current state and role; confirmation explains customer/merchant impact; reason and actor are recorded; payment/refund status is not falsely marked complete.

**OPS-03 — Configure marketplace rules**  
As an admin, I want to configure cities, zones, fees, VAT settings, operating hours, COD policy, and promotions.  
**Acceptance criteria:** Changes are versioned/audited; effective time is clear; invalid configurations are blocked; existing orders retain their original snapshots.

**OPS-04 — Manage trust and access**  
As an admin, I want role-based access, merchant/rider approvals, support permissions, and audit logs.  
**Acceptance criteria:** Least-privilege roles are enforced; sensitive actions require appropriate permission; audit records are searchable and exportable for authorized users; deactivated accounts cannot operate.

## 8. Roles and permissions (MVP)

Minimum roles: customer, merchant owner, merchant operator, rider, support agent, operations agent, finance operator, catalog/content admin, city manager, and super admin.

Permission groups include view orders, change order state, refund/credit, manage catalog, manage zones/fees, manage promotions, view payment details, manage users, manage roles, and export reports. Financial actions and role changes require elevated roles and immutable audit records.

## 9. MVP versus Phase 2+

### MVP / Phase 1 launch

- Customer iOS/Android app with bilingual discovery, storefront, modifiers, single-store cart, checkout, payment/COD, order timeline, notifications, support, ratings.
- Merchant web/tablet portal for branch, catalog, orders, acceptance, preparation, availability, and basic reporting.
- Rider iOS/Android app for online status, dispatch offer, pickup, navigation handoff, delivery proof, COD, earnings.
- Admin/operations web dashboard for merchants/riders/users, cities/zones, fees, order intervention, refunds/disputes, promotions, audit, and core KPIs.
- Riyadh, Jeddah, Dammam/Khobar launch zones.
- Arabic RTL and English LTR; SAR; 15% VAT configuration; ZATCA readiness fields; +966 OTP; saved addresses and map pin.
- Mada, Visa/Mastercard, Apple Pay eligibility, STC Pay eligibility, COD, wallet/promo foundation through a gateway adapter.
- Push notifications plus configured transactional SMS/WhatsApp provider integration.

### Phase 2+

- Multi-store/scheduled basket or consolidated checkout where operations support it.
- Loyalty, subscriptions, memberships, referral programs, and advanced wallet rules.
- Personalization, reorder, favorites, meal bundles, richer recommendations, and merchant-funded campaigns.
- Automated dispatch optimization, batching, stacked orders, dynamic routing, and courier heat maps.
- Pharmacy-specific prescription/regulated-item workflows subject to approvals.
- Advanced grocery substitutions, weighted items, inventory sync, and barcode/scan workflows.
- Corporate accounts, invoices, scheduled recurring orders, and B2B delivery.
- More cities, dark stores, own fleet, white-label merchant pages, and partner APIs.
- Advanced fraud/risk scoring, experimentation platform, BI warehouse, and predictive ETA.

## 10. Non-functional requirements

### Performance and reliability

- P95 API response for ordinary read operations: ≤500 ms under expected launch load; checkout validation and order placement: ≤1.5 seconds excluding external payment response.
- Customer home/store results should render useful content within 3 seconds on a representative 4G device after API response.
- Order placement, payment callbacks, state transitions, refunds, and notifications are idempotent.
- Target monthly service availability: 99.5% for customer ordering and operations APIs, excluding planned maintenance.
- No silent data loss; order state and financial ledger changes are durable before success is shown.

### Mobile resilience

- Customer can view the latest cached order timeline during temporary connectivity loss and sees a clear stale indicator.
- Rider can retain assignment and capture essential pickup/delivery events offline, then sync safely with conflict handling.
- Failed requests expose retry and do not duplicate payment/order actions.

### Security and privacy

- TLS in transit and encryption at rest for sensitive data; secrets managed outside source code.
- Role-based access, session/device controls, rate limiting, OTP abuse controls, audit logs, and secure support redaction.
- Do not store raw payment card data; use gateway tokens and provider-compliant hosted/SDK flows.
- Security testing includes API authorization, IDOR, injection, rate limits, mobile storage, map/location privacy, and webhook signature validation.

### Accessibility and quality

- Arabic/English visual and functional parity; no critical flow depends on color alone.
- Touch targets and contrast meet the chosen mobile/web accessibility standard; screen-reader labels exist for key controls.
- Automated tests cover pricing/tax, order state transitions, permission rules, payment idempotency, and localization; manual device testing covers iOS and Android launch versions.

### Observability and operations

- Correlation ID connects customer, merchant, rider, payment, notification, and support records for one order.
- Metrics and alerts cover placement failure, payment failure, acceptance timeout, late orders, notification failure, map freshness, refund backlog, and COD variance.
- Admin actions are auditable; configuration changes show before/after values and effective time.

## 11. Data and reporting requirements

Core entities: User, Address, City, Zone, Merchant, Branch, CatalogCategory, CatalogItem, ModifierGroup, ModifierOption, Cart, Order, OrderLine, PaymentIntent, PaymentTransaction, Invoice, Refund, Promotion, WalletLedgerEntry, Rider, DeliveryAssignment, LocationPing, Notification, SupportCase, Rating, Review, and AuditEvent.

Order records must snapshot customer address, merchant details, item names/prices/modifiers, tax basis/rate, fees, discounts, tip, payment method, promised ETA, and delivery policy at placement. Later catalog or configuration changes must not rewrite historical order facts.

Required launch reporting:

- Orders by city, zone, merchant, category, payment method, and state.
- Gross order value, discounts, delivery/service fees, VAT, refunds, wallet usage, COD collected, and net marketplace revenue definitions.
- Conversion funnel: browse → store view → item added → checkout → payment attempt → placed → delivered.
- Operational timing: acceptance, preparation, dispatch, pickup, delivery, and total elapsed time.
- Cancellation/refund reasons, support volume/SLA, ratings, merchant availability, rider utilization, and notification delivery.

## 12. KPIs and launch gates

### North-star and business KPIs

- Completed delivered orders per active customer.
- 30-day repeat purchase rate.
- Gross order value and contribution margin per completed order.
- Active customers, active merchants/branches, and active riders by city.

### Reliability and experience KPIs

- Order completion rate and payment success rate.
- Merchant acceptance rate and median acceptance time.
- On-time delivery rate against promised ETA.
- Median delivery time and P95 delivery time.
- Merchant cancellation, customer cancellation, rider reassignment, and refund rates.
- Support contact rate per order, first response/resolution SLA, and CSAT.
- Rating average and low-rating reason distribution.

### Launch gates

- All four surfaces complete a production-like end-to-end test in Arabic and English.
- No open Sev-1 defects; no unresolved duplicate-charge or duplicate-order defect.
- Payment, refund, VAT, invoice, COD, and reconciliation scenarios pass finance acceptance.
- State machine rejects invalid transitions and preserves an auditable timeline.
- PDPL/privacy, terms, consent, tax/e-invoicing, merchant/rider agreements, and payment-provider reviews are approved by the responsible legal/compliance owners.
- Support runbook, escalation rota, city/zone configuration, merchant onboarding checklist, rider safety/process checklist, and incident plan are ready.

## 13. Risks, assumptions, and decisions needed

### Risks

- Payment-provider, Apple Pay, STC Pay, SMS/WhatsApp, map, and geocoding capabilities may vary by contract and country eligibility.
- Saudi tax/e-invoicing and PDPL obligations require specialist validation; this document is a product requirement, not legal advice.
- Cold-start supply and rider coverage can make advertised ETA unreliable unless zones and operating hours are tightly controlled.
- COD creates fraud, failed-delivery, and reconciliation exposure.
- Pharmacy and regulated products may require additional licensing and workflows.

### Assumptions for MVP planning

- Banlis launches with approved merchants and a controlled fleet/partner-rider pool in the three named metro areas.
- A single payment gateway adapter is selected before implementation, with a second adapter considered for resilience later.
- Initial dispatch can use rules/manual operations with automation added after real order data is available.
- Legal/compliance owners approve exact tax, invoice, privacy, retention, and regulated-category behavior before launch.

### Product decisions required before build sign-off

1. Initial gateway: Moyasar or HyperPay, commercial owner, and supported method matrix.
2. Hosting/data residency architecture and approved subprocessors.
3. Exact delivery-fee, service-fee, tip, cancellation, refund, and COD policies.
4. Merchant onboarding and commission/settlement model.
5. Rider employment/contract model, insurance, safety rules, and proof-of-delivery method.
6. Launch-zone polygons, operating hours, minimum order values, and target service levels.
7. Whether pharmacy products are included in the first operational launch or enabled only after regulatory review.

## 14. Definition of MVP complete

The Banlis MVP is complete when a test customer in each launch city can use Arabic and English to browse an eligible merchant, customize a product, place a SAR order using each enabled payment/COD path, see correct 15% VAT and fees, receive state/notification updates, track a rider, and complete or receive a policy-compliant cancellation/refund; and when merchant, rider, support, finance, and operations users can observe and act on the same order with role-appropriate access and an auditable history.

No external publishing, social posting, production deployment, credential inclusion, or application implementation is authorized by this document. This PRD defines what to build and why; engineering architecture and deployment approval remain separate project-owner decisions.

# Banlis (بانليس) — Database Architecture & Core Schema Specification

> **Project:** Banlis (بانليس) — Food & Essentials Delivery Platform (Kingdom of Saudi Arabia)  
> **Document:** Stage 1 Database Architecture (`OTECH SOP v1.0`)  
> **Migration:** [`0001_banlis_core_schema.sql`](../supabase/migrations/0001_banlis_core_schema.sql)  
> **Target Engine:** Supabase (PostgreSQL 15+ · PostGIS · pgcrypto · pg_trgm · Auth · Realtime)  
> **Localization & Compliance:** Arabic (`ar`, default) / English (`en`) · `SAR` (`numeric(10,2)`) · `15%` KSA VAT · `Asia/Riyadh` · ZATCA Simplified Tax Invoice Metadata

---

## 1. System Overview (نظرة عامة على البنية)

Banlis is a multi-sided delivery marketplace connecting **Customers (العملاء)**, **Merchants & Branches (المتاجر والفروع)**, **Riders (مناديب التوصيل)**, and **Platform Admins (إدارة المنصة)** across Saudi Arabia (initially seeded for **Riyadh / الرياض**, **Jeddah / جدة**, and **Dammam / الدمام**).

### Core Architectural Decisions
- **Geography over Geometry:** All spatial columns use `extensions.geography(Point|Polygon, 4326)` so distance calculations (`ST_Distance`, `ST_DWithin`) operate directly in **meters** on WGS84 without manual projection math.
- **Bilingual First (ثنائية اللغة):** User-facing entities (cities, zones, merchants, branches, categories, items, modifiers, promos, wallet ledger descriptions) store explicit `*_ar` and `*_en` columns, plus `pg_trgm` GIN indexes on `menu_items(name_ar)` and `menu_items(name_en)` for fast Arabic/English search.
- **Deterministic Financial Math:** Monetary columns use `numeric(10,2)` in **SAR** (never floats). A `BEFORE INSERT OR UPDATE` trigger on `orders` enforces **15% Saudi VAT** (`vat_rate = 0.1500`), net total, and platform commission calculations server-side.
- **Zero-Recursion RLS:** All **28 tables** in `public` enable Row-Level Security. Cross-table checks (e.g. `orders` ↔ `deliveries`) use `SECURITY DEFINER` helper functions (`is_assigned_rider_for_order`, `can_access_order`, `can_view_active_rider`) to eliminate PostgreSQL policy recursion.
- **Realtime Ready:** `orders`, `order_status_events`, `deliveries`, and `rider_locations` are registered in `supabase_realtime` for live customer/merchant/rider updates.

---

## 2. Entity-Relationship Overview (مخطط العلاقات)

```mermaid
erDiagram
    profiles ||--o{ user_addresses : "has addresses"
    profiles ||--o| wallets : "owns wallet"
    profiles ||--o| rider_profiles : "onboards as rider"
    profiles ||--o{ merchants : "owns"
    cities ||--o{ delivery_zones : "contains"
    cities ||--o{ merchant_branches : "hosts"
    merchants ||--o{ merchant_branches : "operates"
    merchants ||--o{ merchant_members : "authorizes staff"
    merchant_branches ||--o{ menu_categories : "organizes"
    menu_categories ||--o{ menu_items : "contains"
    menu_items }o--o{ modifier_groups : "customizes via"
    modifier_groups ||--o{ modifier_options : "offers"
    profiles ||--o{ carts : "builds"
    carts ||--o{ cart_items : "contains"
    profiles ||--o{ orders : "places"
    merchant_branches ||--o{ orders : "fulfills"
    orders ||--o{ order_items : "includes"
    order_items ||--o{ order_item_modifiers : "selected options"
    orders ||--o{ order_status_events : "audits"
    orders ||--o{ deliveries : "dispatched via"
    rider_profiles ||--o| rider_locations : "streams GPS"
    rider_profiles ||--o{ deliveries : "delivers"
    orders ||--o{ payments : "paid by"
    wallets ||--o{ wallet_transactions : "records"
    promo_codes ||--o{ promo_redemptions : "redeemed in"
    orders ||--o| reviews : "rated by"
```

---

## 3. Domain & Schema Reference (تفاصيل الجداول والحقول)

### 3.1 Users & Roles (`profiles`)
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.profiles` | Application user profile linked 1:1 with `auth.users` / ملف المستخدم المرتبط بالمصادقة | `id` (PK/FK `auth.users`), `role` (`customer`, `merchant_owner`, `merchant_staff`, `rider`, `admin`), `full_name_ar`, `full_name_en`, `phone_e164` (`^\+966[15][0-9]{8}$`), `preferred_language` (`ar` default / `en`), `is_active` |

- **Security Triggers:**
  - `on_auth_user_created` → `handle_new_user()` automatically provisions `public.profiles` and a `SAR` `public.wallets` row on signup.
  - `trg_profiles_guard_escalation` → `prevent_profile_privilege_escalation()` blocks non-admins from self-modifying `role` or `is_active`.

---

### 3.2 Saudi Addresses & Delivery Zones (`cities`, `delivery_zones`, `user_addresses`)
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.cities` | Supported KSA cities / المدن السعودية المدعومة | `slug` (`riyadh`, `jeddah`, `dammam` seeded), `name_ar`, `name_en`, `region_ar`, `region_en`, `center_location` (`geography(Point, 4326)`), `default_vat_rate` (`0.1500`), `currency_code` (`SAR`), `timezone` (`Asia/Riyadh`) |
| `public.delivery_zones` | Geo-fenced delivery polygons / نطاقات التوصيل الجغرافية | `city_id`, `code` (`RUH-CENTRAL`, `JED-CENTRAL`, `DMM-CENTRAL` seeded), `boundary` (`geography(Polygon, 4326)`), `base_delivery_fee_sar`, `per_km_fee_sar`, `surge_multiplier` (`>= 1.00`) |
| `public.user_addresses` | Customer addresses + Saudi National Address / عناوين العملاء والعنوان الوطني | `user_id`, `city_id`, `label`, `location` (`geography(Point, 4326)`), `short_address` (`^[A-Z]{4}[0-9]{4}$`), `building_number`, `street_name_ar/en`, `district_ar/en`, `postal_code` (`^[0-9]{5}$`), `additional_number`, `unit_number`, `floor_number`, `is_default` (partial unique index: 1 default per user) |

---

### 3.3 Merchants, Branches & Menus
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.merchants` | Partner brands & stores / العلامات التجارية والمتاجر | `owner_id`, `slug`, `name_ar/en`, `merchant_type` (`restaurant`, `grocery`, `pharmacy`, `bakery`, `coffee`, `sweets`, `essentials`), `cr_number` (10 digits), `vat_registration_number` (`^3[0-9]{13}3$` — 15-digit ZATCA TIN), `default_commission_pct` |
| `public.merchant_branches` | Physical branches / الفروع الفعلية | `merchant_id`, `city_id`, `delivery_zone_id`, `location` (`Point, 4326`), `national_short_address`, `delivery_radius_meters` (`1..50000`), `opening_hours` (`jsonb`), `avg_prep_time_minutes`, `min_order_sar`, `base_delivery_fee_sar`, `free_delivery_threshold_sar`, `delivery_fee_rules` (`jsonb`), `commission_pct`, `rating_avg`, `rating_count` |
| `public.merchant_members` | Owner/staff branch authorization / صلاحيات ملاك وموظفي الفروع | `merchant_id`, `branch_id` (nullable = all branches), `user_id`, `member_role` (`owner`, `manager`, `staff`) |
| `public.menu_categories` | Branch menu sections / أقسام القائمة | `branch_id`, `name_ar`, `name_en`, `sort_order`, `is_active` |
| `public.menu_items` | Bilingual catalog items / أصناف القائمة | `branch_id`, `category_id`, `name_ar`, `name_en`, `price_sar`, `compare_at_price_sar`, `calories` (SFDA compliance), `allergens` (`text[]`), `is_taxable`, `is_available` |
| `public.modifier_groups` | Add-on/variant groups / مجموعات الإضافات | `branch_id`, `name_ar`, `name_en`, `selection_type` (`single`, `multiple`), `min_selections`, `max_selections` (enforces `max >= min` and `single => max = 1`) |
| `public.menu_item_modifier_groups` | M:N link between items and modifier groups / ربط الأصناف بمجموعات الإضافات | `(menu_item_id, modifier_group_id)` PK, `sort_order` |
| `public.modifier_options` | Individual choices / الخيارات الفردية | `modifier_group_id`, `name_ar`, `name_en`, `price_delta_sar`, `calories`, `is_default`, `is_available` |

---

### 3.4 Carts, Orders, 15% Saudi VAT & ZATCA Metadata
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.carts` / `cart_items` / `cart_item_modifiers` | Persistent per-branch customer cart / سلة التسوق المؤقتة | Unique `(customer_id, branch_id)` so multi-device carts stay synced before checkout |
| `public.orders` | Core order record / سجل الطلب الرئيسي | `order_number` (`BNL-YYYYMMDD-XXXXXX`), `status` (`order_status`), `delivery_address_snapshot` (`jsonb`), `delivery_location` (`Point, 4326`), SAR monetary columns, 15% VAT columns, and ZATCA metadata |
| `public.order_items` | Frozen item snapshot / أصناف الطلب | `item_name_ar/en`, `unit_price_sar`, `modifiers_unit_sar`, `quantity`, `line_total_sar` |
| `public.order_item_modifiers` | Frozen modifier snapshot / إضافات الصنف بالطلب | `group_name_ar/en`, `option_name_ar/en`, `price_delta_sar`, `quantity` |
| `public.order_status_events` | Immutable status audit log / سجل تغيرات حالة الطلب | `order_id`, `from_status`, `to_status`, `actor_id`, `actor_role`, `notes`, `metadata` |

#### Order Status State Machine (`public.order_status`)
```
pending_payment ─▶ placed ─▶ accepted ─▶ preparing ─▶ ready_for_pickup ─▶ picked_up ─▶ arriving ─▶ delivered
        │            │          │                                                                     │
        └────────────┴──────────┴──────────────────────────▶ cancelled                                ▼
                                                                                                  refunded
```

#### 15% KSA VAT & ZATCA Calculation Formula (`compute_order_totals_and_vat`)
The trigger `trg_orders_compute_vat` (coupled with `trg_order_items_sync_subtotal` and `trg_order_item_modifiers_sync`) enforces:
1. `net_merchandise = GREATEST(subtotal_sar - promo_discount_sar, 0)`
2. `taxable_base = net_merchandise + delivery_fee_sar + service_fee_sar`
3. `vat_amount_sar = ROUND(taxable_base * vat_rate, 2)` (default `vat_rate = 0.1500`)
4. `total_sar = ROUND(taxable_base + vat_amount_sar + tip_sar, 2)` *(rider tip excluded from VAT taxable base)*
5. `commission_amount_sar = ROUND(net_merchandise * (commission_pct / 100.0), 2)`

**ZATCA Simplified Tax Invoice Fields (`orders`):**
- `zatca_invoice_uuid` (`uuid`), `zatca_invoice_number` (`INV-BNL-...`), `zatca_icv` (sequential Invoice Counter Value via `public.zatca_icv_seq`), `zatca_invoice_type` (`0200000` for B2C Simplified Tax Invoice), `zatca_qr_tlv_base64`, `zatca_invoice_hash`, `zatca_clearance_status` (`pending`, `reported`, `cleared`, `failed`, `not_required`), `zatca_issued_at`.

---

### 3.5 Rider Dispatch & Live Tracking
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.rider_profiles` | Rider KYC & dispatch state / ملف المندوب والتحقق | `id` (FK `profiles`), `city_id`, `vehicle_type` (`motorcycle`, `car`, `bicycle`, `van`), `iqama_or_nid_last4`, `iqama_or_nid_hash`, `iqama_expiry_date`, `license_number`, `kyc_status` (`pending`, `under_review`, `approved`, `rejected`, `suspended`), `availability` (`offline`, `online`, `busy`) |
| `public.rider_locations` | Latest live GPS point / الموقع اللحظي للمندوب | `rider_id` (PK), `location` (`Point, 4326`), `heading_degrees`, `speed_kmh`, `accuracy_meters`, `battery_level`, `recorded_at` |
| `public.deliveries` | Dispatch & Proof of Delivery / مهام التوصيل وإثبات التسليم | `order_id`, `rider_id`, `status` (`delivery_status`), `pickup_location`, `dropoff_location`, `delivery_otp_code` (4-digit OTP), `otp_verified_at`, `pod_photo_url`, `rider_payout_sar` |

- Partial unique index `idx_deliveries_one_active_per_order` guarantees at most **one active delivery** per order while preserving historical rejected/expired/cancelled offer attempts.
- Trigger `trg_rider_profiles_guard_kyc` blocks riders from self-approving `kyc_status` or altering `rating_avg` / `total_deliveries`.

---

### 3.6 Payments, Wallets, Promos & Reviews
| Table / الجدول | Purpose (EN / AR) | Key Fields & Constraints |
|---|---|---|
| `public.payments` | Payment records / المدفوعات | `method` (`mada`, `apple_pay`, `stc_pay`, `card`, `cod`, `wallet`), `status` (`pending`, `authorized`, `captured`, `failed`, `cancelled`, `refunded`, `partially_refunded`), `amount_sar`, `refunded_amount_sar`, `gateway_name`, `gateway_transaction_ref` (unique partial index) |
| `public.wallets` | User SAR wallet / المحفظة الإلكترونية | `user_id` (unique), `balance_sar >= 0`, `currency_code = 'SAR'`, `is_frozen` |
| `public.wallet_transactions` | Immutable ledger / سجل حركات المحفظة | `wallet_id`, `order_id`, `tx_type` (`topup`, `payment`, `refund`, `cashback`, `adjustment`, `rider_payout`, `withdrawal`), `amount_sar <> 0`, `balance_after_sar >= 0`, `description_ar/en` |
| `public.promo_codes` | Discount campaigns / أكواد الخصم | `code` (uppercase), `discount_type` (`percentage`, `fixed_sar`, `free_delivery`), `discount_value`, `max_discount_sar`, `min_order_sar`, `city_id`, `merchant_id`, `max_total_uses`, `max_uses_per_user`, `valid_from`, `valid_until` |
| `public.promo_redemptions` | Per-order promo audit / استخدامات الأكواد | `promo_code_id`, `user_id`, `order_id` (unique), `discount_applied_sar` (trigger increments `promo_codes.current_uses`) |
| `public.reviews` | Order ratings / تقييمات الطلبات | `order_id` (unique, only `delivered` orders via RLS), `merchant_rating` (`1..5`), `rider_rating` (`1..5`), auto-syncs `merchant_branches.rating_avg` & `rating_count` |

---

## 4. Helper Functions & Spatial APIs (الدوال المساعدة)

| Function | Volatility / Security | Purpose |
|---|---|---|
| `public.nearby_branches(p_lat, p_lng, p_radius_meters, p_merchant_type, p_limit, p_offset)` | `STABLE SECURITY INVOKER` | Returns active branches within `LEAST(p_radius_meters, branch.delivery_radius_meters)` sorted by open status, distance (meters), and rating. |
| `public.check_delivery_zone(p_lat, p_lng)` | `STABLE SECURITY INVOKER` | Matches a customer coordinate against active `delivery_zones` polygons via `ST_Covers`. |
| `public.current_user_role()` | `STABLE SECURITY DEFINER` | Returns the authenticated user's `user_role`. |
| `public.is_admin()` | `STABLE SECURITY DEFINER` | Checks active `admin` role for RLS policies. |
| `public.is_merchant_member(p_merchant_id, p_branch_id)` | `STABLE SECURITY DEFINER` | Verifies merchant ownership or active branch staff membership. |
| `public.is_assigned_rider_for_order(p_order_id)` | `STABLE SECURITY DEFINER` | Non-recursive check for active rider assignment on an order. |
| `public.can_access_order(p_order_id)` | `STABLE SECURITY DEFINER` | Unified access check for customer, merchant member, assigned rider, or admin. |
| `public.can_view_active_rider(p_rider_id)` | `STABLE SECURITY DEFINER` | Allows customer/merchant to read rider profile & live GPS only while delivery is in active transit states. |

---

## 5. Row-Level Security (RLS) Matrix (مصفوفة الصلاحيات)

| Domain / Tables | Customer (`customer`) | Merchant (`merchant_owner` / `merchant_staff`) | Rider (`rider`) | Admin (`admin`) |
|---|---|---|---|---|
| `profiles` | Read & update own (no role escalation) | Read & update own | Read & update own | Full access |
| `cities`, `delivery_zones` | Read active | Read active | Read active | Full access |
| `user_addresses`, `carts*` | CRUD own only | CRUD own only | CRUD own only | Full access |
| `merchants`, `merchant_branches`, `menu_*`, `modifier_*` | Read active | Read active + Manage own brand/branches/menus | Read active | Full access |
| `orders`, `order_items`, `order_item_modifiers`, `order_status_events` | Create & read own; cancel before prep | Read branch orders; update status (`accepted`..`cancelled`) | Read orders with active assignment | Full access |
| `rider_profiles`, `rider_locations` | Read active rider assigned to own in-transit order | Read active rider assigned to branch order | Read/update own KYC fields & stream own GPS | Full access |
| `deliveries` | Read delivery for own order | Read delivery for branch order | Read own + `pending_assignment` (if KYC approved); update own | Full access |
| `payments`, `wallets`, `wallet_transactions` | Read own; insert `pending` payment | Read payments for branch orders | Read own wallet & payouts | Full access (webhook capture via `service_role`) |
| `reviews` | Read visible; insert/update own for `delivered` orders | Read visible | Read visible | Full access |

---

## 6. Performance & Index Strategy (استراتيجية الفهارس والأداء)

- **Spatial Indexes (`GIST`):** `cities(center_location)`, `delivery_zones(boundary)`, `user_addresses(location)`, `merchant_branches(location)`, `orders(delivery_location)`, `rider_locations(location)`.
- **Bilingual Search (`GIN + pg_trgm`):** `menu_items(name_ar)` and `menu_items(name_en)` support fast Arabic/English substring & fuzzy menu search.
- **Hot-Path Composite B-Trees:**
  - `orders(customer_id, created_at DESC)` for customer order history.
  - `orders(branch_id, status, created_at DESC)` for live merchant KDS/tablet queues.
  - `deliveries(rider_id, status)` and partial unique `deliveries(order_id)` for dispatch concurrency safety.
  - `rider_profiles(city_id, availability, kyc_status) WHERE is_active = true` for fast online-rider matching.

---

## 7. Stage 2 Recommendations (توصيات المرحلة التالية)

1. **Transactional Checkout & Wallet RPCs:** Implement `SECURITY DEFINER` RPCs (`place_order_from_cart`, `debit_wallet_for_order`, `accept_delivery_offer`, `verify_delivery_otp`) so cart-to-order conversion, promo validation, and wallet deductions execute atomically.
2. **Payment Gateway & ZATCA Edge Functions:** Integrate Moyasar / HyperPay / Tap (`mada`, `apple_pay`, `stc_pay`) webhooks via `service_role` and generate ZATCA Phase 1/2 Base64 TLV QR payloads into `orders.zatca_qr_tlv_base64`.
3. **Storage Buckets:** Add Supabase Storage migration (`0002_banlis_storage_buckets.sql`) for merchant logos, menu item photos, rider KYC documents (private bucket), and POD photos.

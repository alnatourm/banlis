# Banlis (بانليس) — Stage 4 UI Polish & Image Architecture Spec

**Document ID:** `UI_POLISH_STAGE4_SPEC`  
**Branch:** `feature/stage4-ui-polish-spec` (off `origin/dev` @ `a6f1fff`)  
**Owner:** UI/UX & Product Design Specialist (`monica`), OTECH  
**Visual References:**
- `design/UI_UX_SPEC_BANLIS.md` (Banlis KSA Design System v1.0)
- `design/previews/banlis_C04_home_rtl.png` (Customer Home Feed — RTL)
- `design/previews/banlis_C08_checkout_rtl.png` (Customer Cart & Checkout — RTL)
- `design/previews/banlis_R02_rider_offer_dark_rtl.png` (Rider Incoming Job Offer — Dark RTL)
- `design/previews/banlis_A01_admin_ops_map_rtl.png` (Admin Live Ops Map & City Pulse — RTL)

---

## 1. Live Implementation Audit Summary

| Surface | Audited Files | Current State (Gaps vs. Stage 1 Stitch Previews) | Target Stage 4 Upgrade |
|---|---|---|---|
| **API & Models** | `packages/api-client/src/{database,mobile,portal}.ts`, `apps/customer-mobile/model.ts`, `packages/ui/src/portal.ts` | DB already has `merchants.logo_url`, `merchants.cover_url`, `menu_items.image_url`, and `nearby_branches()` returns `logo_url` + `cover_url`. However, `Dish`, `menu()`, `Shop`, `PortalRows.merchants`, `PortalRows.menu_items`, `readPortal()`, and demo mocks omit image & category/description fields. | Expose `logo_url`, `cover_url`, `image_url`, `category_id`, `description_ar`, `description_en` across client types/queries/demo data + add storage bucket upload helper. |
| **Mobile Primitives** | `packages/mobile/src/index.tsx` | Only `Shell`, `Card`, `Row`, `Label`, `Button`, `Field`, `Notice`, `Login`. All non-primary buttons share one `#FFF2EC` style; `Shell` places nav at top inside body flow; no image, badge, search bar, bottom nav, or sticky cart primitives. | Add `RemoteImage`, `Badge`, `KpiTile`, `SearchBar`, `BottomNav`, `StickyBar`, `Divider`, `EmptyState`, button `variant`/`size`/`pill`, and `Shell` header/footer/bottom-nav slots. |
| **Customer Mobile** | `apps/customer-mobile/app/index.tsx`, `apps/customer-mobile/Item.tsx` | Tabs are text buttons at the top; address button is plain; merchant cards & menu items have zero images (`logo_url`, `cover_url`, `image_url`); item rows are single-button cards without category grouping or sticky cart bar. | Bottom RTL tab bar, brand + address pill header, search + horizontal category chips, `16:9` merchant cover + overlapping `logo_url` avatar cards, `80×80` menu item thumbnails, sticky `#E03E00` cart CTA, structured ZATCA checkout. |
| **Rider Mobile** | `apps/rider-mobile/app/index.tsx` | Uses dark `#0B0F17` / `#131924` tokens via `Shell dark`, but lacks KPI strip, persistent online/offline bar, urgency countdown badge/ring, payout/COD hero block, route timeline, and POD photo thumbnail preview. | High-contrast dark dispatch UI (`#0B0F17` canvas, `#131924` cards, `#1C2434` elevated blocks, `#FF6A2B` primary), persistent online toggle bar, 3 KPI tiles + cash-cap meter, urgent `R-02` offer card, POD photo preview. |
| **Merchant & Admin Web** | `packages/ui/src/portal.css`, `packages/ui/console.tsx`, `apps/merchant-web/app/page.tsx`, `apps/admin-web/app/page.tsx` | Global bare-element CSS (`button:hover`, `strong`, `label`, `form`) causes cramped forms and hover collisions. `merchant-web` buries the branch `<select>` below `<h1>` with no active-branch banner inside `Menu`. Zero UI for uploading/previewing `logo_url`, `cover_url`, or `image_url`. | Scoped console layout classes, `.form-grid`, Kanban status cards, KPI strip (`A-01`), sticky **Active Branch Banner** + in-menu branch indicator (`merchant-web`), and reusable `<ImageField>` upload + live preview widget. |

---

## 2. Shared Data, Storage & Token Prerequisites (Read-Only Reference for Engineers)

Before rendering images in UI components, wire the existing database columns (`0001_banlis_core_schema.sql` lines 420–421, 556) through `@banlis/api-client` and demo mocks:

1. **`packages/api-client/src/database.ts` & `mobile.ts`**:
   - Extend `Dish` with `category_id?: string | null`, `description_ar?: string | null`, `description_en?: string | null`, `image_url: string | null`.
   - Update `menu(db, branch)` `.select(...)` to:
     `'id,branch_id,category_id,name_ar,name_en,description_ar,description_en,image_url,price_sar,calories,is_available,is_active,sort_order'`.
   - Add `menuCategories(db, branch)` query on `menu_categories` (`id,branch_id,name_ar,name_en,sort_order,is_active`) ordered by `sort_order`.
2. **`packages/api-client/src/portal.ts`**:
   - Add `logo_url: string | null; cover_url: string | null` to `PortalRows['merchants']` and `readPortal` `fields.merchants`.
   - Add `image_url: string | null` (and optional `description_ar: string | null`, `description_en: string | null`) to `PortalRows['menu_items']` and `readPortal` `fields.menu_items`.
   - Keep `orders` select projection strict (preserve `apps/merchant-web/portal.test.ts` assertions: no `delivery_address` or `customer_id`).
3. **Demo Fixtures (`apps/customer-mobile/model.ts` & `packages/ui/src/portal.ts`)**:
   - Extend `Shop` in `apps/customer-mobile/model.ts` to include `'logo_url' | 'cover_url'` from `NearbyBranch`.
   - Populate `logo_url: null, cover_url: null` (or curated HTTPS sample URLs) on `shops` and `image_url: null` on `dishes()`, so fallback placeholders and image layouts are testable in Demo mode.
4. **Supabase Storage Upload Path**:
   - Target public CDN bucket: `menu-images` (documented in `docs/INFRA_PLAN_BANLIS.md` §7 / `docs/DB_ARCHITECTURE_BANLIS.md` §7.3).
   - Object keys:
     - Merchant logo: `merchants/{merchantId}/logo-{ts}.{ext}`
     - Merchant cover: `merchants/{merchantId}/cover-{ts}.{ext}`
     - Menu item photo: `branches/{branchId}/items/{itemId}-{ts}.{ext}`
   - Accepted formats: `image/jpeg`, `image/png`, `image/webp` (`<= 2 MB`). Store resulting public HTTPS URL in `merchants.logo_url`, `merchants.cover_url`, or `menu_items.image_url`.

---

## 3. Shared Mobile Primitives (`packages/mobile/src/index.tsx`)

### 3.1 Extended `useTheme()` Palette
Expand `palette(locale, dark)` using `@banlis/ui` (`banlisTheme`, `darkColors`) so components never hardcode hex values:

| Key | Light Value | Dark Value (`Rider`) | Usage |
|---|---|---|---|
| `bg` | `#F8FAFC` | `#0B0F17` | Screen canvas |
| `card` | `#FFFFFF` | `#131924` | Primary cards |
| `elevated` | `#F1F5F9` | `#1C2434` | Search bar, secondary pills, inner KPI tiles |
| `ink` | `#0F172A` | `#F8FAFC` | Headings, prices, labels |
| `muted` | `#475569` | `#94A3B8` | Metadata, secondary copy |
| `subtleInk` | `#64748B` | `#64748B` | Captions, placeholders |
| `edge` | `#E2E8F0` | `#273244` | `1px` borders & dividers |
| `accent` | `#E03E00` | `#FF6A2B` | Primary CTAs, active tabs, countdown progress |
| `accentDark` | `#B83200` | `#FFAB80` | Text links & secondary button ink |
| `accentSoft` | `#FFF2EC` | `#2A1810` | Selected chips, brand pill bg |
| `emerald` | `#0B5D4B` | `#34D399` | Open, free delivery, online status, prepaid badge |
| `emeraldSoft` | `#E6F4F0` | `#052E16` | Status pills & success banners |
| `warning` | `#92400E` | `#FBBF24` | Busy mode, COD alert, near cash cap |
| `warningSoft` | `#FEF3C7` | `#451A03` | Rating star pill, COD badge |
| `danger` | `#991B1B` | `#F87171` | Closed, errors, reject/cancel |
| `dangerSoft` | `#FEE2E2` | `#450A0A` | Closed pill, error banner |

### 3.2 Component Specifications

| Component | API / Props Upgrade | Exact Layout & Styling Rules |
|---|---|---|
| **`Shell`** | Add `headerSlot?: ReactNode`, `stickyBar?: ReactNode`, `bottomNav?: ReactNode`, `hideHeader?: boolean` | 1. Top bar (`minHeight: 52`, `paddingVertical: 8`, `borderBottomWidth: 1`, `borderColor: c.edge`): brand pill (`BANLIS • بانلس` in `accentSoft` / `darkElevated`) on start, `headerSlot` in center/flex, compact language pill (`EN` / `العربية`, `minHeight: 36`, `borderRadius: 9999`) on end.<br>2. `<ScrollView>` `contentContainerStyle={{ gap: 14, paddingTop: 14, paddingBottom: stickyBar ? 88 : 24 }}`.<br>3. Render `stickyBar` pinned directly above `bottomNav` (outside `ScrollView`).<br>4. Render `bottomNav` pinned at bottom inside `SafeAreaView` bottom inset. |
| **`Card`** | Add `noPad?: boolean`, `tone?: 'default' \| 'elevated' \| 'urgent'`, `onPress?: () => void` | `borderRadius: 16`, `borderWidth: tone === 'urgent' ? 2 : 1`, `borderColor: tone === 'urgent' ? c.accent : c.edge`, `backgroundColor: tone === 'elevated' ? c.elevated : c.card`, `padding: noPad ? 0 : 16`, `overflow: 'hidden'`, light-mode shadow (`shadowColor: '#0F172A'`, `shadowOpacity: 0.05`, `shadowRadius: 8`, `elevation: 2`). If `onPress` is provided, wrap in `Pressable`. |
| **`Button`** | Keep `primary?`, add `variant?: 'primary' \| 'secondary' \| 'outline' \| 'ghost' \| 'danger'`, `size?: 'sm' \| 'md' \| 'lg'`, `pill?: boolean`, `icon?: ReactNode` | - `lg` (primary CTAs): `minHeight: 52`, `borderRadius: pill ? 9999 : 14`, `fontSize: 16`.<br>- `md` (default): `minHeight: 46`, `borderRadius: pill ? 9999 : 12`.<br>- `sm` (chips/steppers): `minHeight: 36`, `paddingHorizontal: 12`, `borderRadius: pill ? 9999 : 10`, `hitSlop={6}` (meets `44–48pt` touch target).<br>- `outline`: `backgroundColor: c.card`, `borderWidth: 1`, `borderColor: c.edge`, text `c.ink`.<br>- `ghost`: transparent bg, text `c.accentDark`. |
| **`RemoteImage`** *(new)* | `{ uri?: string \| null; width?: number \| string; height: number; radius?: number; fallbackIcon?: string; fallbackLabel?: string; style?: ViewStyle }` | Renders `<Image source={{ uri }} resizeMode="cover" onError={() => setErr(true)} />` inside an `overflow: 'hidden'` container (`backgroundColor: c.elevated`). When `!uri \|\| err`, renders centered fallback glyph (`fallbackIcon` e.g. `🍽️` / `☕` / `🏪`) + optional 2-char monogram (`fallbackLabel`) on subtle tinted surface. Never renders collapsed `0px` box or broken icon. |
| **`Badge`** *(new)* | `{ label: string; tone?: 'brand' \| 'emerald' \| 'gold' \| 'danger' \| 'neutral'; dot?: boolean }` | `paddingHorizontal: 10`, `paddingVertical: 4`, `borderRadius: 9999`, `flexDirection: 'row'`, `alignItems: 'center'`, `gap: 5`, `fontSize: 12`, `fontWeight: '700'`, tabular numerals. |
| **`BottomNav`** *(new)* | `{ items: { key: string; label: string; icon: string; badge?: number }[]; active: string; onSelect: (k: string) => void }` | `flexDirection: 'row'`, `height: 60`, `backgroundColor: c.card`, `borderTopWidth: 1`, `borderColor: c.edge`, `paddingHorizontal: 6`. Active tab displays top `2px` accent bar or `#FFF2EC` pill behind icon + `c.accent` text (`11px`, `fontWeight: '700'`). Inactive uses `c.subtleInk`. |
| **`StickyBar`** *(new)* | `{ label: string; meta?: string; badge?: string \| number; onPress: () => void; tone?: 'brand' \| 'emerald' }` | Floating `height: 54`, `marginHorizontal: 16`, `marginBottom: 10`, `borderRadius: 14`, `backgroundColor: c.accent` (or `c.emerald`), `paddingHorizontal: 16`, `flexDirection: 'row'`, `alignItems: 'center'`, `justifyContent: 'space-between'`, elevation `4`. |

---

## 4. Customer Mobile (`apps/customer-mobile`) — Target Spec

Matches `banlis_C04_home_rtl.png` & `banlis_C08_checkout_rtl.png`.

### 4.1 Screen Shell, Header & Bottom Navigation
- **Remove** the top-of-page `<Row>` tab strip from `apps/customer-mobile/app/index.tsx`.
- **Render `BottomNav`** via `Shell.bottomNav` on root tabs (`home`, `search`, `orders`, `wallet`, `account`):
  - **RTL order (Start → End):** `الرئيسية` (`home`) · `بحث` (`search`) · `طلباتي` (`orders`) · `المحفظة` (`wallet`) · `حسابي` (`account`).
  - **Hide `BottomNav`** on `intro`, `login`, `address`, `store`, `cart`, `track` (stack flows use a top back button `→` in RTL / `←` in LTR + screen title).
- **Top Header Slot (`home` / `search`):**
  - **Address Selector Pill** (`Pressable`, `minHeight: 40`, `borderRadius: 9999`, `backgroundColor: c.accentSoft`, `paddingHorizontal: 12`):
    - Leading pin icon (`📍`), text `التوصيل إلى: {district || t('حدد الحي', 'District')} · {city}` (`13px`, `fontWeight: '700'`, `color: c.accentDark`, `numberOfLines={1}`), trailing `▾`.

### 4.2 Home Discovery & Search (`C-04` / `C-05` — `banlis_C04_home_rtl.png`)
1. **Search Trigger Bar (`home`) / Live Input (`search`)**:
   - `height: 46`, `borderRadius: 14`, `backgroundColor: c.elevated`, `borderWidth: 1`, `borderColor: c.edge`, `paddingHorizontal: 14`, leading `🔍` icon, placeholder `ابحث عن مطعم، قهوة، أو صنف...`.
2. **Horizontal Category Chips**:
   - `ScrollView` (`horizontal`, `showsHorizontalScrollIndicator={false}`, `contentContainerStyle={{ gap: 8, paddingVertical: 2 }}`).
   - Add an `الكل / All` chip (`category === ''`) first, followed by vertical chips (`restaurant`, `coffee`, `bakery`, `grocery`, `pharmacy`, `sweets`, `essentials`).
   - Active chip: `backgroundColor: c.accent`, text `#FFFFFF`, `borderRadius: 9999`, `height: 38`. Inactive: `backgroundColor: c.card`, `borderWidth: 1`, `borderColor: c.edge`.
3. **Promo Strip (Demo / Active Campaign)**:
   - Compact `#FFF2EC` card (`borderRadius: 14`, `borderColor: '#FFD6C4'`, `padding: 12`, `flexDirection: 'row'`, `justifyContent: 'space-between'`) showing `خصم 10 ر.س على طلبك` + copyable/clickable `WELCOME` pill (`#E03E00` text on white).
4. **Quick Filters (`search`)**:
   - Horizontal `ScrollView` of `sm` pill chips: `مفتوح` (`open`), `≤25 دقيقة` (`fast`), `توصيل مجاني` (`free`), `★ 4.7+` (`rating`).
5. **Merchant Feed Card (`visible.map`)**:
   ```text
   +----------------------------------------------------+
   | [cover_url — 156px height, 16:9 cover, radius 16]  |
   |  (Top-Start) [مفتوح / Open]     (Top-End) [مجاني]  |
   +----------------------------------------------------+
   |  [52×52 logo_url] (overlaps cover by -26px, 3px    |
   |   white border, rounded-full, shadow)              |
   |  شاورمر — الملقا                   [ ★ 4.8 ]       |
   |  مطاعم • 🕒 20 د • 🛵 التوصيل 8 ر.س • أدنى 25 ر.س  |
   +----------------------------------------------------+
   ```
   - **Image binding**:
     - Cover: `f.cover_url` -> `RemoteImage` (`height={156}`, `fallbackIcon` matched to `f.merchant_type`).
     - Avatar: `f.logo_url` -> `RemoteImage` (`width={52}`, `height={52}`, `radius={26}`, `borderWidth: 3`, `borderColor: c.card`, `marginTop: -26`, `marginStart: 14`, `fallbackLabel={merchantName.slice(0, 2)}`).
   - **Closed State**: When `!f.is_accepting_orders`, render card at `opacity: 0.65` with top-start `Badge` `مغلق` (`tone="danger"`).
   - **Tap Action**: Entire card `onPress` loads `api.menu(db, f.branch_id)` + categories and navigates to `'store'`.

### 4.3 Merchant Storefront & Menu Item Rows (`C-06` & `Item.tsx` `C-07`)
1. **Store Hero Header**:
   - `RemoteImage` (`uri={shop.cover_url}`, `height={164}`) with floating top-start back pill (`→` / `←`, `38×38`, `backgroundColor: '#FFFFFFEE'`) and overlapping `56×56` `shop.logo_url` avatar.
   - Store info card overlapping `-16px` (`borderTopLeftRadius: 20`, `borderTopRightRadius: 20`): Merchant Name (`22px` bold), Rating pill (`★ {shop.rating_avg.toFixed(1)}`), prep time (`{shop.avg_prep_time_minutes} د`), delivery fee, and min order (`{shop.min_order_sar} ر.س`).
2. **Category Grouping / Tabs**:
   - Horizontal category pills (`الكل` + active categories for `shop.branch_id`) synced with `selectedCategory` filter so menus stay scannable as item counts grow.
3. **Menu Item Row Card**:
   - Layout (`flexDirection: 'row'`, `padding: 12`, `gap: 12`, `alignItems: 'center'`, `borderRadius: 14`, `backgroundColor: c.card`, `borderWidth: 1`, `borderColor: c.edge`):
     - **Content Column (`flex: 1`, `gap: 4`)**:
       - Title: `name(d)` (`16px`, `fontWeight: '700'`, `color: c.ink`, `numberOfLines={2}`).
       - Description (if present): `t(d.description_ar, d.description_en)` (`13px`, `color: c.muted`, `numberOfLines={2}`).
       - Calorie tag: `🔥 {d.calories ?? '—'} {t('سعرة', 'kcal')}` (`12px`, `color: c.subtleInk`).
       - Bottom Price + Action Row (`flexDirection: 'row'`, `justifyContent: 'space-between'`, `alignItems: 'center'`, `marginTop: 4`):
         - Price: `{d.price_sar.toFixed(2)} {s.currency}` (`15px`, `fontWeight: '800'`, `tabular-nums`, `color: c.ink`).
         - CTA Pill: `＋ إضافة` / `＋ Add` (`height: 36`, `paddingHorizontal: 14`, `borderRadius: 9999`, `backgroundColor: c.accentSoft`, text `c.accentDark`). If item is already in cart with no modifiers, show compact `[- qty +]` stepper.
     - **Thumbnail (`d.image_url`)**:
       - Fixed **`80×80`** (`width: 80`, `height: 80`, `borderRadius: 12`, `borderWidth: 1`, `borderColor: c.edge`) on trailing edge (`RemoteImage` with `fallbackIcon="🍽️"`).
   - *Note*: `72×72` is allowed for compact upsell cards inside Checkout; `80×80` is the standard storefront menu row thumbnail (`88×88` max).
4. **Item Modifier Bottom Sheet (`apps/customer-mobile/Item.tsx`)**:
   - Top media header: if `dish.image_url` exists, render `RemoteImage` (`height={168}`, `radius={16}`); otherwise render `64×64` placeholder thumbnail beside title so the sheet never feels bare.
   - Required modifier groups (`g.min_selections > 0`): render `Badge` `مطلوب` (`tone="brand"`) switching to `✓ تم` (`tone="emerald"`) once `selectedCount >= g.min_selections`.
   - Pinned footer inside sheet: `[- qty +]` stepper (`40×40` circular buttons) + `52px` primary `#E03E00` button (`{c.strings.addToCart} · {halalasToSar(cost(line))} {s.currency}`).

### 4.4 Sticky Cart Bar & Checkout (`C-08` — `banlis_C08_checkout_rtl.png`)
- **Sticky Cart CTA Bar**: Shown via `Shell.stickyBar` whenever `cart.length > 0 && page !== 'cart' && page !== 'track'`:
  - Left/Start: item count badge (`cart.reduce((n, l) => n + l.qty, 0)`) + `عرض السلة` / `View cart`.
  - Right/End: tabular `{money(subtotal)}` + directional chevron.
- **Checkout (`page === 'cart'`)**:
  - Group into 4 clean cards (`gap: 12`):
    1. **Order Items Card**: each line shows `56×56` `l.dish.image_url` thumbnail, item + modifiers + note, tabular line cost, and compact `[- l.qty +]` pill (`34×34`, `hitSlop={6}`). Header includes subtle `إفراغ` (`Clear`) action.
    2. **Promo & Tip Card**: inline row for voucher input + `تطبيق` button; quick tip pills (`0`, `5`, `10` SAR) + custom tip input.
    3. **Payment Method Card**: 2-column grid of selectable payment tiles (`borderWidth: 1.5`, active `borderColor: c.accent` + `backgroundColor: c.accentSoft`) for `Apple Pay`, `مدى`, `STC Pay`, `بطاقة`, `نقداً (COD)`, `المحفظة`.
    4. **ZATCA 15% VAT Summary Card**: 2-column aligned breakdown (`المجموع الفرعي`, `الخصم`, `رسوم التوصيل`, `رسوم الخدمة`, `ضريبة القيمة المضافة 15%`), `Divider`, bold `18px` `الإجمالي`, muted estimate caption, and full-width `52px` `#E03E00` `Place Order` CTA.

---

## 5. Rider Mobile (`apps/rider-mobile/app/index.tsx`) — Target Spec

Matches `banlis_R02_rider_offer_dark_rtl.png` and `darkColors` (`#0B0F17` canvas, `#131924` cards, `#1C2434` elevated, `#273244` borders, `#FF6A2B` primary).

### 5.1 Persistent Online/Offline Bar & KPI Strip (`R-01` & `R-05`)
Render at top of `Rider` (even when idle or viewing ledger) inside `#131924` card (`borderRadius: 16`, `borderColor: '#273244'`):
- **Status Toggle Row**:
  - Leading `10×10` dot (`#34D399` when `online`, `#64748B` when offline) + status text (`متصل · {zone}` / `غير متصل`).
  - Trailing compact pill toggle (`minHeight: 40`, `borderRadius: 9999`): `بدء العمل` (`#FF6A2B` bg, `#0B0F17` ink) when offline; `قطع الاتصال` (`#1C2434` bg, `#F87171` text, `#273244` border) when online.
- **3-Tile KPI Strip** (visible when `!job`):
  - **Tile 1 (`أرباح الوردية` / `Shift earnings`)**: `{earned.toFixed(2)} ر.س` (`20px`, `#34D399`, `tabular-nums`).
  - **Tile 2 (`التوصيلات` / `Deliveries`)**: `{count}` (`20px`, `#F8FAFC`, `tabular-nums`).
  - **Tile 3 (`العهدة النقدية` / `Cash cap`)**: `{cash.toFixed(0)} / {cap} ر.س` + `6px` rounded progress bar (`#34D399` <80%, `#F59E0B` ≥80%, `#F87171` ≥100%).
- **Idle Action Row**: Full-width `52px` `#FF6A2B` button `بحث عن عروض` (`Check offers`) when `online && !job`, disabled with clear alert banner (`#450A0A` / `#F87171`) if `cash >= cap`.

### 5.2 Urgent Incoming Job Offer Card (`R-02` — `banlis_R02_rider_offer_dark_rtl.png`)
```text
+----------------------------------------------------+
| [⚡ عرض توصيل جديد]             [⏱ 28s] (Amber)  |
| [███████████████████████░░░░░░░░░░░░] (6px bar)    |
| +------------------------------------------------+ |
| | أرباحك المضمونة                                | |
| | 18.50 ر.س                   [4.2 كم]           | |
| | [💵 تحصيل نقدي: 62.10 ر.س]  (or ✓ مدفوع مسبقاً)| |
| +------------------------------------------------+ |
| ● الاستلام: نقطة المتجر (coordinates / label)      | |
| ¦                                                  | |
| ● التسليم: موقع العميل (coordinates / label)       | |
|                                                    | |
| [  قبول الطلب (54px #FF6A2B)  ]  [ رفض (48px) ]    |
+----------------------------------------------------+
```
- **Card Container**: `tone="urgent"` (`backgroundColor: '#131924'`, `borderWidth: 2`, `borderColor: '#FF6A2B'`, `borderRadius: 20`, `padding: 16`).
- **Countdown Badge**: Pill (`#451A03` bg, `#FBBF24` text, `fontSize: 16`, `fontWeight: '800'`, `tabular-nums`) showing `{left}s`. Progress track (`height: 6`, `borderRadius: 9999`, `backgroundColor: '#1C2434'`) with `#FF6A2B` fill (`(left / 30) * 100%`).
- **Payout Hero Box**: `backgroundColor: '#1C2434'`, `borderRadius: 14`, `padding: 14`. Payout in `28px` bold `#F8FAFC` (`tabular-nums`); distance in `#94A3B8`; payment badge (`💵 COD {cod.toFixed(2)} ر.س` in `#451A03`/`#FBBF24` or `✓ مدفوع مسبقاً` in `#052E16`/`#4ADE80`).
- **Action Row**: `Accept` (`flex: 2`, `minHeight: 54`, `#FF6A2B` bg, `#0B0F17` bold text) + `Decline` (`flex: 1`, `minHeight: 54`, `#1C2434` bg, `#F8FAFC` text, `borderColor: '#273244'`).

### 5.3 Active Trip & POD Flow (`R-03` & `R-04`)
- **Step Indicator**: 3-segment dark progress bar (`1 الاستلام` · `2 التوصيل` · `3 إثبات التسليم`) highlighting current step in `#FF6A2B`.
- **Map / Directions Button**: High-contrast `#1C2434` button with `#60A5FA` border/label (`فتح الملاحة في الخرائط ↗`) + destination coordinates preview.
- **POD Proof Section (`pod === true`)**:
  - 4-digit PIN `Field` with centered `24px` tabular input (`letterSpacing: 8`).
  - **POD Photo Preview**: When `photo` is populated, render `RemoteImage` (`width={88}`, `height={88}`, `radius={12}`) beside camera capture / clear buttons (`expo-image-picker`), keeping the HTTPS URL fallback field collapsible or compact below.
  - **COD Collection Modal**: `#131924` modal card with `24px` `#FBBF24` cash amount (`{cod.toFixed(2)} ر.س`) and `54px` `#34D399` confirmation CTA (`استلمت المبلغ كاملاً`).

---

## 6. Merchant & Admin Web (`packages/ui/src/portal.css`, `console.tsx`, `merchant-web`, `admin-web`)

Matches `banlis_A01_admin_ops_map_rtl.png` & `M-01`–`M-04`.

### 6.1 `packages/ui/src/portal.css` & `packages/ui/console.tsx` Upgrades
Replace fragile global tag selectors (`strong`, `aside`, `button:hover`, `.primary`) with scoped console classes while preserving layout structure and `dir="rtl"` / `dir="ltr"` logical properties (`margin-inline-start`, `padding-inline`, `text-align: start`):

1. **Header & Environment Bar (`console.tsx`)**:
   - Sticky top bar (`.console-header`, `background: #ffffff`, `border-bottom: 1px solid #e2e8f0`, `padding: 12px 24px`):
     - Brand mark (`بانليس | Banlis` `#E03E00` pill + role badge `بوابة التاجر` / `إدارة المنصة`).
     - Compact mode pill (`.mode-pill.is-live` `#E6F4F0`/`#0B5D4B` or `.mode-pill.is-demo` `#FEF3C7`/`#92400E`) + `Refresh`, `Demo/Live`, `AR/EN`, `Sign out` buttons inside header instead of a separate bulky `<aside>` banner.
2. **Navigation Tabs (`.console-nav`)**:
   - Horizontal scrollable segmented tabs (`gap: 6`, `background: #f1f5f9`, `padding: 6px`, `border-radius: 14px`), active tab (`aria-pressed="true"`) gets `background: #ffffff`, `color: #e03e00`, `box-shadow: 0 1px 3px rgba(15,23,42,.08)`.
3. **Scoped Buttons & Badges**:
   - `.btn` (`min-height: 40px`, `border-radius: 10px`, `border: 1px solid #cbd5e1`, `background: #ffffff`, `color: #0f172a`), hover `#f8fafc` (fixes current `button:hover` turning every button dark green!).
   - `.btn-primary` (`background: #e03e00`, `border-color: #e03e00`, `color: #ffffff`, hover `#b83200`).
   - `.btn-secondary` (`background: #0b5d4b`, `border-color: #0b5d4b`, `color: #ffffff`).
   - `.btn-danger` (`background: #fee2e2`, `border-color: #fecaca`, `color: #991b1b`).
   - `.badge` variants: `.badge-open` (`#e6f4f0`/`#0b5d4b`), `.badge-busy` (`#fef3c7`/`#92400e`), `.badge-closed` (`#fee2e2`/`#991b1b`), `.badge-info` (`#dbeafe`/`#1e40af`).
4. **Cleaner Form Grids (`.form-grid`)**:
   - Replace inline flex `<form>` wrapping (`label { width: fit-content }`) with:
     ```css
     .form-grid {
       display: grid;
       grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
       gap: 14px;
       align-items: end;
       margin: 14px 0;
     }
     .form-grid label { width: 100%; }
     .form-grid input, .form-grid select { width: 100%; background: #f8fafc; }
     .form-grid input:focus, .form-grid select:focus { background: #ffffff; border-color: #0b5d4b; }
     .form-grid .form-actions { grid-column: 1 / -1; display: flex; gap: 10px; justify-content: flex-start; }
     ```
5. **KPI Strip (`.kpi-grid` & `.kpi-card`)**:
   - `display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px;`
   - Each `.kpi-card`: white surface, `border-radius: 16px`, `padding: 16px`, subtle `1px solid #e2e8f0`, muted label (`13px`), bold `28px` tabular metric, optional status badge.

### 6.2 Reusable Image Upload + Live Preview Widget (`<ImageField>`)

Add `<ImageField>` to `packages/ui/console.tsx` (used by both `merchant-web` and `admin-web`):

```text
+---------------------------------------------------------------+
| [Preview Box]   Label (e.g. صورة الصنف / Item Image)          |
| [ 88×88 or  ]   [📁 رفع صورة / Upload]  [× إزالة / Clear]     |
| [  16:9 box ]   HTTPS URL: [ https://...               ] (LTR)|
|                 PNG/JPG/WebP • Max 2 MB • Recommended 1:1     |
+---------------------------------------------------------------+
```

- **Props**:
  `{ name: string; label: string; value: string | null; shape: 'square' | 'circle' | 'cover'; storagePath: string; onChange?: (url: string | null) => void; c: Console }`
- **Preview Dimensions**:
  - `merchants.logo_url` (`shape="circle"`): `72×72`, `border-radius: 9999px`, `object-fit: cover`, `border: 2px solid #e2e8f0`, fallback monogram.
  - `merchants.cover_url` (`shape="cover"`): `224×126` (`16:9`), `border-radius: 12px`, `object-fit: cover`, fallback `#f1f5f9` + store icon.
  - `menu_items.image_url` (`shape="square"`): `88×88` (`1:1`), `border-radius: 12px`, `object-fit: cover`, fallback `#f1f5f9` + dish icon.
- **Behavior**:
  - Hidden/controlled `<input type="hidden" name={name} value={currentUrl ?? ''} />` so existing `FormData` handlers in `merchant-web` and `admin-web` read `f.get('image_url')`, `f.get('logo_url')`, `f.get('cover_url')` seamlessly.
  - File `<input type="file" accept="image/png,image/jpeg,image/webp">`: validates `<= 2 * 1024 * 1024` bytes; if `live && client`, uploads to Supabase Storage bucket `menu-images` at `storagePath` and resolves `getPublicUrl`; if demo mode, creates a local preview URL (`URL.createObjectURL(file)`) and shows a `"Demo preview"` hint.
  - Editable URL `<input type="url" dir="ltr" placeholder="https://...">` stays synced for direct CDN links.

### 6.3 Merchant Web (`apps/merchant-web/app/page.tsx`) Specific Upgrades
1. **Prominent Active Branch Selector Banner (Fix)**:
   - Move the branch switcher **above `<h1>{tabs[page]}</h1>`** inside a dedicated high-contrast bar (`.branch-banner`: `background: #e6f4f0`, `border: 2px solid #0b5d4b`, `border-radius: 16px`, `padding: 14px 18px`):
     - Displays `merchant.logo_url` (`44×44` circular avatar) + `merchant` name.
     - Bold label: `الفرع النشط حالياً` / `Active Branch` + prominent `<select>` (`min-width: 220px`, `font-weight: 700`, `border-color: #0b5d4b`).
     - Inline status selector (`مفتوح` / `مشغول` / `مغلق` with color-coded `.badge`) + prep-time quick form (`min` input + `Save`).
   - Inside `Menu` (`page === 1`), add a persistent context chip in **Categories**, **Items**, and **Modifier groups** headings:
     `الفرع المحدد: {name(b)}` (`Editing branch: {name(b)}`), so merchants never accidentally add categories or dishes to the wrong branch.
   - Add an inline guard in `itemForm()`: if `cats.length === 0`, disable item creation and display an alert (`أضف قسماً أولاً — الأصناف تتطلب قسماً`).
2. **Storefront Media & Menu Item Images**:
   - Add a **Store Branding** card (`هوية المتجر / Store Branding`) on the Menu or Settings section (or collapsible card at top of `Menu`) with `<ImageField name="logo_url" shape="circle" ... />` and `<ImageField name="cover_url" shape="cover" ... />` saving to `merchants` (`logo_url`, `cover_url`), plus a live mini-preview of how the Customer Mobile card renders.
   - Upgrade `Menu` -> `itemForm(item?)` to use `.form-grid` and include `<ImageField name="image_url" shape="square" ... />`.
   - In the `Items` list (`items.map(...)`), render each item as a clean row card showing its **`64×64` `image_url` thumbnail** (or fallback placeholder icon), item name, category pill, price, calories, availability toggle (`.btn-secondary` / `.btn-danger`), and modifier-group link pills.
3. **Order Queue Cards (`page === 0`)**:
   - Color-coded top border by status (`placed` `#E03E00`, `accepted`/`preparing` `#F59E0B`, `ready_for_pickup` `#0B5D4B`), tabular order total, prominent `.btn-primary` advance button, and clean cancel `<details>`.

### 6.4 Admin Web (`apps/admin-web/app/page.tsx`) Specific Upgrades
Matches `banlis_A01_admin_ops_map_rtl.png`:
1. **Overview (`page === 0`) KPI Strip + Ops Map Layout**:
   - Top **4-card `.kpi-grid` summary strip** across selected/all cities:
     - `الطلبات النشطة` (`activeOrders.length`)
     - `تنبيهات SLA المتأخرة` (`lateOrders.length`, highlighted `#FEE2E2` / `#991B1B` when `> 0`)
     - `المناديب المتصلون` (`onlineRiders.length`, `#E6F4F0` / `#0B5D4B`)
     - `الفروع النشطة` (`activeBranches.length`)
   - **Live Ops Map & City Pulse Split Layout**:
     - Primary container (`.ops-map-shell`, `min-height: 360px`, `border-radius: 18px`, `border: 1px solid #e2e8f0`, `#f1f5f9` map canvas placeholder / map mount with city-center coordinates & active branch/rider marker counts + legend: `متصل #0B5D4B`, `مشغول #F59E0B`, `متأخر #991B1B`).
     - City Pulse `.grid` cards below/beside the map with clean `.kpi-row` metrics and `.btn-secondary` `عرض الطلبات` CTA.
2. **Partners (`page === 2`) Merchant Branding & Onboarding**:
   - In `Register merchant` `<details>` form (converted to `.form-grid`): add `<ImageField name="logo_url" shape="circle" />` and `<ImageField name="cover_url" shape="cover" />`.
   - On each merchant card (`d.merchants.map`): display `48×48` `m.logo_url` avatar + `120×68` `m.cover_url` thumbnail preview in the header row, plus an expandable `تعديل الصور والهوية` (`Edit branding`) drawer using `<ImageField>` so Admins can upload/fix `logo_url` and `cover_url` for any merchant.

---

## 7. Implementation Checklist & Verification Criteria

- [ ] **Step 1 (`@banlis/api-client` + models)**: Add `image_url`, `category_id`, `description_ar`, `description_en` to `Dish`/`menu()` and `logo_url`, `cover_url`, `image_url` to `PortalRows`, `readPortal()`, `Shop`, and demo fixtures. Run `pnpm --filter @banlis/merchant-web test` & `pnpm --filter banlis-customer test`.
- [ ] **Step 2 (`@banlis/mobile`)**: Upgrade `packages/mobile/src/index.tsx` with `RemoteImage`, `Badge`, `BottomNav`, `StickyBar`, `Button` variants, and extended `useTheme()` tokens.
- [ ] **Step 3 (`apps/customer-mobile`)**: Implement bottom nav, address pill header, horizontal category chips, `16:9` cover + overlapping `logo_url` restaurant cards, `80×80` menu item thumbnails, `Item.tsx` photo header + sticky footer, and sticky cart bar + ZATCA checkout cards.
- [ ] **Step 4 (`apps/rider-mobile`)**: Implement persistent online toggle bar, 3-tile KPI + cash-cap bar, `R-02` dark urgent offer card with countdown badge/bar & payout hero, and `R-04` POD photo thumbnail preview.
- [ ] **Step 5 (`@banlis/ui` + `merchant-web` + `admin-web`)**: Scope `portal.css` classes, add `.form-grid` and `<ImageField>`, add prominent Active Branch Banner + in-menu branch indicator in `merchant-web`, add `A-01` KPI strip + Ops Map container + merchant logo/cover management in `admin-web`.
- [ ] **Verification**: Run `pnpm typecheck`, `pnpm test`, and verify RTL (`ar-SA`) + LTR (`en-SA`) rendering across 360px mobile and 1280px desktop viewports with `null` image fallbacks and live HTTPS/uploaded images.

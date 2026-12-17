# Banlis (بانليس) — UI/UX Design System & Screen Wireframe Blueprint (KSA)

**Document ID:** `UI_UX_SPEC_BANLIS`  
**Version:** `1.0.0` (Stage 1 — OTECH Development SOP v1.0)  
**Owner:** UI/UX & Product Design Specialist (`monica`), OTECH  
**Target Market:** Kingdom of Saudi Arabia (Riyadh, Jeddah, Dammam / Khobar — Primary Arabic `ar-SA` RTL, Secondary English `en-SA` LTR)  
**Target Stack:** React Native (Expo SDK) + NativeWind v4 (Mobile: Customer & Rider Apps) | Next.js App Router + Tailwind CSS v4 (Web: Merchant Portal & Super Admin Dashboard)  
**Google Stitch Reference:**  
- Project: `projects/198428719167064388` (*Banlis (بانليس) — KSA Food & Essentials Delivery Platform*)  
- Design System Asset: `assets/6649238605911408887` (*Banlis KSA Design System v1.0*)  
- Generated Stitch Screens:  
  - `projects/198428719167064388/screens/8fa950500f2f4ff092fe6aa06f7ddb3b` — Customer Home Feed (RTL)  
  - `projects/198428719167064388/screens/a8fa4797f6304313b06205115e45c831` — Merchant Portal Live Orders Kanban (RTL)

---

## Table of Contents
1. [Brand Identity & Design System Tokens](#1-brand-identity--design-system-tokens)
2. [Typography & Numerals System (Arabic RTL & English LTR)](#2-typography--numerals-system-arabic-rtl--english-ltr)
3. [Strict RTL & LTR Mirroring Rules](#3-strict-rtl--ltr-mirroring-rules)
4. [Customer Mobile App — Screen Inventory, Flows & Wireframes (`C-01` to `C-12`)](#4-customer-mobile-app--screen-inventory-flows--wireframes)
5. [Rider / Courier Mobile App — Key Screens & Flows (`R-01` to `R-05`)](#5-rider--courier-mobile-app--key-screens--flows)
6. [Merchant Portal (Web/Tablet) — Key Screens & Flows (`M-01` to `M-04`)](#6-merchant-portal-webtablet--key-screens--flows)
7. [Super Admin Ops Dashboard (Web) — Key Screens & Flows (`A-01` to `A-05`)](#7-super-admin-ops-dashboard-web--key-screens--flows)
8. [KSA Regulatory, Payment & Accessibility UX Checklist](#8-ksa-regulatory-payment--accessibility-ux-checklist)
9. [Implementation Tokens (`tailwind.config.js` / NativeWind Ready)](#9-implementation-tokens-tailwindconfigjs--nativewind-ready)

---

## 1. Brand Identity & Design System Tokens

### 1.1 Brand Personality
**Banlis (بانليس)** combines HungerStation-style high-appetite urgency and crisp merchant density with Saudi high-trust clarity:
- **Appetite & Speed:** Vibrant Vermilion-Orange (`#E03E00` / `#FF5714`) drives primary CTAs, active cart bars, and hot-deal badges without hurting readability in bright KSA outdoor sunlight.
- **Saudi Trust & Reliability:** Deep Oasis Emerald (`#0B5D4B`) anchors verified Halal/store badges, Free Delivery, Mada/Apple Pay trust signals, and live courier status.
- **Clean Surfaces:** Neutral cool slate surfaces (`#F8FAFC` canvas, `#FFFFFF` elevated cards) keep photography and Arabic typography sharp and uncluttered.

### 1.2 Color Palette & WCAG Contrast Matrix

#### Brand & Accent Colors
| Token | Hex | Usage | Contrast Pair & WCAG Level |
|---|---|---|---|
| `brand.primary` | `#E03E00` | Primary CTA buttons, active tab tint, cart pill, badge fill | `#FFFFFF` text on `#E03E00` = **4.65:1 (AA Pass)** |
| `brand.primaryBright` | `#FF5714` | App icon gradient, map pulse, promo banner highlight, large icons | `#0F172A` ink on `#FF5714` = **6.85:1 (AA Pass)** |
| `brand.primaryDark` | `#B83200` | Pressed CTA state, inline text links on white/tint surfaces | `#B83200` on `#FFFFFF` = **5.92:1 (AA Pass)** |
| `brand.primarySoft` | `#FFF2EC` | Selected chip fill, active filter tint, promo pill background | `#B83200` or `#0F172A` ink (**≥ 5.3:1**) |
| `brand.secondary` | `#0B5D4B` | Free delivery badge, live rider pin, verified store, positive CTA | `#FFFFFF` text on `#0B5D4B` = **7.84:1 (AAA Pass)** |
| `brand.secondarySoft` | `#E6F4F0` | "توصيل مجاني / Free Delivery" & "مفتوح / Open" pill background | `#0B5D4B` text on `#E6F4F0` = **7.02:1 (AAA Pass)** |
| `brand.accentGold` | `#F59E0B` | Star ratings, Banlis Plus VIP badge, loyalty tier icon | `#1F1600` ink on `#F59E0B` = **9.35:1 (AAA Pass)** |
| `brand.accentGoldSoft` | `#FEF3C7` | Rating pill background, VIP perk callout | `#78350F` ink on `#FEF3C7` = **7.89:1 (AAA Pass)** |

#### Neutral Surfaces & Text (Light Mode — Default Customer/Merchant/Admin)
| Token | Hex | Usage |
|---|---|---|
| `surface.canvas` | `#F8FAFC` | App screen background, portal/admin page backdrop |
| `surface.card` | `#FFFFFF` | Merchant cards, dish cards, cart summary, Kanban cards |
| `surface.subtle` | `#F1F5F9` | Search bar fill, inactive chips, image placeholders, skeleton base |
| `surface.overlay` | `rgba(15, 23, 42, 0.56)` | Bottom sheet & modal scrim |
| `border.default` | `#E2E8F0` | Card hairlines, dividers, input borders |
| `border.strong` | `#CBD5E1` | Focused inputs, table headers |
| `text.primary` | `#0F172A` | Headings, store names, dish titles, SAR totals (**17.8:1** on `#FFFFFF`) |
| `text.secondary` | `#475569` | Subtitles, cuisine tags, ETA, descriptions (**7.1:1** on `#FFFFFF`) |
| `text.muted` | `#64748B` | Captions, placeholders, strikethrough prices (**4.76:1** on `#FFFFFF`) |

#### Dark Mode Surfaces (Rider Night Shift Mode + Optional Customer Dark Theme)
| Token | Hex | Usage |
|---|---|---|
| `dark.surface.canvas` | `#0B0F17` | Screen canvas (low glare for night driving) |
| `dark.surface.card` | `#131924` | Cards, job offer sheet, bottom tab bar |
| `dark.surface.elevated` | `#1C2434` | Bottom sheets, modals, active input fields |
| `dark.border.default` | `#273244` | Subtle card & row separators |
| `dark.text.primary` | `#F8FAFC` | Primary headings & SAR payouts (**17.5:1** on `#131924`) |
| `dark.text.secondary` | `#94A3B8` | Secondary metadata, street addresses (**6.6:1** on `#131924`) |
| `dark.brand.primary` | `#FF6A2B` | Adjusted high-luminance orange for dark surfaces (with `#0B0F17` ink = **7.3:1**) |

#### Semantic Status Colors
| Token | Light Bg / Text | Dark Bg / Text | Meaning |
|---|---|---|---|
| `status.success` | `#DCFCE7` / `#166534` | `#052E16` / `#4ADE80` | Order Delivered, Open, Paid, Online |
| `status.warning` | `#FEF3C7` / `#92400E` | `#451A03` / `#FBBF24` | Busy Kitchen (+15m), Low Rider Supply, Expiring Offer |
| `status.danger` | `#FEE2E2` / `#991B1B` | `#450A0A` / `#F87171` | Closed, Rejected, SLA Breach, Out of Stock, COD Due Alert |
| `status.info` | `#DBEAFE` / `#1E40AF` | `#172554` / `#60A5FA` | Courier Assigned, Scheduled Order, VAT Invoice |

### 1.3 Spacing, Radius, Touch Targets & Elevation

#### Spacing Scale (4pt / 8pt Base Grid)
| Token | Value | Application |
|---|---|---|
| `space.1` | `4px` | Micro gaps (badge icon-to-text, rating star gap) |
| `space.2` | `8px` | Chip internal padding, dense list gaps |
| `space.3` | `12px` | Card internal padding (compact), form field gap |
| `space.4` | `16px` | Screen horizontal gutter (`px-4`), standard card padding |
| `space.5` | `20px` | Section spacing between feed blocks |
| `space.6` | `24px` | Major section breaks, bottom sheet top padding |
| `space.8` | `32px` | Auth screen vertical rhythm, empty state padding |

#### Border Radius
| Token | Value | Application |
|---|---|---|
| `radius.xs` | `6px` | Inline status tags, discount percentage badges |
| `radius.sm` | `8px` | Dish thumbnails (`76x76`), small checkboxes |
| `radius.md` | `12px` | Buttons, text inputs, search bar, merchant logos |
| `radius.lg` | `16px` | Merchant cards, summary cards, Kanban cards |
| `radius.xl` | `24px` | Bottom sheet top corners (`rounded-t-3xl`), promo banners |
| `radius.full` | `9999px` | Category pills, filter chips, avatars, FABs |

#### Touch Targets & Safe Areas
- **Minimum Touch Target:** `44 × 44 pt` (iOS) / `48 × 48 dp` (Android) for all buttons, quantity `+`/`-` steppers, back arrows, and filter chips.
- **Primary CTA Height:** `52px` (`min-h-[52px]`) on Customer & Rider mobile apps; `40px`–`44px` on Desktop Merchant/Admin portals.
- **Bottom Safe Area:** Always respect `useSafeAreaInsets().bottom` + sticky floating Cart Bar (`64px` height + `12px` margin) so content never hides behind home indicator or sticky CTA.

#### Elevation & Shadows
- `elevation.none`: Flat surface (`0dp`)
- `elevation.card`: `0 2px 8px rgba(15, 23, 42, 0.06)` + `1px solid #E2E8F0` (RN: `elevation: 2`, `shadowOpacity: 0.06`, `shadowRadius: 8`)
- `elevation.sticky`: `0 -4px 16px rgba(15, 23, 42, 0.08)` (Sticky Cart bar, Checkout footer, Bottom Tabs)
- `elevation.modal`: `0 12px 32px rgba(15, 23, 42, 0.16)` (Bottom sheets, Incoming Job Offer overlay)

---

## 2. Typography & Numerals System (Arabic RTL & English LTR)

### 2.1 Font Pairing
- **Arabic Primary (`ar-SA`):** **`IBM Plex Sans Arabic`** (Weights: `400 Regular`, `500 Medium`, `600 SemiBold`, `700 Bold`)
  - *Why:* Exceptional x-height clarity for dense menus, modifier labels, and street names; clean diacritic-free modern Saudi tone; matches `IBM Plex Sans` metrics seamlessly in bilingual strings (e.g., `"شاورمر — Shawarmer"`).
  - *Optional Display Alternative:* **`Cairo`** (`700 Bold` / `800 ExtraBold`) strictly for marketing promo banners (`24px+`).
- **English Secondary (`en-SA`):** **`Plus Jakarta Sans`** (`600`, `700` for headings & brand titles) + **`IBM Plex Sans`** (`400`, `500`, `600` for body, menus, tables, and dense metadata).

### 2.2 Type Scale (Mobile + Web)
> **Arabic Line-Height Rule:** Arabic glyphs include ascenders/descenders taller than Latin glyphs. Every Arabic text token adds `+2px` to `+4px` line-height compared to English equivalents to prevent vertical clipping.

| Token | Size | Weight | Line Height (AR / EN) | Usage |
|---|---|---|---|---|
| `type.display` | `28px` | `700` | `38px` / `34px` | Onboarding hero, Promo headline, Admin KPI big numbers |
| `type.h1` | `22px` | `700` | `32px` / `28px` | Storefront title, Checkout header, Rider payout hero |
| `type.h2` | `18px` | `700` | `26px` / `24px` | Section headers (`الأكثر طلباً` / `Popular`), Sheet titles |
| `type.title` | `16px` | `600` | `24px` / `22px` | Merchant card title, Dish name, Primary CTA label |
| `type.body` | `14px` | `400` | `22px` / `20px` | Dish description, delivery notes, chat messages |
| `type.label` | `13px` | `500` | `18px` / `18px` | Filter chips, modifier options, tab labels |
| `type.caption` | `12px` | `500` | `18px` / `16px` | ETA, rating count, min order, delivery fee |
| `type.micro` | `11px` | `600` | `14px` / `14px` | Bottom tab bar labels, small status pills |

### 2.3 Numerals, Currency (`SAR` / `ر.س`) & Countdowns
- **Tabular Numerals Mandatory:** Apply `font-variant-numeric: tabular-nums` (`fontVariant: ['tabular-nums']` in React Native) on all prices, VAT breakdowns, cart item counts, order IDs (`#BNL-8492`), ETA ranges (`20-30`), and OTP/SLA countdown timers (`01:45`).
- **Western Arabic Numerals (`0-9`) Default:** Use standard digits `0123456789` in both Arabic and English UI (standard across HungerStation, STC Pay, and Saudi fintech/POS apps) for instant price/OTP/time scannability.
- **Currency Formatting:**
  - Arabic RTL: `45.50 ر.س` (value first, then `ر.س` with non-breaking space)
  - English LTR: `45.50 SAR` (consistent trailing currency code for aligned receipt columns across RTL/LTR).

---

## 3. Strict RTL & LTR Mirroring Rules

Banlis is **Arabic-first (`ar-SA`, RTL)**. Every component must be engineered with logical directional properties—never hardcoded `left`/`right`.

| UI Element | Arabic (`ar-SA` — RTL) | English (`en-SA` — LTR) | Implementation Rule |
|---|---|---|---|
| **Layout Flow** | Right-to-Left (`dir="rtl"`, `I18nManager.forceRTL(true)`) | Left-to-Right (`dir="ltr"`, `I18nManager.forceRTL(false)`) | Use Tailwind `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-0`, `end-0`, `text-start` |
| **Back Arrow Icon** | Points **Right (`→`)** on top-right | Points **Left (`←`)** on top-left | Mirror directional chevron/arrow icons (`scaleX: -1` in RTL or `I18nManager.isRTL` icon swap) |
| **Forward / Drill-in Chevron** | Points **Left (`‹`)** on trailing edge | Points **Right (`›`)** on trailing edge | Never mirror `×` close, `+` add, `✓` check, or clock icons |
| **Bottom Tab Bar Order** | Right-to-Left: `[الرئيسية \| بحث \| طلباتي \| المحفظة \| حسابي]` | Left-to-Right: `[Home \| Search \| Orders \| Wallet \| Profile]` | Tab 1 (`Home`) sits on the **starting edge** (Right in AR, Left in EN) |
| **Horizontal Carousels** | Starts on **Right**, scrolls **Leftward** | Starts on **Left**, scrolls **Rightward** | Native `FlatList` / CSS flex row automatically reverses with `dir="rtl"` |
| **Status Stepper** | Progress flows **Right → Left** | Progress flows **Left → Right** | Step 1 on Right in AR; progress bar fill animates from `start` to `end` |
| **Phone Numbers & OTPs** | Always **LTR** (`+966 55 123 4567`) inside RTL layout | Always **LTR** (`+966 55 123 4567`) | Wrap phone, OTP boxes, promo codes, IBAN, and URLs in `dir="ltr"` / `writingDirection: 'ltr'` |
| **Map & Media Controls** | Map pins, compass, play/pause stay **unmirrored** | Stay **unmirrored** | Only overlay drawers/cards on top of map respect RTL text alignment |
| **Swipe-to-Accept (Rider)** | Thumb slides **Right → Left** (or explicitly labeled RTL track) | Thumb slides **Left → Right** | Match natural thumb sweep; clearly render directional chevrons inside track |

---

## 4. Customer Mobile App — Screen Inventory, Flows & Wireframes

### 4.1 Screen Inventory (`C-01` to `C-12`)
| ID | Screen Name (EN / AR) | Route / Type | Primary Goal |
|---|---|---|---|
| `C-01` | Splash & Onboarding / شاشة البداية والترحيب | Stack Screen | Brand load, AR/EN language pick, value slides, permissions prime |
| `C-02` | +966 Phone OTP Login / تسجيل الدخول برقم الجوال | Stack Screen | Fast KSA mobile auth (`+966 5X`) + Guest browsing fallback |
| `C-03` | Delivery Location Picker / تحديد عنوان التوصيل | Modal / Full Screen | GPS pin drop, Saudi National Address fields, Home/Work saved list |
| `C-04` | Home Discovery Feed / الرئيسية | Tab 1 (`Home`) | Address bar, search, categories, promos, HungerStation-style merchant feed |
| `C-05` | Search & Filters / البحث والتصفية | Tab 2 (`Search`) | Keyword/cuisine search, sort & dietary/fee filter sheet |
| `C-06` | Merchant Storefront & Menu / صفحة المتجر والقائمة | Stack Screen | Store header, sticky menu tabs, dish cards, quick-add, promo strip |
| `C-07` | Item Detail & Modifiers / تفاصيل الصنف والإضافات | Bottom Sheet (90%) | Size/spice/add-on rules, SFDA kcal, special note, dynamic SAR CTA |
| `C-08` | Cart & Checkout / السلة وإتمام الطلب | Stack Screen | Cart edits, upsells, schedule/pickup, Apple Pay/Mada/STC Pay/COD, 15% VAT |
| `C-09` | Live Order Tracking / تتبع الطلب المباشر | Stack Screen | Real-time courier map, animated stepper, ETA, call/chat, VAT receipt |
| `C-10` | Orders History & Reorder / طلباتي وإعادة الطلب | Tab 3 (`Orders`) | Active orders banner, past orders, 1-tap reorder, dual rating modal |
| `C-11` | Wallet & Vouchers / المحفظة والقسائم | Tab 4 (`Wallet`) | SAR balance, top-up, promo vouchers, Banlis Plus VIP |
| `C-12` | Profile & Language Switch / حسابي والإعدادات | Tab 5 (`Profile`) | AR/EN toggle, saved addresses, payment cards, help & legal |

### 4.2 Core Customer User Flow (Mermaid)
```mermaid
flowchart TD
    C01["C-01: Splash & Language (AR/EN)"] --> C03Check{"Saved Address Exists?"}
    C03Check -->|No| C03["C-03: Location Picker (GPS + National Address)"]
    C03Check -->|Yes| C04["C-04: Home Discovery Feed"]
    C03 --> C04
    C04 --> C05["C-05: Search & Filters"]
    C04 --> C06["C-06: Merchant Storefront"]
    C05 --> C06
    C06 -->|"Tap Dish"| C07["C-07: Item Modifier Sheet"]
    C07 -->|"Add to Cart"| C06
    C06 -->|"View Cart Bar"| C08Check{"Authenticated?"}
    C08Check -->|No| C02["C-02: +966 Phone OTP Login"]
    C02 --> C08["C-08: Cart & Checkout (Mada / Apple Pay / STC Pay / COD + 15% VAT)"]
    C08Check -->|Yes| C08
    C08 -->|"Place Order"| C09["C-09: Live Order Tracking & Courier Map"]
    C09 -->|"Delivered"| C10["C-10: Orders History & Dual Rating"]
```

---

### 4.3 Detailed Customer Wireframes (Arabic RTL Primary Reference)

#### `C-01`: Splash & Onboarding (شاشة البداية والترحيب)
- **Layout:** Clean `#E03E00` → `#FF5714` gradient splash (1.2s) transitioning into 3-slide onboarding with top language switch pill (`العربية | EN`) so users can switch before signing in.
- **States:** Auto-skip to `C-04` for returning users; permission priming card explains GPS ("لتوصيل طلبك لباب بيتك بدقة") before triggering OS prompt.

```text
+------------------------------------------+
| [EN / العربية]             تخطي (Skip)   |
|                                          |
|          +--------------------+          |
|          |   Illustration:    |          |
|          |  Fast KSA Courier  |          |
|          |   & Warm Meals     |          |
|          +--------------------+          |
|                                          |
|        كل اللي تشتهيه.. يوصلك أسرع       |
|   مطاعم، قهوة، مقاضي، وصيدليات في مكان   |
|                 واحد                     |
|                                          |
|               ( •  ○  ○ )                |
|                                          |
|  +------------------------------------+  |
|  |       ابدأ الآن (Get Started)       |  |  <- #E03E00, h=52px, r=12px
|  +------------------------------------+  |
|         تصفح كضيف (Browse as Guest)       |
+------------------------------------------+
```

#### `C-02`: +966 Phone OTP Login (تسجيل الدخول برقم الجوال)
- **Rules:** Phone input MUST enforce `dir="ltr"` and `keyboardType="phone-pad"`. Strip leading `0` automatically if user enters `055...` → `+966 55...`.
- **OTP Screen:** 4-digit (or 6-digit) auto-read SMS boxes (`textContentType="oneTimeCode"` iOS / SMS Retriever Android) in `dir="ltr"`, 45s tabular countdown before "إعادة إرسال الرمز / Resend Code" activates.
- **Error State:** Red `#991B1B` inline helper below OTP boxes (`الرمز غير صحيح، متبقي محاولتان`) + shake animation.

```text
Step A: Phone Input                        Step B: OTP Verification
+------------------------------------------+ +------------------------------------------+
|                                   [→]    | |                                   [→]    |
|  أهلاً بك في بانليس                      | |  تأكيد رقم الجوال                        |
|  أدخل رقم جوالك السعودي للمتابعة         | |  أرسلنا رمز التحقق إلى +966 55 123 4567  |
|                                          | |  [تغيير الرقم]                           |
|  رقم الجوال                              | |                                          |
|  +------------------------------------+  | |     +----+  +----+  +----+  +----+       |
|  | 🇸🇦 +966 | 55 123 4567              |  | |     | 4  |  | 8  |  | 2  |  | _  |       |
|  +------------------------------------+  | |     +----+  +----+  +----+  +----+       |
|  (LTR forced inside box, tabular nums)   | |     (Boxes strictly LTR left-to-right)    |
|                                          | |                                          |
|  بالمتابعة أنت توافق على الشروط والخصوصية| |  إعادة إرسال الرمز خلال 00:38             |
|                                          | |                                          |
|  +------------------------------------+  | |  +------------------------------------+  |
|  |         إرسال رمز التحقق           |  | |  |         تأكيد ودخول                |  |
|  +------------------------------------+  | |  +------------------------------------+  |
+------------------------------------------+ +------------------------------------------+
```

#### `C-03`: Delivery Location Picker (تحديد عنوان التوصيل)
- **KSA Specifics:** Supports interactive Riyadh/Jeddah/Dammam GPS map pin (center pin stays fixed while map pans for effortless 1-handed adjustment), autocomplete search, saved address presets (**المنزل Home**, **العمل Work**, **استراحة / آخر**), and optional **Saudi National Address (العنوان الوطني)** fields (Short Address e.g. `RRRD2929`, Building No., Floor/Apt, District/الحي, Delivery Note e.g. "اتركه عند الحارس").
- **Edge State:** Out-of-zone banner (`عذراً، هذا الموقع خارج نطاق التغطية حالياً — جرب حي الملقا أو العليا`) disables Confirm button until inside active geofence.

```text
+------------------------------------------+
| [×]      تحديد موقع التوصيل              |
| +--------------------------------------+ |
| | 🔍 ابحث عن الحي، الشارع، أو العنوان  | |
| +--------------------------------------+ |
| +--------------------------------------+ |
| |            [MAP CANVAS]              | |
| |       شارع أنس بن مالك — الملقا      | |
| |                 📍                   | |
| |        (اسحب الخريطة لتحديد الموقع)  | |
| |                             [🎯 GPS] | |
| +--------------------------------------+ |
| === Bottom Sheet ======================= |
| 📍 حي الملقا، الرياض (تغطية ممتازة ✓)   |
| العناوين المحفوظة:                       |
| [🏠 المنزل]  [💼 العمل]  [+ عنوان جديد]  |
|                                          |
| تفاصيل العنوان الوطني (اختياري/موصى به): |
| [الحي: الملقا        ] [رقم المبنى: 2929]|
| [الشقة/الدور: 4      ] [العنوان المختصر] |
| [ملاحظات للمندوب: اتصل عند الوصول      ] |
| +--------------------------------------+ |
| |       تأكيد موقع التوصيل            | |
| +--------------------------------------+ |
+------------------------------------------+
```

#### `C-04`: Home / Discovery Feed (الشاشة الرئيسية)
- **Design Reference:** Stitch Screen `projects/198428719167064388/screens/8fa950500f2f4ff092fe6aa06f7ddb3b`.
- **Hierarchy (Top to Bottom, RTL):**
  1. **Sticky Address Header:** Right side: `التوصيل إلى: حي الملقا، الرياض ▾` (tapping opens `C-03`); Left side: Notification Bell + `بلس Plus` badge.
  2. **Search Trigger Bar:** Tapping pushes `C-05` (`ابحث عن مطعم، قهوة، أو مقاضي...`).
  3. **Verticals / Category Chips:** `مطاعم` (Restaurants), `قهوة` (Coffee), `بقالة` (Grocery), `صيدلية` (Pharmacy), `ورود وهدايا` (Gifts) — horizontal RTL scroll.
  4. **Promo Carousel:** 16:7 rounded banner cards (`خصم ٢٥٪ على أول طلب — BANLIS25`) with pagination dots.
  5. **Quick Filter Strip:** `توصيل مجاني`, `الأعلى تقييماً 4.5+`, `الأسرع`, `عروض اليوم`.
  6. **Merchant Feed Cards (HungerStation-style High Density):**
     - `16:9` cover image with top-start promo tag (`خصم 20%`) and top-end status badge (`مفتوح` / `مزدحم +15د` / `مغلق يفتح 4م`).
     - Overlapping `48×48` merchant logo avatar on bottom-start edge of cover.
     - Row 1: Merchant Name (`شاورمر — الملقا`) + Rating Pill (`★ 4.8 (1.2k)`).
     - Row 2: Cuisine tags (`شاورما • وجبات سريعة`) • Price tier (`ر.س ر.س`).
     - Row 3 (Tabular metadata bar): `🕒 20-30 د` | `🛵 توصيل مجاني` (or `9 ر.س`) | `الحد الأدنى 25 ر.س`.
  7. **Floating Active Order / Cart Pill** (if active) above **RTL Bottom Tab Bar**.

```text
+------------------------------------------+
| [🔔] [👑 بلس]   التوصيل إلى: حي الملقا ▾ |
| +--------------------------------------+ |
| | 🔍 ابحث عن مطعم، قهوة، أو مقاضي...   | |
| +--------------------------------------+ |
| [🍔 مطاعم] [☕ قهوة] [🛒 بقالة] [💊 صيدلية] |
|                                          |
| +--------------------------------------+ |
| | 🔥 خصم ٢٥٪ على أول طلب  | BANLIS25  | |
| +--------------------------------------+ |
| [توصيل مجاني] [الأسرع] [★ 4.5+] [عروض]  |
|                                          |
| مطاعم قريبة منك (Nearby)                 |
| +--------------------------------------+ |
| | [  16:9 Food Photo  ]   [خصم 20%]    | |
| | (Logo)                  [مفتوح ✓]    | |
| | شاورمر — الملقا          ★ 4.8 (1.2k)| |
| | شاورما • وجبات سريعة                 | |
| | 🕒 20-30 د • 🛵 مجاني • أدنى 25 ر.س  | |
| +--------------------------------------+ |
| +--------------------------------------+ |
| | [  16:9 Food Photo  ]   [توصيل سريع] | |
| | (Logo)                  [مفتوح ✓]    | |
| | هاف مليون — العليا       ★ 4.9 (890) | |
| | قهوة مختصة • حلى                     | |
| +--------------------------------------+ |
| +--------------------------------------+ |
| | 🛒 لديك طلب قيد التحضير • تتبع الآن ←| | <- Floating Pill
| +--------------------------------------+ |
| [ حسابي | المحفظة | طلباتي | بحث | الرئيسية ]| <- RTL Tab Bar
+------------------------------------------+
```

#### `C-05`: Search & Filters (البحث والتصفية)
- **Features:** Instant auto-focus search input, recent searches chips with clear `×`, trending KSA items (`شاورما`, `قهوة مختصة`, `مقاضي`, `بروستد`), unified results tabs (`المطاعم والمتاجر` | `الأصناف`), and comprehensive Filter Bottom Sheet:
  - **Sort By (Radio):** موصى به (Recommended), الأسرع توصيلاً (Fastest), الأعلى تقييماً (Top Rated), أقل رسوم توصيل (Lowest Delivery Fee).
  - **Filters (Multi-select):** توصيل مجاني فقط, خصومات وعروض, مفتوح الآن, يقبل الدفع عند الاستلام (COD).
  - **Cuisine & Price Range:** `ر.س` / `ر.س ر.س` / `ر.س ر.س ر.س`.
- **Empty State:** Friendly illustration + "لم نجد نتائج لـ 'X' — جرب البحث باسم حي أو صنف آخر" + Reset Filters CTA.

#### `C-06`: Merchant Storefront & Menu (صفحة المتجر والقائمة)
- **Behavior:** Collapsible hero header pins merchant name + search-in-menu icon + favorite heart + Share at top on scroll. Sticky horizontal category tabs (`الأكثر مبيعاً`, `الوجبات`, `السندويشات`, `المشروبات`) sync automatically with scroll position.
- **Dish Row Card:** `88×88` rounded-lg photo on trailing edge (Left in RTL), Dish Title + SFDA Calories (`640 سعرة`) + short 2-line description + SAR price (`28.00 ر.س`) + `+ إضافة` button (or live quantity pill `[- 2 +]` if item has no required modifiers). Out-of-stock items show `نفذت الكمية` badge at 50% opacity and disabled button.
- **Sticky Bottom Cart Bar:** `#E03E00` bar showing item count badge, `"عرض السلة (View Cart)"`, and tabular subtotal (`84.50 ر.س`).

```text
+------------------------------------------+
| [♡] [🔍] [↗]   (Hero Cover)        [→]   |
|              (Store Logo)                |
|  شاورمر — الملقا            [معلومات ⓘ]  |
|  ★ 4.8 (1.2k) • 20-30 د • التوصيل 0 ر.س |
|  [🏷️ خصم 20% عند الطلب بـ 60 ر.س فأكثر]  |
|------------------------------------------|
| [الأكثر مبيعاً] [الوجبات] [الصوصات] [مشروبات]| <- Sticky Tabs
|------------------------------------------|
| الأكثر مبيعاً (Best Sellers)             |
| +--------------------------------------+ |
| | [صورة]  وجبة شاورما عربي دبل         | |
| | [88x88] 12 قطعة مع بطاطس وثوم        | |
| |         🔥 780 سعرة حرارية           | |
| |         34.00 ر.س         [ + إضافة ]| |
| +--------------------------------------+ |
| +--------------------------------------+ |
| | [صورة]  شاورما كلاسيك دجاج           | |
| | [88x88] 🔥 420 سعرة حرارية           | |
| |         14.00 ر.س        [ -  2  + ] | |
| +--------------------------------------+ |
| +--------------------------------------+ |
| | 🛒  3 أصناف | عرض السلة    62.00 ر.س | | <- Sticky Cart Bar
| +--------------------------------------+ |
+------------------------------------------+
```

#### `C-07`: Item Detail & Modifier Bottom Sheet (تفاصيل الصنف والإضافات)
- **Validation UX:** Required modifier groups show red/orange pill (`مطلوب • اختر 1`) that turns green (`✓ تم الاختيار`) as soon as satisfied. Attempting to tap Add while missing a required group smoothly scrolls to that group and pulses its header.
- **Modifier Types:**
  - Single-select Radio (`الحجم / Size`: عادي, دبل +8.00 ر.س)
  - Single-select Pills (`مستوى الحرارة / Spice Level`: عادي, وسط, سبايسي)
  - Multi-select Checkboxes (`إضافات اختيارية / Add-ons` max 4: جبن شيدر +3.00 ر.س, ثوم إضافي +2.00 ر.س, بدون مخلل)
  - Special Instructions (`ملاحظات للمطبخ` — 140 char limit)
- **Sticky Footer:** Quantity stepper `[- 1 +]` + full-width CTA `إضافة للسلة — 45.00 ر.س` (dynamically sums base + modifiers × qty).

#### `C-08`: Cart & Checkout (السلة وإتمام الطلب)
- **Key KSA Features:**
  - **Mode Toggle:** `توصيل (Delivery)` vs `استلام من الفرع (Self-Pickup — 0 SAR delivery)`.
  - **Timing Toggle:** `في أقرب وقت (ASAP: 25-35 دقيقة)` vs `جدولة لاحقاً (Schedule Today/Tomorrow 30-min slots)`.
  - **Horizontal Upsell Row ("أكمل طلبك بـ"):** 1-tap add drinks/desserts/sauces directly inside cart.
  - **Promo Code Input:** Inline apply button with instant success discount line or clear error (`الكود منتهي الصلاحية` / `الحد الأدنى 50 ر.س`).
  - **Payment Selector (KSA Priority Order):**
    1. **Apple Pay** (default on iOS when available — 1-tap black/native button)
    2. **Mada (مدى)** (saved card or tokenized new card via Moyasar/HyperPay/Tap)
    3. **STC Pay** (mobile number / OTP wallet authorization)
    4. **Visa / Mastercard**
    5. **Cash on Delivery — الدفع عند الاستلام (COD)** (shows small COD fee if applicable, disabled above store COD limit e.g. >300 SAR with clear explanation)
    6. **Banlis Wallet Toggle:** `استخدام رصيد المحفظة (25.00 ر.س متاح)` combinable with card/Apple Pay.
  - **Itemized SAR + 15% VAT Summary (ZATCA Aligned):**
    - Explicitly displays pre-VAT subtotal, **15% VAT (`ضريبة القيمة المضافة 15%`)**, delivery fee, discount, and VAT-inclusive grand total.

```text
+------------------------------------------+
| [مسح]        إتمام الطلب            [→]  |
|------------------------------------------|
| [ 🛵 توصيل ]         [ 🏪 استلام من الفرع ]|
| 📍 حي الملقا، شارع أنس بن مالك   [تغيير] |
| 🕒 التوصيل: الآن (25-35 د)       [جدولة] |
|------------------------------------------|
| طلبك من: شاورمر — الملقا                 |
| • وجبة شاورما دبل (ثوم إضافي)   37.00 ر.س|
|   [- 1 +]                       [تعديل]  |
| • بيبسي دايت (×2)               10.00 ر.س|
|   [- 2 +]                                |
|                                          |
| أكمل طلبك بـ (People Also Added):        |
| [🥤 كولا 5 ر.س +] [🍟 بطاطس 9 ر.س +]     |
|------------------------------------------|
| 🏷️ كود الخصم: [ BANLIS25    ] [ تطبيق ]  |
|------------------------------------------|
| طريقة الدفع:                             |
| (●)  Apple Pay                          |
| ( ) 💳 مدى / بطاقة ائتمانية •••• 4821    |
| ( ) 📱 STC Pay                           |
| ( ) 💵 الدفع عند الاستلام (COD)          |
| [✓] خصم رصيد المحفظة المتاح (15.00 ر.س)  |
|------------------------------------------|
| ملخص الفاتورة (تقرير ضريبي 15%):        |
| المجموع قبل الضريبة          73.48 ر.س   |
| ضريبة القيمة المضافة (15%)   11.02 ر.س   |
| رسوم التوصيل                  9.00 ر.س   |
| الإجمالي (شامل الضريبة)      93.50 ر.س   |
|------------------------------------------|
| +--------------------------------------+ |
| |   تأكيد ودفع الآن  •  93.50 ر.س      | |
| +--------------------------------------+ |
+------------------------------------------+
```

#### `C-09`: Live Order Tracking (تتبع الطلب المباشر)
- **Live Map Canvas (Top 45%):** Shows merchant pin, customer pin, live moving rider icon with heading rotation, and polyline route. Recenter button on trailing bottom corner.
- **Animated RTL Stepper:** 4 steps flowing Right → Left: `تم التأكيد ✓` → `قيد التحضير 🔥` → `المندوب بالطريق 🛵` → `تم التوصيل 🎉`.
- **ETA Hero:** Tabular countdown `الوصول المتوقع خلال 12 دقيقة (06:42 م)` + 4-digit **Delivery Confirmation PIN** (`رمز التسليم: 4920`) when required for high-value/prepaid orders.
- **Courier Card:** Photo, name (`فهد العتيبي`), rating (`4.9 ★`), masked Call button (`اتصال`), and bilingual In-App Chat (`محادثة` with quick Arabic/English chips: `"أنا عند الباب"`, `"اتركه عند الاستقبال"`, `"يرجى الاتصال"`).
- **Digital VAT Receipt Modal:** Accessible via `عرض الفاتورة الضريبية (15% VAT)` button, displaying Order `#BNL-8492`, Merchant VAT Reg No., itemized lines, 15% VAT total, and ZATCA QR code block.

#### `C-10`: Orders History & Reorder (طلباتي وإعادة الطلب)
- **Segmented Control:** `الطلبات الحالية (Active)` | `الطلبات السابقة (Past)`.
- **1-Tap Reorder:** Validates merchant open status & item availability; if an item is unavailable, shows clean dialog `"صنف واحد غير متوفر حالياً، هل تريد إضافة باقي الأصناف (3) للسلة؟"`.
- **Post-Delivery Dual Rating Modal:** Triggers gently once after delivery: 1–5 stars for **المطعم/الطلب** + 1–5 stars for **المندوب** + optional quick tags (`سريع`, `تغليف ممتاز`, `أكل ساخن`).

#### `C-11`: Wallet & Vouchers (المحفظة والقسائم)
- **Hero Balance Card:** `#0B5D4B` Emerald card showing `رصيدك الحالي: 45.00 ر.س` + `شحن الرصيد (Top-up via Apple Pay / Mada)` + `Banlis Plus` banner (`توصيل مجاني غير محدود مقابل 19 ر.س/شهر`).
- **Vouchers & Ledger:** Input to redeem gift/promo voucher + chronological debit/credit/refund list with tabular SAR amounts (`+25.00 ر.س استرجاع طلب #BNL-8102`).

#### `C-12`: Profile & Language Switch (حسابي والإعدادات)
- **Live Language Switcher:** Prominent toggle `اللغة / Language: [ العربية (RTL) | English (LTR) ]` with confirmation toast explaining smooth layout direction reload.
- **Menu Rows:** العناوين المحفوظة, طرق الدفع, المفضلة, الدعم الفني والتذاكر (Live Help), الشروط والأحكام (ZATCA/Privacy), تسجيل الخروج.

---

## 5. Rider / Courier Mobile App — Key Screens & Flows

Designed for **one-handed motorcycle/car operation**, high outdoor daylight contrast AND automatic/toggleable **Dark Night Shift Mode (`#0B0F17`)**, and oversized safety touch targets (`≥ 52px`).

### 5.1 Rider Screen Inventory & Flow (`R-01` to `R-05`)
```mermaid
flowchart LR
    R01["R-01: Online/Offline & Demand Map"] -->|"Offer Pushed"| R02["R-02: Job Offer (30s Countdown)"]
    R02 -->|"Slide to Accept"| R03["R-03: Navigate & Confirm Pickup"]
    R02 -->|"Decline / Timeout"| R01
    R03 -->|"Picked Up (PIN/Photo)"| R04["R-04: Deliver, POD & Collect COD"]
    R04 -->|"Completed"| R05["R-05: Earnings & Cash Ledger"]
    R05 --> R01
```

#### `R-01`: Go Online / Offline & Heatmap
- **Top Status Pill:** Prominent `غير متصل (Offline)` grey pill vs `متاح للطلبات (Online)` glowing Emerald `#0B5D4B` toggle switch.
- **Demand Map:** Color-coded surge hexagons in Riyadh/Jeddah/Dammam (`+5.00 ر.س بونص وقت الذروة`).
- **Bottom Summary Strip:** `أرباح اليوم: 148.50 ر.س` | `الطلبات: 7` | `التقييم: 4.92 ★` | **COD Cash Limit Indicator:** `النقد المحصّل: 185 / 500 ر.س`.

#### `R-02`: Incoming Job Offer (عرض طلب جديد)
- **Urgency UX:** Full-screen high-contrast overlay + looping distinct chime + haptic pulse.
- **Radial Countdown Ring:** `00:28` tabular countdown.
- **Clear Unit Economics (Before Accepting):**
  - Guaranteed Payout: **`22.50 ر.س`** (Base `16.00` + Distance `4.50` + Peak `+2.00`).
  - Payment Warning Pill: **`💵 الدفع عند الاستلام: تحصيل 94.00 ر.س`** (Amber/Red badge) OR **`✓ مدفوع إلكترونياً (لا تحصل نقد)`** (Emerald badge).
  - Route Preview: `الاستلام: شاورمر — الملقا (1.4 كم)` → `التسليم: حي الياسمين (4.2 كم)`.
- **Actions:** `رفض (Decline)` top corner + full-width **Slide-to-Accept** track (`اسحب لقبول الطلب ◀◀◀` in RTL) to prevent accidental taps while riding.

```text
+------------------------------------------+
| [رفض ✕]                 عرض طلب جديد (28s)|
|                                          |
|      +----------------------------+      |
|      |   أرباحك المضمونة:         |      |
|      |       22.50 ر.س            |      |
|      |  💵 تحصيل نقدي: 94.00 ر.س  |      |
|      +----------------------------+      |
|                                          |
|  1️⃣ الاستلام (1.4 كم • 5 د)              |
|     شاورمر — طريق أنس بن مالك، الملقا    |
|     -----------------------------------  |
|  2️⃣ التسليم (4.2 كم • 11 د)              |
|     حي الياسمين — شارع الثمامة           |
|                                          |
|  [  ◀◀◀   اسحب لقبول الطلب   (Accept)  ] | <- 56px height
+------------------------------------------+
```

#### `R-03`: Navigation & Pickup Confirmation
- **Top Strip:** Order `#BNL-8492` • `حالة المطعم: قيد التحضير` → flips to `جاهز للاستلام!`.
- **1-Tap External Nav:** `فتح في خرائط جوجل / Apple Maps` button.
- **Order Checklist:** Item count (`3 أصناف — تأكد من وجود المشروبات`), merchant notes, `وصلت للمطعم (Arrived)` → `تأكيد الاستلام (Confirm Pickup)` (requires 4-digit Merchant Code OR receipt photo).

#### `R-04`: Drop-off, Proof of Delivery (POD) & COD Collection
- **Customer Block:** Customer first name + Masked Call + Quick Chat + Delivery Note (`اتركه عند الباب` / `الدور الثالث شقة 8`).
- **Explicit COD Collection Guardrail (Critical KSA Flow):**
  - If COD order: Before `تم التسليم (Complete Delivery)` activates, rider sees high-contrast modal:
    `المبلغ المطلوب تحصيله من العميل: 94.00 ر.س` + quick calculator (`استلمت 100 ر.س ← الباقي للعميل: 6.00 ر.س`) + checkbox `[✓] تم استلام المبلغ نقداً بالكامل`.
- **Proof of Delivery:** Camera capture (`تصوير الطلب عند الباب`) or Customer 4-digit Delivery PIN entry.

#### `R-05`: Earnings Summary & Cash Settlement
- **Breakdown:** Daily & Weekly charts + itemized trip list (Trip Fee + Surge + Customer Tip).
- **COD Cash-on-Hand Ledger:** Shows current cash owed to Banlis (`279.00 / 500.00 ر.س الحد الأقصى`). If >80% of cap, shows amber warning: `اقتربت من حد النقد — سدد عبر مدى أو STC Pay لمواصلة استلام طلبات الكاش`.

---

## 6. Merchant Portal (Web/Tablet) — Key Screens & Flows

Responsive Next.js portal optimized for **10"–13" Kitchen Tablets (Landscape)** and **Desktop Monitors**, with **Arabic RTL primary** and instant EN switch.

### 6.1 Merchant Screen Inventory & Flow (`M-01` to `M-04`)
- **Design Reference:** Stitch Screen `projects/198428719167064388/screens/a8fa4797f6304313b06205115e45c831`.

#### `M-01`: Live Incoming Orders Kanban + Audio Alert
- **Persistent Top Utility Bar:**
  - Store & Branch Switcher (`شاورمر — فرع الملقا ▾`)
  - Master Availability Toggle: **`مفتوح للطلبات (Open)`** `#0B5D4B` | **`متوقف مؤقتاً (Paused)`** `#991B1B`
  - Quick Pause Button: `إيقاف مؤقت 15د / 30د`
  - Audio Alert Toggle: **`🔔 التنبيه الصوتي مفعّل`** (loops chime until all `New Orders` are accepted/rejected; browser autoplay unlock banner if muted).
- **3-Column Kanban Board (Flows Right → Left in RTL):**
  1. **طلبات جديدة (`New Orders`)** — Red/Orange top accent border, live SLA accept countdown (`01:45`), Order `#BNL-8492`, Pickup/Delivery badge, full item list with **bold highlighted modifiers** (`بدون ثوم`, `سبايسي`), customer allergy note banner, SAR total (`84.50 ر.س`), and `قبول (Accept)` + `رفض (Reject)` buttons.
  2. **قيد التحضير (`Preparing`)** — Prep timer progress bar (`متبقي 8 دقائق`), `طباعة الفاتورة (Print Thermal 80mm)`, primary CTA `جاهز للاستلام (Mark Ready)`.
  3. **بانتظار المندوب (`Ready for Pickup`)** — Assigned courier info (`المندوب فهد • سيصل خلال 3 د`), 4-digit Handover PIN (`8241`), `تم التسليم للمندوب (Handed Over)`.

```text
+----------------------------------------------------------------------------------+
| [بانليس للتجار]  فرع: الملقا ▾ | [🔔 الصوت مفعّل] | [⏸ إيقاف 15د] | [● مفتوح]  |
+------------------------+---------------------------+-----------------------------+
|  طلبات جديدة (3)       |  قيد التحضير (4)          |  بانتظار المندوب (2)        |
+------------------------+---------------------------+-----------------------------+
| +--------------------+ | +-----------------------+ | +-------------------------+ |
| | #BNL-8492  ⏱ 01:45 | | | #BNL-8488   ⏱ 08:12   | | | #BNL-8481  [جاهز ✓]     | |
| | 🛵 توصيل  •  84.50 | | | 2× وجبة عربي دبل      | | | المندوب: فهد العتيبي    | |
| | • 1× شاورما دبل    | | |   + ثوم إضافي         | | | يصل خلال 3 دقائق       | |
| |   [بدون مخلل]      | | | • 1× كولا             | | | رمز التسليم: [ 8241 ]   | |
| | • 2× بيبسي         | | |                       | | |                         | |
| | [رفض]  [ قبول ✓ ]  | | | [🖨 طباعة] [جاهز ✓]  | | | [ تأكيد تسليم المندوب ] | |
| +--------------------+ | +-----------------------+ | +-------------------------+ |
+------------------------+---------------------------+-----------------------------+
```

#### `M-02`: Accept / Prep-Time / Reject Modal
- **Accept Flow:** Opens quick prep-time picker: `[ 10 د ] [ 15 د (افتراضي) ] [ 20 د ] [ 30 د ] [ 45 د ]` + Confirm button.
- **Reject Flow (Protected against accidental taps):** Requires selecting reason:
  - `صنف غير متوفر حالياً` (prompts 1-tap checkbox: `"إخفاء الصنف تلقائياً لباقي اليوم؟"`)
  - `ضغط عالي في المطبخ` (suggests toggling Busy Mode instead)
  - `المتجر يغلق قريباً`
  - `مشكلة تقنية`

#### `M-03`: Menu & Modifier Manager
- **Split View:** Left/Start panel = Categories (`الوجبات`, `المشروبات`) with drag-to-reorder; Main panel = Items table/cards with **instant 1-tap Available/Out-of-Stock switch** (syncs to Customer app in <3s).
- **Item Editor Drawer:** Bilingual fields (`الاسم بالعربية` + `English Name`), Description (AR/EN), Price (`SAR`), **SFDA Calories (`kcal`)**, Prep Time override, Image upload (1:1 & 16:9 crop preview), and Reusable Modifier Groups link (`أحجام`, `صوصات`, `درجة الحرارة`).

#### `M-04`: Store Hours, Busy Mode & Pause Toggle
- **Weekly Schedule Grid:** Supports KSA **split shifts** (e.g., `11:00 AM – 03:30 PM` & `04:30 PM – 02:00 AM` for Friday prayers / late Riyadh dining).
- **Busy Mode Toggle:** Adds configurable `+15 min` or `+25 min` to customer-facing ETA without rejecting orders.
- **Pause Durations:** `15 دقيقة`, `30 دقيقة`, `ساعة واحدة`, `حتى نهاية اليوم` with auto-resume countdown banner.

---

## 7. Super Admin Ops Dashboard (Web) — Key Screens & Flows

Designed for **Desktop Operations & Finance Teams (`1280px+`)**, with full AR/EN support, dense tabular numbers, and audit-safe confirmation modals for destructive/financial actions.

### 7.1 Admin Screen Inventory (`A-01` to `A-05`)

#### `A-01`: Live Ops Map & City Pulse
- **Top City Selector:** `الكل (KSA)` | `الرياض` | `جدة` | `الدمام / الخبر`.
- **KPI Strip (4 Cards):** `الطلبات النشطة الآن (412)` | `المندوبين المتصلين (189)` | `متوسط زمن التوصيل (28.4 د)` | `تنبيهات SLA متأخرة (7 🔴)`.
- **Full-Bleed Interactive Map:** Toggleable layers: Active Orders, Online Idle Riders (Emerald), Busy Riders (Orange), High-Wait Restaurants (Red ring), Delivery Zone Polygons. Clicking any marker opens a right-side quick inspector drawer without leaving the map.

#### `A-02`: Orders Monitor & Intervention Console
- **Filter Bar:** Order ID, Customer phone (`+966`), Merchant, Rider, Status (`Pending`, `Preparing`, `Picked Up`, `Delayed >45m`, `Cancelled`), Payment Method (`Apple Pay`, `Mada`, `STC Pay`, `COD`).
- **Action Drawer per Order:**
  - Full event timeline with exact timestamps (`Created → Merchant Accepted → Rider Assigned → Picked Up → Delivered`).
  - **Ops Interventions (with mandatory Reason & Audit Log):**
    - `إعادة تعيين مندوب (Reassign Rider)`
    - `إلغاء وتجميد (Force Cancel + Auto Refund)`
    - `تعويض / استرجاع جزئي (Partial Refund to Wallet or Original Card)`

#### `A-03`: Merchant Onboarding & Approval Queue
- **Tabs:** `بانتظار المراجعة (Pending - 12)` | `تعديلات مطلوبة` | `معتمد (Active)` | `معلق (Suspended)`.
- **Verification Split Screen:**
  - Left/Start: Submitted KSA Legal Docs viewer (Commercial Registration **السجل التجاري - CR**, **شهادة ضريبة القيمة المضافة 15% VAT**, **رخصة البلدية / Balady**, Bank IBAN letter).
  - Right/End: Commercial Terms form (Commission `%`, Fixed Fee per order, COD Allowed toggle, Settlement cycle Weekly/Bi-weekly) + Menu completeness checklist (min 5 items, prices & kcal check).
  - CTAs: `اعتماد وتفعيل المتجر (Approve)` | `طلب تعديل (Request Changes)` | `رفض (Reject)`.

#### `A-04`: Delivery Zones & Dynamic Fee Rules
- **Geofence Polygon Editor:** Draw/edit zone polygons directly on Riyadh/Jeddah/Dammam map (e.g., `شمال الرياض — الملقا والياسمين`).
- **Fee Rule Matrix per Zone:**
  - Base Delivery Fee (`9.00 ر.س` up to `3 km`), Extra Per-KM Rate (`1.50 ر.س/كم`), Max Delivery Radius (`12 km`).
  - Minimum Order Value (`25.00 ر.س`), Free Delivery Threshold (`99.00 ر.س`).
  - **Dynamic Surge Rules:** Weather/Heat/Peak Hour toggle (`+3.00 ر.س` or `1.25x` multiplier) with live customer preview badge.

#### `A-05`: Payouts & Financial Reconciliation
- **Tabs:** `تسويات التجار (Merchant Payouts)` | `مستحقات المندوبين (Rider Payouts & COD)` | `ملخص ضريبة القيمة المضافة (15% VAT)`.
- **Reconciliation Table:** Gross GMV, Platform Commission, Delivery Fee, 15% VAT Collected, Gateway Fees (Mada / Apple Pay / STC Pay), Net Payable (`SAR`), Status (`Scheduled` / `Paid` / `On Hold`), and CSV/Excel export + Bank Batch transfer trigger (requires 2-step Admin confirmation).

---

## 8. KSA Regulatory, Payment & Accessibility UX Checklist

1. **ZATCA 15% VAT Transparency:** Checkout (`C-08`), Order Receipt (`C-09`), and Merchant Invoices explicitly display 15% VAT (`ضريبة القيمة المضافة 15%`), Merchant/Platform VAT registration numbers, and QR receipt block.
2. **SFDA Calorie Labeling:** Menu lists (`C-06`) and Item Detail sheets (`C-07`) reserve an optional/standard calorie field (`سعرة حرارية / kcal`) to comply with Saudi Food & Drug Authority restaurant menu rules.
3. **KSA Payment Hierarchy:** Apple Pay (iOS), **Mada** (mandatory local debit rail), STC Pay, Visa/MC, and Cash on Delivery (COD) with clear cash-cap guardrails for riders.
4. **Saudi Phone & National Address UX:** `+966` fixed prefix (`dir="ltr"`), auto-strip leading `0` on `05X`, optional Saudi National Address Short Code (`4 letters + 4 digits`) + District (`الحي`).
5. **Accessibility:** Minimum `4.5:1` contrast for all body text (`#0F172A`, `#475569`, `#FFFFFF` on `#E03E00` / `#0B5D4B`), `44px+` touch targets, screen-reader labels in both Arabic and English (`accessibilityLabel`), and zero color-only status indicators (every status pill pairs color + icon/text).

---

## 9. Implementation Tokens (`tailwind.config.js` / NativeWind Ready)

```js
// banlis.tokens.js — Shared for Expo NativeWind v4 & Next.js Tailwind v4
export const banlisTheme = {
  colors: {
    brand: {
      primary: '#E03E00',       // AA 4.65:1 with #FFFFFF
      primaryBright: '#FF5714', // Highlights & map pulse
      primaryDark: '#B83200',   // Pressed & text links (5.92:1 on white)
      primarySoft: '#FFF2EC',   // Warm tint chip/banner bg
      secondary: '#0B5D4B',     // Saudi Emerald trust (7.84:1 with white)
      secondarySoft: '#E6F4F0',
      gold: '#F59E0B',
      goldSoft: '#FEF3C7',
    },
    surface: {
      canvas: '#F8FAFC',
      card: '#FFFFFF',
      subtle: '#F1F5F9',
      darkCanvas: '#0B0F17',
      darkCard: '#131924',
      darkElevated: '#1C2434',
    },
    ink: {
      primary: '#0F172A',
      secondary: '#475569',
      muted: '#64748B',
      darkPrimary: '#F8FAFC',
      darkSecondary: '#94A3B8',
    },
    border: {
      default: '#E2E8F0',
      strong: '#CBD5E1',
      dark: '#273244',
    },
    status: {
      successBg: '#DCFCE7',
      successText: '#166534',
      warningBg: '#FEF3C7',
      warningText: '#92400E',
      dangerBg: '#FEE2E2',
      dangerText: '#991B1B',
      infoBg: '#DBEAFE',
      infoText: '#1E40AF',
    },
  },
  fontFamily: {
    arabic: ['IBM Plex Sans Arabic', 'Cairo', 'sans-serif'],
    sans: ['Plus Jakarta Sans', 'IBM Plex Sans', 'sans-serif'],
  },
  borderRadius: {
    xs: '6px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '24px',
    pill: '9999px',
  },
};
```

---

## 10. Complete Google Stitch Screen Registry (`projects/198428719167064388`)

All **26 screens** across the 4 Banlis applications are rendered in Google Stitch under Design System `assets/6649238605911408887` (*Banlis KSA Design System v1.0*):

| # | Screen Title | Device | Dimensions | Stitch Screen Resource |
|---|---|---|---|---|
| 1 | Banlis (بانليس) — Home (RTL) | `MOBILE` | `780×2466` | `projects/198428719167064388/screens/8fa950500f2f4ff092fe6aa06f7ddb3b` |
| 2 | Banlis (بانليس) — Merchant Portal (RTL) | `DESKTOP` | `2560×2088` | `projects/198428719167064388/screens/a8fa4797f6304313b06205115e45c831` |
| 3 | Banlis (بانليس) — C-01 Onboarding (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/b42dd88ba4684ecb869901a1d4867f1f` |
| 4 | Banlis (بانليس) — C-02 Phone OTP Login (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/c4a128b920274200b0e620d75993519c` |
| 5 | Banlis (بانليس) — C-03 Delivery Location Picker (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/ae4219c78107468783d2ff03c293b9fa` |
| 6 | Banlis (بانليس) — C-05 Search & Filters (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/3afca24aee814d688f1c7f9e9b6eba87` |
| 7 | Banlis (بانليس) — C-06 Merchant Storefront & Menu (RTL) | `MOBILE` | `780×2462` | `projects/198428719167064388/screens/b276ced03f434a1790149aa6e95dcd87` |
| 8 | Banlis (بانليس) — C-07 Item Detail & Modifiers (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/d204433ccabb4c379a4b8deb695fd2a0` |
| 9 | Banlis (بانليس) — C-08 Cart & Checkout (RTL) | `MOBILE` | `780×2890` | `projects/198428719167064388/screens/769cba5ce1f343868b4bed0d355098ef` |
| 10 | Banlis (بانليس) — C-09 Live Order Tracking (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/c2b7dc1f92a1498ca304772dc9ce38fa` |
| 11 | Banlis (بانليس) — C-10 Orders History & Reorder (RTL) | `MOBILE` | `780×2476` | `projects/198428719167064388/screens/31522e6fd35b496cbb6aa81c0ef5f876` |
| 12 | Banlis (بانليس) — C-11 Wallet & Vouchers (RTL) | `MOBILE` | `780×1810` | `projects/198428719167064388/screens/c7972606a6d14f02b9b56e5c043441b1` |
| 13 | Banlis (بانليس) — C-12 Profile & Settings (RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/dc10a70adec74d57b51110ea4a964cea` |
| 14 | Banlis (بانليس) — Rider R-01 Go Online & Demand Heatmap (Dark RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/1a75e909bbd64d97b66330b70ac165f1` |
| 15 | Banlis (بانليس) — Rider R-02 Incoming Job Offer (Dark RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/e7444311120740489aa79b1797e858a2` |
| 16 | Banlis (بانليس) — Rider R-03 Navigation & Pickup Confirmation (Dark RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/d09686bd827a443ba81d21573f90e1f7` |
| 17 | Banlis (بانليس) — Rider R-04 Delivery, POD & COD Collection Modal (Dark RTL) | `MOBILE` | `780×1768` | `projects/198428719167064388/screens/cab4f5dae7ac45a7b60355a3cc63491c` |
| 18 | Banlis (بانليس) — Rider R-05 Earnings Summary & COD Cash Ledger (Dark RTL) | `MOBILE` | `780×2494` | `projects/198428719167064388/screens/f21d2bfbadec4d11ae095218eedee18e` |
| 19 | Banlis (بانليس) — Merchant Portal M-02 Accept / Prep-Time / Reject Order Modal (RTL) | `DESKTOP` | `2560×2048` | `projects/198428719167064388/screens/0171e24c449e48d69a65496af3e3be95` |
| 20 | Banlis (بانليس) — Merchant Portal M-03 Menu & Modifier Manager (RTL) | `DESKTOP` | `2560×2068` | `projects/198428719167064388/screens/5fc1662cabda46d986e250b9ebfba7fb` |
| 21 | Banlis (بانليس) — Merchant Portal M-04 Store Hours, Busy Mode & Pause Toggle (RTL) | `DESKTOP` | `2560×2050` | `projects/198428719167064388/screens/89badab13754430d8a776900320b37ae` |
| 22 | Banlis (بانليس) — Admin A-01 Live Ops Map & City Pulse (RTL) | `DESKTOP` | `2560×2048` | `projects/198428719167064388/screens/9f0cdfc1ecb64114994cf2a46cc0225e` |
| 23 | Banlis (بانليس) — Admin A-02 Orders Monitor & Intervention Console (RTL) | `DESKTOP` | `2560×2048` | `projects/198428719167064388/screens/f2077bf549374d828f12761051618ac1` |
| 24 | Banlis (بانليس) — Admin A-03 Merchant Onboarding & Approval Queue (RTL) | `DESKTOP` | `2560×2104` | `projects/198428719167064388/screens/77df21bdf9324b71aa49a4074e4bc4a4` |
| 25 | Banlis (بانليس) — Admin A-04 Delivery Zones & Dynamic Fee Rules (RTL) | `DESKTOP` | `2560×2062` | `projects/198428719167064388/screens/bdd1c3b3da45463a9b548727d52443ee` |
| 26 | Banlis (بانليس) — Admin A-05 Payouts & Financial Reconciliation (RTL) | `DESKTOP` | `2560×2048` | `projects/198428719167064388/screens/18937389df27427089299a58cd45e64c` |

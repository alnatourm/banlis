# Banlis (بانليس) — Infrastructure, Environment & Release Plan

**Document:** Stage 1 — Infrastructure & Toolchain Readiness
**Product:** Banlis (بانليس) — Saudi food & essentials delivery marketplace
**Owner:** OTECH DevOps (ops)
**Reviewed by:** pending — Dev Lead (@box), BIG MAMA QC
**Version:** 1.0
**Date:** 2026-12-17 (Asia/Baghdad, UTC+03:00)
**Companion document:** `docs/PRD_BANLIS_MVP.md` (v1.0, 2026-12-17)
**SOP:** OTECH Development SOP v1.0

---

## 0. Scope of this document and what was NOT done

This document records **read-only** environment inspection and the proposed infrastructure, CI/CD, third-party service, and mobile release design for Banlis.

Explicitly **not** performed in this stage:

| Not done | Reason |
|---|---|
| No global installs (JDK, Docker, Supabase CLI, gh, EAS CLI) | Awaiting Dev Lead / Project Owner approval |
| No external GitHub repository created or pushed | `alnatourm/banlis` is a proposal only |
| No Supabase project, region, or database created | Awaiting sign-off + data-residency decision (PRD §5.6) |
| No Vercel project, domain, or deployment | Awaiting sign-off |
| No EAS project, credentials, or store submissions | Awaiting sign-off + Apple/Google accounts |
| No secrets written anywhere | All values stay in Obot Vault / CI secret stores |
| No application code scaffolded | Stage 1 deliverable is this plan |

No raw credentials, connection strings, project refs, or keys appear in this file or will appear in the repository. The repository will carry `.env.example` files with **variable names only**.

---

## 1. Executive summary

**Verdict: the local machine is partially ready.** The JavaScript/TypeScript, Git, and Android SDK *foundation* is in place and usable today. Four hard blockers must be cleared before a single line of Banlis app code can be built and run locally:

1. **Java is 1.8 only** — Expo prebuild / Android Gradle requires **JDK 17** (21 acceptable). This is a hard stop for any native Android build.
2. **No Supabase CLI and no Docker** — the local Supabase stack (Postgres + PostGIS + Auth + Storage + Edge Functions) cannot run. WSL2 is present but has **no Linux distribution installed**, which Docker Desktop needs.
3. **No Android emulator image and no AVD** — `platform-tools` and `emulator` binaries exist, but there are no `system-images` and no `cmdline-tools`/`sdkmanager`, so no emulator can be created or launched. Physical device over USB/`adb` remains available.
4. **No GitHub CLI (`gh`)** — repository creation, PR automation, and release tagging will need it (or manual web work).

Two soft issues: **Node 24.15.0** is ahead of the LTS line most Expo SDK releases are validated against (pin Node 22 LTS for reproducibility), and **`ANDROID_HOME`/`JAVA_HOME` are unset** with `adb` not on `PATH`.

Everything else — pnpm workspaces, git identity, Vercel CLI, Expo via `npx`, 85.6 GB free on `C:` and 182.7 GB on `E:` — is adequate for the MVP build phase.

---

## 2. Verified local toolchain inventory

Inspected 2026-12-17 on the development machine. All values are observed output, not assumptions.

### 2.1 Host

| Item | Observed | Status |
|---|---|---|
| OS | Microsoft Windows 11 Pro (10.0.26300) | ✅ |
| CPU/RAM | 31.9 GB physical memory | ✅ ample for Metro + emulator + Docker |
| Disk `C:` | 85.6 GB free / 353.3 GB used | ⚠️ workable, watch Gradle + emulator + Docker images |
| Disk `E:` | 182.7 GB free / 309.3 GB used | ✅ preferred location for SDK caches / Gradle home |
| WSL | WSL2 enabled, **no distribution installed** | ❌ blocks Docker Desktop as-is |

### 2.2 Runtime & package management

| Tool | Version | Path | Status |
|---|---|---|---|
| Node.js | **v24.15.0** | `E:\Program Files\nodejs\node.exe` | ✅ works / ⚠️ not LTS — pin 22 LTS |
| npm | 11.12.1 | `E:\Program Files\nodejs\npm.ps1` | ✅ |
| pnpm | **10.33.0** | `%APPDATA%\npm\pnpm.ps1` | ✅ selected package manager |
| corepack | 0.34.6 | bundled with Node | ✅ can pin pnpm per repo |
| Yarn | not installed | — | ✅ not needed (pnpm chosen) |
| Watchman | not installed | — | ⚪ optional on Windows |

### 2.3 Version control

| Tool | Version | Status |
|---|---|---|
| Git | 2.56.0.windows.2 | ✅ |
| Git LFS | 3.8.0 | ✅ available if binary assets are added |
| `user.name` | `Moe` | ✅ set |
| `user.email` | `46266943+alnatourm@users.noreply.github.com` | ✅ GitHub noreply identity — correct for `alnatourm` |
| GitHub CLI (`gh`) | **not installed** | ❌ needed for repo/PR/release automation |

### 2.4 Mobile toolchain

| Tool | Version | Status |
|---|---|---|
| Expo CLI | not installed globally; `npx expo --version` → **58.1.26** | ✅ resolvable via npx (network OK) |
| EAS CLI | **not installed**; `npx eas-cli` download exceeded a 4-minute window | ⚠️ install as local devDependency, not global |
| Java (JDK) | **1.8.0_501** (`C:\Program Files (x86)\Common Files\Oracle\Java\java8path\java.exe`) | ❌ **blocker** — Gradle needs JDK 17 |
| `JAVA_HOME` | **unset** | ❌ must be set |
| Android SDK root | `C:\Users\alnat.DESKTOP-NEON832\AppData\Local\Android\Sdk` | ✅ present |
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` | **unset** | ❌ must be set |
| `adb` | 1.0.41 / 37.0.1 — at `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe` | ✅ installed, ❌ not on `PATH` |
| Android platforms | `android-36.1`, `android-37.0` | ✅ modern (API 36/37) |
| Build-tools | `36.0.0` | ✅ |
| Emulator binary | 37.1.11.0 | ✅ present |
| System images | **none** | ❌ no AVD can be created |
| AVDs | **none listed** | ❌ |
| `cmdline-tools` / `sdkmanager` | **absent** | ❌ cannot install SDK packages or accept licenses programmatically |
| Licenses | `android-sdk-license` accepted | ✅ |

> **Android build path decision:** Expo **managed workflow with EAS Build** (cloud) is the primary build path, which sidesteps most of the local JDK/Gradle burden for iOS entirely and for Android release builds. Local JDK 17 is still required for `expo prebuild` + `expo run:android` developer loops and for verifying native config changes before pushing to EAS.

### 2.5 Backend / cloud tooling

| Tool | Version | Status |
|---|---|---|
| Supabase CLI | **not installed** | ❌ needed for migrations, type generation, local stack |
| Docker | **not installed** | ❌ Supabase local stack requires it |
| `psql` | not installed | ⚪ optional (Supabase CLI covers most needs) |
| Vercel CLI | **66.6.0** (global) | ✅ |
| Other global npm packages | `@openai/codex@0.175.0`, `pnpm@10.33.0`, `vercel@66.6.0` | — |
| `~/.npmrc` | absent (no registry override) | ✅ default npm registry |

### 2.6 Readiness matrix

| Capability | Ready today? | Gap |
|---|---|---|
| TypeScript/React Native JS dev, Metro bundler | ✅ | Node pinned to 22 LTS recommended |
| Expo Go on a physical device (Android/iOS) | ✅ | none — fastest path to first screens |
| Web (Merchant/Admin) dev with Next.js + Vercel CLI | ✅ | none |
| Git branching/commits locally | ✅ | remote repo not created (by design) |
| Local Supabase (DB, auth, storage, functions) | ❌ | Supabase CLI + Docker + WSL distro |
| Android native build (`expo run:android`) | ❌ | JDK 17 + `JAVA_HOME` + `ANDROID_HOME` |
| Android emulator | ❌ | `cmdline-tools` + system image + AVD |
| iOS build locally | ❌ (impossible on Windows) | EAS Build cloud + Apple Developer account |
| EAS Build / Submit / Update | ❌ | EAS CLI + Expo account + credentials |
| GitHub repo/PR/release automation | ❌ | `gh` CLI + repo creation approval |
| CI runners | ⚪ | GitHub Actions (no local runner needed) |

---

## 3. Required environment remediation (proposed, not executed)

Ordered so that the cheapest unblock comes first. **None of this is installed yet — awaiting approval.**

| # | Action | Why | Approval needed |
|---|---|---|---|
| R1 | Install **JDK 17** (Temurin/Microsoft OpenJDK) and set `JAVA_HOME`; keep JDK 8 if other tools need it | Android Gradle / Expo prebuild | Dev Lead |
| R2 | Set `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`; add `platform-tools` and `emulator` to `PATH` | adb, emulator, Gradle SDK discovery | Dev Lead |
| R3 | Install **Android `cmdline-tools;latest`** via the SDK, then a `system-images;android-36;google_apis;x86_64` image and one AVD | Local emulator testing | Dev Lead |
| R4 | Install **Supabase CLI** (`pnpm add -D supabase` per repo, or Scoop/global) | Migrations, `db diff`, `gen types`, `db lint` | Dev Lead |
| R5 | Install **Docker Desktop** and a **WSL2 distro** (Ubuntu) | Local Supabase stack only | Dev Lead |
| R6 | Install **GitHub CLI** (`gh`) and authenticate as `alnatourm` | Repo/PR/release automation | Dev Lead + Owner |
| R7 | Pin **Node 22 LTS** via `.nvmrc` + `package.json engines` (keep 24 for other work) | Reproducible Expo builds | Dev Lead |
| R8 | Install **EAS CLI** as a repo devDependency (`pnpm add -Dw eas-cli`) | Build/submit/update automation | Dev Lead |
| R9 | Move Gradle/emulator/pnpm-store caches to `E:` | `C:` has 85.6 GB free | Dev Lead |

**Interim workaround if R4/R5 are delayed:** develop against a **hosted Supabase dev project** (separate from production) and keep migrations as SQL files in `supabase/migrations` until the local stack is available. This unblocks schema work without Docker. It does not remove the need for local parity before Stage 3.

---

## 4. Monorepo layout

**Recommendation:** single repository, **pnpm workspaces + Turborepo**, Expo (React Native) for both mobile apps, Next.js (App Router) for both web portals, shared TypeScript packages.

```text
banlis/
├─ apps/
│  ├─ customer-mobile/        # Expo RN — iOS + Android (Arabic-first)
│  ├─ rider-mobile/           # Expo RN — iOS + Android
│  ├─ merchant-web/           # Next.js — merchant/branch portal (tablet-first)
│  └─ admin-web/              # Next.js — super admin & operations console
├─ packages/
│  ├─ shared/                 # types, order state machine, money/VAT, i18n keys, zod schemas
│  ├─ ui/                     # design tokens + primitives (RTL-aware) — from @monica
│  ├─ api-client/             # typed Supabase client + RPC wrappers (generated types)
│  └─ config/                 # eslint, tsconfig, tailwind presets
├─ supabase/
│  ├─ migrations/             # timestamped, forward-only SQL
│  ├─ functions/              # Edge Functions (Deno)
│  ├─ seed.sql
│  └─ config.toml
├─ infra/
│  ├─ github/workflows/       # CI, migration check, EAS, Vercel
│  ├─ eas/                    # eas.json profiles, credentials guidance
│  └─ scripts/                # release, type-gen, env validation
├─ docs/                      # PRD, this plan, ADRs, runbooks
├─ .env.example               # variable NAMES only
├─ pnpm-workspace.yaml
├─ turbo.json
└─ package.json
```

**Why one repo:** the order state machine, money/VAT math, and generated Supabase types are shared by all four surfaces; a monorepo keeps them in lockstep and makes a single PR reviewable end-to-end. Turborepo gives cached `tsc`/`lint`/`test` across apps so CI stays under a few minutes.

**Package naming:** `@banlis/customer-mobile`, `@banlis/rider-mobile`, `@banlis/merchant-web`, `@banlis/admin-web`, `@banlis/shared`, `@banlis/ui`, `@banlis/api-client`, `@banlis/config`.

**Rules that protect the build:**
- `packages/shared` must stay runtime-agnostic (no `react-native`, no `next/*`) so both mobile and web can consume it.
- Money is integer minor units (halalas) everywhere; VAT is configuration, never a constant in the client (PRD §5.2).
- The canonical order state machine lives **once** in `packages/shared/order-state`, mirrored by a database-side guard (see §7.4).

---

## 5. GitHub repository plan

**Proposed:** `alnatourm/banlis` — **private** to start. Not created yet.

### 5.1 Branch model

| Branch | Purpose | Protection |
|---|---|---|
| `main` | Production-releasable; every commit deployable | No direct pushes; PR + 1 approval + green CI; linear history; signed/tagged releases |
| `dev` | Integration branch for the next release | No direct pushes; PR + green CI |
| `feature/<area>-<slug>` | e.g. `feature/customer-checkout` | Author-owned, short-lived |
| `fix/<area>-<slug>` | defect work | Author-owned |
| `release/<x.y.z>` | release hardening, cut from `dev` | Only release manager merges to `main` |

Flow: `feature/* → dev → release/x.y.z → main`, with `main` tagged `vX.Y.Z`. Hotfixes branch from `main` and are back-merged to `dev`.

### 5.2 Repository settings to apply at creation

- Default branch `dev`; `main` protected as above.
- Required status checks: `typecheck`, `lint`, `unit-tests`, `migration-lint`, `secret-scan`, `build-web`.
- **CODEOWNERS:** `supabase/**` → @abu-el-hindi; `apps/*-mobile/**` → mobile owners; `.github/workflows/**`, `infra/**` → @ops; `packages/shared/**` → tech lead.
- PR template with SOP sections: scope, screenshots (AR + EN), migration impact, rollback note, QC evidence.
- Issue templates: bug (with Sev level), feature, infra change.
- Conventional Commits enforced by commitlint; release notes generated from commits.
- `gitleaks` pre-commit + CI to block secret commits.
- Squash-merge only, so `main`/`dev` history stays readable.

### 5.3 Approval gate

Creating the remote repository, adding collaborators, and enabling branch protection requires **Dev Lead + Project Owner** sign-off. Until then all work stays in the local project folder.

---

## 6. Backend & cloud infrastructure

### 6.1 Supabase (primary backend)

Supabase is the right fit: Postgres + **PostGIS** for zones and geo-discovery, **Realtime** for order/rider tracking, **Row Level Security** for the multi-role model in PRD §8, **Edge Functions** for payment webhooks and dispatch, **Storage** for menu images and delivery proof, and `pg_cron` for timeouts and reconciliation jobs.

| Concern | Decision |
|---|---|
| Region | **Preferred `me-central-1` if offered; otherwise `eu-central-1` (Frankfurt).** Must be confirmed in the dashboard at project creation. Final choice is a **legal gate**, not just a latency choice — PRD §5.6 keeps Saudi data residency as a launch decision with counsel. |
| Database | Postgres 15+, `postgis`, `pgcrypto`, `pg_cron`, `pg_net` (for outbound webhooks) |
| Extensions to enable | `postgis`, `pg_crypto`, `pg_cron`, `pg_net`, `uuid-ossp`/`gen_random_uuid` |
| Auth | Phone OTP (+966) as primary; provider configured with a **KSA SMS provider** (§8.2). JWT claims carry role; custom claims via auth hook. |
| Realtime | Order state, delivery assignment, rider location channel (throttled, per-order authorization) |
| Edge Functions | Payment webhooks, refund orchestration, notification fan-out, ZATCA invoice payload assembly, dispatch tick |
| Storage | `menu-images` (public, CDN), `delivery-proof` (private, signed URLs, retention policy) |
| Backups | Daily automated + **PITR** on the production project; restore drill before launch |
| Environments | Separate Supabase projects: `banlis-dev`, `banlis-staging`, `banlis-prod`. Never share a project between staging and production. |

**Security baseline:** RLS enabled on every table with a policy per role; `service_role` key used **only** inside Edge Functions/CI, never in a mobile or web client bundle; all client access via RLS-scoped `anon`/`authenticated` keys; storage buckets private unless explicitly public.

### 6.2 Vercel (Merchant + Admin web)

- Two projects from the same repo: `banlis-merchant-web`, `banlis-admin-web` (root directory set per app).
- Preview deployment on every PR; production deployment only from `main` after approval.
- Domains (proposed, not registered): `merchant.banlis.sa`, `admin.banlis.sa` — final domain and DNS ownership to be confirmed by the Owner.
- Environment variables scoped per environment (Production / Preview / Development); production secrets are never exposed to preview builds.
- Admin console additionally gated by IP allowlist or SSO where feasible.

### 6.3 Compute beyond Supabase (only if needed)

| Need | Option |
|---|---|
| Dispatch worker / matching loop | Supabase `pg_cron` + Edge Function first; escalate to a small always-on worker only if latency demands it |
| Long-running jobs (settlements, exports) | Supabase scheduled functions; heavier BI later |
| Container hosting (if a service is required) | Fly.io or a VPS — **not** planned for MVP |

MVP deliberately avoids custom servers: fewer moving parts, fewer things to page on at 2 AM.

### 6.4 Environments

| Environment | Backend | Web | Mobile |
|---|---|---|---|
| Local | Supabase CLI stack (or hosted `banlis-dev`) | `next dev` | Expo Go / dev client |
| Staging | `banlis-staging` Supabase | Vercel preview / staging alias | EAS `preview` profile (internal distribution) |
| Production | `banlis-prod` Supabase | Vercel production | EAS `production` → TestFlight / Play internal → stores |

Data never flows production → staging. Staging is seeded with synthetic Saudi data (Riyadh/Jeddah/Dammam zones, fake merchants, fake +966 numbers).

---

## 7. Data layer, migrations, and safety

### 7.1 Migration policy

- Migrations are **timestamped SQL files** in `supabase/migrations`, committed to Git, applied only via CI or an approved operator — never hand-edited in the dashboard.
- **Expand → migrate → contract.** Destructive changes (drop column/table, narrow a type) ship at least one release after the code stops using them.
- Every migration PR states: forward plan, rollback/forward-fix plan, estimated lock time, affected row volume, and whether it is safe during live traffic.
- `supabase db diff` and `supabase db lint` run in CI; a migration that fails lint or drifts from the schema blocks the PR.
- Applied in order to `dev` → `staging` → `prod`; staging must run the exact migration set before production.
- Review owner: **@abu-el-hindi** (Database Engineer) as CODEOWNER.

### 7.2 Geo and discovery data

- `zones` as PostGIS `geography(Polygon, 4326)`; store/rider coverage via `ST_Contains`/`ST_DWithin`.
- Spatial indexes (`GIST`) on zone polygons and store points; discovery queries must be index-backed, not table scans.
- Address pins stored as `geography(Point)` with accuracy and source (map pin vs geocode).

### 7.3 Money and audit

- All amounts `bigint` minor units (halalas) + `char(3)` currency.
- Order snapshot columns are written once at placement and never updated (PRD §11).
- `audit_events` append-only, written by triggers on state/financial changes; no `UPDATE`/`DELETE` grants.

### 7.4 Order state machine enforcement

- Server-side transition guard (Postgres function + RLS policy), with the same transition table exported from `packages/shared`. Invalid transitions return a typed error; the client renders a recoverable message.
- Idempotency: `idempotency_keys` table keyed on client-supplied key for order placement and payment intents; unique constraint prevents duplicate orders on retry.

### 7.5 Backups and recovery

| Item | Target |
|---|---|
| Automated backups | Daily, 7-day retention minimum on staging and production |
| PITR | Enabled on production before launch |
| Restore drill | One full restore into staging before go-live, documented |
| RPO / RTO | Propose RPO ≤ 15 min (PITR), RTO ≤ 4 h — confirm with Owner |
| Pre-migration snapshot | Manual snapshot before any migration flagged "risky" |

---

## 8. KSA third-party integration blueprint

All credentials live in **Obot Vault** for bot use, **GitHub Actions secrets** for CI, **EAS secrets** for builds, and **Supabase/Vercel environment variables** at runtime. Nothing in Git. Variable names are listed in §14.

Every integration sits behind an **adapter interface** in `packages/shared` (or a server-side Edge Function module) so a provider swap does not touch product code — PRD §5.4 requires this for payments.

### 8.1 Payments — Moyasar **or** HyperPay (decision pending)

| Dimension | Moyasar | HyperPay |
|---|---|---|
| Fit for KSA | Saudi-founded, Mada + Apple Pay + STC Pay support | Regional PSP, broad Mada/Apple Pay/STC Pay coverage |
| Integration shape | REST API + hosted form / SDK, webhook events | REST API + COPYandPAY hosted page, webhook events |
| Card data | Hosted/tokenized — no raw PAN stored | Hosted/tokenized — no raw PAN stored |
| Refunds | API-initiated, partial supported | API-initiated, partial supported |
| Decision inputs | Commercial terms, settlement timing, Mada/Apple Pay/STC Pay enablement matrix, sandbox quality, ZATCA invoice support | same |

**Recommendation:** run both sandbox spikes in Stage 3 behind the adapter, then choose on commercial terms + method coverage. **Neither is contracted.** PCI scope stays SAQ-A via hosted fields; Banlis never stores or transmits raw card data.

Webhook handling requirements: signature verification, replay protection, idempotent processing keyed on provider event ID, and a reconciliation job comparing provider settlements to `payment_transactions` daily.

### 8.2 SMS OTP (+966) — Unifonic **or** Twilio Verify

| Dimension | Unifonic | Twilio Verify |
|---|---|---|
| KSA delivery | Local aggregator, strong +966 routes, Arabic sender IDs | Global, Verify handles code lifecycle |
| OTP logic | Build your own codes + rate limits | Managed verification service |
| Sender ID | Requires registration/approval for alphanumeric sender | Similar registration requirements |
| Decision inputs | Per-SMS price, delivery rate, sender-ID approval time, support SLA | per-verification price, latency to KSA |

**Recommendation:** Unifonic for KSA-first cost and delivery, unless Twilio Verify's managed lifecycle materially reduces build time. **Not contracted.**

OTP abuse controls (required, PRD §10): per-number and per-IP rate limits, exponential backoff, code TTL ≤ 5 min, max 5 attempts, silent failure responses, no OTPs in logs/analytics/support views, and a lockout path that routes to support rather than locking a customer out permanently.

### 8.3 Maps & geocoding — Google Maps Platform

| API | Use |
|---|---|
| Places Autocomplete / Details | Address entry, store search assist |
| Geocoding / Reverse Geocoding | Pin → address, address → pin |
| Directions | Rider route + ETA |
| Distance Matrix | Delivery fee and ETA bands by zone |
| Maps SDK (Android/iOS) | In-app map rendering |

Controls: **separate keys per platform** (Android app-restricted, iOS bundle-restricted, server IP-restricted), API-level restrictions, daily quota caps and billing alerts to prevent runaway spend, and caching of geocode results where terms allow. Fallback: if Maps pricing or residency becomes a blocker, evaluate a regional provider — the map layer stays behind an adapter.

### 8.4 Push notifications — Expo Push + FCM/APNs

- Expo Push service as the send path; **FCM** (Android) and **APNs** (iOS) credentials uploaded to EAS, never committed.
- Notification events per PRD §6.5: placed, accepted, preparing, pickup, arriving, delivered, cancelled, refund, support update.
- Deduplication key per (order, event, recipient); retries with backoff; delivery receipts stored for the notification-failure metric.
- Deep links: every notification opens the specific order or case.
- Transactional SMS/WhatsApp is a **secondary channel** gated by consent and provider availability.

### 8.5 ZATCA e-invoicing readiness

Not an integration yet — a **data model requirement**: invoice numbering series, seller/buyer tax identifiers, timestamps, tax totals per rate, QR payload fields, credit/debit note linkage to the original invoice, and immutable retention. Phase 1 (generation) is MVP-scope; Phase 2 (integration with ZATCA) is a later stage and needs Saudi tax-adviser validation (PRD §5.2).

---

## 9. CI/CD design

### 9.1 Pipelines (GitHub Actions)

| Workflow | Trigger | Jobs |
|---|---|---|
| `ci.yml` | PR → `dev`, `main`; push to `dev` | install (pnpm cache) → `typecheck` → `lint` (eslint + prettier) → `test` (vitest/jest, coverage threshold) → `build-web` (both Next apps) → `secret-scan` (gitleaks) |
| `migration-check.yml` | PR touching `supabase/**` | spin up Postgres + PostGIS service → apply all migrations from scratch → `supabase db lint` → drift check → RLS policy test suite |
| `mobile-preview.yml` | PR labeled `mobile-preview` (manual) | EAS `preview` build (internal distribution) |
| `release-mobile.yml` | tag `v*` on `main` | EAS `production` build → submit to TestFlight / Play internal track (manual approval environment) |
| `deploy-web.yml` | push to `main` | Vercel production deploy for merchant + admin (Vercel Git integration preferred; workflow only for status gating) |
| `nightly.yml` | schedule | dependency audit, full test suite, migration replay from zero |

CI must be **deterministic**: pinned Node (22 LTS), pnpm via corepack, lockfile enforced (`--frozen-lockfile`), and no secrets in PR-triggered workflows from forks.

### 9.2 Quality gates on every PR

| Gate | Tool | Blocking |
|---|---|---|
| TypeScript strict, zero errors | `tsc --noEmit` | Yes |
| Lint + formatting | ESLint, Prettier | Yes |
| Unit tests + coverage floor | Vitest/Jest | Yes (floor proposed 70% on `packages/shared`) |
| Migration lint + from-zero replay | Supabase CLI | Yes |
| RLS/permission tests | pgTAP or SQL test suite | Yes |
| Secret scan | gitleaks | Yes |
| Web build | `next build` both apps | Yes |
| **QC sign-off** | **BIG MAMA QC** review + `QC PASS` label | Yes for merge to `main` |
| Bundle size budget | Expo/web size check | Warn → block if exceeded |

### 9.3 Required test coverage (per PRD §10)

Pricing and 15% VAT math, order state transitions (valid + invalid), permission matrix per role, payment idempotency, OTP rate limiting, zone eligibility, and Arabic/English string completeness. These are the tests that catch the expensive bugs; they are not optional.

### 9.4 Release flow

1. Cut `release/x.y.z` from `dev`.
2. CI green + QC PASS + migration review.
3. Merge to `main`, tag `vX.Y.Z`.
4. Backend: apply migrations to staging → verify → apply to production (approval-gated environment).
5. Web: Vercel production deploy (instant, atomic).
6. Mobile: EAS production build → TestFlight / Play internal → staged rollout (10% → 50% → 100%).
7. Post-deployment report per SOP schema.

### 9.5 Rollback

| Layer | Mechanism | Notes |
|---|---|---|
| Web | Vercel instant rollback to previous deployment | Seconds |
| Mobile JS-only fix | EAS Update rollback to previous update | Only for JS/asset changes, never native |
| Mobile native | Keep previous store build live; halt staged rollout; ship a new build | Play/App Store review latency applies |
| Database | **Forward-fix preferred**; restore from PITR only for data-loss incidents | Destructive migrations are gated by §7.1 so rollback is rarely needed |
| Edge Functions | Redeploy previous version from Git tag | — |

Every production release record lists: version, commit SHA, migration IDs applied, health-check results, and rollback decision.

---

## 10. Mobile release plan

### 10.1 Identifiers and versioning

| App | Bundle ID / Package | Scheme |
|---|---|---|
| Customer | `com.otech.banlis` | `banlis://` |
| Rider | `com.otech.banlis.rider` | `banlisrider://` |

- **Version** `MAJOR.MINOR.PATCH` (marketing version) with `versionCode`/`buildNumber` auto-incremented by EAS (`autoIncrement: true`, `appVersionSource: remote`).
- OTA updates: `runtimeVersion` policy `appVersion` — a JS update only reaches builds with the same native version. Any native dependency change requires a store build.

### 10.2 EAS profiles (proposed `eas.json`)

| Profile | Distribution | Purpose |
|---|---|---|
| `development` | Internal, dev client | Local dev with native modules |
| `preview` | Internal (APK / ad-hoc) | QA on real devices, per-PR builds |
| `production` | Store (AAB / IPA) | TestFlight + Play internal → production |

### 10.3 Store accounts and KSA requirements

| Item | Status / note |
|---|---|
| Apple Developer Program | **Not confirmed** — organization account recommended (App Store shows "OTECH") |
| Google Play Console | **Not confirmed** — organization account needs D-U-N-S verification; individual accounts now require closed-testing minimums before production |
| Saudi commercial registration | May be required for payment-provider onboarding and store merchant accounts — **Owner to confirm** |
| Store listing language | Arabic first, English second; screenshots in both; RTL-correct |
| Data safety / privacy | Play Data Safety form + Apple privacy manifest must declare location, contacts, identifiers, and payment-adjacent data |
| Background location (rider) | Requires explicit justification and a clear in-app disclosure; iOS review is strict — plan the rider app's location permission narrative early |
| Permissions to declare | Location (foreground + rider background), notifications, camera (proof of delivery), phone (support call), no SMS-read |

### 10.4 Release cadence

- Internal builds: on demand per PR (`preview`).
- TestFlight / Play internal: every release candidate.
- Production: staged rollout with a 24-hour soak at 10% before widening.
- Crash-free sessions gate: do not widen a rollout if crash-free < 99.5%.

---

## 11. Observability, reliability, and security operations

| Area | Tool / approach |
|---|---|
| Crash & error reporting | Sentry (React Native + Next.js), release-tagged, PII scrubbed |
| Backend logs | Supabase logs + Edge Function logs, correlation ID per order |
| Uptime | Synthetic checks on customer API, merchant portal, admin portal (1-min interval) |
| Alerts | Payment failure rate, order placement failure, merchant acceptance timeout, late orders, notification failure, refund backlog, COD variance (PRD §10) |
| Analytics | Product funnel events (browse → store → item → checkout → placed → delivered) with consent gating |
| Secrets | Obot Vault (bot), GitHub Actions secrets (CI), EAS secrets (build), Supabase/Vercel env (runtime). Rotation policy: 90 days for provider keys, immediately on staff change |
| Access | Least privilege, MFA on GitHub/Vercel/Supabase/Apple/Google accounts, no shared logins, audit of admin console actions |
| PDPL | Consent records, data export/deletion workflow, retention schedule, subprocessor register, breach runbook |

**Proposed SLOs (MVP):** customer ordering API availability 99.5% monthly; P95 read ≤ 500 ms; order placement ≤ 1.5 s excluding gateway; on-time delivery measured against promised ETA.

---

## 12. Indicative cost model (planning estimates — confirm with vendors)

Figures below are **order-of-magnitude planning estimates in USD/month**, not quotes. They exist so the Owner can see the shape of spend; every line needs vendor confirmation before commitment.

| Service | MVP assumption | Estimated range |
|---|---|---|
| Supabase | Pro tier, one production project + staging | $25–$75 |
| Vercel | Pro (2 projects, team seats) | $20–$60 |
| EAS Build | Free tier initially; paid when build volume grows | $0–$99 |
| Apple Developer Program | Annual | ~$99/yr |
| Google Play Console | One-time | ~$25 one-time |
| Google Maps Platform | Discovery + directions at launch volume | $200–$800 (highly volume-dependent; cap quotas) |
| SMS OTP | Per-message, KSA routes | $0.03–$0.08 per OTP (volume-dependent) |
| Payment gateway | % per transaction + fixed fee | Commercial terms — not estimated here |
| Sentry | Team tier | $26–$80 |
| Domain / DNS | `.sa` or `.com` | $15–$120/yr |

**Not included:** payment gateway percentage fees (material to unit economics), legal/compliance advisory, and store marketing. Payment fees must be modelled by Finance before pricing is set.

---

## 13. Stage plan and ownership

| Stage | Deliverable | Owner | Gate |
|---|---|---|---|
| 1 (this) | Toolchain inventory + infra/release plan | @ops | Dev Lead review |
| 1b | Environment remediation R1–R9 | @ops | Dev Lead approval to install |
| 2 | Architecture + data model + API contracts | @box / @abu-el-hindi | PRD sign-off |
| 3 | Monorepo scaffold, CI skeleton, Supabase schema v1 | @tunior / @shabakeh / @abu-el-hindi | CI green, migration replay |
| 4 | Design system + RTL shell | @monica | Design review |
| 5 | Feature build per surface | dev team | Per-PR QC |
| 6 | Integration spikes (payments, SMS, maps) | @ops + dev | Sandbox evidence |
| 7 | Staging end-to-end in AR + EN | QA | QC PASS |
| 8 | Production launch | @ops | **Explicit Project Owner authorization** |

Production deployment is **never** triggered by CI alone. It requires: code review complete, explicit `QC PASS`, migration safety reviewed, clean build, rollback plan documented, and the Owner's explicit go-ahead — per SOP v1.0 and this bot's standing instructions.

---

## 14. Environment variable registry (names only, no values)

**Mobile (`apps/*-mobile`, via EAS secrets + `.env`)**
```
EXPO_PUBLIC_SUPABASE_URL
EXPO_PUBLIC_SUPABASE_ANON_KEY
EXPO_PUBLIC_MAPS_API_KEY_ANDROID
EXPO_PUBLIC_MAPS_API_KEY_IOS
EXPO_PUBLIC_SENTRY_DSN
EXPO_PUBLIC_ENV                     # local | staging | production
```

**Web (`apps/*-web`, Vercel env)**
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NEXT_PUBLIC_ENV
SENTRY_DSN
```

**Edge Functions / server-only (Supabase secrets)**
```
SUPABASE_SERVICE_ROLE_KEY
PAYMENT_PROVIDER                  # moyasar | hyperpay
PAYMENT_API_KEY
PAYMENT_WEBHOOK_SECRET
SMS_PROVIDER                      # unifonic | twilio
SMS_API_KEY
SMS_SENDER_ID
MAPS_SERVER_API_KEY
EXPO_ACCESS_TOKEN
```

**CI (GitHub Actions secrets)**
```
EXPO_TOKEN
VERCEL_TOKEN
SUPABASE_ACCESS_TOKEN
SUPABASE_DB_PASSWORD_STAGING
SUPABASE_DB_PASSWORD_PROD
```

`.env.example` in the repo lists these names with empty values and a one-line comment each. `.env*` is gitignored except `.env.example`. gitleaks blocks any accidental commit of a real value.

---

## 15. Risks and open decisions

| # | Risk / decision | Impact | Owner | Mitigation / default |
|---|---|---|---|---|
| 1 | Java 1.8 only | No Android native build | @ops | Install JDK 17 (R1) |
| 2 | No Docker/WSL distro | No local Supabase stack | @ops | Hosted dev project interim; Docker Desktop + Ubuntu later |
| 3 | No emulator image | Android UI testing limited to devices | @ops | Physical device first; add `cmdline-tools` + image |
| 4 | Node 24 vs LTS | Subtle Metro/Gradle incompatibilities | @ops | Pin Node 22 via `.nvmrc` |
| 5 | Supabase region / data residency | Legal + latency | Owner + legal | Confirm `me-central-1` availability; else `eu-central-1` with documented PDPL assessment |
| 6 | Payment gateway choice | Blocks checkout implementation | Owner (commercial) | Adapter + two sandbox spikes |
| 7 | SMS provider + sender ID approval | Blocks OTP login | Owner | Start sender-ID registration early — approval takes time |
| 8 | Apple/Google accounts + D-U-N-S | Blocks any store submission | Owner | Start organization verification now; it is the longest lead time |
| 9 | Google Maps cost at scale | Margin risk | Owner | Quotas, caching, adapter for swap |
| 10 | ZATCA Phase 2 scope | Compliance exposure | Owner + tax adviser | Phase 1 data readiness only in MVP |
| 11 | `C:` disk headroom (85.6 GB) | Build failures mid-sprint | @ops | Move caches to `E:` (R9) |
| 12 | Pharmacy/regulated goods | Licensing | Owner | Excluded from first operational launch per PRD §13 |

---

## 16. Definition of "Stage 1 complete"

- [x] Local toolchain inspected read-only; versions recorded with paths
- [x] Ready-vs-needed matrix produced
- [x] Monorepo layout specified
- [x] GitHub branch/protection plan specified (not executed)
- [x] Supabase / Vercel / EAS infrastructure specified
- [x] KSA integration blueprint specified with adapter boundaries
- [x] CI/CD gates, migration safety, rollback, and mobile release plan specified
- [x] No secrets, no external resources, no installs performed
- [ ] Dev Lead review and approval to proceed to remediation (R1–R9)

---

*Prepared by OTECH DevOps. All versions verified on 2026-12-17. Infrastructure resources described here do not exist yet and will not be created without explicit Project Owner authorization.*

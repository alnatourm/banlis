# Banlis Changelog

Milestone history is tied to the repository commits and branches below.

## Stage 3 — Supabase Edge Functions and typed wrappers

- Branch: `feature/stage3-supabase-edge-functions`
- Commit: `9591e17` — Implement Banlis Stage 3 Supabase Edge Functions and typed Edge API clients.
- Added `payment-webhook`, `dispatch-rider`, and `send-notification` Edge Functions.
- Added typed Edge invocation, validation, error, launch-city, dispatch, payment, and notification contracts in `packages/api-client/src/edge.ts` and re-exported them from `packages/api-client/src/index.ts`.
- Added Edge API tests covering validation, consent, redaction, idempotency, retries, and structured errors.

## Stage 3 — Developer documentation

- Branch: `feature/stage3-developer-docs`, based on `feature/stage2b-web-apps` at `1ecb3f7`.
- This branch adds the root README, API/RPC guide, deployment runbook, and this changelog without changing application, package, Supabase, or infrastructure code.

## Stage 2B — Web applications

- Branch: `feature/stage2b-web-apps`
- Commit: `1ecb3f7` — Build bilingual Banlis merchant and admin Next.js portals with demo and Supabase workflows.
- Added merchant and admin portals, shared portal UI, role/scoped reads, menu/order operations, settlement helpers, and portal tests.

## Stage 2B — Mobile applications

- Branch: `feature/stage2b-mobile-apps`
- Commit: `a43a4f8` — Build bilingual Banlis customer and rider Expo apps and typed checkout and dispatch clients.
- Added customer/rider Expo surfaces, shared mobile integration, typed cart/checkout/dispatch access, and mobile tests.

## Stage 2A — Monorepo foundation and infrastructure

- Branch: `feature/stage2-monorepo-foundation`
- Commit: `1d8bc93` — Add Banlis Stage 2A DB RPCs, seed data, CI/CD, and EAS config.
- Added the workspace scaffold, typed shared packages, RPC migration, seed data, CI gates, environment contract, migration lint, and EAS profiles.

## Stage 1 — Product and database foundation

- Branches: `main` / `dev`
- Commit: `648a460` — Record Banlis Stage 1 specifications and core schema.
- Established the Saudi launch scope, bilingual domain, core Supabase schema, RLS model, and initial product/infrastructure documentation.

# Banlis (بانليس)

Banlis is a bilingual Saudi delivery monorepo for the Riyadh, Jeddah, and Dammam launch. The platform uses SAR, applies the 15% Saudi VAT default, emits ZATCA Phase 1 TLV data, and defaults to Arabic RTL with English LTR available.

## Repository map

| Area | Path | Purpose |
| --- | --- | --- |
| Customer app | `apps/customer-mobile` | Expo customer ordering app |
| Rider app | `apps/rider-mobile` | Expo rider delivery app |
| Merchant portal | `apps/merchant-web` | Next.js merchant operations portal |
| Admin portal | `apps/admin-web` | Next.js operations console |
| API client | `packages/api-client` | Typed Supabase reads, RPCs, realtime, and Edge wrappers |
| Shared domain | `packages/shared` | Order state and money helpers |
| Mobile primitives | `packages/mobile` | Supabase/mobile integration |
| UI/config | `packages/ui`, `packages/config` | Shared UI and build configuration |
| Database | `supabase/migrations` | Core schema and RPC migrations |
| Infrastructure | `infra` | CI, environment contract, migration lint, and EAS profiles |

## Prerequisites

- Node.js 22 or newer
- pnpm 10.33.0
- A Supabase project for runtime use
- Expo/EAS CLI for mobile builds
- Supabase CLI for migration and Edge Function deployment

## Quickstart

```bash
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
# Fill only the values appropriate to the surface being run.
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Run the web portals with `pnpm --filter @banlis/merchant-web dev` and `pnpm --filter @banlis/admin-web dev`. Run either Expo app with `pnpm --filter banlis-customer start` or `pnpm --filter banlis-rider start`.

Environment names are documented in `infra/env/.env.example`; never commit values. See [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md) for deployment sequencing and rollback.

## Quality gates

The required local gates are:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The CI workflow additionally checks secrets, environment-contract coverage, migration lint/RLS, and web builds. A green local run does not replace migration and QC review.

## Branch and QC workflow

Work from a feature branch based on the intended upstream branch. Keep changes scoped, include Arabic RTL and English LTR verification for UI changes, and record migration, rollback, and gate evidence in the pull request. Push the feature branch to `origin`; do not merge directly to `dev` or `main`. QC reviews the branch before integration.

Stage references and the current release history are in [`docs/CHANGELOG.md`](docs/CHANGELOG.md). Database/API contracts are in [`docs/API_AND_RPC_GUIDE.md`](docs/API_AND_RPC_GUIDE.md).

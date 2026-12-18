# Banlis Deployment Runbook

This runbook covers the repository's current Supabase, Next.js, and Expo surfaces. Production changes require QC evidence and owner approval; this document does not perform deployment.

## Environment contract

Use `infra/env/.env.example` as the names-only registry. The root `.env.example` mirrors the same contract.

| Surface | Names |
| --- | --- |
| Mobile | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_MAPS_API_KEY_ANDROID`, `EXPO_PUBLIC_MAPS_API_KEY_IOS`, `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_ENV` |
| Web | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_ENV`, `SENTRY_DSN` |
| Edge Functions | `SUPABASE_SERVICE_ROLE_KEY`, `PAYMENT_PROVIDER`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`, `MAPS_SERVER_API_KEY`, `EXPO_ACCESS_TOKEN` |
| CI | `EXPO_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD_STAGING`, `SUPABASE_DB_PASSWORD_PROD` |

Values belong in the target platform's secret/environment store, never in Git.

## Pre-deployment gates

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
node infra/scripts/validate-env.mjs --all --check-example infra/env/.env.example
node infra/scripts/lint-migrations.mjs --dir supabase/migrations
```

Also run the repository policy scan for prohibited legacy vendor or publisher strings; it must return no matches.

Confirm the branch is clean, the commit is recorded in the release checklist, and the migration/rollback impact is reviewed.

## Supabase migrations

1. Authenticate the Supabase CLI against the intended project and select the intended project; do not place credentials in shell history or Git.
2. Review `supabase/migrations/0001_banlis_core_schema.sql` and `0002_banlis_rpc_and_transitions.sql` in order.
3. Apply migrations with `supabase db push` (or the project's approved migration pipeline).
4. Verify tables, RLS, RPC availability, seeded Riyadh/Jeddah/Dammam cities, and a read-only smoke query.
5. Keep the previous database backup/rollback plan available before production execution.

The committed `supabase/config.toml` sets `project_id = "banlis"`. The `payment-webhook` function uses `verify_jwt = false` and verifies gateway HMAC signatures. Both `dispatch-rider` and `send-notification` use `verify_jwt = true`.

## Edge Functions

The Stage 3 function sources are `supabase/functions/payment-webhook/index.ts`, `supabase/functions/dispatch-rider/index.ts`, and `supabase/functions/send-notification/index.ts` on commit `9591e17`.

Set the server-only names from the environment table, then deploy each function:

```bash
supabase functions deploy payment-webhook
supabase functions deploy dispatch-rider
supabase functions deploy send-notification
```

Verify each function with a safe test payload, confirm structured errors for invalid input, and verify logs do not contain secrets, card data, OTPs, or raw PII.

## Next.js portals

Deploy `apps/merchant-web` and `apps/admin-web` through the approved Vercel project workflow. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_ENV`, and `SENTRY_DSN` in the target environment. Build commands are the package scripts: `next build --webpack`; the portal dev ports are 3001 (merchant) and 3002 (admin). Verify Arabic RTL, English LTR, authentication/role gating, merchant scoping, order reads, and no service-role key in browser output.

## Expo EAS mobile builds

`apps/customer-mobile/eas.json` and `apps/rider-mobile/eas.json` use `development`, `preview`, and `production` profiles. Production uses remote app versioning, auto-increment, the production channel, and Android App Bundle output.

```bash
eas build --profile development --platform android
eas build --profile preview --platform all
eas build --profile production --platform all
```

Configure the mobile names in the matching EAS environment. Test the customer and rider binaries against the intended channel, including checkout, dispatch, location, Arabic RTL, and English LTR. Keep the previous production build available until the new build passes smoke tests.

## Rollback and QC checklist

- [ ] Record deployed commit, migration version, function versions, and portal/mobile release identifiers.
- [ ] Confirm all four quality gates and environment/migration checks passed.
- [ ] Smoke-test auth, city/zone discovery, cart, checkout, payment webhook idempotency, dispatch, notifications, and portal role boundaries.
- [ ] If database changes fail, stop application rollout and use the approved database recovery plan; do not edit applied migration history.
- [ ] If an Edge Function fails, redeploy the last known-good function commit and disable the affected integration path as appropriate.
- [ ] If a web release fails, roll back the Vercel deployment to the previous verified deployment.
- [ ] If a mobile release fails, halt rollout and keep the previous store build/channel active; OTA updates are only for compatible JS-only changes.
- [ ] Attach command output, screenshots, logs, and rollback result to the QC record.

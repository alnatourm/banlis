# Pull Request

<!--
Banlis PR template — per docs/INFRA_PLAN_BANLIS.md §5.2.
Keep the section headings; CI and reviewers rely on them.
Conventional Commits title required (feat:, fix:, chore:, infra:, docs:).
-->

## Scope

<!-- What changes, for whom, and why. Link the PRD section or issue. -->

-

## Surfaces affected

- [ ] Customer mobile (`apps/customer-mobile`)
- [ ] Rider mobile (`apps/rider-mobile`)
- [ ] Merchant portal (`apps/merchant-web`)
- [ ] Admin console (`apps/admin-web`)
- [ ] Shared packages (`packages/*`)
- [ ] Database / migrations (`supabase/*`)
- [ ] Infrastructure / CI (`infra/*`, `.github/*`)

## Screenshots / recordings (Arabic + English)

<!-- Required for any UI change. Show RTL Arabic and LTR English, phone + tablet where relevant. -->

| Surface | Arabic (RTL) | English (LTR) |
|---|---|---|
|  |  |  |

## Database & migration impact

- Migrations included:
- Forward plan:
- Rollback / forward-fix plan:
- Estimated lock time / affected row volume:
- Safe during live traffic? (yes / no + why):
- RLS reviewed on new or changed tables? (yes / n/a):
- Destructive change? (`-- destructive-change: reviewed` note added?):

## Rollback note

<!-- How is this reverted if it misbehaves in production? Web rollback, EAS Update, forward-fix migration, feature flag. -->

## Test evidence

- [ ] `pnpm typecheck`
- [ ] `pnpm lint` and `pnpm format:check`
- [ ] `pnpm test`
- [ ] Manual verification on a real device (Android / iOS)
- [ ] Arabic + English strings complete
- Notes / screenshots of test runs:

## QC evidence

- [ ] Reviewed by **BIG MAMA QC**
- [ ] `QC PASS` label applied
- QC notes:

## Security & secrets

- [ ] No secrets, keys, tokens, passwords, connection strings, or `.env` values in this PR or its commits
- [ ] New environment variables are **names only** and added to `infra/env/.env.example` (and the root `.env.example`)
- [ ] No server-only value is exposed behind an `EXPO_PUBLIC_` or `NEXT_PUBLIC_` prefix
- [ ] New third-party calls go through the adapter boundary (payments, SMS, maps, push)

## Checklist

- [ ] Conventional Commit title and squash-merge intended
- [ ] Docs updated (`docs/`, runbook, or ADR) when behaviour or operations change
- [ ] Feature flag / staged rollout considered for user-visible risk
- [ ] No prohibited vendor or personal names in code, metadata, or assets

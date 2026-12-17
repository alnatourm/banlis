# Banlis — infrastructure scripts

Dependency-free Node scripts (Node 22+) and Windows PowerShell helpers. All
scripts avoid printing secret values and never write credentials to tracked
files.

## `verify-monorepo.mjs`

Cross-platform Node script that runs the full Banlis hygiene and quality gate:

1. **OTECH repo hygiene** — fails if prohibited legacy contributor/brand terms,
   prohibited local-AI tool references, or tracked non-example `.env` files are
   present in the repository.
2. **Environment contract** — runs `validate-env.mjs --all --check-example`
   against `infra/env/.env.example` (and root `.env.example` when present).
3. **Workspace checks** — runs `pnpm typecheck`, `pnpm lint`, and `pnpm test`.
4. **Optional build** — runs `pnpm build` when `--with-build` is passed.

```bash
node infra/scripts/verify-monorepo.mjs
node infra/scripts/verify-monorepo.mjs --with-build
node infra/scripts/verify-monorepo.mjs --env-file .env.local
node infra/scripts/verify-monorepo.mjs --strict
node infra/scripts/verify-monorepo.mjs --help
```

Exit codes: `0` pass, `1` check failed, `2` usage error.

## `check-dev-toolchain.ps1`

Non-destructive Windows PowerShell diagnostic script that reports installed
versions, environment variables, and paths for:

- `node` (`>=22`)
- `pnpm`
- `git`
- `gh` (GitHub CLI)
- `java` / `JDK 17+` (and `JAVA_HOME`)
- `ANDROID_HOME` / `adb`
- `supabase` (Supabase CLI)
- `deno`
- `docker`

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/check-dev-toolchain.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/check-dev-toolchain.ps1 -Json
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/check-dev-toolchain.ps1 -Strict
```

By default, diagnostic mode exits `0` after reporting status (`OK`, `WARN`,
`MISSING`). Pass `-Strict` to exit `1` when any check reports `WARN` or
`MISSING`.

## `bootstrap-local.ps1`

Safe Windows PowerShell local onboarding script that:

1. Runs `infra/scripts/check-dev-toolchain.ps1` and verifies `node`, `pnpm`,
   and `git` are on `PATH`.
2. Installs workspace dependencies via `pnpm install --frozen-lockfile`.
3. Validates `.env` templates (`infra/env/.env.example` and `.env.example`)
   via `validate-env.mjs` without overwriting any existing `.env` or `.env.local`
   files (creates root `.env` from `.env.example` only when missing, unless
   `-SkipEnvInit` is passed).
4. Runs `node infra/scripts/verify-monorepo.mjs`.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/bootstrap-local.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/bootstrap-local.ps1 -WithBuild
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/bootstrap-local.ps1 -SkipInstall -SkipEnvInit
```

## `prepare-dev-release.ps1`

Non-destructive Windows PowerShell dev-release preflight helper that outputs a
consolidated readiness summary without modifying git state, installing packages,
or printing environment values:

1. Inspects current git branch, HEAD commit, and working tree cleanliness.
2. Runs `infra/scripts/check-dev-toolchain.ps1` (unless `-SkipToolchain` is passed).
3. Runs `node infra/scripts/verify-monorepo.mjs` (with `--with-build` when `-WithBuild` is passed).
4. Runs `node infra/scripts/verify-edge-fixtures.mjs`.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1 -WithBuild
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1 -StrictToolchain
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1 -SkipToolchain -Json
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1 -Help
```

Exit codes: `0` ready (no `FAIL` checks), `1` not ready.

## `validate-env.mjs`

Validates the environment contract for each surface:

- `customer-mobile`, `rider-mobile` — Expo public variables
- `merchant-web`, `admin-web` — Next.js public variables
- `edge-functions` — server-only Supabase secrets
- `ci` — GitHub Actions secret names

It checks presence of required names, URL/DSN shape, `*_ENV` values, provider
enums, and refuses server-only markers behind `EXPO_PUBLIC_` / `NEXT_PUBLIC_`.

```bash
node infra/scripts/validate-env.mjs --all
node infra/scripts/validate-env.mjs --app rider-mobile --env-file .env.local
node infra/scripts/validate-env.mjs --app customer-mobile,merchant-web --strict
node infra/scripts/validate-env.mjs --all --check-example infra/env/.env.example
node infra/scripts/validate-env.mjs --list
node infra/scripts/validate-env.mjs --json
```

`--check-example` is documentation mode: it verifies every required name is
listed, that no documented value looks like a real secret, and that names
follow the public-prefix rule. CI runs exactly this, so the job needs no
secrets.

Exit codes: `0` pass, `1` violation, `2` usage error. `--strict` promotes
warnings to failures.

## `check-live-env.mjs`

Cross-surface live environment contract validator aligned with
`validate-env.mjs` and `docs/DEPLOYMENT_RUNBOOK.md`. Validates `customer-mobile`,
`rider-mobile`, `merchant-web`, `admin-web`, `edge-functions`, and `ci`:

- Rejects missing/empty variables, placeholder values, embedded URL credentials,
  non-HTTPS live URLs/DSNs, and `localhost` targets outside `local`/`development`.
- Blocks server-only secret names, secret token prefixes (`whsec_`, `sk_live_`,
  `re_`), `service_role` JWTs, and values matching server secrets behind
  `EXPO_PUBLIC_` / `NEXT_PUBLIC_`.
- Verifies cross-surface consistency across selected surfaces: shared Supabase
  project URL origin, shared anon key, aligned `EXPO_PUBLIC_ENV`/`NEXT_PUBLIC_ENV`,
  distinct `MAPS_SERVER_API_KEY` vs mobile Maps keys, and distinct staging/prod
  CI DB passwords.
- Never prints, logs, or stores variable values.

```bash
node infra/scripts/check-live-env.mjs --all
node infra/scripts/check-live-env.mjs --env-file .env.staging --all --strict
node infra/scripts/check-live-env.mjs --app customer-mobile,merchant-web --json
node infra/scripts/check-live-env.mjs --help
```

Run its unit/contract test suite with Node's built-in test runner:

```bash
node --test infra/scripts/check-live-env.test.mjs
```

Exit codes: `0` pass, `1` contract violation, `2` usage error.

## `lint-migrations.mjs`

Static checks for `supabase/migrations/*.sql`:

- filename `<4-digit sequence|14-digit timestamp>_<lower_snake_case>.sql`
- unique, consistently numbered versions
- `BEGIN;` / `COMMIT;` balance
- `CREATE INDEX CONCURRENTLY` not wrapped in a transaction
- destructive statements flagged with `-- destructive-change: reviewed`
- `CREATE EXTENSION` uses `IF NOT EXISTS`
- LF endings, no BOM, leading purpose comment

```bash
node infra/scripts/lint-migrations.mjs
node infra/scripts/lint-migrations.mjs --dir supabase/migrations --strict
node infra/scripts/lint-migrations.mjs --json
```

Exit codes: `0` pass, `1` lint failure, `2` usage error.

The database half of the gate lives in `.github/workflows/ci.yml`: it starts
PostGIS, applies `infra/ci/auth-stub.sql` (CI only), replays every migration
from zero, and fails if any application table in `public` has RLS disabled.

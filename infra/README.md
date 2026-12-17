# Banlis — Infrastructure & Release Automation

Stage 2A + Stage 3 automation deliverables. Everything here is **configuration
and verification tooling only**: no secrets, no cloud projects, no external
changes. Companion plan: `docs/INFRA_PLAN_BANLIS.md`.

## Layout

| Path | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Quality gates on every PR to `dev` / `main` and every push to `dev` |
| `.github/workflows/banlis-hygiene-and-verify.yml` | Additive workflow running `node infra/scripts/verify-monorepo.mjs` on PRs and pushes to `dev` / `main` |
| `.github/actions/setup/` | Pinned Node 22 + pnpm 10.33 + store cache + dependency install |
| `.github/actions/run-workspace-task/` | Runs a workspace script safely, skips cleanly before the scaffold exists |
| `.github/PULL_REQUEST_TEMPLATE.md` | SOP sections: scope, AR/EN screenshots, migration impact, rollback, QC evidence |
| `.github/CODEOWNERS` | Ownership map from the plan §5.2 |
| `infra/eas/eas.json` | EAS build/submit profiles shared by Customer and Rider apps |
| `infra/eas/README.md` | How to wire the profiles into each Expo app |
| `infra/env/.env.example` | Canonical environment variable **names** for every surface |
| `infra/scripts/verify-monorepo.mjs` | Cross-platform hygiene, env contract, typecheck, lint, test (and optional `--with-build`) gate |
| `infra/scripts/check-dev-toolchain.ps1` | Non-destructive Windows PowerShell local toolchain diagnostic |
| `infra/scripts/bootstrap-local.ps1` | Safe Windows PowerShell local onboarding script |
| `infra/scripts/validate-env.mjs` | Env contract validator (names and shapes only, never values) |
| `infra/scripts/lint-migrations.mjs` | Static migration lint (naming, order, transaction safety) |
| `infra/ci/auth-stub.sql` | CI-only `auth` schema stub so migrations replay on plain PostGIS |

## CI jobs

Branch protection on `dev` and `main` should require exactly these check names:

| Check | What it proves |
|---|---|
| `secret-scan` | gitleaks (pinned v8.30.1, checksum verified) finds no secret in the tree or history; no `.env` file is tracked |
| `typecheck` | `tsc --noEmit` across all workspaces |
| `lint` | ESLint + Prettier across all workspaces |
| `unit-tests` | Vitest/Jest suites across all workspaces |
| `env-contract` | Every required env **name** is documented; no secret sits behind a public prefix |
| `migration-lint` | Static lint, then every migration applied from zero to PostGIS, then an RLS gate |
| `build-web` | `next build` for merchant and admin portals with placeholder build-time values |
| `hygiene-and-verify` | Additive gate running `node infra/scripts/verify-monorepo.mjs` (`banlis-hygiene-and-verify.yml`) |

`env-contract` is an extra gate beyond the plan's six; it is what keeps
`infra/env/.env.example` honest as the app grows.

Before the Stage 3 scaffold lands there is no root `package.json`, so the
workspace jobs emit a notice and pass instead of failing. Once the scaffold
exists, the same jobs become strict: a missing lockfile is a warning, a
failing script fails the job.

### Scaffold coupling (for the workspace owner)

- Root `package.json` should declare `"packageManager": "pnpm@10.33.0"` and
  `"engines": { "node": ">=22 <23" }` to match `PNPM_VERSION` /
  `NODE_VERSION` in `ci.yml`. If a different pnpm version is pinned, update
  both `ci.yml` env values and the default in `.github/actions/setup/action.yml`
  in the same PR — pnpm's setup action rejects a mismatch.
- Scripts are discovered by name across the workspace: `typecheck`, `lint`,
  `format:check`, `test`, `build`. A workspace without a script is skipped;
  a workspace with a failing script fails its gate.
- `build-web` builds `./apps/merchant-web` and `./apps/admin-web` only, with
  placeholder `NEXT_PUBLIC_*` values. If a web app reads additional
  build-time env names, add non-secret CI placeholders for them to that job.

## Local usage

```bash
# Full hygiene + env contract + typecheck + lint + test gate
node infra/scripts/verify-monorepo.mjs

# Include workspace build verification
node infra/scripts/verify-monorepo.mjs --with-build

# Env contract for one surface, using your local .env
node infra/scripts/validate-env.mjs --app customer-mobile --env-file .env.local

# All surfaces against the process environment
node infra/scripts/validate-env.mjs --all

# Verify the committed example file documents the whole contract
node infra/scripts/validate-env.mjs --all --check-example infra/env/.env.example

# Migration naming/transaction lint
node infra/scripts/lint-migrations.mjs --dir supabase/migrations

# Apply migrations locally (needs a Postgres with PostGIS)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/ci/auth-stub.sql   # CI only, never a hosted project
```

Windows PowerShell onboarding and diagnostics:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/check-dev-toolchain.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/bootstrap-local.ps1
```

## Secrets policy

- Names are committed; values never are. Values live in Obot Vault (bots),
  GitHub Actions secrets (CI), EAS environment variables / secrets (builds),
  and Supabase/Vercel environment variables (runtime).
- CI needs **no secrets** for PRs from any branch: every gate above is
  offline or uses throwaway local service credentials.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only. The env validator fails if any
  public prefix carries `SERVICE_ROLE`, `SECRET`, `PRIVATE`, or `PASSWORD`.
- gitleaks runs on the working tree and the full history; a tracked `.env`
  file fails the build even if empty.

## Deliberately not created here

- No GitHub repository, branch protection, or collaborator changes.
- No Supabase / Vercel / EAS project, domain, or credential.
- No store submission, no Apple/Google account work.
- No global tool installs.

Those need the approval gates in plan §5.3 and §13. Production deployment
still requires explicit Project Owner authorization.

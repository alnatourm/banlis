# Banlis — infrastructure scripts

Two dependency-free Node scripts (Node 18+). Both print **names and statuses
only**; neither reads a secret into output, writes files, or calls the network.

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

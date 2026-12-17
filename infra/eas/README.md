# Banlis — EAS build and submit profiles

`eas.json` here is the single source of truth for both Expo apps:

- `apps/customer-mobile` — bundle ID `com.otech.banlis`, scheme `banlis://`
- `apps/rider-mobile` — bundle ID `com.otech.banlis.rider`, scheme `banlisrider://`

EAS only reads an `eas.json` next to the app's `app.config.ts`, so copy this
file into each app directory when the scaffold lands (keep this copy as the
reviewed template):

```bash
cp infra/eas/eas.json apps/customer-mobile/eas.json
cp infra/eas/eas.json apps/rider-mobile/eas.json
```

App-specific identifiers stay in each app's `app.config.ts`
(`android.package`, `ios.bundleIdentifier`, `extra.eas.projectId`,
`updates.url`). Nothing app-specific or secret belongs in this file.

## Profiles

| Profile | Distribution | Output | EAS environment | Use |
|---|---|---|---|---|
| `development` | Internal | Android APK, iOS dev client | `development` | Native modules + dev client on real devices |
| `preview` | Internal | Android APK, iOS ad-hoc | `preview` | QA on real devices, per-PR builds |
| `production` | Store | Android AAB, iOS archive | `production` | TestFlight / Play internal, then staged rollout |

`cli.appVersionSource: "remote"` with `autoIncrement` on `production` means EAS
owns `versionCode` / `buildNumber`. Marketing version (`expo.version`) is
bumped in `app.config.ts` at release cut.

`cli.requireCommit: true` blocks a build from a dirty working tree, so every
binary maps to a commit.

`environment` on each profile points at **EAS environment variables** — create
them in the Expo dashboard (or `eas env:create`) per environment. Values are
never stored in this repository.

## First-time setup (needs approval, not done yet)

1. Expo organization + project per app; put `extra.eas.projectId` in each
   `app.config.ts`.
2. `eas login` as the OTECH Expo account (never share the password; use the
   account owner's session).
3. Add EAS environment variables for `development`, `preview`, `production`
   using the names in `infra/env/.env.example`.
4. Android: upload the keystore via `eas credentials` (EAS can generate and
   store it). iOS: Apple Developer account, provisioning profiles and APNs key
   through `eas credentials`.
5. Push credentials: FCM service account (Android) and APNs key (iOS) uploaded
   to EAS — never committed, never in `google-services.json` in Git.

## Commands

```bash
# Dev client for a physical device
eas build --profile development --platform android

# Internal QA build
eas build --profile preview --platform all

# Release candidate
eas build --profile production --platform all
eas submit --profile production --platform android   # Play internal, draft

# OTA JS-only update (never for native changes)
eas update --branch production --message "fix: checkout copy"
```

iOS submit identifiers (`appleId`, `ascAppId`, `appleTeamId`) are intentionally
absent: supply them through `eas submit` prompts or CI secrets when the Apple
account exists.

## Versioning and OTA rules

- Runtime version policy: `appVersion`. A JS update only reaches binaries with
  the same native version; any native dependency change requires a store build.
- Channels: `development`, `preview`, `production` — one per profile.
- Rollout: 10% → 24-hour soak → 50% → 100%, and do not widen if crash-free
  sessions < 99.5%.
- Keep the previous store build live until the new one is verified.

## Never commit

Keystores (`.jks`, `.keystore`), `google-services.json`, `GoogleService-Info.plist`,
APNs `.p8` keys, provisioning profiles, or any `.env` file. CI's `secret-scan`
job and the tracked-`.env` check enforce this.

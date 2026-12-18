import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  APPS,
  EXIT_FAIL,
  EXIT_OK,
  EXIT_USAGE,
  parseEnvFile,
  validateLiveEnv
} from './check-live-env.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = resolve(__dirname, 'check-live-env.mjs');

function makeSyntheticJwt(role) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ role, iss: 'banlis-test' })).toString('base64url');
  return `${header}.${payload}.synthetic_sig`;
}

function buildValidLiveEnv(overrides = {}) {
  const anonJwt = makeSyntheticJwt('anon');
  const serviceJwt = makeSyntheticJwt('service_role');

  const base = {
    EXPO_PUBLIC_SUPABASE_URL: 'https://banlis-live-test.supabase.co',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: anonJwt,
    EXPO_PUBLIC_MAPS_API_KEY_ANDROID: 'banlis-test-maps-android-key',
    EXPO_PUBLIC_MAPS_API_KEY_IOS: 'banlis-test-maps-ios-key',
    EXPO_PUBLIC_SENTRY_DSN: 'https://banlis-sentry-mobile.ingest.sentry.io/1',
    EXPO_PUBLIC_ENV: 'production',

    NEXT_PUBLIC_SUPABASE_URL: 'https://banlis-live-test.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonJwt,
    NEXT_PUBLIC_ENV: 'production',
    SENTRY_DSN: 'https://banlis-sentry-web.ingest.sentry.io/2',

    SUPABASE_URL: 'https://banlis-live-test.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: serviceJwt,
    PAYMENT_PROVIDER: 'moyasar',
    PAYMENT_API_KEY: 'banlis-test-payment-api-key',
    PAYMENT_WEBHOOK_SECRET: 'banlis-test-webhook-secret',
    SMS_PROVIDER: 'unifonic',
    SMS_API_KEY: 'banlis-test-sms-api-key',
    SMS_SENDER_ID: 'BANLIS',
    MAPS_SERVER_API_KEY: 'banlis-test-maps-server-key',
    EXPO_ACCESS_TOKEN: 'banlis-test-expo-access-token',

    EXPO_TOKEN: 'banlis-test-expo-token',
    VERCEL_TOKEN: 'banlis-test-vercel-token',
    SUPABASE_ACCESS_TOKEN: 'banlis-test-supabase-access-token',
    SUPABASE_DB_PASSWORD_STAGING: 'banlis-test-db-pw-staging',
    SUPABASE_DB_PASSWORD_PROD: 'banlis-test-db-pw-prod',
    ...overrides
  };

  const map = new Map();
  for (const [k, v] of Object.entries(base)) {
    if (v !== undefined) map.set(k, v);
  }
  return map;
}

test('APPS contract matches expected Banlis surfaces', () => {
  assert.deepEqual(Object.keys(APPS), [
    'customer-mobile',
    'rider-mobile',
    'merchant-web',
    'admin-web',
    'edge-functions',
    'ci'
  ]);
});

test('passes when all surfaces satisfy the live environment contract', () => {
  const report = validateLiveEnv(buildValidLiveEnv(), { all: true });
  assert.equal(report.ok, true);
  assert.equal(report.crossSurface.ok, true);
  assert.deepEqual(report.crossSurface.errors, []);
  assert.deepEqual(report.crossSurface.warnings, []);
  for (const surface of report.surfaces) {
    assert.equal(surface.missing.length, 0);
    assert.equal(surface.errors.length, 0);
    assert.equal(surface.warnings.length, 0);
  }
});

test('flags missing required variables', () => {
  const env = buildValidLiveEnv({ EXPO_PUBLIC_MAPS_API_KEY_IOS: undefined });
  const report = validateLiveEnv(env, { apps: ['customer-mobile'] });
  assert.equal(report.ok, false);
  assert.deepEqual(report.surfaces[0].missing, ['EXPO_PUBLIC_MAPS_API_KEY_IOS']);
  assert.match(report.surfaces[0].errors.join('\n'), /EXPO_PUBLIC_MAPS_API_KEY_IOS/);
});

test('flags placeholder values and invalid URLs in live mode', () => {
  const env = buildValidLiveEnv({
    EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
    NEXT_PUBLIC_SUPABASE_URL: 'https://ci-placeholder.invalid',
    PAYMENT_API_KEY: 'change-me',
    SENTRY_DSN: 'http://insecure.example.com/1'
  });
  const report = validateLiveEnv(env, { all: true });
  assert.equal(report.ok, false);
  const allErrors = [
    ...report.surfaces.flatMap((s) => s.errors),
    ...report.crossSurface.errors
  ].join('\n');
  assert.match(allErrors, /EXPO_PUBLIC_SUPABASE_URL/);
  assert.match(allErrors, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(allErrors, /PAYMENT_API_KEY.*placeholder/);
  assert.match(allErrors, /SENTRY_DSN/);
});

test('allows http://localhost in local/development context while rejecting embedded credentials', () => {
  const env = buildValidLiveEnv({
    EXPO_PUBLIC_ENV: 'local',
    EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
    NEXT_PUBLIC_ENV: 'local',
    NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
    SUPABASE_URL: 'https://user:pass@banlis-live-test.supabase.co'
  });
  const report = validateLiveEnv(env, {
    apps: ['customer-mobile', 'merchant-web', 'edge-functions']
  });
  assert.equal(report.surfaces[0].errors.length, 0);
  assert.equal(report.surfaces[1].errors.length, 0);
  assert.match(report.surfaces[2].errors.join('\n'), /SUPABASE_URL: URL must not embed credentials/);
});

test('rejects server-only secrets behind EXPO_PUBLIC_ or NEXT_PUBLIC_', () => {
  const sharedSecret = 'banlis-unit-shared-secret-value';
  const env = buildValidLiveEnv({
    PAYMENT_WEBHOOK_SECRET: sharedSecret,
    EXPO_PUBLIC_CUSTOM_HOOK: sharedSecret,
    NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: 'forbidden-name-key',
    EXPO_PUBLIC_WEBHOOK_TOKEN: ['wh', 'sec_unit_test_secret'].join(''),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: makeSyntheticJwt('service_role')
  });

  const report = validateLiveEnv(env, { all: true });
  assert.equal(report.ok, false);

  const combined = [
    ...report.surfaces.flatMap((s) => s.errors),
    ...report.crossSurface.errors
  ].join('\n');

  assert.match(combined, /EXPO_PUBLIC_CUSTOM_HOOK: matches server-only secret PAYMENT_WEBHOOK_SECRET/);
  assert.match(combined, /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: server-only marker "SERVICE_ROLE"/);
  assert.match(combined, /EXPO_PUBLIC_WEBHOOK_TOKEN: webhook signing secret/);
  assert.match(combined, /NEXT_PUBLIC_SUPABASE_ANON_KEY: JWT carries role "service_role"/);
  assert.equal(combined.includes(sharedSecret), false);
});

test('rejects anon JWT in SUPABASE_SERVICE_ROLE_KEY', () => {
  const env = buildValidLiveEnv({
    SUPABASE_SERVICE_ROLE_KEY: makeSyntheticJwt('anon')
  });
  const report = validateLiveEnv(env, { apps: ['edge-functions'] });
  assert.equal(report.ok, false);
  assert.match(
    report.surfaces[0].errors.join('\n'),
    /SUPABASE_SERVICE_ROLE_KEY: JWT carries role "anon"/
  );
});

test('detects cross-surface URL, anon key, env stage, and maps key mismatches', () => {
  const env = buildValidLiveEnv({
    EXPO_PUBLIC_SUPABASE_URL: 'https://banlis-mobile.supabase.co',
    NEXT_PUBLIC_SUPABASE_URL: 'https://banlis-web.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: makeSyntheticJwt('anon') + '_different',
    EXPO_PUBLIC_ENV: 'staging',
    NEXT_PUBLIC_ENV: 'production',
    MAPS_SERVER_API_KEY: 'banlis-test-maps-android-key'
  });

  const report = validateLiveEnv(env, { all: true });
  assert.equal(report.ok, false);
  const cross = report.crossSurface.errors.join('\n');
  assert.match(cross, /Cross-surface Supabase URL mismatch/);
  assert.match(cross, /Cross-surface Supabase anon key mismatch/);
  assert.match(cross, /Cross-surface environment stage mismatch/);
  assert.match(cross, /MAPS_SERVER_API_KEY must be distinct/);
});

test('strict mode promotes warnings (identical DB passwords / pending provider) to errors', () => {
  const env = buildValidLiveEnv({
    PAYMENT_PROVIDER: 'sandbox_mock',
    SUPABASE_DB_PASSWORD_PROD: 'banlis-test-db-pw-staging'
  });

  const nonStrict = validateLiveEnv(env, { all: true, strict: false });
  assert.equal(nonStrict.ok, true);
  assert.ok(nonStrict.surfaces.some((s) => s.warnings.length > 0));
  assert.ok(nonStrict.crossSurface.warnings.length > 0);

  const strict = validateLiveEnv(env, { all: true, strict: true });
  assert.equal(strict.ok, false);
  assert.ok(strict.surfaces.some((s) => s.errors.some((e) => e.startsWith('strict:'))));
  assert.ok(strict.crossSurface.errors.some((e) => e.startsWith('strict:')));
});

test('CLI supports --env-file, --app, --json, --help, usage errors, and never leaks values', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'banlis-live-env-'));
  try {
    const envPath = join(tempDir, '.env.test');
    const sentinelSecret = 'SUPER_SECRET_SENTINEL_VALUE_DO_NOT_LEAK_9911';
    const envMap = buildValidLiveEnv({
      PAYMENT_WEBHOOK_SECRET: sentinelSecret,
      EXPO_PUBLIC_LEAK: sentinelSecret
    });

    const lines = [];
    for (const [key, val] of envMap.entries()) {
      lines.push(`${key}=${val}`);
    }
    writeFileSync(envPath, lines.join('\n') + '\n', 'utf8');

    const parsed = parseEnvFile(envPath);
    assert.equal(parsed.entries.get('PAYMENT_WEBHOOK_SECRET'), sentinelSecret);

    const failRun = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--env-file', envPath, '--all', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(failRun.status, EXIT_FAIL);
    assert.equal(failRun.stdout.includes(sentinelSecret), false);
    assert.equal(failRun.stderr.includes(sentinelSecret), false);
    const jsonReport = JSON.parse(failRun.stdout);
    assert.equal(jsonReport.ok, false);
    assert.match(jsonReport.crossSurface.errors.join('\n'), /EXPO_PUBLIC_LEAK/);

    // Now write a clean .env file and verify exit 0
    const cleanEnvPath = join(tempDir, '.env.clean');
    const cleanMap = buildValidLiveEnv({ PAYMENT_WEBHOOK_SECRET: sentinelSecret });
    writeFileSync(
      cleanEnvPath,
      [...cleanMap.entries()].map(([k, v]) => `${k}=${v}`).join('\n') + '\n',
      'utf8'
    );

    const passRun = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--env-file', cleanEnvPath, '--app', 'customer-mobile,merchant-web', '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(passRun.status, EXIT_OK);
    assert.equal(passRun.stdout.includes(sentinelSecret), false);
    const passJson = JSON.parse(passRun.stdout);
    assert.equal(passJson.ok, true);
    assert.equal(passJson.surfaces.length, 2);

    const helpRun = spawnSync(process.execPath, [SCRIPT_PATH, '--help'], { encoding: 'utf8' });
    assert.equal(helpRun.status, EXIT_OK);
    assert.match(helpRun.stdout, /--env-file/);

    const badArgRun = spawnSync(process.execPath, [SCRIPT_PATH, '--bogus'], { encoding: 'utf8' });
    assert.equal(badArgRun.status, EXIT_USAGE);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

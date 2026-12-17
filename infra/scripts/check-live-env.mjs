#!/usr/bin/env node
/**
 * Banlis — cross-surface live environment contract validator (values never logged).
 *
 * Validates per-surface and cross-surface environment contracts across:
 *   customer-mobile, rider-mobile, merchant-web, admin-web, edge-functions, ci
 * Aligned with infra/scripts/validate-env.mjs and docs/DEPLOYMENT_RUNBOOK.md.
 *
 * Privacy / safety guarantees:
 *   - Never prints, logs, stores in reports, or transmits any variable value.
 *   - Reads only process.env or a local .env file; no network; writes nothing to disk.
 *
 * Usage:
 *   node infra/scripts/check-live-env.mjs --all
 *   node infra/scripts/check-live-env.mjs --env-file .env.staging --all --strict
 *   node infra/scripts/check-live-env.mjs --app customer-mobile,merchant-web --json
 *   node infra/scripts/check-live-env.mjs --help
 *
 * Exit codes: 0 = pass, 1 = contract violation, 2 = usage error.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXIT_OK = 0;
export const EXIT_FAIL = 1;
export const EXIT_USAGE = 2;

export const ALLOWED_ENVS = Object.freeze([
  'local',
  'development',
  'preview',
  'staging',
  'production',
  'ci'
]);

export const PUBLIC_PREFIXES = Object.freeze(['EXPO_PUBLIC_', 'NEXT_PUBLIC_']);

const PUBLIC_FORBIDDEN_NAME_MARKERS = Object.freeze([
  'SERVICE_ROLE',
  'SECRET',
  'PRIVATE',
  'PASSWORD',
  'ACCESS_TOKEN',
  'WEBHOOK',
  'DB_PASSWORD',
  'SERVER_API_KEY',
  'VERCEL_TOKEN',
  'EXPO_TOKEN',
  'ADMIN_TOKEN',
  'SIGNING_KEY'
]);

const SERVER_ONLY_KEYS = Object.freeze([
  'SUPABASE_SERVICE_ROLE_KEY',
  'PAYMENT_API_KEY',
  'PAYMENT_WEBHOOK_SECRET',
  'SMS_API_KEY',
  'MAPS_SERVER_API_KEY',
  'EXPO_ACCESS_TOKEN',
  'EXPO_TOKEN',
  'VERCEL_TOKEN',
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_DB_PASSWORD_STAGING',
  'SUPABASE_DB_PASSWORD_PROD'
]);

const PLACEHOLDER_EXACT_RE =
  /^(change[-_ ]?me|replace[-_ ]?me|your[-_ ].*|todo|tbd|x{3,}|placeholder|dummy|example|sample|insert[-_ ].*|put[-_ ].*|fill[-_ ].*|not[-_ ]?set|none|null|undefined)$/i;
const PLACEHOLDER_TOKEN_RE =
  /\b(change[-_ ]?me|replace[-_ ]?me|ci[-_ ]?placeholder|not[-_ ]?a[-_ ]?real[-_ ]?key|placeholder)\b/i;
const PLACEHOLDER_PREFIX_RE = /^(your[-_]|dummy[-_]|sample[-_]|test[-_]placeholder)/i;
const REPEATED_CHAR_RE = /^(.)\1{5,}$/;
const TEMPLATE_BRACKET_RE = /^<[^>]+>$/;

const PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'localhost.localdomain'
]);

const PUBLIC_SECRET_VALUE_PATTERNS = [
  { label: 'webhook signing secret (whsec_)', re: /^whsec_/i },
  { label: 'private/secret API key (sk_/rk_)', re: /^(sk|rk)_(live|test)_/i },
  { label: 'server email API key (re_)', re: /^re_[A-Za-z0-9]{16,}/ }
];

export const APPS = Object.freeze({
  'customer-mobile': {
    label: 'Customer mobile app (Expo)',
    surface: 'mobile',
    envName: 'EXPO_PUBLIC_ENV',
    supabaseUrlName: 'EXPO_PUBLIC_SUPABASE_URL',
    supabaseAnonKeyName: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    required: [
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_MAPS_API_KEY_ANDROID',
      'EXPO_PUBLIC_MAPS_API_KEY_IOS',
      'EXPO_PUBLIC_ENV'
    ],
    optional: ['EXPO_PUBLIC_SENTRY_DSN']
  },
  'rider-mobile': {
    label: 'Rider mobile app (Expo)',
    surface: 'mobile',
    envName: 'EXPO_PUBLIC_ENV',
    supabaseUrlName: 'EXPO_PUBLIC_SUPABASE_URL',
    supabaseAnonKeyName: 'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    required: [
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_MAPS_API_KEY_ANDROID',
      'EXPO_PUBLIC_MAPS_API_KEY_IOS',
      'EXPO_PUBLIC_ENV'
    ],
    optional: ['EXPO_PUBLIC_SENTRY_DSN']
  },
  'merchant-web': {
    label: 'Merchant portal (Next.js)',
    surface: 'web',
    envName: 'NEXT_PUBLIC_ENV',
    supabaseUrlName: 'NEXT_PUBLIC_SUPABASE_URL',
    supabaseAnonKeyName: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    required: [
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_ENV'
    ],
    optional: ['SENTRY_DSN']
  },
  'admin-web': {
    label: 'Admin console (Next.js)',
    surface: 'web',
    envName: 'NEXT_PUBLIC_ENV',
    supabaseUrlName: 'NEXT_PUBLIC_SUPABASE_URL',
    supabaseAnonKeyName: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    required: [
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_ENV'
    ],
    optional: ['SENTRY_DSN']
  },
  'edge-functions': {
    label: 'Supabase Edge Functions (server-only)',
    surface: 'server',
    envName: null,
    supabaseUrlName: 'SUPABASE_URL',
    supabaseAnonKeyName: null,
    required: [
      'SUPABASE_SERVICE_ROLE_KEY',
      'PAYMENT_PROVIDER',
      'PAYMENT_API_KEY',
      'PAYMENT_WEBHOOK_SECRET',
      'SMS_PROVIDER',
      'SMS_API_KEY',
      'SMS_SENDER_ID',
      'MAPS_SERVER_API_KEY',
      'EXPO_ACCESS_TOKEN'
    ],
    optional: ['SUPABASE_URL']
  },
  ci: {
    label: 'GitHub Actions secrets',
    surface: 'ci',
    envName: null,
    supabaseUrlName: null,
    supabaseAnonKeyName: null,
    required: [
      'EXPO_TOKEN',
      'VERCEL_TOKEN',
      'SUPABASE_ACCESS_TOKEN',
      'SUPABASE_DB_PASSWORD_STAGING',
      'SUPABASE_DB_PASSWORD_PROD'
    ],
    optional: []
  }
});

export class UsageError extends Error {}

function usageError(message) {
  throw new UsageError(message);
}

export function printHelp() {
  console.log(`Banlis cross-surface live environment validator (names & statuses only, never values)

Usage:
  node infra/scripts/check-live-env.mjs [options]

Options:
  --all                 Validate all surfaces (default when no --app is given).
  --app <name[,name]>   Validate one or more surfaces. Repeatable.
                        Known: ${Object.keys(APPS).join(', ')}
  --env-file <path>     Read variables from a local .env file instead of process.env.
  --strict              Treat warnings as failures.
  --list                Print surface contracts (names only) and exit.
  --json                Emit machine-readable JSON output (no values).
  --help, -h            Show this help.

Exit codes: 0 pass, 1 contract violation, 2 usage error.`);
}

export function parseArgs(argv) {
  const opts = {
    apps: [],
    all: false,
    envFile: null,
    strict: false,
    json: false,
    list: false,
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const flag = eq === -1 ? arg : arg.slice(0, eq);
    const inline = eq === -1 ? null : arg.slice(eq + 1);
    const takeValue = () => {
      if (inline !== null) return inline;
      i += 1;
      if (i >= argv.length) usageError(`missing value for ${flag}`);
      return argv[i];
    };

    switch (flag) {
      case '--app': {
        const names = takeValue()
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean);
        if (names.length === 0) usageError('--app requires at least one surface name');
        opts.apps.push(...names);
        break;
      }
      case '--all':
        opts.all = true;
        break;
      case '--env-file':
        opts.envFile = takeValue();
        if (!opts.envFile) usageError('--env-file requires a file path');
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--list':
        opts.list = true;
        break;
      case '--help':
      case '-h':
        opts.help = true;
        break;
      default:
        usageError(`unknown option: ${arg}`);
    }
  }

  return opts;
}

export function selectApps(opts) {
  if (opts.all || opts.apps.length === 0) return Object.keys(APPS);
  const unknown = opts.apps.filter((name) => !APPS[name]);
  if (unknown.length > 0) {
    usageError(`unknown surface(s): ${unknown.join(', ')}. Known: ${Object.keys(APPS).join(', ')}`);
  }
  return [...new Set(opts.apps)];
}

/**
 * Parses a .env file into a name -> value Map. Values stay strictly in memory.
 */
export function parseEnvFile(filePath) {
  let text;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    throw new UsageError(`cannot read env file: ${filePath}`);
  }

  const entries = new Map();
  const duplicates = [];

  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const body = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const eq = body.indexOf('=');
    if (eq <= 0) continue;

    const name = body.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue;

    let value = body.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    if (entries.has(name)) duplicates.push(name);
    entries.set(name, value);
  }

  return { entries, duplicates, path: filePath };
}

function isPublicName(name) {
  return PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function publicNameIssues(name) {
  const issues = [];
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
    issues.push(`${name}: variable names must be UPPER_SNAKE_CASE`);
  }
  if (isPublicName(name)) {
    const marker = PUBLIC_FORBIDDEN_NAME_MARKERS.find((word) => name.includes(word));
    if (marker) {
      issues.push(
        `${name}: server-only marker "${marker}" is forbidden behind a client-public prefix`
      );
    }
  }
  return issues;
}

function isPlaceholderValue(value) {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  if (PLACEHOLDER_EXACT_RE.test(trimmed)) return true;
  if (PLACEHOLDER_TOKEN_RE.test(trimmed)) return true;
  if (PLACEHOLDER_PREFIX_RE.test(trimmed)) return true;
  if (TEMPLATE_BRACKET_RE.test(trimmed)) return true;
  if (REPEATED_CHAR_RE.test(trimmed)) return true;
  return false;
}

function isLocalhostHost(hostname) {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

function isPlaceholderHost(hostname) {
  const host = hostname.toLowerCase();
  if (PLACEHOLDER_HOSTS.has(host)) return true;
  if (host.endsWith('.invalid') || host.endsWith('.example') || host.includes('.example.')) {
    return true;
  }
  return false;
}

function parseUrlStrict(name, value, { allowLocalHttp = false, isDsn = false } = {}) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: `${name}: invalid URL format` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: `${name}: URL must not embed credentials` };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { ok: false, error: `${name}: URL is missing a hostname` };
  }

  if (isPlaceholderHost(host)) {
    return { ok: false, error: `${name}: URL uses a placeholder hostname` };
  }

  const isLocalHost = isLocalhostHost(host) || host === '0.0.0.0' || host.endsWith('.local');

  if (isDsn) {
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: `${name}: DSN must use https://` };
    }
    if (isLocalHost) {
      return { ok: false, error: `${name}: DSN must not target a local/loopback host` };
    }
    return { ok: true, origin: parsed.origin.toLowerCase() };
  }

  if (parsed.protocol === 'https:') {
    if (isLocalHost && !allowLocalHttp) {
      return { ok: false, error: `${name}: live URL must not target localhost/loopback` };
    }
    if (!isLocalHost && !host.includes('.')) {
      return { ok: false, error: `${name}: URL hostname must be a valid domain` };
    }
    if (parsed.search || parsed.hash) {
      return { ok: false, error: `${name}: base URL must not include query parameters or fragments` };
    }
    return { ok: true, origin: parsed.origin.toLowerCase() };
  }

  if (parsed.protocol === 'http:' && allowLocalHttp && isLocalhostHost(host)) {
    if (parsed.search || parsed.hash) {
      return { ok: false, error: `${name}: base URL must not include query parameters or fragments` };
    }
    return { ok: true, origin: parsed.origin.toLowerCase() };
  }

  return {
    ok: false,
    error: `${name}: must be an https:// URL${allowLocalHttp ? ' (http://localhost is allowed only in local/development)' : ''}`
  };
}

function decodeJwtRole(value) {
  if (!/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const parts = value.split('.');
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(json);
    return typeof payload?.role === 'string' ? payload.role.toLowerCase() : null;
  } catch {
    return null;
  }
}

function localContextForSurface(app, entries) {
  const envName = APPS[app].envName;
  if (!envName) return false;
  const raw = (entries.get(envName) ?? '').trim().toLowerCase();
  return raw === 'local' || raw === 'development';
}

function validateVariableValue(name, value, { allowLocalHttp }) {
  const errors = [];
  const warnings = [];

  if (value !== value.trim()) {
    errors.push(`${name}: value has leading or trailing whitespace`);
  }

  const trimmed = value.trim();
  if (isPlaceholderValue(trimmed)) {
    errors.push(`${name}: value looks like a placeholder`);
    return { errors, warnings, origin: null };
  }

  let origin = null;

  if (name.endsWith('_URL')) {
    const urlCheck = parseUrlStrict(name, trimmed, { allowLocalHttp, isDsn: false });
    if (!urlCheck.ok) errors.push(urlCheck.error);
    else origin = urlCheck.origin;
  }

  if (name.endsWith('_DSN')) {
    const dsnCheck = parseUrlStrict(name, trimmed, { allowLocalHttp: false, isDsn: true });
    if (!dsnCheck.ok) errors.push(dsnCheck.error);
  }

  if (name.endsWith('_ENV')) {
    if (!ALLOWED_ENVS.includes(trimmed.toLowerCase())) {
      errors.push(`${name}: must be one of ${ALLOWED_ENVS.join(' | ')}`);
    }
  }

  if (name === 'PAYMENT_PROVIDER' && !['moyasar', 'hyperpay'].includes(trimmed.toLowerCase())) {
    warnings.push(`${name}: expected moyasar or hyperpay (decision pending, value not yet enforced)`);
  }

  if (name === 'SMS_PROVIDER' && !['unifonic', 'twilio'].includes(trimmed.toLowerCase())) {
    warnings.push(`${name}: expected unifonic or twilio (decision pending, value not yet enforced)`);
  }

  if (isPublicName(name)) {
    for (const pattern of PUBLIC_SECRET_VALUE_PATTERNS) {
      if (pattern.re.test(trimmed)) {
        errors.push(`${name}: ${pattern.label} is forbidden behind a client-public prefix`);
      }
    }
    const role = decodeJwtRole(trimmed);
    if (role === 'service_role') {
      errors.push(`${name}: JWT carries role "service_role" and must never sit behind a public prefix`);
    } else if (name.endsWith('_ANON_KEY') && role !== null && role !== 'anon') {
      warnings.push(`${name}: JWT carries unexpected role claim`);
    }
  }

  if (name === 'SUPABASE_SERVICE_ROLE_KEY') {
    const role = decodeJwtRole(trimmed);
    if (role === 'anon') {
      errors.push(`${name}: JWT carries role "anon" instead of "service_role"`);
    }
  }

  return { errors, warnings, origin };
}

/**
 * Pure validation engine. Accepts a Map<string, string> and returns a report
 * containing only variable names, surface names, counts, and status messages.
 */
export function validateLiveEnv(entries, opts = {}, meta = {}) {
  const apps = selectApps(opts);
  const duplicates = Array.isArray(meta.duplicates) ? meta.duplicates : [];
  const strict = Boolean(opts.strict);

  const serverSecretValues = new Map();
  for (const key of SERVER_ONLY_KEYS) {
    const val = entries.get(key);
    if (typeof val === 'string' && val.trim() !== '') {
      serverSecretValues.set(key, val.trim());
    }
  }

  const surfaceUrlOrigins = new Map();
  const checkedPublicVars = new Set();

  const surfaces = apps.map((app) => {
    const spec = APPS[app];
    const allowLocalHttp = localContextForSurface(app, entries);
    const missing = [];
    const errors = [];
    const warnings = [];

    for (const name of [...spec.required, ...spec.optional]) {
      errors.push(...publicNameIssues(name));
    }

    const inspectVar = (name, isRequired) => {
      const raw = entries.get(name);
      if (raw === undefined || raw.trim() === '') {
        if (isRequired) missing.push(name);
        return;
      }

      if (isPublicName(name)) {
        checkedPublicVars.add(name);
        const trimmed = raw.trim();
        for (const [serverKey, serverVal] of serverSecretValues.entries()) {
          if (trimmed === serverVal) {
            errors.push(
              `${name}: matches server-only secret ${serverKey} and must never be exposed publicly`
            );
          }
        }
      }

      const outcome = validateVariableValue(name, raw, { allowLocalHttp });
      errors.push(...outcome.errors);
      warnings.push(...outcome.warnings);

      if (name === spec.supabaseUrlName && outcome.origin) {
        surfaceUrlOrigins.set(`${app}:${name}`, { varName: name, origin: outcome.origin });
      }
    };

    for (const name of spec.required) inspectVar(name, true);
    for (const name of spec.optional) inspectVar(name, false);

    for (const name of missing) {
      errors.push(`${name}: required variable is missing or empty`);
    }

    if (strict && warnings.length > 0) {
      errors.push(...warnings.map((warning) => `strict: ${warning}`));
    }

    return {
      app,
      label: spec.label,
      surface: spec.surface,
      requiredTotal: spec.required.length,
      requiredPresent: spec.required.length - missing.length,
      missing,
      errors,
      warnings
    };
  });

  if (duplicates.length > 0 && surfaces.length > 0) {
    const unique = [...new Set(duplicates)];
    surfaces[0].errors.push(`duplicate keys in env file: ${unique.join(', ')}`);
  }

  // Cross-surface checks (never expose values)
  const crossErrors = [];
  const crossWarnings = [];
  let checksRun = 0;

  // 1. Scan ALL public-prefixed keys present in the env (including extra non-contract keys)
  checksRun += 1;
  for (const [name, raw] of entries.entries()) {
    if (!isPublicName(name) || checkedPublicVars.has(name)) continue;
    crossErrors.push(...publicNameIssues(name));
    if (typeof raw !== 'string' || raw.trim() === '') continue;
    const trimmed = raw.trim();
    for (const [serverKey, serverVal] of serverSecretValues.entries()) {
      if (trimmed === serverVal) {
        crossErrors.push(
          `${name}: matches server-only secret ${serverKey} and must never be exposed publicly`
        );
      }
    }
    for (const pattern of PUBLIC_SECRET_VALUE_PATTERNS) {
      if (pattern.re.test(trimmed)) {
        crossErrors.push(`${name}: ${pattern.label} is forbidden behind a client-public prefix`);
      }
    }
    const role = decodeJwtRole(trimmed);
    if (role === 'service_role') {
      crossErrors.push(
        `${name}: JWT carries role "service_role" and must never sit behind a public prefix`
      );
    }
  }

  // 2. Supabase URL alignment across selected surfaces
  checksRun += 1;
  if (surfaceUrlOrigins.size > 1) {
    const byOrigin = new Map();
    for (const { varName, origin } of surfaceUrlOrigins.values()) {
      if (!byOrigin.has(origin)) byOrigin.set(origin, new Set());
      byOrigin.get(origin).add(varName);
    }
    if (byOrigin.size > 1) {
      const varGroups = [...byOrigin.values()].map((set) => [...set].join('/'));
      crossErrors.push(
        `Cross-surface Supabase URL mismatch between [${varGroups.join('] and [')}] — all surfaces must target the same Supabase project`
      );
    }
  }

  // 3. Supabase anon key alignment across selected mobile and web surfaces
  const hasMobile = apps.includes('customer-mobile') || apps.includes('rider-mobile');
  const hasWeb = apps.includes('merchant-web') || apps.includes('admin-web');
  if (hasMobile && hasWeb) {
    checksRun += 1;
    const mobileAnon = entries.get('EXPO_PUBLIC_SUPABASE_ANON_KEY')?.trim() ?? '';
    const webAnon = entries.get('NEXT_PUBLIC_SUPABASE_ANON_KEY')?.trim() ?? '';
    if (mobileAnon && webAnon && mobileAnon !== webAnon) {
      crossErrors.push(
        'Cross-surface Supabase anon key mismatch between EXPO_PUBLIC_SUPABASE_ANON_KEY and NEXT_PUBLIC_SUPABASE_ANON_KEY'
      );
    }

    checksRun += 1;
    const mobileEnv = entries.get('EXPO_PUBLIC_ENV')?.trim().toLowerCase() ?? '';
    const webEnv = entries.get('NEXT_PUBLIC_ENV')?.trim().toLowerCase() ?? '';
    if (mobileEnv && webEnv && mobileEnv !== webEnv) {
      crossErrors.push(
        'Cross-surface environment stage mismatch between EXPO_PUBLIC_ENV and NEXT_PUBLIC_ENV'
      );
    }
  }

  // 4. Maps server key must differ from mobile public Maps keys
  if (apps.includes('edge-functions') && hasMobile) {
    checksRun += 1;
    const serverMaps = entries.get('MAPS_SERVER_API_KEY')?.trim() ?? '';
    const androidMaps = entries.get('EXPO_PUBLIC_MAPS_API_KEY_ANDROID')?.trim() ?? '';
    const iosMaps = entries.get('EXPO_PUBLIC_MAPS_API_KEY_IOS')?.trim() ?? '';
    if (serverMaps && (serverMaps === androidMaps || serverMaps === iosMaps)) {
      crossErrors.push(
        'MAPS_SERVER_API_KEY must be distinct from EXPO_PUBLIC_MAPS_API_KEY_ANDROID/IOS'
      );
    }
  }

  // 5. Staging vs production DB passwords in CI should be distinct
  if (apps.includes('ci')) {
    checksRun += 1;
    const stagingPw = entries.get('SUPABASE_DB_PASSWORD_STAGING')?.trim() ?? '';
    const prodPw = entries.get('SUPABASE_DB_PASSWORD_PROD')?.trim() ?? '';
    if (stagingPw && prodPw && stagingPw === prodPw) {
      crossWarnings.push(
        'SUPABASE_DB_PASSWORD_STAGING and SUPABASE_DB_PASSWORD_PROD must not share the same password'
      );
    }
  }

  if (strict && crossWarnings.length > 0) {
    crossErrors.push(...crossWarnings.map((warning) => `strict: ${warning}`));
  }

  const ok =
    surfaces.every((surface) => surface.errors.length === 0) && crossErrors.length === 0;

  return {
    ok,
    strict,
    checked: meta.source ?? null,
    surfaces,
    crossSurface: {
      ok: crossErrors.length === 0,
      checksRun,
      errors: crossErrors,
      warnings: crossWarnings
    }
  };
}

function renderText(report) {
  const lines = [
    `Banlis live environment preflight — ${report.surfaces.length} surface(s)${
      report.checked ? ` (${report.checked})` : ''
    }`,
    ''
  ];

  for (const result of report.surfaces) {
    const status =
      result.errors.length > 0 ? 'FAIL' : result.warnings.length > 0 ? 'WARN' : 'PASS';
    lines.push(
      `${status}  ${result.app.padEnd(18)} ${result.requiredPresent}/${result.requiredTotal} required present`
    );
    for (const error of result.errors) lines.push(`        error: ${error}`);
    for (const warning of result.warnings) lines.push(`        warn:  ${warning}`);
  }

  const crossStatus =
    report.crossSurface.errors.length > 0
      ? 'FAIL'
      : report.crossSurface.warnings.length > 0
        ? 'WARN'
        : 'PASS';
  lines.push('');
  lines.push(
    `${crossStatus}  ${'cross-surface'.padEnd(18)} ${report.crossSurface.checksRun} contract check(s)`
  );
  for (const error of report.crossSurface.errors) lines.push(`        error: ${error}`);
  for (const warning of report.crossSurface.warnings) lines.push(`        warn:  ${warning}`);

  const failedSurfaces = report.surfaces.filter((s) => s.errors.length > 0).length;
  lines.push('');
  lines.push(
    report.ok
      ? `Result: PASS — all ${report.surfaces.length} surface(s) and cross-surface contracts passed.`
      : `Result: FAIL — ${failedSurfaces} surface(s) and ${report.crossSurface.errors.length} cross-surface issue(s) failed.`
  );
  lines.push('No variable values were printed or stored.');
  return lines.join('\n');
}

function runList(apps) {
  for (const app of apps) {
    const spec = APPS[app];
    console.log(`${app} — ${spec.label}`);
    console.log('  required:');
    for (const name of spec.required) console.log(`    ${name}`);
    if (spec.optional.length > 0) {
      console.log('  optional:');
      for (const name of spec.optional) console.log(`    ${name}`);
    }
  }
}

export function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Usage error: ${error.message}`);
      console.error('Run with --help for usage.');
      return EXIT_USAGE;
    }
    throw error;
  }

  if (opts.help) {
    printHelp();
    return EXIT_OK;
  }

  try {
    const apps = selectApps(opts);

    if (opts.list) {
      runList(apps);
      return EXIT_OK;
    }

    let entries;
    let duplicates = [];
    let source;

    if (opts.envFile) {
      const parsed = parseEnvFile(resolve(opts.envFile));
      entries = parsed.entries;
      duplicates = parsed.duplicates;
      source = `file ${parsed.path}`;
    } else {
      entries = new Map(
        Object.entries(process.env).filter(([, value]) => typeof value === 'string')
      );
      source = 'process environment';
    }

    const report = validateLiveEnv(entries, opts, { duplicates, source });

    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(renderText(report));
    }

    return report.ok ? EXIT_OK : EXIT_FAIL;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Usage error: ${error.message}`);
      return EXIT_USAGE;
    }
    console.error(`Live environment check failed: ${error.message}`);
    return EXIT_FAIL;
  }
}

function isCliEntry() {
  if (!process.argv[1]) return false;
  const scriptPath = fileURLToPath(import.meta.url);
  const invokedPath = resolve(process.argv[1]);
  return process.platform === 'win32'
    ? scriptPath.toLowerCase() === invokedPath.toLowerCase()
    : scriptPath === invokedPath;
}

if (isCliEntry()) {
  process.exitCode = main();
}

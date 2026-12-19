#!/usr/bin/env node
/**
 * Banlis — environment contract validator (variable NAMES only).
 *
 * Verifies that each Banlis surface declares every required environment
 * variable NAME, that no server-only secret sits behind a client-bundled
 * prefix, and that the committed example file documents the full contract.
 *
 * Privacy / safety guarantees:
 *   - Never prints, logs, stores or transmits a variable value.
 *   - Reads only the local environment or a local .env file; no network.
 *   - Writes nothing to disk.
 *
 * Usage:
 *   node infra/scripts/validate-env.mjs --all
 *   node infra/scripts/validate-env.mjs --app customer-mobile --env-file .env.local
 *   node infra/scripts/validate-env.mjs --all --check-example infra/env/.env.example
 *   node infra/scripts/validate-env.mjs --list
 *   node infra/scripts/validate-env.mjs --help
 *
 * Exit codes: 0 = pass, 1 = contract violation, 2 = usage error.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const EXIT_OK = 0;
const EXIT_FAIL = 1;
const EXIT_USAGE = 2;

const ALLOWED_ENVS = ['local', 'development', 'preview', 'staging', 'production', 'ci'];
const PUBLIC_PREFIXES = ['EXPO_PUBLIC_', 'NEXT_PUBLIC_'];
const PUBLIC_FORBIDDEN = ['SERVICE_ROLE', 'SECRET', 'PRIVATE', 'PASSWORD'];

const PLACEHOLDER_RE = /^(change[-_ ]?me|your[-_ ].*|todo|tbd|x{3,}|placeholder|dummy|example|sample)$/i;

const SECRET_SHAPES = [
  /^eyJ[A-Za-z0-9_-]{10,}/, // JWT
  /^(sk|pk|rk)_(live|test)_/i, // Stripe-style keys
  /^whsec_/i, // webhook signing secret
  /^re_[A-Za-z0-9]{16,}/, // Resend-style key
  /^[A-Fa-f0-9]{32,}$/, // long hex secret
  /^[A-Za-z0-9+/=_-]{40,}$/, // long opaque token
  /^https?:\/\/[^/\s]+:[^/\s]+@/ // credentials embedded in a URL
];

/**
 * Contract per surface. Mirrors docs/INFRA_PLAN_BANLIS.md §14.
 * `optional` names are validated when present but never required.
 */
const APPS = Object.freeze({
  'customer-mobile': {
    label: 'Customer mobile app (Expo)',
    surface: 'mobile',
    envName: 'EXPO_PUBLIC_ENV',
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
    required: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_ENV'],
    optional: ['SENTRY_DSN']
  },
  'admin-web': {
    label: 'Admin console (Next.js)',
    surface: 'web',
    envName: 'NEXT_PUBLIC_ENV',
    required: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_ENV'],
    optional: ['SENTRY_DSN']
  },
  'edge-functions': {
    label: 'Supabase Edge Functions (server-only)',
    surface: 'server',
    envName: null,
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

class UsageError extends Error {}

function usageError(message) {
  throw new UsageError(message);
}

function printHelp() {
  console.log(`Banlis environment contract validator (names only, never values)

Usage:
  node infra/scripts/validate-env.mjs [options]

Options:
  --all                     Check every surface (default when no --app is given).
  --app <name[,name]>       Check one or more surfaces. Repeatable.
                            Known: ${Object.keys(APPS).join(', ')}
  --env-file <path>         Read variable names from a local .env file instead of
                            the process environment. Values stay in memory.
  --check-example <path>    Documentation mode: verify the example file lists every
                            required name and contains no secret-looking value.
  --strict                  Treat warnings as failures.
  --list                    Print the contract (names only) and exit.
  --json                    Machine-readable output (names and statuses only).
  --help, -h                Show this help.

Exit codes: 0 pass, 1 contract violation, 2 usage error.`);
}

function parseArgs(argv) {
  const opts = {
    apps: [],
    all: false,
    envFile: null,
    checkExample: null,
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
        break;
      case '--check-example':
        opts.checkExample = takeValue();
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

function selectApps(opts) {
  if (opts.all || opts.apps.length === 0) return Object.keys(APPS);
  const unknown = opts.apps.filter((name) => !APPS[name]);
  if (unknown.length > 0) {
    usageError(`unknown surface(s): ${unknown.join(', ')}. Known: ${Object.keys(APPS).join(', ')}`);
  }
  return [...new Set(opts.apps)];
}

/**
 * Parses a .env file into a name -> value map. Values never leave this module.
 */
function parseEnvFile(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new UsageError(`cannot read env file: ${path}`);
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
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    if (entries.has(name)) duplicates.push(name);
    entries.set(name, value);
  }

  return { entries, duplicates, path };
}

function nameIssues(name) {
  const issues = [];
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
    issues.push(`${name}: variable names must be UPPER_SNAKE_CASE`);
  }
  if (PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix))) {
    const marker = PUBLIC_FORBIDDEN.find((word) => name.includes(word));
    if (marker) {
      issues.push(`${name}: server-only marker "${marker}" is not allowed behind a public prefix`);
    }
  }
  return issues;
}

/**
 * Shape checks on a value. Returns messages that name the variable only.
 */
function valueIssues(name, value, context) {
  const issues = [];
  if (value === '') return issues;

  if (value !== value.trim()) {
    issues.push(`${name}: value has leading or trailing whitespace`);
  }
  if (PLACEHOLDER_RE.test(value)) {
    issues.push(`${name}: value looks like a placeholder`);
  }

  if (name.endsWith('_URL')) {
    const httpsOk = /^https:\/\/[^\s]+$/i.test(value);
    const localOk =
      context.local && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(value);
    if (!httpsOk && !localOk) {
      issues.push(`${name}: must be an https:// URL${context.local ? ' (http://localhost is allowed locally)' : ''}`);
    }
  }

  if (name.endsWith('_DSN') && !/^https:\/\/[^\s]+$/i.test(value)) {
    issues.push(`${name}: must be an https:// DSN URL`);
  }

  if (name.endsWith('_ENV') && !ALLOWED_ENVS.includes(value.toLowerCase())) {
    issues.push(`${name}: must be one of ${ALLOWED_ENVS.join(' | ')}`);
  }

  if (name === 'PAYMENT_PROVIDER' && !['moyasar', 'hyperpay'].includes(value.toLowerCase())) {
    issues.push(`${name}: expected moyasar or hyperpay (decision pending, value not yet enforced)`);
  }
  if (name === 'SMS_PROVIDER' && !['unifonic', 'twilio'].includes(value.toLowerCase())) {
    issues.push(`${name}: expected unifonic or twilio (decision pending, value not yet enforced)`);
  }

  return issues;
}

function isBenignExampleValue(value) {
  if (value === '') return true;
  if (ALLOWED_ENVS.includes(value.toLowerCase())) return true;
  if (['moyasar', 'hyperpay', 'unifonic', 'twilio'].includes(value.toLowerCase())) return true;
  if (/^https:\/\/example\./i.test(value)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(value)) return true;
  if (/^<[^>]+>$/.test(value)) return true;
  return false;
}

function looksLikeSecret(value) {
  return SECRET_SHAPES.some((pattern) => pattern.test(value));
}

function localContext(app, entries) {
  const envName = APPS[app].envName;
  if (!envName) return { local: false };
  const raw = (entries.get(envName) ?? '').toLowerCase();
  return { local: raw === 'local' || raw === 'development' };
}

function renderText(results, meta) {
  const lines = [`Banlis environment contract — ${results.length} surface(s)${meta ? ` (${meta})` : ''}`, ''];
  for (const result of results) {
    const status = result.errors.length > 0 ? 'FAIL' : result.warnings.length > 0 ? 'WARN' : 'PASS';
    lines.push(
      `${status}  ${result.app.padEnd(18)} ${result.requiredPresent}/${result.requiredTotal} required present`
    );
    for (const error of result.errors) lines.push(`        error: ${error}`);
    for (const warning of result.warnings) lines.push(`        warn:  ${warning}`);
  }

  const failed = results.filter((result) => result.errors.length > 0).length;
  lines.push('');
  lines.push(
    failed === 0
      ? `Result: PASS — ${results.length} surface(s) satisfied the contract.`
      : `Result: FAIL — ${failed} of ${results.length} surface(s) violated the contract.`
  );
  lines.push('No variable values were read into output.');
  return lines.join('\n');
}

function finish(results, opts, meta) {
  if (opts.json) {
    const ok = results.every((result) => result.errors.length === 0);
    console.log(JSON.stringify({ ok, checked: meta ?? null, surfaces: results }, null, 2));
    return ok ? EXIT_OK : EXIT_FAIL;
  }
  console.log(renderText(results, meta));
  return results.every((result) => result.errors.length === 0) ? EXIT_OK : EXIT_FAIL;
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

function runRuntimeCheck(apps, opts) {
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

  const results = apps.map((app) => {
    const spec = APPS[app];
    const context = localContext(app, entries);
    const missing = [];
    const errors = [];
    const warnings = [];

    for (const name of spec.required) {
      const value = entries.get(name);
      if (value === undefined || value === '') {
        missing.push(name);
        continue;
      }
      for (const issue of valueIssues(name, value, context)) {
        if (issue.includes('decision pending')) warnings.push(issue);
        else errors.push(issue);
      }
    }

    for (const name of spec.optional) {
      const value = entries.get(name);
      if (value === undefined || value === '') continue;
      for (const issue of valueIssues(name, value, context)) {
        if (issue.includes('decision pending')) warnings.push(issue);
        else errors.push(issue);
      }
    }

    for (const name of [...spec.required, ...spec.optional]) {
      errors.push(...nameIssues(name));
    }

    for (const name of missing) {
      errors.push(`${name}: required variable is missing or empty`);
    }

    if (opts.strict && warnings.length > 0) {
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

  if (duplicates.length > 0) {
    const unique = [...new Set(duplicates)];
    results[0].errors.push(`duplicate keys in env file: ${unique.join(', ')}`);
  }

  return finish(results, opts, source);
}

function runExampleCheck(apps, opts) {
  const path = resolve(opts.checkExample);
  const { entries, duplicates } = parseEnvFile(path);
  const documented = new Set(entries.keys());

  const contractNames = new Set();
  for (const app of apps) {
    for (const name of [...APPS[app].required, ...APPS[app].optional]) contractNames.add(name);
  }

  const results = [];
  for (const app of apps) {
    const spec = APPS[app];
    const missing = spec.required.filter((name) => !documented.has(name));
    const errors = [];
    const warnings = [];

    for (const name of missing) {
      errors.push(`${name}: required by ${app} but not documented in the example file`);
    }

    results.push({
      app,
      label: spec.label,
      surface: spec.surface,
      requiredTotal: spec.required.length,
      requiredPresent: spec.required.length - missing.length,
      missing,
      errors,
      warnings
    });
  }

  const shared = results[0];
  for (const name of entries.keys()) {
    shared.errors.push(...nameIssues(name));
    if (!contractNames.has(name)) {
      shared.warnings.push(`${name}: documented but not required by any selected surface`);
    }
    const value = entries.get(name) ?? '';
    if (value === '') continue;
    if (looksLikeSecret(value)) {
      shared.errors.push(`${name}: example file contains a value shaped like a real secret — remove it`);
    } else if (!isBenignExampleValue(value)) {
      shared.warnings.push(`${name}: example file has a non-empty value — confirm it is not a secret`);
    }
  }

  if (duplicates.length > 0) {
    shared.errors.push(`duplicate keys in example file: ${[...new Set(duplicates)].join(', ')}`);
  }

  if (opts.strict) {
    for (const result of results) {
      if (result.warnings.length > 0) {
        result.errors.push(...result.warnings.map((warning) => `strict: ${warning}`));
      }
    }
  }

  return finish(results, opts, `example ${path}`);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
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

    if (opts.checkExample) {
      return runExampleCheck(apps, opts);
    }

    return runRuntimeCheck(apps, opts);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Usage error: ${error.message}`);
      return EXIT_USAGE;
    }
    console.error(`Validation failed: ${error.message}`);
    return EXIT_FAIL;
  }
}

process.exitCode = main();

#!/usr/bin/env node
/**
 * Banlis — Edge webhook fixture catalog validator.
 *
 * Validates supabase/functions/fixtures/webhooks.json:
 *   1. All 10 required scenarios present for both Moyasar & HyperPay (20 fixtures).
 *   2. Valid SAR/currency fields and halalas/SAR amounts matching contract expectations.
 *   3. Zero raw card PAN, CVV, OTP, PII, or real secret strings.
 *   4. Deterministic HMAC-SHA256 test-signing verification using the synthetic test key.
 *
 * Exit codes: 0 = pass, 1 = validation failure, 2 = usage error.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXIT_OK = 0;
const EXIT_FAIL = 1;
const EXIT_USAGE = 2;

const REQUIRED_PROVIDERS = ['moyasar', 'hyperpay'];
const REQUIRED_SCENARIOS = [
  'authorized',
  'captured',
  'failed',
  'cancelled',
  'partially_refunded',
  'refunded',
  'duplicate',
  'invalid_signature',
  'wrong_currency',
  'amount_mismatch'
];

const FORBIDDEN_KEYS = new Set([
  'pan',
  'card_number',
  'cc_number',
  'cvv',
  'cvc',
  'security_code',
  'pin',
  'pin_block',
  'track1',
  'track2',
  'expiry_month',
  'expiry_year',
  'otp',
  'delivery_otp_code',
  'password',
  'iqama',
  'iqama_or_nid',
  'national_id'
]);

const PAN_DIGIT_RE = /^\d{13,19}$/;
const LAST4_RE = /^\d{4}$/;
const HYPERPAY_AMOUNT_RE = /^\d{1,8}(?:\.\d{1,2})?$/;

const BANNED_SECRET_PATTERNS = [
  { label: 'sk_live/pk_live/rk_live token', re: /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}/i },
  { label: 'whsec_ webhook secret', re: /\bwhsec_[A-Za-z0-9]{8,}/i },
  { label: 'JWT token', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: 'Resend API key', re: /\bre_[A-Za-z0-9]{16,}/ },
  { label: 'Saudi KSA phone PII', re: /(?:\+9665\d{8}|\b05\d{8}\b)/ },
  { label: 'OTP code leak pattern', re: /\b(?:otp|pin)\s*[:=#-]\s*\d{4,8}\b/i },
  { label: 'Prohibited contributor name', re: new RegExp('\\b' + ['mil', 'ind'].join('') + '[\\s._-]*' + ['so', 'ni'].join('') + '\\b', 'i') },
  { label: 'Prohibited local-AI reference', re: new RegExp('\\b' + ['oll', 'ama'].join('') + '\\b', 'i') }
];

function parseArgs(argv) {
  const opts = { fixturesPath: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--fixtures') {
      i += 1;
      if (i >= argv.length) throw new Error('Missing value for --fixtures');
      opts.fixturesPath = argv[i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function timingSafeEqualStr(a, b) {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

function sarToHalalas(value) {
  const raw = String(value).trim();
  if (!HYPERPAY_AMOUNT_RE.test(raw)) {
    throw new Error(`Invalid SAR amount: ${raw}`);
  }
  const [whole, frac = ''] = raw.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

function scanForSensitiveData(value, pathLabel, errors) {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    const compact = value.replace(/[\s-]/g, '');
    if (
      (pathLabel.endsWith('.number') ||
        pathLabel.endsWith('.card_number') ||
        pathLabel.endsWith('.pan')) &&
      PAN_DIGIT_RE.test(compact)
    ) {
      errors.push(`${pathLabel}: unmasked PAN digits detected`);
    }
    for (const pattern of BANNED_SECRET_PATTERNS) {
      if (pattern.re.test(value)) {
        errors.push(`${pathLabel}: forbidden ${pattern.label} detected`);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => scanForSensitiveData(item, `${pathLabel}[${idx}]`, errors));
    return;
  }
  if (typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (FORBIDDEN_KEYS.has(lower) && entry !== null && entry !== undefined && entry !== '') {
        errors.push(`${pathLabel}.${key}: forbidden PCI/OTP/PII key`);
      }
      scanForSensitiveData(entry, `${pathLabel}.${key}`, errors);
    }
  }
}

function validateCurrencyAndAmounts(fixture, errors) {
  const ctx = `${fixture.id}`;
  const orderTotalHalalas = Math.round(Number(fixture.order_total_sar) * 100);
  if (!Number.isSafeInteger(orderTotalHalalas) || orderTotalHalalas <= 0) {
    errors.push(`${ctx}: order_total_sar must be a positive SAR number`);
    return;
  }

  let currency = '';
  let amountHalalas = 0;
  let refundHalalas = 0;
  let last4 = '';

  if (fixture.provider === 'moyasar') {
    const data = fixture.payload?.data;
    if (!data || typeof data !== 'object') {
      errors.push(`${ctx}: Moyasar payload missing data object`);
      return;
    }
    currency = String(data.currency ?? '').toUpperCase();
    amountHalalas = Number(data.amount ?? -1);
    refundHalalas = Number(data.refunded ?? 0);
    if (!Number.isSafeInteger(amountHalalas) || amountHalalas <= 0) {
      errors.push(`${ctx}: Moyasar data.amount must be a positive integer in halalas`);
    }
    if (!Number.isSafeInteger(refundHalalas) || refundHalalas < 0) {
      errors.push(`${ctx}: Moyasar data.refunded must be a non-negative integer in halalas`);
    }
    last4 = String(data.source?.last4 ?? '');
    if (!LAST4_RE.test(last4)) {
      errors.push(`${ctx}: Moyasar data.source.last4 must be 4 digits`);
    }
    if (typeof data.source?.number === 'string' && !data.source.number.includes('*')) {
      errors.push(`${ctx}: Moyasar data.source.number must be masked with *`);
    }
  } else if (fixture.provider === 'hyperpay') {
    const inner = fixture.payload?.payload;
    if (!inner || typeof inner !== 'object') {
      errors.push(`${ctx}: HyperPay payload missing inner payload object`);
      return;
    }
    currency = String(inner.currency ?? '').toUpperCase();
    try {
      amountHalalas = sarToHalalas(inner.amount);
      refundHalalas =
        inner.refundedAmount !== undefined
          ? sarToHalalas(inner.refundedAmount)
          : inner.paymentType === 'RF'
            ? amountHalalas
            : 0;
    } catch (err) {
      errors.push(`${ctx}: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    last4 = String(inner.card?.last4Digits ?? '');
    if (!LAST4_RE.test(last4)) {
      errors.push(`${ctx}: HyperPay card.last4Digits must be 4 digits`);
    }
  }

  if (fixture.scenario === 'wrong_currency') {
    if (currency === 'SAR' || !currency) {
      errors.push(`${ctx}: wrong_currency scenario must specify a non-SAR currency`);
    }
    if (fixture.expected_http_status !== 422 || fixture.expected_error_code !== 'UNSUPPORTED_CURRENCY') {
      errors.push(`${ctx}: wrong_currency must expect 422 UNSUPPORTED_CURRENCY`);
    }
  } else {
    if (currency !== 'SAR' || fixture.expected_currency !== 'SAR') {
      errors.push(`${ctx}: currency must be SAR (got payload=${currency}, expected=${fixture.expected_currency})`);
    }
  }

  if (fixture.scenario === 'partially_refunded') {
    if (!(refundHalalas > 0 && refundHalalas < amountHalalas)) {
      errors.push(`${ctx}: partially_refunded requires 0 < refund < amount`);
    }
  }

  if (fixture.scenario === 'refunded') {
    if (refundHalalas !== amountHalalas) {
      errors.push(`${ctx}: refunded requires refund === amount`);
    }
  }

  if (fixture.scenario === 'amount_mismatch') {
    if (amountHalalas === orderTotalHalalas) {
      errors.push(`${ctx}: amount_mismatch requires payload amount != order_total_sar`);
    }
    if (fixture.expected_http_status !== 422 || fixture.expected_error_code !== 'AMOUNT_MISMATCH') {
      errors.push(`${ctx}: amount_mismatch must expect 422 AMOUNT_MISMATCH`);
    }
  }
}

function validateHmac(fixture, signingKey, errors) {
  const ctx = `${fixture.id}`;
  const rawBody = JSON.stringify(fixture.payload);
  const expectedMac = createHmac('sha256', signingKey).update(rawBody).digest();
  const expectedHex = expectedMac.toString('hex');
  const expectedBase64 = expectedMac.toString('base64');

  const expectedHeaderName =
    fixture.provider === 'moyasar' ? 'x-moyasar-signature' : 'x-hyperpay-signature';
  if (fixture.signature_header_name !== expectedHeaderName) {
    errors.push(`${ctx}: expected signature_header_name=${expectedHeaderName}, got ${fixture.signature_header_name}`);
  }

  const headerVal = String(fixture.signature_header_value ?? '').trim();
  const cleanedHex = headerVal.replace(/^sha256=/i, '').toLowerCase();

  if (fixture.scenario === 'invalid_signature') {
    if (timingSafeEqualStr(cleanedHex, expectedHex) || timingSafeEqualStr(headerVal, expectedBase64)) {
      errors.push(`${ctx}: invalid_signature scenario must not carry a valid HMAC`);
    }
    if (fixture.expected_http_status !== 401 || fixture.expected_error_code !== 'INVALID_SIGNATURE') {
      errors.push(`${ctx}: invalid_signature must expect 401 INVALID_SIGNATURE`);
    }
    return;
  }

  if (!headerVal.startsWith('sha256=')) {
    errors.push(`${ctx}: signature_header_value must use sha256= prefix`);
    return;
  }

  if (!timingSafeEqualStr(cleanedHex, expectedHex)) {
    errors.push(`${ctx}: deterministic HMAC-SHA256 hex mismatch`);
  }

  if (fixture.signature_base64 && !timingSafeEqualStr(fixture.signature_base64, expectedBase64)) {
    errors.push(`${ctx}: deterministic HMAC-SHA256 base64 mismatch`);
  }
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Usage error: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT_USAGE;
  }

  if (opts.help) {
    console.log('Usage: node infra/scripts/verify-edge-fixtures.mjs [--fixtures <path>]');
    return EXIT_OK;
  }

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(scriptDir, '..', '..');
  const fixturesPath = opts.fixturesPath
    ? resolve(opts.fixturesPath)
    : resolve(repoRoot, 'supabase', 'functions', 'fixtures', 'webhooks.json');

  let rawText;
  try {
    rawText = readFileSync(fixturesPath, 'utf8');
  } catch (err) {
    console.error(`Failed to read ${fixturesPath}: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT_FAIL;
  }

  let catalog;
  try {
    catalog = JSON.parse(rawText);
  } catch (err) {
    console.error(`Invalid JSON in ${fixturesPath}: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT_FAIL;
  }

  const errors = [];
  const signingKey = catalog.synthetic_test_signing_key;
  if (typeof signingKey !== 'string' || signingKey.trim().length < 16) {
    errors.push('synthetic_test_signing_key must be a non-empty synthetic test string (>= 16 chars)');
  }

  scanForSensitiveData(catalog, 'root', errors);

  const fixtures = Array.isArray(catalog.fixtures) ? catalog.fixtures : [];
  if (fixtures.length === 0) {
    errors.push('fixtures array is empty or missing');
  }

  const seen = new Set();
  for (const fixture of fixtures) {
    const key = `${fixture.provider}:${fixture.scenario}`;
    if (seen.has(key)) {
      errors.push(`Duplicate fixture for ${key}`);
    }
    seen.add(key);

    validateCurrencyAndAmounts(fixture, errors);
    if (typeof signingKey === 'string' && signingKey.length > 0) {
      validateHmac(fixture, signingKey, errors);
    }
  }

  for (const provider of REQUIRED_PROVIDERS) {
    for (const scenario of REQUIRED_SCENARIOS) {
      const key = `${provider}:${scenario}`;
      if (!seen.has(key)) {
        errors.push(`Missing required fixture: ${key}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`FAIL — Edge webhook fixture validation failed (${errors.length} issue(s)):`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    return EXIT_FAIL;
  }

  console.log(
    `PASS — Verified ${fixtures.length} synthetic webhook fixtures (${REQUIRED_SCENARIOS.length} Moyasar + ${REQUIRED_SCENARIOS.length} HyperPay), SAR currency rules, PCI/secret hygiene, and deterministic HMAC-SHA256 signatures.`
  );
  return EXIT_OK;
}

process.exitCode = main();

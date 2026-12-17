#!/usr/bin/env node
/**
 * Banlis — cross-platform monorepo hygiene & verification gate.
 *
 * Checks:
 *   1. OTECH repository hygiene (no forbidden brand/local-AI terms, no tracked
 *      non-example .env files).
 *   2. Environment contract validation via infra/scripts/validate-env.mjs.
 *   3. Workspace typecheck (`pnpm typecheck`).
 *   4. Workspace lint (`pnpm lint`).
 *   5. Workspace tests (`pnpm test`).
 *   6. Optional workspace build (`pnpm build`) when `--with-build` is passed.
 *
 * Usage:
 *   node infra/scripts/verify-monorepo.mjs
 *   node infra/scripts/verify-monorepo.mjs --with-build
 *   node infra/scripts/verify-monorepo.mjs --env-file .env.local
 *   node infra/scripts/verify-monorepo.mjs --help
 *
 * Exit codes: 0 = pass, 1 = check failed, 2 = usage error.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXIT_OK = 0;
const EXIT_FAIL = 1;
const EXIT_USAGE = 2;

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
  '.eot',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.tgz',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.p8',
  '.p12',
  '.pem',
  '.keystore',
  '.jks',
  '.apk',
  '.aab',
  '.ipa'
]);

const ENV_FILE_RE = /(?:^|\/)\.env(?:\.[^/]+)?$/i;
const ENV_EXAMPLE_RE = /\.env\.example$/i;

// Built dynamically so this script does not contain literal prohibited terms.
const FORBIDDEN_PATTERNS = [
  {
    id: 'prohibited-contributor-name',
    label: 'Prohibited contributor name',
    regex: new RegExp('\\b' + ['mil', 'ind'].join('') + '[\\s._-]*' + ['so', 'ni'].join('') + '\\b', 'i')
  },
  {
    id: 'prohibited-local-ai-tool',
    label: 'Prohibited local-AI reference',
    regex: new RegExp('\\b' + ['oll', 'ama'].join('') + '\\b', 'i')
  }
];

class UsageError extends Error {}

function printHelp() {
  console.log(`Banlis monorepo hygiene & verification gate

Usage:
  node infra/scripts/verify-monorepo.mjs [options]

Options:
  --with-build         Also run \`pnpm build\` across the monorepo.
  --env-file <path>    Additionally validate a local .env file with validate-env.mjs.
  --strict             Pass --strict to validate-env.mjs.
  --help, -h           Show this help.

Exit codes: 0 pass, 1 check failed, 2 usage error.`);
}

function parseArgs(argv) {
  const opts = {
    withBuild: false,
    envFile: null,
    strict: false,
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
      if (i >= argv.length) throw new UsageError(`missing value for ${flag}`);
      return argv[i];
    };

    switch (flag) {
      case '--with-build':
        opts.withBuild = true;
        break;
      case '--env-file':
        opts.envFile = takeValue();
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--help':
      case '-h':
        opts.help = true;
        break;
      default:
        throw new UsageError(`unknown option: ${arg}`);
    }
  }

  return opts;
}

function listGitFiles(includeUntracked = false) {
  const args = ['ls-files', '-z'];
  if (includeUntracked) {
    args.push('--cached', '--others', '--exclude-standard');
  }
  const result = spawnSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'buffer',
    maxBuffer: 32 * 1024 * 1024
  });

  if (result.error) {
    throw new Error(`Failed to execute git: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = result.stderr ? result.stderr.toString('utf8').trim() : '';
    throw new Error(`git ${args.join(' ')} exited with ${result.status}: ${stderr}`);
  }

  return result.stdout
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map((rel) => rel.replace(/\\/g, '/'));
}

function isLikelyBinary(filePath, buffer) {
  if (BINARY_EXTENSIONS.has(extname(filePath).toLowerCase())) {
    return true;
  }
  const sampleLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

function checkHygiene() {
  const trackedFiles = listGitFiles(false);
  const trackedEnvViolations = trackedFiles.filter(
    (rel) => ENV_FILE_RE.test(rel) && !ENV_EXAMPLE_RE.test(rel)
  );

  const scanFiles = listGitFiles(true);
  const termViolations = [];

  for (const rel of scanFiles) {
    const fullPath = join(REPO_ROOT, rel);
    if (!existsSync(fullPath)) continue;

    let stat;
    try {
      stat = statSync(fullPath);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (BINARY_EXTENSIONS.has(extname(rel).toLowerCase())) continue;

    const buffer = readFileSync(fullPath);
    if (isLikelyBinary(rel, buffer)) continue;

    const text = buffer.toString('utf8');
    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (pattern.regex.test(line)) {
          termViolations.push({
            file: rel,
            line: idx + 1,
            rule: pattern.id,
            label: pattern.label
          });
        }
      }
    }
  }

  console.log(`Scanned ${trackedFiles.length} tracked file(s) and ${scanFiles.length} repository file(s).`);

  if (trackedEnvViolations.length > 0) {
    console.error('ERROR: Tracked non-example .env file(s) detected (secrets must never be committed):');
    for (const file of trackedEnvViolations) {
      console.error(`  - ${file}`);
    }
  } else {
    console.log('OK: No tracked non-example .env files.');
  }

  if (termViolations.length > 0) {
    console.error('ERROR: Prohibited OTECH hygiene terms detected:');
    for (const hit of termViolations) {
      console.error(`  - ${hit.file}:${hit.line} [${hit.rule}] (${hit.label})`);
    }
  } else {
    console.log('OK: No prohibited OTECH hygiene terms found.');
  }

  if (trackedEnvViolations.length > 0 || termViolations.length > 0) {
    return 1;
  }
  return 0;
}

function runCommand(cmd, args, extraEnv = {}) {
  const isWin = process.platform === 'win32';
  const actualCmd = isWin && cmd === 'pnpm' ? process.env.ComSpec || 'cmd.exe' : cmd;
  const actualArgs = isWin && cmd === 'pnpm' ? ['/d', '/c', 'pnpm', ...args] : args;

  const result = spawnSync(actualCmd, actualArgs, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv }
  });

  if (result.error) {
    console.error(`Failed to launch ${cmd}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

function runEnvValidation(opts) {
  const scriptPath = join('infra', 'scripts', 'validate-env.mjs');
  const targets = [join('infra', 'env', '.env.example')];
  if (existsSync(join(REPO_ROOT, '.env.example'))) {
    targets.push('.env.example');
  }

  for (const examplePath of targets) {
    const args = [scriptPath, '--all', '--check-example', examplePath];
    if (opts.strict) args.push('--strict');
    const code = runCommand(process.execPath, args);
    if (code !== 0) return code;
  }

  if (opts.envFile) {
    const args = [scriptPath, '--all', '--env-file', opts.envFile];
    if (opts.strict) args.push('--strict');
    const code = runCommand(process.execPath, args);
    if (code !== 0) return code;
  }

  return 0;
}

function runStep(name, fn) {
  const start = Date.now();
  console.log(`\n=== [${name}] ===`);
  const code = fn();
  const seconds = ((Date.now() - start) / 1000).toFixed(2);
  const status = code === 0 ? 'PASS' : 'FAIL';
  console.log(`--- [${name}] ${status} (${seconds}s) ---`);
  return { name, code, seconds, status };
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

  console.log(`Banlis monorepo verification — root: ${REPO_ROOT}`);

  const steps = [
    { name: 'OTECH repo hygiene', run: () => checkHygiene() },
    { name: 'Environment contract (validate-env)', run: () => runEnvValidation(opts) },
    { name: 'Workspace typecheck', run: () => runCommand('pnpm', ['typecheck']) },
    { name: 'Workspace lint', run: () => runCommand('pnpm', ['lint']) },
    { name: 'Workspace test', run: () => runCommand('pnpm', ['test']) }
  ];

  if (opts.withBuild) {
    const buildEnv = {
      NEXT_PUBLIC_ENV: process.env.NEXT_PUBLIC_ENV || 'ci',
      NEXT_PUBLIC_SUPABASE_URL:
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ci-placeholder.invalid',
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'ci-placeholder-not-a-real-key'
    };
    steps.push({
      name: 'Workspace build',
      run: () => runCommand('pnpm', ['build'], buildEnv)
    });
  }

  const summary = [];
  for (const step of steps) {
    const outcome = runStep(step.name, step.run);
    summary.push(outcome);
    if (outcome.code !== 0) {
      console.log('\n=== Verification Summary ===');
      for (const item of summary) {
        console.log(`  ${item.status.padEnd(4)}  ${item.name} (${item.seconds}s)`);
      }
      console.error(`\nResult: FAIL — stopped at "${step.name}" (exit ${outcome.code}).`);
      return EXIT_FAIL;
    }
  }

  console.log('\n=== Verification Summary ===');
  for (const item of summary) {
    console.log(`  ${item.status.padEnd(4)}  ${item.name} (${item.seconds}s)`);
  }
  console.log(`\nResult: PASS — all ${summary.length} verification steps succeeded.`);
  return EXIT_OK;
}

process.exitCode = main();

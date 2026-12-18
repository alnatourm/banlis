#!/usr/bin/env node
/**
 * Banlis — migration file lint (static, no database required).
 *
 * Checks that every file in supabase/migrations follows the forward-only,
 * timestamped migration policy in docs/INFRA_PLAN_BANLIS.md §7.1:
 *   - name is `<version>_<lower_snake_case>.sql`
 *   - versions are unique and use one consistent scheme
 *   - BEGIN/COMMIT are balanced and CREATE INDEX CONCURRENTLY is not wrapped
 *     in a transaction
 *   - destructive statements are explicitly flagged for review
 *
 * The database replay (apply from zero) runs separately in CI.
 *
 * Usage:
 *   node infra/scripts/lint-migrations.mjs
 *   node infra/scripts/lint-migrations.mjs --dir supabase/migrations --strict
 *   node infra/scripts/lint-migrations.mjs --json
 *
 * Exit codes: 0 = pass, 1 = lint failure, 2 = usage error.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const EXIT_OK = 0;
const EXIT_FAIL = 1;
const EXIT_USAGE = 2;

const NAME_RE = /^(\d{4}|\d{14})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;
const DESTRUCTIVE_RE =
  /\b(DROP\s+(TABLE|SCHEMA|TYPE)|DROP\s+COLUMN|TRUNCATE\s+(TABLE\s+)?[A-Za-z_"]|ALTER\s+TABLE\s+[A-Za-z0-9_."]+\s+ALTER\s+COLUMN\s+[A-Za-z0-9_"]+\s+TYPE)\b/i;
const REVIEW_MARKER = /destructive-change:\s*reviewed/i;

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = { dir: 'supabase/migrations', json: false, strict: false, help: false };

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
      case '--dir':
        opts.dir = takeValue();
        break;
      case '--json':
        opts.json = true;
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

function printHelp() {
  console.log(`Banlis migration lint (static)

Usage:
  node infra/scripts/lint-migrations.mjs [options]

Options:
  --dir <path>    Migrations directory (default: supabase/migrations).
  --strict        Treat warnings as failures.
  --json          Machine-readable output.
  --help, -h      Show this help.

Exit codes: 0 pass, 1 lint failure, 2 usage error.`);
}

function readMigrations(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    throw new UsageError(`cannot read migrations directory: ${dir}`);
  }

  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.sql'))
    .map((entry) => {
      const path = join(dir, entry.name);
      const content = readFileSync(path, 'utf8');
      const versionMatch = entry.name.match(/^(\d+)_/);
      return {
        file: entry.name,
        path,
        content,
        version: versionMatch ? BigInt(versionMatch[1]) : null,
        versionLength: versionMatch ? versionMatch[1].length : null
      };
    })
    .sort((a, b) => {
      if (a.version === null || b.version === null) return a.file.localeCompare(b.file);
      if (a.version < b.version) return -1;
      if (a.version > b.version) return 1;
      return a.file.localeCompare(b.file);
    });
}

function lintFile(record) {
  const { file, content, versionLength } = record;
  const errors = [];
  const warnings = [];

  if (!NAME_RE.test(file)) {
    errors.push('filename must match <version>_<lower_snake_case>.sql (4-digit sequence or 14-digit timestamp)');
  }

  if (content.trim() === '') {
    errors.push('file is empty');
    return { file, versionLength, errors, warnings };
  }

  if (content.startsWith('\uFEFF')) {
    warnings.push('file starts with a UTF-8 BOM; save as UTF-8 without BOM');
  }
  if (content.includes('\r\n')) {
    warnings.push('file uses CRLF line endings; use LF for consistent diffs');
  }

  const firstContentLine = content.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  if (!firstContentLine.trimStart().startsWith('--')) {
    warnings.push('file does not start with a comment describing its purpose');
  }

  const hasBegin = /^\s*BEGIN\s*;/im.test(content);
  const hasCommit = /^\s*COMMIT\s*;/im.test(content);

  if (hasBegin && !hasCommit) {
    errors.push('transaction opened with BEGIN; but no COMMIT; found');
  }
  if (!hasBegin && hasCommit) {
    warnings.push('COMMIT; without a matching BEGIN;');
  }

  if (hasBegin && /CREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY/i.test(content)) {
    errors.push('CREATE INDEX CONCURRENTLY cannot run inside a transaction block; move it to its own migration without BEGIN/COMMIT');
  }

  if (DESTRUCTIVE_RE.test(content) && !REVIEW_MARKER.test(content)) {
    warnings.push('destructive statement found; add a "-- destructive-change: reviewed" note with the rollback plan');
  }

  const extensionMatches = content.match(/CREATE\s+EXTENSION\s+(?!IF\s+NOT\s+EXISTS)/gi) ?? [];
  if (extensionMatches.length > 0) {
    warnings.push('CREATE EXTENSION without IF NOT EXISTS; replay from zero may fail on re-run');
  }

  return { file, versionLength, errors, warnings };
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Usage error: ${error.message}`);
      return EXIT_USAGE;
    }
    throw error;
  }

  if (opts.help) {
    printHelp();
    return EXIT_OK;
  }

  try {
    const dir = resolve(opts.dir);
    const migrations = readMigrations(dir);

    if (migrations.length === 0) {
      console.log(`No .sql migrations found in ${dir} — nothing to lint.`);
      return EXIT_OK;
    }

    const results = migrations.map(lintFile);

    // Duplicate versions and mixed schemes are workspace-level findings.
    const seen = new Map();
    for (const record of migrations) {
      if (record.version === null) continue;
      const key = record.version.toString();
      if (seen.has(key)) {
        const first = seen.get(key);
        results.find((result) => result.file === record.file).errors.push(
          `duplicate migration version ${key} (also used by ${first})`
        );
      } else {
        seen.set(key, record.file);
      }
    }

    const schemes = new Set(migrations.map((record) => record.versionLength).filter((length) => length !== null));
    if (schemes.size > 1) {
      const first = results[0];
      first.warnings.push(
        `mixed version schemes detected (${[...schemes].sort().join('-digit, ')}-digit); standardise on 14-digit timestamps`
      );
    }

    for (const result of results) {
      if (opts.strict && result.warnings.length > 0) {
        result.errors.push(...result.warnings.map((warning) => `strict: ${warning}`));
      }
    }

    const errorCount = results.reduce((total, result) => total + result.errors.length, 0);
    const warningCount = results.reduce((total, result) => total + result.warnings.length, 0);
    const ok = errorCount === 0;

    if (opts.json) {
      console.log(JSON.stringify({ ok, dir, files: results, errorCount, warningCount }, null, 2));
    } else {
      const lines = [`Banlis migration lint — ${dir}`, ''];
      for (const result of results) {
        const status = result.errors.length > 0 ? 'FAIL' : result.warnings.length > 0 ? 'WARN' : 'OK  ';
        lines.push(`${status}  ${result.file}`);
        for (const error of result.errors) lines.push(`        error: ${error}`);
        for (const warning of result.warnings) lines.push(`        warn:  ${warning}`);
      }
      lines.push('');
      lines.push(
        `${migrations.length} file(s) checked — ${errorCount} error(s), ${warningCount} warning(s).`
      );
      console.log(lines.join('\n'));
    }

    return ok ? EXIT_OK : EXIT_FAIL;
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`Usage error: ${error.message}`);
      return EXIT_USAGE;
    }
    console.error(`Migration lint failed: ${error.message}`);
    return EXIT_FAIL;
  }
}

process.exitCode = main();

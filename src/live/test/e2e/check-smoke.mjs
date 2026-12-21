#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node src/live/test/e2e/check-smoke.mjs [options]

Zero-dependency smoke check for src/live:
  1. Verifies the built live/index.html artifact exists and looks valid.
  2. Runs unit tests via \`node --test src/live/test/*.test.mjs\`.

Options:
  -h, --help  Show this help message and exit.
`);
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..', '..');
const builtIndex = path.join(repoRoot, 'live', 'index.html');
const testDir = path.join(repoRoot, 'src', 'live', 'test');

let failed = false;

console.log('[smoke] 1/2 Checking built artifact: live/index.html');
if (!existsSync(builtIndex)) {
  console.error(`[smoke] FAIL: Missing ${path.relative(repoRoot, builtIndex)}`);
  failed = true;
} else {
  const size = statSync(builtIndex).size;
  const head = readFileSync(builtIndex, 'utf8').slice(0, 512).toLowerCase();
  if (size <= 0 || !head.includes('<!doctype html') && !head.includes('<html')) {
    console.error(`[smoke] FAIL: ${path.relative(repoRoot, builtIndex)} appears empty or invalid (${size} bytes)`);
    failed = true;
  } else {
    console.log(`[smoke] OK: live/index.html (${size} bytes)`);
  }
}

console.log('[smoke] 2/2 Running unit tests: src/live/test/*.test.mjs');
const testFiles = existsSync(testDir)
  ? readdirSync(testDir)
      .filter((name) => name.endsWith('.test.mjs'))
      .sort()
      .map((name) => path.join(testDir, name))
  : [];

if (!testFiles.length) {
  console.error(`[smoke] FAIL: No *.test.mjs files found in ${path.relative(repoRoot, testDir)}`);
  failed = true;
} else {
  const res = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    console.error(`[smoke] FAIL: node --test exited with status ${res.status ?? 'null'}`);
    failed = true;
  } else {
    console.log(`[smoke] OK: ${testFiles.length} test file(s) passed`);
  }
}

if (failed) {
  console.error('[smoke] SUMMARY: FAILED');
  process.exit(1);
}
console.log('[smoke] SUMMARY: PASSED');

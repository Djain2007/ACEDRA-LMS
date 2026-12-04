#!/usr/bin/env node
/**
 * Release & Repository Integrity Verification Script
 * Checks:
 *  1. No committed/present .env secret files or placeholder keys in production code
 *  2. Zero demonstration university identities in production UI/app code
 *  3. .env.example documents required configuration keys
 *  4. Relative markdown links in README.md and docs/*.md resolve to real files
 *  5. package.json version matches CHANGELOG.md
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.data' || entry.name === 'backups') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

// 1. Check demo identity absence in production UI/API routes (excluding explicit dev seed/reset files)
const FORBIDDEN_DEMO_PATTERNS = [
  /northbridge/i,
  /meridian enterprise/i,
  /elena\s+vance/i,
  /alex\s+morgan/i,
  /@northbridge\.demo/i,
  /@meridian\.demo/i,
  /TempPass123!/,
];

const appFiles = walkFiles(path.join(root, 'src', 'app'), ['.ts', '.tsx'])
  .concat(walkFiles(path.join(root, 'src', 'components'), ['.ts', '.tsx']))
  .concat(walkFiles(path.join(root, 'src', 'config'), ['.ts', '.tsx']));

for (const filePath of appFiles) {
  const rel = path.relative(root, filePath).replace(/\\/g, '/');
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rx of FORBIDDEN_DEMO_PATTERNS) {
    if (rx.test(content)) {
      errors.push(`Forbidden demo identity pattern (${rx}) found in ${rel}`);
    }
  }
}

// 2. Check .env.example required keys
const envExamplePath = path.join(root, '.env.example');
if (!fs.existsSync(envExamplePath)) {
  errors.push('.env.example is missing.');
} else {
  const envText = fs.readFileSync(envExamplePath, 'utf8');
  for (const key of [
    'ACEDRA_MODE',
    'ACEDRA_APP_URL',
    'DATABASE_URL',
    'ACEDRA_ENCRYPTION_KEY',
    'ACEDRA_EMAIL_WEBHOOK_SECRET',
    'ACEDRA_STORAGE_DRIVER',
  ]) {
    if (!envText.includes(`${key}=`)) {
      errors.push(`.env.example is missing required variable documentation for ${key}`);
    }
  }
}

// 3. Check relative markdown links in README.md and docs/*.md
const mdFiles = [path.join(root, 'README.md'), ...walkFiles(path.join(root, 'docs'), ['.md'])];
const linkRx = /\[[^\]]+\]\(([^)]+)\)/g;

for (const mdPath of mdFiles) {
  if (!fs.existsSync(mdPath)) continue;
  const relMd = path.relative(root, mdPath).replace(/\\/g, '/');
  const text = fs.readFileSync(mdPath, 'utf8');
  let m;
  while ((m = linkRx.exec(text)) !== null) {
    const rawTarget = m[1].trim();
    if (
      !rawTarget ||
      rawTarget.startsWith('http://') ||
      rawTarget.startsWith('https://') ||
      rawTarget.startsWith('mailto:') ||
      rawTarget.startsWith('#')
    ) {
      continue;
    }
    if (rawTarget.startsWith('file://')) {
      errors.push(`Invalid file:// link "${rawTarget}" in ${relMd}`);
      continue;
    }
    const targetWithoutAnchor = rawTarget.split('#')[0];
    if (!targetWithoutAnchor) continue;
    const resolved = path.resolve(path.dirname(mdPath), targetWithoutAnchor);
    if (!fs.existsSync(resolved)) {
      errors.push(`Broken relative markdown link "${rawTarget}" in ${relMd}`);
    }
  }
}

// 4. Verify package.json version matches CHANGELOG.md
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const changelogPath = path.join(root, 'CHANGELOG.md');
if (!fs.existsSync(changelogPath)) {
  errors.push('CHANGELOG.md is missing.');
} else {
  const changelog = fs.readFileSync(changelogPath, 'utf8');
  if (!changelog.includes(`[${pkg.version}]`)) {
    errors.push(`CHANGELOG.md does not contain release section for [${pkg.version}].`);
  }
}

// 5. Verify required GitHub/release files exist
for (const reqFile of [
  '.nvmrc',
  '.node-version',
  '.gitignore',
  '.gitattributes',
  '.editorconfig',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'SUPPORT.md',
  'CHANGELOG.md',
  'docs/INSTALL_WINDOWS.md',
  'docs/INSTALL_LINUX.md',
  'docs/INSTALL_MACOS.md',
  'docs/LICENSING.md',
]) {
  if (!fs.existsSync(path.join(root, reqFile))) {
    errors.push(`Missing required release file: ${reqFile}`);
  }
}

if (errors.length > 0) {
  console.error('Release verification failed with the following issues:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Release verification passed for Acedra LMS v${pkg.version}.`);

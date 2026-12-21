#!/usr/bin/env node
/**
 * Package the built Neutralino desktop app as an unsigned MSIX for the
 * Microsoft Store (Partner Center re-signs Store MSIX packages on publish).
 *
 * Identity fields come from environment variables so CI can keep them in
 * repository variables without baking account-specific values into the repo:
 *   MSIX_IDENTITY_NAME, MSIX_PUBLISHER, MSIX_PUBLISHER_DISPLAY_NAME,
 *   MSIX_DISPLAY_NAME (optional), MSIX_DESCRIPTION (optional)
 *
 * Usage:
 *   node scripts/package-msix.mjs \
 *     --dist-dir desktop/dist/llm-admin \
 *     --output desktop/dist/llm-admin/llm-admin_1.0.1_x64.msix \
 *     --version 1.0.1
 *   --stage-only  only create the layout directory (works on Linux for checks)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function argValue(flag, fallback = '') {
  const index = process.argv.indexOf(flag);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function normalizeMsixVersion(version) {
  const parts = String(version)
    .trim()
    .split('.')
    .map((part) => Number.parseInt(part, 10));
  if (parts.length < 3 || parts.length > 4 || parts.some((part) => !Number.isInteger(part) || part < 0)) {
    throw new Error(`Invalid MSIX version: ${version}`);
  }
  while (parts.length < 4) parts.push(0);
  return parts.join('.');
}

function findMakeAppx() {
  const explicit = process.env.MAKEAPPX_PATH;
  if (explicit && fs.existsSync(explicit)) return explicit;

  if (process.platform !== 'win32') return null;

  const roots = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Kits', '10', 'bin'),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const versions = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .reverse();
    for (const version of versions) {
      const candidate = path.join(root, version, 'x64', 'MakeAppx.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  const where = spawnSync('where.exe', ['MakeAppx.exe'], { encoding: 'utf8' });
  if (where.status === 0) {
    const line = where.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (line) return line;
  }
  return null;
}

const distDir = path.resolve(
  repoRoot,
  argValue('--dist-dir', 'desktop/dist/llm-admin')
);
const version = argValue('--version');
const outputArg = argValue('--output');
const output = outputArg ? path.resolve(repoRoot, outputArg) : '';
const stageOnly = process.argv.includes('--stage-only');

if (!version) throw new Error('Missing --version');
if (!output) throw new Error('Missing --output');

const identityName =
  process.env.MSIX_IDENTITY_NAME?.trim() || 'LLMAdmin.LLMAdmin';
const publisher = process.env.MSIX_PUBLISHER?.trim() || 'CN=LLM Admin';
const publisherDisplayName =
  process.env.MSIX_PUBLISHER_DISPLAY_NAME?.trim() || 'LLM Admin';
const displayName = process.env.MSIX_DISPLAY_NAME?.trim() || 'LLM Admin';
const description =
  process.env.MSIX_DESCRIPTION?.trim() || 'LLM Admin';

if (!/^[A-Za-z0-9.-]+$/.test(identityName)) {
  throw new Error(`Invalid MSIX_IDENTITY_NAME: ${identityName}`);
}
if (!publisher) {
  throw new Error('MSIX_PUBLISHER is required');
}

const requiredFiles = [
  'llm-admin-win_x64.exe',
  'llm-gateway.exe',
  'resources.neu',
];
for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(distDir, file))) {
    throw new Error(`Required file not found: ${path.join(distDir, file)}`);
  }
}

const templatePath = path.join(repoRoot, 'desktop/msix/AppxManifest.template.xml');
let manifest = fs.readFileSync(templatePath, 'utf8');
const replacements = {
  '{{IDENTITY_NAME}}': xmlEscape(identityName),
  '{{PUBLISHER}}': xmlEscape(publisher),
  '{{MSIX_VERSION}}': xmlEscape(normalizeMsixVersion(version)),
  '{{PUBLISHER_DISPLAY_NAME}}': xmlEscape(publisherDisplayName),
  '{{DISPLAY_NAME}}': xmlEscape(displayName),
  '{{DESCRIPTION}}': xmlEscape(description),
};
for (const [token, value] of Object.entries(replacements)) {
  manifest = manifest.replaceAll(token, value);
}
if (/\{\{[A-Z_]+\}\}/.test(manifest)) {
  throw new Error('Unresolved placeholder in AppxManifest.xml');
}

const stage = stageOnly
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'llmadmin-msix-stage-'))
  : fs.mkdtempSync(path.join(os.tmpdir(), 'llmadmin-msix-'));
const appDir = path.join(stage, 'App');
fs.mkdirSync(appDir, { recursive: true });

for (const file of requiredFiles) {
  fs.copyFileSync(path.join(distDir, file), path.join(appDir, file));
}
const publicDir = path.join(distDir, 'public');
if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, path.join(appDir, 'public'), { recursive: true });
}
const iconIco = path.join(repoRoot, 'desktop/icons/icon.ico');
if (fs.existsSync(iconIco)) {
  fs.copyFileSync(iconIco, path.join(appDir, 'icon.ico'));
}
fs.cpSync(path.join(repoRoot, 'desktop/msix/Assets'), path.join(stage, 'Assets'), {
  recursive: true,
});
fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), manifest, 'utf8');

console.log(`MSIX layout staged at: ${stage}`);
console.log(`Identity: ${identityName} | Publisher: ${publisher} | Version: ${normalizeMsixVersion(version)}`);

if (stageOnly) {
  console.log('--stage-only set, skipping MakeAppx pack.');
  process.exit(0);
}

const makeappx = findMakeAppx();
if (!makeappx) {
  fs.rmSync(stage, { recursive: true, force: true });
  throw new Error(
    'MakeAppx.exe not found. Install the Windows SDK or set MAKEAPPX_PATH.'
  );
}
fs.mkdirSync(path.dirname(output), { recursive: true });
const result = spawnSync(
  makeappx,
  ['pack', '/d', stage, '/p', output, '/o'],
  { stdio: 'inherit' }
);
fs.rmSync(stage, { recursive: true, force: true });
if (result.error) throw result.error;
if (result.status !== 0) {
  throw new Error(`MakeAppx failed with exit code ${result.status}`);
}
console.log(`MSIX created: ${output}`);

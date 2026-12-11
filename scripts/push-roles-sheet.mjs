// One-shot: push built-in sổ tay (+ optional handbook cache on remote D1) to the roles tab on Google Sheet.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pushHandbookToSheet, importRoles } from '../src/sheets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function parseDevValue(raw) {
  let v = raw.trim();
  if (v.startsWith('"')) {
    try {
      v = JSON.parse(v);
    } catch {
      v = v.slice(1, -1).replace(/\\n/g, '\n');
    }
  } else if (v.includes('\\n')) v = v.replace(/\\n/g, '\n');
  return v;
}

function loadDevVars() {
  const env = {};
  try {
    for (const line of readFileSync(join(root, '.dev.vars'), 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      env[t.slice(0, i).trim()] = parseDevValue(t.slice(i + 1));
    }
  } catch { /* optional */ }
  return env;
}

function loadWranglerVars() {
  const env = {};
  const tom = readFileSync(join(root, 'wrangler.toml'), 'utf8');
  const block = tom.match(/\[vars\][\s\S]*?(?=\n\[|\n*$)/)?.[0] || '';
  for (const line of block.split('\n')) {
    const m = /^(\w+)\s*=\s*"([^"]*)"/.exec(line.trim());
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = { ...loadWranglerVars(), ...loadDevVars(), DB: { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({}) }), first: async () => null, run: async () => ({}) }) } };

if (!env.GOOGLE_SA_EMAIL || !env.GOOGLE_SA_KEY) {
  console.error('Thiếu GOOGLE_SA_EMAIL / GOOGLE_SA_KEY trong .dev.vars');
  process.exit(1);
}

const push = await pushHandbookToSheet(env, []);
console.log('push-sheet', JSON.stringify(push));
if (push.error) process.exit(1);

let imp;
if (process.argv.includes('--import-d1')) {
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy({ configPath: join(root, 'wrangler.toml'), remoteBindings: true });
  try {
    imp = await importRoles({ ...env, ...proxy.env });
  } finally {
    await proxy.dispose();
  }
} else {
  imp = await importRoles(env);
}
console.log('import-roles', JSON.stringify(imp));
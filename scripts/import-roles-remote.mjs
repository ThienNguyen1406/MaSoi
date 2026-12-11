import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importRoles } from '../src/sheets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function parseDevValue(raw) {
  let v = raw.trim();
  if (v.startsWith('"')) {
    try { v = JSON.parse(v); } catch { v = v.slice(1, -1).replace(/\\n/g, '\n'); }
  } else if (v.includes('\\n')) v = v.replace(/\\n/g, '\n');
  return v;
}

const env = {};
for (const line of readFileSync(join(root, 'wrangler.toml'), 'utf8').split('\n')) {
  const m = /^(\w+)\s*=\s*"([^"]*)"/.exec(line.trim());
  if (m) env[m[1]] = m[2];
}
for (const line of readFileSync(join(root, '.dev.vars'), 'utf8').split('\n')) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const i = t.indexOf('=');
  if (i < 0) continue;
  env[t.slice(0, i).trim()] = parseDevValue(t.slice(i + 1));
}

const { getPlatformProxy } = await import('wrangler');
const proxy = await getPlatformProxy({ configPath: join(root, 'wrangler.toml'), remoteBindings: true });
try {
  const full = { ...env, ...proxy.env };
  console.log('ROLES_TAB=', full.ROLES_TAB);
  const r = await importRoles(full);
  console.log(JSON.stringify(r, null, 2));
} finally {
  await proxy.dispose();
}
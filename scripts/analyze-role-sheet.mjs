import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRolesSheet, normName, cardName, resolveTabTitle, signJwt } from '../src/sheets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function parseDevValue(raw) {
  let v = raw.trim();
  if (v.startsWith('"')) {
    try { v = JSON.parse(v); } catch { v = v.slice(1, -1).replace(/\\n/g, '\n'); }
  } else if (v.includes('\\n')) v = v.replace(/\\n/g, '\n');
  return v;
}

function loadEnv() {
  const env = {};
  const tom = readFileSync(join(root, 'wrangler.toml'), 'utf8');
  for (const line of (tom.match(/\[vars\][\s\S]*?(?=\n\[|\n*$)/)?.[0] || '').split('\n')) {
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
  return env;
}

const env = loadEnv();
const base = `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}`;
const { getPlatformProxy } = await import('wrangler');
const proxy = await getPlatformProxy({ configPath: join(root, 'wrangler.toml'), remoteBindings: true });
const fullEnv = { ...env, ...proxy.env };

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
let tok;
async function accessToken() {
  if (tok?.exp > Date.now()) return tok.t;
  const assertion = await signJwt(env.GOOGLE_SA_EMAIL, env.GOOGLE_SA_KEY);
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await res.json();
  tok = { t: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return tok.t;
}

async function getValues(range) {
  const qs = `ranges=${encodeURIComponent(range)}`;
  const res = await fetch(`${base}/values:batchGet?${qs}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  const j = await res.json();
  return j.valueRanges?.[0]?.values || [];
}

async function sheetTitles() {
  const res = await fetch(`${base}?fields=sheets.properties.title`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  return (await res.json()).sheets.map((s) => s.properties.title);
}

const tab = resolveTabTitle(env.ROLES_TAB || 'Main', await sheetTitles());
const qtab = tab.includes(' ') || tab.includes("'") ? `'${tab.replace(/'/g, "''")}'` : tab;
const values = await getValues(`${qtab}!A1:Z300`);
const parsed = parseRolesSheet(values);
const dataRows = (values.length ? values.length - 1 : 0);
const named = parsed.length;
const byKey = new Map();
const dupes = [];
for (const r of parsed) {
  const key = normName(cardName(r.name));
  if (byKey.has(key)) dupes.push({ key, a: byKey.get(key), b: r.name });
  else byKey.set(key, r.name);
}

const { results: dbRoles } = await fullEnv.DB.prepare('SELECT name, deleted FROM roles').all();
const active = new Set(dbRoles.filter((r) => !r.deleted).map((r) => normName(cardName(r.name))));
const deletedMap = new Map(dbRoles.filter((r) => r.deleted).map((r) => [normName(cardName(r.name)), r.name]));

const onSheetNotActive = [];
for (const [key, display] of byKey) {
  if (!active.has(key)) {
    const del = deletedMap.get(key);
    onSheetNotActive.push({ sheet: display, reason: del ? `đã xóa trên web (${del})` : 'chưa có trong D1 active' });
  }
}

const emptyRoleRows = [];
const iRole = (values[0] || []).findIndex((c) => normName(c) === normName('Role'));
for (let i = 1; i < values.length; i++) {
  const row = values[i];
  const hasAny = row?.some((c) => String(c ?? '').trim());
  const name = iRole >= 0 ? String(row?.[iRole] ?? '').trim() : '';
  if (hasAny && !name) emptyRoleRows.push(i + 1);
}

console.log(JSON.stringify({
  tab,
  totalSheetRows: dataRows,
  rowsWithRoleName: named,
  uniqueAfterAlias: byKey.size,
  duplicateNamesOnSheet: dupes,
  emptyRoleButOtherCols: emptyRoleRows.length ? emptyRoleRows.slice(0, 10) : [],
  activeRowsInD1: dbRoles.filter((r) => !r.deleted).length,
  activeUniqueInD1: active.size,
  deletedRowsInD1: dbRoles.filter((r) => r.deleted).length,
  onSheetButNotShownInGm: onSheetNotActive,
}, null, 2));

await proxy.dispose();
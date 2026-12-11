// Compare tab ROLE on Sheet vs D1 (expects roles-d1.json from wrangler d1 execute --json).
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

const d1Path = process.argv[2] || join(root, 'roles-d1.json');
const d1Chunk = JSON.parse(readFileSync(d1Path, 'utf8').replace(/^\uFEFF/, ''));
const dbRoles = Array.isArray(d1Chunk) ? d1Chunk[0].results : d1Chunk.results;

const base = `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}`;
const assertion = await signJwt(env.GOOGLE_SA_EMAIL, env.GOOGLE_SA_KEY);
const tokRes = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
});
const access = (await tokRes.json()).access_token;
const meta = await (await fetch(`${base}?fields=sheets.properties.title`, { headers: { Authorization: `Bearer ${access}` } })).json();
const tab = resolveTabTitle(env.ROLES_TAB || 'ROLE', meta.sheets.map((s) => s.properties.title));
const qtab = tab.includes(' ') ? `'${tab}'` : tab;
const vals = (await (await fetch(`${base}/values/${encodeURIComponent(`${qtab}!A1:Z300`)}`, { headers: { Authorization: `Bearer ${access}` } })).json()).values || [];
const parsed = parseRolesSheet(vals);

const byNorm = new Map();
for (const r of dbRoles) {
  const k = normName(cardName(r.name));
  if (!byNorm.has(k) || r.deleted < byNorm.get(k).deleted) byNorm.set(k, r);
}

const skipped = [];
const wouldImport = [];
const notInD1 = [];
for (const r of parsed) {
  const k = normName(cardName(r.name));
  const cur = byNorm.get(k);
  if (!cur) notInD1.push(r.name);
  else if (cur.deleted) skipped.push({ sheet: r.name, db: cur.name });
  else wouldImport.push(r.name);
}

console.log(JSON.stringify({
  sheetRowsWithName: parsed.length,
  d1Active: dbRoles.filter((r) => !r.deleted).length,
  d1Deleted: dbRoles.filter((r) => r.deleted).length,
  wouldShowAfterImport: wouldImport.length,
  skippedBecauseGmDeleted: skipped,
  onSheetNotInD1: notInD1,
}, null, 2));
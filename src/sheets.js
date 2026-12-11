// Google Sheets / Drive integration (service account, REST via fetch, no deps).
// The user's sheet is formula-heavy: we never clear tabs, only append rows / update specific cells / delete one row.
import sotayRolesDefault from './sotay-roles-default.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly';
const NOT_CONFIGURED = 'Chưa cấu hình Google Sheets';
const STALE_SYNCING_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const PROFILE_FIRST_ROW = 4; // header on row 3
// Many Profile rows have no emoji; D1 needs one, so they get this placeholder and the sheet cell stays empty.
export const NO_EMOJI = '❔';
const sheetEmoji = (e) => (e === NO_EMOJI ? '' : safeText(e));

export const FACTION_LABEL = { villager: 'Phe Dân Làng', wolf: 'Phe Sói', solo: 'Phe Solo', neutral: 'Phe Đặc biệt', unknown: 'Phe Không rõ' };
// Drive card file names start with a faction letter: "S12 - SÓI CON.png". Unknown letters → 'unknown'.
const PREFIX_FACTION = { S: 'wolf', D: 'villager', C: 'solo', A: 'neutral', B: 'unknown' };
export const factionFromFileName = (f) => PREFIX_FACTION[(/^([A-Z])\d/.exec(String(f).trim()) || [])[1]] || 'unknown';
const LABEL_FACTION = Object.fromEntries(Object.entries(FACTION_LABEL).map(([k, v]) => [normName(v), k]));

// ---------- pure helpers (unit-tested) ----------

export function base64url(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function pemToDer(pem) {
  const b64 = String(pem).replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const der = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  return der.buffer;
}

export async function signJwt(email, pem, nowSec = Math.floor(Date.now() / 1000)) {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64url(sig)}`;
}

// Uppercase, emoji stripped, spaces collapsed. "SÓI TRI 👁️‍🗨️" -> "SÓI TRI".
export function normName(s) {
  return String(s ?? '').normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️⃣]/gu, '')
    .toUpperCase().replace(/\s+/g, ' ').trim();
}

// "A1 - TẠP HOÁ.png" -> "TẠP HOÁ"
export const normFileName = (f) => normName(String(f).replace(/\.[a-z0-9]+$/i, '').replace(/^.*? - /, ''));

// Sheet/Drive names that are one card on the web.
const CARD_ALIASES = {
  'CAVE': 'Nguyệt Nữ/ Cave', 'NGUYỆT NỮ': 'Nguyệt Nữ/ Cave',
  'SAY RƯỢU': 'Bợm Rượu/ Say Rượu', 'BỢM RƯỢU': 'Bợm Rượu/ Say Rượu',
};
export const cardName = (name) => CARD_ALIASES[normName(name)] || name;

export const factionFromLabel =(label) => LABEL_FACTION[normName(label)] || null;

// dd/MM/yyyy HH:mm:ss in Asia/Ho_Chi_Minh (UTC+7, no DST).
export function vnDateTime(ms) {
  if (!ms) return '';
  const [d, t] = new Date(ms + 7 * 3600e3).toISOString().slice(0, 19).split('T');
  const [y, mo, da] = d.split('-');
  return `${da}/${mo}/${y} ${t}`;
}

// USER_ENTERED would turn "=..." into a formula; a leading ' keeps user text as text.
export const safeText = (s) => (/^[=+\-@']/.test(String(s ?? '')) ? `'${s}` : String(s ?? ''));

const headKey = (s) => String(s ?? '').toUpperCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
const COLS = 17; // rows are written as A:Q; blanks past the header also wipe old "web#<id>" notes there
const ROLES_VALUES_RANGE = 'A1:Z300'; // Sheets API rejects open-ended A1:Z
const PROFILE_BC_RANGE = 'B4:C500';
const PROFILE_HEADER_RANGE = 'A3:AZ500';
const RESULTS_VALUES_RANGE = 'A1:Q500';
// shortcut: columns past Q are ignored; widen COLS if the results tabs grow beyond 17 columns.

// One A:Q row per non-pending member, laid out by the tab's own header row (row 1),
// so added/removed sheet columns never shift the data. Role = final active assignment, else the last one (left players).
// revived: player ids that were ever revived this game (revive events), even if they died again later.
export function buildResultRows({ session, members, assignments, winners, revived = [] }, matchId, header) {
  if (!header.some((h) => headKey(h) === 'PLAYER')) throw new Error('Không thấy tiêu đề "Player" ở hàng 1 của tab kết quả');
  const role = new Map();
  for (const a of assignments) {
    const cur = role.get(a.player_id);
    if (!cur || !cur.active || a.active) role.set(a.player_id, a);
  }
  const won = new Set(winners.map((w) => w.player_id));
  const wasRevived = new Set(revived.map((r) => r.player_id));
  const B = (x) => (x ? 'TRUE' : 'FALSE');
  return members.filter((m) => m.status !== 'pending').map((m) => {
    const a = role.get(m.player_id);
    const val = {
      PLAYER: safeText(m.name), ROLE: safeText(a ? a.role_name : ''), TEAM: a ? FACTION_LABEL[a.role_faction] || '' : '',
      DAY: vnDateTime(sessionTime(session)), 'MATCH ID': matchId, WIN: B(won.has(m.player_id)),
      MVP: B(session.mvp_player_id === m.player_id), BONUS: B(!!m.bonus), 'THẨM PHÁN': B(!!m.judge),
      'HỒI SINH': B(m.life === 'revived' || wasRevived.has(m.player_id)), COUPLE: B(!!m.couple),
    };
    const row = Array(COLS).fill('');
    // Other named columns are the GM's checkboxes (Xác sống…): start unchecked.
    header.slice(0, COLS).forEach((h, i) => { const k = headKey(h); if (k) row[i] = k in val ? val[k] : 'FALSE'; });
    return row;
  });
}

// The "Day" written for a game (start time, to the second). With Match ID it is how the app finds its own rows again.
export const sessionTime = (s) => s.started_at || s.ended_at;
// Sheets date serial of what vnDateTime(ms) writes (Vietnam time, whole seconds).
const daySerial = (ms) => Math.floor((ms + 7 * 3600e3) / 1000) / 86400 + 25569;

// Tab values (header row first, UNFORMATTED) -> { maxMatchId, existing: [{row, matchId}] } for the game started at `ms`.
export function scanResults(values, ms) {
  const [head = [], ...rows] = values || [];
  const dayCol = head.findIndex((h) => headKey(h) === 'DAY'), idCol = head.findIndex((h) => headKey(h) === 'MATCH ID');
  if (dayCol < 0 || idCol < 0) throw new Error('Không thấy cột "Day" / "Match ID" ở hàng 1 của tab kết quả');
  const day = daySerial(ms);
  let maxMatchId = 0;
  const existing = [];
  rows.forEach((r, i) => {
    const m = Number(r[idCol]);
    if (String(r[idCol] ?? '').trim() && Number.isFinite(m) && m > maxMatchId) maxMatchId = m;
    if (Math.abs(Number(r[dayCol]) - day) < 2e-6) existing.push({ row: i + 2, matchId: r[idCol] }); // 2e-6 day ≈ 0.2 s
  });
  return { maxMatchId, existing };
}

// Tab values (header first) -> last row with a Player name. Only that column: empty rows below the table
// still hold FALSE checkboxes, and counting those pushed new games far below the table.
export const lastPlayerRow = (values) => {
  const col = (values?.[0] || []).findIndex((h) => headKey(h) === 'PLAYER');
  return lastFilledRow((values || []).slice(1).map((r) => [r[col]]));
};

// Values read from row 2 -> sheet row of the last row with any content (1 = only the header).
export function lastFilledRow(values) {
  let last = 1;
  (values || []).forEach((r, i) => { if ((r || []).some((c) => String(c ?? '').trim())) last = i + 2; });
  return last;
}

// Profile rows from row 4 (cols B:C) -> sheet row number of (emoji,name), or 0.
export function findProfileRow(values, emoji, name) {
  const i = (values || []).findIndex((r) => (String(r[0] ?? '').trim() || NO_EMOJI) === emoji && String(r[1] ?? '').trim() === name);
  return i < 0 ? 0 : PROFILE_FIRST_ROW + i;
}

// Main tab (header row 1) -> [{name, faction, description}]. Columns located by header text.
export function parseRolesSheet(values) {
  const [header = [], ...rows] = values || [];
  const col = (h) => header.findIndex((c) => normName(c) === normName(h));
  const iRole = col('Role'), iFaction = col('Faction');
  const iDesc = ['Cách chơi', 'Chức năng', 'Nội tại', 'Lưu ý'].map(col).filter((i) => i >= 0);
  const iDiff = col('Độ khó'), iTiming = col('Loại hoạt động');
  // Formula errors (#N/A) mean "unknown"; "Linh hoạt (đêm + ngày)" → "Linh hoạt".
  const cell = (r, i) => { const v = i < 0 ? '' : String(r[i] ?? '').trim(); return v.startsWith('#') ? '' : v.replace(/\s*\(.*\)$/, ''); };
  const out = [];
  for (const r of rows) {
    const name = String(r[iRole] ?? '').trim();
    if (iRole < 0 || !name) continue;
    out.push({
      name,
      faction: factionFromLabel(r[iFaction]),
      description: iDesc.map((i) => String(r[i] ?? '').trim()).filter(Boolean).join('\n\n'),
      difficulty: cell(r, iDiff),
      timing: cell(r, iTiming),
    });
  }
  return out;
}

// Profile A2:Y (row 2 = date, row 3 = header, data from row 4) -> GM dashboard.
// Never returns the private columns: full name (2nd "Name"), Born, ID Lit.
const BOARD_FIELDS = {
  rank: 'Rank', emoji: 'Emoji', name: 'Name', game: 'Game', win: 'Win', winRate: 'Win rate', mvp: 'MVP', bonus: 'Bonus',
  afk: 'AFK', points: 'Points', achievement: 'Achievement', strengths: 'Strengths', style: 'Style',
  favoriteRole: 'Favorite Role', hateRole: 'Hate Role', bestRole: 'Best Role', worstRole: 'Worst Role', mostRole: 'Most Role',
  favoriteTeam: 'Favorite Team', hateTeam: 'Hate Team', bestTeam: 'Best Team', weakTeam: 'Weak Team',
};
const BOARD_NUMBERS = ['rank', 'game', 'win', 'winRate', 'mvp', 'bonus', 'afk', 'points'];
// "  28 " -> 28, "  - " -> 0, "27,67%" -> 27.67
const sheetNumber = (v) => { const n = parseFloat(String(v ?? '').replace(/[%\s]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

// League formula: Game×0,5 + Win×1,5 + MVP×2 + Bonus − AFK×2 (the Sheet shows it rounded, e.g. 35,5 → 36).
export const pointsOf = (p) => p.game * 0.5 + p.win * 1.5 + p.mvp * 2 + p.bonus - p.afk * 2;

export function parseProfileBoard(values) {
  const [dateRow = [], header = [], ...rows] = values || [];
  const col = {};
  for (const [k, h] of Object.entries(BOARD_FIELDS)) col[k] = header.findIndex((c) => normName(c) === normName(h)); // first match = nickname
  const players = [];
  for (const r of rows) {
    const p = {};
    for (const [k, i] of Object.entries(col)) p[k] = i < 0 ? '' : String(r[i] ?? '').trim();
    if (!p.name) continue;
    for (const k of BOARD_NUMBERS) p[k] = sheetNumber(p[k]);
    p.points = pointsOf(p);
    p.emoji ||= NO_EMOJI;
    players.push(p);
  }
  // Rank by points (ties share a rank: 1, 2, 2, 4); within a tie, more wins first.
  players.sort((a, b) => b.points - a.points || b.win - a.win || b.winRate - a.winRate);
  players.forEach((p, i) => { p.rank = i && p.points === players[i - 1].points ? players[i - 1].rank : i + 1; });
  return { asOf: String(dateRow[0] ?? '').trim(), players };
}

// All-stars A1:Z: A1 title ("league / ALL-STARS / (months)" on 3 lines), A2 date, row 3 header, players from row 4.
// Columns are found by their header title, so the tab can move them. Honorary (A) is filled on every row; Level (C) only on a tier's first.
const HOF_COLS = { tier: 'honorary', rank: 'rank', emoji: 'emoji', name: 'nickname', game: 'game', win: 'win', winRate: 'win rate', mvp: 'mvp', bonus: 'bonus', points: 'points', topRank: ['best rank', 'top rank'], achievement: 'achievement' }; // several titles: the column was renamed
export function parseAllStars(values) {
  const [[title = ''] = [], [asOf = ''] = [], header = [], ...rows] = values || [];
  const head = header.map((x) => String(x ?? '').trim().toLowerCase());
  const col = Object.fromEntries(Object.entries(HOF_COLS).map(([k, t]) => [k, Math.max(...[t].flat().map((x) => head.indexOf(x)))]));
  if (col.name < 0) col.name = head.lastIndexOf('name'); // older layout: full "Name" first (private), nickname "Name" last
  // "#" alone is the Sheet's "no emoji" mark; "#VALUE!", "#N/A"… are formula errors: both read as empty.
  const cell = (r, k) => { const v = col[k] < 0 ? '' : String(r[col[k]] ?? '').trim(); return v.startsWith('#') ? '' : v; };
  const players = [];
  for (const r of rows) {
    const p = Object.fromEntries(Object.keys(HOF_COLS).map((k) => [k, cell(r, k)]));
    if (!p.name) continue;
    for (const k of ['rank', 'game', 'win', 'mvp', 'bonus', 'points']) p[k] = sheetNumber(p[k]);
    p.emoji ||= NO_EMOJI;
    players.push(p);
  }
  return { title: String(title).trim(), asOf: String(asOf).trim(), players };
}

// ---------- Google API ----------

let cachedToken = null; // { value, exp(ms) }

const configured = (env) => !!(env.SHEET_ID && env.GOOGLE_SA_EMAIL && env.GOOGLE_SA_KEY);
const quoteTab = (tab) => {
  const t = String(tab);
  return /[^A-Za-z0-9_]/.test(t) ? `'${t.replace(/'/g, "''")}'` : t;
};
const rng = (tab, a1) => `${quoteTab(tab)}!${a1}`;
const tabs = (env) => ({
  players: env.PLAYERS_TAB || 'Profile', results: env.RESULTS_TAB || 'Winter Season - 2026', roles: env.ROLES_TAB || 'Main',
  history: env.HISTORY_TAB || 'History', // all seasons; the Sheet's All-stars tab reads it
  rules: env.RULES_TAB || 'Rules (1)',
});

async function accessToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60e3) return cachedToken.value;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await signJwt(env.GOOGLE_SA_EMAIL, env.GOOGLE_SA_KEY),
    }),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json();
  cachedToken = { value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

async function google(env, method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${await accessToken(env)}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Google ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const base = (env) => `https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}`;
const getValues = async (env, range, render = '') => {
  const qs = `ranges=${encodeURIComponent(range)}${render ? `&valueRenderOption=${encodeURIComponent(render)}` : ''}`;
  return ((await google(env, 'GET', `${base(env)}/values:batchGet?${qs}`)).valueRanges || [])[0]?.values || [];
};
async function sheetProps(env) {
  const meta = await google(env, 'GET', `${base(env)}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`);
  return (meta.sheets || []).map((s) => s.properties);
}
const TAB_ALIASES = { Main: ['ROLE', 'Role', 'Roles'], ROLE: ['Main'], Role: ['Main', 'ROLE'] };

export const resolveTabTitle = (want, titles) => {
  if (titles.includes(want)) return want;
  const insens = titles.find((t) => t.toLowerCase() === String(want).toLowerCase());
  if (insens) return insens;
  for (const alt of TAB_ALIASES[want] || []) {
    const hit = titles.find((t) => t.toLowerCase() === alt.toLowerCase());
    if (hit) return hit;
  }
  throw new Error(`Không tìm thấy tab «${want}». Tab hiện có: ${titles.join(', ')}`);
};
const sheetIdOf = async (env, tab) => {
  const all = await sheetProps(env);
  const title = resolveTabTitle(tab, all.map((p) => p.title));
  const p = all.find((s) => s.title === title);
  if (!p) throw new Error(`Không tìm thấy tab «${tab}»`);
  return p;
};
const batchValues = (env, data) =>
  google(env, 'POST', `${base(env)}/values:batchUpdate`, { valueInputOption: 'USER_ENTERED', data });
const getRanges = async (env, ranges, render = '') =>
  ((await google(env, 'GET', `${base(env)}/values:batchGet?${ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&')}${render ? `&valueRenderOption=${render}` : ''}`)).valueRanges || [])
    .map((v) => v.values || []);

// ---------- Profile (players) ops ----------

// Writes into free B:C rows (gaps first, then after the last player). Not values:append: append starts at the
// table's first column (A = Rank formula), which shifted emoji/name one column left. Column A is never touched.
// shortcut: two writers at the same instant could pick the same free row; fine for one GM + occasional sign-ups.
export function freeProfileRows(values, count) {
  const out = [];
  values.forEach((r, i) => { if (out.length < count && !String(r[0] ?? '').trim() && !String(r[1] ?? '').trim()) out.push(PROFILE_FIRST_ROW + i); });
  for (let row = PROFILE_FIRST_ROW + values.length; out.length < count; row++) out.push(row);
  return out;
}

async function appendProfile(env, players, rows) {
  if (!players.length) return;
  const tab = tabs(env).players;
  rows ??= await getValues(env, rng(tab, PROFILE_BC_RANGE));
  const free = freeProfileRows(rows, players.length);
  await batchValues(env, players.map((p, i) => ({ range: rng(tab, `B${free[i]}:C${free[i]}`), values: [[sheetEmoji(p.emoji), safeText(p.name)]] })));
  await extendProfileFormulas(env, Math.max(...free));
}

// Profile's stats (Rank, Game, Win, MVP, Bonus, Points…) are formulas that stop at the last player's row.
// A player written below that row would never be counted, so copy the last formula row's formula columns
// down to `uptoRow` (like dragging the fill handle; row references shift). Names (B:C) are never touched.
async function extendProfileFormulas(env, uptoRow) {
  const tab = tabs(env).players;
  const g = await getValues(env, rng(tab, 'G4:G500'), 'FORMULA');
  const lastF = g.reduce((last, r, i) => (String(r[0] ?? '').startsWith('=') ? i + PROFILE_FIRST_ROW : last), 0);
  if (!lastF || uptoRow <= lastF) return;
  const groups = formulaColumnGroups((await getValues(env, rng(tab, `A${lastF}:Z${lastF}`), 'FORMULA'))[0]);
  if (!groups.length) return;
  const { sheetId } = await sheetIdOf(env, tab);
  const range = (r0, r1, [c0, c1]) => ({ sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 + 1 });
  await google(env, 'POST', `${base(env)}:batchUpdate`, { requests: groups.map((cols) => ({ copyPaste: {
    source: range(lastF - 1, lastF, cols), destination: range(lastF, uptoRow, cols), pasteType: 'PASTE_FORMULA',
  } })) });
}

// One sheet row (FORMULA render) -> contiguous [firstCol, lastCol] index groups holding formulas.
export function formulaColumnGroups(row) {
  const groups = [];
  (row || []).forEach((c, j) => {
    if (!String(c ?? '').startsWith('=')) return;
    const g = groups.at(-1);
    if (g && g[1] === j - 1) g[1] = j; else groups.push([j, j]);
  });
  return groups;
}

async function profileChange(env, { op, player, old }) {
  const tab = tabs(env).players;
  const rows = await getValues(env, rng(tab, PROFILE_BC_RANGE));
  const ref = old || player;
  const row = findProfileRow(rows, ref.emoji, ref.name);
  if (op === 'add') {
    if (!findProfileRow(rows, player.emoji, player.name)) await appendProfile(env, [player], rows);
  } else if (op === 'update') {
    if (!row) await appendProfile(env, [player], rows);
    else await batchValues(env, [{ range: rng(tab, `B${row}:C${row}`), values: [[sheetEmoji(player.emoji), safeText(player.name)]] }]);
  } else if (op === 'delete') {
    // Clear only B:C: deleting the whole row would shift the tab's formula rows.
    if (row) await batchValues(env, [{ range: rng(tab, `B${row}:C${row}`), values: [['', '']] }]);
  } else throw new Error(`op không hợp lệ: ${op}`);
}

async function appendMissingPlayers(env) {
  const rows = await getValues(env, rng(tabs(env).players, PROFILE_BC_RANGE));
  const { results } = await env.DB.prepare('SELECT emoji, name FROM players ORDER BY id').all();
  await appendProfile(env, results.filter((p) => !findProfileRow(rows, p.emoji, p.name)), rows);
}

// ---------- Results ----------

async function writeSessionResults(env, sessionId) {
  const db = env.DB;
  const session = await db.prepare('SELECT * FROM sessions WHERE id=?').bind(sessionId).first();
  if (!session) return; // deleted: nothing to sync
  if (session.status !== 'ended') throw new Error('Game chưa kết thúc');
  const [m, a, w, rv] = await db.batch([
    db.prepare(`SELECT sp.player_id, sp.status, sp.life, sp.couple, sp.bonus, sp.judge, p.name FROM session_players sp JOIN players p ON p.id=sp.player_id
      WHERE sp.session_id=? ORDER BY sp.joined_at, sp.player_id`).bind(sessionId),
    db.prepare('SELECT player_id, role_name, role_faction, active FROM assignments WHERE session_id=? ORDER BY id').bind(sessionId),
    db.prepare('SELECT player_id FROM session_winners WHERE session_id=?').bind(sessionId),
    db.prepare(`SELECT DISTINCT player_id FROM session_events WHERE session_id=? AND type='revive'
      AND json_extract(data_json, '$.to')='revived'`).bind(sessionId),
  ]);
  const { results: season, history } = tabs(env);
  // Match ID is per season (from the season tab); History gets the same rows with the same ID.
  const [seasonVals, histVals] = await getRanges(env, [rng(season, RESULTS_VALUES_RANGE), rng(history, RESULTS_VALUES_RANGE)], 'UNFORMATTED_VALUE');
  const ms = sessionTime(session);
  const { maxMatchId, existing } = scanResults(seasonVals, ms);
  const matchId = existing.length ? existing[0].matchId : maxMatchId + 1;
  const data = { session, members: m.results, assignments: a.results, winners: w.results, revived: rv.results };
  for (const [tab, vals, found] of [[season, seasonVals, existing], [history, histVals, scanResults(histVals, ms).existing]]) {
    await upsertRows(env, tab, found.map((e) => e.row), buildResultRows(data, matchId, vals[0] || []), lastPlayerRow(vals));
  }
}

// Re-sync safe: overwrite this session's rows in place, blank leftovers, write extras below the last filled row.
async function upsertRows(env, tab, existingRows, rows, lastRow) {
  const data = existingRows.map((row, i) => ({ range: rng(tab, `A${row}:Q${row}`), values: [rows[i] || Array(COLS).fill('')] }));
  if (data.length) await batchValues(env, data);
  await writeBelow(env, tab, lastRow, rows.slice(existingRows.length));
}

// Writes rows at A(lastRow+1):Q, growing the grid first if needed. Not values:append: append guesses the
// "table" start and in the season tab it shifted rows 3 columns right (name in D), so Profile never counted them.
// shortcut: two games ending at the same instant could pick the same rows; fine for one GM.
async function writeBelow(env, tab, lastRow, rows) {
  if (!rows.length) return;
  const start = lastRow + 1, end = lastRow + rows.length;
  const p = await sheetIdOf(env, tab);
  const missing = end - (p.gridProperties?.rowCount || 0);
  if (missing > 0) await google(env, 'POST', `${base(env)}:batchUpdate`, { requests: [{ appendDimension: { sheetId: p.sheetId, dimension: 'ROWS', length: missing } }] });
  await batchValues(env, [{ range: rng(tab, `A${start}:Q${end}`), values: rows }]);
}

// Deleted game: blank its rows in the season tab and History (A:Q only; never remove rows, so formulas don't shift).
async function clearSessionResults(env, ms) {
  for (const tab of [tabs(env).results, tabs(env).history]) {
    const { existing } = scanResults(await getValues(env, rng(tab, RESULTS_VALUES_RANGE), 'UNFORMATTED_VALUE'), ms);
    if (existing.length) await batchValues(env, existing.map((e) => ({ range: rng(tab, `A${e.row}:Q${e.row}`), values: [Array(COLS).fill('')] })));
  }
}

// ---------- sync_jobs bookkeeping ----------

async function runJob(env, key, work) {
  try {
    await env.DB.prepare(`INSERT INTO sync_jobs (key, status, attempts, error, updated_at) VALUES (?, 'syncing', 0, NULL, ?)
      ON CONFLICT(key) DO UPDATE SET status='syncing', updated_at=excluded.updated_at`).bind(key, Date.now()).run();
    if (!configured(env)) throw new Error(NOT_CONFIGURED);
    await work();
    await env.DB.prepare(`UPDATE sync_jobs SET status='synced', attempts=0, error=NULL, updated_at=? WHERE key=?`)
      .bind(Date.now(), key).run();
    return { ok: true };
  } catch (e) {
    const error = String(e?.message || e).slice(0, 500);
    try {
      await env.DB.prepare(`INSERT INTO sync_jobs (key, status, attempts, error, updated_at) VALUES (?, 'failed', 1, ?, ?)
        ON CONFLICT(key) DO UPDATE SET status='failed', attempts=attempts+1, error=excluded.error, updated_at=excluded.updated_at`)
        .bind(key, error, Date.now()).run();
    } catch (e2) {
      console.error('sync_jobs write failed', key, e2);
    }
    console.error('sheets sync failed', key, error);
    return { ok: false, error };
  }
}

// ---------- exported API (never throws) ----------

// op: 'add' | 'update' | 'delete'; player = {emoji,name} (new values); old = {emoji,name} before an update.
export function syncPlayerChange(env, change) {
  return runJob(env, 'players', () => profileChange(env, change));
}

// Appends every D1 player missing from Profile (by emoji+name). Used by retry.
export function syncPlayers(env) {
  return runJob(env, 'players', () => appendMissingPlayers(env));
}

export async function syncSession(env, sessionId) {
  return withBoardRefresh(env, await runJob(env, `session:${sessionId}`, () => writeSessionResults(env, sessionId)));
}

// Deleted game: the session row is gone, so its start time (= the Sheet "Day") travels in the job key.
export async function unsyncSession(env, sessionId, ms) {
  return withBoardRefresh(env, await runJob(env, `unsync:${sessionId}:${ms}`, () => clearSessionResults(env, ms)));
}

// Points changed on the Sheet: re-read the board now so the app's cached copy shows them on the next open.
async function withBoardRefresh(env, result) {
  if (result.ok) await refreshBoard(env).catch((e) => console.error('refreshBoard', e));
  return result;
}

export async function retryFailed(env) {
  try {
    const { results } = await env.DB.prepare(`SELECT key FROM sync_jobs WHERE attempts < ? AND
      (status='failed' OR (status='syncing' AND updated_at < ?))`).bind(MAX_ATTEMPTS, Date.now() - STALE_SYNCING_MS).all();
    for (const { key } of results) {
      if (key === 'players') await syncPlayers(env);
      else if (key.startsWith('session:')) await syncSession(env, Number(key.slice(8)));
      else if (key.startsWith('unsync:')) { const [, id, ms] = key.split(':'); if (ms) await unsyncSession(env, Number(id), Number(ms)); }
    }
    return { retried: results.length };
  } catch (e) {
    console.error('retryFailed', e);
    return { retried: 0, error: String(e?.message || e) };
  }
}

const nextSuffix = (env, emoji) =>
  env.DB.prepare('SELECT COALESCE(MAX(suffix),0)+1 AS s FROM players WHERE emoji=?').bind(emoji).first('s');

// Profile B:C -> insert players whose (emoji,name) is not in D1. → { imported, updated } (+ error on failure).
// Read live (one Sheets call), so the dashboard always matches the Sheet's formulas.
export async function profileBoard(env) {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  // A1 holds the poster title (3 lines: league name / season / months).
  const [title, values] = await getRanges(env, [rng(tabs(env).players, 'A1'), rng(tabs(env).players, 'A2:Y')]);
  return { ...parseProfileBoard(values), title: String(title[0]?.[0] ?? '').trim() };
}

/** Reads the board from the Sheet and stores it in D1 for cachedBoard. */
export async function refreshBoard(env) {
  const data = await profileBoard(env);
  await env.DB.prepare('INSERT INTO board_cache (id, data, at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, at = excluded.at')
    .bind(JSON.stringify(data), Date.now()).run();
  return data;
}

/** Board from D1 right away; if it is older than 60 s, `bg` refreshes it from the Sheet for the next reader. */
export async function cachedBoard(env, bg) {
  try {
    const row = await env.DB.prepare('SELECT data, at FROM board_cache WHERE id = 1').first();
    if (!row) {
      try { return await refreshBoard(env); } catch (e) { console.error('refreshBoard', e); return profileBoard(env); }
    }
    if (Date.now() - row.at > 60_000) bg(refreshBoard(env).catch((e) => console.error('refreshBoard', e)));
    return JSON.parse(row.data);
  } catch (e) {
    console.error('cachedBoard', e);
    return profileBoard(env);
  }
}

// Rules tab A:D (row 1 = header "STT | LUẬT | HÌNH THỨC | BIỆN PHÁP XỬ LÝ") → [{ no, text, group, note }].
// Rows with an empty LUẬT cell (the tab pre-numbers A up to 300) are skipped; a missing group falls back to the one above.
export function parseRules(values) {
  const out = [];
  let group = '';
  for (const r of (values || []).slice(1)) {
    const text = String(r[1] ?? '').trim();
    if (!text) continue;
    group = String(r[2] ?? '').trim() || group || 'Luật chung';
    out.push({ no: String(r[0] ?? '').trim() || String(out.length + 1), text, group, note: String(r[3] ?? '').trim() });
  }
  return out;
}

// "How to play" tab A:C → { intro: [{ row, text }], sections: [{ row, title, head: { row, k, v } | null, terms: [{ row, k, v }] }] }.
// Column A = intro lines; B alone = a section title; B+C = a glossary row, the first one after a title being its header.
// `row` is the Sheet row (1-based), so the GM tab can edit that row in place.
export function parseHowTo(values) {
  const out = { intro: [], sections: [] };
  let sec = null;
  (values || []).forEach((r, i) => {
    const row = i + 1;
    const [a, b, c] = [0, 1, 2].map((j) => String(r[j] ?? '').trim());
    if (a) out.intro.push({ row, text: a });
    else if (b && !c) out.sections.push(sec = { row, title: b, head: null, terms: [] });
    else if (b) {
      if (!sec) out.sections.push(sec = { row, title: '', head: null, terms: [] });
      if (!sec.head && !sec.terms.length) sec.head = { row, k: b, v: c };
      else sec.terms.push({ row, k: b, v: c });
    }
  });
  return out;
}

const readRules = async (env) => {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  return parseRules(await getValues(env, rng(tabs(env).rules, 'A1:D300')));
};

const saveCache = (env, key, data) => env.DB.prepare('INSERT INTO sheet_cache (key, data, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, at = excluded.at')
  .bind(key, JSON.stringify(data), Date.now()).run();

/** Sheet data from D1 right away; if older than 5 min, `bg` refreshes it from the Sheet for the next reader. */
async function cachedSheet(env, bg, key, read) {
  const refresh = async () => {
    const data = await read(env);
    await saveCache(env, key, data);
    return data;
  };
  let row;
  try { row = await env.DB.prepare('SELECT data, at FROM sheet_cache WHERE key = ?').bind(key).first(); } catch (e) { console.error('cachedSheet', key, e); }
  if (!row) return refresh().catch((e) => { console.error('refresh', key, e); return read(env); });
  if (Date.now() - row.at > 5 * 60_000) bg(refresh().catch((e) => console.error('refresh', key, e)));
  return JSON.parse(row.data);
}

export const cachedRules = (env, bg) => cachedSheet(env, bg, 'rules', readRules);

const howToTab = (env) => env.HOWTO_TAB || 'How to play';
const howToValues = (env) => getValues(env, rng(howToTab(env), 'A1:C300'));

/** "How to play" tab: intro + glossary, shown by the players' ❓ button. */
export const cachedHowTo = (env, bg) => cachedSheet(env, bg, 'howto', async () => {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  return parseHowTo(await howToValues(env));
});

/** Fresh read for the GM editor (row numbers must be current); also refreshes the players' copy. */
export async function readHowTo(env) {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  const data = parseHowTo(await howToValues(env));
  await saveCache(env, 'howto', data);
  return data;
}

// Cells A:C of a row as the GM saw them; the edit is refused if the Sheet changed since (someone edited it by hand).
const sameRow = (values, row, old) => [0, 1, 2].every((j) => String(values[row - 1]?.[j] ?? '').trim() === String(old?.[j] ?? '').trim());

/**
 * GM edit of the "How to play" tab, written straight to the Sheet (it stays the source; the web just caches it).
 * row + old [A,B,C] + next [A,B,C]: overwrite that row's A:C. insert: put `next` in a new row right below `row`
 * (row 0 = at the top), so nothing below it is overwritten. Only A:C of one row is ever written.
 * Returns the fresh tab, or null when the Sheet changed since the GM loaded it.
 */
export async function writeHowTo(env, { row, old, next, insert = false }) {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  const values = await howToValues(env);
  if (row > 0 && !sameRow(values, row, old)) return null;
  let target = row;
  if (insert) {
    const p = await sheetIdOf(env, howToTab(env));
    await google(env, 'POST', `${base(env)}:batchUpdate`, { requests: [{ insertDimension: {
      range: { sheetId: p.sheetId, dimension: 'ROWS', startIndex: row, endIndex: row + 1 }, inheritFromBefore: row > 0,
    } }] });
    target = row + 1;
  }
  await batchValues(env, [{ range: rng(howToTab(env), `A${target}:C${target}`), values: [next.map((x) => safeText(String(x ?? '').trim()))] }]);
  return readHowTo(env);
}

// Main tab → the handbook's role records (public/so-tay keeps the same shape: how/func/passive/note, mvp, winrate…).
// imgByName: normName(role) → card image URL from the web's role catalog (Drive thumbnails), for roles new to the handbook.
const HANDBOOK_COLS = { name: 'Role', faction: 'Faction', how: 'Cách chơi', func: 'Chức năng', passive: 'Nội tại', note: 'Lưu ý',
  mvp: 'Top MVP', winrate: 'Best Winrate', achv: 'Achievement', diff: 'Độ khó', freq: 'Tần suất xuất hiện', act: 'Loại hoạt động', title: 'Title (most MVP)' };
const HANDBOOK_F = { villager: 'dan', wolf: 'soi', solo: 'solo', neutral: 'dac', unknown: 'khac' };
export function parseHandbook(values, imgByName = new Map()) {
  const [header = [], ...rows] = values || [];
  const col = Object.fromEntries(Object.entries(HANDBOOK_COLS).map(([k, t]) => [k, header.findIndex((c) => normName(c) === normName(t))]));
  // formula errors (#N/A) read as empty; "Linh hoạt (đêm + ngày)" → "Linh hoạt" for the filter chips
  const cell = (r, k) => { const v = col[k] < 0 ? '' : String(r[col[k]] ?? '').trim(); return v.startsWith('#') ? '' : v; };
  const short = (v) => v.replace(/\s*\(.*\)$/, '');
  const out = [];
  for (const r of rows) {
    const name = cell(r, 'name');
    if (!name) continue;
    const key = factionFromLabel(cell(r, 'faction')) || 'unknown';
    out.push({
      name, faction: FACTION_LABEL[key], f: HANDBOOK_F[key], img: imgByName.get(normName(name)) || '',
      how: cell(r, 'how'), func: cell(r, 'func'), passive: cell(r, 'passive'), note: cell(r, 'note'),
      mvp: cell(r, 'mvp'), winrate: cell(r, 'winrate'), achv: cell(r, 'achv'),
      diff: short(cell(r, 'diff')), freq: short(cell(r, 'freq')), act: short(cell(r, 'act')), title: cell(r, 'title'),
    });
  }
  return out;
}

const colA1 = (index0) => {
  let n = index0 + 1, s = '';
  while (n > 0) {
    s = String.fromCharCode(65 + (n - 1) % 26) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Later lists win on non-empty fields (built-in sổ tay → cache Sheet → payload từ GM). */
export function mergeHandbookRoles(...lists) {
  const out = new Map();
  for (const list of lists) {
    for (const r of list || []) {
      const name = String(r?.name ?? '').trim();
      if (!name) continue;
      const k = normName(name);
      const next = { ...(out.get(k) || {}) };
      for (const [key, val] of Object.entries(r)) {
        if (val !== undefined && val !== null && String(val).trim() !== '') next[key] = val;
      }
      next.name = name;
      out.set(k, next);
    }
  }
  return [...out.values()];
}

export async function handbookRolesForPush(env, extra = []) {
  let cached = [];
  try {
    const row = await env.DB.prepare("SELECT data FROM sheet_cache WHERE key = 'handbook'").first();
    if (row) cached = JSON.parse(row.data)?.roles || [];
  } catch { /* ignore */ }
  return mergeHandbookRoles(sotayRolesDefault, cached, extra);
}

function fillHandbookRow(role, col, headerLen, base = []) {
  const row = [...base];
  while (row.length < headerLen) row.push('');
  const vals = {
    name: role.name, faction: role.faction || '', how: role.how || '', func: role.func || '',
    passive: role.passive || '', note: role.note || '', mvp: role.mvp || '', winrate: role.winrate || '',
    achv: role.achv || '', diff: role.diff || '', freq: role.freq || '', act: role.act || '', title: role.title || '',
  };
  for (const [k, idx] of Object.entries(col)) {
    if (idx >= 0 && k in vals && vals[k] !== '') row[idx] = safeText(vals[k]);
  }
  return row;
}

/** Ghi danh mục role từ sổ tay lên tab Main: khớp hàng theo tên Role, thiếu thì thêm dòng mới (không xóa hàng). */
export async function pushHandbookToSheet(env, extraRoles = []) {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  const list = await handbookRolesForPush(env, extraRoles);
  if (!list.length) throw new Error('Không có role để ghi');
  const rolesTab = resolveTabTitle(tabs(env).roles, (await sheetProps(env)).map((p) => p.title));
  const values = await getValues(env, rng(rolesTab, ROLES_VALUES_RANGE));
  const [header = [], ...body] = values;
  const col = Object.fromEntries(Object.entries(HANDBOOK_COLS).map(([k, t]) => [k, header.findIndex((c) => normName(c) === normName(t))]));
  const nameCol = col.name;
  const sttCol = header.findIndex((c) => normName(c) === 'STT');
  if (nameCol < 0) throw new Error('Không thấy cột Role trên tab danh mục');
  const lastCol = colA1(Math.max(header.length - 1, 25));
  const rowByNorm = new Map();
  body.forEach((r, i) => {
    const name = String(r[nameCol] ?? '').trim();
    if (name) rowByNorm.set(normName(name), i + 2);
  });
  let nextRow = lastFilledRow(body.map((r) => [r[nameCol]])) + 1;
  let nextStt = body.reduce((n, r) => (String(r[nameCol] ?? '').trim() ? n + 1 : n), 0);
  const updates = [];
  let updated = 0, appended = 0;
  for (const role of list) {
    const hit = rowByNorm.get(normName(role.name));
    if (hit) {
      updates.push({ range: rng(rolesTab, `A${hit}:${lastCol}${hit}`),
        values: [fillHandbookRow(role, col, header.length, body[hit - 2] || [])] });
      updated++;
    } else {
      nextStt++;
      const row = fillHandbookRow(role, col, header.length);
      if (sttCol >= 0) row[sttCol] = nextStt;
      updates.push({ range: rng(rolesTab, `A${nextRow}:${lastCol}${nextRow}`), values: [row] });
      rowByNorm.set(normName(role.name), nextRow);
      nextRow++;
      appended++;
    }
  }
  for (let i = 0; i < updates.length; i += 100) await batchValues(env, updates.slice(i, i + 100));
  await env.DB.prepare("DELETE FROM sheet_cache WHERE key = 'handbook'").run();
  return { total: list.length, updated, appended };
}

/** Handbook roles for the 🔄 button in public/so-tay (same source as the GM's role import: the Main tab). */
export const cachedHandbook = (env, bg) => cachedSheet(env, bg, 'handbook', async () => {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  const rolesTab = resolveTabTitle(tabs(env).roles, (await sheetProps(env)).map((p) => p.title));
  const [values, { results: imgs }] = await Promise.all([
    getValues(env, rng(rolesTab, ROLES_VALUES_RANGE)),
    env.DB.prepare("SELECT name, image_url FROM roles WHERE deleted = 0 AND image_url != ''").all(),
  ]);
  return { roles: parseHandbook(values, new Map(imgs.map((r) => [normName(r.name), r.image_url]))) };
});

// History A2:C (Player, Role, Team), all seasons → who plays what most.
// players: lower-case name → { role, games } (their most played role; first one seen wins a tie)
// roles: normName(role) → { names: [...], games } (everyone tied at the top for that role)
export function parseRoleTops(history) {
  const byPlayer = new Map(), byRole = new Map();
  for (const r of history || []) {
    const name = String(r[0] ?? '').trim(), role = String(r[1] ?? '').trim();
    if (!name || !role) continue;
    const pk = name.toLowerCase(), rk = normName(role);
    const pr = byPlayer.get(pk) || byPlayer.set(pk, new Map()).get(pk);
    pr.set(role, (pr.get(role) || 0) + 1);
    const rp = byRole.get(rk) || byRole.set(rk, new Map()).get(rk);
    const cur = rp.get(pk) || { name, games: 0 };
    cur.games++; rp.set(pk, cur);
  }
  const top = (m) => Math.max(...m.values());
  const players = {}, roles = {};
  for (const [pk, m] of byPlayer) { const g = top(m); players[pk] = { role: [...m].find(([, n]) => n === g)[0], games: g }; }
  for (const [rk, m] of byRole) {
    const g = Math.max(...[...m.values()].map((x) => x.games));
    roles[rk] = { names: [...m.values()].filter((x) => x.games === g).map((x) => x.name), games: g };
  }
  return { players, roles };
}

export const cachedRoleTops = (env, bg) => cachedSheet(env, bg, 'roletops', async () => {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  return parseRoleTops(await getValues(env, rng(tabs(env).history, 'A2:C')));
});

/** "SÓI TRI 👁️‍🗨️ (12 trận)": fills a board player's Most Role from History while the Sheet's column is empty. */
export const withMostRoles = (board, tops) => (!tops ? board : {
  ...board,
  players: board.players.map((p) => {
    const t = !p.mostRole && tops.players[String(p.name).trim().toLowerCase()];
    return t ? { ...p, mostRole: `${t.role} (${t.games} trận)` } : p;
  }),
});

/** "Dazieo, Mao (5 trận)": who played this role most; long ties are cut after 3 names. */
export function roleMostText(tops, roleName) {
  const t = tops?.roles[normName(roleName)];
  if (!t) return '';
  return `${t.names.slice(0, 3).join(', ')}${t.names.length > 3 ? ` +${t.names.length - 3}` : ''} (${t.games} trận)`;
}

/** All-stars tab (the hall of fame across seasons). */
export const cachedAllStars = (env, bg) => cachedSheet(env, bg, 'allstars', async () => {
  if (!configured(env)) throw new Error(NOT_CONFIGURED);
  return parseAllStars(await getValues(env, rng('All-stars', 'A1:Z300')));
});

// Profile header (row 3) → index of the birthday column, found by its title so it can sit anywhere. -1 if absent.
// The real Profile tab calls it "Born" (col E), filled as dd/mm/yyyy, dd/mm, or just a year (→ no birthday).
export const birthdayCol = (header) => (header || []).findIndex((h) => /^\s*born\s*$|sinh\s*nh[aậ]t|ng[aà]y\s*sinh|birthday/i.test(String(h ?? '')));

// A birthday cell as shown in the Sheet → "D/M", or null. Vietnamese order: "15/3", "15/03/1998", "15-3"; also ISO "1998-03-15".
export function parseBirthday(cell) {
  const s = String(cell ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let d, mo;
  if (/^\d{5}$/.test(s)) { // a date cell formatted as a plain number shows its serial (days since 30/12/1899); 4 digits = a year only
    const dt = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400_000);
    [d, mo] = [dt.getUTCDate(), dt.getUTCMonth() + 1];
  } else if (m) [d, mo] = [+m[3], +m[2]];
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-]\d{2,4})?$/.exec(s))) [d, mo] = [+m[1], +m[2]];
  else return null;
  return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(2024, mo, 0)).getUTCDate() ? `${d}/${mo}` : null;
}

export async function importPlayers(env) {
  try {
    if (!configured(env)) throw new Error(NOT_CONFIGURED);
    // Row 3 is the header (to find the birthday column), data from row 4. Col B emoji, C name.
    const [header = [], ...rows] = await getValues(env, rng(tabs(env).players, PROFILE_HEADER_RANGE));
    const bCol = birthdayCol(header);
    let imported = 0, updated = 0;
    for (const r of rows) {
      const emoji = String(r[1] ?? '').trim() || NO_EMOJI, name = String(r[2] ?? '').trim();
      if (!name) continue;
      const birthday = bCol < 0 ? undefined : parseBirthday(r[bCol]); // undefined: no column, leave D1 as it is
      const p = await env.DB.prepare('SELECT id, birthday FROM players WHERE emoji=? AND name=?').bind(emoji, name).first();
      if (p) {
        if (birthday !== undefined && birthday !== p.birthday) {
          await env.DB.prepare('UPDATE players SET birthday=? WHERE id=?').bind(birthday, p.id).run();
          updated++;
        }
        continue;
      }
      await env.DB.prepare('INSERT INTO players (emoji, name, suffix, locked, created_at, birthday) VALUES (?, ?, ?, 0, ?, ?)')
        .bind(emoji, name, await nextSuffix(env, emoji), Date.now(), birthday ?? null).run();
      imported++;
    }
    return { imported, updated };
  } catch (e) {
    console.error('importPlayers', e);
    return { imported: 0, updated: 0, error: String(e?.message || e) };
  }
}

async function listDriveImages(env) {
  const files = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({
      q: `'${env.ROLE_IMAGES_FOLDER}' in parents and trashed=false`, fields: 'nextPageToken,files(id,name,mimeType)',
      pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
    });
    if (pageToken) q.set('pageToken', pageToken);
    const j = await google(env, 'GET', `https://www.googleapis.com/drive/v3/files?${q}`);
    files.push(...(j.files || []).filter((f) => String(f.mimeType).startsWith('image/')));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return files;
}

// Cron (every 5 min): pull roles + players from the Sheet right away while the catalog is empty (fresh deploy),
// otherwise once an hour. Imports only add/update; roles deleted in the web stay deleted.
// Every cron run (every 5 min): new roles/cards from the Sheet and Drive, and new players, reach the web within 5 minutes.
export async function autoImport(env) {
  if (!configured(env)) return { skipped: 'not configured' };
  return { roles: await importRoles(env), players: await importPlayers(env) };
}

// "B8 - BỢM RƯỢU.png" -> "BỢM RƯỢU" (display name for a card that has no row in Main).
export const titleFromFileName = (f) => String(f).replace(/\.[a-z0-9]+$/i, '').replace(/^.*? - /, '').trim();

// ROLE tab → upsert by normalized name; Drive → image_url. Role on Sheet is brought back if it was hidden on the web.
export async function importRoles(env) {
  try {
    if (!configured(env)) throw new Error(NOT_CONFIGURED);
    const rolesTab = resolveTabTitle(tabs(env).roles, (await sheetProps(env)).map((p) => p.title));
    const sheetRoles = parseRolesSheet(await getValues(env, rng(rolesTab, ROLES_VALUES_RANGE)));
    const { results: dbRoles } = await env.DB.prepare('SELECT id, name, faction, deleted FROM roles ORDER BY deleted DESC').all();
    const byNorm = new Map();
    for (const row of dbRoles) {
      const k = normName(cardName(row.name));
      const prev = byNorm.get(k);
      if (!prev || row.deleted < prev.deleted) byNorm.set(k, row); // giữ bản active khi trùng tên/alias
    }
    let imported = 0, updated = 0, restored = 0;
    const insert = async (name, faction, description = '', difficulty = '', timing = '') => {
      const res = await env.DB.prepare('INSERT INTO roles (name, faction, description, difficulty, timing, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(name, faction, description, difficulty, timing, Date.now()).run();
      byNorm.set(normName(name), { id: res.meta.last_row_id, name, deleted: 0 });
      imported++;
    };
    for (const r of sheetRoles) {
      r.name = cardName(r.name);
      const cur = byNorm.get(normName(cardName(r.name)));
      if (cur) {
        const wasDeleted = !!cur.deleted;
        await env.DB.prepare('UPDATE roles SET deleted=0, name=?, faction=?, description=?, difficulty=?, timing=? WHERE id=?')
          .bind(r.name, r.faction || cur.faction, r.description, r.difficulty, r.timing, cur.id).run();
        byNorm.set(normName(cardName(r.name)), { ...cur, deleted: 0, name: r.name });
        if (wasDeleted) restored++;
        else updated++;
      } else await insert(r.name, r.faction || 'unknown', r.description, r.difficulty, r.timing);
    }
    let images = 0;
    if (env.ROLE_IMAGES_FOLDER) {
      for (const f of await listDriveImages(env)) {
        const key = normName(cardName(normFileName(f.name)));
        if (!byNorm.has(key) && titleFromFileName(f.name)) await insert(cardName(titleFromFileName(f.name)), factionFromFileName(f.name));
        const role = byNorm.get(key);
        if (!role || role.deleted) continue;
        await env.DB.prepare('UPDATE roles SET image_url=? WHERE id=?')
          .bind(`https://drive.google.com/thumbnail?id=${f.id}&sz=w800`, role.id).run();
        images++;
      }
    }
    return { imported, updated, restored, images, sheetRows: sheetRoles.length };
  } catch (e) {
    console.error('importRoles', e);
    return { imported: 0, updated: 0, images: 0, error: String(e?.message || e) };
  }
}

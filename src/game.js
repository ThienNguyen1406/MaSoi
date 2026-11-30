// Shared helpers + game rules used by the API modules.
import { normName } from './sheets.js';

export const now = () => Date.now();
export const FACTIONS = ['villager', 'wolf', 'neutral', 'solo', 'unknown'];

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const fail = (status, message, extra) => { throw new HttpError(status, message, extra); };

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

export const q = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const d1Err = (e) => {
  const m = String(e?.message || e);
  if (m.includes('7500') || /daily row read limit/i.test(m))
    fail(503, 'Cơ sở dữ liệu tạm hết hạn ngạch đọc (D1 free). Thử lại sau khoảng 7h sáng (VN), hoặc bật Workers trả phí trên Cloudflare.');
  throw e;
};
export const all = async (env, sql, ...args) => { try { return (await q(env, sql, ...args).all()).results; } catch (e) { d1Err(e); } };
export const one = async (env, sql, ...args) => { try { return await q(env, sql, ...args).first(); } catch (e) { d1Err(e); } };

// ---------- input validation ----------
export function text(v, field, max, { optional = false, empty = false } = {}) {
  if (v === undefined && optional) return undefined;
  if (typeof v !== 'string') fail(400, `${field} không hợp lệ`);
  v = v.trim();
  if (!v && !empty) fail(400, `${field} không được để trống`);
  if (v.length > max) fail(400, `${field} tối đa ${max} ký tự`);
  return v;
}
export function intId(v, field = 'Mã') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(400, `${field} không hợp lệ`);
  return n;
}
// The couple wins together: if either member is among the winners, the partner is added. coupleIds = the 2 flagged players.
export function withCouple(winnerIds, coupleIds) {
  return coupleIds.length === 2 && coupleIds.some((id) => winnerIds.includes(id)) ? [...new Set([...winnerIds, ...coupleIds])] : winnerIds;
}

export function faction(v) {
  if (!FACTIONS.includes(v)) fail(400, 'Phe không hợp lệ');
  return v;
}
// [{roleId, quantity}] — roles must exist and be non-deleted unless already in session `sid`.
export async function roleList(env, v, sid = 0) {
  if (!Array.isArray(v) || v.length > 200) fail(400, 'Danh sách role không hợp lệ');
  const out = new Map();
  for (const r of v) {
    const roleId = intId(r?.roleId, 'Mã role');
    const quantity = Number(r?.quantity);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99) fail(400, 'Số lượng role không hợp lệ');
    if (out.has(roleId)) fail(400, 'Role bị trùng trong cấu hình');
    out.set(roleId, quantity);
  }
  if (out.size) {
    const ids = [...out.keys()];
    const ok = await all(env, `SELECT id FROM roles WHERE id IN (${ids.map(() => '?').join(',')})
      AND (deleted = 0 OR id IN (SELECT role_id FROM session_roles WHERE session_id = ?))`, ...ids, sid);
    if (ok.length !== ids.length) fail(400, 'Có role không tồn tại hoặc đã bị xóa');
  }
  return [...out].map(([roleId, quantity]) => ({ roleId, quantity }));
}

// ---------- output shapes ----------
// ❔ = imported from the Sheet without emoji; its suffix is meaningless (names already differ).
export const label = (p) => p.emoji + (p.suffix > 1 && p.emoji !== '❔' ? '#' + p.suffix : '') + ' ' + p.name;
export const playerOut = (p) => p && { id: p.id, emoji: p.emoji, name: p.name, suffix: p.suffix, label: label(p), locked: !!p.locked };

// players.birthday values ("D/M") that are celebrated today in Vietnam (UTC+7, no DST).
// 29/2 birthdays are celebrated on 28/2 in non-leap years.
export function birthdayKeysToday(now = Date.now()) {
  const vn = new Date(now + 7 * 3600_000);
  const d = vn.getUTCDate(), m = vn.getUTCMonth() + 1, y = vn.getUTCFullYear();
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return d === 28 && m === 2 && !leap ? ['28/2', '29/2'] : [`${d}/${m}`];
}
export const sessionOut = (s) => s && {
  id: s.id, name: s.name, status: s.status, paused: !!s.paused, created_at: s.created_at, opened_at: s.opened_at,
  started_at: s.started_at, ended_at: s.ended_at, winner_faction: s.winner_faction,
  mvp_player_id: s.mvp_player_id, bonus_player_id: s.bonus_player_id,
};
// Default session name from the server clock, Vietnam day (UTC+7): "Ngày 23/11/2026 – Game 3".
const VN_OFFSET = 7 * 3600e3, DAY_MS = 86400e3;
export const vnDayStart = (t) => Math.floor((t + VN_OFFSET) / DAY_MS) * DAY_MS - VN_OFFSET;
export function sessionNameFor(t, gamesToday) {
  const d = new Date(t + VN_OFFSET), p = (n) => String(n).padStart(2, '0');
  return `Ngày ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} – Game ${gamesToday + 1}`;
}
export async function nextSessionName(env, t = Date.now()) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE created_at >= ?').bind(vnDayStart(t)).first();
  return sessionNameFor(t, r.n);
}

export const roleOut =(r) => r && { id: r.id, name: r.name, image_url: r.image_url, description: r.description, faction: r.faction,
  difficulty: r.difficulty || '', timing: r.timing || '' };

// ---------- queries ----------
export const currentSession = (env) => one(env, "SELECT * FROM sessions WHERE status != 'ended' ORDER BY id DESC LIMIT 1");
export const getRole = (env, id) => one(env, 'SELECT * FROM roles WHERE id = ?', id);
export const getPlayer = (env, id) => one(env, 'SELECT * FROM players WHERE id = ?', id);
export const activeAssignment = (env, sid, pid) =>
  one(env, 'SELECT * FROM assignments WHERE session_id = ? AND player_id = ? AND active = 1', sid, pid);

// randomOnly = 2+ players asked for this role at the same time in this game → it can't be requested any more, but it
// stays in the game (it was set up for it): random draws can still hand it out, and the GM can still assign it.
export const sessionRoles = async (env, sid) => (await all(env, `SELECT r.id, r.name, r.image_url, r.description, r.faction, r.difficulty, r.timing,
  sr.quantity, sr.used, sr.quantity - sr.used AS remaining,
  EXISTS (SELECT 1 FROM role_requests rq WHERE rq.session_id = sr.session_id AND rq.role_id = sr.role_id AND rq.status = 'conflict') AS random_only
  FROM session_roles sr JOIN roles r ON r.id = sr.role_id WHERE sr.session_id = ? ORDER BY r.faction, r.name`, sid))
  .map(({ random_only, ...r }) => ({ ...r, randomOnly: !!random_only }));

export async function createPlayer(env, emoji, name) {
  emoji = text(emoji, 'Biểu tượng', 32);
  name = text(name, 'Tên', 40);
  const sql = `INSERT INTO players (emoji, name, suffix, created_at)
    SELECT ?1, ?2, COALESCE(MAX(suffix), 0) + 1, ?3 FROM players WHERE emoji = ?1 RETURNING *`;
  // Retry: two concurrent registrations with the same emoji can collide on the unique (emoji, suffix) index.
  for (let i = 0; ; i++) {
    try { return await q(env, sql, emoji, name, now()).first(); } catch (e) { if (i >= 2) throw e; }
  }
}

export async function history(env, pid) {
  const rows = await all(env, `SELECT s.id AS session_id, s.name AS session_name,
      COALESCE(s.started_at, s.opened_at, s.created_at) AS date, s.winner_faction,
      a.role_name, a.role_faction,
      EXISTS (SELECT 1 FROM session_winners w WHERE w.session_id = s.id AND w.player_id = sp.player_id) AS won,
      s.mvp_player_id = sp.player_id AS mvp, s.bonus_player_id = sp.player_id AS bonus, sp.status = 'left' AS left_
    FROM session_players sp JOIN sessions s ON s.id = sp.session_id
    LEFT JOIN assignments a ON a.id = (SELECT id FROM assignments x WHERE x.session_id = s.id AND x.player_id = sp.player_id
      ORDER BY x.active DESC, x.id DESC LIMIT 1)
    WHERE sp.player_id = ? AND s.status = 'ended' AND sp.status != 'pending'
    ORDER BY s.ended_at DESC`, pid);
  return rows.map(({ left_, ...r }) => ({ ...r, won: !!r.won, mvp: !!r.mvp, bonus: !!r.bonus, left: !!left_ }));
}

// ---------- stock ----------
export async function takeStock(env, sid, roleId) {
  const r = await q(env, 'UPDATE session_roles SET used = used + 1 WHERE session_id = ? AND role_id = ? AND used < quantity', sid, roleId).run();
  return r.meta.changes === 1;
}
export const releaseStmt = (env, sid, roleId) =>
  q(env, 'UPDATE session_roles SET used = used - 1 WHERE session_id = ? AND role_id = ? AND used > 0', sid, roleId);
const increaseStock = (env, sid, roleId) => q(env, `INSERT INTO session_roles (session_id, role_id, quantity) VALUES (?, ?, 1)
  ON CONFLICT (session_id, role_id) DO UPDATE SET quantity = quantity + 1`, sid, roleId).run();

export const eventStmt = (env, sid, type, playerId, data = {}) =>
  q(env, 'INSERT INTO session_events (session_id, type, player_id, data_json, created_at) VALUES (?, ?, ?, ?, ?)',
    sid, type, playerId ?? null, JSON.stringify(data), now());
export const cancelPendingStmt = (env, sid, pid) =>
  q(env, "UPDATE role_requests SET status = 'cancelled', decided_at = ? WHERE session_id = ? AND player_id = ? AND status = 'pending'", now(), sid, pid);

// Stock for `role` must already be taken. `stmts` run in the same transaction before the insert;
// if anything fails the stock is given back so it never leaks.
export async function commitAssignment(env, sid, pid, role, source, stmts = []) {
  const ins = q(env, `INSERT INTO assignments (session_id, player_id, role_id, role_name, role_faction, role_image, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, sid, pid, role.id, role.name, role.faction, role.image_url, source, now());
  try {
    await env.DB.batch([...stmts, ins]);
  } catch (e) {
    console.error('commitAssignment', e);
    await releaseStmt(env, sid, role.id).run();
    fail(409, 'Không thể phân role (người chơi đã có role?)');
  }
}

// GM-driven assignment: new role, role change, or Hóa Sói. Returns the previous active assignment (if any).
export async function gmGive(env, sid, pid, role, { source = 'gm', increase = false, reason = 'changed', stmts = [] } = {}) {
  const old = await activeAssignment(env, sid, pid);
  if (old && old.role_id === role.id) fail(400, 'Người chơi đã có role này');
  if (!(await takeStock(env, sid, role.id))) {
    if (!increase) fail(409, `Role ${role.name} đã hết`, { code: 'OUT_OF_STOCK' });
    await increaseStock(env, sid, role.id);
    if (!(await takeStock(env, sid, role.id))) fail(409, `Role ${role.name} đã hết`, { code: 'OUT_OF_STOCK' });
  }
  const pre = [cancelPendingStmt(env, sid, pid)];
  if (old) pre.push(q(env, 'UPDATE assignments SET active = 0, ended_reason = ? WHERE id = ? AND active = 1', reason, old.id),
    releaseStmt(env, sid, old.role_id));
  await commitAssignment(env, sid, pid, role, source, [...pre, ...stmts]);
  return old;
}

// Random draws allowed per player per game (a GM "Xóa role" gives the role back, the player may draw again).
export const MAX_RANDOM = 2;
export const randomsUsed = async (env, sid, pid) =>
  (await one(env, "SELECT COUNT(*) AS n FROM assignments WHERE session_id = ? AND player_id = ? AND source = 'random'", sid, pid)).n;

// Server-side random, weighted by remaining stock. Retries when another player wins the race for the last unit.
export async function drawRandom(env, sid) {
  for (let i = 0; i < 5; i++) {
    const roles = (await sessionRoles(env, sid)).filter((r) => r.remaining > 0);
    const total = roles.reduce((s, r) => s + r.remaining, 0);
    if (!total) break;
    let n = crypto.getRandomValues(new Uint32Array(1))[0] % total;
    const pick = roles.find((r) => (n -= r.remaining) < 0);
    if (await takeStock(env, sid, pick.id)) return pick;
  }
  fail(409, 'Đã hết role');
}

// Roles found by normalized name: matches "Sói Con" and imported names like "SÓI CON 🐺" (same normalization as the Sheets import).
export async function roleByKey(env, key) {
  const rows = await all(env, 'SELECT * FROM roles WHERE deleted = 0 ORDER BY id DESC');
  return rows.find((r) => normName(r.name) === key);
}
export const soiConRole = (env) => roleByKey(env, 'SÓI CON');

// Hóa Sói targets. Sói Thường is only for a player who currently holds Bán Sói.
export const TRANSFORMS = {
  'soi-con': { target: 'SÓI CON', label: 'Sói Con' },
  'soi-thuong': { target: 'SÓI THƯỜNG', label: 'Sói Thường', from: 'BÁN SÓI' },
};

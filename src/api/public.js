import { authCookie, clearCookie, sameSecret } from '../auth.js';
import { all, createPlayer, fail, getPlayer, intId, json, playerOut } from '../game.js';
import { profileBoard, syncPlayerChange } from '../sheets.js';

// Leading emoji run (+ optional "#n" suffix), then the name. "🧛‍♂️#2 Minh" → {emoji:'🧛‍♂️', suffix:2, name:'Minh'}.
export function parseLookup(q) {
  const s = String(q).trim().slice(0, 60);
  const m = /^((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|‍|️)+)(?:#(\d+))?\s*(.*)$/u.exec(s);
  return m ? { emoji: m[1], suffix: m[2] ? Number(m[2]) : 0, name: m[3].trim() } : { emoji: '', suffix: 0, name: s };
}

// shortcut: per-isolate 60 s cache so a room of players opening the board doesn't hit the Sheets API each time;
// move to the Cache API / KV if the board ever needs to be fresher or isolates multiply.
let boardCache = null;
async function cachedBoard(env) {
  if (boardCache && Date.now() - boardCache.at < 60_000) return boardCache.data;
  const data = await profileBoard(env);
  boardCache = { at: Date.now(), data };
  return data;
}

const withCookie = async (c, payload, data) =>
  json(data, 200, { 'Set-Cookie': await authCookie(c.env, payload, c.req.url) });


export const routes = [
  ['GET', '/api/me', (c) => {
    if (c.auth?.r === 'gm') return { who: 'gm' };
    if (c.auth?.r === 'player') return { who: 'player', player: playerOut(c.player) };
    return { who: null };
  }],

  ['POST', '/api/gm/login', async (c) => {
    const { username, password } = c.body;
    const okUser = await sameSecret(username, c.env.GM_USERNAME);
    const okPass = await sameSecret(password, c.env.GM_PASSWORD);
    if (!c.env.GM_PASSWORD || !okUser || !okPass) fail(401, 'Sai tên đăng nhập hoặc mật khẩu');
    return withCookie(c, { r: 'gm' }, { ok: true });
  }],

  ['POST', '/api/logout', (c) => json({ ok: true }, 200, { 'Set-Cookie': clearCookie(c.req.url) })],

  // q = "🐺" | "🐺#2" | "🐺 Minh" | "Minh" (name-only kept as a fallback).
  ['GET', '/api/players/lookup', async (c) => {
    const { emoji, suffix, name } = parseLookup(c.url.searchParams.get('q') || '');
    if (!emoji && !name) return [];
    const like = '%' + name.replace(/[\\%_]/g, '\\$&') + '%';
    const where = ['locked = 0'], args = [];
    if (emoji) { where.push('emoji = ?'); args.push(emoji); }
    if (suffix) { where.push('suffix = ?'); args.push(suffix); }
    if (name) { where.push("name LIKE ? ESCAPE '\\'"); args.push(like); }
    const rows = await all(c.env, `SELECT * FROM players WHERE ${where.join(' AND ')} ORDER BY name, suffix LIMIT 20`, ...args);
    return rows.map(playerOut);
  }],

  ['POST', '/api/players/register', async (c) => {
    const p = await createPlayer(c.env, c.body.emoji, c.body.name);
    c.bg(syncPlayerChange(c.env, { op: 'add', player: p }));
    c.changed();
    return withCookie(c, { r: 'player', id: p.id }, playerOut(p));
  }],

  ['POST', '/api/players/login', async (c) => {
    const p = await getPlayer(c.env, intId(c.body.id));
    if (!p) fail(404, 'Không tìm thấy người chơi');
    if (p.locked) fail(403, 'Tài khoản đã bị khóa');
    // Anyone may pick any name: the role stays hidden without that game's 3-digit code.
    return withCookie(c, { r: 'player', id: p.id }, playerOut(p));
  }],

  // Season leaderboard, open without login like the name lookup (names, emojis and stats only; no private columns).
  ['GET', '/api/board', async (c) => {
    try { return await cachedBoard(c.env); } catch { fail(502, 'Không đọc được bảng xếp hạng, thử lại sau.'); }
  }],
];

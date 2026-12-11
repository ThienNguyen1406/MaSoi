import { assistPassword, authCookie, clearCookie, sameSecret, verifyPassword } from '../auth.js';
import { all, birthdayKeysToday, createPlayer, fail, getPlayer, intId, json, playerOut } from '../game.js';
import { cachedAllStars, cachedBoard, cachedHandbook, cachedHowTo, cachedRoleTops, cachedRules, roleMostText, withMostRoles, syncPlayerChange } from '../sheets.js';

// Leading emoji run (+ optional "#n" suffix), then the name. "🧛‍♂️#2 Minh" → {emoji:'🧛‍♂️', suffix:2, name:'Minh'}.
export function parseLookup(q) {
  const s = String(q).trim().slice(0, 60);
  const m = /^((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|‍|️)+)(?:#(\d+))?\s*(.*)$/u.exec(s);
  return m ? { emoji: m[1], suffix: m[2] ? Number(m[2]) : 0, name: m[3].trim() } : { emoji: '', suffix: 0, name: s };
}

const withCookie = async (c, payload, data) =>
  json(data, 200, { 'Set-Cookie': await authCookie(c.env, payload, c.req.url) });


export const routes = [
  // Landing page: whether to show the online game door and where it links.
  ['GET', '/api/site', (c) => {
    const on = c.env.SHOW_GAME_HUB === '1' || c.env.SHOW_GAME_HUB === 'true';
    if (!on) return { gameHubUrl: null };
    const url = String(c.env.GAME_HUB_URL || 'https://game.langbeo.click/').trim();
    return { gameHubUrl: url || null };
  }],

  ['GET', '/api/me', (c) => {
    if (c.auth?.r === 'gm') return { who: 'gm' };
    if (c.auth?.r === 'assist') return { who: 'assist' };
    if (c.auth?.r === 'player') return { who: 'player', player: playerOut(c.player) };
    return { who: null };
  }],

  ['POST', '/api/gm/login', async (c) => {
    const { username, password } = c.body;
    const gmUser = await sameSecret(username, c.env.GM_USERNAME), gmPass = await sameSecret(password, c.env.GM_PASSWORD);
    if (c.env.GM_PASSWORD && gmUser && gmPass) return withCookie(c, { r: 'gm' }, { ok: true, who: 'gm' });
    // Assistant GM (quản trò phụ): only the Game tab's routes, see ASSIST_ROUTES in api/gm.js. Password: the one the GM set
    // on the GM page (D1 settings), else the ASSIST_PASSWORD secret; with neither, assistant login is off.
    const stored = await assistPassword(c.env);
    const asUser = await sameSecret(username, c.env.ASSIST_USERNAME);
    const asPass = stored ? await verifyPassword(password, stored.value) : !!c.env.ASSIST_PASSWORD && await sameSecret(password, c.env.ASSIST_PASSWORD);
    if (c.env.ASSIST_USERNAME && asUser && asPass) return withCookie(c, { r: 'assist', v: stored?.updated_at || 0 }, { ok: true, who: 'assist' });
    fail(401, 'Sai tên đăng nhập hoặc mật khẩu');
  }],

  ['POST', '/api/logout', (c) => json({ ok: true }, 200, { 'Set-Cookie': clearCookie(c.req.url) })],

  // House rules from the Sheet's rules tab (cached in D1). Public so players can read them before logging in.
  ['GET', '/api/rules', async (c) => {
    try { return await cachedRules(c.env, c.bg); } catch { fail(502, 'Không đọc được luật chơi, thử lại sau.'); }
  }],

  // "How to play" tab (intro + glossary), public like the rules. Only the player page shows it.
  // Handbook roles from the Sheet's Main tab, for the handbook's 🔄 button (public/so-tay). Public, cached 5 min.
  ['GET', '/api/handbook', async (c) => {
    let hb;
    try { hb = await cachedHandbook(c.env, c.bg); } catch { fail(502, 'Không đọc được dữ liệu role, thử lại sau.'); }
    const tops = await cachedRoleTops(c.env, c.bg).catch(() => null); // History unreadable: the handbook still works without it
    return { roles: hb.roles.map((r) => ({ ...r, most: roleMostText(tops, r.name) })) };
  }],

  ['GET', '/api/howto', async (c) => {
    try { return await cachedHowTo(c.env, c.bg); } catch { fail(502, 'Không đọc được hướng dẫn chơi, thử lại sau.'); }
  }],

  // Players whose birthday is today (Vietnam time). Public: shows only who, never the birth date itself.
  ['GET', '/api/birthdays', async (c) => {
    const keys = birthdayKeysToday();
    const rows = await all(c.env, `SELECT * FROM players WHERE birthday IN (${keys.map(() => '?').join(',')}) ORDER BY name`, ...keys);
    return rows.map(playerOut);
  }],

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
    let board;
    try { board = await cachedBoard(c.env, c.bg); } catch { fail(502, 'Không đọc được bảng xếp hạng, thử lại sau.'); }
    return withMostRoles(board, await cachedRoleTops(c.env, c.bg).catch(() => null));
  }],

  // Hall of fame from the Sheet's All-stars tab (all seasons), open like the board. Read by the GM tab too.
  ['GET', '/api/hall', async (c) => {
    try { return await cachedAllStars(c.env, c.bg); } catch { fail(502, 'Không đọc được Sảnh danh vọng, thử lại sau.'); }
  }],
];

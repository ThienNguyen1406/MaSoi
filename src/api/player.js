import {
  activeAssignment, all, commitAssignment, currentSession, drawRandom, eventStmt, fail, getRole, history,
  intId, label, MAX_RANDOM, now, one, q, randomsUsed, sessionOut, sessionRoles,
} from '../game.js';
import { sameSecret } from '../auth.js';
import { profileBoard } from '../sheets.js';

// shortcut: per-isolate 60 s cache so a room of players opening the board doesn't hit the Sheets API each time;
// move to the Cache API / KV if the board ever needs to be fresher or isolates multiply.
let boardCache = null;
async function cachedBoard(env) {
  if (boardCache && Date.now() - boardCache.at < 60_000) return boardCache.data;
  const data = await profileBoard(env);
  boardCache = { at: Date.now(), data };
  return data;
}

const membership = (env, sid, pid) => one(env, 'SELECT status, life FROM session_players WHERE session_id = ? AND player_id = ?', sid, pid);
const pendingRequest = (env, sid, pid) =>
  one(env, "SELECT id FROM role_requests WHERE session_id = ? AND player_id = ? AND status = 'pending'", sid, pid);

// Per-game 3-digit code, sent as X-Pin. → 'unset' | 'need' | 'ok' | 'wrong' | 'locked'. Wrong tries count (1000 codes).
const PIN_TRIES = 5;
async function pinCheck(c, sid) {
  const pid = c.player.id;
  const r = await one(c.env, 'SELECT pin, pin_fails FROM session_players WHERE session_id = ? AND player_id = ?', sid, pid);
  if (!r?.pin) return 'unset';
  if (r.pin_fails >= PIN_TRIES) return 'locked';
  const given = c.req.headers.get('X-Pin');
  if (!given) return 'need';
  const ok = await sameSecret(given, r.pin);
  if (!ok || r.pin_fails) { // wrong → count it; right → forget earlier slips
    await q(c.env, `UPDATE session_players SET pin_fails = ${ok ? '0' : 'pin_fails + 1'} WHERE session_id = ? AND player_id = ?`, sid, pid).run();
  }
  if (ok) return 'ok';
  if (r.pin_fails + 1 < PIN_TRIES) return 'wrong';
  c.changed(); // GM dashboard switches to "Mở khóa mã"
  return 'locked';
}

// Same rule as `canDraw`, but as errors.
async function drawableSession(c) {
  const { env } = c, pid = c.player.id;
  const s = await currentSession(env);
  if (!s || s.status !== 'open') fail(409, 'Game chưa mở để nhận role');
  if (s.paused) fail(409, 'Game đang tạm dừng');
  if ((await membership(env, s.id, pid))?.status !== 'approved') fail(403, 'Bạn chưa được duyệt vào game');
  if (await activeAssignment(env, s.id, pid)) fail(409, 'Bạn đã có role');
  if (await pendingRequest(env, s.id, pid)) fail(409, 'Bạn đang có yêu cầu chờ duyệt');
  if ((await pinCheck(c, s.id)) !== 'ok') fail(403, 'Cần nhập đúng mã 3 số của trận này', { code: 'PIN' });
  return s;
}

export const routes = [
  ['GET', '/api/player/state', async (c) => {
    const { env } = c;
    const pid = c.player.id;
    const s = await currentSession(env);
    if (!s) return { session: null, membership: null, assignment: null, request: null, roles: [], canDraw: false };
    let [m, a, r, roles, used] = await Promise.all([
      membership(env, s.id, pid),
      one(env, `SELECT a.role_id, a.role_name, a.role_faction, a.role_image, r.description, a.source, a.created_at
        FROM assignments a LEFT JOIN roles r ON r.id = a.role_id WHERE a.session_id = ? AND a.player_id = ? AND a.active = 1`, s.id, pid),
      one(env, `SELECT rq.id, rq.role_id, r.name AS role_name, rq.status FROM role_requests rq JOIN roles r ON r.id = rq.role_id
        WHERE rq.session_id = ? AND rq.player_id = ? ORDER BY rq.id DESC LIMIT 1`, s.id, pid),
      sessionRoles(env, s.id),
      randomsUsed(env, s.id, pid),
    ]);
    const remaining = roles.reduce((n, x) => n + x.remaining, 0);
    const canDraw = s.status === 'open' && !s.paused && m?.status === 'approved' && !a && r?.status !== 'pending' && remaining > 0;
    // Role (and the role asked for) only with this game's code: a borrowed phone / login shows nothing.
    const pin = m?.status === 'approved' ? await pinCheck(c, s.id) : null;
    if (pin && pin !== 'ok') a = r = null;
    return { session: sessionOut(s), membership: m, assignment: a, request: r, roles, canDraw, pin, randomLeft: Math.max(0, MAX_RANDOM - used) };
  }],

  ['POST', '/api/player/join', async (c) => {
    const { env } = c;
    const s = await currentSession(env);
    if (!s || !['open', 'playing'].includes(s.status)) fail(409, 'Chưa có game mở để tham gia');
    // Joining is approved automatically (no GM step). A request left 'pending' from before is approved too; 'left' stays out.
    const res = await q(env, `INSERT INTO session_players (session_id, player_id, status, joined_at) VALUES (?, ?, 'approved', ?)
      ON CONFLICT (session_id, player_id) DO UPDATE SET status = 'approved' WHERE session_players.status = 'pending'`, s.id, c.player.id, now()).run();
    if (res.meta.changes) {
      c.bg(eventStmt(env, s.id, 'join', c.player.id).run());
      c.changed();
    }
    return membership(env, s.id, c.player.id);
  }],

  ['POST', '/api/player/pin', async (c) => {
    const pin = String(c.body.pin ?? '');
    if (!/^\d{3}$/.test(pin)) fail(400, 'Mã phải gồm đúng 3 chữ số');
    const s = await currentSession(c.env);
    if (!s || (await membership(c.env, s.id, c.player.id))?.status !== 'approved') fail(409, 'Bạn chưa ở trong game');
    const res = await q(c.env, 'UPDATE session_players SET pin = ?, pin_fails = 0 WHERE session_id = ? AND player_id = ? AND pin IS NULL',
      pin, s.id, c.player.id).run();
    if (!res.meta.changes) fail(409, 'Bạn đã đặt mã cho trận này. Quên mã thì nhờ quản trò đặt lại.');
    return { ok: true };
  }],

  ['POST', '/api/player/random', async (c) => {
    const { env } = c;
    const s = await drawableSession(c);
    if ((await randomsUsed(env, s.id, c.player.id)) >= MAX_RANDOM) {
      fail(409, `Bạn đã random đủ ${MAX_RANDOM} lần trong trận này. Hãy xin role hoặc nhờ quản trò phân role.`, { code: 'RANDOM_LIMIT' });
    }
    const role = await drawRandom(env, s.id);
    await commitAssignment(env, s.id, c.player.id, role, 'random', [eventStmt(env, s.id, 'assign', c.player.id, { role: role.name, source: 'random' })]);
    c.emit([`player:${c.player.id}`], { type: 'assigned', source: 'random' });
    c.changed();
    return { assignment: await activeAssignment(env, s.id, c.player.id) };
  }],

  ['POST', '/api/player/request', async (c) => {
    const { env } = c;
    const pid = c.player.id;
    const s = await drawableSession(c);
    const roleId = intId(c.body.roleId, 'Mã role');
    const sr = (await sessionRoles(env, s.id)).find((r) => r.id === roleId);
    if (!sr) fail(404, 'Role không có trong game');
    if (sr.randomOnly) fail(409, 'Role này có từ 2 người cùng xin nên chỉ còn bốc ngẫu nhiên. Hãy bấm Ngẫu nhiên.', { code: 'RANDOM_ONLY' });
    if (sr.remaining <= 0) fail(409, 'Role đã hết', { code: 'OUT_OF_STOCK' });
    const role = await getRole(env, roleId);
    let req;
    try {
      req = await q(env, 'INSERT INTO role_requests (session_id, player_id, role_id, created_at) VALUES (?, ?, ?, ?) RETURNING id',
        s.id, pid, roleId, now()).first();
    } catch {
      fail(409, 'Bạn đang có yêu cầu chờ duyệt');
    }
    // Conflict rule: 2+ players asking for the same role at once → all their requests conflict (they draw at random instead)
    // and the role becomes random-only: no more requests, but it stays in the random pool, however many copies are left.
    const pending = await all(env, `SELECT id, player_id FROM role_requests WHERE session_id = ? AND role_id = ? AND status = 'pending'`, s.id, roleId);
    if (pending.length >= 2) {
      const ids = pending.map((r) => r.id);
      await env.DB.batch([
        q(env, `UPDATE role_requests SET status = 'conflict', decided_at = ? WHERE status = 'pending' AND id IN (${ids.map(() => '?').join(',')})`, now(), ...ids),
        ...pending.map((r) => eventStmt(env, s.id, 'conflict', r.player_id, { role: role.name })),
      ]);
      c.emit(pending.map((r) => `player:${r.player_id}`), { type: 'conflict', roleName: role.name });
      const pids = pending.map((r) => r.player_id);
      const players = await all(env, `SELECT * FROM players WHERE id IN (${pids.map(() => '?').join(',')})`, ...pids);
      c.emit('gm', { type: 'request_conflict', roleName: role.name, playerLabels: players.map(label) });
    } else {
      c.emit('gm', { type: 'request_new', playerLabel: label(c.player), roleName: role.name });
    }
    c.changed();
    return { request: await one(env, 'SELECT id, role_id, ? AS role_name, status FROM role_requests WHERE id = ?', role.name, req.id) };
  }],

  ['DELETE', '/api/player/request', async (c) => {
    const s = await currentSession(c.env);
    if (!s) fail(404, 'Không có game');
    const res = await q(c.env, "UPDATE role_requests SET status = 'cancelled', decided_at = ? WHERE session_id = ? AND player_id = ? AND status = 'pending'",
      now(), s.id, c.player.id).run();
    if (!res.meta.changes) fail(404, 'Không có yêu cầu đang chờ');
    c.changed();
    return { ok: true };
  }],

  ['GET', '/api/player/history', (c) => history(c.env, c.player.id)],

  // Season leaderboard (same data as the GM's "Xếp hạng"; the Sheet has no private columns in it).
  ['GET', '/api/player/board', async (c) => {
    try { return await cachedBoard(c.env); } catch (e) { fail(502, 'Không đọc được bảng xếp hạng, thử lại sau.'); }
  }],
];


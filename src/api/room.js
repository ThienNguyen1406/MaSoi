// Seats + chat of the voice room. Seat 1 is always the GM. Sitting is separate from the microphone:
// anyone with a role may sit, chat and listen; whoever opens a mic speaks. Dead players keep chatting.
import { fail, label, now, one, all, q } from '../game.js';
import { voiceWho } from './voice.js';

export const SEAT_COUNTS = [20, 30, 40, 50];
export const CHAT_MAX = 300, CHAT_KEEP = 100, CHAT_BURST = 5, CHAT_WINDOW_MS = 10_000;

/** Pure: trims and validates a chat line. */
export function cleanChat(v) {
  if (typeof v !== 'string') fail(400, 'Tin nhắn không hợp lệ');
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t) fail(400, 'Hãy nhập nội dung');
  if (t.length > CHAT_MAX) fail(400, `Tin nhắn tối đa ${CHAT_MAX} ký tự`);
  return t;
}

const live = (env) => one(env, "SELECT id, seat_count FROM sessions WHERE status IN ('open','playing') ORDER BY id DESC LIMIT 1");

// A player may sit/chat when approved in this game and holding an active role (dead players included).
const eligible = async (env, sid, playerId) => !!(await one(env, `SELECT 1 AS ok FROM session_players sp
  JOIN assignments a ON a.session_id = sp.session_id AND a.player_id = sp.player_id AND a.active = 1
  WHERE sp.session_id = ? AND sp.player_id = ? AND sp.status = 'approved'`, sid, playerId));

async function who(c, s) {
  const w = voiceWho(c.auth);
  if (!w) fail(401, 'Cần đăng nhập');
  if (w.startsWith('p:') && !(await eligible(c.env, s.id, c.auth.player.id))) fail(403, 'Bạn cần có role trong game này', { code: 'ROOM_NOT_ALLOWED' });
  return w;
}
const need = async (env) => (await live(env)) ?? fail(409, 'Chưa có game đang mở', { code: 'ROOM_NO_GAME' });

async function view(c) {
  const s = await live(c.env);
  const me = voiceWho(c.auth);
  if (!s) return { me, sessionId: null, seatCount: 0, seats: [], chat: [] };
  const seats = await all(c.env, `SELECT vs.seat, vs.who, p.emoji, p.suffix, p.name FROM voice_seats vs
    JOIN players p ON 'p:' || p.id = vs.who
    JOIN session_players sp ON sp.session_id = vs.session_id AND sp.player_id = p.id AND sp.status = 'approved'
    WHERE vs.session_id = ? ORDER BY vs.seat`, s.id);
  const chat = (await all(c.env, 'SELECT id, who, name, body, at FROM chat_messages WHERE session_id = ? ORDER BY id DESC LIMIT ?', s.id, CHAT_KEEP)).reverse();
  return {
    me, sessionId: s.id, seatCount: s.seat_count,
    seats: [{ seat: 1, pid: 'gm', name: 'Quản trò', emoji: '👑', nick: 'Quản trò' }, ...seats.map((r) => ({ seat: r.seat, pid: r.who, name: label(r), emoji: r.emoji, nick: r.name }))],
    chat,
  };
}

const changed = (c) => c.emit('all', { type: 'room', ev: 'seats' });

export const routes = [
  ['GET', '/api/room', view],

  ['POST', '/api/room/sit', async (c) => {
    const s = await need(c.env);
    const w = await who(c, s);
    if (!w.startsWith('p:')) fail(403, 'Ghế 1 là của quản trò');
    const seat = c.body.seat;
    if (!Number.isInteger(seat) || seat < 2 || seat > s.seat_count) fail(400, 'Ghế không hợp lệ');
    try {
      await c.env.DB.batch([
        q(c.env, 'DELETE FROM voice_seats WHERE session_id = ? AND who = ?', s.id, w),
        q(c.env, 'INSERT INTO voice_seats (session_id, seat, who) VALUES (?, ?, ?)', s.id, seat, w),
      ]);
    } catch { fail(409, 'Ghế này vừa có người ngồi', { code: 'SEAT_TAKEN' }); } // the batch rolls back, so the old seat is kept
    changed(c);
    return { seat };
  }],

  ['POST', '/api/room/stand', async (c) => {
    const s = await need(c.env);
    const w = await who(c, s);
    await q(c.env, 'DELETE FROM voice_seats WHERE session_id = ? AND who = ?', s.id, w).run();
    changed(c);
    return { ok: true };
  }],

  // Main GM or assistant GM: 20/30/40/50, never below the highest taken seat.
  ['POST', '/api/room/count', async (c) => {
    const s = await need(c.env);
    if (c.auth?.r !== 'gm' && c.auth?.r !== 'assist') fail(403, 'Chỉ quản trò đổi được số ghế');
    const n = c.body.count;
    if (!SEAT_COUNTS.includes(n)) fail(400, 'Số ghế phải là 20, 30, 40 hoặc 50');
    const top = (await one(c.env, 'SELECT MAX(seat) AS m FROM voice_seats WHERE session_id = ?', s.id))?.m ?? 1;
    if (n < top) fail(409, `Đang có người ngồi ghế ${top}, không thể giảm xuống ${n}`);
    await q(c.env, 'UPDATE sessions SET seat_count = ? WHERE id = ?', n, s.id).run();
    changed(c);
    return { seatCount: n };
  }],

  ['POST', '/api/room/chat', async (c) => {
    const s = await need(c.env);
    const w = await who(c, s);
    const body = cleanChat(c.body.text);
    const t = now();
    const recent = (await one(c.env, 'SELECT COUNT(*) AS n FROM chat_messages WHERE session_id = ? AND who = ? AND at > ?', s.id, w, t - CHAT_WINDOW_MS))?.n ?? 0;
    if (recent >= CHAT_BURST) fail(429, 'Bạn nhắn nhanh quá, chờ vài giây nhé');
    const name = w === 'gm' ? 'Quản trò' : w === 'assist' ? 'Quản trò phụ' : label(c.auth.player);
    const r = await q(c.env, 'INSERT INTO chat_messages (session_id, who, name, body, at) VALUES (?, ?, ?, ?, ?)', s.id, w, name, body, t).run();
    const msg = { id: r.meta.last_row_id, who: w, name, body, at: t };
    c.bg(q(c.env, `DELETE FROM chat_messages WHERE session_id = ? AND id <= COALESCE((SELECT id FROM chat_messages WHERE session_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?), 0)`, s.id, s.id, CHAT_KEEP).run());
    c.emit('all', { type: 'room', ev: 'chat', msg });
    return msg;
  }],
];

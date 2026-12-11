import {
  activeAssignment, all, cancelPendingStmt, nextSessionName, commitAssignment, createPlayer, currentSession, eventStmt, fail, faction, getPlayer,
  getRole, gmGive, history, intId, now, one, playerOut, q, releaseStmt, roleByKey, roleList, roleOut, sessionOut, sessionRoles, soiConRole, takeStock, text, TRANSFORMS,
  withCouple,
} from '../game.js';
import { importPlayers, importRoles, pushHandbookToSheet, cachedBoard, cachedHowTo, cachedRoleTops, withMostRoles, readHowTo, writeHowTo, sessionTime, syncPlayerChange, syncSession, unsyncSession } from '../sheets.js';
import { exportCsv } from '../export.js';
import { hashPassword } from '../auth.js';

const syncInfo = (env, sid) => one(env, 'SELECT status, error, attempts FROM sync_jobs WHERE key = ?', `session:${sid}`);

async function sessionById(env, id) {
  const s = await one(env, 'SELECT * FROM sessions WHERE id = ?', intId(id));
  if (!s) fail(404, 'Không tìm thấy game');
  return s;
}
// Sessions where in-match GM operations are allowed.
async function liveSession(env, id) {
  const s = await sessionById(env, id);
  if (!['open', 'playing'].includes(s.status)) fail(409, 'Game không ở trạng thái đang chơi');
  return s;
}
async function member(env, sid, pid) {
  const m = await one(env, 'SELECT * FROM session_players WHERE session_id = ? AND player_id = ?', sid, pid);
  if (!m) fail(404, 'Người chơi không thuộc game');
  return m;
}
async function roleOr404(env, id) {
  const r = await getRole(env, intId(id, 'Mã role'));
  if (!r) fail(404, 'Không tìm thấy role');
  return r;
}
async function playerOr404(env, id) {
  const p = await getPlayer(env, intId(id));
  if (!p) fail(404, 'Không tìm thấy người chơi');
  return p;
}

// Conditional status change, e.g. draft→open; 409 when the session isn't in an allowed state.
async function transition(c, set, where, event, args = []) {
  const s = await sessionById(c.env, c.params.id);
  const res = await q(c.env, `UPDATE sessions SET ${set} WHERE id = ? AND ${where}`, ...args, s.id).run();
  if (!res.meta.changes) fail(409, 'Không thể chuyển trạng thái game');
  if (event) await eventStmt(c.env, s.id, event).run();
  c.changed();
  return sessionOut(await sessionById(c.env, s.id));
}

// Winner faction / winners / MVP / bonus players / Thẩm Phán players from the GM, checked against the game's members.
async function validResult(env, sid, body) {
  const winnerFaction = faction(body.winnerFaction);
  if (!Array.isArray(body.winnerIds)) fail(400, 'Danh sách người thắng không hợp lệ');
  const coupleIds = (await all(env, "SELECT player_id FROM session_players WHERE session_id = ? AND couple = 1 AND status != 'pending'", sid)).map((r) => r.player_id);
  const winnerIds = withCouple([...new Set(body.winnerIds.map((x) => intId(x, 'Người thắng')))], coupleIds);
  // Solo and "Không rõ" win individually (or as the couple, which always wins together).
  const coupleWin = winnerIds.length === 2 && coupleIds.length === 2 && coupleIds.every((id) => winnerIds.includes(id));
  if ((winnerFaction === 'solo' || winnerFaction === 'unknown') && winnerIds.length !== 1 && !coupleWin) fail(400, 'Phe này thắng cá nhân: chọn đúng 1 người thắng (hoặc cả couple)');
  const mvpId = intId(body.mvpId, 'Xuất sắc nhất');
  // Bonus and Thẩm Phán: any number of players (both optional); MVP stays mandatory.
  const ids = (v, what) => {
    if (v != null && !Array.isArray(v)) fail(400, `Danh sách ${what} không hợp lệ`);
    return [...new Set((v || []).map((x) => intId(x, what)))];
  };
  const bonusIds = ids(body.bonusIds, 'Điểm thưởng'), judgeIds = ids(body.judgeIds, 'Thẩm Phán');
  const members = new Set((await all(env, "SELECT player_id FROM session_players WHERE session_id = ? AND status != 'pending'", sid)).map((r) => r.player_id));
  for (const pid of [...winnerIds, mvpId, ...bonusIds, ...judgeIds]) if (!members.has(pid)) fail(400, 'Người được chọn không thuộc game');
  return { winnerFaction, winnerIds, mvpId, bonusIds, judgeIds };
}

const resultStmts = (env, sid, r) => [
  q(env, 'UPDATE sessions SET winner_faction = ?, mvp_player_id = ?, bonus_player_id = NULL WHERE id = ?', r.winnerFaction, r.mvpId, sid),
  q(env, `UPDATE session_players SET bonus = player_id IN (SELECT value FROM json_each(?)), judge = player_id IN (SELECT value FROM json_each(?))
    WHERE session_id = ?`, JSON.stringify(r.bonusIds), JSON.stringify(r.judgeIds), sid),
  q(env, 'DELETE FROM session_winners WHERE session_id = ?', sid),
  ...r.winnerIds.map((pid) => q(env, 'INSERT INTO session_winners (session_id, player_id) VALUES (?, ?)', sid, pid)),
];

async function dashboard(env, s) {
  const [roles, members, asg, reqs] = await Promise.all([
    sessionRoles(env, s.id),
    all(env, `SELECT sp.status AS m_status, sp.life, sp.couple, sp.pin IS NOT NULL AS pin_set, sp.pin_fails, p.* FROM session_players sp JOIN players p ON p.id = sp.player_id
      WHERE sp.session_id = ? ORDER BY sp.joined_at, p.id`, s.id),
    all(env, `SELECT id, player_id, role_id, role_name, role_faction, role_image, source, created_at FROM assignments
      WHERE session_id = ? AND active = 1`, s.id),
    all(env, `SELECT rq.id, rq.player_id, rq.role_id, r.name AS role_name, rq.status, rq.created_at FROM role_requests rq
      JOIN roles r ON r.id = rq.role_id WHERE rq.session_id = ? AND rq.status = 'pending' ORDER BY rq.id`, s.id),
  ]);
  const byPlayer = new Map(members.map((m) => [m.id, m]));
  const asgOf = new Map(asg.map((a) => [a.player_id, a]));
  const reqOf = new Map(reqs.map((r) => [r.player_id, r]));
  const approved = members.filter((m) => m.m_status === 'approved');
  const byFaction = { villager: 0, wolf: 0, neutral: 0, solo: 0, unknown: 0 };
  for (const a of asg) byFaction[a.role_faction] = (byFaction[a.role_faction] || 0) + 1;
  const count = (f) => approved.filter(f).length;
  return {
    session: sessionOut(s),
    roles,
    members: members.map((m) => ({
      player: playerOut(m), status: m.m_status, life: m.life, couple: !!m.couple, pin: !m.pin_set ? 'unset' : m.pin_fails >= 5 ? 'locked' : 'set', assignment: asgOf.get(m.id) || null, request: reqOf.get(m.id) || null,
    })),
    requests: reqs.map((r) => ({
      id: r.id, player: playerOut(byPlayer.get(r.player_id)), role_id: r.role_id, role_name: r.role_name, status: r.status, created_at: r.created_at,
    })),
    stats: {
      total: approved.length,
      assigned: count((m) => asgOf.has(m.id)),
      unassigned: count((m) => !asgOf.has(m.id)),
      alive: count((m) => m.life !== 'dead'), // includes revived
      dead: count((m) => m.life === 'dead'),
      revived: count((m) => m.life === 'revived'),
      roleUsed: roles.reduce((n, r) => n + r.used, 0),
      roleRemaining: roles.reduce((n, r) => n + r.remaining, 0),
      byFaction,
    },
  };
}

const roleFields = (b, partial) => {
  const out = {
    name: text(b.name, 'Tên role', 60, { optional: partial }),
    image_url: text(b.image_url ?? (partial ? undefined : ''), 'Ảnh', 1000, { optional: partial, empty: true }),
    description: text(b.description ?? (partial ? undefined : ''), 'Mô tả', 4000, { optional: partial, empty: true }),
    faction: b.faction === undefined && partial ? undefined : faction(b.faction),
    difficulty: text(b.difficulty ?? (partial ? undefined : ''), 'Độ khó', 40, { optional: partial, empty: true }),
    timing: text(b.timing ?? (partial ? undefined : ''), 'Thời điểm', 40, { optional: partial, empty: true }),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
};

export const routes = [
  // ---------- players ----------
  ['GET', '/api/gm/players', async (c) => {
    const s = (c.url.searchParams.get('q') || '').trim().slice(0, 40);
    const rows = await all(c.env, `SELECT p.*, (SELECT COUNT(*) FROM session_players sp JOIN sessions s ON s.id = sp.session_id
        WHERE sp.player_id = p.id AND s.status = 'ended' AND sp.status != 'pending') AS games
      FROM players p WHERE ?1 = '' OR p.emoji = ?1 OR p.name LIKE ?2 ESCAPE '\\' ORDER BY p.name, p.suffix LIMIT 1000`,
      s, '%' + s.replace(/[\\%_]/g, '\\$&') + '%');
    return rows.map((p) => ({ ...playerOut(p), games: p.games }));
  }],

  ['POST', '/api/gm/players', async (c) => {
    const p = await createPlayer(c.env, c.body.emoji, c.body.name);
    c.bg(syncPlayerChange(c.env, { op: 'add', player: p }));
    c.changed();
    return playerOut(p);
  }],

  ['PATCH', '/api/gm/players/:id', async (c) => {
    const { env, body } = c;
    const old = await playerOr404(env, c.params.id);
    const emoji = text(body.emoji, 'Biểu tượng', 32, { optional: true });
    const name = text(body.name, 'Tên', 40, { optional: true });
    if (body.locked !== undefined && typeof body.locked !== 'boolean') fail(400, 'locked không hợp lệ');
    const stmts = [];
    if (emoji !== undefined && emoji !== old.emoji) {
      stmts.push(q(env, 'UPDATE players SET emoji = ?1, suffix = (SELECT COALESCE(MAX(suffix), 0) + 1 FROM players WHERE emoji = ?1) WHERE id = ?2', emoji, old.id));
    }
    if (name !== undefined) stmts.push(q(env, 'UPDATE players SET name = ? WHERE id = ?', name, old.id));
    if (body.locked !== undefined) stmts.push(q(env, 'UPDATE players SET locked = ? WHERE id = ?', body.locked ? 1 : 0, old.id));
    if (stmts.length) await env.DB.batch(stmts);
    const p = await getPlayer(env, old.id);
    c.bg(syncPlayerChange(env, { op: 'update', player: p, old: { emoji: old.emoji, name: old.name } }));
    c.changed();
    return playerOut(p);
  }],

  ['DELETE', '/api/gm/players/:id', async (c) => {
    const { env } = c;
    const old = await playerOr404(env, c.params.id);
    // Give back stock held in the running session before CASCADE removes the assignment rows.
    await env.DB.batch([
      q(env, `UPDATE session_roles SET used = used - 1 WHERE used > 0 AND EXISTS (SELECT 1 FROM assignments a
        JOIN sessions s ON s.id = a.session_id WHERE a.player_id = ? AND a.active = 1 AND s.status != 'ended'
        AND a.session_id = session_roles.session_id AND a.role_id = session_roles.role_id)`, old.id),
      q(env, 'DELETE FROM session_winners WHERE player_id = ?', old.id),
      q(env, 'DELETE FROM players WHERE id = ?', old.id),
    ]);
    c.bg(syncPlayerChange(env, { op: 'delete', player: old }));
    c.changed();
    return { ok: true };
  }],

  ['GET', '/api/gm/players/:id/history', (c) => history(c.env, intId(c.params.id))],

  ['POST', '/api/gm/players/import', async (c) => {
    const r = await importPlayers(c.env);
    c.changed();
    return r;
  }],

  // ---------- roles ----------
  ['GET', '/api/gm/roles', async (c) => (await all(c.env, 'SELECT * FROM roles WHERE deleted = 0 ORDER BY faction, name')).map(roleOut)],

  ['POST', '/api/gm/roles', async (c) => {
    const f = roleFields(c.body, false);
    const r = await q(c.env, `INSERT INTO roles (name, image_url, description, faction, difficulty, timing, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`, f.name, f.image_url, f.description, f.faction, f.difficulty, f.timing, now()).first();
    return roleOut(r);
  }],

  // Leaderboard from the Sheet's Profile tab (GM only; private columns are never returned).
  ['GET', '/api/gm/dashboard', async (c) => {
    let board;
    try { board = await cachedBoard(c.env, c.bg); } catch (e) { fail(502, `Không đọc được tab Profile: ${String(e?.message || e).slice(0, 200)}`); }
    return withMostRoles(board, await cachedRoleTops(c.env, c.bg).catch(() => null));
  }],

  // "How to play" tab: same D1 cache as /api/howto; PUT/POST still write straight to the Sheet.
  ['GET', '/api/gm/howto', async (c) => {
    try { return await cachedHowTo(c.env, c.bg); } catch (e) { fail(502, `Không đọc được tab How to play: ${String(e?.message || e).slice(0, 200)}`); }
  }],

  // Edit one row (PUT) or add a row below `row` (POST) of "How to play"; written to the Sheet, see writeHowTo.
  ...['PUT', 'POST'].map((method) => [method, '/api/gm/howto', async (c) => {
    const { row, old, next } = c.body || {};
    const cells = (x) => Array.isArray(x) && x.length === 3 && x.every((v) => typeof v === 'string' && v.length <= 2000);
    if (!Number.isInteger(row) || row < (method === 'POST' ? 0 : 1) || row > 300 || !cells(next) || (row > 0 && !cells(old))) fail(400, 'Dữ liệu không hợp lệ');
    if (method === 'POST' && !next.some((v) => v.trim())) fail(400, 'Nội dung trống');
    let data;
    try { data = await writeHowTo(c.env, { row, old, next, insert: method === 'POST' }); }
    catch (e) { fail(502, `Không ghi được vào Sheet: ${String(e?.message || e).slice(0, 200)}`); }
    if (!data) fail(409, 'Tab How to play trên Sheet vừa bị sửa. Đã tải lại, hãy thử lại.');
    return data;
  }]),

  // Main GM sets the assistant GM's password (not in ASSIST_ROUTES, so the assistant can't). Logs every assistant out.
  ['PUT', '/api/gm/assist-password', async (c) => {
    const pw = c.body.password;
    if (typeof pw !== 'string' || pw.length < 6 || pw.length > 100) fail(400, 'Mật khẩu cần từ 6 đến 100 ký tự');
    await c.env.DB.prepare(`INSERT INTO settings (key, value, updated_at) VALUES ('assist_password', ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(await hashPassword(pw), now()).run();
    return { ok: true };
  }],

  ['POST', '/api/gm/roles/import', async (c) => {
    const r = await importRoles(c.env);
    c.changed();
    return r;
  }],

  ['POST', '/api/gm/roles/push-sheet', async (c) => {
    const extra = Array.isArray(c.body?.roles) ? c.body.roles : [];
    if (extra.length > 200) fail(400, 'Quá nhiều role (tối đa 200)');
    try {
      const r = await pushHandbookToSheet(c.env, extra);
      c.changed();
      return r;
    } catch (e) {
      console.error('pushHandbookToSheet', e);
      return { total: 0, updated: 0, appended: 0, error: String(e?.message || e) };
    }
  }],

  ['PATCH', '/api/gm/roles/:id', async (c) => {
    const r = await roleOr404(c.env, c.params.id);
    const f = roleFields(c.body, true);
    const keys = Object.keys(f);
    if (keys.length) await q(c.env, `UPDATE roles SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(f), r.id).run();
    c.changed();
    return roleOut(await getRole(c.env, r.id));
  }],

  ['DELETE', '/api/gm/roles/:id', async (c) => {
    const r = await roleOr404(c.env, c.params.id);
    const soi = await soiConRole(c.env);
    if (soi?.id === r.id) fail(400, 'Không thể xóa Sói Con (cần cho Hóa Sói)');
    await q(c.env, 'UPDATE roles SET deleted = 1 WHERE id = ?', r.id).run();
    c.changed();
    return { ok: true };
  }],

  // ---------- presets ----------
  ['GET', '/api/gm/presets', async (c) =>
    (await all(c.env, 'SELECT * FROM role_presets ORDER BY id DESC')).map((p) => ({ id: p.id, name: p.name, roles: JSON.parse(p.roles_json), created_at: p.created_at }))],

  ['POST', '/api/gm/presets', async (c) => {
    const name = text(c.body.name, 'Tên cấu hình', 60);
    const roles = await roleList(c.env, c.body.roles);
    const p = await q(c.env, 'INSERT INTO role_presets (name, roles_json, created_at) VALUES (?, ?, ?) RETURNING *', name, JSON.stringify(roles), now()).first();
    return { id: p.id, name: p.name, roles, created_at: p.created_at };
  }],

  ['DELETE', '/api/gm/presets/:id', async (c) => {
    await q(c.env, 'DELETE FROM role_presets WHERE id = ?', intId(c.params.id)).run();
    return { ok: true };
  }],

  // ---------- sessions ----------
  ['GET', '/api/gm/sessions', async (c) => {
    const sp = c.url.searchParams;
    const time = (v) => (/^\d+$/.test(v) ? Number(v) : Date.parse(v));
    const where = [];
    const args = [];
    if (sp.get('from')) { where.push('COALESCE(s.started_at, s.created_at) >= ?'); args.push(time(sp.get('from')) || 0); }
    if (sp.get('to')) { where.push('COALESCE(s.started_at, s.created_at) <= ?'); args.push(time(sp.get('to')) || 0); }
    if (sp.get('playerId')) { where.push('EXISTS (SELECT 1 FROM session_players x WHERE x.session_id = s.id AND x.player_id = ?)'); args.push(intId(sp.get('playerId'))); }
    if (sp.get('roleId')) { where.push('EXISTS (SELECT 1 FROM assignments x WHERE x.session_id = s.id AND x.role_id = ?)'); args.push(intId(sp.get('roleId'))); }
    const rows = await all(c.env, `SELECT s.*,
        (SELECT COUNT(*) FROM session_players x WHERE x.session_id = s.id AND x.status != 'pending') AS player_count,
        j.status AS sync_status, j.error AS sync_error, j.attempts AS sync_attempts
      FROM sessions s LEFT JOIN sync_jobs j ON j.key = 'session:' || s.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.id DESC LIMIT 500`, ...args);
    return rows.map((s) => ({
      ...sessionOut(s), player_count: s.player_count,
      sync: s.sync_status ? { status: s.sync_status, error: s.sync_error, attempts: s.sync_attempts } : null,
    }));
  }],

  ['POST', '/api/gm/sessions', async (c) => {
    const { env } = c;
    // Blank name → server default (date from the server clock + game number of the day).
    const name = String(c.body.name ?? '').trim() ? text(c.body.name, 'Tên game', 80) : await nextSessionName(env);
    const roles = await roleList(env, c.body.roles);
    // Atomic "only one non-ended session" guard.
    const s = await q(env, `INSERT INTO sessions (name, created_at) SELECT ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM sessions WHERE status != 'ended') RETURNING *`, name, now()).first();
    if (!s) fail(409, 'Đang có game chưa kết thúc');
    if (roles.length) {
      await env.DB.batch(roles.map((r) => q(env, 'INSERT INTO session_roles (session_id, role_id, quantity) VALUES (?, ?, ?)', s.id, r.roleId, r.quantity)));
    }
    c.changed();
    return sessionOut(s);
  }],

  ['GET', '/api/gm/sessions/next-name', async (c) => ({ name: await nextSessionName(c.env) })],

  ['GET', '/api/gm/sessions/last-config', async (c) => {
    const last = await one(c.env, 'SELECT id FROM sessions ORDER BY id DESC LIMIT 1');
    if (!last) return [];
    return all(c.env, 'SELECT role_id AS roleId, quantity FROM session_roles WHERE session_id = ? ORDER BY role_id', last.id);
  }],

  ['GET', '/api/gm/sessions/current', async (c) => {
    const s = await currentSession(c.env);
    return s ? dashboard(c.env, s) : null;
  }],

  ['GET', '/api/gm/sessions/:id', async (c) => {
    const { env } = c;
    const s = await sessionById(env, c.params.id);
    const [members, asg, winners, events, sync] = await Promise.all([
      all(env, `SELECT sp.status AS m_status, sp.life, sp.couple, sp.bonus, sp.judge, p.* FROM session_players sp JOIN players p ON p.id = sp.player_id
        WHERE sp.session_id = ? ORDER BY sp.joined_at, p.id`, s.id),
      all(env, 'SELECT * FROM assignments WHERE session_id = ? ORDER BY id', s.id),
      all(env, 'SELECT p.* FROM session_winners w JOIN players p ON p.id = w.player_id WHERE w.session_id = ?', s.id),
      all(env, 'SELECT * FROM session_events WHERE session_id = ? ORDER BY id', s.id),
      syncInfo(env, s.id),
    ]);
    const find = (id) => playerOut(members.find((m) => m.id === id)) || null;
    return {
      session: sessionOut(s),
      roles: await sessionRoles(env, s.id),
      members: members.map((m) => ({
        player: playerOut(m), status: m.m_status, life: m.life, couple: !!m.couple, pin: !m.pin_set ? 'unset' : m.pin_fails >= 5 ? 'locked' : 'set', assignments: asg.filter((a) => a.player_id === m.id),
      })),
      winners: winners.map(playerOut),
      mvp: find(s.mvp_player_id),
      bonus: members.filter((m) => m.bonus).map(playerOut),
      judges: members.filter((m) => m.judge).map(playerOut),
      events: events.map(({ data_json, ...e }) => ({ ...e, data: JSON.parse(data_json) })),
      sync,
    };
  }],

  ['PUT', '/api/gm/sessions/:id/roles', async (c) => {
    const { env } = c;
    const s = await sessionById(env, c.params.id);
    if (s.status === 'ended') fail(409, 'Game đã kết thúc');
    const roles = await roleList(env, c.body.roles, s.id);
    const existing = await all(env, 'SELECT role_id, used FROM session_roles WHERE session_id = ?', s.id);
    const want = new Map(roles.map((r) => [r.roleId, r.quantity]));
    for (const e of existing) {
      if (e.used > (want.get(e.role_id) ?? 0)) fail(400, 'Số lượng không được nhỏ hơn số role đã phân');
    }
    const stmts = existing.filter((e) => !want.has(e.role_id))
      .map((e) => q(env, 'DELETE FROM session_roles WHERE session_id = ? AND role_id = ? AND used = 0', s.id, e.role_id));
    for (const r of roles) {
      stmts.push(q(env, `INSERT INTO session_roles (session_id, role_id, quantity) VALUES (?, ?, ?)
        ON CONFLICT (session_id, role_id) DO UPDATE SET quantity = excluded.quantity`, s.id, r.roleId, r.quantity));
    }
    // CHECK (used <= quantity) rejects the batch if a role was drawn meanwhile.
    try { if (stmts.length) await env.DB.batch(stmts); } catch { fail(409, 'Role vừa được phân, hãy tải lại và thử lại'); }
    c.changed();
    return sessionRoles(env, s.id);
  }],

  ['POST', '/api/gm/sessions/:id/open', (c) => transition(c, "status = 'open', opened_at = ?", "status = 'draft'", null, [now()])],
  ['POST', '/api/gm/sessions/:id/start', (c) => transition(c, "status = 'playing', started_at = ?", "status = 'open'", null, [now()])],
  ['POST', '/api/gm/sessions/:id/pause', (c) => transition(c, 'paused = 1', "status IN ('open', 'playing') AND paused = 0", 'pause')],
  ['POST', '/api/gm/sessions/:id/resume', (c) => transition(c, 'paused = 0', "status IN ('open', 'playing') AND paused = 1", 'resume')],

  ['POST', '/api/gm/sessions/:id/end', async (c) => {
    const { env, body } = c;
    const s = await liveSession(env, c.params.id);
    const r = await validResult(env, s.id, body);
    const t = now();
    await env.DB.batch([
      q(env, "UPDATE sessions SET status = 'ended', paused = 0, ended_at = ? WHERE id = ?", t, s.id),
      ...resultStmts(env, s.id, r),
      q(env, "UPDATE role_requests SET status = 'cancelled', decided_at = ? WHERE session_id = ? AND status = 'pending'", t, s.id),
      eventStmt(env, s.id, 'end', null, r),
    ]);
    c.bg(syncSession(env, s.id));
    c.changed();
    return sessionOut(await sessionById(env, s.id));
  }],

  // Fix a finished game's result (wrong winner / MVP / bonus); the Sheet rows are rewritten in place.
  ['PUT', '/api/gm/sessions/:id/result', async (c) => {
    const { env, body } = c;
    const s = await sessionById(env, c.params.id);
    if (s.status !== 'ended') fail(409, 'Chỉ sửa kết quả được khi game đã kết thúc');
    const r = await validResult(env, s.id, body);
    await env.DB.batch([...resultStmts(env, s.id, r), eventStmt(env, s.id, 'result_edit', null, r)]);
    c.bg(syncSession(env, s.id));
    c.changed();
    return sessionOut(await sessionById(env, s.id));
  }],

  ['POST', '/api/gm/sessions/:id/sync', async (c) => {
    const s = await sessionById(c.env, c.params.id);
    if (s.status !== 'ended') fail(409, 'Chỉ đồng bộ game đã kết thúc');
    try { await syncSession(c.env, s.id); } catch (e) { console.error('manual sync', e); }
    return { sync: await syncInfo(c.env, s.id) };
  }],

  // Any status. Child rows (members, assignments, events, winners…) go via ON DELETE CASCADE.
  ['DELETE', '/api/gm/sessions/:id', async (c) => {
    const { env } = c;
    // Idempotent: a stale list (game already deleted elsewhere) should just refresh, not error.
    const s = await one(env, 'SELECT * FROM sessions WHERE id = ?', intId(c.params.id));
    if (!s) return { ok: true };
    await env.DB.batch([
      q(env, 'DELETE FROM sync_jobs WHERE key = ?', `session:${s.id}`),
      q(env, 'DELETE FROM sessions WHERE id = ?', s.id),
    ]);
    if (s.status === 'ended') c.bg(unsyncSession(env, s.id, sessionTime(s))); // only ended games were written to the Sheet
    c.changed();
    return { ok: true };
  }],

  // ---------- members ----------
  ['POST', '/api/gm/sessions/:id/members/approve-all', async (c) => {
    const s = await liveSession(c.env, c.params.id);
    const r = await q(c.env, "UPDATE session_players SET status = 'approved' WHERE session_id = ? AND status = 'pending'", s.id).run();
    c.changed();
    return { approved: r.meta.changes };
  }],

  ['POST', '/api/gm/sessions/:id/members/:playerId/approve', async (c) => {
    const s = await liveSession(c.env, c.params.id);
    const r = await q(c.env, "UPDATE session_players SET status = 'approved' WHERE session_id = ? AND player_id = ? AND status = 'pending'",
      s.id, intId(c.params.playerId)).run();
    if (!r.meta.changes) fail(404, 'Không có yêu cầu tham gia đang chờ');
    c.changed();
    return { ok: true };
  }],

  ['DELETE', '/api/gm/sessions/:id/members/:playerId', async (c) => {
    const { env } = c;
    const s = await sessionById(env, c.params.id);
    if (s.status === 'ended') fail(409, 'Game đã kết thúc');
    const pid = intId(c.params.playerId);
    await member(env, s.id, pid);
    if (await activeAssignment(env, s.id, pid)) fail(409, 'Người chơi đã có role, hãy dùng Thay thế');
    await env.DB.batch([
      cancelPendingStmt(env, s.id, pid),
      q(env, 'DELETE FROM session_players WHERE session_id = ? AND player_id = ?', s.id, pid),
    ]);
    c.changed();
    return { ok: true };
  }],

  ['POST', '/api/gm/sessions/:id/assign', async (c) => {
    const { env, body } = c;
    const s = await liveSession(env, c.params.id);
    const p = await playerOr404(env, body.playerId);
    const role = await roleOr404(env, body.roleId);
    if (body.increase !== undefined && typeof body.increase !== 'boolean') fail(400, 'increase không hợp lệ');
    const prior = await one(env, 'SELECT status FROM session_players WHERE session_id = ? AND player_id = ?', s.id, p.id);
    const old = await activeAssignment(env, s.id, p.id);
    const type = old ? 'role_change' : prior?.status === 'approved' && s.status === 'open' ? 'assign' : 'late_add';
    const data = old ? { from: old.role_name, to: role.name } : { role: role.name, source: 'gm' };
    await gmGive(env, s.id, p.id, role, {
      increase: !!body.increase,
      stmts: [
        q(env, `INSERT INTO session_players (session_id, player_id, status, joined_at) VALUES (?, ?, 'approved', ?)
          ON CONFLICT (session_id, player_id) DO UPDATE SET status = 'approved'`, s.id, p.id, now()),
        eventStmt(env, s.id, type, p.id, data),
      ],
    });
    c.emit([`player:${p.id}`], { type: 'assigned', source: 'gm' });
    c.changed();
    return { assignment: await activeAssignment(env, s.id, p.id) };
  }],

  ['POST', '/api/gm/sessions/:id/members/:playerId/life', async (c) => {
    const { env } = c;
    const s = await liveSession(env, c.params.id);
    const pid = intId(c.params.playerId);
    const life = c.body.life;
    if (!['alive', 'dead', 'revived'].includes(life)) fail(400, 'Trạng thái không hợp lệ');
    const m = await member(env, s.id, pid);
    if (m.status !== 'approved') fail(409, 'Người chơi chưa được duyệt');
    // Couple: when one dies, the other (if still alive / revived) dies with them.
    const partner = life === 'dead' && m.couple && m.life !== 'dead'
      ? await one(env, "SELECT player_id, life FROM session_players WHERE session_id = ? AND couple = 1 AND player_id != ? AND status = 'approved' AND life != 'dead'", s.id, pid)
      : null;
    await env.DB.batch([
      q(env, 'UPDATE session_players SET life = ? WHERE session_id = ? AND player_id = ?', life, s.id, pid),
      eventStmt(env, s.id, life === 'dead' ? 'death' : 'revive', pid, { from: m.life, to: life }),
      ...(partner ? [
        q(env, "UPDATE session_players SET life = 'dead' WHERE session_id = ? AND player_id = ?", s.id, partner.player_id),
        eventStmt(env, s.id, 'death', partner.player_id, { from: partner.life, to: 'dead', couple: pid }),
      ] : []),
    ]);
    c.changed();
    return { ok: true, life, partnerDied: partner?.player_id ?? null };
  }],

  // Undo a "Chết" pressed by mistake: the player goes back to the life they had before their last death, and so does the
  // couple partner who died with them in that same action. Logged as undo_death, so it never counts as Hồi sinh on the Sheet.
  ['POST', '/api/gm/sessions/:id/members/:playerId/undo-death', async (c) => {
    const { env } = c;
    const s = await liveSession(env, c.params.id);
    const pid = intId(c.params.playerId);
    const m = await member(env, s.id, pid);
    if (m.life !== 'dead') fail(409, 'Người chơi không ở trạng thái chết');
    const death = await one(env, "SELECT id, data_json FROM session_events WHERE session_id = ? AND player_id = ? AND type = 'death' ORDER BY id DESC LIMIT 1", s.id, pid);
    if (!death) fail(409, 'Không tìm thấy lần chết để hoàn tác');
    const back = (ev) => (JSON.parse(ev.data_json || '{}').from === 'revived' ? 'revived' : 'alive');
    const partner = await one(env, `SELECT e.player_id, e.data_json FROM session_events e JOIN session_players sp ON sp.session_id = e.session_id AND sp.player_id = e.player_id
      WHERE e.session_id = ? AND e.type = 'death' AND e.id > ? AND json_extract(e.data_json, '$.couple') = ? AND sp.life = 'dead' ORDER BY e.id LIMIT 1`, s.id, death.id, pid);
    await env.DB.batch([
      q(env, 'UPDATE session_players SET life = ? WHERE session_id = ? AND player_id = ?', back(death), s.id, pid),
      eventStmt(env, s.id, 'undo_death', pid, { to: back(death) }),
      ...(partner ? [
        q(env, 'UPDATE session_players SET life = ? WHERE session_id = ? AND player_id = ?', back(partner), s.id, partner.player_id),
        eventStmt(env, s.id, 'undo_death', partner.player_id, { to: back(partner), couple: pid }),
      ] : []),
    ]);
    c.changed();
    return { ok: true, life: back(death), partnerRestored: partner?.player_id ?? null };
  }],

  // The game's one couple: {playerIds:[a,b]} sets it (replacing any previous couple), {playerIds:[]} clears it.
  ['PUT', '/api/gm/sessions/:id/couple', async (c) => {
    const { env, body } = c;
    const s = await liveSession(env, c.params.id);
    if (!Array.isArray(body.playerIds)) fail(400, 'Danh sách couple không hợp lệ');
    const ids = [...new Set(body.playerIds.map((x) => intId(x, 'Người chơi')))];
    if (ids.length !== 0 && ids.length !== 2) fail(400, 'Couple phải gồm đúng 2 người khác nhau');
    for (const pid of ids) if ((await member(env, s.id, pid)).status !== 'approved') fail(409, 'Người chơi chưa được duyệt');
    await env.DB.batch([
      q(env, 'UPDATE session_players SET couple = 0 WHERE session_id = ? AND couple = 1', s.id),
      ...ids.map((pid) => q(env, 'UPDATE session_players SET couple = 1 WHERE session_id = ? AND player_id = ?', s.id, pid)),
      eventStmt(env, s.id, 'couple', null, { playerIds: ids }),
    ]);
    c.changed();
    return { ok: true, playerIds: ids };
  }],

  // Take the role back into the random pool; the player is blank again and may draw (within MAX_RANDOM).
  ['POST', '/api/gm/sessions/:id/members/:playerId/remove-role', async (c) => {
    const { env } = c;
    const s = await liveSession(env, c.params.id);
    const pid = intId(c.params.playerId);
    const a = await activeAssignment(env, s.id, pid);
    if (!a) fail(404, 'Người chơi chưa có role');
    await env.DB.batch([
      q(env, "UPDATE assignments SET active = 0, ended_reason = 'changed' WHERE id = ? AND active = 1", a.id),
      releaseStmt(env, s.id, a.role_id),
      eventStmt(env, s.id, 'role_removed', pid, { role: a.role_name }),
    ]);
    c.changed();
    return { ok: true };
  }],

  // Player forgot their code or locked it with wrong tries: they pick a new one on next open.
  ['POST', '/api/gm/sessions/:id/members/:playerId/reset-pin', async (c) => {
    const s = await liveSession(c.env, c.params.id);
    const m = await member(c.env, s.id, intId(c.params.playerId));
    await q(c.env, 'UPDATE session_players SET pin = NULL, pin_fails = 0 WHERE session_id = ? AND player_id = ?', s.id, m.player_id).run();
    c.changed();
    return { ok: true };
  }],

  ['POST', '/api/gm/sessions/:id/members/:playerId/transform', async (c) => {
    const { env } = c;
    const s = await liveSession(env, c.params.id);
    const pid = intId(c.params.playerId);
    const old = await activeAssignment(env, s.id, pid);
    if (!old) fail(400, 'Người chơi chưa có role');
    const tf = TRANSFORMS[c.body?.to ?? 'soi-con'];
    if (!tf) fail(400, 'Kiểu Hóa Sói không hợp lệ');
    const soi = await roleByKey(env, tf.target);
    if (!soi) fail(409, `Không tìm thấy role ${tf.label} trong danh mục`);
    if (old.role_id === soi.id) fail(400, `Người chơi đã là ${tf.label}`);
    await gmGive(env, s.id, pid, soi, {
      source: 'transform', increase: true, reason: 'transformed',
      stmts: [eventStmt(env, s.id, 'transform', pid, { from: old.role_name, to: soi.name })],
    });
    c.emit([`player:${pid}`], { type: 'assigned', source: 'transform' });
    c.changed();
    return { assignment: await activeAssignment(env, s.id, pid) };
  }],

  ['POST', '/api/gm/sessions/:id/members/:playerId/replace', async (c) => {
    const { env, body } = c;
    const s = await liveSession(env, c.params.id);
    const pid = intId(c.params.playerId);
    const m = await member(env, s.id, pid);
    const old = await activeAssignment(env, s.id, pid);
    if (!old) fail(400, 'Người chơi chưa có role');
    let np;
    if (body.newPlayerId !== undefined) {
      np = await playerOr404(env, body.newPlayerId);
      if (np.locked) fail(400, 'Người thay thế đang bị khóa');
    } else {
      np = await createPlayer(env, body.emoji, body.name);
      c.bg(syncPlayerChange(env, { op: 'add', player: np }));
    }
    if (np.id === pid) fail(400, 'Người thay thế trùng người cũ');
    if (await activeAssignment(env, s.id, np.id)) fail(409, 'Người thay thế đã có role trong game');
    try {
      // Role moves to the new player: no stock change.
      await env.DB.batch([
        q(env, "UPDATE assignments SET active = 0, ended_reason = 'replaced' WHERE id = ?", old.id),
        // The couple flag moves to the new player along with the role.
        q(env, "UPDATE session_players SET status = 'left', couple = 0 WHERE session_id = ? AND player_id = ?", s.id, pid),
        q(env, `INSERT INTO session_players (session_id, player_id, status, life, couple, joined_at) VALUES (?, ?, 'approved', ?, ?, ?)
          ON CONFLICT (session_id, player_id) DO UPDATE SET status = 'approved', life = excluded.life, couple = excluded.couple`, s.id, np.id, m.life, m.couple, now()),
        q(env, `INSERT INTO assignments (session_id, player_id, role_id, role_name, role_faction, role_image, source, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'replace', ?)`, s.id, np.id, old.role_id, old.role_name, old.role_faction, old.role_image, now()),
        cancelPendingStmt(env, s.id, pid),
        cancelPendingStmt(env, s.id, np.id),
        eventStmt(env, s.id, 'replace', np.id, { from: pid, to: np.id, role: old.role_name }),
      ]);
    } catch (e) {
      console.error('replace', e);
      fail(409, 'Không thể thay thế, hãy tải lại và thử lại');
    }
    c.emit([`player:${np.id}`, `player:${pid}`], { type: 'assigned', source: 'replace' });
    c.changed();
    return { player: playerOut(np), assignment: await activeAssignment(env, s.id, np.id) };
  }],

  // ---------- requests ----------
  ['POST', '/api/gm/requests/:id/approve', async (c) => {
    const { env } = c;
    const r = await one(env, 'SELECT * FROM role_requests WHERE id = ?', intId(c.params.id));
    if (!r) fail(404, 'Không tìm thấy yêu cầu');
    if (r.status !== 'pending') fail(409, 'Yêu cầu không còn chờ duyệt');
    const s = await liveSession(env, r.session_id);
    if (await activeAssignment(env, s.id, r.player_id)) fail(409, 'Người chơi đã có role');
    const role = await roleOr404(env, r.role_id);
    if (!(await takeStock(env, s.id, role.id))) fail(409, `Role ${role.name} đã hết`, { code: 'OUT_OF_STOCK' });
    await commitAssignment(env, s.id, r.player_id, role, 'request', [
      q(env, "UPDATE role_requests SET status = 'approved', decided_at = ? WHERE id = ?", now(), r.id),
      eventStmt(env, s.id, 'request_approved', r.player_id, { role: role.name }),
    ]);
    c.emit([`player:${r.player_id}`], { type: 'assigned', source: 'request' });
    c.changed();
    return { assignment: await activeAssignment(env, s.id, r.player_id) };
  }],

  ['POST', '/api/gm/requests/:id/reject', async (c) => {
    const res = await q(c.env, "UPDATE role_requests SET status = 'rejected', decided_at = ? WHERE id = ? AND status = 'pending'",
      now(), intId(c.params.id)).run();
    if (!res.meta.changes) fail(409, 'Yêu cầu không còn chờ duyệt');
    c.changed();
    return { ok: true };
  }],

  // ---------- export ----------
  ['GET', '/api/gm/export', (c) => {
    const type = c.url.searchParams.get('type');
    if (!['players', 'sessions', 'assignments'].includes(type)) fail(400, 'Loại xuất không hợp lệ');
    return exportCsv(c.env, type);
  }],
];

// Assistant GM (quản trò phụ): exactly the routes the GM page's Game tab calls. Everything else under /api/gm/
// (players, role catalog, history: delete game / fix result, board, hall, how-to) stays main-GM only.
export const ASSIST_ROUTES = [
  ['GET', '/api/gm/roles'],
  ['GET', '/api/gm/players'], ['POST', '/api/gm/players'], // add a player mid-game
  ['GET', '/api/gm/presets'], ['POST', '/api/gm/presets'], ['DELETE', '/api/gm/presets/:id'],
  ['GET', '/api/gm/sessions'], ['POST', '/api/gm/sessions'],
  ['GET', '/api/gm/sessions/next-name'], ['GET', '/api/gm/sessions/last-config'], ['GET', '/api/gm/sessions/current'],
  ['GET', '/api/gm/sessions/:id'], ['PUT', '/api/gm/sessions/:id/roles'],
  ...['open', 'start', 'pause', 'resume', 'end', 'sync', 'assign', 'members/approve-all'].map((a) => ['POST', `/api/gm/sessions/:id/${a}`]),
  ['PUT', '/api/gm/sessions/:id/couple'],
  ['POST', '/api/gm/sessions/:id/members/:playerId/approve'], ['DELETE', '/api/gm/sessions/:id/members/:playerId'],
  ...['life', 'undo-death', 'remove-role', 'reset-pin', 'transform', 'replace'].map((a) => ['POST', `/api/gm/sessions/:id/members/:playerId/${a}`]),
  ['POST', '/api/gm/requests/:id/approve'], ['POST', '/api/gm/requests/:id/reject'],
].map(([m, p]) => [m, new RegExp('^' + p.replace(/:\w+/g, '\\d+') + '$')]);
export const assistAllowed = (method, path) => ASSIST_ROUTES.some(([m, re]) => m === method && re.test(path));

// Manual CSV backup export (UTF-8 BOM so Excel shows Vietnamese).

const vnTime = (ms) => (ms ? new Date(ms + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' ') : '');

// RFC 4180 quoting; a leading =+-@ in text gets a ' so Excel doesn't run it as a formula.
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

// Stored enum values → Vietnamese for the exported file (unknown values pass through).
const VI = {
  draft: 'Nháp', open: 'Đang mở', playing: 'Đang chơi', ended: 'Đã kết thúc',
  villager: 'Phe Dân Làng', wolf: 'Phe Sói', neutral: 'Phe Đặc biệt', solo: 'Phe Solo', unknown: 'Phe Không rõ',
  random: 'Ngẫu nhiên', request: 'Xin role', gm: 'Quản trò phân', transform: 'Hóa Sói', replace: 'Thay thế',
  replaced: 'Bị thay thế', changed: 'Đổi role', transformed: 'Hóa Sói',
};
const vi = (v) => VI[v] ?? v;
const yesNo = (v) => (v ? 'Có' : 'Không');

export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const EXPORTS = {
  players: {
    header: ['Mã', 'Biểu tượng', 'Hậu tố', 'Tên', 'Khóa', 'Ngày tạo'],
    sql: 'SELECT id, emoji, suffix, name, locked, created_at FROM players ORDER BY id',
    row: (r) => [r.id, r.emoji, r.suffix, r.name, yesNo(r.locked), vnTime(r.created_at)],
  },
  sessions: {
    header: ['Mã', 'Tên game', 'Trạng thái', 'Phe thắng', 'Xuất sắc nhất', 'Điểm thưởng', 'Tạo lúc', 'Bắt đầu', 'Kết thúc', 'Số người chơi'],
    sql: `SELECT s.*, m.name AS mvp_name,
      (SELECT group_concat(p.name, ', ') FROM session_players sp JOIN players p ON p.id=sp.player_id WHERE sp.session_id=s.id AND sp.bonus=1) AS bonus_name,
      (SELECT COUNT(*) FROM session_players sp WHERE sp.session_id=s.id AND sp.status!='pending') AS player_count
      FROM sessions s LEFT JOIN players m ON m.id=s.mvp_player_id ORDER BY s.id`,
    row: (r) => [r.id, r.name, vi(r.status), vi(r.winner_faction), r.mvp_name, r.bonus_name,
      vnTime(r.created_at), vnTime(r.started_at), vnTime(r.ended_at), r.player_count],
  },
  assignments: {
    header: ['Mã', 'Mã game', 'Tên game', 'Mã người chơi', 'Biểu tượng', 'Tên', 'Role', 'Phe', 'Nguồn', 'Đang giữ', 'Lý do kết thúc', 'Thời gian'],
    sql: `SELECT a.*, s.name AS session_name, p.emoji, p.name AS player_name FROM assignments a
      JOIN sessions s ON s.id=a.session_id JOIN players p ON p.id=a.player_id ORDER BY a.id`,
    row: (r) => [r.id, r.session_id, r.session_name, r.player_id, r.emoji, r.player_name, r.role_name, vi(r.role_faction),
      vi(r.source), yesNo(r.active), vi(r.ended_reason), vnTime(r.created_at)],
  },
};

export async function exportCsv(env, type) {
  const spec = Object.hasOwn(EXPORTS, type) ? EXPORTS[type] : null;
  if (!spec) {
    return Response.json({ error: 'Loại xuất không hợp lệ (players|sessions|assignments)' }, { status: 400 });
  }
  const { results } = await env.DB.prepare(spec.sql).all();
  const date = vnTime(Date.now()).slice(0, 10);
  return new Response(toCsv([spec.header, ...results.map(spec.row)]), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="ma-soi-${type}-${date}.csv"`,
    },
  });
}

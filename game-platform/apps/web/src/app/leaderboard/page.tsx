'use client';
import { useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fetchGamesCached, GAME_DEFAULTS, type GameInfo } from '@/lib/api';

type Row = Record<string, any>;

export default function LeaderboardPage() {
  const [games, setGames] = useState<GameInfo[]>(GAME_DEFAULTS);
  const [game, setGame] = useState(GAME_DEFAULTS[0]!.code);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => void fetchGamesCached().then(setGames), []);
  useEffect(() => {
    setRows(null);
    setErr('');
    api<Row[] | { items: Row[] }>('/leaderboard?gameCode=' + encodeURIComponent(game), { noAuthRedirect: true })
      .then((d) => setRows(Array.isArray(d) ? d : (d.items ?? [])))
      .catch((e) => { setRows([]); setErr(e instanceof ApiError ? e.message : 'Không tải được bảng xếp hạng'); });
  }, [game]);

  return (
    <Shell>
      <div className="row space-between">
        <h1>Bảng xếp hạng</h1>
        <select aria-label="Chọn trò chơi" value={game} onChange={(e) => setGame(e.target.value)}>
          {games.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
        </select>
      </div>
      {err && <p className="error">{err}</p>}
      {rows === null ? <p className="muted">Đang tải…</p> : rows.length === 0 ? <p className="muted">Chưa có ai trên bảng xếp hạng.</p> : (
        <table className="table">
          <thead><tr><th>#</th><th>Người chơi</th><th>Thắng</th><th>Thua</th><th>Hòa</th><th>Số ván</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.userId ?? r.user_id ?? i}>
                <td>{r.rank ?? i + 1}</td>
                <td>{r.displayName ?? r.display_name ?? '—'}</td>
                <td>{r.wins ?? 0}</td>
                <td>{r.losses ?? 0}</td>
                <td>{r.draws ?? 0}</td>
                <td>{r.played ?? r.matchesPlayed ?? r.matches_played ?? (r.wins ?? 0) + (r.losses ?? 0) + (r.draws ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Shell>
  );
}

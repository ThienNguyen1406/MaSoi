'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fetchGamesCached, fmtRelative, GAME_DEFAULTS, gameName, type GameInfo } from '@/lib/api';
import { useMe } from '@/lib/useMe';

type Row = Record<string, any>;

interface ChallengeItem {
  id: string;
  challengerId: string;
  opponentId: string;
  challengerName: string;
  opponentName: string;
  gameCode: string;
  message?: string | null;
  status: string;
  roomId?: string | null;
  winnerUserId?: string | null;
  createdAt: number;
}

interface H2H {
  opponentId: string;
  opponentName: string;
  wins: number;
  losses: number;
  total: number;
}

export default function LeaderboardPage() {
  return (
    <Shell>
      <LeaderboardInner />
    </Shell>
  );
}

function LeaderboardInner() {
  const me = useMe();
  const router = useRouter();
  const sp = useSearchParams();
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  const [tab, setTab] = useState<'lb' | 'challenges'>(() => (sp.get('tab') === 'challenges' ? 'challenges' : 'lb'));
  const [games, setGames] = useState<GameInfo[]>(GAME_DEFAULTS);
  const [game, setGame] = useState(() => sp.get('game') || 'tienlen');
  const [scope, setScope] = useState<'global' | 'friends'>('global');
  const [period, setPeriod] = useState<'alltime' | 'weekly' | 'monthly'>('alltime');
  const [strategyLabel, setStrategyLabel] = useState('Điểm');
  const [metricKey, setMetricKey] = useState<'rating' | 'points' | 'wins' | 'winRate'>('wins');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');

  const [challenges, setChallenges] = useState<ChallengeItem[] | null>(null);
  const [h2h, setH2h] = useState<H2H[]>([]);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    void fetchGamesCached().then((g) => {
      setGames(g);
      if (!sp.get('game') && g.length && !g.some((x) => x.code === game)) setGame(g[0]!.code);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab !== 'lb') return;
    setRows(null);
    setErr('');
    const qs = new URLSearchParams({ gameCode: game, scope, period });
    api<{ items: Row[]; strategy?: { label: string; metricKey: 'rating' | 'points' | 'wins' | 'winRate' } }>(
      '/leaderboard?' + qs.toString(),
      { noAuthRedirect: true },
    )
      .then((d) => {
        setRows(d.items ?? []);
        if (d.strategy) {
          setStrategyLabel(d.strategy.label);
          setMetricKey(d.strategy.metricKey);
        }
      })
      .catch((e) => {
        setRows([]);
        setErr(e instanceof ApiError ? e.message : 'Không tải được bảng xếp hạng');
      });
  }, [game, scope, period, tab]);

  const loadChallenges = useCallback(async () => {
    if (!member) return;
    try {
      const d = await api<{ items: ChallengeItem[]; headToHead: H2H[] }>('/challenges');
      setChallenges(d.items ?? []);
      setH2h(d.headToHead ?? []);
    } catch {
      setChallenges([]);
    }
  }, [member]);

  useEffect(() => {
    if (tab === 'challenges' && member) void loadChallenges();
  }, [tab, member, loadChallenges]);

  async function acceptChallenge(id: string) {
    setBusyId(id);
    try {
      const res = await api<{ roomId: string }>(`/challenges/${id}/accept`, { method: 'POST' });
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không chấp nhận được thách đấu');
      setBusyId('');
    }
  }

  async function declineChallenge(id: string) {
    setBusyId(id);
    try {
      await api(`/challenges/${id}/decline`, { method: 'POST' });
      await loadChallenges();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không từ chối được');
    } finally {
      setBusyId('');
    }
  }

  async function cancelChallenge(id: string) {
    setBusyId(id);
    try {
      await api(`/challenges/${id}`, { method: 'DELETE' });
      await loadChallenges();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không hủy được');
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <h1>Xếp hạng &amp; Thách đấu</h1>
      <p className="page-lead">Cạnh tranh thứ hạng ELO / điểm mùa theo từng trò chơi hoặc gửi lời thách đấu trực tiếp 1v1.</p>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'lb'} className={'tab' + (tab === 'lb' ? ' active' : '')} onClick={() => setTab('lb')}>
          🏆 Bảng xếp hạng
        </button>
        <button type="button" role="tab" aria-selected={tab === 'challenges'} className={'tab' + (tab === 'challenges' ? ' active' : '')} onClick={() => setTab('challenges')}>
          ⚔️ Thách đấu &amp; Đối đầu
        </button>
      </div>

      {tab === 'lb' && (
        <>
          <div className="games-toolbar">
            <select aria-label="Chọn trò chơi" value={game} onChange={(e) => setGame(e.target.value)}>
              {games.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
            </select>
            <div className="segmented" role="group" aria-label="Phạm vi">
              <button type="button" className={scope === 'global' ? 'active' : ''} onClick={() => setScope('global')}>Toàn cầu</button>
              <button type="button" className={scope === 'friends' ? 'active' : ''} disabled={!member} onClick={() => setScope('friends')}>Bạn bè</button>
            </div>
            <div className="segmented" role="group" aria-label="Thời gian">
              <button type="button" className={period === 'weekly' ? 'active' : ''} onClick={() => setPeriod('weekly')}>Tuần này</button>
              <button type="button" className={period === 'monthly' ? 'active' : ''} onClick={() => setPeriod('monthly')}>Tháng này</button>
              <button type="button" className={period === 'alltime' ? 'active' : ''} onClick={() => setPeriod('alltime')}>Mọi thời đại</button>
            </div>
          </div>

          {err && <p className="error">{err}</p>}
          {rows === null ? (
            <p className="muted">Đang tải…</p>
          ) : rows.length === 0 ? (
            <div className="empty-hub">
              <h2>Chưa có dữ liệu xếp hạng</h2>
              <p className="muted">Chơi các trận multiplayer ở {gameName(game, games)} để ghi tên lên bảng vàng!</p>
              <Link href={'/play/?game=' + encodeURIComponent(game)} className="btn btn-primary">Chơi {gameName(game, games)}</Link>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Người chơi</th>
                    <th>{strategyLabel}</th>
                    <th>Thắng</th>
                    <th>Tỷ lệ thắng</th>
                    <th>Số ván</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.userId ?? i}>
                      <td>
                        <span className={'badge ' + (i === 0 ? 'badge-gold' : i < 3 ? 'badge-info' : '')}>
                          {i === 0 ? '🥇 1' : i === 1 ? '🥈 2' : i === 2 ? '🥉 3' : r.rank ?? i + 1}
                        </span>
                      </td>
                      <td>
                        <Link href={r.username ? '/profile/?u=' + encodeURIComponent(r.username) : '#'} className="row" style={{ color: 'var(--cn-text-primary)' }}>
                          <Avatar name={r.displayName ?? 'P'} avatarKey={r.avatarKey} size={28} />
                          <strong>{r.displayName ?? '—'}</strong>
                        </Link>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--cn-primary)' }}>
                          {metricKey === 'rating' ? r.rating ?? 1200 : metricKey === 'points' ? r.points ?? 0 : r.wins ?? 0}
                        </strong>
                      </td>
                      <td>{r.wins ?? 0}</td>
                      <td>{r.winRate ?? 0}%</td>
                      <td>{r.gamesPlayed ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'challenges' && (
        !member ? (
          <div className="empty-hub">
            <h2>Đăng nhập để thách đấu bạn bè</h2>
            <Link href="/login/?next=/leaderboard/?tab=challenges" className="btn btn-primary">Đăng nhập</Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 18 }}>
            {h2h.length > 0 && (
              <section className="card" style={{ marginBottom: 0 }}>
                <h2>Lịch sử đối đầu (Head-to-Head)</h2>
                <ul className="list" style={{ marginBottom: 0 }}>
                  {h2h.map((x) => (
                    <li key={x.opponentId} className="list-item">
                      <strong>vs {x.opponentName}</strong>
                      <span className="badge badge-gold">{x.wins} Thắng – {x.losses} Thua ({x.total} trận)</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <div className="row space-between" style={{ marginBottom: 10 }}>
                <h2 style={{ margin: 0 }}>Lời thách đấu</h2>
                <Link href="/friends/" className="btn btn-small btn-gold">+ Thách đấu bạn bè</Link>
              </div>
              {challenges === null ? (
                <p className="muted">Đang tải…</p>
              ) : challenges.length === 0 ? (
                <div className="empty-hub">
                  <h2>Chưa có lời thách đấu nào</h2>
                  <p className="muted">Vào trang Bạn bè và nhấn nút ⚔️ Thách đấu để rủ bạn làm một ván 1v1!</p>
                  <Link href="/friends/" className="btn btn-primary">Mở danh sách bạn bè</Link>
                </div>
              ) : (
                <ul className="list">
                  {challenges.map((c) => {
                    const incoming = c.opponentId === me?.id;
                    return (
                      <li key={c.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                        <div>
                          <strong>
                            {incoming ? `${c.challengerName} thách đấu bạn` : `Bạn thách đấu ${c.opponentName}`}
                          </strong>
                          <div className="muted small">
                            {gameName(c.gameCode, games)} · {fmtRelative(c.createdAt)}
                            {c.message ? ` · "${c.message}"` : ''}
                          </div>
                        </div>
                        <div className="row">
                          {c.status === 'PENDING' && incoming && (
                            <>
                              <button type="button" className="btn btn-small btn-primary" disabled={busyId === c.id} onClick={() => void acceptChallenge(c.id)}>
                                Chấp nhận &amp; Tạo phòng
                              </button>
                              <button type="button" className="btn btn-small btn-ghost" disabled={busyId === c.id} onClick={() => void declineChallenge(c.id)}>
                                Từ chối
                              </button>
                            </>
                          )}
                          {c.status === 'PENDING' && !incoming && (
                            <button type="button" className="btn btn-small btn-ghost" disabled={busyId === c.id} onClick={() => void cancelChallenge(c.id)}>
                              Hủy
                            </button>
                          )}
                          {c.status === 'ACCEPTED' && c.roomId && (
                            <Link href={'/room/?id=' + encodeURIComponent(c.roomId)} className="btn btn-small btn-primary">
                              Vào phòng đấu
                            </Link>
                          )}
                          {c.status === 'COMPLETED' && (
                            <span className={'badge ' + (c.winnerUserId === me?.id ? 'badge-ok' : 'badge-bad')}>
                              {c.winnerUserId === me?.id ? '🏆 Bạn thắng' : 'Đã kết thúc'}
                            </span>
                          )}
                          {(c.status === 'DECLINED' || c.status === 'EXPIRED' || c.status === 'CANCELLED') && (
                            <span className="badge">{c.status === 'DECLINED' ? 'Từ chối' : c.status === 'EXPIRED' ? 'Hết hạn' : 'Đã hủy'}</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )
      )}
    </>
  );
}

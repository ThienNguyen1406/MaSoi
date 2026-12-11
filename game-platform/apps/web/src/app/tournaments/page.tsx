'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { BackButton } from '@/components/BackButton';
import { GameIcon } from '@/components/GameIcon';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fetchGamesCached, fmtTime, gameName, type GameInfo, type TournamentSummary } from '@/lib/api';
import { useMe } from '@/lib/useMe';

interface Participant {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  seed: number;
  points: number;
  wins: number;
  losses: number;
  eliminated: boolean;
}

interface TMatch {
  id: string;
  roundNo: number;
  slotNo: number;
  playerAId: string | null;
  playerBId: string | null;
  playerAName: string | null;
  playerBName: string | null;
  roomId: string | null;
  roomCode: string | null;
  winnerUserId: string | null;
  status: string;
}

interface Detail {
  tournament: TournamentSummary;
  participants: Participant[];
  matches: TMatch[];
}

const errMsg = (e: unknown, fb: string) => (e instanceof ApiError ? e.message : fb);

export default function TournamentsPage() {
  return (
    <Shell>
      <TournamentsInner />
    </Shell>
  );
}

function TournamentsInner() {
  const sp = useSearchParams();
  const id = sp.get('id');
  const codeParam = sp.get('code');
  const [games, setGames] = useState<GameInfo[]>([]);
  useEffect(() => void fetchGamesCached().then(setGames), []);

  if (id) return <TournamentDetail id={id} code={codeParam} games={games} />;
  return <TournamentList games={games} />;
}

function TournamentList({ games }: { games: GameInfo[] }) {
  const me = useMe();
  const router = useRouter();
  const admin = me?.role === 'ADMIN';
  // Admins can open tournaments but never play in them.
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED' && !admin;
  const canCreate = member || admin;
  const [items, setItems] = useState<TournamentSummary[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [gameCode, setGameCode] = useState('chess');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'FRIENDS_ONLY' | 'PRIVATE'>('PUBLIC');
  const [format, setFormat] = useState<'SINGLE_ELIM' | 'ROUND_ROBIN'>('SINGLE_ELIM');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [prizePool, setPrizePool] = useState(500);

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: TournamentSummary[] }>('/tournaments', { noAuthRedirect: true });
      setItems(d.items ?? []);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<Detail>('/tournaments', {
        method: 'POST',
        body: { title, gameCode, visibility, format, maxPlayers, prizePool },
      });
      toast('Đã tạo giải đấu thành công!', 'info');
      setCreateOpen(false);
      router.push('/tournaments/?id=' + encodeURIComponent(res.tournament.id));
    } catch (e) {
      toast(errMsg(e, 'Không tạo được giải đấu'));
    } finally {
      setBusy(false);
    }
  }

  async function onJoinCode(e: FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    try {
      const res = await api<Detail>('/tournaments/join-code', { method: 'POST', body: { inviteCode: joinCode.trim() } });
      toast('Đã tham gia giải đấu!', 'info');
      router.push('/tournaments/?id=' + encodeURIComponent(res.tournament.id));
    } catch (e) {
      toast(errMsg(e, 'Mã mời giải đấu không hợp lệ'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="row space-between" style={{ marginBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0 }}>Giải đấu &amp; Sự kiện</h1>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Thi đấu loại trực tiếp (Bracket) hoặc vòng tròn tính điểm — thưởng xu tự động cho nhà vô địch.
          </p>
        </div>
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            + Tạo giải đấu
          </button>
        )}
      </div>

      {member && (
        <form className="card row" onSubmit={onJoinCode} style={{ marginBottom: 18 }}>
          <input
            className="code-input"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Nhập mã mời giải đấu riêng tư (VD: TABC123)"
            maxLength={16}
          />
          <button type="submit" className="btn btn-gold" disabled={busy}>Vào giải</button>
        </form>
      )}

      {items === null ? (
        <p className="muted">Đang tải giải đấu…</p>
      ) : items.length === 0 ? (
        <div className="empty-hub">
          <h2>Chưa có giải đấu nào đang mở</h2>
          <p className="muted">Hãy là người đầu tiên tổ chức giải đấu cho cộng đồng hoặc hội bạn thân!</p>
          {canCreate ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>Tạo giải đầu tiên</button>
          ) : (
            <Link href="/login/?next=/tournaments/" className="btn btn-primary">Đăng nhập để tạo giải</Link>
          )}
        </div>
      ) : (
        <div className="cards-2col">
          {items.map((t) => (
            <Link key={t.id} href={'/tournaments/?id=' + encodeURIComponent(t.id)} className="card" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row space-between">
                <div className="row">
                  <GameIcon code={t.gameCode} />
                  <div>
                    <strong style={{ color: 'var(--cn-text-primary)', fontSize: '1.05rem', display: 'block' }}>{t.title}</strong>
                    <span className="muted small">{gameName(t.gameCode, games)} · Chủ giải {t.hostName}</span>
                  </div>
                </div>
              </div>
              <div className="row space-between">
                <span className="badge badge-gold">🪙 {t.prizePool.toLocaleString('vi-VN')} xu</span>
                <span className="badge">{t.format === 'ROUND_ROBIN' ? 'Vòng tròn' : 'Bracket'}</span>
                <span className={'badge ' + (t.status === 'ACTIVE' ? 'badge-ok' : t.status === 'REGISTRATION' ? 'badge-info' : '')}>
                  {t.status === 'ACTIVE' ? 'Đang diễn ra' : t.status === 'REGISTRATION' ? 'Đang đăng ký' : 'Kết thúc'}
                </span>
              </div>
              <div className="row space-between small muted">
                <span>👥 {t.participantCount ?? 0}/{t.maxPlayers} người chơi</span>
                <span>{t.isJoined ? '✓ Đã tham gia' : fmtTime(t.startsAt)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {createOpen && (
        <Modal title="Tạo giải đấu mới" onClose={() => setCreateOpen(false)}>
          <form className="form" onSubmit={onCreate}>
            <label>
              Tên giải đấu
              <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={80} placeholder="VD: Cúp Cờ Vua Cuối Tuần" />
            </label>
            <label>
              Trò chơi
              <select value={gameCode} onChange={(e) => setGameCode(e.target.value)}>
                {games.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
              </select>
            </label>
            <div className="grid-2">
              <label>
                Thể thức
                <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
                  <option value="SINGLE_ELIM">Loại trực tiếp (Bracket)</option>
                  <option value="ROUND_ROBIN">Vòng tròn tính điểm</option>
                </select>
              </label>
              <label>
                Quyền tham gia
                <select value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
                  <option value="PUBLIC">Công khai</option>
                  <option value="FRIENDS_ONLY">Chỉ bạn bè</option>
                  <option value="PRIVATE">Riêng tư (Mã mời)</option>
                </select>
              </label>
            </div>
            <div className="grid-2">
              <label>
                Số người (2–16)
                <input type="number" min={2} max={16} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} />
              </label>
              <label>
                Quỹ thưởng xu
                <input type="number" min={0} max={5000} step={100} value={prizePool} onChange={(e) => setPrizePool(Number(e.target.value))} />
              </label>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Đang tạo…' : '🏆 Tạo giải đấu'}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

function TournamentDetail({ id, code, games }: { id: string; code: string | null; games: GameInfo[] }) {
  const me = useMe();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const qs = code ? '?code=' + encodeURIComponent(code) : '';
      setDetail(await api<Detail>(`/tournaments/${encodeURIComponent(id)}${qs}`, { noAuthRedirect: true }));
    } catch (e) {
      setErr(errMsg(e, 'Không tải được thông tin giải đấu'));
    }
  }, [id, code]);

  useEffect(() => {
    void load();
  }, [load]);

  async function register() {
    setBusy(true);
    try {
      const res = await api<Detail>(`/tournaments/${encodeURIComponent(id)}/register`, {
        method: 'POST',
        body: { inviteCode: code ?? undefined },
      });
      setDetail(res);
      toast('Đã đăng ký tham gia giải đấu!', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không đăng ký được'));
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    try {
      const res = await api<Detail>(`/tournaments/${encodeURIComponent(id)}/start`, { method: 'POST' });
      setDetail(res);
      toast('Giải đấu đã bắt đầu!', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không bắt đầu được giải đấu'));
    } finally {
      setBusy(false);
    }
  }

  async function playMatch(matchId: string) {
    setBusy(true);
    try {
      const res = await api<{ roomId: string }>(`/tournaments/${encodeURIComponent(id)}/matches/${encodeURIComponent(matchId)}/room`, {
        method: 'POST',
      });
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
    } catch (e) {
      toast(errMsg(e, 'Không mở được phòng thi đấu'));
      setBusy(false);
    }
  }

  async function shareLink(inviteCode?: string) {
    const url = `${location.origin}/tournaments/?id=${encodeURIComponent(id)}${inviteCode ? `&code=${encodeURIComponent(inviteCode)}` : ''}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã sao chép link mời giải đấu!', 'info');
    } catch {
      toast(url, 'info');
    }
  }

  if (err) {
    return (
      <div className="empty-hub">
        <BackButton label="Danh sách giải đấu" fallbackHref="/tournaments/" />
        <h2>{err}</h2>
      </div>
    );
  }
  if (!detail) return <p className="muted">Đang tải…</p>;

  const { tournament: t, participants, matches } = detail;
  const rounds = [...new Set(matches.map((m) => m.roundNo))].sort((a, b) => a - b);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <BackButton label="Tất cả giải đấu" fallbackHref="/tournaments/" />

      <section className="feed-welcome" style={{ marginBottom: 0 }}>
        <div className="feed-welcome-main">
          <GameIcon code={t.gameCode} />
          <div>
            <p className="eyebrow" style={{ margin: '0 0 2px' }}>
              {gameName(t.gameCode, games)} · {t.format === 'ROUND_ROBIN' ? 'Vòng tròn' : 'Loại trực tiếp'}
            </p>
            <h1>{t.title}</h1>
            <p className="muted small" style={{ margin: 0 }}>
              Quỹ thưởng 🪙 {t.prizePool.toLocaleString('vi-VN')} xu · {participants.length}/{t.maxPlayers} người tham gia
              {t.inviteCode && <> · Mã mời <span className="mono">{t.inviteCode}</span></>}
            </p>
          </div>
        </div>
        <div className="row">
          {t.status === 'REGISTRATION' && !t.isJoined && me?.role !== 'ADMIN' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void register()}>
              Đăng ký tham gia
            </button>
          )}
          {t.status === 'REGISTRATION' && t.isHost && participants.length >= 2 && (
            <button type="button" className="btn btn-gold" disabled={busy} onClick={() => void start()}>
              ▶ Bắt đầu giải đấu
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => void shareLink(t.inviteCode)}>
            🔗 Chia sẻ giải
          </button>
        </div>
      </section>

      {rounds.length > 0 && (
        <section className="card" style={{ marginBottom: 0 }}>
          <h2>Lịch thi đấu &amp; Bracket</h2>
          {rounds.map((rNo) => (
            <div key={rNo} style={{ marginBottom: 14 }}>
              <h3 className="eyebrow" style={{ marginBottom: 8 }}>Vòng {rNo}</h3>
              <ul className="list" style={{ marginBottom: 0 }}>
                {matches
                  .filter((m) => m.roundNo === rNo)
                  .map((m) => {
                    const isMine = me && (m.playerAId === me.id || m.playerBId === me.id);
                    const canPlay = isMine && (m.status === 'READY' || m.status === 'PLAYING');
                    return (
                      <li key={m.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                        <div style={{ flex: 1 }}>
                          <strong>{m.playerAName ?? 'Chờ đối thủ'}</strong>
                          <span className="muted"> vs </span>
                          <strong>{m.playerBName ?? (m.status === 'BYE' ? '(Miễn đấu)' : 'Chờ đối thủ')}</strong>
                        </div>
                        <div className="row">
                          <span className={'badge ' + (m.status === 'FINISHED' ? 'badge-ok' : m.status === 'PLAYING' ? 'badge-gold' : '')}>
                            {m.status === 'FINISHED'
                              ? `Thắng: ${m.winnerUserId === m.playerAId ? m.playerAName : m.playerBName}`
                              : m.status === 'BYE'
                                ? 'Qua vòng'
                                : m.status === 'PLAYING'
                                  ? 'Đang đấu'
                                  : m.status === 'READY'
                                    ? 'Sẵn sàng'
                                    : 'Chờ'}
                          </span>
                          {canPlay && (
                            <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={() => void playMatch(m.id)}>
                              ⚔️ Vào trận
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section className="card" style={{ marginBottom: 0 }}>
        <h2>Bảng xếp hạng giải ({participants.length})</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>#</th><th>Người chơi</th><th>Điểm</th><th>Thắng</th><th>Thua</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {participants.map((p, idx) => (
                <tr key={p.userId}>
                  <td>{idx + 1}</td>
                  <td>
                    <div className="row">
                      <Avatar name={p.displayName} avatarKey={p.avatarKey} size={28} />
                      <strong>{p.displayName}</strong>
                      {t.winnerUserId === p.userId && <span className="badge badge-gold">👑 Vô địch</span>}
                    </div>
                  </td>
                  <td><strong>{p.points}</strong></td>
                  <td>{p.wins}</td>
                  <td>{p.losses}</td>
                  <td>{p.eliminated ? <span className="badge badge-bad">Bị loại</span> : <span className="badge badge-ok">Còn thi đấu</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

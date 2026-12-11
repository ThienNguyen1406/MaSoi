'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { GameIcon } from '@/components/GameIcon';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fmtTime, gameName, type Page, type RoomListItem } from '@/lib/api';
import { pushRecent } from '@/lib/recent-games';
import { useGameCatalog } from '@/lib/use-games';
import { useMe } from '@/lib/useMe';

export default function RoomsPage() {
  const me = useMe();
  const router = useRouter();
  const { gameList } = useGameCatalog();
  const [filter, setFilter] = useState('');
  const [access, setAccess] = useState<'ALL' | 'PUBLIC' | 'FRIENDS_ONLY'>('ALL');
  const [rooms, setRooms] = useState<RoomListItem[] | null>(null);
  const [err, setErr] = useState('');
  const [queueGame, setQueueGame] = useState('tienlen');
  const [queuing, setQueuing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const qs = new URLSearchParams();
      if (filter) qs.set('gameCode', filter);
      if (access !== 'ALL') qs.set('access', access);
      const q = qs.toString() ? `?${qs.toString()}` : '';
      const d = await api<Page<RoomListItem>>('/rooms' + q, { noAuthRedirect: true });
      setRooms(d.items ?? []);
    } catch (e) {
      setRooms([]);
      setErr(e instanceof ApiError ? e.message : 'Không tải được danh sách phòng.');
    }
  }, [filter, access]);

  useEffect(() => {
    void load();
    const id = setInterval(load, 12000);
    return () => clearInterval(id);
  }, [load]);

  // Poll matchmaking status while queuing
  useEffect(() => {
    if (!queuing) return;
    const id = setInterval(async () => {
      try {
        const res = await api<{ ticket: { status: string; roomId?: string } | null }>('/matchmaking/status');
        if (res.ticket?.status === 'MATCHED' && res.ticket.roomId) {
          setQueuing(false);
          router.push('/room/?id=' + encodeURIComponent(res.ticket.roomId));
        } else if (!res.ticket || res.ticket.status === 'EXPIRED' || res.ticket.status === 'CANCELLED') {
          setQueuing(false);
        }
      } catch {
        setQueuing(false);
      }
    }, 2500);
    return () => clearInterval(id);
  }, [queuing, router]);

  async function startMatchmaking() {
    if (!me) {
      router.push('/login/?next=/rooms/');
      return;
    }
    try {
      const res = await api<{ status: string; roomId?: string }>('/matchmaking/enqueue', {
        method: 'POST',
        body: { gameCode: queueGame, mode: 'standard', preferFriends: true },
      });
      if (res.status === 'MATCHED' && res.roomId) {
        pushRecent(queueGame);
        router.push('/room/?id=' + encodeURIComponent(res.roomId));
        return;
      }
      setQueuing(true);
      toast('Đang tìm đối thủ phù hợp…', 'info');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không thể vào hàng đợi ghép trận');
    }
  }

  async function cancelQueue() {
    try {
      await api('/matchmaking/cancel', { method: 'DELETE' });
    } catch { /* */ }
    setQueuing(false);
  }

  return (
    <Shell>
      <h1>Phòng chơi &amp; Ghép trận</h1>
      <p className="page-lead">Tham gia bàn công khai, phòng bạn bè hoặc bật Ghép trận tự động theo kỹ năng.</p>

      {/* Matchmaking Queue Box */}
      <section className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: '0 0 4px' }}>⚡ Ghép trận nhanh (Matchmaking)</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Ưu tiên ghép cùng bạn bè đang chờ hoặc người chơi cùng trình độ.
          </p>
        </div>
        <div className="row">
          <select aria-label="Game ghép trận" value={queueGame} onChange={(e) => setQueueGame(e.target.value)} disabled={queuing}>
            {gameList.map((g) => (
              <option key={g.code} value={g.code}>{g.name}</option>
            ))}
          </select>
          {queuing ? (
            <button type="button" className="btn btn-ghost" onClick={() => void cancelQueue()}>
              Đang tìm… (Hủy)
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => void startMatchmaking()}>
              Tìm trận ngay
            </button>
          )}
        </div>
      </section>

      <div className="games-toolbar">
        <select aria-label="Lọc theo game" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Tất cả trò chơi</option>
          {gameList.map((g) => (
            <option key={g.code} value={g.code}>{g.name}</option>
          ))}
        </select>
        {me && (
          <select aria-label="Quyền phòng" value={access} onChange={(e) => setAccess(e.target.value as typeof access)}>
            <option value="ALL">Công khai &amp; Bạn bè</option>
            <option value="PUBLIC">Chỉ công khai</option>
            <option value="FRIENDS_ONLY">Chỉ phòng bạn bè</option>
          </select>
        )}
        <button type="button" className="btn btn-ghost" onClick={load}>↻ Tải lại</button>
        <Link href={'/create/?game=' + encodeURIComponent(filter || 'tienlen')} className="btn btn-gold">+ Tạo phòng mới</Link>
      </div>

      {err && <p className="error">{err}</p>}
      {rooms === null ? (
        <p className="muted">Đang tải…</p>
      ) : rooms.length === 0 ? (
        <div className="empty-hub">
          <h2>Chưa có bàn nào phù hợp</h2>
          <p className="muted">Hãy tạo phòng mới hoặc dùng Ghép trận nhanh ở phía trên.</p>
          <Link href="/games/" className="btn btn-primary">Chọn game để tạo phòng</Link>
        </div>
      ) : (
        <ul className="room-list">
          {rooms.map((room) => (
            <li key={room.roomId} className="room-card">
              <GameIcon code={room.gameCode} />
              <div className="room-card-copy">
                <strong>
                  {gameName(room.gameCode, gameList)}
                  {room.accessMode === 'FRIENDS_ONLY' && <span className="badge badge-info">Bạn bè</span>}
                  {room.status === 'PLAYING' && <span className="badge badge-gold">Đang chơi</span>}
                  {room.hasPassword && <span className="badge">🔒</span>}
                </strong>
                <span>Chủ bàn {room.hostName} · {fmtTime(room.createdAt)}</span>
              </div>
              <span className="room-code">{room.roomCode}</span>
              <span className="room-capacity">
                {room.playerCount}<i>/</i>{room.maxPlayers}
              </span>
              <Link
                className="btn btn-small btn-primary"
                href={'/room/?id=' + encodeURIComponent(room.roomId)}
                onClick={() => pushRecent(room.gameCode)}
              >
                {room.status === 'PLAYING' ? 'Xem' : 'Tham gia'}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

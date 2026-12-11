'use client';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { GameIcon } from '@/components/GameIcon';
import { gameName, type GameInfo, type OnlineFriend, type RoomListItem, type TournamentSummary } from '@/lib/api';

interface Props {
  rooms: RoomListItem[] | null;
  games: GameInfo[] | null;
  onlineFriends?: OnlineFriend[];
  tournaments?: TournamentSummary[];
  roomsErr?: string;
  onRefresh?: () => void;
}

function presenceText(f: OnlineFriend, games?: GameInfo[] | null): string {
  const p = f.presence;
  if (!p) return 'Đang online';
  if (p.status === 'IN_GAME') return p.gameCode ? `Đang chơi ${gameName(p.gameCode, games ?? undefined)}` : 'Đang trong trận';
  if (p.status === 'IN_ROOM') return p.gameCode ? `Đang ở phòng ${gameName(p.gameCode, games ?? undefined)}` : 'Đang chờ trong phòng';
  if (p.status === 'AWAY') return 'Tạm vắng';
  return 'Đang online';
}

export function HomeRail({ rooms, games, onlineFriends = [], tournaments = [], roomsErr, onRefresh }: Props) {
  const open = rooms?.slice(0, 5) ?? [];
  const liveTournaments = tournaments.filter((t) => t.status === 'ACTIVE' || t.status === 'REGISTRATION').slice(0, 3);

  return (
    <div className="rail-stack">
      <section className="rail-card">
        <div className="rail-head">
          <h2>Bạn bè trực tuyến</h2>
          <span className="badge badge-ok">{onlineFriends.length}</span>
        </div>
        {onlineFriends.length === 0 ? (
          <p className="muted small" style={{ margin: '0 0 8px' }}>
            Chưa có bạn bè nào online. Kết bạn để rủ chơi nhanh và thách đấu!
          </p>
        ) : (
          <ul className="rail-room-list">
            {onlineFriends.slice(0, 6).map((f) => {
              const p = f.presence;
              const dotCls = p?.status === 'IN_GAME' ? 'dot game' : p?.status === 'AWAY' ? 'dot away' : 'dot on';
              return (
                <li key={f.userId} className="rail-friend">
                  <Avatar name={f.displayName} avatarKey={f.avatarKey} size={34} />
                  <div className="rail-friend-info">
                    <strong>{f.displayName}</strong>
                    <small>
                      <span className={dotCls} aria-hidden="true" />
                      {presenceText(f, games)}
                    </small>
                  </div>
                  {p?.joinable && p.roomId ? (
                    <Link href={'/room/?id=' + encodeURIComponent(p.roomId)} className="btn btn-small btn-primary">
                      Vào
                    </Link>
                  ) : (
                    <Link href={'/profile/?u=' + encodeURIComponent(f.username)} className="btn btn-small btn-ghost">
                      Xem
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Link href="/friends/" className="rail-link">Quản lý bạn bè →</Link>
      </section>

      <section className="rail-card">
        <div className="rail-head">
          <h2>Phòng đang mở</h2>
          {onRefresh && (
            <button type="button" className="btn btn-ghost btn-small" onClick={onRefresh} aria-label="Tải lại phòng">
              ↻
            </button>
          )}
        </div>
        {roomsErr && <p className="muted small">{roomsErr}</p>}
        {rooms === null ? (
          <p className="muted small">Đang tải…</p>
        ) : open.length === 0 ? (
          <p className="muted small" style={{ margin: '0 0 8px' }}>Chưa có bàn công khai. Hãy tạo phòng hoặc dùng Chơi nhanh!</p>
        ) : (
          <ul className="rail-room-list">
            {open.map((r) => (
              <li key={r.roomId}>
                <Link href={'/room/?id=' + encodeURIComponent(r.roomId)} className="rail-room">
                  <GameIcon code={r.gameCode} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{gameName(r.gameCode, games ?? undefined)}</strong>
                    <span className="muted small">
                      {r.playerCount}/{r.maxPlayers} · {r.accessMode === 'FRIENDS_ONLY' ? 'Bạn bè' : r.roomCode}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/rooms/" className="rail-link">Xem tất cả phòng →</Link>
      </section>

      <section className="rail-card">
        <div className="rail-head">
          <h2>Giải đấu &amp; Sự kiện</h2>
        </div>
        {liveTournaments.length === 0 ? (
          <p className="muted small" style={{ margin: '0 0 8px' }}>
            Tạo giải đấu với hội bạn hoặc tham gia giải cộng đồng để nhận xu thưởng!
          </p>
        ) : (
          <ul className="rail-room-list">
            {liveTournaments.map((t) => (
              <li key={t.id}>
                <Link href={'/tournaments/?id=' + encodeURIComponent(t.id)} className="rail-room">
                  <GameIcon code={t.gameCode} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{t.title}</strong>
                    <span className="muted small">
                      🪙 {t.prizePool.toLocaleString('vi-VN')} · {t.participantCount ?? 0}/{t.maxPlayers}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/tournaments/" className="rail-link">Mở giải đấu →</Link>
      </section>
    </div>
  );
}

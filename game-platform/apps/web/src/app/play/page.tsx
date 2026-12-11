'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { BackButton } from '@/components/BackButton';
import { GameIcon } from '@/components/GameIcon';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { prefetchGameView } from '@/games';
import { useQuickPlay } from '@/hooks/useQuickPlay';
import { api, fetchGamesCached, gameName, type GameInfo, type Page, type RoomListItem } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';

export default function PlayDetailPage() {
  return (
    <Shell>
      <PlayDetailInner />
    </Shell>
  );
}

function PlayDetailInner() {
  const sp = useSearchParams();
  const code = sp.get('game') ?? sp.get('code') ?? '';
  const [games, setGames] = useState<GameInfo[] | null>(null);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  const [leaders, setLeaders] = useState<{ rank: number; userId: string; displayName: string; wins: number; rating?: number; points?: number }[]>([]);
  const [guestPrompt, setGuestPrompt] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestErr, setGuestErr] = useState('');
  const { quickPlay, guestQuickPlay, quickBusy } = useQuickPlay(setGuestPrompt);

  useEffect(() => {
    void fetchGamesCached().then(setGames);
  }, []);

  useEffect(() => {
    if (!code) return;
    prefetchGameView(code);
    prefetchGameNestAssets(code);
    trackEvent('game_opened', { gameCode: code });
    void api<Page<RoomListItem>>('/rooms?gameCode=' + encodeURIComponent(code), { noAuthRedirect: true })
      .then((r) => setRooms(r.items ?? []))
      .catch(() => setRooms([]));
    void api<{ items: typeof leaders }>('/leaderboard?gameCode=' + encodeURIComponent(code), { noAuthRedirect: true })
      .then((d) => setLeaders((d.items ?? []).slice(0, 5)))
      .catch(() => setLeaders([]));
  }, [code]);

  const game = games?.find((g) => g.code === code);

  async function shareGame() {
    const url = `${location.origin}/play/?game=${encodeURIComponent(code)}`;
    trackEvent('share_clicked', { gameCode: code, meta: { entity: 'game' } });
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã sao chép link trò chơi!', 'info');
    } catch {
      toast(url, 'info');
    }
  }

  async function submitGuest(e: FormEvent) {
    e.preventDefault();
    if (!guestPrompt) return;
    const err = await guestQuickPlay(guestPrompt, guestName.trim());
    if (err) setGuestErr(err);
    else setGuestPrompt(null);
  }

  if (!code) {
    return (
      <div className="empty-hub">
        <h2>Chọn một trò chơi</h2>
        <Link href="/games/" className="btn btn-primary">Mở thư viện trò chơi</Link>
      </div>
    );
  }
  if (games === null) return <p className="muted">Đang tải…</p>;
  if (!game) {
    return (
      <div className="empty-hub">
        <h2>Không tìm thấy trò chơi</h2>
        <p className="muted">Trò chơi này không tồn tại hoặc tạm thời đang đóng.</p>
        <Link href="/games/" className="btn btn-primary">Về thư viện</Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <BackButton label="Quay lại thư viện" fallbackHref="/games/" />

      <section className="feed-welcome" style={{ marginBottom: 0 }}>
        <div className="feed-welcome-main">
          <GameIcon code={game.code} />
          <div>
            <p className="eyebrow" style={{ margin: '0 0 2px' }}>Chi tiết trò chơi</p>
            <h1>{game.name}</h1>
            <p className="muted" style={{ margin: '0 0 8px' }}>{game.description}</p>
            <div className="hub-game-meta">
              <span>👥 {game.minPlayers}–{game.maxPlayers} người</span>
              {game.estMinutes ? <span>⏱ ~{game.estMinutes} phút</span> : null}
              <span>🪑 {rooms.length} bàn đang mở</span>
              {(game.popularity ?? 0) > 0 && <span>🎮 {game.popularity} ván đã đấu</span>}
            </div>
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={quickBusy === game.code}
            onClick={() => quickPlay(game.code)}
          >
            {quickBusy === game.code ? 'Đang ghép…' : '⚡ Chơi ngay'}
          </button>
          <Link href={'/create/?game=' + encodeURIComponent(game.code)} className="btn btn-gold">
            🪑 Tạo phòng
          </Link>
          <button type="button" className="btn btn-ghost" onClick={() => void shareGame()}>
            🔗 Chia sẻ
          </button>
        </div>
      </section>

      <div className="cards-2col">
        <section className="card" style={{ marginBottom: 0 }}>
          <h2>Bàn đang mở ({rooms.length})</h2>
          {rooms.length === 0 ? (
            <p className="muted small">Chưa có bàn công khai cho {game.name}. Hãy bấm Chơi ngay hoặc Tạo phòng!</p>
          ) : (
            <ul className="room-list">
              {rooms.slice(0, 6).map((r) => (
                <li key={r.roomId} className="room-card">
                  <div className="room-card-copy">
                    <strong>Phòng {r.roomCode}</strong>
                    <span>Chủ bàn {r.hostName}</span>
                  </div>
                  <span className="room-capacity">{r.playerCount}/{r.maxPlayers}</span>
                  <Link href={'/room/?id=' + encodeURIComponent(r.roomId)} className="btn btn-small btn-primary">Vào</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" style={{ marginBottom: 0 }}>
          <div className="row space-between" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Top cao thủ {game.name}</h2>
            <Link href={'/leaderboard/?game=' + encodeURIComponent(game.code)} className="small">Xem đầy đủ →</Link>
          </div>
          {leaders.length === 0 ? (
            <p className="muted small">Chưa có ai lên bảng xếp hạng. Hãy là người đầu tiên!</p>
          ) : (
            <ul className="list" style={{ marginBottom: 0 }}>
              {leaders.map((l) => (
                <li key={l.userId} className="list-item">
                  <span className="badge badge-gold">#{l.rank}</span>
                  <div style={{ flex: 1 }}><strong>{l.displayName}</strong></div>
                  <span className="muted small">{l.wins} thắng</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {guestPrompt && (
        <Modal title="Chơi nhanh (khách)" onClose={() => setGuestPrompt(null)}>
          <form className="form" onSubmit={submitGuest}>
            <p className="muted small">Ghép bàn {gameName(guestPrompt, games)}</p>
            <label>
              Tên hiển thị
              <input value={guestName} onChange={(e) => setGuestName(e.target.value)} required maxLength={30} />
            </label>
            {guestErr && <p className="error">{guestErr}</p>}
            <button className="btn btn-primary" type="submit" disabled={Boolean(quickBusy)}>Vào chơi</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

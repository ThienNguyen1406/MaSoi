'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import { MAX_CHAT_LENGTH, type RoomView } from '@gp/shared/protocol';
import type { GameViewProps } from '@/games/types';
import { Avatar } from '@/components/Avatar';
import { BackButton } from '@/components/BackButton';
import { SoundToggle } from '@/components/SoundToggle';
import { useGameSfx } from '@/lib/useGameSfx';
import { GAME_VIEWS, GameErrorBoundary, prefetchGameView } from '@/games';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fetchGamesCached, gameName, loginUrl, type GameInfo, type Me } from '@/lib/api';
import { describeSettings, reasonText } from '@/lib/settings';
import { useRoomSocket, type ChatMsg, type ReactionMsg, type RoomSocketState } from '@/lib/room-socket';
import { useCountdown } from '@/lib/useCountdown';
import { setMe, useMe } from '@/lib/useMe';
import './room.css';

export default function RoomPage() {
  return (
    <Shell wide roomMode>
      <RoomInner />
    </Shell>
  );
}

const CONN_TEXT = { connecting: 'Đang kết nối…', reconnecting: 'Mất kết nối, đang kết nối lại…', open: '', closed: 'Đã ngắt kết nối' };

function RoomInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const id = sp.get('id');
  const codeParam = sp.get('code');
  const me = useMe();
  const [spectate, setSpectate] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [pwInput, setPwInput] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const s = useRoomSocket(me && id ? id : null, spectate, roomPassword || undefined);

  // Support deep links like /room/?code=ABC234 from notifications or shared links
  useEffect(() => {
    if (id || !codeParam || !me) return;
    void api<{ roomId: string }>('/rooms/by-code/' + encodeURIComponent(codeParam.trim().toUpperCase()), { noAuthRedirect: true })
      .then((d) => router.replace('/room/?id=' + encodeURIComponent(d.roomId)))
      .catch(() => {});
  }, [id, codeParam, me, router]);
  const [games, setGames] = useState<GameInfo[]>();
  // Mobile (<1024px) in-game tabs; on desktop both panels show and this is ignored by CSS.
  const [tab, setTab] = useState<'board' | 'chat'>('board');
  const [unreadChat, setUnreadChat] = useState(0);
  const [hideRotateHint, setHideRotateHint] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastChatCount = useRef(0);
  const inGame = !!s.room && s.room.status !== 'WAITING' && s.publicState != null;

  useEffect(() => {
    void fetchGamesCached().then(setGames);
  }, []);

  useEffect(() => {
    const added = s.chat.length - lastChatCount.current;
    if (added > 0 && inGame && tab !== 'chat') setUnreadChat((n) => n + added);
    lastChatCount.current = s.chat.length;
  }, [s.chat.length, tab, inGame]);

  useEffect(() => {
    if (tab === 'chat') setUnreadChat(0);
  }, [tab]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    // Try gentle landscape lock if supported without fullscreen (some mobile WebViews/PWAs allow it)
    const ori = (screen as Screen & { orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void } }).orientation;
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 900;
    if (isTouch) ori?.lock?.('landscape').catch(() => {});
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      ori?.unlock?.();
    };
  }, []);

  async function toggleLandscapeFullscreen() {
    const ori = (screen as Screen & { orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void } }).orientation;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        await ori?.lock?.('landscape').catch(() => {});
        setHideRotateHint(true);
      } else {
        ori?.unlock?.();
        await document.exitFullscreen?.();
      }
    } catch {
      // Fallback: still attempt orientation lock even if fullscreen is unavailable (e.g. iOS)
      ori?.lock?.('landscape').catch(() => {
        toast('Hãy xoay ngang điện thoại để hiển thị đầy đủ hơn', 'info');
      });
    }
  }

  useEffect(() => {
    if (s.lastError) toast(s.lastError.message);
  }, [s.lastError]);

  useEffect(() => {
    if (s.status !== 'open' || !s.room || s.room.status !== 'WAITING') return;
    const { gameCode } = s.room;
    prefetchGameView(gameCode);
    prefetchGameNestAssets(gameCode);
  }, [s.status, s.room?.roomId, s.room?.gameCode, s.room?.status]);

  // "Chơi gần đây" on the homepage reads this list (newest first, max 6).
  useEffect(() => {
    const code = s.room?.gameCode;
    if (!code) return;
    try {
      const old: unknown = JSON.parse(localStorage.getItem('gp:recent') ?? '[]');
      const list = Array.isArray(old) ? old.filter((c): c is string => typeof c === 'string' && c !== code) : [];
      localStorage.setItem('gp:recent', JSON.stringify([code, ...list].slice(0, 6)));
    } catch { /* storage off or full: recent list is optional */ }
  }, [s.room?.gameCode]);

  if (!id && codeParam) return <RoomSkeleton label="Đang tìm phòng theo mã…" />;
  if (!id) return <Notice title="Không tìm thấy phòng" text="Thiếu mã phòng trong đường dẫn." />;
  if (me === undefined) return <RoomSkeleton label="Đang tải…" />;
  if (me === null) return <GuestJoinCard />;

  if (s.fatal && (s.fatal.code === 'PASSWORD_REQUIRED' || s.fatal.code === 'BAD_ROOM_PASSWORD')) {
    return (
      <section className="card narrow">
        <h2>🔒 Phòng có mật khẩu</h2>
        <p className="muted small">{s.fatal.message}</p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (pwInput.trim()) setRoomPassword(pwInput.trim());
          }}
        >
          <input type="password" value={pwInput} onChange={(e) => setPwInput(e.target.value)} placeholder="Nhập mật khẩu phòng…" autoFocus required />
          <div className="row">
            <button type="submit" className="btn btn-primary">Vào phòng</button>
            <Link href="/" className="btn btn-ghost">Về trang chủ</Link>
          </div>
        </form>
      </section>
    );
  }

  if (s.fatal) {
    const canSpectate =
      !spectate &&
      !['ROOM_CLOSED', 'NOT_FOUND', 'ROOM_NOT_FOUND', 'ROOM_FRIENDS_ONLY', 'ROOM_INVITE_ONLY', 'BLOCKED'].includes(s.fatal.code);
    return (
      <Notice title="Không thể vào phòng" text={s.fatal.message}>
        {canSpectate && <button className="btn" onClick={() => setSpectate(true)}>Vào xem (khán giả)</button>}
      </Notice>
    );
  }
  if (!s.room) return <RoomSkeleton label={CONN_TEXT[s.status] || 'Đang tải phòng…'} />;

  const room = s.room;
  const spectator = s.you?.role === 'spectator';
  const leave = () => {
    s.leave();
    router.push('/');
  };
  const Board = GAME_VIEWS[room.gameCode];
  const title = gameName(room.gameCode, games);
  const meta = games?.find((g) => g.code === room.gameCode);

  return (
    <div className="room">
      {s.status !== 'open' && (
        <div className={'room-conn' + (s.status === 'closed' ? ' is-closed' : '')} role="status">
          {s.status !== 'closed' && <span className="room-conn-spin" aria-hidden="true" />}
          {CONN_TEXT[s.status]}
        </div>
      )}
      {!hideRotateHint && (
        <div className="rotate-hint" role="region" aria-label="Gợi ý xoay ngang">
          <span>📱 Xoay ngang điện thoại để xem bàn chơi đầy đủ &amp; đẹp hơn</span>
          <div className="row">
            <button type="button" className="btn btn-primary btn-small" onClick={toggleLandscapeFullscreen}>🔄 Xoay ngang</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setHideRotateHint(true)} aria-label="Đóng">✕</button>
          </div>
        </div>
      )}
      <div className="room-bar">
        {!inGame && (
          <BackButton
            label="Quay lại"
            className="back-link back-link-bar"
            fallbackHref="/"
            onNavigate={() => s.leave()}
          />
        )}
        <div className="room-bar-info">
          <h1 className="room-title">{title}</h1>
          <span className="muted small">Mã <span className="mono">{room.roomCode}</span></span>
          {spectator && <span className="badge badge-info">Khán giả</span>}
        </div>
        <div className="row room-bar-actions">
          <SoundToggle />
          <button
            type="button"
            className="btn btn-small room-fs-btn"
            onClick={toggleLandscapeFullscreen}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình xoay ngang'}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình xoay ngang'}
          >
            {isFullscreen ? '🗗' : '⛶'}
          </button>
          <button type="button" className="btn btn-small" onClick={() => setInviteOpen(true)}>📨 Mời bạn</button>
          <button type="button" className="btn btn-ghost btn-small" onClick={leave}>Rời phòng</button>
        </div>
      </div>

      <div className={'room-layout' + (inGame ? ' in-game' : '') + (tab === 'chat' ? ' show-chat' : ' show-board')}>
        {inGame && (
          <div className="room-tabs" role="tablist" aria-label="Khu vực phòng">
            <button type="button" role="tab" id="room-tab-board" aria-controls="room-panel-board" aria-selected={tab === 'board'} className="room-tab" onClick={() => setTab('board')}>
              🎲 Bàn chơi
            </button>
            <button type="button" role="tab" id="room-tab-chat" aria-controls="room-panel-chat" aria-selected={tab === 'chat'} className="room-tab" onClick={() => setTab('chat')}>
              💬 Trò chuyện
              {unreadChat > 0 && <span className="room-unread" aria-label={`${unreadChat} tin chưa đọc`}>{unreadChat > 99 ? '99+' : unreadChat}</span>}
            </button>
          </div>
        )}
        <div className="room-stage" id="room-panel-board" role={inGame ? 'tabpanel' : undefined} aria-labelledby={inGame ? 'room-tab-board' : undefined}>
          {inGame && (
            <div className="room-status">
              <PlayersStrip room={room} myId={me.id} />
              {s.deadline != null && <Countdown deadline={s.deadline} clockOffset={s.clockOffset} />}
            </div>
          )}
          {inGame && Board ? (
            <BoardSlot
              Board={Board}
              room={room}
              myUserId={me.id}
              spectator={spectator}
              publicState={s.publicState}
              privateState={s.privateState}
              deadline={s.deadline}
              clockOffset={s.clockOffset}
              outcome={s.outcome}
              send={s.send}
            />
          ) : inGame ? (
            <p className="error">Trò chơi này chưa có giao diện.</p>
          ) : room.status === 'WAITING' ? (
            <Lobby room={room} title={title} myId={me.id} spectator={spectator} send={s.send} minPlayers={meta?.minPlayers} maxPlayers={meta?.maxPlayers} />
          ) : (
            <BoardSkeleton label="Đang tải ván chơi…" />
          )}
          <ReactionBar send={s.send} />
        </div>
        <div className="room-side" id="room-panel-chat" role={inGame ? 'tabpanel' : undefined} aria-labelledby={inGame ? 'room-tab-chat' : undefined}>
          <Chat chat={s.chat} send={s.send} visible={tab === 'chat'} />
        </div>
      </div>

      <ReactionOverlay reactions={s.reactions} />

      {s.outcome && <Outcome s={s} room={room} myId={me.id} title={title} onLeave={leave} />}
      {inviteOpen && <InviteFriendsModal room={room} title={title} onClose={() => setInviteOpen(false)} />}
    </div>
  );
}

const REACTION_LIST = ['👍', '😂', '🔥', '😭', '👏', '😱', '🤔', '🎉'];

function GuestJoinCard() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function joinAsGuest(e: FormEvent) {
    e.preventDefault();
    const displayName = name.trim();
    if (!displayName) return setErr('Hãy nhập tên hiển thị của bạn');
    setBusy(true);
    setErr('');
    try {
      const res = await api<{ user: Me }>('/auth/guest', { body: { displayName } });
      setMe(res.user);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Không thể vào với tư cách khách');
      setBusy(false);
    }
  }

  return (
    <section className="card narrow guest-card">
      <BackButton label="Quay lại sảnh" className="back-link back-link-sticky" fallbackHref="/" />
      <h2>Vào bàn chơi ngay</h2>
      <p className="muted small">Nhập tên hiển thị để tham gia phòng ngay lập tức mà không cần đăng ký.</p>
      <form className="form" onSubmit={joinAsGuest}>
        <label>
          Tên của bạn
          <input
            placeholder="Ví dụ: Minh Béo"
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>
        {err && <p className="error small">{err}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Đang vào phòng…' : '⚡ Chơi ngay (Khách)'}
        </button>
      </form>
      <div className="row space-between" style={{ marginTop: 12 }}>
        <a className="small" href={loginUrl()}>Đã có tài khoản? Đăng nhập →</a>
        <Link className="small muted" href="/">Về trang chủ</Link>
      </div>
    </section>
  );
}

const ReactionBar = memo(function ReactionBar({ send }: { send: Send }) {
  return (
    <div className="reactions-bar" role="group" aria-label="Biểu cảm nhanh">
      {REACTION_LIST.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="reaction-btn"
          onClick={() => send('room.reaction', { emoji })}
          title={`Thả ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
});

function ReactionOverlay({ reactions }: { reactions: ReactionMsg[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!reactions.length) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [reactions.length]);
  const visible = reactions.filter((r) => now - r.at < 3500).slice(-5);
  if (!visible.length) return null;
  return (
    <div className="reactions-overlay" aria-live="polite">
      {visible.map((r) => (
        <div key={r.id} className="reaction-pill">
          <span className="reaction-emoji">{r.emoji}</span>
          <span className="reaction-name">{r.displayName}</span>
        </div>
      ))}
    </div>
  );
}

function Notice({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <section className="card narrow room-notice" role="alert">
      <div className="room-notice-icon" aria-hidden="true">⚠</div>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <div className="row">
        {children}
        <Link className="btn btn-primary" href="/">Về sảnh</Link>
      </div>
    </section>
  );
}

function RoomSkeleton({ label }: { label: string }) {
  return (
    <div className="room room-skeleton" aria-busy="true">
      <p className="room-conn" role="status">
        <span className="room-conn-spin" aria-hidden="true" />
        {label}
      </p>
      <div className="sk sk-bar" />
      <BoardSkeleton />
    </div>
  );
}

function BoardSkeleton({ label }: { label?: string }) {
  return (
    <div className="sk-board" aria-busy="true">
      {label && <p className="muted small">{label}</p>}
      <div className="sk sk-line" />
      <div className="sk sk-block" />
    </div>
  );
}

const roomLink = (room: RoomView) => `${location.origin}/room/?id=${encodeURIComponent(room.roomId)}`;

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done, 'info');
  } catch {
    toast(`Mã phòng: ${text}`, 'info');
  }
}

/** Native share sheet when the browser has one, else copy the invite link. */
async function shareRoom(room: RoomView, title: string) {
  const url = roomLink(room);
  if (navigator.share) {
    try {
      await navigator.share({ title: `${title} – Cổng Game Làng Béo`, text: `Vào chơi ${title} cùng mình! Mã phòng ${room.roomCode}`, url });
      return;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
  }
  await copyText(url, `Đã sao chép link mời (mã ${room.roomCode})`);
}

type Send = ReturnType<typeof useRoomSocket>['send'];

/** Mirrors canStart in apps/server/src/room/logic.ts for display only; the server still decides. */
function startBlock(room: RoomView, minPlayers?: number, maxPlayers?: number): string | null {
  const n = room.players.length;
  if (minPlayers != null && maxPlayers != null && (n < minPlayers || n > Math.min(maxPlayers, room.maxPlayers)))
    return minPlayers === maxPlayers ? `Cần đúng ${minPlayers} người chơi` : `Cần ${minPlayers}–${maxPlayers} người chơi`;
  const waiting = room.players.filter((p) => p.userId !== room.hostUserId && !p.ready).length;
  return waiting ? `Còn ${waiting} người chưa sẵn sàng` : null;
}

const Lobby = memo(function Lobby({ room, title, myId, spectator, send, minPlayers, maxPlayers }: {
  room: RoomView; title: string; myId: string; spectator: boolean; send: Send; minPlayers?: number; maxPlayers?: number;
}) {
  const players = [...room.players].sort((a, b) => a.seatNo - b.seatNo);
  const mine = players.find((p) => p.userId === myId);
  const isHost = room.hostUserId === myId;
  const empty = Math.max(0, room.maxPlayers - players.length);
  const block = startBlock(room, minPlayers, maxPlayers);
  const settings = describeSettings(room.gameCode, room.settings);
  return (
    <section className="card room-lobby">
      <div className="lobby-head">
        <div>
          <h2>Phòng chờ</h2>
          <p className="muted small">{players.length}/{room.maxPlayers} người chơi{room.spectatorCount > 0 ? ` · 👁 ${room.spectatorCount} khán giả` : ''}</p>
        </div>
        <div className="lobby-code">
          <span className="lobby-code-label">Mã phòng</span>
          <span className="lobby-code-value mono">{room.roomCode}</span>
          <div className="lobby-code-actions">
            <button type="button" className="btn btn-small" onClick={() => void copyText(room.roomCode, `Đã sao chép mã ${room.roomCode}`)}>📋 Sao chép</button>
            <button type="button" className="btn btn-small" onClick={() => void shareRoom(room, title)}>📨 Chia sẻ</button>
          </div>
        </div>
      </div>

      <ul className="lobby-seats">
        {players.map((p) => {
          const host = p.userId === room.hostUserId;
          return (
            <li key={p.userId} className={'lobby-seat' + (p.ready || host ? ' is-ready' : '') + (p.connected ? '' : ' is-offline') + (p.userId === myId ? ' is-me' : '')}>
              <span className="lobby-avatar">
                <Avatar name={p.displayName} size={48} />
                {host && <span className="lobby-crown" title="Chủ phòng" aria-label="Chủ phòng">👑</span>}
              </span>
              <span className="lobby-seat-body">
                <span className="lobby-seat-name">{p.displayName}{p.userId === myId ? ' (bạn)' : ''}</span>
                <span className="lobby-seat-conn">
                  <span className={'dot' + (p.connected ? ' on' : '')} aria-hidden="true" />
                  {p.connected ? 'Đang trực tuyến' : 'Mất kết nối'}
                </span>
              </span>
              {host ? (
                <span className="badge badge-info">Chủ phòng</span>
              ) : (
                <div className="lobby-seat-tools">
                  <span className={'badge' + (p.ready ? ' badge-ok' : '')}>{p.ready ? '✓ Sẵn sàng' : 'Chưa sẵn sàng'}</span>
                  {isHost && p.userId !== myId && (
                    <>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        title="Chuyển quyền chủ phòng"
                        onClick={() => send('room.transfer_host', { targetUserId: p.userId })}
                      >
                        👑
                      </button>
                      <button
                        type="button"
                        className="btn btn-small btn-ghost"
                        title="Mời ra khỏi phòng"
                        onClick={() => send('room.kick', { targetUserId: p.userId })}
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {Array.from({ length: empty }, (_, i) => (
          <li key={'e' + i} className="lobby-seat lobby-seat-empty">
            <span className="lobby-avatar-empty" aria-hidden="true">+</span>
            Ghế trống
          </li>
        ))}
      </ul>

      {settings.length > 0 && (
        <dl className="settings lobby-settings">
          {settings.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      )}

      <div className="lobby-action">
        {spectator || !mine ? (
          <p className="muted">👁 Bạn đang xem với tư cách khán giả.</p>
        ) : isHost ? (
          <>
            <button type="button" className="btn btn-primary lobby-cta" disabled={block != null} aria-describedby="lobby-hint" onClick={() => send('room.start', {})}>
              ▶ Bắt đầu
            </button>
            <p id="lobby-hint" className="muted small">{block ?? 'Mọi người đã sẵn sàng.'}</p>
          </>
        ) : (
          <>
            <button type="button" className={'btn lobby-cta' + (mine.ready ? '' : ' btn-primary')} onClick={() => send('room.ready', { ready: !mine.ready })}>
              {mine.ready ? 'Huỷ sẵn sàng' : '✓ Sẵn sàng'}
            </button>
            <p className="muted small">{mine.ready ? 'Chờ chủ phòng bắt đầu…' : 'Bấm sẵn sàng để chủ phòng có thể bắt đầu.'}</p>
          </>
        )}
      </div>
    </section>
  );
});

/** Memoised so chat/reaction updates (which re-render RoomInner) don't re-render the board. */
const BoardSlot = memo(function BoardSlot({
  Board,
  send,
  outcome,
  ...props
}: Omit<GameViewProps, 'sendAction'> & {
  Board: ComponentType<GameViewProps>;
  send: Send;
  outcome?: { winnerIds?: string[] } | null;
}) {
  const sendAction = useCallback((action: unknown) => void send('game.action', { action }), [send]);
  const playerIds = useMemo(
    () => [...props.room.players].sort((a, b) => a.seatNo - b.seatNo).map((p) => p.userId),
    [props.room.players],
  );
  useGameSfx({
    disabled: props.room.gameCode === 'uno',
    myUserId: props.myUserId,
    playerIds,
    publicState: props.publicState,
    outcome,
  });
  return (
    <GameErrorBoundary resetKey={props.room.matchId ?? props.room.roomId}>
      <Board {...props} sendAction={sendAction} />
    </GameErrorBoundary>
  );
});

const PlayersStrip = memo(function PlayersStrip({ room, myId }: { room: RoomView; myId: string }) {
  const players = [...room.players].sort((a, b) => a.seatNo - b.seatNo);
  return (
    <ul className="room-players" aria-label="Người chơi">
      {players.map((p) => (
        <li key={p.userId} className={'room-player' + (p.connected ? '' : ' is-offline') + (p.userId === myId ? ' is-me' : '')}>
          <span className={'dot' + (p.connected ? ' on' : '')} aria-hidden="true" />
          <span className="room-player-name">{p.displayName}{p.userId === myId ? ' (bạn)' : ''}</span>
          {p.userId === room.hostUserId && <span title="Chủ phòng" aria-label="Chủ phòng">👑</span>}
          {!p.connected && <span className="sr-only">Mất kết nối</span>}
        </li>
      ))}
      {room.spectatorCount > 0 && <li className="room-player room-player-spec">👁 {room.spectatorCount} khán giả</li>}
    </ul>
  );
});

/** Own component so the once-a-second tick re-renders only this. */
function Countdown({ deadline, clockOffset }: { deadline: number; clockOffset: number }) {
  const secs = useCountdown(deadline, clockOffset) ?? 0;
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  return (
    <span className={'room-clock' + (secs <= 10 ? ' is-urgent' : '')} role="timer" aria-label={`Còn ${secs} giây`}>
      ⏱ {mm}:{ss}
    </span>
  );
}

const CHANNEL_NAMES: Record<string, string> = { all: 'Chung', wolves: '🐺 Sói', dead: '💀 Người chết' };

const Chat = memo(function Chat({ chat, send, visible }: { chat: ChatMsg[]; send: Send; visible: boolean }) {
  const [channel, setChannel] = useState('all');
  const [text, setText] = useState('');
  const channels = useMemo(() => ['all', ...new Set(chat.map((m) => m.channel).filter((c) => c !== 'all'))], [chat]);
  const msgs = chat.filter((m) => m.channel === channel);
  const log = useRef<HTMLDivElement>(null);
  // Scroll only the chat box, only on a new message: scrollIntoView here scrolled the whole page on every game update.
  // `visible` re-runs it when the mobile tab shows the chat again (scrollTop does nothing while display:none).
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [msgs.length, channel, visible]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (send('chat.send', { text: t, channel })) setText('');
  }

  return (
    <aside className="card chat" aria-label="Trò chuyện">
      <div className="chat-head">
        <strong>Trò chuyện</strong>
      </div>
      {channels.length > 1 && (
        <div className="tabs" role="tablist">
          {channels.map((c) => (
            <button key={c} role="tab" aria-selected={c === channel} className={'tab' + (c === channel ? ' active' : '')} onClick={() => setChannel(c)}>
              {CHANNEL_NAMES[c] ?? c}
            </button>
          ))}
        </div>
      )}
      <div className="chat-log" aria-live="polite" ref={log}>
        {msgs.length === 0 && <p className="muted small">Chưa có tin nhắn.</p>}
        {msgs.map((m) => (
          <p key={m.id} className="chat-msg"><strong>{m.displayName}:</strong> {m.text}</p>
        ))}
      </div>
      <form className="row chat-form" onSubmit={submit}>
        <input aria-label="Tin nhắn" placeholder="Nhắn tin…" value={text} maxLength={MAX_CHAT_LENGTH} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-small btn-primary">Gửi</button>
      </form>
    </aside>
  );
});

function InviteFriendsModal({ room, title, onClose }: { room: RoomView; title: string; onClose: () => void }) {
  const [friends, setFriends] = useState<{ userId: string; displayName: string; username: string; avatarKey: string | null }[] | null>(null);
  const [sent, setSent] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void api<{ friends: { userId: string; displayName: string; username: string; avatarKey: string | null }[] }>('/me/friends', { noAuthRedirect: true })
      .then((d) => setFriends(d.friends ?? []))
      .catch(() => setFriends([]));
  }, []);

  async function invite(uid: string, name: string) {
    try {
      await api(`/rooms/${encodeURIComponent(room.roomId)}/invite`, { method: 'POST', body: { receiverId: uid } });
      setSent((prev) => ({ ...prev, [uid]: true }));
      toast(`Đã gửi lời mời tới ${name}!`, 'info');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không gửi được lời mời');
    }
  }

  return (
    <Modal title="Mời bạn bè vào phòng" onClose={onClose}>
      <div className="row" style={{ marginBottom: 14 }}>
        <button type="button" className="btn btn-small btn-gold" onClick={() => void copyText(roomLink(room), `Đã sao chép link mời (mã ${room.roomCode})`)}>
          🔗 Sao chép link phòng
        </button>
        <button type="button" className="btn btn-small btn-ghost" onClick={() => void shareRoom(room, title)}>
          📤 Chia sẻ nhanh
        </button>
      </div>
      <h3 style={{ margin: '0 0 8px' }}>Mời từ danh sách bạn bè</h3>
      {friends === null ? (
        <p className="muted small">Đang tải danh sách bạn bè…</p>
      ) : friends.length === 0 ? (
        <p className="muted small">Chưa có bạn bè nào. Gửi link phòng ở trên để rủ bạn vào bàn!</p>
      ) : (
        <ul className="list" style={{ marginBottom: 0 }}>
          {friends.map((f) => {
            const alreadyIn = room.players.some((p) => p.userId === f.userId);
            return (
              <li key={f.userId} className="list-item">
                <Avatar name={f.displayName} avatarKey={f.avatarKey} size={32} />
                <div>
                  <strong>{f.displayName}</strong>
                  <div className="muted small">@{f.username}</div>
                </div>
                {alreadyIn ? (
                  <span className="badge badge-ok">Trong phòng</span>
                ) : sent[f.userId] ? (
                  <span className="badge badge-info">Đã mời</span>
                ) : (
                  <button type="button" className="btn btn-small btn-primary" onClick={() => void invite(f.userId, f.displayName)}>
                    Mời
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

function Outcome({ s, room, myId, title: gameTitle, onLeave }: { s: RoomSocketState & { send: Send }; room: RoomView; myId: string; title: string; onLeave: () => void }) {
  const [hidden, setHidden] = useState<string | null>(null);
  const o = s.outcome!;
  if (hidden === o.matchId) return <button className="btn btn-primary outcome-reopen" onClick={() => setHidden(null)}>🏆 Xem kết quả</button>;
  const name = (uid: string) => room.players.find((p) => p.userId === uid)?.displayName ?? 'Người chơi';
  const isWin = o.status === 'WIN' && o.winnerIds.includes(myId);
  const title = o.status === 'DRAW' ? '🤝 Hòa!' : isWin ? '🏆 Bạn thắng!' : s.you?.role === 'spectator' ? '🏁 Ván đấu kết thúc' : '😔 Bạn thua';
  const isHost = room.hostUserId === myId;
  return (
    <Modal title="Kết thúc ván" onClose={() => setHidden(o.matchId)}>
      <div className={'outcome-hero' + (isWin ? ' win' : '')}>
        <p className="outcome-title" role="status">{title}</p>
        {o.status === 'WIN' && (
          <p className="outcome-winners">
            Người thắng: <strong>{o.winnerIds.map(name).join(', ')}</strong>
          </p>
        )}
        {o.reason && <p className="muted small">{reasonText(o.reason)}</p>}
      </div>
      {o.scores && (
        <>
          <h3 className="outcome-scores-title">Bảng điểm</h3>
          <ol className="list outcome-scores">
            {Object.entries(o.scores)
              .sort((a, b) => b[1] - a[1])
              .map(([uid, sc], i) => (
                <li key={uid} className={'list-item' + (o.winnerIds.includes(uid) ? ' outcome-winner-row' : '') + (uid === myId ? ' is-me' : '')}>
                  <span className="outcome-rank" aria-label={`Hạng ${i + 1}`}>{i + 1}</span>
                  <span className="outcome-name">{o.winnerIds.includes(uid) ? '👑 ' : ''}{name(uid)}{uid === myId ? ' (bạn)' : ''}</span>
                  <strong className="outcome-score">{sc}</strong>
                </li>
              ))}
          </ol>
        </>
      )}
      <div className="outcome-actions">
        {isHost ? (
          <>
            <button className="btn btn-primary" onClick={() => s.send('room.rematch', { instant: true })}>⚡ Chơi ngay ván mới</button>
            <button className="btn" onClick={() => s.send('room.rematch', { instant: false })}>🪑 Về phòng chờ</button>
          </>
        ) : (
          <div className="outcome-wait">
            <span className="muted small">⏳ Chờ chủ phòng mở ván mới… (bạn vẫn ở trong phòng)</span>
          </div>
        )}
        <div className="row space-between">
          <button
            className="btn btn-ghost btn-small"
            onClick={() =>
              void copyText(
                `${title} (${gameTitle}) — Chơi cùng mình tại ${location.origin}/play/?game=${encodeURIComponent(room.gameCode)}`,
                'Đã sao chép kết quả ván đấu!',
              )
            }
          >
            🔗 Chia sẻ kết quả
          </button>
          <button className="btn btn-ghost btn-small" onClick={() => setHidden(o.matchId)}>👁 Xem lại bàn</button>
          <button className="btn btn-ghost btn-small" onClick={onLeave}>🚪 Rời phòng</button>
        </div>
      </div>
    </Modal>
  );
}

'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { memo, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MAX_CHAT_LENGTH, type RoomView } from '@gp/shared/protocol';
import { GAME_VIEWS, prefetchGameView } from '@/games';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { fetchGamesCached, gameName, loginUrl, type GameInfo } from '@/lib/api';
import { describeSettings, reasonText } from '@/lib/settings';
import { useRoomSocket, type ChatMsg, type RoomSocketState } from '@/lib/room-socket';
import { useMe } from '@/lib/useMe';

export default function RoomPage() {
  return (
    <Shell wide>
      <RoomInner />
    </Shell>
  );
}

const CONN_TEXT = { connecting: 'Đang kết nối…', reconnecting: 'Mất kết nối, đang kết nối lại…', open: '', closed: 'Đã ngắt kết nối' };

function RoomInner() {
  const router = useRouter();
  const id = useSearchParams().get('id');
  const me = useMe();
  const [spectate, setSpectate] = useState(false);
  const s = useRoomSocket(me && id ? id : null, spectate);
  const [games, setGames] = useState<GameInfo[]>();
  useEffect(() => {
    void fetchGamesCached().then(setGames);
  }, []);

  useEffect(() => {
    if (me === null) location.href = loginUrl();
  }, [me]);
  useEffect(() => {
    if (s.lastError) toast(s.lastError.message);
  }, [s.lastError]);

  useEffect(() => {
    if (s.status !== 'open' || !s.room || s.room.status !== 'WAITING') return;
    const { gameCode } = s.room;
    prefetchGameView(gameCode);
    prefetchGameNestAssets(gameCode);
  }, [s.status, s.room?.roomId, s.room?.gameCode, s.room?.status]);

  if (!id) return <Notice text="Thiếu mã phòng." />;
  if (!me) return <p className="muted">Đang tải…</p>;

  if (s.fatal) {
    const canSpectate = !spectate && s.fatal.code !== 'ROOM_CLOSED' && s.fatal.code !== 'NOT_FOUND' && s.fatal.code !== 'ROOM_NOT_FOUND';
    return (
      <Notice text={s.fatal.message}>
        {canSpectate && <button className="btn" onClick={() => setSpectate(true)}>Vào xem (khán giả)</button>}
      </Notice>
    );
  }
  if (!s.room) return <p className="muted">{CONN_TEXT[s.status] || 'Đang tải phòng…'}</p>;

  const room = s.room;
  const spectator = s.you?.role === 'spectator';
  const leave = () => {
    s.leave();
    router.push('/');
  };
  const inGame = room.status !== 'WAITING' && s.publicState != null;
  const Board = GAME_VIEWS[room.gameCode];

  return (
    <div className="room">
      {s.status !== 'open' && <div className="banner">{CONN_TEXT[s.status]}</div>}
      <div className="room-bar">
        <div>
          <h1 className="room-title">{gameName(room.gameCode, games)}</h1>
          <span className="muted small">Mã phòng <span className="mono">{room.roomCode}</span></span>
          {spectator && <span className="badge badge-info">Khán giả</span>}
          {room.spectatorCount > 0 && <span className="muted small"> · 👁 {room.spectatorCount}</span>}
        </div>
        <div className="row">
          <InviteButton room={room} />
          <button className="btn btn-ghost btn-small" onClick={leave}>Rời phòng</button>
        </div>
      </div>

      <div className="room-body">
        <div className="room-main">
          {inGame && Board ? (
            <Board
              room={room}
              myUserId={me.id}
              spectator={spectator}
              publicState={s.publicState}
              privateState={s.privateState}
              deadline={s.deadline}
              clockOffset={s.clockOffset}
              sendAction={(action) => s.send('game.action', { action })}
            />
          ) : inGame ? (
            <p className="error">Trò chơi này chưa có giao diện.</p>
          ) : room.status === 'WAITING' ? (
            <Lobby room={room} myId={me.id} spectator={spectator} send={s.send} />
          ) : (
            <p className="muted">Đang tải ván chơi…</p>
          )}
        </div>
        <Chat chat={s.chat} send={s.send} />
      </div>

      {s.outcome && <Outcome s={s} room={room} myId={me.id} onLobby={leave} />}
    </div>
  );
}

function Notice({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <section className="card narrow">
      <p>{text}</p>
      <div className="row">
        {children}
        <Link className="btn btn-primary" href="/">Về sảnh</Link>
      </div>
    </section>
  );
}

function InviteButton({ room }: { room: RoomView }) {
  async function copy() {
    const link = `${location.origin}/room/?id=${encodeURIComponent(room.roomId)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast(`Đã sao chép link mời (mã ${room.roomCode})`, 'info');
    } catch {
      toast(`Mã phòng: ${room.roomCode}`, 'info');
    }
  }
  return <button className="btn btn-small" onClick={copy}>📋 Mời bạn</button>;
}

type Send = ReturnType<typeof useRoomSocket>['send'];

function Lobby({ room, myId, spectator, send }: { room: RoomView; myId: string; spectator: boolean; send: Send }) {
  const players = [...room.players].sort((a, b) => a.seatNo - b.seatNo);
  const mine = players.find((p) => p.userId === myId);
  const isHost = room.hostUserId === myId;
  const empty = Math.max(0, room.maxPlayers - players.length);
  return (
    <section className="card">
      <h2>Phòng chờ ({players.length}/{room.maxPlayers})</h2>
      <ul className="seats">
        {players.map((p) => (
          <li key={p.userId} className={'seat' + (p.ready ? ' ready' : '') + (p.connected ? '' : ' offline')}>
            <span className={'dot' + (p.connected ? ' on' : '')} title={p.connected ? 'Đang kết nối' : 'Mất kết nối'} />
            <span className="seat-name">{p.displayName}{p.userId === myId ? ' (bạn)' : ''}</span>
            {p.isHost && <span className="badge" title="Chủ phòng">👑</span>}
            <span className={'badge' + (p.ready ? ' badge-ok' : '')}>{p.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}</span>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => <li key={'e' + i} className="seat seat-empty">Ghế trống</li>)}
      </ul>
      <dl className="settings">
        {describeSettings(room.gameCode, room.settings).map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <div className="row">
        {mine && !spectator && (
          <button className={'btn' + (mine.ready ? '' : ' btn-primary')} onClick={() => send('room.ready', { ready: !mine.ready })}>
            {mine.ready ? 'Huỷ sẵn sàng' : 'Sẵn sàng'}
          </button>
        )}
        {isHost && <button className="btn btn-primary" onClick={() => send('room.start', {})}>Bắt đầu</button>}
        {!isHost && <span className="muted small">Chờ chủ phòng bắt đầu…</span>}
      </div>
    </section>
  );
}

const CHANNEL_NAMES: Record<string, string> = { all: 'Chung', wolves: '🐺 Sói', dead: '💀 Người chết' };

const Chat = memo(function Chat({ chat, send }: { chat: ChatMsg[]; send: Send }) {
  const [channel, setChannel] = useState('all');
  const [text, setText] = useState('');
  const channels = useMemo(() => ['all', ...new Set(chat.map((m) => m.channel).filter((c) => c !== 'all'))], [chat]);
  const msgs = chat.filter((m) => m.channel === channel);
  const log = useRef<HTMLDivElement>(null);
  // Scroll only the chat box, only on a new message: scrollIntoView here scrolled the whole page on every game update.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [msgs.length, channel]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (send('chat.send', { text: t, channel })) setText('');
  }

  return (
    <aside className="card chat">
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
      <form className="row" onSubmit={submit}>
        <input aria-label="Tin nhắn" placeholder="Nhắn tin…" value={text} maxLength={MAX_CHAT_LENGTH} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-small btn-primary">Gửi</button>
      </form>
    </aside>
  );
});

function Outcome({ s, room, myId, onLobby }: { s: RoomSocketState & { send: Send }; room: RoomView; myId: string; onLobby: () => void }) {
  const [hidden, setHidden] = useState<string | null>(null);
  const o = s.outcome!;
  if (hidden === o.matchId) return <button className="btn btn-primary outcome-reopen" onClick={() => setHidden(null)}>Xem kết quả</button>;
  const name = (uid: string) => room.players.find((p) => p.userId === uid)?.displayName ?? 'Người chơi';
  const title = o.status === 'DRAW' ? 'Hòa!' : o.winnerIds.includes(myId) ? '🎉 Bạn thắng!' : s.you?.role === 'spectator' ? 'Ván đấu kết thúc' : 'Bạn thua';
  return (
    <Modal title="Kết thúc ván" onClose={() => setHidden(o.matchId)}>
      <h2 className="outcome-title">{title}</h2>
      {o.status === 'WIN' && <p>Thắng: <strong>{o.winnerIds.map(name).join(', ')}</strong></p>}
      {o.reason && <p className="muted">{reasonText(o.reason)}</p>}
      {o.scores && (
        <ul className="list">
          {Object.entries(o.scores).map(([uid, sc]) => <li key={uid} className="list-item"><span>{name(uid)}</span><span>{sc}</span></li>)}
        </ul>
      )}
      <div className="row">
        {room.hostUserId === myId ? (
          <button className="btn btn-primary" onClick={() => s.send('room.rematch', {})}>Chơi lại</button>
        ) : (
          <span className="muted small">Chờ chủ phòng mở ván mới…</span>
        )}
        <button className="btn" onClick={onLobby}>Về sảnh</button>
      </div>
    </Modal>
  );
}

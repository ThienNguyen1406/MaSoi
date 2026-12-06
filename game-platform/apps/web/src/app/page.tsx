'use client';
import Link from 'next/link';
import { GameIcon } from '@/components/GameIcon';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fetchGamesCached, GAME_DEFAULTS, fmtTime, gameName, type GameInfo, type Page, type RoomListItem } from '@/lib/api';
import { prefetchGameView } from '@/games';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { DMark } from '@/components/DMark';

type Category = 'all' | 'board' | 'cards' | 'party' | 'puzzle';
const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'board', label: 'Cờ & bàn' },
  { id: 'cards', label: 'Bài & lá' },
  { id: 'party', label: 'Tiệc vui' },
  { id: 'puzzle', label: 'Trí tuệ' },
];

const CODES: Record<Exclude<Category, 'all'>, Set<string>> = {
  board: new Set(['caro', 'chess', 'chinesechess', 'checkers', 'connect4', 'reversi', 'go9', 'flightchess', 'ludo', 'oanquan', 'dotsandboxes', 'tictactoe', 'battleship', 'pool']),
  cards: new Set(['uno', 'tienlen', 'phom', 'maubinh', 'blackjack', 'texas', 'bigtwo', 'hearts', 'doudizhu', 'davinci', 'oldmaid', 'paodekuai', 'rummikub', 'sanguo', 'mahjong-cantonese', 'mahjong-sichuan', 'exploding-kittens', 'irokaruta']),
  party: new Set(['werewolf', 'undercover', 'liarsdice', 'liarsbar', 'truthdare', 'numberbomb', 'quizrace', 'baucua', 'gunnywars', 'drawguess']),
  puzzle: new Set(['game2048', 'minesweeper', 'sudoku', 'sheeptile', 'twentyfour', 'monopoly', 'maze', 'parabox', 'snakebattle', 'suikabattle']),
};

function categoryOf(code: string): Exclude<Category, 'all'> {
  return (Object.keys(CODES) as Exclude<Category, 'all'>[]).find((category) => CODES[category].has(code)) ?? 'party';
}

function warmGameAssets(code: string) {
  prefetchGameView(code);
  prefetchGameNestAssets(code);
}

const CATEGORY_NAME: Record<Exclude<Category, 'all'>, string> = {
  board: 'Cờ & bàn', cards: 'Bài & lá', party: 'Tiệc vui', puzzle: 'Trí tuệ',
};

export default function Home() {
  return <Shell><HomeInner /></Shell>;
}

function HomeInner() {
  const router = useRouter();
  const [games, setGames] = useState<GameInfo[]>(GAME_DEFAULTS);
  const [category, setCategory] = useState<Category>('all');
  const [filter, setFilter] = useState('');
  const [rooms, setRooms] = useState<RoomListItem[] | null>(null);
  const [roomsErr, setRoomsErr] = useState('');
  const [code, setCode] = useState('');
  const [joinErr, setJoinErr] = useState('');

  useEffect(() => void fetchGamesCached().then(setGames), []);

  const loadRooms = useCallback(async () => {
    setRoomsErr('');
    try {
      const q = filter ? '?gameCode=' + encodeURIComponent(filter) : '';
      const d = await api<Page<RoomListItem>>('/rooms' + q, { noAuthRedirect: true });
      setRooms(d.items ?? []);
    } catch (e) {
      setRooms([]);
      setRoomsErr(e instanceof ApiError && e.status === 401 ? 'Đăng nhập để xem phòng đang mở' : 'Không tải được danh sách phòng');
    }
  }, [filter]);

  useEffect(() => {
    void loadRooms();
    const timer = setInterval(loadRooms, 15000);
    return () => clearInterval(timer);
  }, [loadRooms]);

  const visibleGames = useMemo(
    () => games.filter((game) => category === 'all' || CODES[category].has(game.code)),
    [games, category],
  );

  async function join(e: FormEvent) {
    e.preventDefault();
    setJoinErr('');
    const roomCode = code.trim().toUpperCase();
    if (!roomCode) return;
    try {
      const d = await api<{ roomId: string }>('/rooms/by-code/' + encodeURIComponent(roomCode));
      router.push('/room/?id=' + encodeURIComponent(d.roomId));
    } catch (e) {
      setJoinErr(e instanceof ApiError ? e.message : 'Không tìm thấy phòng');
    }
  }

  return (
    <div className="home">
      <section className="home-hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-mark"><DMark /></span> Sảnh chơi của Làng Béo</div>
          <h1>Một bàn vui.<br /><span>Muôn cuộc chơi.</span></h1>
          <p>Gọi hội bạn vào bàn — từ một ván bài nhanh đến cả đêm Ma Sói. Chọn trò, tạo phòng, gửi mã là chơi được ngay.</p>
          <div className="hero-actions">
            <Link className="btn btn-primary hero-cta" href="#games">Chọn trò chơi <span aria-hidden>↓</span></Link>
            <span className="hero-note"><span className="live-indicator" /> {games.length} trò chơi · chơi cùng bạn bè</span>
          </div>
        </div>

        <div className="hero-table" aria-hidden="true">
          <span className="hero-orbit hero-orbit-outer" />
          <span className="hero-orbit hero-orbit-inner" />
          <span className="hero-star">✦</span>
          <span className="hero-table-label">BÀN CHƠI<br />MỞ CỬA</span>
          <span className="hero-table-caption">KẾT NỐI BẠN BÈ · CHIA SẺ NIỀM VUI</span>
        </div>
      </section>

      <section className="join-panel" aria-labelledby="join-heading">
        <div className="join-copy">
          <span className="join-icon" aria-hidden="true">↗</span>
          <div>
            <h2 id="join-heading">Bạn đã có mã phòng?</h2>
            <p>Nhập mã bạn bè gửi để vào bàn chơi ngay.</p>
          </div>
        </div>
        <form className="join-form" onSubmit={join}>
          <label className="sr-only" htmlFor="room-code">Mã phòng</label>
          <input id="room-code" placeholder="Nhập mã phòng" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} className="code-input" />
          <button className="btn btn-primary" type="submit">Vào phòng <span aria-hidden>→</span></button>
        </form>
        {joinErr && <p className="error join-error" role="alert">{joinErr}</p>}
      </section>

      <section className="games-section" id="games">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CHỌN BÀN, GỌI BẠN</span>
            <h2>Hôm nay chơi gì?</h2>
          </div>
          <span className="section-count">{games.length} trò chơi</span>
        </div>

        <div className="game-filters" role="group" aria-label="Lọc thể loại trò chơi">
          {CATEGORIES.map((item) => (
            <button key={item.id} type="button" aria-pressed={category === item.id} className={'game-filter' + (category === item.id ? ' active' : '')} onClick={() => setCategory(item.id)}>
              {item.label}
              {item.id === 'all' && <span>{games.length}</span>}
            </button>
          ))}
        </div>

        <div className="hub-games-grid">
          {visibleGames.map((game) => {
            const kind = categoryOf(game.code);
            return (
              <article key={game.code} className={'hub-game-card hub-game-' + kind} onMouseEnter={() => warmGameAssets(game.code)} onFocusCapture={() => warmGameAssets(game.code)}>
                <div className="hub-game-art">
                  <span className="hub-game-category">{CATEGORY_NAME[kind]}</span>
                  <GameIcon code={game.code} />
                  <span className="hub-game-spark" aria-hidden="true">✦</span>
                </div>
                <div className="hub-game-copy">
                  <h3>{game.name}</h3>
                  <p className="hub-game-description">{game.description || 'Mời bạn bè cùng vào bàn chơi.'}</p>
                  <div className="hub-game-footer">
                    <span>{game.minPlayers === game.maxPlayers ? `${game.minPlayers} người` : `${game.minPlayers}–${game.maxPlayers} người`}</span>
                    <Link href={'/create/?game=' + encodeURIComponent(game.code)} aria-label={`Tạo phòng ${game.name}`}>Tạo bàn <span aria-hidden>↗</span></Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rooms-section" aria-labelledby="rooms-heading">
        <div className="section-heading rooms-heading">
          <div>
            <span className="eyebrow">CÙNG VÀO BÀN</span>
            <h2 id="rooms-heading">Phòng đang chờ</h2>
          </div>
          <div className="room-tools">
            <select aria-label="Lọc phòng theo trò chơi" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Tất cả trò chơi</option>
              {games.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
            </select>
            <button className="btn btn-ghost btn-refresh" onClick={loadRooms} aria-label="Tải lại danh sách phòng">↻</button>
          </div>
        </div>
        {roomsErr && <p className="muted rooms-message">{roomsErr}</p>}
        {rooms === null ? <p className="muted rooms-message">Đang tìm bàn chơi…</p> : !roomsErr && rooms.length === 0 ? (
          <div className="rooms-empty"><span aria-hidden="true">☾</span><div><strong>Chưa có bàn nào đang chờ</strong><p>Tạo một phòng mới rồi mời bạn bè vào chơi nhé.</p></div></div>
        ) : rooms && rooms.length > 0 ? (
          <ul className="room-list">
            {rooms.map((room) => (
              <li key={room.roomId} className="room-card">
                <GameIcon code={room.gameCode} />
                <div className="room-card-copy">
                  <strong>{gameName(room.gameCode, games)}</strong>
                  <span>Chủ phòng {room.hostName} · {fmtTime(room.createdAt)}</span>
                </div>
                <span className="room-code">{room.roomCode}</span>
                <span className="room-capacity">{room.playerCount}<i>/</i>{room.maxPlayers}</span>
                <Link className="btn btn-small" href={'/room/?id=' + encodeURIComponent(room.roomId)}>Tham gia <span aria-hidden>→</span></Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <footer className="home-footer"><DMark /> Cổng Game Làng Béo <i>·</i> Chơi vui, chơi cùng nhau.</footer>
    </div>
  );
}

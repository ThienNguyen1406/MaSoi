'use client';
import Link from 'next/link';
import { GameIcon } from '@/components/GameIcon';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fetchGamesCached, GAME_DEFAULTS, fmtTime, gameName, type GameInfo, type Me, type Page, type RoomListItem } from '@/lib/api';
import { Modal } from '@/components/Modal';
import { setMe } from '@/lib/useMe';
import { prefetchGameView } from '@/games';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { DMark } from '@/components/DMark';
import './home.css';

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
  cards: new Set(['uno', 'tienlen', 'phom', 'maubinh', 'blackjack', 'domino', 'texas', 'bigtwo', 'hearts', 'doudizhu', 'davinci', 'oldmaid', 'paodekuai', 'rummikub', 'sanguo', 'mahjong-cantonese', 'mahjong-sichuan', 'exploding-kittens', 'irokaruta']),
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

const FEATURED = ['tienlen', 'uno', 'chinesechess', 'werewolf'];
const RECENT_KEY = 'gp:recent';

function readRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

/** Newest first, no duplicates, max 6. */
function pushRecent(code: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([code, ...readRecent().filter((c) => c !== code)].slice(0, 6)));
  } catch { /* storage blocked: recents are optional */ }
}

const CATEGORY_NAME: Record<Exclude<Category, 'all'>, string> = {
  board: 'Cờ & bàn', cards: 'Bài & lá', party: 'Tiệc vui', puzzle: 'Trí tuệ',
};

export default function Home() {
  return <Shell><HomeInner /></Shell>;
}

function HomeInner() {
  const router = useRouter();
  const [games, setGames] = useState<GameInfo[] | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [category, setCategory] = useState<Category>('all');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [rooms, setRooms] = useState<RoomListItem[] | null>(null);
  const [roomsErr, setRoomsErr] = useState('');
  const [code, setCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [guestPromptGame, setGuestPromptGame] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestErr, setGuestErr] = useState('');

  useEffect(() => {
    void fetchGamesCached().then(setGames);
    setRecent(readRecent());
  }, []);
  const gameList = games ?? GAME_DEFAULTS;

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

  const visibleGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!games) return [];
    return games.filter((game) => {
      if (category !== 'all' && !CODES[category].has(game.code)) return false;
      if (!q) return true;
      return game.name.toLowerCase().includes(q) || game.code.toLowerCase().includes(q) || (game.description ?? '').toLowerCase().includes(q);
    });
  }, [games, category, search]);

  const tablesByGame = useMemo(() => {
    const counts = new Map<string, number>();
    for (const room of rooms ?? []) counts.set(room.gameCode, (counts.get(room.gameCode) ?? 0) + 1);
    return counts;
  }, [rooms]);
  const featured = useMemo(() => (games ?? []).filter((g) => FEATURED.includes(g.code)), [games]);
  const recentGames = useMemo(() => recent.map((c) => games?.find((g) => g.code === c)).filter((g): g is GameInfo => Boolean(g)), [recent, games]);

  async function quickPlay(gameCode: string) {
    setQuickBusy(gameCode);
    pushRecent(gameCode);
    try {
      const res = await api<{ roomId: string }>('/rooms/quick-match', { body: { gameCode }, noAuthRedirect: true });
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setGuestPromptGame(gameCode);
        setGuestErr('');
      } else {
        setJoinErr(e instanceof ApiError ? e.message : 'Không thể ghép trận nhanh');
      }
    } finally {
      setQuickBusy(null);
    }
  }

  async function submitGuestQuickPlay(e: FormEvent) {
    e.preventDefault();
    if (!guestPromptGame) return;
    const displayName = guestName.trim();
    if (!displayName) return setGuestErr('Hãy nhập tên của bạn');
    setGuestErr('');
    setQuickBusy(guestPromptGame);
    try {
      const auth = await api<{ user: Me }>('/auth/guest', { body: { displayName } });
      setMe(auth.user);
      pushRecent(guestPromptGame);
      const res = await api<{ roomId: string }>('/rooms/quick-match', { body: { gameCode: guestPromptGame } });
      setGuestPromptGame(null);
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
    } catch (err) {
      setGuestErr(err instanceof ApiError ? err.message : 'Không thể vào chơi nhanh');
    } finally {
      setQuickBusy(null);
    }
  }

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

  function renderCard(game: GameInfo, featuredCard = false) {
    const kind = categoryOf(game.code);
    const tables = tablesByGame.get(game.code) ?? 0;
    return (
      <article key={game.code} className={'hub-game-card hub-game-' + kind + (featuredCard ? ' hub-game-featured' : '')} onMouseEnter={() => warmGameAssets(game.code)} onFocusCapture={() => warmGameAssets(game.code)}>
        <div className="hub-game-art">
          <span className="hub-game-category">{CATEGORY_NAME[kind]}</span>
          {tables > 0 && <span className="hub-game-tables"><span className="live-indicator" /> Đang có {tables} bàn</span>}
          <GameIcon code={game.code} />
          <span className="hub-game-spark" aria-hidden="true">✦</span>
        </div>
        <div className="hub-game-copy">
          <h3>{game.name}</h3>
          <p className="hub-game-description">{game.description || 'Mời bạn bè cùng vào bàn chơi.'}</p>
          <div className="hub-game-footer">
            <span>{game.minPlayers === game.maxPlayers ? `${game.minPlayers} người` : `${game.minPlayers}–${game.maxPlayers} người`}</span>
            <div className="hub-game-actions">
              <button
                type="button"
                className="btn-quick-play"
                disabled={quickBusy === game.code}
                onClick={() => quickPlay(game.code)}
                aria-label={`Chơi nhanh ${game.name}`}
              >
                {quickBusy === game.code ? 'Đang tìm…' : '⚡ Chơi nhanh'}
              </button>
              {/* The ::after of this link stretches over the whole card, so the card itself is clickable. */}
              <Link className="hub-game-link" href={'/create/?game=' + encodeURIComponent(game.code)} aria-label={`Tạo phòng ${game.name}`}>Tạo bàn <span aria-hidden>↗</span></Link>
            </div>
          </div>
        </div>
      </article>
    );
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
            <span className="hero-note"><span className="live-indicator" /> {gameList.length} trò chơi · chơi cùng bạn bè</span>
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

      {recentGames.length > 0 && (
        <section className="home-strip" aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="home-strip-title">Chơi gần đây</h2>
          <ul className="recent-list">
            {recentGames.map((g) => (
              <li key={g.code}>
                <Link className="recent-chip" href={'/create/?game=' + encodeURIComponent(g.code)} aria-label={`Tạo phòng ${g.name}`} onMouseEnter={() => warmGameAssets(g.code)}>
                  <GameIcon code={g.code} />
                  <span>{g.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(games === null || featured.length > 0) && (
        <section className="home-strip" aria-labelledby="featured-heading">
          <h2 id="featured-heading" className="home-strip-title">Nổi bật</h2>
          <div className="hub-games-grid featured-grid">
            {games === null ? Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} />) : featured.map((g) => renderCard(g, true))}
          </div>
        </section>
      )}

      <section className="games-section" id="games">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CHỌN BÀN, GỌI BẠN</span>
            <h2>Hôm nay chơi gì?</h2>
          </div>
          <span className="section-count">{gameList.length} trò chơi</span>
        </div>

        <div className="game-toolbar">
          <div className="game-filters" role="group" aria-label="Lọc thể loại trò chơi">
            {CATEGORIES.map((item) => (
              <button key={item.id} type="button" aria-pressed={category === item.id} className={'game-filter' + (category === item.id ? ' active' : '')} onClick={() => setCategory(item.id)}>
                {item.label}
                {item.id === 'all' && <span>{gameList.length}</span>}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="game-search"
            placeholder="🔍 Tìm trò chơi…"
            aria-label="Tìm trò chơi"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="hub-games-grid" aria-busy={games === null}>
          {games === null
            ? Array.from({ length: 8 }, (_, i) => <SkeletonCard key={i} />)
            : visibleGames.map((game) => renderCard(game))}
        </div>
        {games && visibleGames.length === 0 && <p className="muted rooms-message">Không tìm thấy trò chơi phù hợp.</p>}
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
              {gameList.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}
            </select>
            <button className="btn btn-ghost btn-refresh" onClick={loadRooms} aria-label="Tải lại danh sách phòng">↻</button>
          </div>
        </div>
        {roomsErr && <p className="muted rooms-message">{roomsErr}</p>}
        {rooms === null ? (
          <ul className="room-list" aria-busy="true" aria-label="Đang tìm bàn chơi">
            {Array.from({ length: 3 }, (_, i) => <li key={i} className="room-card sk-room"><span className="sk sk-icon" /><span className="sk sk-line" /><span className="sk sk-btn" /></li>)}
          </ul>
        ) : !roomsErr && rooms.length === 0 ? (
          <div className="rooms-empty"><span aria-hidden="true">☾</span><div><strong>Chưa có bàn nào đang chờ</strong><p>Tạo một phòng mới rồi mời bạn bè vào chơi nhé.</p></div></div>
        ) : rooms && rooms.length > 0 ? (
          <ul className="room-list">
            {rooms.map((room) => (
              <li key={room.roomId} className="room-card">
                <GameIcon code={room.gameCode} />
                <div className="room-card-copy">
                  <strong>{gameName(room.gameCode, gameList)}</strong>
                  <span>Chủ phòng {room.hostName} · {fmtTime(room.createdAt)}</span>
                </div>
                <span className="room-code">{room.roomCode}</span>
                <span className="room-capacity">{room.playerCount}<i>/</i>{room.maxPlayers}</span>
                <Link className="btn btn-small" href={'/room/?id=' + encodeURIComponent(room.roomId)} onClick={() => pushRecent(room.gameCode)} aria-label={`Tham gia phòng ${gameName(room.gameCode, gameList)} của ${room.hostName}`}>Tham gia <span aria-hidden>→</span></Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <footer className="home-footer"><DMark /> Cổng Game Làng Béo <i>·</i> Chơi vui, chơi cùng nhau.</footer>

      {guestPromptGame && (
        <Modal title="Chơi nhanh (Khách)" onClose={() => setGuestPromptGame(null)}>
          <p className="muted small">Nhập tên hiển thị để ghép vào bàn <strong>{gameName(guestPromptGame, gameList)}</strong> ngay lập tức.</p>
          <form className="form" onSubmit={submitGuestQuickPlay}>
            <label>
              Tên hiển thị
              <input placeholder="Ví dụ: Lan Anh" value={guestName} maxLength={30} onChange={(e) => setGuestName(e.target.value)} autoFocus />
            </label>
            {guestErr && <p className="error small">{guestErr}</p>}
            <button className="btn btn-primary" type="submit" disabled={Boolean(quickBusy)}>
              {quickBusy ? 'Đang ghép bàn…' : '⚡ Vào chơi ngay'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="hub-game-card sk-card" aria-hidden="true">
      <div className="hub-game-art"><span className="sk sk-icon" /></div>
      <div className="hub-game-copy">
        <span className="sk sk-line" />
        <span className="sk sk-line sk-short" />
        <span className="sk sk-line sk-short" />
      </div>
    </div>
  );
}

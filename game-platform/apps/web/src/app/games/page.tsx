'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { GameCard, GameCardSkeleton } from '@/components/hub/GameCard';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { prefetchGameView } from '@/games';
import { useQuickPlay } from '@/hooks/useQuickPlay';
import { api, gameName, invalidateGamesCache } from '@/lib/api';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { readRecent } from '@/lib/recent-games';
import { useGameCatalog } from '@/lib/use-games';
import { useMe } from '@/lib/useMe';

const TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'featured', label: 'Nổi bật' },
  { id: 'popular', label: 'Phổ biến' },
  { id: 'multi', label: 'Nhiều người' },
  { id: 'cards', label: 'Bài' },
  { id: 'strategy', label: 'Chiến thuật' },
  { id: 'casual', label: 'Giải trí' },
  { id: 'party', label: 'Tụ tập' },
  { id: 'friends', label: 'Bạn bè chơi' },
  { id: 'favorites', label: 'Yêu thích' },
  { id: 'recent', label: 'Gần đây' },
] as const;

const CARD_CODES = new Set(['uno', 'tienlen', 'phom', 'maubinh', 'blackjack', 'texas', 'bigtwo', 'hearts']);
const STRATEGY_CODES = new Set(['chess', 'chinesechess', 'caro', 'checkers', 'reversi', 'go9', 'oanquan', 'monopoly', 'mahjong-cantonese']);
const PARTY_CODES = new Set(['werewolf', 'undercover', 'truthdare', 'drawguess', 'exploding-kittens', 'liarsdice', 'baucua']);

function warm(code: string) {
  prefetchGameView(code);
  prefetchGameNestAssets(code);
}

export default function GamesPage() {
  return (
    <Shell>
      <GamesInner />
    </Shell>
  );
}

function GamesInner() {
  const me = useMe();
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';
  const sp = useSearchParams();
  const { games, gameList } = useGameCatalog();
  const [favOverrides, setFavOverrides] = useState<Record<string, boolean>>({});
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all');
  const [sort, setSort] = useState<'default' | 'popular' | 'active' | 'name'>('default');
  const [q, setQ] = useState('');
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [guestGame, setGuestGame] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestErr, setGuestErr] = useState('');
  const { quickPlay, guestQuickPlay, quickBusy } = useQuickPlay(setGuestGame);

  useEffect(() => {
    const initialQ = sp.get('q');
    if (initialQ) setQ(initialQ);
    setRecentCodes(readRecent());
  }, [sp]);

  const enriched = useMemo(
    () => gameList.map((g) => (g.code in favOverrides ? { ...g, isFavorite: favOverrides[g.code] } : g)),
    [gameList, favOverrides],
  );

  const filtered = useMemo(() => {
    let list = [...enriched];
    if (tab === 'featured') list = list.filter((g) => g.featured);
    if (tab === 'popular') list = list.sort((a, b) => (b.popularity ?? 0) + (b.activePlayers ?? 0) * 5 - ((a.popularity ?? 0) + (a.activePlayers ?? 0) * 5));
    if (tab === 'multi') list = list.filter((g) => g.minPlayers >= 2);
    if (tab === 'cards') list = list.filter((g) => g.category === 'cards' || CARD_CODES.has(g.code));
    if (tab === 'strategy') list = list.filter((g) => g.category === 'strategy' || STRATEGY_CODES.has(g.code));
    if (tab === 'casual') list = list.filter((g) => g.category === 'casual' || g.code === 'flightchess' || g.code === 'domino');
    if (tab === 'party') list = list.filter((g) => g.category === 'party' || PARTY_CODES.has(g.code));
    if (tab === 'friends') list = list.filter((g) => (g.friendsPlayed ?? 0) > 0);
    if (tab === 'favorites') list = list.filter((g) => g.isFavorite);
    if (tab === 'recent') list = list.filter((g) => g.lastPlayedAt != null || recentCodes.includes(g.code));

    const needle = q.trim().toLowerCase();
    if (needle) {
      list = list.filter(
        (g) =>
          g.name.toLowerCase().includes(needle) ||
          g.code.toLowerCase().includes(needle) ||
          (g.description ?? '').toLowerCase().includes(needle),
      );
    }

    if (sort === 'popular') list.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    if (sort === 'active') list.sort((a, b) => (b.activeRooms ?? 0) - (a.activeRooms ?? 0));
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    return list;
  }, [enriched, tab, q, sort, recentCodes]);

  async function toggleFavorite(code: string, next: boolean) {
    if (!member) return toast('Đăng nhập để lưu game yêu thích');
    setFavOverrides((prev) => ({ ...prev, [code]: next }));
    try {
      await api(`/me/favorites/${encodeURIComponent(code)}`, { method: next ? 'POST' : 'DELETE' });
      invalidateGamesCache();
    } catch {
      setFavOverrides((prev) => ({ ...prev, [code]: !next }));
      toast('Không cập nhật được yêu thích');
    }
  }

  async function submitGuest(e: FormEvent) {
    e.preventDefault();
    if (!guestGame) return;
    const err = await guestQuickPlay(guestGame, guestName.trim());
    if (err) setGuestErr(err);
    else setGuestGame(null);
  }

  return (
    <>
      <h1>Khám phá trò chơi</h1>
      <p className="page-lead">Chọn thể loại, tìm game yêu thích và bấm Chơi ngay để ghép bàn tức thì.</p>

      <div className="game-filters" role="tablist" aria-label="Lọc danh mục">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={'game-filter' + (tab === t.id ? ' active' : '')}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="games-toolbar" style={{ marginTop: 10 }}>
        <input
          className="games-search"
          type="search"
          placeholder="Tìm tên game (Tiến lên, UNO, Cờ vua, Ludo…)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Tìm trò chơi"
        />
        <select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="default">Mặc định</option>
          <option value="popular">Phổ biến nhất</option>
          <option value="active">Nhiều bàn nhất</option>
          <option value="name">Tên A → Z</option>
        </select>
      </div>

      <div className="hub-games-grid" aria-busy={games === null}>
        {games === null
          ? Array.from({ length: 12 }, (_, i) => <GameCardSkeleton key={i} />)
          : filtered.map((game) => (
              <GameCard
                key={game.code}
                game={game}
                quickBusy={quickBusy === game.code}
                onQuickPlay={quickPlay}
                onWarm={warm}
                onToggleFav={member ? toggleFavorite : undefined}
              />
            ))}
      </div>

      {games && filtered.length === 0 && (
        <div className="empty-hub" style={{ marginTop: 16 }}>
          <h2>Không thấy trò chơi phù hợp</h2>
          <p className="muted">Thử đổi tab danh mục hoặc xóa từ khóa tìm kiếm.</p>
          <button type="button" className="btn btn-small" onClick={() => { setTab('all'); setQ(''); }}>
            Xem tất cả trò chơi
          </button>
        </div>
      )}

      {guestGame && (
        <Modal title="Chơi nhanh (khách)" onClose={() => setGuestGame(null)}>
          <form className="form" onSubmit={submitGuest}>
            <p className="muted small">Ghép bàn {gameName(guestGame, gameList)}</p>
            <label>
              Tên hiển thị
              <input value={guestName} onChange={(e) => setGuestName(e.target.value)} required maxLength={30} />
            </label>
            {guestErr && <p className="error">{guestErr}</p>}
            <button className="btn btn-primary" type="submit" disabled={Boolean(quickBusy)}>Vào chơi</button>
          </form>
        </Modal>
      )}
    </>
  );
}

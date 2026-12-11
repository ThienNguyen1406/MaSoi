'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { GameIcon } from '@/components/GameIcon';
import { GameCard, GameCardSkeleton } from '@/components/hub/GameCard';
import { Modal } from '@/components/Modal';
import { HeroArt } from '@/components/hub/HeroArt';
import { HomeRail } from '@/components/platform/HomeRail';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { prefetchGameView } from '@/games';
import { useQuickPlay } from '@/hooks/useQuickPlay';
import { triggerRealtimeRefresh } from '@/hooks/useRealtime';
import {
  api,
  ApiError,
  fetchGamesCached,
  fmtRelative,
  fmtTime,
  GAME_DEFAULTS,
  gameName,
  invalidateGamesCache,
  LINEUP,
  type ActivityItem,
  type GameInfo,
  type LevelInfo,
  type OnlineFriend,
  type Page,
  type RoomListItem,
  type TournamentSummary,
} from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { pushRecent, readRecent } from '@/lib/recent-games';
import { useMe } from '@/lib/useMe';
import './home.css';

function warmGameAssets(code: string) {
  prefetchGameView(code);
  prefetchGameNestAssets(code);
}

const FEATURED_CODES = ['tienlen', 'uno', 'flightchess', 'chess', 'blackjack', 'monopoly'];

interface MissionItem {
  code: string;
  icon?: string;
  title: string;
  reward: number;
  goal: number;
  progress: number;
  claimed: boolean;
}

interface HomeFeedData {
  wallet: { balance: number; checkin: { claimed: boolean; streak: number; nextReward: number } } | null;
  rewards: { level: LevelInfo; missions: MissionItem[]; weeklyMissions: MissionItem[] } | null;
  rooms: RoomListItem[];
  activeRooms: RoomListItem[];
  activity: ActivityItem[];
  tournaments: TournamentSummary[];
  onlineFriends: OnlineFriend[];
}

interface HistoryItem {
  matchId: string;
  gameCode: string;
  createdAt: number;
  outcome?: string | null;
}

function activityCopy(ev: ActivityItem, games: GameInfo[]): string {
  const g = ev.gameCode ? gameName(ev.gameCode, games) : '';
  switch (ev.eventType) {
    case 'MATCH_WIN':
      return `vừa giành chiến thắng trong ván ${g || 'game'}${ev.metadata.ratingAfter ? ` (ELO ${ev.metadata.ratingAfter})` : ''}!`;
    case 'ACHIEVEMENT_UNLOCKED':
      return `đã mở khóa thành tựu "${String(ev.metadata.title ?? 'Mới')}" (+${Number(ev.metadata.reward ?? 0)} xu)`;
    case 'MISSION_COMPLETED':
      return `hoàn thành nhiệm vụ "${String(ev.metadata.title ?? '')}"`;
    case 'TOURNAMENT_CREATED':
      return `đã tạo giải đấu "${String(ev.metadata.title ?? '')}" (${g})`;
    case 'TOURNAMENT_WON':
      return `vô địch giải đấu "${String(ev.metadata.title ?? '')}" (+${Number(ev.metadata.reward ?? 0)} xu)!`;
    default:
      return `vừa có hoạt động mới${g ? ` trong ${g}` : ''}.`;
  }
}

export default function Home() {
  const [railState, setRailState] = useState<{
    rooms: RoomListItem[] | null;
    games: GameInfo[] | null;
    onlineFriends: OnlineFriend[];
    tournaments: TournamentSummary[];
  }>({ rooms: null, games: null, onlineFriends: [], tournaments: [] });

  return (
    <Shell
      rail={
        <HomeRail
          rooms={railState.rooms}
          games={railState.games}
          onlineFriends={railState.onlineFriends}
          tournaments={railState.tournaments}
        />
      }
    >
      <HomeInner onRailSync={setRailState} />
    </Shell>
  );
}

function HomeInner({
  onRailSync,
}: {
  onRailSync: (s: {
    rooms: RoomListItem[] | null;
    games: GameInfo[] | null;
    onlineFriends: OnlineFriend[];
    tournaments: TournamentSummary[];
  }) => void;
}) {
  const me = useMe();
  const router = useRouter();
  const [games, setGames] = useState<GameInfo[] | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [feed, setFeed] = useState<HomeFeedData | null>(null);
  const [publicRooms, setPublicRooms] = useState<RoomListItem[] | null>(null);
  const [publicTournaments, setPublicTournaments] = useState<TournamentSummary[]>([]);
  const [publicActivity, setPublicActivity] = useState<ActivityItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [code, setCode] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [joinState, setJoinState] = useState<'idle' | 'busy' | 'ok'>('idle');
  const [annOff, setAnnOff] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [claimBusy, setClaimBusy] = useState('');
  const [guestPromptGame, setGuestPromptGame] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestErr, setGuestErr] = useState('');

  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';
  const { quickPlay, guestQuickPlay, quickBusy, joinErr: quickErr } = useQuickPlay((c) => {
    setGuestPromptGame(c);
    setGuestErr('');
  });

  const loadAll = useCallback(async () => {
    const g = await fetchGamesCached();
    setGames(g);
    if (member) {
      try {
        const [f, h] = await Promise.all([
          api<HomeFeedData>('/feed/home', { noAuthRedirect: true }),
          api<Page<HistoryItem>>('/matches/history', { noAuthRedirect: true }).catch(() => ({ items: [], nextCursor: null })),
        ]);
        setFeed(f);
        setPublicRooms(f.rooms);
        setHistory(h.items ?? []);
        onRailSync({ rooms: f.rooms, games: g, onlineFriends: f.onlineFriends ?? [], tournaments: f.tournaments ?? [] });
        return;
      } catch {
        /* fall through to public load */
      }
    }
    const [r, t, a] = await Promise.all([
      api<Page<RoomListItem>>('/rooms', { noAuthRedirect: true }).catch(() => ({ items: [], nextCursor: null })),
      api<{ items: TournamentSummary[] }>('/tournaments', { noAuthRedirect: true }).catch(() => ({ items: [] })),
      api<{ items: ActivityItem[] }>('/activity?scope=global', { noAuthRedirect: true }).catch(() => ({ items: [] })),
    ]);
    setPublicRooms(r.items ?? []);
    setPublicTournaments(t.items ?? []);
    setPublicActivity(a.items ?? []);
    onRailSync({ rooms: r.items ?? [], games: g, onlineFriends: [], tournaments: t.items ?? [] });
  }, [member, onRailSync]);

  useEffect(() => {
    setRecent(readRecent());
    setAnnOff(localStorage.getItem('gp-ann-off'));
    void loadAll();
  }, [loadAll]);

  const rank = (c: string) => LINEUP.indexOf(c) + 1 || LINEUP.length + 1;
  const gameList = useMemo(
    () => [...(games ?? GAME_DEFAULTS.filter((g) => LINEUP.includes(g.code)))].sort((a, b) => rank(a.code) - rank(b.code)),
    [games],
  );

  const rooms = feed?.rooms ?? publicRooms;
  const tournaments = feed?.tournaments ?? publicTournaments;
  const activity = feed?.activity?.length ? feed.activity : publicActivity;
  const onlineFriends = feed?.onlineFriends ?? [];

  const tablesByGame = useMemo(() => {
    const counts = new Map<string, number>();
    for (const room of rooms ?? []) counts.set(room.gameCode, (counts.get(room.gameCode) ?? 0) + 1);
    return counts;
  }, [rooms]);

  const recentGames = useMemo(
    () => recent.map((c) => games?.find((g) => g.code === c)).filter((g): g is GameInfo => Boolean(g)),
    [recent, games],
  );

  const spotlight = useMemo(() => {
    const f = gameList.filter((g) => FEATURED_CODES.includes(g.code) || g.featured);
    return (f.length ? f : gameList).slice(0, 6);
  }, [gameList]);

  async function doCheckin() {
    setCheckinBusy(true);
    try {
      const res = await api<{ reward: number; balance: number; checkin: { claimed: boolean; streak: number; nextReward: number } }>('/me/checkin', { method: 'POST' });
      toast(res.reward ? `Điểm danh thành công! +${res.reward} xu` : 'Hôm nay bạn đã điểm danh rồi', 'info');
      trackEvent('reward_claimed', { meta: { kind: 'checkin', reward: res.reward } });
      triggerRealtimeRefresh();
      await loadAll();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không điểm danh được');
    } finally {
      setCheckinBusy(false);
    }
  }

  async function claimMission(missionCode: string) {
    setClaimBusy(missionCode);
    try {
      const res = await api<{ reward: number }>(`/me/rewards/${missionCode}/claim`, { method: 'POST' });
      if (res.reward) {
        toast(`Nhận +${res.reward} xu thưởng!`, 'info');
        trackEvent('reward_claimed', { meta: { kind: 'mission', code: missionCode, reward: res.reward } });
        triggerRealtimeRefresh();
      }
      await loadAll();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không nhận được thưởng');
    } finally {
      setClaimBusy('');
    }
  }

  async function reactActivity(activityId: string, reaction: 'LIKE' | 'FIRE' | 'CLAP') {
    if (!member) {
      router.push('/login/?next=/');
      return;
    }
    try {
      await api(`/activity/${activityId}/react`, { method: 'POST', body: { reaction } });
      await loadAll();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không thể thả cảm xúc');
    }
  }

  async function toggleFavorite(gameCode: string, next: boolean) {
    if (!member) {
      router.push('/login/?next=/');
      return;
    }
    try {
      await api(`/me/favorites/${encodeURIComponent(gameCode)}`, { method: next ? 'POST' : 'DELETE' });
      invalidateGamesCache();
      setGames((prev) => prev?.map((g) => (g.code === gameCode ? { ...g, isFavorite: next } : g)) ?? null);
    } catch {
      toast('Không cập nhật được yêu thích');
    }
  }

  async function join(e: FormEvent) {
    e.preventDefault();
    setJoinErr('');
    const roomCode = code.trim().toUpperCase();
    if (!roomCode) return;
    setJoinState('busy');
    try {
      const d = await api<{ roomId: string }>('/rooms/by-code/' + encodeURIComponent(roomCode));
      setJoinState('ok');
      router.push('/room/?id=' + encodeURIComponent(d.roomId));
    } catch (e) {
      setJoinState('idle');
      setJoinErr(e instanceof ApiError ? e.message : 'Không tìm thấy phòng');
    }
  }

  async function submitGuestQuickPlay(e: FormEvent) {
    e.preventDefault();
    if (!guestPromptGame) return;
    const name = guestName.trim();
    if (!name) return setGuestErr('Hãy nhập tên hiển thị');
    const err = await guestQuickPlay(guestPromptGame, name);
    if (err) setGuestErr(err);
    else setGuestPromptGame(null);
  }

  const level = feed?.rewards?.level;
  const dailyMissions = feed?.rewards?.missions?.slice(0, 3) ?? [];
  const heroGame = recentGames[0]?.code ?? spotlight[0]?.code ?? 'tienlen';
  const openTournament = tournaments.find((t) => t.status === 'REGISTRATION');

  return (
    <div className="home feed">
      {openTournament && annOff !== openTournament.id && (
        <div className="home-announce" role="status">
          <Link href={'/tournaments/?id=' + encodeURIComponent(openTournament.id)}>
            🏆 Giải “{openTournament.title}” đang mở đăng ký, vào xem và tham gia
          </Link>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => {
              localStorage.setItem('gp-ann-off', openTournament.id);
              setAnnOff(openTournament.id);
            }}
          >
            ×
          </button>
        </div>
      )}

      <section className="home-hero" aria-labelledby="welcome-title">
        <div className="home-hero-copy">
          {me && (
            <div className="home-hero-who">
              <Avatar name={me.displayName} avatarKey={me.avatarKey} size={44} />
              {level && <span className="badge badge-gold">Lv.{level.level}</span>}
            </div>
          )}
          <h1 id="welcome-title">{me ? `Chào ${me.displayName}` : 'Chơi ngay cùng hội bạn'}</h1>
          <p className="home-hero-sub">
            {me
              ? 'Ghép bàn siêu tốc, thách đấu bạn bè và nhận xu mỗi ngày.'
              : 'Đăng nhập một lần — lưu thành tích, kết bạn, nhận thưởng xu.'}
          </p>
          <form className="home-hero-join" onSubmit={join}>
            <label className="sr-only" htmlFor="room-code">Mã phòng</label>
            <input
              id="room-code"
              placeholder="Nhập mã phòng..."
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={12}
              autoComplete="off"
              aria-invalid={Boolean(joinErr) || undefined}
            />
            <button className="btn hero-btn-join" type="submit" disabled={joinState !== 'idle'}>
              {joinState === 'busy' ? <span className="hero-spin" aria-hidden="true" /> : joinState === 'ok' ? <span className="hero-ok" aria-hidden="true">✓</span> : null}
              VÀO PHÒNG
            </button>
            <button type="button" className="btn hero-btn-play" disabled={Boolean(quickBusy)} onClick={() => quickPlay(heroGame)}>
              {quickBusy ? 'Đang ghép…' : '⚡ CHƠI NGAY'}
            </button>
          </form>
          {(joinErr || quickErr) && <p className="home-hero-error" role="alert">{joinErr || quickErr}</p>}
          {level && (
            <div className="home-hero-xp">
              <div className="row space-between small">
                <span>Kinh nghiệm</span>
                <span>{level.currentLevelXp}/{level.nextLevelXp} XP</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${level.progressPct}%` }} />
              </div>
            </div>
          )}
          {member && feed?.wallet && (
            <div className="feed-stats">
              <div className="feed-stat">
                <strong>🪙 {feed.wallet.balance.toLocaleString('vi-VN')}</strong>
                <span>Số dư xu</span>
              </div>
              <div className="feed-stat">
                <strong>🔥 {feed.wallet.checkin.streak} ngày</strong>
                <span>Chuỗi điểm danh</span>
              </div>
              {!feed.wallet.checkin.claimed ? (
                <button type="button" className="btn btn-gold" disabled={checkinBusy} onClick={() => void doCheckin()}>
                  {checkinBusy ? 'Đang nhận…' : `✓ Điểm danh +${feed.wallet.checkin.nextReward} xu`}
                </button>
              ) : (
                <Link href="/missions/" className="btn btn-ghost">🎯 Nhiệm vụ</Link>
              )}
            </div>
          )}
        </div>
        <div className="home-hero-art">
          <HeroArt />
          <span className="home-hero-badge">🎲 {gameList.length} trò chơi</span>
        </div>
      </section>

      {/* B. Continue Playing */}
      {((feed?.activeRooms?.length ?? 0) > 0 || (history && history.length > 0) || recentGames.length > 0) && (
        <section className="feed-section" aria-labelledby="continue-heading">
          <div className="feed-section-head">
            <div>
              <h2 id="continue-heading">Ván đang chơi &amp; gần đây</h2>
            </div>
            <Link href="/history/">Lịch sử đầy đủ →</Link>
          </div>
          {feed?.activeRooms && feed.activeRooms.length > 0 && (
            <div className="feed-continue" style={{ marginBottom: 12 }}>
              {feed.activeRooms.map((r) => (
                <Link key={r.roomId} href={'/room/?id=' + encodeURIComponent(r.roomId)} className="feed-continue-card is-live">
                  <GameIcon code={r.gameCode} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{gameName(r.gameCode, gameList)}</strong>
                    <div className="muted small">
                      <span className="live-indicator" aria-hidden="true" /> {r.status === 'PLAYING' ? 'Đang diễn ra' : 'Đang chờ'} · {r.playerCount}/{r.maxPlayers}
                    </div>
                  </div>
                  <span className="btn btn-small btn-primary">Tiếp tục</span>
                </Link>
              ))}
            </div>
          )}
          {recentGames.length > 0 && (
            <ul className="recent-list" style={{ marginBottom: history?.length ? 10 : 0 }}>
              {recentGames.map((g) => (
                <li key={g.code}>
                  <button
                    type="button"
                    className="recent-chip"
                    onClick={() => quickPlay(g.code)}
                    onMouseEnter={() => warmGameAssets(g.code)}
                  >
                    <GameIcon code={g.code} />
                    <span>{g.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {history && history.length > 0 && (
            <div className="feed-continue">
              {history.slice(0, 3).map((m) => (
                <Link key={m.matchId} href={'/play/?game=' + encodeURIComponent(m.gameCode)} className="feed-continue-card">
                  <GameIcon code={m.gameCode} />
                  <div>
                    <strong>{gameName(m.gameCode, gameList)}</strong>
                    <div className="muted small">
                      {m.outcome === 'WIN' ? '🏆 Thắng' : m.outcome === 'LOSS' ? 'Thua' : m.outcome === 'DRAW' ? 'Hòa' : 'Hoàn thành'} · {fmtTime(m.createdAt)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* D. Recommended & Featured Games */}
      <section className="feed-section" aria-labelledby="featured-heading">
        <div className="feed-section-head">
          <div>
            <h2 id="featured-heading">Trò chơi nổi bật</h2>
          </div>
          <Link href="/games/" className="home-more">Tất cả {gameList.length} trò chơi →</Link>
        </div>
        <div className="hub-games-grid featured-grid" aria-busy={games === null}>
          {games === null
            ? Array.from({ length: 6 }, (_, i) => <GameCardSkeleton key={i} />)
            : spotlight.map((game) => (
                <GameCard
                  key={game.code}
                  game={game}
                  featured
                  tables={tablesByGame.get(game.code) ?? game.activeRooms ?? 0}
                  quickBusy={quickBusy === game.code}
                  onQuickPlay={quickPlay}
                  onWarm={warmGameAssets}
                  onToggleFav={member ? toggleFavorite : undefined}
                />
              ))}
        </div>
      </section>

      {/* C. Friends Activity Feed */}
      <section className="feed-section home-community" aria-labelledby="activity-heading">
        <div className="feed-section-head">
          <div>
            <h2 id="activity-heading">Cộng đồng</h2>
          </div>
          <Link href="/friends/" className="home-more"><span className="online-dot" aria-hidden="true" /> Bạn bè ({onlineFriends.length} online)</Link>
        </div>
        {activity.length === 0 ? (
          <div className="rooms-empty">
            <span aria-hidden="true">✨</span>
            <div>
              <strong>Chưa có hoạt động gần đây</strong>
              <p>Chơi 1 ván, kết bạn hoặc mở khóa thành tựu để hiện trên bảng tin!</p>
            </div>
            <button type="button" className="btn btn-small btn-primary" onClick={() => quickPlay(heroGame)}>Chơi ngay</button>
          </div>
        ) : (
          <div className="activity-list">
            {activity.slice(0, 5).map((ev) => (
              <article key={ev.id} className="activity-card">
                <div className="activity-head">
                  <span className="avatar-ring"><Avatar name={ev.actorName} avatarKey={ev.actorAvatarKey} size={36} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Link href={'/profile/?u=' + encodeURIComponent(ev.actorUsername)} style={{ color: 'var(--cn-text-primary)', fontWeight: 700 }}>
                      {ev.actorName}
                    </Link>{' '}
                    <span className="muted small">{fmtRelative(ev.createdAt)}</span>
                    <p className="activity-body">{activityCopy(ev, gameList)}</p>
                  </div>
                  {ev.targetUrl && (
                    <Link href={ev.targetUrl} className="btn btn-small btn-ghost">Chơi ngay</Link>
                  )}
                </div>
                <div className="activity-actions">
                  {([
                    ['LIKE', '👍'],
                    ['FIRE', '🔥'],
                    ['CLAP', '👏'],
                  ] as const).map(([key, emoji]) => (
                    <button
                      key={key}
                      type="button"
                      className={'react-chip' + (ev.myReaction === key ? ' is-active' : '')}
                      onClick={() => void reactActivity(ev.id, key)}
                    >
                      {emoji} {ev.reactions[key] ?? 0}
                    </button>
                  ))}
                  {ev.actorUserId !== me?.id && ev.gameCode && (
                    <Link
                      href={`/leaderboard/?tab=challenges&opponent=${encodeURIComponent(ev.actorUserId)}&game=${encodeURIComponent(ev.gameCode)}`}
                      className="react-chip"
                      style={{ marginLeft: 'auto' }}
                    >
                      ⚔️ Thách đấu
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* E. Active Rooms */}
      <section className="feed-section" aria-labelledby="rooms-heading">
        <div className="feed-section-head">
          <div>
            <h2 id="rooms-heading">Phòng đang hoạt động</h2>
          </div>
          <Link href="/rooms/" className="home-more">Trình duyệt phòng →</Link>
        </div>
        {rooms === null ? (
          <p className="muted">Đang tải phòng…</p>
        ) : rooms.length === 0 ? (
          <div className="rooms-empty">
            <span aria-hidden="true">🪑</span>
            <div>
              <strong>Chưa có bàn nào đang mở</strong>
              <p>Mở bàn mới rồi gửi mã phòng cho bạn bè.</p>
            </div>
            <Link href="/create/" className="btn btn-small btn-primary">Mở bàn mới</Link>
          </div>
        ) : (
          <ul className="room-list">
            {rooms.slice(0, 5).map((room) => (
              <li key={room.roomId} className="room-card">
                <GameIcon code={room.gameCode} />
                <div className="room-card-copy">
                  <strong>
                    {gameName(room.gameCode, gameList)}
                    {room.accessMode === 'FRIENDS_ONLY' && <span className="badge badge-info">Bạn bè</span>}
                    {room.hasPassword && <span className="badge">🔒</span>}
                  </strong>
                  <span>Chủ bàn {room.hostName} · {room.status === 'PLAYING' ? 'Đang chơi' : 'Đang chờ'}</span>
                </div>
                <span className="room-code">{room.roomCode}</span>
                <span className="room-capacity">{room.playerCount}<i>/</i>{room.maxPlayers}</span>
                <Link
                  className="btn btn-small btn-primary"
                  href={'/room/?id=' + encodeURIComponent(room.roomId)}
                  onClick={() => pushRecent(room.gameCode)}
                >
                  Tham gia
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* F. Tournaments & Events */}
      <section className="feed-section" aria-labelledby="tournaments-heading">
        <div className="feed-section-head">
          <div>
            <h2 id="tournaments-heading">Giải đấu &amp; Sự kiện</h2>
          </div>
          <Link href="/tournaments/" className="home-more">Xem tất cả →</Link>
        </div>
        {tournaments.length === 0 ? (
          <div className="rooms-empty">
            <span aria-hidden="true">🏆</span>
            <div>
              <strong>Tự tổ chức giải đấu của hội bạn!</strong>
              <p>Hỗ trợ thể thức Loại trực tiếp (Bracket) &amp; Vòng tròn tính điểm với thưởng xu tự động.</p>
            </div>
            <Link href="/tournaments/" className="btn btn-small btn-primary" style={{ marginLeft: 'auto' }}>Tạo giải</Link>
          </div>
        ) : (
          <div className="cards-2col">
            {tournaments.slice(0, 4).map((t) => (
              <Link key={t.id} href={'/tournaments/?id=' + encodeURIComponent(t.id)} className="card home-tourney" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="row space-between">
                  <span className="badge badge-gold">🪙 {t.prizePool.toLocaleString('vi-VN')} xu</span>
                  <span className={'badge ' + (t.status === 'ACTIVE' ? 'badge-ok' : 'badge-info')}>
                    {t.status === 'ACTIVE' ? 'Đang diễn ra' : t.status === 'REGISTRATION' ? 'Đang mở đăng ký' : 'Đã kết thúc'}
                  </span>
                </div>
                <strong style={{ color: 'var(--cn-text-primary)', fontSize: '1.02rem' }}>{t.title}</strong>
                <span className="muted small">
                  {gameName(t.gameCode, gameList)} · {t.participantCount ?? 0}/{t.maxPlayers} người · {t.format === 'ROUND_ROBIN' ? 'Vòng tròn' : 'Loại trực tiếp'}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* G. Missions & Rewards */}
      {member && dailyMissions.length > 0 && (
        <section className="feed-section" aria-labelledby="missions-heading">
          <div className="feed-section-head">
            <div>
              <h2 id="missions-heading">Nhiệm vụ hôm nay</h2>
            </div>
            <Link href="/missions/" className="home-more">Tất cả nhiệm vụ &amp; thành tựu →</Link>
          </div>
          <ul className="list">
            {dailyMissions.map((m) => (
              <li key={m.code} className="list-item">
                <div>
                  <strong>{m.icon ? `${m.icon} ` : ''}{m.title}</strong>
                  <div className="muted small">{m.progress}/{m.goal} · 🪙 +{m.reward} xu</div>
                  <div className="progress-track" style={{ maxWidth: 260 }}>
                    <div className="progress-fill" style={{ width: `${Math.min(100, Math.round((m.progress / m.goal) * 100))}%` }} />
                  </div>
                </div>
                {m.claimed ? (
                  <span className="badge badge-ok">Đã nhận</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-small btn-gold"
                    disabled={m.progress < m.goal || claimBusy === m.code}
                    onClick={() => void claimMission(m.code)}
                  >
                    {claimBusy === m.code ? '…' : 'Nhận xu'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="home-footer">
        <div className="home-footer-cols">
          <div>
            <h3>Về Làng Béo</h3>
            <ul>
              <li><a href="https://langbeo.click/">Trang chủ Làng Béo</a></li>
              <li><a href="https://langbeo.click/ma-soi/">Ma Sói</a></li>
              <li><Link href="/history/">Lịch sử đấu</Link></li>
            </ul>
          </div>
          <div>
            <h3>Trò chơi</h3>
            <ul>
              {spotlight.slice(0, 4).map((g) => (
                <li key={g.code}><Link href={'/play/?game=' + encodeURIComponent(g.code)}>{g.name}</Link></li>
              ))}
              <li><Link href="/games/">Tất cả trò chơi</Link></li>
            </ul>
          </div>
          <div>
            <h3>Cộng đồng</h3>
            <ul>
              <li><Link href="/friends/">Bạn bè</Link></li>
              <li><Link href="/leaderboard/">Bảng xếp hạng</Link></li>
              <li><Link href="/tournaments/">Giải đấu</Link></li>
              <li><Link href="/rooms/">Phòng đang mở</Link></li>
            </ul>
          </div>
          <div>
            <h3>Hỗ trợ</h3>
            <ul>
              <li><Link href="/profile/">Hồ sơ &amp; quyền riêng tư</Link></li>
              <li><Link href="/forgot-password/">Quên mật khẩu</Link></li>
              <li><Link href="/missions/">Nhiệm vụ &amp; thưởng xu</Link></li>
            </ul>
          </div>
        </div>
        <p className="home-footer-bar">© {new Date().getFullYear()} Làng Béo. Xu chỉ dùng trong trò chơi, không quy đổi ra tiền thật.</p>
      </footer>

      {guestPromptGame && (
        <Modal title="Chơi nhanh (khách)" onClose={() => setGuestPromptGame(null)}>
          <p className="muted small">
            Nhập tên hiển thị để ghép <strong>{gameName(guestPromptGame, gameList)}</strong>.
          </p>
          <form className="form" onSubmit={submitGuestQuickPlay}>
            <label>
              Tên hiển thị
              <input value={guestName} maxLength={30} onChange={(e) => setGuestName(e.target.value)} autoFocus />
            </label>
            {guestErr && <p className="error small">{guestErr}</p>}
            <button className="btn btn-primary" type="submit" disabled={Boolean(quickBusy)}>
              Vào chơi
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}

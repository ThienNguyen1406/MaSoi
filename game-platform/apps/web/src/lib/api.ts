/** REST client for /api/v1 (cookie session + CSRF header). Throws ApiError with the server's error code/message. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface Me {
  id: string;
  username: string | null;
  displayName: string;
  accountType: string;
  role: string;
  avatarKey?: string | null;
}

export interface LevelInfo {
  level: number;
  xp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface GameInfo {
  code: string;
  name: string;
  description?: string | null;
  minPlayers: number;
  maxPlayers: number;
  category?: string;
  difficulty?: string;
  estMinutes?: number;
  featured?: boolean;
  supportsSolo?: boolean;
  activeRooms?: number;
  activePlayers?: number;
  popularity?: number;
  isFavorite?: boolean;
  friendsPlayed?: number;
  lastPlayedAt?: number | null;
}

export interface RoomListItem {
  roomId: string;
  roomCode: string;
  gameCode: string;
  status?: string;
  accessMode?: 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY' | 'INVITE_ONLY';
  hasPassword?: boolean;
  playerCount: number;
  maxPlayers: number;
  hostUserId?: string;
  hostName: string;
  createdAt: number | string;
}

export interface PresenceInfo {
  status: 'ONLINE' | 'IN_GAME' | 'IN_ROOM' | 'AWAY' | 'OFFLINE';
  gameCode: string | null;
  roomId: string | null;
  roomCode: string | null;
  joinable: boolean;
  updatedAt: number;
}

export interface OnlineFriend {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  presence?: PresenceInfo;
}

export interface ActivityItem {
  id: string;
  actorUserId: string;
  actorUsername: string;
  actorName: string;
  actorAvatarKey: string | null;
  eventType: string;
  gameCode: string | null;
  visibility: string;
  targetUrl: string | null;
  metadata: Record<string, unknown>;
  createdAt: number;
  reactions: Record<string, number>;
  reactionCount: number;
  myReaction: 'LIKE' | 'FIRE' | 'CLAP' | 'PARTY' | null;
  commentCount: number;
  comments: { id: string; userId: string; authorName: string; body: string; createdAt: number }[];
}

export interface TournamentSummary {
  id: string;
  title: string;
  description?: string | null;
  gameCode: string;
  visibility: 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY';
  format: 'SINGLE_ELIM' | 'ROUND_ROBIN';
  status: 'REGISTRATION' | 'ACTIVE' | 'FINISHED' | 'CANCELLED';
  hostUserId: string;
  hostName?: string;
  maxPlayers: number;
  participantCount?: number;
  prizePool: number;
  startsAt: number;
  endsAt?: number | null;
  winnerUserId?: string | null;
  inviteCode?: string;
  isHost?: boolean;
  isJoined?: boolean;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Fallback catalog when /games is unavailable; also the source of default player ranges. */
export const GAME_DEFAULTS: GameInfo[] = [
  { code: 'caro', name: 'Caro', description: 'Năm quân liên tiếp là thắng.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'medium', estMinutes: 5 },
  { code: 'uno', name: 'UNO', description: 'Đánh hết bài trước để thắng.', minPlayers: 2, maxPlayers: 10, category: 'cards', difficulty: 'easy', estMinutes: 7, featured: true },
  { code: 'chess', name: 'Cờ vua', description: 'Chiếu hết vua đối phương.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'hard', estMinutes: 15, featured: true },
  { code: 'werewolf', name: 'Ma sói', description: 'Dân làng tìm ra sói trước khi quá muộn.', minPlayers: 6, maxPlayers: 20, category: 'party', difficulty: 'medium', estMinutes: 20 },
  { code: 'tienlen', name: 'Tiến lên', description: 'Đánh hết bài trước, chặt heo và tới trắng.', minPlayers: 2, maxPlayers: 4, category: 'cards', difficulty: 'medium', estMinutes: 8, featured: true },
  { code: 'phom', name: 'Phỏm', description: 'Ăn bài, hạ phỏm và giảm điểm bài rác.', minPlayers: 2, maxPlayers: 4, category: 'cards', difficulty: 'medium', estMinutes: 10 },
  { code: 'maubinh', name: 'Mậu binh', description: 'Xếp 13 lá thành ba chi để so bài.', minPlayers: 2, maxPlayers: 4, category: 'cards', difficulty: 'hard', estMinutes: 10 },
  { code: 'oanquan', name: 'Ô ăn quan', description: 'Rải sỏi, ăn dân và ăn quan.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'medium', estMinutes: 8 },
  { code: 'chinesechess', name: 'Cờ tướng', description: 'Cờ tướng đủ luật chiếu tướng.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'hard', estMinutes: 15 },
  { code: 'go9', name: 'Cờ vây 9×9', description: 'Vây đất và tính điểm cuối ván.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'hard', estMinutes: 12 },
  { code: 'checkers', name: 'Cờ đam', description: 'Ăn quân bắt buộc và phong vua.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'easy', estMinutes: 10 },
  { code: 'reversi', name: 'Cờ lật', description: 'Kẹp quân để lật màu và chiếm bàn.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'medium', estMinutes: 10 },
  { code: 'connect4', name: 'Nối 4', description: 'Thả quân và nối bốn quân liên tiếp.', minPlayers: 2, maxPlayers: 2, category: 'casual', difficulty: 'easy', estMinutes: 5 },
  { code: 'battleship', name: 'Bắn tàu', description: 'Giấu đội tàu và dò tọa độ đối thủ.', minPlayers: 2, maxPlayers: 2, category: 'strategy', difficulty: 'easy', estMinutes: 10 },
  { code: 'blackjack', name: 'Xì dách', description: 'Luật Việt Nam, xoay vòng làm cái.', minPlayers: 2, maxPlayers: 8, category: 'cards', difficulty: 'easy', estMinutes: 6, featured: true },
  { code: 'domino', name: 'Domino', description: 'Nối quân cùng số, hết quân trước thắng.', minPlayers: 2, maxPlayers: 4, category: 'casual', difficulty: 'easy', estMinutes: 8 },
  { code: 'texas', name: 'Poker Texas', description: 'Texas Hold’em với chip ảo.', minPlayers: 2, maxPlayers: 8, category: 'cards', difficulty: 'hard', estMinutes: 15 },
  { code: 'liarsdice', name: 'Xúc xắc nói dối', description: 'Tố số xúc xắc hoặc bắt bài đối thủ.', minPlayers: 2, maxPlayers: 6, category: 'party' },
  { code: 'liarsbar', name: 'Bài lừa', description: 'Úp bài, nói dối và đoán bài đối thủ.', minPlayers: 2, maxPlayers: 6, category: 'party' },
  { code: 'bigtwo', name: 'Big Two', description: 'Đánh tổ hợp bài lớn hơn để ra hết bài.', minPlayers: 3, maxPlayers: 4, category: 'cards' },
  { code: 'hearts', name: 'Né cơ', description: 'Tránh bài cơ và Q bích để ít điểm nhất.', minPlayers: 4, maxPlayers: 4, category: 'cards' },
  { code: 'undercover', name: 'Ai là gián điệp', description: 'Dựa vào từ bí mật để tìm gián điệp.', minPlayers: 4, maxPlayers: 10, category: 'party' },
  { code: 'numberbomb', name: 'Bom số', description: 'Đoán số và tránh chạm vào quả bom.', minPlayers: 1, maxPlayers: 10, category: 'party' },
  { code: 'truthdare', name: 'Thật hay thách', description: 'Rút câu hỏi thật lòng hoặc thử thách.', minPlayers: 2, maxPlayers: 10, category: 'party' },
  { code: 'flightchess', name: 'Cờ cá ngựa (Ludo)', description: 'Đổ xúc xắc và đưa quân về đích.', minPlayers: 2, maxPlayers: 4, category: 'casual', difficulty: 'easy', estMinutes: 12, featured: true },
  { code: 'game2048', name: '2048', description: 'Ghép ô số để tạo 2048.', minPlayers: 1, maxPlayers: 4, category: 'casual' },
  { code: 'minesweeper', name: 'Dò mìn', description: 'Mở ô an toàn và tránh mìn.', minPlayers: 1, maxPlayers: 6, category: 'casual' },
  { code: 'sudoku', name: 'Sudoku', description: 'Điền số để hoàn thành bảng Sudoku.', minPlayers: 1, maxPlayers: 4, category: 'strategy' },
  { code: 'sheeptile', name: 'Ghép ba', description: 'Ghép ba ô cùng loại để ghi điểm.', minPlayers: 1, maxPlayers: 6, category: 'casual' },
  { code: 'twentyfour', name: 'Tính 24', description: 'Dùng bốn số và phép tính để ra 24.', minPlayers: 1, maxPlayers: 10, category: 'casual' },
  { code: 'davinci', name: 'Mật mã Da Vinci', description: 'Suy luận con số bí mật qua những lá bài.', minPlayers: 2, maxPlayers: 4, category: 'strategy' },
  { code: 'doudizhu', name: 'Đấu địa chủ', description: 'Ba người chia phe địa chủ và nông dân.', minPlayers: 3, maxPlayers: 3, category: 'cards' },
  { code: 'drawguess', name: 'Vẽ tranh đoán chữ', description: 'Luân phiên vẽ và đoán từ bí mật.', minPlayers: 1, maxPlayers: 8, category: 'party' },
  { code: 'exploding-kittens', name: 'Mèo nổ', description: 'Rút bài và tránh lá mèo nổ.', minPlayers: 2, maxPlayers: 6, category: 'party', difficulty: 'easy', estMinutes: 8 },
  { code: 'mahjong-cantonese', name: 'Mạt chược Quảng Đông', description: 'Xếp bài theo luật Quảng Đông.', minPlayers: 2, maxPlayers: 4, category: 'strategy', difficulty: 'hard', estMinutes: 18 },
  { code: 'mahjong-sichuan', name: 'Mạt chược Tứ Xuyên', description: 'Chọn chất bỏ và ù theo luật Tứ Xuyên.', minPlayers: 2, maxPlayers: 4, category: 'strategy' },
  { code: 'monopoly', name: 'Cờ tỷ phú', description: 'Mua đất, xây nhà và quản lý tiền.', minPlayers: 2, maxPlayers: 6, category: 'strategy', difficulty: 'medium', estMinutes: 25, featured: true },
  { code: 'oldmaid', name: 'Bài con mụ già', description: 'Ghép đôi và tránh giữ lá bài lẻ cuối cùng.', minPlayers: 2, maxPlayers: 6, category: 'cards' },
  { code: 'paodekuai', name: 'Chặt nhanh', description: 'Đánh bài theo lượt, ra hết bài trước.', minPlayers: 2, maxPlayers: 3, category: 'cards' },
  { code: 'pool', name: 'Bi-a', description: 'Đánh bi theo lượt trong ván bi-a 8 bóng.', minPlayers: 2, maxPlayers: 2, category: 'casual' },
  { code: 'quizrace', name: 'Đua đố vui', description: 'Trả lời câu hỏi để đưa quân về đích.', minPlayers: 1, maxPlayers: 8, category: 'party' },
  { code: 'rummikub', name: 'Rummikub', description: 'Xếp bộ số và đánh hết quân trên giá.', minPlayers: 2, maxPlayers: 4, category: 'strategy' },
  { code: 'sanguo', name: 'Tam Quốc Sát', description: 'Ẩn vai, dùng bài và phối hợp theo phe.', minPlayers: 4, maxPlayers: 8, category: 'party' },
  { code: 'snakebattle', name: 'Rắn săn mồi đối kháng', description: 'Ăn mồi và tránh va chạm với các rắn khác.', minPlayers: 2, maxPlayers: 6, category: 'casual' },
  { code: 'suikabattle', name: 'Dưa hấu đối kháng', description: 'Thả và ghép trái cây để ghi điểm.', minPlayers: 1, maxPlayers: 4, category: 'casual' },
  { code: 'tictactoe', name: 'Cờ ca-rô 3×3', description: 'Nối ba dấu liên tiếp trên bàn 3×3.', minPlayers: 2, maxPlayers: 2, category: 'casual' },
  { code: 'baucua', name: 'Bầu cua', description: 'Đặt điểm ảo vào linh vật rồi lắc xúc xắc.', minPlayers: 2, maxPlayers: 8, category: 'party', difficulty: 'easy', estMinutes: 6 },
  { code: 'dotsandboxes', name: 'Nối điểm', description: 'Nối cạnh để khép ô và ghi điểm.', minPlayers: 2, maxPlayers: 2, category: 'casual' },
  { code: 'gunnywars', name: 'Gunny Wars', description: 'Canh góc và lực bắn để hạ đối thủ.', minPlayers: 2, maxPlayers: 4, category: 'casual' },
  { code: 'irokaruta', name: 'Iro Karuta', description: 'Phối các lá màu để tìm sắc độ mục tiêu.', minPlayers: 2, maxPlayers: 8, category: 'casual' },
  { code: 'maze', name: 'Mê cung', description: 'Đua tìm đường qua mê cung nhiều ngã rẽ.', minPlayers: 2, maxPlayers: 8, category: 'casual' },
  { code: 'parabox', name: 'Parabox', description: 'Giải câu đố đẩy hộp trong mê cung lồng nhau.', minPlayers: 1, maxPlayers: 1, category: 'strategy' },
];

export function gameName(code: string, games?: GameInfo[]): string {
  return (games ?? GAME_DEFAULTS).find((g) => g.code === code)?.name ?? GAME_DEFAULTS.find((g) => g.code === code)?.name ?? code;
}

export function loginUrl(): string {
  return '/login/?next=' + encodeURIComponent(location.pathname + location.search);
}

interface Opts {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  noAuthRedirect?: boolean;
}

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['x-gp-csrf'] = '1';
  let res: Response;
  try {
    res = await fetch('/api/v1' + path, {
      method,
      headers,
      credentials: 'include',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Không kết nối được máy chủ');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    if (res.status === 401 && !opts.noAuthRedirect && !location.pathname.startsWith('/login')) location.href = loginUrl();
    throw new ApiError(res.status, e?.code ?? 'HTTP_' + res.status, e?.message ?? `Lỗi máy chủ (${res.status})`);
  }
  return data as T;
}

const num = (...v: unknown[]) => Number(v.find((x) => x != null));

export const LINEUP = [
  'tienlen',
  'uno',
  'flightchess',
  'chess',
  'blackjack',
  'monopoly',
  'exploding-kittens',
  'texas',
  'domino',
  'mahjong-cantonese',
  'caro',
  'phom',
  'maubinh',
  'oanquan',
  'baucua',
];

export async function fetchGames(): Promise<GameInfo[]> {
  try {
    const data = await api<any>('/games', { noAuthRedirect: true });
    const list: any[] = Array.isArray(data) ? data : (data?.items ?? data?.games ?? []);
    if (!list.length) return GAME_DEFAULTS.filter((g) => LINEUP.includes(g.code));
    return list.map((g) => {
      const d = GAME_DEFAULTS.find((x) => x.code === g.code);
      return {
        code: g.code,
        name: g.name ?? d?.name ?? g.code,
        description: g.description ?? d?.description,
        minPlayers: num(g.minPlayers, g.min_players, d?.minPlayers, 2),
        maxPlayers: num(g.maxPlayers, g.max_players, d?.maxPlayers, 2),
        category: g.category ?? d?.category ?? 'casual',
        difficulty: g.difficulty ?? d?.difficulty ?? 'easy',
        estMinutes: num(g.estMinutes, g.est_minutes, d?.estMinutes, 10),
        featured: Boolean(g.featured ?? d?.featured),
        supportsSolo: Boolean(g.supportsSolo ?? num(g.minPlayers, d?.minPlayers, 2) <= 1),
        activeRooms: Number(g.activeRooms ?? 0),
        activePlayers: Number(g.activePlayers ?? 0),
        popularity: Number(g.popularity ?? 0),
        isFavorite: Boolean(g.isFavorite),
        friendsPlayed: Number(g.friendsPlayed ?? 0),
        lastPlayedAt: g.lastPlayedAt ?? null,
      };
    });
  } catch {
    return GAME_DEFAULTS.filter((g) => LINEUP.includes(g.code));
  }
}

const GAMES_CACHE_KEY = 'gp:games:v2';
const GAMES_CACHE_MS = 2 * 60 * 1000;

let gamesCached: GameInfo[] | null = null;
let gamesInflight: Promise<GameInfo[]> | null = null;

export function invalidateGamesCache() {
  gamesCached = null;
  try {
    sessionStorage.removeItem(GAMES_CACHE_KEY);
  } catch { /* */ }
}

function readGamesStorage(): GameInfo[] | null {
  try {
    const raw = sessionStorage.getItem(GAMES_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { games?: unknown }).games)) return null;
    const { at, games } = parsed as { at: number; games: GameInfo[] };
    if (typeof at !== 'number' || Date.now() - at > GAMES_CACHE_MS) return null;
    return games;
  } catch {
    return null;
  }
}

function writeGamesStorage(games: GameInfo[]) {
  try {
    sessionStorage.setItem(GAMES_CACHE_KEY, JSON.stringify({ at: Date.now(), games }));
  } catch { /* */ }
}

export function fetchGamesCached(): Promise<GameInfo[]> {
  if (gamesCached) return Promise.resolve(gamesCached);
  const stored = readGamesStorage();
  if (stored?.length) {
    gamesCached = stored;
    return Promise.resolve(stored);
  }
  gamesInflight ??= fetchGames()
    .then((g) => {
      gamesCached = g;
      writeGamesStorage(g);
      return g;
    })
    .finally(() => {
      gamesInflight = null;
    });
  return gamesInflight;
}

export function fmtTime(v: number | string | null | undefined): string {
  if (v == null) return '';
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

export function fmtRelative(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} giờ trước`;
  return `${Math.floor(hrs / 24)} ngày trước`;
}

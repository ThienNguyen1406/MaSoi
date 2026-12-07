/** REST client for /api/v1 (cookie session + CSRF header). Throws ApiError with the server's error code/message. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface Me { id: string; username: string | null; displayName: string; accountType: string; role: string; avatarKey?: string | null }
export interface GameInfo { code: string; name: string; description?: string | null; minPlayers: number; maxPlayers: number }
export interface RoomListItem { roomId: string; roomCode: string; gameCode: string; playerCount: number; maxPlayers: number; hostName: string; createdAt: number | string }
export interface Page<T> { items: T[]; nextCursor: string | null }

/** Fallback catalog when /games is unavailable; also the source of default player ranges. */
export const GAME_DEFAULTS: GameInfo[] = [
  { code: 'caro', name: 'Caro', description: 'Năm quân liên tiếp là thắng.', minPlayers: 2, maxPlayers: 2 },
  { code: 'uno', name: 'UNO', description: 'Đánh hết bài trước để thắng.', minPlayers: 2, maxPlayers: 10 },
  { code: 'chess', name: 'Cờ vua', description: 'Chiếu hết vua đối phương.', minPlayers: 2, maxPlayers: 2 },
  { code: 'werewolf', name: 'Ma sói', description: 'Dân làng tìm ra sói trước khi quá muộn.', minPlayers: 6, maxPlayers: 20 },
  { code: 'tienlen', name: 'Tiến lên', description: 'Đánh hết bài trước, chặt heo và tới trắng.', minPlayers: 2, maxPlayers: 4 },
  { code: 'phom', name: 'Phỏm', description: 'Ăn bài, hạ phỏm và giảm điểm bài rác.', minPlayers: 2, maxPlayers: 4 },
  { code: 'maubinh', name: 'Mậu binh', description: 'Xếp 13 lá thành ba chi để so bài.', minPlayers: 2, maxPlayers: 4 },
  { code: 'oanquan', name: 'Ô ăn quan', description: 'Rải sỏi, ăn dân và ăn quan.', minPlayers: 2, maxPlayers: 2 },
  { code: 'chinesechess', name: 'Cờ tướng', description: 'Cờ tướng đủ luật chiếu tướng.', minPlayers: 2, maxPlayers: 2 },
  { code: 'go9', name: 'Cờ vây 9×9', description: 'Vây đất và tính điểm cuối ván.', minPlayers: 2, maxPlayers: 2 },
  { code: 'checkers', name: 'Cờ đam', description: 'Ăn quân bắt buộc và phong vua.', minPlayers: 2, maxPlayers: 2 },
  { code: 'reversi', name: 'Cờ lật', description: 'Kẹp quân để lật màu và chiếm bàn.', minPlayers: 2, maxPlayers: 2 },
  { code: 'connect4', name: 'Nối 4', description: 'Thả quân và nối bốn quân liên tiếp.', minPlayers: 2, maxPlayers: 2 },
  { code: 'battleship', name: 'Bắn tàu', description: 'Giấu đội tàu và dò tọa độ đối thủ.', minPlayers: 2, maxPlayers: 2 },
  { code: 'blackjack', name: 'Xì dách', description: 'Luật Việt Nam, xoay vòng làm cái.', minPlayers: 2, maxPlayers: 8 },
  { code: 'domino', name: 'Domino', description: 'Nối quân cùng số, hết quân trước thắng.', minPlayers: 2, maxPlayers: 4 },
  { code: 'texas', name: 'Poker Texas', description: 'Texas Hold’em với chip ảo.', minPlayers: 2, maxPlayers: 8 },
  { code: 'liarsdice', name: 'Xúc xắc nói dối', description: 'Tố số xúc xắc hoặc bắt bài đối thủ.', minPlayers: 2, maxPlayers: 6 },
  { code: 'liarsbar', name: 'Bài lừa', description: 'Úp bài, nói dối và đoán bài đối thủ.', minPlayers: 2, maxPlayers: 6 },
  { code: 'bigtwo', name: 'Big Two', description: 'Đánh tổ hợp bài lớn hơn để ra hết bài.', minPlayers: 3, maxPlayers: 4 },
  { code: 'hearts', name: 'Né cơ', description: 'Tránh bài cơ và Q bích để ít điểm nhất.', minPlayers: 4, maxPlayers: 4 },
  { code: 'undercover', name: 'Ai là gián điệp', description: 'Dựa vào từ bí mật để tìm gián điệp.', minPlayers: 4, maxPlayers: 10 },
  { code: 'numberbomb', name: 'Bom số', description: 'Đoán số và tránh chạm vào quả bom.', minPlayers: 1, maxPlayers: 10 },
  { code: 'truthdare', name: 'Thật hay thách', description: 'Rút câu hỏi thật lòng hoặc thử thách.', minPlayers: 2, maxPlayers: 10 },
  { code: 'flightchess', name: 'Cờ cá ngựa', description: 'Đổ xúc xắc và đưa quân về đích.', minPlayers: 2, maxPlayers: 4 },
  { code: 'game2048', name: '2048', description: 'Ghép ô số để tạo 2048.', minPlayers: 1, maxPlayers: 4 },
  { code: 'minesweeper', name: 'Dò mìn', description: 'Mở ô an toàn và tránh mìn.', minPlayers: 1, maxPlayers: 6 },
  { code: 'sudoku', name: 'Sudoku', description: 'Điền số để hoàn thành bảng Sudoku.', minPlayers: 1, maxPlayers: 4 },
  { code: 'sheeptile', name: 'Ghép ba', description: 'Ghép ba ô cùng loại để ghi điểm.', minPlayers: 1, maxPlayers: 6 },
  { code: 'twentyfour', name: 'Tính 24', description: 'Dùng bốn số và phép tính để ra 24.', minPlayers: 1, maxPlayers: 10 },
  { code: 'davinci', name: 'Mật mã Da Vinci', description: 'Suy luận con số bí mật qua những lá bài.', minPlayers: 2, maxPlayers: 4 },
  { code: 'doudizhu', name: 'Đấu địa chủ', description: 'Ba người chia phe địa chủ và nông dân.', minPlayers: 3, maxPlayers: 3 },
  { code: 'drawguess', name: 'Vẽ tranh đoán chữ', description: 'Luân phiên vẽ và đoán từ bí mật.', minPlayers: 1, maxPlayers: 8 },
  { code: 'exploding-kittens', name: 'Mèo nổ', description: 'Rút bài và tránh lá mèo nổ.', minPlayers: 2, maxPlayers: 6 },
  { code: 'mahjong-cantonese', name: 'Mạt chược Quảng Đông', description: 'Xếp bài theo luật Quảng Đông.', minPlayers: 2, maxPlayers: 4 },
  { code: 'mahjong-sichuan', name: 'Mạt chược Tứ Xuyên', description: 'Chọn chất bỏ và ù theo luật Tứ Xuyên.', minPlayers: 2, maxPlayers: 4 },
  { code: 'monopoly', name: 'Cờ tỷ phú', description: 'Mua đất, xây nhà và quản lý tiền.', minPlayers: 2, maxPlayers: 6 },
  { code: 'oldmaid', name: 'Bài con mụ già', description: 'Ghép đôi và tránh giữ lá bài lẻ cuối cùng.', minPlayers: 2, maxPlayers: 6 },
  { code: 'paodekuai', name: 'Chặt nhanh', description: 'Đánh bài theo lượt, ra hết bài trước.', minPlayers: 2, maxPlayers: 3 },
  { code: 'pool', name: 'Bi-a', description: 'Đánh bi theo lượt trong ván bi-a 8 bóng.', minPlayers: 2, maxPlayers: 2 },
  { code: 'quizrace', name: 'Đua đố vui', description: 'Trả lời câu hỏi để đưa quân về đích.', minPlayers: 1, maxPlayers: 8 },
  { code: 'rummikub', name: 'Rummikub', description: 'Xếp bộ số và đánh hết quân trên giá.', minPlayers: 2, maxPlayers: 4 },
  { code: 'sanguo', name: 'Tam Quốc Sát', description: 'Ẩn vai, dùng bài và phối hợp theo phe.', minPlayers: 4, maxPlayers: 8 },
  { code: 'snakebattle', name: 'Rắn săn mồi đối kháng', description: 'Ăn mồi và tránh va chạm với các rắn khác.', minPlayers: 2, maxPlayers: 6 },
  { code: 'suikabattle', name: 'Dưa hấu đối kháng', description: 'Thả và ghép trái cây để ghi điểm.', minPlayers: 1, maxPlayers: 4 },
  { code: 'tictactoe', name: 'Cờ ca-rô 3×3', description: 'Nối ba dấu liên tiếp trên bàn 3×3.', minPlayers: 2, maxPlayers: 2 },
  { code: 'baucua', name: 'Bầu cua', description: 'Đặt điểm ảo vào linh vật rồi lắc xúc xắc.', minPlayers: 2, maxPlayers: 8 },
  { code: 'dotsandboxes', name: 'Nối điểm', description: 'Nối cạnh để khép ô và ghi điểm.', minPlayers: 2, maxPlayers: 2 },
  { code: 'gunnywars', name: 'Gunny Wars', description: 'Canh góc và lực bắn để hạ đối thủ.', minPlayers: 2, maxPlayers: 4 },
  { code: 'irokaruta', name: 'Iro Karuta', description: 'Phối các lá màu để tìm sắc độ mục tiêu.', minPlayers: 2, maxPlayers: 8 },
  { code: 'maze', name: 'Mê cung', description: 'Đua tìm đường qua mê cung nhiều ngã rẽ.', minPlayers: 2, maxPlayers: 8 },
  { code: 'parabox', name: 'Parabox', description: 'Giải câu đố đẩy hộp trong mê cung lồng nhau.', minPlayers: 1, maxPlayers: 1 },
];

export function gameName(code: string, games?: GameInfo[]): string {
  return (games ?? GAME_DEFAULTS).find((g) => g.code === code)?.name ?? GAME_DEFAULTS.find((g) => g.code === code)?.name ?? code;
}

export function loginUrl(): string {
  return '/login/?next=' + encodeURIComponent(location.pathname + location.search);
}

interface Opts { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; noAuthRedirect?: boolean }

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['x-gp-csrf'] = '1';
  let res: Response;
  try {
    res = await fetch('/api/v1' + path, { method, headers, credentials: 'include', body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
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

/** /games may answer an array or {items}; fields may be snake_case. */
/** Fallback line-up when /games cannot be reached (the server's `enabled` flag is the source of truth). */
export const LINEUP = ['tienlen', 'monopoly', 'flightchess', 'blackjack', 'exploding-kittens', 'texas', 'domino', 'mahjong-cantonese', 'uno', 'caro'];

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
      };
    });
  } catch {
    return GAME_DEFAULTS.filter((g) => LINEUP.includes(g.code));
  }
}

const GAMES_CACHE_KEY = 'gp:games:v1';
const GAMES_CACHE_MS = 5 * 60 * 1000;

let gamesCached: GameInfo[] | null = null;
let gamesInflight: Promise<GameInfo[]> | null = null;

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
  } catch { /* quota / private mode */ }
}

/** One shared /games fetch per session (memory + sessionStorage); falls back like fetchGames. */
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

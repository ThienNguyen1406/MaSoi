/** Per-game settings defaults and labels (the server validates; these only drive the forms). */
export type Settings = Record<string, any>;

export const ROLE_NAMES: Record<string, string> = { wolf: 'Sói', seer: 'Tiên tri', guard: 'Bảo vệ', witch: 'Phù thủy', villager: 'Dân làng' };

export function defaultSettings(game: string): Settings {
  switch (game) {
    case 'caro': return { size: 15, turnSeconds: 0 };
    case 'uno': return { turnSeconds: 0 };
    case 'tienlen': case 'phom': case 'oanquan': case 'domino': return { turnSeconds: 30 };
    case 'blackjack': return { turnSeconds: 30, loops: 2 };
    case 'maubinh': return { rounds: 5 };
    case 'chess': return { minutes: 10, increment: 0 };
    case 'werewolf': return { roles: { wolf: 2, seer: 1, guard: 1, witch: 1 }, nightSeconds: 45, daySeconds: 120, voteSeconds: 45 };
    case 'baucua': return { rounds: 10, startingBalance: 1000 };
    case 'dotsandboxes': return { size: 5 };
    case 'gunnywars': return { wind: true };
    case 'irokaruta': return { rounds: 5 };
    case 'monopoly': return { roundLimit: 50 };
    case 'maze': return { size: 8, portals: true };
    default: return {};
  }
}

const secs = (n: unknown) => (Number(n) ? `${n} giây` : 'Không giới hạn');

/** Human-readable [label, value] lines for the room lobby. */
export function describeSettings(game: string, s: Settings): [string, string][] {
  switch (game) {
    case 'caro': return [['Bàn cờ', `${s.size ?? 15}×${s.size ?? 15}`], ['Thời gian mỗi lượt', secs(s.turnSeconds)]];
    case 'blackjack': return [['Số lần làm cái mỗi người', String(s.loops ?? 2)], ['Thời gian mỗi lượt', secs(s.turnSeconds)]];
    case 'uno': case 'tienlen': case 'phom': case 'oanquan': case 'domino': return [['Thời gian mỗi lượt', secs(s.turnSeconds)]];
    case 'maubinh': return [['Số ván', String(s.rounds ?? 5)]];
    case 'chess': return [['Thời gian', `${s.minutes ?? 10} phút + ${s.increment ?? 0} giây/nước`]];
    case 'baucua': return [['Số vòng', String(s.rounds ?? 10)], ['Vốn ban đầu', `${s.startingBalance ?? 1000} điểm ảo`]];
    case 'dotsandboxes': return [['Kích thước bàn', `${s.size ?? 5}×${s.size ?? 5} ô`]];
    case 'gunnywars': return [['Gió', s.wind === false ? 'Tắt' : 'Bật']];
    case 'irokaruta': return [['Số vòng', String(s.rounds ?? 5)]];
    case 'monopoly': return [['Số vòng', `${s.roundLimit ?? 50} vòng`]];
    case 'maze': return [['Kích thước mê cung', `${s.size ?? 8}×${s.size ?? 8}`], ['Cổng dịch chuyển', s.portals === false ? 'Tắt' : 'Bật']];
    case 'werewolf': {
      const r = (s.roles ?? {}) as Record<string, number>;
      return [
        ['Vai trò', Object.entries(r).filter(([, n]) => n > 0).map(([k, n]) => `${ROLE_NAMES[k] ?? k} ×${n}`).join(', ') + ', còn lại Dân làng'],
        ['Đêm / Ngày / Bỏ phiếu', `${s.nightSeconds ?? 45}s / ${s.daySeconds ?? 120}s / ${s.voteSeconds ?? 45}s`],
      ];
    }
    default: return Object.entries(s).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]);
  }
}

/** Engines return stable English reason codes (caro, chess) or Vietnamese text (uno, werewolf): show Vietnamese either way. */
const REASONS: Record<string, string> = {
  five_in_row: '5 quân liên tiếp', board_full: 'Hết chỗ trên bàn', resign: 'Đầu hàng', timeout: 'Hết giờ', left: 'Đối thủ rời ván', opponent_left: 'Đối thủ rời ván',
  forfeit: 'Đối thủ rời ván', checkmate: 'Chiếu hết', stalemate: 'Hết nước đi (pat)', insufficient_material: 'Không đủ quân chiếu hết',
  threefold_repetition: 'Lặp lại 3 lần', fifty_move_rule: 'Luật 50 nước', agreed_draw: 'Hai bên đồng ý hòa', game_end: 'Hết ván', finished: 'Hết bài trước', instant_win: 'Tới trắng', quan_gone: 'Hết quan, thu dân', no_stones: 'Hết sỏi để rải', last_standing: 'Người cuối còn lại', blocked: 'Bàn bị khóa, so điểm quân', round_limit: 'Hết số vòng, giàu nhất thắng',
};
export const reasonText = (reason: string): string => REASONS[reason] ?? reason;

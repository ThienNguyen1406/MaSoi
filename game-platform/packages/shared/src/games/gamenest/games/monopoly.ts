import * as raw from '../vendor/monopoly.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { ERRORS_VI } from '../errors-vi';

// Game Hub: Vietnamese messages for this game's error keys (registered here so errors-vi.ts stays shared).
Object.assign(ERRORS_VI, {
  mp_eliminated: 'Bạn đã phá sản',
  mp_no_pending_trade: 'Không có đề nghị giao dịch nào',
  mp_not_trade_recipient: 'Đề nghị này không gửi cho bạn',
  mp_not_trade_sender: 'Bạn không phải người gửi đề nghị',
  mp_insufficient_funds: 'Không đủ tiền',
  mp_invalid_trade_assets: 'Tài sản giao dịch không còn hợp lệ',
  mp_trade_already_pending: 'Đang có một đề nghị giao dịch chờ trả lời',
  mp_trade_pending: 'Chờ trả lời đề nghị giao dịch trước đã',
  mp_trade_invalid_target: 'Không giao dịch được với người này',
  mp_trade_no_assets: 'Chọn tiền hoặc đất để giao dịch',
  mp_not_owner: 'Đất này không phải của bạn',
  mp_group_has_houses: 'Nhóm đất đã có nhà, không giao dịch được',
  mp_cannot_roll: 'Chưa đổ xúc xắc được',
  mp_cannot_buy: 'Không mua được ô này',
  mp_not_buyable: 'Ô này không bán',
  mp_nothing_to_skip: 'Không có gì để bỏ qua',
  mp_no_property: 'Chưa chọn đất',
  mp_not_property: 'Ô này không xây nhà được',
  mp_fully_built: 'Đã xây tối đa',
  mp_need_monopoly: 'Phải sở hữu cả nhóm màu mới được xây nhà',
  mp_cannot_end_turn: 'Chưa kết thúc lượt được',
  mp_unknown_action: 'Thao tác không xác định',
  mp_auction_running: 'Đang đấu giá, chờ kết thúc đã',
  mp_auction_passed: 'Bạn đã bỏ đấu giá',
  mp_auction_leading: 'Bạn đang trả giá cao nhất',
  mp_bid_too_low: 'Giá phải cao hơn ít nhất 10',
});

const source = raw as unknown as GameNestModule;
// The source stores no shuffled deck order or private cards; its properties, money, and events are public.
const mod: GameNestModule = { ...source, playerView: (state) => state };

export const gn_monopoly = fromGameNest(mod, {
  code: 'monopoly', name: 'Cờ tỷ phú', minPlayers: 2, maxPlayers: 6,
  // The source ends the match on net worth after roundLimit rounds (it also allows 0 = unlimited; not offered).
  parseSettings(raw) {
    const v = (raw as { roundLimit?: unknown } | null)?.roundLimit ?? 50;
    if (v !== 30 && v !== 50 && v !== 80) throw new Error('Số vòng phải là 30, 50 hoặc 80');
    return { roundLimit: v };
  },
});

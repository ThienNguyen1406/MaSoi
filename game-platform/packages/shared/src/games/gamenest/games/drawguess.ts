import * as mod from '../vendor/drawguess.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';
import { ERRORS_VI } from '../errors-vi';

// Game Hub: Vietnamese messages for this game's error keys (registered here so errors-vi.ts stays shared).
Object.assign(ERRORS_VI, {
  dg_wrong_try_again: 'Sai rồi, đoán tiếp đi!',
  dg_cannot_repeat_guess: 'Bạn đã đoán đúng hoặc đang là người vẽ',
  dg_cannot_pick_word_now: 'Chưa chọn từ được lúc này',
  dg_cannot_draw_now: 'Chưa đến lượt bạn vẽ',
  dg_canvas_full: 'Tranh đã quá nhiều nét, xóa bớt rồi vẽ tiếp',
  dg_round_ended: 'Vòng này đã kết thúc',
  dg_pick_word_first: 'Chọn từ trước đã',
  dg_not_your_word: 'Không phải lượt bạn chọn từ',
  dg_stage_ended: 'Lượt này đã kết thúc',
  dg_already_submitted: 'Bạn đã nộp rồi',
  dg_content_empty: 'Chưa có nội dung',
  dg_invalid_vote: 'Phiếu bầu không hợp lệ',
  dg_game_not_running: 'Ván chưa bắt đầu',
});

export const gn_drawguess = fromGameNest(mod as unknown as GameNestModule, {
  code: 'drawguess', name: 'Vẽ tranh đoán chữ', minPlayers: 1, maxPlayers: 8,
});

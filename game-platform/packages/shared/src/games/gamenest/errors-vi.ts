/** GameNest error keys (returned by handleMove) -> Vietnamese messages. Unknown keys show a generic message. */
export const ERRORS_VI: Record<string, string> = {
  // chung
  g_game_over: 'Ván đã kết thúc',
  g_not_your_turn: 'Chưa đến lượt bạn',
  g_invalid_action: 'Thao tác không hợp lệ',
  g_unknown_action: 'Thao tác không xác định',
  not_your_turn: 'Chưa đến lượt bạn',

  // Cờ tướng
  xq_cannot_take_own: 'Không được ăn quân mình',
  xq_illegal_move: 'Nước đi không hợp lệ',
  xq_no_piece_there: 'Không có quân ở đó',
  xq_not_your_piece: 'Không được đi quân của đối thủ',
  xq_out_of_bounds: 'Ra ngoài bàn cờ',
  xq_stand_still: 'Phải di chuyển quân',

  // Cờ vây
  go_ko_rule: 'Luật Ko: chưa được ăn lại ngay',
  go_mark_empty: 'Không có quân ở đây',
  go_not_scoring: 'Chưa đến lúc tính điểm',
  go_out_of_bounds: 'Ra ngoài bàn cờ',
  go_position_occupied: 'Ô này đã có quân',
  go_scoring_phase: 'Đang tính điểm: đánh dấu quân chết, đồng ý hoặc chơi tiếp',
  go_suicide_point: 'Không được đi nước tự sát',

  // Cờ đam
  ck_illegal_move: 'Nước đi không hợp lệ',
  ck_no_piece_there: 'Không có quân ở đó',
  ck_not_your_piece: 'Không được đi quân của đối thủ',
  ck_out_of_bounds: 'Ra ngoài bàn cờ',

  // Cờ lật
  rv_cell_occupied: 'Ô này đã có quân',
  rv_illegal_move: 'Nước đi không hợp lệ',
  rv_invalid_move: 'Nước đi không hợp lệ',
  rv_must_play_if_possible: 'Bạn còn nước đi, không được bỏ lượt',
  rv_out_of_bounds: 'Ra ngoài bàn cờ',

  // Nối 4
  c4_column_full: 'Cột này đầy rồi',
  c4_invalid_column: 'Cột không hợp lệ',

  // Bắn tàu
  bs_already_shot: 'Đã bắn ô này rồi',
  bs_invalid_coordinates: 'Tọa độ không hợp lệ',
  bs_invalid_orientation: 'Hướng đặt tàu không hợp lệ',
  bs_invalid_phase: 'Chưa thể làm vậy lúc này',
  bs_invalid_placement: 'Đặt tàu không hợp lệ',
  bs_invalid_player: 'Người chơi không hợp lệ',
  bs_out_of_bounds: 'Ra ngoài bản đồ',
  bs_wrong_ship_size: 'Sai kích thước tàu',

  // Xì dách
  bj_already_bet: 'Bạn đã cược ván này rồi',
  bj_cannot_double: 'Chỉ được gấp đôi khi mới có 2 lá',
  bj_invalid_action: 'Thao tác không hợp lệ',
  bj_invalid_bet: 'Số tiền cược không hợp lệ',
  bj_not_enough_chips: 'Không đủ chip',
  bj_out_of_chips: 'Bạn hết chip rồi',
  bj_wrong_phase: 'Chưa thể làm vậy lúc này',

  // Poker
  tx_must_call: 'Phải Theo trước',
  tx_not_enough_chips: 'Không đủ chip',
  tx_not_enough_chips_go_allin: 'Không đủ chip, hãy Tất tay',
  tx_raise_closed: 'Không thể Tố lúc này',
  tx_raise_too_low: 'Mức Tố quá thấp',
  tx_showdown_start_new: 'Đợi ván kế tiếp chia bài',
  tx_you_all_in: 'Bạn đã Tất tay',
  tx_you_can_check: 'Bạn có thể Xem bài',
  tx_you_folded: 'Bạn đã Bỏ bài',

  // Xúc xắc nói dối
  ld_bid_too_low: 'Phải tăng số lượng, hoặc giữ số lượng và chọn mặt cao hơn',
  ld_invalid_action: 'Thao tác không hợp lệ',
  ld_invalid_bid: 'Số lượng hoặc mặt xúc xắc không hợp lệ',
  ld_nothing_to_challenge: 'Chưa có ai đặt để bắt',
  ld_player_out: 'Bạn hết xúc xắc và đã bị loại',
  ld_reveal_wait: 'Đang mở xúc xắc, chờ vòng sau',
  ld_wrong_phase: 'Chưa thể làm vậy lúc này',

  // Quán bịp
  lb_cannot_challenge_self: 'Không thể tự bắt mình',
  lb_card_not_in_hand: 'Bạn không có lá này',
  lb_max_three_cards: 'Tối đa 3 lá mỗi lượt',
  lb_no_hand: 'Bạn không có bài',
  lb_not_your_shot: 'Chưa đến lượt bạn bóp cò',
  lb_nothing_to_challenge: 'Chưa có gì để bắt',
  lb_select_a_card: 'Chọn một lá bài',
  lb_shooting_in_progress: 'Đang bóp cò, chờ chút',
  lb_wrong_phase: 'Chưa thể làm vậy lúc này',
  lb_you_are_out: 'Bạn đã bị loại',

  // Tiến lên (Big Two)
  bt_card_not_in_hand: 'Bạn không có lá này',
  bt_doesnt_beat: 'Không chặt được bài trước',
  bt_first_must_have_d3: 'Lượt đầu phải đánh kèm 3 Rô',
  bt_invalid_format: 'Dữ liệu không hợp lệ',
  bt_invalid_play: 'Bộ bài không hợp lệ',
  bt_must_lead: 'Bạn phải đánh trước vòng này',
  bt_must_play_highest_single: 'Người sau còn 1 lá: đánh lẻ thì phải đánh lá lớn nhất',
  bt_no_hand: 'Bạn không có bài',

  // Hearts
  ht_already_passed: 'Bạn đã chuyền bài rồi',
  ht_card_not_in_hand: 'Bạn không có lá này',
  ht_illegal_card: 'Không được đánh lá này',
  ht_no_duplicate_selection: 'Không được chọn trùng lá',
  ht_no_hand: 'Bạn không có bài',
  ht_select_3_to_pass: 'Chọn đúng 3 lá để chuyền',
  ht_select_a_card: 'Chọn một lá bài',
  ht_wrong_phase: 'Chưa thể làm vậy lúc này',

  // Ai là gián điệp
  uc_already_voted: 'Bạn đã bỏ phiếu vòng này',
  uc_cannot_vote_self: 'Không được bỏ phiếu cho chính mình',
  uc_chat_too_long: 'Mô tả tối đa 30 ký tự',
  uc_dead: 'Bạn đã bị loại, không thao tác được',
  uc_empty_chat: 'Mô tả không được để trống',
  uc_game_over: 'Ván đã kết thúc',
  uc_invalid_move: 'Thao tác không hợp lệ',
  uc_invalid_phase: 'Chưa thể làm vậy lúc này',
  uc_invalid_target: 'Người bị bỏ phiếu không hợp lệ',
  uc_not_your_speech: 'Chưa đến lượt bạn mô tả',
  uc_word_in_chat: 'Mô tả không được chứa từ khóa của bạn',

  // Số bom
  nb_invalid_guess: 'Số đoán không hợp lệ',
  nb_you_are_out: 'Bạn đã bị loại',

  // Thật hay thách
  td_choose_kind: 'Chọn Thật hoặc Thách',
  td_empty_deck: 'Bộ bài hiện tại hết lá rồi',

  // Cá ngựa
  fc_invalid_plane: 'Quân không hợp lệ',
  fc_must_roll_6_to_launch: 'Phải đổ được 6 mới xuất quân',
  fc_need_to_select_plane: 'Chọn quân trước đã',
  fc_plane_already_home: 'Quân này đã về đích',
  fc_roll_dice_first: 'Đổ xúc xắc trước đã',

  // 2048
  g2048_bad_dir: 'Hướng không hợp lệ',
  g2048_dead: 'Hết nước đi rồi',
  g2048_no_move: 'Không di chuyển được',

  // Dò mìn
  ms_already_revealed: 'Ô này đã mở rồi',
  ms_flagged: 'Ô đã cắm cờ, gỡ cờ trước',
  ms_invalid_action: 'Thao tác không hợp lệ',
  ms_invalid_action_type: 'Loại thao tác không hợp lệ',
  ms_out_of_bounds: 'Tọa độ ngoài bảng',
  ms_you_are_out: 'Bạn đã bị loại, chỉ được xem',

  // Sudoku
  su_eliminated: 'Bạn đã bị loại',
  su_illegal_cell: 'Không được sửa ô đề cho sẵn',
  su_invalid: 'Giá trị không hợp lệ',
  su_no_hints: 'Hết gợi ý rồi',
  su_wrong: 'Sai rồi',

  // Cừu ba ô
  st_already_removed: 'Ô này đã bị lấy rồi',
  st_covered_cannot_click: 'Ô đang bị đè, chưa chọn được',
  st_no_removes_left: 'Hết lượt rút ô',
  st_no_shuffles_left: 'Hết lượt xáo',
  st_no_such_player: 'Không có người chơi này',
  st_no_undos_left: 'Hết lượt hoàn tác',
  st_slot_empty: 'Khay đang trống',
  st_tile_not_found: 'Không tìm thấy ô',
  st_wrong_level: 'Ô không thuộc màn này',
  st_you_are_out: 'Bạn đã bị loại',

  // Tính 24
  tf_already_correct: 'Bạn đúng rồi, chờ hết giờ',
  tf_enter_expression: 'Nhập biểu thức',
  tf_game_not_started: 'Ván chưa bắt đầu',
  tf_invalid_chars: 'Biểu thức có ký tự không hợp lệ',
  tf_invalid_expression: 'Biểu thức không hợp lệ',
  tf_invalid_result: 'Kết quả không hợp lệ',
  tf_not_24: 'Kết quả không bằng 24',
  tf_round_ended_wait_next: 'Hết vòng, chờ vòng sau',
  tf_use_all_4_numbers: 'Phải dùng đủ 4 số',
  tf_wrong_numbers: 'Mỗi số đã cho dùng đúng một lần',
  tf_round_not_over: 'Vòng này chưa kết thúc',

  g_bad_move: 'Nước đi không hợp lệ',

  // Mạt chược
  mj_bad_claim: 'Không thể thực hiện lúc này',
  mj_invalid_claim: 'Không thể thực hiện lúc này',
  mj_bad_swap: 'Phải chọn 3 lá khác nhau cùng chất',
  mj_bad_void_suit: 'Chất khuyết không hợp lệ',
  mj_cannot_chow: 'Không ăn được lá này',
  mj_cannot_kong: 'Không cang được',
  mj_cannot_pung: 'Không phỗng được',
  mj_choose_swap: 'Hãy chọn 3 lá để đổi',
  mj_choose_void: 'Hãy chọn chất khuyết trước',
  mj_invalid_move: 'Nước đi không hợp lệ',
  mj_must_discard: 'Bạn phải đánh một lá',
  mj_must_draw: 'Bạn phải bốc bài trước',
  mj_not_enough_fan: 'Chưa đủ phán để ù',
  mj_not_winning: 'Bài chưa ù được',
  mj_tile_not_in_hand: 'Lá này không có trong tay',
  mj_void_not_satisfied: 'Phải đánh hết chất khuyết mới được ù',

  // Đua đố vui
  qr_reveal_wait: 'Đang công bố đáp án, chờ câu tiếp theo',
  qr_already_answered: 'Bạn đã trả lời câu này',
  qr_invalid_option: 'Lựa chọn không hợp lệ',
  qr_not_now: 'Chưa thể trả lời lúc này',
  qr_invalid_player: 'Người chơi không hợp lệ',

  // Mật mã Da Vinci
  dv_cannot_guess_own: 'Không được đoán quân của mình',
  dv_card_already_revealed: 'Quân này đã lật',
  dv_choose_joker_position: 'Hãy chọn vị trí đặt joker',
  dv_invalid_guess: 'Lượt đoán không hợp lệ',
  dv_invalid_position: 'Vị trí không hợp lệ',
  dv_invalid_target: 'Mục tiêu không hợp lệ',
  dv_must_guess_first: 'Phải đoán ít nhất một lần',
  dv_no_card_there: 'Không có quân ở đó',
  dv_player_out: 'Người chơi đã bị loại',

  // Đấu địa chủ
  ddz_already_robbed: 'Đã cướp rồi',
  ddz_already_voted: 'Đã bỏ phiếu rồi',
  ddz_bid_must_be_0_3: 'Chỉ được gọi 0–3',
  ddz_card_not_in_hand: 'Lá bài không có trên tay',
  ddz_click_next_round: 'Bấm để bắt đầu ván tiếp',
  ddz_doesnt_beat: 'Không chặn được bài trước',
  ddz_invalid_action: 'Thao tác không hợp lệ',
  ddz_invalid_bid_action: 'Thao tác gọi không hợp lệ',
  ddz_invalid_format: 'Dữ liệu không hợp lệ',
  ddz_invalid_play: 'Nước bài không hợp lệ',
  ddz_invalid_vote: 'Phiếu không hợp lệ',
  ddz_must_lead: 'Bạn phải đánh trước',
  ddz_not_eligible_to_rob: 'Không gọi thì không được cướp',
  ddz_not_your_bid: 'Chưa đến lượt bạn gọi',

  // Mèo nổ
  ek_card_no_effect: 'Lá này không có tác dụng lúc này',
  ek_card_not_in_hand: 'Lá bài không có trên tay',
  ek_deck_empty: 'Hết bài để bốc',
  ek_invalid_target: 'Mục tiêu không hợp lệ',
  ek_must_target_player: 'Hãy chọn một người chơi',
  ek_target_out: 'Người đó đã bị loại',
  ek_you_are_out: 'Bạn đã bị loại',

  // Bài con mụ già
  om_invalid_draw_position: 'Vị trí rút không hợp lệ',
  om_no_hand: 'Bạn đã hết bài',
  om_player_no_cards: 'Người này đã hết bài',

  // Chặt nhanh
  pdk_card_not_in_hand: 'Lá bài không có trên tay',
  pdk_click_next_round: 'Bấm để bắt đầu ván tiếp',
  pdk_doesnt_beat: 'Không chặn được bài trên bàn',
  pdk_first_must_have_s3: 'Lượt đầu phải có 3 bích',
  pdk_invalid_format: 'Dữ liệu không hợp lệ',
  pdk_invalid_play: 'Nước bài không hợp lệ',
  pdk_must_beat: 'Bắt buộc phải chặn',
  pdk_must_lead: 'Bạn phải đánh trước',
  pdk_must_play_highest_single: 'Người kế còn 1 lá: phải đánh lá lẻ lớn nhất',

  // Bi-a
  pool_invalid_place: 'Không đặt bi cái ở đó được',
  pool_invalid_shot: 'Cú đánh không hợp lệ',
  pool_place_kitchen: 'Phải đặt bi cái sau vạch đầu bàn',
  pool_wrong_phase: 'Chưa thể làm việc này lúc này',

  // Rummikub
  rk_all_table_tiles_must_regroup: 'Mọi quân trên bàn phải được xếp lại vào nhóm',
  rk_already_played: 'Bạn đã đánh trong lượt này',
  rk_cannot_form_set: 'Không tạo được nhóm',
  rk_cannot_join_set: 'Không ghép được vào nhóm này',
  rk_card_not_in_hand: 'Quân không có trên tay',
  rk_illegal_sets: 'Có nhóm không hợp lệ',
  rk_invalid_play: 'Nước đi không hợp lệ',
  rk_invalid_set: 'Nhóm không hợp lệ',
  rk_invalid_tile: 'Quân không hợp lệ',
  rk_need_break_ice: 'Cần phá băng (tổng ≥ 30) trước',
  rk_submit_at_least_one_set: 'Hãy xếp ít nhất một nhóm',
  rk_table_empty: 'Trên bàn chưa có nhóm nào',
  rk_use_at_least_one_own: 'Phải dùng ít nhất 1 quân trên tay',

  // Rắn, Dưa hấu, Ca-rô 3×3
  sb_cannot_reverse: 'Không được quay đầu',
  sb_invalid_direction: 'Hướng không hợp lệ',
  sb_player_not_found: 'Không tìm thấy người chơi',
  sb_you_are_out: 'Bạn đã bị loại',
  sk_you_are_out: 'Bạn đã bị loại',
  ttt_invalid_cell: 'Ô không hợp lệ',
  ttt_position_occupied: 'Ô này đã có quân',

  // Tam Quốc Sát
  sg_bad_card: 'Lá bài không hợp lệ',
  sg_bad_skill: 'Kỹ năng không hợp lệ',
  sg_bad_target: 'Mục tiêu không hợp lệ',
  sg_discard_count: 'Số lá bỏ không đúng',
  sg_not_now: 'Chưa thể làm việc này lúc này',
  sg_not_your_turn: 'Chưa đến lượt bạn',
  sg_skill_used: 'Kỹ năng đã dùng trong lượt này',
};

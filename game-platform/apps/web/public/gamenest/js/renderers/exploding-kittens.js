// public/js/renderers/exploding-kittens.js
// Exploding Kittens (Mèo nổ) renderer
// Game Hub: Vietnamese strings.
window.__LANG = window.__LANG || {};
window.__LANG.vi = Object.assign(window.__LANG.vi || {}, {
  drew_cards: 'Bạn bốc được',
  got_cards: 'Bạn nhận được',
  ek_ann_attack: '%s tấn công %s',
  ek_cancel: 'Hủy',
  ek_card_attack: 'Tấn công',
  ek_card_defuse: 'Gỡ bom',
  ek_card_explode: 'Mèo nổ',
  ek_card_future: 'Xem trước',
  ek_card_nope: 'Né',
  ek_card_shuffle: 'Xáo bài',
  ek_card_skip: 'Bỏ lượt',
  ek_card_steal: 'Cướp bài',
  ek_cards_count: ' lá',
  ek_dead_indicator: ' 💀',
  ek_discard: 'Bài đã đánh',
  ek_draw: 'Bốc bài',
  ek_draw_pile: 'Chồng bài',
  ek_future_title: '🔮 %s lá tiếp theo (lá bên trái được bốc trước)',
  ek_msg_attack: '⚔️ %s tấn công %s',
  ek_msg_defuse: '🔧 %s đã gỡ bom!',
  ek_msg_draw: '%s bốc một lá, hết lượt',
  ek_msg_explode: '💥 %s bốc trúng Mèo nổ!',
  ek_msg_future: '%s đánh 🔮 Xem trước',
  ek_msg_shuffle: '%s đánh 🔀 Xáo bài',
  ek_msg_skip: '%s đánh ⏭️ Bỏ lượt',
  ek_msg_steal: '%s đánh Cướp bài',
  ek_msg_stolen_victim: '😱 Lá %s của bạn đã bị cướp!',
  ek_msg_stolen_you: '🎉 Bạn cướp được %s',
  ek_next_player: 'người kế tiếp',
  ek_owe_n: 'Phải bốc %s lượt liền',
  ek_owe_you_n: 'Bạn phải bốc %s lượt liền',
  ek_place_2nd: 'Thứ 2 từ trên xuống',
  ek_place_3rd: 'Thứ 3 từ trên xuống',
  ek_place_bottom: 'Dưới cùng',
  ek_place_random: 'Chỗ ngẫu nhiên',
  ek_place_sub: 'Chồng bài còn %s lá. Chọn chỗ đặt (người khác không thấy)',
  ek_place_title: 'Đặt mèo nổ trở lại chồng bài',
  ek_place_top: 'Trên cùng (lá được bốc tiếp theo)',
  ek_placing: '%s đang đặt mèo nổ trở lại...',
  ek_play_or_skip: 'Đánh bài, hoặc bốc bài để hết lượt',
  ek_player_fallback: 'Người chơi ',
  ek_player_wins: ' thắng',
  ek_please_draw: 'Hãy bốc bài',
  ek_scroll_hint: '👈 Vuốt để xem hết bài →',
  ek_target_attack_verb: 'Đẩy lượt cho',
  ek_target_prompt: ' người chơi nào?',
  ek_target_steal_verb: 'Cướp bài của',
  ek_toast_no_attack_target: 'Không có ai để tấn công',
  ek_toast_no_steal_target: 'Không có ai để cướp bài',
  ek_toast_not_turn: 'Chưa đến lượt bạn',
  ek_waiting: 'Đang chờ đối thủ...',
  ek_you: 'Bạn',
  ek_you_eliminated: 'Bạn đã bị loại, đang xem...',
  ek_you_win: '🎉 Bạn thắng!',
});
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var STYLES = '' +
    '.ek-game{width:100%;display:flex;flex-direction:column;gap:8px;}' +
    '.ek-opponents{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;}' +
    '.ek-opp{background:var(--bg);border-radius:14px;padding:10px 14px;text-align:center;min-width:80px;border:2px solid transparent;transition:border-color .25s;}' +
    '.ek-opp.active{border-color:var(--accent);background:var(--surface);animation:pulse 2s ease infinite;}' +
    '.ek-opp.dead{opacity:.35;text-decoration:line-through;}' +
    '.ek-opp .name{font-size:13px;font-weight:600;}' +
    '.ek-opp .count{font-size:20px;font-weight:800;}' +
    '.ek-center{display:flex;gap:20px;justify-content:center;align-items:center;padding:8px 0;}' +
    '.ek-pile{width:80px;height:110px;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;color:#fff;}' +
    '.ek-draw-pile{font-size:22px;position:relative;box-shadow:0 2px 8px rgba(0,0,0,.2);}' +
    '.ek-draw-pile .label{font-size:11px;opacity:.8;margin-top:2px;}' +
    '.ek-discard{background:transparent;border:1.5px dashed rgba(28,27,25,.25);color:var(--text-muted);font-size:22px;}' +
    '.ek-future{background:var(--accent-dim);border-radius:14px;padding:14px;text-align:center;}' +
    '.ek-future .ftitle{font-size:13px;font-weight:700;color:var(--text-muted);margin-bottom:6px;}' +
    '.ek-future .fcards{display:flex;gap:6px;justify-content:center;}' +
    '.ek-fcard{width:52px;height:70px;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:11px;font-weight:700;color:#fff;word-break:keep-all;overflow:hidden;}' +
    '.ek-fcard .ekv{font-size:18px;line-height:1;}' +
    '.ek-fcard .ekl{font-size:9px;font-weight:600;opacity:.9;line-height:1.1;max-width:48px;text-align:center;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}' +
    '.ek-hand-wrap{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;padding:4px 2px;margin:0 -4px;}' +
    '.ek-hand-wrap::-webkit-scrollbar{height:3px;}' +
    '.ek-hand-wrap::-webkit-scrollbar-thumb{background:#ddd;border-radius:4px;}' +
    '.ek-hand{display:flex;gap:6px;min-height:90px;padding:2px 4px;}' +
    '.ek-card{width:64px;height:90px;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,.15);cursor:pointer;transition:transform .12s;flex-shrink:0;position:relative;color:#fff;}' +
    '.ek-card:active{transform:scale(.94);}' +
    '.ek-card .ekv{font-size:22px;line-height:1;}' +
    '.ek-card .ekl{font-size:10px;font-weight:700;opacity:.85;margin-top:2px;line-height:1.2;word-break:keep-all;overflow:hidden;max-width:60px;text-align:center;}' +
    '.ek-card,.ek-fcard{position:relative;display:flex;flex-direction:column;background:#fffdf8 !important;color:var(--ek);border:1px solid rgba(28,27,25,.12);box-shadow:0 1px 2px rgba(0,0,0,.08),0 2px 6px rgba(0,0,0,.06);overflow:hidden;padding:0;justify-content:flex-start;align-items:stretch;}' +
    '.ek-card::after,.ek-fcard::after{content:"";position:absolute;inset:3px;border:1px solid color-mix(in srgb,var(--ek) 30%,transparent);border-radius:7px;pointer-events:none;}' +
    '.ek-band{background:var(--ek);color:#fff;font-size:10px;font-weight:800;text-align:center;padding:4px 2px 3px;letter-spacing:.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.ek-ico{flex:1;display:flex;align-items:center;justify-content:center;}' +
    '.ek-ico{background:color-mix(in srgb,var(--ek) 14%,#fff);}.ek-ico svg{width:92%;height:auto;max-height:100%;}' +
    '.ek-card.ek-t-explode{background:#1f1d1b !important;color:#ff6b4a;}.ek-t-explode .ek-ico{background:radial-gradient(circle at 50% 60%,#4a2a40,#1f1d1b);}' +
    '.ek-fcard .ek-band{font-size:8px;padding:3px 1px 2px;}' +
    '@media (hover:hover){.ek-card:hover{transform:translateY(-6px);box-shadow:0 10px 20px rgba(0,0,0,.16);}}' +
    '.ek-pile-back{position:relative;background:linear-gradient(150deg,#2b2926,#161514) !important;color:#fff;overflow:hidden;}' +
    '.ek-pile-back::before{content:"";position:absolute;inset:4px;border:1px solid rgba(255,255,255,.14);border-radius:8px;}' +
    '.ek-flash{position:fixed;inset:0;z-index:300;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(255,120,70,.55),rgba(192,57,43,.25) 35%,transparent 70%);animation:ekFlash .9s var(--ease,ease) forwards;}' +
    '.ek-ring{position:fixed;left:50%;top:50%;width:80px;height:80px;margin:-40px 0 0 -40px;border-radius:50%;border:6px solid #ff6b4a;z-index:301;pointer-events:none;animation:ekRing .8s cubic-bezier(.2,.8,.2,1) forwards;}' +
    '@keyframes ekFlash{0%{opacity:0;}15%{opacity:1;}100%{opacity:0;}}' +
    '@keyframes ekRing{0%{transform:scale(.2);opacity:1;}100%{transform:scale(6);opacity:0;border-width:1px;}}' +
    '@media (prefers-reduced-motion:reduce){.ek-ring{display:none;}.ek-shake{animation:none;}}' +
    '.ek-fslot{display:flex;flex-direction:column;align-items:center;gap:3px;}' +
    '.ek-fnum{font-size:11px;font-weight:800;color:var(--text-muted);}' +
    '.ek-owe{display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;background:#b8552b;color:#fff;font-size:11px;font-weight:800;}' +
    '.ek-owe-me{text-align:center;}.ek-owe-me .ek-owe{font-size:13px;padding:4px 12px;}' +
    '.ek-place-opts{display:flex;flex-direction:column;gap:8px;margin-bottom:12px;}' +
    '.ek-place-sub{font-size:13px;color:var(--text-muted);margin:-8px 0 12px;}' +
    '.ek-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;}' +
    '.ek-btn-favor{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;}' +
    '.ek-status{text-align:center;font-size:14px;color:var(--text-muted);min-height:20px;}' +
    '.ek-target-picker{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:200;display:flex;align-items:center;justify-content:center;}' +
    '.ek-picker-card{background:var(--surface);border-radius:18px;padding:20px;text-align:center;min-width:220px;box-shadow:0 8px 30px rgba(0,0,0,.25);}' +
    '.ek-picker-title{font-size:15px;font-weight:700;margin-bottom:14px;}' +
    '.ek-picker-btns{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:12px;}' +
    '.ek-action-log{text-align:center;font-size:13px;font-weight:600;min-height:20px;padding:4px 0;transition:color .2s;}' +
    '.ek-explosion{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:300;pointer-events:none;}' +
    '.ek-boom{font-size:130px;animation:ekBoom 1.3s ease forwards;filter:drop-shadow(0 0 20px rgba(231,76,60,.7));}' +
    '@keyframes ekBoom{0%{transform:scale(.2) rotate(-12deg);opacity:0;}18%{transform:scale(1.5) rotate(8deg);opacity:1;}45%{transform:scale(1.1) rotate(-4deg);opacity:1;}100%{transform:scale(2.4);opacity:0;}}' +
    '.ek-shake{animation:ekShake .5s ease;}' +
    '@keyframes ekShake{0%,100%{transform:translateX(0);}20%{transform:translateX(-8px);}40%{transform:translateX(8px);}60%{transform:translateX(-6px);}80%{transform:translateX(6px);}}' +
    '.ek-opp.boom{animation:ekShake .5s ease;border-color:#e74c3c!important;}' +
    '@media(max-width:400px){.ek-card{width:54px;height:78px;}.ek-card .ekv{font-size:18px;}.ek-card .ekl{font-size:9px;}.ek-fcard{width:44px;height:60px;}.ek-fcard .ekv{font-size:16px;}}';

  // Game Hub: our own drawn cat for each card (original art, no third-party images)
  var INK = '#1e1650';
  var EYES = {
    happy: '<circle cx="18.5" cy="26" r="2.2" fill="' + INK + '"/><circle cx="29.5" cy="26" r="2.2" fill="' + INK + '"/><circle cx="19.2" cy="25.3" r=".7" fill="#fff" stroke="none"/><circle cx="30.2" cy="25.3" r=".7" fill="#fff" stroke="none"/>',
    angry: '<circle cx="18.5" cy="26.5" r="2" fill="' + INK + '"/><circle cx="29.5" cy="26.5" r="2" fill="' + INK + '"/><path d="M15 21.5l6 2.6M33 21.5l-6 2.6"/>',
    sleep: '<path d="M16.3 26q2.2 2 4.4 0M27.3 26q2.2 2 4.4 0"/>',
    wide: '<circle cx="18.5" cy="26" r="3.2" fill="#fff"/><circle cx="29.5" cy="26" r="3.2" fill="#fff"/><circle cx="18.5" cy="26.4" r="1.1" fill="' + INK + '"/><circle cx="29.5" cy="26.4" r="1.1" fill="' + INK + '"/>',
    swirl: '<circle cx="18.5" cy="26" r="2.8" fill="#fff"/><circle cx="29.5" cy="26" r="2.8" fill="#fff"/><path d="M18.5 26a1 1 0 1 1 1 1.2M29.5 26a1 1 0 1 1 1 1.2" stroke-width="1.1"/>',
    sly: '<path d="M16 25.5h5M27 25.5h5"/><circle cx="19.5" cy="26.8" r="1.3" fill="' + INK + '"/><circle cx="30.5" cy="26.8" r="1.3" fill="' + INK + '"/>',
    flat: '<path d="M16 26h5M27 26h5" stroke-width="2.2"/>'
  };
  var MOUTH = {
    smile: '<path d="M21 33q3 2.6 6 0"/>',
    open: '<ellipse cx="24" cy="34.6" rx="2" ry="2.4" fill="#7a2040"/>',
    flat: '<path d="M21.5 34h5"/>'
  };
  // [fur, eyes, mouth, prop]
  var CATS = {
    explode: ['#7a73a8', 'wide', 'open', '<circle cx="38" cy="38" r="7.5" fill="#15102f" stroke="#ff8fa3"/><path d="M42.5 32.5l2.5-3" stroke="#15102f" stroke-width="2.2"/><path d="M45.5 24.5l.9 2.6 2.6.4-2 1.6.6 2.6-2.1-1.4-2.1 1.4.6-2.6-2-1.6 2.6-.4z" fill="#ffc93c" stroke="#ff6b4a" stroke-width="1"/>'],
    defuse: ['#ffb347', 'happy', 'smile', '<g transform="translate(37 37) rotate(-35)"><path d="M0 0l11-3.5M0 0l11 3.5" stroke-width="2.4"/><circle cx="-3.2" cy="-2.8" r="2.8" fill="#fff"/><circle cx="-3.2" cy="2.8" r="2.8" fill="#fff"/></g>'],
    attack: ['#ff8a3d', 'angry', 'open', '<path d="M40 2l-7 10h4.5l-3 9 9-11.5h-4.5l3.5-7.5z" fill="#ffc93c"/>'],
    skip: ['#b9b6cc', 'sleep', 'flat', '<path d="M35 5h5l-5 5h5M41.5 12h3l-3 3h3" stroke-width="1.5"/>'],
    future: ['#fff6e6', 'wide', 'smile', '<circle cx="38" cy="37" r="7" fill="#d9ccff"/><circle cx="36" cy="35" r="1.8" fill="#fff" stroke="none"/><path d="M32 45.5h12" stroke-width="2.6"/>'],
    shuffle: ['#ffd29a', 'swirl', 'open', '<rect x="1.5" y="3" width="7.5" height="10.5" rx="1.6" fill="#fff" transform="rotate(-18 5 8)"/><rect x="38.5" y="3" width="7.5" height="10.5" rx="1.6" fill="#fff" transform="rotate(18 42 8)"/>'],
    favor: ['#e9e0d2', 'sly', 'smile', '<rect x="33" y="31" width="10" height="14" rx="2" fill="#fff" transform="rotate(12 38 38)"/><path d="M38 36.5c-1.6-1.6-3.6.4-1.8 2l1.8 1.6 1.8-1.6c1.8-1.6-.2-3.6-1.8-2z" fill="#e2486a" stroke="none"/>'],
    steal: ['#e9e0d2', 'sly', 'smile', '<rect x="33" y="31" width="10" height="14" rx="2" fill="#fff" transform="rotate(12 38 38)"/><path d="M38 36.5c-1.6-1.6-3.6.4-1.8 2l1.8 1.6 1.8-1.6c1.8-1.6-.2-3.6-1.8-2z" fill="#e2486a" stroke="none"/>'],
    nope: ['#fff', 'flat', 'flat', '<circle cx="40" cy="8" r="6.5" fill="#e2486a"/><path d="M37.3 5.3l5.4 5.4M42.7 5.3l-5.4 5.4" stroke="#fff" stroke-width="2.2"/>']
  };
  function cardIcon(type) {
    var c = CATS[type] || CATS.skip;
    return '<svg viewBox="0 0 48 48" aria-hidden="true"><g stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" fill="none">' +
      '<path d="M11 23L12 7.5l9.5 8.5z" fill="' + c[0] + '"/><path d="M37 23L36 7.5l-9.5 8.5z" fill="' + c[0] + '"/>' +
      '<path d="M13.3 12.5l.5 5.5 3.6-1.6zM34.7 12.5l-.5 5.5-3.6-1.6z" fill="#ff8fa3" stroke="none"/>' +
      '<ellipse cx="24" cy="28" rx="15" ry="13" fill="' + c[0] + '"/>' +
      EYES[c[1]] + '<path d="M22.6 30.4h2.8L24 32z" fill="#ff6b8b"/>' + MOUTH[c[2]] +
      '<path d="M8 30h5.5M8.5 33.5l5-1.3M40 30h-5.5M39.5 33.5l-5-1.3" stroke-width="1"/>' +
      c[3] + '</g></svg>';
  }
  // Kept for the steal notice text, which is plain text (no HTML)
  var CARD_ICONS = {
    explode: '✹', defuse: '✂', attack: '⚡', skip: '⏭', future: '◉',
    shuffle: '⇄', favor: '→', steal: '→', nope: '⊘'
  };
  var CARD_NAME_KEYS = {
    explode: 'ek_card_explode', defuse: 'ek_card_defuse', attack: 'ek_card_attack',
    skip: 'ek_card_skip', future: 'ek_card_future', shuffle: 'ek_card_shuffle', favor: 'ek_card_steal',
    steal: 'ek_card_steal', nope: 'ek_card_nope'
  };
  var CARD_COLORS = {
    explode: '#c0392b', defuse: '#2c8a57', attack: '#b8552b',
    skip: '#2d6fb5', future: '#7a4fb0', shuffle: '#1f8a86', favor: '#b8862b',
    steal: '#3d4a5c', nope: '#8a2c4f'
  };

  // Paper card with coloured header band (name) and a line icon in the centre
  function cardHtml(c, cls, extraAttrs) {
    var color = CARD_COLORS[c.type] || '#555';
    var name = _t(CARD_NAME_KEYS[c.type]) || c.type;
    return '<div class="' + cls + ' ek-t-' + c.type + '" style="--ek:' + color + '"' + (extraAttrs || '') + '>' +
      '<div class="ek-band">' + name + '</div>' +
      '<div class="ek-ico">' + cardIcon(c.type) + '</div>' +
    '</div>';
  }

  window.gameRenderers.set('exploding-kittens', {
    init: function(container) {
      injectStylesOnce('ekStyles', STYLES);
      if (drawTracker) drawTracker.reset();
      _attackSeen = undefined;
      container.innerHTML =
        '<div class="ek-game">' +
          '<div class="ek-opponents" id="ekOpps"></div>' +
          '<div class="ek-action-log" id="ekActionLog"></div>' +
          '<div class="ek-center">' +
            '<div class="ek-pile ek-draw-pile ek-pile-back" id="ekDrawPile"><span id="ekDrawCount">0</span><div class="label">' + _t('ek_draw_pile') + '</div></div>' +
            '<div class="ek-pile ek-discard" id="ekDiscard"><span id="ekDiscardCount">0</span><div class="label">' + _t('ek_discard') + '</div></div>' +
          '</div>' +
          '<div class="ek-future" id="ekFuture" style="display:none"></div>' +
          '<div class="ek-owe-me" id="ekOweMe"></div>' +
          '<div class="ek-hand-wrap" id="ekHandWrap"><div class="ek-hand" id="ekHand"></div></div>' +
          '<div id="ekScrollHint" style="display:none;text-align:center;font-size:11px;color:var(--text-muted);padding:2px 0;">' + _t('ek_scroll_hint') + '</div>' +
          '<div id="ekStealMsg" style="text-align:center;font-size:13px;font-weight:600;min-height:20px;padding:2px 0;"></div>' +
          '<div class="ek-actions">' +
            '<button class="btn btn-primary btn-sm" id="ekDrawBtn">' + _t('ek_draw') + '</button>' +
          '</div>' +
          '<div class="ek-status" id="ekStatus"></div>' +
          '<div class="ek-target-picker" id="ekTargetPicker" style="display:none"></div>' +
          '<div class="ek-target-picker" id="ekPlacePicker" style="display:none"></div>' +
        '</div>';

      document.getElementById('ekDrawBtn').addEventListener('click', function() {
        window.makeGameMove({ draw: true });
      });
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.hands || state.hands.length === 0) return;

      renderOpponents(state, playerIndex);
      renderCenter(state);
      renderFuture(state, playerIndex);
      renderHand(state, playerIndex);
      announceDrawn(state, playerIndex);
      announceAttack(state, playerIndex);
      renderPlacePicker(state, playerIndex);
      renderActions(state, playerIndex);
      renderStatus(state, playerIndex);
      renderActionLog(state, playerIndex);
      maybeExplode(state);
    }
  });

  var _lastAnimSeq = -1;
  var drawTracker = window.Motion ? Motion.handTracker() : null;

  // Popup with the cards that just arrived (drawn, or taken with a steal/favor), then a glow in the hand.
  // A drawn exploding kitten has its own explosion effect, so it gets no popup.
  function announceDrawn(state, selfIdx) {
    if (!drawTracker) return;
    var hand = state.hands[selfIdx] || [];
    var fresh = drawTracker.diff(hand.map(function(c) { return c.id; }));
    var cards = hand.filter(function(c) { return fresh.indexOf(c.id) >= 0 && c.type !== 'explode'; });
    if (cards.length) {
      var la = state.lastAction;
      var drew = la && la.type === 'draw' && la.player === selfIdx;
      Motion.showDrawn(_t(drew ? 'drew_cards' : 'got_cards'),
        cards.map(function(c) { return cardHtml(c, 'ek-card', ''); }).join(''),
        cards.map(function(c) { return 'ek:' + c.id; }));
    }
    Motion.refreshGlow(document.getElementById('ekHand'));
  }

  function renderActionLog(state, selfIdx) {
    var el = document.getElementById('ekActionLog');
    if (!el) return;
    var la = state.lastAction;
    if (!la) { el.textContent = ''; return; }
    var who = la.player === selfIdx ? _t('ek_you') : (window.getPlayerName ? window.getPlayerName(la.player) : (_t('ek_player_fallback') + (la.player + 1)));
    var msg = '', color = 'var(--text-muted)';
    switch (la.type) {
      case 'explode':
        msg = _tf('ek_msg_explode', who); color = '#e74c3c'; break;
      case 'defuse':
        msg = _tf('ek_msg_defuse', who); color = '#2ecc71'; break;
      case 'skip':
        msg = _tf('ek_msg_skip', who); break;
      case 'attack':
        var tgt = (la.target != null && la.target !== la.player) ? (window.getPlayerName ? window.getPlayerName(la.target) : (_t('ek_player_fallback') + (la.target + 1))) : _t('ek_next_player');
        msg = _tf('ek_msg_attack', who, tgt); color = '#c0392b'; break;
      case 'future':
        msg = _tf('ek_msg_future', who); break;
      case 'shuffle':
        msg = _tf('ek_msg_shuffle', who); break;
      case 'favor':
      case 'steal':
        msg = _tf('ek_msg_steal', who); break;
      case 'draw':
        msg = _tf('ek_msg_draw', who); break;
      default:
        msg = '';
    }
    el.textContent = msg;
    el.style.color = color;
  }

  function maybeExplode(state) {
    var la = state.lastAction;
    if (!la || la.type !== 'explode') { _lastAnimSeq = state.actionSeq || _lastAnimSeq; return; }
    if (la.seq === _lastAnimSeq) return;
    _lastAnimSeq = la.seq;
    playExplosion(la.player);
  }

  function playExplosion(victimIdx) {
    var ov = document.createElement('div');
    ov.className = 'ek-explosion';
    ov.innerHTML = '<div class="ek-flash"></div><div class="ek-ring"></div>';
    document.body.appendChild(ov);
    var board = document.querySelector('.ek-game');
    if (board) {
      board.classList.add('ek-shake');
      setTimeout(function() { board.classList.remove('ek-shake'); }, 600);
    }
    setTimeout(function() { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 1400);
  }

  function renderOpponents(state, selfIdx) {
    var el = document.getElementById('ekOpps');
    if (!el) return;
    var html = '';
    for (var i = 0; i < state.hands.length; i++) {
      if (i === selfIdx) continue;
      var count = state.hands[i] ? state.hands[i].length : 0;
      var active = i === state.currentPlayer ? ' active' : '';
      var dead = !state.alive[i] ? ' dead' : '';
      html += '<div class="ek-opp' + active + dead + '">' +
        '<div class="name">' + (window.getPlayerName ? window.getPlayerName(i) : (_t('ek_player_fallback') + (i + 1))) + (dead ? _t('ek_dead_indicator') : '') + '</div>' +
        '<div class="count">' + count + '</div><div style="font-size:11px;color:var(--text-muted)">' + _t('ek_cards_count') + '</div>' +
        (owed(state, i) > 1 ? '<div class="ek-owe">' + _tf('ek_owe_n', owed(state, i)) + '</div>' : '') + '</div>';
    }
    el.innerHTML = html;
    var me = document.getElementById('ekOweMe');
    if (me) {
      var n = owed(state, selfIdx);
      me.innerHTML = n > 1 ? '<span class="ek-owe">' + _tf('ek_owe_you_n', n) + '</span>' : '';
    }
  }

  // How many draws a player still has to make before the turn passes on (an attack adds one)
  function owed(state, i) {
    if (state.winner !== null || i !== state.currentPlayer || !state.alive[i]) return 0;
    return ((state.extraTurns && state.extraTurns[i]) || 0) + 1;
  }

  // Centre card for every attack: who passed the turns to whom, and how many draws that is now
  var _attackSeen;
  function announceAttack(state, selfIdx) {
    var la = state.lastAction;
    var key = la && la.type === 'attack' ? la.seq : null;
    var prev = _attackSeen;
    _attackSeen = key;
    if (prev === undefined || key === null || key === prev || !window.Motion) return;
    var name = function(i) { return i === selfIdx ? _t('ek_you') : (window.getPlayerName ? window.getPlayerName(i) : (_t('ek_player_fallback') + (i + 1))); };
    var n = owed(state, la.target);
    Motion.announce(_tf('ek_ann_attack', name(la.player), name(la.target)), {
      icon: '⚡', tone: la.target === selfIdx ? 'warn' : 'info',
      sub: n > 1 ? _tf(la.target === selfIdx ? 'ek_owe_you_n' : 'ek_owe_n', n) : ''
    });
  }

  // After a defuse the player chooses where the kitten goes back into the deck
  var PLACE_OPTS = [[0, 'ek_place_top'], [1, 'ek_place_2nd'], [2, 'ek_place_3rd'], ['bottom', 'ek_place_bottom'], ['random', 'ek_place_random']];
  function renderPlacePicker(state, selfIdx) {
    var el = document.getElementById('ekPlacePicker');
    if (!el) return;
    var mine = state.phase === 'place' && state.currentPlayer === selfIdx && state.winner === null;
    if (!mine) { el.style.display = 'none'; el.innerHTML = ''; return; }
    if (el.style.display !== 'none') return; // already open; keep it as it is
    var len = state.deck ? state.deck.length : 0;
    var html = '<div class="ek-picker-card"><div class="ek-picker-title">' + _t('ek_place_title') + '</div>' +
      '<div class="ek-place-sub">' + _tf('ek_place_sub', len) + '</div><div class="ek-place-opts">';
    PLACE_OPTS.forEach(function(o) {
      if (typeof o[0] === 'number' && o[0] >= len) return; // the deck is not that deep
      html += '<button class="btn ' + (o[0] === 'random' ? 'btn-primary' : 'btn-outline') + ' btn-sm" data-pos="' + o[0] + '">' + _t(o[1]) + '</button>';
    });
    html += '</div></div>';
    el.innerHTML = html;
    el.style.display = 'flex';
    el.querySelectorAll('[data-pos]').forEach(function(b) {
      b.addEventListener('click', function() {
        var v = b.getAttribute('data-pos');
        el.style.display = 'none';
        window.makeGameMove({ position: /^\d+$/.test(v) ? parseInt(v, 10) : v });
      });
    });
  }

  function renderCenter(state) {
    document.getElementById('ekDrawCount').textContent = state.deck ? state.deck.length : 0;
    document.getElementById('ekDiscardCount').textContent = state.discard ? state.discard.length : 0;
  }

  function renderFuture(state, selfIdx) {
    var el = document.getElementById('ekFuture');
    if (!el) return;
    if (state.peekedCards && state.currentPlayer === selfIdx && state.phase === 'play') {
      el.style.display = 'block';
      var html = '<div class="ftitle">' + _tf('ek_future_title', state.peekedCards.length) + '</div><div class="fcards">';
      // peekedCards[0] is the top of the deck: show it first (left), numbered in draw order
      for (var i = 0; i < state.peekedCards.length; i++) {
        html += '<div class="ek-fslot"><span class="ek-fnum">' + (i + 1) + '</span>' + cardHtml(state.peekedCards[i], 'ek-fcard') + '</div>';
      }
      html += '</div>';
      el.innerHTML = html;
    } else {
      el.style.display = 'none';
    }
  }

  function renderHand(state, selfIdx) {
    var el = document.getElementById('ekHand');
    if (!el) return;
    var hand = state.hands[selfIdx];
    if (!hand || hand.length === 0) { el.innerHTML = ''; return; }
    var isMyTurn = state.currentPlayer === selfIdx && state.alive[selfIdx];
    var inPlay = state.phase === 'play' && isMyTurn;
    var html = '';
    for (var i = 0; i < hand.length; i++) {
      var c = hand[i];
      html += cardHtml(c, 'ek-card', ' data-id="' + c.id + '" data-mo-key="ek:' + c.id + '"');
    }
    el.innerHTML = html;

    // Click handlers
    var cards = el.children;
    for (var j = 0; j < cards.length; j++) {
      (function(cardEl, card) {
        cardEl.addEventListener('click', function() {
          if (!inPlay) { showToast(_t('ek_toast_not_turn')); return; }
          if (card.type === 'steal' || card.type === 'favor' || card.type === 'attack') {
            var alive = [];
            state.alive.forEach(function(a, i) { if (a && i !== selfIdx) alive.push(i); });
            var noTargetMsg = card.type === 'attack' ? _t('ek_toast_no_attack_target') : _t('ek_toast_no_steal_target');
            if (alive.length === 0) {
              showToast(noTargetMsg);
            } else if (alive.length === 1) {
              window.makeGameMove({ cardId: card.id, targetPlayer: alive[0] });
            } else {
              showTargetPicker(card, alive);
            }
            return;
          }
          window.makeGameMove({ cardId: card.id });
        });
      })(cards[j], hand[j]);
    }

    // Scroll hint when hand > 5 cards
    var hintEl = document.getElementById('ekScrollHint');
    var handWrap = document.getElementById('ekHandWrap');
    if (hintEl && handWrap) {
      if (hand.length > 5 && isMyTurn) {
        hintEl.style.display = '';
        if (!handWrap.dataset.scrollWatched) {
          handWrap.dataset.scrollWatched = '1';
          handWrap.addEventListener('scroll', function() {
            hintEl.style.opacity = '0';
            hintEl.style.transition = 'opacity 0.5s';
            setTimeout(function() { hintEl.style.display = 'none'; }, 500);
          }, { once: true });
        }
      } else {
        hintEl.style.display = 'none';
      }
    }
  }

  function renderActions(state, selfIdx) {
    var drawBtn = document.getElementById('ekDrawBtn');
    if (!drawBtn) return;
    var isMyTurn = state.currentPlayer === selfIdx && state.alive[selfIdx];
    if (isMyTurn && state.phase === 'draw') {
      drawBtn.style.display = '';
      drawBtn.textContent = _t('ek_draw');
    } else if (isMyTurn && state.phase === 'play') {
      drawBtn.style.display = '';
      drawBtn.textContent = _t('ek_draw');
    } else {
      drawBtn.style.display = 'none';
    }
  }

  function renderStatus(state, selfIdx) {
    var el = document.getElementById('ekStatus');
    if (!el) return;
    if (state.winner !== null) {
      el.textContent = state.winner === selfIdx ? _t('ek_you_win') : '💀 ' + (window.getPlayerName ? window.getPlayerName(state.winner) : (_t('ek_player_fallback') + (state.winner + 1))) + _t('ek_player_wins');
    } else if (!state.alive[selfIdx]) {
      el.textContent = _t('ek_you_eliminated');
    } else if (state.phase === 'place') {
      el.textContent = state.currentPlayer === selfIdx ? _t('ek_place_title')
        : _tf('ek_placing', window.getPlayerName ? window.getPlayerName(state.currentPlayer) : (_t('ek_player_fallback') + (state.currentPlayer + 1)));
    } else if (state.currentPlayer === selfIdx) {
      el.textContent = state.phase === 'play' ? _t('ek_play_or_skip') : _t('ek_please_draw');
    } else {
      el.textContent = _t('ek_waiting');
    }

    // Steal notification
    var stealEl = document.getElementById('ekStealMsg');
    if (stealEl) {
      if (state.lastSteal) {
        var ls = state.lastSteal;
        var cardName = _t(CARD_NAME_KEYS[ls.cardType]) || ls.cardType;
        var cardIcon = CARD_ICONS[ls.cardType] || '?';
        if (ls.stealer === selfIdx) {
          stealEl.textContent = _tf('ek_msg_stolen_you', cardIcon + ' ' + cardName);
          stealEl.style.color = '#2ecc71';
        } else if (ls.victim === selfIdx) {
          stealEl.textContent = _tf('ek_msg_stolen_victim', cardIcon + ' ' + cardName);
          stealEl.style.color = '#e74c3c';
        } else {
          stealEl.textContent = '';
        }
      } else {
        stealEl.textContent = '';
      }
    }
  }

  function showTargetPicker(card, targets) {
    var el = document.getElementById('ekTargetPicker');
    if (!el) return;
    var verb = card.type === 'attack' ? _t('ek_target_attack_verb') : _t('ek_target_steal_verb');
    var html = '<div class="ek-picker-card"><div class="ek-picker-title">' + verb + _t('ek_target_prompt') + '</div><div class="ek-picker-btns">';
    targets.forEach(function(i) {
      html += '<button class="btn btn-primary btn-sm" data-target="' + i + '">' + (window.getPlayerName ? window.getPlayerName(i) : (_t('ek_player_fallback') + ' ' + (i + 1))) + '</button>';
    });
    html += '</div><button class="btn btn-outline btn-sm ek-picker-cancel">' + _t('ek_cancel') + '</button></div>';
    el.innerHTML = html;
    el.style.display = 'flex';
    el.querySelectorAll('[data-target]').forEach(function(b) {
      b.addEventListener('click', function() {
        el.style.display = 'none';
        window.makeGameMove({ cardId: card.id, targetPlayer: parseInt(b.dataset.target, 10) });
      });
    });
    var cancel = el.querySelector('.ek-picker-cancel');
    if (cancel) cancel.addEventListener('click', function() { el.style.display = 'none'; });
    el.onclick = function(e) { if (e.target === el) el.style.display = 'none'; };
  }

  function showToast(msg) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(function() { t.classList.remove('show'); }, 1800);
  }
})();

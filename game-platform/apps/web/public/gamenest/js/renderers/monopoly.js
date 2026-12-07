// public/js/renderers/monopoly.js — Cờ tỷ phú (board drawing + animations)
// Board data comes from state.board. Animations: dice roll, token walking, rent floats, chance cards.
// Game Hub: Vietnamese text (lang/vi.js has no mp_* keys), money shown as "đ", balanced two-line cell labels.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  window.__LANG = window.__LANG || {};
  window.__LANG.vi = Object.assign({
    mp_player: 'Người chơi', mp_you: 'Bạn', mp_title: 'Cờ tỷ phú', mp_turn_prefix: 'Lượt của %s',
    mp_chance: 'Cơ hội', mp_go: 'Xuất phát', mp_jail_visit: 'Thăm tù', mp_free_parking: 'Bãi đỗ xe', mp_go_to_jail: 'Vào tù',
    mp_doubles_float: 'Đôi! %s', mp_total_float: '%s điểm',
    mp_pay_rent: '%s trả %sđ tiền thuê cho %s', mp_you_drew_card: 'Bạn rút thẻ Cơ hội', mp_drew_card: '%s rút thẻ Cơ hội',
    mp_ann_bought: '%s mua %s', mp_ann_jail: '%s vào tù!', mp_ann_trade_done: 'Giao dịch thành công', mp_ann_bankrupt: '%s phá sản!',
    mp_cash: 'Tiền: %sđ', mp_waiting: 'Đang chờ %s…', mp_in_jail: 'Đang ở tù (đã chờ %s/3 lượt): đổ ra đôi để ra tù',
    mp_roll_dice: '🎲 Đổ xúc xắc', mp_trade: '🤝 Giao dịch', mp_buy: 'Mua %s (%sđ)', mp_skip: 'Bỏ qua → đấu giá',
    mp_upgrade: 'Nâng cấp %s (%s→%s nhà, %sđ)', mp_skip_upgrade: 'Không nâng cấp', mp_end_turn: 'Kết thúc lượt',
    mp_trade_no_props: 'Không có đất', mp_trade_proposal: '%s muốn giao dịch với bạn', mp_trade_gives: 'Đưa bạn', mp_trade_wants: 'Đổi lấy',
    mp_trade_accept: 'Đồng ý', mp_trade_decline: 'Từ chối', mp_trade_outgoing: 'Đang chờ %s trả lời…', mp_trade_cancel: 'Hủy đề nghị',
    mp_trade_waiting_other: '%s đang đề nghị giao dịch với %s…', mp_trade_select_player: 'Giao dịch với',
    mp_trade_my_offer: 'Bạn đưa', mp_trade_target_offer: 'Bạn muốn nhận', mp_trade_cash: 'Tiền (đ)', mp_trade_props: 'Đất',
    mp_trade_has_houses: 'nhóm đã có nhà', mp_trade_send: 'Gửi đề nghị', mp_trade_close: 'Đóng',
    mp_you_win: 'Bạn thắng!', mp_wins: ' thắng!',
  }, window.__LANG.vi || {});

  function money(n) { return n + 'đ'; }

  var PLAYER_COLORS = ['#E74C3C','#3498DB','#2ECC71','#F39C12','#9B59B6','#1ABC9C'];
  // Game Hub: animal tokens on the seat colour, instead of a seat number
  var PLAYER_TOKENS = ['🐷','🐶','🐱','🦊','🐸','🐼'];
  var PLAYER_EMOJIS = ['🔴','🔵','🟢','🟡','🟣','🩵'];
  var DICE_FACES = ['⚀','⚁','⚂','⚃','⚄','⚅'];

  var canvas, ctx, playerIndex, winnerIdx = null, _cont, wrapEl, sideEl;
  var W, H, CS, CO;        // canvas size, side cell short edge, corner cell edge
  var cells = [];          // geometry of the 28 cells
  var latestState = null;  // latest server state
  var displayState = null;  // state on screen (lags latest during animations)
  var prevSnap = null;     // {lastMove, lastCard, lastRent, dice}
  var eventLog = [];       // event log in the centre (last 3)

  // animation state machine
  var anim = { running: false, rafId: null, queue: [], cur: null, startTime: 0, moving: null, floats: [], dice: null };

  function wsSend(data) { window.makeGameMove && window.makeGameMove(data); }
  // Game Hub: the brown group read as dirt on the bright board; every other group colour stays
  function vivid(color) { return ({ '#8B5A2B': '#00B8D9' })[String(color).toUpperCase()] || color; }

  function priceTextColor(color) {
    var hex = (color || '').replace('#', '');
    if (hex.length !== 6) return '#2d2114';
    var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
    return (r * 0.299 + g * 0.587 + b * 0.114) > 156 ? '#2d2114' : '#fffdf7';
  }
  function nameOf(i) { return (window._players && window._players[i]) ? window._players[i].name : _t('mp_player') + ' ' + (i + 1); }
  function spName(sp) { return (window.__ACTIVE_LANG === 'en' && sp && sp.nameEn) ? sp.nameEn : (sp ? sp.name : ''); }

  // ---------- layout ----------
  function computeSize() {
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    if (sideways) {
      var fit = window.boardFit && _cont ? window.boardFit(_cont) : { h: window.innerHeight - 110 };
      W = Math.max(200, Math.min(fit.h - 8, 680));
    } else {
      W = Math.max(300, Math.min(window.innerWidth - 12, window.innerHeight - 200, 680));
    }
    if (wrapEl) {
      // phone held sideways: board on the left, controls in a narrow column on the right
      wrapEl.style.flexDirection = sideways ? 'row' : 'column';
      wrapEl.style.alignItems = sideways ? 'flex-start' : 'center';
      wrapEl.style.justifyContent = sideways ? 'center' : '';
      wrapEl.style.gap = sideways ? '12px' : '';
      sideEl.style.cssText = sideways ? 'display:flex;flex-direction:column;align-items:center;width:210px;overflow-y:auto;' : 'display:contents;';
      sideEl.style.maxHeight = sideways ? Math.round(W) + 'px' : '';
      var pn = document.getElementById('mono-panel'), lg = document.getElementById('mono-legend');
      if (pn) pn.style.maxWidth = sideways ? 'none' : W + 'px';
      if (lg) lg.style.maxWidth = sideways ? 'none' : W + 'px';
    }
    CS = W / 8.6;            // 6 side cells + 2 corners (1.3) = 8.6
    CO = CS * 1.3;
    W = Math.round(CO * 2 + CS * 6);
    H = W;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    // the tilt makes the board look shorter, mostly at the far (top) edge: pull the board up into that space
    canvas.style.marginTop = -Math.round(H * (1 - Math.cos(TILT_DEG * Math.PI / 180)) * 0.5) + 'px';
    canvas.style.marginBottom = '20px'; // room for the gold board edge
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    cells = layoutCells();
  }

  // corners: 0 bottom-right, 7 bottom-left, 14 top-left, 21 top-right
  function layoutCells() {
    var c = [];
    function put(i, x, y, w, h, side, corner) { c[i] = { x: x, y: y, w: w, h: h, side: side, corner: !!corner }; }
    put(0, W - CO, H - CO, CO, CO, 'corner', true);                       // GO bottom-right
    for (var k = 1; k <= 6; k++) put(k, W - CO - k * CS, H - CO, CS, CO, 'bottom'); // bottom edge, right to left
    put(7, 0, H - CO, CO, CO, 'corner', true);                            // bottom-left
    for (var k2 = 8; k2 <= 13; k2++) put(k2, 0, H - CO - (k2 - 7) * CS, CO, CS, 'left'); // left edge, bottom to top
    put(14, 0, 0, CO, CO, 'corner', true);                               // top-left
    for (var k3 = 15; k3 <= 20; k3++) put(k3, CO + (k3 - 15) * CS, 0, CS, CO, 'top'); // top edge, left to right
    put(21, W - CO, 0, CO, CO, 'corner', true);                          // top-right
    for (var k4 = 22; k4 <= 27; k4++) put(k4, W - CO, CO + (k4 - 22) * CS, CO, CS, 'right'); // right edge, top to bottom
    return c;
  }

  var TILT_DEG = 30, TILT_P = 1100;
  // Inverse of perspective(P) rotateX(t) about the canvas centre: screen point -> board cell index, or -1.
  function tileAt(clientX, clientY) {
    var r = canvas.getBoundingClientRect(), t = TILT_DEG * Math.PI / 180, P = TILT_P;
    var X = clientX - (r.left + r.width / 2), Y = clientY - (r.top + r.height / 2);
    var y = Y * P / (P * Math.cos(t) - Y * Math.sin(t));
    var x = X * (P + y * Math.sin(t)) / P;
    var bx = x + W / 2, by = y + H / 2;
    for (var i = 0; i < cells.length; i++) { var g = cells[i]; if (g && bx >= g.x && bx < g.x + g.w && by >= g.y && by < g.y + g.h) return i; }
    return -1;
  }

  // Game Hub: property card popup for a tapped tile.
  function openPropertyCard(st, i) {
    var sp = (st.board || [])[i]; if (!sp || !sp.price) return;
    var old = document.getElementById('mono-prop-card'); if (old) old.remove();
    var prop = st.properties && st.properties[i];
    var col = sp.type === 'property' ? vivid(sp.color) : '#4a3bb8';
    var rows = '';
    if (sp.type === 'property' && sp.rent) {
      var lbl = ['Đất trống', '1 nhà', '2 nhà', '3 nhà', '4 nhà', 'Khách sạn'];
      rows = sp.rent.map(function (v, k) { return '<tr' + (prop && prop.houses === k ? ' class="on"' : '') + '><td>' + lbl[k] + '</td><td>' + money(v) + '</td></tr>'; }).join('') +
        '<tr><td>Xây mỗi nhà</td><td>' + money(sp.price / 2) + '</td></tr>';
    } else if (sp.type === 'railroad') {
      rows = [25, 50, 100, 200].map(function (v, k) { return '<tr><td>Có ' + (k + 1) + ' bến</td><td>' + money(v) + '</td></tr>'; }).join('');
    } else if (sp.type === 'utility') {
      rows = '<tr><td>Thuê</td><td>tổng xúc xắc × 10</td></tr>';
    }
    var owner = prop ? (prop.owner === playerIndex ? 'Bạn' : nameOf(prop.owner)) : 'Còn trống';
    var box = document.createElement('div');
    box.id = 'mono-prop-card'; box.className = 'mono-prop-back';
    box.innerHTML = '<div class="mono-prop" role="dialog" aria-label="' + spName(sp) + '">' +
      '<div class="mono-prop-head" style="background:' + col + '">' + typeIcon(sp) + ' ' + spName(sp) + '</div>' +
      '<div class="mono-prop-body"><div class="mono-prop-row"><span>Giá mua</span><b>' + money(sp.price) + '</b></div>' +
      '<div class="mono-prop-row"><span>Chủ</span><b>' + owner + '</b></div>' +
      (rows ? '<table>' + rows + '</table>' : '') +
      '<button class="btn btn-primary mono-prop-close">Đóng</button></div></div>';
    box.addEventListener('click', function (e) { if (e.target === box || e.target.classList.contains('mono-prop-close')) box.remove(); });
    document.body.appendChild(box);
  }

  function cellCenter(i) { var g = cells[i]; return { x: g.x + g.w / 2, y: g.y + g.h / 2 }; }

  // ---------- drawing ----------
  function drawFrame(st) {
    if (!st) return;
    var board = st.board || [];
    ctx.clearRect(0, 0, W, H);
    // Game Hub: candy look (gold rim, emerald felt centre, tinted lots) instead of the cream-and-brown paper board
    ctx.fillStyle = '#ffc93c'; ctx.fillRect(0, 0, W, H);

    drawCenter(st);
    for (var i = 0; i < 28; i++) drawCell(st, board, i);
    var here = cells[st.positions && st.positions[st.currentPlayer]];
    if (here) { ctx.strokeStyle = '#ff3d7f'; ctx.lineWidth = 3; ctx.strokeRect(here.x + 1.5, here.y + 1.5, here.w - 3, here.h - 3); }
    drawTokens(st);
    drawFloats();
  }

  function drawCenter(st) {
    var x = CO, y = CO, w = W - 2 * CO, h = H - 2 * CO;
    // centre panel
    var felt = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H / 2, w * 0.75);
    felt.addColorStop(0, '#2fe0b0'); felt.addColorStop(0.55, '#14a884'); felt.addColorStop(1, '#076b58');
    ctx.fillStyle = felt;
    roundRect(x + 4, y + 4, w - 8, h - 8, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2; ctx.stroke();

    // slanted title
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 9);
    ctx.font = '900 ' + Math.floor(CO * 0.62) + 'px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = CO * 0.09; ctx.strokeStyle = '#0b4f41';
    ctx.strokeText(_t('mp_title'), 0, -h * 0.18);
    ctx.fillStyle = '#ffc93c';
    ctx.fillText(_t('mp_title'), 0, -h * 0.18);
    ctx.restore();

    // dice
    var dice = anim.dice ? anim.dice.faces : st.dice;
    if (dice && (dice[0] || dice[1])) {
      var ds = CO * 0.62, gap = CO * 0.2;
      var dx = W / 2 - ds - gap / 2, dy = H / 2 - ds * 0.2;
      var tp = anim.dice && anim.dice.p < 1 ? anim.dice.p : -1;
      if (tp >= 0) {
        // Thrown: bigger, tumbling and bouncing, settling as p -> 1.
        var big = ds * (1.45 - 0.45 * tp);
        var hop = -Math.abs(Math.sin(tp * Math.PI * 3)) * (1 - tp) * CO * 0.9;
        drawDie(W / 2 - big - gap / 2, dy + ds / 2 - big / 2 + hop, big, dice[0], (1 - tp) * (1 - tp) * Math.PI * 5);
        drawDie(W / 2 + gap / 2, dy + ds / 2 - big / 2 + hop * 0.8, big, dice[1], -(1 - tp) * (1 - tp) * Math.PI * 4);
      } else {
        drawDie(dx, dy, ds, dice[0]);
        drawDie(dx + ds + gap, dy, ds, dice[1]);
      }
    }

    // current player
    ctx.fillStyle = '#ffffff';
    ctx.font = Math.floor(CS * 0.3) + 'px "Nunito", "LXGW WenKai", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var tot = anim.total, tAge = tot ? Date.now() - tot.start : 0;
    if (tot && tAge < tot.dur) {
      // Dice total takes the turn line for a moment, in the title's brush font.
      ctx.save();
      ctx.globalAlpha = Math.min(1, tAge / 200, (tot.dur - tAge) / 300);
      ctx.fillStyle = tot.doubles ? '#ffc93c' : '#ffffff';
      ctx.font = '900 ' + Math.floor(CS * 0.5) + 'px "Nunito", system-ui, sans-serif';
      ctx.lineJoin = 'round'; ctx.lineWidth = CS * 0.12; ctx.strokeStyle = '#0b4f41';
      ctx.strokeText(tot.text, W / 2, H / 2 + h * 0.17);
      ctx.fillText(tot.text, W / 2, H / 2 + h * 0.17);
      ctx.restore();
    } else if (winnerIdx === null || winnerIdx === undefined) {
      ctx.fillText(_tf('mp_turn_prefix', nameOf(st.currentPlayer)), W / 2, H / 2 + h * 0.16);
    }

    // event log
    ctx.font = Math.floor(CS * 0.24) + 'px "Nunito", "LXGW WenKai", sans-serif';
    ctx.fillStyle = '#d6fff1';
    for (var i = 0; i < eventLog.length; i++) {
      ctx.fillText(eventLog[i], W / 2, H / 2 + h * 0.27 + i * (CS * 0.3));
    }
  }

  function drawDie(x, y, s, val, angle) {
    if (angle) {
      ctx.save();
      ctx.translate(x + s / 2, y + s / 2); ctx.rotate(angle); ctx.translate(-x - s / 2, -y - s / 2);
      ctx.shadowColor = 'rgba(90,74,50,.35)'; ctx.shadowBlur = s * 0.25; ctx.shadowOffsetY = s * 0.12;
      drawDie(x, y, s, val);
      ctx.restore();
      return;
    }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1e1650'; ctx.lineWidth = 2;
    roundRect(x, y, s, s, s * 0.18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1e1650';
    var v = Math.max(1, Math.min(6, val || 1));
    var r = s * 0.09, q = s * 0.26;
    var pips = {
      1: [[0.5, 0.5]], 2: [[0.3, 0.3], [0.7, 0.7]],
      3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
      4: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]],
      5: [[0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7]],
      6: [[0.3, 0.28], [0.7, 0.28], [0.3, 0.5], [0.7, 0.5], [0.3, 0.72], [0.7, 0.72]]
    }[v];
    pips.forEach(function (p) { ctx.beginPath(); ctx.arc(x + p[0] * s, y + p[1] * s, r, 0, Math.PI * 2); ctx.fill(); });
  }

  function drawCell(st, board, idx) {
    var g = cells[idx]; if (!g) return;
    var sp = board[idx] || {};
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(g.x, g.y, g.w, g.h);
    if (sp.type === 'property' && sp.color) { ctx.fillStyle = vivid(sp.color) + '24'; ctx.fillRect(g.x, g.y, g.w, g.h); }
    ctx.strokeStyle = '#c9c2f5'; ctx.lineWidth = 1.5;
    ctx.strokeRect(g.x, g.y, g.w, g.h);

    if (g.corner) { drawCorner(g, sp, idx); return; }

    // colour band (inner edge)
    var bar = (g.side === 'bottom' || g.side === 'top') ? g.w : g.h;
    var bt = Math.min(g.w, g.h) * 0.3;
    if (sp.type === 'property' && sp.color) {
      ctx.fillStyle = vivid(sp.color);
      if (g.side === 'bottom') ctx.fillRect(g.x, g.y, g.w, bt);
      else if (g.side === 'top') ctx.fillRect(g.x, g.y + g.h - bt, g.w, bt);
      else if (g.side === 'left') ctx.fillRect(g.x + g.w - bt, g.y, bt, g.h);
      else ctx.fillRect(g.x, g.y, bt, g.h);
    }

    // type icon + name + price
    var cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    var icon = typeIcon(sp);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var minDim = Math.min(g.w, g.h);
    if (icon) {
      ctx.font = Math.floor(minDim * 0.3) + 'px serif';
      ctx.fillText(icon, cx, g.y + g.h * 0.36);
    }
    ctx.fillStyle = '#1e1650';
    var fs = Math.max(8, Math.floor(minDim * (icon ? 0.16 : 0.2)));
    ctx.font = fs + 'px "Nunito", "LXGW WenKai", sans-serif';
    var label = spName(sp) || (sp.type === 'chance' ? _t('mp_chance') : '');
    if (label) {
      var lines = wrapLabel(label, icon ? 8 : 10);
      var textY = icon ? g.y + g.h * 0.64 : g.y + g.h * 0.45;
      lines.forEach(function (ln, li) {
        ctx.fillText(ln, cx, textY + (li - (lines.length - 1) / 2) * (fs + 1));
      });
    }
    if (sp.price) {
      ctx.fillStyle = g.side === 'top' ? priceTextColor(vivid(sp.color)) : '#4a3bb8';
      ctx.font = '700 ' + Math.floor(fs * 0.9) + 'px "Nunito", "LXGW WenKai", sans-serif';
      ctx.fillText(money(sp.price), cx, g.y + g.h * 0.92);
    }

    // owner + houses
    var prop = st.properties && st.properties[idx];
    if (prop) {
      var oc = PLAYER_COLORS[prop.owner % PLAYER_COLORS.length];
      // owner strip on the inner edge
      ctx.fillStyle = oc;
      var ob = bt * 0.45;
      if (g.side === 'bottom') ctx.fillRect(g.x, g.y + bt, g.w, ob);
      else if (g.side === 'top') ctx.fillRect(g.x, g.y + g.h - bt - ob, g.w, ob);
      else if (g.side === 'left') ctx.fillRect(g.x + g.w - bt - ob, g.y, ob, g.h);
      else ctx.fillRect(g.x + bt, g.y, ob, g.h);
      // houses / hotel
      var houses = prop.houses || 0;
      if (houses > 0) {
        var hy = g.y + g.h * 0.5, u = Math.min(g.w, g.h) * 0.16;
        if (houses >= 5) drawBlock(cx - u * 1.2, hy - u * 0.9, u * 2.4, u * 1.4, '#ef4444', '#b91c1c', '#fca5a5');
        else for (var h = 0; h < houses; h++) drawBlock(cx + (h - houses / 2) * u * 1.15, hy - u * 0.5, u, u, '#22c55e', '#15803d', '#86efac');
      }
    }
  }

  // Game Hub: a little extruded block (front face, top, side) so houses and hotels stand up from the tile.
  function drawBlock(x, y, w, h, face, side, top) {
    var d = w * 0.35;
    ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d, y - d); ctx.lineTo(x + w + d, y - d); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = side; ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w + d, y - d); ctx.lineTo(x + w + d, y + h - d); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = face; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.8; ctx.strokeRect(x, y, w, h);
  }

  function drawCorner(g, sp, idx) {
    var cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    var bg = { go: '#ffe066', jail_visit: '#8fd3ff', free_parking: '#86efac', go_to_jail: '#ff8fa3' }[sp.type] || '#e9e5ff';
    ctx.fillStyle = bg; ctx.fillRect(g.x + 1, g.y + 1, g.w - 2, g.h - 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = Math.floor(g.w * 0.36) + 'px serif';
    var icon = { go: '▶', jail_visit: '👮', free_parking: '🅿️', go_to_jail: '🚓' }[sp.type] || '';
    ctx.fillText(icon, cx, cy - g.h * 0.12);
    ctx.fillStyle = '#1e1650'; ctx.font = '800 ' + Math.floor(g.w * 0.17) + 'px "Nunito", "LXGW WenKai", sans-serif';
    var labelMap = { go: _t('mp_go'), jail_visit: _t('mp_jail_visit'), free_parking: _t('mp_free_parking'), go_to_jail: _t('mp_go_to_jail') };
    var label = labelMap[sp.type] || '';
    ctx.fillText(label, cx, cy + g.h * 0.26);
  }

  function typeIcon(sp) {
    return { railroad: '🚂', utility: '⚡', chance: '❓', tax: '💰' }[sp.type] || '';
  }

  // Two lines split at the space nearest the middle ("Ph\u1ed1 c\u1ed5" / "H\u00e0 N\u1ed9i", not "Ph\u1ed1 c\u1ed5 H\u00e0" / "N\u1ed9i")
  function wrapLabel(s, per) {
    if (s.length <= per) return [s];
    var mid = s.length / 2, best = -1;
    for (var i = 0; i < s.length; i++) {
      if (s[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
    }
    return best < 0 ? [s] : [s.slice(0, best), s.slice(best + 1)];
  }

  function drawTokens(st) {
    var n = st._playerCount || 0;
    for (var p = 0; p < n; p++) {
      if (st.eliminated && st.eliminated[p]) continue;
      if (anim.moving && anim.moving.player === p) continue; // the moving token is drawn by the overlay
      var pos = st.positions[p];
      if (pos === undefined || !cells[pos]) continue;
      var ctr = cellCenter(pos);
      drawToken(ctr.x + tokenOffX(p), ctr.y + tokenOffY(p), p, st.currentPlayer === p && (winnerIdx === null || winnerIdx === undefined));
    }
    // moving token
    if (anim.moving) {
      var m = anim.moving;
      drawToken(m.x, m.y, m.player, false, m.alpha);
    }
  }

  function tokenOffX(p) { return (p % 2 === 0 ? -1 : 1) * CS * 0.16; }
  function tokenOffY(p) { return (p < 2 ? -1 : (p < 4 ? 1 : 0)) * CS * 0.16; }

  function drawToken(x, y, p, pulse, alpha) {
    var r = CS * 0.28;
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    if (pulse) {
      var t = (Date.now() % 1000) / 1000;
      ctx.beginPath(); ctx.arc(x, y, r + 3 + Math.sin(t * Math.PI * 2) * 2, 0, Math.PI * 2);
      ctx.fillStyle = PLAYER_COLORS[p % 6] + '44'; ctx.fill();
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = r * 0.5; ctx.shadowOffsetY = r * 0.2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = PLAYER_COLORS[p % 6]; ctx.fill();
    ctx.restore();
    ctx.lineWidth = Math.max(2, r * 0.16); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.font = Math.floor(r * 1.25) + 'px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(PLAYER_TOKENS[p % 6], x, y + r * 0.08);
    ctx.restore();
  }

  function drawFloats() {
    var now = Date.now();
    for (var i = 0; i < anim.floats.length; i++) {
      var f = anim.floats[i];
      var prog = (now - f.start) / f.dur;
      if (prog >= 1) continue;
      ctx.save();
      ctx.globalAlpha = 1 - prog;
      ctx.fillStyle = f.color;
      ctx.font = 'bold ' + Math.floor(CS * 0.34) + 'px "Nunito", "LXGW WenKai", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.text, f.x, f.y - prog * CS * 1.2);
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- animation loop ----------
  function startAnim() {
    if (anim.running) return;
    anim.running = true;
    tick();
  }
  function stopAnim() {
    anim.running = false;
    if (anim.rafId) cancelAnimationFrame(anim.rafId);
    anim.rafId = null;
    anim.cur = null; anim.moving = null; anim.dice = null;
  }

  function tick() {
    var now = Date.now();
    // drop expired floats
    anim.floats = anim.floats.filter(function (f) { return now - f.start < f.dur; });

    if (!anim.cur) {
      if (anim.queue.length === 0) {
        // all animations done -> show the latest state
        if (anim.total && now - anim.total.start >= anim.total.dur) anim.total = null;
        if (anim.floats.length === 0 && !anim.total) {
          anim.running = false;
          displayState = latestState;
          drawFrame(displayState);
          buildPanel(displayState);
          return;
        }
        drawFrame(displayState);
        anim.rafId = requestAnimationFrame(tick);
        return;
      }
      anim.cur = anim.queue.shift();
      anim.cur.startTime = now;
      beginEvent(anim.cur);
    }

    var ev = anim.cur;
    var elapsed = now - ev.startTime;
    var p = Math.min(elapsed / ev.dur, 1);

    if (ev.type === 'dice') {
      // Faces change on a slowing schedule (quick at first, then settling) instead of every frame.
      var step = Math.floor((1 - Math.pow(1 - p, 2)) * 11);
      if (step !== ev.step) {
        ev.step = step;
        ev.faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      }
      anim.dice = { faces: p < 1 ? ev.faces : ev.final, p: p };
    } else if (ev.type === 'move') {
      updateMove(ev, p);
    }

    drawFrame(displayState);

    if (p >= 1) {
      finishEvent(ev);
      anim.cur = null;
    }
    anim.rafId = requestAnimationFrame(tick);
  }

  function beginEvent(ev) {
    if (ev.type === 'announce' && window.Motion && Motion.announce) Motion.announce(ev.title, ev.opts);
    if (ev.type === 'move' && ev.kind !== 'teleport') {
      // build the path
      var path = [ev.from];
      var hops = ev.steps >= 0 ? ev.steps : ev.steps; // steps is signed
      var dir = ev.steps >= 0 ? 1 : -1;
      var n = Math.abs(ev.steps);
      var cur = ev.from;
      for (var k = 0; k < n; k++) { cur = (cur + dir + 28) % 28; path.push(cur); }
      ev.path = path;
      ev.dur = Math.max(500, n * 240); // one hop at a time, slow enough to count along
    }
  }

  function updateMove(ev, p) {
    if (ev.kind === 'teleport') {
      var ctr = cellCenter(p < 0.5 ? ev.from : ev.to);
      anim.moving = { player: ev.player, x: ctr.x + tokenOffX(ev.player), y: ctr.y + tokenOffY(ev.player), alpha: Math.abs(p - 0.5) * 2 };
      return;
    }
    var hops = ev.path.length - 1;
    var fp = p * hops;
    var seg = Math.min(Math.floor(fp), hops - 1);
    var lt = fp - seg;
    var a = cellCenter(ev.path[seg]), b = cellCenter(ev.path[seg + 1]);
    var arc = -Math.sin(lt * Math.PI) * CS * 0.3;
    anim.moving = {
      player: ev.player,
      x: a.x + (b.x - a.x) * lt + tokenOffX(ev.player),
      y: a.y + (b.y - a.y) * lt + tokenOffY(ev.player) + arc
    };
  }

  function finishEvent(ev) {
    if (ev.type === 'move') {
      anim.moving = null;
      // after the move, put this token at its end cell in the display state (others keep old values)
      if (displayState && displayState.positions) displayState.positions[ev.player] = ev.to;
      if (ev.passedGo) spawnFloat(cellCenter(0), '+200', '#27ae60');
    } else if (ev.type === 'dice') {
      anim.dice = { faces: ev.final, p: 1 };
      var sum = ev.final[0] + ev.final[1], dbl = ev.final[0] === ev.final[1];
      anim.total = { text: _tf(dbl ? 'mp_doubles_float' : 'mp_total_float', sum), doubles: dbl, start: Date.now(), dur: 2600 };
    } else if (ev.type === 'rent') {
      var c = cellCenter(ev.space);
      spawnFloat(c, '-' + ev.amount, '#e74c3c');
    }
  }

  function spawnFloat(ctr, text, color) {
    anim.floats.push({ x: ctr.x, y: ctr.y, text: text, color: color, start: Date.now(), dur: 1400 });
  }

  // ---------- diff -> events ----------
  function buildEvents(st) {
    var evs = [];
    var rolled = prevSnap && st.rollCount != null ? st.rollCount !== prevSnap.rollCount
      : st.lastMove && moveSignature(st.lastMove) !== (prevSnap && prevSnap.lastMove) && st.lastMove.kind === 'walk' && st.lastMove.steps === (st.dice[0] + st.dice[1]);
    if (rolled && st.dice && st.dice[0]) {
      evs.push({ type: 'dice', dur: 1100, final: [st.dice[0], st.dice[1]] });
      // Hold on the result so the total can be read before the token starts walking.
      evs.push({ type: 'wait', dur: 650 });
    }
    if (st.lastMove && moveSignature(st.lastMove) !== (prevSnap && prevSnap.lastMove)) {
      evs.push({ type: 'move', player: st.lastMove.player, from: st.lastMove.from, to: st.lastMove.to, steps: st.lastMove.steps, kind: st.lastMove.kind, passedGo: st.lastMove.passedGo, dur: 600 });
    }
    if (st.lastRent && st.lastRent !== (prevSnap && prevSnap.lastRent) && st.lastRent.amount > 0) {
      evs.push({ type: 'rent', space: st.lastRent.space, amount: st.lastRent.amount, owner: st.lastRent.owner, dur: 300 });
      pushLog(_tf('mp_pay_rent', nameOf(st.lastRent.payer), st.lastRent.amount, nameOf(st.lastRent.owner)));
    }
    if (st.lastCard && st.lastCard !== (prevSnap && prevSnap.lastCard)) {
      pushLog('🎴 ' + st.lastCard.text);
      var eff = st.lastCardEffect;
      var who = eff && eff.player === playerIndex ? _t('mp_you_drew_card') : _tf('mp_drew_card', nameOf(eff ? eff.player : st.currentPlayer));
      announceEv(evs, who, { icon: '🎴', sub: (eff && eff.summary) || st.lastCard.text, tone: eff && eff.tone === 'gain' ? 'gain' : eff && eff.tone === 'loss' ? 'loss' : 'info', ms: 2200 });
    }
    if (prevSnap) {
      var board = st.board || [];
      var owners = ownersOf(st);
      Object.keys(owners).forEach(function (i) {
        var prop = { owner: owners[i] }, before = prevSnap.owners[i];
        if (prop.owner != null && before == null && !(st.lastTrade && st.lastTrade !== prevSnap.lastTrade) && !(prevSnap.auction && !st.auction)) {
          announceEv(evs, _tf('mp_ann_bought', prop.owner === playerIndex ? _t('mp_you') : nameOf(prop.owner), spName(board[i])), { icon: '🏠', tone: 'gain', ms: 1300 });
        }
      });
      (st.inJail || []).forEach(function (j, i) {
        if (j && !prevSnap.jail[i]) announceEv(evs, _tf('mp_ann_jail', i === playerIndex ? _t('mp_you') : nameOf(i)), { icon: '🚔', tone: 'warn', ms: 1800 });
      });
      if (prevSnap.auction && !st.auction && st.lastAuction) {
        var la = st.lastAuction, lot = spName(board[la.pos] || {});
        if (la.winner >= 0) announceEv(evs, '🔨 ' + (la.winner === playerIndex ? _t('mp_you') : nameOf(la.winner)) + ' thắng đấu giá', { icon: '🔨', sub: lot + ' · ' + money(la.price), tone: 'gain', ms: 1800 });
        else announceEv(evs, 'Không ai mua ' + lot, { icon: '🔨', tone: 'info', ms: 1400 });
      }
      if (st.lastTrade && st.lastTrade.accepted && st.lastTrade !== prevSnap.lastTrade) {
        announceEv(evs, _t('mp_ann_trade_done'), { icon: '🤝', sub: nameOf(st.lastTrade.from) + ' ⇄ ' + nameOf(st.lastTrade.to), tone: 'info', ms: 1600 });
      }
      (st.eliminated || []).forEach(function (e, i) {
        if (e && !prevSnap.elim[i]) announceEv(evs, _tf('mp_ann_bankrupt', i === playerIndex ? _t('mp_you') : nameOf(i)), { icon: '💸', tone: 'loss', ms: 2000 });
      });
    }
    return evs;
  }

  // Queue an announcement card after the moves before it, and pause the board while it shows.
  function announceEv(evs, title, opts) {
    evs.push({ type: 'announce', title: title, opts: opts, dur: Math.min(opts.ms || 1500, 1600) });
  }

  function pushLog(s) { eventLog.push(s); if (eventLog.length > 3) eventLog.shift(); }

  function getBuildableSpaces(st, pi) {
    var board = st.board || [];
    var buildable = [];
    for (var i = 0; i < board.length; i++) {
      var s = board[i];
      if (!s || s.type !== 'property') continue;
      var prop = st.properties[i];
      if (!prop || prop.owner !== pi || (prop.houses || 0) >= 5) continue;
      var grp = s.group;
      var gs = [];
      board.forEach(function (b, j) { if (b && b.group === grp) gs.push(j); });
      if (gs.every(function (j) { return st.properties[j] && st.properties[j].owner === pi; })) buildable.push(i);
    }
    return buildable;
  }

  function cardEffectPalette(tone) {
    if (tone === 'gain') return { bg: '#e8f6ee', border: '#43a36d', text: '#205f3d' };
    if (tone === 'loss') return { bg: '#fbeaea', border: '#d76b6b', text: '#7a2727' };
    return { bg: '#f6efe2', border: '#c8a45c', text: '#6b5537' };
  }

  function buildCardEffectBanner(st, pi) {
    var effect = st.lastCardEffect;
    if (!effect) return null;
    var palette = cardEffectPalette(effect.tone);
    var box = document.createElement('div');
    var actorName = effect.player === pi ? _t('mp_you') : nameOf(effect.player);
    var prefix = effect.player === pi ? _t('mp_you_drew_card') : _tf('mp_drew_card', actorName);
    box.style.cssText = 'width:100%;padding:10px 12px;border-radius:12px;border:1px solid ' + palette.border + ';background:' + palette.bg + ';color:' + palette.text + ';box-shadow:0 6px 18px rgba(90,74,50,.08);';

    var title = document.createElement('div');
    title.style.cssText = 'font-size:13px;font-weight:800;margin-bottom:4px;';
    title.textContent = prefix;
    box.appendChild(title);

    var summary = document.createElement('div');
    summary.style.cssText = 'font-size:12px;line-height:1.45;';
    summary.textContent = effect.summary || (st.lastCard && st.lastCard.text) || '';
    box.appendChild(summary);

    return box;
  }

  function snapOf(st) {
    return {
      lastMove: moveSignature(st.lastMove), lastCard: st.lastCard, lastRent: st.lastRent, dice: st.dice ? [st.dice[0], st.dice[1]] : [0, 0], rollCount: st.rollCount,
      lastTrade: st.lastTrade,
      auction: !!st.auction,
      owners: ownersOf(st),
      jail: (st.inJail || []).slice(), elim: (st.eliminated || []).slice()
    };
  }

  // properties is keyed by board index (object or array); map index -> owner
  function ownersOf(st) {
    var o = {};
    Object.keys(st.properties || {}).forEach(function (k) { var p = st.properties[k]; o[k] = p ? p.owner : null; });
    return o;
  }

  function moveSignature(move) {
    return move ? [move.player, move.from, move.to, move.steps, move.kind, move.passedGo ? 1 : 0].join('|') : '';
  }

  function cloneForDisplay(st) {
    // clone only what animations rewrite; share the rest
    var c = Object.assign({}, st);
    c.positions = st.positions ? st.positions.slice() : [];
    return c;
  }

  // ---------- action panel ----------
  function buildPanel(st) {
    var panel = document.getElementById('mono-panel');
    if (!panel || !st) return;
    panel.innerHTML = '';
    var pi = playerIndex;
    var board = st.board || [];
    var isMyTurn = st.currentPlayer === pi && (winnerIdx === null || winnerIdx === undefined);
    var animating = anim.running;
    var cash = (st.cash && st.cash[pi] !== undefined) ? st.cash[pi] : 0;
    var effectBanner = buildCardEffectBanner(st, pi);

    var cashEl = document.createElement('div');
    cashEl.style.cssText = 'font-size:15px;font-weight:800;color:#5a4a32;';
    cashEl.textContent = _tf('mp_cash', cash);
    panel.appendChild(cashEl);

    var roundInfo = buildRoundInfo(st);
    if (roundInfo) panel.appendChild(roundInfo);

    if (effectBanner) panel.appendChild(effectBanner);

    if (st.auction) {
      panel.appendChild(buildAuctionCard(st, pi));
      return;
    }

    if (st.tradeOffer) {
      panel.appendChild(buildTradeOfferCard(st, pi));
      return;
    }

    if (!isMyTurn) {
      var w = document.createElement('div');
      w.style.cssText = 'color:var(--text-muted);font-size:13px;';
      w.textContent = animating ? '…' : _tf('mp_waiting', nameOf(st.currentPlayer));
      panel.appendChild(w);
      return;
    }
    if (animating) { var d = document.createElement('div'); d.style.cssText = 'color:var(--text-muted);font-size:13px;'; d.textContent = '…'; panel.appendChild(d); return; }

    if (st.inJail && st.inJail[pi]) {
      var jl = document.createElement('div');
      jl.style.cssText = 'font-size:12px;color:#e74c3c;width:100%;text-align:center;';
      jl.textContent = _tf('mp_in_jail', (st.jailTurns[pi] || 0));
      panel.appendChild(jl);
    }

    if (st.phase === 'waiting') {
      addBtn(panel, _t('mp_roll_dice'), 'btn-primary', function () { wsSend({ type: 'roll' }); });
      addBtn(panel, _t('mp_trade'), '', function () { openTradeDialog(st, pi); });
    } else if (st.phase === 'landed' && st.pendingAction === 'can_buy') {
      var sp = board[st.positions[pi]] || {};
      addBtn(panel, _tf('mp_buy', spName(sp), (sp.price || 0)), 'btn-primary', function () { wsSend({ type: 'buy' }); });
      addBtn(panel, _t('mp_skip'), '', function () { wsSend({ type: 'skip_buy' }); });
    } else if (st.phase === 'landed' && st.pendingAction === 'can_build') {
      var ownSpace = board[st.positions[pi]] || {};
      var ownProp = st.properties[st.positions[pi]] || { houses: 0 };
      addBtn(panel, _tf('mp_upgrade', spName(ownSpace), ownProp.houses, ownProp.houses + 1, ((ownSpace.price || 0) / 2)), 'btn-primary', function () {
        wsSend({ type: 'build' });
      });
      addBtn(panel, _t('mp_skip_upgrade'), '', function () { wsSend({ type: 'skip_buy' }); });
    } else if (st.phase === 'end_turn') {
      // full colour groups that can be built on
      var buildable = getBuildableSpaces(st, pi);
      buildable.forEach(function (i) {
        var s = board[i];
        addBtn(panel, '🏗 ' + spName(s) + ' (' + (st.properties[i].houses || 0) + '→' + ((st.properties[i].houses || 0) + 1) + ') ' + money(s.price / 2), '', function () { wsSend({ type: 'build', spaceIndex: i }); }, '11px');
      });
      addBtn(panel, _t('mp_trade'), '', function () { openTradeDialog(st, pi); });
      addBtn(panel, _t('mp_end_turn'), 'btn-primary', function () { wsSend({ type: 'end_turn' }); });
    }
  }

  // Game Hub: auction card, shown to every player while a skipped lot is up for bids.
  var _auctionTimer = null;
  function buildAuctionCard(st, pi) {
    var a = st.auction, sp = (st.board || [])[a.pos] || {};
    var box = document.createElement('div');
    box.className = 'mono-auction';
    var leader = a.bidder >= 0 ? (a.bidder === pi ? 'Bạn' : nameOf(a.bidder)) : 'chưa ai';
    box.innerHTML = '<div class="mono-auction-title">🔨 Đấu giá: ' + spName(sp) + ' <small>(giá gốc ' + money(sp.price || 0) + ')</small></div>' +
      '<div class="mono-auction-bid"><b>' + money(a.bid) + '</b> · ' + leader + ' · <span class="mono-auction-clock"></span></div>';
    var clock = box.querySelector('.mono-auction-clock');
    function tick() { clock.textContent = Math.max(0, Math.ceil((a.deadline - Date.now()) / 1000)) + 's'; }
    tick(); if (_auctionTimer) clearInterval(_auctionTimer); _auctionTimer = setInterval(tick, 500);
    var cash = st.cash[pi] || 0;
    var open = !st.eliminated[pi] && a.passed.indexOf(pi) < 0 && a.bidder !== pi;
    if (open) {
      var row = document.createElement('div'); row.className = 'mono-auction-btns';
      [10, 50, 100].forEach(function (step) {
        var amt = a.bid + step;
        if (amt <= cash) addBtn(row, '+' + step + ' → ' + money(amt), step === 10 ? 'btn-primary' : '', function () { wsSend({ type: 'bid', amount: amt }); });
      });
      addBtn(row, 'Bỏ', '', function () { wsSend({ type: 'auction_pass' }); });
      box.appendChild(row);
    } else {
      var note = document.createElement('div'); note.style.cssText = 'font-size:12px;opacity:.8;';
      note.textContent = a.bidder === pi ? 'Bạn đang dẫn, chờ người khác…' : 'Bạn đã bỏ, chờ kết quả…';
      box.appendChild(note);
    }
    return box;
  }

  function groupHasHousesClient(st, pos) {
    var board = st.board || [];
    var s = board[pos];
    if (!s || s.type !== 'property') return false;
    for (var i = 0; i < board.length; i++) {
      var sp = board[i];
      if (sp && sp.group === s.group && st.properties[i] && (st.properties[i].houses || 0) > 0) return true;
    }
    return false;
  }

  function buildTradeOfferCard(st, pi) {
    var offer = st.tradeOffer;
    var board = st.board || [];
    var card = document.createElement('div');
    card.style.cssText = 'background:#fffdf7;border:2px solid #c8a45c;border-radius:10px;padding:12px;margin:8px 0;width:100%;max-width:480px;box-shadow:0 4px 12px rgba(0,0,0,0.08);';

    function propNames(arr) {
      if (!arr || arr.length === 0) return _t('mp_trade_no_props');
      return arr.map(function(idx) { return spName(board[idx]); }).join(', ');
    }

    if (offer.to === pi) {
      var title = document.createElement('div');
      title.style.cssText = 'font-weight:700;font-size:14px;color:#2c3e50;margin-bottom:8px;';
      title.textContent = _tf('mp_trade_proposal', nameOf(offer.from));
      card.appendChild(title);

      var details = document.createElement('div');
      details.style.cssText = 'font-size:13px;line-height:1.6;color:#555;margin-bottom:12px;';
      details.innerHTML = '<div><strong>' + _t('mp_trade_gives') + ':</strong> ' + (offer.offerCash ? (money(offer.offerCash) + ' ') : '') + propNames(offer.offerProps) + '</div>' +
                          '<div><strong>' + _t('mp_trade_wants') + ':</strong> ' + (offer.requestCash ? (money(offer.requestCash) + ' ') : '') + propNames(offer.requestProps) + '</div>';
      card.appendChild(details);

      var btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:10px;justify-content:center;';
      addBtn(btnRow, _t('mp_trade_accept'), 'btn-primary', function() { wsSend({ type: 'trade_accept' }); });
      addBtn(btnRow, _t('mp_trade_decline'), '', function() { wsSend({ type: 'trade_decline' }); });
      card.appendChild(btnRow);
    } else if (offer.from === pi) {
      var outMsg = document.createElement('div');
      outMsg.style.cssText = 'font-size:13px;color:#7f8c8d;margin-bottom:8px;text-align:center;';
      outMsg.textContent = _tf('mp_trade_outgoing', nameOf(offer.to));
      card.appendChild(outMsg);

      var btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;justify-content:center;';
      addBtn(btnRow, _t('mp_trade_cancel'), '', function() { wsSend({ type: 'trade_cancel' }); });
      card.appendChild(btnRow);
    } else {
      var otherMsg = document.createElement('div');
      otherMsg.style.cssText = 'font-size:13px;color:#7f8c8d;text-align:center;';
      otherMsg.textContent = _tf('mp_trade_waiting_other', nameOf(offer.from), nameOf(offer.to));
      card.appendChild(otherMsg);
    }
    return card;
  }

  function openTradeDialog(st, pi) {
    var oldModal = document.getElementById('mono-trade-modal');
    if (oldModal) oldModal.remove();

    var modal = document.createElement('div');
    modal.id = 'mono-trade-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;';

    var box = document.createElement('div');
    box.style.cssText = 'background:#fffdf7;border-radius:12px;padding:20px;width:100%;max-width:520px;max-height:85vh;overflow-y:auto;box-shadow:0 10px 30px rgba(0,0,0,0.3);display:flex;flex-direction:column;gap:12px;';

    var header = document.createElement('div');
    header.style.cssText = 'font-size:16px;font-weight:700;color:#2c3e50;display:flex;justify-content:space-between;align-items:center;';
    header.innerHTML = '<span>' + _t('mp_trade') + '</span>';
    var closeCross = document.createElement('span');
    closeCross.style.cssText = 'cursor:pointer;font-size:18px;color:#888;';
    closeCross.textContent = '✕';
    closeCross.onclick = function() { modal.remove(); };
    header.appendChild(closeCross);
    box.appendChild(header);

    // Target player select
    var targetRow = document.createElement('div');
    targetRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;';
    targetRow.innerHTML = '<label>' + _t('mp_trade_select_player') + ':</label>';
    var select = document.createElement('select');
    select.style.cssText = 'flex:1;padding:4px 8px;border-radius:6px;border:1px solid #ccc;';

    var targets = [];
    for (var p = 0; p < (st._playerCount || 0); p++) {
      if (p !== pi && (!st.eliminated || !st.eliminated[p])) {
        targets.push(p);
        var opt = document.createElement('option');
        opt.value = p;
        opt.textContent = nameOf(p) + ' (' + money(st.cash[p] || 0) + ')';
        select.appendChild(opt);
      }
    }
    targetRow.appendChild(select);
    box.appendChild(targetRow);

    if (targets.length === 0) {
      modal.remove();
      return;
    }

    var bodyContainer = document.createElement('div');
    box.appendChild(bodyContainer);

    var offerSlider = null, requestSlider = null;

    function renderTradeColumns() {
      bodyContainer.innerHTML = '';
      offerSlider = null;
      requestSlider = null;
      var targetIdx = parseInt(select.value, 10);
      var grid = document.createElement('div');
      grid.className = 'mono-trade-grid';

      // Left Column: You Offer
      var leftCol = document.createElement('div');
      leftCol.style.cssText = 'border:1px solid #e0d5c1;border-radius:8px;padding:10px;background:#fcf9f2;';
      leftCol.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:8px;color:#8B5A2B;">' + _t('mp_trade_my_offer') + '</div>';
      var offerCashWrap = document.createElement('div');
      offerCashWrap.style.marginBottom = '8px';
      if (window.GNUI && window.GNUI.sliderSteps) {
        offerSlider = window.GNUI.sliderSteps({
          label: _t('mp_trade_cash'),
          min: 0,
          max: Math.max(0, st.cash[pi] || 0),
          step: 50,
          value: 0
        });
        offerCashWrap.appendChild(offerSlider);
      }
      leftCol.appendChild(offerCashWrap);
      var leftPropsLbl = document.createElement('div');
      leftPropsLbl.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:4px;';
      leftPropsLbl.textContent = _t('mp_trade_props') + ':';
      leftCol.appendChild(leftPropsLbl);
      var leftProps = document.createElement('div');
      leftProps.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;font-size:12px;';

      var myPropCount = 0;
      for (var i = 0; i < (st.board || []).length; i++) {
        var prop = st.properties[i];
        if (prop && prop.owner === pi) {
          myPropCount++;
          var s = st.board[i];
          var hasHouses = groupHasHousesClient(st, i);
          var row = document.createElement('label');
          row.style.cssText = 'display:flex;align-items:center;gap:4px;' + (hasHouses ? 'opacity:0.5;color:#999;' : '');
          row.innerHTML = '<input type="checkbox" class="trade-offer-prop" value="' + i + '" ' + (hasHouses ? 'disabled' : '') + ' />' +
                          '<span>' + spName(s) + (hasHouses ? ' (' + _t('mp_trade_has_houses') + ')' : '') + '</span>';
          leftProps.appendChild(row);
        }
      }
      if (myPropCount === 0) leftProps.innerHTML = '<span style="color:#999;font-size:11px;">' + _t('mp_trade_no_props') + '</span>';
      leftCol.appendChild(leftProps);
      grid.appendChild(leftCol);

      // Right Column: You Request
      var rightCol = document.createElement('div');
      rightCol.style.cssText = 'border:1px solid #e0d5c1;border-radius:8px;padding:10px;background:#fcf9f2;';
      rightCol.innerHTML = '<div style="font-weight:700;font-size:13px;margin-bottom:8px;color:#2980b9;">' + _t('mp_trade_target_offer') + '</div>';
      var requestCashWrap = document.createElement('div');
      requestCashWrap.style.marginBottom = '8px';
      if (window.GNUI && window.GNUI.sliderSteps) {
        requestSlider = window.GNUI.sliderSteps({
          label: _t('mp_trade_cash'),
          min: 0,
          max: Math.max(0, st.cash[targetIdx] || 0),
          step: 50,
          value: 0
        });
        requestCashWrap.appendChild(requestSlider);
      }
      rightCol.appendChild(requestCashWrap);
      var rightPropsLbl = document.createElement('div');
      rightPropsLbl.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:4px;';
      rightPropsLbl.textContent = _t('mp_trade_props') + ':';
      rightCol.appendChild(rightPropsLbl);
      var rightProps = document.createElement('div');
      rightProps.style.cssText = 'display:flex;flex-direction:column;gap:4px;max-height:160px;overflow-y:auto;font-size:12px;';

      var targetPropCount = 0;
      for (var j = 0; j < (st.board || []).length; j++) {
        var tProp = st.properties[j];
        if (tProp && tProp.owner === targetIdx) {
          targetPropCount++;
          var ts = st.board[j];
          var tHasHouses = groupHasHousesClient(st, j);
          var tRow = document.createElement('label');
          tRow.style.cssText = 'display:flex;align-items:center;gap:4px;' + (tHasHouses ? 'opacity:0.5;color:#999;' : '');
          tRow.innerHTML = '<input type="checkbox" class="trade-request-prop" value="' + j + '" ' + (tHasHouses ? 'disabled' : '') + ' />' +
                           '<span>' + spName(ts) + (tHasHouses ? ' (' + _t('mp_trade_has_houses') + ')' : '') + '</span>';
          rightProps.appendChild(tRow);
        }
      }
      if (targetPropCount === 0) rightProps.innerHTML = '<span style="color:#999;font-size:11px;">' + _t('mp_trade_no_props') + '</span>';
      rightCol.appendChild(rightProps);
      grid.appendChild(rightCol);

      bodyContainer.appendChild(grid);
    }

    select.onchange = renderTradeColumns;
    renderTradeColumns();

    var footer = document.createElement('div');
    footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:8px;';
    addBtn(footer, _t('mp_trade_send'), 'btn-primary', function() {
      var targetIdx = parseInt(select.value, 10);
      var offerCash = offerSlider ? offerSlider.getValue() : 0;
      var requestCash = requestSlider ? requestSlider.getValue() : 0;

      var offerProps = [];
      document.querySelectorAll('.trade-offer-prop:checked').forEach(function(el) {
        offerProps.push(parseInt(el.value, 10));
      });
      var requestProps = [];
      document.querySelectorAll('.trade-request-prop:checked').forEach(function(el) {
        requestProps.push(parseInt(el.value, 10));
      });

      if (offerCash === 0 && requestCash === 0 && offerProps.length === 0 && requestProps.length === 0) {
        return;
      }

      wsSend({
        type: 'trade_offer',
        to: targetIdx,
        offerCash: offerCash,
        offerProps: offerProps,
        requestCash: requestCash,
        requestProps: requestProps,
      });
      modal.remove();
    });
    addBtn(footer, _t('mp_trade_close'), '', function() { modal.remove(); });
    box.appendChild(footer);

    modal.appendChild(box);
    document.body.appendChild(modal);
  }


  // round limit: show round x/y; when it ends the game, list everyone's assets
  function buildRoundInfo(st) {
    if (!st.round) return null;
    var el = document.createElement('div');
    el.style.cssText = 'font-size:12px;color:var(--text-muted);';
    var txt = 'Vòng ' + st.round + (st.roundLimit ? '/' + st.roundLimit : '');
    if (st.phase === 'gameover' && st.endReason === 'rounds' && st.assets) {
      txt += ' · Hết số vòng, xếp hạng theo tài sản: ';
      txt += st.assets.map(function (a, i) { return nameOf(i) + ' ' + money(a); }).join(' / ');
    }
    el.textContent = txt;
    return el;
  }

  function addBtn(panel, text, cls, onclick, fontSize) {
    var b = document.createElement('button');
    b.className = 'btn ' + (cls || '');
    b.textContent = text;
    if (fontSize) b.style.fontSize = fontSize;
    b.onclick = onclick;
    panel.appendChild(b);
  }

  function buildLegend(st) {
    var legend = document.getElementById('mono-legend');
    if (!legend || !st) return;
    legend.innerHTML = '';
    for (var p = 0; p < (st._playerCount || 0); p++) {
      var chip = document.createElement('div');
      var elim = st.eliminated && st.eliminated[p];
      // Game Hub: hub seat chip (hub.css .gh-seat) with a colour swatch, your seat marked, whose turn pulsing
      chip.className = 'gh-seat' + (elim ? ' is-out' : '') + (!elim && (winnerIdx === null || winnerIdx === undefined) && st.currentPlayer === p ? ' is-turn' : '');
      [['gh-swatch', PLAYER_TOKENS[p % 6]], ['gh-seat-name', nameOf(p)], p === playerIndex ? ['gh-seat-me', '(Bạn)'] : null, ['gh-seat-extra', money(st.cash[p] || 0)]].forEach(function (part) {
        if (!part) return;
        var el = document.createElement(part[0] === 'gh-swatch' ? 'i' : 'span');
        el.className = part[0]; el.textContent = part[1];
        if (part[0] === 'gh-swatch') { el.setAttribute('aria-hidden', 'true'); el.style.setProperty('--sw', PLAYER_COLORS[p]); }
        chip.appendChild(el);
      });
      legend.appendChild(chip);
    }
  }

  // ---------- renderer entry ----------
  window.gameRenderers.set('monopoly', {
    init: function (container) {
      container.innerHTML = '';
      latestState = displayState = prevSnap = null; eventLog = [];
      stopAnim(); anim.queue = []; anim.floats = [];
      _cont = container;
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;padding:6px;';
      container.appendChild(wrap);
      wrapEl = wrap;
      sideEl = document.createElement('div');
      canvas = document.createElement('canvas');
      // Game Hub: tabletop tilt (2.5D). Taps are mapped back through the same projection in tileAt().
      canvas.style.cssText = 'border-radius:10px;transform:perspective(' + TILT_P + 'px) rotateX(' + TILT_DEG + 'deg);box-shadow:0 12px 0 #b8860b,0 26px 30px rgba(0,0,0,.35);cursor:pointer;';
      canvas.addEventListener('click', function (e) {
        var i = tileAt(e.clientX, e.clientY);
        if (i >= 0 && latestState) openPropertyCard(latestState, i);
      });
      wrap.appendChild(canvas);
      wrap.appendChild(sideEl);
      ctx = canvas.getContext('2d');
      computeSize();
      if (window._monoResize) window.removeEventListener('resize', window._monoResize);
      window._monoResize = function () { computeSize(); if (displayState) drawFrame(displayState); };
      window.addEventListener('resize', window._monoResize);
      var panel = document.createElement('div');
      panel.id = 'mono-panel';
      panel.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;max-width:' + W + 'px' + ';justify-content:center;';
      sideEl.appendChild(panel);
      var legend = document.createElement('div');
      legend.id = 'mono-legend';
      legend.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;font-size:12px;justify-content:center;max-width:' + W + 'px' + ';';
      sideEl.appendChild(legend);
    },

    render: function (st, container, pi, winner) {
      playerIndex = pi;
      winnerIdx = (winner === null || winner === undefined) ? null : winner;
      if (!st || !st.positions) return;

      var firstOrNewGame = !displayState || !prevSnap;
      latestState = st;

      if (firstOrNewGame) {
        displayState = cloneForDisplay(st);
        prevSnap = snapOf(st);
        eventLog = [];
        drawFrame(displayState);
        buildPanel(displayState);
        buildLegend(st);
        updateStatus(st, winner);
        return;
      }

      var evs = buildEvents(st);
      prevSnap = snapOf(st);

      if (evs.length > 0) {
        // queue too long: skip ahead
        if (anim.queue.length > 8) {
          anim.queue = []; stopAnim();
          displayState = cloneForDisplay(st);
          drawFrame(displayState); buildPanel(displayState);
        } else {
          // animate from the current displayState (positions still pre-animation)
          for (var i = 0; i < evs.length; i++) anim.queue.push(evs[i]);
          startAnim();
          buildPanel(displayState); // buttons disabled while animating (anim.running is true after startAnim)
        }
      } else {
        displayState = cloneForDisplay(st);
        drawFrame(displayState);
        buildPanel(displayState);
      }
      buildLegend(st);
      updateStatus(st, winner);
    },
  });

  function updateStatus(st, winner) {
    var statusEl = document.getElementById('status');
    if (!statusEl) return;
    if (winner !== null && winner !== undefined) {
      statusEl.textContent = winner === playerIndex ? _t('mp_you_win') : nameOf(winner) + _t('mp_wins');
    } else {
      statusEl.textContent = '';
    }
  }
})();

// Chinese chess (Cờ tướng) renderer.
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): lacquered light wood, carved river, engraved round pieces
// (Hán characters kept), your side always at the bottom, seat from render() instead of sessionStorage,
// status/seat chips in the page header. Based on the GameNest renderer (Apache-2.0); move format unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 10, COLS = 9;
  var NAMES = {
    K: { 0: '帥', 1: '將' }, R: { 0: '俥', 1: '車' }, H: { 0: '傌', 1: '馬' },
    C: { 0: '炮', 1: '砲' }, E: { 0: '相', 1: '象' }, A: { 0: '仕', 1: '士' }, P: { 0: '兵', 1: '卒' }
  };
  var HAN = '"KaiTi","STKaiti","Kaiti SC","BiauKai","DFKai-SB","Microsoft YaHei","PingFang SC","Noto Serif CJK SC",serif';

  var canvas, ctx, cont, cs = 40, ox = 32, W = 0, H = 0;
  var state = null, seat = -1, flip = false;
  var sel = null;            // {r, c} selected own piece
  var lift = null;           // {start} pickup animation
  var slide = null;          // {m, piece, captured, start}
  var checkRing = null, prevLen = null, raf = null;

  // ---- shared Game Hub header helpers ----
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function ghName(i) { var p = (window.gamePlayers || [])[i]; return p && p.name ? p.name : 'Người chơi ' + (i + 1); }
  function ghTop(seats, text, tone) {
    var si = document.getElementById('stageInfo'), st = document.getElementById('status');
    if (si) {
      si.className = 'gh-seats'; si.style.display = ''; si.textContent = '';
      seats.forEach(function (s) {
        var el = document.createElement('span');
        el.className = 'gh-seat' + (s.turn ? ' is-turn' : '');
        var sw = document.createElement('i');
        sw.className = 'gh-swatch'; sw.setAttribute('aria-hidden', 'true');
        sw.style.setProperty('--sw', s.color); if (s.ink) sw.style.setProperty('--sw-ink', s.ink);
        sw.textContent = s.glyph || '';
        var nm = document.createElement('span'); nm.className = 'gh-seat-name'; nm.textContent = s.name;
        el.appendChild(sw); el.appendChild(nm);
        if (s.me) { var me = document.createElement('span'); me.className = 'gh-seat-me'; me.textContent = '(Bạn)'; el.appendChild(me); }
        if (s.extra != null) { var ex = document.createElement('span'); ex.className = 'gh-seat-extra'; ex.textContent = s.extra; el.appendChild(ex); }
        si.appendChild(el);
      });
    }
    if (st) { st.className = 'game-status gh-status' + (tone ? ' is-' + tone : ''); st.style.display = ''; st.setAttribute('aria-live', 'polite'); st.textContent = text; }
  }

  // ---- geometry: logical (row, col) <-> screen, own side at the bottom ----
  function sx(c) { return ox + (flip ? COLS - 1 - c : c) * cs; }
  function sy(r) { return ox + (flip ? ROWS - 1 - r : r) * cs; }

  function rrect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // Engraved line: dark cut with a light lower lip (lamp top-left)
  function carve(x1, y1, x2, y2) {
    ctx.strokeStyle = 'rgba(255,240,205,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x1 + 0.8, y1 + 0.8); ctx.lineTo(x2 + 0.8, y2 + 0.8); ctx.stroke();
    ctx.strokeStyle = 'rgba(70,38,16,0.85)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function drawBoard() {
    var bw = cs * (COLS - 1), bh = cs * (ROWS - 1);
    // frame: dark lacquered wood tray
    var fr = ctx.createLinearGradient(0, 0, W, H);
    fr.addColorStop(0, '#8a5a33'); fr.addColorStop(0.5, '#6b4426'); fr.addColorStop(1, '#3e2614');
    ctx.fillStyle = fr; rrect(1, 1, W - 2, H - 2, cs * 0.3); ctx.fill();
    // inner field: light wood
    var inset = cs * 0.22;
    var wood = ctx.createLinearGradient(0, 0, W * 0.4, H);
    wood.addColorStop(0, '#f0d49f'); wood.addColorStop(0.55, '#e7c78f'); wood.addColorStop(1, '#c99a5b');
    ctx.fillStyle = wood; rrect(inset, inset, W - inset * 2, H - inset * 2, cs * 0.18); ctx.fill();
    // grain: soft wavy lines, low contrast
    ctx.save(); rrect(inset, inset, W - inset * 2, H - inset * 2, cs * 0.18); ctx.clip();
    for (var i = 0; i < 26; i++) {
      var gy = inset + (H - inset * 2) * (i / 25);
      ctx.strokeStyle = i % 3 ? 'rgba(120,70,25,0.06)' : 'rgba(120,70,25,0.1)'; ctx.lineWidth = i % 4 ? 1 : 2;
      ctx.beginPath(); ctx.moveTo(inset, gy);
      for (var x = inset; x <= W; x += cs * 0.5) ctx.lineTo(x, gy + Math.sin((x + i * 37) * 0.018) * cs * 0.18);
      ctx.stroke();
    }
    // lacquer sheen from the lamp
    var sheen = ctx.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)'); sheen.addColorStop(0.35, 'rgba(255,255,255,0.04)'); sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    // inset rim
    ctx.strokeStyle = 'rgba(40,20,8,0.55)'; ctx.lineWidth = 2; rrect(inset, inset, W - inset * 2, H - inset * 2, cs * 0.18); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,180,0.35)'; ctx.lineWidth = 1; rrect(inset + 2, inset + 2, W - inset * 2 - 4, H - inset * 2 - 4, cs * 0.16); ctx.stroke();

    // carved river band (rows 4..5 on screen are always the middle)
    var ry = ox + 4 * cs, rh = cs;
    var river = ctx.createLinearGradient(0, ry, 0, ry + rh);
    river.addColorStop(0, 'rgba(90,50,20,0.22)'); river.addColorStop(0.18, 'rgba(90,50,20,0.08)'); river.addColorStop(1, 'rgba(255,235,195,0.12)');
    ctx.fillStyle = river; ctx.fillRect(ox, ry, bw, rh);

    // grid
    carve(ox - 3, ox - 3, ox + bw + 3, ox - 3); carve(ox - 3, ox + bh + 3, ox + bw + 3, ox + bh + 3);
    carve(ox - 3, ox - 3, ox - 3, ox + bh + 3); carve(ox + bw + 3, ox - 3, ox + bw + 3, ox + bh + 3);
    for (var r = 0; r < ROWS; r++) carve(ox, ox + r * cs, ox + bw, ox + r * cs);
    for (var c = 0; c < COLS; c++) {
      var vx = ox + c * cs;
      if (c === 0 || c === COLS - 1) carve(vx, ox, vx, ox + bh);
      else { carve(vx, ox, vx, ry); carve(vx, ry + rh, vx, ox + bh); }
    }
    // palaces (symmetric, so screen rows)
    [0, 7].forEach(function (tr) {
      carve(ox + 3 * cs, ox + tr * cs, ox + 5 * cs, ox + (tr + 2) * cs);
      carve(ox + 5 * cs, ox + tr * cs, ox + 3 * cs, ox + (tr + 2) * cs);
    });
    // position marks for cannons and soldiers
    var marks = [[2, 1], [2, 7], [7, 1], [7, 7], [3, 0], [3, 2], [3, 4], [3, 6], [3, 8], [6, 0], [6, 2], [6, 4], [6, 6], [6, 8]];
    var g = cs * 0.08, l = cs * 0.18;
    marks.forEach(function (m) {
      var x = ox + m[1] * cs, y = ox + m[0] * cs;
      [-1, 1].forEach(function (dx) {
        if ((dx < 0 && m[1] === 0) || (dx > 0 && m[1] === COLS - 1)) return;
        [-1, 1].forEach(function (dy) {
          carve(x + dx * g, y + dy * g, x + dx * (g + l), y + dy * g);
          carve(x + dx * g, y + dy * g, x + dx * g, y + dy * (g + l));
        });
      });
    });
    // river words, carved
    ctx.font = '700 ' + Math.round(cs * 0.38) + 'px Cambria, Georgia,"Times New Roman",serif'; // Game Hub: Latin serif with Vietnamese diacritics
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [['SỞ HÀ', 2], ['HÁN GIỚI', 6]].forEach(function (t) {
      ctx.fillStyle = 'rgba(255,240,205,0.6)'; ctx.fillText(t[0], ox + t[1] * cs + 1, ry + rh / 2 + 1);
      ctx.fillStyle = 'rgba(90,50,20,0.75)'; ctx.fillText(t[0], ox + t[1] * cs, ry + rh / 2);
    });
  }

  // Engraved round piece: wooden cylinder seen from above, lamp top-left
  function drawPiece(x, y, piece, scale, liftPx, alpha) {
    var rad = cs * 0.43 * (scale || 1), h = Math.max(2, cs * 0.07);
    var red = piece.side === 0;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    // soft drop + contact shadow (grows when lifted)
    var up = liftPx || 0;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.22 + up * 0.012) + ')';
    ctx.beginPath(); ctx.ellipse(x + 2 + up * 0.5, y + h + 3 + up * 0.7, rad * (1 + up * 0.01), rad * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    y -= up;
    // cylinder side
    ctx.fillStyle = red ? '#b88a52' : '#a47a46';
    ctx.beginPath(); ctx.arc(x, y + h, rad, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(x, y + h, rad, 0, Math.PI * 2); ctx.fill();
    // top face
    var face = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.1, x, y, rad);
    face.addColorStop(0, '#fff6df'); face.addColorStop(0.6, '#f1dcad'); face.addColorStop(1, '#d8b57c');
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(80,45,15,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    // engraved ring: dark cut + light lip
    var ink = red ? '#b3261e' : '#1b1b1b';
    ctx.strokeStyle = 'rgba(255,250,235,0.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x + 0.7, y + 0.7, rad * 0.8, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.2, rad * 0.06);
    ctx.beginPath(); ctx.arc(x, y, rad * 0.8, 0, Math.PI * 2); ctx.stroke();
    // carved character
    ctx.font = '700 ' + Math.round(rad * 1.08) + 'px ' + HAN;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var ch = (NAMES[piece.type] || {})[piece.side] || piece.type;
    ctx.fillStyle = 'rgba(255,250,235,0.85)'; ctx.fillText(ch, x + 0.8, y + rad * 0.06 + 0.8);
    ctx.fillStyle = ink; ctx.fillText(ch, x, y + rad * 0.06);
    ctx.restore();
  }

  function corners(x, y, color, w) {
    var d = cs * 0.46, l = cs * 0.16;
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (k) {
      ctx.beginPath(); ctx.moveTo(x + k[0] * d, y + k[1] * (d - l)); ctx.lineTo(x + k[0] * d, y + k[1] * d); ctx.lineTo(x + k[0] * (d - l), y + k[1] * d); ctx.stroke();
    });
    ctx.lineCap = 'butt';
  }

  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  function draw(now) {
    if (!ctx || !state || !state.board) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBoard();
    var busy = false;

    // last move
    var mh = state.moveHistory || [], last = mh[mh.length - 1];
    if (last && !slide) {
      corners(sx(last.fromCol), sy(last.fromRow), 'rgba(90,50,20,0.45)', 2);
      corners(sx(last.toCol), sy(last.toRow), '#f2c14e', 3);
    }

    var sp = slide ? Math.min(1, (now - slide.start) / 230) : 1;
    if (slide && sp >= 1) slide = null;
    if (slide) busy = true;

    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var p = state.board[r][c];
        if (!p) continue;
        if (slide && r === slide.m.toRow && c === slide.m.toCol) continue;
        if (sel && sel.r === r && sel.c === c) continue;
        drawPiece(sx(c), sy(r), p, 1, 0);
      }
    }
    if (slide) {
      var e = ease(sp);
      if (slide.captured) drawPiece(sx(slide.m.toCol), sy(slide.m.toRow), slide.captured, 1 - 0.35 * e, 0, 1 - e);
      var x = sx(slide.m.fromCol) + (sx(slide.m.toCol) - sx(slide.m.fromCol)) * e;
      var y = sy(slide.m.fromRow) + (sy(slide.m.toRow) - sy(slide.m.fromRow)) * e;
      drawPiece(x, y, slide.piece, 1 + 0.06 * Math.sin(sp * Math.PI), cs * 0.12 * Math.sin(sp * Math.PI));
    }

    // legal targets for the selected piece
    if (sel) {
      (state.legalMoves || []).forEach(function (m) {
        if (m.fromRow !== sel.r || m.fromCol !== sel.c) return;
        var tx = sx(m.toCol), ty = sy(m.toRow);
        if (state.board[m.toRow][m.toCol]) {
          ctx.strokeStyle = 'rgba(242,193,78,0.95)'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(tx, ty, cs * 0.48, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(62,38,20,0.38)';
          ctx.beginPath(); ctx.arc(tx, ty, cs * 0.14, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,205,0.7)'; ctx.lineWidth = 1; ctx.stroke();
        }
      });
      var lp = lift ? ease(Math.min(1, (now - lift.start) / 150)) : 1;
      if (lift && lp < 1) busy = true;
      var sp2 = state.board[sel.r][sel.c];
      if (sp2) drawPiece(sx(sel.c), sy(sel.r), sp2, 1 + 0.08 * lp, cs * 0.16 * lp);
    }

    if (checkRing && window.drawCheckRing) {
      var on = window.drawCheckRing(ctx, { x: sx(checkRing.col), y: sy(checkRing.row), r: cs, start: checkRing.start }, now);
      if (!on) checkRing = null; else if (!reduced()) busy = true;
    }

    if (busy && !raf) raf = requestAnimationFrame(function (t) { raf = null; draw(t); });
  }

  function header() {
    if (!state) return;
    var seats = [0, 1].map(function (i) {
      return { name: ghName(i), color: i === 0 ? '#d8352a' : '#1b1b1b', extra: i === 0 ? 'Đỏ' : 'Đen', me: i === seat, turn: state.winner == null && state.currentPlayer === i };
    });
    if (seat === 0) seats.reverse(); // me last
    var text, tone = '';
    var mh = state.moveHistory || [], last = mh[mh.length - 1];
    if (state.winner != null) {
      if (state.winner === -1) text = 'Ván cờ hòa';
      else if (state.winner === seat) { text = 'Bạn thắng!'; tone = 'win'; }
      else { text = ghName(state.winner) + ' thắng'; tone = seat >= 0 ? 'loss' : ''; }
    } else if (state.currentPlayer === seat) {
      text = last && last.check ? 'Lượt của bạn — bạn đang bị chiếu!' : (sel ? 'Lượt của bạn — chọn ô để đi' : 'Lượt của bạn — chọn một quân');
      tone = 'mine';
    } else {
      text = 'Đang chờ ' + ghName(state.currentPlayer) + '…';
    }
    ghTop(seats, text, tone);
  }

  function resize() {
    if (!canvas) return;
    var fit = window.boardFit(cont);
    cs = Math.max(26, Math.min(fit.w / 9.6, fit.h / 10.6, 66));
    ox = cs * 0.8; W = Math.round(cs * 9.6); H = Math.round(cs * 10.6);
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    draw();
  }

  function onClick(e) {
    if (!state || state.winner != null || state.currentPlayer !== seat) return;
    var rect = canvas.getBoundingClientRect();
    var x = (e.clientX - rect.left) * (W / rect.width), y = (e.clientY - rect.top) * (H / rect.height);
    var dc = Math.round((x - ox) / cs), dr = Math.round((y - ox) / cs);
    if (dc < 0 || dc >= COLS || dr < 0 || dr >= ROWS) { sel = null; draw(); header(); return; }
    var c = flip ? COLS - 1 - dc : dc, r = flip ? ROWS - 1 - dr : dr;
    var p = state.board[r][c];
    if (p && p.side === seat) {
      sel = (sel && sel.r === r && sel.c === c) ? null : { r: r, c: c };
      lift = sel && !reduced() ? { start: performance.now() } : null;
    } else if (sel) {
      var ok = (state.legalMoves || []).some(function (m) { return m.fromRow === sel.r && m.fromCol === sel.c && m.toRow === r && m.toCol === c; });
      if (ok) window.makeGameMove({ from: { row: sel.r, col: sel.c }, to: { row: r, col: c } });
      sel = null; // illegal taps just drop the selection; the server still validates
    }
    draw(); header();
  }

  window.gameRenderers.set('chinesechess', {
    init: function (container) {
      cont = container;
      container.innerHTML = '';
      canvas = document.createElement('canvas');
      canvas.className = 'gh-board xq-board';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Bàn cờ tướng');
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      sel = null; lift = null; slide = null; checkRing = null; prevLen = null;
      canvas.addEventListener('click', onClick);
      if (window._ccResize) window.removeEventListener('resize', window._ccResize);
      window._ccResize = resize; window.addEventListener('resize', resize);
      resize();
    },

    render: function (st, container, playerIndex) {
      if (!st || !st.board) return;
      state = st; seat = playerIndex;
      var nf = seat === 1;
      if (nf !== flip) { flip = nf; }
      var mh = st.moveHistory || [];
      if (prevLen !== null && mh.length === prevLen + 1) {
        var m = mh[mh.length - 1];
        if (!reduced() && m.piece) slide = { m: m, piece: m.piece, captured: m.captured, start: performance.now() };
        if (st.winner == null && m.check) {
          var king = window.findKingCell && window.findKingCell(st.board, st.currentPlayer);
          if (king) checkRing = { row: king.row, col: king.col, start: performance.now() };
          if (window.Motion && window.Motion.announce) {
            window.Motion.announce('Chiếu tướng!', { sub: (st.currentPlayer === seat ? 'Bạn' : ghName(st.currentPlayer)) + ' đang bị chiếu', tone: 'warn' });
          }
        }
      }
      prevLen = mh.length;
      if (sel) { var p = st.board[sel.r][sel.c]; if (!p || p.side !== seat || st.currentPlayer !== seat) sel = null; }
      header();
      draw();
    }
  });
})();

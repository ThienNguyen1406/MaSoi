// Connect Four (Nối 4) renderer: 6 rows × 7 columns. Seat 0 = yellow, seat 1 = red.
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): blue plastic frame with real holes, discs drop behind it
// with a bounce, column aim marker, last move and winning line, seat from render() instead of sessionStorage,
// Vietnamese status/seat chips. Based on the GameNest renderer (Apache-2.0); move format unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  var ROWS = 6, COLS = 7;
  var COLORS = [{ hi: '#ffe27a', mid: '#f4c430', lo: '#c7950f', name: 'Vàng', glyph: '○' }, { hi: '#ff7d6e', mid: '#d8352a', lo: '#9e2018', name: 'Đỏ', glyph: '★' }];
  var canvas, ctx, cont, W = 320, H = 300, cs = 40, ox = 10, oy = 40;
  var state = null, seat = -1, aim = -1, drop = null, win = null, prevLast = null, raf = null, started = false;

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
  function rrect(x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function bounce(t) {
    var n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }
  function px(c) { return ox + (c + 0.5) * cs; }
  function py(r) { return oy + (r + 0.5) * cs; }
  var HOLE = 0.39;

  function drawDisc(x, y, side, alpha) {
    var rad = cs * 0.42, k = COLORS[side];
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = k.lo; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.1, x, y, rad * 0.95);
    g.addColorStop(0, k.hi); g.addColorStop(0.6, k.mid); g.addColorStop(1, k.lo);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x - 1, y - 1, rad * 0.9, 0, Math.PI * 2); ctx.fill();
    // embossed mark so colour is not the only signal
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = Math.max(1.5, cs * 0.04);
    if (side === 0) { ctx.beginPath(); ctx.arc(x, y, rad * 0.45, 0, Math.PI * 2); ctx.stroke(); }
    else {
      ctx.beginPath();
      for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? rad * 0.22 : rad * 0.5; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(x - rad * 0.32, y - rad * 0.42, rad * 0.26, rad * 0.12, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawFrame() {
    var fw = cs * COLS, fh = cs * ROWS, r = cs * 0.3;
    // legs
    ctx.fillStyle = '#174a9c';
    ctx.fillRect(ox - cs * 0.15, oy + fh - cs * 0.1, cs * 0.35, cs * 0.45);
    ctx.fillRect(ox + fw - cs * 0.2, oy + fh - cs * 0.1, cs * 0.35, cs * 0.45);
    // plastic frame with holes (even-odd)
    ctx.beginPath(); rrect(ox - cs * 0.12, oy - cs * 0.12, fw + cs * 0.24, fh + cs * 0.24, r);
    for (var rr = 0; rr < ROWS; rr++) for (var c = 0; c < COLS; c++) { ctx.moveTo(px(c) + cs * HOLE, py(rr)); ctx.arc(px(c), py(rr), cs * HOLE, 0, Math.PI * 2, true); }
    var g = ctx.createLinearGradient(0, oy, 0, oy + fh);
    g.addColorStop(0, '#4a95f0'); g.addColorStop(0.5, '#2f7de1'); g.addColorStop(1, '#1d5fbf');
    ctx.fillStyle = g; ctx.fill('evenodd');
    // gloss + hole lips
    ctx.save(); ctx.clip('evenodd');
    var gl = ctx.createLinearGradient(ox, oy, ox + fw, oy + fh);
    gl.addColorStop(0, 'rgba(255,255,255,0.28)'); gl.addColorStop(0.35, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    for (var r2 = 0; r2 < ROWS; r2++) for (var c2 = 0; c2 < COLS; c2++) {
      ctx.strokeStyle = 'rgba(10,40,100,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px(c2), py(r2), cs * HOLE, Math.PI * 0.75, Math.PI * 1.75); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px(c2), py(r2), cs * HOLE, -Math.PI * 0.25, Math.PI * 0.75); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); rrect(ox - cs * 0.12 + 1, oy - cs * 0.12 + 1, fw + cs * 0.24 - 2, fh + cs * 0.24 - 2, r); ctx.stroke();
  }

  function myTurn() { return state && state.winner == null && state.currentPlayer === seat; }

  function draw(now) {
    if (!ctx || !state || !state.board) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // back panel seen through the holes
    ctx.fillStyle = 'rgba(8,24,60,0.55)'; ctx.beginPath(); rrect(ox, oy, cs * COLS, cs * ROWS, 6); ctx.fill();
    var busy = false;
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      var v = state.board[r][c];
      if (v === null || v === undefined) continue;
      if (drop && drop.r === r && drop.c === c) continue;
      drawDisc(px(c), py(r), v);
    }
    if (drop) {
      var t = Math.min(1, (now - drop.start) / drop.dur);
      var y0 = oy - cs * 0.6, y1 = py(drop.r);
      drawDisc(px(drop.c), y0 + (y1 - y0) * bounce(t), drop.side);
      if (t >= 1) drop = null; else busy = true;
    }
    drawFrame();
    if (!drop && state.lastMove && !win) {
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(px(state.lastMove.col), py(state.lastMove.row) + cs * 0.47, cs * 0.06, 0, Math.PI * 2); ctx.fill();
    }
    if (win && !drop) {
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4;
      win.forEach(function (w) { ctx.beginPath(); ctx.arc(px(w.col), py(w.row), cs * 0.44, 0, Math.PI * 2); ctx.stroke(); });
      ctx.lineWidth = Math.max(3, cs * 0.1); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(242,193,78,0.8)';
      ctx.beginPath(); ctx.moveTo(px(win[0].col), py(win[0].row)); ctx.lineTo(px(win[3].col), py(win[3].row)); ctx.stroke(); ctx.lineCap = 'butt';
    }
    // aim: ghost disc above the column + arrow
    if (myTurn() && aim >= 0 && (state.legalMoves || []).indexOf(aim) >= 0 && !drop) {
      drawDisc(px(aim), oy - cs * 0.6, seat, 0.55);
    }
    if (busy && !raf) raf = requestAnimationFrame(function (t2) { raf = null; draw(t2); });
  }

  function findWin(board, side) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      if (board[r][c] !== side) continue;
      for (var d = 0; d < 4; d++) {
        var cells = [{ row: r, col: c }];
        for (var i = 1; i < 4; i++) {
          var nr = r + dirs[d][0] * i, nc = c + dirs[d][1] * i;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== side) break;
          cells.push({ row: nr, col: nc });
        }
        if (cells.length === 4) return cells;
      }
    }
    return null;
  }

  function header() {
    var seats = [0, 1].map(function (i) {
      return { name: ghName(i), color: COLORS[i].mid, ink: '#1b1b1b', glyph: COLORS[i].glyph, extra: COLORS[i].name, me: i === seat, turn: state.winner == null && state.currentPlayer === i };
    });
    if (seat === 0) seats.reverse();
    var text, tone = '';
    if (state.winner != null) {
      if (state.winner === -1) text = 'Hòa — bàn đã đầy';
      else if (state.winner === seat) { text = 'Bạn thắng! Nối được 4'; tone = 'win'; }
      else { text = ghName(state.winner) + ' thắng'; tone = seat >= 0 ? 'loss' : ''; }
    } else if (myTurn()) { text = 'Lượt của bạn — chạm một cột để thả quân'; tone = 'mine'; }
    else text = 'Đang chờ ' + ghName(state.currentPlayer) + '…';
    ghTop(seats, text, tone);
  }

  function resize() {
    if (!canvas) return;
    var fit = window.boardFit(cont);
    cs = Math.max(36, Math.min(fit.w / (COLS + 0.5), (fit.h - 10) / (ROWS + 1.6), 640 / (COLS + 0.5)));
    ox = cs * 0.25; oy = cs * 1.15;
    W = Math.round(cs * (COLS + 0.5)); H = Math.round(oy + cs * (ROWS + 0.5));
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    draw();
  }

  function colAt(e) {
    var rect = canvas.getBoundingClientRect();
    var c = Math.floor(((e.clientX - rect.left) * (W / rect.width) - ox) / cs);
    return c >= 0 && c < COLS ? c : -1;
  }

  window.gameRenderers.set('connect4', {
    init: function (container) {
      cont = container;
      container.innerHTML = '';
      canvas = document.createElement('canvas');
      canvas.className = 'gh-board c4-board';
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Khung nối 4');
      canvas.style.touchAction = 'manipulation';
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      aim = -1; drop = null; win = null; prevLast = null; started = false;
      canvas.addEventListener('click', function (e) {
        var c = colAt(e);
        if (c < 0 || !myTurn() || (state.legalMoves || []).indexOf(c) < 0) return;
        aim = -1;
        window.makeGameMove({ col: c });
      });
      canvas.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var c = colAt(e); if (c !== aim) { aim = c; draw(); }
      });
      canvas.addEventListener('pointerleave', function () { if (aim !== -1) { aim = -1; draw(); } });
      if (window._c4Resize) window.removeEventListener('resize', window._c4Resize);
      window._c4Resize = resize; window.addEventListener('resize', resize);
      resize();
    },
    render: function (st, container, playerIndex) {
      if (!st || !st.board) return;
      state = st; seat = playerIndex;
      var lm = st.lastMove;
      var key = lm ? lm.row + ',' + lm.col + ',' + (st.moveHistory ? st.moveHistory.length : 0) : '';
      if (started && lm && key !== prevLast && !reduced()) {
        drop = { r: lm.row, c: lm.col, side: st.board[lm.row][lm.col], start: performance.now(), dur: 260 + lm.row * 70 };
      }
      started = true; prevLast = key;
      win = st.winner != null && st.winner >= 0 ? findWin(st.board, st.winner) : null;
      header();
      draw();
    }
  });
})();

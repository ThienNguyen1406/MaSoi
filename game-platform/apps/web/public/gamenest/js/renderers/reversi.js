// Reversi (Cờ lật) renderer: 8×8 / 10×10 / 12×12. Value 0 = black (seat 0), 1 = white (seat 1).
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): green felt in a wooden tray, chunky glossy discs with a
// coin-flip animation, legal-move dots, last move, real "Bỏ lượt" button, seat from render() instead of
// sessionStorage, Vietnamese status/seat chips. Based on the GameNest renderer (Apache-2.0); move format unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  var canvas, ctx, cont, W = 320, cs = 36, pad = 14, N = 8;
  var state = null, seat = -1, prevBoard = null, flips = null, placed = null, raf = null, prevPass = null;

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
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawBoard() {
    var fr = ctx.createLinearGradient(0, 0, W, W);
    fr.addColorStop(0, '#8a5a33'); fr.addColorStop(0.5, '#6b4426'); fr.addColorStop(1, '#3e2614');
    ctx.fillStyle = fr; rrect(0, 0, W, W, 14); ctx.fill();
    var felt = ctx.createRadialGradient(W * 0.35, W * 0.3, W * 0.05, W / 2, W / 2, W * 0.75);
    felt.addColorStop(0, '#2a8255'); felt.addColorStop(0.6, '#1f6b43'); felt.addColorStop(1, '#14502f');
    ctx.fillStyle = felt; ctx.fillRect(pad, pad, cs * N, cs * N);
    // felt nap: fine noise from two offset hatch layers
    ctx.save(); ctx.beginPath(); ctx.rect(pad, pad, cs * N, cs * N); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.025)'; ctx.lineWidth = 1;
    for (var i = -W; i < W; i += 3) { ctx.beginPath(); ctx.moveTo(pad + i, pad); ctx.lineTo(pad + i + W, pad + W); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
    for (var k = 0; k <= N; k++) {
      ctx.beginPath(); ctx.moveTo(pad, pad + k * cs); ctx.lineTo(pad + N * cs, pad + k * cs); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad + k * cs, pad); ctx.lineTo(pad + k * cs, pad + N * cs); ctx.stroke();
    }
    // inset rim
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 3; ctx.strokeRect(pad - 1.5, pad - 1.5, cs * N + 3, cs * N + 3);
    ctx.strokeStyle = 'rgba(255,230,180,0.28)'; ctx.lineWidth = 1; rrect(1.5, 1.5, W - 3, W - 3, 13); ctx.stroke();
    // corner dots on the 4 inner intersections
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    var q = Math.max(2, Math.round(N / 4));
    [[q, q], [q, N - q], [N - q, q], [N - q, N - q]].forEach(function (d) { ctx.beginPath(); ctx.arc(pad + d[1] * cs, pad + d[0] * cs, Math.max(2, cs * 0.07), 0, Math.PI * 2); ctx.fill(); });
  }

  // Chunky disc. sx in [-1,1]: horizontal squash for the flip; the visible face is `side`.
  function drawDisc(x, y, side, sx, alpha) {
    var rad = cs * 0.4, h = cs * 0.08, a = Math.max(0.04, Math.abs(sx == null ? 1 : sx));
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(x + 2, y + h + 2.5, rad * a + 1, rad, 0, 0, Math.PI * 2); ctx.fill();
    // edge: black/white sandwich
    ctx.fillStyle = side === 0 ? '#e9e4da' : '#141414';
    ctx.beginPath(); ctx.ellipse(x, y + h, rad * a, rad, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = side === 0 ? '#0d0d0d' : '#cfc8ba';
    ctx.beginPath(); ctx.ellipse(x, y + h * 0.5, rad * a, rad, 0, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(x - rad * 0.35 * a, y - rad * 0.4, rad * 0.05, x, y, rad);
    if (side === 0) { g.addColorStop(0, '#5d6065'); g.addColorStop(0.5, '#25272a'); g.addColorStop(1, '#0b0b0c'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f4f0e8'); g.addColorStop(1, '#cfc8ba'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rad * a, rad, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = side === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(x - rad * 0.3 * a, y - rad * 0.38, rad * 0.3 * a, rad * 0.15, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(now) {
    if (!ctx || !state || !state.board) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, W);
    drawBoard();
    var busy = false, el = flips ? now - flips.start : 0;
    if (flips && el > flips.end) flips = null;
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
      var v = state.board[r] && state.board[r][c];
      if (v === null || v === undefined) continue;
      var x = pad + (c + 0.5) * cs, y = pad + (r + 0.5) * cs;
      var f = flips && flips.map[r + ',' + c];
      if (f) {
        var t = Math.min(1, Math.max(0, (el - f.delay) / 320));
        var lift = Math.sin(t * Math.PI) * cs * 0.18;
        drawDisc(x, y - lift, t < 0.5 ? f.from : v, Math.cos(t * Math.PI));
        busy = true;
      } else if (placed && placed.r === r && placed.c === c && flips) {
        var tp = Math.min(1, el / 180);
        drawDisc(x, y - (1 - tp) * cs * 0.3, v, 1, 0.3 + 0.7 * tp);
      } else drawDisc(x, y, v, 1);
    }
    if (state.lastMove && !flips) {
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(pad + (state.lastMove.col + 0.5) * cs, pad + (state.lastMove.row + 0.5) * cs, cs * 0.08, 0, Math.PI * 2); ctx.fill();
    }
    if (!flips && state.winner == null && state.currentPlayer === seat) {
      (state.legalMoves || []).forEach(function (m) {
        ctx.fillStyle = seat === 0 ? 'rgba(10,10,10,0.42)' : 'rgba(255,250,240,0.55)';
        ctx.beginPath(); ctx.arc(pad + (m.col + 0.5) * cs, pad + (m.row + 0.5) * cs, cs * 0.13, 0, Math.PI * 2); ctx.fill();
      });
    }
    if (busy && !raf) raf = requestAnimationFrame(function (t) { raf = null; draw(t); });
  }

  function header() {
    var sc = state.scores || { 0: 2, 1: 2 };
    var seats = [0, 1].map(function (i) {
      return { name: ghName(i), color: i === 0 ? '#1f2124' : '#f3efe6', ink: i === 0 ? '#fffaf0' : '#1b1b1b', glyph: i === 0 ? 'Đ' : 'T', extra: String(sc[i] != null ? sc[i] : 0), me: i === seat, turn: state.winner == null && state.currentPlayer === i };
    });
    if (seat === 0) seats.reverse();
    var text, tone = '';
    var noMove = state.winner == null && state.currentPlayer === seat && !(state.legalMoves || []).length;
    if (state.winner != null) {
      var s = ' (' + (sc[0] || 0) + ' : ' + (sc[1] || 0) + ')';
      if (state.winner === -1) text = 'Hòa' + s;
      else if (state.winner === seat) { text = 'Bạn thắng!' + s; tone = 'win'; }
      else { text = ghName(state.winner) + ' thắng' + s; tone = seat >= 0 ? 'loss' : ''; }
    } else if (state.currentPlayer === seat) { text = noMove ? 'Lượt của bạn — hết nước đi, hãy bỏ lượt' : 'Lượt của bạn — đặt quân vào ô có chấm'; tone = 'mine'; }
    else text = 'Đang chờ ' + ghName(state.currentPlayer) + '…';
    ghTop(seats, text, tone);
    var pass = document.getElementById('rvPassBtn');
    if (pass) pass.hidden = !noMove;
  }

  function resize() {
    if (!canvas) return;
    var fit = window.boardFit(cont);
    W = Math.round(Math.max(240, Math.min(fit.w, fit.h - 10, 640)));
    pad = Math.round(W * 0.04); cs = (W - pad * 2) / N;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = W * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = W + 'px';
    draw();
  }

  window.gameRenderers.set('reversi', {
    init: function (container) {
      cont = container;
      container.innerHTML =
        '<div class="rv-wrap"><canvas id="rvCanvas" class="gh-board rv-board" role="img" aria-label="Bàn cờ lật"></canvas>' +
        '<button type="button" id="rvPassBtn" class="btn btn-primary btn-sm" hidden>Bỏ lượt</button></div>';
      canvas = document.getElementById('rvCanvas');
      ctx = canvas.getContext('2d');
      prevBoard = null; flips = null; placed = null; prevPass = null;
      document.getElementById('rvPassBtn').addEventListener('click', function () {
        if (state && state.winner == null && state.currentPlayer === seat && !(state.legalMoves || []).length) window.makeGameMove({ pass: true });
      });
      canvas.addEventListener('click', function (e) {
        if (!state || state.winner != null || state.currentPlayer !== seat) return;
        var rect = canvas.getBoundingClientRect();
        var c = Math.floor(((e.clientX - rect.left) * (W / rect.width) - pad) / cs);
        var r = Math.floor(((e.clientY - rect.top) * (W / rect.height) - pad) / cs);
        var ok = (state.legalMoves || []).some(function (m) { return m.row === r && m.col === c; });
        if (ok) window.makeGameMove({ row: r, col: c });
      });
      if (window._reversiResize) window.removeEventListener('resize', window._reversiResize);
      window._reversiResize = resize; window.addEventListener('resize', resize);
      resize();
    },
    render: function (st, container, playerIndex) {
      if (!st || !st.board) return;
      state = st; seat = playerIndex;
      var size = st.boardSize || st.board.length || 8;
      if (size !== N) { N = size; prevBoard = null; flips = null; resize(); }
      if (prevBoard && !reduced()) {
        var map = {}, i = 0, pl = null;
        for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
          var a = prevBoard[r][c], b = st.board[r][c];
          if (a === null && b !== null) pl = { r: r, c: c };
          else if (a !== null && b !== null && a !== b) map[r + ',' + c] = { from: a };
        }
        if (pl) {
          // flips ripple outward from the placed disc
          var keys = Object.keys(map).sort(function (k1, k2) {
            var p1 = k1.split(','), p2 = k2.split(',');
            return Math.max(Math.abs(p1[0] - pl.r), Math.abs(p1[1] - pl.c)) - Math.max(Math.abs(p2[0] - pl.r), Math.abs(p2[1] - pl.c));
          });
          keys.forEach(function (k) { map[k].delay = 120 + (i++) * 70; });
          placed = pl;
          flips = { map: map, start: performance.now(), end: 120 + i * 70 + 340 };
        }
      }
      // announce a pass
      var pc = st.passCount || 0;
      if (prevPass !== null && pc > prevPass && st.winner == null && window.Motion && window.Motion.announce) {
        var who = 1 - st.currentPlayer;
        window.Motion.announce((who === seat ? 'Bạn' : ghName(who)) + ' hết nước đi, bỏ lượt', { tone: 'info' });
      }
      prevPass = pc;
      prevBoard = st.board.map(function (row) { return row.slice(); });
      header();
      draw();
    }
  });
})();

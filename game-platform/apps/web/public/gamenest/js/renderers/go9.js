// Go 9x9 (Cờ vây) renderer. Server: EMPTY=0, BLACK=1 (seat 0), WHITE=2 (seat 1).
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): kaya wood, slate and shell stones, star points,
// placement animation, seat from render() instead of sessionStorage, Vietnamese status/seat chips.
// Based on the GameNest renderer (Apache-2.0); move format unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  var SIZE = 9;
  var STAR = [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]];
  var canvas, ctx, cont, W = 300, margin, cs;
  var state = null, seat = -1, hover = null, drop = null, prevLen = null, raf = null;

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
    // kaya: warm yellow wood, straight fine grain, thick slab edge bottom-right
    var edge = Math.max(4, W * 0.018);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rrect(edge * 0.6, edge * 1.4, W - edge, W - edge, 10); ctx.fill();
    ctx.fillStyle = '#b98a45'; rrect(0, edge, W - edge * 0.4, W - edge, 10); ctx.fill();
    var g = ctx.createLinearGradient(0, 0, W, W);
    g.addColorStop(0, '#f1d08c'); g.addColorStop(0.5, '#e6bd6e'); g.addColorStop(1, '#d6a85a');
    ctx.fillStyle = g; rrect(0, 0, W - edge * 0.4, W - edge, 10); ctx.fill();
    ctx.save(); rrect(0, 0, W - edge * 0.4, W - edge, 10); ctx.clip();
    for (var i = 0; i < 60; i++) {
      var x = (i / 59) * W + Math.sin(i * 2.3) * 3;
      ctx.strokeStyle = 'rgba(140,90,30,' + (i % 5 === 0 ? 0.12 : 0.05) + ')'; ctx.lineWidth = i % 7 === 0 ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + 4, W * 0.3, x - 4, W * 0.7, x + 2, W); ctx.stroke();
    }
    var sheen = ctx.createLinearGradient(0, 0, W, W);
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)'); sheen.addColorStop(0.4, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(60,30,0,0.08)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, W);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,240,200,0.5)'; ctx.lineWidth = 1; rrect(1, 1, W - edge * 0.4 - 2, W - edge - 2, 9); ctx.stroke();

    // ink grid
    ctx.strokeStyle = 'rgba(40,24,8,0.85)';
    for (var k = 0; k < SIZE; k++) {
      ctx.lineWidth = (k === 0 || k === SIZE - 1) ? 2 : 1.1;
      ctx.beginPath(); ctx.moveTo(margin, margin + k * cs); ctx.lineTo(margin + (SIZE - 1) * cs, margin + k * cs); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(margin + k * cs, margin); ctx.lineTo(margin + k * cs, margin + (SIZE - 1) * cs); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,24,8,0.9)';
    STAR.forEach(function (s) { ctx.beginPath(); ctx.arc(margin + s[1] * cs, margin + s[0] * cs, Math.max(2.5, cs * 0.09), 0, Math.PI * 2); ctx.fill(); });
  }

  // Slate (black) and shell (white) stones: lens-shaped, lamp top-left
  function drawStone(x, y, v, alpha, scale) {
    var rad = cs * 0.47 * (scale || 1);
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(x + rad * 0.08, y + rad * 0.14, rad, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.arc(x + rad * 0.18, y + rad * 0.3, rad * 1.02, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.05, x, y, rad);
    if (v === 1) { g.addColorStop(0, '#6b6f75'); g.addColorStop(0.35, '#2c2f33'); g.addColorStop(1, '#0c0d0f'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f3efe6'); g.addColorStop(1, '#cfc8ba'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    if (v === 2) {
      // shell: faint growth stripes
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(170,160,140,0.18)'; ctx.lineWidth = 1;
      for (var i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(x - rad, y + i * rad * 0.28 - rad * 0.2); ctx.lineTo(x + rad, y + i * rad * 0.28 + rad * 0.2); ctx.stroke(); }
      ctx.restore();
    }
    ctx.fillStyle = v === 1 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.ellipse(x - rad * 0.32, y - rad * 0.38, rad * 0.28, rad * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw(now) {
    if (!ctx || !state || !state.board) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, W);
    drawBoard();
    var dead = {};
    if (state.phase === 'scoring' && state.deadMarks) state.deadMarks.forEach(function (d) { dead[d.row + ',' + d.col] = true; });
    var mh = state.moveHistory || [], last = null;
    for (var i = mh.length - 1; i >= 0; i--) { if (mh[i].row != null) { last = mh[i]; break; } if (mh[i].pass) break; }
    var dp = drop ? Math.min(1, (now - drop.start) / 200) : 1;
    if (drop && dp >= 1) drop = null;

    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var v = state.board[r][c];
        if (!v) continue;
        var x = margin + c * cs, y = margin + r * cs;
        var isDrop = drop && drop.r === r && drop.c === c;
        drawStone(x, y, v, isDrop ? 0.4 + 0.6 * dp : 1, isDrop ? 1.15 - 0.15 * dp : 1);
        if (dead[r + ',' + c]) {
          ctx.fillStyle = 'rgba(230,189,110,0.55)'; ctx.beginPath(); ctx.arc(x, y, cs * 0.47, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#d8352a'; ctx.lineWidth = 2.4; var xr = cs * 0.2;
          ctx.beginPath(); ctx.moveTo(x - xr, y - xr); ctx.lineTo(x + xr, y + xr); ctx.moveTo(x + xr, y - xr); ctx.lineTo(x - xr, y + xr); ctx.stroke();
        }
        if (last && last.row === r && last.col === c) {
          ctx.strokeStyle = v === 1 ? '#f2c14e' : '#b8860b'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, cs * 0.2, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
    if (state.koPoint) {
      var kx = margin + state.koPoint.col * cs, ky = margin + state.koPoint.row * cs, ks = cs * 0.16;
      ctx.strokeStyle = '#d8352a'; ctx.lineWidth = 2; ctx.strokeRect(kx - ks, ky - ks, ks * 2, ks * 2);
    }
    // hover ghost (desktop) where I can play
    if (hover && myTurn() && state.board[hover.r][hover.c] === 0) drawStone(margin + hover.c * cs, margin + hover.r * cs, seat === 0 ? 1 : 2, 0.4);
    if (drop && !raf) raf = requestAnimationFrame(function (t) { raf = null; draw(t); });
  }

  function myTurn() { return state && state.winner == null && state.phase !== 'scoring' && state.currentPlayer === seat; }

  function header() {
    var caps = state.captures || [0, 0];
    var seats = [0, 1].map(function (i) {
      return {
        name: ghName(i), color: i === 0 ? '#1f2124' : '#f3efe6', ink: i === 0 ? '#fffaf0' : '#1b1b1b', glyph: i === 0 ? 'Đ' : 'T',
        extra: 'bắt ' + (caps[i] || 0), me: i === seat, turn: state.winner == null && state.phase !== 'scoring' && state.currentPlayer === i
      };
    });
    if (seat === 0) seats.reverse();
    var text, tone = '';
    if (state.winner != null) {
      var fs = state.finalScores ? ' (Đen ' + state.finalScores.black.toFixed(1) + ' · Trắng ' + state.finalScores.white.toFixed(1) + ', Đen đã trừ 7,5 komi)' : '';
      if (state.winner === -1) text = 'Ván cờ hòa' + fs;
      else if (state.winner === seat) { text = 'Bạn thắng!' + fs; tone = 'win'; }
      else { text = ghName(state.winner) + ' thắng' + fs; tone = seat >= 0 ? 'loss' : ''; }
    } else if (state.phase === 'scoring') {
      var acc = state.accepted || [false, false];
      text = 'Tính điểm — chạm quân chết để đánh dấu' + (seat >= 0 ? (acc[seat] ? ' · bạn đã đồng ý' : ' · bạn chưa đồng ý') : '');
      tone = seat >= 0 && !acc[seat] ? 'mine' : '';
    } else if (state.currentPlayer === seat) { text = 'Lượt của bạn — đặt một quân'; tone = 'mine'; }
    else text = 'Đang chờ ' + ghName(state.currentPlayer) + '…';
    ghTop(seats, text, tone);

    var scoring = state.phase === 'scoring' && state.winner == null;
    var pass = document.getElementById('goPassBtn'), accept = document.getElementById('goAcceptBtn'), resume = document.getElementById('goResumeBtn');
    if (pass) pass.hidden = !myTurn();
    if (accept) { accept.hidden = !scoring || seat < 0; accept.disabled = !!(state.accepted && state.accepted[seat]); }
    if (resume) resume.hidden = !scoring || seat < 0;
  }

  function resize() {
    if (!canvas) return;
    var fit = window.boardFit(cont);
    W = Math.round(Math.max(240, Math.min(fit.w, fit.h - 60, 640)));
    margin = W * 0.075; cs = (W - margin * 2 - W * 0.012) / (SIZE - 1);
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = W * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = W + 'px';
    draw();
  }

  function cellAt(e) {
    var rect = canvas.getBoundingClientRect();
    var c = Math.round(((e.clientX - rect.left) * (W / rect.width) - margin) / cs);
    var r = Math.round(((e.clientY - rect.top) * (W / rect.height) - margin) / cs);
    return (r < 0 || r >= SIZE || c < 0 || c >= SIZE) ? null : { r: r, c: c };
  }

  window.gameRenderers.set('go9', {
    init: function (container) {
      cont = container;
      container.innerHTML =
        '<div class="go-wrap">' +
        '<canvas id="goCanvas" class="gh-board go-board" role="img" aria-label="Bàn cờ vây 9×9"></canvas>' +
        '<div class="go-actions">' +
        '<button type="button" id="goPassBtn" class="btn btn-outline btn-sm" hidden>Bỏ lượt</button>' +
        '<button type="button" id="goAcceptBtn" class="btn btn-primary btn-sm" hidden>Đồng ý kết quả</button>' +
        '<button type="button" id="goResumeBtn" class="btn btn-outline btn-sm" hidden>Chơi tiếp</button>' +
        '</div></div>';
      canvas = document.getElementById('goCanvas');
      ctx = canvas.getContext('2d');
      drop = null; prevLen = null; hover = null;
      document.getElementById('goPassBtn').addEventListener('click', function () { if (myTurn()) window.makeGameMove({ pass: true }); });
      document.getElementById('goAcceptBtn').addEventListener('click', function () { window.makeGameMove({ type: 'accept' }); });
      document.getElementById('goResumeBtn').addEventListener('click', function () { window.makeGameMove({ type: 'resume' }); });
      canvas.addEventListener('click', function (e) {
        var cell = cellAt(e);
        if (!cell || !state || state.winner != null || seat < 0) return;
        if (state.phase === 'scoring') { if (state.board[cell.r][cell.c] !== 0) window.makeGameMove({ type: 'mark', row: cell.r, col: cell.c }); return; }
        if (!myTurn() || state.board[cell.r][cell.c] !== 0) return;
        window.makeGameMove({ row: cell.r, col: cell.c });
      });
      canvas.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var cell = cellAt(e);
        if (JSON.stringify(cell) !== JSON.stringify(hover)) { hover = cell; draw(); }
      });
      canvas.addEventListener('pointerleave', function () { if (hover) { hover = null; draw(); } });
      if (window._go9Resize) window.removeEventListener('resize', window._go9Resize);
      window._go9Resize = resize; window.addEventListener('resize', resize);
      resize();
    },
    render: function (st, container, playerIndex) {
      if (!st || !st.board) return;
      state = st; seat = playerIndex;
      var mh = st.moveHistory || [];
      if (prevLen !== null && mh.length === prevLen + 1) {
        var m = mh[mh.length - 1];
        if (m.row != null && !reduced()) drop = { r: m.row, c: m.col, start: performance.now() };
      }
      prevLen = mh.length;
      header();
      draw();
    }
  });
})();

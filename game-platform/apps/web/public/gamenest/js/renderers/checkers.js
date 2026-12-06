// Checkers (Cờ đam) renderer. Side 0 = red (starts at the bottom rows), side 1 = black.
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): wooden board, chunky glossy discs, crowned kings,
// your side always at the bottom, legal targets, last move, slide + capture fade, seat from render()
// instead of sessionStorage, Vietnamese status/seat chips. Based on the GameNest renderer (Apache-2.0); move format unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();
  var N = 8;
  var canvas, ctx, cont, W = 320, cs = 40, pad = 12;
  var state = null, seat = -1, flip = false;
  var sel = null, lift = null, slide = null, prevLen = null, prevBoard = null, raf = null;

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
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  // centre of logical cell on screen (own side at the bottom)
  function cx(c) { return pad + ((flip ? N - 1 - c : c) + 0.5) * cs; }
  function cy(r) { return pad + ((flip ? N - 1 - r : r) + 0.5) * cs; }

  function drawBoard() {
    var fr = ctx.createLinearGradient(0, 0, W, W);
    fr.addColorStop(0, '#8a5a33'); fr.addColorStop(0.5, '#6b4426'); fr.addColorStop(1, '#3e2614');
    ctx.fillStyle = fr; rrect(0, 0, W, W, 14); ctx.fill();
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
      var dark = (r + c) % 2 === 1;
      var x = pad + c * cs, y = pad + r * cs;
      var g = ctx.createLinearGradient(x, y, x + cs, y + cs);
      if (dark) { g.addColorStop(0, '#7b4e2b'); g.addColorStop(1, '#5e3a1f'); }
      else { g.addColorStop(0, '#f0d49f'); g.addColorStop(1, '#e2bd80'); }
      ctx.fillStyle = g; ctx.fillRect(x, y, cs, cs);
    }
    var sheen = ctx.createLinearGradient(0, 0, W, W);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)'); sheen.addColorStop(0.45, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.1)');
    ctx.fillStyle = sheen; ctx.fillRect(pad, pad, cs * N, cs * N);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(pad - 1, pad - 1, cs * N + 2, cs * N + 2);
    ctx.strokeStyle = 'rgba(255,230,180,0.3)'; ctx.lineWidth = 1; rrect(1.5, 1.5, W - 3, W - 3, 13); ctx.stroke();
  }

  // Chunky glossy disc: thick side, ridged rim, glossy top; king gets a gold crown
  function drawDisc(x, y, p, scale, up, alpha) {
    var rad = cs * 0.38 * (scale || 1), h = cs * 0.09;
    var red = p.side === 0;
    up = up || 0;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.3 + up * 0.01) + ')';
    ctx.beginPath(); ctx.ellipse(x + 2 + up * 0.4, y + h + 3 + up * 0.6, rad, rad * 0.92, 0, 0, Math.PI * 2); ctx.fill();
    y -= up;
    var layers = p.type === 'k' ? 2 : 1;
    for (var L = layers - 1; L >= 0; L--) {
      var yy = y - L * h * 1.1;
      ctx.fillStyle = red ? '#8e1d16' : '#0a0a0a';
      ctx.beginPath(); ctx.arc(x, yy + h, rad, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x - rad, yy, rad * 2, h);
      var g = ctx.createRadialGradient(x - rad * 0.35, yy - rad * 0.4, rad * 0.1, x, yy, rad);
      if (red) { g.addColorStop(0, '#ff7a66'); g.addColorStop(0.55, '#d8352a'); g.addColorStop(1, '#a32219'); }
      else { g.addColorStop(0, '#6a6d72'); g.addColorStop(0.55, '#2a2c30'); g.addColorStop(1, '#111214'); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, yy, rad, 0, Math.PI * 2); ctx.fill();
      // ridged rim
      ctx.strokeStyle = red ? 'rgba(255,200,190,0.35)' : 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, yy, rad * 0.78, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.arc(x + 0.7, yy + 0.7, rad * 0.62, 0, Math.PI * 2); ctx.stroke();
    }
    var top = y - (layers - 1) * h * 1.1;
    ctx.fillStyle = 'rgba(255,255,255,' + (red ? 0.35 : 0.22) + ')';
    ctx.beginPath(); ctx.ellipse(x - rad * 0.3, top - rad * 0.38, rad * 0.32, rad * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
    if (p.type === 'k') {
      ctx.font = '700 ' + Math.round(rad * 0.95) + 'px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillText('♛', x + 1, top + 2);
      ctx.fillStyle = '#f2c14e'; ctx.fillText('♛', x, top + 1);
    }
    ctx.restore();
  }

  function marks(r, c, color, w) {
    var x = cx(c) - cs / 2, y = cy(r) - cs / 2;
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.strokeRect(x + w / 2 + 1, y + w / 2 + 1, cs - w - 2, cs - w - 2);
  }

  function draw(now) {
    if (!ctx || !state || !state.board) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, W);
    drawBoard();
    var busy = false;
    var mh = state.moveHistory || [], last = mh[mh.length - 1];
    if (last && last.from) { marks(last.from.row, last.from.col, 'rgba(242,193,78,0.45)', 2); marks(last.to.row, last.to.col, '#f2c14e', 3); }

    var sp = slide ? Math.min(1, (now - slide.start) / 240) : 1;
    if (slide && sp >= 1) slide = null;
    if (slide) busy = true;
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
      var p = state.board[r][c];
      if (!p) continue;
      if (slide && r === slide.m.to.row && c === slide.m.to.col) continue;
      if (sel && sel.r === r && sel.c === c) continue;
      drawDisc(cx(c), cy(r), p, 1, 0);
    }
    if (slide) {
      var e = ease(sp);
      slide.caps.forEach(function (k) { drawDisc(cx(k.col), cy(k.row), k.p, 1 - 0.4 * e, 0, 1 - e); });
      var x = cx(slide.m.from.col) + (cx(slide.m.to.col) - cx(slide.m.from.col)) * e;
      var y = cy(slide.m.from.row) + (cy(slide.m.to.row) - cy(slide.m.from.row)) * e;
      drawDisc(x, y, slide.piece, 1 + 0.06 * Math.sin(sp * Math.PI), cs * 0.12 * Math.sin(sp * Math.PI));
    }
    if (sel) {
      (state.legalMoves || []).forEach(function (m) {
        if (m.from.row !== sel.r || m.from.col !== sel.c) return;
        var tx = cx(m.to.col), ty = cy(m.to.row);
        ctx.fillStyle = m.captures && m.captures.length ? 'rgba(242,193,78,0.85)' : 'rgba(255,250,240,0.55)';
        ctx.beginPath(); ctx.arc(tx, ty, cs * 0.15, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
      });
      var lp = lift ? ease(Math.min(1, (now - lift.start) / 150)) : 1;
      if (lift && lp < 1) busy = true;
      var sp2 = state.board[sel.r][sel.c];
      if (sp2) drawDisc(cx(sel.c), cy(sel.r), sp2, 1 + 0.08 * lp, cs * 0.16 * lp);
    }
    if (busy && !raf) raf = requestAnimationFrame(function (t) { raf = null; draw(t); });
  }

  function count(side) {
    var n = 0;
    state.board.forEach(function (row) { row.forEach(function (p) { if (p && p.side === side) n++; }); });
    return n;
  }

  function header() {
    var seats = [0, 1].map(function (i) {
      return { name: ghName(i), color: i === 0 ? '#d8352a' : '#222', extra: (i === 0 ? 'Đỏ · ' : 'Đen · ') + count(i), me: i === seat, turn: state.winner == null && state.currentPlayer === i };
    });
    if (seat === 0) seats.reverse();
    var text, tone = '';
    if (state.winner != null) {
      if (state.winner === -1) text = 'Ván cờ hòa';
      else if (state.winner === seat) { text = 'Bạn thắng!'; tone = 'win'; }
      else { text = ghName(state.winner) + ' thắng'; tone = seat >= 0 ? 'loss' : ''; }
    } else if (state.currentPlayer === seat) {
      text = state.mustCapture ? 'Lượt của bạn — ăn tiếp bằng quân vừa đi' : (sel ? 'Lượt của bạn — chọn ô để đi' : 'Lượt của bạn — chọn một quân');
      tone = 'mine';
    } else text = 'Đang chờ ' + ghName(state.currentPlayer) + '…';
    ghTop(seats, text, tone);
  }

  function resize() {
    if (!canvas) return;
    var fit = window.boardFit(cont);
    W = Math.round(Math.max(240, Math.min(fit.w, fit.h, 640)));
    pad = Math.round(W * 0.035); cs = (W - pad * 2) / N;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = W * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = W + 'px';
    draw();
  }

  function onClick(e) {
    if (!state || state.winner != null || state.currentPlayer !== seat) return;
    var rect = canvas.getBoundingClientRect();
    var dc = Math.floor(((e.clientX - rect.left) * (W / rect.width) - pad) / cs);
    var dr = Math.floor(((e.clientY - rect.top) * (W / rect.height) - pad) / cs);
    if (dc < 0 || dc >= N || dr < 0 || dr >= N) { sel = null; draw(); header(); return; }
    var c = flip ? N - 1 - dc : dc, r = flip ? N - 1 - dr : dr;
    var p = state.board[r][c];
    var moves = state.legalMoves || [];
    if (p && p.side === seat) {
      var canMove = moves.some(function (m) { return m.from.row === r && m.from.col === c; });
      sel = canMove && !(sel && sel.r === r && sel.c === c) ? { r: r, c: c } : null;
      lift = sel && !reduced() ? { start: performance.now() } : null;
    } else if (sel) {
      var ok = moves.some(function (m) { return m.from.row === sel.r && m.from.col === sel.c && m.to.row === r && m.to.col === c; });
      if (ok) window.makeGameMove({ from: { row: sel.r, col: sel.c }, to: { row: r, col: c } });
      sel = null;
    }
    draw(); header();
  }

  window.gameRenderers.set('checkers', {
    init: function (container) {
      cont = container;
      container.innerHTML = '';
      canvas = document.createElement('canvas');
      canvas.className = 'gh-board ck-board';
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Bàn cờ đam');
      container.appendChild(canvas);
      ctx = canvas.getContext('2d');
      sel = null; lift = null; slide = null; prevLen = null; prevBoard = null;
      canvas.addEventListener('click', onClick);
      if (window._checkersResize) window.removeEventListener('resize', window._checkersResize);
      window._checkersResize = resize; window.addEventListener('resize', resize);
      resize();
    },
    render: function (st, container, playerIndex) {
      if (!st || !st.board) return;
      state = st; seat = playerIndex; flip = seat === 1;
      var mh = st.moveHistory || [];
      if (prevLen !== null && prevBoard && mh.length === prevLen + 1 && !reduced()) {
        var m = mh[mh.length - 1];
        var piece = st.board[m.to.row][m.to.col];
        if (piece) {
          var caps = (m.captures || []).map(function (k) { return { row: k.row, col: k.col, p: prevBoard[k.row][k.col] }; }).filter(function (k) { return k.p; });
          slide = { m: m, piece: piece, caps: caps, start: performance.now() };
        }
      }
      prevLen = mh.length;
      prevBoard = st.board.map(function (row) { return row.map(function (p) { return p ? { type: p.type, side: p.side } : null; }); });
      if (sel) { var p = st.board[sel.r][sel.c]; if (!p || p.side !== seat || st.currentPlayer !== seat) sel = null; }
      // forced continuation: preselect the capturing piece
      if (!sel && st.mustCapture && st.currentPlayer === seat && st.legalMoves && st.legalMoves[0]) sel = { r: st.legalMoves[0].from.row, c: st.legalMoves[0].from.col };
      header();
      draw();
    }
  });
})();

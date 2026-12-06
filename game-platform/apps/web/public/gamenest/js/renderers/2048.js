// public/js/renderers/2048.js
// 2048 — Canvas 4x4 grid. Arrow keys + touch swipe -> window.makeGameMove({dir}).
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  var N = 4;
  var canvas, ctx, _layout = { ox: 0, oy: 0, cell: 0, size: 0 };
  var _playerIndex = 0;
  var _timerEnd = 0;
  var _timerRaf = null;
  var _inited = false;
  var _container = null;
  var SIDE_W = 230;      // side panel width on wide screens
  var LADDER = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];

  // Tile background colors by value (classic 2048 palette).
  var TILE_COLORS = {
    0: '#3a3f4b', 2: '#eee4da', 4: '#ede0c8', 8: '#f2b179',
    16: '#f59563', 32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72',
    256: '#edcc61', 512: '#edc850', 1024: '#edc53f', 2048: '#edc22e',
  };
  var TILE_TEXT = {
    0: '#3a3f4b', 2: '#776e65', 4: '#776e65', 8: '#f9f6f2',
    16: '#f9f6f2', 32: '#f9f6f2', 64: '#f9f6f2', 128: '#f9f6f2',
    256: '#f9f6f2', 512: '#f9f6f2', 1024: '#f9f6f2', 2048: '#f9f6f2',
  };

  function t(key, fallback) {
    var v = window._t ? window._t(key) : key;
    return v === key ? fallback : v;
  }

  var STYLES = ''
    + '.g2048-wrap{display:flex;flex-direction:column;align-items:center;gap:12px;width:100%;}'
    + '.g2048-bar{display:flex;gap:10px;justify-content:center;width:100%;}'
    + '.g2048-stat{background:var(--bg);border-radius:12px;padding:8px 16px;text-align:center;min-width:92px;}'
    + '@media (max-width:480px){.g2048-bar{gap:6px}.g2048-stat{flex:1 1 0;min-width:0;padding:6px 4px}.g2048-stat .value{font-size:18px}}'
    + '.g2048-stat .label{font-size:11px;color:var(--text-muted);font-weight:600;text-transform:uppercase;letter-spacing:.5px;}'
    + '.g2048-stat .value{font-size:22px;font-weight:800;line-height:1.2;}'
    + '.g2048-board-wrap{display:flex;justify-content:center;touch-action:none;}'
    + '.g2048-board-wrap canvas{display:block;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.18);touch-action:none;}'
    + '.g2048-hint{text-align:center;font-size:13px;color:var(--text-muted);}'
    // wide screens: left stats / right ranking + tips around the board
    + '.g2k{display:flex;justify-content:center;align-items:flex-start;gap:24px;width:100%;}'
    + '.g2k-main{flex:1 1 0;min-width:0;display:flex;justify-content:center;}'
    + '.g2k.wide .g2k-main{flex:0 1 auto;}'
    + '.g2k-side{display:none;width:' + SIDE_W + 'px;flex:none;flex-direction:column;gap:12px;}'
    + '.g2k.wide .g2k-side{display:flex;}'
    + '.g2k.wide .g2048-bar{display:none;}'
    + '.g2k-card{padding:12px 14px;border-radius:var(--radius-sm);background:var(--bg);font-size:13px;}'
    + '.g2k-label{display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:600;color:var(--text-muted);margin-bottom:8px;}'
    + '.g2k-label span{font-weight:400;white-space:nowrap;}'
    + '.g2k-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px 8px;}'
    + '.g2k-stats .big{grid-column:1/-1;}'
    + '.g2k-stats b{display:block;font-size:20px;font-weight:800;line-height:1.2;font-variant-numeric:tabular-nums;}'
    + '.g2k-stats .big b{font-size:34px;}'
    + '.g2k-stats em{display:block;font-style:normal;font-size:11px;color:var(--text-muted);}'
    + '.g2k-ladder{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;}'
    + '.g2k-step{height:34px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;opacity:.25;filter:grayscale(.7);transition:opacity .3s,filter .3s;}'
    + '.g2k-step.got{opacity:1;filter:none;}'
    + '.g2k-step.best{box-shadow:0 0 0 2px var(--accent);}'
    + '.g2k-row{position:relative;display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;overflow:hidden;}'
    + '.g2k-row.me{background:var(--surface);font-weight:600;}'
    + '.g2k-row b{margin-left:auto;font-variant-numeric:tabular-nums;font-size:15px;}'
    + '.g2k-row i{position:absolute;left:0;bottom:0;height:3px;background:#f39c12;opacity:.55;border-radius:2px;transition:width .4s;}'
    + '.g2k-tips ol{margin:0;padding-left:18px;display:grid;gap:6px;color:var(--text-muted);line-height:1.5;}'
    + '.g2k.sideways{gap:12px;}'
    + '.g2k.sideways .g2048-wrap{gap:4px;}'
    + '.g2k.sideways .g2048-hint{font-size:11px;line-height:1.2;}'
    + '.g2k.sideways .g2k-side{width:160px;gap:6px;overflow-y:auto;}'
    + '.g2k.sideways .g2k-card{padding:6px 8px;font-size:11px;}'
    + '.g2k.sideways .g2k-label{font-size:11px;margin-bottom:4px;}'
    + '.g2k.sideways .g2k-stats{gap:4px 6px;}'
    + '.g2k.sideways .g2k-stats b{font-size:14px;}'
    + '.g2k.sideways .g2k-stats .big b{font-size:20px;}'
    + '.g2k.sideways .g2k-step{height:22px;font-size:10px;}'
    + '.g2k.sideways .g2k-row{padding:4px 6px;}'
    + '.g2k.sideways .g2k-tips{display:none;}';

  // '#rrggbb' lightened (amt > 0) or darkened (amt < 0)
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16), out = '#';
    [16, 8, 0].forEach(function (sh) {
      var c = (n >> sh) & 255;
      c = Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
      out += (c < 16 ? '0' : '') + c.toString(16);
    });
    return out;
  }
  function tileColor(v) { return TILE_COLORS[v] || '#3c3a32'; }
  function textColor(v) { return TILE_TEXT[v] || '#f9f6f2'; }

  function formatTime(ms) {
    var totalSec = Math.floor(ms / 1000);
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateTimer(state) {
    var el = document.getElementById('g2048Timer');
    var el2 = document.getElementById('g2048TimerSide');
    if (!el) return;
    var txt = '--:--';
    if (state && state.startTime) {
      var end = (state.winner !== null && state.winner !== undefined) ? _timerEnd : Date.now();
      txt = formatTime(end - state.startTime);
    }
    el.textContent = txt;
    if (el2) el2.textContent = txt;
  }
  function startTimer(state) {
    if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
    if (!state || !state.startTime) return;
    _timerEnd = 0;
    updateTimer(state);
    _timerRaf = setInterval(function () {
      var s = window._g2048State;
      if (!s || (s.winner !== null && s.winner !== undefined)) {
        if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
        return;
      }
      updateTimer(s);
    }, 250);
  }

  function updateSides(state) {
    var left = document.getElementById('g2kLeft');
    var right = document.getElementById('g2kRight');
    if (!left || !right || !state) return;
    var max = state.maxTile || 0, i, ladder = '';
    for (i = 0; i < LADDER.length; i++) {
      var v = LADDER[i];
      ladder += '<span class="g2k-step' + (v <= max ? ' got' : '') + (v === max ? ' best' : '') +
        '" style="background:' + tileColor(v) + ';color:' + textColor(v) + '">' + v + '</span>';
    }
    left.innerHTML =
      '<div class="g2k-card g2k-stats">' +
        '<div class="big"><em>' + t('g2048_side_score', 'Điểm') + '</em><b>' + (state.score || 0) + '</b></div>' +
        '<div><em>' + t('g2048_side_max', 'Ô lớn nhất') + '</em><b>' + max + '</b></div>' +
        '<div><em>' + t('g2048_time', 'Thời gian') + '</em><b id="g2048TimerSide">--:--</b></div>' +
      '</div>' +
      '<div class="g2k-card"><div class="g2k-label">' + t('g2048_side_ladder', 'Bậc ô số') + '</div><div class="g2k-ladder">' + ladder + '</div></div>';

    var best = Math.max(1, state.highScore || 0), mine = state.score || 0;
    // Game Hub: phones get the others' scores as a compact strip above the board
    var strip = document.getElementById('g2048Race');
    if (strip) {
      var sc = state.scores || [];
      strip.innerHTML = sc.length < 2 || typeof window.getPlayerName !== 'function' ? '' : sc.map(function (v, k) { return k; })
        .sort(function (a, b) { return sc[b] - sc[a] || a - b; })
        .map(function (k) {
          var out = state.aliveAll && state.aliveAll[k] === false;
          return '<span class="g2k-chip' + (k === _playerIndex ? ' me' : '') + (out ? ' out' : '') + '"><span>' +
            escHtml(k === _playerIndex ? t('g2048_side_you', 'Bạn') : window.getPlayerName(k)) + '</span><b>' + sc[k] + '</b></span>';
        }).join('');
    }
    right.innerHTML =
      '<div class="g2k-card"><div class="g2k-label">' + t('g2048_side_race', 'Cuộc đua') + '</div>' +
        raceRows(state, mine, best) + '</div>' +
      '<div class="g2k-card g2k-tips"><div class="g2k-label">' + t('g2048_side_tips', 'Cách chơi') + '</div><ol>' +
        '<li>' + t('g2048_tip_1', 'Phím mũi tên, WASD hoặc vuốt để trượt') + '</li><li>' + t('g2048_tip_2', 'Hai ô bằng nhau gộp thành một') + '</li>' +
        '<li>' + t('g2048_tip_3', 'Ai ra ô 2048 trước thì thắng') + '</li><li>' + t('g2048_tip_4', 'Hết nước là bị loại; điểm cao nhất thắng') + '</li></ol></div>';
  }

  function escHtml(v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // One row per player (humans and bots) with their score; falls back to you + room best
  function raceRows(state, mine, best) {
    var scores = state.scores, rows = '';
    if (!scores || scores.length < 2 || typeof window.getPlayerName !== 'function') {
      return '<div class="g2k-row me"><span>' + t('g2048_side_you', 'Bạn') + '</span><b>' + mine + '</b><i style="width:' + Math.round(mine / best * 100) + '%"></i></div>' +
        '<div class="g2k-row"><span>' + t('g2048_side_top', 'Cao nhất phòng') + '</span><b>' + (state.highScore || 0) + '</b><i style="width:100%"></i></div>';
    }
    var order = scores.map(function (v, i) { return i; }).sort(function (a, b) { return scores[b] - scores[a] || a - b; });
    order.forEach(function (i) {
      var out = state.aliveAll && state.aliveAll[i] === false;
      rows += '<div class="g2k-row' + (i === _playerIndex ? ' me' : '') + '"' + (out ? ' style="opacity:.55"' : '') + '><span>' +
        escHtml(i === _playerIndex ? t('g2048_side_you', 'Bạn') : window.getPlayerName(i)) + (out ? ' 💀' : '') + '</span><b>' + scores[i] +
        '</b><i style="width:' + Math.round(scores[i] / best * 100) + '%"></i></div>';
    });
    return rows;
  }

  function computeLayout() {
    var wrap = _container && _container.querySelector('.g2k');
    var sideways = window.innerHeight < 540 && window.innerWidth > window.innerHeight;
    var fitEl = sideways && (_container && _container.closest && _container.closest('.board-wrap')) || _container;
    var fit = window.boardFit && fitEl ? window.boardFit(fitEl) : { w: window.innerWidth - 24, h: window.innerHeight - 160 };
    var sideW = sideways ? 160 : SIDE_W;
    var wide = sideways
      ? fit.w >= 140 + sideW * 2 + 24
      : (fit.w >= 380 + SIDE_W * 2 + 72 && fit.h >= 480);
    if (wrap) {
      wrap.classList.toggle('sideways', sideways);
      wrap.classList.toggle('wide', wide);
    }
    var maxBoard;
    if (sideways) {
      var hintEl = document.getElementById('g2048Hint');
      var extraH = (hintEl ? hintEl.offsetHeight : 16) + 8;
      var availW = wide ? fit.w - sideW * 2 - 24 : fit.w - 12;
      maxBoard = Math.max(120, Math.min(availW, fit.h - extraH));
    } else {
      maxBoard = wide
        ? Math.min(fit.w - SIDE_W * 2 - 72, fit.h - 50, 640)
        : Math.min(window.innerWidth - 44, 520, window.innerHeight * 0.55); // Game Hub: room for the tray rim
      maxBoard = Math.max(maxBoard, 240);
      if (!wide) maxBoard = Math.min(maxBoard, window.innerWidth - 44);
    }
    var left = document.getElementById('g2kLeft');
    var right = document.getElementById('g2kRight');
    var sideMaxH = sideways ? Math.max(120, fit.h) + 'px' : '';
    if (left) left.style.maxHeight = sideMaxH;
    if (right) right.style.maxHeight = sideMaxH;
    var size = Math.floor(maxBoard);
    _layout.size = size;
    _layout.cell = size / N;
    _layout.ox = 0;
    _layout.oy = 0;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
  }

  // ---- Animation state (flightchess-style loop) ----
  var animState = {
    running: false,
    rafId: null,
    startTime: 0,
    // Per-cell pop animations: key "r,c" -> { type:'pop'|'merge', start }
    pops: {},
    // Tiles sliding to their new cells: { moves:[{fr,fc,tr,tc,v}], start }
    slide: null,
  };
  var SLIDE_MS = 180;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function startAnimLoop() {
    if (animState.running) return;
    animState.running = true;
    animState.startTime = performance.now();
    animTick();
  }

  function stopAnimLoop() {
    animState.running = false;
    animState.pops = {};
    if (animState.rafId) { cancelAnimationFrame(animState.rafId); animState.rafId = null; }
  }

  function animTick(now) {
    if (!animState.running) return;
    now = now || performance.now();
    var POP_MS = 200;

    // Drop finished pops.
    for (var key in animState.pops) {
      if (now - animState.pops[key].start > POP_MS) delete animState.pops[key];
    }

    drawFrame();

    // Always keep looping so the board stays visible (no "disappears on scroll").
    animState.rafId = requestAnimationFrame(animTick);
  }

  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawFrame() {
    var state = window._g2048State;
    var cell = _layout.cell;
    var size = _layout.size;
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);

    // Game Hub: board is a tray (warm plastic), empty slots are recessed wells
    var bgGrad = ctx.createLinearGradient(0, 0, size, size);
    bgGrad.addColorStop(0, '#c99a5b'); bgGrad.addColorStop(1, '#a87a42');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    if (!state || !state.board) return;

    var now = performance.now();
    var POP_MS = 200;
    var g = cell * 0.06;

    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        var wx = _layout.ox + c * cell + g, wy = _layout.oy + r * cell + g, ws = cell - 2 * g;
        ctx.fillStyle = 'rgba(62,38,20,.45)';
        ctx.beginPath(); rr(wx, wy, ws, ws, cell * 0.12); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,210,.12)';
        ctx.beginPath(); rr(wx, wy + ws * 0.5, ws, ws * 0.5, cell * 0.12); ctx.fill();
      }
    }

    // While sliding, draw the old tiles gliding to their targets; the new board shows afterwards.
    var slide = animState.slide;
    if (slide && now - slide.start < SLIDE_MS) {
      var p = (now - slide.start) / SLIDE_MS;
      p = 1 - Math.pow(1 - p, 3); // ease-out
      slide.moves.forEach(function (m) {
        drawTile(_layout.ox + (m.fc + (m.tc - m.fc) * p) * cell, _layout.oy + (m.fr + (m.tr - m.fr) * p) * cell, m.v, 1);
      });
      return;
    }
    animState.slide = null;

    for (var r2 = 0; r2 < N; r2++) {
      for (var c2 = 0; c2 < N; c2++) {
        var v = state.board[r2][c2];
        if (v === 0) continue;

        // Pop/merge scale animation (a pop may be scheduled to start after the slide)
        var pop = animState.pops[r2 + ',' + c2];
        var scale = 1;
        if (pop) {
          if (now < pop.start && pop.type === 'spawn') continue;
          var t = Math.max(0, Math.min((now - pop.start) / POP_MS, 1));
          // ease-out back for a little overshoot on merge
          scale = pop.type === 'merge'
            ? 1 + 0.18 * Math.sin(t * Math.PI)
            : 0.6 + 0.4 * (1 - Math.pow(1 - t, 3));
        }
        drawTile(_layout.ox + c2 * cell, _layout.oy + r2 * cell, v, scale);
      }
    }
  }

  // Game Hub: chunky tile = dark base edge + face + top-left highlight, lit from the top-left
  function drawTile(x, y, v, scale) {
    var cell = _layout.cell;
    var g = cell * 0.06;
    var off = (cell - cell * scale) / 2;
    var tx = x + g + off, ty = y + g + off, ts = cell * scale - 2 * g, rad = cell * 0.12;
    var lip = Math.max(2, cell * 0.06);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = cell * 0.12; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = cell * 0.06;
    ctx.fillStyle = shade(tileColor(v), -0.28);
    ctx.beginPath(); rr(tx, ty, ts, ts, rad); ctx.fill();
    ctx.restore();
    ctx.fillStyle = tileColor(v);
    ctx.beginPath(); rr(tx, ty, ts, ts - lip, rad); ctx.fill();
    var hl = ctx.createLinearGradient(tx, ty, tx + ts * 0.6, ty + ts * 0.6);
    hl.addColorStop(0, 'rgba(255,255,255,.38)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.beginPath(); rr(tx, ty, ts, ts - lip, rad); ctx.fill();
    y -= lip / 2;

    // Number
    ctx.fillStyle = textColor(v);
    var fontSize = (v >= 1024 ? cell * 0.3 : v >= 128 ? cell * 0.35 : cell * 0.42) * scale;
    ctx.font = '800 ' + Math.floor(fontSize) + 'px Cambria, Georgia,"Times New Roman",serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(v), x + cell / 2, y + cell / 2 + 1);
  }

  // Cells of each line, ordered from the edge the tiles slide toward.
  function linesFor(dir) {
    var lines = [];
    for (var i = 0; i < N; i++) {
      var line = [];
      for (var j = 0; j < N; j++) {
        if (dir === 'left') line.push([i, j]);
        else if (dir === 'right') line.push([i, N - 1 - j]);
        else if (dir === 'up') line.push([j, i]);
        else line.push([N - 1 - j, i]);
      }
      lines.push(line);
    }
    return lines;
  }

  // Replay one move on the old board (same rules as games/lib/game2048.js) and record where
  // every tile went. Returns null unless it explains the new board up to one spawned tile.
  function planSlide(prev, next) {
    var dirs = ['left', 'right', 'up', 'down'];
    for (var d = 0; d < dirs.length; d++) {
      var result = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
      var moves = [], merges = [];
      linesFor(dirs[d]).forEach(function (line) {
        var tiles = line.filter(function (rc) { return prev[rc[0]][rc[1]] !== 0; });
        var k = 0;
        for (var i = 0; i < tiles.length; k++) {
          var to = line[k], a = tiles[i], v = prev[a[0]][a[1]];
          moves.push({ fr: a[0], fc: a[1], tr: to[0], tc: to[1], v: v });
          if (i + 1 < tiles.length && prev[tiles[i + 1][0]][tiles[i + 1][1]] === v) {
            var b = tiles[i + 1];
            moves.push({ fr: b[0], fc: b[1], tr: to[0], tc: to[1], v: v });
            result[to[0]][to[1]] = v * 2;
            merges.push(to);
            i += 2;
          } else {
            result[to[0]][to[1]] = v;
            i += 1;
          }
        }
      });
      var spawned = [], ok = true, moved = false;
      for (var r = 0; r < N && ok; r++) {
        for (var c = 0; c < N; c++) {
          if (result[r][c] !== prev[r][c]) moved = true;
          if (result[r][c] === next[r][c]) continue;
          if (result[r][c] === 0 && spawned.length === 0) spawned.push([r, c]);
          else { ok = false; break; }
        }
      }
      if (ok && moved) return { moves: moves, merges: merges, spawned: spawned };
    }
    return null;
  }

  // Detect merges/pops by comparing the new board against the previous snapshot.
  function triggerPopAnims(prev, next) {
    var changed = false;
    if (prev) {
      for (var r0 = 0; r0 < N; r0++) for (var c0 = 0; c0 < N; c0++) if (prev[r0][c0] !== next[r0][c0]) changed = true;
    }
    var plan = changed && !reduceMotion ? planSlide(prev, next) : null;
    if (plan) {
      var now = performance.now();
      animState.slide = { moves: plan.moves, start: now };
      plan.merges.forEach(function (rc) { animState.pops[rc[0] + ',' + rc[1]] = { type: 'merge', start: now + SLIDE_MS }; });
      plan.spawned.forEach(function (rc) { animState.pops[rc[0] + ',' + rc[1]] = { type: 'spawn', start: now + SLIDE_MS }; });
      startAnimLoop();
      return;
    }
    if (prev) {
      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          var a = prev[r][c], b = next[r][c];
          if (b === 0) continue;
          if (a !== b) {
            // Value grew here -> a merge landed on this cell; new spawn is a->b where a==0.
            animState.pops[r + ',' + c] = { type: a === 0 ? 'spawn' : 'merge', start: performance.now() };
          }
        }
      }
    }
    startAnimLoop();
  }

  // ---- Input: keyboard ----
  var KEY_MAP = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
    W: 'up', S: 'down', A: 'left', D: 'right',
  };
  function onKeyDown(e) {
    var dir = KEY_MAP[e.key];
    if (!dir) return;
    e.preventDefault();
    window.makeGameMove({ dir: dir });
  }

  // ---- Input: touch swipe ----
  var touchStart = null;
  function onTouchStart(e) {
    var tch = e.changedTouches[0];
    touchStart = { x: tch.clientX, y: tch.clientY };
  }
  function onTouchEnd(e) {
    if (!touchStart) return;
    var tch = e.changedTouches[0];
    var dx = tch.clientX - touchStart.x;
    var dy = tch.clientY - touchStart.y;
    var absX = Math.abs(dx), absY = Math.abs(dy);
    touchStart = null;
    if (Math.max(absX, absY) < 24) return; // too small -> ignore
    if (absX > absY) window.makeGameMove({ dir: dx > 0 ? 'right' : 'left' });
    else window.makeGameMove({ dir: dy > 0 ? 'down' : 'up' });
  }

  window.gameRenderers.set('2048', {
    init: function (container) {
      injectStylesOnce('g2048Styles', STYLES);
      _container = container;
      container.innerHTML = '<div class="g2k"><aside class="g2k-side" id="g2kLeft"></aside><div class="g2k-main">'
        + '<div class="g2048-wrap">'
          + '<div class="g2048-bar">'
            + '<div class="g2048-stat"><div class="label">' + t('g2048_score', 'Điểm') + '</div><div class="value" id="g2048Score">0</div></div>'
            + '<div class="g2048-stat"><div class="label">' + t('g2048_best', 'Cao nhất') + '</div><div class="value" id="g2048Best">0</div></div>'
            + '<div class="g2048-stat"><div class="label">' + t('g2048_max', 'Ô lớn nhất') + '</div><div class="value" id="g2048Max">0</div></div>'
            + '<div class="g2048-stat"><div class="label">' + t('g2048_time', 'Thời gian') + '</div><div class="value" id="g2048Timer" style="font-variant-numeric:tabular-nums;">--:--</div></div>'
          + '</div>'
          + '<div class="g2k-race" id="g2048Race"></div>'
          + '<div class="g2048-board-wrap" id="g2048BoardWrap"></div>'
          + '<div class="g2048-hint" id="g2048Hint">' + t('g2048_hint', 'Phím mũi tên / vuốt để trượt ô') + '</div>'
        + '</div></div><aside class="g2k-side" id="g2kRight"></aside></div>';

      canvas = document.createElement('canvas');
      canvas.id = 'g2048Canvas';
      document.getElementById('g2048BoardWrap').appendChild(canvas);
      ctx = canvas.getContext('2d', { preserveDrawingBuffer: true });

      _timerEnd = 0;
      if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }

      computeLayout();

      if (!_inited) {
        _inited = true;
        window.addEventListener('resize', function () { computeLayout(); drawFrame(); });
        window.addEventListener('scroll', function () { drawFrame(); }, { passive: true });
        window.addEventListener('keydown', onKeyDown);
        document.addEventListener('touchstart', onTouchStart, { passive: true });
        document.addEventListener('touchend', onTouchEnd, { passive: true });
      }
    },

    render: function (state, container, playerIndex, winner) {
      window._g2048State = state;
      _playerIndex = playerIndex;
      if (!canvas) return;

      var prev = window._g2048Prev;
      if (!ctx) ctx = canvas.getContext('2d');
      computeLayout();
      // Plan the slide first so the new board does not flash in before it; then draw at least once.
      triggerPopAnims(prev, state.board);
      drawFrame();
      window._g2048Prev = state.board.map(function (r) { return r.slice(); });

      var scoreEl = document.getElementById('g2048Score');
      var bestEl = document.getElementById('g2048Best');
      var maxEl = document.getElementById('g2048Max');
      updateSides(state);
      if (scoreEl) scoreEl.textContent = state.score;
      if (bestEl) bestEl.textContent = state.highScore;
      if (maxEl) maxEl.textContent = state.maxTile;

      // Timer
      if (state && state.startTime) {
        if (winner !== null && winner !== undefined && !_timerEnd) {
          _timerEnd = Date.now();
          if (_timerRaf) { clearInterval(_timerRaf); _timerRaf = null; }
        }
        updateTimer(state);
        if ((winner === null || winner === undefined) && !_timerRaf) {
          startTimer(state);
        }
      }

      var hintEl = document.getElementById('g2048Hint');
      if (hintEl) {
        if (winner !== null && winner !== undefined) {
          hintEl.textContent = winner === -1
            ? t('draw', 'Hòa')
            : (winner === _playerIndex ? t('you_win', 'Bạn thắng!') : t('opponent_wins', 'Đối thủ thắng'));
          hintEl.style.color = winner === _playerIndex ? '#c8a45c' : 'var(--text-muted)';
        } else if (state.alive === false) {
          hintEl.textContent = t('g2048_lock', 'Hết nước đi, chờ người khác');
          hintEl.style.color = 'var(--text-muted)';
        } else {
          hintEl.textContent = t('g2048_hint', 'Phím mũi tên / vuốt để trượt ô');
          hintEl.style.color = 'var(--text-muted)';
        }
      }

      computeLayout();
      drawFrame();
    },
  });
})();

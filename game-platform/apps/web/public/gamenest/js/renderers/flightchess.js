// Cờ cá ngựa renderer (GameNest "flight chess" rules: 52-square track, 6-square home column per colour).
// Game Hub: redrawn for Game Hub (docs/GAME-UI.md): glossy plastic board, four coloured yards, chunky numbered
// tokens that step square by square, a 3D die that tumbles, start squares and home columns marked, your yard
// always at the bottom-left, seat from render() instead of sessionStorage, Vietnamese status/seat chips.
// Geometry and move format from the GameNest renderer (Apache-2.0); server rules unchanged.
(function () {
  window.gameRenderers = window.gameRenderers || new Map();

  // base colours (slot -> colour through state.palette): red, green, blue, yellow
  var CO = ['#d8352a', '#2f9e55', '#2f7de1', '#f4c430'];
  var COH = ['#ff7b6b', '#6fd08f', '#76adf5', '#ffe07a'];
  var COD = ['#9e2018', '#1d6b39', '#1b54a3', '#b98a0c'];
  var CNAME = ['Đỏ', 'Xanh lá', 'Xanh dương', 'Vàng'];
  var SZ = 15, PP = 4, MAIN = 52, HOME = 58;
  // Track: 52 cells [x, y]; player p enters at index p*13; cell colour = index % 4
  var TK = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 6], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
    [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
    [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [6, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0]
  ];
  // Home column: 6 cells per player, outer -> centre
  var HM = [
    [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6],
    [13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7],
    [7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8],
    [1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]
  ];
  var BS = [[9, 0], [9, 9], [0, 9], [0, 0]]; // yard top-left corner [x, y] per player
  var FLY_STEP = 8, FLY_ADV = 24;            // must match the server module

  var cvs, ctx, cont, W = 320, cs = 20, turns = 0;
  var s = null, seat = -1, prevPlanes = null, anims = [], raf = null, hits = [];
  var prevRolled = null, prevResult = null, rollTimer = null;

  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function ghName(i) { var p = (window.gamePlayers || [])[i]; return p && p.name ? p.name : 'Người chơi ' + (i + 1); }
  function ghTop(seats, text, tone) {
    var si = document.getElementById('stageInfo'), st = document.getElementById('status');
    if (si) {
      si.className = 'gh-seats'; si.style.display = ''; si.textContent = '';
      seats.forEach(function (x) {
        var el = document.createElement('span');
        el.className = 'gh-seat' + (x.turn ? ' is-turn' : '') + (x.out ? ' is-out' : '');
        var sw = document.createElement('i');
        sw.className = 'gh-swatch'; sw.setAttribute('aria-hidden', 'true');
        sw.style.setProperty('--sw', x.color); if (x.ink) sw.style.setProperty('--sw-ink', x.ink);
        sw.textContent = x.glyph || '';
        var nm = document.createElement('span'); nm.className = 'gh-seat-name'; nm.textContent = x.name;
        el.appendChild(sw); el.appendChild(nm);
        if (x.me) { var me = document.createElement('span'); me.className = 'gh-seat-me'; me.textContent = '(Bạn)'; el.appendChild(me); }
        if (x.extra != null) { var ex = document.createElement('span'); ex.className = 'gh-seat-extra'; ex.textContent = x.extra; el.appendChild(ex); }
        si.appendChild(el);
      });
    }
    if (st) { st.className = 'game-status gh-status' + (tone ? ' is-' + tone : ''); st.style.display = ''; st.setAttribute('aria-live', 'polite'); st.textContent = text; }
  }

  // ---- geometry in grid units (0..15), rotated so my yard sits bottom-left ----
  function rot(x, y) { for (var i = 0; i < turns; i++) { var t = x; x = SZ - y; y = t; } return { x: x, y: y }; }
  function P(x, y) { var r = rot(x, y); return { x: r.x * cs, y: r.y * cs }; }
  function cellC(c) { return P(c[0] + 0.5, c[1] + 0.5); }
  function col(slot) { var pal = (s && s.palette && s.palette.length === 4) ? s.palette : [0, 1, 2, 3]; return pal[slot]; }
  function yardC(p) { return P(BS[p][0] + 3, BS[p][1] + 3); }
  function slotPt(p, i) { var c = yardC(p); return { x: c.x + (i % 2 ? 1 : -1) * 1.25 * cs, y: c.y + (i < 2 ? -1 : 1) * 1.25 * cs }; }
  function posPt(p, i, pos) {
    if (pos === -1) return slotPt(p, i);
    if (pos >= HOME) return yardC(p);
    if (pos >= MAIN) return cellC(HM[p * 6 + (pos - MAIN)]);
    return cellC(TK[(p * 13 + pos) % MAIN]);
  }

  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function star(x, y, r, fill) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function arrow(x, y, ang, r, fill) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.6, -r * 0.75); ctx.lineTo(-r * 0.6, r * 0.75); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  }
  // glossy plastic square
  function tile(c, k, inset) {
    var p = cellC(c), g = cs * (inset || 0.06), w = cs - g * 2;
    var grad = ctx.createLinearGradient(p.x - w / 2, p.y - w / 2, p.x + w / 2, p.y + w / 2);
    grad.addColorStop(0, COH[k]); grad.addColorStop(0.5, CO[k]); grad.addColorStop(1, COD[k]);
    ctx.fillStyle = grad; rr(p.x - w / 2, p.y - w / 2, w, w, cs * 0.18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
  }

  function drawBoard() {
    // plastic tray with raised rim
    var g = ctx.createLinearGradient(0, 0, W, W);
    g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#e9dfc9');
    ctx.fillStyle = g; rr(0, 0, W, W, cs * 0.6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; rr(cs * 0.12, cs * 0.12, W - cs * 0.24, W - cs * 0.24, cs * 0.5); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5; rr(1.5, 1.5, W - 3, W - 3, cs * 0.6); ctx.stroke();

    // yards
    for (var p = 0; p < 4; p++) {
      var k = col(p), c = yardC(p), half = 2.85 * cs;
      var yg = ctx.createLinearGradient(c.x - half, c.y - half, c.x + half, c.y + half);
      yg.addColorStop(0, COH[k]); yg.addColorStop(0.45, CO[k]); yg.addColorStop(1, COD[k]);
      ctx.fillStyle = yg; rr(c.x - half, c.y - half, half * 2, half * 2, cs * 0.7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(c.x - half + 3, c.y - half + 3, half * 2 - 6, half * 0.9, cs * 0.6); ctx.fill();
      ctx.fillStyle = '#fffaf0'; rr(c.x - 2.1 * cs, c.y - 2.1 * cs, 4.2 * cs, 4.2 * cs, cs * 0.55); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1; ctx.stroke();
      for (var i = 0; i < 4; i++) {
        var sp = slotPt(p, i);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.arc(sp.x, sp.y, cs * 0.62, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = CO[k]; ctx.lineWidth = Math.max(2, cs * 0.1); ctx.beginPath(); ctx.arc(sp.x, sp.y, cs * 0.62, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // track (rainbow: landing on your own colour jumps ahead)
    TK.forEach(function (c, i) { tile(c, col(i % 4)); });
    // start squares: star
    for (var q = 0; q < 4; q++) {
      var lc = cellC(TK[q * 13]);
      star(lc.x, lc.y, cs * 0.36, 'rgba(255,255,255,0.95)');
    }
    // shortcut lines (fly across)
    for (var f = 0; f < 4; f++) {
      var a = cellC(TK[(f * 13 + FLY_STEP) % MAIN]), b = cellC(TK[(f * 13 + FLY_STEP + FLY_ADV) % MAIN]);
      ctx.lineCap = 'round'; ctx.setLineDash([cs * 0.22, cs * 0.2]);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = cs * 0.16; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = CO[col(f)]; ctx.lineWidth = cs * 0.08; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]); ctx.lineCap = 'butt';
      arrow(b.x, b.y, Math.atan2(b.y - a.y, b.x - a.x), cs * 0.3, CO[col(f)]);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a.x, a.y, cs * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = CO[col(f)]; ctx.lineWidth = cs * 0.07; ctx.stroke();
    }

    // centre: four triangles, each facing the home column that ends there
    var cc = P(7.5, 7.5), R = cs * 1.5;
    for (var h = 0; h < 4; h++) {
      var end = cellC(HM[h * 6 + 5]);
      var ang = Math.atan2(end.y - cc.y, end.x - cc.x);
      ctx.beginPath(); ctx.moveTo(cc.x, cc.y);
      ctx.lineTo(cc.x + Math.cos(ang - Math.PI / 4) * R * 1.414, cc.y + Math.sin(ang - Math.PI / 4) * R * 1.414);
      ctx.lineTo(cc.x + Math.cos(ang + Math.PI / 4) * R * 1.414, cc.y + Math.sin(ang + Math.PI / 4) * R * 1.414);
      ctx.closePath(); ctx.fillStyle = CO[col(h)]; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // home columns on top: lighter inset tiles with an arrow on the entry square
    for (var hp = 0; hp < 4; hp++) {
      for (var j = 0; j < 6; j++) tile(HM[hp * 6 + j], col(hp), 0.12);
      var e0 = cellC(HM[hp * 6]), e1 = cellC(HM[hp * 6 + 1]);
      arrow(e0.x, e0.y, Math.atan2(e1.y - e0.y, e1.x - e0.x), cs * 0.28, 'rgba(255,255,255,0.95)');
    }
    ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(cc.x, cc.y, cs * 0.42, 0, Math.PI * 2); ctx.fill();
    star(cc.x, cc.y, cs * 0.3, '#f2c14e');
    // gloss over the whole tray, lamp top-left
    var sh = ctx.createLinearGradient(0, 0, W, W);
    sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.4, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = sh; rr(0, 0, W, W, cs * 0.6); ctx.fill();
  }

  // chunky domed token with its number (colour is not the only signal)
  function token(x, y, p, idx, up, scale) {
    var k = col(p), r = cs * 0.4 * (scale || 1);
    up = up || 0;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.32 - Math.min(0.15, up * 0.01)) + ')';
    ctx.beginPath(); ctx.ellipse(x + 2 + up * 0.3, y + r * 0.35 + 2 + up * 0.5, r * 1.02, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
    y -= up;
    ctx.fillStyle = COD[k]; ctx.beginPath(); ctx.ellipse(x, y + r * 0.25, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.08, x, y, r);
    g.addColorStop(0, COH[k]); g.addColorStop(0.55, CO[k]); g.addColorStop(1, COD[k]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = k === 3 ? '#1b1b1b' : '#fffaf0';
    ctx.font = '800 ' + Math.round(r * 0.8) + 'px system-ui,-apple-system,"Segoe UI",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(idx + 1), x, y + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.5, r * 0.28, r * 0.13, -0.5, 0, Math.PI * 2); ctx.fill();
  }

  function movable(p, pos) {
    return s && p === seat && s.winner == null && s.currentPlayer === seat && s.hasRolled && pos !== HOME && (s.dice === 6 || pos !== -1);
  }

  function animPt(a, now) {
    var el = now - a.start;
    if (el < 0) return { x: a.pts[0].x, y: a.pts[0].y, up: 0 };
    var n = a.pts.length - 1, t = Math.min(n, el / a.seg), i = Math.min(n - 1, Math.floor(t)), f = t - i;
    if (n <= 0) return { x: a.pts[0].x, y: a.pts[0].y, up: 0 };
    if (t >= n) return { x: a.pts[n].x, y: a.pts[n].y, up: 0 };
    var A = a.pts[i], B = a.pts[i + 1], e = 1 - Math.pow(1 - f, 2);
    return { x: A.x + (B.x - A.x) * e, y: A.y + (B.y - A.y) * e, up: Math.sin(f * Math.PI) * cs * 0.35 };
  }

  function draw(now) {
    if (!ctx || !s) return;
    now = now || performance.now();
    var dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, W);
    drawBoard();
    anims = anims.filter(function (a) { return now - a.start < a.seg * (a.pts.length - 1) + 30; });
    var moving = {};
    anims.forEach(function (a) { moving[a.p + ',' + a.i] = a; });
    hits = [];
    // stack tokens sharing a spot
    var spots = {};
    for (var p = 0; p < (s._playerCount || 0); p++) {
      var pd = s.players[p]; if (!pd) continue;
      for (var i = 0; i < PP; i++) {
        if (moving[p + ',' + i]) continue;
        var pt = posPt(p, i, pd.planes[i]), key = Math.round(pt.x) + ',' + Math.round(pt.y);
        (spots[key] = spots[key] || []).push({ p: p, i: i, pos: pd.planes[i], x: pt.x, y: pt.y });
      }
    }
    Object.keys(spots).forEach(function (key) {
      var st = spots[key];
      st.forEach(function (t, n) {
        var off = st.length > 1 ? (n - (st.length - 1) / 2) * cs * 0.22 : 0;
        var x = t.x + off, y = t.y + off * 0.6;
        var can = movable(t.p, t.pos);
        if (can) {
          ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = Math.max(2.5, cs * 0.12); ctx.setLineDash([cs * 0.18, cs * 0.1]);
          ctx.beginPath(); ctx.arc(x, y, cs * 0.6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
          hits.push({ x: x, y: y, r: Math.max(cs * 0.7, 22), i: t.i });
        }
        token(x, y, t.p, t.i, can ? cs * 0.1 : 0);
      });
    });
    // finished count badge on each yard
    for (var fp = 0; fp < (s._playerCount || 0); fp++) {
      var fpd = s.players[fp]; if (!fpd) continue;
      var fin = fpd.planes.filter(function (x) { return x >= HOME; }).length;
      if (!fin) continue;
      var yc = yardC(fp), txt = 'Về đích ' + fin + '/4';
      ctx.font = '700 ' + Math.round(cs * 0.5) + 'px system-ui,sans-serif';
      var tw = ctx.measureText(txt).width + cs * 0.6;
      ctx.fillStyle = 'rgba(27,27,27,0.78)'; rr(yc.x - tw / 2, yc.y + cs * 1.95, tw, cs * 0.75, cs * 0.37); ctx.fill();
      ctx.fillStyle = '#fffaf0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, yc.x, yc.y + cs * 2.33);
    }
    anims.forEach(function (a) { var q = animPt(a, now); token(q.x, q.y, a.p, a.i, q.up, 1 + q.up / (cs * 4)); });
    if (anims.length && !raf) raf = requestAnimationFrame(function (t) { raf = null; draw(t); });
  }

  // squares a token visits, as grid points, for the step-by-step slide
  function pathFor(p, i, from, to, dice) {
    var pts = [posPt(p, i, from)], k;
    if (from === -1) { pts.push(posPt(p, i, to)); return pts; }
    var land = from + (dice || 0);
    if (dice && to > from - 6) {
      if (from >= MAIN || land >= MAIN) {
        for (k = from + 1; k <= Math.min(land, HOME); k++) pts.push(posPt(p, i, k));
        for (k = HOME - 1; land > HOME && k >= to; k--) pts.push(posPt(p, i, k)); // bounce back off the end
      } else {
        for (k = from + 1; k <= land; k++) pts.push(posPt(p, i, k)); // then the jump / fly shortcut, if any
      }
    } else if (to > from) {
      for (k = from + 1; k < to; k++) pts.push(posPt(p, i, k));
    }
    var end = posPt(p, i, to), last = pts[pts.length - 1];
    if (last.x !== end.x || last.y !== end.y) pts.push(end);
    return pts;
  }

  function detectMoves() {
    if (!prevPlanes || reduced()) return;
    var now = performance.now(), moverEnd = now, caught = [];
    for (var p = 0; p < (s._playerCount || 0); p++) {
      if (!s.players[p] || !prevPlanes[p]) continue;
      for (var i = 0; i < PP; i++) {
        var a = prevPlanes[p][i], b = s.players[p].planes[i];
        if (a === b || a === undefined || b === undefined) continue;
        if (b === -1) { caught.push({ p: p, i: i, from: a }); continue; }
        var pts = pathFor(p, i, a, b, s.dice);
        anims.push({ p: p, i: i, pts: pts, start: now, seg: 170 });
        moverEnd = Math.max(moverEnd, now + 170 * (pts.length - 1));
      }
    }
    caught.forEach(function (c) { anims.push({ p: c.p, i: c.i, pts: [posPt(c.p, c.i, c.from), posPt(c.p, c.i, -1)], start: moverEnd, seg: 320 }); });
  }

  function realNames(txt) {
    return String(txt || '').replace(/Người chơi (\d)/g, function (m, n) { return ghName(Number(n) - 1); });
  }

  function dieUI() {
    var die = document.getElementById('fcDie'), btn = document.getElementById('fcRollBtn'), info = document.getElementById('fcInfo');
    var mine = s.winner == null && s.currentPlayer === seat;
    if (die) {
      die.setAttribute('data-v', String(s.dice || 1));
      die.setAttribute('aria-label', 'Xúc xắc: ' + (s.dice || 1));
      die.style.setProperty('--die-ring', CO[col(s.currentPlayer)] || '#f2c14e');
      // tumble when a roll happened (hasRolled flips on, or the roll passed the turn by itself)
      var res = s.lastMoveResult || '';
      var rolled = (prevRolled === false && s.hasRolled) || (prevResult !== null && res !== prevResult && /tung được|bỏ lượt|mất lượt/.test(res) && !s.hasRolled);
      if (rolled && !reduced()) {
        die.classList.remove('is-rolling'); void die.offsetWidth; die.classList.add('is-rolling');
        clearTimeout(rollTimer); rollTimer = setTimeout(function () { die.classList.remove('is-rolling'); }, 650);
      }
      prevRolled = !!s.hasRolled; prevResult = res;
    }
    if (btn) { btn.hidden = !(mine && !s.hasRolled); }
    if (info) {
      info.textContent = realNames(s.lastMoveResult);
      // server event text is Vietnamese: shortcut flight, +4 jump, capture, token home
      info.classList.toggle('is-special', /bay tắt|nhảy \+4|đá quân|về đích/.test(s.lastMoveResult || ''));
    }
  }

  function header() {
    var seats = [];
    for (var p = 0; p < (s._playerCount || 0); p++) {
      var pd = s.players[p]; if (!pd) continue;
      var fin = pd.planes.filter(function (x) { return x >= HOME; }).length;
      seats.push({ name: ghName(p), color: CO[col(p)], ink: col(p) === 3 ? '#1b1b1b' : '#fffaf0', extra: CNAME[col(p)] + ' · ' + fin + '/4', me: p === seat, out: !!pd.left, turn: s.winner == null && s.currentPlayer === p });
    }
    var mi = seats.findIndex(function (x) { return x.me; });
    if (mi >= 0) seats.push(seats.splice(mi, 1)[0]); // me last
    var text, tone = '';
    if (s.winner != null) {
      if (s.winner === -1) text = 'Ván đấu kết thúc';
      else if (s.winner === seat) { text = 'Bạn thắng! Cả 4 quân đã về đích'; tone = 'win'; }
      else { text = ghName(s.winner) + ' thắng'; tone = seat >= 0 ? 'loss' : ''; }
    } else if (s.currentPlayer === seat) {
      tone = 'mine';
      text = s.hasRolled ? 'Lượt của bạn — chạm quân đang sáng để đi ' + s.dice + ' bước' : 'Lượt của bạn — đổ xúc xắc';
    } else text = s.hasRolled ? ghName(s.currentPlayer) + ' đang đi…' : 'Đang chờ ' + ghName(s.currentPlayer) + ' đổ xúc xắc…';
    ghTop(seats, text, tone);
  }

  function resize() {
    if (!cvs) return;
    var fit = window.boardFit(cont);
    W = Math.round(Math.max(260, Math.min(fit.w, fit.h - 70, 640)));
    cs = W / SZ;
    var dpr = window.devicePixelRatio || 1;
    cvs.width = W * dpr; cvs.height = W * dpr;
    cvs.style.width = W + 'px'; cvs.style.height = W + 'px';
    draw();
  }

  window.gameRenderers.set('flightchess', {
    init: function (container) {
      cont = container;
      var pips = '';
      for (var k = 1; k <= 9; k++) pips += '<span class="fc-pip p' + k + '"></span>';
      container.innerHTML =
        '<div class="fc-wrap">' +
        '<canvas id="fcCanvas" class="gh-board fc-board" role="img" aria-label="Bàn cờ cá ngựa"></canvas>' +
        '<div class="fc-panel">' +
        '<div class="fc-die-well"><div id="fcDie" class="fc-die" data-v="1" role="img" aria-label="Xúc xắc">' + pips + '</div></div>' +
        '<button type="button" id="fcRollBtn" class="btn btn-primary fc-roll" hidden>Đổ xúc xắc</button>' +
        '<div id="fcInfo" class="fc-info" aria-live="polite"></div>' +
        '</div></div>';
      cvs = document.getElementById('fcCanvas'); ctx = cvs.getContext('2d');
      anims = []; prevPlanes = null; prevRolled = null; prevResult = null;
      document.getElementById('fcRollBtn').addEventListener('click', function () {
        if (s && s.currentPlayer === seat && !s.hasRolled && s.winner == null) window.makeGameMove({ action: 'roll' });
      });
      cvs.addEventListener('click', function (e) {
        if (!s || anims.length || !s.hasRolled || s.currentPlayer !== seat || s.winner != null) return;
        var rect = cvs.getBoundingClientRect();
        var x = (e.clientX - rect.left) * W / rect.width, y = (e.clientY - rect.top) * W / rect.height;
        var best = null, bd = Infinity;
        hits.forEach(function (h) { var d = Math.hypot(x - h.x, y - h.y); if (d < h.r && d < bd) { bd = d; best = h; } });
        if (best) window.makeGameMove({ action: 'move', planeIndex: best.i });
      });
      if (window._fcResize) window.removeEventListener('resize', window._fcResize);
      window._fcResize = resize; window.addEventListener('resize', resize);
      resize();
    },

    render: function (st, container, pi) {
      if (!st || !st.players) return;
      s = st; seat = pi;
      var myBase = seat >= 0 ? seat : 2;
      turns = (2 - myBase + 4) % 4; // CW quarter turns that bring my yard (slot index) to bottom-left
      detectMoves();
      prevPlanes = [];
      for (var p = 0; p < (st._playerCount || 0); p++) prevPlanes[p] = st.players[p] ? st.players[p].planes.slice() : [];
      header();
      dieUI();
      draw();
    }
  });
})();

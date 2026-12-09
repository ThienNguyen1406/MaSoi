// Game Hub <-> GameNest renderer bridge (runs inside play.html, an iframe of the room page).
// Replaces GameNest's room-client.js: provides the globals renderers expect and talks to the parent with postMessage.
//   parent -> iframe: { type: 'gn:state', view, seat, players: [{ index, name }] }   (seat -1 = spectator)
//                     { type: 'gn:error', message }
//   iframe -> parent: { type: 'gn:ready' }, { type: 'gn:move', data }
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var code = params.get('game') || '';
  // Game Hub code -> GameNest renderer file name. Mahjong shares one board script.
  var KEYS = {
    game2048: '2048',
    'mahjong-cantonese': 'mahjong',
    'mahjong-sichuan': 'mahjong',
  };
  var key = KEYS[code] || code;
  if (!/^[a-z0-9-]+$/.test(code) || !/^[a-z0-9-]+$/.test(key)) throw new Error('bad game');

  // ---- i18n: Vietnamese only ----
  window.__LANG = window.__LANG || {};
  window.__ACTIVE_LANG = 'vi';
  window._t = function (k) {
    var pack = window.__LANG.vi || {};
    return pack[k] !== undefined ? pack[k] : k;
  };
  window._tf = function (k) {
    var args = Array.prototype.slice.call(arguments, 1), i = 0;
    return String(window._t(k)).replace(/%s/g, function () { return args[i] !== undefined ? args[i++] : '%s'; });
  };
  window._switchLang = function () {};

  // Embedded: a renderer's scrollIntoView would also scroll the room page around the iframe on every update.
  Element.prototype.scrollIntoView = function () {};

  // ---- globals the renderers use ----
  window.gameRenderers = window.gameRenderers || new Map();
  window.gamePlayers = [];
  window._players = [];
  window.getPlayerName = function (idx) {
    var p = window.gamePlayers[idx];
    return p && p.name ? p.name : window._t('player') + ' ' + (idx + 1);
  };
  window.makeGameMove = function (data) {
    parent.postMessage({ type: 'gn:move', data: data }, location.origin);
  };
  var toastTimer;
  window.showToast = function (msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = String(msg);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2500);
  };
  // GameNest pages call these after a game ends; Game Hub handles rematch in the room page.
  window.doRestart = window.doReturnToRoom = window._sendNextRound = function () {};

  var renderer = null, last = null, prevSniff = null;
  var board = function () { return document.getElementById('boardArea'); };

  function render() {
    if (!renderer || !last || !last.view) return;
    window.gamePlayers = last.players;
    window._players = last.players;
    try {
      if (window.GNSfx && prevSniff) window.GNSfx.sniff(prevSniff, last.view, last.seat, last.players);
      renderer.render(last.view, board(), last.seat, last.view.winner);
      prevSniff = { view: last.view, seat: last.seat, players: last.players };
    } catch (e) {
      console.error('[gamenest render]', e);
    }
  }

  window.addEventListener('message', function (ev) {
    if (ev.origin !== location.origin || ev.source !== parent || !ev.data) return;
    var msg = ev.data;
    if (msg.type === 'gn:state') {
      last = msg;
      // Upstream renderers (bigtwo, liarsbar, ...) read their seat from here, as GameNest's room client set it.
      try { sessionStorage.setItem('playerIndex', String(msg.seat)); } catch (e) {}
      render();
    } else if (msg.type === 'gn:error') {
      var handled = typeof window._gameErrorHandler === 'function' && window._gameErrorHandler(msg.message) === true;
      if (!handled) window.showToast(msg.message);
    }
  });

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('script ' + src)); };
      document.body.appendChild(s);
    });
  }

  var SHARED_SCRIPTS = [
    'js/style-utils.js',
    'js/haptics.js',
    'js/sfx.js',
    'js/ui/motion.js',
    'js/ui/cards.js',
    'js/ui/segmented.js',
    'js/ui/slider-steps.js',
    'js/ui/sheet.js',
  ];

  /** Load shared UI in parallel, then the per-game renderer (play.html calls this). */
  window.__gnBoot = function () {
    var scripts = SHARED_SCRIPTS.slice();
    if (key === 'paodekuai') scripts.push('js/paodekuai-patterns.js');
    Promise.all(scripts.map(loadScript))
      .then(function () { window.__gnLoadRenderer(); })
      .catch(function (e) { console.error('[gamenest boot]', e); });
  };

  window.__gnLoadRenderer = function () {
    var cssHref = 'themes/' + key + '.css';
    var jsHref = 'js/renderers/' + key + '.js';
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = cssHref;
    document.head.appendChild(css);
    Promise.all([
      new Promise(function (resolve) { css.onload = resolve; css.onerror = resolve; }),
      loadScript(jsHref),
    ])
      .then(function () {
        renderer = window.gameRenderers.get(code) || window.gameRenderers.get(key) || null;
        if (renderer && renderer.init) renderer.init(board());
        parent.postMessage({ type: 'gn:ready' }, location.origin);
        render();
      })
      .catch(function (e) { console.error('[gamenest renderer]', e); });
  };
})();

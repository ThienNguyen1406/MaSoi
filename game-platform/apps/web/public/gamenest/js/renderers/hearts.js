// public/js/renderers/hearts.js
// Hearts (红心大战) — 4-player trick-taking card game renderer
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var SUIT_SYMBOLS = { s: '♠', h: '♥', c: '♣', d: '♦' };
  var SUIT_COLORS = { s: '#1a1a2e', h: '#c0392b', c: '#1a1a2e', d: '#c0392b' };

  // Game Hub: the look lives in themes/hearts.css; cards come from the shared CardUI face.
  var STYLES = '' +
    '@media (orientation: landscape) and (max-height: 540px){' +
    '.ht-wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:2px 12px;max-width:720px;align-items:center;}' +
    '.ht-scores{grid-column:1;grid-row:1;}.ht-status{grid-column:1;grid-row:2;}.ht-last-trick{grid-column:1;grid-row:3;}' +
    '.ht-pass-bar{grid-column:1;grid-row:4;}.ht-trick-area{grid-column:2;grid-row:1/5;}.ht-hand-wrap{grid-column:1/-1;grid-row:5;}' +
    '}';

  var container = null;
  var selectedCards = [];
  var prevState = null;
  var prevTrickKey = null, prevScores = null;
  var shownTrick = {};

  function escHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function playerName(i) {
    return escHtml(window.getPlayerName ? window.getPlayerName(i) : 'P' + (i + 1));
  }

  function injectStyles() {
    if (document.getElementById('ht-styles')) return;
    var s = document.createElement('style');
    s.id = 'ht-styles';
    s.textContent = STYLES;
    document.head.appendChild(s);
  }

  function renderCardHtml(card, extraCls) {
    var sel = extraCls.indexOf(' selected') !== -1;
    return window.CardUI.render(card, {
      selected: sel,
      className: 'ht-card' + extraCls,
      attrs: 'role="button" tabindex="0"'
    });
  }

  function renderTrickCard(trickCard, rel) {
    if (!trickCard) return '<div class="ht-trick-empty"></div>';
    // Animate only cards that were not on the table at the previous render; they fly in from the player's side
    var isNew = !shownTrick[trickCard.card.id];
    var from = ['translate(0,70px)', 'translate(-70px,0)', 'translate(0,-70px)', 'translate(70px,0)'][rel];
    return window.CardUI.render(trickCard.card, {
      className: 'ht-trick-card' + (isNew ? ' ht-new' : ''),
      attrs: isNew ? 'style="--ht-from:' + from + '"' : ''
    });
  }

  function getPassDirName(dir) {
    var map = { left: window._t('ht_pass_left'), right: window._t('ht_pass_right'), across: window._t('ht_pass_across'), none: window._t('ht_pass_none') };
    return map[dir] || dir;
  }

  function render(state, containerEl, playerIndex, winner) {
    container = containerEl;
    var s = state || {};
    // Spectators (no seat) see the table from seat 0 but are not "me"
    var myIdx = (typeof playerIndex === 'number' && playerIndex >= 0) ? playerIndex : -1;
    var baseIdx = myIdx >= 0 ? myIdx : 0;

    // Detect phase transition to reset selection
    if (prevState && prevState.phase !== s.phase) {
      selectedCards = [];
    }
    prevState = s;

    var lt = s.lastTrick;
    var trickKey = (lt && lt.length === 4) ? lt.map(function(t) { return t.card.id; }).join(',') : '';
    var curScores = s.scores || [0, 0, 0, 0];
    var isNewGame = prevScores && s.round === 1 && s.trickCount === 0 && curScores.every(function(v) { return v === 0; }) && prevScores.some(function(v) { return v > 0; });
    if (prevScores === null || isNewGame) {
      prevTrickKey = trickKey;
      prevScores = curScores.slice();
    } else {
      var plus26 = 0, shooter = -1;
      for (var si = 0; si < 4; si++) {
        var d = (curScores[si] || 0) - (prevScores[si] || 0);
        if (d === 26) plus26++;
        else if (d === 0) shooter = si;
      }
      var shotMoon = (plus26 === 3 && shooter >= 0);
      if (shotMoon && window.Motion && window.Motion.announce) {
        var moonWho = shooter === myIdx ? window._t('mp_you') : playerName(shooter);
        window.Motion.announce(window._tf('ht_ann_moon', moonWho), { icon: '🌙', tone: 'warn' });
      } else if (trickKey && trickKey !== prevTrickKey) {
        var hasQs = lt.some(function(t) { return t.card.id === 'Qs' || (t.card.suit === 's' && t.card.rank === 'Q'); });
        if (hasQs && window.Motion && window.Motion.announce) {
          var rankOrder = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
          var leadSuit = lt[0].card.suit;
          var best = lt[0];
          for (var ti = 1; ti < lt.length; ti++) {
            if (lt[ti].card.suit === leadSuit && rankOrder.indexOf(lt[ti].card.rank) > rankOrder.indexOf(best.card.rank)) {
              best = lt[ti];
            }
          }
          var qsWho = best.player === myIdx ? window._t('mp_you') : playerName(best.player);
          window.Motion.announce(window._tf('ht_ann_qs', qsWho), { icon: '♠️', tone: 'loss' });
        }
      }
      prevTrickKey = trickKey;
      prevScores = curScores.slice();
    }

    var html = '<div class="ht-wrap">';

    // --- Scores ---
    html += '<div class="ht-scores">';
    var players = [0, 1, 2, 3].map(playerName);
    for (var i = 0; i < 4; i++) {
      var isMe = i === myIdx;
      var cls = 'ht-score-card' + (isMe ? ' me' : '') + (s.phase === 'playing' && s.currentPlayer === i ? ' is-turn' : '');
      html += '<div class="' + cls + '">' +
        '<div class="pname">' + players[i] + (isMe ? '<span class="pc-you">Bạn</span>' : '') + '</div>' +
        '<div class="ptotal">' + ((s.scores || [0,0,0,0])[i]) + '</div>' +
        '<div class="pround">+' + ((s.roundScores || [0,0,0,0])[i]) + '</div>' +
        '</div>';
    }
    html += '</div>';

    // --- Status ---
    var statusText = '';
    if (s.phase === 'over') {
      statusText = window._t('ht_game_over');
    } else if (s.phase === 'passing') {
      var dir = getPassDirName(s.passDirection);
      statusText = window._tf('ht_round_pass', s.round || 1, dir);
    } else if (s.phase === 'playing') {
      var whose = s.currentPlayer === myIdx ? window._t('ht_your_turn_s') : 'Đang chờ ' + playerName(s.currentPlayer || 0) + '…';
      statusText = window._tf('ht_round_play', s.round || 1, whose, s.heartsBroken ? window._t('ht_hearts_broken') : '');
    }
    html += '<div class="ht-status' + (s.phase === 'playing' && s.currentPlayer === myIdx ? ' is-mine' : '') + '">' + statusText + '</div>';

    // --- Trick area ---
    html += '<div class="ht-trick-area pc-felt is-wine">';
    var trick = s.currentTrick || [];
    var positions = ['bottom', 'left', 'top', 'right']; // Game Hub: you at the bottom, then clockwise
    var slotMap = {};
    for (var i = 0; i < trick.length; i++) {
      var rel = ((trick[i].player - baseIdx + 4) % 4);
      slotMap[rel] = trick[i];
    }
    for (var r = 0; r < 4; r++) {
      var tc = slotMap[r] || null;
      html += '<div class="ht-trick-slot ' + positions[r] + '">' +
        renderTrickCard(tc, r) +
        '<div class="ht-trick-label">' + (r === 0 && myIdx >= 0 ? window._t('ht_you') : players[(r + baseIdx) % 4]) + '</div>' +
        '</div>';
    }
    html += '</div>';
    shownTrick = {};
    trick.forEach(function(t) { shownTrick[t.card.id] = true; });

    // --- Last trick ---
    if (s.lastTrick && s.lastTrick.length === 4) {
      var pts = 0;
      var ltNames = [];
      for (var i = 0; i < s.lastTrick.length; i++) {
        pts += (s.lastTrick[i].card.suit === 'h' ? 1 : (s.lastTrick[i].card.suit === 's' && s.lastTrick[i].card.rank === 'Q' ? 13 : 0));
        ltNames.push(SUIT_SYMBOLS[s.lastTrick[i].card.suit] + s.lastTrick[i].card.rank);
      }
      html += '<div class="ht-last-trick">' + window._tf('ht_last_trick', ltNames.join(' '), pts) + '</div>';
    } else {
      html += '<div class="ht-last-trick"></div>';
    }

    // --- Pass confirm ---
    if (s.phase === 'passing' && s.passDirection !== 'none' && !s.myPassCards) {
      html += '<div class="ht-pass-bar">';
      html += '<button class="ht-pass-btn" id="ht-pass-btn"' + (selectedCards.length !== 3 ? ' disabled' : '') + '>' + window._tf('ht_confirm_pass', selectedCards.length) + '</button>';
      html += '</div>';
    } else if (s.myPassCards) {
      html += '<div class="ht-pass-bar"><span style="color:var(--accent);font-size:13px;font-weight:600;">' + window._tf('ht_pass_sent', s.myPassCards.length) + '</span></div>';
    }

    // --- My hand ---
    html += '<div class="ht-hand-wrap">';
    html += '<div class="ht-hand-label">' + window._tf('ht_hand', (s.myHand || []).length) + '</div>';
    html += '<div class="ht-my-hand">';
    var hand = s.myHand || [];
    if (hand.length === 0) {
      html += '<div style="color:var(--text-muted);font-size:13px;">' + window._t('ht_no_cards') + '</div>';
    }
    for (var i = 0; i < hand.length; i++) {
      var card = hand[i];
      var extraCls = '';
      if (selectedCards.indexOf(card.id) !== -1) extraCls += ' selected';
      // Mark illegal cards during playing phase
      if (s.phase === 'playing' && s.currentPlayer === myIdx) {
        var isLegal = false;
        if (s.currentTrick && s.currentTrick.length > 0) {
          var leadSuit = s.currentTrick[0].card.suit;
          if (card.suit === leadSuit) isLegal = true;
          else {
            var hasLead = hand.some(function(c) { return c.suit === leadSuit; });
            if (!hasLead) isLegal = true;
            // First trick: no hearts or Q of spades while a zero-point card is held
            var pts = function(c) { return c.suit === 'h' || (c.suit === 's' && c.rank === 'Q'); };
            if (isLegal && s.trickCount === 0 && pts(card) && hand.some(function(c) { return !pts(c); })) isLegal = false;
          }
        } else {
          // Leading
          if (!s.heartsBroken && card.suit === 'h') {
            var onlyHearts = hand.every(function(c) { return c.suit === 'h'; });
            if (!onlyHearts) isLegal = false;
            else isLegal = true;
          } else {
            isLegal = true;
          }
        }
        if (s.trickCount === 0 && (!s.currentTrick || s.currentTrick.length === 0)) {
          var has2c = hand.some(function(c) { return c.id === '2c'; });
          if (has2c && card.id !== '2c') isLegal = false;
        }
        if (!isLegal && selectedCards.indexOf(card.id) === -1) extraCls += ' illegal';
      }
      html += renderCardHtml(card, extraCls);
    }
    html += '</div></div>';

    html += '</div>';
    container.innerHTML = html;

    // --- Bind events ---
    bindEvents(s, myIdx);
  }

  function bindEvents(state, myIdx) {
    if (!container) return;

    // Card clicks
    var cards = container.querySelectorAll('.ht-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.click(); }
      });
      cards[i].addEventListener('click', function(e) {
        var cardId = this.getAttribute('data-id');
        if (!cardId) return;

        if (state.phase === 'passing' && state.passDirection !== 'none' && !state.myPassCards) {
          // Pass selection
          var idx = selectedCards.indexOf(cardId);
          if (idx !== -1) {
            selectedCards.splice(idx, 1);
          } else if (selectedCards.length < 3) {
            selectedCards.push(cardId);
          }
          // Re-render hand area only
          render(state, container, myIdx, state.winner);
          return;
        }

        if (state.phase === 'playing' && state.currentPlayer === myIdx && !this.classList.contains('illegal')) {
          window.makeGameMove({ card: cardId });
        }
      });
    }

    // Pass button
    var passBtn = container.querySelector('#ht-pass-btn');
    if (passBtn) {
      passBtn.addEventListener('click', function() {
        if (selectedCards.length === 3) {
          window.makeGameMove({ cards: selectedCards.slice() });
          selectedCards = [];
        }
      });
    }
  }

  function init(containerEl) {
    container = containerEl;
    selectedCards = [];
    prevState = null;
    prevTrickKey = null;
    prevScores = null;
    injectStyles();
  }

  window.gameRenderers.set('hearts', {
    init: init,
    render: render
  });
})();

// public/js/renderers/bigtwo.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var selected = {};
  var _lastHandLen = 0;
  var _lastHandHtml = '';
  var _lastPlayKey = '';
  var TYPE_NAMES = {
    single: 'bt_single', pair: 'bt_pair', triple: 'bt_triple',
    straight: 'bt_straight', flush: 'bt_flush', full_house: 'bt_full_house',
    four_one: 'bt_four_one', straight_flush: 'bt_straight_flush'
  };

  window.gameRenderers.set('bigtwo', {
    init: function(container) {
      // Game Hub: class-based markup, styled by themes/bigtwo.css
      container.innerHTML =
        '<div id="btWrap" class="bt-wrap">' +
          '<div id="btOpponents" class="bt-opps"></div>' +
          '<div id="btPlayArea" class="bt-table pc-felt"></div>' +
          '<div id="btHint" class="bt-hint" style="display:none;"></div>' +
          '<div id="btHand" class="bt-hand"></div>' +
          '<div id="btActions" class="bt-actions"></div>' +
        '</div>';
    },

    render: function(state, container, playerIndex, winner) {
      if (!state || !state.hands) return;
      var s = state;

      this.renderOpponents(s, playerIndex);
      this.renderPlayArea(s, playerIndex);
      this.renderHand(s, playerIndex, winner);
      this.renderActions(s, playerIndex, winner);
    },

    renderOpponents: function(s, selfIdx) {
      var el = document.getElementById('btOpponents');
      if (!el) return;
      var html = '';
      var n = s.hands.length;
      // Turn order starting after you
      for (var step = 1; step < n; step++) {
        var i = ((selfIdx >= 0 ? selfIdx : 0) + step) % n;
        if (i === selfIdx) continue;
        var count = (s.hands[i] || []).length;
        var isActive = s.currentPlayer === i && s.winner == null;
        var didPass = s.passed && s.passed[i];
        var fan = '';
        for (var k = 0; k < Math.min(count, 5); k++) fan += window.CardUI.render(null, { size: 'sm', faceDown: true });

        html +=
          '<div class="bt-seat' + (isActive ? ' is-active-turn' : '') + (count === 0 ? ' is-done' : '') + '">' +
            '<div class="bt-seat-fan" aria-hidden="true">' + fan + '</div>' +
            '<div class="bt-seat-name">' + escHtml(window.getPlayerName ? window.getPlayerName(i) : (_t('bt_player_fallback') + (i + 1))) + '</div>' +
            '<div class="bt-seat-meta"><span class="bt-count">' + count + '</span> ' +
              (count === 0 ? _t('bt_finished') : _t('bt_cards_label')) +
              (didPass ? ' <span class="bt-passed">' + _t('bt_passed') + '</span>' : '') +
            '</div>' +
          '</div>';
      }
      el.innerHTML = html;
    },

    renderPlayArea: function(s, selfIdx) {
      var el = document.getElementById('btPlayArea');
      if (!el) return;

      if (s.winner != null) {
        var winnerName = window.getPlayerName ? window.getPlayerName(s.winner) : (_t('bt_player_fallback') + (s.winner + 1));
        el.innerHTML = '<div class="bt-win">🏆 ' + escHtml(winnerName) + _t('bt_wins') + '</div>' + scoreTable(s, selfIdx);
        _lastPlayKey = '';
        return;
      }

      var parts = [];
      if (s.lastPlay && s.lastPlay.cards) {
        var who = s.lastPlayPlayer === selfIdx ? _t('bt_you') :
          escHtml(window.getPlayerName ? window.getPlayerName(s.lastPlayPlayer) : (_t('bt_player_fallback') + (s.lastPlayPlayer + 1)));
        var lpType = s.lastPlay.play;
        var typeName = _t(TYPE_NAMES[lpType.type]) || lpType.type;
        var key = s.lastPlay.cards.map(function(c) { return c.id; }).join(',');
        var fresh = key !== _lastPlayKey;
        _lastPlayKey = key;
        parts.push('<div class="bt-play-label">' + who + _t('bt_played') + '<b>' + typeName + '</b></div>');
        var cardsHtml = '<div class="bt-play-cards' + (s.lastPlayPlayer === selfIdx ? ' from-me' : '') + '">';
        for (var i = 0; i < s.lastPlay.cards.length; i++) {
          cardsHtml += window.CardUI.render(s.lastPlay.cards[i], { size: 'md', fly: fresh, index: i });
        }
        parts.push(cardsHtml + '</div>');
      } else {
        _lastPlayKey = '';
        parts.push('<div class="bt-play-label">' + _t('bt_new_round') + '</div>');
      }
      el.innerHTML = parts.join('');
    },

    renderHand: function(s, selfIdx, winner) {
      var el = document.getElementById('btHand');
      if (!el) return;
      var hand = s.hands[selfIdx] || [];
      // Drop selections for cards no longer in hand (e.g. after a restart)
      var inHand = {};
      hand.forEach(function(c) { inHand[c.id] = true; });
      Object.keys(selected).forEach(function(id) { if (!inHand[id]) delete selected[id]; });
      if (hand.length === 0) { el.innerHTML = ''; _lastHandLen = 0; _lastHandHtml = ''; return; }

      var myTurn = s.currentPlayer === selfIdx && winner == null;
      var deal = hand.length > _lastHandLen + 3;
      _lastHandLen = hand.length;
      var handHtml = window.CardUI.group(hand, {
        layout: 'hand',
        deal: deal,
        cardOpts: function(c) {
          return {
            selected: !!selected[c.id],
            className: myTurn ? 'pc-selectable bt-card' : 'bt-card',
            attrs: myTurn ? 'onclick="window._btToggleCard(\'' + c.id + '\')"' : ''
          };
        }
      });
      if (handHtml !== _lastHandHtml || !el.firstChild) { el.innerHTML = handHtml; _lastHandHtml = handHtml; }
    },

    renderActions: function(s, selfIdx, winner) {
      var el = document.getElementById('btActions');
      if (!el) return;
      var myTurn = s.currentPlayer === selfIdx && winner == null;
      var html = '';

      if (myTurn) {
        html += '<span class="bt-yourturn">Lượt của bạn</span>';
        html += '<button type="button" class="bt-btn is-play" onclick="window._btPlay()">' + _t('bt_play') + '</button>';
        if (s.lastPlay && s.lastPlayPlayer !== selfIdx) {
          html += '<button type="button" class="bt-btn is-pass" onclick="window._btPass()">' + _t('bt_pass') + '</button>';
        }
      }

      el.innerHTML = html;
    }
  });

  // Round result (cards left x multiplier) and running totals, shown once someone goes out.
  function scoreTable(s, selfIdx) {
    if (!s.roundResult) return '';
    var signed = function(v) { return v > 0 ? '+' + v : String(v); };
    var html = '<table class="bt-score">' +
      '<tr><th></th><th>' + _t('bt_score_left') + '</th><th>' + _t('bt_score_round') + '</th>' +
      '<th>' + _t('bt_score_total') + (s.roundNumber > 1 ? ' (' + s.roundNumber + ')' : '') + '</th></tr>';
    for (var i = 0; i < s.roundResult.length; i++) {
      var r = s.roundResult[i];
      var name = i === selfIdx ? _t('bt_you') : (window.getPlayerName ? window.getPlayerName(i) : (_t('bt_player_fallback') + (i + 1)));
      var total = s.cumulativeScore ? s.cumulativeScore[i] : r.points;
      html += '<tr' + (i === selfIdx ? ' class="is-me"' : '') + '>' +
        '<td>' + escapeHtml(name) + '</td>' +
        '<td>' + (i === s.winner ? '—' : r.left + (r.mult > 1 ? ' ×' + r.mult : '')) + '</td>' +
        '<td><span class="bt-chip ' + (r.points >= 0 ? 'is-up' : 'is-down') + '">' + signed(r.points) + '</span></td>' +
        '<td>' + signed(total) + '</td></tr>';
    }
    return html + '</table>';
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function(ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function cardSpan(c) {
    return window.CardUI.render(c, { size: 'sm' });
  }

  // ---- Card type detection (client-side) ----
  // Mirrors detectType / canBeat in games/bigtwo.js (tests/bigtwo-renderer.test.js checks they agree).
  var RANKS = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
  var SUIT_ORDER = { s: 3, h: 2, c: 1, d: 0 };
  var SEQ_VAL = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14 };
  var FIVE_KINDS = ['straight', 'flush', 'full_house', 'four_one', 'straight_flush'];

  function _rankVal(rank) { return RANKS.indexOf(rank); }
  function _suitVal(suit) { return SUIT_ORDER[suit] || 0; }
  function _cardVal(c) { return _rankVal(c.rank) * 4 + _suitVal(c.suit); }

  function _straightTop(cards) {
    var seq = cards.map(function(c) { return { v: SEQ_VAL[c.rank], c: c }; }).sort(function(a, b) { return a.v - b.v; });
    function run(list) {
      for (var i = 1; i < list.length; i++) if (list[i].v - list[i - 1].v !== 1) return false;
      return true;
    }
    if (run(seq)) return { seq: seq[4].v, card: seq[4].c };
    if (seq[4].c.rank === 'A') {
      var low = [{ v: 1, c: seq[4].c }].concat(seq.slice(0, 4));
      if (run(low)) return { seq: 5, card: low[4].c };
    }
    return null;
  }

  function _detectType(cards) {
    if (!cards || cards.length === 0) return null;
    var n = cards.length;
    var rvals = cards.map(function(c) { return _rankVal(c.rank); }).sort(function(a, b) { return a - b; });
    var result = null;

    if (n === 1) result = { type: 'single', rank: rvals[0], suit: _suitVal(cards[0].suit) };
    else if (n === 2 && rvals[0] === rvals[1]) {
      result = { type: 'pair', rank: rvals[0], suit: Math.max(_suitVal(cards[0].suit), _suitVal(cards[1].suit)) };
    }
    else if (n === 3 && rvals[0] === rvals[2]) result = { type: 'triple', rank: rvals[0], suit: 0 };
    else if (n === 5) {
      var counts = {};
      rvals.forEach(function(r) { counts[r] = (counts[r] || 0) + 1; });
      var keys = Object.keys(counts);
      var withCount = function(k) { for (var i = 0; i < keys.length; i++) if (counts[keys[i]] === k) return +keys[i]; return -1; };
      var sameSuit = cards.every(function(c) { return c.suit === cards[0].suit; });
      var st = keys.length === 5 ? _straightTop(cards) : null;
      var five = function(type, rank, suit) { return { type: type, kind: FIVE_KINDS.indexOf(type), rank: rank, suit: suit }; };
      if (st) result = five(sameSuit ? 'straight_flush' : 'straight', st.seq, _suitVal(st.card.suit));
      else if (sameSuit) {
        var top = cards.reduce(function(a, b) { return _cardVal(b) > _cardVal(a) ? b : a; });
        result = five('flush', _rankVal(top.rank), _suitVal(top.suit));
      }
      else if (withCount(3) >= 0 && withCount(2) >= 0) result = five('full_house', withCount(3), 0);
      else if (withCount(4) >= 0) result = five('four_one', withCount(4), 0);
    }

    if (result && typeof _t === 'function') result.name = _t(TYPE_NAMES[result.type]);
    return result;
  }

  function _canBeat(newPlay, lastPlay) {
    if (!lastPlay) return true;
    if (newPlay.kind !== undefined && lastPlay.kind !== undefined) {
      if (newPlay.kind !== lastPlay.kind) return newPlay.kind > lastPlay.kind;
    } else if (newPlay.type !== lastPlay.type) {
      return false;
    }
    if (newPlay.rank !== lastPlay.rank) return newPlay.rank > lastPlay.rank;
    return (newPlay.suit || 0) > (lastPlay.suit || 0);
  }

  window._btRules = { detectType: _detectType, canBeat: _canBeat };

  function _getCardById(hand, id) {
    for (var i = 0; i < hand.length; i++) {
      if (hand[i].id === id) return hand[i];
    }
    return null;
  }

  window._btToggleCard = function(id) {
    if (selected[id]) { delete selected[id]; }
    else { selected[id] = true; }
    var cardEl = document.querySelector('#btHand [data-id="' + id + '"]');
    if (cardEl) cardEl.classList.toggle('is-selected', !!selected[id]);
    var state = window._btState;
    if (state) {
      var playerIndex = parseInt(sessionStorage.getItem('playerIndex'));
      updateHint(state, playerIndex);
    }
  };

  function updateHint(state, selfIdx) {
    var hintEl = document.getElementById('btHint');
    if (!hintEl) return;
    var hand = state.hands[selfIdx] || [];
    var selectedIds = Object.keys(selected);
    if (selectedIds.length === 0) { hintEl.style.display = 'none'; return; }

    var cards = [];
    for (var i = 0; i < selectedIds.length; i++) {
      var c = _getCardById(hand, selectedIds[i]);
      if (c) cards.push(c);
    }
    var playType = _detectType(cards);
    hintEl.style.display = '';
    if (!playType) {
      hintEl.innerHTML = '<span class="bt-bad">✗ ' + _t('bt_invalid_combo') + '</span>';
    } else {
      var lastPlay = state.lastPlay;
      var isFree = !lastPlay || lastPlay.player === selfIdx;
      var canBeat = isFree || (cards.length === lastPlay.cards.length && _canBeat(playType, lastPlay.play));
      var next = state.hands[(selfIdx + 1) % state.hands.length] || [];
      var mustBeHighest = state.oneCardRule && playType.type === 'single' && next.length === 1 &&
        hand.some(function(h) { return _cardVal(h) > _cardVal(cards[0]); });
      var html = '<b>' + playType.name + '</b>';
      if (mustBeHighest) {
        html += ' <span class="bt-bad">✗ ' + _t('bt_hint_must_highest') + '</span>';
      } else if (isFree) {
        html += ' <span class="bt-ok">✓ ' + _t('bt_hint_free') + '</span>';
      } else if (canBeat) {
        html += ' <span class="bt-ok">✓ ' + _t('bt_hint_can_beat') + '</span>';
      } else {
        html += ' <span class="bt-bad">✗ ' + _t('bt_hint_cannot_beat') + '</span>';
      }
      hintEl.innerHTML = html;
    }
  }

  window._btPlay = function() {
    var ids = Object.keys(selected);
    if (ids.length === 0) { showToast(_t('bt_toast_select_first')); return; }
    selected = {};
    var h = document.getElementById('btHint'); if (h) h.style.display = 'none';
    window.makeGameMove({ cards: ids });
  };

  window._btPass = function() {
    selected = {};
    var h = document.getElementById('btHint'); if (h) h.style.display = 'none';
    window.makeGameMove({ cards: [] });
  };

  function showToast(msg) { if (window.showToast) window.showToast(msg); }

  function escHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  // Hook render to cache state
  var origRender = window.gameRenderers.get('bigtwo').render;
  window.gameRenderers.get('bigtwo').render = function(state, container, playerIndex, winner) {
    window._btState = state;
    origRender.call(this, state, container, playerIndex, winner);
  };
})();

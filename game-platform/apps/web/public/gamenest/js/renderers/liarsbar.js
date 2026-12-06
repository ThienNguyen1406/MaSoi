// public/js/renderers/liarsbar.js
(function() {
  window.gameRenderers = window.gameRenderers || new Map();

  var selectedCards = [];
  var _lastHandLen = 0;
  var _prevFiredShots = null;

  window.gameRenderers.set('liarsbar', {
    init: function(container) {
      _prevFiredShots = null;
      // Game Hub: class-based markup for the moody bar look in themes/liarsbar.css
      container.innerHTML =
        '<div id="lbWrap" class="lb-wrap">' +
          '<div id="lbPlayers" class="lb-players"></div>' +
          '<div class="lb-table pc-felt is-wine">' +
            '<div id="lbTheme" class="lb-themecard"></div>' +
            '<div id="lbPile" class="lb-pile"></div>' +
          '</div>' +
          '<div id="lbMessage" class="lb-message" role="status" style="display:none;"></div>' +
          '<div id="lbRevolver" class="lb-revolver" style="display:none;"></div>' +
          '<div id="lbShotResults" class="lb-shots" style="display:none;"></div>' +
          '<div id="lbHand" class="lb-hand"></div>' +
          '<div id="lbActions" class="lb-actions"></div>' +
        '</div>';
    },

    render: function(state, container, playerIndex, winner) {
      if (!state) return;
      var fs = state.firedShots || [];
      var isNewLb = _prevFiredShots && (_prevFiredShots.length !== fs.length || (fs.every(function(v) { return v === 0; }) && _prevFiredShots.some(function(v) { return v > 0; })));
      if (_prevFiredShots === null || isNewLb) {
        _prevFiredShots = fs.slice();
      } else {
        for (var si = 0; si < fs.length; si++) {
          if (fs[si] > (_prevFiredShots[si] || 0)) {
            var lbWho = si === playerIndex ? _t('mp_you') : (window.getPlayerName ? window.getPlayerName(si) : (_t('lb_player_fallback') + (si + 1)));
            var isDead = state.alive && !state.alive[si];
            if (window.Motion && window.Motion.announce) {
              if (isDead) {
                window.Motion.announce(_tf('lb_ann_eliminated', lbWho), { icon: '🔫', tone: 'loss' });
              } else {
                window.Motion.announce(_tf('lb_ann_survived', lbWho), { icon: '🔫', tone: 'info' });
              }
            }
            if (isDead) {
              var lbWrap = document.getElementById('lbWrap') || container;
              if (lbWrap && lbWrap.animate && !(window.Motion && window.Motion.reduced())) {
                lbWrap.animate([
                  { transform: 'translateX(0)' },
                  { transform: 'translateX(-6px)' },
                  { transform: 'translateX(6px)' },
                  { transform: 'translateX(-6px)' },
                  { transform: 'translateX(6px)' },
                  { transform: 'translateX(0)' }
                ], { duration: 300, easing: 'ease-in-out' });
              }
            }
          }
        }
        _prevFiredShots = fs.slice();
      }
      this.renderPlayers(state, playerIndex, winner);
      this.renderTheme(state);
      this.renderPile(state, playerIndex);
      this.renderMessage(state);
      this.renderRevolver(state, playerIndex, winner);
      this.renderShotResults(state, playerIndex);
      this.renderHand(state, playerIndex, winner);
      this.renderActions(state, playerIndex, winner);
    },

    renderPlayers: function(s, selfIdx, winner) {
      var el = document.getElementById('lbPlayers');
      if (!el) return;
      var html = '';
      var alive = s.alive || [];
      var shots = s.firedShots || [];
      var n = alive.length;
      // Others first in turn order, you last (bottom-right of the row, next to your hand)
      for (var step = 1; step <= n; step++) {
        var i = ((selfIdx >= 0 ? selfIdx : n - 1) + step) % n;
        var name = window.getPlayerName ? window.getPlayerName(i) : (_t('lb_player_fallback') + (i + 1));
        var isMe = i === selfIdx;
        var isAlive = alive[i];
        var isActive = s.currentPlayer === i && winner == null && isAlive;
        var isShooting = s.currentShooter === i;
        var firedCount = shots[i] || 0;

        var statusHtml = '';
        if (!isAlive) statusHtml = '<div class="lb-p-status is-dead">' + _t('lb_died') + (isMe ? _t('lb_you_suffix') : '') + '</div>';
        else if (isShooting) statusHtml = '<div class="lb-p-status is-shooting">' + _t('lb_pulling_trigger') + '</div>';

        // Shots taken so far (not the bullet position)
        var dotsHtml = '';
        for (var j = 0; j < 6; j++) dotsHtml += '<i class="' + (j < firedCount ? 'is-fired' : '') + '"></i>';

        html +=
          '<div class="lb-player' + (isActive ? ' is-active-turn' : '') + (isShooting ? ' is-shooting' : '') + (!isAlive ? ' is-dead' : '') + (isMe ? ' is-me' : '') + '">' +
            '<div class="lb-p-name">' + escHtml(name) + (isMe ? '<span class="pc-you">Bạn</span>' : '') + '</div>' +
            '<div class="lb-mini-cyl" aria-label="' + firedCount + '/6">' + dotsHtml + '</div>' +
            '<div class="lb-p-shots">' + (isAlive ? firedCount + _t('lb_shots_count') : '') + '</div>' +
            statusHtml +
          '</div>';
      }
      el.innerHTML = html;
    },

    renderTheme: function(s) {
      var el = document.getElementById('lbTheme');
      if (!el || !s.themeRank) return;
      el.innerHTML =
        '<div class="lb-theme-label">' + _t('lb_theme_label') + '</div>' +
        '<div class="lb-theme-rank">' + escHtml(s.themeRank) + '</div>' +
        '<div class="lb-theme-sub">' + _tf('lb_claim_prompt', s.themeRank) + '</div>';
    },

    renderPile: function(s, selfIdx) {
      var el = document.getElementById('lbPile');
      if (!el) return;
      var parts = [];

      if (s.phase === 'shooting') {
        var shooterName = window.getPlayerName ? window.getPlayerName(s.currentShooter) : (_t('lb_player_fallback') + (s.currentShooter + 1));
        parts.push('<div class="lb-pile-alert">' + _tf('lb_shooter_triggering', escHtml(shooterName)) + '</div>');
      }
      // Keep the flipped cards visible while the shots play out, so everyone sees why
      if (s.revealedPile && s.revealedPile.length > 0 && (s.phase === 'shooting' || !(s.pileCards && s.pileCards.length))) {
        parts.push('<div class="lb-pile-label">' + _t('lb_revealed_cards') + '</div>');
        var cardsHtml = '<div class="lb-pile-cards">';
        for (var i = 0; i < s.revealedPile.length; i++) cardsHtml += cardSpan(s.revealedPile[i]);
        parts.push(cardsHtml + '</div>');
      } else if (s.phase === 'shooting') {
        // shooter line already shown
      } else if (s.pileCards && s.pileCards.length > 0) {
        var backs = '<div class="lb-pile-cards is-stack" aria-hidden="true">';
        for (var b = 0; b < Math.min(s.pileCards.length, 6); b++) backs += window.CardUI.render(null, { size: 'sm', faceDown: true, index: b });
        parts.push(backs + '</div>');
        parts.push('<div class="lb-pile-label">' + _tf('lb_face_down_cards', s.pileCards.length) + '</div>');
        var lastClaim = s.pileClaims && s.pileClaims[s.pileClaims.length - 1];
        if (lastClaim) {
          var claimer = window.getPlayerName ? window.getPlayerName(lastClaim.playerIndex) : (_t('lb_player_fallback') + (lastClaim.playerIndex + 1));
          parts.push('<div class="lb-claim">' + _tf('lb_claimed_as', escHtml(claimer), lastClaim.claimedRank) + '</div>');
        }
      } else {
        parts.push('<div class="lb-pile-label">' + _t('lb_new_round') + '</div>');
      }

      if (s.lastClaimant >= 0 && (!s.revealedPile || s.revealedPile.length === 0) && s.phase === 'playing' && s.lastClaimant !== selfIdx) {
        parts.push('<div class="lb-pile-alert">' + _t('lb_can_suspect') + '</div>');
      }

      el.innerHTML = parts.join('');
    },

    renderMessage: function(s) {
      var el = document.getElementById('lbMessage');
      if (!el) return;
      if (s.roundMessage) { el.style.display = ''; el.textContent = s.roundMessage; }
      else { el.style.display = 'none'; }
    },

    renderRevolver: function(s, selfIdx, winner) {
      var el = document.getElementById('lbRevolver');
      if (!el) return;
      if (s.currentShooter !== selfIdx || winner != null) {
        el.style.display = 'none';
        return;
      }
      el.style.display = '';

      var firedCount = (s.firedShots || [])[selfIdx] || 0;
      var remaining = 6 - firedCount;

      var html = '<div class="lb-rev-title">' + _t('lb_your_turn_shoot') + '</div>';
      html += '<div class="lb-rev-info">' + _tf('lb_shoot_info', firedCount + 1, remaining) + '</div>';

      // CSS revolver cylinder: six chambers round a pin, turned so the next chamber sits at the top
      html += '<div class="lb-cyl" style="--turn:' + (-firedCount * 60) + 'deg" aria-hidden="true"><div class="lb-cyl-body">';
      for (var i = 0; i < 6; i++) {
        var st = i < firedCount ? 'is-fired' : (i === firedCount ? 'is-next' : '');
        html += '<span class="lb-chamber ' + st + '" style="--a:' + (i * 60) + 'deg"></span>';
      }
      html += '<span class="lb-cyl-pin"></span></div><span class="lb-cyl-mark"></span></div>';

      html += '<div class="lb-rev-info">' + _t('lb_cylinder_hint') + '</div>';
      html += '<button type="button" class="lb-btn is-fire" id="lbFireBtn" onclick="window._lbShoot()">' + _t('lb_shoot_btn') + '</button>';

      el.innerHTML = html;
    },

    renderShotResults: function(s, selfIdx) {
      var el = document.getElementById('lbShotResults');
      if (!el || !s.lastShotResults || s.lastShotResults.length === 0) {
        if (el) el.style.display = 'none';
        return;
      }
      el.style.display = '';
      var html = '<div class="lb-shots-title">' + _t('lb_shoot_results') + '</div>';
      for (var i = 0; i < s.lastShotResults.length; i++) {
        var r = s.lastShotResults[i];
        var name = escHtml(window.getPlayerName ? window.getPlayerName(r.player) : (_t('lb_player_fallback') + (r.player + 1)));
        var isMe = r.player === selfIdx;
        if (r.dead) {
          html += '<div class="lb-shot is-dead">💥 ' + (isMe ? _tf('lb_you_died', r.firedCount) : _tf('lb_player_died', name, r.firedCount)) + '</div>';
        } else {
          html += '<div class="lb-shot is-safe">' + (isMe ? _tf('lb_you_survived', r.firedCount) : _tf('lb_player_survived', name, r.firedCount)) + '</div>';
        }
      }
      el.innerHTML = html;
    },

    renderHand: function(s, selfIdx, winner) {
      var el = document.getElementById('lbHand');
      if (!el) return;
      var hand = s.hands[selfIdx] || [];
      if (hand.length === 0) {
        el.innerHTML = '<div class="lb-note">' + _t('lb_no_cards') + '</div>';
        return;
      }

      var isAlive = (s.alive || [])[selfIdx];
      var myTurn = s.currentPlayer === selfIdx && winner == null && isAlive && s.phase === 'playing';
      var deal = hand.length > _lastHandLen + 2;
      _lastHandLen = hand.length;
      el.innerHTML = window.CardUI.group(hand, {
        layout: 'hand',
        deal: deal,
        cardOpts: function(c) {
          var cls = myTurn ? 'pc-selectable lb-card' : 'lb-card';
          if (myTurn && c.rank === s.themeRank) cls += ' lb-theme';
          return {
            size: 'lg',
            selected: selectedCards.indexOf(c.id) !== -1,
            className: cls,
            attrs: myTurn ? 'onclick="window._lbToggleCard(\'' + c.id + '\')"' : ''
          };
        }
      });
    },

    renderActions: function(s, selfIdx, winner) {
      var el = document.getElementById('lbActions');
      if (!el) return;
      var isAlive = (s.alive || [])[selfIdx];
      var myTurn = s.currentPlayer === selfIdx && winner == null && isAlive && s.phase === 'playing';
      var html = '';

      if (!isAlive && winner == null) {
        html += '<div class="lb-note is-bad">' + _t('lb_spectating') + '</div>';
      } else if (myTurn && (s.hands[selfIdx] || []).length === 0) {
        // Out of cards: calling the bluff is the only move left
        html += '<div class="lb-note">' + _t('lb_must_suspect') + '</div>';
        html += '<button type="button" class="lb-btn is-suspect" onclick="window._lbSuspect()">' + _t('lb_suspect_btn') + '</button>';
      } else if (myTurn) {
        var selCount = selectedCards.length;
        html += '<div class="lb-note is-turn">Lượt của bạn — chọn 1–3 lá rồi đánh</div>';
        html += '<button type="button" class="lb-btn is-play" onclick="window._lbPlayCards()" ' +
          (selCount === 0 ? 'disabled' : '') + '>' +
          (selCount > 0 ? _tf('lb_play_n_cards', selCount) : _t('lb_play_card')) + '</button>';
        if (s.lastClaimant >= 0 && s.lastClaimant !== selfIdx) {
          html += '<button type="button" class="lb-btn is-suspect" onclick="window._lbSuspect()">' + _t('lb_suspect_btn') + '</button>';
        }
      }

      el.innerHTML = html;
    }
  });

  function escHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function cardSpan(c) {
    return window.CardUI.render(c, { size: 'sm' });
  }

  window._lbToggleCard = function(id) {
    var idx = selectedCards.indexOf(id);
    if (idx !== -1) {
      selectedCards.splice(idx, 1);
    } else {
      if (selectedCards.length >= 3) return;
      selectedCards.push(id);
    }
    if (window._lbState) {
      var renderer = window.gameRenderers.get('liarsbar');
      var container = document.getElementById('boardArea');
      var playerIndex = parseInt(sessionStorage.getItem('playerIndex'));
      if (renderer) renderer.render(window._lbState, container, playerIndex, window._lbState.winner);
    }
  };

  window._lbPlayCards = function() {
    if (selectedCards.length === 0) { showToast(_t('lb_toast_select_first')); return; }
    window.makeGameMove({ action: 'play', cardIds: selectedCards.slice() });
    selectedCards = [];
  };

  window._lbSuspect = function() {
    window.makeGameMove({ action: 'suspect' });
  };

  window._lbShoot = function() {
    window.makeGameMove({ action: 'shoot' });
  };

  function showToast(msg) {
    var t = document.getElementById('toast') || (function() {
      var el = document.createElement('div');
      el.id = 'toast'; el.className = 'toast';
      document.body.appendChild(el);
      return el;
    })();
    t.textContent = msg; t.classList.add('show');
    setTimeout(function() { t.classList.remove('show'); }, 2000);
  }

  var origRender = window.gameRenderers.get('liarsbar').render;
  window.gameRenderers.get('liarsbar').render = function(state, container, playerIndex, winner) {
    window._lbState = state;
    origRender.call(this, state, container, playerIndex, winner);
  };
})();

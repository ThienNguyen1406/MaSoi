// Game Hub: synthesized SFX for GameNest renderers (same recipes as apps/web/src/lib/game-sfx.ts).
(function (root) {
  'use strict';
  var KEY = 'gp-game-sound';
  var LEGACY = 'gp-uno-sound';
  var MASTER = 0.25;
  var MIN_MS = 60;
  var ctx = null;
  var master = null;
  var noiseBuf = null;
  var last = {};

  function enabled() {
    try {
      if (root.localStorage.getItem(KEY) === '1') return true;
      if (root.localStorage.getItem(LEGACY) === '1') {
        root.localStorage.setItem(KEY, '1');
        return true;
      }
    } catch (e) {}
    return false;
  }

  function ensure() {
    if (!enabled()) return null;
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return ctx;
  }

  function tone(freq, at, dur, peak, type, slideTo) {
    at = at || 0;
    dur = dur || 0.15;
    peak = peak == null ? 0.5 : peak;
    type = type || 'sine';
    var t0 = ctx.currentTime + at;
    var osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, peak, ff, ft) {
    dur = dur || 0.08;
    peak = peak == null ? 0.8 : peak;
    ff = ff || 3000;
    ft = ft || 'bandpass';
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.3);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    var t0 = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter();
    f.type = ft;
    f.frequency.value = ff;
    var g = ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0, Math.random() * 0.15);
    src.stop(t0 + dur + 0.05);
  }

  var RECIPES = {
    draw: function () { noise(0.07, 0.9, 3500); },
    play: function () { noise(0.09, 1, 1100, 'lowpass'); tone(150, 0, 0.12, 0.7, 'sine', 55); },
    turn: function () { tone(660, 0, 0.12, 0.45); tone(880, 0.1, 0.2, 0.45); },
    tap: function () { tone(420, 0, 0.06, 0.25, 'triangle'); },
    dice: function () { noise(0.05, 0.7, 2000); tone(240, 0, 0.08, 0.35, 'sine', 180); tone(320, 0.07, 0.1, 0.3, 'sine', 200); },
    invalid: function () { tone(180, 0, 0.12, 0.35, 'sawtooth', 120); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.13, i === 3 ? 0.55 : 0.16, 0.5, 'triangle'); }); },
    lose: function () { tone(392, 0, 0.25, 0.4, 'triangle'); tone(262, 0.22, 0.4, 0.4, 'triangle'); },
  };

  function play(name) {
    if (!enabled() || !RECIPES[name]) return;
    var now = Date.now();
    if (now - (last[name] || 0) < MIN_MS) return;
    last[name] = now;
    try {
      if (!ensure() || ctx.state !== 'running') return;
      RECIPES[name]();
    } catch (e) {}
  }

  function uidAt(seat, players) {
    if (!players || typeof seat !== 'number') return null;
    for (var i = 0; i < players.length; i++) {
      if (players[i].index === seat) return players[i].id || null;
    }
    var p = players[seat];
    return p && p.id ? p.id : null;
  }

  function resolveTurn(raw, players) {
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'number') return uidAt(raw, players);
    return null;
  }

  function sniff(prev, view, seat, players) {
    if (!view) return;
    var myId = seat >= 0 && players[seat] ? players[seat].id : null;
    var sounds = [];
    var turn = resolveTurn(view.currentPlayer != null ? view.currentPlayer : view.current, players);
    var prevView = prev && prev.view ? prev.view : null;
    if (prevView) {
      var pTurn = resolveTurn(prevView.currentPlayer != null ? prevView.currentPlayer : prevView.current, players);
      if (turn && turn !== pTurn && myId && turn === myId) sounds.push('turn');
      if (view.winner != null && view.winner !== prevView.winner) {
        var w = resolveTurn(view.winner, players);
        if (w && myId) sounds.push(w === myId ? 'win' : 'lose');
      }
      if (view.diceRoll && view.diceRoll !== prevView.diceRoll) sounds.push('dice');
    }
    sounds.forEach(play);
    if (seat >= 0 && window.GNHaptics) {
      sounds.forEach(function (s) {
        if (s === 'turn') GNHaptics.play('turn');
        else if (s === 'play') GNHaptics.play('card');
        else if (s === 'win') GNHaptics.play('win');
        else if (s === 'lose') GNHaptics.play('lose');
        else if (s === 'dice') GNHaptics.play('dice');
      });
    }
  }

  root.GNSfx = { play: play, sniff: sniff, enabled: enabled };
})(typeof window !== 'undefined' ? window : globalThis);
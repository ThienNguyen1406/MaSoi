import sys, os
os.chdir(sys.argv[1])
s = None
def load(p):
    global s; s = open(p, encoding='utf-8').read()
def save(p): open(p, 'w', encoding='utf-8', newline='\n').write(s)
def rep(a, b):
    global s
    assert s.count(a) == 1, (a[:60], s.count(a))
    s = s.replace(a, b)

# ---- blackjack
load('blackjack.cjs')
rep("""function copyCard(c) {""", """// Game Hub: a seat that left forfeits its stack and current bet; the others play on.
// With one seat still holding chips (or none) the match ends.
function onLeave(state, seat) {
  if (!state || state.winner !== null || seat < 0 || seat >= state.playerCount) return;
  state._left = state._left || [];
  state._left[seat] = true;
  const wasCurrent = state.phase === 'play' && state.currentPlayer === seat;
  state.chips[seat] = 0;
  state.bets[seat] = 0;
  state.status[seat] = 'out';
  const alive = [];
  for (let i = 0; i < state.playerCount; i++) {
    if (!state._left[i] && ((state.chips[i] || 0) > 0 || (state.bets[i] || 0) > 0)) alive.push(i);
  }
  if (alive.length <= 1) {
    for (const i of alive) { state.chips[i] += state.bets[i]; state.bets[i] = 0; }
    finishGame(state);
    return;
  }
  if (state.phase === 'bet' && getPendingActors(state).length === 0) dealRound(state);
  else if (wasCurrent) advancePlayTurn(state);
}

function copyCard(c) {""")
rep("exports.botFallback = botFallback;", "exports.botFallback = botFallback;\nexports.onLeave = onLeave;")
save('blackjack.cjs')

# ---- texas
load('texas.cjs')
rep("""exports.name = 'texas';
exports.maxPlayers = 8;""", """exports.name = 'texas';
exports.minPlayers = 2;
exports.maxPlayers = 8;
// Game Hub: one match is a whole session; between hands the table pauses this long, then deals again.
const NEXT_HAND_MS = 6000;""")
rep("""function endHand(state, winner) {
  state.winner = winner;
  const alive = state.chips.map((c, i) => (c > 0 ? i : -1)).filter(i => i >= 0);
  if (alive.length === 1) {
    state.sessionOver = true;
    state.winner = alive[0];
  }
}""", """// Game Hub: state.winner (= match over) is only set when the session is over. A finished hand keeps its
// winner in state.handWinner and pauses in 'showdown' until onTimeout deals the next hand.
function endHand(state, winner) {
  state.phase = 'showdown';
  state.handWinner = winner;
  const alive = state.chips.map((c, i) => (c > 0 ? i : -1)).filter(i => i >= 0);
  if (alive.length <= 1) {
    state.sessionOver = true;
    state.winner = alive.length ? alive[0] : winner;
    state.nextHandAt = 0;
  } else {
    state.nextHandAt = Date.now() + NEXT_HAND_MS;
  }
}

// Game Hub: deal the next hand of the session in place (stacks kept, button moves on, seats that left stay out).
function startNextHand(state) {
  const n = state.chips.length;
  const next = exports.createState();
  for (const k of Object.keys(state)) if (k.startsWith('_')) next[k] = state[k];
  next.chips = state.chips.map((c, i) => (state._left && state._left[i] ? 0 : c));
  const d = Number.isInteger(state.dealer) ? state.dealer : 0;
  for (let i = 1; i <= n; i++) {
    const idx = (d + i) % n;
    if (next.chips[idx] > 0) { next.dealer = idx; break; }
  }
  next.handNumber = (state.handNumber || 1) + 1;
  exports.initGame(next, n);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
}

exports.getPhaseDeadline = function(state) {
  return state.winner === null && state.phase === 'showdown' ? state.nextHandAt || 0 : 0;
};

exports.onTimeout = function(state) {
  if (state.winner === null && state.phase === 'showdown') startNextHand(state);
};

// Game Hub: a seat that left folds and forfeits its stack; the hand and the session go on without it.
exports.onLeave = function(state, seat) {
  const n = state.chips.length;
  if (state.winner !== null || seat < 0 || seat >= n) return;
  state._left = state._left || [];
  state._left[seat] = true;
  state.chips[seat] = 0;
  if (state.phase === 'showdown') {
    const alive = state.chips.map((c, i) => (c > 0 ? i : -1)).filter(i => i >= 0);
    if (alive.length <= 1) endHand(state, state.handWinner);
    return;
  }
  state.folded[seat] = true;
  const notFolded = [];
  for (let i = 0; i < n; i++) if (!state.folded[i]) notFolded.push(i);
  if (notFolded.length === 1) {
    state.chips[notFolded[0]] += state.pot;
    state.pot = 0;
    state.currentPlayer = notFolded[0];
    state.bets = state.bets.map(() => 0);
    endHand(state, notFolded[0]);
    return;
  }
  if (state.currentPlayer === seat) state.currentPlayer = nextActivePlayer(state, seat);
  advancePhase(state);
};""")
rep("""      const winner = showdown(state);
      state.phase = 'showdown';
      state.showdownWinner = winner;""", """      const winner = showdown(state);
      state.showdownWinner = winner;""")
rep("""    if (notFolded.length === 1) {
      state.chips[notFolded[0]] += state.pot;
      state.pot = 0;
      endHand(state, notFolded[0]);
      state.currentPlayer = notFolded[0];
      state.bets = state.bets.map(() => 0);
      return null;
    }""", """    if (notFolded.length === 1) {
      state.chips[notFolded[0]] += state.pot;
      state.pot = 0;
      state.currentPlayer = notFolded[0];
      state.bets = state.bets.map(() => 0);
      endHand(state, notFolded[0]);
      return null;
    }""")
rep("""    sessionOver: !!state.sessionOver,
    winner: state.winner,""", """    sessionOver: !!state.sessionOver,
    // Game Hub: renderers treat `winner` as "this hand is over"; the match result comes from the room
    winner: state.winner !== null ? state.winner : state.phase === 'showdown' ? state.handWinner : null,
    nextHandAt: state.nextHandAt || 0,""")
save('texas.cjs')

# ---- liarsdice
load('liarsdice.cjs')
rep("""function botFallback(state) {""", """// Game Hub: a seat that left loses all its dice. A round in progress is re-rolled (the leaver's dice were part
// of every bid); with one seat left that seat wins.
function onLeave(state, seat) {
  const n = state.diceCounts.length;
  if (state.winner !== null || seat < 0 || seat >= n) return;
  state.diceCounts[seat] = 0;
  state.dice[seat] = [];
  const alive = [];
  for (let i = 0; i < n; i++) if (state.diceCounts[i] > 0) alive.push(i);
  if (alive.length <= 1) {
    state.winner = alive.length ? alive[0] : -1;
    state.phase = 'ended';
    state.currentPlayer = -1;
    state.phaseDeadline = 0;
    return;
  }
  if (state.phase === 'reveal') {
    if (state.nextStarter === seat) state.nextStarter = nextAlive(state.diceCounts, seat);
    return;
  }
  if (state.phase === 'playing') {
    const cp = state.currentPlayer;
    startRound(state, cp === seat ? nextAlive(state.diceCounts, seat) : cp);
  }
}

function botFallback(state) {""")
rep("""  botFallback,
  FACE_ORDER,""", """  botFallback,
  onLeave,
  FACE_ORDER,""")
save('liarsdice.cjs')

# ---- liarsbar
load('liarsbar.cjs')
rep("""pick(state, result.dead ? '下一个...' : '下一个开枪的人...', result.dead ? 'Next...' : 'Next shooter...')""",
"""pick(state, result.dead ? '下一个...' : '下一个开枪的人...', result.dead ? 'Next...' : 'Next shooter...', result.dead ? 'Người tiếp theo...' : 'Người bóp cò tiếp theo...')""")
rep("""'👻 Ghost card! Everyone except the player takes a shot')""", """'👻 Ghost card! Everyone except the player takes a shot', '👻 Lá ma! Mọi người trừ người ra bài đều phải bóp cò')""")
rep("""'Challenge failed! They were all ' + claimedRank + ' (or wild)')""", """'Challenge failed! They were all ' + claimedRank + ' (or wild)', 'Nghi sai! Tất cả đều là ' + claimedRank + ' (hoặc lá vạn năng)')""")
rep("""'Challenge successful! They played ' + sym + lieCard.rank + ', not ' + claimedRank)""", """'Challenge successful! They played ' + sym + lieCard.rank + ', not ' + claimedRank, 'Nghi đúng! Đã ra ' + sym + lieCard.rank + ', không phải ' + claimedRank)""")
rep("""exports.SUIT_SYMBOL = SUIT_SYMBOL;""", """exports.SUIT_SYMBOL = SUIT_SYMBOL;

// Game Hub: a seat that left is out of the game (as if shot). With one seat alive that seat wins; a round the
// leaver was blocking (its turn, its claim on the pile, or its shot) moves on.
exports.onLeave = (state, seat) => {
  if (state.winner !== null || seat < 0 || seat >= state.alive.length || !state.alive[seat]) return;
  state.alive[seat] = false;
  state.hands[seat] = [];
  const aliveNow = [];
  for (let i = 0; i < state.alive.length; i++) if (state.alive[i]) aliveNow.push(i);
  if (aliveNow.length <= 1) {
    state.winner = aliveNow.length ? aliveNow[0] : -1;
    state.phase = 'round_end';
    state.currentShooter = -1;
    state.shootQueue = [];
    return;
  }
  if (state.phase === 'shooting') {
    state.shootQueue = state.shootQueue.filter(i => i !== seat);
    if (state.currentShooter !== seat) return;
    if (state.shootQueue.length > 0) { state.currentShooter = state.shootQueue[0]; return; }
    state.currentShooter = -1;
    state.roundStarter = nextAlive(state, state.lastClaimant);
    startNewRound(state);
    return;
  }
  if (state.phase === 'playing' && (state.currentPlayer === seat || state.lastClaimant === seat)) {
    state.roundStarter = seat;
    startNewRound(state);
  }
};""")
save('liarsbar.cjs')

# ---- bigtwo
load('bigtwo.cjs')
rep("""function nextPlayer(state, i) {
  return (i + 1) % state.hands.length;
}""", """// Game Hub: seats that left are skipped.
function nextPlayer(state, i) {
  const n = state.hands.length;
  for (let k = 1; k < n; k++) {
    const j = (i + k) % n;
    if (!(state._left && state._left[j])) return j;
  }
  return (i + 1) % n;
}""")
rep("""// Rule helpers shared with the bot and tests.""", """// Game Hub: a seat that left keeps its cards (it pays for them at the end) and is skipped from now on.
// When one seat is left it wins the round.
exports.onLeave = (state, seat) => {
  const n = state.hands.length;
  if (state.winner !== null || seat < 0 || seat >= n) return;
  state._left = state._left || [];
  state._left[seat] = true;
  const rest = [];
  for (let i = 0; i < n; i++) if (!state._left[i]) rest.push(i);
  if (rest.length <= 1) {
    state.winner = rest.length ? rest[0] : -1;
    if (rest.length) settle(state, rest[0]);
    return;
  }
  // Nobody else holds the 3 of diamonds: the opening lead is free
  if (!state._opened && state.hands[seat].some(c => c.id === '3d')) state._opened = true;
  if (state.currentPlayer === seat) state.currentPlayer = nextPlayer(state, seat);
  // The leaver's play can never be answered by the leaver: whoever's turn it is leads freely
  if (state.lastPlayPlayer === seat || state.currentPlayer === state.lastPlayPlayer) {
    state.lastPlay = null;
    state.lastPlayPlayer = -1;
    state.passed = new Array(n).fill(false);
  }
};

// Rule helpers shared with the bot and tests.""")
save('bigtwo.cjs')

# ---- hearts
load('hearts.cjs')
rep("""exports.playerView = function(state, playerIndex) {""", """// Game Hub: a seat that left is played automatically (the module's own {pass:true} fallback: 3 highest cards
// to pass, first legal card to play) so the 4-seat game can go on. With one human seat left it wins.
var playMove = exports.handleMove;
function autoplayLeft(state) {
  var left = state._left;
  if (!left) return;
  for (var guard = 0; guard < 64 && state.winner === null; guard++) {
    var seat = -1;
    if (state.phase === 'passing') {
      for (var i = 0; i < 4; i++) if (left[i] && !state.passSubmissions[i]) { seat = i; break; }
    } else if (state.phase === 'playing' && left[state.currentPlayer]) {
      seat = state.currentPlayer;
    }
    if (seat < 0 || playMove({ pass: true }, state, seat)) return;
  }
}
exports.handleMove = function(data, state, playerIndex) {
  if (state._left && state._left[playerIndex]) return 'g_game_over';
  var err = playMove(data, state, playerIndex);
  if (!err) autoplayLeft(state);
  return err;
};
exports.onLeave = function(state, seat) {
  if (state.winner !== null || seat < 0 || seat > 3) return;
  state._left = state._left || [false, false, false, false];
  state._left[seat] = true;
  var rest = [];
  for (var i = 0; i < 4; i++) if (!state._left[i]) rest.push(i);
  if (rest.length <= 1) {
    state.phase = 'over';
    state.winner = rest.length ? rest[0] : -1;
    return;
  }
  autoplayLeft(state);
};

exports.playerView = function(state, playerIndex) {""")
rep("""    passSubmitted: Object.keys(state.passSubmissions).map(function(k) { return parseInt(k); }),
  };""", """    passSubmitted: Object.keys(state.passSubmissions).map(function(k) { return parseInt(k); }),
    left: state._left ? state._left.slice() : [],
  };""")
save('hearts.cjs')
print('patched')

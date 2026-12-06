import sys
def ed(p, pairs):
    s=open(p,encoding='utf8').read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a[:60])
        s=s.replace(a,b)
    open(p,'w',encoding='utf8').write(s)

# undercover
ed('undercover.cjs',[("exports.getCurrentActor = () => -1;","""// Game Hub: a seat that leaves mid-game is out (role revealed, like an exile) so speech / vote never wait on it.
exports.removePlayer = (s, p) => {
  if (!s || s.winner !== null || !s.alive[p]) return;
  s.alive[p] = false;
  s.revealed[p] = true;
  s.log.push({ k: 'left', p, role: s.roles[p], round: s.round });
  if (checkWin(s)) return;
  if (s.phase === 'speech' && s.speakers[s.speakerPos] === p) {
    nextSpeaker(s);
  } else if (s.phase === 'vote') {
    delete s.votes[p];
    s.voteCandidates = s.voteCandidates.filter((i) => i !== p);
    if (aliveIndices(s).every((i) => s.votes[i] !== undefined)) resolveVote(s);
  }
};

exports.getCurrentActor = () => -1;""")])

# numberbomb
ed('numberbomb.cjs',[
("' ❤️ left)');", "' ❤️ left)', 'P' + (playerIndex + 1) + ' đoán ' + guess + ' 💥 Trúng bom! -1 mạng (còn ' + state.lives[playerIndex] + ' ❤️)');"),
("pick(state, '↑ 大了', '↑ too high')", "pick(state, '↑ 大了', '↑ too high', '↑ cao quá')"),
("pick(state, '↓ 小了', '↓ too low')", "pick(state, '↓ 小了', '↓ too low', '↓ thấp quá')"),
("' left, next player will hit!')", "' left, next player will hit!', 'P' + (playerIndex + 1) + ' đoán ' + guess + ' ' + narrowed + ' → chỉ còn số ' + state.low + ', người sau chắc chắn trúng bom!')"),
("' + state.low + '~' + state.high)", "' + state.low + '~' + state.high, 'P' + (playerIndex + 1) + ' đoán ' + guess + ' ' + narrowed + ' → khoảng ' + state.low + '~' + state.high)"),
("// The bomb number stays secret","""// Game Hub: a seat that leaves is out of lives; the turn moves on and the last one standing wins.
exports.removePlayer = function (state, seat) {
  if (state.winner !== null || !(state.lives[seat] > 0)) return;
  state.lives[seat] = 0;
  const alive = [];
  for (let i = 0; i < state.lives.length; i++) if (state.lives[i] > 0) alive.push(i);
  if (alive.length <= 1) { state.winner = alive.length === 1 && state.lives.length > 1 ? alive[0] : -1; return; }
  while (state.lives[state.currentPlayer] <= 0) state.currentPlayer = (state.currentPlayer + 1) % state.lives.length;
};

// The bomb number stays secret"""),
])

# flightchess
ed('flightchess.cjs',[
("`${name} rolled ${dice}`)", "`${name} rolled ${dice}`, `${name} tung được ${dice}`)"),
("' (guaranteed 6 activated)')", "' (guaranteed 6 activated)', ' (🎲 bảo hiểm: chắc chắn ra 6)')"),
("`${name} rolled 3 sixes in a row, turn forfeited`)", "`${name} rolled 3 sixes in a row, turn forfeited`, `${name} ra 6 ba lần liền, mất lượt`)"),
("`${name} has no valid moves, skipping`)", "`${name} has no valid moves, skipping`, `${name} không có nước đi, bỏ lượt`)"),
("`${name} launched plane #${idx+1}`)", "`${name} launched plane #${idx+1}`, `${name} xuất quân số ${idx+1}`)"),
("`${name}'s plane #${idx+1} reached home!`)", "`${name}'s plane #${idx+1} reached home!`, `Quân số ${idx+1} của ${name} đã về đích!`)"),
("`${name} rolled too high, bouncing back`)", "`${name} rolled too high, bouncing back`, `${name} đi lố, bật ngược lại`)"),
("`✈ ${name} flew across the board!`)", "`✈ ${name} flew across the board!`, `✈ ${name} bay tắt sang bên kia bàn!`)"),
("`${name} jumped +4 on same color`)", "`${name} jumped +4 on same color`, `${name} nhảy +4 trên ô cùng màu`)"),
("`${attacker} caught ${target}'s plane!`)", "`${attacker} caught ${target}'s plane!`, `${attacker} đá quân của ${target} về chuồng!`)"),
("`Player ${pi+1}`)", "`Player ${pi+1}`, `Người chơi ${pi+1}`)"),
("    if (state.players[next].finished < PLANES) { state.currentPlayer = next; return; }",
 "    if (state.players[next].finished < PLANES && !state.players[next].left) { state.currentPlayer = next; return; } // Game Hub: skip leavers"),
("exports.initGame = (state, pc) => {","""// Game Hub: a seat that leaves is skipped from now on; the last seat still racing wins.
exports.removePlayer = (state, seat) => {
  const p = state.players[seat];
  if (state.winner !== null || !p || p.left) return;
  p.left = true;
  const racing = [];
  for (let i = 0; i < state.players.length; i++) if (!state.players[i].left && state.players[i].finished < PLANES) racing.push(i);
  if (racing.length <= 1) { state.winner = racing.length ? racing[0] : -1; return; }
  if (state.currentPlayer === seat) { state.hasRolled = false; state.consecutiveSixes = 0; advanceTurn(state); }
};

exports.initGame = (state, pc) => {"""),
])

# 2048
ed('2048.cjs',[
("""  for (let i = 0; i < state.scores.length; i++) {
    if (state.scores[i] > best) {""","""  for (let i = 0; i < state.scores.length; i++) {
    if (state.left && state.left[i]) continue; // Game Hub: leavers cannot win
    if (state.scores[i] > best) {"""),
("""  state.winner = state.scores.length === 1 ? -2 : tie ? -1 : winner;
}""","""  state.winner = state.scores.length === 1 ? -2 : tie ? -1 : winner;
  // Game Hub: a tie on the best score is shared by everyone on it
  if (state.winner === -1 && best >= 0) state.winners = state.scores.map((v, i) => (v === best && !(state.left && state.left[i]) ? i : -1)).filter((i) => i >= 0);
}

// Game Hub: a seat that leaves is dropped from the race (out, and never the winner).
exports.removePlayer = (state, seat) => {
  if (state.winner !== null) return;
  state.left = state.left || [];
  state.left[seat] = true;
  state.alive[seat] = false;
  resolveAllDead(state);
};"""),
])

# minesweeper
ed('minesweeper.cjs',[
("""      state.alive[playerIndex] = false;

      const aliveCount = state.alive.filter(Boolean).length;
      if (aliveCount === 1) {
        state.winner = state.alive.indexOf(true);
      } else if (aliveCount === 0) {
        if (state.alive.length === 1) {
          state.winner = -2; // solo run ended on a mine: a loss, not a draw
        } else {
          // everyone blew up: most safe cells cleared wins, an exact tie is a draw
          const best = Math.max(...state.cellsRevealed);
          const top = [];
          state.cellsRevealed.forEach((n, i) => { if (n === best) top.push(i); });
          state.winner = top.length === 1 ? top[0] : -1;
        }
      }
      return null;""","""      state.alive[playerIndex] = false;
      settleDead(state);
      return null;"""),
("exports.handleMove = function","""// Game Hub: moved out of handleMove so a leaver settles the race the same way as a mine.
function settleDead(state) {
  const aliveCount = state.alive.filter(Boolean).length;
  if (aliveCount === 1) {
    state.winner = state.alive.indexOf(true);
  } else if (aliveCount === 0) {
    if (state.alive.length === 1) {
      state.winner = -2; // solo run ended on a mine: a loss, not a draw
    } else {
      // everyone blew up: most safe cells cleared wins; Game Hub: an exact tie is shared, leavers never win
      const left = state.left || [];
      const counts = state.cellsRevealed.filter((n, i) => !left[i]);
      const best = counts.length ? Math.max(...counts) : -1;
      const top = [];
      state.cellsRevealed.forEach((n, i) => { if (n === best && !left[i]) top.push(i); });
      state.winner = top.length === 1 ? top[0] : -1;
      if (top.length > 1) state.winners = top;
    }
  }
}

// Game Hub: a seat that leaves is dropped from the race.
exports.removePlayer = function (state, seat) {
  if (state.winner !== null) return;
  state.left = state.left || [];
  state.left[seat] = true;
  if (!state.alive[seat]) return;
  state.alive[seat] = false;
  settleDead(state);
};

exports.handleMove = function"""),
])

# sudoku
ed('sudoku.cjs',[
("""      const remaining = [];
      for (let p = 0; p < state.lives.length; p++)
        if (!state.eliminated[p]) remaining.push(p);
      if (remaining.length === 1) state.winner = remaining[0];
      else if (remaining.length === 0) state.winner = -1; // all dead: draw
    }""","""      settleOut(state);
    }"""),
("""    let ended = false;
    if (state.lives[playerIndex] <= 0) {
      ended = true;
      state.eliminated""","""    if (state.lives[playerIndex] <= 0) {
      state.eliminated"""),
("""    // A fatal mistake changed the whole game state (elimination / result): report success so the
    // server broadcasts it right away instead of only sending this player an error.
    return ended ? null : 'su_wrong';""","""    // Game Hub: an error return is rolled back here, so the lost life must be reported as success too.
    // The renderer sees the life drop in the next view.
    return null;"""),
("exports.handleMove = (data","""function settleOut(state) {
  const remaining = [];
  for (let p = 0; p < state.lives.length; p++)
    if (!state.eliminated[p]) remaining.push(p);
  if (remaining.length === 1 && state.lives.length > 1) state.winner = remaining[0];
  else if (remaining.length === 0) {
    // Game Hub: everyone out -> most correct cells wins (shared on a tie); a solo run is a loss (-1, no winner)
    const left = state.left || [];
    const best = Math.max(-1, ...state.counts.filter((n, i) => !left[i]));
    const top = [];
    state.counts.forEach((n, i) => { if (n === best && !left[i]) top.push(i); });
    state.winner = state.lives.length > 1 && top.length === 1 ? top[0] : -1;
    if (state.lives.length > 1 && top.length > 1) state.winners = top;
  }
}

// Game Hub: a seat that leaves is dropped from the race.
exports.removePlayer = (state, seat) => {
  if (state.winner !== null) return;
  state.left = state.left || [];
  state.left[seat] = true;
  if (state.eliminated[seat]) return;
  state.eliminated[seat] = true;
  settleOut(state);
};

exports.handleMove = (data"""),
])

# sheeptile
ed('sheeptile.cjs',[
("      if (state.players[i].score > bs) { bs = state.players[i].score; best = i; }",
 """      if (state.players[i].left) continue; // Game Hub: leavers never win
      if (state.players[i].score > bs) { bs = state.players[i].score; best = i; }"""),
("// 同时竞速：","""// Game Hub: a seat that leaves is dropped from the race (counts as out).
exports.removePlayer = (state, seat) => {
  const p = state.players[seat];
  if (state.phase !== 'playing' || !p) return;
  p.left = true;
  p.eliminated = true;
  settle(state);
};

// 同时竞速："""),
])

# twentyfour
ed('twentyfour.cjs',[
("""    result = Function('"use strict"; return (' + expression + ')')();""","""    result = evaluate(expression); // Game Hub: Workers forbid Function()/eval"""),
("exports.handleMove = function(data, state, playerIndex) {\n","""// Game Hub: + - * / and brackets over integers (input is already limited to those characters).
function evaluate(src) {
  const toks = src.match(/\\d+|[+\\-*/()]/g) || [];
  let i = 0;
  const fail = () => { throw new Error('bad expression'); };
  const factor = () => {
    const t = toks[i++];
    if (t === '-') return -factor();
    if (t === '+') return factor();
    if (t === '(') { const v = expr(); if (toks[i++] !== ')') fail(); return v; }
    if (t !== undefined && /^\\d+$/.test(t)) return parseInt(t, 10);
    return fail();
  };
  const term = () => {
    let v = factor();
    while (toks[i] === '*' || toks[i] === '/') v = toks[i++] === '*' ? v * factor() : v / factor();
    return v;
  };
  const expr = () => {
    let v = term();
    while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + term() : v - term();
    return v;
  };
  const v = expr();
  if (i !== toks.length) fail();
  return v;
}
exports._evaluate = evaluate;

// Game Hub: GameNest's server started the next round on a 'next_round' message; here it is a move any seat sends.
function nextRound(state) {
  if (state.currentRound >= state.maxRounds) {
    const left = state.left || [];
    let bestWins = 0;
    state.roundsWon.forEach((w, i) => { if (!left[i] && w > bestWins) bestWins = w; });
    const top = [];
    state.roundsWon.forEach((w, i) => { if (!left[i] && bestWins > 0 && w === bestWins) top.push(i); });
    state.phase = 'over';
    state.winner = top.length === 1 ? top[0] : -1;
    if (top.length > 1) state.winners = top;
    return;
  }
  state.currentRound++;
  state.roundWinner = null;
  exports.initGame(state, state.roundsWon.length);
}

// Game Hub: a seat that leaves just stops counting for the final ranking (nobody waits on it).
exports.removePlayer = function (state, seat) {
  state.left = state.left || [];
  state.left[seat] = true;
};

exports.handleMove = function(data, state, playerIndex) {
  if (data && data.type === 'next_round') {
    if (state.phase !== 'round_end') return 'tf_round_not_over';
    nextRound(state);
    return null;
  }
"""),
])
print('ok')

// Vendored from GameNest (https://github.com/absswds/GameNest) @ 2088a9d, Apache-2.0.
// Modified for Game Hub: CommonJS .cjs paths, Vietnamese text. See THIRD_PARTY_NOTICES.md.
// games/drawguess.js — draw & guess (stage mode, or a Gartic Phone style whisper chain)
// Game Hub: Vietnamese words; guesses match ignoring case/spaces/punctuation, and a guess typed without
// diacritics also counts ("con meo" = "con mèo"); the word mask keeps word breaks for multi-word answers.
// Room options: categories / drawTime / guessTime / wordChoices / customWords / rounds (0 = auto, at least MIN_TURNS turns)
const WORD_LIBRARY = require('./drawguess-words.cjs');

exports.name = 'drawguess';
exports.maxPlayers = 8;
exports.minPlayers = 1;

const DEFAULTS = { drawTime: 90, guessTime: 45, wordChoices: 3 };
const MIN_TURNS = 6;           // auto rounds: at least this many turns per game (2 players = 3 each)
const MAX_STROKE_PTS = 600;    // max points in one stage_stroke (the client sends a segment every ~50ms, far fewer)
const MAX_STAGE_STROKES = 6000; // max segments on the canvas per round, so a hostile client cannot bloat memory/broadcasts

// turns as drawer per player -> total rounds
function totalRoundsFor(options, playerCount) {
  const n = Math.max(1, playerCount);
  let cycles = parseInt(options.rounds, 10);
  if (isNaN(cycles) || cycles <= 0) cycles = Math.ceil(MIN_TURNS / n);
  return n * Math.min(cycles, 10);
}

function buildWordPool(options, lang) {
  const cats = Array.isArray(options.categories) && options.categories.length > 0
    ? options.categories
    : Object.keys(WORD_LIBRARY);
  const pool = [];
  const useEn = lang === 'en';
  for (const key of cats) {
    const cat = WORD_LIBRARY[key];
    if (!cat) continue;
    const words = (useEn && cat.wordsEn && cat.wordsEn.length > 0) ? cat.wordsEn : cat.words;
    pool.push(...words);
  }
  // Custom words: separated by comma / semicolon / newline (not spaces: Vietnamese words have spaces)
  if (typeof options.customWords === 'string' && options.customWords.trim()) {
    options.customWords.split(/[,;\n]+/).forEach(w => {
      const t = w.trim().replace(/\s+/g, ' ');
      if (t && t.length <= 30 && !pool.includes(t)) pool.push(t);
    });
  }
  if (pool.length === 0) {
    const fallback = WORD_LIBRARY.animal;
    pool.push(...((useEn && fallback.wordsEn) ? fallback.wordsEn : fallback.words));
  }
  return pool;
}

// no repeated words within a game: draw from unused words first, refill only when they run out
function pickWords(pool, n, used) {
  let copy = used ? pool.filter(w => !used.includes(w)) : [...pool];
  if (copy.length < n) copy = [...pool];
  const out = [];
  while (out.length < n && copy.length > 0) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  if (used) used.push(...out);
  return out;
}

// strokes come from the client: keep only needed fields, round coords to 0.1, cap point count and range
function sanitizeStroke(s) {
  if (!s || !Array.isArray(s.pts) || s.pts.length < 2) return null;
  const pts = [];
  for (const p of s.pts.slice(0, MAX_STROKE_PTS)) {
    const x = Number(p && p.x), y = Number(p && p.y);
    if (!isFinite(x) || !isFinite(y)) return null;
    pts.push({ x: Math.round(Math.max(-50, Math.min(330, x)) * 10) / 10, y: Math.round(Math.max(-50, Math.min(330, y)) * 10) / 10 });
  }
  const color = typeof s.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.color) ? s.color : '#1a1a1a';
  const width = Math.max(1, Math.min(40, Number(s.width) || 4));
  const out = { color, width, pts };
  // g: stroke id shared by the live-sent segments of one stroke; undo removes the whole stroke
  if (Number.isInteger(s.g)) out.g = s.g;
  return out;
}

exports.createState = () => ({
  mode: 'stage',
  phase: 'playing',       // 'choosing' | 'playing' | 'reveal'
  word: null,
  wordOptions: [],        // word options in the choosing phase (only the drawer sees them)
  chain: [],
  currentStep: 0,
  votes: {},
  transmissionResult: null,
  winner: null,
  stepStartTime: 0,
  stepDeadline: 0,        // absolute server timestamp, 0 = no limit
  drawTime: DEFAULTS.drawTime,
  guessTime: DEFAULTS.guessTime,
  _playerCount: 0,
  drawerIndex: 0,
  round: 1,
  totalRounds: 1,
  scores: [],
  strokes: [],
  correct: {},
  roundResults: null,
  _wordPool: [],
  _usedWords: [],
});

// Guess check: NFC (so precomposed and combining diacritics compare equal), ignore case, spaces and punctuation.
function normalizeWord(value) {
  return String(value || '').normalize('NFKC').normalize('NFC')
    .replace(/[\s\-_.,'"`·!?~]+/g, '')
    .toLowerCase();
}

function stripMarks(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').normalize('NFC');
}

// Exact match, or the guess has no diacritics at all and matches the word with its diacritics removed.
// A guess with wrong diacritics ("bàn" for "bạn") is still wrong.
function guessMatches(guess, word) {
  const g = normalizeWord(guess), w = normalizeWord(word);
  if (!g) return false;
  return g === w || (g === stripMarks(g) && g === stripMarks(w));
}
exports.guessMatches = guessMatches;

// "con mèo" -> "_ _ _ / _ _ _": one _ per letter, " / " between words
function maskWord(word) {
  return String(word || '').trim().split(/\s+/).map(w => Array.from(w).map(() => '_').join(' ')).join(' / ');
}

// Seconds allowed for the current phase/step (0 = no limit). The module owns state.stepDeadline:
// every phase or step change calls armStep so it is correct before the server broadcasts.
function stepSeconds(state) {
  if (state.phase === 'choosing') return 15;
  if (state.phase === 'round_result') return 5;
  if (state.phase !== 'playing') return 0;
  if (state.mode === 'stage') return state.drawTime;
  const step = state.chain[state.currentStep];
  if (!step) return 0;
  return step.type === 'draw' ? state.drawTime : state.guessTime;
}

function armStep(state) {
  const seconds = stepSeconds(state);
  // +2s network buffer: the client's own countdown reaches zero first
  state.stepDeadline = seconds > 0 ? Date.now() + seconds * 1000 + 2000 : 0;
}

function scoreForGuess(state) {
  if (!state.stepDeadline) return 10;
  return Math.max(2, Math.ceil((state.stepDeadline - Date.now()) / 10000));
}

function allGuessersCorrect(state) {
  for (let i = 0; i < state._playerCount; i++) {
    if (i !== state.drawerIndex && !state.correct[i]) return false;
  }
  return true;
}

function finishStageRound(state) {
  state.phase = 'round_result';
  state.roundResults = {
    word: state.word,
    drawerIndex: state.drawerIndex,
    correct: Object.assign({}, state.correct),
  };
  armStep(state);
}

function startStageRound(state) {
  state.strokes = [];
  state.correct = {};
  state.roundResults = null;
  const choices = Math.max(1, state.wordChoices || DEFAULTS.wordChoices);
  if (choices <= 1) {
    state.word = pickWords(state._wordPool, 1, state._usedWords)[0];
    state.wordOptions = [];
    state.phase = 'playing';
  } else {
    state.word = null;
    state.wordOptions = pickWords(state._wordPool, choices, state._usedWords);
    state.phase = 'choosing';
  }
  state.stepStartTime = Date.now();
  armStep(state);
}

function startWhisperRound(state) {
  state.chain = [];
  for (let offset = 0; offset < state._playerCount; offset++) {
    state.chain.push({
      playerIndex: (state.drawerIndex + offset) % state._playerCount,
      type: offset % 2 === 0 ? 'draw' : 'guess',
      content: null,
      done: false,
    });
  }
  state.currentStep = 0;
  state.votes = {};
  state.transmissionResult = null;
  state.roundResults = null;
  if (state.wordChoices <= 1) {
    state.word = pickWords(state._wordPool, 1, state._usedWords)[0];
    state.wordOptions = [];
    state.phase = 'playing';
  } else {
    state.word = null;
    state.wordOptions = pickWords(state._wordPool, state.wordChoices, state._usedWords);
    state.phase = 'choosing';
  }
  state.stepStartTime = Date.now();
  armStep(state);
}

const MAX_STROKES = 2000;
const MAX_STROKE_POINTS = 2000;

function highestScoreIndex(scores) {
  let best = 0;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > scores[best]) best = i;
  }
  return best;
}

exports.initGame = (state, playerCount) => {
  const options = state._options || {};
  state.mode = options.mode === 'whisper' ? 'whisper' : 'stage';
  state._playerCount = playerCount;
  state.drawTime = options.drawTime !== undefined ? parseInt(options.drawTime, 10) : DEFAULTS.drawTime;
  state.guessTime = options.guessTime !== undefined ? parseInt(options.guessTime, 10) : DEFAULTS.guessTime;
  if (isNaN(state.drawTime) || state.drawTime < 0) state.drawTime = DEFAULTS.drawTime;
  if (isNaN(state.guessTime) || state.guessTime < 0) state.guessTime = DEFAULTS.guessTime;

  const wordChoices = Math.max(1, parseInt(options.wordChoices, 10) || DEFAULTS.wordChoices);
  const pool = buildWordPool(options, state._lang);
  state.wordChoices = wordChoices;
  state.totalRounds = totalRoundsFor(options, playerCount);
  state._usedWords = [];

  if (state.mode === 'stage') {
    state.drawerIndex = 0;
    state.round = 1;
    state.scores = Array(playerCount).fill(0);
    state.strokes = [];
    state.correct = {};
    state.roundResults = null;
    state._wordPool = pool;
    state.chain = [];
    state.votes = {};
    state.winner = null;
    state.stepDeadline = 0;
    startStageRound(state);
    return;
  }

  state.drawerIndex = 0;
  state.round = 1;
  state.scores = Array(playerCount).fill(0);
  state._wordPool = pool;
  state.winner = null;
  startWhisperRound(state);
};

function advanceStep(state) {
  state.currentStep++;
  if (state.currentStep >= state.chain.length) {
    state.phase = 'reveal';
  }
  state.stepStartTime = Date.now();
  armStep(state);
}

exports.handleMove = (data, state, playerIndex) => {
  if (!data || typeof data !== 'object') return 'g_unknown_action';
  if (state.mode === 'stage') {
    if (state.phase === 'choosing') {
      if (playerIndex !== state.drawerIndex || data.type !== 'choose_word') return 'dg_cannot_pick_word_now';
      const idx = parseInt(data.index, 10);
      if (isNaN(idx) || idx < 0 || idx >= state.wordOptions.length) return 'g_invalid_action';
      state.word = state.wordOptions[idx];
      state.wordOptions = [];
      state.phase = 'playing';
      state.stepStartTime = Date.now();
      armStep(state);
      return null;
    }
    if (state.phase === 'playing') {
      if (data.type === 'stage_stroke') {
        const stroke = playerIndex === state.drawerIndex ? sanitizeStroke(data.stroke) : null;
        if (!stroke) return 'dg_cannot_draw_now';
        if (state.strokes.length >= MAX_STAGE_STROKES) return 'dg_canvas_full';
        state.strokes.push(stroke);
        return null;
      }
      if (data.type === 'stage_clear' || data.type === 'stage_undo') {
        if (playerIndex !== state.drawerIndex) return 'dg_cannot_draw_now';
        if (data.type === 'stage_clear') state.strokes = [];
        else if (data.count !== undefined) state.strokes.splice(Math.max(0, state.strokes.length - Math.min(60, Math.max(1, parseInt(data.count, 10) || 1))));
        else {
          // no count: undo the last whole stroke (segments with the same g go together)
          const last = state.strokes.pop();
          if (last && last.g !== undefined) {
            while (state.strokes.length && state.strokes[state.strokes.length - 1].g === last.g) state.strokes.pop();
          }
        }
        return null;
      }
      if (data.type === 'stage_guess') {
        if (playerIndex === state.drawerIndex || state.correct[playerIndex]) return 'dg_cannot_repeat_guess';
        if (!guessMatches(data.text, state.word)) return 'dg_wrong_try_again';
        state.correct[playerIndex] = true;
        state.scores[playerIndex] += scoreForGuess(state);
        state.scores[state.drawerIndex] += 1;
        if (allGuessersCorrect(state)) finishStageRound(state);
        return null;
      }
      return 'g_unknown_action';
    }
    if (state.phase === 'round_result') return 'dg_round_ended';
    return 'g_game_over';
  }

  if (state.phase === 'choosing') {
    if (data.type !== 'choose_word') return 'dg_pick_word_first';
    if (!state.chain[0] || state.chain[0].playerIndex !== playerIndex) return 'dg_not_your_word';
    const idx = parseInt(data.index, 10);
    if (isNaN(idx) || idx < 0 || idx >= state.wordOptions.length) return 'g_invalid_action';
    state.word = state.wordOptions[idx];
    state.wordOptions = [];
    state.phase = 'playing';
    state.stepStartTime = Date.now();
    armStep(state);
    return null;
  }

  if (state.phase === 'playing') {
    if (data.type !== 'submit') return 'g_unknown_action';
    const step = state.chain[state.currentStep];
    if (!step) return 'dg_stage_ended';
    if (step.playerIndex !== playerIndex) return 'g_not_your_turn';
    if (step.done) return 'dg_already_submitted';
    if (data.content === undefined || data.content === null) return 'dg_content_empty';
    step.content = data.content;
    step.done = true;
    advanceStep(state);
    return null;
  }

  if (state.phase === 'reveal') {
    if (data.type === 'vote_match') {
      if (data.value !== 'match' && data.value !== 'drift') return 'dg_invalid_vote';
      state.votes[playerIndex] = data.value;
      if (Object.keys(state.votes).length >= state._playerCount) {
        const matchCount = Object.values(state.votes).filter(v => v === 'match').length;
        state.transmissionResult = matchCount * 2 >= state._playerCount ? 'match' : 'drift';
        const scoreAwarded = state.transmissionResult === 'match' ? 3 : 0;
        state.scores[state.drawerIndex] += scoreAwarded;
        state.roundResults = {
          drawerIndex: state.drawerIndex,
          scoreAwarded,
          word: state.word,
        };
        state.phase = 'round_result';
        armStep(state);
      }
      return null;
    }
    return null;
  }

  return 'dg_game_not_running';
};

// server timer fallback: advance on timeout so one idle player cannot stall the game
exports.onTimeout = (state) => {
  if (state.mode === 'stage') {
    if (state.phase === 'choosing') {
      state.word = state.wordOptions[0];
      state.wordOptions = [];
      state.phase = 'playing';
      state.stepStartTime = Date.now();
      armStep(state);
      return true;
    }
    if (state.phase === 'playing') {
      finishStageRound(state);
      return true;
    }
    if (state.phase === 'round_result') {
      if (state.round >= (state.totalRounds || state._playerCount)) {
        state.winner = highestScoreIndex(state.scores);
        state.phase = 'gameover';
        state.stepDeadline = 0;
        return true;
      }
      state.drawerIndex = (state.drawerIndex + 1) % state._playerCount;
      state.round++;
      startStageRound(state);
      return true;
    }
    return false;
  }
  if (state.phase === 'round_result') {
    if (state.round >= (state.totalRounds || state._playerCount)) {
      state.winner = highestScoreIndex(state.scores);
      state.phase = 'gameover';
      state.stepDeadline = 0;
      return true;
    }
    state.drawerIndex = (state.drawerIndex + 1) % state._playerCount;
    state.round++;
    startWhisperRound(state);
    return true;
  }
  if (state.phase === 'choosing') {
    state.word = state.wordOptions[0];
    state.wordOptions = [];
    state.phase = 'playing';
    state.stepStartTime = Date.now();
    armStep(state);
    return true;
  }
  if (state.phase === 'playing') {
    const step = state.chain[state.currentStep];
    if (!step || step.done) return false;
    step.content = step.type === 'draw' ? [] : '(hết giờ)';
    step.done = true;
    advanceStep(state);
    return true;
  }
  return false;
};

exports.getPhaseDeadline = (state) => state.stepDeadline || 0;
// Stage mode strokes/undo/clear can arrive dozens of times a second. Broadcasting the full game_state with every stroke gets slower as the picture grows,
// so for these actions only a delta is broadcast (game_delta); the client applies it to its local stroke array.
//   { op: 'stroke', stroke, n }  append one segment; n = segment count after it
//   { op: 'trim', n }            after undo/clear keep only the first n segments
// Strokes are public, so the delta hides nothing. null = broadcast the full state as usual.
exports.moveDelta = (data, state) => {
  if (state.mode !== 'stage' || state.phase !== 'playing' || !data) return null;
  if (data.type === 'stage_stroke') return { op: 'stroke', stroke: state.strokes[state.strokes.length - 1], n: state.strokes.length };
  if (data.type === 'stage_undo' || data.type === 'stage_clear') return { op: 'trim', n: state.strokes.length };
  return null;
};

// Per-player view: hide the word and pending contents from everyone who shouldn't see them
exports.playerView = (state, playerIndex) => {
  const view = Object.assign({}, state, { votes: Object.assign({}, state.votes) });
  view.stepRemainingMs = state.stepDeadline ? Math.max(0, state.stepDeadline - Date.now()) : 0;
  delete view._wordPool;
  delete view._usedWords; // contains this round's word
  if (state.mode === 'stage') {
    delete view._options;
    view.word = null;
    view.wordOptions = [];
    if (state.phase === 'choosing') {
      view.myTask = playerIndex === state.drawerIndex ? { type: 'choose', options: state.wordOptions.slice(), mode: 'stage' } : null;
      return view;
    }
    if (state.phase === 'playing') {
      const isDrawer = playerIndex === state.drawerIndex;
      view.myTask = {
        type: 'stage',
        canDraw: isDrawer,
        word: isDrawer ? state.word : null,
        wordMask: isDrawer ? null : maskWord(state.word),
        strokes: state.strokes.slice(),
        correct: !!state.correct[playerIndex],
      };
      delete view.strokes; // already sent once in myTask.strokes
      return view;
    }
    if (state.phase === 'round_result' || state.phase === 'gameover') {
      view.word = state.word;
      view.roundResults = state.roundResults && Object.assign({}, state.roundResults);
    }
    view.myTask = null;
    return view;
  }
  // _options holds customWords: the chosen word may be one of them, so hide it while playing
  if (state.phase !== 'reveal') delete view._options;

  if (state.phase === 'choosing') {
    const isChooser = state.chain[0] && state.chain[0].playerIndex === playerIndex;
    view.myTask = isChooser ? { type: 'choose', options: state.wordOptions.slice() } : null;
    view.word = null;
    view.wordOptions = [];
    view.chain = state.chain.map(s => ({ playerIndex: s.playerIndex, type: s.type, done: s.done }));
    return view;
  }

  if (state.phase === 'playing') {
    const step = state.chain[state.currentStep];
    const isMyTurn = step && step.playerIndex === playerIndex;

    if (isMyTurn) {
      if (state.currentStep === 0) {
        view.myTask = { type: 'draw', word: state.word };
      } else {
        const prev = state.chain[state.currentStep - 1];
        view.myTask = { type: step.type, prevContent: prev.content };
      }
    } else {
      view.myTask = null;
    }
    // Hide sensitive info from all
    view.word = null;
    view.wordOptions = [];
    view.chain = state.chain.map(s => ({
      playerIndex: s.playerIndex,
      type: s.type,
      done: s.done,
    }));
  }
  // In 'reveal' phase, full chain is visible to everyone

  return view;
};

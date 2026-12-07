// Vendored from GameNest (https://github.com/absswds/GameNest) @ 2088a9d, Apache-2.0.
// Modified for Game Hub: CommonJS .cjs paths, Vietnamese text. See THIRD_PARTY_NOTICES.md.
// games/monopoly.js
// Game Hub: Vietnamese board (small towns up to Hà Nội / Sài Gòn landmarks), Cơ hội cards and money in đ; Chinese/English text removed.
exports.name = 'monopoly';
exports.maxPlayers = 6;

const JAIL_INDEX = 7;
const BOARD = buildBoard();

function buildBoard() {
  return [
    { type: 'go' },
    { type: 'property', name: 'Mường Tè', price: 60,  rent: [2,10,30,90,160,250],    color: '#8B5A2B', group: 0 },
    { type: 'chance' },
    { type: 'property', name: 'Đồng Văn',       price: 60,  rent: [4,20,60,180,320,450],   color: '#8B5A2B', group: 0 },
    { type: 'tax', name: 'Nộp thuế', amount: 200 },
    { type: 'railroad', name: 'Bến xe Mỹ Đình', price: 200 },
    { type: 'property', name: 'Thái Bình',     price: 100, rent: [6,30,90,270,400,550],   color: '#3F51B5', group: 1 },
    { type: 'jail_visit' },
    { type: 'property', name: 'Nam Định',     price: 100, rent: [6,30,90,270,400,550],   color: '#3F51B5', group: 1 },
    { type: 'property', name: 'Vinh',     price: 120, rent: [8,40,100,300,450,600],  color: '#3F51B5', group: 1 },
    { type: 'utility', name: 'Điện lực', price: 150 },
    { type: 'property', name: 'Quy Nhơn',   price: 140, rent: [10,50,150,450,625,750], color: '#E91E8C', group: 2 },
    { type: 'railroad', name: 'Ga Hà Nội', price: 200 },
    { type: 'property', name: 'Huế',        price: 140, rent: [10,50,150,450,625,750], color: '#E91E8C', group: 2 },
    { type: 'free_parking' },
    { type: 'property', name: 'Nha Trang',           price: 160, rent: [12,60,180,500,700,900], color: '#E91E8C', group: 2 },
    { type: 'property', name: 'Hội An',          price: 180, rent: [14,70,200,550,750,950], color: '#F39C12', group: 3 },
    { type: 'chance' },
    { type: 'property', name: 'Đà Lạt',  price: 180, rent: [14,70,200,550,750,950], color: '#F39C12', group: 3 },
    { type: 'property', name: 'Đà Nẵng',price: 200, rent: [16,80,220,600,800,1000],color: '#F39C12', group: 3 },
    { type: 'railroad', name: 'Ga Sài Gòn', price: 200 },
    { type: 'go_to_jail' },
    { type: 'property', name: 'Hồ Tây',    price: 220, rent: [18,90,250,700,875,1050],color: '#E74C3C', group: 4 },
    { type: 'property', name: 'Phú Quốc',price:220, rent: [18,90,250,700,875,1050],color: '#E74C3C', group: 4 },
    { type: 'property', name: 'Vịnh Hạ Long',         price: 240, rent: [20,100,300,750,925,1100],color: '#E74C3C', group: 4 },
    { type: 'railroad', name: 'Sân bay Nội Bài', price: 200 },
    { type: 'property', name: 'Phố cổ Hà Nội', price: 260, rent: [22,110,330,800,975,1150],color: '#F1C40F', group: 5 },
    { type: 'property', name: 'Quận 1 Sài Gòn',       price: 280, rent: [24,120,360,850,1025,1200],color: '#F1C40F', group: 5 },
  ];
}

const CHANCE_CARDS = [
  { text: 'Ngân hàng chia cổ tức, nhận 50đ', amount: 50 },
  { text: 'Quyết toán thuế, nộp 100đ', amount: -100 },
  { text: 'Trúng xổ số! Nhận 200đ', amount: 200 },
  { text: 'Sửa nhà, trả 150đ', amount: -150 },
  { text: 'Sinh nhật vui vẻ! Mỗi người mừng bạn 50đ', type: 'birthday', amount: 50 },
  { text: 'Bảo hiểm chi trả, nhận 100đ', amount: 100 },
  { text: 'Vượt đèn đỏ, nộp phạt 50đ', amount: -50 },
  { text: 'Về ô Xuất phát, nhận 200đ', type: 'goto', target: 0 },
  { text: 'Vào tù ngay!', type: 'jail' },
  { text: 'Du lịch về được hoàn tiền, nhận 100đ', amount: 100 },
  { text: 'Vỡ ống nước, trả 80đ', amount: -80 },
  { text: 'Đầu tư có lãi, nhận 150đ', amount: 150 },
  { text: 'Đóng học phí, trả 100đ', amount: -100 },
  { text: 'Nhặt được ví, nhận 50đ', amount: 50 },
  { text: 'Làm từ thiện, ủng hộ 100đ', amount: -100 },
  { text: 'Chứng khoán tăng trần, nhận 250đ', amount: 250 },
  { text: 'Tiến lên 3 ô', type: 'advance', steps: 3 },
  { text: 'Lùi lại 2 ô', type: 'advance', steps: -2 },
  { text: 'Miễn tiền thuê một lần (giữ thẻ này)', type: 'free_rent' },
  { text: 'Buôn bán có lời, nhận 100đ', amount: 100 },
];

const BOARD_SIZE = BOARD.length;
const RAILROAD_RENT = [25, 50, 100, 200];

// Face rent from the card; an unimproved space of a full colour group pays double.
function calculatePropertyRent(space, houses, monopoly) {
  let rent = space.rent[houses];
  if (monopoly && houses === 0) rent *= 2;
  return rent;
}

exports.calculatePropertyRent = calculatePropertyRent;

exports.createState = () => ({
  phase: 'waiting', positions: [], cash: [], properties: {}, inJail: [],
  jailTurns: [], eliminated: [], currentPlayer: 0, dice: [0, 0],
  lastCard: null, winner: null, _playerCount: 0, pendingAction: null,
  freeRentCards: [], lastCardEffect: null, doublesCount: 0, rollAgain: false, rollCount: 0, round: 1, roundLimit: DEFAULT_ROUND_LIMIT, assets: [], endReason: null,
  board: BOARD, lastMove: null, lastRent: null, tradeOffer: null, lastTrade: null,
});

exports.initGame = (state, playerCount) => {
  state._playerCount = playerCount;
  state.positions = Array(playerCount).fill(0);
  state.cash = Array(playerCount).fill(1500);
  state.properties = {};
  state.inJail = Array(playerCount).fill(false);
  state.jailTurns = Array(playerCount).fill(0);
  state.eliminated = Array(playerCount).fill(false);
  state.currentPlayer = 0;
  state.phase = 'waiting';
  state.lastCard = null;
  state.winner = null;
  state.pendingAction = null;
  state.freeRentCards = Array(playerCount).fill(false);
  state.lastCardEffect = null;
  state.doublesCount = 0;
  state.rollAgain = false;
  state.rollCount = 0; // bumped on every roll so the client animates repeat values too
  state.round = 1;
  state.roundLimit = roundLimitOf(state);
  state.assets = [];
  state.endReason = null;
  state.board = BOARD;
  state.lastMove = null;
  state.lastRent = null;
  state.tradeOffer = null;
  state.lastTrade = null;
};

function rollDice() { return [Math.ceil(Math.random() * 6), Math.ceil(Math.random() * 6)]; }

function checkBankruptcy(state) {
  for (let i = 0; i < state._playerCount; i++) {
    if (!state.eliminated[i] && state.cash[i] < 0) {
      state.eliminated[i] = true;
      for (const [idx, prop] of Object.entries(state.properties)) {
        if (prop.owner === i) delete state.properties[idx];
      }
    }
  }
  if (state.tradeOffer && (state.eliminated[state.tradeOffer.from] || state.eliminated[state.tradeOffer.to])) {
    state.tradeOffer = null;
  }
  const alive = state.eliminated.filter(e => !e).length;
  if (alive === 1) { state.winner = state.eliminated.indexOf(false); state.phase = 'gameover'; }
  else if (alive === 0) { state.winner = 0; state.phase = 'gameover'; }
}


const DEFAULT_ROUND_LIMIT = 50;

// Room option roundLimit: 30 / 50 / 80 rounds, or 0 for unlimited (default 50).
function roundLimitOf(state) {
  const v = state._options && state._options.roundLimit;
  return [0, 30, 50, 80].includes(v) ? v : DEFAULT_ROUND_LIMIT;
}

// Net worth for the time-limit ranking: cash + purchase prices + house cost (no mortgages).
function computeAssets(state) {
  const out = [];
  for (let i = 0; i < state._playerCount; i++) out.push(state.eliminated[i] ? 0 : Math.max(0, state.cash[i]));
  for (const [idx, prop] of Object.entries(state.properties)) {
    const space = BOARD[idx];
    if (!space || state.eliminated[prop.owner]) continue;
    out[prop.owner] += space.price + (prop.houses || 0) * (space.price / 2);
  }
  return out;
}

// Round limit reached: richest player wins, ties broken by cash, then by seat order.
function finishByAssets(state) {
  const assets = computeAssets(state);
  let best = -1;
  for (let i = 0; i < state._playerCount; i++) {
    if (state.eliminated[i]) continue;
    if (best === -1 || assets[i] > assets[best] || (assets[i] === assets[best] && state.cash[i] > state.cash[best])) best = i;
  }
  state.assets = assets;
  state.endReason = 'rounds';
  state.winner = best === -1 ? 0 : best;
  state.phase = 'gameover';
}

const TRADE_TIMEOUT_MS = 30000;

// Game Hub: auction. A lot the lander skips goes up for auction among all players still in the game.
// Bids rise by at least AUCTION_STEP; each bid extends the clock; when time runs out or everyone else
// has passed, the highest bidder pays and takes the lot (no bid: the bank keeps it).
const AUCTION_MS = 15000;
const AUCTION_BID_MS = 8000;
const AUCTION_STEP = 10;

function auctionOpen(state, i) {
  const a = state.auction;
  return !!a && !state.eliminated[i] && a.passed.indexOf(i) < 0 && a.bidder !== i;
}

// Next seat (from the lander onward) that still has to bid or pass, or -1.
function auctionWaitingOn(state) {
  const n = state._playerCount;
  for (let k = 0; k < n; k++) { const i = (state.currentPlayer + k) % n; if (auctionOpen(state, i)) return i; }
  return -1;
}

function closeAuction(state) {
  const a = state.auction;
  if (!a) return;
  state.auction = null;
  if (a.bidder >= 0 && state.cash[a.bidder] >= a.bid && !state.properties[a.pos]) {
    state.cash[a.bidder] -= a.bid;
    state.properties[a.pos] = { owner: a.bidder, houses: 0 };
    state.lastAuction = { pos: a.pos, winner: a.bidder, price: a.bid };
  } else {
    state.lastAuction = { pos: a.pos, winner: -1, price: 0 };
  }
  state.phase = 'end_turn';
  settleRollAgain(state, state.currentPlayer);
}

function auctionMove(state, data, playerIndex) {
  const a = state.auction;
  if (data.type === 'bid') {
    if (!auctionOpen(state, playerIndex) && a.bidder !== playerIndex) return 'mp_auction_passed';
    if (a.bidder === playerIndex) return 'mp_auction_leading';
    const amount = data.amount;
    if (!Number.isInteger(amount) || amount < a.bid + AUCTION_STEP) return 'mp_bid_too_low';
    if (amount > state.cash[playerIndex]) return 'mp_insufficient_funds';
    a.bid = amount; a.bidder = playerIndex;
    a.deadline = Math.max(a.deadline, Date.now() + AUCTION_BID_MS);
  } else {
    if (!auctionOpen(state, playerIndex)) return 'mp_auction_passed';
    a.passed.push(playerIndex);
  }
  if (auctionWaitingOn(state) < 0) closeAuction(state);
  return null;
}

function declineTrade(state, timeout) {
  const t = state.tradeOffer;
  if (!t) return;
  state.lastTrade = { from: t.from, to: t.to, accepted: false };
  if (timeout) state.lastTrade.timeout = true;
  state.tradeOffer = null;
}

function nextPlayer(state) {
  state.tradeOffer = null;
  const prev = state.currentPlayer;
  let next = (prev + 1) % state._playerCount;
  let loops = 0;
  while (state.eliminated[next] && loops < state._playerCount) { next = (next + 1) % state._playerCount; loops++; }
  startTurnOf(state, prev, next);
}

// Hand the turn to `next` (wrapping past seat 0 counts a new round) and reset per-turn fields.
function startTurnOf(state, prev, next) {
  state.roundLimit = roundLimitOf(state);
  if (next <= prev) {
    state.round++;
    if (state.roundLimit > 0 && state.round > state.roundLimit) { state.round = state.roundLimit; finishByAssets(state); return; }
  }
  state.assets = computeAssets(state);
  state.currentPlayer = next; state.phase = 'waiting'; state.pendingAction = null;
  state.doublesCount = 0; state.rollAgain = false;
  state.lastCard = null; state.lastCardEffect = null; state.lastMove = null; state.lastRent = null;
}


// Rolled doubles: once the landing is fully settled the same player rolls again.
function settleRollAgain(state, playerIndex) {
  if (state.phase !== 'end_turn' || !state.rollAgain) return;
  state.rollAgain = false;
  if (state.eliminated[playerIndex] || state.inJail[playerIndex]) return;
  state.phase = 'waiting'; state.pendingAction = null;
}

function getGroupSpaces(group) { return BOARD.map((s, i) => ({ s, i })).filter(x => x.s && x.s.group === group); }

function groupHasHouses(state, pos) {
  const space = BOARD[pos];
  if (!space || space.type !== 'property') return false;
  const groupSpaces = getGroupSpaces(space.group);
  return groupSpaces.some(x => state.properties[x.i] && (state.properties[x.i].houses || 0) > 0);
}

function canBuildOnSpace(state, playerIndex, pos) {
  const space = BOARD[pos];
  if (!space || space.type !== 'property') return false;
  const prop = state.properties[pos];
  if (!prop || prop.owner !== playerIndex || prop.houses >= 5) return false;
  return getGroupSpaces(space.group).every(x => state.properties[x.i] && state.properties[x.i].owner === playerIndex);
}

function setLastCardEffect(state, playerIndex, extra) {
  state.lastCardEffect = Object.assign({
    player: playerIndex,
    tone: 'neutral',
    delta: 0,
    summary: state.lastCard ? state.lastCard.text : '',
  }, extra);
}

// Pay rent to a property owner. A free-rent card waives it (any rentable space); the owner only
// receives what the payer can actually cover, so a bankrupt payer does not mint money.
function payRent(state, payer, prop, rent, pos) {
  if (state.freeRentCards[payer]) {
    state.freeRentCards[payer] = false;
    state.lastCard = { text: 'Dùng thẻ miễn tiền thuê, lần này không mất tiền!' };
    state.lastRent = { payer: payer, owner: prop.owner, amount: 0, space: pos };
    return;
  }
  const paid = Math.max(0, Math.min(rent, state.cash[payer]));
  state.cash[payer] -= rent;
  state.cash[prop.owner] += paid;
  state.lastRent = { payer: payer, owner: prop.owner, amount: paid, owed: rent, space: pos };
}

function applyLanding(state, playerIndex) {
  const pos = state.positions[playerIndex];
  const space = BOARD[pos];
  if (!space) { state.phase = 'end_turn'; return; }

  if (space.type === 'go_to_jail') {
    state.lastMove = { player: playerIndex, from: pos, to: JAIL_INDEX, steps: 0, passedGo: false, kind: 'teleport' };
    state.positions[playerIndex] = JAIL_INDEX;
    state.inJail[playerIndex] = true; state.jailTurns[playerIndex] = 0;
    state.phase = 'end_turn'; return;
  }

  if (space.type === 'property') {
    const prop = state.properties[pos];
    if (!prop) { state.pendingAction = 'can_buy'; state.phase = 'landed'; }
    else if (prop.owner === playerIndex) {
      if (canBuildOnSpace(state, playerIndex, pos)) { state.pendingAction = 'can_build'; state.phase = 'landed'; }
      else { state.phase = 'end_turn'; }
    } else {
      const houses = prop.houses || 0;
      const groupSpaces = getGroupSpaces(space.group);
      const monopoly = groupSpaces.every(x => state.properties[x.i] && state.properties[x.i].owner === prop.owner);
      const rent = calculatePropertyRent(space, houses, monopoly);
      payRent(state, playerIndex, prop, rent, pos);
      checkBankruptcy(state);
      if (state.phase !== 'gameover') state.phase = 'end_turn';
    }
    return;
  }

  if (space.type === 'railroad') {
    const prop = state.properties[pos];
    if (!prop) { state.pendingAction = 'can_buy'; state.phase = 'landed'; }
    else if (prop.owner !== playerIndex) {
      let rrCount = 0;
      BOARD.forEach((s, i) => { if (s && s.type === 'railroad' && state.properties[i] && state.properties[i].owner === prop.owner) rrCount++; });
      const rent = RAILROAD_RENT[rrCount - 1] || RAILROAD_RENT[0];
      payRent(state, playerIndex, prop, rent, pos);
      checkBankruptcy(state);
      if (state.phase !== 'gameover') state.phase = 'end_turn';
    } else { state.phase = 'end_turn'; }
    return;
  }

  if (space.type === 'utility') {
    const prop = state.properties[pos];
    if (!prop) { state.pendingAction = 'can_buy'; state.phase = 'landed'; }
    else if (prop.owner !== playerIndex) {
      const rent = (state.dice[0] + state.dice[1]) * 10;
      payRent(state, playerIndex, prop, rent, pos);
      checkBankruptcy(state);
      if (state.phase !== 'gameover') state.phase = 'end_turn';
    } else { state.phase = 'end_turn'; }
    return;
  }

  if (space.type === 'chance') {
    const card = CHANCE_CARDS[Math.floor(Math.random() * CHANCE_CARDS.length)];
    state.lastCard = card;
    state.lastCardEffect = null;
    if (card.type === 'birthday') {
      let total = 0;
      for (let i = 0; i < state._playerCount; i++) {
        if (i !== playerIndex && !state.eliminated[i]) { state.cash[i] -= card.amount; state.cash[playerIndex] += card.amount; total += card.amount; }
      }
      setLastCardEffect(state, playerIndex, { tone: total > 0 ? 'gain' : 'neutral', delta: total, summary: (total > 0 ? '+' : '') + total + 'đ · ' + card.text });
    } else if (card.type === 'goto') {
      const passed = state.positions[playerIndex] > card.target;
      if (passed) state.cash[playerIndex] += 200;
      const fwd = ((card.target - pos) + BOARD_SIZE) % BOARD_SIZE;
      state.lastMove = { player: playerIndex, from: pos, to: card.target, steps: fwd, passedGo: passed, kind: 'walk' };
      state.positions[playerIndex] = card.target;
      setLastCardEffect(state, playerIndex, { tone: passed ? 'gain' : 'neutral', delta: passed ? 200 : 0, summary: (passed ? '+200đ · ' : '') + card.text });
    } else if (card.type === 'jail') {
      state.lastMove = { player: playerIndex, from: pos, to: JAIL_INDEX, steps: 0, passedGo: false, kind: 'teleport' };
      state.positions[playerIndex] = JAIL_INDEX; state.inJail[playerIndex] = true; state.jailTurns[playerIndex] = 0;
      setLastCardEffect(state, playerIndex, { tone: 'loss', summary: 'Vào tù · ' + card.text });
    } else if (card.type === 'advance') {
      const np = ((state.positions[playerIndex] + card.steps) + BOARD_SIZE) % BOARD_SIZE;
      const passedGo = card.steps > 0 && np < pos;
      if (passedGo) state.cash[playerIndex] += 200;
      state.lastMove = { player: playerIndex, from: pos, to: np, steps: card.steps, passedGo: passedGo, kind: 'walk' };
      state.positions[playerIndex] = np;
      setLastCardEffect(state, playerIndex, { tone: passedGo ? 'gain' : 'neutral', delta: passedGo ? 200 : 0, summary: (passedGo ? '+200đ · ' : '') + card.text });
    } else if (card.type === 'free_rent') {
      state.freeRentCards[playerIndex] = true;
      setLastCardEffect(state, playerIndex, { tone: 'gain', summary: 'Nhận thẻ miễn tiền thuê · ' + card.text });
    } else if (card.amount) {
      state.cash[playerIndex] += card.amount;
      setLastCardEffect(state, playerIndex, { tone: card.amount > 0 ? 'gain' : 'loss', delta: card.amount, summary: (card.amount > 0 ? '+' : '') + card.amount + 'đ · ' + card.text });
    }
    checkBankruptcy(state);
    if (state.phase === 'gameover') return;
    if ((card.type === 'goto' || card.type === 'advance') && !state.eliminated[playerIndex]) {
      applyLanding(state, playerIndex); // a card that moves you resolves the new space (buy / rent / tax)
      return;
    }
    state.phase = 'end_turn';
    return;
  }

  if (space.type === 'tax') {
    state.cash[playerIndex] -= space.amount;
    checkBankruptcy(state);
    if (state.phase !== 'gameover') state.phase = 'end_turn';
    return;
  }

  state.phase = 'end_turn';
}

exports.handleMove = (data, state, playerIndex) => {
  if (state.phase === 'gameover') return 'g_game_over';
  state.roundLimit = roundLimitOf(state);
  if (state.eliminated[playerIndex]) {
    // A player who went bankrupt on their own turn is still the current player: any input from
    // them (a human end_turn, or the bot's pass) hands the turn on, otherwise the game stalls.
    if (state.currentPlayer === playerIndex && state.phase === 'end_turn') { nextPlayer(state); return null; }
    return 'mp_eliminated';
  }
  if (!data) return 'g_invalid_action';
  if (state.auction) {
    if (data.type === 'bid' || data.type === 'auction_pass' || data.pass || data.type === 'pass') return auctionMove(state, data, playerIndex);
    return 'mp_auction_running';
  }
  if (data.pass || data.type === 'pass') {
    // Only the trade recipient's pass means anything (a decline); anything else is a no-op error
    // so the bot scheduler's stuck backoff still works.
    if (state.tradeOffer && state.tradeOffer.to === playerIndex) {
      declineTrade(state, false);
      return null;
    }
    return 'g_invalid_action';
  }
  if (typeof data.type !== 'string') return 'g_invalid_action';


  // --- Trade Action Handlers ---
  if (data.type === 'trade_accept' || data.type === 'trade_decline') {
    if (!state.tradeOffer) return 'mp_no_pending_trade';
    if (state.tradeOffer.to !== playerIndex) return 'mp_not_trade_recipient';
    if (data.type === 'trade_accept') {
      const { from, to, offerCash, offerProps, requestCash, requestProps } = state.tradeOffer;
      if (state.cash[from] < offerCash || state.cash[to] < requestCash) {
        state.tradeOffer = null;
        return 'mp_insufficient_funds';
      }
      for (const p of offerProps) {
        if (!state.properties[p] || state.properties[p].owner !== from || groupHasHouses(state, p)) {
          state.tradeOffer = null;
          return 'mp_invalid_trade_assets';
        }
      }
      for (const p of requestProps) {
        if (!state.properties[p] || state.properties[p].owner !== to || groupHasHouses(state, p)) {
          state.tradeOffer = null;
          return 'mp_invalid_trade_assets';
        }
      }
      state.cash[from] -= offerCash;
      state.cash[to] += offerCash;
      state.cash[to] -= requestCash;
      state.cash[from] += requestCash;
      for (const p of offerProps) state.properties[p].owner = to;
      for (const p of requestProps) state.properties[p].owner = from;
      state.lastTrade = { from, to, offerCash, offerProps, requestCash, requestProps, accepted: true };
      state.tradeOffer = null;
      return null;
    } else {
      declineTrade(state, false);
      return null;
    }
  }

  if (data.type === 'trade_cancel') {
    if (!state.tradeOffer) return 'mp_no_pending_trade';
    if (state.tradeOffer.from !== playerIndex) return 'mp_not_trade_sender';
    state.tradeOffer = null;
    return null;
  }

  if (data.type === 'trade_offer') {
    if (state.tradeOffer) return 'mp_trade_already_pending';
    if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';
    const to = Number(data.to);
    if (!Number.isInteger(to) || to < 0 || to >= state._playerCount || to === playerIndex) return 'mp_trade_invalid_target';
    if (state.eliminated[to]) return 'mp_trade_invalid_target';

    const offerCash = Math.max(0, Math.floor(Number(data.offerCash) || 0));
    const requestCash = Math.max(0, Math.floor(Number(data.requestCash) || 0));
    if (offerCash > state.cash[playerIndex]) return 'mp_insufficient_funds';
    if (requestCash > state.cash[to]) return 'mp_insufficient_funds';

    const offerProps = Array.isArray(data.offerProps) ? data.offerProps.map(Number) : [];
    const requestProps = Array.isArray(data.requestProps) ? data.requestProps.map(Number) : [];

    if (offerCash === 0 && requestCash === 0 && offerProps.length === 0 && requestProps.length === 0) {
      return 'mp_trade_no_assets';
    }

    for (const p of offerProps) {
      if (!state.properties[p] || state.properties[p].owner !== playerIndex) return 'mp_not_owner';
      if (groupHasHouses(state, p)) return 'mp_group_has_houses';
    }
    for (const p of requestProps) {
      if (!state.properties[p] || state.properties[p].owner !== to) return 'mp_not_owner';
      if (groupHasHouses(state, p)) return 'mp_group_has_houses';
    }

    state.tradeOffer = { from: playerIndex, to, offerCash, offerProps, requestCash, requestProps, deadline: Date.now() + TRADE_TIMEOUT_MS };
    return null;
  }

  if (state.tradeOffer) return 'mp_trade_pending';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';


  if (data.type === 'roll') {
    if (state.phase !== 'waiting') return 'mp_cannot_roll';
    const dice = rollDice();
    state.dice = dice;
    state.rollCount = (state.rollCount || 0) + 1;
    const steps = dice[0] + dice[1];
    const isDouble = dice[0] === dice[1];
    const jailedAtRollStart = !!state.inJail[playerIndex];
    state.lastCard = null;
    state.rollAgain = false;

    if (state.inJail[playerIndex]) {
      // Doubles that free you from jail do not earn an extra roll.
      state.doublesCount = 0;
      if (isDouble) { state.inJail[playerIndex] = false; }
      else {
        state.jailTurns[playerIndex]++;
        if (state.jailTurns[playerIndex] >= 3) {
          state.inJail[playerIndex] = false; state.cash[playerIndex] -= 50;
          // The fine can bankrupt: settle it now, before the roll moves a broke player onto a quiet space.
          checkBankruptcy(state);
          if (state.phase === 'gameover') return null;
          if (state.eliminated[playerIndex]) { state.phase = 'end_turn'; return null; }
        }
        else { state.phase = 'end_turn'; return null; }
      }
    }

    const oldPos = state.positions[playerIndex];
    if (isDouble && !jailedAtRollStart) {
      state.doublesCount++;
      if (state.doublesCount >= 3) {
        // Third double in a row: straight to jail without moving.
        state.doublesCount = 0;
        state.lastRent = null; state.lastCardEffect = null;
        state.lastMove = { player: playerIndex, from: oldPos, to: JAIL_INDEX, steps: 0, passedGo: false, kind: 'teleport' };
        state.positions[playerIndex] = JAIL_INDEX;
        state.inJail[playerIndex] = true; state.jailTurns[playerIndex] = 0;
        state.phase = 'end_turn';
        return null;
      }
      state.rollAgain = true;
    } else if (!isDouble) {
      state.doublesCount = 0;
    }
    const newPos = (oldPos + steps) % BOARD_SIZE;
    const passedGo = newPos < oldPos || newPos === 0;
    if (passedGo) state.cash[playerIndex] += 200;
    state.lastRent = null; state.lastCardEffect = null;
    state.lastMove = { player: playerIndex, from: oldPos, to: newPos, steps: steps, passedGo: passedGo, kind: 'walk' };
    state.positions[playerIndex] = newPos;
    applyLanding(state, playerIndex);
    settleRollAgain(state, playerIndex);
    return null;
  }

  if (data.type === 'buy') {
    if (state.phase !== 'landed' || state.pendingAction !== 'can_buy') return 'mp_cannot_buy';
    const pos = state.positions[playerIndex]; const space = BOARD[pos];
    if (!space || !space.price) return 'mp_not_buyable';
    if (state.cash[playerIndex] < space.price) return 'mp_insufficient_funds';
    state.cash[playerIndex] -= space.price;
    state.properties[pos] = { owner: playerIndex, houses: 0 };
    state.pendingAction = null; state.phase = 'end_turn';
    settleRollAgain(state, playerIndex);
    return null;
  }

  if (data.type === 'skip_buy') {
    if (state.phase !== 'landed') return 'mp_nothing_to_skip';
    if (state.pendingAction === 'can_buy') {
      const pos = state.positions[playerIndex];
      state.pendingAction = null; state.phase = 'auction';
      state.auction = { pos, bid: 0, bidder: -1, passed: [], deadline: Date.now() + AUCTION_MS };
      return null;
    }
    state.pendingAction = null; state.phase = 'end_turn';
    settleRollAgain(state, playerIndex);
    return null;
  }

  if (data.type === 'build') {
    const pos = data.spaceIndex !== undefined && data.spaceIndex !== null ? data.spaceIndex : state.positions[playerIndex];
    if (!Number.isInteger(pos)) return 'mp_no_property';
    if (pos === undefined) return 'mp_no_property';
    const space = BOARD[pos];
    if (!space || space.type !== 'property') return 'mp_not_property';
    const prop = state.properties[pos];
    if (!prop || prop.owner !== playerIndex) return 'mp_not_owner';
    if (prop.houses >= 5) return 'mp_fully_built';
    const groupSpaces = getGroupSpaces(space.group);
    if (!groupSpaces.every(x => state.properties[x.i] && state.properties[x.i].owner === playerIndex)) return 'mp_need_monopoly';
    const houseCost = space.price / 2;
    if (state.cash[playerIndex] < houseCost) return 'mp_insufficient_funds';
    state.cash[playerIndex] -= houseCost;
    prop.houses++;
    if (state.phase === 'landed' && state.pendingAction === 'can_build' && pos === state.positions[playerIndex]) { state.pendingAction = null; state.phase = 'end_turn'; settleRollAgain(state, playerIndex); }
    return null;
  }

  if (data.type === 'end_turn') {
    if (state.phase !== 'end_turn') return 'mp_cannot_end_turn';
    nextPlayer(state);
    return null;
  }

  return 'mp_unknown_action';
};

exports.getCurrentActor = (state) => {
  if (state.auction) { const w = auctionWaitingOn(state); return w >= 0 ? w : state.currentPlayer; }
  if (state.tradeOffer) return state.tradeOffer.to;
  return state.currentPlayer;
};

// Server skips a disconnected seat. A pending offer means the recipient is the absent one:
// decline it and leave the turn with the proposer.
exports.setCurrentActor = (state, idx) => {
  // An absent bidder counts as passing.
  if (state.auction) { const w = auctionWaitingOn(state); if (w >= 0) state.auction.passed.push(w); if (auctionWaitingOn(state) < 0) closeAuction(state); return; }
  if (state.tradeOffer) { declineTrade(state, true); return; }
  if (state.phase === 'gameover') return;
  const prev = state.currentPlayer;
  startTurnOf(state, prev, idx);
};

exports.getPhaseDeadline = (state) => (state.auction && state.auction.deadline) || (state.tradeOffer && state.tradeOffer.deadline) || 0;
exports.onTimeout = (state) => { if (state.auction) closeAuction(state); else declineTrade(state, true); };

exports.groupHasHouses = groupHasHouses;


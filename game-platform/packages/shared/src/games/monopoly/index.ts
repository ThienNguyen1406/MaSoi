import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { DECKS, groupTiles, isOwnable, JAIL_FINE, JAIL_TILE, START_BONUS, START_CASH, TILES } from './board';

export * from './board';

/**
 * Cờ tỷ phú. Rules ported from g-rtejaskumar/Monopoly-Board-Game (server/rooms.ts), used with the author's
 * permission (see THIRD_PARTY_NOTICES.md). Added by Game Hub: round limit, and clocks on buy / card / debt
 * (the source only handled those for disconnected players; an engine cannot see connections).
 * Log texts name seats as {0}..{5}; the board view puts the display names in.
 */
export const TURN_MS = 15_000;
export const AUCTION_MS = 10_000;
export const TRADE_MS = 30_000;
export const DEBT_MS = 120_000;

export interface Seat {
  id: string;
  tile: number;
  cash: number;
  inJail: boolean;
  jailTurns: number;
  jailCards: number;
  bankrupt: boolean;
}

export interface TradeTerms {
  giveCash: number;
  getCash: number;
  giveTiles: number[];
  getTiles: number[];
  giveCards: number;
  getCards: number;
}
export type Trade = TradeTerms & { from: number; to: number; deadline: number };

export interface MonopolyState {
  seats: Seat[];
  current: number;
  round: number;
  roundLimit: number;
  phase: 'idle' | 'buy' | 'event' | 'debt' | 'auction';
  dice: [number, number];
  rollId: number;
  doubles: number;
  /** tile index -> seat index */
  owned: Record<number, number>;
  /** tile index -> houses (5 = hotel) */
  buildings: Record<number, number>;
  mortgaged: Record<number, true>;
  card: { deck: 'chance' | 'community'; index: number } | null;
  debt: { amount: number; creditor: number | null } | null;
  auction: { tile: number; highest: number; highestBidder: number | null; bidder: number; passed: number[] } | null;
  trade: Trade | null;
  log: { id: number; seat: number | null; text: string }[];
  logId: number;
  winner: string | null;
  reason: 'last_standing' | 'round_limit' | null;
  deadline: number;
  /** Only for the room's sound cues. */
  lastEvent: { kind: 'dice' } | null;
}

export type MonopolyPublic = Omit<MonopolyState, 'logId' | 'deadline'> & { turn: string | null };

const tileNo = z.number().int().min(0).max(TILES.length - 1);
const money = z.number().int().min(0).max(1_000_000);
const tileList = z.array(tileNo).max(28).refine((a) => new Set(a).size === a.length);
const cardCount = z.number().int().min(0).max(10);

const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('roll') }),
  z.strictObject({ type: z.literal('jail_pay') }),
  z.strictObject({ type: z.literal('jail_card') }),
  z.strictObject({ type: z.literal('buy') }),
  z.strictObject({ type: z.literal('decline') }),
  z.strictObject({ type: z.literal('card_ok') }),
  z.strictObject({ type: z.literal('build'), tile: tileNo }),
  z.strictObject({ type: z.literal('sell'), tile: tileNo }),
  z.strictObject({ type: z.literal('mortgage'), tile: tileNo }),
  z.strictObject({ type: z.literal('unmortgage'), tile: tileNo }),
  z.strictObject({ type: z.literal('bid'), amount: money }),
  z.strictObject({ type: z.literal('pass') }),
  z.strictObject({ type: z.literal('pay_debt') }),
  z.strictObject({ type: z.literal('bankrupt') }),
  z.strictObject({
    type: z.literal('trade_offer'), to: z.number().int().min(0).max(5),
    giveCash: money, getCash: money, giveTiles: tileList, getTiles: tileList, giveCards: cardCount, getCards: cardCount,
  }),
  z.strictObject({ type: z.literal('trade_accept') }),
  z.strictObject({ type: z.literal('trade_decline') }),
  z.strictObject({ type: z.literal('trade_cancel') }),
]);
export type MonopolyAction = z.infer<typeof actionSchema>;

type S = MonopolyState;

const note = (s: S, seat: number | null, text: string) => {
  s.log.push({ id: ++s.logId, seat, text });
  if (s.log.length > 40) s.log.shift();
};

const alive = (s: S): number[] => s.seats.flatMap((p, i) => (p.bankrupt ? [] : [i]));
const ownedBy = (s: S, i: number): number[] => Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === i);

export function netWorth(s: Pick<S, 'seats' | 'owned' | 'buildings' | 'mortgaged'>, i: number): number {
  let sum = s.seats[i]!.cash;
  for (const [key, owner] of Object.entries(s.owned)) {
    if (owner !== i) continue;
    const t = Number(key);
    const tile = TILES[t]!;
    sum += tile.price! - (s.mortgaged[t] ? tile.mortgage! : 0) + (s.buildings[t] ?? 0) * (tile.houseCost ?? 0);
  }
  return sum;
}

export const hasMonopoly = (s: Pick<S, 'owned'>, i: number, tile: number): boolean => {
  const g = TILES[tile]?.group;
  return !!g && groupTiles(g).every((t) => s.owned[t] === i);
};

export function rentFor(s: Pick<S, 'owned' | 'buildings'>, tile: number, diceTotal: number): number {
  const t = TILES[tile]!;
  const owner = s.owned[tile]!;
  if (t.type === 'property') {
    const b = s.buildings[tile] ?? 0;
    if (b > 0) return t.rent![b]!;
    return t.rent![0]! * (hasMonopoly(s, owner, tile) ? 2 : 1);
  }
  const count = TILES.filter((x, i) => x.type === t.type && s.owned[i] === owner).length;
  if (t.type === 'railroad') return t.rent![Math.max(count, 1) - 1]!;
  return t.rent![count >= 2 ? 1 : 0]! * diceTotal;
}

export const unmortgageCost = (tile: number): number => Math.ceil((TILES[tile]!.mortgage! * 11) / 10); // not × 1.1: float error would charge 221 for 200

/* ---------------- turn flow ---------------- */

function finish(s: S, winnerSeat: number, reason: NonNullable<S['reason']>) {
  s.winner = s.seats[winnerSeat]!.id;
  s.reason = reason;
  Object.assign(s, { phase: 'idle', card: null, debt: null, auction: null, trade: null });
  note(s, winnerSeat, `{${winnerSeat}} thắng ván cờ! 🏆`);
}

function toIdle(s: S, now: number) {
  Object.assign(s, { phase: 'idle', card: null, debt: null, auction: null, deadline: now + TURN_MS });
}

function nextTurn(s: S, now: number) {
  const from = s.current;
  let i = from;
  do i = (i + 1) % s.seats.length;
  while (s.seats[i]!.bankrupt && i !== from);
  s.current = i;
  s.doubles = 0;
  toIdle(s, now);
  if (i > from) return;
  if (s.round >= s.roundLimit) {
    // Richest wins; ties go to more cash, then the earlier seat.
    const best = alive(s).sort((a, b) => netWorth(s, b) - netWorth(s, a) || s.seats[b]!.cash - s.seats[a]!.cash)[0]!;
    note(s, null, `Hết ${s.roundLimit} vòng, tính tài sản`);
    finish(s, best, 'round_limit');
  } else s.round++;
}

/** Doubles give another roll, otherwise the turn moves on. */
function afterAction(s: S, now: number) {
  const p = s.seats[s.current]!;
  if (s.doubles > 0 && !p.inJail && !p.bankrupt) toIdle(s, now);
  else nextTurn(s, now);
}

function sendToJail(s: S, i: number) {
  Object.assign(s.seats[i]!, { inJail: true, tile: JAIL_TILE, jailTurns: 0 });
  s.doubles = 0;
  note(s, i, `{${i}} bị đưa vào tù!`);
}

function roll(s: S, ctx: EngineCtx): number {
  s.dice = [ctx.rng.int(6) + 1, ctx.rng.int(6) + 1];
  s.rollId++;
  s.lastEvent = { kind: 'dice' };
  return s.dice[0] + s.dice[1];
}

function moveTo(s: S, to: number, ctx: EngineCtx) {
  const i = s.current;
  const p = s.seats[i]!;
  if (to < p.tile) {
    p.cash += START_BONUS;
    note(s, i, `{${i}} qua Xuất phát, nhận ${START_BONUS}đ`);
  }
  p.tile = to;
  land(s, ctx);
}

function land(s: S, ctx: EngineCtx) {
  const i = s.current;
  const p = s.seats[i]!;
  const t = TILES[p.tile]!;
  if (t.type === 'go-to-jail') {
    sendToJail(s, i);
    nextTurn(s, ctx.now);
  } else if (t.type === 'tax') {
    note(s, i, `{${i}} phải nộp ${t.tax}đ ${t.name.toLowerCase()}`);
    charge(s, t.tax!, null, ctx.now);
  } else if (t.type === 'chance' || t.type === 'community') {
    const index = ctx.rng.int(DECKS[t.type].length);
    Object.assign(s, { phase: 'event', card: { deck: t.type, index }, deadline: ctx.now + TURN_MS });
    note(s, i, `{${i}} rút thẻ: ${DECKS[t.type][index]!.title}`);
  } else if (isOwnable(t)) {
    const owner = s.owned[p.tile];
    if (owner === undefined) {
      Object.assign(s, { phase: 'buy', deadline: ctx.now + TURN_MS });
    } else if (owner === i) {
      note(s, i, `{${i}} ghé đất nhà: ${t.name}`);
      afterAction(s, ctx.now);
    } else if (s.mortgaged[p.tile]) {
      note(s, i, `${t.name} đang thế chấp, không phải trả tiền thuê`);
      afterAction(s, ctx.now);
    } else {
      const rent = rentFor(s, p.tile, s.dice[0] + s.dice[1]);
      note(s, i, `{${i}} nợ {${owner}} ${rent}đ tiền thuê ${t.name}`);
      charge(s, rent, owner, ctx.now);
    }
  } else {
    note(s, i, `{${i}} đến ${t.name}`);
    afterAction(s, ctx.now);
  }
}

/* ---------------- money ---------------- */

/** The current player pays; not enough cash opens the debt phase. creditor null = the bank. */
function charge(s: S, amount: number, creditor: number | null, now: number) {
  const i = s.current;
  s.card = null;
  s.debt = { amount, creditor };
  if (s.seats[i]!.cash >= amount) return payDebt(s, now);
  s.phase = 'debt';
  s.deadline = now + DEBT_MS;
  note(s, i, `{${i}} không đủ ${amount}đ, phải xoay tiền!`);
}

function payDebt(s: S, now: number) {
  const i = s.current;
  const { amount, creditor } = s.debt!;
  s.seats[i]!.cash -= amount;
  if (creditor !== null) s.seats[creditor]!.cash += amount;
  note(s, i, creditor !== null ? `{${i}} trả {${creditor}} ${amount}đ` : `{${i}} nộp ${amount}đ`);
  s.debt = null;
  afterAction(s, now);
}

function resolveCard(s: S, ctx: EngineCtx) {
  const i = s.current;
  const p = s.seats[i]!;
  const card = DECKS[s.card!.deck][s.card!.index]!;
  s.card = null;
  s.phase = 'idle';
  if (card.jail) {
    sendToJail(s, i);
    return nextTurn(s, ctx.now);
  }
  if (card.moveTo !== undefined) return moveTo(s, card.moveTo, ctx);
  if (card.each !== undefined && card.each < 0) return charge(s, -card.each * (alive(s).length - 1), null, ctx.now);
  if (card.amount !== undefined && card.amount < 0) return charge(s, -card.amount, null, ctx.now);
  if (card.jailCard) {
    p.jailCards++;
    note(s, i, `{${i}} giữ thẻ ra tù miễn phí`);
  } else if (card.each !== undefined) {
    let got = 0;
    for (const o of alive(s)) {
      if (o === i) continue;
      const take = Math.min(card.each, s.seats[o]!.cash);
      s.seats[o]!.cash -= take;
      got += take;
    }
    p.cash += got;
    note(s, i, `{${i}} thu ${got}đ từ cả bàn`);
  } else {
    p.cash += card.amount!;
    note(s, i, `{${i}} nhận ${card.amount}đ`);
  }
  afterAction(s, ctx.now);
}

/* ---------------- property management (each returns an error message or nothing) ---------------- */

function build(s: S, i: number, tile: number): string | void {
  const t = TILES[tile]!;
  if (s.phase !== 'idle') return 'Chỉ xây nhà khi không có việc gì đang chờ';
  if (t.type !== 'property' || s.owned[tile] !== i) return 'Bạn không xây được trên ô này';
  if (s.mortgaged[tile]) return 'Đất đang thế chấp';
  if (!hasMonopoly(s, i, tile)) return 'Phải sở hữu cả nhóm màu mới được xây';
  const n = s.buildings[tile] ?? 0;
  if (n >= 5) return 'Đã có khách sạn';
  if (groupTiles(t.group!).some((x) => (s.buildings[x] ?? 0) < n)) return 'Phải xây đều các ô trong nhóm';
  if (s.seats[i]!.cash < t.houseCost!) return 'Không đủ tiền';
  s.seats[i]!.cash -= t.houseCost!;
  s.buildings[tile] = n + 1;
  note(s, i, `{${i}} xây ${n === 4 ? 'khách sạn' : 'nhà'} ở ${t.name} (${t.houseCost}đ)`);
}

function sell(s: S, i: number, tile: number): string | void {
  const t = TILES[tile]!;
  const n = s.buildings[tile] ?? 0;
  if (s.owned[tile] !== i || n <= 0) return 'Ô này không có nhà của bạn';
  if (groupTiles(t.group!).some((x) => x !== tile && (s.buildings[x] ?? 0) > n - 1)) return 'Phải bán đều các ô trong nhóm';
  const half = Math.floor(t.houseCost! / 2);
  if (n === 1) delete s.buildings[tile];
  else s.buildings[tile] = n - 1;
  s.seats[i]!.cash += half;
  note(s, i, `{${i}} bán ${n === 5 ? 'khách sạn' : 'nhà'} ở ${t.name} (+${half}đ)`);
}

function mortgage(s: S, i: number, tile: number, now: number): string | void {
  if (s.owned[tile] !== i) return 'Đất này không phải của bạn';
  if (s.mortgaged[tile]) return 'Đã thế chấp rồi';
  if (s.buildings[tile]) return 'Bán hết nhà trên ô này trước';
  const t = TILES[tile]!;
  s.mortgaged[tile] = true;
  s.seats[i]!.cash += t.mortgage!;
  note(s, i, `{${i}} thế chấp ${t.name} (+${t.mortgage}đ)`);
  // As in the source: mortgaging enough settles the debt at once (selling a house does not).
  if (s.phase === 'debt' && s.seats[s.current]!.cash >= s.debt!.amount) payDebt(s, now);
}

function tradeError(s: S, from: number, to: number, t: TradeTerms): string | void {
  const a = s.seats[from];
  const b = s.seats[to];
  if (!a || !b || from === to || a.bankrupt || b.bankrupt) return 'Không giao dịch được với người này';
  if (t.giveCash > a.cash || t.getCash > b.cash) return 'Không đủ tiền để giao dịch';
  if (t.giveCards > a.jailCards || t.getCards > b.jailCards) return 'Không đủ thẻ ra tù';
  if (t.giveTiles.some((x) => s.owned[x] !== from) || t.getTiles.some((x) => s.owned[x] !== to)) return 'Đất giao dịch không còn đúng chủ';
  if ([...t.giveTiles, ...t.getTiles].some((x) => s.buildings[x])) return 'Phải bán nhà trên ô đất trước khi giao dịch';
  if (!t.giveCash && !t.getCash && !t.giveTiles.length && !t.getTiles.length && !t.giveCards && !t.getCards) return 'Đề nghị đang trống';
}

/* ---------------- auction ---------------- */

const bidders = (s: S): number[] => alive(s).filter((i) => !s.auction!.passed.includes(i));

function openAuction(s: S, now: number) {
  const tile = s.seats[s.current]!.tile;
  Object.assign(s, { phase: 'auction', deadline: now + AUCTION_MS, auction: { tile, highest: 0, highestBidder: null, bidder: alive(s)[0]!, passed: [] } });
  note(s, null, `Đấu giá ${TILES[tile]!.name}`);
}

function finishAuction(s: S, now: number) {
  const a = s.auction!;
  const name = TILES[a.tile]!.name;
  s.auction = null;
  const w = a.highestBidder;
  // The leader may have spent the money meanwhile (unmortgage): then nobody gets it.
  if (w !== null && s.seats[w]!.cash >= a.highest) {
    s.seats[w]!.cash -= a.highest;
    s.owned[a.tile] = w;
    note(s, w, `{${w}} thắng đấu giá ${name} với ${a.highest}đ`);
  } else note(s, null, `${name} không bán được`);
  afterAction(s, now);
}

/** After a bid / pass / elimination: close when nobody is left to answer, else (if `from` is set) hand the window on. */
function advanceAuction(s: S, from: number | null, now: number) {
  const left = bidders(s);
  const a = s.auction!;
  if (!left.length || (left.length === 1 && a.highestBidder !== null)) return finishAuction(s, now);
  if (from === null) return;
  a.bidder = left.find((i) => i > from) ?? left[0]!;
  s.deadline = now + AUCTION_MS;
}

function passAuction(s: S, i: number, now: number) {
  s.auction!.passed.push(i);
  note(s, i, `{${i}} bỏ đấu giá`);
  advanceAuction(s, i, now);
}

/* ---------------- bankruptcy ---------------- */

/** Cash, deeds and jail cards go to the creditor of the open debt, else to the bank. Houses go to the bank. */
function eliminate(s: S, i: number, now: number) {
  const creditor = s.phase === 'debt' && s.current === i ? s.debt!.creditor : null;
  const heir = creditor === null ? null : s.seats[creditor]!;
  const p = s.seats[i]!;
  for (const t of ownedBy(s, i)) {
    delete s.buildings[t];
    if (heir) s.owned[t] = creditor!;
    else {
      delete s.owned[t];
      delete s.mortgaged[t];
    }
  }
  if (heir) {
    heir.cash += p.cash;
    heir.jailCards += p.jailCards;
  }
  Object.assign(p, { bankrupt: true, cash: 0, jailCards: 0, inJail: false });
  note(s, i, `{${i}} phá sản và rời cuộc chơi!`);
  if (s.trade && (s.trade.from === i || s.trade.to === i)) s.trade = null;
  if (s.debt?.creditor === i) s.debt.creditor = null;

  const left = alive(s);
  if (left.length <= 1) return finish(s, left[0] ?? i, 'last_standing');
  if (s.auction) {
    // An auction runs on; finishAuction moves the turn if the current player is the one gone.
    if (s.auction.highestBidder === i) Object.assign(s.auction, { highestBidder: null, highest: 0 });
    advanceAuction(s, s.auction.bidder === i ? i : null, now);
  } else if (s.current === i) nextTurn(s, now);
}

/* ---------------- actions ---------------- */

/** Mutates `s` (a clone); returns an error message when the action is not allowed. */
function act(s: S, i: number, a: MonopolyAction, ctx: EngineCtx): string | void {
  const p = s.seats[i]!;
  s.lastEvent = null;
  // Anyone still playing may do these, whoever's turn it is.
  switch (a.type) {
    case 'build': return build(s, i, a.tile);
    case 'sell': return sell(s, i, a.tile);
    case 'mortgage': return mortgage(s, i, a.tile, ctx.now);
    case 'unmortgage': {
      if (s.owned[a.tile] !== i || !s.mortgaged[a.tile]) return 'Đất này không có gì để chuộc';
      const cost = unmortgageCost(a.tile);
      if (p.cash < cost) return 'Không đủ tiền';
      p.cash -= cost;
      delete s.mortgaged[a.tile];
      note(s, i, `{${i}} chuộc ${TILES[a.tile]!.name} (${cost}đ)`);
      return;
    }
    case 'trade_offer': {
      if (s.phase !== 'idle') return 'Chưa giao dịch được lúc này';
      if (s.trade) return 'Đang có một đề nghị chờ trả lời';
      const { type: _t, to, ...terms } = a;
      const err = tradeError(s, i, to, terms);
      if (err) return err;
      s.trade = { ...terms, from: i, to, deadline: ctx.now + TRADE_MS };
      note(s, i, `{${i}} gửi đề nghị giao dịch cho {${to}}`);
      return;
    }
    case 'trade_accept': {
      const t = s.trade;
      if (!t || t.to !== i) return 'Không có đề nghị nào gửi cho bạn';
      const err = tradeError(s, t.from, t.to, t);
      if (err) return err;
      const from = s.seats[t.from]!;
      from.cash += t.getCash - t.giveCash;
      p.cash += t.giveCash - t.getCash;
      from.jailCards += t.getCards - t.giveCards;
      p.jailCards += t.giveCards - t.getCards;
      for (const x of t.giveTiles) s.owned[x] = t.to;
      for (const x of t.getTiles) s.owned[x] = t.from;
      s.trade = null;
      note(s, t.from, `Giao dịch xong: {${t.from}} ⇄ {${t.to}}`);
      return;
    }
    case 'trade_decline':
      if (!s.trade || s.trade.to !== i) return 'Không có đề nghị nào gửi cho bạn';
      s.trade = null;
      note(s, i, `{${i}} từ chối giao dịch`);
      return;
    case 'trade_cancel':
      if (!s.trade || s.trade.from !== i) return 'Bạn không có đề nghị nào đang chờ';
      s.trade = null;
      note(s, i, `{${i}} hủy đề nghị giao dịch`);
      return;
    case 'bankrupt':
      if (s.phase === 'debt' && s.current !== i) return 'Chờ người đang nợ xử lý xong';
      return eliminate(s, i, ctx.now);
    case 'bid': {
      const au = s.auction;
      if (!au || au.bidder !== i) return 'Chưa đến lượt bạn trả giá';
      if (a.amount <= au.highest) return 'Giá phải cao hơn giá hiện tại';
      if (a.amount > p.cash) return 'Không đủ tiền';
      au.highest = a.amount;
      au.highestBidder = i;
      note(s, i, `{${i}} trả ${a.amount}đ`);
      return advanceAuction(s, i, ctx.now);
    }
    case 'pass':
      if (!s.auction || s.auction.bidder !== i) return 'Chưa đến lượt bạn trả giá';
      return passAuction(s, i, ctx.now);
  }

  if (s.current !== i) return 'Chưa đến lượt bạn';
  switch (a.type) {
    case 'roll': {
      if (s.phase !== 'idle') return 'Chưa đổ xúc xắc được';
      const total = roll(s, ctx);
      const double = s.dice[0] === s.dice[1];
      if (p.inJail) {
        note(s, i, `{${i}} đổ ${total} trong tù`);
        if (double) note(s, i, `{${i}} đổ được đôi, ra tù!`);
        else if (++p.jailTurns < 3) return nextTurn(s, ctx.now);
        else if (p.cash >= JAIL_FINE) {
          // As in the source: with less than the fine, the third miss frees the player anyway.
          p.cash -= JAIL_FINE;
          note(s, i, `{${i}} nộp phạt ${JAIL_FINE}đ để ra tù`);
        }
        Object.assign(p, { inJail: false, jailTurns: 0 });
        s.doubles = 0;
      } else {
        note(s, i, `{${i}} đổ ${total}`);
        s.doubles = double ? s.doubles + 1 : 0;
        if (s.doubles >= 3) {
          note(s, i, `{${i}} đổ đôi ba lần liên tiếp!`);
          sendToJail(s, i);
          return nextTurn(s, ctx.now);
        }
      }
      return moveTo(s, (p.tile + total) % TILES.length, ctx);
    }
    case 'jail_pay':
    case 'jail_card': {
      if (s.phase !== 'idle' || !p.inJail) return 'Bạn không ở trong tù';
      if (a.type === 'jail_pay') {
        if (p.cash < JAIL_FINE) return 'Không đủ tiền';
        p.cash -= JAIL_FINE;
        note(s, i, `{${i}} nộp ${JAIL_FINE}đ để ra tù`);
      } else {
        if (p.jailCards <= 0) return 'Bạn không có thẻ ra tù';
        p.jailCards--;
        note(s, i, `{${i}} dùng thẻ ra tù miễn phí`);
      }
      Object.assign(p, { inJail: false, jailTurns: 0 });
      s.deadline = ctx.now + TURN_MS;
      return;
    }
    case 'buy': {
      if (s.phase !== 'buy') return 'Không có ô nào để mua';
      const t = TILES[p.tile]!;
      if (p.cash < t.price!) return 'Không đủ tiền';
      p.cash -= t.price!;
      s.owned[p.tile] = i;
      note(s, i, `{${i}} mua ${t.name} (${t.price}đ)`);
      return afterAction(s, ctx.now);
    }
    case 'decline':
      if (s.phase !== 'buy') return 'Không có ô nào để bỏ qua';
      return openAuction(s, ctx.now);
    case 'card_ok':
      if (s.phase !== 'event') return 'Không có thẻ nào đang chờ';
      return resolveCard(s, ctx);
    case 'pay_debt':
      if (s.phase !== 'debt') return 'Bạn không nợ ai';
      if (p.cash < s.debt!.amount) return 'Chưa đủ tiền, hãy bán nhà hoặc thế chấp';
      return payDebt(s, ctx.now);
  }
}

/** Debtor ran out of time: sell houses, then mortgage, then go bankrupt (the source bot's order). */
function autoSettle(s: S, now: number) {
  const i = s.current;
  const owed = s.debt!.amount;
  const short = () => s.phase === 'debt' && s.current === i && s.seats[i]!.cash < owed;
  for (let sold = true; sold && short(); ) {
    sold = false;
    for (const t of ownedBy(s, i)) if (short() && !sell(s, i, t)) sold = true;
  }
  for (const t of ownedBy(s, i)) if (short()) mortgage(s, i, t, now);
  if (s.phase !== 'debt' || s.current !== i) return; // a mortgage already paid it
  if (short()) eliminate(s, i, now);
  else payDebt(s, now);
}

function run(state: S, playerId: string, action: unknown, ctx: EngineCtx): { next?: S; error?: ValidationResult } {
  const fail = (code: string, message: string) => ({ error: { ok: false as const, code, message } });
  const parsed = actionSchema.safeParse(action);
  if (!parsed.success) return fail('BAD_ACTION', 'Thao tác không hợp lệ');
  if (state.winner) return fail('GAME_OVER', 'Ván đã kết thúc');
  const i = state.seats.findIndex((p) => p.id === playerId);
  if (i < 0) return fail('NOT_A_PLAYER', 'Bạn không ngồi trong ván này');
  if (state.seats[i]!.bankrupt) return fail('BANKRUPT', 'Bạn đã phá sản');
  const next = structuredClone(state);
  const err = act(next, i, parsed.data, ctx);
  return err ? fail('NOT_ALLOWED', err) : { next };
}

export const monopoly: GameEngine<MonopolyState, MonopolyPublic, null> = {
  meta: { code: 'monopoly', name: 'Cờ tỷ phú', minPlayers: 2, maxPlayers: 6, rulesVersion: 'boardquest-32e4d9c' },

  parseSettings(raw) {
    const v = (raw as { roundLimit?: unknown } | null)?.roundLimit ?? 50;
    if (v !== 30 && v !== 50 && v !== 80) throw new Error('Số vòng phải là 30, 50 hoặc 80');
    return { roundLimit: v };
  },

  createInitialState({ playerIds, settings }, ctx) {
    const s: S = {
      seats: playerIds.map((id) => ({ id, tile: 0, cash: START_CASH, inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false })),
      current: 0, round: 1, roundLimit: (settings.roundLimit as number | undefined) ?? 50, phase: 'idle',
      dice: [1, 1], rollId: 0, doubles: 0, owned: {}, buildings: {}, mortgaged: {}, card: null, debt: null, auction: null, trade: null,
      log: [], logId: 0, winner: null, reason: null, deadline: ctx.now + TURN_MS, lastEvent: null,
    };
    note(s, 0, '{0} đi trước');
    return s;
  },

  validateAction: (state, playerId, action, ctx) => run(state, playerId, action, ctx).error ?? { ok: true },

  applyAction(state, playerId, action, ctx) {
    const r = run(state, playerId, action, ctx);
    if (!r.next) throw new Error('applyAction called with an invalid action');
    return r.next;
  },

  getPublicState(state) {
    const { logId: _l, deadline: _d, ...rest } = state;
    return { ...rest, turn: state.winner ? null : state.seats[state.current]!.id };
  },

  getPrivateState: () => null,

  checkOutcome(s): GameOutcome | null {
    if (!s.winner) return null;
    const scores = Object.fromEntries(s.seats.map((p, i) => [p.id, netWorth(s, i)]));
    return { status: 'WIN', winnerIds: [s.winner], scores, reason: s.reason! };
  },

  nextDeadline: (s) => (s.winner ? null : Math.min(s.deadline, s.trade?.deadline ?? Infinity)),

  onTimeout(state, ctx) {
    if (state.winner) return state;
    const s = structuredClone(state);
    s.lastEvent = null;
    if (s.trade && ctx.now >= s.trade.deadline) {
      s.trade = null;
      note(s, null, 'Đề nghị giao dịch đã hết hạn');
    }
    if (ctx.now < s.deadline) return s;
    const i = s.current;
    if (s.phase === 'idle') {
      note(s, i, `{${i}} hết giờ, tự đổ xúc xắc`);
      act(s, i, { type: 'roll' }, ctx);
    } else if (s.phase === 'buy') openAuction(s, ctx.now);
    else if (s.phase === 'event') resolveCard(s, ctx);
    else if (s.phase === 'debt') autoSettle(s, ctx.now);
    else passAuction(s, s.auction!.bidder, ctx.now);
    return s;
  },

  onPlayerLeave(state, playerId, ctx) {
    const i = state.seats.findIndex((p) => p.id === playerId);
    if (state.winner || i < 0 || state.seats[i]!.bankrupt) return state;
    const s = structuredClone(state);
    s.lastEvent = null;
    eliminate(s, i, ctx.now);
    return s;
  },
};

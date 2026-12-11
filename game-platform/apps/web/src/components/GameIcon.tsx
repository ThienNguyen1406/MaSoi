import type { CSSProperties, ReactNode } from 'react';

/**
 * Drawn tile per game: its own colours and a glyph taken from the game's own material
 * (a xiangqi piece, a playing card, dice pips, stones, pebbles). CSS only, no image assets.
 */
type Kind = 'card' | 'piece' | 'text';
interface Spec { bg: string; fg: string; kind?: Kind; glyph?: ReactNode; red?: boolean }

const dice = (n: number) => (
  <span className={`gi-dice gi-dice-${n}`}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>
);
const stones = (colors: string[]) => (
  <span className="gi-stones">{colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
);

const SPECS: Record<string, Spec> = {
  // Vietnamese card games: a single card face on felt / lacquer
  tienlen: { bg: '#1f6b43', fg: '#fff', kind: 'card', glyph: '2♥', red: true },
  phom: { bg: '#7a2e1f', fg: '#fff', kind: 'card', glyph: '3♣' },
  maubinh: { bg: '#2c2a6b', fg: '#f2c14e', kind: 'card', glyph: 'A♦', red: true },
  doudizhu: { bg: '#7a2e1f', fg: '#fff', kind: 'card', glyph: 'J♠' },
  davinci: { bg: '#29334c', fg: '#f2d37d', kind: 'text', glyph: '∴' },
  paodekuai: { bg: '#1f6b43', fg: '#fff', kind: 'card', glyph: '7♣' },
  oldmaid: { bg: '#693b31', fg: '#fff', kind: 'card', glyph: 'Q♦', red: true },
  'exploding-kittens': { bg: '#962d29', fg: '#fff', kind: 'text', glyph: '🐈' },
  mahjong: { bg: '#315c4c', fg: '#f4e5c3', kind: 'piece', glyph: '中' },
  'mahjong-cantonese': { bg: '#315c4c', fg: '#f4e5c3', kind: 'piece', glyph: '發' },
  'mahjong-sichuan': { bg: '#315c4c', fg: '#f4e5c3', kind: 'piece', glyph: '萬' },
  rummikub: { bg: '#283c50', fg: '#e0c07e', kind: 'text', glyph: 'R' },
  sanguo: { bg: '#5c1a2e', fg: '#f2d37d', kind: 'text', glyph: '三' },
  drawguess: { bg: '#3d3a4f', fg: '#f6d365', kind: 'text', glyph: '✎' },
  quizrace: { bg: '#284b5a', fg: '#f6d365', kind: 'text', glyph: '?' },
  // Vietnamese folk games and new tabletop additions
  baucua: { bg: '#8a1f2b', fg: '#f8df9a', kind: 'text', glyph: '🐓' },
  dotsandboxes: { bg: '#e7c78f', fg: '#6b4426', kind: 'text', glyph: '┼' },
  gunnywars: { bg: '#3b2a1f', fg: '#ffce68', kind: 'text', glyph: '🎯' },
  irokaruta: { bg: '#283c50', fg: '#f5eddb', kind: 'text', glyph: '色' },
  maze: { bg: '#1c3340', fg: '#9fd3ff', kind: 'text', glyph: '⌘' },
  parabox: { bg: '#34304a', fg: '#dfc6ff', kind: 'text', glyph: '□' },
  tictactoe: { bg: '#f3efe2', fg: '#2a2a2a', kind: 'text', glyph: <span className="gi-xo"><b>X</b><i>O</i></span> },
  monopoly: { bg: '#9f2936', fg: '#fff0c5', kind: 'text', glyph: 'M' },
  pool: { bg: '#175841', fg: '#f4d27e', kind: 'text', glyph: '8' },
  snakebattle: { bg: '#355b35', fg: '#d7edb7', kind: 'text', glyph: '〰' },
  suikabattle: { bg: '#5b3e69', fg: '#ffe2a4', kind: 'text', glyph: '●' },
  blackjack: { bg: '#0f4d3a', fg: '#fff', kind: 'card', glyph: '21' },
  domino: { bg: '#2b2b2b', fg: '#f6f1e6', kind: 'text', glyph: '⠿' },
  texas: { bg: '#3b1f4f', fg: '#fff', kind: 'card', glyph: 'A♠' },
  bigtwo: { bg: '#a33a2b', fg: '#fff', kind: 'card', glyph: '2♦', red: true },
  hearts: { bg: '#5c1a2e', fg: '#fff', kind: 'card', glyph: 'Q♠' },
  liarsbar: { bg: '#2a2320', fg: '#fff', kind: 'card', glyph: '?' },
  uno: { bg: '#d8352a', fg: '#fff', kind: 'text', glyph: <span className="gi-uno">UNO</span> },
  // Boards: a piece on its board colour
  chinesechess: { bg: '#e7c78f', fg: '#b3261e', kind: 'piece', glyph: '帥' },
  chess: { bg: '#d9c3a0', fg: '#2b2118', kind: 'text', glyph: '♞' },
  go9: { bg: '#dcb56a', fg: '#000', glyph: stones(['#16130f', '#f6f1e6', '#16130f']) },
  checkers: { bg: '#3a2a20', fg: '#fff', glyph: stones(['#c8342a', '#111', '#c8342a']) },
  reversi: { bg: '#2f7d4a', fg: '#fff', glyph: <span className="gi-flip" /> },
  connect4: { bg: '#2456c9', fg: '#fff', glyph: stones(['#f4c430', '#e2463a', '#f4c430']) },
  caro: { bg: '#f3efe2', fg: '#2a2a2a', kind: 'text', glyph: <span className="gi-xo"><b>X</b><i>O</i></span> },
  battleship: { bg: '#0f2e4f', fg: '#9fd3ff', kind: 'text', glyph: <span className="gi-sonar">⚓</span> },
  flightchess: { bg: '#f4ead2', fg: '#000', glyph: <span className="gi-quad"><i /><i /><i /><i /></span> },
  oanquan: { bg: '#6b4426', fg: '#fff', glyph: stones(['#c9a27a', '#8b5a3c', '#e3d3bd', '#a5714a', '#d8b48c']) },
  // Dice and party
  liarsdice: { bg: '#8a1f2b', fg: '#fff', glyph: dice(5) },
  numberbomb: { bg: '#1c1c1c', fg: '#ff6b3d', kind: 'text', glyph: <span className="gi-num">37</span> },
  undercover: { bg: '#3d3a4f', fg: '#f6d365', kind: 'text', glyph: <span className="gi-num">?!</span> },
  truthdare: { bg: '#ff8a3d', fg: '#2b1600', kind: 'text', glyph: <span className="gi-td">T<small>/</small>T</span> },
  werewolf: { bg: '#1d2340', fg: '#f6e7b0', kind: 'text', glyph: '🌕' },
  // Puzzles
  game2048: { bg: '#bbada0', fg: '#fff', kind: 'text', glyph: <span className="gi-tile">2048</span> },
  minesweeper: { bg: '#c0c7d1', fg: '#1d3fbf', kind: 'text', glyph: <span className="gi-num">1</span> },
  sudoku: { bg: '#f7f3ea', fg: '#2a3d8f', kind: 'text', glyph: <span className="gi-grid">9</span> },
  sheeptile: { bg: '#a8d672', fg: '#2c4a12', glyph: <span className="gi-three"><i>🌿</i><i>🌿</i><i>🌿</i></span> },
  twentyfour: { bg: '#f2c14e', fg: '#3a2600', kind: 'text', glyph: <span className="gi-num">24</span> },
};

/** The game's own tile colour, reused as the backdrop of its card thumbnail. */
export const gameColor = (code: string) => SPECS[code]?.bg ?? '#2563EB';

export function GameIcon({ code }: { code: string }) {
  const s = SPECS[code] ?? { bg: 'var(--surface-2)', fg: 'var(--text)', kind: 'text' as const, glyph: '🎲' };
  const style = { '--gi-bg': s.bg, '--gi-fg': s.fg } as CSSProperties;
  return (
    <div className={`gi gi-k-${s.kind ?? "shape"}`} style={style} aria-hidden>
      {s.kind === 'card' ? <span className={'gi-card' + (s.red ? ' gi-red' : '')}>{s.glyph}</span>
        : s.kind === 'piece' ? <span className="gi-piece">{s.glyph}</span>
        : s.glyph}
    </div>
  );
}

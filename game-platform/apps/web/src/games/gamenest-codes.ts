/** GameNest game codes. Keep in sync with packages/shared/src/games/gamenest/index.ts. */
export const GAMENEST_CODES = [
  'chinesechess', 'go9', 'checkers', 'reversi', 'connect4', 'battleship',
  'blackjack', 'texas', 'liarsdice', 'liarsbar', 'bigtwo', 'hearts',
  'undercover', 'numberbomb', 'truthdare', 'flightchess',
  'game2048', 'minesweeper', 'sudoku', 'sheeptile', 'twentyfour',
  'davinci', 'doudizhu', 'drawguess', 'exploding-kittens', 'mahjong-cantonese', 'mahjong-sichuan',
  'monopoly', 'oldmaid', 'paodekuai', 'pool', 'quizrace', 'rummikub', 'sanguo', 'snakebattle',
  'suikabattle', 'tictactoe',
] as const;

const SET = new Set<string>(GAMENEST_CODES);

export function isGameNestCode(code: string): boolean {
  return SET.has(code);
}
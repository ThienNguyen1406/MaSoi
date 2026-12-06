import type { GameEngine } from '../../engine';
import { gn_chinesechess } from './games/chinesechess';
import { gn_go9 } from './games/go9';
import { gn_checkers } from './games/checkers';
import { gn_reversi } from './games/reversi';
import { gn_connect4 } from './games/connect4';
import { gn_battleship } from './games/battleship';
import { gn_blackjack } from './games/blackjack';
import { gn_texas } from './games/texas';
import { gn_liarsdice } from './games/liarsdice';
import { gn_liarsbar } from './games/liarsbar';
import { gn_bigtwo } from './games/bigtwo';
import { gn_hearts } from './games/hearts';
import { gn_undercover } from './games/undercover';
import { gn_numberbomb } from './games/numberbomb';
import { gn_truthdare } from './games/truthdare';
import { gn_flightchess } from './games/flightchess';
import { gn_game2048 } from './games/game2048';
import { gn_minesweeper } from './games/minesweeper';
import { gn_sudoku } from './games/sudoku';
import { gn_sheeptile } from './games/sheeptile';
import { gn_twentyfour } from './games/twentyfour';
import { gn_davinci } from './games/davinci';
import { gn_doudizhu } from './games/doudizhu';
import { gn_drawguess } from './games/drawguess';
import { gn_exploding_kittens } from './games/exploding-kittens';
import { gn_mahjong_cantonese } from './games/mahjong-cantonese';
import { gn_mahjong_sichuan } from './games/mahjong-sichuan';
import { gn_monopoly } from './games/monopoly';
import { gn_oldmaid } from './games/oldmaid';
import { gn_paodekuai } from './games/paodekuai';
import { gn_pool } from './games/pool';
import { gn_quizrace } from './games/quizrace';
import { gn_rummikub } from './games/rummikub';
import { gn_sanguo } from './games/sanguo';
import { gn_snakebattle } from './games/snakebattle';
import { gn_suikabattle } from './games/suikabattle';
import { gn_tictactoe } from './games/tictactoe';

/** GameNest games (Apache-2.0, vendored in ./vendor), keyed by Game Hub game code. */
export const GAMENEST_GAMES: Record<string, GameEngine> = {
  chinesechess: gn_chinesechess,
  go9: gn_go9,
  checkers: gn_checkers,
  reversi: gn_reversi,
  connect4: gn_connect4,
  battleship: gn_battleship,
  blackjack: gn_blackjack,
  texas: gn_texas,
  liarsdice: gn_liarsdice,
  liarsbar: gn_liarsbar,
  bigtwo: gn_bigtwo,
  hearts: gn_hearts,
  undercover: gn_undercover,
  numberbomb: gn_numberbomb,
  truthdare: gn_truthdare,
  flightchess: gn_flightchess,
  game2048: gn_game2048,
  minesweeper: gn_minesweeper,
  sudoku: gn_sudoku,
  sheeptile: gn_sheeptile,
  twentyfour: gn_twentyfour,
  davinci: gn_davinci,
  doudizhu: gn_doudizhu,
  drawguess: gn_drawguess,
  'exploding-kittens': gn_exploding_kittens,
  'mahjong-cantonese': gn_mahjong_cantonese,
  'mahjong-sichuan': gn_mahjong_sichuan,
  monopoly: gn_monopoly,
  oldmaid: gn_oldmaid,
  paodekuai: gn_paodekuai,
  pool: gn_pool,
  quizrace: gn_quizrace,
  rummikub: gn_rummikub,
  sanguo: gn_sanguo,
  snakebattle: gn_snakebattle,
  suikabattle: gn_suikabattle,
  tictactoe: gn_tictactoe,
};

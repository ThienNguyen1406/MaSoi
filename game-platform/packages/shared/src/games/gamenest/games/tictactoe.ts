import * as raw from '../vendor/tictactoe.cjs';
import { fromGameNest, type GameNestModule } from '../adapter';

const source = raw as unknown as GameNestModule;
const mod: GameNestModule = {
  ...source,
  playerView(state) {
    return { board: state.board.slice(), currentPlayer: state.currentPlayer, winner: state.winner };
  },
};

export const gn_tictactoe = fromGameNest(mod, {
  code: 'tictactoe', name: 'Cờ ca-rô 3×3', minPlayers: 2, maxPlayers: 2,
});

# Game Engine Contracts and Rules

## 1. Shared engine contract

```ts
export interface GameEngine<State, Action, PublicState, PrivateState> {
  createInitialState(config: unknown, seed?: string): State;
  validateAction(
    state: State,
    playerId: string,
    action: Action
  ): { ok: true } | { ok: false; code: string; message: string };
  applyAction(state: State, playerId: string, action: Action): State;
  getPublicState(state: State): PublicState;
  getPrivateState(state: State, playerId: string): PrivateState;
  getLegalActions?(state: State, playerId: string): Action[];
  checkOutcome(state: State): GameOutcome | null;
}

export interface GameOutcome {
  status: "WIN" | "DRAW";
  winnerIds: string[];
  scores?: Record<string, number>;
  reason: string;
}
```

Production implementation must use explicit validation errors, runtime schemas, deterministic tests and controlled state transitions. Randomness is generated server-side using a cryptographically secure source where appropriate.

## 2. UNO

Players: 2–4.

State: draw/discard piles, current color, current player, direction, private hands, penalty state if variant supports it, round status and score.

Actions: play card, draw, call UNO, challenge Wild Draw Four if enabled, pass/end turn when required.

MVP:
- Standard colors/numbers.
- Skip, Reverse, Draw Two, Wild, Wild Draw Four.
- Validate matching color/number/action.
- Validate chosen wild color.
- Define empty draw-pile behavior.
- Define whether drawing is mandatory or optional when a playable card exists.
- Define final-card UNO declaration and penalties.
- No stacking unless explicitly configured and tested.

Private state: each player sees only own hand. Public state exposes hand counts, top discard and turn.

Acceptance:
- Invalid card rejected.
- Out-of-turn action rejected.
- Other players' hands cannot be inspected.
- Shuffle is server-controlled.
- Reconnect restores authorized hand and public state.

## 3. Ludo

Players: 2–4.

State: board positions, token states, current player, dice outcome, safe cells, home lanes.

Actions: roll dice, move selected token, resign/leave per policy.

Freeze rules before coding:
- Dice value required to leave base.
- Extra roll on six.
- Consecutive six rule.
- Safe squares and capture.
- Exact roll to finish.
- Behavior when no legal move.

Dice are server-generated. Client sends intent to roll or token selection, never dice value.

## 4. Chess

Players: 2.

Use a mature rules library such as `chess.js` after checking current license, package compatibility and security.

Features:
- Legal moves.
- Check/checkmate/stalemate.
- Castling, en passant and promotion.
- Clocks with server timestamps.
- Resign, draw offer/accept and rematch.
- PGN/FEN export if required.

Server validates every move. Client board state is a projection, not authority. Define clock deadlines and reconnect behavior.

## 5. Caro / Gomoku

Players: 2.

Default:
- 15x15 board.
- Alternating turns.
- Five consecutive stones wins; explicitly define overline behavior.
- Draw when board full.
- Rematch and resign.

Freeze freestyle vs restricted rules. Do not silently mix Renju restrictions into standard Caro.

## 6. Ma sói / Werewolf

Players: 6–20.

Phases:
`LOBBY -> ROLE_ASSIGNMENT -> NIGHT -> NIGHT_RESOLUTION -> DAY -> DISCUSSION -> VOTING -> ELIMINATION -> WIN_CHECK -> GAME_OVER`

Requirements:
- Server assigns roles using server-side randomness.
- Roles are private.
- Wolf chat is private to wolf team.
- Night actions validated by role, phase and target eligibility.
- Voting and tie behavior explicit.
- Dead players cannot submit living-player actions.
- Host configures role composition before start.
- AFK/timeouts and host departure deterministic.
- Spectators receive public state only.
- Server checks win conditions after each resolution.

Start with a small documented role set; do not implement many advanced roles at once.

## 7. Cờ tỷ phú — original property-trading game

This is an original game in the broad property-trading genre, not a copy of Monopoly branding or protected assets.

Players: 2–6.

MVP phases:
1. Original board and property data.
2. Server dice and movement.
3. Buy or decline property.
4. Rent and payments.
5. Original event cards.
6. Bankruptcy and elimination.
7. Victory condition.

Later: trading, mortgages, auctions, jail-like mechanics and expanded cards/economy.

Create original rules, board positions, text, icons and artwork. Review legal rights before release.

## 8. Common requirements for every game

Define:
- rules version
- min/max players
- phases and transitions
- action schema
- validation matrix
- public/private state schema
- timeout behavior
- reconnect behavior
- leave/forfeit behavior
- win/draw conditions
- event/snapshot strategy
- unit and integration tests
- deterministic fixtures

## 9. Implementation order

1. Caro — validate room/realtime foundation.
2. UNO — validate hidden information and deck randomization.
3. Chess — integrate reviewed rules library.
4. Ludo — validate dice and multi-token state.
5. Ma sói — validate phase machine and private information.
6. Original property-trading game — largest rules/UX scope.

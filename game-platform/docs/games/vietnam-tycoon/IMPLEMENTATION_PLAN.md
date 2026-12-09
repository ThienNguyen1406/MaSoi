# Vietnam Tycoon — Implementation plan (Phase 1)

> Superseded: `monopoly` is now our own TypeScript engine (`packages/shared/src/games/monopoly/`) with a React board
> (`apps/web/src/games/monopoly/`). The GameNest module and renderer described below were removed.

## What already exists (reuse, do not rebuild)
- Engine: vendored GameNest `monopoly.cjs` (Apache-2.0), wrapped by `packages/shared/src/games/gamenest/adapter.ts`, `games/monopoly.ts` (round limit 30/50/80). Server authoritative: dice, rent, ownership.
- Supported actions: `roll`, `buy`, `skip_buy`, `build`, `end_turn`, `trade_offer/accept/decline/cancel`, jail, chance cards, tax.
- Auction: added as a `// Game Hub:` patch in `vendor/monopoly.cjs` (bid / auction_pass, 15 s clock, +8 s per bid). Mortgage: still not in the engine.
- Room, lobby, create/join, ready, chat, reactions, coins, auth, reconnect: Game Hub's `/room` and `GameRoom` DO. No new lobby or route is needed: `/games/vietnam-tycoon` would duplicate `/create` + `/room`.
- Renderer: `apps/web/public/gamenest/js/renderers/monopoly.js` (canvas, in an iframe), already restyled in candy colours with animal tokens.

## Renderer choice
Keep the canvas renderer and add a 2.5D isometric projection to it (an affine transform plus extruded tile sides and small building blocks). No Three.js: it adds ~150 KB gzip for a board that only needs a tilted look, and it hurts low-end phones.

## Scope proposed (smallest version that does the core job)
1. Vietnamese city names for the 22 lots, in 8 groups, plus Vietnamese names for stations and utilities (data map in the renderer and the engine wrapper; prices unchanged).
2. Isometric board: tilted board, tile thickness, houses and hotels drawn as blocks, a highlight on the landing tile.
3. Smoother token movement, step by step, and a dice tumble. Both respect `prefers-reduced-motion`.
4. A property card popup on tile tap (name, group, price, rent, house cost, owner).
5. A clearer trade dialog on top of the existing trade actions.
6. Mobile fit at 390×844 and 844×390, then build and test.

## Not doing (by default)
- New routes, packages, a lobby, a wallet or a chat: they already exist.
- Agent Teams: one owner of one renderer file, so parallel agents would collide on the same file.
- Mortgage UI: no engine support.

## API gaps
- Auction: done (engine + UI).
- Mortgage: engine change needed.

## Risks
- Isometric on a 360 px wide phone makes labels small. Mitigation: pinch-zoom/pan, and a property card on tap.
- Engine names live in vendored code. The rename is done in a `// Game Hub:` patch so the vendor script does not overwrite it.

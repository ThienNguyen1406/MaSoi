# Third-party notices

## chess.js 1.4.0 (BSD-2-Clause)
Used for chess move rules in packages/shared/src/games/chess.

```
Copyright (c) 2025, Jeff Hlywa (jhlywa@gmail.com)
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```

## GameNest @ 2088a9d (Apache-2.0)
https://github.com/absswds/GameNest. 35 games (server modules and browser renderers) are vendored in
`packages/shared/src/games/gamenest/vendor/` and `apps/web/public/gamenest/`. The full license text and
the upstream NOTICE are kept next to the code in both folders (`LICENSE`, `NOTICE`).

The added games include Da Vinci, Dou Dizhu, Draw & Guess, Exploding Kittens, Cantonese and Sichuan Mahjong,
Old Maid, Pao De Kuai, Pool, Quiz Race, Rummikub, Sanguo, Snake Battle, Suika Battle, and Tic-Tac-Toe.
Mahjong variants share one renderer; Suika Battle also uses the bundled Matter.js 0.19.0 runtime and its MIT
license in `apps/web/public/gamenest/vendor/`.

Modifications made for Game Hub: module paths changed to `.cjs`, a Vietnamese language option in
`lib/i18n.cjs`, Vietnamese game text, word lists and UI strings, player-leave and outcome handling,
and an iframe bridge (`apps/web/public/gamenest/bridge.js`, `play.html`) replacing the upstream room client.
Changed spots in vendored files are marked `// Game Hub:`.

## g-rtejaskumar/Monopoly-Board-Game @ 32e4d9c52fcfc1b3f1a1ff2d1291c88e8a527f3c
https://github.com/g-rtejaskumar/Monopoly-Board-Game. The Cờ tỷ phú rules, board data and cards in
`packages/shared/src/games/monopoly/` are ported from its `server/rooms.ts`, `src/game/boardData.ts` and
`src/game/cards.ts`, used with the author's permission, as stated by the project owner. The repository has no
licence file. Names and texts are translated to Vietnamese. The board itself is a DOM/CSS grid, tilted into a 2.5D diamond, written for
Game Hub. Only the 3D dice (`apps/web/src/games/monopoly/models.ts`) follow the source's dice face layout and
orientation maths (`src/three/models.tsx`), with the author's permission as stated by the project owner. Its board
art, Top Hat/Race Car/etc. tokens, logo and brand are not used.

## three 0.187.0 (MIT)
https://github.com/mrdoob/three.js. Copyright (c) 2010-2026 three.js authors. Renders the Cờ tỷ phú 3D dice
(`apps/web/src/games/monopoly/dice.ts`); loaded lazily, only when that game is opened. `@types/three` 0.187.0 (MIT) is a
dev dependency. No @react-three/fiber or drei: the scene is plain three.js.

## Tiến lên, Phỏm, Mậu binh, Ô ăn quan, Xì dách, Domino
Written for Game Hub from the traditional public rules. No third-party code or assets.

## uno-game-js (MIT)
https://github.com/nawawwow/uno-game-js. The UNO board UI in `apps/web/src/games/uno/` is adapted from its client
(card design, table layout, animations, synthesized sounds), translated to Vietnamese and wired to our server engine.
Copyright (c) 2026 ahmadmcer. Full license text: `apps/web/src/games/uno/LICENSE-uno-game-js`.

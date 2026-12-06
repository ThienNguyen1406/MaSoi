# Game UI direction: "bàn chơi dưới đèn"

Every board is a real object lying on a table under one warm lamp. The hub around it stays quiet
(light or dark per the user's system); the board is where all the colour, material and motion live.
One family, many materials: a player who opens Tiến lên then Cờ tướng should feel the same hands made both.

## Shared rules (every game)

- **One light source, top-left.** Highlights on the top-left edges, shadows fall bottom-right.
  Pieces, cards, dice and tiles get two shadows: a tight contact shadow and a soft drop
  (e.g. `0 1px 0 rgb(0 0 0/.35), 0 6px 14px rgb(0 0 0/.28)`). Boards get an inset rim so they read as trays.
- **Material per game**, chosen from the game's own world, drawn with CSS gradients / SVG only:
  felt (bài), lacquered wood (cờ tướng, ô ăn quan), kaya wood (cờ vây), plastic board (cá ngựa, nối 4),
  paper (sudoku, 24), night sky (party games). Subtle texture only (noise via layered gradients), never busy.
- **Playing cards look the same in every card game**: cream stock `#fffaf0`, 8px radius at normal size,
  rank + suit top-left and mirrored bottom-right, Georgia/serif rank, red `#c62828`, black `#1b1b1b`,
  face cards with a large suit + letter (no copied art). Backs: a fine diamond pattern in the game's accent colour.
- **Whose turn** is the most important information: the active player's seat/name gets an amber ring
  `#f2c14e` with a slow 1.6 s pulse (pulse off under `prefers-reduced-motion`), plus text "Lượt của bạn" when it is you.
  Your own seat is always at the bottom.
- **Motion only answers actions**: a piece slides to its square (180–260 ms, ease-out), a played card flies
  to the table, dice tumble (~600 ms) then settle, captured pieces fade/shrink. No idle animation apart from
  the turn pulse. Everything respects `prefers-reduced-motion` (jump to final state).
- **Legal-move hints**: when you select something, legal targets show a soft dot/ring; illegal taps do nothing
  (the server still validates).
- **Status line** above or below the board: one short Vietnamese sentence, e.g. "Lượt của bạn — đổ xúc xắc",
  "Đang chờ Bình…", plus the countdown when there is a deadline. No English, no Chinese.
- **Typography**: system font stack (no web fonts, no downloads); numbers `font-variant-numeric: tabular-nums`;
  ranks/scores may use Georgia. Sentence case, no ALL-CAPS labels.
- **Mobile first**: must fit and be playable at 375×667 without horizontal scroll; tap targets ≥ 44 px;
  scale up to a comfortable size on desktop (cap the board around 640 px).
- **Accessibility**: buttons are real `<button>`s with Vietnamese labels; visible focus ring; colour is never the
  only signal (add icons/labels for red/black, own/opponent).
- **Assets & licences**: Inspect the licensed or otherwise permitted sources explicitly named for the current
  integration task, and retain any required attribution. If sources contain duplicate games, include only one
  entry. Port gameplay into a server-authoritative `GameEngine`; validate client actions and generate randomness
  on the server. Build the board UI independently in Game Hub's lacquer-and-bronze identity rather than copying
  an upstream interface. Prefer CSS/SVG/emoji and do not download assets without permission.

## Palette anchors (pick per game, keep within these families)

| Use | Colours |
|---|---|
| Felt | `#1f6b43` / `#14502f` (green), `#2c2a6b` (indigo), `#5c1a2e` (wine) |
| Wood | `#e7c78f` / `#c99a5b` (light), `#6b4426` / `#3e2614` (dark) |
| Accents | amber `#f2c14e`, red `#d8352a`, blue `#2f7de1`, green `#2f9e55`, yellow `#f4c430` |
| Ink | `#1b1b1b`, cream `#fffaf0` |

## Where the code lives

- GameNest games run in an iframe: `apps/web/public/gamenest/` (`play.html`, `hub.css` shared frame,
  `style.css` vendored base, `themes/<key>.css` per game, `js/renderers/<key>.js`, `js/ui/*.js`).
- Own React boards: `apps/web/src/games/<code>/View.tsx` with a local CSS module.

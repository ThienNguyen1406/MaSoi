# Third-Party Source Audit

## 1. Purpose

Evaluate candidate repositories/packages as references or reusable components. A public GitHub repository is not automatically open-source or commercially reusable.

## 2. Candidate leads from initial research

These are leads, not approved dependencies. Re-check repository state, exact commit, LICENSE, dependency licenses, assets, security and actual execution before use.

| Project | Potential value | Initial disposition |
|---|---|---|
| `Sufyan-Farooq/TurnUp.io` | Multi-game product reference (UNO/Ludo/property game) | Reference only until explicit license/permission confirmed |
| `keyprocedure/real-time-uno` | UNO and Socket.IO flow | Verify LICENSE and dependencies |
| `Eldyn/uni` | UNO implementation/lobby concepts | Verify exact license and asset/dependency terms |
| `KoushikGit2024/LudoNeo` | Ludo UI/realtime reference | No reuse until license confirmed |
| `Venu277/ludo-online` | Basic Ludo reference | No reuse until license confirmed |
| `Alxrperez/werewolf-online` | Werewolf phase and role reference | No reuse until license confirmed |
| `benwal737/werewolf` | Next.js/Socket.IO Werewolf reference | No reuse until license confirmed |
| `dotnize/chessu` | Chess multiplayer reference | Candidate for code audit; verify MIT LICENSE at exact commit |
| `scheng20/gomoku-online` | Gomoku/Caro reference | No reuse until license confirmed |
| `boardgameio/boardgame.io` | Turn-based game framework | MIT project; evaluate need; do not casually combine with DO architecture |
| `colyseus/colyseus` | Realtime game framework | Not selected for Cloudflare-first architecture |

## 3. Required audit checklist

For each repository:
- [ ] Exact URL and commit SHA recorded.
- [ ] LICENSE exists and is recognized.
- [ ] License permits intended commercial use/modification.
- [ ] Copyright/notice obligations understood.
- [ ] Package dependency licenses reviewed.
- [ ] Fonts, icons, sounds, images and board assets separately licensed.
- [ ] Secrets scan completed.
- [ ] Dependency vulnerability scan completed.
- [ ] Build/tests run locally.
- [ ] Architecture fits Workers/DO or can be ported cleanly.
- [ ] Server-authoritative validation verified.
- [ ] Reconnect/recovery verified.
- [ ] Private-state leakage tested.
- [ ] Code quality reviewed.

## 4. License policy

- No LICENSE: treat as all rights reserved; do not copy, modify or distribute without permission.
- MIT/BSD/Apache: comply with notices/obligations; inspect dependencies and assets separately.
- GPL/AGPL: obtain legal review before combining with a closed/commercial product.
- CC0: verify code and included assets are actually covered and no third-party rights are implicated.
- README badge/owner statement is not a substitute for actual license file.

## 5. Recommended approach

1. Use established libraries for narrow tasks (e.g. chess rules).
2. Implement manageable game engines in-house (Caro, basic UNO).
3. Treat complete game repositories as references unless license and code audit approve reuse.
4. Avoid transplanting a complete app's auth, room and realtime layers.

## 6. Integration record — 2026-12-05

The project owner confirmed permission to inspect and adapt all four sources listed below. Gameplay was adapted to Game Hub's server-authoritative `GameEngine`; source multiplayer servers and room systems were not imported.

| Source snapshot | Disposition |
|---|---|
| [GameNest](https://github.com/absswds/GameNest) @ `2088a9d`, Apache-2.0 | Existing 21 games kept; 16 additional unique games integrated. Gomoku is omitted because Caro already covers that ruleset; other already-present codes stay single. |
| [gamehub24](https://github.com/HoangTran0410/gamehub24) @ `37ffe86` | Added Bầu cua, Nối điểm, Gunny Wars, Iro Karuta, Mê cung and Parabox. Its Caro, Chess, Nối 4, Mậu binh, Ô ăn quan, Phỏm, Tiến lên, UNO, Ma sói, Reversi, billiards, drawing/guessing, Exploding Kittens, Monopoly, poker, Ludo and Tic-Tac-Toe entries overlap existing or selected integrations and were omitted. YouTube is not a game. |
| [uno-game-js](https://github.com/nawawwow/uno-game-js) @ `17779cf`, MIT | No second UNO entry; its adapted board UI is already in `apps/web/src/games/uno/`. |
| [Ludo](https://github.com/Souma061/Ludo) @ `053b836` | Omitted as a duplicate board-race game: GameNest Flight Chess is already exposed as Cờ cá ngựa. |

The GameHub24 ports keep the core multiplayer loops and intentionally leave out some optional source features: Bầu cua power-ups, Gunny Wars' extended weapon/terrain systems, and some Maze extras. Parabox is a one-player room and currently has one nested puzzle chamber.

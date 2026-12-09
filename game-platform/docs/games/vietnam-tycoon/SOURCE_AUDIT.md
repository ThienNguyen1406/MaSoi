# Vietnam Tycoon — Source audit

Checked 2026-12-07 via the GitHub API and README files. The image files themselves were not opened.

| Repo | Licence | Stack | Can we reuse it? |
|---|---|---|---|
| chriskellet/monopoly | **none** | React 18, Vite, CSS 3D | No. Ideas only (CSS 3D board layout). Do not copy code. |
| g-rtejaskumar/Monopoly-Board-Game | **none** | React 19, Three.js, Node WS | No. Ideas only. Also a different stack (own WS server). |
| necessarylion/boardgames | MIT | Vue 3, Bun | Code is allowed with credit, but Vue does not fit our React app. Its company logos are third-party trademarks: do not use. |
| Dimitriuses/monopoly-forge | MIT | Phaser 3 | Allowed with credit. Uses US street names and Phaser, which we do not use. Ideas only. |

Decision: no code or assets are copied. Everything is written in-house. Board art is drawn procedurally (canvas/SVG), so no image licences are needed.

Update: the project owner states they got permission from the author of g-rtejaskumar/Monopoly-Board-Game. Its rules and data (not its UI or art) are now ported; see THIRD_PARTY_NOTICES.md.

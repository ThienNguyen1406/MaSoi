// Copy the selected GameNest games (Apache-2.0) into this repo.
// Usage: node scripts/vendor-gamenest.mjs <path to a GameNest checkout> [--force]
// Server modules -> packages/shared/src/games/gamenest/vendor/*.cjs (requires rewritten to explicit .cjs)
// Client renderers + shared UI -> apps/web/public/gamenest/
// Existing vendored files may contain Game Hub edits. The default keeps them; use --force only to refresh intentionally.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GAMES = [
  'chinesechess', 'go9', 'checkers', 'reversi', 'connect4', 'battleship',
  'blackjack', 'texas', 'liarsdice', 'liarsbar', 'bigtwo', 'hearts',
  'undercover', 'numberbomb', 'truthdare', 'flightchess',
  '2048', 'minesweeper', 'sudoku', 'sheeptile', 'twentyfour',
  'davinci', 'doudizhu', 'drawguess', 'exploding-kittens',
  'mahjong-cantonese', 'mahjong-sichuan', 'monopoly', 'oldmaid',
  'paodekuai', 'pool', 'quizrace', 'rummikub', 'sanguo', 'snakebattle',
  'suikabattle', 'tictactoe',
];
const EXTRA_SERVER = [
  'undercover-words', 'undercover-words-en', 'undercover-words-zh-1', 'undercover-words-zh-2',
  'drawguess-words', 'quizrace-diff-map', 'quizrace-mental', 'quizrace-q-a', 'quizrace-q-b',
  'quizrace-q-c', 'quizrace-q-d', 'quizrace-questions',
  'lib/hidden', 'lib/i18n', 'lib/game2048', 'lib/sudoku-gen', 'lib/bot-fallback', 'lib/zh-variants',
  'lib/mahjong-core', 'lib/pool-physics', 'lib/snooker', 'lib/sanguo-core',
];
const CLIENT_SHARED = ['style-utils.js', 'haptics.js', 'paodekuai-patterns.js', 'ui/motion.js', 'ui/cards.js', 'ui/segmented.js', 'ui/slider-steps.js', 'ui/sheet.js'];
const RENDERER_FOR = { 'mahjong-cantonese': 'mahjong', 'mahjong-sichuan': 'mahjong' };

const src = resolve(process.argv[2] ?? '');
if (!existsSync(join(src, 'games', 'connect4.js'))) throw new Error('pass the path of a GameNest checkout');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');
let written = 0;
// Files marked `// Game Hub:` hold our Vietnamese edits: never overwritten, even with --force (delete the file to re-vendor it).
const shouldWrite = (path) => !existsSync(path) || (force && !readFileSync(path, 'utf8').includes('// Game Hub:'));
const sha = execSync('git rev-parse --short HEAD', { cwd: src }).toString().trim();
const banner = `// Vendored from GameNest (https://github.com/absswds/GameNest) @ ${sha}, Apache-2.0.\n// Modified for Game Hub: CommonJS .cjs paths, Vietnamese text. See THIRD_PARTY_NOTICES.md.\n`;

const DTS = `// Untyped vendored GameNest module; the adapter checks the shape it uses.
declare const mod: Record<string, any>;
export = mod;
`;
const serverOut = join(root, 'packages/shared/src/games/gamenest/vendor');
for (const name of [...GAMES, ...EXTRA_SERVER]) {
  const from = join(src, 'games', name + '.js');
  const to = join(serverOut, name + '.cjs');
  mkdirSync(dirname(to), { recursive: true });
  if (shouldWrite(to)) {
    let code = readFileSync(from, 'utf8').replace(/require\((['"])(\.{1,2}\/[^'"]+?)(?:\.js)?\1\)/g, (_, q, p) => `require(${q}${p}.cjs${q})`);
    // This one server module imports a helper from GameNest's browser folder.
    if (name === 'paodekuai') code = code.replace("require('../public/js/paodekuai-patterns.cjs')", "require('./paodekuai-patterns.cjs')");
    writeFileSync(to, banner + code);
    written++;
  }
  const declaration = to.replace(/\.cjs$/, '.d.cts');
  if (shouldWrite(declaration)) { writeFileSync(declaration, DTS); written++; }
}

// Server-side helper imported by paodekuai.cjs after adapting the upstream path.
if (shouldWrite(join(serverOut, 'paodekuai-patterns.cjs'))) {
  cpSync(join(src, 'public/js/paodekuai-patterns.js'), join(serverOut, 'paodekuai-patterns.cjs'));
  written++;
}

const webOut = join(root, 'apps/web/public/gamenest');
mkdirSync(join(webOut, 'js/renderers'), { recursive: true });
if (shouldWrite(join(webOut, 'style.css'))) { cpSync(join(src, 'public/style.css'), join(webOut, 'style.css')); written++; }
for (const f of CLIENT_SHARED) {
  const to = join(webOut, 'js', f);
  if (shouldWrite(to)) { mkdirSync(dirname(to), { recursive: true }); cpSync(join(src, 'public/js', f), to); written++; }
}
for (const g of new Set(GAMES.map((name) => RENDERER_FOR[name] ?? name))) {
  const to = join(webOut, 'js/renderers', g + '.js');
  if (!shouldWrite(to)) continue;
  let code = readFileSync(join(src, 'public/js/renderers', g + '.js'), 'utf8');
  if (g === 'suikabattle') code = code.replace("'/vendor/matter.min.js'", "'/gamenest/vendor/matter.min.js'");
  writeFileSync(to, code);
  written++;
}
mkdirSync(join(webOut, 'vendor'), { recursive: true });
for (const f of ['matter.min.js', 'matter.LICENSE']) {
  const to = join(webOut, 'vendor', f);
  if (shouldWrite(to)) { cpSync(join(src, 'public/vendor', f), to); written++; }
}
for (const to of [join(webOut, 'LICENSE'), join(serverOut, 'LICENSE')]) {
  if (shouldWrite(to)) { cpSync(join(src, 'LICENSE'), to); written++; }
}
for (const to of [join(webOut, 'NOTICE'), join(serverOut, 'NOTICE')]) {
  if (shouldWrite(to)) { cpSync(join(src, 'NOTICE'), to); written++; }
}
console.log(`${force ? 'refreshed' : 'added missing files for'} ${GAMES.length} GameNest games @ ${sha} (${written} files written${force ? ', forced' : ', existing files kept'})`);

import { isGameNestCode } from '@/games/gamenest-codes';

/** Game Hub code → GameNest renderer file stem (keep in sync with public/gamenest/bridge.js). */
const RENDERER_KEY: Record<string, string> = {
  game2048: '2048',
  'mahjong-cantonese': 'mahjong',
  'mahjong-sichuan': 'mahjong',
};

const SHARED = [
  '/gamenest/bridge.js',
  '/gamenest/js/style-utils.js',
  '/gamenest/js/haptics.js',
  '/gamenest/js/sfx.js',
  '/gamenest/js/ui/motion.js',
  '/gamenest/js/ui/cards.js',
  '/gamenest/js/ui/segmented.js',
  '/gamenest/js/ui/slider-steps.js',
  '/gamenest/js/ui/sheet.js',
];

function link(rel: 'prefetch' | 'preload', href: string, as?: 'script' | 'style') {
  if (document.querySelector(`link[rel="${rel}"][href="${href}"]`)) return;
  const el = document.createElement('link');
  el.rel = rel;
  el.href = href;
  if (as) el.as = as;
  document.head.appendChild(el);
}

/** Warm static assets for a GameNest board while still in lobby / on game pick. */
export function prefetchGameNestAssets(gameCode: string): void {
  if (typeof document === 'undefined' || !isGameNestCode(gameCode)) return;
  const key = RENDERER_KEY[gameCode] ?? gameCode;
  link('prefetch', `/gamenest/play.html?game=${encodeURIComponent(gameCode)}`);
  link('preload', `/gamenest/js/renderers/${key}.js`, 'script');
  link('preload', `/gamenest/themes/${key}.css`, 'style');
  for (const href of SHARED) link('prefetch', href);
  if (gameCode === 'paodekuai') link('prefetch', '/gamenest/js/paodekuai-patterns.js');
  if (gameCode === 'pool' || gameCode === 'suikabattle') link('prefetch', '/gamenest/vendor/matter.min.js');
}
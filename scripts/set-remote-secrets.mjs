// Push AUTH_SECRET (fresh random) and the Google service-account secrets from .dev.vars to Cloudflare.
// GM_PASSWORD is not touched: set it yourself with `npx wrangler secret put GM_PASSWORD`.
// Values go through stdin and are never printed.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.includes('='))
  .map((l) => { const i = l.indexOf('='); let v = l.slice(i + 1); if (v.startsWith('"')) v = JSON.parse(v); return [l.slice(0, i), v]; }));
const secrets = { AUTH_SECRET: randomBytes(32).toString('base64url'), GOOGLE_SA_EMAIL: vars.GOOGLE_SA_EMAIL, GOOGLE_SA_KEY: vars.GOOGLE_SA_KEY };
for (const [k, v] of Object.entries(secrets)) {
  if (!v) { console.error(`Thiếu ${k} trong .dev.vars`); process.exit(1); }
  const r = spawnSync('npx', ['wrangler', 'secret', 'put', k], { input: v, encoding: 'utf8', shell: true });
  console.log(`${k}: ${r.status === 0 ? 'đã đặt' : 'LỖI ' + (r.stderr || r.stdout).split('\n').filter((l) => /error|✘/i.test(l)).join(' ')}`);
  if (r.status !== 0) process.exit(1);
}

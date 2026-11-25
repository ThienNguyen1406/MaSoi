// Usage: node scripts/set-google-key.mjs <path-to-service-account.json> [--remote]
// Writes GOOGLE_SA_EMAIL / GOOGLE_SA_KEY into .dev.vars (local). With --remote also runs `wrangler secret put`.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('Thiếu đường dẫn file JSON.'); process.exit(1); }
const sa = JSON.parse(readFileSync(file, 'utf8'));
if (!sa.client_email || !sa.private_key) { console.error('File không phải key service account.'); process.exit(1); }

const vals = { GOOGLE_SA_EMAIL: sa.client_email, GOOGLE_SA_KEY: JSON.stringify(sa.private_key) }; // JSON.stringify → one line with \n escapes
const lines = (existsSync('.dev.vars') ? readFileSync('.dev.vars', 'utf8') : '').split(/\r?\n/).filter((l) => l && !/^GOOGLE_SA_(EMAIL|KEY)=/.test(l));
for (const [k, v] of Object.entries(vals)) lines.push(`${k}=${v}`);
writeFileSync('.dev.vars', lines.join('\n') + '\n');
console.log(`Đã ghi .dev.vars cho ${sa.client_email}`);

if (flag === '--remote') {
  for (const [k, v] of [['GOOGLE_SA_EMAIL', sa.client_email], ['GOOGLE_SA_KEY', sa.private_key]]) {
    const r = spawnSync('npx', ['wrangler', 'secret', 'put', k], { input: v, stdio: ['pipe', 'inherit', 'inherit'], shell: true });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
}

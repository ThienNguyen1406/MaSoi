// Copies built-in handbook roles from so-tay/index.html → roles.json + worker bundle.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'public/so-tay/index.html'), 'utf8');
const m = html.match(/const ROLES = (\[[\s\S]*?\]);\s*\n\s*\/\/ Roles synced/);
if (!m) throw new Error('ROLES array not found in so-tay/index.html');
const roles = JSON.parse(m[1]);
writeFileSync(join(root, 'public/so-tay/roles.json'), JSON.stringify(roles));
const js = `// Auto from public/so-tay/roles.json (built-in sổ tay). Regenerate: node scripts/sync-sotay-roles.mjs
export default ${JSON.stringify(roles)};
`;
writeFileSync(join(root, 'src/sotay-roles-default.js'), js);
console.log(`Synced ${roles.length} handbook roles`);
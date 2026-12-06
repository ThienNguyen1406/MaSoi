/** One-off: writes SQL to seed an ADMIN user (run wrangler d1 execute --remote --file). Not for commit with secrets. */
import { writeFileSync } from 'node:fs';
import { hashPassword } from '../src/lib/password.ts';

const [username, password, displayName = 'Quản trị'] = process.argv.slice(2);
if (!username || !password) {
  console.error('Usage: node scripts/seed-admin-once.mjs <username> <password> [displayName]');
  process.exit(1);
}

const hash = await hashPassword(password);
const now = Date.now();
const id = `u_${crypto.randomUUID().replaceAll('-', '')}`;
const sql = `-- seed admin ${username}
INSERT INTO users (id, username, email, password_hash, account_type, role, created_at, updated_at)
VALUES ('${id}', '${username.replace(/'/g, "''")}', NULL, '${hash}', 'REGISTERED', 'ADMIN', ${now}, ${now});
INSERT INTO user_profiles (user_id, display_name, created_at, updated_at)
VALUES ('${id}', '${displayName.replace(/'/g, "''")}', ${now}, ${now});
`;
const out = new URL('../.admin-seed.sql', import.meta.url);
writeFileSync(out, sql);
console.log('Wrote', out.pathname);
console.log('user id:', id);
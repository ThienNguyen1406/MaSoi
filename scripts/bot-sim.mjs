// Simulates 10 players + the "log out and pick someone else's name" exploit against a running `wrangler dev`.
// Usage: node scripts/bot-sim.mjs [baseUrl]   (GM password read from .dev.vars, like test/smoke.mjs)
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] || 'http://127.0.0.1:8788';
const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STEP = 600; // slow enough to watch the GM dashboard update

// One "phone": its own cookie jar (ms_auth + ms_dev) and optional X-Pin.
function phone(label) {
  const jar = {};
  const self = { label, pin: null };
  const call = async (method, path, body) => {
    const cookie = Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + path, {
      method, headers: { 'content-type': 'application/json', cookie, ...(self.pin && { 'x-pin': self.pin }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const set of res.headers.getSetCookie()) { const [k, v] = set.split(';')[0].split('='); jar[k] = v; }
    let data; try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data };
  };
  Object.assign(self, { get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b) => call('PUT', p, b) });
  return self;
}

const gm = phone('GM');
if ((await gm.post('/api/gm/login', { username: vars.GM_USERNAME || 'admin', password: vars.GM_PASSWORD })).status !== 200) throw new Error('GM login failed');

// Make sure an open game has room for 10 more players.
let cur = (await gm.get('/api/gm/sessions/current')).data;
const roles = (await gm.get('/api/gm/roles')).data;
const byName = (n) => roles.find((r) => r.name === n)?.id;
if (!cur) {
  const s = (await gm.post('/api/gm/sessions', { name: 'Bot test', roles: [] })).data;
  cur = { session: s, roles: [] };
}
const sid = cur.session.id;
const plan = new Map(cur.roles.map((r) => [r.id, r.quantity]));
for (const [n, extra] of [['Dân Làng', 5], ['Ma Sói', 3], ['Tiên Tri', 1], ['Bảo Vệ', 1]]) {
  const id = byName(n);
  if (id) plan.set(id, (plan.get(id) || 0) + extra);
}
const config = [...plan].map(([roleId, quantity]) => ({ roleId, quantity }));
console.log('roles PUT', (await gm.put(`/api/gm/sessions/${sid}/roles`, { roles: config })).status);
if (cur.session.status === 'draft') await gm.post(`/api/gm/sessions/${sid}/open`);
console.log(`Game #${sid} "${cur.session.name}" open\n`);

// 1) Ten honest players, each on their own phone: pick name, pick a secret 3-digit code, draw a role.
const tag = Date.now().toString(36).slice(-3);
const bots = [];
console.log('— 10 người chơi thật nhận role —');
for (let i = 1; i <= 10; i++) {
  const b = phone(`Bot${String(i).padStart(2, '0')}-${tag}`);
  const reg = await b.post('/api/players/register', { emoji: '🤖', name: b.label });
  b.id = reg.data.id; b.playerLabel = reg.data.label;
  await b.post('/api/player/join');
  const code = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  await b.post('/api/player/pin', { pin: code });
  b.pin = code; b.code = code;
  const r = await b.post('/api/player/random');
  b.role = r.data?.assignment?.role_name || `(lỗi ${r.status}: ${r.data?.error})`;
  console.log(`  ${b.playerLabel.padEnd(22)} mã ${code}  → ${b.role}`);
  bots.push(b);
  await sleep(STEP);
}

// 2) The exploit: each bot logs out, then picks the NEXT bot's name to peek at that role.
console.log('\n— Mỗi bot thoát ra rồi chọn tên bot kế bên để xem role —');
let leaks = 0;
for (let i = 0; i < bots.length; i++) {
  const thief = bots[i], victim = bots[(i + 1) % bots.length];
  await thief.post('/api/logout');
  thief.pin = null;
  const r = await thief.post('/api/players/login', { id: victim.id });
  const st = r.status === 200 ? (await thief.get('/api/player/state')).data : null;
  const saw = st?.assignment?.role_name;
  if (saw) leaks++;
  console.log(`  ${thief.label} → chọn tên ${victim.label}: đăng nhập ${r.status}, ${saw ? '⚠ THẤY ROLE ' + saw : 'không có mã → không thấy role'}`);
  await sleep(STEP);
}

// 3) A brand-new phone picks every name in turn, guessing code 000 each time.
console.log('\n— Một máy lạ chọn lần lượt cả 10 tên, đoán bừa mã 000 —');
const stranger = phone('Máy lạ');
stranger.pin = '000';
let seen = 0;
for (const b of bots) {
  await stranger.post('/api/players/login', { id: b.id });
  if ((await stranger.get('/api/player/state')).data?.assignment) seen++;
}
leaks += seen;
console.log(`  Thấy role ${seen}/10 (chỉ khi đoán trúng mã của ai đó)`);

// 4) Owners come back: own name works, but the role stays hidden until the right code.
console.log('\n— Chủ thật quay lại tên mình —');
for (const b of bots.slice(0, 3)) {
  const login = await b.post('/api/players/login', { id: b.id });
  const noCode = (await b.get('/api/player/state')).data;
  b.pin = b.code;
  const withCode = (await b.get('/api/player/state')).data;
  console.log(`  ${b.label}: đăng nhập ${login.status}, chưa nhập mã → ${noCode.assignment ? noCode.assignment.role_name : 'ẩn role'}, nhập đúng mã → ${withCode.assignment?.role_name}`);
}

// 5) Someone holding Bot01's phone guesses codes: locked after 5 wrong tries (GM sees "Mở khóa mã").
console.log('\n— Cầm máy Bot01, đoán mã sai 5 lần —');
const b1 = bots[0];
let st;
for (let k = 0; k < 5; k++) {
  b1.pin = String((Number(b1.code) + 1 + k) % 1000).padStart(3, '0');
  st = (await b1.get('/api/player/state')).data;
}
b1.pin = b1.code;
const after = (await b1.get('/api/player/state')).data;
console.log(`  sau 5 lần sai: ${st.pin}; nhập lại mã đúng: ${after.pin} → role ${after.assignment ? 'hiện' : 'vẫn ẩn'} (quản trò phải bấm "Mở khóa mã")`);

console.log(`\nKết quả: ${leaks} lần lộ role.`);

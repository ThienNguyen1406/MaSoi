// Simulate 10 players in the current session (dev server must be running).
// Usage: node scripts/sim-players.mjs [baseUrl]   (default http://127.0.0.1:8787)
// Bots are named "Bot 01".."Bot 10" (reused on re-runs). Leaves the session open with every bot assigned,
// so the GM can continue by hand (start, death, Hóa Sói, end…).
import { readFileSync } from 'node:fs';

const B = process.argv[2] || 'http://127.0.0.1:8787';
const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.includes('='))
  .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const EMOJI = ['🤖', '👾', '🦾', '🛸', '🎃', '🧟', '🧛', '🧙', '🦉', '🐺'];
const WANT = [ // role name prefix → exact quantity (11 total; Tiên Tri turns random-only after the 2-request conflict but stays drawable).
  ['SÓI THƯỜNG', 2], ['SÓI TRI', 1], ['BẢO VỆ', 1], ['TIÊN TRI', 1], ['PHÙ THUỶ', 1], ['THỢ SĂN', 1], ['DÂN THƯỜNG', 2], ['SÁT THỦ', 1], ['TỬ TÙ', 1],
];

let pass = 0, fail = 0;
const check = (name, ok, info) => { ok ? pass++ : fail++; console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${ok || info === undefined ? '' : ' → ' + JSON.stringify(info).slice(0, 300)}`); };

function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p), cookie: () => cookie };
}

const gm = client();
check('GM login', (await gm.post('/api/gm/login', { username: vars.GM_USERNAME || 'admin', password: vars.GM_PASSWORD })).status === 200);
const allRoles = (await gm.get('/api/gm/roles')).data;
const id = (prefix) => allRoles.find((r) => r.name.startsWith(prefix))?.id;
const missing = WANT.filter(([p]) => !id(p)).map(([p]) => p);
if (missing.length) { console.log(`Thiếu role trong danh mục: ${missing.join(', ')}. Hãy bấm "Nhập role từ Trang tính/Drive" trước.`); process.exit(1); }
const wantRoles = WANT.map(([p, quantity]) => ({ roleId: id(p), quantity }));
let cur = (await gm.get('/api/gm/sessions/current')).data;
if (!cur) {
  check('tạo game "Giả lập 10 người"', (await gm.post('/api/gm/sessions', { name: 'Giả lập 10 người', roles: wantRoles })).status === 200);
  cur = (await gm.get('/api/gm/sessions/current')).data;
}
const sid = cur.session.id;
console.log(`Game #${sid} "${cur.session.name}" (${cur.session.status})`);

// GM realtime listener: counts messages while the bots play.
const gmMsgs = [];
const ws = new WebSocket(B.replace(/^http/, 'ws') + '/ws', { headers: { cookie: gm.cookie() } });
ws.onmessage = (e) => { if (e.data !== 'pong') gmMsgs.push(JSON.parse(e.data)); };
await new Promise((r) => { ws.onopen = r; setTimeout(r, 3000); });

// Role config: exactly WANT (roles already in the session but not in WANT keep their quantity).
const config = new Map(cur.roles.map((r) => [r.id, r.quantity]));
for (const w of wantRoles) config.set(w.roleId, w.quantity);
let r = await gm.put(`/api/gm/sessions/${sid}/roles`, { roles: [...config].map(([roleId, quantity]) => ({ roleId, quantity })) });
check('cấu hình role cho 10 người', r.status === 200, r);
if (cur.session.status === 'draft') check('mở game', (await gm.post(`/api/gm/sessions/${sid}/open`)).status === 200);
if (cur.session.status === 'playing') { console.log('Game đã bắt đầu chơi: người chơi không tự bốc role được nữa. Hãy kết thúc game rồi chạy lại.'); process.exit(1); }
if (cur.session.paused) check('game đang tạm dừng → tiếp tục', (await gm.post(`/api/gm/sessions/${sid}/resume`)).status === 200);
const totalQty = [...config.values()].reduce((a, b) => a + b, 0);

// 10 bots: reuse existing "Bot NN" profiles, else register.
const bots = [];
for (let i = 1; i <= 10; i++) {
  const name = `Bot ${String(i).padStart(2, '0')}`, c = client();
  const found = (await c.get('/api/players/lookup?q=' + encodeURIComponent(name))).data.find((p) => p.name === name);
  const res = found ? await c.post('/api/players/login', { id: found.id }) : await c.post('/api/players/register', { emoji: EMOJI[i - 1], name });
  c.player = res.data; bots.push(c);
}
check('10 bot đăng nhập', bots.every((b) => b.player?.id), bots.map((b) => b.player));
const joins = await Promise.all(bots.map((b) => b.post('/api/player/join')));
check('10 bot gửi yêu cầu tham gia', joins.every((x) => x.status === 200), joins.filter((x) => x.status !== 200));
// Re-runs: bots that already hold a role from an earlier run can't take part in the scripted scenario.
const already = (await gm.get('/api/gm/sessions/current')).data.members.filter((m) => m.assignment && bots.some((b) => b.player.id === m.player.id));
if (already.length) { console.log(`${already.length} bot đã có role từ lần chạy trước. Hãy tạo game mới rồi chạy lại.`); process.exit(1); }
check('GM duyệt tất cả', (await gm.post(`/api/gm/sessions/${sid}/members/approve-all`)).status === 200);

const [b1, b2, b3, b4, ...rest] = bots;
// Bot 01: request → approve
r = await b1.post('/api/player/request', { roleId: id('BẢO VỆ') });
check('Bot 01 xin Bảo Vệ (chờ duyệt)', r.data?.request?.status === 'pending', r);
const req1 = (await gm.get('/api/gm/sessions/current')).data.requests.find((q) => q.player.id === b1.player.id);
if (!req1) { console.log(`\n${pass} passed, ${fail + 1} failed (dừng: không thấy yêu cầu của Bot 01)`); process.exit(1); }
r = await gm.post(`/api/gm/requests/${req1.id}/approve`);
check('GM duyệt → Bot 01 nhận Bảo Vệ', r.status === 200 && r.data.assignment?.role_name.startsWith('BẢO VỆ'), r);
// Bot 02 + 03: same 1-stock role → conflict
await b2.post('/api/player/request', { roleId: id('TIÊN TRI') });
r = await b3.post('/api/player/request', { roleId: id('TIÊN TRI') });
check('Bot 02 + 03 cùng xin Tiên Tri → tranh chấp', r.data?.request?.status === 'conflict', r);
check('Bot 02 cũng bị tranh chấp', (await b2.get('/api/player/state')).data.request?.status === 'conflict');
// Bot 04: request → reject
await b4.post('/api/player/request', { roleId: id('SÁT THỦ') });
const req4 = (await gm.get('/api/gm/sessions/current')).data.requests.find((q) => q.player.id === b4.player.id);
check('GM từ chối yêu cầu Bot 04', (await gm.post(`/api/gm/requests/${req4.id}/reject`)).status === 200);

// Everyone without a role draws at the same moment.
const drawers = [b2, b3, b4, ...rest];
const draws = await Promise.all(drawers.map((b) => b.post('/api/player/random')));
check(`${drawers.length} bot bấm Ngẫu nhiên cùng lúc đều nhận role`, draws.every((x) => x.status === 200), draws.filter((x) => x.status !== 200));

// Invariants
const dash = (await gm.get('/api/gm/sessions/current')).data;
const assigned = dash.members.filter((m) => m.assignment);
check('10/10 người có role', assigned.length === 10, assigned.length);
check('không role nào vượt số lượng', dash.roles.every((x) => x.used <= x.quantity), dash.roles);
check('tổng role đã dùng = 10', dash.roles.reduce((a, x) => a + x.used, 0) === 10);
check(`còn lại ${totalQty - 10} role trong kho`, dash.stats.roleRemaining === totalQty - 10, dash.stats);
const states = await Promise.all(bots.map((b) => b.get('/api/player/state')));
check('mỗi bot thấy đúng role của mình', states.every((s, i) => s.data.assignment?.role_id === assigned.find((m) => m.player.id === bots[i].player.id).assignment.role_id));
check('Ngẫu nhiên bị khóa với người đã có role', states.every((s) => s.data.canDraw === false));
r = await b1.post('/api/player/random');
check('bấm Ngẫu nhiên lần 2 bị từ chối', r.status === 409, r);

await new Promise((res) => setTimeout(res, 1000));
ws.close();
// 3 popups: Bot 01, 02, 04. Bot 03's request triggers the conflict and cancels both, so there is nothing to approve.
check('GM nhận popup realtime cho 3 yêu cầu cần duyệt', gmMsgs.filter((m) => m.type === 'request_new').length === 3, gmMsgs.map((m) => m.type));
check('GM nhận cập nhật realtime khi bot vào game / nhận role', gmMsgs.filter((m) => m.type === 'changed').length >= 10);

console.log('\nKết quả chia role:');
for (const m of dash.members) console.log(`  ${m.player.label.padEnd(12)} → ${m.assignment?.role_name ?? '(chưa có)'}  [${m.assignment?.source ?? ''}]`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

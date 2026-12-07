// End-to-end smoke test against a running `wrangler dev` with a FRESH local D1 (no open session).
// Usage: node test/smoke.mjs [baseUrl]   (GM password read from .dev.vars)
import { readFileSync } from 'node:fs';
import { normName } from '../src/sheets.js';

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const vars = Object.fromEntries(readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));

let passed = 0;
const failures = [];
function check(name, cond, info) {
  if (cond) { passed++; console.log('  ok  ', name); } else { failures.push(name); console.log('  FAIL', name, info === undefined ? '' : JSON.stringify(info)); }
}

function client() {
  const jar = {}; // ms_auth + ms_dev, like a browser
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(BASE + path, {
      method, headers: { 'content-type': 'application/json', cookie, ...(self.pin && { 'x-pin': self.pin }) }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const set of res.headers.getSetCookie()) { const [k, v] = set.split(';')[0].split('='); jar[k] = v; }
    cookie = Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
  const self = {
    get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b) => call('PUT', p, b),
    patch: (p, b) => call('PATCH', p, b), del: (p) => call('DELETE', p), cookie: () => cookie,
  };
  return self;
}
// This game's 3-digit code: picked once, then sent as X-Pin on every call.
const pickPin = async (c, pin = '123') => { const r = await c.post('/api/player/pin', { pin }); c.pin = pin; return r; };

function openWs(c) {
  const msgs = [];
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws', { headers: { cookie: c.cookie() } });
  ws.onmessage = (e) => e.data !== 'pong' && msgs.push(e.data);
  const ready = new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  return { ws, msgs, ready };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Date.now().toString(36).slice(-4);

const gm = client();
check('GM login rejects wrong password', (await gm.post('/api/gm/login', { username: vars.GM_USERNAME || 'admin', password: 'nope' })).status === 401);
check('GM login', (await gm.post('/api/gm/login', { username: 'admin', password: vars.GM_PASSWORD })).status === 200);
check('/api/me is gm', (await gm.get('/api/me')).data.who === 'gm');

const roles = (await gm.get('/api/gm/roles')).data;
const R = Object.fromEntries(roles.map((r) => [r.name, r.id]));
// The Sheet sync may rename the seed (e.g. "SÓI CON 🐺"): find it by normalised name.
const soiCon = roles.find((r) => normName(r.name) === 'SÓI CON');
check('seed role Sói Con present', soiCon);
const createdRoles = []; // removed at the end so test roles don't pile up in the Roles tab
// Only Sói Con is seeded; create the other test roles (idempotent by name) via the API.
for (const [name, faction] of [['Dân Làng', 'villager'], ['Ma Sói', 'wolf'], ['Tiên Tri', 'villager'], ['Bảo Vệ', 'villager'], ['Phù Thủy', 'villager']]) {
  if (!R[name]) createdRoles.push(R[name] = (await gm.post('/api/gm/roles', { name, faction, difficulty: 'Dễ', timing: 'Ban đêm' })).data.id);
}
check('test roles ready', ['Dân Làng', 'Ma Sói', 'Tiên Tri', 'Bảo Vệ', 'Phù Thủy'].every((n) => R[n]));
check('role meta saved', (await gm.get('/api/gm/roles')).data.find((x) => x.id === R['Tiên Tri']).difficulty === 'Dễ');

let r = await gm.post('/api/gm/sessions', { name: 'Smoke ' + tag, roles: [
  { roleId: R['Dân Làng'], quantity: 2 }, { roleId: R['Ma Sói'], quantity: 1 }, { roleId: R['Tiên Tri'], quantity: 1 }, { roleId: R['Bảo Vệ'], quantity: 1 },
] });
check('create session', r.status === 200 && r.data.status === 'draft', r);
const sid = r.data.id;
check('second session → 409', (await gm.post('/api/gm/sessions', { name: 'x', roles: [] })).status === 409);
check('invalid faction → 400', (await gm.post('/api/gm/roles', { name: 'X', faction: 'alien' })).status === 400);

// players
const P = [];
for (let i = 1; i <= 4; i++) {
  const c = client();
  const reg = await c.post('/api/players/register', { emoji: '🐺', name: `P${i}-${tag}` });
  check(`register P${i}`, reg.status === 200 && reg.data.id, reg);
  c.id = reg.data.id; c.label = reg.data.label;
  P.push(c);
}
check('duplicate emoji gets suffix', P[1].label.includes('#'), P[1].label);
check('name > 40 chars → 400', (await client().post('/api/players/register', { emoji: '🐺', name: 'x'.repeat(41) })).status === 400);
check('empty emoji → 400', (await client().post('/api/players/register', { emoji: '  ', name: 'abc' })).status === 400);
check('lookup by name', (await P[0].get('/api/players/lookup?q=' + encodeURIComponent(`P1-${tag}`))).data.some((p) => p.id === P[0].id));
check('player login by id (any phone)', (await client().post('/api/players/login', { id: P[0].id })).status === 200);
check('join before open → 409', (await P[0].post('/api/player/join')).status === 409);

r = await gm.post(`/api/gm/sessions/${sid}/open`);
check('open session', r.data.status === 'open', r);
// Joining is approved automatically: nobody waits for the GM.
for (const p of P) check(`P? join → approved at once`, (await p.post('/api/player/join')).data?.status === 'approved');
check('join twice keeps one approved membership', (await P[0].post('/api/player/join')).data?.status === 'approved');
check('nobody left waiting for approval', (await gm.get('/api/gm/sessions/current')).data.members.every((m) => m.status === 'approved'));
check('approve-all has nothing to do', (await gm.post(`/api/gm/sessions/${sid}/members/approve-all`)).data.approved === 0);

// Per-game 3-digit code
check('state asks for a code first', (await P[0].get('/api/player/state')).data.pin === 'unset');
check('random without code → 403', (await P[0].post('/api/player/random')).status === 403);
check('code must be 3 digits', (await P[0].post('/api/player/pin', { pin: '12a' })).status === 400);
for (const p of P) check('pick code', (await pickPin(p)).status === 200);
check('code cannot be changed by the player', (await P[0].post('/api/player/pin', { pin: '999' })).status === 409);
check('right code → ok', (await P[0].get('/api/player/state')).data.pin === 'ok');

// websockets
const gmWs = openWs(gm);
const p2Ws = openWs(P[1]);
const p3Ws = openWs(P[2]);
await Promise.all([gmWs.ready, p2Ws.ready, p3Ws.ready]);
check('ws ping → pong', await new Promise((ok) => { gmWs.ws.addEventListener('message', (e) => e.data === 'pong' && ok(true)); gmWs.ws.send('ping'); setTimeout(() => ok(false), 2000); }));

// request → approve
r = await P[1].post('/api/player/request', { roleId: R['Bảo Vệ'] });
check('P2 request Bảo Vệ pending', r.data.request?.status === 'pending', r);
check('P2 cannot random with pending request', (await P[1].post('/api/player/random')).status === 409);
const dash = (await gm.get('/api/gm/sessions/current')).data;
check('dashboard lists pending request', dash.requests.length === 1 && dash.requests[0].player.id === P[1].id, dash.requests);
r = await gm.post(`/api/gm/requests/${dash.requests[0].id}/approve`);
check('GM approves request', r.status === 200 && r.data.assignment.role_name === 'Bảo Vệ', r);

// conflict on 1-stock Tiên Tri
r = await P[2].post('/api/player/request', { roleId: R['Tiên Tri'] });
check('P3 request Tiên Tri pending', r.data.request?.status === 'pending', r);
r = await P[3].post('/api/player/request', { roleId: R['Tiên Tri'] });
check('P4 request Tiên Tri → conflict', r.data.request?.status === 'conflict', r);
let st = (await P[2].get('/api/player/state')).data;
check('P3 request now conflict, can draw', st.request.status === 'conflict' && st.canDraw === true, st.request);
check('Tiên Tri still in stock', st.roles.find((x) => x.id === R['Tiên Tri']).remaining === 1);
// 2+ players asked for it at once → random-only: no more requests, but it stays in the game (random draws / GM)
check('Tiên Tri random-only after 2 requests', st.roles.find((x) => x.id === R['Tiên Tri']).randomOnly === true, st.roles);
r = await P[0].post('/api/player/request', { roleId: R['Tiên Tri'] });
check('request a random-only role → 409 RANDOM_ONLY', r.status === 409 && r.data.code === 'RANDOM_ONLY', r);
check('random-only role still counts as drawable', (await P[0].get('/api/player/state')).data.canDraw === true);

// out of stock
r = await P[2].post('/api/player/request', { roleId: R['Bảo Vệ'] });
check('request out-of-stock role → 409', r.status === 409 && r.data.code === 'OUT_OF_STOCK', r);

await sleep(300);
check('GM ws got request_new', gmWs.msgs.some((m) => JSON.parse(m).type === 'request_new'), gmWs.msgs);
check('P2 ws got assigned', p2Ws.msgs.some((m) => JSON.parse(m).type === 'assigned'), p2Ws.msgs);
check('P3 ws got conflict', p3Ws.msgs.some((m) => JSON.parse(m).type === 'conflict'), p3Ws.msgs);
check('GM ws got request_conflict', gmWs.msgs.some((m) => JSON.parse(m).type === 'request_conflict'), gmWs.msgs);
check('ws got changed', gmWs.msgs.some((m) => JSON.parse(m).type === 'changed'));

// random (after the request tests so it can't steal the 1-stock roles they use)
r = await P[0].post('/api/player/random');
check('P1 random', r.status === 200 && r.data.assignment?.source === 'random', r);
check('P1 random twice → 409', (await P[0].post('/api/player/random')).status === 409);

check('P3 random', (await P[2].post('/api/player/random')).status === 200);
check('P4 random', (await P[3].post('/api/player/random')).status === 200);

// pause blocks random
const p5 = client();
p5.id = (await p5.post('/api/players/register', { emoji: '🦊', name: `P5-${tag}` })).data.id;
await p5.post('/api/player/join');
await gm.post(`/api/gm/sessions/${sid}/members/${p5.id}/approve`);
await pickPin(p5);
check('pause', (await gm.post(`/api/gm/sessions/${sid}/pause`)).data.paused === true);
r = await p5.post('/api/player/random');
check('random while paused → 409', r.status === 409, r);
check('state canDraw false while paused', (await p5.get('/api/player/state')).data.canDraw === false);
check('resume', (await gm.post(`/api/gm/sessions/${sid}/resume`)).data.paused === false);

check('start game', (await gm.post(`/api/gm/sessions/${sid}/start`)).data.status === 'playing');
check('random after start → 409', (await p5.post('/api/player/random')).status === 409);

// death / revive
check('death', (await gm.post(`/api/gm/sessions/${sid}/members/${P[0].id}/life`, { life: 'dead' })).status === 200);
let cur = (await gm.get('/api/gm/sessions/current')).data;
check('stats dead=1', cur.stats.dead === 1, cur.stats);
check('undo death', (await gm.post(`/api/gm/sessions/${sid}/members/${P[0].id}/undo-death`)).data?.life === 'alive');
cur = (await gm.get('/api/gm/sessions/current')).data;
check('undo: dead=0, revived=0', cur.stats.dead === 0 && cur.stats.revived === 0, cur.stats);
check('undo when alive → 409', (await gm.post(`/api/gm/sessions/${sid}/members/${P[0].id}/undo-death`)).status === 409);
check('death again', (await gm.post(`/api/gm/sessions/${sid}/members/${P[0].id}/life`, { life: 'dead' })).status === 200);
check('revive', (await gm.post(`/api/gm/sessions/${sid}/members/${P[0].id}/life`, { life: 'revived' })).status === 200);
cur = (await gm.get('/api/gm/sessions/current')).data;
check('stats revived=1, role kept', cur.stats.revived === 1 && cur.members.find((m) => m.player.id === P[0].id).assignment, cur.stats);

// transform
const p3Before = cur.members.find((m) => m.player.id === P[2].id).assignment.role_name;
const usedBefore = cur.roles.find((x) => x.name === p3Before).used;
r = await gm.post(`/api/gm/sessions/${sid}/members/${P[2].id}/transform`);
check('transform → Sói Con', r.status === 200 && r.data.assignment.role_name === soiCon?.name, r);
// The end dialog suggests winners from each member's current role faction.
const turned = (await gm.get('/api/gm/sessions/current')).data.members.find((m) => m.player.id === P[2].id);
check('transformed player counts as Phe Sói', r.data.assignment.role_faction === 'wolf' && turned?.assignment?.role_faction === 'wolf', turned);
cur = (await gm.get('/api/gm/sessions/current')).data;
check('Sói Con auto-added to stock', cur.roles.find((x) => x.id === soiCon?.id)?.quantity === 1, cur.roles);
check('old role stock released', cur.roles.find((x) => x.name === p3Before).used === usedBefore - 1);

// late add
r = await gm.post(`/api/gm/sessions/${sid}/assign`, { playerId: p5.id, roleId: R['Phù Thủy'] });
check('late add without stock → 409 OUT_OF_STOCK', r.status === 409 && r.data.code === 'OUT_OF_STOCK', r);
r = await gm.post(`/api/gm/sessions/${sid}/assign`, { playerId: p5.id, roleId: R['Phù Thủy'], increase: true });
check('late add with increase', r.status === 200 && r.data.assignment.role_name === 'Phù Thủy', r);

// Hóa Sói Thường was dropped: only Hóa Sói (→ Sói Con) is left
check('Hóa Sói Thường removed → 400', (await gm.post(`/api/gm/sessions/${sid}/members/${p5.id}/transform`, { to: 'soi-thuong' })).status === 400);
check('unknown transform target → 400', (await gm.post(`/api/gm/sessions/${sid}/members/${p5.id}/transform`, { to: 'x' })).status === 400);

// replace P4 with a brand-new player
cur = (await gm.get('/api/gm/sessions/current')).data;
const p4Role = cur.members.find((m) => m.player.id === P[3].id).assignment.role_name;
const usedTotal = cur.stats.roleUsed;
r = await gm.post(`/api/gm/sessions/${sid}/members/${P[3].id}/replace`, { emoji: '🦉', name: `New-${tag}` });
check('replace', r.status === 200 && r.data.assignment.role_name === p4Role && r.data.assignment.source === 'replace', r);
const newId = r.data.player?.id;
cur = (await gm.get('/api/gm/sessions/current')).data;
check('replace keeps stock', cur.stats.roleUsed === usedTotal, cur.stats);
check('old player left', cur.members.find((m) => m.player.id === P[3].id).status === 'left');

// Role hidden without the code; 5 wrong tries lock it until the GM resets it.
const thief = client(); // another phone picks P2's name: logs in, but sees no role
check('other phone picks P2 name → logged in', (await thief.post('/api/players/login', { id: P[1].id })).status === 200);
st = (await thief.get('/api/player/state')).data;
check('…but role hidden without the code', st.pin === 'need' && st.assignment === null && st.request === null, st);
P[1].pin = null;
st = (await P[1].get('/api/player/state')).data;
check('no code → role hidden', st.pin === 'need' && st.assignment === null && st.request === null, st);
P[1].pin = '000';
for (let i = 1; i <= 4; i++) await P[1].get('/api/player/state');
st = (await P[1].get('/api/player/state')).data;
check('5 wrong codes → locked, role hidden', st.pin === 'locked' && st.assignment === null, st);
P[1].pin = '123';
check('right code after lock still refused', (await P[1].get('/api/player/state')).data.pin === 'locked');
check('GM sees code locked', (await gm.get('/api/gm/sessions/current')).data.members.find((m) => m.player.id === P[1].id).pin === 'locked');
check('GM resets code', (await gm.post(`/api/gm/sessions/${sid}/members/${P[1].id}/reset-pin`)).status === 200);
check('player picks a new code', (await pickPin(P[1], '456')).status === 200);
check('new code shows role', (await P[1].get('/api/player/state')).data.assignment?.role_name === 'Bảo Vệ');

// end
check('end needs members', (await gm.post(`/api/gm/sessions/${sid}/end`, { winnerFaction: 'villager', winnerIds: [], mvpId: 999999, bonusIds: [P[0].id] })).status === 400);
check('bonus must be members', (await gm.post(`/api/gm/sessions/${sid}/end`, { winnerFaction: 'villager', winnerIds: [], mvpId: P[0].id, bonusIds: [999999] })).status === 400);
r = await gm.post(`/api/gm/sessions/${sid}/end`, { winnerFaction: 'villager', winnerIds: [P[0].id, P[1].id], mvpId: P[0].id, bonusIds: [P[1].id, P[2].id], judgeIds: [P[1].id, P[2].id] });
check('end session', r.status === 200 && r.data.status === 'ended', r);

const h1 = (await P[0].get('/api/player/history')).data;
check('P1 history shows role, won, mvp', h1[0]?.session_id === sid && h1[0].role_name && h1[0].won && h1[0].mvp && !h1[0].bonus, h1);
const h4 = (await gm.get(`/api/gm/players/${P[3].id}/history`)).data;
check('P4 history: left', h4[0]?.left === true && h4[0].role_name === p4Role, h4);
const hNew = (await gm.get(`/api/gm/players/${newId}/history`)).data;
check('replacement history has role', hNew[0]?.role_name === p4Role, hNew);
st = (await P[0].get('/api/player/state')).data;
check('state after end hides role', st.session === null && st.assignment === null, st);

const detail = (await gm.get(`/api/gm/sessions/${sid}`)).data;
check('detail: winners, mvp, bonus, judges, events', detail.winners.length === 2 && detail.mvp.id === P[0].id
  && detail.bonus.map((p) => p.id).sort().join() === [P[1].id, P[2].id].sort().join() && detail.judges.length === 2
  && ['death', 'undo_death', 'revive', 'transform', 'replace', 'late_add', 'conflict', 'pause', 'resume', 'end'].every((t) => detail.events.some((e) => e.type === t)),
  detail.events.map((e) => e.type));
const list = (await gm.get(`/api/gm/sessions?playerId=${P[0].id}`)).data;
check('sessions list filter by player', list.some((s) => s.id === sid && s.player_count >= 5), list);
check('last-config', (await gm.get('/api/gm/sessions/last-config')).data.length >= 4);

// second match: Bonus is optional
r = await gm.post('/api/gm/sessions', { name: 'Smoke no-bonus ' + tag, roles: [{ roleId: R['Dân Làng'], quantity: 1 }] });
const sid2 = r.data.id;
await gm.post(`/api/gm/sessions/${sid2}/open`);
await P[0].post('/api/player/join');
await gm.post(`/api/gm/sessions/${sid2}/members/approve-all`);
check('Solo thắng cá nhân: 0 người → 400', (await gm.post(`/api/gm/sessions/${sid2}/end`, { winnerFaction: 'solo', winnerIds: [], mvpId: P[0].id })).status === 400);
check('Không rõ thắng cá nhân: 2 người → 400', (await gm.post(`/api/gm/sessions/${sid2}/end`, { winnerFaction: 'unknown', winnerIds: [P[0].id, P[2].id], mvpId: P[0].id })).status === 400);
check('end without MVP → 400',(await gm.post(`/api/gm/sessions/${sid2}/end`, { winnerFaction: 'villager', winnerIds: [] })).status === 400);
r = await gm.post(`/api/gm/sessions/${sid2}/end`, { winnerFaction: 'villager', winnerIds: [P[0].id], mvpId: P[0].id });
check('end without Bonus', r.status === 200, r);
const d2 = (await gm.get(`/api/gm/sessions/${sid2}`)).data;
check('detail: no Bonus', d2.bonus.length === 0 && d2.judges.length === 0 && d2.mvp?.id === P[0].id, d2);
check('history: mvp, no bonus', (await P[0].get('/api/player/history')).data.find((x) => x.session_id === sid2)?.bonus === false);

// delete game: gone from list, detail 404, player history drops it
check('delete game', (await gm.del(`/api/gm/sessions/${sid2}`)).status === 200);
check('delete again (stale list) → ok', (await gm.del(`/api/gm/sessions/${sid2}`)).status === 200);
check('deleted game → 404',(await gm.get(`/api/gm/sessions/${sid2}`)).status === 404);
check('deleted game not in list', !(await gm.get('/api/gm/sessions')).data.some((s) => s.id === sid2));
check('deleted game not in player history', !(await P[0].get('/api/player/history')).data.some((x) => x.session_id === sid2));

// lock → 401
await gm.patch(`/api/gm/players/${P[1].id}`, { locked: true });
check('locked player → 401', (await P[1].get('/api/player/state')).status === 401);
check('unauthenticated gm → 401', (await client().get('/api/gm/players')).status === 401);

// cleanup: test roles this run created (soft delete; past games keep their history)
for (const id of createdRoles) await gm.del(`/api/gm/roles/${id}`);
check('test roles removed', !(await gm.get('/api/gm/roles')).data.some((r) => createdRoles.includes(r.id)));

for (const w of [gmWs, p2Ws, p3Ws]) w.ws.close();
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? ': ' + failures.join('; ') : ''}`);
process.exit(failures.length ? 1 : 0);

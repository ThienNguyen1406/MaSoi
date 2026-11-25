// 10 test bots ("TestBot 01".."TestBot 10") that act like real players, so the GM can test the admin page by hand.
// Usage: node scripts/bots.mjs [baseUrl] [minutes] [same]   (default http://127.0.0.1:8787, 15 minutes)
//   same: TestBot 01–03 all request the SAME role (one with the fewest copies left) to test duplicate requests / conflicts.
// The bots wait for the GM to open a game, ask to join, and once the GM approves them:
//   TestBot 01–03 request a role (→ GM approves / rejects in the admin page); a rejected or conflicting bot then draws;
//   TestBot 04–10 draw a random role.
// Missing bots register themselves like real players (creates their Profile rows). Stops when every bot has a role,
// the game ends, or time runs out.
const B = process.argv[2] || 'http://127.0.0.1:8787';
const until = Date.now() + Number(process.argv[3] || 15) * 60e3;
const NAMES = Array.from({ length: 10 }, (_, i) => `TestBot ${String(i + 1).padStart(2, '0')}`);
const EMOJI = ['🐲', '🦄', '🐙', '🦊', '🐼', '🦁', '🐸', '🐧', '🦋', '🐝'];
const REQUESTERS = 3;
const SAME = process.argv[4] === 'same';
let shared = null; // the role all requesters ask for in "same" mode
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toLocaleTimeString('vi-VN'), ...a);

function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b) };
}

const bots = [];
for (const [i, name] of NAMES.entries()) {
  const c = client();
  const found = (await c.get('/api/players/lookup?q=' + encodeURIComponent(name))).data?.find((p) => p.name === name);
  // Missing bot: register like a real player on the player page (no admin login needed).
  const r = found ? await c.post('/api/players/login', { id: found.id }) : await c.post('/api/players/register', { emoji: EMOJI[i], name });
  if (!found && r.status === 200) log(`Đăng ký mới ${r.data.label || name}`);
  if (r.status !== 200) { console.log(`${name} không đăng nhập được:`, r.data); process.exit(1); }
  Object.assign(c, { name, label: r.data.label || name, requester: i < REQUESTERS, joined: null, requested: null, approved: false, done: false });
  bots.push(c);
}
log(`10 bot đã đăng nhập: ${bots.map((b) => b.label).join(', ')}`);

// pause mode: a slow, watchable duplicate-request demo. TestBot 04–10 draw first; then 01 requests role X and
// the bots wait PAUSE s (GM sees the request); 02 requests X too (→ conflict, X random-only) and they wait again;
// 03 requests X (refused); 01–03 then draw. Usage: node scripts/bots.mjs <url> <minutes> pause [pauseSeconds=30]
if (process.argv[4] === 'pause') {
  const PAUSE = Number(process.argv[5] || 30) * 1000;
  const countdown = async (what) => { log(`⏸ Tạm dừng ${PAUSE / 1000} giây: ${what}`); await sleep(PAUSE); log('▶ Tiếp tục'); };
  let s;
  for (let said = false; ; await sleep(2000)) {
    s = (await bots[0].get('/api/player/state')).data;
    if (s?.session?.status === 'open') break;
    if (!said) { log('Chờ quản trò mở game…'); said = true; }
    if (Date.now() > until) { log('Hết thời gian chờ.'); process.exit(0); }
  }
  for (const b of bots) await b.post('/api/player/join');
  log(`10 bot đã vào "${s.session.name}" (tự động được duyệt)`);
  for (const b of bots.slice(3)) {
    await sleep(1500);
    const r = await b.post('/api/player/random');
    log(`${b.label} bốc ngẫu nhiên →`, r.data?.assignment?.role_name ?? `lỗi: ${r.data?.error}`);
  }
  s = (await bots[0].get('/api/player/state')).data;
  const x = s.roles.filter((r) => r.remaining > 0 && !r.randomOnly).sort((a, z) => a.remaining - z.remaining)[0];
  if (!x) { log('Không còn role nào để xin.'); process.exit(0); }
  const ask = async (b) => {
    const r = await b.post('/api/player/request', { roleId: x.id });
    const st = r.data?.request?.status;
    log(`${b.label} xin ${x.name} →`, st === 'pending' ? 'chờ quản trò duyệt' : st === 'conflict' ? 'TRANH CHẤP (xin trùng)' : `bị từ chối: ${r.data?.error}`);
  };
  await ask(bots[0]);
  await countdown(`xem yêu cầu của ${bots[0].label} ở mục "Yêu cầu role" (đừng bấm Duyệt để thấy cảnh xin trùng)`);
  await ask(bots[1]);
  await countdown(`xem kết quả xin trùng: yêu cầu biến mất, ${x.name} chỉ còn bốc ngẫu nhiên (🎲)`);
  await ask(bots[2]);
  for (const b of bots.slice(0, 3)) {
    await sleep(2000);
    const st = (await b.get('/api/player/state')).data;
    if (st.assignment) { log(`${b.label} đã có role ${st.assignment.role_name}`); continue; }
    const r = await b.post('/api/player/random');
    log(`${b.label} bốc ngẫu nhiên →`, r.data?.assignment?.role_name ?? `lỗi: ${r.data?.error}`);
  }
  log('Xong kịch bản. Bạn tiếp tục thao tác ở trang quản trị.');
  process.exit(0);
}

let waiting = false;
while (Date.now() < until) {
  for (const b of bots) {
    const s = (await b.get('/api/player/state')).data;
    if (!s?.session || !['open', 'playing'].includes(s.session.status)) {
      if (!waiting) { log('Chờ quản trò mở game…'); waiting = true; }
      break;
    }
    waiting = false;
    const sid = s.session.id;
    if (b.joined !== sid) { // new game: reset per-game memory
      Object.assign(b, { joined: sid, requested: null, approved: false, done: false });
      const r = await b.post('/api/player/join');
      log(`${b.label} xin vào "${s.session.name}"`, r.status === 200 ? '' : `(lỗi ${r.status}: ${r.data?.error})`);
      continue;
    }
    if (s.assignment) { if (!b.done) { b.done = true; log(`${b.label} nhận role ${s.assignment.role_name} (${s.assignment.source})`); } continue; }
    if (s.membership?.status === 'approved' && !b.approved) { b.approved = true; log(`${b.label} đã được duyệt vào game`); }
    if (s.request?.status === 'conflict' && b.requested !== 'conflict-seen') { b.requested = 'conflict-seen'; log(`${b.label}: tranh chấp role ${s.request.role_name} → sẽ bốc ngẫu nhiên`); }
    if (!s.canDraw) continue;
    if (b.requester && !b.requested) {
      const open = s.roles.filter((r) => r.remaining > 0);
      const pick = SAME ? (shared ||= [...open].sort((a, z) => a.remaining - z.remaining)[0]) : open[Math.floor(Math.random() * open.length)];
      if (SAME && b === bots[0]) log(`Kịch bản xin trùng: cả 3 bot xin ${pick.name} (còn ${pick.remaining})`);
      const r = await b.post('/api/player/request', { roleId: pick.id });
      b.requested = pick.name;
      log(`${b.label} xin role ${pick.name} →`, r.status === 200 ? (r.data?.request?.status === 'conflict' ? 'tranh chấp' : 'chờ quản trò duyệt') : `lỗi ${r.status}: ${r.data?.error}`);
    } else {
      if (b.requested && b.requested !== 'conflict-seen' && s.request?.status === 'rejected') log(`${b.label}: quản trò từ chối ${b.requested} → bốc ngẫu nhiên`);
      const r = await b.post('/api/player/random');
      if (r.status !== 200) log(`${b.label} bốc ngẫu nhiên lỗi ${r.status}: ${r.data?.error}`);
    }
  }
  const s = bots[0].joined && (await bots[0].get('/api/player/state')).data;
  if (bots.every((b) => b.done)) { log('Cả 10 bot đã có role. Bot dừng; bạn tiếp tục thao tác ở trang quản trị.'); break; }
  if (bots[0].joined && !s?.session) { log('Game đã kết thúc. Bot dừng.'); break; }
  await sleep(2000);
}
if (Date.now() >= until) log('Hết thời gian chạy bot.');

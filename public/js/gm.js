import { api, connectWs, coalesce, onUnauthorized } from './api.js';
import { apiGet, apiGetSWR, cacheForget } from './apicache.js';
import { initVoice } from './voice.js';
import { roleListText } from './rolelist.js';
import {
  h, toast, openModal, confirmDialog, roleCard, factionChip, play, soundToggle, musicToggle, historyList,
  norm, fmtDate, lsGet, lsSet, podium, poster, hallOfFame, openHandbook, isHowToHeading, rankedPlayers, rankTier, cup, loadingBox, FACTIONS, FACTION_KEYS, birthdayPopup, rulesModal,
} from './ui.js';

const $ = (id) => document.getElementById(id);
const main = $('main');
// Role name without accents/emoji: "SÓI CON 🐺" → "soi con", "BÁN SÓI 🧟" → "ban soi".
const roleKey = (n) => norm(n).replace(/[^a-z ]/g, '').replace(/ +/g, ' ').trim();
const enc = encodeURIComponent;

let roles = [];          // catalog (non-deleted)
let tab = lsGet('ms_gm_tab') || 'session';
let ws = null;

const btn = (label, kind, onclick, extra = {}) =>
  h('button', { type: 'button', class: `btn ${kind ? 'btn-' + kind : ''} ${extra.sm ? 'btn-sm' : ''}`, onclick, disabled: !!extra.disabled, title: extra.title }, label);

/** Run an async action from a button: disables it meanwhile, swallows already-toasted errors. */
async function run(b, fn) {
  if (b) { b.disabled = true; b.classList.add('is-loading'); }
  try { await fn(); } catch (e) { console.warn(e); } finally {
    if (b) {
      b.classList.remove('is-loading');
      if (b.isConnected) b.disabled = false;
    }
  }
}

const STATUS_LABEL = { draft: 'Nháp', open: 'Đang mở', playing: 'Đang chơi', ended: 'Đã kết thúc' };
const LIFE_LABEL = { alive: 'Sống', dead: 'Đã chết', revived: 'Hồi sinh' };

// ---------- auth / boot ----------
onUnauthorized(() => { ws?.close(); ws = null; renderLogin(); });

async function boot() {
  const r = await api('/me', { quiet: true }).catch(() => ({ who: null }));
  if (r.who === 'gm' || r.who === 'assist') startGm(r.who); else renderLogin();
  birthdayPopup();
}

function renderLogin() {
  setPendingBadge(0);
  $('gmbar').hidden = true; $('tabs').hidden = true;
  const u = h('input', { class: 'input', name: 'username', autocomplete: 'username', placeholder: 'admin', required: true });
  const p = h('input', { class: 'input', name: 'password', type: 'password', autocomplete: 'current-password', placeholder: 'Mật khẩu quản trò', required: true });
  const sb = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Đăng nhập');
  main.replaceChildren(h('form', { class: 'gm-login fields', onsubmit: (e) => {
    e.preventDefault();
    run(sb, async () => { const r = await api('/gm/login', { method: 'POST', body: { username: u.value.trim(), password: p.value } }); startGm(r.who); });
  } }, h('h1', {}, 'Quản trò'), h('label', { class: 'field' }, h('span', {}, 'Tài khoản'), u), h('label', { class: 'field' }, h('span', {}, 'Mật khẩu'), p), sb));
  u.focus();
}

// who: 'gm' | 'assist'. The assistant GM (quản trò phụ) only gets the Game tab; the server enforces the same limit.
let role = 'gm';
const voice = initVoice();
async function startGm(who = 'gm') {
  role = who;
  document.querySelector('.brand small').textContent = who === 'assist' ? 'Quản trò phụ' : 'Quản trò';
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => { b.hidden = who === 'assist' && !['session', 'room'].includes(b.dataset.tab); });
  $('btn-assist-pw').hidden = who !== 'gm';
  $('gmbar').hidden = false; $('tabs').hidden = false;
  try {
    const raw = lsGet('ms_gm_roles');
    if (raw) roles = JSON.parse(raw);
  } catch { /* corrupt copy */ }
  switchTab(tab);
  voice.setAvailable(true);
  loadRoles();
  ws ||= connectWs(onMsg, (up) => {
    $('conn').classList.toggle('off', !up);
    $('conn').title = up ? 'Đã kết nối realtime' : 'Mất kết nối, đang thử lại…';
  });
}

function onMsg(m) {
  voice.onMsg(m);
  if (m.type === 'voice' || m.type === 'room') return;
  if (m.type === 'request_new') {
    toast(`${m.playerLabel} xin role ${m.roleName}`, 'alert', 8000);
    play('alert');
  } else if (m.type === 'request_conflict') {
    const who = (m.playerLabels || []).join(', ');
    toast(`Tranh chấp role ${m.roleName}: ${who} cùng xin — yêu cầu đã hủy, role chỉ còn bốc ngẫu nhiên (🎲).`, 'warn', 8000);
    play('alert');
  }
  refreshDash();
}

async function loadRoles() {
  try {
    roles = await apiGet('/gm/roles', { ttlMs: 90_000, persist: true });
    lsSet('ms_gm_roles', JSON.stringify(roles));
    if (tab === 'roles' && rolesRepaint) rolesRepaint();
  } catch { /* giữ bản cache */ }
}
let rolesRepaint = null;

soundToggle($('btn-sound'));
musicToggle($('btn-music'));
$('btn-rules').addEventListener('click', rulesModal);
// Main GM only: set the assistant GM's password (stored hashed in D1; every assistant logged in now has to log in again).
$('btn-assist-pw').addEventListener('click', () => {
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', minlength: '6', maxlength: '100' });
  const pw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', minlength: '6', maxlength: '100' });
  openModal({
    title: '🔑 Mật khẩu quản trò phụ',
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Quản trò phụ đang đăng nhập sẽ bị đăng xuất và phải đăng nhập lại bằng mật khẩu mới.'),
      h('label', { class: 'field' }, h('span', {}, 'Mật khẩu mới (6–100 ký tự)'), pw),
      h('label', { class: 'field' }, h('span', {}, 'Nhập lại mật khẩu mới'), pw2)),
    actions: [{ label: 'Hủy' }, { label: 'Đổi mật khẩu', kind: 'primary', onClick: async () => {
      if (pw.value.length < 6) { toast('Mật khẩu cần ít nhất 6 ký tự.', 'warn'); return false; }
      if (pw.value !== pw2.value) { toast('Hai lần nhập mật khẩu không khớp.', 'warn'); return false; }
      await api('/gm/assist-password', { method: 'PUT', body: { password: pw.value } });
      toast('Đã đổi mật khẩu quản trò phụ.', 'ok');
    } }],
  });
  pw.focus();
});
$('btn-logout').addEventListener('click', async () => { await api('/logout', { method: 'POST' }).catch(() => {}); location.reload(); });
$('tabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) switchTab(t.dataset.tab); });

const TABS = { session: renderSessionTab, room: (root) => root.append(voice.el), players: renderPlayersTab, roles: renderRolesTab, history: renderHistoryTab, board: renderBoardTab, hall: renderHallTab, howto: renderHowToTab };
function switchTab(name) {
  if (!TABS[name] || (role === 'assist' && !['session', 'room'].includes(name))) name = 'session';
  tab = name; lsSet('ms_gm_tab', name);
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  const root = h('div');
  main.replaceChildren(root);
  TABS[name](root);
}

// =====================================================================
// Tab: Game (dashboard)
// =====================================================================
let dash;                 // undefined = not loaded, null = no current session
let sessRoot = null, els = null, roleFilterSel = null;
const filters = { q: '', status: 'all', role: '' };
let viewMode = lsGet('ms_gm_view') || 'card';

function setPendingBadge(count) {
  const b = document.querySelector('#tabs [data-tab="session"]');
  if (!b) return;
  let badge = b.querySelector('.tab-badge');
  if (count > 0) {
    if (!badge) { badge = h('span', { class: 'badge badge-warn tab-badge' }); b.append(' ', badge); }
    badge.textContent = String(count);
    b.dataset.pending = String(count);
    b.setAttribute('aria-label', `Game (${count} chờ duyệt)`);
  } else {
    if (badge) {
      if (badge.previousSibling?.nodeType === 3 && badge.previousSibling.nodeValue === ' ') badge.previousSibling.remove();
      badge.remove();
    }
    delete b.dataset.pending;
    b.removeAttribute('aria-label');
  }
}

function renderSessionTab(root) {
  sessRoot = root; els = null; dash = undefined;
  root.append(loadingBox('Đang tải…'));
  refreshDash();
}

const refreshDash = coalesce(async () => {
  if (tab !== 'session' || !sessRoot) return;
  let d;
  try { d = await api('/gm/sessions/current', { quiet: true }); } catch (e) { if (e.status !== 401) toast(e.message, 'error'); return; }
  const prev = dash;
  dash = d;
  if (!d) {
    setPendingBadge(0);
    if (prev === null) return; // keep the create form the GM may be editing
    els = null;
    paintCreate(sessRoot);
    return;
  }
  if (!els) buildDash(sessRoot);
  paintDash();
});

const sid = () => dash.session.id;
async function act(path, body, okMsg) {
  await api(`/gm/sessions/${sid()}${path}`, { method: 'POST', body });
  if (okMsg) toast(okMsg, 'ok');
  refreshDash();
}

function buildDash(root) {
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Tìm tên, biểu tượng, role…', value: filters.q, 'aria-label': 'Tìm người chơi' });
  q.addEventListener('input', () => { filters.q = q.value; paintMembers(); });
  const st = h('select', { class: 'input', 'aria-label': 'Lọc trạng thái', onchange: (e) => { filters.status = e.target.value; paintMembers(); } },
    [['all', 'Mọi trạng thái'], ['alive', 'Sống'], ['dead', 'Chết'], ['unassigned', 'Chưa phân role']]
      .map(([v, l]) => h('option', { value: v, selected: filters.status === v }, l)));
  roleFilterSel = h('select', { class: 'input', 'aria-label': 'Lọc theo role', onchange: (e) => { filters.role = e.target.value; paintMembers(); } });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Chế độ xem' });
  const paintSeg = () => seg.replaceChildren(...[['card', 'Thẻ'], ['table', 'Bảng']].map(([v, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(viewMode === v), onclick: () => { viewMode = v; lsSet('ms_gm_view', v); paintSeg(); paintMembers(); } }, l)));
  paintSeg();
  els = {
    head: h('div', { class: 'dash-head' }),
    stats: h('div', { class: 'stats' }),
    stock: h('div', { class: 'stock' }),
    joins: h('section', { class: 'panel' }),
    reqs: h('section', { class: 'panel hot' }),
    members: h('div'),
  };
  root.replaceChildren(els.head, els.stats, els.stock, h('div', { class: 'panels' }, els.reqs, els.joins),
    h('div', { class: 'toolbar' }, q, st, roleFilterSel, seg, btn('Thêm người chơi', 'primary', lateAddDialog)),
    els.members);
}

// The game's role list as text in the group chat's format ("BẢNG ROLE"), shown in a box to check, then copied.
function roleListDialog() {
  const text = roleListText(dash.roles);
  const box = h('textarea', { class: 'input role-list-text', rows: Math.min(14, text.split('\n').length + 1), readonly: true, 'aria-label': 'Bảng role' });
  box.value = text;
  openModal({
    title: '📋 Bảng role',
    body: box,
    actions: [{ label: 'Đóng' }, { label: 'Copy', kind: 'primary', onClick: async () => {
      try { await navigator.clipboard.writeText(text); }
      catch { box.focus(); box.select(); document.execCommand('copy'); } // http / old browsers: no clipboard API
      toast('Đã copy bảng role.', 'ok');
    } }],
  });
}

function paintDash() {
  const S = dash.session;
  // header + lifecycle
  const life = [];
  if (S.status === 'draft') life.push(btn('Mở game', 'primary', (e) => run(e.currentTarget, () => act('/open', undefined, 'Đã mở game cho người chơi.'))));
  if (S.status === 'open') life.push(btn('Bắt đầu chơi', 'primary', async (e) => {
    const b = e.currentTarget;
    const un = dash.stats.unassigned;
    if (un > 0 && !(await confirmDialog(`Còn ${un} người chưa có role. Vẫn bắt đầu chơi?`, { ok: 'Bắt đầu chơi' }))) return;
    run(b, () => act('/start', undefined, 'Trận đã bắt đầu.'));
  }));
  if (S.status !== 'draft') life.push(S.paused
    ? btn('Tiếp tục', 'primary', (e) => run(e.currentTarget, () => act('/resume', undefined, 'Đã tiếp tục game.')))
    : btn('Tạm dừng', '', (e) => run(e.currentTarget, () => act('/pause', undefined, 'Đã tạm dừng game.'))));
  life.push(btn('Sửa Roles & số lượng', 'ghost', editConfigDialog));
  if (dash.roles.length) life.push(btn('📋 Bảng role', '', roleListDialog));
  if (S.status !== 'draft') life.push(btn('💞 Couple', '', coupleDialog));
  if (S.status !== 'draft') life.push(btn('Kết thúc trận', 'danger', endDialog));
  els.head.replaceChildren(
    h('h2', {}, S.name),
    h('span', { class: `badge ${S.status === 'playing' ? 'badge-ok' : 'badge-info'}` }, STATUS_LABEL[S.status] || S.status),
    S.paused ? h('span', { class: 'badge badge-warn' }, 'Tạm dừng') : '',
    h('div', { class: 'row' }, life));

  // stats
  const st = dash.stats, bf = st.byFaction || {};
  const stat = (n, l, cls = '') => h('div', { class: `stat ${cls}` }, h('b', {}, n ?? 0), h('span', {}, l));
  els.stats.replaceChildren(
    stat(st.total, 'Người chơi'), stat(st.assigned, 'Đã phân'), stat(st.unassigned, 'Chưa phân'),
    stat(st.alive, 'Sống'), stat(st.dead, 'Chết'), stat(st.revived, 'Hồi sinh'),
    stat(`${st.roleUsed}/${(st.roleUsed || 0) + (st.roleRemaining || 0)}`, 'Role đã dùng'),
    ...FACTION_KEYS.map((f) => stat(bf[f], FACTIONS[f], `f-${f}`)));

  // roles of this game by faction (used/quantity; red = out of stock)
  // alive = in the game, holding a role of that faction, not dead (revived counts as alive)
  const alive = {};
  for (const m of dash.members) if (m.status === 'approved' && m.assignment && m.life !== 'dead') alive[m.assignment.role_faction] = (alive[m.assignment.role_faction] || 0) + 1;
  // A dead player's role drops out of the table (revive → it shows again): count = quantity − dead holders.
  const deadOf = {};
  for (const m of dash.members) if (m.status === 'approved' && m.assignment && m.life === 'dead') deadOf[m.assignment.role_id] = (deadOf[m.assignment.role_id] || 0) + 1;
  els.stock.replaceChildren(factionRoleTable(dash.roles.map((r) => ({ r, n: r.quantity - (deadOf[r.id] || 0) })).filter((x) => x.n > 0)
    .map(({ r, n }) => ({ faction: r.faction, label: `${r.randomOnly ? '🎲 ' : ''}${n > 1 ? `${r.name} ×${n}` : r.name}`, n })),
  'Game chưa có role. Bấm Sửa Roles & số lượng.', alive));

  // join approvals
  const pend = dash.members.filter((m) => m.status === 'pending');
  els.joins.replaceChildren(...(pend.length ? [
    h('h3', {}, `Chờ duyệt tham gia (${pend.length})`, h('span', { class: 'grow' }),
      btn('Duyệt tất cả', 'primary', (e) => run(e.currentTarget, () => act('/members/approve-all', undefined, 'Đã duyệt tất cả.')), { sm: true })),
    ...pend.map((m) => h('div', { class: 'panel-row' }, h('span', { class: 'grow' }, m.player.label),
      btn('Duyệt', 'primary', (e) => run(e.currentTarget, () => act(`/members/${m.player.id}/approve`)), { sm: true }),
      btn('Từ chối', 'ghost', (e) => run(e.currentTarget, async () => {
        await api(`/gm/sessions/${sid()}/members/${m.player.id}`, { method: 'DELETE' }); refreshDash();
      }), { sm: true }))),
  ] : []));

  // role requests
  const reqs = dash.requests || [];
  setPendingBadge(pend.length + reqs.length);
  const remainOf = (rid) => dash.roles.find((r) => r.id === rid)?.remaining ?? 0;
  els.reqs.replaceChildren(...(reqs.length ? [
    h('h3', {}, `Yêu cầu role (${reqs.length})`),
    ...reqs.map((r) => h('div', { class: 'panel-row' },
      h('span', { class: 'grow' }, h('b', {}, r.player.label), ' xin ', h('b', {}, r.role_name), h('span', { class: 'muted small' }, ` (còn ${remainOf(r.role_id)})`)),
      btn('Duyệt', 'primary', (e) => run(e.currentTarget, async () => {
        await api(`/gm/requests/${r.id}/approve`, { method: 'POST' }); toast(`Đã phân ${r.role_name} cho ${r.player.label}.`, 'ok'); refreshDash();
      }), { sm: true }),
      btn('Từ chối', 'ghost', (e) => run(e.currentTarget, async () => {
        await api(`/gm/requests/${r.id}/reject`, { method: 'POST' }); refreshDash();
      }), { sm: true }))),
  ] : []));

  // role filter options
  const cur = filters.role;
  roleFilterSel.replaceChildren(h('option', { value: '' }, 'Mọi role'),
    ...dash.roles.map((r) => h('option', { value: String(r.id), selected: String(r.id) === cur }, r.name)));
  if (!dash.roles.some((r) => String(r.id) === cur)) filters.role = '';
  paintMembers();
}

function filteredMembers() {
  const q = norm(filters.q.trim());
  return dash.members.filter((m) => m.status === 'approved'
    && (!q || norm(m.player.label).includes(q) || norm(m.assignment?.role_name).includes(q))
    && (filters.status === 'all' || (filters.status === 'unassigned' ? !m.assignment : filters.status === 'alive' ? m.life !== 'dead' : m.life === filters.status)) // revived counts as alive
    && (!filters.role || String(m.assignment?.role_id) === filters.role));
}

function paintMembers() {
  if (!dash || !els) return;
  const list = filteredMembers();
  const approved = dash.members.filter((m) => m.status === 'approved').length;
  if (!list.length) {
    els.members.className = '';
    els.members.replaceChildren(h('p', { class: 'muted' }, approved ? 'Không có người chơi khớp bộ lọc.' : 'Chưa có người chơi nào trong game. Duyệt yêu cầu tham gia hoặc bấm Thêm người chơi.'));
    return;
  }
  if (viewMode === 'table') {
    els.members.className = 'tbl-wrap';
    els.members.replaceChildren(h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Người chơi', 'Role', 'Phe', 'Đang xin', 'Trạng thái', 'Thao tác'].map((t) => h('th', {}, t)))),
      h('tbody', {}, list.map((m) => h('tr', { class: m.life === 'dead' ? 'is-dead' : '' },
        h('td', {}, m.player.label, coupleMark(m)),
        h('td', {}, m.assignment?.role_name || h('span', { class: 'muted' }, 'Chưa phân role')),
        h('td', {}, m.assignment ? factionChip(m.assignment.role_faction) : ''),
        h('td', {}, m.request?.status === 'pending' ? m.request.role_name : ''),
        h('td', {}, lifeBadge(m.life)),
        h('td', {}, memberActions(m)))))));
  } else {
    // One column per faction (its colour), plus "Chưa có role"; empty groups hidden.
    els.members.className = 'members fgroups';
    const groups = [...FACTION_KEYS, null].map((f) => [f, list.filter((m) => (m.assignment?.role_faction || null) === f)]).filter(([, ms]) => ms.length);
    els.members.replaceChildren(...groups.map(([f, ms]) => h('section', { class: `fgroup ${f ? 'f-' + f : 'f-none'}` },
      h('h4', { class: 'fgroup-head' }, f ? factionChip(f) : h('span', { class: 'fchip' }, 'Chưa có role'), h('span', { class: 'muted small' }, `${ms.length} người`)),
      ms.map(memberCard))));
  }
}

function memberCard(m) {
  return h('article', { class: `pcard ${m.assignment ? 'f-' + m.assignment.role_faction : ''} ${m.life === 'dead' ? 'is-dead' : ''}` },
    m.life !== 'alive' ? h('span', { class: 'pcard-badge' }, lifeBadge(m.life)) : null,
    h('div', { class: 'pcard-top' }, h('span', { class: 'pcard-emoji', 'aria-hidden': 'true' }, m.player.emoji), h('span', { class: 'pcard-label' }, m.player.label), coupleMark(m)),
    m.assignment ? h('span', { class: 'pcard-role' }, m.assignment.role_name) : h('span', { class: 'muted' }, 'Chưa phân role'),
    m.request?.status === 'pending' ? h('span', { class: 'small' }, 'Đang xin: ', h('b', {}, m.request.role_name)) : null,
    memberActions(m));
}

const couplePartner = (m) => m.couple && dash.members.find((x) => x.couple && x.status === 'approved' && x.player.id !== m.player.id);
const coupleMark = (m) => (m.couple ? h('span', { class: 'couple-mark', title: `Couple với ${couplePartner(m)?.player.label || '?'}` }, ' 💞') : null);

// The game's one couple: pick 2 players; when one dies the other dies too.
function coupleDialog() {
  const members = dash.members.filter((m) => m.status === 'approved');
  if (members.length < 2) return toast('Cần ít nhất 2 người chơi.', 'warn');
  const cur = members.filter((m) => m.couple).map((m) => String(m.player.id));
  const sel = (v) => {
    const x = h('select', { class: 'input' }, h('option', { value: '' }, '— Chọn —'),
      members.map((m) => h('option', { value: String(m.player.id) }, `${m.player.label}${m.assignment ? ` (${m.assignment.role_name})` : ''}`)));
    x.value = v || '';
    return x;
  };
  const a = sel(cur[0]), b = sel(cur[1]);
  const save = (ids, msg) => async () => {
    await api(`/gm/sessions/${sid()}/couple`, { method: 'PUT', body: { playerIds: ids } });
    toast(msg, 'ok'); refreshDash();
  };
  openModal({
    title: '💞 Couple',
    body: h('div', { class: 'fields' },
      h('p', { class: 'muted small' }, 'Mỗi trận chỉ có 1 couple. Khi 1 người trong couple chết, người kia chết theo.'),
      h('label', { class: 'field' }, h('span', {}, 'Người thứ nhất'), a),
      h('label', { class: 'field' }, h('span', {}, 'Người thứ hai'), b)),
    actions: [{ label: 'Hủy' },
      ...(cur.length ? [{ label: 'Bỏ couple', kind: 'danger', onClick: save([], 'Đã bỏ couple.') }] : []),
      { label: 'Lưu couple', kind: 'primary', onClick: async () => {
        if (!a.value || !b.value || a.value === b.value) { toast('Chọn 2 người khác nhau.', 'warn'); return false; }
        await save([+a.value, +b.value], 'Đã ghép couple.')();
      } }],
  });
}

function lifeBadge(life) {
  return h('span', { class: `badge ${life === 'dead' ? 'badge-dead' : life === 'revived' ? 'badge-info' : 'badge-ok'}` }, LIFE_LABEL[life] || life);
}

function memberActions(m) {
  const pid = m.player.id, dead = m.life === 'dead';
  const a = m.assignment;
  const items = [];
  if (dead) items.push(btn('Hồi sinh', 'primary', (e) => run(e.currentTarget, () => act(`/members/${pid}/life`, { life: 'revived' }, `${m.player.label} đã hồi sinh.`)), { sm: true, title: 'Hồi sinh' }));
  // Lỡ bấm Chết: back to the state before that death (and the couple partner who died with them); not a Hồi sinh on the Sheet.
  if (dead) items.push(btn('↩ Hoàn tác', 'ghost', (e) => run(e.currentTarget, () => act(`/members/${pid}/undo-death`, undefined, `Đã hoàn tác: ${m.player.label} trở lại như trước khi chết.`)), { sm: true, title: 'Hoàn tác lần bấm Chết' }));
  else items.push(btn('Chết', 'danger', (e) => run(e.currentTarget, async () => {
    const r = await api(`/gm/sessions/${sid()}/members/${pid}/life`, { method: 'POST', body: { life: 'dead' } });
    const p = r?.partnerDied && dash.members.find((x) => x.player.id === r.partnerDied);
    if (p) toast(`💞 ${p.player.label} chết theo ${m.player.label} (couple).`, 'alert', 6000);
    refreshDash();
  }), { sm: true }));
  // Hóa Sói → Sói Con (anyone but Sói Con): joins Phe Sói.
  const transformBtn = (label, to, target) => btn(label, '', async (e) => {
    const b = e.currentTarget;
    if (await confirmDialog(`Chuyển ${m.player.label} từ ${a.role_name} thành ${target}?\n${m.player.label} sẽ thuộc Phe Sói và thắng cùng Phe Sói.`, { ok: label }))
      run(b, () => act(`/members/${pid}/transform`, { to }, `${m.player.label} đã hóa ${target}.`));
  }, { sm: true, disabled: dead });
  if (a && roleKey(a.role_name) !== 'soi con') items.push(transformBtn('Hóa Sói', 'soi-con', 'Sói Con'));
  if (m.pin !== 'unset') items.push(btn(m.pin === 'locked' ? 'Mở khóa mã' : 'Đặt lại mã', m.pin === 'locked' ? 'primary' : 'ghost', async (e) => {
    const b = e.currentTarget;
    if (await confirmDialog(`Xóa mã 3 số của ${m.player.label} trong trận này?
Người chơi sẽ chọn mã mới khi mở lại trang.`, { ok: 'Đặt lại mã' }))
      run(b, () => act(`/members/${pid}/reset-pin`, {}, `Đã đặt lại mã cho ${m.player.label}.`));
  }, { sm: true }));
  items.push(btn(a ? 'Đổi role' : 'Phân role', '', () => assignDialog(m), { sm: true, disabled: dead }));
  if (a) items.push(btn('Xóa role', 'ghost', async (e) => {
    const b = e.currentTarget;
    if (await confirmDialog(`Xóa role ${a.role_name} của ${m.player.label}?\nRole quay lại kho ngẫu nhiên; người chơi trắng thẻ và có thể bốc lại (tối đa 2 lần ngẫu nhiên mỗi trận).`, { ok: 'Xóa role', danger: true }))
      run(b, () => act(`/members/${pid}/remove-role`, {}, `Đã xóa role của ${m.player.label}.`));
  }, { sm: true }));
  if (a) items.push(btn('Thay thế', 'ghost', () => replaceDialog(m), { sm: true, disabled: dead }));
  else items.push(btn('Loại', 'ghost', async (e) => {
    const b = e.currentTarget;
    if (await confirmDialog(`Loại ${m.player.label} khỏi game?`, { ok: 'Loại', danger: true })) run(b, async () => {
      await api(`/gm/sessions/${sid()}/members/${pid}`, { method: 'DELETE' }); refreshDash();
    });
  }, { sm: true }));
  return h('div', { class: 'actions' }, items);
}

function roleSelect(selectedId) {
  return h('select', { class: 'input', 'aria-label': 'Role' }, dash.roles.map((r) =>
    h('option', { value: String(r.id), selected: r.id === selectedId },
      `${r.randomOnly ? '🎲 ' : ''}${r.name} (${r.remaining > 0 ? 'còn ' + r.remaining : 'hết'}${r.randomOnly ? ', có người xin trùng' : ''})`)));
}

/** assign with OUT_OF_STOCK → offer to increase quantity. Returns false if the GM cancelled. */
async function assignFlow(playerId, roleId) {
  const path = `/gm/sessions/${sid()}/assign`;
  try {
    await api(path, { method: 'POST', body: { playerId, roleId }, quiet: true });
  } catch (e) {
    if (e.code !== 'OUT_OF_STOCK') { toast(e.message, 'error', 5000); throw e; }
    const ok = await confirmDialog(`${e.message}\nTăng số lượng role này thêm 1 rồi phân?`, { ok: 'Tăng số lượng và phân' });
    if (!ok) return false;
    await api(path, { method: 'POST', body: { playerId, roleId, increase: true } });
  }
  toast('Đã phân role.', 'ok');
  refreshDash();
  return true;
}

function assignDialog(m) {
  if (!dash.roles.length) return toast('Game chưa có role. Bấm Sửa role & số lượng trước.', 'warn');
  const sel = roleSelect(m.assignment?.role_id);
  openModal({
    title: m.assignment ? 'Đổi role' : 'Phân role',
    body: h('div', { class: 'fields' },
      h('p', {}, h('b', {}, m.player.label), m.assignment ? ` đang là ${m.assignment.role_name}.` : ' chưa có role.'),
      h('label', { class: 'field' }, h('span', {}, 'Role mới'), sel)),
    actions: [{ label: 'Hủy' }, { label: m.assignment ? 'Đổi role' : 'Phân role', kind: 'primary', onClick: () => assignFlow(m.player.id, +sel.value) }],
  });
}

let pickerSeq = 0;
/** Pick an existing player or enter a new emoji+name. value() → {id} | {emoji,name} | null */
function playerPicker(excludeIds = []) {
  const name = `pp${++pickerSeq}`;
  let mode = 'existing', selected = null;
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Tìm tên hoặc biểu tượng', 'aria-label': 'Tìm người chơi' });
  const list = h('div', { class: 'pick-rows' });
  const em = h('input', { class: 'input emoji-input', placeholder: '🐺', maxlength: '16', 'aria-label': 'Biểu tượng' });
  const nm = h('input', { class: 'input', placeholder: 'Tên hiển thị', maxlength: '40', 'aria-label': 'Tên' });
  const existing = h('div', {}, q, list);
  const fresh = h('div', { class: 'row', hidden: true }, em, h('div', { class: 'grow' }, nm));
  const seg = h('div', { class: 'seg' });
  const paint = () => {
    seg.replaceChildren(...[['existing', 'Người có sẵn'], ['new', 'Người mới']].map(([v, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(mode === v), onclick: () => { mode = v; paint(); } }, l)));
    existing.hidden = mode !== 'existing'; fresh.hidden = mode !== 'new';
  };
  let t;
  const search = async () => {
    const ps = await api('/gm/players?q=' + enc(q.value.trim())).catch(() => []);
    list.replaceChildren(...(ps.length ? ps.filter((p) => !p.locked).map((p) => {
      const inS = excludeIds.includes(p.id);
      return h('label', { class: `pick-row ${inS ? 'disabled' : ''}` },
        h('input', { type: 'radio', name, disabled: inS, checked: selected?.id === p.id, onchange: () => { selected = p; } }),
        h('span', { class: 'grow' }, p.label), inS ? h('small', { class: 'muted' }, 'đã trong game') : null);
    }) : [h('p', { class: 'muted small' }, 'Không tìm thấy. Chọn Người mới để tạo.')]));
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 250); });
  paint(); search();
  return {
    el: h('div', { class: 'fields' }, seg, existing, fresh),
    value() {
      if (mode === 'existing') return selected ? { id: selected.id } : null;
      const emoji = em.value.trim(), n = nm.value.trim();
      return emoji && n ? { emoji, name: n } : null;
    },
  };
}

const inSessionIds = () => dash.members.filter((m) => m.status === 'approved').map((m) => m.player.id);

function lateAddDialog() {
  if (!dash.roles.length) return toast('Game chưa có role. Bấm Sửa role & số lượng trước.', 'warn');
  const picker = playerPicker(inSessionIds());
  const sel = roleSelect();
  openModal({
    title: 'Thêm người chơi',
    body: h('div', { class: 'fields' }, picker.el, h('label', { class: 'field' }, h('span', {}, 'Role'), sel)),
    actions: [{ label: 'Hủy' }, {
      label: 'Thêm và phân role', kind: 'primary', onClick: async () => {
        const v = picker.value();
        if (!v) { toast('Chọn người chơi có sẵn hoặc nhập biểu tượng và tên người mới.', 'warn'); return false; }
        const id = v.id ?? (await api('/gm/players', { method: 'POST', body: v })).id;
        return assignFlow(id, +sel.value);
      },
    }],
  });
}

function replaceDialog(m) {
  const picker = playerPicker(inSessionIds());
  openModal({
    title: 'Thay thế người chơi',
    body: h('div', { class: 'fields' },
      h('p', {}, 'Người mới nhận role ', h('b', {}, m.assignment?.role_name || ''), ' hiện tại. ', h('b', {}, m.player.label), ' sẽ rời trận.'),
      picker.el),
    actions: [{ label: 'Hủy' }, {
      label: 'Thay thế', kind: 'primary', onClick: async () => {
        const v = picker.value();
        if (!v) { toast('Chọn hoặc nhập người thay thế.', 'warn'); return false; }
        await api(`/gm/sessions/${sid()}/members/${m.player.id}/replace`, { method: 'POST', body: v.id ? { newPlayerId: v.id } : v });
        toast('Đã thay thế người chơi.', 'ok');
        refreshDash();
      },
    }],
  });
}

// Win rules per faction: alive = every living member wins together, team = the whole faction wins (dead too),
// single = exactly one player of that faction wins. Factions not listed: GM picks freely.
const WIN_RULE = { villager: 'alive', wolf: 'wolf', solo: 'single', unknown: 'single' };
const WIN_RULE_TEXT = {
  alive: 'Dân làng: những người còn sống cùng thắng.',
  wolf: 'Sói: chỉ Sói còn sống thắng. Sói đã chết không tính trận thắng mà được Điểm thưởng (đã chọn sẵn bên dưới).',
  single: 'Thắng cá nhân: chọn đúng 1 người thắng trong phe này (couple thì cả hai cùng thắng).',
};

function endDialog() {
  const members = dash.members.filter((m) => m.status === 'approved');
  if (!members.length) return toast('Game chưa có người chơi.', 'warn');
  resultDialog({ members, title: 'Kết thúc trận', ok: 'Kết thúc trận', submit: async (body) => {
    await api(`/gm/sessions/${sid()}/end`, { method: 'POST', body });
    toast('Đã kết thúc trận. Kết quả đang được đồng bộ Google Trang tính.', 'ok', 5000);
    refreshDash();
  } });
}

// Winner faction, winners, MVP, Bonus players, Thẩm Phán players. members: [{player, life, assignment}]; init: current result when editing.
function resultDialog({ members, title, ok, init = {}, submit }) {
  const checks = new Map();
  const fx = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Phe thắng' });
  const rule = h('p', { class: 'muted small' });
  let faction = init.winnerFaction || null;
  const of = (f) => members.filter((m) => m.assignment?.role_faction === f);
  // The couple always wins together: ticking one member ticks the other.
  const pair = members.filter((m) => m.couple).map((m) => m.player.id);
  const partnerOf = (id) => (pair.length === 2 && pair.includes(id) ? pair.find((x) => x !== id) : null);
  const suggest = (f) => (WIN_RULE[f] === 'alive' || WIN_RULE[f] === 'wolf' ? of(f).filter((m) => m.life !== 'dead')
    : WIN_RULE[f] === 'single' ? (of(f).length === 1 ? of(f) : []) : []);
  // Several players each: Bonus (dead wolves get it when the wolves win) and Thẩm Phán (the role can be passed on).
  const multiPick = (picked) => {
    const set = new Set(picked || []);
    const el = h('div', { class: 'row' });
    const paint = () => el.replaceChildren(...members.map((m) => h('button', {
      type: 'button', class: `chip-btn${set.has(m.player.id) ? ' on' : ''}`, 'aria-pressed': String(set.has(m.player.id)),
      onclick: () => { set.has(m.player.id) ? set.delete(m.player.id) : set.add(m.player.id); paint(); },
    }, m.player.label)));
    paint();
    return { el, set, paint };
  };
  const bonus = multiPick(init.bonusIds), judge = multiPick(init.judgeIds);
  const applySuggest = () => {
    const ids = new Set(suggest(faction).map((m) => m.player.id));
    ids.forEach((id) => { const p = partnerOf(id); if (p != null) ids.add(p); });
    checks.forEach((c, id) => { c.checked = ids.has(id); });
    if (WIN_RULE[faction] === 'wolf') { of('wolf').filter((m) => m.life === 'dead').forEach((m) => bonus.set.add(m.player.id)); bonus.paint(); }
    applyRule();
  };
  const applyRule = () => {
    const single = WIN_RULE[faction] === 'single', inF = new Set(of(faction).map((m) => m.player.id));
    checks.forEach((c, id) => { c.disabled = single && !inF.has(id) && !inF.has(partnerOf(id)); });
    rule.textContent = WIN_RULE_TEXT[WIN_RULE[faction]] || '';
  };
  const paintFx = () => fx.replaceChildren(...FACTION_KEYS.map((f) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(faction === f), 'aria-pressed': String(faction === f),
    onclick: () => { faction = f; paintFx(); applySuggest(); },
  }, FACTIONS[f])));
  paintFx();
  const rows = members.map((m) => {
    // Individual-win factions: ticking one player unticks the others.
    const c = h('input', { type: 'checkbox', checked: (init.winnerIds || []).includes(m.player.id), onchange: (e) => {
      const on = e.currentTarget.checked, pid = partnerOf(m.player.id);
      if (WIN_RULE[faction] === 'single' && on) checks.forEach((x, id) => { if (x !== e.currentTarget && id !== pid) x.checked = false; });
      if (pid != null) checks.get(pid).checked = on;
    } });
    checks.set(m.player.id, c);
    return h('label', { class: 'pick-row' }, c, h('span', { class: 'grow' }, m.player.label),
      m.assignment ? factionChip(m.assignment.role_faction) : null, m.life === 'dead' ? h('span', { class: 'badge badge-dead' }, 'Chết') : null);
  });
  const opt = () => [h('option', { value: '' }, '— Chọn —'), ...members.map((m) => h('option', { value: String(m.player.id) }, m.player.label))];
  const mvp = h('select', { class: 'input' }, opt());
  mvp.value = init.mvpId ? String(init.mvpId) : '';
  if (faction) applyRule();
  openModal({
    title,
    wide: true,
    body: h('div', { class: 'fields' },
      h('div', { class: 'field' }, h('span', {}, 'Phe thắng'), fx, rule),
      h('div', { class: 'field' },
        h('div', { class: 'row' }, h('span', { class: 'muted grow' }, 'Người thắng (đã gợi ý theo phe, có thể sửa)'),
          btn('Chọn theo gợi ý', 'ghost', () => faction && applySuggest(), { sm: true }),
          btn('Bỏ chọn hết', 'ghost', () => checks.forEach((c) => { c.checked = false; }), { sm: true })),
        h('div', { class: 'pick-rows', style: 'max-height:320px' }, rows)),
      h('label', { class: 'field' }, h('span', {}, 'Xuất sắc nhất (đúng 1 người)'), mvp),
      h('div', { class: 'field' }, h('span', {}, 'Điểm thưởng (không bắt buộc, được chọn nhiều người, có thể trùng Xuất sắc nhất)'), bonus.el),
      h('div', { class: 'field' }, h('span', {}, 'Thẩm Phán ⚖️ (những người đã giữ Thẩm Phán trong trận, được chọn nhiều người)'), judge.el)),
    actions: [{ label: 'Hủy' }, {
      label: ok, kind: 'danger', onClick: async () => {
        const winnerIds = [...checks].filter(([, c]) => c.checked).map(([id]) => id);
        if (!faction) { toast('Chọn phe thắng.', 'warn'); return false; }
        const coupleWin = winnerIds.length === 2 && pair.length === 2 && pair.every((id) => winnerIds.includes(id));
        if (WIN_RULE[faction] === 'single' && winnerIds.length !== 1 && !coupleWin) { toast(`${FACTIONS[faction]} thắng cá nhân: chọn đúng 1 người thắng (hoặc cả couple).`, 'warn'); return false; }
        if (!winnerIds.length && !(await confirmDialog('Chưa chọn người thắng nào. Vẫn lưu?', { ok: ok }))) return false;
        if (!mvp.value) { toast('Chọn 1 người Xuất sắc nhất.', 'warn'); return false; }
        await submit({ winnerFaction: faction, winnerIds, mvpId: +mvp.value, bonusIds: [...bonus.set], judgeIds: [...judge.set] });
      },
    }],
  });
}

// ----- roles grouped by faction: "Phe Dân Làng | Dân thường ×2, Bảo vệ | 3" -----
/** items: [{ faction, label, n, out? }] → table, one row per faction (Sói, Dân Làng, Solo, Không rõ, Đặc biệt).
 *  alive (optional): { faction: count } → adds a "Còn sống" column. Last row = totals. */
function factionRoleTable(items, empty = 'Chưa chọn role nào.', alive = null) {
  const rows = CODEX_ORDER.map((f) => [f, items.filter((x) => x.faction === f)]).filter(([f, l]) => l.length || alive?.[f]);
  if (!rows.length) return h('p', { class: 'muted small' }, empty);
  const count = (l) => l.reduce((a, x) => a + x.n, 0);
  const aliveTotal = alive ? Object.values(alive).reduce((a, n) => a + n, 0) : 0;
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl faction-tbl' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Phe'), h('th', {}, 'Role'), h('th', { class: 'num' }, 'Số role'), alive ? h('th', { class: 'num' }, 'Còn sống') : null)),
    h('tbody', {}, rows.map(([f, l]) => h('tr', { style: `--fc: var(--f-${f})` },
      h('th', { scope: 'row' }, FACTIONS[f]),
      h('td', {}, h('div', { class: 'faction-roles' }, l.map((x) => h('span', { class: `badge${x.out ? ' out' : ''}` }, x.label)))),
      h('td', { class: 'num' }, count(l)),
      alive ? h('td', { class: 'num' }, alive[f] || 0) : null))),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Tổng'), h('td'), h('td', { class: 'num' }, count(items)),
      alive ? h('td', { class: 'num' }, aliveTotal) : null))));
}

// ----- role quantity editor (create + edit) -----
/** qty: Map roleId→quantity (mutated). min: Map roleId→minimum. */
// Laid out as 5 faction columns (Sói · Dân Làng · Solo · Không rõ · Đặc biệt), like a table.
function qtyEditor(list, qty, min = new Map(), onChange = () => {}) {
  const cols = new Map(CODEX_ORDER.map((f) => [f, h('div', { class: 'cfg-list' })]));
  const wrap = h('div', { class: 'cfg-board' }, CODEX_ORDER.map((f) => {
    const n = list.filter((r) => r.faction === f).length;
    return h('section', { class: 'cfg-col', style: `--fc: var(--f-${f})` },
      h('h3', { class: 'cfg-col-head' }, h('span', {}, FACTIONS[f]), h('small', {}, `${n} role`)),
      n ? cols.get(f) : h('p', { class: 'muted small' }, 'Không có role.'));
  }));
  for (const r of list) {
    const out = h('output', {}, qty.get(r.id) || 0);
    const row = h('div', { class: 'cfg-row' });
    const minus = h('button', { type: 'button', 'aria-label': `Giảm ${r.name}` }, '−');
    const plus = h('button', { type: 'button', 'aria-label': `Tăng ${r.name}` }, '+');
    const set = (n) => {
      n = Math.max(min.get(r.id) || 0, n);
      qty.set(r.id, n); out.value = n; out.textContent = n;
      minus.disabled = n <= (min.get(r.id) || 0);
      row.classList.toggle('on', n > 0);
      onChange();
    };
    minus.onclick = () => set((qty.get(r.id) || 0) - 1);
    plus.onclick = () => set((qty.get(r.id) || 0) + 1);
    row.append(h('div', { class: 'cfg-name' }, h('b', {}, r.name),
      min.get(r.id) ? h('span', { class: 'muted small' }, `đã dùng ${min.get(r.id)}`) : null),
    h('div', { class: 'qty' }, minus, out, plus));
    (cols.get(r.faction) || cols.get('unknown')).append(row);
    set(qty.get(r.id) || 0);
  }
  return wrap;
}
const totalOf = (qty) => [...qty.values()].reduce((a, b) => a + b, 0);
const toConfig = (qty) => [...qty].filter(([, q]) => q > 0).map(([roleId, quantity]) => ({ roleId, quantity }));

function editConfigDialog() {
  const list = [...dash.roles, ...roles.filter((r) => !dash.roles.some((s) => s.id === r.id))];
  const qty = new Map(dash.roles.map((r) => [r.id, r.quantity]));
  const min = new Map(dash.roles.map((r) => [r.id, r.used]));
  const total = h('b');
  const upd = () => { total.textContent = totalOf(qty); };
  const ed = qtyEditor(list, qty, min, upd);
  upd();
  openModal({
    title: 'Roles & số lượng',
    wide: true,
    body: h('div', {}, ed, h('p', { class: 'cfg-total' }, 'Tổng: ', total, ' role')),
    actions: [{ label: 'Hủy' }, {
      label: 'Lưu cấu hình', kind: 'primary', onClick: async () => {
        await api(`/gm/sessions/${sid()}/roles`, { method: 'PUT', body: { roles: toConfig(qty) } });
        toast('Đã lưu cấu hình role.', 'ok'); refreshDash();
      },
    }],
  });
}

async function paintCreate(root) {
  const qty = new Map();
  const total = h('b', {}, '0');
  const edWrap = h('div');
  const summary = h('div');
  const upd = () => {
    total.textContent = totalOf(qty);
    summary.replaceChildren(factionRoleTable(roles.filter((r) => qty.get(r.id) > 0).map((r) => {
      const n = qty.get(r.id);
      return { faction: r.faction, label: n > 1 ? `${r.name} ×${n}` : r.name, n };
    })));
  };
  const paintEd = () => edWrap.replaceChildren(qtyEditor(roles, qty, new Map(), upd));
  const applyConfig = (cfg) => { qty.clear(); for (const c of cfg || []) qty.set(c.roleId, c.quantity); paintEd(); upd(); };
  paintEd();

  // Default name comes from the server clock (not this device): "Ngày dd/mm/yyyy – Game n". Left blank → server fills it.
  const name = h('input', { class: 'input', placeholder: 'Để trống: tự đặt theo ngày và số game', 'aria-label': 'Tên game' });
  api('/gm/sessions/next-name', { quiet: true }).then((r) => { if (!name.value) name.value = r.name; }).catch(() => {});
  const presetSel = h('select', { class: 'input', 'aria-label': 'Mẫu cấu hình' });
  let presets = [];
  const loadPresets = async () => {
    presets = await api('/gm/presets').catch(() => []);
    presetSel.replaceChildren(h('option', { value: '' }, presets.length ? '— Chọn mẫu cấu hình —' : 'Chưa có mẫu cấu hình'),
      ...presets.map((p) => h('option', { value: String(p.id) }, p.name)));
  };
  const presetRoles = (p) => p.roles || (p.roles_json ? JSON.parse(p.roles_json) : []);
  const lastBox = h('div');

  root.replaceChildren(
    lastBox,
    h('h2', { class: 'display page-title' }, 'Tạo game mới'),
    h('div', { class: 'fields' },
      h('label', { class: 'field' }, h('span', {}, 'Tên game'), name),
      h('div', { class: 'row' },
        btn('Tải cấu hình game trước', '', (e) => run(e.currentTarget, async () => {
          const cfg = await api('/gm/sessions/last-config');
          if (!cfg?.length) return toast('Chưa có game trước.', 'warn');
          applyConfig(cfg); toast('Đã tải cấu hình game trước.', 'ok');
        })),
        h('div', { class: 'row grow' }, presetSel,
          btn('Áp dụng', '', () => { const p = presets.find((x) => String(x.id) === presetSel.value); if (p) applyConfig(presetRoles(p)); }, { sm: true }),
          btn('Xóa mẫu cấu hình', 'ghost', async (e) => {
            const b = e.currentTarget;
            const p = presets.find((x) => String(x.id) === presetSel.value);
            if (p && await confirmDialog(`Xóa mẫu cấu hình “${p.name}”?`, { ok: 'Xóa', danger: true })) run(b, async () => { await api(`/gm/presets/${p.id}`, { method: 'DELETE' }); loadPresets(); });
          }, { sm: true }),
          btn('Lưu thành mẫu cấu hình', 'ghost', () => savePresetDialog(qty, loadPresets), { sm: true }))),
      h('div', { class: 'field' }, h('span', {}, 'Bảng role theo phe'), summary),
      edWrap,
      h('div', { class: 'cfg-total row' }, h('span', { class: 'grow' }, 'Tổng: ', total, ' role'),
        btn('Tạo game', 'primary', (e) => run(e.currentTarget, async () => {
          if (!totalOf(qty)) return toast('Chọn ít nhất 1 role.', 'warn');
          await api('/gm/sessions', { method: 'POST', body: { name: name.value.trim(), roles: toConfig(qty) } });
          toast('Đã tạo game. Bấm Mở game khi sẵn sàng.', 'ok');
          refreshDash();
        })))));
  loadPresets();
  // last ended session: sync status + retry
  const list = await api('/gm/sessions', { quiet: true }).catch(() => []);
  const last = list.find((s) => s.status === 'ended');
  if (last && lastBox.isConnected) lastBox.replaceChildren(h('section', { class: 'panel', style: 'margin-bottom:16px' },
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Trận gần nhất: ', h('b', {}, last.name), ' ', h('span', { class: 'muted small' }, fmtDate(last.ended_at))),
      h('span', {}, 'Phe thắng: ', FACTIONS[last.winner_faction] || '—'),
      syncBadge(last.sync, last.id, () => { dash = undefined; refreshDash(); }),
      btn('Chi tiết', 'ghost', () => sessionDetail(last.id), { sm: true }))));
}

function savePresetDialog(qty, after) {
  if (!totalOf(qty)) return toast('Chọn role trước khi lưu mẫu cấu hình.', 'warn');
  const n = h('input', { class: 'input', placeholder: 'Ví dụ: 12 người cơ bản' });
  openModal({
    title: 'Lưu mẫu cấu hình',
    body: h('label', { class: 'field' }, h('span', {}, 'Tên mẫu cấu hình'), n),
    actions: [{ label: 'Hủy' }, {
      label: 'Lưu mẫu cấu hình', kind: 'primary', onClick: async () => {
        if (!n.value.trim()) { toast('Nhập tên mẫu cấu hình.', 'warn'); return false; }
        await api('/gm/presets', { method: 'POST', body: { name: n.value.trim(), roles: toConfig(qty) } });
        toast('Đã lưu mẫu cấu hình.', 'ok'); after();
      },
    }],
  });
  n.focus();
}

function syncBadge(sync, sessionId, after) {
  const map = { synced: ['Đã đồng bộ', 'ok'], syncing: ['Đang đồng bộ', 'info'], pending: ['Đang đồng bộ', 'info'], failed: ['Đồng bộ thất bại', 'bad'] };
  const [label, kind] = map[sync?.status] || ['Chưa đồng bộ', 'warn'];
  const wrap = h('span', { class: 'sync' }, h('span', { class: `badge badge-${kind}`, title: sync?.error || '' }, label));
  if (sync?.status === 'failed' && sync.error) wrap.append(h('span', { class: 'muted small' }, sync.error));
  if (sync?.status !== 'synced' && sync?.status !== 'syncing') {
    wrap.append(btn('Thử lại', 'ghost', (e) => run(e.currentTarget, async () => {
      await api(`/gm/sessions/${sessionId}/sync`, { method: 'POST' });
      toast('Đã gửi yêu cầu đồng bộ lại.', 'ok');
      setTimeout(after, 1500);
    }), { sm: true }));
  }
  return wrap;
}

// =====================================================================
// Tab: Người chơi
// =====================================================================
function renderPlayersTab(root) {
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Tìm tên hoặc biểu tượng', 'aria-label': 'Tìm người chơi' });
  const list = h('div', {}, loadingBox('Đang tải…'));
  let t;
  const load = async () => {
    const ps = await api('/gm/players?q=' + enc(q.value.trim())).catch(() => null);
    if (!ps) return;
    if (!ps.length) return list.replaceChildren(h('p', { class: 'muted' }, 'Không có người chơi nào.'));
    list.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Người chơi', 'Số trận', 'Trạng thái', 'Thao tác'].map((x) => h('th', {}, x)))),
      h('tbody', {}, ps.map((p) => h('tr', {},
        h('td', {}, p.label), h('td', { class: 'num' }, p.games ?? 0),
        h('td', {}, p.locked ? h('span', { class: 'badge badge-bad' }, 'Đã khóa') : h('span', { class: 'badge badge-ok' }, 'Hoạt động')),
        h('td', {}, h('div', { class: 'actions' },
          btn('Sửa', '', () => playerForm(p, load), { sm: true }),
          btn(p.locked ? 'Mở khóa' : 'Khóa', '', (e) => run(e.currentTarget, async () => {
            await api(`/gm/players/${p.id}`, { method: 'PATCH', body: { locked: !p.locked } }); load();
          }), { sm: true }),
          btn('Lịch sử', 'ghost', () => playerHistory(p), { sm: true }),
          btn('Xóa', 'danger', async (e) => {
            const b = e.currentTarget;
            if (await confirmDialog(`Xóa vĩnh viễn ${p.label}?\nToàn bộ lịch sử chơi của người này cũng bị xóa và không thể khôi phục. Nếu chỉ muốn chặn đăng nhập, hãy dùng Khóa.`, { ok: 'Xóa vĩnh viễn', danger: true, title: 'Xóa người chơi' })) {
              run(b, async () => { await api(`/gm/players/${p.id}`, { method: 'DELETE' }); toast(`Đã xóa ${p.label}.`, 'ok'); load(); });
            }
          }, { sm: true })))))))));
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  root.append(
    h('h2', { class: 'display page-title' }, 'Người chơi'),
    h('div', { class: 'toolbar' }, q,
      btn('Thêm người chơi', 'primary', () => playerForm(null, load)),
      btn('Nhập từ Google Trang tính', '', (e) => run(e.currentTarget, async () => {
        const r = await api('/gm/players/import', { method: 'POST' });
        if (r?.error) { toast(`Nhập người chơi lỗi: ${r.error}`, 'error', 10000); return load(); }
        toast(`Đã nhập ${r?.imported ?? 0} người mới, cập nhật ${r?.updated ?? 0} người.`, 'ok', 5000); load();
      })),
      h('a', { class: 'btn btn-ghost', href: '/api/gm/export?type=players', download: '' }, 'Xuất Excel')),
    list);
  load();
}

function playerForm(p, after) {
  const em = h('input', { class: 'input emoji-input', value: p?.emoji || '', maxlength: '16', 'aria-label': 'Biểu tượng' });
  const nm = h('input', { class: 'input', value: p?.name || '', maxlength: '40', 'aria-label': 'Tên' });
  openModal({
    title: p ? 'Sửa người chơi' : 'Thêm người chơi',
    body: h('div', { class: 'fields' },
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Biểu tượng'), em), h('label', { class: 'field grow' }, h('span', {}, 'Tên hiển thị'), nm)),
      p ? h('p', { class: 'muted small' }, 'Nếu đổi biểu tượng trùng với người khác, hệ thống tự thêm số phân biệt.') : null),
    actions: [{ label: 'Hủy' }, {
      label: p ? 'Lưu' : 'Thêm', kind: 'primary', onClick: async () => {
        const body = { emoji: em.value.trim(), name: nm.value.trim() };
        if (!body.emoji || !body.name) { toast('Cần nhập biểu tượng và tên.', 'warn'); return false; }
        if (p) await api(`/gm/players/${p.id}`, { method: 'PATCH', body });
        else await api('/gm/players', { method: 'POST', body });
        toast(p ? 'Đã lưu.' : 'Đã thêm người chơi.', 'ok'); after();
      },
    }],
  });
}

async function playerHistory(p) {
  const body = h('div', {}, loadingBox('Đang tải…'));
  openModal({ title: `Lịch sử: ${p.label}`, body });
  const list = await api(`/gm/players/${p.id}/history`).catch(() => null);
  body.replaceChildren(list ? historyList(list) : h('p', { class: 'muted' }, 'Không tải được lịch sử.'));
}

// =====================================================================
// Tab: Role
// =====================================================================
// Codex layout: faction sidebar (counts + search) and one card grid per faction; tap a card for details/edit.
const CODEX_ORDER = ['wolf', 'villager', 'solo', 'unknown', 'neutral'];
const DIFFICULTIES = ['Rất dễ', 'Dễ', 'Trung bình', 'Khó', 'Rất khó'];
const TIMINGS = ['Ban đêm', 'Ban ngày', 'Bị động', 'Linh hoạt'];
// Known values first (in order), then anything else the Sheet contains.
const optionsOf = (known, vals) => [...known.filter((v) => vals.includes(v)), ...[...new Set(vals)].filter((v) => v && !known.includes(v)).sort()];
const metaChips = (r) => (r.difficulty || r.timing) && h('div', { class: 'meta-chips' },
  r.difficulty && h('span', { class: 'badge' }, r.difficulty), r.timing && h('span', { class: 'badge' }, r.timing));
function cardWithMeta(r, opts) {
  const card = roleCard(r, opts);
  const chips = metaChips(r);
  if (chips) card.querySelector('.rcard-body').insertBefore(chips, card.querySelector('.rcard-desc'));
  return card;
}

// Tab: Sổ tay role = the role catalog the GM manages; each role links to its handbook page (public/so-tay).
async function renderRolesTab(root) {
  let filter = 'all', diff = '', timing = '';
  const q = h('input', { class: 'input', type: 'search', placeholder: 'Tìm role…', 'aria-label': 'Tìm role' });
  const nav = h('nav', { class: 'codex-nav', 'aria-label': 'Lọc theo phe' });
  const facets = h('div', { class: 'codex-facets' });
  const main = h('div', { class: 'codex-main' });
  const isSoiCon = (r) => roleKey(r.name) === 'soi con';

  const tile = (r) => h('button', { class: 'codex-tile', type: 'button', onclick: () => roleDetail(r) },
    cardWithMeta({ ...r, description: (r.description || '').split('\n').find((l) => l.trim()) || '' }, { cls: 'compact' }));
  // Single-choice chip group; '' = Tất cả.
  const facet = (title, opts, cur, set) => opts.length && h('div', { class: 'codex-facet', role: 'group', 'aria-label': title },
    h('span', { class: 'codex-facet-title' }, title),
    h('div', { class: 'codex-facet-opts' }, ['', ...opts].map((v) => h('button', {
      type: 'button', class: `chip-btn${cur === v ? ' on' : ''}`, 'aria-pressed': String(cur === v),
      onclick: () => { set(v); paint(); },
    }, v || 'Tất cả'))));

  const roleDetail = (r) => openModal({
    title: r.name,
    body: h('div', { class: 'codex-detail' }, cardWithMeta(r)),
    actions: [
      // Sói Con is required by Hóa Sói, so it has no delete action.
      ...(isSoiCon(r) ? [] : [{ label: 'Xóa', kind: 'danger', onClick: async () => {
        if (!(await confirmDialog(`Xóa role ${r.name} khỏi danh mục?\nGame mới sẽ không dùng được role này; lịch sử các trận cũ vẫn giữ nguyên.`, { ok: 'Xóa role', danger: true }))) return false;
        await api(`/gm/roles/${r.id}`, { method: 'DELETE' }); toast(`Đã xóa ${r.name}.`, 'ok'); reload();
      } }]),
      { label: '📖 Sổ tay', onClick: () => { openHandbook(r.name); } },
      { label: 'Sửa', kind: 'primary', onClick: () => { roleForm(r, reload); } },
    ],
  });

  const paint = () => {
    const nq = norm(q.value.trim());
    const shown = roles.filter((r) => (!nq || norm(r.name).includes(nq) || norm(r.description).includes(nq))
      && (!diff || r.difficulty === diff) && (!timing || r.timing === timing));
    facets.replaceChildren(...[
      facet('Độ khó', optionsOf(DIFFICULTIES, roles.map((r) => r.difficulty)), diff, (v) => { diff = v; }),
      facet('Thời điểm', optionsOf(TIMINGS, roles.map((r) => r.timing)), timing, (v) => { timing = v; }),
    ].filter(Boolean));
    const count = (f) => shown.filter((r) => f === 'all' || r.faction === f).length;
    nav.replaceChildren(...['all', ...CODEX_ORDER].map((f) => h('button', {
      type: 'button', class: `codex-nav-item f-${f}${filter === f ? ' on' : ''}`, 'aria-pressed': String(filter === f),
      onclick: () => { filter = f; paint(); },
    }, h('span', {}, f === 'all' ? 'Tất cả' : FACTIONS[f]), h('b', {}, String(count(f))))));
    const sections = CODEX_ORDER.filter((f) => filter === 'all' || filter === f).map((f) => {
      const list = shown.filter((r) => r.faction === f);
      return list.length && h('section', { class: `codex-sec f-${f}` },
        h('h3', { class: 'codex-head' }, h('span', { class: 'display' }, FACTIONS[f]), h('small', {}, `${list.length} role`)),
        h('div', { class: 'role-grid' }, list.map(tile)));
    }).filter(Boolean);
    main.replaceChildren(...(sections.length ? sections : [h('p', { class: 'muted' }, roles.length ? 'Không có role phù hợp.' : 'Chưa có role nào.')]));
  };
  q.addEventListener('input', paint);
  rolesRepaint = paint;
  const reload = async () => { cacheForget('/gm/roles'); await loadRoles(); paint(); };
  paint();

  const importRolesSheet = async (b) => {
    const r = await api('/gm/roles/import', { method: 'POST' });
    if (r?.error) { toast(`Nhập role lỗi: ${r.error}`, 'error', 12000); return reload(); }
    const parts = [`Sheet ${r?.sheetRows ?? '?'} dòng`, `mới ${r?.imported ?? 0}`, `cập nhật ${r?.updated ?? 0}`];
    if (r?.restored) parts.push(`khôi phục ${r.restored}`);
    parts.push(`${r?.images ?? 0} ảnh`);
    toast(`Đã nhập: ${parts.join(' · ')}.`, 'ok', 8000);
    reload();
  };
  const pushRolesSheet = async (b) => {
    const extra = [];
    try {
      const synced = JSON.parse(localStorage.getItem('sotay_sync') || 'null');
      if (Array.isArray(synced?.roles)) extra.push(...synced.roles);
    } catch { /* ignore */ }
    if (!(await confirmDialog('Đẩy danh mục role lên Google Sheet (tab ROLE)?', { ok: 'Đẩy xuống Sheet', danger: false }))) return;
    const r = await api('/gm/roles/push-sheet', { method: 'POST', body: { roles: extra } });
    if (r?.error) { toast(`Đẩy Sheet lỗi: ${r.error}`, 'error', 12000); return; }
    toast(`Đã ghi ${r?.total ?? 0} role (cập nhật ${r?.updated ?? 0}, thêm ${r?.appended ?? 0} dòng).`, 'ok', 8000);
  };

  root.append(
    h('h2', { class: 'display page-title' }, 'Sổ tay role'),
    h('div', { class: 'toolbar' },
      btn('Thêm role', 'primary', () => roleForm(null, reload)),
      btn('📖 Mở Sổ tay', '', () => openHandbook()),
      btn('Đẩy sổ tay xuống Sheet', '', (e) => run(e.currentTarget, () => pushRolesSheet(e.currentTarget))),
      btn('Nhập từ Sheet/Drive', '', (e) => run(e.currentTarget, () => importRolesSheet(e.currentTarget)))),
    h('div', { class: 'codex' }, h('aside', { class: 'codex-side' }, q, nav, facets), main));
  reload();
}

function roleForm(r, after) {
  const name = h('input', { class: 'input', value: r?.name || '', maxlength: '80' });
  const faction = h('select', { class: 'input' }, FACTION_KEYS.map((f) => h('option', { value: f, selected: (r?.faction || 'villager') === f }, FACTIONS[f])));
  const img = h('input', { class: 'input', value: r?.image_url || '', placeholder: 'Đường dẫn Google Drive hoặc địa chỉ ảnh', inputmode: 'url' });
  const desc = h('textarea', { class: 'input', rows: '6' }, r?.description || '');
  const pick = (known, cur) => h('select', { class: 'input' }, ['', ...known, ...(cur && !known.includes(cur) ? [cur] : [])]
    .map((v) => h('option', { value: v, selected: (cur || '') === v }, v || '— Chưa rõ —')));
  const difficulty = pick(DIFFICULTIES, r?.difficulty), timing = pick(TIMINGS, r?.timing);
  const preview = h('div', { style: 'max-width:240px;margin:0 auto' });
  const paint = () => preview.replaceChildren(roleCard({ name: name.value || 'Tên role', faction: faction.value, image_url: img.value.trim(), description: desc.value }, { cls: 'compact' }));
  let t;
  [name, img, desc].forEach((x) => x.addEventListener('input', () => { clearTimeout(t); t = setTimeout(paint, 300); }));
  faction.addEventListener('change', paint);
  paint();
  openModal({
    title: r ? 'Sửa role' : 'Thêm role',
    wide: true,
    body: h('div', { class: 'fields two' },
      h('div', { class: 'fields' },
        h('label', { class: 'field' }, h('span', {}, 'Tên role'), name),
        h('label', { class: 'field' }, h('span', {}, 'Phe'), faction),
        h('div', { class: 'fields two' },
          h('label', { class: 'field' }, h('span', {}, 'Độ khó'), difficulty),
          h('label', { class: 'field' }, h('span', {}, 'Thời điểm'), timing)),
        h('label', { class: 'field' }, h('span', {}, 'Ảnh thẻ (đường dẫn Drive được tự chuyển thành ảnh xem trước)'), img),
        h('label', { class: 'field' }, h('span', {}, 'Mô tả / luật chơi'), desc)),
      preview),
    actions: [{ label: 'Hủy' }, {
      label: r ? 'Lưu role' : 'Thêm role', kind: 'primary', onClick: async () => {
        const body = { name: name.value.trim(), faction: faction.value, image_url: img.value.trim(), description: desc.value.trim(),
          difficulty: difficulty.value, timing: timing.value };
        if (!body.name) { toast('Nhập tên role.', 'warn'); return false; }
        if (r) await api(`/gm/roles/${r.id}`, { method: 'PATCH', body });
        else await api('/gm/roles', { method: 'POST', body });
        toast('Đã lưu role.', 'ok'); after();
      },
    }],
  });
}

// =====================================================================
// Tab: Lịch sử
// =====================================================================
async function renderHistoryTab(root) {
  const from = h('input', { class: 'input', type: 'date', 'aria-label': 'Từ ngày' });
  const to = h('input', { class: 'input', type: 'date', 'aria-label': 'Đến ngày' });
  const player = h('select', { class: 'input', 'aria-label': 'Người chơi' }, h('option', { value: '' }, 'Mọi người chơi'));
  const role = h('select', { class: 'input', 'aria-label': 'Role' }, h('option', { value: '' }, 'Mọi role'),
    ...roles.map((r) => h('option', { value: String(r.id) }, r.name)));
  const list = h('div', {}, loadingBox('Đang tải…'));
  const load = async () => {
    const p = new URLSearchParams();
    // Dates sent as unix ms (schema stores ms): from = start of day, to = end of day, local time.
    if (from.value) p.set('from', String(new Date(from.value + 'T00:00:00').getTime()));
    if (to.value) p.set('to', String(new Date(to.value + 'T23:59:59.999').getTime()));
    if (player.value) p.set('playerId', player.value);
    if (role.value) p.set('roleId', role.value);
    const ss = await api('/gm/sessions?' + p).catch(() => null);
    if (!ss) return;
    if (!ss.length) return list.replaceChildren(h('p', { class: 'muted' }, 'Không có trận nào khớp bộ lọc.'));
    list.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Game', 'Ngày', 'Trạng thái', 'Số người', 'Phe thắng', 'Đồng bộ', ''].map((x) => h('th', { class: x === 'Số người' ? 'num' : '' }, x)))),
      h('tbody', {}, ss.map((s) => h('tr', {},
        h('td', {}, h('b', {}, s.name)),
        h('td', {}, fmtDate(s.ended_at || s.started_at || s.created_at)),
        h('td', {}, STATUS_LABEL[s.status] || s.status),
        h('td', { class: 'num' }, s.player_count ?? ''),
        h('td', {}, s.winner_faction ? factionChip(s.winner_faction) : '—'),
        h('td', {}, s.status === 'ended' ? syncBadge(s.sync, s.id, load) : ''),
        h('td', {}, h('div', { class: 'row' },
          btn('Chi tiết', 'ghost', () => sessionDetail(s.id), { sm: true }),
          s.status === 'ended' ? btn('Sửa kết quả', '', () => editResult(s.id, load), { sm: true }) : null,
          btn('Xóa', 'danger', (e) => deleteSession(e.currentTarget, s, load), { sm: true })))))))));
  };
  root.append(
    h('h2', { class: 'display page-title' }, 'Lịch sử trận'),
    h('div', { class: 'toolbar' }, from, to, player, role, btn('Lọc', 'primary', load),
      h('a', { class: 'btn btn-ghost', href: '/api/gm/export?type=sessions', download: '' }, 'Xuất Excel trận'),
      h('a', { class: 'btn btn-ghost', href: '/api/gm/export?type=assignments', download: '' }, 'Xuất Excel role')),
    list);
  [from, to, player, role].forEach((x) => x.addEventListener('change', load));
  load();
  const ps = await api('/gm/players').catch(() => []);
  player.append(...ps.map((p) => h('option', { value: String(p.id) }, p.label)));
}

// =====================================================================
// Tab: Xếp hạng (live from the Sheet's Profile tab; formulas there compute Points/Rank)
// =====================================================================
const BOARD_COLS = [['game', 'Game'], ['win', 'Win'], ['winRate', 'Win rate'], ['mvp', 'MVP'], ['bonus', 'Bonus'], ['afk', 'AFK'], ['points', 'Points']];
const BOARD_PROFILE = [['achievement', 'Thành tích'], ['strengths', 'Điểm mạnh'], ['style', 'Lối chơi'],
  ['favoriteRole', 'Role yêu thích'], ['hateRole', 'Role ghét'], ['bestRole', 'Role giỏi nhất'], ['worstRole', 'Role kém nhất'], ['mostRole', 'Role chơi nhiều nhất'],
  ['favoriteTeam', 'Phe yêu thích'], ['hateTeam', 'Phe ghét'], ['bestTeam', 'Phe mạnh nhất'], ['weakTeam', 'Phe yếu nhất']];
const fmtNum = (v) => v.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const fmtStat = (k, v) => (k === 'winRate' ? `${fmtNum(v)}%` : v ? fmtNum(v) : '–');
const POINTS_FORMULA = 'Điểm = Game × 0,5 + Win × 1,5 + MVP × 2 + Bonus − AFK × 2';

async function renderBoardTab(root) {
  let board = null, sortKey = 'rank', played = true;
  const q = h('input', { class: 'input board-search', type: 'search', placeholder: '🔍 Tìm người chơi theo tên hoặc emoji…', 'aria-label': 'Tìm người chơi' });
  const onlyPlayed = h('input', { type: 'checkbox', checked: true, onchange: (e) => { played = e.target.checked; paint(); } });
  const asOf = h('span', { class: 'muted small' });
  const body = h('div', {}, loadingBox('Đang tải từ Google Sheet…'));

  const profile = (p) => openModal({
    title: `${p.emoji} ${p.name}`,
    body: h('div', {},
      h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', {}, `#${p.rank || '–'}`), h('span', {}, 'Hạng')),
        ...BOARD_COLS.map(([k, l]) => h('div', { class: 'stat' }, h('b', {}, fmtStat(k, p[k])), h('span', {}, l)))),
      (() => {
        const rows = BOARD_PROFILE.filter(([k]) => p[k]);
        return rows.length ? h('dl', { class: 'kv' }, rows.map(([k, l]) => [h('dt', {}, l), h('dd', {}, p[k])]))
          : h('p', { class: 'muted' }, 'Chưa có hồ sơ lối chơi trên Sheet.');
      })()),
  });

  const paint = () => {
    if (!board) return;
    const nq = norm(q.value.trim());
    const all = board.players;
    // Negative points are not shown on the season board (they rank last anyway, so others' ranks don't change).
    // The poster above already shows the top 20: the plain rank view starts after them; searching or sorting by a stat shows everyone.
    const onPoster = new Set(sortKey === 'rank' && !nq ? rankedPlayers(board).slice(0, 20) : []);
    const list = all.filter((p) => !onPoster.has(p) && p.points >= 0 && (!played || p.game > 0) && (!nq || norm(p.name).includes(nq) || p.emoji.includes(q.value.trim())))
      .sort((a, b) => (sortKey === 'rank' ? (a.rank || 1e9) - (b.rank || 1e9) : b[sortKey] - a[sortKey] || (a.rank || 1e9) - (b.rank || 1e9)));
    const sum = (k) => all.reduce((a, p) => a + p[k], 0);
    const active = all.filter((p) => p.game > 0);
    const th = (k, l) => h('th', { class: 'num' }, h('button', {
      type: 'button', class: `th-sort${sortKey === k ? ' on' : ''}`, 'aria-pressed': String(sortKey === k),
      onclick: () => { sortKey = k; paint(); },
    }, l, sortKey === k ? (k === 'rank' ? ' ▲' : ' ▼') : ''));
    body.replaceChildren(
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('b', {}, active.length), h('span', {}, 'Người đã chơi')),
        h('div', { class: 'stat' }, h('b', {}, all.length), h('span', {}, 'Người trong Profile')),
        h('div', { class: 'stat' }, h('b', {}, sum('game')), h('span', {}, 'Tổng lượt chơi')),
        h('div', { class: 'stat' }, h('b', {}, sum('win')), h('span', {}, 'Tổng lượt thắng')),
        h('div', { class: 'stat' }, h('b', {}, sum('mvp')), h('span', {}, 'Tổng MVP'))),
      podium(rankedPlayers(board).slice(0, 3), { onPick: profile }), // honour the top 3
      poster(board),
      list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl board-tbl' },
        h('thead', {}, h('tr', {}, th('rank', '#'), h('th', {}, 'Người chơi'), BOARD_COLS.map(([k, l]) => th(k, l)))),
        h('tbody', {}, list.map((p) => h('tr', { class: `clickable${rankTier(p.rank) ? ' tier-' + rankTier(p.rank) : ''}`, tabindex: '0', onclick: () => profile(p), onkeydown: (e) => { if (e.key === 'Enter') profile(p); } },
          h('td', { class: 'num' }, h('span', { class: 'rk-place' }, p.rank || '–')),
          h('td', {}, h('span', { class: 'board-emoji' }, p.emoji), ' ', h('b', {}, p.name), cup(p.rank)),
          BOARD_COLS.map(([k]) => h('td', { class: `num${k === 'points' ? ' board-pts' : ''}` }, fmtStat(k, p[k]))))))))
        : h('p', { class: 'muted' }, 'Không có người chơi khớp bộ lọc.'));
  };

  const applyBoard = (data) => {
    board = data;
    asOf.textContent = board.asOf ? `Sheet cập nhật: ${board.asOf}` : '';
    paint();
  };
  const load = async () => {
    try {
      await apiGetSWR('/gm/dashboard', (data) => applyBoard(data), { ttlMs: 90_000, persist: true, staleMs: 604800_000 });
    } catch {
      if (!board) body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được dữ liệu từ Sheet.'));
    }
  };
  q.addEventListener('input', paint);
  root.append(
    h('h2', { class: 'display page-title' }, 'Bảng xếp hạng'),
    h('p', { class: 'muted small' }, POINTS_FORMULA),
    h('div', { class: 'board-toolbar' }, q,
      h('div', { class: 'board-meta' }, h('label', { class: 'row small' }, onlyPlayed, 'Chỉ người đã chơi'), asOf),
      btn('Tải lại từ Sheet', '', (e) => run(e.currentTarget, async () => {
        cacheForget('/gm/dashboard');
        try { applyBoard(await apiGet('/gm/dashboard', { fresh: true, persist: true, ttlMs: 90_000 })); }
        catch { toast('Không tải lại được từ Sheet.', 'error'); }
      }))),
    body);
  load();
}

// =====================================================================
// Tab: Sảnh danh vọng (the Sheet's All-stars tab, all seasons; players see the same page)
// =====================================================================
async function renderHallTab(root) {
  const body = h('div', {}, loadingBox('Đang tải All-stars từ Google Sheet…'));
  const load = async () => {
  try {
    await apiGetSWR('/hall', (data) => body.replaceChildren(hallOfFame(data)), { ttlMs: 120_000, persist: true, staleMs: 604800_000 });
  } catch {
    body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được dữ liệu từ Sheet.'));
  }
};
  root.append(
    h('div', { class: 'row', style: 'justify-content: space-between' },
      h('h2', { class: 'display page-title' }, 'Sảnh danh vọng'), btn('Tải lại', '', (e) => run(e.currentTarget, async () => { cacheForget('/hall'); await load(); }))),
    body);
  load();
}

// =====================================================================
// Tab: Cách chơi (the Sheet's "How to play" tab; players read it from their ❓ button). Edits go straight to the Sheet.
// =====================================================================
async function renderHowToTab(root) {
  let data = null;
  const body = h('div', { class: 'howto' }, loadingBox('Đang tải tab How to play từ Google Sheet…'));
  const load = async () => {
    try {
      await apiGetSWR('/gm/howto', (d) => { data = d; paint(); }, { ttlMs: 120_000, persist: true, staleMs: 604800_000 });
    } catch {
      if (!data) body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được dữ liệu từ Sheet.'));
    }
  };
  // One dialog for every edit: `fields` = [[label, value, multiline]]; toCells maps the typed values to Sheet cells A:C.
  const editor = (title, fields, toCells, send) => {
    const inputs = fields.map(([, v, multi]) => h(multi ? 'textarea' : 'input', { class: 'input', rows: multi ? 5 : null, value: v || '' }));
    openModal({
      title,
      body: h('div', { class: 'stack' }, fields.map(([l], i) => h('label', { class: 'field' }, h('span', {}, l), inputs[i]))),
      actions: [{ label: 'Hủy' }, { label: 'Lưu vào Sheet', kind: 'primary', onClick: async () => {
        try {
          data = await send(toCells(inputs.map((x) => x.value.trim())));
          cacheForget('/gm/howto'); cacheForget('/howto');
          paint(); toast('Đã lưu vào Google Sheet.', 'ok');
        }
        catch (e) { if (e.status === 409) await load(); throw e; }
      } }],
    });
  };
  const put = (row, old) => (next) => api('/gm/howto', { method: 'PUT', body: { row, old, next } });
  const add = (row, old) => (next) => api('/gm/howto', { method: 'POST', body: { row, old: row ? old : undefined, next } });
  const editBtn = (onclick) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick }, '✏️ Sửa');

  const paint = () => {
    const lastIntro = data.intro.at(-1);
    body.replaceChildren(
      ...data.intro.map((x) => h('div', { class: 'howto-item' },
        isHowToHeading(x.text) ? h('h3', { class: 'rules-group-title display howto-h' }, x.text) : h('p', { class: 'howto-p' }, x.text),
        editBtn(() => editor('Sửa đoạn', [['Nội dung (để trống để xóa)', x.text, true]], ([t]) => [t, '', ''], put(x.row, [x.text, '', '']))))),
      h('div', {}, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => editor('Thêm đoạn', [['Nội dung', '', true]], ([t]) => [t, '', ''],
        add(lastIntro?.row || 0, lastIntro && [lastIntro.text, '', ''])) }, '＋ Thêm đoạn')),
      ...data.sections.map((s) => {
        const last = s.terms.at(-1) || s.head || s;
        const lastCells = ['', last.k ?? last.title, last.v ?? ''];
        const term = (t, isHead) => h('tr', {},
          h(isHead ? 'th' : 'td', {}, isHead ? t.k : h('b', {}, t.k)), h(isHead ? 'th' : 'td', {}, t.v),
          h(isHead ? 'th' : 'td', { class: 'num' }, editBtn(() => editor(isHead ? 'Sửa tiêu đề cột' : 'Sửa từ',
            [['Từ khóa (để trống cả hai để xóa)', t.k], ['Giải nghĩa', t.v, true]], ([k, v]) => ['', k, v], put(t.row, ['', t.k, t.v])))));
        return h('section', {},
          h('div', { class: 'row', style: 'justify-content: space-between' },
            h('h3', { class: 'rules-group-title display' }, `📖 ${s.title}`),
            s.title ? editBtn(() => editor('Sửa tiêu đề mục', [['Tiêu đề', s.title]], ([t]) => ['', t, ''], put(s.row, ['', s.title, '']))) : null),
          h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
            s.head ? h('thead', {}, term(s.head, true)) : null,
            h('tbody', {}, s.terms.map((t) => term(t))))),
          h('button', { type: 'button', class: 'btn btn-sm mt-3', onclick: () => editor('Thêm từ', [['Từ khóa', ''], ['Giải nghĩa', '', true]],
            ([k, v]) => ['', k, v], add(last.row, lastCells)) }, '＋ Thêm từ'));
      }));
  };
  root.append(
    h('div', { class: 'row', style: 'justify-content: space-between' },
      h('h2', { class: 'display page-title' }, 'Cách chơi'), btn('Tải lại', '', (e) => run(e.currentTarget, load))),
    h('p', { class: 'muted small' }, 'Sửa hoặc thêm ở đây sẽ ghi thẳng vào tab How to play của Google Sheet; người chơi xem ở nút ❓.'),
    body);
  load();
}

async function deleteSession(b, s, after) {
  const msg = `Xóa game “${s.name}”?\nToàn bộ người chơi, role, kết quả của game này sẽ bị xóa khỏi web và không khôi phục được.`
    + (s.status === 'ended' ? '\nCác dòng kết quả của game này trên Google Sheet cũng sẽ bị xóa (điểm theo công thức Sheet tự tính lại).' : '\nGame đang diễn ra: người chơi đang trong game sẽ bị đưa ra.');
  if (!(await confirmDialog(msg, { ok: 'Xóa game', danger: true }))) return;
  run(b, async () => {
    await api(`/gm/sessions/${s.id}`, { method: 'DELETE' });
    toast(`Đã xóa ${s.name}.`, 'ok');
    dash = undefined;
    after();
  });
}

const EVENT_LABEL = {
  join: 'Tham gia', assign: 'Nhận role', request_approved: 'Duyệt yêu cầu role', conflict: 'Tranh chấp role',
  death: 'Chết', revive: 'Hồi sinh', transform: 'Hóa Sói', replace: 'Thay thế', role_change: 'Đổi role', role_removed: 'Xóa role',
  late_add: 'Thêm muộn', pause: 'Tạm dừng', resume: 'Tiếp tục', end: 'Kết thúc', result_edit: 'Sửa kết quả', couple: 'Ghép couple', undo_death: 'Hoàn tác chết',
};
const SOURCE_LABEL = { random: 'Ngẫu nhiên', request: 'Xin role', gm: 'Quản trò', transform: 'Hóa Sói', replace: 'Thay thế' };
const ENDED_LABEL = { replaced: 'chuyển cho người thay', changed: 'đã đổi', transformed: 'đã Hóa Sói' };
const EVENT_KEY = { role: 'Role', source: 'Nguồn', winnerFaction: 'Phe thắng', winnerIds: 'Người thắng', mvpId: 'Xuất sắc nhất', bonusId: 'Điểm thưởng', bonusIds: 'Điểm thưởng', judgeIds: 'Thẩm Phán', playerIds: 'Couple' };
const LIFE_VALUE = { alive: 'Sống', dead: 'Chết', revived: 'Hồi sinh' };

// Fix a finished game's winner / MVP / bonus; the server rewrites its Sheet rows.
async function editResult(id, after) {
  const d = await api(`/gm/sessions/${id}`).catch(() => null);
  if (!d) return;
  const idOf = (x) => (x && typeof x === 'object' ? x.id : x ?? null);
  resultDialog({
    members: d.members.filter((m) => m.status !== 'pending').map((m) => ({ player: m.player, life: m.life, couple: m.couple,
      assignment: (m.assignments || []).find((a) => a.active) || (m.assignments || []).at(-1) })),
    title: `Sửa kết quả: ${d.session.name}`, ok: 'Lưu kết quả',
    init: { winnerFaction: d.session.winner_faction, winnerIds: (d.winners || []).map(idOf),
      mvpId: idOf(d.mvp) ?? d.session.mvp_player_id, bonusIds: (d.bonus || []).map(idOf), judgeIds: (d.judges || []).map(idOf) },
    submit: async (result) => {
      await api(`/gm/sessions/${id}/result`, { method: 'PUT', body: result });
      toast('Đã sửa kết quả. Google Trang tính đang được cập nhật lại.', 'ok', 5000);
      after?.();
    },
  });
}

async function sessionDetail(id) {
  const body = h('div', {}, loadingBox('Đang tải…'));
  const { close } = openModal({ title: 'Chi tiết trận', body, wide: true });
  let d;
  try { d = await api(`/gm/sessions/${id}`); } catch { return close(); }
  const S = d.session;
  const byId = new Map(d.members.map((m) => [m.player.id, m.player]));
  const pl = (x) => x == null ? '—' : typeof x === 'object' ? x.label : (byId.get(x)?.label || `#${x}`);
  const idOf = (x) => x == null ? null : typeof x === 'object' ? x.id : x;
  const winners = new Set((d.winners || []).map((p) => idOf(p)));
  const mvpId = idOf(d.mvp) ?? S.mvp_player_id, bonusIds = new Set((d.bonus || []).map(idOf)), judgeIds = new Set((d.judges || []).map(idOf));
  const evData = (e) => {
    let x = e.data ?? e.data_json;
    if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return x; } }
    if (!x || typeof x !== 'object') return '';
    // Event payloads are stored with English keys/values; show them in Vietnamese. Numbers under id-like keys are players.
    const who = (v) => (Array.isArray(v) ? v.map(pl).join(', ') : pl(v));
    const val = (k, v) => (/Ids?$/.test(k) || (e.type === 'replace' && (k === 'from' || k === 'to')) ? who(v)
      : SOURCE_LABEL[v] || FACTIONS[v] || LIFE_VALUE[v] || (typeof v === 'object' ? JSON.stringify(v) : v));
    if (x.from != null || x.to != null) return `${val('from', x.from) ?? '?'} → ${val('to', x.to) ?? '?'}`;
    return Object.entries(x).map(([k, v]) => `${EVENT_KEY[k] || k}: ${val(k, v)}`).join(', ');
  };
  body.replaceChildren(
    h('h3', { class: 'display', style: 'font-size:1.7rem;margin-bottom:10px' }, S.name),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Trạng thái'), h('dd', {}, STATUS_LABEL[S.status] || S.status),
      h('dt', {}, 'Tạo lúc'), h('dd', {}, fmtDate(S.created_at)),
      h('dt', {}, 'Bắt đầu'), h('dd', {}, fmtDate(S.started_at) || '—'),
      h('dt', {}, 'Kết thúc'), h('dd', {}, fmtDate(S.ended_at) || '—'),
      h('dt', {}, 'Phe thắng'), h('dd', {}, S.winner_faction ? factionChip(S.winner_faction) : '—'),
      h('dt', {}, 'Xuất sắc nhất'), h('dd', {}, pl(d.mvp ?? S.mvp_player_id)),
      h('dt', {}, 'Điểm thưởng'), h('dd', {}, (d.bonus || []).map(pl).join(', ') || '—'),
      h('dt', {}, 'Thẩm Phán'), h('dd', {}, (d.judges || []).map(pl).join(', ') || '—'),
      h('dt', {}, 'Người thắng'), h('dd', {}, (d.winners || []).map(pl).join(', ') || '—'),
      S.status === 'ended' ? [h('dt', {}, 'Đồng bộ'), h('dd', {}, syncBadge(d.sync, S.id, () => { close(); sessionDetail(id); }))] : null),
    S.status === 'ended' ? h('div', { class: 'row' }, btn('Sửa kết quả', '', () => editResult(id, () => { close(); sessionDetail(id); }), { sm: true })) : null,
    h('h3', { class: 'section-title' }, 'Người chơi'),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Người chơi', 'Role (theo thứ tự)', 'Sống/chết', 'Kết quả'].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.members.map((m) => {
        const asg = [...(m.assignments || [])].sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
        return h('tr', {},
          h('td', {}, m.player.label),
          h('td', {}, asg.length ? asg.map((a, i) => h('div', {},
            i ? '→ ' : '', h('b', {}, a.role_name), ' ', factionChip(a.role_faction),
            h('span', { class: 'muted small' }, ` ${SOURCE_LABEL[a.source] || a.source || ''}${a.ended_reason ? ', ' + (ENDED_LABEL[a.ended_reason] || a.ended_reason) : ''}`))) : h('span', { class: 'muted' }, '—')),
          h('td', {}, LIFE_LABEL[m.life] || m.life || ''),
          h('td', {}, h('div', { class: 'row' },
            m.status === 'left' ? h('span', { class: 'badge' }, 'Rời trận') : null,
            m.couple ? h('span', { class: 'badge' }, '💞 Couple') : null,
            winners.has(m.player.id) ? h('span', { class: 'badge badge-ok' }, 'Thắng') : null,
            m.player.id === mvpId ? h('span', { class: 'badge badge-gold' }, 'Xuất sắc nhất') : null,
            bonusIds.has(m.player.id) ? h('span', { class: 'badge badge-gold' }, 'Điểm thưởng') : null,
            judgeIds.has(m.player.id) ? h('span', { class: 'badge' }, '⚖️ Thẩm Phán') : null)));
      })))),
    h('h3', { class: 'section-title' }, 'Diễn biến'),
    d.events?.length ? h('ol', { class: 'events' }, d.events.map((e) => h('li', {},
      h('time', {}, new Date(+e.created_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })),
      h('span', {}, h('b', {}, EVENT_LABEL[e.type] || e.type), e.player_id ? ` ${pl(e.player_id)}` : '', evData(e) ? h('span', { class: 'muted' }, ` (${evData(e)})`) : null))))
      : h('p', { class: 'muted' }, 'Không có sự kiện.'));
}

boot();

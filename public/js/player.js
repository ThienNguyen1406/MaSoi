import { api, connectWs, coalesce, onUnauthorized, setPin } from './api.js';
import { apiGet, apiGetSWR } from './apicache.js';
import { initVoice } from './voice.js';
import {
  h, toast, openModal, roleCard, roleArt, cardBack, factionChip, play, soundToggle, musicToggle,
  historyList, reducedMotion, podium, poster, hallOfFame, isHowToHeading, rankList, rankedPlayers, FACTIONS, FACTION_KEYS,
  lsGet, lsSet, loadingBox, setBtnLoading, birthdayPopup, rulesModal, openHandbook,
} from './ui.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const EMOJIS = ['🐺', '🦊', '🐻', '🐱', '🐼', '🦁', '🐯', '🐸', '🐵', '🦉', '🐍', '🦇', '🌙', '🔥', '💀', '👻', '🎃', '🍀', '⭐', '🌹', '🐰', '🐧', '🦄', '🐲'];

let me = null;        // Player
let state = null;     // last /player/state
let ended = null;     // {id, name, info} – session that just ended while we were in it
let hidden = false;   // privacy toggle for the role card
let ws = null;
let rv = null;        // reveal overlay controller
let skipNext = false; // user skipped the reveal before the result arrived
const voice = initVoice({ onAvailable: (on) => { $('ptabs').hidden = !on; if (!on) showTab('role'); } });
$('room-tab').append(voice.el);
// "Role" | "Phòng" tabs, shown once the player holds a role in a live game.
function showTab(name) {
  $('ptab-role').setAttribute('aria-selected', String(name === 'role'));
  $('ptab-room').setAttribute('aria-selected', String(name === 'room'));
  app.hidden = name === 'room';
  $('room-tab').hidden = name !== 'room';
}
$('ptab-role').addEventListener('click', () => showTab('role'));
$('ptab-room').addEventListener('click', () => showTab('room'));
let pendingPin = null; // code typed on the login screen, sent once the game asks for it

// ---------- boot / auth ----------
onUnauthorized(() => { me = null; ws?.close(); ws = null; renderLogin(); });

async function boot() {
  const r = await api('/me', { quiet: true }).catch(() => ({ who: null }));
  if (r.who === 'player') { me = r.player; startLoggedIn(); } else renderLogin();
  birthdayPopup(me?.id);
}

function startLoggedIn() {
  $('userbar').hidden = false;
  $('who').textContent = me.label;
  refresh();
  ws ||= connectWs(onMsg, (up) => {
    $('conn').classList.toggle('off', !up);
    $('conn').title = up ? 'Đã kết nối realtime' : 'Mất kết nối, đang thử lại…';
  });
}

function onMsg(m) {
  voice.onMsg(m);
  if (m.type === 'voice' || m.type === 'room') return; // voice events never change the game state
  if (m.type === 'conflict') toast(`Có từ 2 người cùng xin ${m.roleName}: role này chỉ còn bốc ngẫu nhiên. Hãy bấm Ngẫu nhiên.`, 'warn', 8000);
  refresh();
}

soundToggle($('btn-sound'));
musicToggle($('btn-music'));
$('btn-rules').addEventListener('click', rulesModal);
$('btn-howto').addEventListener('click', showHowTo);
$('btn-history').addEventListener('click', showHistory);
$('btn-board').addEventListener('click', showBoard);
// Floating chat button: opens the "Tham gia nhà chung" panel to its left; Escape or a second click closes it.
const fab = $('btn-fab'), fabPanel = $('fab-panel');
const setFab = (open) => { fabPanel.hidden = !open; fab.setAttribute('aria-expanded', String(open)); };
fab.addEventListener('click', () => setFab(fabPanel.hidden));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !fabPanel.hidden) setFab(false); });
$('btn-hall').addEventListener('click', showHall);
$('btn-logout').addEventListener('click', async () => {
  await api('/logout', { method: 'POST' }).catch(() => {});
  location.reload();
});

// ---------- login / register ----------
function renderLogin() {
  $('userbar').hidden = true;
  const q = h('input', { class: 'input', type: 'text', placeholder: 'Tên hoặc biểu tượng, ví dụ 🐺 Minh', autocomplete: 'off', id: 'login-name' });
  const results = h('div', { class: 'pick-list' });
  const nameErr = h('p', { class: 'field-err', role: 'alert' });
  const pinErr = h('p', { class: 'field-err', role: 'alert' });
  const pins = pinBoxes();
  pins.onInput(() => { pinErr.textContent = ''; });
  let t, picked = null; // profile chosen from the suggestions
  // Picking a profile only fills the name box; the player logs in by pressing "Nhận role".
  const pick = (p) => {
    picked = p; q.value = p.label;
    q.removeAttribute('aria-invalid'); nameErr.textContent = '';
    results.replaceChildren();
    if (!pins.value()) pins.focus();
  };
  const lookup = async () => {
    const v = q.value.trim();
    if (!v) { results.replaceChildren(); return null; }
    const list = await api('/players/lookup?q=' + encodeURIComponent(v)).catch(() => null);
    if (!list || q.value.trim() !== v) return null;
    results.replaceChildren(...(list.length
      ? [...(list.length > 1 ? [h('p', { class: 'muted small' }, 'Chọn đúng hồ sơ của bạn:')] : []),
        ...list.map((p) => h('button', { class: 'btn pick', type: 'button', onclick: () => pick(p) }, p.label))]
      : [h('p', { class: 'muted small' }, 'Không tìm thấy hồ sơ. Hãy chuyển sang tab Người chơi mới.')]));
    return list;
  };
  q.addEventListener('input', () => {
    picked = null;
    q.removeAttribute('aria-invalid');
    nameErr.textContent = '';
    clearTimeout(t);
    t = setTimeout(lookup, 250);
  });
  const loginBtn = h('button', { class: 'btn btn-primary btn-xl', type: 'submit' }, 'Nhận role');
  // Enter / "Nhận role": uses the picked profile, or the only match; several matches stay listed to pick from.
  const loginForm = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault(); clearTimeout(t);
    nameErr.textContent = ''; pinErr.textContent = '';
    if (!q.value.trim()) {
      q.setAttribute('aria-invalid', 'true');
      nameErr.textContent = 'Nhập tên hoặc biểu tượng của bạn.';
      return q.focus();
    }
    if (picked) return login(picked.id);
    const list = await lookup();
    if (list?.length === 1) { pick(list[0]); login(list[0].id); }
    else if (list?.length > 1) {
      nameErr.textContent = 'Có nhiều hồ sơ trùng tên. Hãy chọn đúng tên bạn trong danh sách phía trên.';
      results.querySelector('.pick')?.focus();
    } else if (list) {
      q.setAttribute('aria-invalid', 'true');
      nameErr.textContent = 'Không tìm thấy hồ sơ. Kiểm tra tên hoặc chuyển sang tab Người chơi mới.';
    }
  } },
  h('div', { class: 'field' }, h('label', { class: 'field-title', for: 'login-name' }, 'Tên của bạn'), q, results, nameErr),
  h('div', { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'field-title' }, 'Tự nghĩ ra 3 số bất kỳ'), pins.toggleBtn),
    h('p', { class: 'muted small' }, 'Không ai cấp số này: bạn tự chọn, ví dụ 527. Nếu ván này bạn đã chọn rồi thì nhập lại đúng 3 số đó để xem lại role mình đã bốc trong trận. Mã chỉ có giá trị 1 trận.'),
    pins.el, pinErr),
  loginBtn,
  h('p', { class: 'muted small center' }, 'Nhớ 3 số này: muốn xem lại role trong trận, chỉ cần chọn tên và nhập lại đúng 3 số.'));
  login = (id) => {
    const p = pins.value();
    if (!p) {
      pinErr.textContent = 'Nhập đủ 3 số bạn tự chọn.';
      pins.setInvalid(true);
      return pins.focus();
    }
    doLogin(id, p, loginBtn);
  };

  const em = h('input', { class: 'input emoji-input', maxlength: '16', placeholder: '😀', 'aria-label': 'Biểu tượng (chọn ở trên)', autocomplete: 'off' });
  const nm = h('input', { class: 'input', maxlength: '40', placeholder: 'Tên hiển thị (vd: Minh)', 'aria-label': 'Tên hiển thị', autocomplete: 'nickname' });
  const regErr = h('p', { class: 'field-err', role: 'alert' });
  em.addEventListener('input', () => { em.removeAttribute('aria-invalid'); regErr.textContent = ''; });
  nm.addEventListener('input', () => { nm.removeAttribute('aria-invalid'); regErr.textContent = ''; });
  const picker = h('div', { class: 'emoji-row' }, EMOJIS.map((e) => h('button', {
    type: 'button', class: 'emoji-btn', 'aria-label': `Chọn ${e}`,
    onclick: (ev) => {
      em.value = e;
      em.removeAttribute('aria-invalid');
      regErr.textContent = '';
      picker.querySelectorAll('.is-on').forEach((x) => x.classList.remove('is-on'));
      ev.currentTarget.classList.add('is-on');
    },
  }, e)));
  const regBtn = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Đăng ký và vào chơi');
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    regErr.textContent = '';
    const emoji = em.value.trim(), name = nm.value.trim();
    if (!emoji || !name) {
      if (!emoji) em.setAttribute('aria-invalid', 'true');
      if (!name) nm.setAttribute('aria-invalid', 'true');
      regErr.textContent = 'Cần nhập cả biểu tượng và tên hiển thị.';
      return (!emoji ? em : nm).focus();
    }
    setBtnLoading(regBtn, true);
    try {
      me = await api('/players/register', { method: 'POST', body: { emoji, name } });
      const p = pins.value(); // 3 digits typed above, if any (else the game asks for them)
      if (p) { pendingPin = p; setPin(p); }
      startLoggedIn();
    }
    catch { setBtnLoading(regBtn, false); }
  } }, picker, h('div', { class: 'row' }, em, h('div', { class: 'grow' }, nm)), regErr, regBtn);

  const tabRet = h('button', { type: 'button', class: 'auth-tab', role: 'tab', id: 'tab-returning', 'aria-selected': 'true', 'aria-controls': 'panel-returning' }, 'Đã có hồ sơ');
  const tabNew = h('button', { type: 'button', class: 'auth-tab', role: 'tab', id: 'tab-new', 'aria-selected': 'false', 'aria-controls': 'panel-new' }, 'Người chơi mới');
  const returningSec = h('section', { id: 'panel-returning', role: 'tabpanel', 'aria-labelledby': 'tab-returning' }, loginForm);
  const newSec = h('section', { id: 'panel-new', role: 'tabpanel', 'aria-labelledby': 'tab-new', hidden: true }, form);
  const switchTab = (isRet) => {
    tabRet.setAttribute('aria-selected', String(isRet));
    tabNew.setAttribute('aria-selected', String(!isRet));
    returningSec.hidden = !isRet;
    newSec.hidden = isRet;
    (isRet ? q : nm).focus();
  };
  tabRet.addEventListener('click', () => switchTab(true));
  tabNew.addEventListener('click', () => switchTab(false));

  const joinBox = h('div', { class: 'land-join', id: 'vao-choi' },
    h('h2', { class: 'land-h display' }, 'Tham gia game cùng mọi người'),
    h('div', { class: 'auth-tabs', role: 'tablist', 'aria-label': 'Chọn cách vào game' }, tabRet, tabNew),
    returningSec,
    newSec);
  // No autofocus: on a phone it would jump past the intro and open the keyboard.
  app.replaceChildren(h('div', { class: 'login landing' }, ...landing(joinBox, switchTab)));
}

// ---------- landing (logged-out visitors): hero, 4 tiles (roles, top players, how to play, join), then the join form ----------
const HB_FACTION = { dan: 'villager', soi: 'wolf', solo: 'solo', dac: 'neutral', khac: 'unknown' };
function landing(joinBox, switchTab) {
  const go = (isNew) => { switchTab(!isNew); joinBox.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }); };
  const msgr = $('fab-panel').querySelector('a').href;
  // Each tile: icon, title, a teaser that live data fills in, and one action on click.
  const tile = (cls, icon, title, text, onclick, teaser = null) => h('button', { class: `land-tile ${cls}`, type: 'button', onclick },
    h('span', { class: 'land-tile-icon', 'aria-hidden': 'true' }, icon),
    h('b', { class: 'land-tile-title display' }, title),
    h('span', { class: 'land-tile-text' }, text),
    teaser);
  const fan = h('span', { class: 'land-fan', 'aria-hidden': 'true' });
  const tops = h('span', { class: 'land-pod' });
  const tRoles = tile('t-roles', '🎴', 'Vai trò', 'Dân làng, Sói, Solo và phe Đặc biệt.', () => openHandbook(), fan);
  const tTop = tile('t-top', '🏆', 'Cao thủ', 'Bảng xếp hạng và sảnh danh vọng từng mùa.', showBoard, tops);
  const tHow = tile('t-how', '📜', 'Cách chơi', 'Tạo hồ sơ → tự nghĩ 3 số làm mã riêng → bốc role trên điện thoại.', showHowTo);
  const tJoin = tile('t-join', '🚪', 'Tham gia game cùng mọi người', 'Đã có hồ sơ? Chọn tên, tự nghĩ 3 số và nhận role.', () => go(false));

  const fillTop = (board) => {
    const list = rankedPlayers(board);
    if (!list.length) return;
    tTop.querySelector('.land-tile-text').textContent = `${list.length} người trên bảng xếp hạng mùa này.`;
    // Mini podium like the board's: columns 2 · 1 · 3, each with emoji, name and a pedestal.
    const [a, b, c] = list;
    tops.replaceChildren(...[[b, 2], [a, 1], [c, 3]].filter(([p]) => p).map(([p, slot]) => h('span', { class: `land-pod-col s${slot} m${Math.min(p.rank || slot, 3)}` },
      h('span', { class: 'land-pod-ava' }, p.emoji),
      h('span', { class: 'land-pod-name' }, p.name),
      h('span', { class: 'land-pod-block' }, p.rank || slot))));
  };
  const fillRoles = ({ roles: all = [] }) => {
    if (!all.length) return;
    tRoles.querySelector('.land-tile-title').textContent = `${all.length} vai trò`;
    // One illustrated role per faction, fanned like a hand of cards (--i / --n place each card).
    const pick = ['soi', 'dan', 'solo', 'dac'].map((f) => all.find((r) => r.f === f && r.img)).filter(Boolean);
    fan.style.setProperty('--n', pick.length);
    fan.replaceChildren(...pick.map((r, i) => h('span', { class: `land-card f-${HB_FACTION[r.f]}`, style: `--i:${i}`, title: r.name },
      roleArt({ faction: HB_FACTION[r.f], image_url: r.img }))));
  };
  try { const b = JSON.parse(lsGet('ms_board')); if (b) fillTop(b); } catch { /* corrupt copy: ignore */ }
  apiGetSWR('/board', (b) => { lsSet('ms_board', JSON.stringify(b)); fillTop(b); }, { ttlMs: 90_000, persist: true, staleMs: 604800_000 }).catch(() => {});
  apiGetSWR('/handbook', fillRoles, { ttlMs: 300_000, persist: true, staleMs: 604800_000 }).catch(() => {});

  return [
    h('header', { class: 'land-hero' },
      h('h1', {}, 'Ma Sói Làng Béo'),
      h('p', { class: 'lead' }, 'Đêm nay ai là Sói?'),
      h('p', { class: 'land-pitch' }, 'Sói thì gian, nhưng người Làng Béo thì thật lòng. Vào chơi một ván là thành người quen.'),
      h('div', { class: 'land-cta' },
        h('button', { class: 'btn btn-primary btn-xl', type: 'button', onclick: () => go(true) }, 'Tham gia ngay'),
        h('a', { class: 'btn btn-secondary', href: msgr, target: '_blank', rel: 'noopener noreferrer' }, '💬 Vào nhóm Messenger'))),
    h('nav', { class: 'land-tiles', 'aria-label': 'Khám phá Làng Béo' }, tRoles, tTop, tHow, tJoin),
    joinBox,
  ];
}

let login; // set by renderLogin: reads the code boxes, then doLogin
async function doLogin(id, pin, submitBtn) {
  setBtnLoading(submitBtn, true);
  try {
    me = await api('/players/login', { method: 'POST', body: { id } });
    pendingPin = pin; setPin(pin);
    startLoggedIn();
  } catch { setBtnLoading(submitBtn, false); }
}

// Three one-digit boxes: typing moves on, Backspace moves back, pasting "123" fills all.
function pinBoxes() {
  const inputCbs = [];
  const boxes = [0, 1, 2].map((i) => h('input', {
    class: 'input pin-box', type: 'password', inputmode: 'numeric', autocomplete: 'off', 'aria-label': `Số bí mật thứ ${i + 1}`,
    // Several digits landing in one box (paste, autofill, fast typing) spill into the following boxes.
    oninput: (e) => {
      const d = e.target.value.replace(/\D/g, '');
      e.target.value = '';
      [...d].slice(0, 3 - i).forEach((c, j) => { boxes[i + j].value = c; });
      boxes.forEach((b) => b.removeAttribute('aria-invalid'));
      const next = Math.min(2, i + d.length);
      if (d) boxes[next].focus();
      inputCbs.forEach((cb) => cb());
    },
    onkeydown: (e) => { if (e.key === 'Backspace' && !e.target.value && i > 0) boxes[i - 1].focus(); },
  }));
  let shown = false;
  const toggleBtn = h('button', {
    type: 'button', class: 'pin-eye', 'aria-pressed': 'false',
    onclick: () => {
      shown = !shown;
      boxes.forEach((b) => { b.type = shown ? 'text' : 'password'; });
      toggleBtn.setAttribute('aria-pressed', String(shown));
      toggleBtn.textContent = shown ? 'Ẩn' : 'Hiện';
    },
  }, 'Hiện');
  return {
    el: h('div', { class: 'pin-boxes' }, boxes),
    toggleBtn,
    value: () => { const v = boxes.map((b) => b.value).join(''); return /^\d{3}$/.test(v) ? v : null; },
    focus: () => (boxes.find((b) => !b.value) || boxes[0]).focus(),
    setInvalid: (flag) => boxes.forEach((b) => {
      if (flag && !b.value) b.setAttribute('aria-invalid', 'true');
      else b.removeAttribute('aria-invalid');
    }),
    onInput: (cb) => { inputCbs.push(cb); },
  };
}

// ---------- state ----------
const refresh = coalesce(async () => {
  if (!me) return;
  let s;
  try { s = await api('/player/state', { quiet: true }); }
  catch (e) { if (e.status !== 401) toast(e.message, 'error'); rv?.close(); return; }
  onState(s);
});

function onState(s) {
  const prev = state;
  state = s;
  // Contract: ended sessions are not returned, so detect "was in a session, now none".
  if (prev?.session && !s.session && prev.membership?.status === 'approved') {
    ended = { id: prev.session.id, name: prev.session.name, info: null };
    api('/player/history', { quiet: true }).then((list) => {
      if (ended) { ended.info = list.find((x) => x.session_id === ended.id) || null; if (!state.session) render(); }
    }).catch(() => {});
  }
  if (s.session) ended = null;

  if (s.pin === 'wrong' || s.pin === 'locked') setPin(null);
  if (s.pin === 'wrong') toast('Sai mã. Thử lại.', 'error');
  const a = s.assignment, pa = prev?.assignment;
  const isNew = a && (!pa || pa.created_at !== a.created_at || pa.role_id !== a.role_id);
  if (isNew && prev?.pin === 'ok') { // not when the code just unlocked an old role
    hidden = false;
    if (rv) rv.show(a);
    else if (!skipNext) { rv = openReveal(); rv.show(a); }
  }
  if (a) skipNext = false;
  render();
}

let autoJoined = null; // game id this page already auto-joined
function render() {
  const s = state;
  if (!s) return;
  const sess = s.session, m = s.membership;
  voice.setAvailable(!!(s.assignment && m?.status === 'approved' && sess && sess.status !== 'ended'));
  let view;
  if (!sess) view = ended ? endedView() : notice('Chưa có game', 'Quản trò chưa mở game nào. Trang sẽ tự cập nhật khi game được mở.');
  else if (sess.status === 'draft') view = notice(sess.name, 'Quản trò đang chuẩn bị game. Chờ một chút nhé.');
  else if (!m && autoJoined !== sess.id) { // logged in + game open → join automatically (once per game, so a GM "Loại" sticks)
    autoJoined = sess.id;
    view = notice(sess.name, 'Đang vào game…');
    api('/player/join', { method: 'POST' }).then(refresh, refresh);
  }
  else if (!m) view = joinView(sess);
  else if (m.status === 'pending') view = notice(sess.name, 'Đã gửi yêu cầu tham gia. Chờ quản trò duyệt.');
  else if (m.status === 'left') view = notice(sess.name, 'Bạn đã được thay thế và rời trận này. Trận vẫn được lưu trong lịch sử của bạn.');
  else if (s.pin === 'unset' && pendingPin) { // code typed at login: use it for this game
    const p = pendingPin; pendingPin = null;
    view = notice(sess.name, 'Đang vào game…');
    api('/player/pin', { method: 'POST', body: { pin: p } }).then(() => { setPin(p); refresh(); }, refresh);
  }
  else if (s.pin === 'unset') view = pinView(sess, true);
  else if (s.pin === 'locked') view = notice(sess.name, 'Nhập sai mã quá nhiều lần. Nhờ quản trò đặt lại mã cho bạn.');
  else if (s.pin !== 'ok') view = pinView(sess, false);
  else if (s.assignment) view = myRoleView(s);
  else view = drawView(s);
  app.classList.toggle('wrap-wide', !!view.querySelector('.fcols')); // faction columns need room
  app.replaceChildren(view);
}

// ---------- views ----------
function notice(title, text, extra) {
  return h('section', { class: 'notice' },
    h('div', { class: 'notice-art' }, cardBack()),
    h('h2', { class: 'display' }, title),
    h('p', {}, text),
    extra ? h('div', { class: 'actions' }, extra) : null);
}

function banner(content, kind = 'info', action) {
  return h('div', { class: `banner banner-${kind}` }, h('div', { class: 'grow' }, content), action || null);
}

function joinView(sess) {
  const b = h('button', { class: 'btn btn-primary btn-xl', type: 'button', onclick: async () => {
    b.disabled = true;
    try { await api('/player/join', { method: 'POST' }); refresh(); } catch { b.disabled = false; }
  } }, 'Tham gia');
  return notice(sess.name, sess.status === 'playing'
    ? 'Trận đã bắt đầu. Bấm Tham gia để vào game, quản trò sẽ phân role cho bạn.'
    : 'Game đang mở. Bấm Tham gia để vào game.', b);
}

// Pick (first time) or enter this game's 3-digit code.
function pinView(sess, isNew) {
  const pins = pinBoxes();
  const pinErr = h('p', { class: 'field-err', role: 'alert' });
  pins.onInput(() => { pinErr.textContent = ''; });
  const b = h('button', { class: 'btn btn-primary', type: 'submit' }, isNew ? 'Đặt mã' : 'Xem role');
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    const v = pins.value();
    if (!v) {
      pinErr.textContent = 'Nhập đủ 3 số bạn tự chọn.';
      pins.setInvalid(true);
      return pins.focus();
    }
    setBtnLoading(b, true);
    try {
      if (isNew) await api('/player/pin', { method: 'POST', body: { pin: v } });
      setPin(v);
      await refresh();
    } catch { setBtnLoading(b, false); }
  } }, h('div', { class: 'field-head' }, h('span', { class: 'field-title' }, isNew ? 'Tự nghĩ ra 3 số bất kỳ' : '3 số bạn đã chọn'), pins.toggleBtn), pins.el, pinErr, b);
  form.classList.add('pin-form');
  setTimeout(() => pins.focus());
  return notice(sess.name, isNew
    ? 'Tự nghĩ ra 3 số bất kỳ (ví dụ 527) làm mã riêng cho trận này, không ai cấp cho bạn. Nhớ nó: mỗi lần xem lại role phải nhập đúng 3 số này.'
    : 'Nhập lại 3 số bạn đã tự chọn cho trận này để xem role.', form);
}

function drawView(s) {
  const sess = s.session, req = s.request;
  const total = s.roles.reduce((n, r) => n + Math.max(0, r.remaining), 0);
  const parts = [h('h2', { class: 'display page-title' }, sess.name)];
  if (sess.paused) parts.push(banner('Game đang tạm dừng. Tạm thời chưa thể Ngẫu nhiên hoặc xin role.', 'warn'));
  else if (sess.status === 'playing') parts.push(banner('Trận đã bắt đầu. Quản trò sẽ phân role cho bạn.'));

  if (req?.status === 'pending') {
    parts.push(banner(['Đang chờ quản trò duyệt role ', h('b', {}, req.role_name), '.'], 'info',
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: cancelRequest }, 'Hủy yêu cầu')));
  } else if (req?.status === 'conflict') {
    parts.push(banner(['Có từ 2 người cùng xin ', h('b', {}, req.role_name), ': role này chỉ còn bốc ngẫu nhiên. Hãy bấm Ngẫu nhiên để nhận role.'], 'warn'));
  } else if (req?.status === 'rejected') {
    parts.push(banner(['Quản trò đã từ chối yêu cầu role ', h('b', {}, req.role_name), '. Bạn có thể Ngẫu nhiên hoặc xin role khác.'], 'warn'));
  }

  parts.push(h('div', { class: 'draw-box' },
    h('button', { class: 'btn btn-primary btn-xl', type: 'button', disabled: !s.canDraw || total === 0 || !s.randomLeft, onclick: doRandom }, 'Bốc role ngẫu nhiên'),
    h('p', { class: 'muted small' }, !s.randomLeft ? 'Bạn đã dùng hết lượt bốc ngẫu nhiên. Hãy xin role hoặc chờ quản trò phân role.'
      : `${total ? `Còn ${total} role trong kho` : 'Đã hết role'} · còn ${s.randomLeft} lượt bốc`)));
  parts.push(h('h3', { class: 'section-title' }, 'Các role trong game'), catalog(s, true));
  return h('section', {}, parts);
}

// Roles in one column per faction (empty factions hidden).
function catalog(s, withActions) {
  if (!s.roles.length) return h('p', { class: 'muted' }, 'Game chưa có role nào.');
  return h('div', { class: 'fcols' }, FACTION_KEYS.map((f) => {
    const roles = s.roles.filter((r) => r.faction === f);
    return roles.length ? h('section', { class: `fcol f-${f}` },
      h('h4', { class: 'fcol-head' }, factionChip(f), h('span', { class: 'muted small' }, `${roles.reduce((n, r) => n + r.quantity, 0)} role`)),
      h('ul', { class: 'catalog' }, roles.map((r) => catItem(s, r, withActions)))) : null;
  }));
}

function catItem(s, r, withActions) {
  const out = r.remaining <= 0;
  return h('li', { class: `cat-item f-${r.faction}${out ? ' is-out' : ''}` },
    h('div', { class: 'cat-thumb' }, roleArt(r)),
    h('div', { class: 'cat-info' },
      h('span', { class: 'cat-name' }, r.name),
      h('span', { class: 'cat-stock' }, out ? 'Hết' : r.randomOnly ? `Còn ${r.remaining}/${r.quantity} · 🎲 chỉ ngẫu nhiên` : `Còn ${r.remaining}/${r.quantity}`),
      r.description ? h('details', {}, h('summary', {}, 'Mô tả'), h('p', {}, r.description)) : null),
    withActions ? h('button', {
      class: 'btn btn-ghost btn-sm', type: 'button', disabled: out || r.randomOnly || !s.canDraw,
      onclick: (e) => requestRole(r, e.currentTarget),
    }, out ? 'Hết' : r.randomOnly ? '🎲 Chỉ ngẫu nhiên' : 'Xin role') : null);
}

function myRoleView(s) {
  const a = s.assignment, m = s.membership, sess = s.session;
  const dead = m.life === 'dead';
  const toggle = () => { hidden = !hidden; render(); };
  const card = hidden
    ? cardBack('Chạm để xem role')
    : roleCard({ name: a.role_name, faction: a.role_faction, image_url: a.role_image, description: a.description }, { cls: dead ? 'is-dead' : '' });
  return h('section', { class: 'my-role' },
    h('h2', { class: 'display page-title' }, sess.name),
    dead ? banner('Bạn đã chết. Giữ im lặng trên meeting room nhé.', 'dead')
      : m.life === 'revived' ? banner('Bạn đã được hồi sinh.', 'ok') : null,
    sess.paused ? banner('Game đang tạm dừng.', 'warn') : null,
    h('p', { class: 'muted center small my-note' },
      hidden ? 'Role đang được ẩn.' : 'Chạm vào thẻ để ẩn role khi dùng màn hình chung.'),
    h('button', { class: 'card-toggle', type: 'button', 'aria-pressed': String(hidden), 'aria-label': hidden ? 'Hiện role' : 'Ẩn role', onclick: toggle }, card),
    h('div', { class: 'row center mt-4' },
      h('button', { class: 'btn', type: 'button', onclick: toggle }, hidden ? 'Hiện role' : 'Ẩn role')),
    h('details', { class: 'catalog-wrap' }, h('summary', {}, 'Các role trong game'), catalog(s, false)));
}

function endedView() {
  const i = ended.info;
  const extra = [];
  if (i) {
    extra.push(h('p', {}, 'Phe thắng: ', h('b', {}, FACTIONS[i.winner_faction] || '—')));
    extra.push(h('div', { class: 'row center' },
      i.left ? h('span', { class: 'badge' }, 'Rời trận') : h('span', { class: `badge ${i.won ? 'badge-ok' : ''}` }, i.won ? 'Bạn thắng' : 'Bạn thua'),
      i.mvp ? h('span', { class: 'badge badge-gold' }, 'Xuất sắc nhất') : null,
      i.bonus ? h('span', { class: 'badge badge-gold' }, 'Điểm thưởng') : null));
  }
  extra.push(h('button', { class: 'btn btn-primary', type: 'button', onclick: showHistory }, 'Xem lịch sử'));
  return notice('Trận đã kết thúc', `Game “${ended.name}” đã kết thúc. Role của bạn được lưu trong lịch sử cá nhân.`, extra);
}

// ---------- actions ----------
async function doRandom(e) {
  e.currentTarget.disabled = true;
  skipNext = false;
  rv = openReveal();
  try { await api('/player/random', { method: 'POST' }); }
  catch { rv?.close(); }
  refresh();
}

async function requestRole(r, btn) {
  btn.disabled = true;
  try {
    const { request } = await api('/player/request', { method: 'POST', body: { roleId: r.id } });
    if (request?.status === 'conflict') toast(`Có từ 2 người cùng xin ${r.name}: role này chỉ còn bốc ngẫu nhiên. Hãy bấm Ngẫu nhiên.`, 'warn', 7000);
    else toast(`Đã gửi yêu cầu role ${r.name}. Chờ quản trò duyệt.`, 'ok');
  } catch { /* toasted */ }
  refresh();
}

async function cancelRequest() {
  try { await api('/player/request', { method: 'DELETE' }); toast('Đã hủy yêu cầu.'); } catch { /* toasted */ }
  refresh();
}

async function showHistory() {
  const body = h('div', {}, loadingBox());
  openModal({ title: 'Lịch sử của bạn', body });
  const list = await api('/player/history').catch(() => null);
  body.replaceChildren(list ? historyList(list) : h('p', { class: 'muted' }, 'Không tải được lịch sử.'));
}

// Season leaderboard (server keeps a ≤60 s old copy of the Sheet). The last copy this phone saw shows at once,
// then the fresh one replaces it. The viewer's own row is highlighted.
async function showBoard() {
  const body = h('div', {}, loadingBox());
  openModal({ title: '🏆 Bảng xếp hạng', body, wide: true }).dlg.classList.add('board-modal');
  let saved = null;
  try { saved = JSON.parse(lsGet('ms_board')); } catch { /* corrupt copy: ignore */ }
  if (saved) renderBoard(body, saved);
  const board = await apiGet('/board', { ttlMs: 90_000, persist: true, quiet: true }).catch(() => null);
  if (!board) return saved || body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được bảng xếp hạng.'));
  lsSet('ms_board', JSON.stringify(board));
  renderBoard(body, board);
}

function renderBoard(body, board) {
  const list = rankedPlayers(board);
  const mine = me && list.find((p) => p.name.trim().toLowerCase() === me.name.trim().toLowerCase());
  body.replaceChildren(...[ // replaceChildren would print a null as "null"
    mine ? h('div', { class: 'rk-me-card' }, h('span', { class: 'rk-ava' }, mine.emoji),
      h('span', {}, 'Hạng của bạn: ', h('b', {}, `#${mine.rank}`), ` · ${mine.points.toLocaleString('vi-VN')} điểm`,
        mine.mostRole ? [h('br'), h('small', { class: 'muted' }, `Role chơi nhiều nhất: ${mine.mostRole}`)] : null)) : null,
    list.length ? podium(list.slice(0, 3)) : null, // honour the top 3
    poster(board, { meName: me?.name }),
    // The poster shows the top 20; everyone after them is listed below it.
    list.length > 20 ? h('details', { class: 'catalog-wrap', open: true }, h('summary', {}, `Từ hạng ${list[20].rank} trở đi (${list.length - 20} người)`),
      rankList(list.slice(20), { meName: me?.name })) : null,
    h('p', { class: 'muted small center mt-3' },
      'Điểm = Trận × 0,5 + Thắng × 1,5 + MVP × 2 + Bonus − AFK × 2', board.asOf ? ` · cập nhật ${board.asOf}` : '')].filter(Boolean));
}

// Hall of fame (the Sheet's All-stars tab), same cache-then-refresh as the board.
async function showHall() {
  const body = h('div', {}, loadingBox());
  openModal({ title: '🏛️ Sảnh danh vọng', body, wide: true }).dlg.classList.add('board-modal');
  let saved = null;
  try { saved = JSON.parse(lsGet('ms_hall')); } catch { /* corrupt copy: ignore */ }
  if (saved) body.replaceChildren(hallOfFame(saved, { meName: me?.name }));
  const hall = await apiGet('/hall', { ttlMs: 120_000, persist: true, quiet: true }).catch(() => null);
  if (!hall) return saved || body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được Sảnh danh vọng.'));
  lsSet('ms_hall', JSON.stringify(hall));
  body.replaceChildren(hallOfFame(hall, { meName: me?.name }));
}

// "How to play" tab of the Sheet (players only): intro lines, then each glossary as a two-column table.
async function showHowTo() {
  const body = h('div', { class: 'howto' }, loadingBox());
  openModal({ title: '❓ Hướng dẫn chơi', body, wide: true });
  const paint = (how) => body.replaceChildren(
    ...how.intro.map(({ text: t }) => (isHowToHeading(t)
      ? h('h3', { class: 'rules-group-title display howto-h' }, t) : h('p', { class: 'howto-p' }, t))),
    ...how.sections.map((s) => h('section', {},
      s.title ? h('h3', { class: 'rules-group-title display' }, `📖 ${s.title}`) : null,
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        s.head ? h('thead', {}, h('tr', {}, h('th', {}, s.head.k), h('th', {}, s.head.v))) : null,
        h('tbody', {}, s.terms.map((t) => h('tr', {}, h('td', {}, h('b', {}, t.k)), h('td', {}, t.v)))))))));
  try {
    await apiGetSWR('/howto', paint, { ttlMs: 120_000, persist: true, staleMs: 604800_000 });
  } catch {
    body.replaceChildren(h('p', { class: 'muted' }, 'Không tải được hướng dẫn chơi.'));
  }
}

// ---------- reveal animation (cosmetic; result already decided by the server) ----------
function openReveal() {
  const reduce = reducedMotion();
  const opened = performance.now();
  const stage = h('div', { class: 'reveal-stage' }, [0, 1, 2].map((i) => h('div', { class: `rv-back rv-b${i}` }, cardBack())));
  const ov = h('div', { class: 'reveal', role: 'dialog', 'aria-label': 'Nhận role' }, stage, h('p', { class: 'reveal-hint' }, 'Chạm để bỏ qua'));
  const timers = [];
  let done = false, asg = null;
  const close = () => {
    if (done) return;
    done = true; timers.forEach(clearTimeout); ov.remove();
    if (rv === ctl) rv = null;
  };
  ov.addEventListener('click', () => { if (!asg) skipNext = true; close(); });
  document.body.append(ov);
  if (!reduce) { ov.classList.add('shuffling'); play('shuffle'); }
  timers.push(setTimeout(close, 8000)); // safety: never leave the overlay up

  const flip = () => {
    if (done) return;
    stage.replaceChildren(h('div', { class: 'rv-flip' }, h('div', { class: 'rv-inner' },
      h('div', { class: 'rv-face' }, cardBack()),
      h('div', { class: 'rv-face rv-backface' }, roleCard({ name: asg.role_name, faction: asg.role_faction, image_url: asg.role_image }, { desc: false })))));
    ov.classList.remove('shuffling');
    void ov.offsetWidth; // force layout so the flip transition starts from the back face
    ov.classList.add('flipped');
    play('flip');
    timers.push(setTimeout(() => play('reveal'), 350));
    timers.push(setTimeout(close, reduce ? 900 : 1300));
  };
  const ctl = {
    close,
    show(a) {
      if (done || asg) return;
      asg = a;
      const wait = reduce ? 0 : Math.max(0, 900 - (performance.now() - opened));
      timers.push(setTimeout(flip, wait));
    },
  };
  return ctl;
}

boot();

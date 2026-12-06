// Shared UI helpers: DOM builder, toast, modal, role card, Drive URL, sounds.

export const FACTIONS = { villager: 'Phe Dân Làng', wolf: 'Phe Sói', neutral: 'Phe Đặc biệt', solo: 'Phe Solo', unknown: 'Phe Không rõ' };
export const FACTION_KEYS = ['villager', 'wolf', 'neutral', 'solo', 'unknown'];

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'open']);

/** h('div', {class, onclick, ...}, ...children). Strings become text nodes (safe for user input). */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false && !PROPS.has(k)) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // trusted constants only (SVG)
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
}

/** Strip Vietnamese diacritics + lowercase, for search. */
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

export function fmtDate(v, withTime = true) {
  if (v == null || v === '') return '';
  const d = new Date(typeof v === 'number' || /^\d+$/.test(v) ? +v : v);
  if (isNaN(d)) return String(v);
  return d.toLocaleString('vi-VN', withTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
export function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }

// ---------- loading ----------
export function loadingBox(label = 'Đang tải…') {
  return h('div', { class: 'boot-load', role: 'status' },
    h('span', { class: 'spinner', 'aria-hidden': 'true' }),
    h('span', {}, label));
}

const btnKids = new WeakMap();
export function setBtnLoading(btn, on) {
  if (!btn) return;
  btn.disabled = !!on;
  btn.classList.toggle('is-loading', !!on);
  if (on) {
    if (!btnKids.has(btn)) {
      btnKids.set(btn, [...btn.childNodes]);
      btn.prepend(h('span', { class: 'spinner sm', 'aria-hidden': 'true' }));
    }
  } else if (btnKids.has(btn)) {
    btn.replaceChildren(...btnKids.get(btn));
    btnKids.delete(btn);
  }
}

// ---------- toast ----------
export function toast(msg, kind = 'info', ms) {
  const dur = ms ?? (kind === 'error' || kind === 'warn' ? 5000 : 3500);
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status', onclick: () => t.remove() }, msg);
  box.append(t);
  setTimeout(() => t.remove(), dur);
}

// ---------- modal ----------
/**
 * openModal({title, body, actions:[{label, kind, onClick}], wide})
 * onClick may be async; returning false (or throwing) keeps the dialog open. Missing onClick = close.
 */
export function openModal({ title, body, actions = [{ label: 'Đóng' }], wide = false }) {
  const dlg = h('dialog', { class: `modal${wide ? ' wide' : ''}` });
  const close = () => { if (dlg.close) dlg.close(); dlg.remove(); };
  const btns = actions.map((a) => {
    const b = h('button', { type: 'button', class: `btn ${a.kind ? 'btn-' + a.kind : 'btn-ghost'}` }, a.label);
    b.addEventListener('click', async () => {
      if (!a.onClick) return close();
      btns.forEach((x) => (x.disabled = true));
      try { if ((await a.onClick(close)) !== false) close(); }
      catch (e) { console.warn(e); }
      finally { btns.forEach((x) => (x.disabled = false)); }
    });
    return b;
  });
  dlg.append(h('div', { class: 'modal-inner' },
    h('div', { class: 'modal-head' }, h('h2', {}, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Đóng', onclick: close }, '✕')),
    h('div', { class: 'modal-body' }, body),
    h('div', { class: 'modal-actions' }, btns)));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(dlg);
  if (dlg.showModal) dlg.showModal();
  else { dlg.setAttribute('open', ''); dlg.classList.add('no-dialog'); } // no <dialog> support (iOS < 15.4, old in-app browsers)
  return { dlg, close };
}

// ---------- house rules (Sheet tab "Rules (1)") ----------
const RULE_GROUP_ICON = { 'game ma sói': '🐺', 'sinh hoạt chung': '🏘️' };

/** Opens the house rules popup; rules load from /api/rules, grouped by their HÌNH THỨC column. */
export function rulesModal() {
  const box = h('div', { class: 'rules' }, h('p', { class: 'muted center' }, 'Đang tải luật chơi…'));
  openModal({ title: '📜 Luật chơi', body: box, wide: true });
  fetch('/api/rules')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((rules) => {
      if (!Array.isArray(rules) || !rules.length) { box.replaceChildren(h('p', { class: 'muted center' }, 'Chưa có luật nào trong Sheet.')); return; }
      const groups = new Map();
      for (const r of rules) { if (!groups.has(r.group)) groups.set(r.group, []); groups.get(r.group).push(r); }
      box.replaceChildren(...[...groups].map(([group, list]) => h('section', { class: 'rules-group' },
        h('h3', { class: 'rules-group-title display' }, `${RULE_GROUP_ICON[group.toLowerCase()] || '📌'} ${group}`, h('span', { class: 'rules-count' }, ` · ${list.length} luật`)),
        h('ol', { class: 'rules-list' }, list.map((r) => h('li', { class: 'rule' },
          h('span', { class: 'rule-no', 'aria-hidden': 'true' }, r.no),
          h('div', { class: 'rule-body' },
            h('p', { class: 'rule-text' }, r.text),
            r.note ? h('p', { class: 'rule-note' }, h('span', { class: 'rule-note-tag' }, 'Ghi chú'), r.note) : null)))))));
    })
    .catch(() => box.replaceChildren(h('p', { class: 'muted center' }, 'Không tải được luật chơi, thử lại sau.')));
}

// ---------- birthday popup ----------
/**
 * Shows "happy birthday" for players whose birthday is today (Vietnam time), once a day per device.
 * meId: the logged-in player's id, so the birthday person gets a message addressed to them. ?bday=1 ignores the once-a-day limit (testing).
 */
export async function birthdayPopup(meId) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()); // YYYY-MM-DD
  const force = new URLSearchParams(location.search).get('bday') === '1';
  if (!force && lsGet('ms_bday_shown') === today) return;
  let people;
  try {
    const res = await fetch('/api/birthdays');
    if (!res.ok) return;
    people = await res.json();
  } catch { return; }
  if (!Array.isArray(people) || !people.length) return;
  if (document.querySelector('dialog.modal[open]')) return; // never cover another dialog; try again on the next page load
  lsSet('ms_bday_shown', today);

  const mine = people.some((p) => p.id === meId);
  const names = people.map((p) => p.label);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} và ${names.at(-1)}`;
  const body = h('div', { class: 'bday' },
    h('div', { class: 'bday-confetti', 'aria-hidden': 'true' }),
    h('div', { class: 'bday-cake', 'aria-hidden': 'true' }, '🎂'),
    h('p', { class: 'bday-names display' }, list),
    h('p', { class: 'bday-msg' }, mine
      ? 'Chúc mừng sinh nhật bạn! 🎉 Cả làng Ma Sói chúc bạn tuổi mới thật vui, đêm nào cũng sống sót và luôn bắt trúng Sói!'
      : `Hôm nay là sinh nhật của ${names.length > 1 ? 'các bạn ấy' : 'bạn ấy'}. Nhớ gửi lời chúc mừng nhé! 🎉`));
  openModal({ title: mine ? '🎉 Chúc mừng sinh nhật!' : '🎂 Hôm nay có sinh nhật', body, actions: [{ label: mine ? 'Cảm ơn cả làng! 🥰' : 'Chúc mừng! 🎉', kind: 'primary' }] });
}

export function confirmDialog(message, { ok = 'Đồng ý', danger = false, title = 'Xác nhận' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const { dlg } = openModal({
      title,
      body: h('p', { class: 'pre-line' }, message),
      actions: [
        { label: 'Hủy' },
        { label: ok, kind: danger ? 'danger' : 'primary', onClick: () => { answered = true; resolve(true); } },
      ],
    });
    dlg.addEventListener('close', () => { if (!answered) resolve(false); });
  });
}

// ---------- Drive URL ----------
export function driveUrl(u) {
  if (!u) return '';
  const m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/) || (/drive\.google\.com/.test(u) && u.match(/[?&]id=([\w-]+)/));
  return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w800` : u;
}

// ---------- art ----------
const SIGILS = {
  wolf: '<path d="M30 18 Q42 50 30 84M50 12 Q62 50 50 90M70 18 Q82 50 70 84" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>',
  villager: '<path d="M50 14 C68 38 64 56 50 64 C36 56 32 38 50 14Z" fill="currentColor"/><rect x="41" y="66" width="18" height="22" rx="2" fill="currentColor" opacity=".6"/>',
  neutral: '<path d="M10 50 Q50 14 90 50 Q50 86 10 50Z" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="50" r="12" fill="currentColor"/>',
  solo: '<path d="M62 12 A38 38 0 1 0 62 88 A30 30 0 1 1 62 12Z" fill="currentColor"/><path d="M74 38 l4 9 10 1 -8 6 3 10 -9 -6 -9 6 3 -10 -8 -6 10 -1Z" fill="currentColor"/>',
};
const MOON = '<circle cx="50" cy="50" r="30" fill="currentColor" opacity=".9"/><circle cx="62" cy="42" r="26" style="fill:var(--moon-cut)"/><path d="M50 6v10M50 84v10M6 50h10M84 50h10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>';

export function placeholderArt(faction) {
  return h('div', { class: 'ph-art', html: `<svg viewBox="0 0 100 100" aria-hidden="true">${SIGILS[faction] || SIGILS.neutral}</svg>` });
}

/** Image (Drive-aware) with placeholder fallback. */
export function roleArt(r) {
  const faction = r.faction || r.role_faction;
  const src = driveUrl(r.image_url || r.role_image || '');
  if (!src) return placeholderArt(faction);
  const img = h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(placeholderArt(faction)), { once: true });
  return img;
}

export function factionChip(f) { return h('span', { class: `fchip f-${f}` }, FACTIONS[f] || f || '—'); }

/** Role card: accepts Role/SessionRole or assignment-shaped objects. */
export function roleCard(r, { cls = '', desc = true } = {}) {
  const faction = r.faction || r.role_faction;
  return h('article', { class: `rcard f-${faction} ${cls}` },
    h('div', { class: 'rcard-art' }, roleArt(r)),
    h('div', { class: 'rcard-body' },
      h('h3', { class: 'rcard-name' }, r.name || r.role_name),
      factionChip(faction),
      desc && r.description ? h('p', { class: 'rcard-desc' }, r.description) : null));
}

export function cardBack(label) {
  return h('div', { class: 'card-back' },
    h('span', { html: `<svg viewBox="0 0 100 100" aria-hidden="true">${MOON}</svg>`, style: 'display:contents' }),
    label ? h('span', { class: 'cb-label' }, label) : null);
}

/** Personal history list (shape of /player/history and /gm/players/:id/history). */
export function historyList(entries) {
  if (!entries?.length) return h('p', { class: 'muted' }, 'Chưa có trận nào.');
  return h('ul', { class: 'hist' }, entries.map((e) => h('li', {},
    h('div', { class: 'row' }, h('span', { class: 'h-title grow' }, e.session_name || `Game #${e.session_id}`), h('span', { class: 'muted small' }, fmtDate(e.date))),
    h('div', { class: 'row' }, h('span', {}, 'Role: ', h('b', {}, e.role_name || '—')), e.role_faction ? factionChip(e.role_faction) : null),
    h('div', { class: 'row' },
      h('span', { class: 'muted small' }, 'Phe thắng: ', FACTIONS[e.winner_faction] || '—'),
      e.left ? h('span', { class: 'badge' }, 'Rời trận') : h('span', { class: `badge ${e.won ? 'badge-ok' : ''}` }, e.won ? 'Thắng' : 'Thua'),
      e.mvp ? h('span', { class: 'badge badge-gold' }, 'Xuất sắc nhất') : null,
      e.bonus ? h('span', { class: 'badge badge-gold' }, 'Điểm thưởng') : null))));
}

// ---------- sounds (WebAudio, synthesized) ----------
let ac = null, noiseBuf = null;
function audio() {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    return ac;
  } catch { return null; }
}
// Browsers only allow audio after a user gesture: unlock on first tap.
addEventListener('pointerdown', () => audio(), { once: true });

export function soundOn() { return lsGet('ms_sound') !== '0'; }
export function setSound(on) { lsSet('ms_sound', on ? '1' : '0'); }

function tone(c, freq, at, dur, { type = 'sine', vol = 0.12, to, out = c.destination } = {}) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out); o.start(at); o.stop(at + dur + 0.05);
}
function noise(c, at, dur, { vol = 0.25, freq = 2500 } = {}) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(c.destination); s.start(at); s.stop(at + dur);
}

export function play(name) {
  if (!soundOn()) return;
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.01;
  if (name === 'shuffle') for (let i = 0; i < 7; i++) noise(c, t + i * 0.11, 0.07, { freq: 1800 + (i % 2) * 900 });
  else if (name === 'flip') noise(c, t, 0.12, { vol: 0.35, freq: 3200 });
  else if (name === 'reveal') {
    tone(c, 110, t, 1.4, { type: 'triangle', vol: 0.1 });
    [220, 261.6, 329.6].forEach((f, i) => tone(c, f, t + i * 0.08, 1.2, { vol: 0.07 }));
  } else if (name === 'alert') {
    tone(c, 420, t, 0.5, { type: 'triangle', vol: 0.16, to: 760 });
    tone(c, 420, t + 0.55, 0.7, { type: 'triangle', vol: 0.16, to: 820 });
  }
}

/** Sound toggle button wired to localStorage. */
export function soundToggle(btn) {
  const paint = () => {
    const on = soundOn();
    btn.textContent = on ? '🔊' : '🔇';
    btn.title = on ? 'Tắt âm thanh' : 'Bật âm thanh';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', String(on));
  };
  btn.addEventListener('click', () => { setSound(!soundOn()); paint(); if (soundOn()) play('flip'); });
  paint();
}

// Seasonal background music uses real instrumental recordings; opt-in and saved per browser.
const SEASON_MUSIC = {
  noel: { label: 'Noel', src: 'audio/user-noel.mp3' },
  tet: { label: 'Tết', src: 'audio/user-tet.mp3' },
  summer: { label: 'mùa hè', src: 'audio/user-summer.mp3' },
  autumn: { label: 'mùa thu', src: 'audio/autumn-garden-piano.mp3' },
  september2: { label: 'Quốc Khánh 2/9', src: 'audio/september2-inspire.mp3' },
  // shortcut: shares the 2/9 track until "Independence" (see audio/CREDITS.md) is downloaded
  april30: { label: '30/4', src: 'audio/september2-inspire.mp3' },
};
let seasonalTrack = null, musicEnabled = lsGet('ms_music') === '1';
function stopSeasonMusic() {
  if (!seasonalTrack) return;
  seasonalTrack.pause();
  seasonalTrack.currentTime = 0;
  seasonalTrack = null;
}
function startSeasonMusic() {
  stopSeasonMusic();
  const motif = SEASON_MUSIC[document.documentElement.dataset.season];
  if (!motif || !musicEnabled) return;
  seasonalTrack = new Audio(motif.src);
  seasonalTrack.loop = true;
  seasonalTrack.volume = .18;
  seasonalTrack.play().catch(() => {});
}
export function musicToggle(btn) {
  const motif = SEASON_MUSIC[document.documentElement.dataset.season];
  if (!motif) { btn.hidden = true; return; }
  btn.hidden = false;
  const paint = () => {
    const on = musicEnabled;
    btn.textContent = on ? '🎶' : '🎵';
    btn.title = btn.ariaLabel = `${on ? 'Tắt' : 'Bật'} nhạc ${motif.label}`;
    btn.setAttribute('aria-pressed', String(on));
  };
  paint();
  btn.addEventListener('click', () => {
    const on = !musicEnabled;
    musicEnabled = on;
    lsSet('ms_music', on ? '1' : '0');
    if (on) startSeasonMusic(); else stopSeasonMusic();
    paint();
  });
  // Resume saved opt-in after a gesture; never autoplay on page load.
  if (musicEnabled) {
    const resume = (e) => {
      if (e.target.closest?.('#btn-music')) return;
      removeEventListener('pointerdown', resume);
      startSeasonMusic();
    };
    addEventListener('pointerdown', resume);
  }
}

/** "How to play" intro: a line in capitals or ending with ":" heads the boxes below it ("CÁCH CHƠI MA SÓI", "Có 4 phe chính:"). */
export const isHowToHeading = (t) => t === t.toUpperCase() || t.endsWith(':');

/** The handbook in a popup, kept inside the game. With a role name it opens on that role (its "#vai-<slug>" link). */
export function openHandbook(roleName = '') {
  const hash = roleName ? `#vai-${norm(roleName).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : '';
  const { dlg } = openModal({ title: roleName || 'Sổ tay', wide: true, actions: [],
    body: h('iframe', { src: `so-tay/${hash}`, class: 'sotay-frame', title: 'Sổ tay vai trò' }) });
  dlg.classList.add('sotay');
}
document.getElementById('btn-sotay')?.addEventListener('click', () => openHandbook());

// ---------- leaderboard (GM "Xếp hạng" tab + players' "BXH") ----------
const fmtPts = (v) => Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
const medal = (rank) => (rank >= 1 && rank <= 3 ? ` m${rank}` : '');
/** Leaderboard colour band: 1–3 gold, 4–10 silver, 11–20 blue, the rest plain. */
export const rankTier = (rank) => (!rank ? '' : rank <= 3 ? 'gold' : rank <= 10 ? 'silver' : rank <= 20 ? 'blue' : '');

/** Board players shown on the season ranking: played at least once, no negative (AFK-penalised) totals. */
export const rankedPlayers = (board) => board.players.filter((p) => p.game > 0 && p.points >= 0).sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9));

const CUP = ['vàng', 'bạc', 'đồng'];
const CUP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.4 12H8a4 4 0 0 1-4-4V5h3V3Zm-1 4v1a2 2 0 0 0 1 1.7V7H6Zm11 0v2.7A2 2 0 0 0 18 8V7h-1ZM7 20h10v2H7v-2Z"/></svg>';
/** Trophy next to a top-3 name: 1 gold, 2 silver, 3 bronze (ties share the cup of their rank). */
export const cup = (rank) => (rank >= 1 && rank <= 3
  ? h('span', { class: `cup c${rank}`, role: 'img', 'aria-label': `Cúp ${CUP[rank - 1]}`, title: `Cúp ${CUP[rank - 1]}`, html: CUP_SVG }) : null);

/** Top-3 podium, laid out 2 · 1 · 3. Ties keep their real rank (medal colour) but get distinct pedestals. */
export function podium(top, { onPick } = {}) {
  const slots = [[top[1], 2], [top[0], 1], [top[2], 3]].filter(([p]) => p);
  return h('div', { class: 'pod', role: 'list', 'aria-label': 'Top 3' }, slots.map(([p, slot]) => h('button', {
    type: 'button', role: 'listitem', class: `pod-col s${slot}${medal(p.rank)}`, onclick: onPick ? () => onPick(p) : null,
    'aria-label': `Hạng ${p.rank}: ${p.name}, ${fmtPts(p.points)} điểm`,
  },
  h('span', { class: 'pod-ava' }, h('span', { class: 'pod-emoji', 'aria-hidden': 'true' }, p.emoji), h('span', { class: 'pod-medal', 'aria-hidden': 'true' }, p.rank)),
  h('span', { class: 'pod-title' }, h('b', { class: 'pod-name' }, p.name), cup(p.rank)),
  h('span', { class: 'pod-pts' }, `${fmtPts(p.points)} điểm`),
  h('span', { class: 'pod-block', 'aria-hidden': 'true' }, h('small', {}, '#'), p.rank))));
}

/** Ranked list: place, avatar, name with a one-line stat summary, points. `meName` highlights the viewer's row. */
export function rankList(players, { meName = '', onPick } = {}) {
  const me = String(meName).trim().toLowerCase();
  return h('ol', { class: 'rk' }, players.map((p) => {
    const mine = me && p.name.trim().toLowerCase() === me;
    const tier = rankTier(p.rank);
    return h('li', { class: `rk-row${tier ? ' tier-' + tier : ''}${mine ? ' is-me' : ''}` }, h(onPick ? 'button' : 'div', { type: onPick ? 'button' : null, class: 'rk-btn', onclick: onPick ? () => onPick(p) : null },
      h('span', { class: 'rk-place' }, p.rank),
      h('span', { class: 'rk-ava', 'aria-hidden': 'true' }, p.emoji),
      h('span', { class: 'rk-main' }, h('b', {}, p.name, cup(p.rank), mine ? h('span', { class: 'rk-you' }, 'Bạn') : null),
        h('small', {}, `${p.game} trận · ${p.win} thắng · ${p.mvp} MVP${p.bonus ? ` · ${p.bonus} bonus` : ''}`)),
      h('span', { class: 'rk-pts' }, fmtPts(p.points), h('small', {}, 'điểm'))));
  }));
}

/**
 * League poster (the Sheet's "Giải đấu" look): winter banner + top 20 in two tables (1–10 | 11–20).
 * board = /api/board ({ title: Profile!A1 "league\nseason\n(months)", asOf, players }).
 */
export function poster(board, { meName = '' } = {}) {
  const [league = 'GIẢI ĐẤU MA SÓI LÀNG BÉO', season = '', months = ''] = String(board.title || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const top = rankedPlayers(board).slice(0, 20);
  const me = String(meName).trim().toLowerCase();
  const num = (v) => (v ? fmtPts(v) : '–');
  const COLS = [['rank', 'Hạng'], ['emoji', ''], ['name', 'Người chơi'], ['game', 'Trận'], ['win', 'Thắng'], ['mvp', 'MVP'], ['bonus', 'Thưởng', 'opt'], ['afk', 'AFK', 'opt'], ['points', 'Điểm']];
  const table = (rows) => h('table', { class: 'pst-tbl' },
    h('thead', {}, h('tr', {}, COLS.map(([k, l, opt]) => h('th', { class: `c-${k}${opt ? ' opt' : ''}` }, l)))),
    h('tbody', {}, rows.map((p) => {
      const tier = rankTier(p.rank), mine = me && p.name.trim().toLowerCase() === me;
      return h('tr', { class: `${tier ? 'tier-' + tier : ''}${mine ? ' is-me' : ''}` },
        h('td', { class: 'c-rank' }, h('span', { class: 'rk-place' }, p.rank)),
        h('td', { class: 'c-emoji', 'aria-hidden': 'true' }, p.emoji),
        h('td', { class: 'c-name' }, h('span', {}, p.name), cup(p.rank)),
        ...['game', 'win', 'mvp'].map((k) => h('td', { class: `c-${k}` }, num(p[k]))),
        ...['bonus', 'afk'].map((k) => h('td', { class: `c-${k} opt` }, num(p[k]))),
        h('td', { class: 'c-points' }, num(p.points)));
    })));
  return h('section', { class: 'poster', 'aria-label': `Bảng xếp hạng ${league}` },
    h('header', { class: 'pst-head' },
      h('div', { class: 'pst-logo', 'aria-hidden': 'true' }, h('span', {}, '🐺'), h('small', {}, 'Làng Béo')),
      h('div', { class: 'pst-titles' },
        h('h3', { class: 'pst-title' }, league),
        season ? h('p', { class: 'pst-season' }, season.replace(/\s+-\s+/, ' · ')) : null,
        months ? h('p', { class: 'pst-months' }, months) : null),
      board.asOf ? h('span', { class: 'pst-date' }, board.asOf) : null),
    top.length
      ? h('div', { class: 'pst-tables' }, table(top.slice(0, 10)), top.length > 10 ? table(top.slice(10)) : null)
      : h('p', { class: 'muted center' }, 'Chưa có ai trên bảng xếp hạng.'));
}

/**
 * Hall of fame (the Sheet's All-stars tab, all seasons): the poster banner,
 * then every player grouped by honorary tier. hall = /api/hall ({ title, asOf, players }).
 */
const NO_TIER = 'Chưa có danh hiệu';
export function hallOfFame(hall, { meName = '' } = {}) {
  const [league = 'GIẢI ĐẤU MA SÓI LÀNG BÉO', season = 'ALL-STARS', months = ''] = String(hall.title || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const me = String(meName).trim().toLowerCase();
  const num = (v) => (v ? fmtPts(v) : '–');
  const honours = (p) => [p.topRank ? h('span', { class: 'badge badge-gold' }, /^\p{Extended_Pictographic}/u.test(p.topRank) ? p.topRank : `🏆 ${p.topRank}`) : null,
    p.achievement ? h('span', { class: 'badge' }, `🎖️ ${p.achievement}`) : null].filter(Boolean);
  const COLS = [['rank', 'Hạng'], ['emoji', ''], ['name', 'Người chơi'], ['game', 'Trận'], ['win', 'Thắng'], ['winRate', 'Tỷ lệ thắng', 'opt'], ['mvp', 'MVP'], ['bonus', 'Thưởng', 'opt'], ['points', 'Điểm']];
  const table = (rows) => h('table', { class: 'pst-tbl' },
    h('thead', {}, h('tr', {}, COLS.map(([k, l, opt]) => h('th', { class: `c-${k}${opt ? ' opt' : ''}` }, l)))),
    h('tbody', {}, rows.map((p) => {
      const tier = rankTier(p.rank), mine = me && p.name.trim().toLowerCase() === me;
      return h('tr', { class: `${tier ? 'tier-' + tier : ''}${mine ? ' is-me' : ''}` },
        h('td', { class: 'c-rank' }, h('span', { class: 'rk-place' }, p.rank || '–')),
        h('td', { class: 'c-emoji', 'aria-hidden': 'true' }, p.emoji),
        h('td', { class: 'c-name' }, h('span', {}, p.name), cup(p.rank), ...honours(p)),
        ...['game', 'win'].map((k) => h('td', { class: `c-${k}` }, num(p[k]))),
        h('td', { class: 'c-winRate opt' }, p.winRate || '–'),
        h('td', { class: 'c-mvp' }, num(p.mvp)),
        h('td', { class: 'c-bonus opt' }, num(p.bonus)),
        h('td', { class: 'c-points' }, num(p.points)));
    })));
  const tiers = []; // consecutive rows sharing a tier, in Sheet order
  for (const p of hall.players) {
    const t = p.tier || NO_TIER;
    if (tiers.at(-1)?.[0] !== t) tiers.push([t, []]);
    tiers.at(-1)[1].push(p);
  }
  return h('div', { class: 'hof' },
    h('section', { class: 'poster', 'aria-label': `Sảnh danh vọng ${league}` },
      h('header', { class: 'pst-head' },
        h('div', { class: 'pst-logo', 'aria-hidden': 'true' }, h('span', {}, '🏛️'), h('small', {}, 'Làng Béo')),
        h('div', { class: 'pst-titles' },
          h('h3', { class: 'pst-title' }, league),
          h('p', { class: 'pst-season' }, `Sảnh danh vọng · ${season}`),
          months ? h('p', { class: 'pst-months' }, months) : null),
        hall.asOf ? h('span', { class: 'pst-date' }, hall.asOf) : null)),
    hall.players.length ? null : h('p', { class: 'muted center' }, 'Sảnh danh vọng chưa có ai.'),
    // Players without a title start folded, unless the viewer is among them.
    tiers.map(([t, rows]) => h('details', { class: 'hof-tier', open: t !== NO_TIER || rows.some((p) => me && p.name.trim().toLowerCase() === me) },
      h('summary', {}, h('b', {}, t), h('small', { class: 'muted' }, ` · ${rows.length} người`)),
      h('div', { class: 'poster hof-list' }, table(rows)))));
}

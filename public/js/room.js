// Seats + chat inside the voice panel. Seat 1 is always the GM. Sitting never needs a microphone.
import { api } from './api.js';
import { h } from './ui.js';
import { statusOf } from './voicelist.js';
import { seatCountsFor } from './roomlist.js';

const q = (path, body) => api(`/room/${path}`, { method: 'POST', body: body ?? {} });

export function initRoom() {
  let data = { me: null, seatCount: 0, seats: [], chat: [] };
  let voice = new Map(); // pid -> voice participant
  let talking = new Set();
  const grid = h('div', { class: 'seat-grid', role: 'group', 'aria-label': 'Ghế trong phòng' });
  const head = h('p', { class: 'room-head' });
  const gmBar = h('div', { class: 'room-count', hidden: true });
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite' });
  const input = h('input', { class: 'input', type: 'text', maxlength: 300, placeholder: 'Nhắn cho cả phòng', 'aria-label': 'Tin nhắn', enterkeyhint: 'send', autocomplete: 'off' });
  const send = async (e) => {
    e.preventDefault();
    const text = input.value;
    if (!text.trim()) return;
    input.value = '';
    try { await q('chat', { text }); } catch { input.value = text; }
  };
  const form = h('form', { class: 'chat-form', onsubmit: send }, input, h('button', { class: 'btn', type: 'submit', 'aria-label': 'Gửi' }, 'Gửi'));
  // chat-box: on phones it sticks to the bottom of the screen while the seats scroll (voice.css)
  const el = h('div', { class: 'room' }, head, gmBar, grid, h('div', { class: 'chat-box' }, h('h3', {}, 'Chat phòng'), log, form));

  const isPlayer = () => data.me?.startsWith('p:');
  const mine = () => data.seats.find((s) => s.pid === data.me)?.seat;

  async function sit(seat) { await q('sit', { seat }).catch(() => load()); }

  function paintSeats() {
    const by = new Map(data.seats.map((s) => [s.seat, s]));
    head.textContent = data.seatCount ? `${data.seats.length}/${data.seatCount} ghế có người` : 'Chưa có game đang mở';
    grid.replaceChildren(...Array.from({ length: data.seatCount }, (_, i) => {
      const n = i + 1, s = by.get(n), vp = s && voice.get(s.pid);
      const cls = ['seat', n === 1 && 'gm', s?.pid === data.me && 'me', s && talking.has(s.pid) && 'talk', vp && !vp.selfMuted && vp.publishing ? '' : s && 'mute'].filter(Boolean).join(' ');
      if (!s) return h('button', { class: 'seat empty', disabled: !isPlayer(), title: `Ngồi ghế ${n}`, 'aria-label': `Ghế ${n} trống`, onclick: () => sit(n) },
        h('span', { class: 'ring' }, h('span', { class: 'n' }, n), '+'));
      const [text] = vp ? statusOf(vp) : ['Chỉ chat'];
      return h('button', { class: cls, 'data-pid': s.pid, disabled: s.pid !== data.me, title: s.pid === data.me ? 'Bấm để đứng dậy' : s.name,
        'aria-label': `Ghế ${n}: ${s.name}, ${text}`, onclick: () => q('stand').catch(() => load()) },
      h('span', { class: 'ring' }, h('span', { class: 'n' }, n), h('span', { class: 'em', 'aria-hidden': 'true' }, s.emoji)),
      h('b', {}, s.nick), h('span', { class: 'st' }, n === 1 && !vp ? 'Ghế 1' : text));
    }));
    // people listening without a seat
    const seated = new Set(data.seats.map((s) => s.pid));
    const standing = [...voice.values()].filter((p) => !seated.has(p.pid) && p.pid !== 'gm');
    if (standing.length) grid.append(h('p', { class: 'standing' }, 'Đang nghe, chưa ngồi: ', standing.map((p) => p.name).join(', ')));
    gmBar.hidden = !(data.me === 'gm' || data.me === 'assist');
    gmBar.replaceChildren('Số ghế: ', ...seatCountsFor(data.seats).map(([n, ok]) =>
      h('button', { class: `btn${n === data.seatCount ? ' btn-primary' : ''}`, disabled: !ok, onclick: () => q('count', { count: n }).catch(() => {}) }, n)));
  }

  const fmt = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  function line(m) { return h('p', { class: `chat-line${m.who === 'gm' || m.who === 'assist' ? ' gm' : ''}` }, h('time', {}, fmt(m.at)), ' ', h('b', {}, m.name), ': ', m.body); }
  function paintChat() {
    const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
    log.replaceChildren(...data.chat.map(line));
    if (stick) log.scrollTop = log.scrollHeight;
  }

  async function load() {
    const d = await api('/room', { quiet: true }).catch(() => null);
    if (!d) return;
    data = d; paintSeats(); paintChat(); log.scrollTop = log.scrollHeight;
  }

  return {
    el, load,
    onMsg(m) {
      if (m.type === 'reconnected' || (m.type === 'room' && m.ev === 'seats')) return load();
      if (m.type === 'room' && m.ev === 'chat' && !data.chat.some((c) => c.id === m.msg.id)) { data.chat = [...data.chat, m.msg].slice(-100); paintChat(); }
    },
    setVoice(snap) { voice = new Map(snap.participants.map((p) => [p.pid, p])); paintSeats(); },
    setSpeaking(set) { talking = set; for (const b of grid.querySelectorAll('[data-pid]')) b.classList.toggle('talk', set.has(b.dataset.pid)); },
  };
}

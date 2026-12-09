// Voice chat client. Two RTCPeerConnections: one only sends my mic, one only receives everyone else.
// All permissions are decided by the server; this file only follows what the server says (canPublish, tracks to hear).
import { api, coalesce } from './api.js';
import { h, openModal, toast } from './ui.js';
import { retryable } from './voicelist.js';
import { initRoom } from './room.js';

const RTC = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' };
const BEAT_MS = 15000;
const post = (op, body) => api(`/voice/${op}`, { method: 'POST', body, quiet: true });

/** initVoice() adds a floating panel. Call setAvailable(true) once the person may join (player: has a role; GM: always). */
export function initVoice({ onAvailable } = {}) {
  let conn = null;            // {connectionId, epoch}
  let perms = { canPublish: false, canSubscribe: false };
  let micTrack = null, pubPc = null, subPc = null, publishing = false;
  let beat = null, syncTimer = null, speakTimer = null, snapTimer = null;
  let lastRev = -1, selfMuted = false, deafened = false, lastMap = [], joined = false, busy = false;
  const audios = new Map();   // mid -> <audio>

  // ---------- UI ----------
  const status = h('p', { class: 'voice-status' }, 'Chưa vào phòng voice');
  const room = initRoom();
  const audioBox = h('div', { hidden: true });
  const joinBtn = h('button', { class: 'btn btn-primary', onclick: () => (joined ? leave() : join()) }, '🎙 Vào phòng voice');
  const micBtn = h('button', { class: 'btn', disabled: true, 'aria-pressed': 'false', onclick: toggleMic }, '🎤 Mic');
  const spkBtn = h('button', { class: 'btn', disabled: true, 'aria-pressed': 'false', onclick: toggleDeaf }, '🔊 Loa');
  const panel = h('section', { class: 'voice-panel', 'aria-label': 'Phòng voice' },
    h('h2', {}, 'Phòng voice'), status, h('div', { class: 'voice-actions' }, joinBtn, micBtn, spkBtn), room.el, audioBox);
  let available = false;

  function paint() {
    joinBtn.textContent = joined ? 'Rời phòng' : '🎙 Vào phòng voice';
    joinBtn.className = joined ? 'btn btn-danger' : 'btn btn-primary';
    joinBtn.disabled = busy;
    micBtn.disabled = !joined || !perms.canPublish || !micTrack;
    micBtn.textContent = !perms.canPublish ? '🎧 Chỉ nghe' : selfMuted ? '🔇 Mic tắt' : '🎤 Mic bật';
    micBtn.setAttribute('aria-pressed', String(!selfMuted));
    spkBtn.disabled = !joined;
    spkBtn.textContent = deafened ? '🔈 Loa tắt' : '🔊 Loa bật';
    spkBtn.setAttribute('aria-pressed', String(!deafened));
  }
  function say(t) { status.textContent = t; }

  function renderList(snap) {
    room.setVoice(snap);
    if (joined) say(`${snap.count}/50 người đang nghe/nói`);
  }
  async function refreshList() {
    const snap = await api('/voice', { quiet: true }).catch(() => null);
    if (snap) { lastRev = snap.rev; renderList(snap); }
  }

  // ---------- join / leave ----------
  async function join() {
    if (joined || busy) return;
    busy = true; paint();
    try {
      // Mic permission is required to enter: ask before joining, so the browser prompt comes from this click.
      micTrack ||= await askMic();
      if (!micTrack) return;
      micTrack.enabled = !selfMuted;
      const r = await api('/voice/join', { method: 'POST' }); // toasts the Vietnamese reason on refusal
      conn = { connectionId: r.connectionId, epoch: r.epoch };
      perms = r; joined = true;
      if (!perms.canPublish) { micTrack.stop(); micTrack = null; } // listen-only for now: release the mic (re-asked silently if allowed later)
      beat = setInterval(heartbeat, BEAT_MS);
      speakTimer = setInterval(detectSpeaking, 500);
      await ensureMic();
      await Promise.all([publishIfAllowed(), runSync()]);
      heartbeat();
      refreshList();
    } catch { await teardown(false); }
    finally { busy = false; paint(); }
  }
  async function leave() { await teardown(true); }
  async function teardown(notify) {
    const c = conn;
    joined = false; conn = null; publishing = false;
    clearInterval(beat); clearInterval(speakTimer); clearTimeout(syncTimer);
    closePub(); closeSub();
    micTrack?.stop(); micTrack = null; selfMuted = false;
    if (notify && c) await post('leave', c).catch(() => {});
    say('Chưa vào phòng voice'); refreshList(); paint();
  }
  // A new join elsewhere or a server restart invalidates our connection: start over with a fresh one.
  async function rejoin() { await teardown(false); toast('Phòng voice kết nối lại…', 'info'); await join(); }
  addEventListener('pagehide', () => { if (conn) fetch('/api/voice/leave', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(conn) }); });

  async function onFail(e) {
    if (e?.code === 'VOICE_STALE_EPOCH' || e?.code === 'VOICE_NOT_JOINED') return rejoin().then(() => true);
    if (e?.code === 'VOICE_NOT_ALLOWED') { toast(e.message, 'warn'); return teardown(false).then(() => true); }
    return false;
  }

  // ---------- microphone permission ----------
  const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
  async function askMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      micHelp('Trình duyệt này không dùng được micro (hoặc trang không mở bằng https). Hãy mở bằng Chrome hoặc Safari bản mới.');
      return null;
    }
    try { return (await navigator.mediaDevices.getUserMedia(MIC)).getAudioTracks()[0] || null; }
    catch (e) {
      micHelp(e?.name === 'NotFoundError' ? 'Không tìm thấy micro trên máy. Hãy cắm tai nghe có micro hoặc dùng điện thoại.'
        : e?.name === 'NotReadableError' ? 'Micro đang bị ứng dụng khác dùng (Zalo, Messenger, Meet…). Hãy tắt cuộc gọi đó rồi thử lại.'
        : 'Bạn chưa cho phép dùng micro.');
      return null;
    }
  }
  function micHelp(reason) {
    openModal({
      title: '🎤 Cần quyền micro',
      body: h('div', { class: 'stack' },
        h('p', {}, reason),
        h('p', {}, 'Phòng voice cần micro để vào. Cách bật:'),
        h('ul', {},
          h('li', {}, 'Điện thoại / máy tính: bấm biểu tượng 🔒 hoặc ⓘ cạnh thanh địa chỉ → Quyền (Permissions) → Micro → Cho phép.'),
          h('li', {}, 'iPhone: Cài đặt → Safari (hoặc Chrome) → Micro → Cho phép. Nếu mở trong Messenger/Zalo, bấm ⋯ → Mở bằng trình duyệt.')),
        h('p', { class: 'muted small' }, 'Bật xong bấm Thử lại.')),
      actions: [{ label: 'Đóng' }, { label: 'Thử lại', kind: 'primary', onClick: () => { join(); } }],
    });
  }

  // ---------- publishing (my mic) ----------
  async function ensureMic() {
    if (micTrack || !perms.canPublish) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia(MIC);
      micTrack = s.getAudioTracks()[0];
      micTrack.enabled = !selfMuted; // mute = enabled:false, never stop the sender (the SFU drops silent tracks after 30s without packets)
    } catch { toast('Không dùng được micro: bạn vẫn nghe được mọi người.', 'warn', 6000); }
  }
  function closePub() { pubPc?.close(); pubPc = null; publishing = false; }

  async function publishIfAllowed() {
    if (!joined || !perms.canPublish || !micTrack || publishing) return;
    publishing = true;
    try {
      pubPc = new RTCPeerConnection(RTC);
      pubPc.onconnectionstatechange = () => { if (pubPc?.connectionState === 'connected') heartbeat(); }; // tell the server right away: others can hear us
      const tr = pubPc.addTransceiver(micTrack, { direction: 'sendonly' });
      await pubPc.setLocalDescription(await pubPc.createOffer());
      const r = await post('publish', { ...conn, mid: tr.mid, sdp: pubPc.localDescription.sdp });
      await pubPc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
    } catch (e) {
      closePub();
      if (e?.code === 'VOICE_LISTEN_ONLY') { perms.canPublish = false; return; }
      if (await onFail(e)) return;
      toast('Không bật được mic, bạn vẫn nghe được. Bấm Rời phòng rồi vào lại để thử lại.', 'warn', 6000);
    }
  }
  function toggleMic() {
    selfMuted = !selfMuted;
    if (micTrack) micTrack.enabled = !selfMuted;
    paint(); heartbeat();
  }

  // ---------- subscribing (everyone else) ----------
  function makeSub() {
    subPc = new RTCPeerConnection(RTC);
    subPc.ontrack = (ev) => {
      const mid = ev.transceiver.mid;
      audios.get(mid)?.remove();
      const a = h('audio', { autoplay: true, playsinline: true });
      a.srcObject = new MediaStream([ev.track]); a.muted = deafened; a.dataset.mid = mid;
      audioBox.append(a); audios.set(mid, a);
      a.play().catch(() => {});
    };
  }
  function closeSub() { subPc?.close(); subPc = null; for (const a of audios.values()) a.remove(); audios.clear(); lastMap = []; }
  function prune() {
    const keep = new Set(lastMap.map((t) => t.mid));
    for (const [mid, a] of audios) if (!keep.has(mid)) { a.remove(); audios.delete(mid); }
  }

  const runSync = coalesce(async () => {
    if (!joined || !perms.canSubscribe) return;
    try {
      const r = await post('sync', conn);
      if (r.reset) closeSub();
      lastMap = r.tracks;
      if (r.sdp) {
        if (!subPc) makeSub();
        await subPc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
        await subPc.setLocalDescription(await subPc.createAnswer());
        await post('answer', { ...conn, token: r.token, sdp: subPc.localDescription.sdp });
      }
      prune();
      if (r.failed?.length) scheduleSync(3000); // someone's mic was not ready yet
    } catch (e) {
      if (await onFail(e)) return;
      if (retryable(e)) scheduleSync(e.code === 'VOICE_BUSY' ? 1500 : 4000);
    }
  });
  function scheduleSync(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(runSync, ms); }
  function toggleDeaf() { deafened = !deafened; for (const a of audios.values()) a.muted = deafened; paint(); }

  // ---------- heartbeat / realtime ----------
  async function heartbeat() {
    if (!joined) return;
    try {
      const r = await post('heartbeat', { ...conn, pubConnected: pubPc?.connectionState === 'connected', selfMuted });
      const wasPub = perms.canPublish;
      perms = r;
      if (r.rev !== lastRev) { lastRev = r.rev; refreshList(); runSync(); } // the websocket may be down: heartbeat doubles as change detector
      if (wasPub && !r.canPublish) { closePub(); micTrack?.stop(); micTrack = null; toast('Bạn chỉ còn nghe trong phòng voice.', 'info'); }
      if (!wasPub && r.canPublish) { await ensureMic(); await publishIfAllowed(); }
      paint();
    } catch (e) { onFail(e); }
  }
  /** Feed every websocket message here. Voice messages carry no SDP: they only say "something changed". */
  function onMsg(m) {
    room.onMsg(m); // seats and chat work without joining voice
    if (m.type === 'reconnected') { refreshList(); if (joined) { heartbeat(); runSync(); } return; }
    if (m.type !== 'voice') return;
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => { refreshList(); if (joined) { runSync(); if (m.ev === 'perm') heartbeat(); } }, 250);
  }

  let sampling = false;
  async function detectSpeaking() {
    if (!subPc || sampling) return;
    sampling = true;
    try {
      const talking = new Set();
      (await subPc.getStats()).forEach((s) => { // inbound-rtp.audioLevel is 0..1; synchronization sources are missing in some browsers
        if (s.type !== 'inbound-rtp' || s.kind !== 'audio' || !(s.audioLevel > 0.02)) return;
        const who = lastMap.find((x) => x.mid === s.mid);
        if (who) talking.add(who.pid);
      });
      room.setSpeaking(talking);
    } catch { /* connection closing */ } finally { sampling = false; }
  }

  return {
    onMsg,
    el: panel, // the page shows it in its "Phòng" tab
    setAvailable(on) {
      if (on === available) return; // render() calls this often
      available = on;
      if (on) { room.load(); refreshList(); } else if (joined) teardown(true); // e.g. the game ended
      onAvailable?.(on);
    },
  };
}

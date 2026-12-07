// Pure helpers for the voice panel (no DOM, so test/ can import them in node).

const RANK = { gm: 0, assist: 1, player: 2 };

/** GM first, then people who can speak, then listen-only; offline last; stable by name. */
export function orderParticipants(list) {
  const score = (p) => (p.connected ? 0 : 100) + RANK[p.kind] * 10 + (p.canPublish ? 0 : 5);
  return [...list].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'vi'));
}

/** [text, tone] shown under a participant; tone is a css modifier: ok | muted | warn. */
export function statusOf(p) {
  if (!p.connected) return ['Mất kết nối', 'warn'];
  if (!p.canPublish) return ['Chỉ nghe', 'muted'];
  if (p.selfMuted) return ['Tắt mic', 'muted'];
  if (!p.publishing) return ['Đang kết nối mic…', 'muted'];
  return ['Mic bật', 'ok'];
}

/** Errors worth retrying on a timer instead of bothering the user. */
export const retryable = (e) => e?.code === 'VOICE_BUSY' || e?.status === 503 || e?.status === 502 || e?.status === undefined;

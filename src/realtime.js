// to: 'all' | 'gm' | ['player:3', ...]. Never throws: realtime is best-effort.
export async function broadcast(env, to, msg) {
  try {
    const stub = env.ROOM.get(env.ROOM.idFromName('room'));
    await stub.fetch('https://room/broadcast', { method: 'POST', body: JSON.stringify({ to, msg }) });
  } catch (e) {
    console.error('broadcast failed', e);
  }
}

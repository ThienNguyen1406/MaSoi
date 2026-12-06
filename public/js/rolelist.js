// "BẢNG ROLE" text for a game's role config, in the group chat's format, to copy and paste:
//   🔴 🐺SÓI (3)
//   Sói Tri - Sói Lửa - Sói Trùm
// The count is the total quantity of the faction; each role is named once. Pure (no DOM) so node tests can import it.

const GROUPS = [
  [['wolf'], '🔴 🐺SÓI'],
  [['solo'], '🔵 ⚔️SOLO'],
  [['villager'], '🟢 🌿 DÂN LÀNG'],
  [['neutral', 'unknown'], '🟡 👤 KHÁC'],
];

// "SÓI TRI 👁️‍🗨️" → "Sói Tri": drop emoji, then capitalise each word.
export const roleTitle = (name) => String(name ?? '')
  .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}‍️⃣]/gu, '')
  .trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi')
  .replace(/(^|[\s(/-])(\p{L})/gu, (_, sep, ch) => sep + ch.toLocaleUpperCase('vi'));

/** roles: [{ name, faction, quantity }] (the Game tab's dash.roles). */
export function roleListText(roles) {
  const lines = ['BẢNG ROLE'];
  for (const [factions, head] of GROUPS) {
    const list = roles.filter((r) => factions.includes(r.faction) && r.quantity > 0);
    if (!list.length) continue;
    const total = list.reduce((n, r) => n + r.quantity, 0);
    const names = [...new Set(list.map((r) => roleTitle(r.name)))];
    lines.push(`${head} (${total})`, names.join(' - '));
  }
  return lines.join('\n');
}

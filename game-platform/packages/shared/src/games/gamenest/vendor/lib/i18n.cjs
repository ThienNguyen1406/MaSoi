// Vendored from GameNest (https://github.com/absswds/GameNest) @ 2088a9d, Apache-2.0.
// Modified for Game Hub: CommonJS .cjs paths, Vietnamese text. See THIRD_PARTY_NOTICES.md.
// Game Hub uses Vietnamese in its room state. Prefer an explicit Vietnamese value when
// supplied; upstream text without one falls back to English instead of Chinese.
exports.pick = function (state, zh, en, vi) {
  if (state && state._lang === 'en') return en || zh;
  if (state && state._lang === 'vi') return vi || en || zh;
  return zh;
};

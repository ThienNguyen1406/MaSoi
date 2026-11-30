// Light/dark theme: saved choice, else the system setting. Loaded (non-module) in <head> so the page never flashes the wrong theme.
(() => {
  // Seasonal layer (css/season-<name>.css): 'noel' | 'tet' | 'summer' | 'autumn' | '30/4' | '2/9', or '' for none.
  const SEASON = 'noel';
  // Holidays switch on by themselves at 00:00 Vietnam time and off at the next 00:00, whatever SEASON says.
  const HOLIDAYS = { '30/4': 'april30', '2/9': 'september2' };
  const ALIAS = { ...HOLIDAYS };
  const VALID = /^(noel|tet|summer|autumn|april30|september2|)$/;
  const norm = (s) => { s = ALIAS[s] ?? s; return VALID.test(s) ? s : null; };

  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  // Test hooks for this page only: ?season=2/9 previews a theme; ?date=30/4 pretends today is that date.
  const qSeason = params.get('season');
  const qDate = params.get('date');
  const vnToday = () => {
    if (qDate) return qDate.replace(/^0/, '').replace(/\/0/, '/');
    const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric', day: 'numeric' })
      .formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${p.day}/${p.month}`;
  };
  const pick = () => (qSeason !== null ? norm(qSeason) : null) ?? HOLIDAYS[vnToday()] ?? norm(SEASON) ?? '';
  const setSeason = () => {
    const s = pick();
    if (s) root.dataset.season = s; else delete root.dataset.season;
  };
  setSeason();
  // A page left open past midnight (e.g. during a game night) re-checks the date every minute.
  setInterval(setSeason, 60_000);
  const meta = () => document.querySelector('meta[name="theme-color"]');
  const apply = (t) => {
    root.dataset.theme = t;
    meta()?.setAttribute('content', t === 'light' ? '#E9DFCB' : '#14110F');
    const b = document.getElementById('btn-theme');
    if (b) {
      b.innerHTML = t === 'light' ? '🌙<span class="lbl"> Tối</span>' : '☀️<span class="lbl"> Sáng</span>';
      b.title = b.ariaLabel = t === 'light' ? 'Giao diện tối' : 'Giao diện sáng';
    }
  };
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch {}
  apply(saved || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));

  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('btn-theme');
    if (!b) return;
    apply(root.dataset.theme);
    b.addEventListener('click', () => {
      const t = root.dataset.theme === 'light' ? 'dark' : 'light';
      try { localStorage.setItem('theme', t); } catch {}
      apply(t);
    });
  });
})();

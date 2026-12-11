export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'gp:theme:v1';

/** Inline script run in <head> before first paint to prevent flash of incorrect theme (FOUC). */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;}else{delete document.documentElement.dataset.theme;}}catch(e){}})();`;

export function readThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch { /* */ }
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch { /* */ }
  if (pref === 'light' || pref === 'dark') {
    document.documentElement.dataset.theme = pref;
  } else {
    delete document.documentElement.dataset.theme;
  }
  window.dispatchEvent(new CustomEvent('gp:theme-change', { detail: pref }));
}

export function nextThemePreference(cur: ThemePreference): ThemePreference {
  if (cur === 'system') return 'light';
  if (cur === 'light') return 'dark';
  return 'system';
}

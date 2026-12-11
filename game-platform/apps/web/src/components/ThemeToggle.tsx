'use client';
import { useEffect, useState } from 'react';
import { applyThemePreference, nextThemePreference, readThemePreference, type ThemePreference } from '@/lib/theme';

const META: Record<ThemePreference, { icon: string; label: string }> = {
  system: { icon: '◐', label: 'Giao diện: Hệ thống' },
  light: { icon: '☀', label: 'Giao diện: Sáng (Calm Nature)' },
  dark: { icon: '☾', label: 'Giao diện: Tối (Deep Forest)' },
};

export function ThemeToggle({ compact }: { compact?: boolean }) {
  const [pref, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    setPref(readThemePreference());
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<ThemePreference>).detail;
      if (next) setPref(next);
    };
    window.addEventListener('gp:theme-change', onChange);
    return () => window.removeEventListener('gp:theme-change', onChange);
  }, []);

  function cycle() {
    const next = nextThemePreference(pref);
    setPref(next);
    applyThemePreference(next);
  }

  const info = META[pref];
  return (
    <button
      type="button"
      className="cn-theme-btn"
      onClick={cycle}
      title={info.label}
      aria-label={info.label}
    >
      <span aria-hidden="true">{info.icon}</span>
      {!compact && <span className="cn-theme-label">{pref === 'system' ? 'Tự động' : pref === 'light' ? 'Sáng' : 'Tối'}</span>}
    </button>
  );
}

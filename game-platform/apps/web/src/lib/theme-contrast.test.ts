import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { nextThemePreference, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from './theme';

const here = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(resolve(here, '../app/tokens.css'), 'utf8');

function extractBlock(css: string, selectorStart: string): Record<string, string> {
  const idx = css.indexOf(selectorStart);
  if (idx < 0) throw new Error(`Missing block: ${selectorStart}`);
  const open = css.indexOf('{', idx);
  let depth = 1;
  let i = open + 1;
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') depth--;
    i++;
  }
  const body = css.slice(open + 1, i - 1);
  const vars: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const key = m[1];
    const val = m[2];
    if (key && val) vars[key] = val.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  }
  return vars;
}

function resolveColor(token: string, map: Record<string, string>, fallback: Record<string, string>): string {
  let val = map[token] ?? fallback[token];
  for (let hop = 0; hop < 5 && val && val.startsWith('var('); hop++) {
    const inner = val.slice(4, -1).trim();
    val = map[inner] ?? fallback[inner];
  }
  if (!val || !/^#[0-9a-f]{6}$/i.test(val)) {
    throw new Error(`Could not resolve hex color for ${token} (got ${val})`);
  }
  return val;
}

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const [r = 0, g = 0, b = 0] = channels;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Calm Nature Design System v1.0.0', () => {
  const light = extractBlock(tokensCss, ':root {');
  const dark = extractBlock(tokensCss, "[data-theme='dark'] {");

  it('defines all Calm Nature primitive tokens', () => {
    const required = [
      '--cn-green-900',
      '--cn-green-700',
      '--cn-green-500',
      '--cn-green-300',
      '--cn-green-100',
      '--cn-cream-50',
      '--cn-neutral-100',
      '--cn-neutral-300',
      '--cn-neutral-500',
    ];
    for (const tok of required) {
      expect(light[tok], `missing ${tok}`).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  const textPairs: Array<[string, string, number]> = [
    ['--cn-text-primary', '--cn-bg', 4.5],
    ['--cn-text-primary', '--cn-surface', 4.5],
    ['--cn-text-primary', '--cn-surface-soft', 4.5],
    ['--cn-text-secondary', '--cn-bg', 4.5],
    ['--cn-text-secondary', '--cn-surface', 4.5],
    ['--cn-text-secondary', '--cn-surface-soft', 4.5],
    ['--cn-text-muted', '--cn-bg', 4.5],
    ['--cn-text-muted', '--cn-surface', 4.5],
    ['--cn-primary-on', '--cn-primary', 4.5],
    ['--cn-primary-on', '--cn-primary-hover', 4.5],
    ['--cn-primary', '--cn-surface', 3.0],
    ['--cn-primary', '--cn-bg', 3.0],
    ['--cn-success', '--cn-success-bg', 4.5],
    ['--cn-warning', '--cn-warning-bg', 4.5],
    ['--cn-error', '--cn-error-bg', 4.5],
    ['--cn-info', '--cn-info-bg', 4.5],
  ];

  it('passes WCAG 2.2 AA contrast for all Light theme semantic pairs', () => {
    for (const [fgTok, bgTok, minRatio] of textPairs) {
      const fg = resolveColor(fgTok, light, light);
      const bg = resolveColor(bgTok, light, light);
      const ratio = contrastRatio(fg, bg);
      expect(
        ratio,
        `Light ${fgTok} (${fg}) on ${bgTok} (${bg}) = ${ratio.toFixed(2)}:1 < ${minRatio}:1`,
      ).toBeGreaterThanOrEqual(minRatio);
    }
  });

  it('passes WCAG 2.2 AA contrast for all Dark theme semantic pairs', () => {
    for (const [fgTok, bgTok, minRatio] of textPairs) {
      const fg = resolveColor(fgTok, dark, light);
      const bg = resolveColor(bgTok, dark, light);
      const ratio = contrastRatio(fg, bg);
      expect(
        ratio,
        `Dark ${fgTok} (${fg}) on ${bgTok} (${bg}) = ${ratio.toFixed(2)}:1 < ${minRatio}:1`,
      ).toBeGreaterThanOrEqual(minRatio);
    }
  });

  it('cycles theme preference and embeds anti-FOUC storage key', () => {
    expect(nextThemePreference('system')).toBe('light');
    expect(nextThemePreference('light')).toBe('dark');
    expect(nextThemePreference('dark')).toBe('system');
    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
  });
});

# Calm Nature — Design System Documentation (v1.0.0)

**Product:** Game Hub Social Gaming Platform (`@gp/web`)  
**Direction:** Calm Nature / Natural Wellness — Sage Green primary, Warm Cream & Forest Gray neutrals, Deep Forest dark theme.  
**Accessibility Target:** WCAG 2.2 AA (`>= 4.5:1` normal text, `>= 3.0:1` large text & interactive UI).  
**Typography:** `Inter` (`next/font/google`, subsets `latin` + `vietnamese`, weights `400`, `500`, `600`, `700`).

---

## 1. Architecture

1. **Single Source of Truth:** `game-platform/apps/web/src/app/tokens.css` defines all primitive tokens, spacing (`4px` base), border radius, typography scale, and semantic tokens for **Light**, **Dark**, and **System (`prefers-color-scheme`)**.
2. **Semantic Consumption:** All stylesheets (`globals.css`, `platform.css`, `home.css`, `room.css`) and React components consume `--cn-*` semantic tokens (or backward-compatible semantic aliases) rather than hardcoded HEX values.
3. **Zero-FOUC Theme Switching:**
   - `game-platform/apps/web/src/lib/theme.ts` exports `THEME_INIT_SCRIPT`, injected inline in `<head>` by `apps/web/src/app/layout.tsx` before first paint.
   - `localStorage` key `gp:theme:v1` persists `'system' | 'light' | 'dark'`.
   - `game-platform/apps/web/src/components/ThemeToggle.tsx` lets users cycle **Hệ thống → Sáng → Tối** from the top bar and header.

---

## 2. Color Primitives

| Token | HEX |
|---|---|
| `--cn-green-900` | `#344E41` |
| `--cn-green-700` | `#52796F` |
| `--cn-green-500` | `#84A98C` |
| `--cn-green-300` | `#CAD8C5` |
| `--cn-green-100` | `#E8EFE5` |
| `--cn-cream-50` | `#FAFAF6` |
| `--cn-neutral-100` | `#F4F1E8` |
| `--cn-neutral-300` | `#DCE5DB` |
| `--cn-neutral-500` | `#89938A` |

---

## 3. Semantic Tokens (Light & Dark)

| Semantic Token | Light Theme | Dark Theme (Deep Forest) |
|---|---|---|
| `--cn-bg` | `#F4F7F1` | `#121B17` |
| `--cn-surface` | `#FFFFFF` | `#1B2922` |
| `--cn-surface-soft` | `#EAF0E8` | `#23352B` |
| `--cn-surface-elevated` | `#FFFFFF` | `#2B3D32` |
| `--cn-primary` | `#52796F` | `#9DBEAA` |
| `--cn-primary-hover` | `#42685E` | `#B3CFB9` |
| `--cn-primary-soft` | `#E8EFE5` | `#304A3A` |
| `--cn-primary-on` | `#FFFFFF` | `#121B17` |
| `--cn-text-primary` | `#263B32` | `#F1F5EF` |
| `--cn-text-secondary` | `#52645A` | `#C0CDC2` |
| `--cn-text-muted` | `#58685F` *(AA-tuned from `#66756D` for `>= 5.0:1` on `#F4F7F1`)* | `#94A69A` |
| `--cn-border` | `#DCE5DB` | `#35483C` |
| `--cn-divider` | `#E8EDE6` | `#2B3B31` |
| `--cn-success` / `--cn-success-bg` | `#3D7655` / `#E7F2E9` | `#8BC5A0` / `#263D30` |
| `--cn-warning` / `--cn-warning-bg` | `#8A5A16` / `#F7EFD9` | `#E6B86D` / `#443822` |
| `--cn-error` / `--cn-error-bg` | `#A74743` / `#F8E8E5` | `#E58B85` / `#472B2A` |
| `--cn-info` / `--cn-info-bg` | `#3D6F82` / `#E5EFF2` | `#8BBACB` / `#253B45` |

---

## 4. Spacing, Radius & Typography

- **Spacing (`4px` base):** `--space-1` (`4px`) through `--space-12` (`48px`).
- **Radius:** `--radius-sm` (`6px`), `--radius-md` (`10px`), `--radius-lg` (`14px`), `--radius-xl` (`20px`), `--radius-2xl` (`24px`), `--radius-full` (`999px`).
- **Typography (`Inter`):** Display `36px/700`, H1 `30px/700`, H2 `24px/600`, H3 `20px/600`, H4 `18px/600`, Body Large `16px/400`, Body `14px/400`, Caption `12px/400`, Button `14px/600`.

---

## 5. Verification

Automated WCAG 2.2 AA contrast tests live in `game-platform/apps/web/src/lib/theme-contrast.test.ts` and parse `game-platform/apps/web/src/app/tokens.css` directly on every `npm test` run.

// Adapted from uno-game-js (https://github.com/nawawwow/uno-game-js), MIT License, Copyright (c) 2026 ahmadmcer.
// Game Hub: Font Awesome icons replaced by text glyphs, Vietnamese labels, real <button> when clickable.
import { parseCard, type Color } from '@gp/shared/games/uno/index';
import type { CSSProperties } from 'react';
import styles from './uno.module.css';

export const COLOR_NAME: Record<Color, string> = { r: 'Đỏ', y: 'Vàng', g: 'Xanh lá', b: 'Xanh dương' };
const GLYPH: Record<string, string> = { skip: '⊘', rev: '⇄', d2: '+2', wild: '★', wd4: '+4' };
const VALUE_NAME: Record<string, string> = { skip: 'Mất lượt', rev: 'Đảo chiều', d2: 'Rút 2', wild: 'Đổi màu', wd4: 'Đổi màu +4' };
const COLOR_CLS: Record<Color | 'w', string> = { r: 'cardRed', y: 'cardYellow', g: 'cardGreen', b: 'cardBlue', w: 'cardWild' };

export function cardLabel(id: string) {
  const { color, value } = parseCard(id);
  return `${VALUE_NAME[value] ?? value}${color === 'w' ? '' : ' ' + COLOR_NAME[color].toLowerCase()}`;
}

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

export function CardBack({ small }: { small?: boolean }) {
  return (
    <div className={cx(styles.card, styles.cardBack, small && styles.cardSmall)} aria-hidden>
      <div className={styles.cardOval} />
      <span className={styles.cardLogo}>UNO</span>
    </div>
  );
}

interface Props {
  id: string;
  playable?: boolean;
  dimmed?: boolean;
  entering?: boolean;
  enterDelay?: number;
  onClick?: () => void;
}

export default function Card({ id, playable, dimmed, entering, enterDelay, onClick }: Props) {
  const { color, value } = parseCard(id);
  const label = GLYPH[value] ?? value;
  const cls = cx(styles.card, styles[COLOR_CLS[color]], playable && styles.playable, dimmed && !playable && styles.dimmed, entering && styles.cardEnter);
  const style: CSSProperties | undefined = entering ? { animationDelay: `${enterDelay ?? 0}ms` } : undefined;
  const face = (
    <>
      <span className={cx(styles.corner, styles.top)} aria-hidden>{label}</span>
      <span className={styles.cardOval} aria-hidden />
      {color === 'w' ? (
        <span className={styles.wildCircle} aria-hidden>{value === 'wd4' && <span className={styles.wildPlus}>+4</span>}</span>
      ) : (
        <span className={styles.cardValue} aria-hidden>{label}</span>
      )}
      <span className={cx(styles.corner, styles.bottom)} aria-hidden>{label}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} style={style} onClick={onClick} disabled={!playable} aria-label={cardLabel(id)}>
      {face}
    </button>
  ) : (
    <div className={cls} style={style} role="img" aria-label={cardLabel(id)}>
      {face}
    </div>
  );
}

'use client';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent } from 'react';

const AUTO_SPIN_MS = 30_000;
const SPIN_MS = 900;

/**
 * "LB" (Làng Béo) monogram in Algerian-style decorative caps with a polished 24k gold finish:
 * vertical metallic gradient (pale highlight → rich gold → deep amber → bright rim), a thin dark-gold
 * outline for crispness at small sizes, and a soft specular sheen. Same artwork as app/icon.svg.
 */
export function DMark({ size = '1em' }: { size?: number | string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF7C2" />
          <stop offset="22%" stopColor="#FFE27A" />
          <stop offset="45%" stopColor="#F5C842" />
          <stop offset="52%" stopColor="#D9A21B" />
          <stop offset="72%" stopColor="#B8860B" />
          <stop offset="88%" stopColor="#E9B949" />
          <stop offset="100%" stopColor="#FFE9A0" />
        </linearGradient>
        <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.75" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g
        fontFamily="Algerian, var(--font-brand), 'Cinzel Decorative', Georgia, serif"
        fontWeight="900"
        fontSize="12.5"
        textAnchor="middle"
        dominantBaseline="central"
        letterSpacing="-0.4"
      >
        <text x="12" y="12.8" fill={`url(#${id}-gold)`} stroke="#6E4A07" strokeWidth="0.55" paintOrder="stroke">
          LB
        </text>
        <text x="12" y="12.8" fill={`url(#${id}-sheen)`}>
          LB
        </text>
      </g>
    </svg>
  );
}

/**
 * Brand badge with the LB mark. Spins one full turn when clicked, and automatically every 30 s.
 * Clicking the badge only spins it (it does not trigger the surrounding link); auto-spin is skipped
 * for users who prefer reduced motion and while the tab is hidden.
 */
export function BrandMark({
  className,
  size,
  style,
}: {
  className: string;
  size: number;
  style?: CSSProperties;
}) {
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const spin = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setSpinning(false);
    // Restart the animation on the next frame so repeated clicks always replay it.
    requestAnimationFrame(() => {
      setSpinning(true);
      timer.current = setTimeout(() => setSpinning(false), SPIN_MS);
    });
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      spin();
    }, AUTO_SPIN_MS);
    return () => {
      clearInterval(id);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [spin]);

  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    spin();
  };

  return (
    <span
      className={`${className} brand-spin${spinning ? ' is-spinning' : ''}`}
      style={style}
      onClick={onClick}
      title="Làng Béo"
      aria-hidden="true"
    >
      <DMark size={size} />
    </span>
  );
}

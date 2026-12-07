'use client';
import { useRouter } from 'next/navigation';
import type { MouseEventHandler } from 'react';

/** Large tap target; same-origin referrer → history back, else fallback (usually sảnh). */
export function BackButton({
  fallbackHref = '/',
  label = 'Quay lại',
  className,
  onNavigate,
}: {
  fallbackHref?: string;
  label?: string;
  className?: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const onClick: MouseEventHandler<HTMLButtonElement> = () => {
    onNavigate?.();
    try {
      const ref = document.referrer;
      if (ref && new URL(ref).origin === location.origin) router.back();
      else router.push(fallbackHref);
    } catch {
      router.push(fallbackHref);
    }
  };
  return (
    <button type="button" className={className ?? 'back-link'} onClick={onClick}>
      <span className="back-link-icon" aria-hidden>
        ←
      </span>
      <span>{label}</span>
    </button>
  );
}
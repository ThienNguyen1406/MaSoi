/** Dominic's "D" monogram, the hub's main mark: a drawn D with a drum dot in its bowl. Same path as app/icon.svg. */
export function DMark({ size = '1em' }: { size?: number | string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d="M6 4v16h4a8 8 0 0 0 0-16Z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="11" cy="12" r="1.9" fill="currentColor" />
    </svg>
  );
}

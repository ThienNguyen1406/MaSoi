'use client';
import { useEffect, useState } from 'react';

type T = { id: number; text: string; kind: 'error' | 'info' };
let seq = 0;
let push: ((t: T) => void) | null = null;

/** Shows a short message at the bottom of the screen (needs <Toaster/> mounted, done by Shell). */
export function toast(text: string, kind: T['kind'] = 'error') {
  push?.({ id: ++seq, text, kind });
}

export function Toaster() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => {
      setItems((l) => [...l.slice(-2), t]);
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== t.id)), 4000);
    };
    return () => void (push = null);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={'toast toast-' + t.kind}>{t.text}</div>
      ))}
    </div>
  );
}

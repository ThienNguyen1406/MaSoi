'use client';
import { Suspense, type ReactNode } from 'react';
import { Header } from './Header';
import { Toaster } from './Toast';

/** Page frame: header, toasts, and a Suspense boundary so pages may call useSearchParams (static export). */
export function Shell({ children, wide, roomMode }: { children: ReactNode; wide?: boolean; roomMode?: boolean }) {
  return (
    <div className={roomMode ? 'shell shell-room' : 'shell'}>
      <Header />
      <main className={wide ? 'main main-wide' : 'main'}>
        <Suspense fallback={<p className="muted">Đang tải…</p>}>{children}</Suspense>
      </main>
      <Toaster />
    </div>
  );
}

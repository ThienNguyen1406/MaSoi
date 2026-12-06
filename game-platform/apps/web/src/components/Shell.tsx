'use client';
import { Suspense, type ReactNode } from 'react';
import { Header } from './Header';
import { Toaster } from './Toast';

/** Page frame: header, toasts, and a Suspense boundary so pages may call useSearchParams (static export). */
export function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <>
      <Header />
      <main className={wide ? 'main main-wide' : 'main'}>
        <Suspense fallback={<p className="muted">Đang tải…</p>}>{children}</Suspense>
      </main>
      <Toaster />
    </>
  );
}

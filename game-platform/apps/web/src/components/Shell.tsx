'use client';
import { Suspense, type ReactNode } from 'react';
import { PlatformShell } from './platform/PlatformShell';
import { Header } from './Header';
import { Toaster } from './Toast';

/**
 * Page frame. Hub pages use PlatformShell (sidebar + dock). Room and bare (admin/auth) keep the classic header bar.
 */
export function Shell({
  children,
  wide,
  roomMode,
  bare,
  rail,
}: {
  children: ReactNode;
  wide?: boolean;
  roomMode?: boolean;
  /** Classic top header only — admin, login */
  bare?: boolean;
  rail?: ReactNode;
}) {
  if (roomMode || bare) {
    return (
      <div className={roomMode ? 'shell shell-room' : 'shell'}>
        <Header bare={bare} />
        <main className={wide ? 'main main-wide' : 'main'}>
          <Suspense fallback={<p className="muted">Đang tải…</p>}>{children}</Suspense>
        </main>
        <Toaster />
      </div>
    );
  }
  return (
    <PlatformShell wide={wide} rail={rail}>
      {children}
    </PlatformShell>
  );
}

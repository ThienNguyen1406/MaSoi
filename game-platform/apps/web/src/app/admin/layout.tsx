'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Shell } from '@/components/Shell';
import { refreshMe, useMe } from '@/lib/useMe';
import { ADMIN_NAV, adminHref, labelForSegment, type AdminSegment } from './shared';

const SEGMENTS = new Set(ADMIN_NAV.map((t) => t.segment));
function currentSegment(pathname: string): AdminSegment {
  const parts = pathname.replace(/\/$/, '').split('/');
  const last = parts[parts.length - 1] ?? '';
  if (last === 'admin' || last === '') return '';
  return SEGMENTS.has(last as AdminSegment) ? (last as AdminSegment) : '';
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  const segment = currentSegment(pathname);
  /** Confirm cookie session before admin API calls (avoids stale in-memory `me` racing /admin/*). */
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    void refreshMe().finally(() => setSessionReady(true));
  }, []);

  useEffect(() => {
    const h = location.hash.slice(1);
    if (h === 'overview') location.replace(adminHref(''));
    else if (h === 'games' || h === 'users' || h === 'rooms' || h === 'matches' || h === 'reports') location.replace(adminHref(h));
  }, []);

  if (!sessionReady || me === undefined) {
    return (
      <Shell bare>
        <p className="muted">Đang tải…</p>
      </Shell>
    );
  }
  if (!me) {
    const next = encodeURIComponent(pathname.endsWith('/') ? pathname : pathname + '/');
    return (
      <Shell bare>
        <p>
          Bạn cần <Link href={`/login/?next=${next}`}>đăng nhập</Link> bằng tài khoản quản trị.
        </p>
      </Shell>
    );
  }
  if (me.role !== 'ADMIN') {
    return (
      <Shell bare>
        <p className="error">Bạn không có quyền vào trang quản trị.</p>
      </Shell>
    );
  }

  return (
    // The admin sections live in the main sidebar (PlatformShell, ADMIN_NAV_ITEMS).
    <Shell wide>
      <section className="admin-content">
        <h1>{labelForSegment(segment)}</h1>
        {children}
      </section>
    </Shell>
  );
}
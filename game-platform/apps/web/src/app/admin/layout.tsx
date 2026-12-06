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

  useEffect(() => {
    document.querySelector('.admin-nav-item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [segment]);

  if (!sessionReady || me === undefined) {
    return (
      <Shell>
        <p className="muted">Đang tải…</p>
      </Shell>
    );
  }
  if (!me) {
    const next = encodeURIComponent(pathname.endsWith('/') ? pathname : pathname + '/');
    return (
      <Shell>
        <p>
          Bạn cần <Link href={`/login/?next=${next}`}>đăng nhập</Link> bằng tài khoản quản trị.
        </p>
      </Shell>
    );
  }
  if (me.role !== 'ADMIN') {
    return (
      <Shell>
        <p className="error">Bạn không có quyền vào trang quản trị.</p>
      </Shell>
    );
  }

  return (
    <Shell wide>
      <div className="admin-layout">
        <nav className="admin-sidebar" aria-label="Mục quản trị">
          <div className="admin-sidebar-title">Quản trị</div>
          {ADMIN_NAV.map(({ segment: seg, label, icon }) => {
            const href = adminHref(seg);
            const active = seg === segment;
            return (
              <Link key={seg || 'overview'} href={href} className={'admin-nav-item' + (active ? ' active' : '')} aria-current={active ? 'page' : undefined}>
                <span aria-hidden="true">{icon}</span>
                {label}
              </Link>
            );
          })}
        </nav>
        <section className="admin-content">
          <h1>{labelForSegment(segment)}</h1>
          {children}
        </section>
      </div>
    </Shell>
  );
}
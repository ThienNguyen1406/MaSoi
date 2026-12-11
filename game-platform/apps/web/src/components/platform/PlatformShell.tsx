'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { BrandMark } from '@/components/DMark';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Toaster } from '@/components/Toast';
import { UpgradeModal } from '@/components/UpgradeModal';
import { usePresence } from '@/hooks/usePresence';
import { useRealtime } from '@/hooks/useRealtime';
import { api } from '@/lib/api';
import { setMe, useMe } from '@/lib/useMe';
import { ADMIN_NAV_ITEMS, PLATFORM_NAV, type NavItem } from './nav';

const TOP_NAV = [
  ['/games/', 'Trò chơi'],
  ['/friends/', 'Cộng đồng'],
  ['/tournaments/', 'Giải đấu'],
  ['/leaderboard/', 'Bảng xếp hạng'],
] as const;

function navVisible(item: NavItem, member: boolean) {
  if (item.member && !member) return false;
  return true;
}

export function PlatformShell({ children, wide, rail }: { children: ReactNode; wide?: boolean; rail?: ReactNode }) {
  const me = useMe();
  const path = usePathname();
  const router = useRouter();
  const [upgrade, setUpgrade] = useState(false);
  const [search, setSearch] = useState('');
  const admin = me?.role === 'ADMIN';
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED' && !admin;
  const guest = !!me && me.accountType.toUpperCase() === 'GUEST';

  usePresence();
  const rt = useRealtime();

  useEffect(() => {
    if (admin && !['/admin', '/login', '/tournaments', '/profile'].some((p) => path?.startsWith(p))) location.replace('/admin/');
  }, [admin, path]);

  const here = (href: string) => {
    if (href === '/' || href === '/admin/') return path === href || path + '/' === href || (href === '/' && path === '') ? 'page' : undefined;
    return path?.startsWith(href) ? 'page' : undefined;
  };

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST', noAuthRedirect: true });
    } catch { /* */ }
    setMe(null);
    location.href = '/';
  }

  function onQuickSearch(e: FormEvent) {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? '/games/?q=' + encodeURIComponent(q) : '/games/');
  }

  const sideNav: NavItem[] = admin ? ADMIN_NAV_ITEMS : PLATFORM_NAV.filter((item) => navVisible(item, member));

  let dockNav = admin ? ADMIN_NAV_ITEMS : PLATFORM_NAV.filter((item) => item.dock && navVisible(item, member));
  if (!member && !admin && dockNav.length < 5) {
    const lb = PLATFORM_NAV.find((i) => i.href === '/leaderboard/');
    if (lb) dockNav = [...dockNav.slice(0, 3), lb, ...dockNav.slice(3)];
  }

  return (
    <div className="platform">
      <aside className="platform-side" aria-label="Điều hướng chính">
        <Link href={admin ? '/admin/' : '/'} className="platform-brand" aria-label="Cổng Game Làng Béo">
          <BrandMark className="platform-brand-mark" size={22} />
          <span className="platform-brand-text">
            <strong>Làng Béo</strong>
            <small>Social Gaming</small>
          </span>
        </Link>
        <nav className="platform-side-nav">
          {sideNav.map((item) => (
            <Link key={item.href} href={item.href} className="platform-nav-item" aria-current={here(item.href)}>
              <span className="platform-nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {item.badgeKey === 'notifications' && rt.unreadNotifications > 0 && (
                <span className="platform-nav-badge" aria-label={`${rt.unreadNotifications} thông báo mới`}>
                  {rt.unreadNotifications > 99 ? '99+' : rt.unreadNotifications}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="platform-side-foot">
          <Link href="/history/" className="platform-nav-item platform-nav-quiet" aria-current={here('/history/')}>
            <span className="platform-nav-icon" aria-hidden="true">📜</span>
            Lịch sử đấu
          </Link>
          <a href="https://langbeo.click/" className="platform-nav-item platform-nav-quiet">
            <span className="platform-nav-icon" aria-hidden="true">🏡</span>
            Về Làng Béo
          </a>
        </div>
      </aside>

      <div className="platform-center">
        <header className="platform-top">
          <Link href="/" className="platform-top-brand">
            <BrandMark className="platform-brand-mark" size={18} style={{ width: 30, height: 30, borderRadius: 9 }} />
            <span>Làng Béo</span>
          </Link>

          {!admin && (
            <form className="platform-top-search" onSubmit={onQuickSearch} role="search">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm trò chơi (Tiến lên, UNO, Cờ vua…)"
                aria-label="Tìm trò chơi"
              />
            </form>
          )}

          {!admin && (
            <nav className="platform-top-nav" aria-label="Mục chính">
              {TOP_NAV.map(([href, label]) => (
                <Link key={href} href={href} aria-current={here(href)}>{label}</Link>
              ))}
            </nav>
          )}

          <div className="platform-top-user">
            <ThemeToggle />
            {member && rt.balance != null && (
              <Link href="/wallet/" className="platform-coin-pill" title="Ví xu của bạn">
                <span aria-hidden="true">🪙</span>
                <span>{rt.balance.toLocaleString('vi-VN')}</span>
              </Link>
            )}
            {member && (
              <Link href="/notifications/" className="platform-bell" aria-label="Thông báo" title="Thông báo">
                <span aria-hidden="true">🔔</span>
                {rt.unreadNotifications > 0 && (
                  <span className="platform-bell-dot">{rt.unreadNotifications > 9 ? '9+' : rt.unreadNotifications}</span>
                )}
              </Link>
            )}
            {me === undefined ? null : me ? (
              <>
                <Link href="/profile/" className="platform-user-chip" title="Trang cá nhân">
                  <Avatar name={me.displayName} avatarKey={me.avatarKey} size={30} />
                  <span className="platform-user-name">{me.displayName}{guest ? ' · khách' : ''}</span>
                  {member && rt.level != null && <span className="platform-lvl-tag">Lv.{rt.level}</span>}
                </Link>
                {guest && <button type="button" className="btn btn-small btn-gold" onClick={() => setUpgrade(true)}>Nâng cấp</button>}
                <button type="button" className="btn btn-small btn-ghost" onClick={logout}>Thoát</button>
              </>
            ) : (
              <>
                <Link className="btn btn-small btn-outline" href="/login/">Đăng nhập</Link>
                <Link className="btn btn-small btn-primary" href="/games/">Chơi ngay</Link>
              </>
            )}
          </div>
        </header>

        <div className={'platform-main-row' + (rail ? ' has-rail' : '')}>
          <main className={'platform-main' + (wide ? ' platform-main-wide' : '')}>
            <Suspense fallback={<p className="muted">Đang tải…</p>}>{children}</Suspense>
          </main>
          {rail && <aside className="platform-rail" aria-label="Hoạt động cộng đồng">{rail}</aside>}
        </div>
      </div>

      <nav className="platform-dock" aria-label="Điều hướng nhanh" style={{ gridTemplateColumns: `repeat(${dockNav.length}, 1fr)` }}>
        {dockNav.map((item) => (
          <Link key={item.href} href={item.href} className="platform-dock-item" aria-current={here(item.href)}>
            <span aria-hidden="true">{item.icon}</span>
            <span>{item.short}</span>
          </Link>
        ))}
      </nav>

      <Toaster />
      {upgrade && <UpgradeModal onClose={() => setUpgrade(false)} />}
    </div>
  );
}

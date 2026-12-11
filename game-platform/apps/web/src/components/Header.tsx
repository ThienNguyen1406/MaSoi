'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { setMe, useMe } from '@/lib/useMe';
import { Avatar } from './Avatar';
import { ThemeToggle } from './ThemeToggle';
import { UpgradeModal } from './UpgradeModal';
import { BrandMark } from '@/components/DMark';

/** Top bar for phòng chơi, admin và trang đăng nhập (hub dùng PlatformShell). */
export function Header({ bare }: { bare?: boolean }) {
  const me = useMe();
  const path = usePathname();
  const here = (p: string) => (path?.startsWith(p) ? 'page' : undefined);
  const [upgrade, setUpgrade] = useState(false);

  const admin = me?.role === 'ADMIN';
  useEffect(() => {
    if (admin && !bare && !['/admin', '/profile', '/login'].some((p) => path?.startsWith(p))) location.replace('/admin/');
  }, [admin, path, bare]);

  async function logout() {
    try { await api('/auth/logout', { method: 'POST', noAuthRedirect: true }); } catch { /* already logged out */ }
    setMe(null);
    location.href = '/';
  }

  const guest = me && (me.accountType === 'GUEST' || me.accountType === 'guest');

  return (
    <header className="header">
      <Link href={admin ? '/admin/' : '/'} className="brand" aria-label="Cổng Game Làng Béo">
        <BrandMark className="brand-mark" size={22} />
        <span className="brand-copy">Cổng Game Làng Béo<small>CHƠI CÙNG HỘI BẠN</small></span>
      </Link>
      {!bare && (
        <nav className="nav">
          {!admin && <Link href="/" aria-current={here('/')}>Hub</Link>}
          {admin && <Link href="/admin/" aria-current={here('/admin')}>Quản trị</Link>}
        </nav>
      )}
      <div className="user">
        <ThemeToggle compact />
        {me === undefined ? null : me ? (
          <>
            <Link className="user-name" href="/profile/" title="Trang cá nhân">
              <Avatar name={me.displayName} avatarKey={me.avatarKey} size={30} />
              {me.displayName}{guest ? ' (khách)' : ''}
            </Link>
            {guest && <button className="btn btn-small" type="button" onClick={() => setUpgrade(true)}>Nâng cấp</button>}
            <button className="btn btn-small btn-ghost" type="button" onClick={logout}>Đăng xuất</button>
          </>
        ) : (
          <Link className="btn btn-small" href="/login/">Đăng nhập</Link>
        )}
      </div>
      {upgrade && <UpgradeModal onClose={() => setUpgrade(false)} />}
    </header>
  );
}
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { refreshMe, setMe, useMe } from '@/lib/useMe';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { toast } from './Toast';
import { DMark } from '@/components/DMark';

export function Header() {
  const me = useMe();
  const path = usePathname();
  const here = (p: string) => (path?.startsWith(p) ? 'page' : undefined);
  const [upgrade, setUpgrade] = useState(false);

  async function logout() {
    try { await api('/auth/logout', { method: 'POST', noAuthRedirect: true }); } catch { /* already logged out */ }
    setMe(null);
    location.href = '/';
  }

  return (
    <header className="header">
      <Link href="/" className="brand" aria-label="Cổng Game Làng Béo — về sảnh">
        <span className="brand-mark" aria-hidden="true"><DMark size={20} /></span>
        <span className="brand-copy">Cổng Game Làng Béo<small>CHƠI CÙNG HỘI BẠN</small></span>
      </Link>
      <nav className="nav">
        {me && <Link href="/wallet/" aria-current={here('/wallet')}>Ví xu</Link>}
        {me && <Link href="/friends/" aria-current={here('/friends')}>Bạn bè</Link>}
        <Link href="/history/" aria-current={here('/history')}>Lịch sử</Link>
        <Link href="/leaderboard/" aria-current={here('/leaderboard')}>Xếp hạng</Link>
        {me?.role === 'ADMIN' && <Link href="/admin/" aria-current={here('/admin')}>Quản trị</Link>}
        <a href="https://langbeo.click/">Làng Béo</a>
      </nav>
      <div className="user">
        {me === undefined ? null : me ? (
          <>
            <Link className="user-name" href="/profile/" title="Trang cá nhân">
              <Avatar name={me.displayName} avatarKey={me.avatarKey} size={30} />
              {me.displayName}{me.accountType === 'GUEST' || me.accountType === 'guest' ? ' (khách)' : ''}
            </Link>
            {(me.accountType === 'GUEST' || me.accountType === 'guest') && (
              <button className="btn btn-small" onClick={() => setUpgrade(true)}>Nâng cấp tài khoản</button>
            )}
            <button className="btn btn-small btn-ghost" onClick={logout}>Đăng xuất</button>
          </>
        ) : (
          <Link className="btn btn-small" href="/login/">Đăng nhập</Link>
        )}
      </div>
      {upgrade && <UpgradeModal onClose={() => setUpgrade(false)} />}
    </header>
  );
}

function UpgradeModal({ onClose }: { onClose: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api('/auth/link-guest', { body: { username, password, ...(email.trim() ? { email: email.trim() } : {}) } });
      await refreshMe();
      toast('Đã nâng cấp thành tài khoản chính thức', 'info');
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nâng cấp tài khoản" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">Giữ lại lịch sử chơi của bạn bằng cách đặt tên đăng nhập và mật khẩu.</p>
        <label>Tên đăng nhập<input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" /></label>
        <label>Mật khẩu<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
        <label>Email (không bắt buộc, dùng để lấy lại mật khẩu)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>Nâng cấp</button>
      </form>
    </Modal>
  );
}

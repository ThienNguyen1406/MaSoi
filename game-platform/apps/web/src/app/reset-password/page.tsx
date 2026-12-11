'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { refreshMe } from '@/lib/useMe';

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Token lives in the #fragment (never sent to the server in the page request); drop it from the address bar.
    setToken(new URLSearchParams(location.hash.slice(1)).get('token'));
    history.replaceState(null, '', location.pathname);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setErr('Hai mật khẩu không khớp');
    setErr('');
    setBusy(true);
    try {
      await api('/auth/reset-password', { body: { token, password }, noAuthRedirect: true });
      void refreshMe(); // this account's sessions were all signed out
      setDone(true);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell bare>
      <section className="card narrow">
        <h1>Đặt lại mật khẩu</h1>
        {token === undefined ? (
          <p className="muted">Đang tải…</p>
        ) : done ? (
          <>
            <p>Đã đổi mật khẩu. Mọi thiết bị đã được đăng xuất, hãy đăng nhập lại bằng mật khẩu mới.</p>
            <Link className="btn btn-primary" href="/login/">Đăng nhập</Link>
          </>
        ) : !token ? (
          <>
            <p className="error">Link không hợp lệ. Hãy mở đúng link trong thư, hoặc yêu cầu link mới.</p>
            <Link className="btn" href="/forgot-password/">Yêu cầu link mới</Link>
          </>
        ) : (
          <form className="form" onSubmit={submit}>
            <label>Mật khẩu mới<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={128} autoComplete="new-password" /></label>
            <label>Nhập lại mật khẩu mới<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} maxLength={128} autoComplete="new-password" /></label>
            {err && <p className="error">{err}</p>}
            <button className="btn btn-primary" disabled={busy}>Đổi mật khẩu</button>
            {err && <Link className="small" href="/forgot-password/">Yêu cầu link mới</Link>}
          </form>
        )}
      </section>
    </Shell>
  );
}

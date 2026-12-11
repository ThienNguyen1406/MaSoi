'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [login, setLogin] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/auth/forgot-password', { body: { login: login.trim() }, noAuthRedirect: true });
      setSent(true);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell bare>
      <section className="card narrow">
        <h1>Quên mật khẩu</h1>
        {sent ? (
          <>
            <p>Nếu tài khoản có email, thư hướng dẫn đặt lại mật khẩu sẽ đến trong vài phút. Link trong thư hết hạn sau 30 phút.</p>
            <p className="muted small">Không thấy thư? Xem thư mục Spam, hoặc nhờ quản trị viên cấp lại mật khẩu.</p>
            <Link className="btn" href="/login/">Về trang đăng nhập</Link>
          </>
        ) : (
          <form className="form" onSubmit={submit}>
            <p className="muted">Nhập tên đăng nhập hoặc email đã đăng ký. Tài khoản không có email thì nhờ quản trị viên cấp lại mật khẩu.</p>
            <label>Tên đăng nhập hoặc email<input value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={254} autoComplete="username" /></label>
            {err && <p className="error">{err}</p>}
            <button className="btn btn-primary" disabled={busy}>Gửi thư đặt lại mật khẩu</button>
          </form>
        )}
      </section>
    </Shell>
  );
}

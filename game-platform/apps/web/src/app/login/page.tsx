'use client';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { refreshMe } from '@/lib/useMe';

type Tab = 'login' | 'register';

export default function LoginPage() {
  return (
    <Shell bare>
      <LoginInner />
    </Shell>
  );
}

/** Only same-site paths, so ?next= cannot send the user to another site. */
function safeNext(v: string | null): string {
  return v && v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

function LoginInner() {
  const next = safeNext(useSearchParams().get('next'));
  const [tab, setTab] = useState<Tab>('login');
  const [f, setF] = useState({ username: '', password: '', displayName: '', email: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (tab === 'login') await api('/auth/login', { body: { username: f.username, password: f.password } });
      else await api('/auth/register', { body: { username: f.username, password: f.password, displayName: f.displayName, ...(f.email ? { email: f.email } : {}) } });
      await refreshMe();
      location.href = next;
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <div className="tabs" role="tablist">
        {(
          [
            ['login', 'Đăng nhập'],
            ['register', 'Đăng ký'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' active' : '')} onClick={() => { setTab(k); setErr(''); setShowPassword(false); }}>
            {label}
          </button>
        ))}
      </div>
      <form className="form" onSubmit={submit}>
        <label>Tên đăng nhập<input value={f.username} onChange={set('username')} required autoComplete="username" /></label>
        <label>
          Mật khẩu
          <span className="password-input-wrap">
            <input
              type={showPassword ? 'text' : 'password'}
              value={f.password}
              onChange={set('password')}
              required
              minLength={tab === 'register' ? 8 : 1}
              autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
            />
            <button
              type="button"
              className="password-toggle"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? 'Ẩn' : 'Hiện'}
            </button>
          </span>
        </label>
        {tab === 'register' && (
          <>
            <label>Tên hiển thị<input value={f.displayName} onChange={set('displayName')} required maxLength={32} /></label>
            <label>Email (không bắt buộc, dùng để lấy lại mật khẩu)<input type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
          </>
        )}
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {tab === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </button>
        {tab === 'login' && <a className="small" href="/forgot-password/">Quên mật khẩu?</a>}
      </form>
    </section>
  );
}
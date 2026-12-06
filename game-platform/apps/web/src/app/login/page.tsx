'use client';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { refreshMe } from '@/lib/useMe';

type Tab = 'login' | 'register' | 'guest';

export default function LoginPage() {
  return (
    <Shell>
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
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (tab === 'login') await api('/auth/login', { body: { username: f.username, password: f.password } });
      else if (tab === 'register') await api('/auth/register', { body: { username: f.username, password: f.password, displayName: f.displayName, ...(f.email ? { email: f.email } : {}) } });
      else await api('/auth/guest', { body: { displayName: f.displayName } });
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
        {([['login', 'Đăng nhập'], ['register', 'Đăng ký'], ['guest', 'Chơi khách']] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' active' : '')} onClick={() => { setTab(k); setErr(''); }}>
            {label}
          </button>
        ))}
      </div>
      <form className="form" onSubmit={submit}>
        {tab !== 'guest' && (
          <>
            <label>Tên đăng nhập<input value={f.username} onChange={set('username')} required autoComplete="username" /></label>
            <label>Mật khẩu<input type="password" value={f.password} onChange={set('password')} required minLength={tab === 'register' ? 8 : 1} autoComplete={tab === 'register' ? 'new-password' : 'current-password'} /></label>
          </>
        )}
        {tab !== 'login' && <label>Tên hiển thị<input value={f.displayName} onChange={set('displayName')} required maxLength={32} /></label>}
        {tab === 'register' && <label>Email (không bắt buộc, dùng để lấy lại mật khẩu)<input type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>}
        {tab === 'guest' && <p className="muted small">Tài khoản khách được lưu trên trình duyệt này. Bạn có thể nâng cấp sau để giữ lịch sử.</p>}
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {tab === 'login' ? 'Đăng nhập' : tab === 'register' ? 'Tạo tài khoản' : 'Chơi ngay'}
        </button>
        {tab === 'login' && <a className="small" href="/forgot-password/">Quên mật khẩu?</a>}
      </form>
    </section>
  );
}

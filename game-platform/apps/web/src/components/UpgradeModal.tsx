'use client';
import { type FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { refreshMe } from '@/lib/useMe';
import { Modal } from './Modal';
import { toast } from './Toast';

export function UpgradeModal({ onClose }: { onClose: () => void }) {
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
        <p className="muted">Giữ lại lịch sử chơi bằng tên đăng nhập và mật khẩu.</p>
        <label>Tên đăng nhập<input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" /></label>
        <label>Mật khẩu<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
        <label>Email (không bắt buộc)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>Nâng cấp</button>
      </form>
    </Modal>
  );
}
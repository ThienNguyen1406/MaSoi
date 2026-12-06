'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError } from '@/lib/api';
import { refreshMe, useMe } from '@/lib/useMe';

interface Profile { id: string; username: string; email: string | null; accountType: string; displayName: string; avatarKey: string | null; bio: string | null }

const AVATAR_PX = 256;
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Center-crop to a square and shrink to 256 px, so phone photos upload small. WebP, or JPEG where the browser cannot encode WebP. */
async function squareImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVATAR_PX;
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
  bmp.close();
  const encode = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
  const webp = await encode('image/webp');
  const out = webp?.type === 'image/webp' ? webp : await encode('image/jpeg');
  if (!out) throw new Error('encode');
  return out;
}

export default function ProfilePage() {
  const me = useMe();
  const [p, setP] = useState<Profile | null>(null);
  const [uploads, setUploads] = useState(false);
  const [err, setErr] = useState('');

  const load = () =>
    api<{ profile: Profile; avatarUploads?: boolean }>('/users/me/profile').then(
      (d) => (setP(d.profile), setUploads(!!d.avatarUploads)),
      (e) => setErr(errMsg(e, 'Không tải được hồ sơ')),
    );
  useEffect(() => {
    if (me) void load();
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/profile/">đăng nhập</Link> để xem trang cá nhân.</p></Shell>;

  return (
    <Shell>
      <h1>Trang cá nhân</h1>
      {err && <p className="error">{err}</p>}
      {!p ? !err && <p className="muted">Đang tải…</p> : (
        <div className="narrow">
          <AvatarCard p={p} uploads={uploads} onChange={load} />
          <InfoCard p={p} onSaved={setP} />
          {p.accountType === 'REGISTERED' ? (
            <>
              <EmailCard p={p} onSaved={setP} />
              <PasswordCard />
            </>
          ) : (
            <section className="card"><p className="muted">Tài khoản khách chưa có mật khẩu và email. Bấm &quot;Nâng cấp tài khoản&quot; ở đầu trang để giữ lại tài khoản lâu dài.</p></section>
          )}
        </div>
      )}
    </Shell>
  );
}

function AvatarCard({ p, uploads, onChange }: { p: Profile; uploads: boolean; onChange: () => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      let blob: Blob;
      try {
        blob = await squareImage(file);
      } catch {
        throw new ApiError(0, 'BAD_IMAGE', 'Không đọc được ảnh này, hãy thử ảnh JPG hoặc PNG khác');
      }
      const res = await fetch('/api/v1/users/me/avatar', { method: 'POST', headers: { 'content-type': blob.type, 'x-gp-csrf': '1' }, body: blob, credentials: 'include' });
      if (!res.ok) throw new ApiError(res.status, 'HTTP', (await res.json().catch(() => null))?.error?.message ?? 'Không tải ảnh lên được');
      await Promise.all([onChange(), refreshMe()]);
      toast('Đã đổi ảnh đại diện', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không tải ảnh lên được'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api('/users/me/avatar', { method: 'DELETE' });
      await Promise.all([onChange(), refreshMe()]);
    } catch (e) {
      toast(errMsg(e, 'Không xóa được ảnh'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="profile-avatar">
        <Avatar name={p.displayName} avatarKey={p.avatarKey} size={96} />
        <div className="form">
          <strong>{p.displayName}</strong>
          <span className="muted small mono">{p.username}</span>
          <div className="row">
            {uploads && <button className="btn btn-small" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Đang tải…' : 'Đổi ảnh'}</button>}
            {p.avatarKey && <button className="btn btn-small btn-ghost" disabled={busy} onClick={remove}>Xóa ảnh</button>}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <span className="muted small">{uploads ? 'Ảnh được cắt vuông và thu nhỏ trước khi tải lên.' : 'Tải ảnh đại diện tạm thời chưa mở.'}</span>
        </div>
      </div>
    </section>
  );
}

function InfoCard({ p, onSaved }: { p: Profile; onSaved: (p: Profile) => void }) {
  const [displayName, setName] = useState(p.displayName);
  const [bio, setBio] = useState(p.bio ?? '');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved((await api<{ profile: Profile }>('/users/me/profile', { method: 'PATCH', body: { displayName: displayName.trim(), bio: bio.trim() } })).profile);
      await refreshMe();
      toast('Đã lưu thông tin', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không lưu được'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>Thông tin</h2>
      <form className="form" onSubmit={submit}>
        <label>Tên hiển thị<input value={displayName} onChange={(e) => setName(e.target.value)} required maxLength={30} /></label>
        <label>Giới thiệu (không bắt buộc)<textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} rows={3} /></label>
        <button className="btn btn-primary" disabled={busy}>Lưu</button>
      </form>
    </section>
  );
}

function EmailCard({ p, onSaved }: { p: Profile; onSaved: (p: Profile) => void }) {
  const [email, setEmail] = useState(p.email ?? '');
  const [currentPassword, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = email.trim().toLowerCase() !== (p.email ?? '').toLowerCase();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved((await api<{ profile: Profile }>('/users/me/profile', { method: 'PATCH', body: { email: email.trim(), currentPassword } })).profile);
      setPw('');
      toast(email.trim() ? 'Đã lưu email' : 'Đã xóa email', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không lưu được email'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>Email</h2>
      <form className="form" onSubmit={submit}>
        <p className="muted small">Dùng để lấy lại mật khẩu khi quên. Chỉ quản trị viên thấy email của bạn.</p>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" placeholder="ban@vidu.com" /></label>
        {changed && <label>Mật khẩu hiện tại (để xác nhận)<input type="password" value={currentPassword} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></label>}
        <button className="btn btn-primary" disabled={busy || !changed}>Lưu email</button>
      </form>
    </section>
  );
}

function PasswordCard() {
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return toast('Hai mật khẩu mới không khớp');
    setBusy(true);
    try {
      await api('/users/me/password', { body: { currentPassword: f.currentPassword, newPassword: f.newPassword } });
      setF({ currentPassword: '', newPassword: '', confirm: '' });
      toast('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không đổi được mật khẩu'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h2>Đổi mật khẩu</h2>
      <form className="form" onSubmit={submit}>
        <label>Mật khẩu hiện tại<input type="password" value={f.currentPassword} onChange={set('currentPassword')} required autoComplete="current-password" /></label>
        <label>Mật khẩu mới<input type="password" value={f.newPassword} onChange={set('newPassword')} required minLength={8} maxLength={128} autoComplete="new-password" /></label>
        <label>Nhập lại mật khẩu mới<input type="password" value={f.confirm} onChange={set('confirm')} required minLength={8} maxLength={128} autoComplete="new-password" /></label>
        <button className="btn btn-primary" disabled={busy}>Đổi mật khẩu</button>
      </form>
    </section>
  );
}

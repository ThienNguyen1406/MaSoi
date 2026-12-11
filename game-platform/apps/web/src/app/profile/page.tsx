'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { BackButton } from '@/components/BackButton';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fetchGamesCached, gameName, type GameInfo, type LevelInfo } from '@/lib/api';
import { refreshMe, useMe } from '@/lib/useMe';

interface Profile {
  id: string;
  username: string;
  email: string | null;
  accountType: string;
  displayName: string;
  avatarKey: string | null;
  bio: string | null;
}

interface UserPrivacySettings {
  showPresence: boolean;
  showCurrentRoom: boolean;
  profileVisibility: 'PUBLIC' | 'FRIENDS' | 'PRIVATE';
  allowFriendRequests: boolean;
  allowChallenges: boolean;
}

const AVATAR_PX = 256;
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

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
  return (
    <Shell>
      <ProfileRouter />
    </Shell>
  );
}

function ProfileRouter() {
  const sp = useSearchParams();
  const targetUsername = sp.get('u');
  const me = useMe();

  if (targetUsername && (!me || me.username?.toLowerCase() !== targetUsername.toLowerCase())) {
    return <PublicProfileView username={targetUsername} />;
  }
  return <OwnProfileView />;
}

function PublicProfileView({ username }: { username: string }) {
  const me = useMe();
  const [data, setData] = useState<{
    profile: { id: string; username: string; displayName: string; avatarKey: string | null; bio?: string | null; isPrivate?: boolean };
    relationship: string;
    level: LevelInfo | null;
    statistics: { gameCode: string; gamesPlayed: number; wins: number; losses: number; draws: number; rating: number | null }[];
  } | null>(null);
  const [games, setGames] = useState<GameInfo[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    setErr('');
    void api<NonNullable<typeof data>>('/users/by-username/' + encodeURIComponent(username), { noAuthRedirect: true })
      .then(setData)
      .catch((e) => setErr(errMsg(e, 'Không tìm thấy hồ sơ người chơi này')));
  };

  useEffect(() => {
    void fetchGamesCached().then(setGames);
    load();
  }, [username]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addFriend() {
    setBusy(true);
    try {
      await api('/me/friends', { body: { username } });
      toast('Đã gửi lời mời kết bạn!', 'info');
      load();
    } catch (e) {
      toast(errMsg(e, 'Không gửi được lời mời'));
    } finally {
      setBusy(false);
    }
  }

  async function shareProfile() {
    const url = `${location.origin}/profile/?u=${encodeURIComponent(username)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã sao chép link hồ sơ!', 'info');
    } catch {
      toast(url, 'info');
    }
  }

  if (err) return <div className="empty-hub"><BackButton label="Quay lại" fallbackHref="/" /><h2>{err}</h2></div>;
  if (!data) return <p className="muted">Đang tải hồ sơ…</p>;

  const { profile: p, level, statistics, relationship } = data;
  return (
    <div style={{ maxWidth: 680 }}>
      <BackButton label="Quay lại" fallbackHref="/" />
      <section className="feed-welcome">
        <div className="feed-welcome-main">
          <Avatar name={p.displayName} avatarKey={p.avatarKey} size={68} />
          <div>
            <h1>
              {p.displayName}
              {level && <span className="badge badge-gold">Lv.{level.level}</span>}
            </h1>
            <div className="muted small">@{p.username}</div>
            {p.bio && <p style={{ margin: '6px 0 0' }}>{p.bio}</p>}
          </div>
        </div>
        <div className="row">
          {me && me.accountType.toUpperCase() === 'REGISTERED' && relationship === 'NONE' && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void addFriend()}>+ Kết bạn</button>
          )}
          {relationship === 'FRIEND' && <span className="badge badge-ok">✓ Bạn bè</span>}
          {relationship === 'REQUEST_SENT' && <span className="badge">Đã gửi lời mời</span>}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void shareProfile()}>🔗 Chia sẻ</button>
        </div>
      </section>

      {p.isPrivate ? (
        <div className="empty-hub">
          <h2>Hồ sơ riêng tư</h2>
          <p className="muted">Người chơi này giới hạn quyền xem thống kê chi tiết.</p>
        </div>
      ) : (
        <section className="card">
          <h2>Thống kê theo trò chơi</h2>
          {statistics.length === 0 ? (
            <p className="muted small">Chưa có ván đấu nào được ghi nhận.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Trò chơi</th><th>Số ván</th><th>Thắng</th><th>Thua</th><th>ELO</th></tr>
                </thead>
                <tbody>
                  {statistics.map((s) => (
                    <tr key={s.gameCode}>
                      <td><strong>{gameName(s.gameCode, games)}</strong></td>
                      <td>{s.gamesPlayed}</td>
                      <td>{s.wins}</td>
                      <td>{s.losses}</td>
                      <td>{s.rating ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function OwnProfileView() {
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

  if (me === undefined) return <p className="muted">Đang tải…</p>;
  if (!me) return <p>Bạn cần <Link href="/login/?next=/profile/">đăng nhập</Link> để xem trang cá nhân.</p>;

  return (
    <>
      <div className="row space-between" style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>Hồ sơ cá nhân</h1>
        {p && (
          <button
            type="button"
            className="btn btn-small btn-ghost"
            onClick={() => {
              const url = `${location.origin}/profile/?u=${encodeURIComponent(p.username)}`;
              void navigator.clipboard.writeText(url).then(() => toast('Đã sao chép link hồ sơ của bạn!', 'info'), () => toast(url, 'info'));
            }}
          >
            🔗 Chia sẻ hồ sơ
          </button>
        )}
      </div>
      {err && <p className="error">{err}</p>}
      {!p ? !err && <p className="muted">Đang tải…</p> : (
        <div style={{ maxWidth: 620 }}>
          <AvatarCard p={p} uploads={uploads} onChange={load} />
          <InfoCard p={p} onSaved={setP} />
          {p.accountType === 'REGISTERED' ? (
            <>
              <PrivacyCard />
              <EmailCard p={p} onSaved={setP} />
              <PasswordCard />
            </>
          ) : (
            <section className="card">
              <p className="muted">Tài khoản khách chưa có mật khẩu và cài đặt quyền riêng tư. Bấm &quot;Nâng cấp&quot; ở thanh trên để giữ lại tài khoản lâu dài.</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function PrivacyCard() {
  const [s, setS] = useState<UserPrivacySettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api<{ settings: UserPrivacySettings }>('/me/settings')
      .then((d) => setS(d.settings))
      .catch(() => {});
  }, []);

  async function save(patch: Partial<UserPrivacySettings>) {
    if (!s) return;
    const next = { ...s, ...patch };
    setS(next);
    setBusy(true);
    try {
      await api('/me/settings', { method: 'PATCH', body: patch });
      toast('Đã lưu cài đặt quyền riêng tư', 'info');
    } catch {
      toast('Không lưu được cài đặt');
    } finally {
      setBusy(false);
    }
  }

  if (!s) return null;
  return (
    <section className="card">
      <h2>Quyền riêng tư &amp; Trạng thái</h2>
      <div className="form">
        <label style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Hiển thị trạng thái Online với bạn bè</span>
          <input type="checkbox" disabled={busy} checked={s.showPresence} onChange={(e) => void save({ showPresence: e.target.checked })} />
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Cho bạn bè thấy game &amp; phòng đang chơi (chỉ phòng công khai/bạn bè)</span>
          <input type="checkbox" disabled={busy} checked={s.showCurrentRoom} onChange={(e) => void save({ showCurrentRoom: e.target.checked })} />
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Cho phép nhận lời mời kết bạn</span>
          <input type="checkbox" disabled={busy} checked={s.allowFriendRequests} onChange={(e) => void save({ allowFriendRequests: e.target.checked })} />
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <span>Cho phép nhận lời thách đấu</span>
          <input type="checkbox" disabled={busy} checked={s.allowChallenges} onChange={(e) => void save({ allowChallenges: e.target.checked })} />
        </label>
        <label>
          Quyền xem hồ sơ công khai
          <select disabled={busy} value={s.profileVisibility} onChange={(e) => void save({ profileVisibility: e.target.value as UserPrivacySettings['profileVisibility'] })}>
            <option value="PUBLIC">Mọi người</option>
            <option value="FRIENDS">Chỉ bạn bè</option>
            <option value="PRIVATE">Riêng tư (chỉ mình tôi)</option>
          </select>
        </label>
      </div>
    </section>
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
        <Avatar name={p.displayName} avatarKey={p.avatarKey} size={88} />
        <div className="form">
          <strong>{p.displayName}</strong>
          <span className="muted small mono">@{p.username}</span>
          <div className="row">
            {uploads && <button className="btn btn-small" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Đang tải…' : 'Đổi ảnh'}</button>}
            {p.avatarKey && <button className="btn btn-small btn-ghost" disabled={busy} onClick={remove}>Xóa ảnh</button>}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void upload(e.target.files?.[0])} />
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
      <h2>Thông tin cá nhân</h2>
      <form className="form" onSubmit={submit}>
        <label>Tên hiển thị<input value={displayName} onChange={(e) => setName(e.target.value)} required maxLength={30} /></label>
        <label>Giới thiệu (không bắt buộc)<textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} rows={3} /></label>
        <button className="btn btn-primary" disabled={busy}>Lưu thay đổi</button>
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

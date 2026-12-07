'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/lib/useMe';

interface Person { userId: string; username: string; displayName: string; avatarKey: string | null }
interface Data { friends: Person[]; incoming: Person[]; outgoing: Person[] }
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function FriendsPage() {
  const me = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  useEffect(() => {
    if (member) api<Data>('/me/friends').then(setData, (e) => setErr(errMsg(e, 'Không tải được danh sách bạn bè')));
  }, [me?.id, member]);

  async function change(path: string, opts: Parameters<typeof api>[1], done?: () => void) {
    setBusy(true);
    try {
      setData(await api<Data>(path, opts));
      done?.();
    } catch (e) {
      toast(errMsg(e, 'Không thực hiện được'));
    } finally {
      setBusy(false);
    }
  }

  function send(e: FormEvent) {
    e.preventDefault();
    void change('/me/friends', { body: { username: name.trim() } }, () => setName(''));
  }

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/friends/">đăng nhập</Link> để xem bạn bè.</p></Shell>;
  if (!member) return <Shell><h1>Bạn bè</h1><p className="muted">Bấm &quot;Nâng cấp tài khoản&quot; ở đầu trang để kết bạn.</p></Shell>;

  const remove = (p: Person, label: string) => (
    <button className="btn btn-small btn-ghost" disabled={busy} aria-label={`${label} ${p.displayName}`} onClick={() => change(`/me/friends/${p.userId}`, { method: 'DELETE' })}>{label}</button>
  );
  const list = (title: string, people: Person[], actions: (p: Person) => ReactNode, empty?: string) =>
    (people.length > 0 || empty) && (
      <>
        <h2>{title}{people.length > 0 && <span className="badge">{people.length}</span>}</h2>
        {people.length === 0 ? <p className="muted">{empty}</p> : (
          <ul className="list">
            {people.map((p) => (
              <li key={p.userId} className="list-item">
                <Avatar name={p.displayName} avatarKey={p.avatarKey} size={34} />
                <div><strong>{p.displayName}</strong><div className="muted small">@{p.username}</div></div>
                {actions(p)}
              </li>
            ))}
          </ul>
        )}
      </>
    );

  return (
    <Shell>
      <h1>Bạn bè</h1>
      {err && <p className="error">{err}</p>}
      <div className="narrow">
        <form className="card row" onSubmit={send}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên đăng nhập của bạn bè" aria-label="Tên đăng nhập của bạn bè" required maxLength={64} />
          <button className="btn btn-primary" disabled={busy}>Gửi lời mời</button>
        </form>
        {!data ? !err && <p className="muted">Đang tải…</p> : (
          <>
            {list('Lời mời đến', data.incoming, (p) => (
              <>
                <button className="btn btn-small btn-primary" disabled={busy} aria-label={`Chấp nhận ${p.displayName}`} onClick={() => change(`/me/friends/${p.userId}/accept`, { method: 'POST' })}>Chấp nhận</button>
                {remove(p, 'Từ chối')}
              </>
            ))}
            {list('Bạn của tôi', data.friends, (p) => remove(p, 'Xóa'), 'Chưa có bạn nào.')}
            {list('Đã gửi', data.outgoing, (p) => remove(p, 'Hủy'))}
          </>
        )}
      </div>
    </Shell>
  );
}

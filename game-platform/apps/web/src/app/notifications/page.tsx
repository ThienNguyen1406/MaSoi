'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { triggerRealtimeRefresh } from '@/hooks/useRealtime';
import { api, ApiError, fmtRelative } from '@/lib/api';
import { useMe } from '@/lib/useMe';

interface Ntf {
  id: string;
  type: string;
  title: string;
  body: string;
  deepLink: string | null;
  payload: Record<string, unknown>;
  readAt: number | null;
  createdAt: number;
}

interface NotifPrefs {
  social: boolean;
  invites: boolean;
  competition: boolean;
  rewards: boolean;
  activity: boolean;
}

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function NotificationsPage() {
  const me = useMe();
  const router = useRouter();
  const [items, setItems] = useState<Ntf[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotifPrefs>({ social: true, invites: true, competition: true, rewards: true, activity: true });
  const [busyId, setBusyId] = useState('');
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  const load = useCallback(async () => {
    const q = unreadOnly ? '?unread=1' : '';
    const d = await api<{ items: Ntf[]; unread: number }>('/me/notifications' + q);
    setItems(d.items);
    setUnread(d.unread);
  }, [unreadOnly]);

  useEffect(() => {
    if (member) {
      void load().catch((e) => toast(errMsg(e, 'Không tải được thông báo')));
      void api<{ settings: { notificationPrefs: NotifPrefs } }>('/me/settings')
        .then((s) => s.settings?.notificationPrefs && setPrefs(s.settings.notificationPrefs))
        .catch(() => {});
    }
  }, [member, load]);

  async function markRead(id: string) {
    try {
      await api(`/me/notifications/${id}/read`, { method: 'POST' });
      triggerRealtimeRefresh();
      await load();
    } catch (e) {
      toast(errMsg(e, 'Không cập nhật được'));
    }
  }

  async function markAll() {
    try {
      await api('/me/notifications/read-all', { method: 'POST' });
      triggerRealtimeRefresh();
      await load();
    } catch (e) {
      toast(errMsg(e, 'Không cập nhật được'));
    }
  }

  async function acceptInvite(n: Ntf) {
    const invId = String(n.payload.invitationId ?? '');
    if (!invId) return;
    setBusyId(n.id);
    try {
      const res = await api<{ roomId?: string; deepLink?: string }>(`/me/invitations/${invId}/accept`, { method: 'POST' });
      if (!n.readAt) await api(`/me/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      if (res.roomId) router.push('/room/?id=' + encodeURIComponent(res.roomId));
      else if (res.deepLink) router.push(res.deepLink);
    } catch (e) {
      toast(errMsg(e, 'Phòng đã đóng hoặc đủ người'));
      await load();
    } finally {
      setBusyId('');
    }
  }

  async function declineInvite(n: Ntf) {
    const invId = String(n.payload.invitationId ?? '');
    if (!invId) return;
    setBusyId(n.id);
    try {
      await api(`/me/invitations/${invId}/decline`, { method: 'POST' });
      if (!n.readAt) await api(`/me/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      toast('Đã từ chối lời mời', 'info');
      await load();
    } catch (e) {
      toast(errMsg(e, 'Không thể từ chối'));
    } finally {
      setBusyId('');
    }
  }

  async function savePref(key: keyof NotifPrefs, val: boolean) {
    const next = { ...prefs, [key]: val };
    setPrefs(next);
    try {
      await api('/me/settings', { method: 'PATCH', body: { notificationPrefs: next } });
      toast('Đã lưu cài đặt thông báo', 'info');
    } catch {
      toast('Không lưu được cài đặt');
    }
  }

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/notifications/">đăng nhập</Link> để xem thông báo.</p></Shell>;
  if (!member) return <Shell><h1>Thông báo</h1><p className="muted">Nâng cấp tài khoản để nhận thông báo xã hội.</p></Shell>;

  return (
    <Shell>
      <div className="row space-between" style={{ marginBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0 }}>Thông báo</h1>
          <p className="muted small" style={{ margin: '2px 0 0' }}>Lời mời kết bạn, mời vào phòng, thách đấu và phần thưởng.</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-small btn-ghost" onClick={() => setPrefsOpen(true)}>⚙️ Tùy chỉnh</button>
          {unread > 0 && (
            <button type="button" className="btn btn-small btn-primary" onClick={() => void markAll()}>
              Đánh dấu tất cả đã đọc ({unread})
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={'tab' + (!unreadOnly ? ' active' : '')} onClick={() => setUnreadOnly(false)}>Tất cả</button>
        <button type="button" className={'tab' + (unreadOnly ? ' active' : '')} onClick={() => setUnreadOnly(true)}>Chưa đọc ({unread})</button>
      </div>

      {items === null ? (
        <p className="muted">Đang tải…</p>
      ) : items.length === 0 ? (
        <div className="empty-hub">
          <h2>Không có thông báo nào</h2>
          <p className="muted">Mọi lời mời chơi game, thách đấu và thành tựu mới sẽ xuất hiện tại đây.</p>
        </div>
      ) : (
        <ul className="list">
          {items.map((n) => {
            const href =
              n.deepLink ||
              (n.type === 'ROOM_INVITE' && n.payload.roomId ? `/room/?id=${encodeURIComponent(String(n.payload.roomId))}` : null) ||
              (n.type === 'FRIEND_REQUEST' ? '/friends/' : null);
            const isRoomInv = (n.type === 'ROOM_INVITE' || n.type === 'GAME_INVITE') && Boolean(n.payload.invitationId);

            return (
              <li
                key={n.id}
                className="list-item"
                style={{
                  alignItems: 'flex-start',
                  flexDirection: 'column',
                  gap: 8,
                  borderColor: !n.readAt ? 'rgb(245 185 66 / 0.35)' : undefined,
                }}
              >
                <div className="row space-between" style={{ width: '100%' }}>
                  <strong>{n.title}</strong>
                  <div className="row">
                    <span className="muted small">{fmtRelative(n.createdAt)}</span>
                    {!n.readAt && <span className="badge badge-gold">Mới</span>}
                  </div>
                </div>
                <p className="muted small" style={{ margin: 0 }}>{n.body}</p>
                <div className="row">
                  {isRoomInv ? (
                    <>
                      <button type="button" className="btn btn-small btn-primary" disabled={busyId === n.id} onClick={() => void acceptInvite(n)}>
                        Chấp nhận &amp; Vào ngay
                      </button>
                      <button type="button" className="btn btn-small btn-ghost" disabled={busyId === n.id} onClick={() => void declineInvite(n)}>
                        Từ chối
                      </button>
                    </>
                  ) : (
                    href && <Link className="btn btn-small btn-primary" href={href} onClick={() => { if (!n.readAt) void markRead(n.id); }}>Mở ngay</Link>
                  )}
                  {!n.readAt && (
                    <button type="button" className="btn btn-small btn-ghost" onClick={() => void markRead(n.id)}>Đã đọc</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {prefsOpen && (
        <Modal title="Tùy chỉnh thông báo" onClose={() => setPrefsOpen(false)}>
          <div className="form">
            {([
              ['social', 'Bạn bè (lời mời kết bạn, chấp nhận)'],
              ['invites', 'Lời mời vào phòng & mời chơi game'],
              ['competition', 'Thách đấu & Giải đấu'],
              ['rewards', 'Nhiệm vụ, thành tựu & thưởng xu'],
              ['activity', 'Hoạt động của bạn bè'],
            ] as const).map(([k, label]) => (
              <label key={k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                <span>{label}</span>
                <input type="checkbox" checked={prefs[k]} onChange={(e) => void savePref(k, e.target.checked)} />
              </label>
            ))}
          </div>
        </Modal>
      )}
    </Shell>
  );
}

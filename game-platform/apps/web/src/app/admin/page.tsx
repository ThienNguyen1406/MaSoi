'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fmtTime, gameName, type Page } from '@/lib/api';
import { useMe } from '@/lib/useMe';

type Row = Record<string, any>;
const TABS = [
  ['overview', 'Tổng quan', '📊'],
  ['games', 'Trò chơi', '🎲'],
  ['users', 'Người dùng', '👥'],
  ['rooms', 'Phòng', '🚪'],
  ['matches', 'Trận đấu', '🏆'],
  ['reports', 'Báo cáo', '🚩'],
] as const;
const isTab = (v: string): v is Tab => TABS.some(([k]) => k === v);
type Tab = (typeof TABS)[number][0];

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function AdminPage() {
  const me = useMe();
  const [tab, setTab] = useState<Tab>('overview');
  // Section lives in the #hash, so reload and back/forward keep it.
  useEffect(() => {
    const sync = () => {
      const h = location.hash.slice(1);
      setTab(isTab(h) ? h : 'overview');
    };
    sync();
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);
  // On phones the sidebar is a scrolling row: keep the active item visible.
  useEffect(() => document.querySelector('.admin-nav-item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), [tab]);

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/admin/">đăng nhập</Link> bằng tài khoản quản trị.</p></Shell>;
  if (me.role !== 'ADMIN') return <Shell><p className="error">Bạn không có quyền vào trang quản trị.</p></Shell>;

  return (
    <Shell wide>
      <div className="admin-layout">
        <nav className="admin-sidebar" aria-label="Mục quản trị">
          <div className="admin-sidebar-title">Quản trị</div>
          {TABS.map(([k, label, icon]) => (
            <a key={k} href={'#' + k} className={'admin-nav-item' + (tab === k ? ' active' : '')} aria-current={tab === k ? 'page' : undefined}>
              <span aria-hidden="true">{icon}</span>{label}
            </a>
          ))}
        </nav>
        <section className="admin-content">
          <h1>{TABS.find(([k]) => k === tab)![1]}</h1>
          {tab === 'overview' && <Overview />}
          {tab === 'games' && <Games />}
          {tab === 'users' && <Users meId={me.id} />}
          {tab === 'rooms' && <Rooms />}
          {tab === 'matches' && <Matches />}
          {tab === 'reports' && <Reports />}
        </section>
      </div>
    </Shell>
  );
}

/** GET a list once (or again on `reload`); `items` null while loading. */
function useList(path: string) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const reload = useCallback(async () => {
    try {
      setItems((await api<{ items: Row[] }>(path)).items);
      setErr('');
    } catch (e) {
      setItems((l) => l ?? []);
      setErr(errMsg(e, 'Không tải được dữ liệu'));
    }
  }, [path]);
  useEffect(() => void reload(), [reload]);
  return { items, err, reload };
}

/** Keyset-paged list with "Xem thêm". */
function usePaged(path: string) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async (after: string | null) => {
    try {
      const d = await api<Page<Row>>(path + (path.includes('?') ? '&' : '?') + (after ? 'cursor=' + encodeURIComponent(after) : ''));
      setItems((l) => [...(after ? (l ?? []) : []), ...d.items]);
      setCursor(d.nextCursor);
      setErr('');
    } catch (e) {
      setItems((l) => l ?? []);
      setErr(errMsg(e, 'Không tải được dữ liệu'));
    }
  }, [path]);
  useEffect(() => void load(null), [load]);
  return { items, err, more: cursor ? () => load(cursor) : null, reload: () => load(null) };
}

function Status({ items, err, empty }: { items: Row[] | null; err: string; empty: string }) {
  if (err) return <p className="error">{err}</p>;
  if (items === null) return <p className="muted">Đang tải…</p>;
  return items.length === 0 ? <p className="muted">{empty}</p> : null;
}

const METRICS: [string, string][] = [
  ['registeredUsers', 'Tài khoản'],
  ['guestUsers', 'Khách'],
  ['activeRooms', 'Phòng đang mở'],
  ['finishedMatches', 'Trận đã xong'],
  ['openReports', 'Báo cáo chờ xử lý'],
  ['activeBans', 'Đang bị khóa'],
];

function Overview() {
  const [m, setM] = useState<Record<string, number> | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<Record<string, number>>('/admin/metrics/summary').then(setM, (e) => setErr(errMsg(e, 'Không tải được số liệu')));
  }, []);
  if (err) return <p className="error">{err}</p>;
  if (!m) return <p className="muted">Đang tải…</p>;
  return (
    <div className="grid">
      {METRICS.map(([k, label]) => (
        <div key={k} className="card">
          <div className="muted small">{label}</div>
          <strong style={{ fontSize: '1.8rem' }}>{m[k] ?? 0}</strong>
        </div>
      ))}
    </div>
  );
}

function Games() {
  const { items, err, reload } = useList('/admin/games');
  async function toggle(g: Row) {
    try {
      await api(`/admin/games/${g.code}`, { method: 'PATCH', body: { enabled: !g.enabled } });
      toast(`${g.enabled ? 'Đã ẩn' : 'Đã bật'} ${g.name}`, 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không đổi được trạng thái'));
    }
  }
  return (
    <>
      <p className="muted small">Sảnh lưu danh sách trò chơi trong khoảng 1 phút, nên thay đổi có thể hiện chậm.</p>
      <Status items={items} err={err} empty="Chưa có trò chơi." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Trò chơi</th><th>Mã</th><th>Người chơi</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>
              {items.map((g) => (
                <tr key={g.code}>
                  <td>{g.name}</td>
                  <td className="mono small">{g.code}</td>
                  <td>{g.minPlayers}–{g.maxPlayers}</td>
                  <td>{g.enabled ? <span className="badge badge-ok">Đang bật</span> : <span className="badge">Đang ẩn</span>}</td>
                  <td><button className="btn btn-small" onClick={() => toggle(g)}>{g.enabled ? 'Ẩn' : 'Bật'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Users({ meId }: { meId: string }) {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const { items, err, more, reload } = usePaged('/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
  const [banning, setBanning] = useState<Row | null>(null);
  const [reset, setReset] = useState<Row | null>(null);

  async function removeAvatar(u: Row) {
    if (!confirm(`Xóa ảnh đại diện của ${u.displayName || u.username}?`)) return;
    try {
      await api(`/admin/users/${u.id}/avatar`, { method: 'DELETE' });
      toast('Đã xóa ảnh đại diện', 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không xóa được ảnh'));
    }
  }

  async function issueReset(u: Row) {
    if (!confirm(`Cấp lại mật khẩu cho ${u.displayName || u.username}? Link cũ (nếu có) sẽ hết hiệu lực.`)) return;
    try {
      setReset({ user: u, ...(await api<Row>(`/admin/users/${u.id}/password-reset`, { method: 'POST' })) });
    } catch (e) {
      toast(errMsg(e, 'Không tạo được link đặt lại mật khẩu'));
    }
  }

  async function unban(u: Row) {
    try {
      await api(`/admin/users/${u.id}/unban`, { method: 'POST' });
      toast(`Đã mở khóa ${u.displayName || u.username}`, 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không mở khóa được'));
    }
  }

  return (
    <>
      <form className="row" onSubmit={(e) => (e.preventDefault(), setQ(input.trim()))} style={{ marginBottom: 12 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={30} placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị" aria-label="Tìm người dùng" />
        <button className="btn">Tìm</button>
      </form>
      <Status items={items} err={err} empty="Không có người dùng nào." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Tên</th><th>Tên đăng nhập</th><th>Loại</th><th>Ngày tạo</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="row" style={{ flexWrap: 'nowrap' }}>
                      <Avatar name={u.displayName || u.username} avatarKey={u.avatarKey} size={28} />
                      {u.displayName || '—'}{u.role === 'ADMIN' && <span className="badge badge-info">Quản trị</span>}
                    </span>
                  </td>
                  <td className="mono small">{u.username}{u.email && <div className="muted">{u.email}</div>}</td>
                  <td>{u.accountType === 'GUEST' ? 'Khách' : 'Tài khoản'}</td>
                  <td className="small">{fmtTime(u.createdAt)}</td>
                  <td>{u.banned ? <span className="badge badge-bad">Bị khóa</span> : <span className="badge badge-ok">Bình thường</span>}</td>
                  <td className="row" style={{ flexWrap: 'nowrap' }}>
                    {u.accountType === 'REGISTERED' && <button className="btn btn-small btn-ghost" onClick={() => issueReset(u)}>Cấp lại MK</button>}
                    {u.avatarKey && <button className="btn btn-small btn-ghost" onClick={() => removeAvatar(u)}>Xóa ảnh</button>}
                    {u.banned ? (
                      <button className="btn btn-small" onClick={() => unban(u)}>Mở khóa</button>
                    ) : u.id !== meId && (
                      <button className="btn btn-small btn-ghost" onClick={() => setBanning(u)}>Khóa</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <button className="btn" onClick={more}>Xem thêm</button>}
      {reset && <ResetModal data={reset} onClose={() => setReset(null)} />}
      {banning && <BanModal user={banning} onClose={() => setBanning(null)} onDone={() => (setBanning(null), void reload())} />}
    </>
  );
}

function BanModal({ user, onClose, onDone }: { user: Row; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/users/${user.id}/ban`, { method: 'POST', body: { reason: reason.trim(), ...(days ? { days: Number(days) } : {}) } });
      toast(`Đã khóa ${user.displayName || user.username}`, 'info');
      onDone();
    } catch (err) {
      toast(errMsg(err, 'Không khóa được'));
      setBusy(false);
    }
  }
  return (
    <Modal title={`Khóa ${user.displayName || user.username}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Lý do<input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} autoFocus /></label>
        <label>Số ngày (để trống = khóa vĩnh viễn)<input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} /></label>
        <p className="muted small">Người dùng sẽ bị đăng xuất khỏi mọi thiết bị.</p>
        <button className="btn btn-primary" disabled={busy || !reason.trim()}>Khóa tài khoản</button>
      </form>
    </Modal>
  );
}

function ResetModal({ data, onClose }: { data: Row; onClose: () => void }) {
  const name = data.user.displayName || data.user.username;
  async function copy() {
    try {
      await navigator.clipboard.writeText(data.link);
      toast('Đã sao chép link', 'info');
    } catch {
      toast('Không sao chép được, hãy chọn và sao chép tay');
    }
  }
  return (
    <Modal title={`Cấp lại mật khẩu: ${name}`} onClose={onClose}>
      <div className="form">
        {data.emailed ? (
          <p>Đã gửi thư đặt lại mật khẩu tới <strong>{data.email}</strong>.</p>
        ) : (
          <p className="muted">{data.email ? `Không gửi được thư tới ${data.email} (chưa cấu hình gửi mail hoặc gửi lỗi).` : 'Tài khoản này chưa có email.'} Hãy gửi link dưới cho người chơi qua Zalo/Messenger.</p>
        )}
        <label>Link đặt lại mật khẩu (dùng một lần, hết hạn {fmtTime(data.expiresAt)})
          <input readOnly value={data.link} onFocus={(e) => e.target.select()} className="mono small" />
        </label>
        <button className="btn btn-primary" onClick={copy}>Sao chép link</button>
      </div>
    </Modal>
  );
}

const ROOM_STATUS: Record<string, string> = { WAITING: 'Đang chờ', PLAYING: 'Đang chơi' };

function Rooms() {
  const { items, err, reload } = useList('/admin/rooms');
  return (
    <>
      <div className="row space-between" style={{ marginBottom: 12 }}>
        <span className="muted small">Tối đa 100 phòng mới nhất đang chờ hoặc đang chơi.</span>
        <button className="btn btn-small" onClick={reload}>Tải lại</button>
      </div>
      <Status items={items} err={err} empty="Không có phòng nào đang mở." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Mã phòng</th><th>Trò chơi</th><th>Chủ phòng</th><th>Người chơi</th><th>Trạng thái</th><th>Tạo lúc</th></tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.roomId}>
                  <td className="mono">{r.roomCode}{r.visibility === 'PRIVATE' && <span className="badge">Riêng tư</span>}</td>
                  <td>{gameName(r.gameCode)}</td>
                  <td>{r.hostName || '—'}</td>
                  <td>{r.playerCount}/{r.maxPlayers}</td>
                  <td><span className={'badge' + (r.status === 'PLAYING' ? ' badge-ok' : '')}>{ROOM_STATUS[r.status] ?? r.status}</span></td>
                  <td className="small">{fmtTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Matches() {
  const { items, err, more } = usePaged('/admin/matches');
  return (
    <>
      <Status items={items} err={err} empty="Chưa có trận nào." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Trò chơi</th><th>Số người</th><th>Người thắng</th><th>Bắt đầu</th><th>Kết thúc</th></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.matchId}>
                  <td>{gameName(m.gameCode)}</td>
                  <td>{m.playerCount}</td>
                  <td>{m.winnerName || '—'}</td>
                  <td className="small">{fmtTime(m.startedAt)}</td>
                  <td className="small">{m.finishedAt ? fmtTime(m.finishedAt) : <span className="badge">Chưa xong</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <button className="btn" onClick={more}>Xem thêm</button>}
    </>
  );
}

const REPORT_STATUS = [['OPEN', 'Chờ xử lý'], ['RESOLVED', 'Đã xử lý'], ['DISMISSED', 'Bỏ qua']] as const;
const CATEGORY: Record<string, string> = { CHEAT: 'Gian lận', ABUSE: 'Lăng mạ', SPAM: 'Spam', OTHER: 'Khác' };

function Reports() {
  const [status, setStatus] = useState<string>('OPEN');
  const { items, err, reload } = useList('/admin/reports?status=' + status);
  async function set(id: string, s: string) {
    try {
      await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status: s } });
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không cập nhật được báo cáo'));
    }
  }
  return (
    <>
      <div className="segmented" style={{ marginBottom: 12, maxWidth: 420 }}>
        {REPORT_STATUS.map(([k, label]) => (
          <button key={k} className={status === k ? 'active' : ''} aria-pressed={status === k} onClick={() => setStatus(k)}>{label}</button>
        ))}
      </div>
      <Status items={items} err={err} empty="Không có báo cáo nào." />
      {!!items?.length && (
        <ul className="list">
          {items.map((r) => (
            <li key={r.id} className="list-item">
              <div>
                <strong>{CATEGORY[r.category] ?? r.category}</strong>
                <span className="muted small"> · {fmtTime(r.createdAt)}</span>
                {r.description && <div>{r.description}</div>}
                <div className="muted small mono">
                  {r.targetUserId && <>Người bị báo cáo: {r.targetUserId} </>}
                  {r.roomId && <>· Phòng: {r.roomId}</>}
                </div>
              </div>
              <div className="row" style={{ flex: 'none' }}>
                {REPORT_STATUS.filter(([k]) => k !== r.status).map(([k, label]) => (
                  <button key={k} className="btn btn-small" onClick={() => set(r.id, k)}>{label}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

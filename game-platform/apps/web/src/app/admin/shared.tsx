'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Avatar } from '@/components/Avatar';
import { Modal } from '@/components/Modal';
import { toast } from '@/components/Toast';
import { api, ApiError, fmtTime, gameName, type Page } from '@/lib/api';

export type Row = Record<string, any>;

export const ADMIN_NAV = [
  { segment: '', label: 'Tổng quan', icon: '📊' },
  { segment: 'games', label: 'Trò chơi', icon: '🎲' },
  { segment: 'users', label: 'Người dùng', icon: '👥' },
  { segment: 'rooms', label: 'Phòng', icon: '🚪' },
  { segment: 'matches', label: 'Trận đấu', icon: '🏆' },
  { segment: 'reports', label: 'Báo cáo', icon: '🚩' },
] as const;

export type AdminSegment = (typeof ADMIN_NAV)[number]['segment'];

export const adminHref = (segment: AdminSegment) => (segment ? `/admin/${segment}/` : '/admin/');

export const labelForSegment = (segment: AdminSegment) => ADMIN_NAV.find((t) => t.segment === segment)?.label ?? 'Quản trị';

export const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export function useList(path: string) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const reload = useCallback(async () => {
    setItems(null);
    setErr('');
    try {
      setItems((await api<{ items: Row[] }>(path, { noAuthRedirect: true })).items);
    } catch (e) {
      setItems([]);
      setErr(errMsg(e, 'Không tải được dữ liệu'));
    }
  }, [path]);
  useEffect(() => void reload(), [reload]);
  return { items, err, reload };
}

export function usePaged(path: string) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(
    async (after: string | null) => {
      if (!after) {
        setItems(null);
        setErr('');
      }
      try {
        const sep = path.includes('?') ? '&' : '?';
        const q = after ? `${sep}cursor=${encodeURIComponent(after)}` : '';
        const d = await api<Page<Row>>(path + q, { noAuthRedirect: true });
        setItems((l) => [...(after ? (l ?? []) : []), ...d.items]);
        setCursor(d.nextCursor);
        setErr('');
      } catch (e) {
        if (!after) setItems([]);
        setErr(errMsg(e, 'Không tải được dữ liệu'));
      }
    },
    [path],
  );
  useEffect(() => void load(null), [load]);
  return { items, err, more: cursor ? () => load(cursor) : null, reload: () => load(null) };
}

export function Status({ items, err, empty }: { items: Row[] | null; err: string; empty: string }) {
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

export function Overview() {
  const [m, setM] = useState<Record<string, number> | null>(null);
  const [an, setAn] = useState<Record<string, any> | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([
      api<Record<string, number>>('/admin/metrics/summary', { noAuthRedirect: true }),
      api<Record<string, any>>('/admin/analytics', { noAuthRedirect: true }).catch(() => null),
    ]).then(([summary, analytics]) => {
      setM(summary);
      setAn(analytics);
    }, (e) => setErr(errMsg(e, 'Không tải được số liệu')));
  }, []);
  if (err) return <p className="error">{err}</p>;
  if (!m) return <p className="muted">Đang tải…</p>;
  return (
    <>
      <div className="grid">
        {METRICS.map(([k, label]) => (
          <div key={k} className="card">
            <div className="muted small">{label}</div>
            <strong style={{ fontSize: '1.8rem' }}>{m[k] ?? 0}</strong>
          </div>
        ))}
      </div>
      {an && (
        <>
          <h2 style={{ marginTop: 22 }}>Phân tích tăng trưởng &amp; giữ chân (Analytics)</h2>
          <div className="grid">
            <div className="card"><div className="muted small">DAU / WAU / MAU</div><strong style={{ fontSize: '1.35rem' }}>{an.dau} / {an.wau} / {an.mau}</strong></div>
            <div className="card"><div className="muted small">Người chơi trực tuyến</div><strong style={{ fontSize: '1.35rem' }}>{an.concurrentPlayers}</strong></div>
            <div className="card"><div className="muted small">Người dùng mới (7 ngày)</div><strong style={{ fontSize: '1.35rem' }}>{an.newUsers7d}</strong></div>
            <div className="card"><div className="muted small">Retention D1 / D7</div><strong style={{ fontSize: '1.35rem' }}>{an.retentionD1}% / {an.retentionD7}%</strong></div>
            <div className="card"><div className="muted small">Hoàn thành trận</div><strong style={{ fontSize: '1.35rem' }}>{an.matchCompletionRate}%</strong></div>
            <div className="card"><div className="muted small">Tỷ lệ nhận lời mời</div><strong style={{ fontSize: '1.35rem' }}>{an.invitationConversionRate}% ({an.invitesAccepted}/{an.invitesSent})</strong></div>
            <div className="card"><div className="muted small">Cặp bạn bè</div><strong style={{ fontSize: '1.35rem' }}>{an.friendships}</strong></div>
            <div className="card"><div className="muted small">Xu phát hành / chi</div><strong style={{ fontSize: '1.35rem' }}>{Number(an.coinsEarned).toLocaleString('vi-VN')} / {Number(an.coinsSpent).toLocaleString('vi-VN')}</strong></div>
          </div>
          {Array.isArray(an.matchesPerGame) && an.matchesPerGame.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <h3>Số trận theo trò chơi</h3>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Game</th><th>Tổng trận</th><th>Hoàn thành</th></tr></thead>
                  <tbody>
                    {an.matchesPerGame.map((g: any) => (
                      <tr key={g.gameCode}>
                        <td><strong>{gameName(g.gameCode)}</strong></td>
                        <td>{g.totalMatches}</td>
                        <td>{g.finishedMatches}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

export function Games() {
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
            <thead>
              <tr>
                <th>Trò chơi</th>
                <th>Mã</th>
                <th>Người chơi</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((g) => (
                <tr key={g.code}>
                  <td>{g.name}</td>
                  <td className="mono small">{g.code}</td>
                  <td>
                    {g.minPlayers}–{g.maxPlayers}
                  </td>
                  <td>{g.enabled ? <span className="badge badge-ok">Đang bật</span> : <span className="badge">Đang ẩn</span>}</td>
                  <td>
                    <button className="btn btn-small" onClick={() => toggle(g)}>
                      {g.enabled ? 'Ẩn' : 'Bật'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function Users({ meId }: { meId: string }) {
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const { items, err, more, reload } = usePaged('/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
  const [banning, setBanning] = useState<Row | null>(null);
  const [reset, setReset] = useState<Row | null>(null);
  const [purging, setPurging] = useState(false);

  async function purgeGuests(expiredOnly: boolean) {
    const label = expiredOnly ? 'tài khoản khách đã hết hạn' : 'mọi tài khoản khách';
    if (!confirm(`Xóa (ẩn) ${label}? Người chơi đang đăng nhập sẽ bị đăng xuất.`)) return;
    setPurging(true);
    try {
      const { count } = await api<{ count: number }>('/admin/purge-guests', { body: { expiredOnly } });
      toast(`Đã xóa ${count} tài khoản khách`, 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không dọn được tài khoản khách'));
    } finally {
      setPurging(false);
    }
  }

  async function deleteUser(u: Row) {
    if (!confirm(`Xóa tài khoản ${u.displayName || u.username}? Hành động này ẩn tài khoản khỏi hệ thống.`)) return;
    try {
      await api(`/admin/users/${u.id}`, { method: 'DELETE' });
      toast('Đã xóa tài khoản', 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không xóa được tài khoản'));
    }
  }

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
      <div className="row" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-small" disabled={purging} onClick={() => purgeGuests(true)}>
          Dọn khách hết hạn
        </button>
        <button type="button" className="btn btn-small btn-ghost" disabled={purging} onClick={() => purgeGuests(false)}>
          Xóa mọi tài khoản khách
        </button>
        <span className="muted small">Tài khoản bị xóa là ẩn (soft-delete), không tạo khách mới khi đã tắt ở máy chủ.</span>
      </div>
      <form className="row" onSubmit={(e) => (e.preventDefault(), setQ(input.trim()))} style={{ marginBottom: 12 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={30} placeholder="Tìm theo tên đăng nhập hoặc tên hiển thị" aria-label="Tìm người dùng" />
        <button className="btn">Tìm</button>
      </form>
      <Status items={items} err={err} empty="Không có người dùng nào." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Tên đăng nhập</th>
                <th>Loại</th>
                <th>Ngày tạo</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="row" style={{ flexWrap: 'nowrap' }}>
                      <Avatar name={u.displayName || u.username} avatarKey={u.avatarKey} size={28} />
                      {u.displayName || '—'}
                      {u.role === 'ADMIN' && <span className="badge badge-info">Quản trị</span>}
                    </span>
                  </td>
                  <td className="mono small">
                    {u.username}
                    {u.email && <div className="muted">{u.email}</div>}
                  </td>
                  <td>{u.accountType === 'GUEST' ? 'Khách' : 'Tài khoản'}</td>
                  <td className="small">{fmtTime(u.createdAt)}</td>
                  <td>{u.banned ? <span className="badge badge-bad">Bị khóa</span> : <span className="badge badge-ok">Bình thường</span>}</td>
                  <td className="row" style={{ flexWrap: 'nowrap' }}>
                    {u.accountType === 'REGISTERED' && (
                      <button className="btn btn-small btn-ghost" onClick={() => issueReset(u)}>
                        Cấp lại MK
                      </button>
                    )}
                    {u.avatarKey && (
                      <button className="btn btn-small btn-ghost" onClick={() => removeAvatar(u)}>
                        Xóa ảnh
                      </button>
                    )}
                    {u.banned ? (
                      <button className="btn btn-small" onClick={() => unban(u)}>
                        Mở khóa
                      </button>
                    ) : (
                      u.id !== meId && (
                        <button className="btn btn-small btn-ghost" onClick={() => setBanning(u)}>
                          Khóa
                        </button>
                      )
                    )}
                    {u.id !== meId && u.role !== 'ADMIN' && (
                      <button className="btn btn-small btn-ghost" onClick={() => deleteUser(u)}>
                        Xóa
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && (
        <button className="btn" onClick={more}>
          Xem thêm
        </button>
      )}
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
        <label>
          Lý do
          <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} autoFocus />
        </label>
        <label>
          Số ngày (để trống = khóa vĩnh viễn)
          <input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
        <p className="muted small">Người dùng sẽ bị đăng xuất khỏi mọi thiết bị.</p>
        <button className="btn btn-primary" disabled={busy || !reason.trim()}>
          Khóa tài khoản
        </button>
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
          <p>
            Đã gửi thư đặt lại mật khẩu tới <strong>{data.email}</strong>.
          </p>
        ) : (
          <p className="muted">
            {data.email ? `Không gửi được thư tới ${data.email} (chưa cấu hình gửi mail hoặc gửi lỗi).` : 'Tài khoản này chưa có email.'} Hãy gửi link dưới cho người chơi qua Zalo/Messenger.
          </p>
        )}
        <label>
          Link đặt lại mật khẩu (dùng một lần, hết hạn {fmtTime(data.expiresAt)})
          <input readOnly value={data.link} onFocus={(e) => e.target.select()} className="mono small" />
        </label>
        <button className="btn btn-primary" onClick={copy}>
          Sao chép link
        </button>
      </div>
    </Modal>
  );
}

const ROOM_STATUS: Record<string, string> = { WAITING: 'Đang chờ', PLAYING: 'Đang chơi' };

export function Rooms() {
  const { items, err, reload } = useList('/admin/rooms');
  async function close(r: Row) {
    if (!confirm(`Đóng phòng ${r.roomCode}? Người trong phòng sẽ bị đưa ra ngoài.`)) return;
    try {
      await api(`/admin/rooms/${r.roomId}/close`, { method: 'POST' });
      toast(`Đã đóng phòng ${r.roomCode}`, 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không đóng được phòng'));
    }
  }
  async function stop(r: Row) {
    if (!confirm(`Dừng ván đang chơi ở phòng ${r.roomCode}? Ván bị huỷ, không tính kết quả; người chơi quay về phòng chờ.`)) return;
    try {
      await api(`/admin/rooms/${r.roomId}/stop`, { method: 'POST' });
      toast(`Đã dừng ván ở phòng ${r.roomCode}`, 'info');
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không dừng được ván'));
    }
  }
  return (
    <>
      <div className="row space-between" style={{ marginBottom: 12 }}>
        <span className="muted small">Tối đa 100 phòng mới nhất đang chờ hoặc đang chơi.</span>
        <button className="btn btn-small" onClick={reload}>
          Tải lại
        </button>
      </div>
      <Status items={items} err={err} empty="Không có phòng nào đang mở." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mã phòng</th>
                <th>Trò chơi</th>
                <th>Chủ phòng</th>
                <th>Người chơi</th>
                <th>Trạng thái</th>
                <th>Tạo lúc</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.roomId}>
                  <td className="mono">
                    {r.roomCode}
                    {r.visibility === 'PRIVATE' && <span className="badge">Riêng tư</span>}
                  </td>
                  <td>{gameName(r.gameCode)}</td>
                  <td>{r.hostName || '—'}</td>
                  <td>
                    {r.playerCount}/{r.maxPlayers}
                  </td>
                  <td>
                    <span className={'badge' + (r.status === 'PLAYING' ? ' badge-ok' : '')}>{ROOM_STATUS[r.status] ?? r.status}</span>
                  </td>
                  <td className="small">{fmtTime(r.createdAt)}</td>
                  <td>
                    {r.status === 'PLAYING' ? (
                      <button className="btn btn-small btn-danger" onClick={() => stop(r)} aria-label={`Dừng ván ở phòng ${r.roomCode}`}>
                        Dừng ván
                      </button>
                    ) : (
                      <button className="btn btn-small btn-danger" onClick={() => close(r)} aria-label={`Đóng phòng ${r.roomCode}`}>
                        Đóng bàn
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function Matches() {
  const { items, err, more } = usePaged('/admin/matches');
  return (
    <>
      <Status items={items} err={err} empty="Chưa có trận nào." />
      {!!items?.length && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Trò chơi</th>
                <th>Số người</th>
                <th>Người thắng</th>
                <th>Bắt đầu</th>
                <th>Kết thúc</th>
              </tr>
            </thead>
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
      {more && (
        <button className="btn" onClick={more}>
          Xem thêm
        </button>
      )}
    </>
  );
}

const REPORT_STATUS = [
  ['OPEN', 'Chờ xử lý'],
  ['RESOLVED', 'Đã xử lý'],
  ['DISMISSED', 'Bỏ qua'],
] as const;
const CATEGORY: Record<string, string> = { CHEAT: 'Gian lận', ABUSE: 'Lăng mạ', SPAM: 'Spam', OTHER: 'Khác' };

export function Reports() {
  const [status, setStatus] = useState<string>('OPEN');
  const { items, err, reload } = useList('/admin/reports?status=' + status);

  async function patchReport(id: string, next: string) {
    try {
      await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status: next } });
      await reload();
    } catch (e) {
      toast(errMsg(e, 'Không cập nhật được báo cáo'));
    }
  }

  return (
    <>
      <div className="segmented" style={{ marginBottom: 12, maxWidth: 420 }}>
        {REPORT_STATUS.map(([k, label]) => (
          <button key={k} className={status === k ? 'active' : ''} aria-pressed={status === k} onClick={() => setStatus(k)}>
            {label}
          </button>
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
                  <button key={k} className="btn btn-small" onClick={() => patchReport(r.id, k)}>
                    {label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
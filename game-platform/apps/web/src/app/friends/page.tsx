'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { Modal } from '@/components/Modal';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fetchGamesCached, gameName, type GameInfo, type PresenceInfo } from '@/lib/api';
import { useMe } from '@/lib/useMe';

interface Person {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  relationship?: 'NONE' | 'REQUEST_SENT' | 'REQUEST_RECEIVED' | 'FRIEND' | 'BLOCKED';
  reason?: string;
}
interface Data {
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
}

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function FriendsPage() {
  const me = useMe();
  const [tab, setTab] = useState<'friends' | 'suggestions' | 'blocked'>('friends');
  const [data, setData] = useState<Data | null>(null);
  const [presence, setPresence] = useState<Record<string, PresenceInfo>>({});
  const [suggestions, setSuggestions] = useState<Person[]>([]);
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [games, setGames] = useState<GameInfo[]>([]);
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [searchHit, setSearchHit] = useState<Person[] | null>(null);
  const [challengeTarget, setChallengeTarget] = useState<Person | null>(null);
  const [challengeGame, setChallengeGame] = useState('tienlen');
  const [challengeMsg, setChallengeMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  const loadAll = useCallback(async () => {
    if (!member) return;
    try {
      const [f, pr, sug, blk, g] = await Promise.all([
        api<Data>('/me/friends'),
        api<{ items: Record<string, PresenceInfo> }>('/me/presence/friends').catch(() => ({ items: {} })),
        api<{ items: Person[] }>('/me/friends/suggestions').catch(() => ({ items: [] })),
        api<{ items: Person[] }>('/me/blocks').catch(() => ({ items: [] })),
        fetchGamesCached(),
      ]);
      setData(f);
      setPresence(pr.items ?? {});
      setSuggestions(sug.items ?? []);
      setBlocked(blk.items ?? []);
      setGames(g);
    } catch (e) {
      setErr(errMsg(e, 'Không tải được danh sách bạn bè'));
    }
  }, [member]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, me?.id]);

  useEffect(() => {
    if (!member || searchQ.trim().length < 2) {
      setSearchHit(null);
      return;
    }
    const t = setTimeout(() => {
      void api<{ items: Person[] }>('/users/search?q=' + encodeURIComponent(searchQ.trim()))
        .then((d) => setSearchHit(d.items ?? []))
        .catch(() => setSearchHit([]));
    }, 260);
    return () => clearTimeout(t);
  }, [searchQ, member]);

  async function change(path: string, opts: Parameters<typeof api>[1], done?: () => void) {
    setBusy(true);
    try {
      await api(path, opts);
      await loadAll();
      done?.();
    } catch (e) {
      toast(errMsg(e, 'Không thực hiện được'));
    } finally {
      setBusy(false);
    }
  }

  function send(e: FormEvent) {
    e.preventDefault();
    void change('/me/friends', { body: { username: name.trim() } }, () => {
      setName('');
      toast('Đã gửi lời mời kết bạn', 'info');
    });
  }

  async function sendChallenge(e: FormEvent) {
    e.preventDefault();
    if (!challengeTarget) return;
    setBusy(true);
    try {
      await api('/challenges', {
        method: 'POST',
        body: { opponentId: challengeTarget.userId, gameCode: challengeGame, message: challengeMsg.trim() || undefined },
      });
      toast(`Đã gửi lời thách đấu tới ${challengeTarget.displayName}!`, 'info');
      setChallengeTarget(null);
      setChallengeMsg('');
    } catch (e) {
      toast(errMsg(e, 'Không gửi được lời thách đấu'));
    } finally {
      setBusy(false);
    }
  }

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/friends/">đăng nhập</Link> để xem bạn bè.</p></Shell>;
  if (!member) return <Shell><h1>Bạn bè</h1><p className="muted">Bấm &quot;Nâng cấp&quot; ở thanh trên để kết bạn và thách đấu.</p></Shell>;

  const remove = (p: Person, label: string) => (
    <button
      className="btn btn-small btn-ghost"
      disabled={busy}
      aria-label={`${label} ${p.displayName}`}
      onClick={() => void change(`/me/friends/${p.userId}`, { method: 'DELETE' })}
    >
      {label}
    </button>
  );

  const list = (title: string, people: Person[], actions: (p: Person) => ReactNode, empty?: string) =>
    (people.length > 0 || empty) && (
      <section style={{ marginBottom: 20 }}>
        <h2>{title}{people.length > 0 && <span className="badge">{people.length}</span>}</h2>
        {people.length === 0 ? (
          <p className="muted">{empty}</p>
        ) : (
          <ul className="list">
            {people.map((p) => {
              const pr = presence[p.userId];
              const isOnline = pr && pr.status !== 'OFFLINE';
              const dotCls = pr?.status === 'IN_GAME' ? 'dot game' : pr?.status === 'AWAY' ? 'dot away' : isOnline ? 'dot on' : 'dot';
              const sub =
                pr?.status === 'IN_GAME'
                  ? `Đang chơi ${pr.gameCode ? gameName(pr.gameCode, games) : 'game'}`
                  : pr?.status === 'IN_ROOM'
                    ? `Đang chờ ở phòng ${pr.gameCode ? gameName(pr.gameCode, games) : ''}`
                    : pr?.status === 'ONLINE'
                      ? 'Đang trực tuyến'
                      : pr?.status === 'AWAY'
                        ? 'Tạm vắng'
                        : `@${p.username}`;
              return (
                <li key={p.userId} className="list-item" style={{ flexWrap: 'wrap' }}>
                  <Avatar name={p.displayName} avatarKey={p.avatarKey} size={38} />
                  <div style={{ minWidth: 140 }}>
                    <Link href={'/profile/?u=' + encodeURIComponent(p.username)} style={{ color: 'var(--cn-text-primary)', fontWeight: 700 }}>
                      {p.displayName}
                    </Link>
                    <div className="muted small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={dotCls} aria-hidden="true" />
                      <span>{sub}</span>
                    </div>
                  </div>
                  <div className="row">{actions(p)}</div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );

  return (
    <Shell>
      <h1>Bạn bè &amp; Cộng đồng</h1>
      <p className="page-lead">Tìm kiếm người chơi, xem trạng thái online, vào phòng cùng nhau và gửi lời thách đấu.</p>
      {err && <p className="error">{err}</p>}

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'friends'} className={'tab' + (tab === 'friends' ? ' active' : '')} onClick={() => setTab('friends')}>
          Bạn bè ({data?.friends.length ?? 0})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'suggestions'} className={'tab' + (tab === 'suggestions' ? ' active' : '')} onClick={() => setTab('suggestions')}>
          Gợi ý ({suggestions.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'blocked'} className={'tab' + (tab === 'blocked' ? ' active' : '')} onClick={() => setTab('blocked')}>
          Đã chặn ({blocked.length})
        </button>
      </div>

      {tab === 'friends' && (
        <div style={{ maxWidth: 680 }}>
          <div className="card">
            <label className="field" style={{ marginBottom: 12 }}>
              <span className="field-label">Tìm người chơi theo tên hoặc @username</span>
              <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Nhập ít nhất 2 ký tự…" maxLength={32} />
            </label>
            {searchHit && searchHit.length > 0 && (
              <ul className="list" style={{ marginBottom: 12 }}>
                {searchHit.map((p) => (
                  <li key={p.userId} className="list-item">
                    <Avatar name={p.displayName} avatarKey={p.avatarKey} size={36} />
                    <div>
                      <Link href={'/profile/?u=' + encodeURIComponent(p.username)} style={{ color: 'var(--cn-text-primary)', fontWeight: 700 }}>{p.displayName}</Link>
                      <div className="muted small">@{p.username}</div>
                    </div>
                    {p.relationship === 'FRIEND' ? (
                      <span className="badge badge-ok">Bạn bè</span>
                    ) : p.relationship === 'REQUEST_SENT' ? (
                      <span className="badge">Đã gửi</span>
                    ) : p.relationship === 'REQUEST_RECEIVED' ? (
                      <button className="btn btn-small btn-primary" type="button" disabled={busy} onClick={() => void change(`/me/friends/${p.userId}/accept`, { method: 'POST' })}>
                        Chấp nhận
                      </button>
                    ) : (
                      <button className="btn btn-small btn-primary" type="button" disabled={busy} onClick={() => void change('/me/friends', { body: { username: p.username } }, () => toast('Đã gửi lời mời', 'info'))}>
                        + Kết bạn
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {searchHit && searchHit.length === 0 && searchQ.trim().length >= 2 && <p className="muted small">Không tìm thấy ai phù hợp.</p>}
            <form className="row" onSubmit={send}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Hoặc nhập chính xác @username để kết bạn" required maxLength={64} />
              <button className="btn btn-primary" disabled={busy}>Gửi lời mời</button>
            </form>
          </div>

          {!data ? !err && <p className="muted">Đang tải…</p> : (
            <>
              {list('Lời mời kết bạn đến', data.incoming, (p) => (
                <>
                  <button className="btn btn-small btn-primary" disabled={busy} onClick={() => void change(`/me/friends/${p.userId}/accept`, { method: 'POST' }, () => toast(`Đã kết bạn với ${p.displayName}`, 'info'))}>
                    Chấp nhận
                  </button>
                  {remove(p, 'Từ chối')}
                </>
              ))}
              {list('Danh sách bạn bè', data.friends, (p) => {
                const pr = presence[p.userId];
                return (
                  <>
                    {pr?.joinable && pr.roomId && (
                      <Link href={'/room/?id=' + encodeURIComponent(pr.roomId)} className="btn btn-small btn-primary">
                        Vào phòng
                      </Link>
                    )}
                    <button type="button" className="btn btn-small btn-gold" onClick={() => setChallengeTarget(p)}>
                      ⚔️ Thách đấu
                    </button>
                    {remove(p, 'Xóa')}
                    <button
                      className="btn btn-small btn-ghost"
                      type="button"
                      disabled={busy}
                      onClick={() => void change('/me/blocks', { method: 'POST', body: { userId: p.userId } }, () => toast(`Đã chặn ${p.displayName}`, 'info'))}
                    >
                      Chặn
                    </button>
                  </>
                );
              }, 'Chưa có bạn nào. Hãy tìm kiếm hoặc xem tab Gợi ý!')}
              {list('Lời mời đã gửi', data.outgoing, (p) => remove(p, 'Hủy'))}
            </>
          )}
        </div>
      )}

      {tab === 'suggestions' && (
        <div style={{ maxWidth: 680 }}>
          {suggestions.length === 0 ? (
            <div className="empty-hub">
              <h2>Chưa có gợi ý mới</h2>
              <p className="muted">Chơi thêm các ván đấu công khai để hệ thống gợi ý những người bạn đã từng chơi cùng.</p>
            </div>
          ) : (
            <ul className="list">
              {suggestions.map((p) => (
                <li key={p.userId} className="list-item">
                  <Avatar name={p.displayName} avatarKey={p.avatarKey} size={38} />
                  <div>
                    <strong>{p.displayName}</strong>
                    <div className="muted small">@{p.username} · {p.reason}</div>
                  </div>
                  <button className="btn btn-small btn-primary" disabled={busy} onClick={() => void change('/me/friends', { body: { username: p.username } }, () => toast('Đã gửi lời mời kết bạn', 'info'))}>
                    + Kết bạn
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'blocked' && (
        <div style={{ maxWidth: 680 }}>
          {blocked.length === 0 ? (
            <div className="empty-hub">
              <h2>Danh sách chặn trống</h2>
              <p className="muted">Người chơi bị chặn sẽ không thể gửi lời mời kết bạn, thách đấu hay vào phòng của bạn.</p>
            </div>
          ) : (
            <ul className="list">
              {blocked.map((p) => (
                <li key={p.userId} className="list-item">
                  <Avatar name={p.displayName} avatarKey={p.avatarKey} size={36} />
                  <div>
                    <strong>{p.displayName}</strong>
                    <div className="muted small">@{p.username}</div>
                  </div>
                  <button
                    className="btn btn-small btn-ghost"
                    disabled={busy}
                    onClick={() => void change(`/me/blocks/${p.userId}`, { method: 'DELETE' }, () => toast(`Đã bỏ chặn ${p.displayName}`, 'info'))}
                  >
                    Bỏ chặn
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {challengeTarget && (
        <Modal title={`Thách đấu ${challengeTarget.displayName}`} onClose={() => setChallengeTarget(null)}>
          <form className="form" onSubmit={sendChallenge}>
            <label>
              Chọn trò chơi
              <select value={challengeGame} onChange={(e) => setChallengeGame(e.target.value)}>
                {games.map((g) => (
                  <option key={g.code} value={g.code}>{g.name}</option>
                ))}
              </select>
            </label>
            <label>
              Lời nhắn (tùy chọn)
              <input value={challengeMsg} onChange={(e) => setChallengeMsg(e.target.value)} maxLength={140} placeholder="VD: Làm một ván phân cao thấp nhé!" />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              ⚔️ Gửi lời thách đấu
            </button>
          </form>
        </Modal>
      )}
    </Shell>
  );
}

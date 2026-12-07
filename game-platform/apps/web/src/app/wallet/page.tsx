'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { toast } from '@/components/Toast';
import { api, ApiError, fmtTime } from '@/lib/api';
import { useMe } from '@/lib/useMe';
import { Rewards } from './Rewards';

interface Wallet {
  balance: number;
  transactions: { id: string; amount: number; type: string; referenceId: string | null; createdAt: number }[];
  checkin: { today: string; claimed: boolean; streak: number; nextReward: number };
}

const TYPE: Record<string, string> = { CHECKIN: 'Điểm danh', MISSION: 'Nhiệm vụ', ACHIEVEMENT: 'Thành tựu' };
const coins = (n: number) => n.toLocaleString('vi-VN');
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function WalletPage() {
  const me = useMe();
  const [w, setW] = useState<Wallet | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  const load = () => {
    setErr('');
    api<Wallet>('/me/wallet').then(setW, (e) => setErr(errMsg(e, 'Không tải được ví')));
  };
  useEffect(() => {
    if (member) load();
  }, [me?.id, member]); // eslint-disable-line react-hooks/exhaustive-deps

  async function checkin() {
    setBusy(true);
    try {
      const d = await api<Wallet & { reward: number }>('/me/checkin', { method: 'POST' });
      setW(d);
      toast(d.reward ? `Nhận ${coins(d.reward)} xu` : 'Hôm nay bạn đã điểm danh rồi', 'info');
    } catch (e) {
      toast(errMsg(e, 'Không điểm danh được'));
    } finally {
      setBusy(false);
    }
  }

  if (me === undefined) return <Shell><p className="muted">Đang tải…</p></Shell>;
  if (!me) return <Shell><p>Bạn cần <Link href="/login/?next=/wallet/">đăng nhập</Link> để xem ví xu.</p></Shell>;
  if (!member) return <Shell><h1>Ví xu</h1><p className="muted">Bấm &quot;Nâng cấp tài khoản&quot; ở đầu trang để dùng ví xu và điểm danh.</p></Shell>;

  return (
    <Shell>
      <h1>Ví xu</h1>
      {err && <p className="error">{err} <button className="btn btn-small" onClick={load}>Thử lại</button></p>}
      {!w ? !err && <p className="muted">Đang tải…</p> : (
        <div className="narrow">
          <section className="card">
            <p className="muted">Số dư</p>
            <p style={{ fontSize: '2rem', fontWeight: 700, margin: '0 0 8px' }}>🪙 {coins(w.balance)} xu</p>
            <p className="muted small">Xu chỉ dùng trong game, không nạp, rút hay quy đổi.</p>
          </section>
          <section className="card">
            <h2>Điểm danh hằng ngày</h2>
            <p>Chuỗi hiện tại: <strong>{w.checkin.streak} ngày</strong></p>
            <button className="btn btn-primary" disabled={busy || w.checkin.claimed} onClick={checkin}>
              {w.checkin.claimed ? 'Đã điểm danh hôm nay' : `Điểm danh nhận ${coins(w.checkin.nextReward)} xu`}
            </button>
            {w.checkin.claimed && <p className="muted small">Ngày mai nhận {coins(w.checkin.nextReward)} xu nếu giữ chuỗi (đổi ngày lúc 0 giờ Việt Nam).</p>}
          </section>
          <Rewards onClaimed={load} />
          <h2>Giao dịch gần đây</h2>
          {w.transactions.length === 0 ? <p className="muted">Chưa có giao dịch nào.</p> : (
            <ul className="list">
              {w.transactions.map((t) => (
                <li key={t.id} className="list-item">
                  <div>
                    <strong>{TYPE[t.type] ?? t.type}</strong>
                    <div className="muted small">{fmtTime(t.createdAt)}</div>
                  </div>
                  <span className={'badge ' + (t.amount > 0 ? 'badge-ok' : 'badge-bad')}>{t.amount > 0 ? '+' : ''}{coins(t.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Shell>
  );
}

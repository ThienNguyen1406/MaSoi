'use client';
import { useEffect, useState } from 'react';
import { toast } from '@/components/Toast';
import { api, ApiError } from '@/lib/api';

interface Item { code: string; title: string; reward: number; goal: number; progress: number; claimed: boolean }
interface Data { missions: Item[]; achievements: Item[] }
const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export function Rewards({ onClaimed }: { onClaimed: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api<Data>('/me/rewards').then(setData, (e) => setErr(errMsg(e, 'Không tải được nhiệm vụ')));
  }, []);

  async function claim(code: string) {
    setBusy(code);
    try {
      const d = await api<Data & { reward: number }>(`/me/rewards/${code}/claim`, { method: 'POST' });
      setData(d);
      if (d.reward) toast(`Nhận ${d.reward} xu`, 'info');
      onClaimed();
    } catch (e) {
      toast(errMsg(e, 'Không nhận được thưởng'));
    } finally {
      setBusy('');
    }
  }

  const list = (title: string, items: Item[]) => (
    <>
      <h2>{title}</h2>
      <ul className="list">
        {items.map((r) => (
          <li key={r.code} className="list-item">
            <div>
              <strong>{r.title}</strong>
              <div className="muted small">{r.progress}/{r.goal} · {r.reward} xu</div>
            </div>
            {r.claimed ? <span className="badge badge-ok">Đã nhận</span> : (
              <button className="btn btn-small" disabled={r.progress < r.goal || busy === r.code} onClick={() => claim(r.code)} aria-label={`Nhận thưởng ${r.title}`}>
                Nhận
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );

  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="muted">Đang tải nhiệm vụ…</p>;
  return <>{list('Nhiệm vụ hôm nay', data.missions)}{list('Thành tựu', data.achievements)}</>;
}

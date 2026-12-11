'use client';
import { useEffect, useState } from 'react';
import { toast } from '@/components/Toast';
import { triggerRealtimeRefresh } from '@/hooks/useRealtime';
import { api, ApiError, type LevelInfo } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';

interface Item {
  code: string;
  icon?: string;
  title: string;
  description?: string;
  reward: number;
  goal: number;
  progress: number;
  claimed: boolean;
}
interface Data {
  level?: LevelInfo;
  missions: Item[];
  weeklyMissions?: Item[];
  achievements: Item[];
}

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
      if (d.reward) {
        toast(`Nhận +${d.reward} xu thưởng!`, 'info');
        trackEvent('reward_claimed', { meta: { code, reward: d.reward } });
        triggerRealtimeRefresh();
      }
      onClaimed();
    } catch (e) {
      toast(errMsg(e, 'Không nhận được thưởng'));
    } finally {
      setBusy('');
    }
  }

  const list = (title: string, items: Item[]) => (
    <section style={{ marginBottom: 22 }}>
      <h2>{title}</h2>
      <ul className="list">
        {items.map((r) => {
          const pct = Math.min(100, Math.round((r.progress / Math.max(1, r.goal)) * 100));
          return (
            <li key={r.code} className="list-item">
              <div>
                <strong>{r.icon ? `${r.icon} ` : ''}{r.title}</strong>
                {r.description && <div className="muted small">{r.description}</div>}
                <div className="muted small" style={{ marginTop: 2 }}>
                  Tiến độ: <strong>{r.progress}/{r.goal}</strong> · 🪙 +{r.reward} xu
                </div>
                <div className="progress-track" style={{ maxWidth: 280 }}>
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
              {r.claimed ? (
                <span className="badge badge-ok">✓ Đã nhận</span>
              ) : (
                <button
                  className={'btn btn-small ' + (r.progress >= r.goal ? 'btn-gold' : 'btn-ghost')}
                  disabled={r.progress < r.goal || busy === r.code}
                  onClick={() => void claim(r.code)}
                  aria-label={`Nhận thưởng ${r.title}`}
                >
                  {busy === r.code ? '…' : 'Nhận xu'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="muted">Đang tải nhiệm vụ…</p>;

  return (
    <>
      {data.level && (
        <section className="card">
          <div className="row space-between">
            <div>
              <span className="eyebrow">Cấp độ người chơi</span>
              <h2 style={{ margin: '2px 0 0' }}>Cấp {data.level.level}</h2>
            </div>
            <span className="badge badge-gold">{data.level.xp.toLocaleString('vi-VN')} XP</span>
          </div>
          <div className="muted small" style={{ marginTop: 6 }}>
            {data.level.currentLevelXp} / {data.level.nextLevelXp} XP để lên cấp {data.level.level + 1}
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${data.level.progressPct}%` }} />
          </div>
        </section>
      )}
      {list('Nhiệm vụ hằng ngày', data.missions)}
      {data.weeklyMissions && data.weeklyMissions.length > 0 && list('Nhiệm vụ hằng tuần', data.weeklyMissions)}
      {list('Thành tựu', data.achievements)}
    </>
  );
}

'use client';
import { useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fmtTime, gameName, type Page } from '@/lib/api';

/** Tolerant: the API may name fields differently; we read the common ones. */
type Match = Record<string, any>;

const RESULT: Record<string, string> = { WIN: 'Thắng', LOSS: 'Thua', LOSE: 'Thua', DRAW: 'Hòa', ABORTED: 'Bị dừng' };

export default function HistoryPage() {
  const [items, setItems] = useState<Match[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [err, setErr] = useState('');

  async function load(after: string | null) {
    try {
      const d = await api<Page<Match>>('/matches/history' + (after ? '?cursor=' + encodeURIComponent(after) : ''));
      setItems((l) => [...(after ? (l ?? []) : []), ...(d.items ?? [])]);
      setCursor(d.nextCursor ?? null);
    } catch (e) {
      setItems((l) => l ?? []);
      setErr(e instanceof ApiError ? e.message : 'Không tải được lịch sử');
    }
  }
  useEffect(() => void load(null), []);

  return (
    <Shell>
      <h1>Lịch sử ván chơi</h1>
      {err && <p className="error">{err}</p>}
      {items === null ? <p className="muted">Đang tải…</p> : items.length === 0 ? <p className="muted">Bạn chưa chơi ván nào.</p> : (
        <ul className="list">
          {items.map((m, i) => {
            const result = m.status === 'ABORTED' ? 'ABORTED' : String(m.result ?? m.outcome ?? '').toUpperCase();
            return (
              <li key={m.matchId ?? m.id ?? i} className="list-item">
                <div>
                  <strong>{gameName(m.gameCode ?? m.game_code ?? '')}</strong>
                  <div className="muted small">{fmtTime(m.finishedAt ?? m.finished_at ?? m.startedAt ?? m.started_at)}</div>
                </div>
                {result && <span className={'badge' + (result === 'WIN' ? ' badge-ok' : result === 'DRAW' || result === 'ABORTED' ? '' : ' badge-bad')}>{RESULT[result] ?? result}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {cursor && <button className="btn" onClick={() => load(cursor)}>Xem thêm</button>}
    </Shell>
  );
}

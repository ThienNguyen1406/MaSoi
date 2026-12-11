'use client';
import { useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fmtTime, gameName, type Page } from '@/lib/api';

/** Tolerant: the API may name fields differently; we read the common ones. */
type Match = Record<string, any>;

const RESULT: Record<string, string> = { WIN: 'Thắng', LOSS: 'Thua', LOSE: 'Thua', DRAW: 'Hòa', ABORTED: 'Bị dừng' };
const SCORE_UNIT: Record<string, string> = {
  texas: 'chip',
  blackjack: 'điểm',
  tienlen: 'điểm phạt',
  domino: 'còn',
  uno: 'điểm',
  'mahjong-cantonese': 'fan',
  'mahjong-sichuan': 'fan',
};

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
            const code = String(m.gameCode ?? m.game_code ?? '');
            const score = m.score;
            const scoreLabel = typeof score === 'number' ? `${score > 0 ? '+' : ''}${score} ${SCORE_UNIT[code] ?? 'điểm'}` : '';
            return (
              <li key={m.matchId ?? m.id ?? i} className="list-item">
                <div>
                  <strong>{gameName(code)}</strong>
                  <div className="muted small">{fmtTime(m.finishedAt ?? m.finished_at ?? m.startedAt ?? m.started_at)}</div>
                </div>
                <div className="history-row-meta">
                  {scoreLabel && <span className="muted small history-score" title="Kết quả ván">{scoreLabel}</span>}
                  {result && <span className={'badge' + (result === 'WIN' ? ' badge-ok' : result === 'DRAW' || result === 'ABORTED' ? '' : ' badge-bad')}>{RESULT[result] ?? result}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {cursor && <button className="btn" onClick={() => load(cursor)}>Xem thêm</button>}
    </Shell>
  );
}

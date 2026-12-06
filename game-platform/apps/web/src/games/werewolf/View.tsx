'use client';
import { useEffect, useState, type ReactNode } from 'react';
import type { PrivateState, PublicState } from '@gp/shared/games/werewolf/index';
import { ROLE_INFO, TEAM_NAME } from '@gp/shared/games/werewolf/roles';
import type { GameViewProps } from '../types';
import { useCountdown } from '@/lib/useCountdown';
import s from './werewolf.module.css';

const PHASE_LABEL = { NIGHT: '🌑 Ban đêm', DAY: '☀️ Ban ngày: thảo luận', VOTING: '🗳️ Bỏ phiếu treo cổ', GAME_OVER: '🏁 Kết thúc' } as const;
const ROLE_ICON: Record<string, string> = {
  WOLF: '🐺',
  VILLAGER: '🧑‍🌾',
  SEER: '🔮',
  GUARD: '🛡️',
  WITCH: '🧪',
  HUNTER: '🏹',
};


export default function View({ room, myUserId, spectator, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<PublicState, PrivateState>) {
  const pub = publicState;
  const me = privateState;
  const [hidden, setHidden] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [heal, setHeal] = useState(false);
  const left = useCountdown(deadline ?? pub?.phaseEndsAt ?? null, clockOffset);
  const step = `${pub?.phase}:${pub?.day}:${me?.witch?.step}`;
  useEffect(() => { setTarget(null); setHeal(false); }, [step]);

  if (!pub) return <div className={s.root}>Đang tải…</div>;

  const name = (id: string) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const text = (line: string) => line.replace(/\{\{([^}]+)\}\}/g, (_, id: string) => name(id));
  const isNight = pub.phase === 'NIGHT';
  const over = pub.phase === 'GAME_OVER';
  const alive = (id: string) => pub.players.find((p) => p.id === id)?.alive ?? false;
  const teammates = new Set(me?.wolves?.teammates ?? []);
  const seerSeen = new Map((me?.seerResults ?? []).map((r) => [r.targetId, r.team]));

  // Which targets the current action allows (null = no targeting now).
  let mode: { verb: string; ok: (id: string) => boolean; send: (id: string) => unknown } | null = null;
  if (me?.canAct && isNight && !me.witch?.step) {
    if (me.role === 'WOLF') mode = { verb: 'Cắn', ok: (id) => alive(id) && id !== myUserId && !teammates.has(id), send: (id) => ({ type: 'wolf_vote', targetId: id }) };
    if (me.role === 'SEER') mode = { verb: 'Soi', ok: (id) => alive(id) && id !== myUserId, send: (id) => ({ type: 'seer_check', targetId: id }) };
    if (me.role === 'GUARD') mode = { verb: 'Bảo vệ', ok: (id) => alive(id) && id !== me.guardLast, send: (id) => ({ type: 'guard', targetId: id }) };
  }
  if (me?.canAct && me.witch?.step && me.witch.kill) mode = { verb: 'Đầu độc', ok: (id) => alive(id) && id !== myUserId, send: () => null };
  if (me?.canAct && pub.phase === 'VOTING') mode = { verb: 'Vote', ok: alive, send: (id) => ({ type: 'vote', targetId: id }) };

  let panel: ReactNode = null;
  if (spectator || !me) panel = <p className={s.muted}>Bạn đang xem ván đấu.</p>;
  else if (over) panel = null;
  else if (!me.alive) panel = <p className={s.muted}>Bạn đã chết. Hãy theo dõi và trò chuyện ở kênh người chết.</p>;
  else if (me.witch?.step && me.canAct) {
    const v = me.witch.victimId;
    panel = (
      <div className={s.panel}>
        <p>{v ? <>Sói đã cắn <b>{name(v)}</b>.</> : 'Đêm nay Sói không cắn ai.'}</p>
        {me.witch.heal && v && (
          <label className={s.check}><input type="checkbox" checked={heal} onChange={(e) => setHeal(e.target.checked)} /> Dùng bình cứu cho {name(v)}</label>
        )}
        {me.witch.kill
          ? <p className={s.muted}>{target ? <>Bình độc: <b>{name(target)}</b> (chạm lại để bỏ)</> : 'Chạm 1 người bên dưới nếu muốn dùng bình độc.'}</p>
          : <p className={s.muted}>Bạn đã dùng bình độc.</p>}
        <button className={s.btn} onClick={() => sendAction({ type: 'witch', heal, ...(target ? { killId: target } : {}) })}>
          {heal || target ? 'Xác nhận' : 'Không dùng bình nào'}
        </button>
      </div>
    );
  } else if (mode) {
    panel = (
      <div className={s.panel}>
        <p>{target ? <>{mode.verb}: <b>{name(target)}</b></> : `Chạm vào 1 người bên dưới để ${mode.verb.toLowerCase()}.`}</p>
        <div className={s.row}>
          <button className={s.btn} disabled={!target} onClick={() => target && sendAction(mode.send(target))}>{mode.verb}</button>
          {pub.phase === 'VOTING' && <button className={s.btnGhost} onClick={() => sendAction({ type: 'vote', targetId: null })}>Bỏ phiếu trắng</button>}
        </div>
      </div>
    );
  } else if (pub.phase === 'DAY' && me.canAct) {
    panel = <div className={s.panel}><button className={s.btnGhost} onClick={() => sendAction({ type: 'skip_discussion' })}>Bỏ qua thảo luận</button></div>;
  } else {
    panel = <p className={s.muted}>{me.acted ? 'Bạn đã hành động. Chờ những người khác…' : isNight ? 'Hãy nhắm mắt… chờ trời sáng.' : 'Chờ những người khác…'}</p>;
  }

  const info = me ? ROLE_INFO[me.role] : null;
  return (
    <div className={`${s.root} ${isNight ? s.night : s.day}`}>
      <header className={s.banner}>
        <div className={s.phaseInfo}>
          <span className={s.phaseTitle}>{PHASE_LABEL[pub.phase]}</span>
          {pub.phase !== 'GAME_OVER' && <span className={s.dayBadge}>{isNight ? 'Đêm' : 'Ngày'} {pub.day}</span>}
        </div>
        {left !== null && !over && <span className={`${s.clock} ${left <= 10 ? s.clockUrgent : ''}`}>⏱ {left}s</span>}
      </header>

      {over && pub.winner && <div className={`${s.result} ${pub.winner === 'WOLF' ? s.wolfWin : s.villageWin}`}>{TEAM_NAME[pub.winner]} chiến thắng!</div>}

      <div className={s.topRow}>
        {me && info && (
          <button className={`${s.card} ${info.team === 'WOLF' ? s.cardWolf : s.cardVillage}`} onClick={() => setHidden(!hidden)} aria-pressed={hidden}>
            {hidden ? (
              <div className={s.cardHidden}>
                <span className={s.roleIcon} aria-hidden>🎭</span>
                <span className={s.muted}>Vai đã ẩn · chạm để xem</span>
              </div>
            ) : (
              <>
                <div className={s.cardHead}>
                  <span className={s.roleIcon} aria-hidden>{ROLE_ICON[me.role] ?? '🎭'}</span>
                  <div className={s.cardTitle}>
                    <strong>{me.roleName}</strong>
                    <span className={`${s.teamBadge} ${info.team === 'WOLF' ? s.teamWolf : s.teamVillage}`}>
                      {TEAM_NAME[me.team]}{!me.alive && ' · Đã chết'}
                    </span>
                  </div>
                  <span className={s.hint}>Chạm để ẩn</span>
                </div>
                <span className={s.desc}>{me.description}</span>
                {me.wolves && <span className={s.meta}>🐺 Đồng đội: <b>{me.wolves.teammates.map(name).join(', ') || 'không có'}</b></span>}
                {me.witch && <span className={s.meta}>🧪 Bình cứu: <b>{me.witch.heal ? 'còn' : 'đã dùng'}</b> · Bình độc: <b>{me.witch.kill ? 'còn' : 'đã dùng'}</b></span>}
                {me.guardLast && <span className={s.meta}>🛡️ Đêm trước đã bảo vệ: <b>{name(me.guardLast)}</b></span>}
              </>
            )}
          </button>
        )}

        <div className={s.actionWrap}>{panel}</div>
      </div>

      {pub.lastDeaths.length > 0 && !isNight && !over && (
        <p className={s.notice}>Đêm qua: {pub.lastDeaths.map(name).join(', ')} đã chết.</p>
      )}
      {pub.voting && <p className={s.muted}>Đã bỏ phiếu: {pub.voting.voted.length}/{pub.players.filter((p) => p.alive).length} · Phiếu trắng: {pub.voting.abstain}</p>}

      <ul className={s.grid}>
        {pub.players.map((p) => {
          const role = p.revealedRole ?? (teammates.has(p.id) ? 'WOLF' : p.id === myUserId ? me?.role : null);
          const can = !!mode?.ok(p.id);
          const wolfVoters = Object.entries(me?.wolves?.votes ?? {}).filter(([, t]) => t === p.id).map(([w]) => name(w));
          return (
            <li key={p.id}>
              <button
                className={`${s.tile} ${p.alive ? s.alive : s.dead} ${can ? s.targetable : ''} ${target === p.id ? s.selected : ''} ${role === 'WOLF' ? s.tileWolf : ''}`}
                disabled={!can}
                onClick={() => setTarget(target === p.id ? null : p.id)}
              >
                <div className={s.tileTop}>
                  <span className={s.pname}>
                    {p.alive ? <span className={s.aliveDot} aria-hidden /> : <span aria-hidden>💀 </span>}
                    {name(p.id)}
                    {p.id === myUserId && <span className={s.meBadge}>bạn</span>}
                  </span>
                </div>
                <span className={s.prole}>{role ? `${ROLE_ICON[role] ?? ''} ${ROLE_INFO[role].name}` : 'Chưa rõ vai'}</span>
                <div className={s.tags}>
                  {seerSeen.has(p.id) && !p.revealedRole && <span className={`${s.tag} ${s.tagSeer}`}>🔮 {TEAM_NAME[seerSeen.get(p.id)!]}</span>}
                  {pub.voting?.tally[p.id] ? <span className={`${s.tag} ${s.tagVote}`}>🗳️ {pub.voting.tally[p.id]} phiếu</span> : null}
                  {wolfVoters.length > 0 && <span className={`${s.tag} ${s.tagWolf}`}>🐺 {wolfVoters.join(', ')}</span>}
                  {pub.skipped.includes(p.id) && <span className={s.tag}>⏭️ Bỏ qua</span>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {pub.lastVote && (
        <details className={s.box}>
          <summary>Kết quả vote ngày {pub.lastVote.day}: {pub.lastVote.eliminatedId ? `${name(pub.lastVote.eliminatedId)} bị treo cổ` : 'không ai bị treo cổ'}</summary>
          <ul>{Object.entries(pub.lastVote.votes).map(([v, t]) => <li key={v}>{name(v)} → {t ? name(t) : 'phiếu trắng'}</li>)}</ul>
        </details>
      )}

      {pub.log.length > 0 && (
        <section className={s.box}>
          <h3>Nhật ký</h3>
          <ol className={s.log}>{pub.log.map((l, i) => <li key={i}>{text(l)}</li>).reverse()}</ol>
        </section>
      )}
    </div>
  );
}

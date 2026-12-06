'use client';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { GameViewProps } from '../types';
import type { BauCuaState, ColorCard, DotsAndBoxesState, GunnyState, IroKarutaPrivateState, IroKarutaPublicState, MazeDirection, MazeState, ParaboxDirection, ParaboxState, RGB } from '@gp/shared/games/gamehub24/index';
import { BAU_CUA_SYMBOLS } from '@gp/shared/games/gamehub24/index';
import styles from './gamehub24.module.css';

type Props<S, P = null> = GameViewProps<S, P>;
const DIRECTIONS: { id: MazeDirection; label: string; name: string }[] = [{ id: 'up', label: '↑', name: 'lên' }, { id: 'left', label: '←', name: 'sang trái' }, { id: 'down', label: '↓', name: 'xuống' }, { id: 'right', label: '→', name: 'sang phải' }];
const PARABOX_DIRECTIONS: { id: ParaboxDirection; label: string; name: string }[] = [{ id: 'up', label: '↑', name: 'lên' }, { id: 'left', label: '←', name: 'sang trái' }, { id: 'down', label: '↓', name: 'xuống' }, { id: 'right', label: '→', name: 'sang phải' }];
// Iro Karuta ink ids (CMYK + white) as shown on the cards.
const INK_VI: Record<string, string> = { C: 'Lam', M: 'Hồng', Y: 'Vàng', K: 'Đen', W: 'Trắng' };

export default function GameHub24View(props: GameViewProps<any, any>) {
  switch (props.room.gameCode) {
    case 'baucua': return <BauCuaBoard {...props} publicState={props.publicState as BauCuaState} />;
    case 'dotsandboxes': return <DotsBoard {...props} publicState={props.publicState as DotsAndBoxesState} />;
    case 'gunnywars': return <GunnyBoard {...props} publicState={props.publicState as GunnyState} />;
    case 'irokaruta': return <IroBoard {...props} publicState={props.publicState as IroKarutaPublicState} privateState={props.privateState as IroKarutaPrivateState | null} />;
    case 'maze': return <MazeBoard {...props} publicState={props.publicState as MazeState} />;
    case 'parabox': return <ParaboxBoard {...props} publicState={props.publicState as ParaboxState} />;
    default: return <section className={styles.panel}>Không nhận diện được trò chơi.</section>;
  }
}

function PlayerName({ id, room, myUserId }: { id: string; room: Props<any>['room']; myUserId: string }) {
  return <>{id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi'}</>;
}

function BauCuaBoard({ room, myUserId, spectator, publicState: s, sendAction }: Props<BauCuaState>) {
  const [symbol, setSymbol] = useState(0);
  const [amount, setAmount] = useState(10);
  if (!s) return null;
  const myBet = s.bets[myUserId]?.[symbol] ?? 0;
  const rollerId = s.players[(s.round - 1) % s.players.length];
  const myTurnToRoll = rollerId === myUserId;
  const rollerName = room.players.find((p) => p.userId === rollerId)?.displayName ?? 'người chơi';
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Lắc ba viên · cược sáu linh vật</p><h2>Bầu cua</h2></div><div className={styles.pill}>Vòng {s.round}/{s.rounds}</div></header>
    {s.phase === 'betting' && (
      <div className={`${styles.turnBanner} ${myTurnToRoll && !spectator ? styles.turnBannerActive : ''}`}>
        <span className={styles.turnDot} aria-hidden="true" />
        <span>{myTurnToRoll ? 'Đến lượt bạn lắc xúc xắc · đặt cược rồi lắc.' : `Đang chờ ${rollerName} lắc xúc xắc.`}</span>
      </div>
    )}
    <div className={styles.scoreRow}>{s.players.map((id) => <div className={`${styles.score} ${id === myUserId ? styles.selected : ''}`} key={id}><span><PlayerName id={id} room={room} myUserId={myUserId} /></span><b>{(s.balances[id] ?? 0).toLocaleString('vi-VN')} xu</b></div>)}</div>
    <div className={styles.baucuaStage}>
      <div className={styles.diceTray} aria-live="polite">{(s.dice ?? [null, null, null]).map((value, i) => <div className={styles.die} key={`${s.round}-${i}-${value ?? 'x'}`}>{value === null ? <span>✦</span> : <><b>{BAU_CUA_SYMBOLS[value]!.emoji}</b><small>{BAU_CUA_SYMBOLS[value]!.name}</small></>}</div>)}</div>
      <div className={styles.symbolGrid}>{BAU_CUA_SYMBOLS.map((item) => { const bet = s.bets[myUserId]?.[item.id] ?? 0; return <button type="button" className={`${styles.symbolCard} ${symbol === item.id ? styles.symbolActive : ''} ${bet > 0 ? styles.symbolHasBet : ''}`} key={item.id} onClick={() => setSymbol(item.id)} disabled={s.phase !== 'betting' || spectator}><span>{item.emoji}</span><b>{item.name}</b><small>Cược {bet}</small></button>; })}</div>
    </div>
    <div className={styles.controls}><label className={styles.field}>Mức cược<input type="number" min={10} max={10000} step={10} value={amount} onChange={(e) => setAmount(Math.max(10, Number(e.target.value) || 10))} disabled={s.phase !== 'betting' || spectator} /></label><button className={styles.button} disabled={s.phase !== 'betting' || spectator || amount > (s.balances[myUserId] ?? 0) - (s.bets[myUserId]?.reduce((a, b) => a + b, 0) ?? 0) + myBet} onClick={() => sendAction({ type: 'bet', symbol, amount })}>Đặt cược</button><button className={styles.buttonQuiet} disabled={s.phase !== 'betting' || spectator} onClick={() => sendAction({ type: 'clear_bets' })}>Xóa cược</button>{s.phase === 'betting' && <button className={styles.buttonPrimary} disabled={spectator || !myTurnToRoll} onClick={() => sendAction({ type: 'roll' })}>🎲 Lắc xúc xắc</button>}</div>
    {s.phase === 'results' && <div className={styles.center}><div className={styles.notice}>Kết quả vòng {s.round}: {s.dice?.map((x) => BAU_CUA_SYMBOLS[x]!.emoji).join(' ')}</div><button className={styles.buttonPrimary} disabled={spectator} onClick={() => sendAction({ type: 'next_round' })}>Vòng tiếp theo →</button></div>}
    {s.outcome && <div className={styles.notice}>{s.outcome.status === 'DRAW' ? 'Ván hòa điểm.' : `Người có số dư cao nhất: ${s.outcome.winnerIds.map((id) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi').join(', ')}`}</div>}
    <p className={styles.hint}>Mỗi biểu tượng trùng một mặt xúc xắc sẽ trả lại tiền cược và thưởng thêm một lần tiền cược.</p>
  </section>;
}

function DotsBoard({ room, myUserId, spectator, publicState: s, sendAction }: Props<DotsAndBoxesState>) {
  if (!s) return null;
  const side = 440, margin = 42, step = (side - margin * 2) / s.size;
  const me = s.turn === myUserId && !spectator;
  const colorOf = (id: string | null | undefined) => id ? (s.players.indexOf(id) === 0 ? 'var(--gold-hi)' : '#b48cd4') : 'transparent';
  const turnText = s.outcome
    ? s.outcome.status === 'DRAW' ? 'Ván hòa!' : `Người thắng: ${room.players.find((p) => p.userId === s.outcome?.winnerIds[0])?.displayName ?? 'Người chơi'}`
    : me ? 'Lượt của bạn — chọn một cạnh còn trống.' : `Đang chờ ${room.players.find((p) => p.userId === s.turn)?.displayName ?? 'đối thủ'}.`;
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Nối cạnh · chiếm ô · chơi luân phiên</p><h2>Nối điểm</h2></div><div className={styles.pill}>{s.size} × {s.size}</div></header>
    <div className={`${styles.turnBanner} ${me && !s.outcome ? styles.turnBannerActive : ''}`}><span className={styles.turnDot} aria-hidden="true" /><span>{turnText}</span></div>
    <div className={styles.scoreRow}>{s.players.map((id, i) => <div className={`${styles.score} ${s.turn === id ? styles.selected : ''}`} key={id}><span className={styles.colorDot} style={{ background: i ? '#b48cd4' : 'var(--gold-hi)' }} /><span><PlayerName id={id} room={room} myUserId={myUserId} /></span><b>{s.scores[id] ?? 0} ô</b></div>)}</div>
    <div className={styles.boardFrame}><svg className={styles.dotsSvg} viewBox={`0 0 ${side} ${side}`} role="img" aria-label="Bàn nối điểm">
      {s.boxes.map((row, y) => row.map((owner, x) => owner && <rect key={`box-${x}-${y}`} x={margin + x * step + 5} y={margin + y * step + 5} width={step - 10} height={step - 10} rx="8" fill={colorOf(owner)} opacity=".34" />))}
      {s.horizontal.map((row, y) => row.map((taken, x) => <line key={`h-${x}-${y}`} x1={margin + x * step} y1={margin + y * step} x2={margin + (x + 1) * step} y2={margin + y * step} stroke={taken ? colorOf(s.horizontalOwner[y]![x]) : 'rgba(224,192,126,.07)'} strokeWidth={taken ? 7 : 20} strokeLinecap="round" className={me && !taken ? styles.hoverLine : ''} onClick={() => me && !taken && sendAction({ type: 'line', orientation: 'h', row: y, col: x })} />))}
      {s.vertical.map((row, y) => row.map((taken, x) => <line key={`v-${x}-${y}`} x1={margin + x * step} y1={margin + y * step} x2={margin + x * step} y2={margin + (y + 1) * step} stroke={taken ? colorOf(s.verticalOwner[y]![x]) : 'rgba(224,192,126,.07)'} strokeWidth={taken ? 7 : 20} strokeLinecap="round" className={me && !taken ? styles.hoverLine : ''} onClick={() => me && !taken && sendAction({ type: 'line', orientation: 'v', row: y, col: x })} />))}
      {Array.from({ length: (s.size + 1) ** 2 }, (_, index) => { const x = index % (s.size + 1), y = Math.floor(index / (s.size + 1)); return <g key={`dot-${index}`}><circle cx={margin + x * step} cy={margin + y * step} r="6.5" fill="rgba(224,192,126,.16)" /><circle cx={margin + x * step} cy={margin + y * step} r="4.2" fill="var(--gold-hi)" /></g>; })}
    </svg></div>
  </section>;
}

function GunnyBoard({ room, myUserId, spectator, publicState: s, sendAction }: Props<GunnyState>) {
  const [angle, setAngle] = useState(45);
  const [power, setPower] = useState(72);
  if (!s) return null;
  const myTurn = s.turn === myUserId && !spectator;
  const scale = 18, w = s.width * scale, h = s.height * scale;
  const terrainLine = s.terrain.map((ground, x) => `${x * scale},${(s.height - ground) * scale}`).join(' ');
  const groundPolygon = `0,${h} ${terrainLine} ${w},${h}`;
  const shotLine = s.lastShot?.path.map((p) => `${p.x * scale},${(s.height - p.y) * scale}`).join(' ');
  const turnText = s.outcome
    ? `Chiến thắng: ${room.players.find((p) => p.userId === s.outcome?.winnerIds[0])?.displayName ?? 'hòa'}`
    : myTurn ? 'Lượt của bạn — chỉnh góc, chọn lực và khai hỏa.' : `Đang chờ ${room.players.find((p) => p.userId === s.turn)?.displayName ?? 'người chơi'} ngắm bắn.`;
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Đến lượt · ngắm góc · chọn lực</p><h2>Gunny Wars</h2></div><div className={styles.pill}>Gió {s.wind > 0 ? `+${s.wind}` : s.wind}</div></header>
    <div className={`${styles.turnBanner} ${myTurn && !s.outcome ? styles.turnBannerActive : ''}`}><span className={styles.turnDot} aria-hidden="true" /><span>{turnText}</span></div>
    <div className={styles.scoreRow}>{s.tanks.map((tank) => <div className={`${styles.score} ${s.turn === tank.id ? styles.selected : ''} ${tank.hp <= 0 ? styles.disabled : ''}`} key={tank.id}><span><PlayerName id={tank.id} room={room} myUserId={myUserId} /></span><b>{tank.hp > 0 ? `${tank.hp} máu` : 'Bị hạ'}</b><i className={styles.health}><i style={{ width: `${tank.hp}%` }} /></i></div>)}</div>
    <div className={styles.boardFrame}><svg viewBox={`0 0 ${w} ${h}`} className={styles.gunnySvg} role="img" aria-label="Địa hình Gunny Wars"><defs><linearGradient id="hub24-sky" x2="0" y2="1"><stop stopColor="#1b2634" /><stop offset=".65" stopColor="#322c2a" /><stop offset="1" stopColor="#523f2e" /></linearGradient><linearGradient id="hub24-ground" x2="0" y2="1"><stop stopColor="#8d7047" /><stop offset="1" stopColor="#4c3924" /></linearGradient></defs><rect width={w} height={h} fill="url(#hub24-sky)" /><polygon points={groundPolygon} fill="url(#hub24-ground)" stroke="#c5a15b" strokeWidth="2" />{s.lastShot && shotLine && <polyline points={shotLine} fill="none" stroke="#ffe09b" strokeWidth="2.2" strokeDasharray="5 5" />}{s.tanks.map((tank, i) => <g key={tank.id} opacity={tank.hp > 0 ? 1 : .35}><rect x={tank.x * scale - 11} y={(s.height - tank.y) * scale - 5} width="22" height="10" rx="4" fill={i % 2 ? '#a77dc2' : '#6ea88c'} stroke="#17120f" strokeWidth="1.2" /><circle cx={tank.x * scale} cy={(s.height - tank.y) * scale - 8} r="4.5" fill={i % 2 ? '#d6b5e8' : '#c4e3d1'} /></g>)}{s.lastShot && <><circle className={styles.impactRing} cx={s.lastShot.impact.x * scale} cy={(s.height - s.lastShot.impact.y) * scale} r="10" fill="none" stroke="#ffd27d" strokeWidth="2" /><circle cx={s.lastShot.impact.x * scale} cy={(s.height - s.lastShot.impact.y) * scale} r="6.5" fill="#ffc56a" opacity=".82" /></>}</svg></div>
    {s.lastShot && <p className={styles.notice}>{room.players.find((p) => p.userId === s.lastShot?.playerId)?.displayName ?? 'Người chơi'} bắn trúng: {Object.entries(s.lastShot.damage).map(([id, hp]) => `${room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi'} −${hp} máu`).join(' · ') || 'không trúng mục tiêu'}</p>}
    {!s.outcome && <div className={styles.controls}><label className={styles.range}>Góc <b>{angle}°</b><input type="range" min="10" max="80" value={angle} onChange={(e) => setAngle(Number(e.target.value))} disabled={!myTurn} /></label><label className={styles.range}>Lực <b>{power}%</b><input type="range" min="20" max="100" value={power} onChange={(e) => setPower(Number(e.target.value))} disabled={!myTurn} /></label><button className={styles.buttonPrimary} disabled={!myTurn} onClick={() => sendAction({ type: 'fire', angle, power })}>🚀 Bắn</button></div>}
  </section>;
}

function mix(cards: ColorCard[]): RGB {
  let result: RGB = [255, 255, 255];
  for (const card of cards.filter((c) => c.label !== 'W')) {
    const effective = card.color.map((v) => Math.round(255 + (v - 255) * card.opacity)) as RGB;
    result = result.map((v, i) => Math.round(v * effective[i]! / 255)) as RGB;
  }
  for (const card of cards.filter((c) => c.label === 'W')) result = result.map((v) => Math.round(v + (255 - v) * card.opacity)) as RGB;
  return result;
}
const rgb = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;
function IroBoard({ room, myUserId, spectator, publicState: s, privateState, sendAction }: Props<IroKarutaPublicState, IroKarutaPrivateState>) {
  const ids = privateState?.selectedIds ?? [], cards = ids.map((id) => s?.availableCards.find((card) => card.id === id)).filter((card): card is ColorCard => !!card);
  const preview = useMemo(() => mix(cards), [JSON.stringify(ids), s?.availableCards]);
  if (!s) return null;
  const myFinished = s.finished[myUserId] ?? false;
  const canPlay = !spectator && s.phase === 'playing' && !myFinished;
  const similarity = cards.length ? Math.round(Math.max(0, (1 - Math.hypot(preview[0] - s.targetColor[0], preview[1] - s.targetColor[1], preview[2] - s.targetColor[2]) / 441.67) * 100)) : 0;
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Trộn màu CMYK · ai tìm ra trước ghi điểm</p><h2>Iro Karuta</h2></div><div className={styles.pill}>Vòng {s.round}/{s.maxRounds}</div></header>
    <div className={styles.colorChallenge}><div><small>Màu mục tiêu</small><span className={styles.swatch} style={{ background: rgb(s.targetColor) }} /></div><div><small>Màu bạn trộn</small><span className={styles.swatch} style={{ background: rgb(preview) }} /></div><div className={styles.similarity}><b>{similarity}%</b><small>độ gần</small></div></div>
    <div className={styles.scoreRow}>{s.players.map((id) => <div className={`${styles.score} ${id === myUserId ? styles.selected : ''}`} key={id}><span><PlayerName id={id} room={room} myUserId={myUserId} /></span><b>{s.scores[id] ?? 0} điểm</b><small>{s.finished[id] ? 'Đã tìm ra' : 'Đang trộn'}</small></div>)}</div>
    <div className={styles.cardTray}>{s.availableCards.map((card) => { const picked = ids.includes(card.id); const [r, g, b] = card.color; return <button type="button" key={card.id} className={`${styles.inkCard} ${picked ? styles.inkSelected : ''}`} style={{ '--ink': `rgba(${r},${g},${b},${card.opacity})` } as CSSProperties} disabled={!canPlay || picked} onClick={() => sendAction({ type: 'add_card', cardId: card.id })}><span>{INK_VI[card.label] ?? card.label}</span><small>{Math.round(card.opacity * 100)}%</small></button>; })}</div>
    <div className={styles.controls}><span className={styles.hint}>Lá của bạn: {ids.length}/6</span>{ids.map((id) => <button type="button" key={id} className={styles.buttonQuiet} disabled={!canPlay} onClick={() => sendAction({ type: 'remove_card', cardId: id })}>Bỏ {INK_VI[s.availableCards.find((card) => card.id === id)?.label ?? ''] ?? ''}</button>)}</div>
    {s.phase === 'summary' && <div className={styles.center}><p>Vòng {s.round} xong · xem điểm rồi sẵn sàng nhé.</p><button className={styles.buttonPrimary} disabled={spectator} onClick={() => sendAction({ type: 'next_round' })}>Vòng tiếp theo →</button></div>}
    {s.outcome && <div className={styles.notice}>Kết thúc: {s.outcome.winnerIds.map((id) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi').join(', ') || 'Hòa điểm'}</div>}
  </section>;
}

function MazeBoard({ room, myUserId, spectator, publicState: s, sendAction }: Props<MazeState>) {
  const at = s?.positions[myUserId], canMove = !!at && !spectator && !s?.outcome;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction: Record<string, MazeDirection | undefined> = { ArrowUp: 'up', w: 'up', ArrowRight: 'right', d: 'right', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left' };
      const move = direction[event.key];
      if (!canMove || !move || (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) return;
      event.preventDefault(); sendAction({ type: 'move', direction: move });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canMove, sendAction]);
  if (!s) return null;
  const side = s.size * 30;
  const color = (id: string) => ['#e3bd70', '#ad89ca', '#8dbba3', '#e1856d', '#79a9ca', '#c9a486', '#dc8fba', '#a8ba74'][s.players.indexOf(id) % 8]!;
  const portalCells = new Map<string, number>();
  s.portals.forEach((pair, i) => pair.forEach((p) => portalCells.set(`${p.x},${p.y}`, i)));
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Mê cung ngẫu nhiên · cổng dịch chuyển</p><h2>Đường về đích</h2></div><div className={styles.pill}>{s.size} × {s.size}</div></header>
    <div className={styles.playSplit}>
      <div className={styles.boardFrame}><svg viewBox={`0 0 ${side} ${side}`} className={styles.mazeSvg} role="img" aria-label="Bản đồ mê cung">{s.cells.map((row, y) => row.map((cell, x) => { const x0 = x * 30, y0 = y * 30, isGoal = x === s.size - 1 && y === s.size - 1; return <g key={`${x}-${y}`}><rect x={x0 + 1} y={y0 + 1} width="28" height="28" rx="4" fill={isGoal ? 'rgba(197,161,91,.28)' : 'rgba(255,255,255,.025)'} stroke={isGoal ? 'rgba(224,192,126,.55)' : 'none'} strokeWidth="1" />{isGoal && <text x={x0 + 15} y={y0 + 15} textAnchor="middle" dominantBaseline="central" fontSize="11" fill="#f5eddb">★</text>}{cell.walls.up && <line x1={x0} y1={y0} x2={x0 + 30} y2={y0} />}{cell.walls.right && <line x1={x0 + 30} y1={y0} x2={x0 + 30} y2={y0 + 30} />}{cell.walls.down && <line x1={x0} y1={y0 + 30} x2={x0 + 30} y2={y0 + 30} />}{cell.walls.left && <line x1={x0} y1={y0} x2={x0} y2={y0 + 30} />}{portalCells.has(`${x},${y}`) && <circle cx={x0 + 15} cy={y0 + 15} r="8" fill={portalCells.get(`${x},${y}`) ? '#9675bb' : '#69a58d'} opacity=".88" />}</g>; }))}{s.players.map((id) => { const p = s.positions[id]; return p && <g key={id}><circle cx={p.x * 30 + 15} cy={p.y * 30 + 15} r="8" fill={color(id)} stroke="#17120f" strokeWidth="2"/><text x={p.x * 30 + 15} y={p.y * 30 + 15} textAnchor="middle" dominantBaseline="central" fontSize="8" fontWeight="700" fill="#17120f">{room.players.find((v) => v.userId === id)?.displayName.slice(0, 1) ?? '•'}</text></g>; })}</svg></div>
      <div className={styles.playSide}>
        <div className={styles.movePad}>{DIRECTIONS.map((d) => <button key={d.id} className={styles.arrow} disabled={!canMove} onClick={() => sendAction({ type: 'move', direction: d.id })} aria-label={`Đi ${d.name}`}>{d.label}</button>)}<button className={styles.buttonQuiet} disabled={!canMove || !s.portals.some((pair) => pair.some((p) => p.x === at?.x && p.y === at?.y))} onClick={() => sendAction({ type: 'portal' })}>Dịch chuyển</button></div>
        <p className={styles.hint}>{s.outcome ? `Về đích sau ${s.moves[myUserId] ?? 0} bước.` : `Bạn: ${at?.x ?? 0}, ${at?.y ?? 0} · đích ★ ở góc dưới bên phải.`}</p>
      </div>
    </div>
  </section>;
}

function ParaboxBoard({ myUserId, spectator, publicState: s, sendAction }: Props<ParaboxState>) {
  if (!s) return null;
  const current = s.levels[s.currentLevelId]!, cell = Math.min(56, Math.floor(448 / Math.max(current.width, current.height))), width = current.width * cell, height = current.height * cell;
  const canEnter = current.boxes.some((box) => box.innerLevelId && Math.abs(box.x - s.position.x) + Math.abs(box.y - s.position.y) === 1);
  const canAct = !spectator && !s.outcome;
  return <section className={styles.game}>
    <header className={styles.heading}><div><p className={styles.eyebrow}>Đẩy hộp lồng hộp · lấp mọi ô đích</p><h2>Parabox</h2></div><div className={styles.pill}>{s.moves} bước</div></header>
    <div className={styles.playSplit}>
      <div className={styles.boardFrame}><svg viewBox={`0 0 ${width} ${height}`} className={styles.paraboxSvg} role="img" aria-label="Bàn giải đố Parabox">{Array.from({ length: current.width * current.height }, (_, index) => { const x = index % current.width, y = Math.floor(index / current.width), x0 = x * cell, y0 = y * cell, wall = current.walls[y]![x], goal = current.goals[y]![x], box = current.boxes.find((b) => b.x === x && b.y === y); return <g key={index}><rect x={x0} y={y0} width={cell} height={cell} fill={wall ? '#2c2520' : '#191512'} stroke="rgba(197,161,91,.13)" />{goal && <circle cx={x0 + cell / 2} cy={y0 + cell / 2} r={cell * .16} fill="rgba(216,185,110,.16)" stroke="#d8b96e" strokeWidth="3" />}{box && <rect x={x0 + cell * .13} y={y0 + cell * .13} width={cell * .74} height={cell * .74} rx="7" fill={box.innerLevelId ? '#76593d' : '#82684b'} stroke={box.innerLevelId ? '#e0c07e' : '#c5a15b'} strokeWidth="2" />}{box?.innerLevelId && <text x={x0 + cell / 2} y={y0 + cell / 2} textAnchor="middle" dominantBaseline="central" fontSize={cell * .42} fill="#f5eddb">↗</text>}{s.position.x === x && s.position.y === y && <circle cx={x0 + cell / 2} cy={y0 + cell / 2} r={cell * .25} fill="#a63a32" stroke="#ffe0aa" strokeWidth="2.2" />}</g>; })}</svg></div>
      <div className={styles.playSide}>
        <div className={styles.paraboxMeta}><span>Không gian: <b>{current.id === 'root' ? 'Phòng ngoài' : 'Bên trong hộp'}</b></span><span>Tầng lồng: <b>{s.stack.length}</b></span><button className={styles.buttonQuiet} disabled={!canAct} onClick={() => sendAction({ type: 'reset' })}>Chơi lại</button></div>
        <div className={styles.paraboxControls}><div className={styles.movePad}>{PARABOX_DIRECTIONS.map((d) => <button key={d.id} className={styles.arrow} disabled={!canAct} onClick={() => sendAction({ type: 'move', direction: d.id })} aria-label={`Đi ${d.name}`}>{d.label}</button>)}</div><button className={styles.button} disabled={!canAct || !canEnter} onClick={() => sendAction({ type: 'enter' })}>Vào hộp lồng ↗</button></div>
        {s.outcome && <div className={styles.notice}>🎉 Đã lấp đầy mọi ô đích sau {s.moves} bước. Câu đố hoàn thành!</div>}
        <p className={styles.hint}>Điều khiển bằng các mũi tên. Đứng cạnh chiếc hộp có dấu ↗ để bước vào không gian bên trong.</p>
      </div>
    </div>
  </section>;
}

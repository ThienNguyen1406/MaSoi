/** Flat-vector table of three friends playing cards, drawn in SVG (no image asset, no licence question). */
const PLAYERS = [
  { x: 82, shirt: '#0EA5E9', hair: '#1E293B', tilt: -8 },
  { x: 180, shirt: '#F59E0B', hair: '#7C2D12', tilt: 0 },
  { x: 278, shirt: '#06B6D4', hair: '#0F172A', tilt: 8 },
];

function Player({ x, shirt, hair, tilt }: (typeof PLAYERS)[number]) {
  return (
    <g transform={`rotate(${tilt} ${x} 150)`}>
      <rect x={x - 34} y={118} width={68} height={70} rx={30} fill={shirt} />
      <circle cx={x} cy={94} r={28} fill="#FDE2C4" />
      <path d={`M${x - 29} ${92} q4 -34 29 -32 q27 -2 29 32 q-12 -16 -29 -16 q-17 0 -29 16z`} fill={hair} />
      <circle cx={x - 10} cy={98} r={3} fill="#0F172A" />
      <circle cx={x + 10} cy={98} r={3} fill="#0F172A" />
      <path d={`M${x - 9} ${108} q9 8 18 0`} stroke="#0F172A" strokeWidth={3} fill="none" strokeLinecap="round" />
      <circle cx={x - 18} cy={106} r={5} fill="#FCA5A5" opacity={0.6} />
      <circle cx={x + 18} cy={106} r={5} fill="#FCA5A5" opacity={0.6} />
      {/* fan of cards held at chest height */}
      {[-18, 0, 18].map((r) => (
        <rect key={r} x={x - 9} y={140} width={18} height={26} rx={3} fill="#fff" stroke="#BAE6FD" transform={`rotate(${r} ${x} 170)`} />
      ))}
      <circle cx={x - 14} cy={166} r={7} fill="#FDE2C4" />
      <circle cx={x + 14} cy={166} r={7} fill="#FDE2C4" />
    </g>
  );
}

export function HeroArt() {
  return (
    <svg className="hero-art-svg" viewBox="0 0 360 260" aria-hidden="true" focusable="false">
      <circle cx={180} cy={120} r={118} fill="#38BDF8" opacity={0.18} />
      <circle cx={180} cy={120} r={80} fill="#BAE6FD" opacity={0.12} />
      {PLAYERS.map((p) => <Player key={p.x} {...p} />)}
      <ellipse cx={180} cy={214} rx={168} ry={40} fill="#1E3A8A" />
      <ellipse cx={180} cy={206} rx={160} ry={34} fill="#2563EB" />
      <ellipse cx={180} cy={206} rx={140} ry={26} fill="#1D4ED8" />
      {/* cards and coins on the table */}
      <g transform="rotate(-12 150 204)">
        <rect x={136} y={190} width={24} height={32} rx={4} fill="#fff" />
        <text x={148} y={212} textAnchor="middle" fontSize={14} fontWeight={700} fill="#DC2626">♥</text>
      </g>
      <g transform="rotate(10 196 204)">
        <rect x={184} y={188} width={24} height={32} rx={4} fill="#fff" />
        <text x={196} y={210} textAnchor="middle" fontSize={14} fontWeight={700} fill="#0F172A">♠</text>
      </g>
      {([[96, 206], [108, 200], [262, 204]] as const).map(([cx, cy]) => (
        <g key={cx}>
          <ellipse cx={cx} cy={cy + 3} rx={11} ry={5} fill="#B45309" />
          <ellipse cx={cx} cy={cy} rx={11} ry={5} fill="#F59E0B" />
        </g>
      ))}
      <path d="M40 40l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#FDE68A" opacity={0.9} />
      <path d="M320 58l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#BAE6FD" />
    </svg>
  );
}

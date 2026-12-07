'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Shell } from '@/components/Shell';
import { api, ApiError, fetchGamesCached, GAME_DEFAULTS, type GameInfo } from '@/lib/api';
import { prefetchGameView } from '@/games';
import { prefetchGameNestAssets } from '@/lib/gamenest-prefetch';
import { BackButton } from '@/components/BackButton';
import { defaultSettings, ROLE_NAMES, type Settings } from '@/lib/settings';

export default function CreatePage() {
  return (
    <Shell>
      <CreateInner />
    </Shell>
  );
}

function CreateInner() {
  const router = useRouter();
  const code = useSearchParams().get('game') ?? '';
  const [games, setGames] = useState<GameInfo[]>(GAME_DEFAULTS);
  const game = games.find((g) => g.code === code);
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [maxPlayers, setMaxPlayers] = useState(0);
  const [settings, setSettings] = useState<Settings>(() => defaultSettings(code));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => void fetchGamesCached().then(setGames), []);
  useEffect(() => {
    if (code) {
      prefetchGameView(code);
      prefetchGameNestAssets(code);
    }
    router.prefetch('/room/');
  }, [code, router]);
  useEffect(() => setSettings(defaultSettings(code)), [code]);
  useEffect(() => {
    if (game) setMaxPlayers((m) => (m >= game.minPlayers && m <= game.maxPlayers ? m : code === 'werewolf' ? Math.max(game.minPlayers, 8) : game.maxPlayers));
  }, [game, code]);

  if (!game) {
    return (
      <section className="card narrow">
        <BackButton label="Quay lại sảnh" className="back-link back-link-sticky" fallbackHref="/" />
        <p>Không tìm thấy trò chơi.</p>
        <Link className="btn" href="/">Về sảnh</Link>
      </section>
    );
  }

  const set = (k: string, v: unknown) => setSettings((s) => ({ ...s, [k]: v }));
  const setRole = (k: string, v: number) => setSettings((s) => ({ ...s, roles: { ...s.roles, [k]: v } }));
  const roles = (settings.roles ?? {}) as Record<string, number>;
  const special = Object.values(roles).reduce((a, b) => a + b, 0);
  const wolves = roles.wolf ?? 0;
  const localErr =
    code === 'werewolf' && special > maxPlayers ? 'Tổng số vai đặc biệt vượt quá số người chơi'
    : code === 'werewolf' && (wolves < 1 || wolves * 2 >= maxPlayers) ? 'Số sói phải từ 1 và ít hơn một nửa số người chơi'
    : '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (localErr) return;
    setErr('');
    setBusy(true);
    try {
      prefetchGameView(code);
      const d = await api<{ roomId: string }>('/rooms', { body: { gameCode: code, visibility, maxPlayers, settings } });
      router.push('/room/?id=' + encodeURIComponent(d.roomId));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Không tạo được phòng');
      setBusy(false);
    }
  }

  return (
    <section className="card narrow">
      <BackButton label="Quay lại sảnh" className="back-link back-link-sticky" fallbackHref="/" />
      <h1>Tạo phòng {game.name}</h1>
      <form className="form" onSubmit={submit}>
        <Field label="Chế độ phòng">
          <Choice value={visibility} onChange={setVisibility} options={[['PUBLIC', 'Công khai'], ['PRIVATE', 'Riêng tư']]} />
        </Field>
        {game.minPlayers !== game.maxPlayers && (
          <Field label={`Số người tối đa (${game.minPlayers}–${game.maxPlayers})`}>
            <input type="number" min={game.minPlayers} max={game.maxPlayers} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} />
          </Field>
        )}

        {code === 'caro' && (
          <>
            <Field label={`Kích thước bàn: ${settings.size}×${settings.size}`}>
              <input type="range" min={10} max={19} value={settings.size} onChange={(e) => set('size', Number(e.target.value))} />
            </Field>
            <TurnSeconds value={settings.turnSeconds} onChange={(v) => set('turnSeconds', v)} />
          </>
        )}
        {(code === 'tienlen' || code === 'domino' || code === 'blackjack' || code === 'phom' || code === 'oanquan') && <TurnSeconds value={settings.turnSeconds} onChange={(v) => set('turnSeconds', v)} />}
        {code === 'maubinh' && (
          <Field label="Số ván">
            <Choice value={settings.rounds} onChange={(v) => set('rounds', v)} options={[3, 5, 10].map((n) => [n, `${n} ván`])} />
          </Field>
        )}
        {code === 'monopoly' && (
          <Field label="Số vòng (hết vòng, ai giàu nhất thắng)">
            <Choice value={settings.roundLimit} onChange={(v) => set('roundLimit', v)} options={[30, 50, 80].map((n) => [n, `${n} vòng`])} />
          </Field>
        )}
        {code === 'uno' && <TurnSeconds value={settings.turnSeconds} onChange={(v) => set('turnSeconds', v)} />}
        {code === 'chess' && (
          <>
            <Field label="Thời gian mỗi bên (phút)">
              <Choice value={settings.minutes} onChange={(v) => set('minutes', v)} options={[1, 3, 5, 10, 30].map((n) => [n, String(n)])} />
            </Field>
            <Field label="Cộng giờ mỗi nước (giây)">
              <Choice value={settings.increment} onChange={(v) => set('increment', v)} options={[0, 2, 5].map((n) => [n, String(n)])} />
            </Field>
          </>
        )}
        {code === 'baucua' && (
          <>
            <Field label="Số vòng chơi">
              <input type="number" min={3} max={20} value={settings.rounds} onChange={(e) => set('rounds', Number(e.target.value))} />
            </Field>
            <Field label="Điểm ảo ban đầu">
              <input type="number" min={100} max={10000} step={100} value={settings.startingBalance} onChange={(e) => set('startingBalance', Number(e.target.value))} />
            </Field>
          </>
        )}
        {code === 'dotsandboxes' && (
          <Field label="Kích thước bàn">
            <Choice value={settings.size} onChange={(v) => set('size', v)} options={[3, 4, 5, 6, 7, 8].map((n) => [n, `${n}×${n}`])} />
          </Field>
        )}
        {code === 'gunnywars' && (
          <Field label="Gió ảnh hưởng đường đạn">
            <Choice value={settings.wind} onChange={(v) => set('wind', v)} options={[[true, 'Bật'], [false, 'Tắt']]} />
          </Field>
        )}
        {code === 'irokaruta' && (
          <Field label="Số vòng">
            <Choice value={settings.rounds} onChange={(v) => set('rounds', v)} options={[3, 5, 8].map((n) => [n, `${n} vòng`])} />
          </Field>
        )}
        {code === 'maze' && (
          <>
            <Field label="Kích thước mê cung">
              <Choice value={settings.size} onChange={(v) => set('size', v)} options={[8, 12, 16].map((n) => [n, `${n}×${n}`])} />
            </Field>
            <Field label="Cổng dịch chuyển">
              <Choice value={settings.portals} onChange={(v) => set('portals', v)} options={[[true, 'Bật'], [false, 'Tắt']]} />
            </Field>
          </>
        )}
        {code === 'werewolf' && (
          <>
            <fieldset className="fieldset">
              <legend>Vai trò (còn lại là Dân làng: {Math.max(0, maxPlayers - special)})</legend>
              <div className="grid-2">
                {(['wolf', 'seer', 'guard', 'witch'] as const).map((k) => (
                  <label key={k}>{ROLE_NAMES[k]}
                    <input type="number" min={k === 'wolf' ? 1 : 0} max={k === 'wolf' ? 9 : 1} value={roles[k] ?? 0} onChange={(e) => setRole(k, Number(e.target.value))} />
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid-3">
              <label>Đêm (giây)<input type="number" min={15} max={300} value={settings.nightSeconds} onChange={(e) => set('nightSeconds', Number(e.target.value))} /></label>
              <label>Thảo luận (giây)<input type="number" min={15} max={600} value={settings.daySeconds} onChange={(e) => set('daySeconds', Number(e.target.value))} /></label>
              <label>Bỏ phiếu (giây)<input type="number" min={15} max={300} value={settings.voteSeconds} onChange={(e) => set('voteSeconds', Number(e.target.value))} /></label>
            </div>
          </>
        )}

        {(localErr || err) && <p className="error">{localErr || err}</p>}
        <button className="btn btn-primary" disabled={busy || !!localErr}>Tạo phòng</button>
      </form>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><span className="field-label">{label}</span>{children}</div>;
}

function Choice<T extends string | number | boolean>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button type="button" key={String(v)} role="radio" aria-checked={v === value} className={v === value ? 'active' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function TurnSeconds({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <Field label="Thời gian mỗi lượt">
      <Choice value={value} onChange={onChange} options={[[0, 'Không giới hạn'], [30, '30 giây'], [60, '60 giây']]} />
    </Field>
  );
}

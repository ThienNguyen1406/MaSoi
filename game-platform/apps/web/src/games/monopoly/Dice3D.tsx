'use client';
import { useEffect, useRef, useState } from 'react';
import type { DiceScene } from './dice';
import css from './monopoly.module.css';

const PIPS = ['⚀', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

function hasWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** 3D dice from the lazy three.js chunk; flat emoji dice while it loads or when WebGL is missing. */
export function Dice3D({ dice, rollId }: { dice: readonly number[]; rollId: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<DiceScene | null>(null);
  const [failed, setFailed] = useState(() => !hasWebGL());
  const last = useRef(rollId);

  useEffect(() => {
    if (failed) return;
    let made: DiceScene | null = null;
    let gone = false;
    import('./dice')
      .then(({ DiceScene }) => {
        if (gone) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        made = new DiceScene(box.current!, reduced, () => setFailed(true));
        setScene(made);
      })
      .catch(() => { if (!gone) setFailed(true); });
    return () => {
      gone = true;
      made?.dispose();
      setScene(null);
    };
  }, [failed]);

  useEffect(() => {
    scene?.show(dice, last.current !== rollId);
    last.current = rollId;
  }, [scene, rollId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={css.diceBox}>
      <div ref={box} className={css.diceCanvas} />
      {!scene && (
        <span key={rollId} className={`${css.dice} ${rollId ? css.tumble : ''}`} aria-hidden>
          <i>{PIPS[dice[0] ?? 1]}</i><i>{PIPS[dice[1] ?? 1]}</i>
        </span>
      )}
      <span className={css.srOnly} role="status">{rollId ? `Xúc xắc ${dice[0]} và ${dice[1]}, tổng ${dice[0]! + dice[1]!}` : 'Chưa đổ xúc xắc'}</span>
    </div>
  );
}

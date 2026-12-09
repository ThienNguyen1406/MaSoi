'use client';
import { useEffect, useRef } from 'react';
import { sniffGameSfx } from './game-sfx-sniff';
import { gameSfx } from './game-sfx';

/** Shared room-level SFX from public state deltas. Skip when a board handles its own sounds (e.g. UNO). */
export function useGameSfx(opts: {
  disabled?: boolean;
  myUserId: string;
  playerIds: string[];
  publicState: unknown;
  outcome?: { winnerIds?: string[] } | null;
}) {
  const prev = useRef<unknown>(undefined);
  const mounted = useRef(false);

  useEffect(() => {
    if (opts.disabled || !opts.publicState) return;
    if (!mounted.current) {
      mounted.current = true;
      prev.current = opts.publicState;
      return;
    }
    const ctx = { myUserId: opts.myUserId, playerIds: opts.playerIds };
    for (const name of sniffGameSfx(prev.current, opts.publicState, ctx)) gameSfx.play(name);
    prev.current = opts.publicState;
  }, [opts.disabled, opts.myUserId, opts.playerIds, opts.publicState]);

  const outcomeKey = useRef('');
  useEffect(() => {
    if (opts.disabled || !opts.outcome?.winnerIds?.length) return;
    const key = opts.outcome.winnerIds.join('|');
    if (outcomeKey.current === key) return;
    outcomeKey.current = key;
    const won = opts.outcome.winnerIds.includes(opts.myUserId);
    gameSfx.play(won ? 'win' : 'lose');
  }, [opts.disabled, opts.myUserId, opts.outcome]);
}
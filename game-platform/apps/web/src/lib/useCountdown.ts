import { useEffect, useState } from 'react';

const secsLeft = (deadline: number | null, clockOffset: number) =>
  deadline === null ? null : Math.max(0, Math.ceil((deadline - (Date.now() + clockOffset)) / 1000));

/** Whole seconds until `deadline` (server epoch ms). Holds the seconds, not the time, so the board re-renders once a second, not on every tick. */
export function useCountdown(deadline: number | null, clockOffset: number): number | null {
  const [secs, setSecs] = useState(() => secsLeft(deadline, clockOffset));
  useEffect(() => {
    setSecs(secsLeft(deadline, clockOffset));
    if (deadline === null) return;
    const t = setInterval(() => setSecs(secsLeft(deadline, clockOffset)), 250);
    return () => clearInterval(t);
  }, [deadline, clockOffset]);
  return secs;
}

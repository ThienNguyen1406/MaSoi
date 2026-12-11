'use client';
import { useEffect, useState } from 'react';
import { fetchGamesCached, GAME_DEFAULTS, LINEUP, type GameInfo } from '@/lib/api';

export function useGameCatalog() {
  const [games, setGames] = useState<GameInfo[] | null>(null);
  useEffect(() => {
    void fetchGamesCached().then(setGames);
  }, []);
  const rank = (code: string) => (LINEUP.indexOf(code) + 1) || LINEUP.length + 1;
  const sorted = [...(games ?? GAME_DEFAULTS.filter((g) => LINEUP.includes(g.code)))].sort((a, b) => rank(a.code) - rank(b.code));
  return { games, gameList: sorted };
}
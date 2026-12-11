'use client';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/useMe';

const INTERVAL_MS = 25_000;

/** Sends ONLINE / AWAY presence heartbeat while logged in; respects visibility changes. */
export function usePresence() {
  const me = useMe();
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';

  useEffect(() => {
    if (!member) return;
    const beat = (status: 'ONLINE' | 'AWAY') =>
      void api('/me/presence', { method: 'POST', noAuthRedirect: true, body: { status } }).catch(() => {});

    beat(document.visibilityState === 'hidden' ? 'AWAY' : 'ONLINE');
    const onVis = () => beat(document.visibilityState === 'hidden' ? 'AWAY' : 'ONLINE');
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(() => beat(document.visibilityState === 'hidden' ? 'AWAY' : 'ONLINE'), INTERVAL_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(t);
    };
  }, [member, me?.id]);
}

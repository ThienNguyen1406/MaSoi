'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, type OnlineFriend } from '@/lib/api';
import { useMe } from '@/lib/useMe';

export interface RealtimeSnapshot {
  unreadNotifications: number;
  friendsOnline: OnlineFriend[];
  incomingInvitations: Record<string, unknown>[];
  balance: number | null;
  level: number | null;
}

const EMPTY: RealtimeSnapshot = {
  unreadNotifications: 0,
  friendsOnline: [],
  incomingInvitations: [],
  balance: null,
  level: null,
};

const REFRESH_EVENT = 'gp:realtime-refresh';

export function triggerRealtimeRefresh() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(REFRESH_EVENT));
}

/** Shared lightweight live sync for unread badge, online friends, coin balance & level across the platform shell. */
export function useRealtime() {
  const me = useMe();
  const member = !!me && me.accountType.toUpperCase() === 'REGISTERED';
  const [snap, setSnap] = useState<RealtimeSnapshot>(EMPTY);

  const refresh = useCallback(async () => {
    if (!member) {
      setSnap(EMPTY);
      return;
    }
    try {
      const [rt, summary] = await Promise.all([
        api<{ unreadNotifications: number; friendsOnline: OnlineFriend[]; incomingInvitations: Record<string, unknown>[] }>(
          '/me/realtime',
          { noAuthRedirect: true },
        ),
        api<{ wallet: { balance: number } | null; level: { level: number } | null }>('/me', { noAuthRedirect: true }),
      ]);
      setSnap({
        unreadNotifications: rt.unreadNotifications ?? 0,
        friendsOnline: rt.friendsOnline ?? [],
        incomingInvitations: rt.incomingInvitations ?? [],
        balance: summary.wallet?.balance ?? null,
        level: summary.level?.level ?? null,
      });
    } catch {
      /* keep previous snapshot */
    }
  }, [member]);

  useEffect(() => {
    void refresh();
    if (!member) return;
    const onRefresh = () => void refresh();
    window.addEventListener(REFRESH_EVENT, onRefresh);
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 20_000);
    return () => {
      window.removeEventListener(REFRESH_EVENT, onRefresh);
      clearInterval(id);
    };
  }, [member, refresh]);

  return { ...snap, refresh };
}

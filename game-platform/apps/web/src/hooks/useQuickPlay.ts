'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError, type Me } from '@/lib/api';
import { setMe } from '@/lib/useMe';
import { pushRecent } from '@/lib/recent-games';

export function useQuickPlay(onNeedGuest?: (gameCode: string) => void) {
  const router = useRouter();
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [joinErr, setJoinErr] = useState('');

  async function quickPlay(gameCode: string) {
    setQuickBusy(gameCode);
    setJoinErr('');
    pushRecent(gameCode);
    try {
      const res = await api<{ roomId: string }>('/rooms/quick-match', { body: { gameCode }, noAuthRedirect: true });
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onNeedGuest?.(gameCode);
      else setJoinErr(e instanceof ApiError ? e.message : 'Không thể ghép trận nhanh');
    } finally {
      setQuickBusy(null);
    }
  }

  async function guestQuickPlay(gameCode: string, displayName: string): Promise<string | null> {
    setQuickBusy(gameCode);
    try {
      const auth = await api<{ user: Me }>('/auth/guest', { body: { displayName } });
      setMe(auth.user);
      pushRecent(gameCode);
      const res = await api<{ roomId: string }>('/rooms/quick-match', { body: { gameCode } });
      router.push('/room/?id=' + encodeURIComponent(res.roomId));
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : 'Không thể vào chơi nhanh';
    } finally {
      setQuickBusy(null);
    }
  }

  return { quickPlay, guestQuickPlay, quickBusy, joinErr, setJoinErr };
}
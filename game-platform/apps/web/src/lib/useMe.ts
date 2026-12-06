'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { api, type Me } from './api';

/** Current user, shared by every component. undefined = loading, null = logged out. */
let me: Me | null | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function setMe(v: Me | null) {
  me = v;
  listeners.forEach((l) => l());
}

export function refreshMe(): Promise<void> {
  pending ??= api<Me | { user: Me }>('/users/me', { noAuthRedirect: true })
    .then((d) => setMe('user' in d ? d.user : d))
    .catch(() => setMe(null))
    .finally(() => (pending = null));
  return pending;
}

export function useMe(): Me | null | undefined {
  const v = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => me,
    () => undefined,
  );
  useEffect(() => {
    if (me === undefined) void refreshMe();
  }, []);
  return v;
}

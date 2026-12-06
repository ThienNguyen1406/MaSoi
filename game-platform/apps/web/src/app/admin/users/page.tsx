'use client';
import { Users } from '../shared';
import { useMe } from '@/lib/useMe';

export default function AdminUsersPage() {
  const me = useMe()!;
  return <Users meId={me.id} />;
}
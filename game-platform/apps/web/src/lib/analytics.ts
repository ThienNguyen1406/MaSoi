'use client';
import { api } from './api';

export function trackEvent(
  eventType:
    | 'game_opened'
    | 'game_loaded'
    | 'game_started'
    | 'match_completed'
    | 'match_abandoned'
    | 'invite_sent'
    | 'invite_accepted'
    | 'share_clicked'
    | 'reward_claimed'
    | 'page_view',
  data: { gameCode?: string; roomId?: string; meta?: Record<string, unknown> } = {},
) {
  void api('/analytics/events', {
    method: 'POST',
    noAuthRedirect: true,
    body: { eventType, gameCode: data.gameCode, roomId: data.roomId, meta: data.meta },
  }).catch(() => {});
}

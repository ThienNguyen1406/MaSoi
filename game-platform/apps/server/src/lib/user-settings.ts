export type ProfileVisibility = 'PUBLIC' | 'FRIENDS' | 'PRIVATE';
export type NotificationCategory = 'social' | 'invites' | 'competition' | 'rewards' | 'activity';

export interface UserSettings {
  showPresence: boolean;
  showCurrentRoom: boolean;
  profileVisibility: ProfileVisibility;
  allowFriendRequests: boolean;
  allowChallenges: boolean;
  notificationPrefs: Record<NotificationCategory, boolean>;
}

export const DEFAULT_NOTIFICATION_PREFS: Record<NotificationCategory, boolean> = {
  social: true,
  invites: true,
  competition: true,
  rewards: true,
  activity: true,
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  showPresence: true,
  showCurrentRoom: true,
  profileVisibility: 'PUBLIC',
  allowFriendRequests: true,
  allowChallenges: true,
  notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
};

export async function getUserSettings(db: D1Database, userId: string): Promise<UserSettings> {
  try {
    const row = await db
      .prepare(
        `SELECT show_presence AS showPresence, show_current_room AS showCurrentRoom,
                profile_visibility AS profileVisibility, allow_friend_requests AS allowFriendRequests,
                allow_challenges AS allowChallenges, notification_prefs_json AS notificationPrefsJson
         FROM user_settings WHERE user_id = ?1`,
      )
      .bind(userId)
      .first<{
        showPresence: number;
        showCurrentRoom: number;
        profileVisibility: ProfileVisibility;
        allowFriendRequests: number;
        allowChallenges: number;
        notificationPrefsJson: string;
      }>();
    if (!row) return { ...DEFAULT_USER_SETTINGS, notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS } };
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(row.notificationPrefsJson || '{}');
    } catch {
      parsed = {};
    }
    return {
      showPresence: Boolean(row.showPresence),
      showCurrentRoom: Boolean(row.showCurrentRoom),
      profileVisibility: row.profileVisibility || 'PUBLIC',
      allowFriendRequests: Boolean(row.allowFriendRequests),
      allowChallenges: Boolean(row.allowChallenges),
      notificationPrefs: {
        social: parsed.social !== false,
        invites: parsed.invites !== false,
        competition: parsed.competition !== false,
        rewards: parsed.rewards !== false,
        activity: parsed.activity !== false,
      },
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS, notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS } };
  }
}

export async function updateUserSettings(
  db: D1Database,
  userId: string,
  patch: Partial<{
    showPresence: boolean;
    showCurrentRoom: boolean;
    profileVisibility: ProfileVisibility;
    allowFriendRequests: boolean;
    allowChallenges: boolean;
    notificationPrefs: Partial<Record<NotificationCategory, boolean>>;
  }>,
  now: number,
): Promise<UserSettings> {
  const cur = await getUserSettings(db, userId);
  const next: UserSettings = {
    showPresence: patch.showPresence ?? cur.showPresence,
    showCurrentRoom: patch.showCurrentRoom ?? cur.showCurrentRoom,
    profileVisibility: patch.profileVisibility ?? cur.profileVisibility,
    allowFriendRequests: patch.allowFriendRequests ?? cur.allowFriendRequests,
    allowChallenges: patch.allowChallenges ?? cur.allowChallenges,
    notificationPrefs: {
      ...cur.notificationPrefs,
      ...(patch.notificationPrefs ?? {}),
    },
  };
  await db
    .prepare(
      `INSERT INTO user_settings (
         user_id, show_presence, show_current_room, profile_visibility,
         allow_friend_requests, allow_challenges, notification_prefs_json, updated_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT(user_id) DO UPDATE SET
         show_presence = ?2, show_current_room = ?3, profile_visibility = ?4,
         allow_friend_requests = ?5, allow_challenges = ?6, notification_prefs_json = ?7, updated_at = ?8`,
    )
    .bind(
      userId,
      next.showPresence ? 1 : 0,
      next.showCurrentRoom ? 1 : 0,
      next.profileVisibility,
      next.allowFriendRequests ? 1 : 0,
      next.allowChallenges ? 1 : 0,
      JSON.stringify(next.notificationPrefs),
      now,
    )
    .run();
  return next;
}

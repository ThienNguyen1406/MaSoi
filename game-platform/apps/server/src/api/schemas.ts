import { z } from 'zod';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
export const username = z.string().regex(/^[a-zA-Z0-9_]{3,20}$/, 'Tên đăng nhập 3–20 ký tự chữ, số hoặc _');
export const password = z.string().min(8, 'Mật khẩu ít nhất 8 ký tự').max(128);
export const displayName = trimmed(1, 30);

export const registerBody = z.object({ username, password, displayName, email: z.email().max(254).optional() });
export const loginBody = z.object({ username: z.string().max(20), password: z.string().max(128) });
export const guestBody = z.object({ displayName });
export const linkGuestBody = z.object({ username, password, displayName: displayName.optional(), email: z.email().max(254).optional() });

const settings = z.record(z.string(), z.unknown()).default({});
export const createRoomBody = z.object({
  gameCode: z.string().max(32),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PUBLIC'),
  accessMode: z.enum(['PUBLIC', 'PRIVATE', 'FRIENDS_ONLY', 'INVITE_ONLY']).optional(),
  password: z.string().min(1).max(32).optional(),
  maxPlayers: z.number().int(),
  settings,
});
export const quickMatchBody = z.object({ gameCode: z.string().max(32) });
export const roomSettingsBody = z.object({ settings, maxPlayers: z.number().int().optional() });
export const joinTicketBody = z
  .object({
    asSpectator: z.boolean().optional(),
    password: z.string().max(32).optional(),
  })
  .default({});

export const reportBody = z
  .object({
    targetUserId: z.string().max(64).optional(),
    roomId: z.string().max(64).optional(),
    category: z.enum(['CHEAT', 'ABUSE', 'SPAM', 'OTHER']),
    description: z.string().trim().max(500).optional(),
  });
export const reportStatus = z.enum(['OPEN', 'RESOLVED', 'DISMISSED']);
export const reportPatchBody = z.object({ status: reportStatus });
export const banBody = z.object({ reason: trimmed(1, 200), days: z.number().int().min(1).max(3650).optional() });
export const gamePatchBody = z.object({ enabled: z.boolean() });
export const adminUserQuery = z.string().trim().min(1).max(30).optional();
export const purgeGuestsBody = z.object({ expiredOnly: z.boolean().default(true) });
export const forgotPasswordBody = z.object({ login: z.string().trim().min(3).max(254) });
export const resetPasswordBody = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Link không hợp lệ'), password });
export const profilePatchBody = z.object({
  displayName: displayName.optional(),
  bio: z.string().trim().max(200).optional(),
  /** '' removes the email. Changing it needs currentPassword (stops a stolen session from taking over password resets). */
  email: z.union([z.email().max(254), z.literal('')]).optional(),
  currentPassword: z.string().max(128).optional(),
});
export const changePasswordBody = z.object({ currentPassword: z.string().max(128), newPassword: password });

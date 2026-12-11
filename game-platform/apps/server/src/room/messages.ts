/** Runtime validation of untrusted client WebSocket messages (protocol v1). */
import { z } from 'zod';
import { MAX_CHAT_LENGTH, MAX_CLIENT_MESSAGE_BYTES, type ClientMessage } from '@gp/shared';

const base = { v: z.literal(1), requestId: z.string().min(1).max(64) };
const empty = z.object({}).optional().transform(() => ({}) as Record<string, never>);

const schema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('room.ready'), payload: z.object({ ready: z.boolean() }) }),
  z.object({ ...base, type: z.literal('room.start'), payload: empty }),
  z.object({ ...base, type: z.literal('room.leave'), payload: empty }),
  z.object({ ...base, type: z.literal('room.kick'), payload: z.object({ targetUserId: z.string().min(1).max(64) }) }),
  z.object({ ...base, type: z.literal('room.transfer_host'), payload: z.object({ targetUserId: z.string().min(1).max(64) }) }),
  z.object({ ...base, type: z.literal('room.rematch'), payload: z.object({ instant: z.boolean().optional() }).optional().transform((v) => v ?? {}) }),
  z.object({ ...base, type: z.literal('game.action'), payload: z.object({ action: z.unknown() }), clientStateVersion: z.number().int().optional() }),
  z.object({
    ...base,
    type: z.literal('chat.send'),
    payload: z.object({ text: z.string().max(MAX_CHAT_LENGTH * 4), channel: z.string().regex(/^[a-z0-9_-]{1,32}$/).optional() }),
  }),
  z.object({ ...base, type: z.literal('room.reaction'), payload: z.object({ emoji: z.string().min(1).max(16) }) }),
  z.object({ ...base, type: z.literal('ping'), payload: empty }),
]);

export type ParseResult = { ok: true; msg: ClientMessage } | { ok: false; code: 'TOO_LARGE' | 'BAD_MESSAGE'; requestId?: string };

export function parseClientMessage(raw: string | ArrayBuffer): ParseResult {
  if (typeof raw !== 'string') return { ok: false, code: 'BAD_MESSAGE' };
  if (new TextEncoder().encode(raw).byteLength > MAX_CLIENT_MESSAGE_BYTES) return { ok: false, code: 'TOO_LARGE' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'BAD_MESSAGE' };
  }
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, msg: r.data as ClientMessage };
  const rid = (data as { requestId?: unknown } | null)?.requestId;
  return { ok: false, code: 'BAD_MESSAGE', requestId: typeof rid === 'string' ? rid.slice(0, 64) : undefined };
}

/** Trimmed chat text, or null if empty / too long. */
export function cleanChat(text: string): string | null {
  const t = text.trim();
  return t.length >= 1 && t.length <= MAX_CHAT_LENGTH ? t : null;
}

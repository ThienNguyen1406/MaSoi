/**
 * WebSocket protocol v1 (docs/API_SPEC.md §5). Client sends intents only; server sends projections.
 * URL: wss://<host>/ws/rooms/<roomId>?ticket=<join ticket>  (ticket: short-lived, single-use, from POST /api/v1/rooms/:roomId/join-ticket)
 */
export const PROTOCOL_VERSION = 1;
export const MAX_CLIENT_MESSAGE_BYTES = 4096;
export const MAX_CHAT_LENGTH = 300;

export type RoomStatus = 'WAITING' | 'PLAYING' | 'FINISHED' | 'CANCELLED' | 'EXPIRED';

export type RoomAccessMode = 'PUBLIC' | 'PRIVATE' | 'FRIENDS_ONLY' | 'INVITE_ONLY';

// ---------- client -> server ----------
export type ClientMessage =
  | { v: 1; requestId: string; type: 'room.ready'; payload: { ready: boolean } }
  | { v: 1; requestId: string; type: 'room.start'; payload: Record<string, never> }
  | { v: 1; requestId: string; type: 'room.leave'; payload: Record<string, never> }
  | { v: 1; requestId: string; type: 'room.kick'; payload: { targetUserId: string } }
  | { v: 1; requestId: string; type: 'room.transfer_host'; payload: { targetUserId: string } }
  | { v: 1; requestId: string; type: 'room.rematch'; payload: { instant?: boolean } }
  | { v: 1; requestId: string; type: 'game.action'; payload: { action: unknown }; clientStateVersion?: number }
  | { v: 1; requestId: string; type: 'chat.send'; payload: { text: string; channel?: string } }
  | { v: 1; requestId: string; type: 'room.reaction'; payload: { emoji: string } }
  | { v: 1; requestId: string; type: 'ping'; payload: Record<string, never> };

// ---------- server -> client ----------
export interface RoomPlayerView {
  userId: string;
  displayName: string;
  seatNo: number;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
}

export interface RoomView {
  roomId: string;
  roomCode: string;
  gameCode: string;
  status: RoomStatus;
  hostUserId: string;
  accessMode?: RoomAccessMode;
  hasPassword?: boolean;
  maxPlayers: number;
  settings: Record<string, unknown>;
  players: RoomPlayerView[];
  spectatorCount: number;
  matchId: string | null;
}

export interface Envelope {
  v: 1;
  roomId: string;
  stateVersion: number;
  serverTime: number;
}

export type ServerMessage =
  | (Envelope & { type: 'room.snapshot'; payload: { room: RoomView; you: { userId: string; role: 'player' | 'spectator' } } })
  | (Envelope & { type: 'room.updated'; payload: { room: RoomView } })
  | (Envelope & { type: 'game.public_state'; payload: { matchId: string; state: unknown; deadline: number | null } })
  | (Envelope & { type: 'game.private_state'; payload: { matchId: string; state: unknown } })
  | (Envelope & { type: 'game.action_accepted'; payload: { requestId: string } })
  | (Envelope & { type: 'game.action_rejected'; payload: { requestId: string; code: string; message: string } })
  | (Envelope & { type: 'match.finished'; payload: { matchId: string; outcome: import('./engine').GameOutcome } })
  | (Envelope & { type: 'chat.message'; payload: { id: string; channel: string; userId: string; displayName: string; text: string; at: number } })
  | (Envelope & { type: 'room.reaction'; payload: { id: string; userId: string; displayName: string; emoji: string; at: number } })
  | (Envelope & { type: 'game.error'; payload: { code: string; message: string; requestId?: string } })
  | (Envelope & { type: 'pong'; payload: Record<string, never> })
  | (Envelope & { type: 'room.closed'; payload: { reason: string } });

/** Join ticket claims (HMAC-signed by the API Worker, verified + replay-checked by the GameRoom DO). */
export interface TicketClaims {
  iss: 'gp-api';
  aud: 'gameroom';
  sub: string; // user id
  room: string; // room id
  name: string; // display name
  role: 'player' | 'spectator';
  jti: string;
  exp: number; // epoch seconds
}

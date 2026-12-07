export interface Env {
  DB: D1Database;
  GAME_ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Comma-separated origins allowed for CORS and WebSocket Origin checks. */
  ALLOWED_ORIGINS: string;
  /** HMAC key for join tickets (API signs, DO verifies). */
  TICKET_SECRET: string;
  /** HMAC/pepper key for sessions. */
  SESSION_SECRET: string;
  /** Resend API key (secret). Unset = no mail; admins still get a reset link to pass on by hand. */
  RESEND_API_KEY?: string;
  /** Sender, e.g. "Cổng Game Làng Béo <no-reply@langbeo.click>" (domain verified in Resend). */
  MAIL_FROM?: string;
  /** Set to "0" to reject new guest accounts (existing guests unchanged). */
  GUEST_ENABLED?: string;
}

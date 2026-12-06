import type { RoomView } from '@gp/shared';

/**
 * Contract between the room page (web agent) and each game's board UI (game agents).
 * The board is a pure projection of server state: it never decides legality or outcomes,
 * it only calls sendAction(intent). The server answers with new state or a rejection (shown by the room page).
 */
export interface GameViewProps<Pub = any, Priv = any> {
  room: RoomView;
  myUserId: string;
  /** true when I am a spectator (no seat). */
  spectator: boolean;
  publicState: Pub;
  privateState: Priv | null;
  /** Epoch ms of the next server deadline (clock / phase timer), or null. */
  deadline: number | null;
  /** Server time minus local time, ms; use for countdowns. */
  clockOffset: number;
  sendAction: (action: unknown) => void;
}

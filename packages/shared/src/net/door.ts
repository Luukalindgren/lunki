/**
 * Huoneen ovi WebSocketin yli (Slopfest, docs/julkaisu.md). Colyseus varaa
 * paikan huoneesta HTTP-pyynnöllä (/matchmake/…), mutta Slopfest välittää
 * pelin palvelimelle vain WebSocket-yhteydet. Silloin asiakas kysyy paikan
 * tämän oven kautta ja yhdistää huoneeseen tavalliseen tapaan.
 *
 * Ovi on palvelimen osoitteen polussa: osoite wss://kone/lunki → ovi
 * wss://kone/lunki/ovi ja huoneet wss://kone/lunki/<prosessi>/<huone>.
 */
export const DOOR_SEGMENT = 'ovi';

/** Ovesta kysyttävät toiminnot: Colyseuksen paikanvaraukset ja terveystarkistus. */
export const DOOR_METHODS = ['create', 'joinById', 'reconnect', 'ping'] as const;
export type DoorMethod = (typeof DOOR_METHODS)[number];

export interface DoorRequest {
  method: DoorMethod;
  /** Huoneen nimi (create) tai tunniste (joinById, reconnect). */
  room?: string;
  options?: Record<string, unknown>;
}

/** Onnistuessa Colyseuksen paikanvaraus (seat), muuten virhekoodi ja viesti. */
export type DoorReply =
  { ok: true; seat?: Record<string, unknown> } | { ok: false; code: number; message: string };

export function isDoorRequest(v: unknown): v is DoorRequest {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  if (!DOOR_METHODS.includes(r.method as DoorMethod)) return false;
  if (r.method !== 'ping' && (typeof r.room !== 'string' || r.room.length > 100)) return false;
  return r.options === undefined || (typeof r.options === 'object' && r.options !== null);
}

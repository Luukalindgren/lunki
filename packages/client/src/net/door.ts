import type { Client, SeatReservation } from '@colyseus/sdk';
import type { DoorMethod, DoorReply, DoorRequest } from '@lunki/shared';
import { DOOR_SEGMENT } from '@lunki/shared';

/**
 * Huoneen ovi (shared/net/door.ts): kun palvelimen osoitteessa on polku
 * (Slopfest: wss://lunkinjarvi.slopfest.dev/lunki), paikka huoneesta kysytään
 * WebSocketilla eikä HTTP:llä. Ilman polkua palauttaa null.
 */
export function doorUrl(server: string): string | null {
  try {
    const url = new URL(server);
    const path = url.pathname.replace(/\/+$/, '');
    if (!path) return null;
    url.pathname = `${path}/${DOOR_SEGMENT}`;
    url.search = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** Virhe ovelta: sama muoto kuin Colyseuksen paikanvarauksen virheellä. */
export class DoorError extends Error {
  constructor(
    message: string,
    public code: number,
  ) {
    super(message);
    this.name = 'MatchMakeError';
  }
}

/**
 * Ovelle ei saatu yhteyttä tai vastausta ajassa: palvelin on kiinni tai ei
 * vastaa. Eri asia kuin ovelta tullut virhe (DoorError).
 */
export class DoorUnreachable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DoorUnreachable';
  }
}

/** Yksi kysymys ovelle. Hylkää, jos yhteys ei aukea tai vastausta ei tule ajassa. */
export function askDoor(url: string, request: DoorRequest, timeoutMs = 10_000): Promise<DoorReply> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      reject(new DoorUnreachable(e instanceof Error ? e.message : String(e)));
      return;
    }
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ei vielä auki
      }
      fn();
    };
    const timer = setTimeout(
      () => finish(() => reject(new DoorUnreachable('door timeout'))),
      timeoutMs,
    );
    ws.onopen = () => ws.send(JSON.stringify(request));
    ws.onmessage = (e) =>
      finish(() => {
        try {
          resolve(JSON.parse(String(e.data)) as DoorReply);
        } catch {
          reject(new Error('door reply'));
        }
      });
    ws.onerror = () => finish(() => reject(new DoorUnreachable('door closed')));
    ws.onclose = () => finish(() => reject(new DoorUnreachable('door closed')));
  });
}

/** Vastaako ovi (terveystarkistus ilman HTTP:tä). */
export async function doorOpen(url: string, timeoutMs: number): Promise<boolean> {
  try {
    return (await askDoor(url, { method: 'ping' }, timeoutMs)).ok;
  } catch {
    return false;
  }
}

/**
 * Vaihtaa asiakkaan paikanvarauksen oveen. Huoneeseen yhdistäminen
 * (consumeSeatReservation) on Colyseuksen oma, joten muu peli ei näe eroa.
 */
export function useDoor(client: Client, url: string): void {
  const c = client as unknown as {
    createMatchMakeRequest: (
      method: DoorMethod,
      room: string,
      options?: Record<string, unknown>,
      rootSchema?: unknown,
    ) => Promise<unknown>;
  };
  c.createMatchMakeRequest = async (method, room, options = {}, rootSchema) => {
    const reply = await askDoor(url, { method, room, options });
    if (!reply.ok) throw new DoorError(reply.message, reply.code);
    const seat = reply.seat as unknown as SeatReservation;
    // Kuten Colyseuksen oma pyyntö: palaaja kertoo tunnisteensa huoneelle.
    if (method === 'reconnect') seat.reconnectionToken = options.reconnectionToken as string;
    return client.consumeSeatReservation(seat, rootSchema as never);
  };
}

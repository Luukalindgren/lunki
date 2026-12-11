import { Client } from '@colyseus/sdk';
import type { Server } from '@colyseus/core';
import { DOOR_SEGMENT, PROTOCOL_VERSION, ROOM_NAME, type DoorReply } from '@lunki/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDoor } from './door';
import { createServer } from './server';

const PORT = 37000 + Math.floor(Math.random() * 2000);
const BASE = `ws://localhost:${PORT}/lunki`;
let server: Server;

/** Kysyy ovelta kuten selain (client/src/net/door.ts). */
function ask(request: unknown): Promise<DoorReply> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE}/${DOOR_SEGMENT}`);
    ws.onopen = () => ws.send(JSON.stringify(request));
    ws.onmessage = (e) => resolve(JSON.parse(String(e.data)) as DoorReply);
    ws.onerror = () => reject(new Error('ovi kiinni'));
  });
}

const opts = (name: string) => ({ name, playerId: name, protocol: PROTOCOL_VERSION });

beforeAll(async () => {
  server = createServer();
  await server.listen(PORT);
  openDoor(server.transport.server!, '/lunki');
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe('huoneen ovi WebSocketin yli (Slopfest)', () => {
  it('vastaa terveystarkistukseen', async () => {
    expect(await ask({ method: 'ping' })).toEqual({ ok: true });
  });

  it('luo huoneen ja päästää toisen pelaajan koodilla samaan huoneeseen', async () => {
    const sdk = new Client(BASE);
    const created = await ask({ method: 'create', room: ROOM_NAME, options: opts('A') });
    expect(created.ok).toBe(true);
    const host = await sdk.consumeSeatReservation((created as unknown as { seat: never }).seat);
    const joined = await ask({ method: 'joinById', room: host.roomId, options: opts('B') });
    expect(joined.ok).toBe(true);
    const guest = await sdk.consumeSeatReservation((joined as unknown as { seat: never }).seat);
    expect(guest.roomId).toBe(host.roomId);
    await guest.leave();
    await host.leave();
  });

  it('kertoo virheen, kun huonetta ei ole, ja hylkää oudon pyynnön', async () => {
    const missing = await ask({ method: 'joinById', room: 'XXXX', options: opts('C') });
    expect(missing.ok).toBe(false);
    expect(await ask({ method: 'remoteRoomCall', room: 'x' })).toMatchObject({
      ok: false,
      code: 400,
    });
  });
});

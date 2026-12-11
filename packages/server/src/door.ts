import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { createAuthContext, matchMaker } from '@colyseus/core';
import { DOOR_SEGMENT, isDoorRequest, type DoorReply } from '@lunki/shared';
import { WebSocketServer, type WebSocket } from 'ws';

type UpgradeListener = (req: IncomingMessage, socket: Duplex, head: Buffer) => void;

/** Ovesta saa kysyä näin monta paikkaa minuutissa (koko palvelin), huoneita luoda vähemmän. */
export const DOOR_LIMITS = { create: 30, all: 300 };

/** Paikanvaraus odottaa pyyntöä näin kauan, sitten ovi suljetaan. */
const REQUEST_TIMEOUT_MS = 10_000;

function limiter(now: () => number) {
  let start = 0;
  let create = 0;
  let all = 0;
  return (method: string): boolean => {
    const t = now();
    if (t - start > 60_000) {
      start = t;
      create = 0;
      all = 0;
    }
    if (++all > DOOR_LIMITS.all) return false;
    return method !== 'create' || ++create <= DOOR_LIMITS.create;
  };
}

/**
 * Avaa huoneen oven polkuun `<prefix>/ovi` (shared/net/door.ts). Muut
 * WebSocket-yhteydet menevät Colyseukselle kuten ennenkin: sen huonepolku
 * lukee vain kaksi viimeistä osaa, joten etuliite ei haittaa.
 */
export function openDoor(server: HttpServer, prefix: string, now = () => Date.now()): void {
  const doorPath = `${prefix.replace(/\/$/, '')}/${DOOR_SEGMENT}`;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  const allow = limiter(now);
  const others = server.listeners('upgrade') as UpgradeListener[];
  server.removeAllListeners('upgrade');
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path !== doorPath) {
      others.forEach((l) => l.call(server, req, socket, head));
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => answer(ws, req, allow));
  });
}

function answer(ws: WebSocket, req: IncomingMessage, allow: (method: string) => boolean): void {
  const timer = setTimeout(() => ws.close(), REQUEST_TIMEOUT_MS);
  const reply = (r: DoorReply) => {
    clearTimeout(timer);
    ws.send(JSON.stringify(r), () => ws.close());
  };
  ws.on('error', () => clearTimeout(timer));
  ws.once('message', async (data) => {
    let msg: unknown;
    try {
      msg = JSON.parse(String(data));
    } catch {
      msg = null;
    }
    if (!isDoorRequest(msg)) return reply({ ok: false, code: 400, message: 'bad request' });
    if (msg.method === 'ping') return reply({ ok: true });
    if (!allow(msg.method)) return reply({ ok: false, code: 429, message: 'too many requests' });
    if (matchMaker.state === matchMaker.MatchMakerState.SHUTTING_DOWN)
      return reply({ ok: false, code: 503, message: 'shutting down' });
    try {
      const seat = await matchMaker.controller.invokeMethod(
        msg.method,
        msg.room!,
        (msg.options ?? {}) as matchMaker.ClientOptions,
        createAuthContext({
          headers: req.headers as Record<string, string | undefined>,
          remoteAddress: req.socket.remoteAddress,
          req,
        }),
      );
      reply({ ok: true, seat: seat as unknown as Record<string, unknown> });
    } catch (e) {
      const err = e as { code?: number; message?: string };
      reply({ ok: false, code: err.code ?? 500, message: err.message ?? 'error' });
    }
  });
}

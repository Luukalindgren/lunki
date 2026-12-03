import { Client, type Room } from '@colyseus/sdk';
import { matchMaker, type Server } from '@colyseus/core';
import {
  ClientMsg,
  ICE,
  ICE_BREAK,
  ICE_CRACK,
  ICE_PROTOCOL,
  JoinRefusal,
  LureStage,
  LUNKINJARVI,
  PROTOCOL_VERSION,
  ROOM_NAME,
  SLED_CRAFT,
  SLED_ROW,
  ServerMsg,
  WaterBody,
  createTube,
  distance,
  drillSpot,
  encodeInputs,
  fishHome,
  findOpenWaterPoint,
  isBotId,
  isCrack,
  type Crack,
  type CrackEvent,
  type Driller,
  type FishPopulation,
  type IceFallMessage,
  type RoomError,
  type TubeState,
  type Vec2,
  type WeakSpot,
} from '@lunki/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open';
import { FeedbackStore } from '../feedback/store';
import { RecordStore } from '../records/store';
import { createServer } from '../server';
import { craftOf, type Sim } from './simulation';

const PORT = 33000 + Math.floor(Math.random() * 2000);
let server: Server;

const sdk = () => new Client(`ws://localhost:${PORT}`);
const opts = (name: string, protocol = PROTOCOL_VERSION) => ({ name, playerId: name, protocol });

async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('aikakatkaisu');
    await new Promise((r) => setTimeout(r, 10));
  }
}

interface P {
  name: string;
  ready: boolean;
  x: number;
  y: number;
  heading: number;
  stamina: number;
  drill: number;
  lureStage: number;
  boat: number;
  capsizedUntil: number;
  outUntil: number;
}
type IceState = {
  phase: string;
  clock: number;
  settings: { season: string; bots: string };
  players: Map<string, P>;
  holes: { length: number; at(i: number): Vec2 | undefined };
};
const state = (room: Room) => room.state as unknown as IceState;
const me = (room: Room) => state(room).players.get(room.sessionId)!;
const entries = (room: Room): [string, P][] => [...(state(room).players?.entries() ?? [])];

/** Huoneen sisäinen tila: testi asettaa kelkan paikan ja jään vaarat itse. */
interface Inner {
  sims: Map<string, Sim & { driller?: Driller }>;
  iceHoles: Vec2[];
  stock: FishPopulation | null;
  weakIce: WeakSpot[];
  crackEvents: CrackEvent[];
  nextCrack: number;
  state: { clock: number; phase: string };
}
const inner = (room: Room) => matchMaker.getLocalRoomById(room.roomId) as unknown as Inner;

const water = new WaterBody(LUNKINJARVI);
/** Avointa jäätä keskellä selkää, kaukana lähtöpaikoista. */
const OPEN = findOpenWaterPoint(water, LUNKINJARVI.bounds);

/** Talvikisa käyntiin kahdella pelaajalla; sää tyyni, ellei toisin pyydetä. */
async function winterRace(settings: Record<string, unknown> = {}) {
  const host = await sdk().create(ROOM_NAME, {
    ...opts('A'),
    testTiming: { countdown: 0.1, duration: 60 },
  });
  const guest = await sdk().joinById(host.roomId, opts('B'));
  await until(() => entries(host).length === 2);
  host.send(ClientMsg.settings, { season: 'winter', weather: 'calm', ...settings });
  await until(() => state(guest).settings.season === 'winter');
  guest.send(ClientMsg.ready, true);
  await until(() => entries(host).every(([, p]) => p.name === 'A' || p.ready));
  host.send(ClientMsg.start);
  await until(() => state(host).phase === 'playing' && state(guest).phase === 'playing');
  return { host, guest, room: inner(host) };
}

/** Pitää ison napin pohjassa (tai irti), kunnes ehto täyttyy: kolme syötettä kerrallaan. */
async function hold(
  room: Room,
  main: boolean,
  cond: () => boolean,
  ms = 4000,
  lure: number[] = [0, 0, 0],
): Promise<void> {
  let seq = (room as unknown as { seq?: number }).seq ?? 0;
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('aikakatkaisu');
    const list = [1, 2, 3].map(() => ({
      seq: ++seq,
      kick: 0,
      turn: 0,
      sprint: false,
      ...(main && { main }),
    }));
    room.send(ClientMsg.input, { i: encodeInputs(list), l: lure });
    (room as unknown as { seq?: number }).seq = seq;
    await new Promise((r) => setTimeout(r, 30));
  }
}

let records: RecordStore;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  records = new RecordStore(db);
  server = createServer({ records, feedback: new FeedbackStore(db) });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe('talvi ja pilkki huoneessa (#140)', () => {
  it('kaikilla on potkukelkka, ja iso nappi kairaa yhteisen avannon', async () => {
    const { host, guest, room } = await winterRace();
    const sim = room.sims.get(host.sessionId)!;
    expect(craftOf(sim)).toBe(SLED_CRAFT);
    expect(craftOf(room.sims.get(guest.sessionId)!)).toBe(SLED_CRAFT);

    sim.tube = createTube(OPEN, 0);
    const spot = drillSpot(OPEN, 0);
    let rejected = 0;
    host.onMessage(ServerMsg.castRejected, () => rejected++);
    // Ilman avantoa pilkkiä ei voi laskea.
    host.send(ClientMsg.splash, spot);
    await until(() => rejected === 1);
    expect(sim.splashed).toBe(false);

    // Kairaus näkyy toiselle pelaajalle edistymisenä (1 + osuus).
    await hold(host, true, () => state(guest).players.get(host.sessionId)!.drill > 1);
    expect(state(guest).holes.length).toBe(0);
    // Nappi irti: kairaus jää kesken eikä etene.
    await hold(host, false, () => !sim.driller!.working);
    const paused = sim.driller!.drill!.progress;
    await hold(host, false, () => false, 150).catch(() => undefined);
    expect(sim.driller!.drill!.progress).toBe(paused);
    expect(state(guest).players.get(host.sessionId)!.drill).toBeCloseTo(1 + paused, 3);
    // Uusi painallus jatkaa samaa reikää; testi kelaa loppuun asti.
    await hold(host, true, () => sim.driller!.working);
    sim.driller!.drill!.progress = 0.97;
    await hold(host, true, () => state(guest).holes.length === 1);
    const hole = state(guest).holes.at(0)!;
    expect(distance(hole, spot)).toBeLessThan(0.02);
    expect(room.iceHoles).toHaveLength(1);
    await until(() => me(host).drill === 0);
    // Kairaus vie kuntoa, ja kelkka pysyy paikallaan.
    expect(me(host).stamina).toBeLessThan(1);
    expect(distance(me(host), OPEN)).toBeLessThan(0.01);

    // Nappi pohjassa avannon ääressä ei kairaa toista reikää viereen.
    await hold(host, true, () => false, 200).catch(() => undefined);
    expect(state(host).holes.length).toBe(1);

    // Avannolle pilkin saa laskea; kaukana oleva ei voi käyttää sitä.
    host.send(ClientMsg.splash, { x: hole.x, y: hole.y });
    await until(() => sim.splashed);
    expect(rejected).toBe(1);
    let far = 0;
    guest.onMessage(ServerMsg.castRejected, () => far++);
    guest.send(ClientMsg.splash, { x: hole.x, y: hole.y });
    await until(() => far === 1);

    // Avannot ovat kaikkien: toinen pelaaja pilkkii samasta reiästä.
    const other = room.sims.get(guest.sessionId)!;
    other.tube = createTube({ x: OPEN.x + 2 * ICE.holeAhead, y: OPEN.y }, Math.PI);
    guest.send(ClientMsg.splash, { x: hole.x, y: hole.y });
    await until(() => other.splashed);
    // Kaksi siimaa samassa avannossa ei sotkeudu, vaikka kumpikin kelaa.
    const line = (r: Room) => r.send(ClientMsg.input, { i: [], l: [hole.x, hole.y, 2, 1] });
    for (let k = 0; k < 6; k++) {
      line(host);
      line(guest);
      await new Promise((r) => setTimeout(r, 40));
    }
    expect((me(host) as P & { tangledWith: string }).tangledWith).toBe('');
    await guest.leave();
    await host.leave();
  });

  it('heti laskettu pilkki ei jätä palvelimen kairausta kesken', async () => {
    // Hitaalla laitteella tai yhteydellä selaimen askeleet ovat palvelinta
    // edellä: oma avanto on jo valmis ja pilkki vedessä, kun palvelin vielä
    // kairaa. Nappi on pohjassa kuittaukseen asti, ja avanto valmistuu.
    const { host, guest, room } = await winterRace();
    const sim = room.sims.get(host.sessionId)!;
    sim.tube = createTube(OPEN, 0);
    const spot = drillSpot(OPEN, 0);
    await hold(host, true, () => sim.driller!.working);
    sim.driller!.drill!.progress = 0.8;
    const inWater = [spot.x, spot.y, LureStage.water, 0];
    await hold(host, true, () => state(host).holes.length === 1, 4000, inWater);
    expect(distance(state(host).holes.at(0)!, spot)).toBeLessThan(0.02);
    // Pilkki vedessä ei silti aloita uutta kairausta toisessa paikassa.
    sim.tube = createTube({ x: OPEN.x + 5, y: OPEN.y }, 0);
    await hold(host, false, () => !sim.mainHeld, 4000, inWater);
    const seq = sim.inputs.lastSeq;
    await hold(host, true, () => sim.inputs.lastSeq >= seq + 12, 4000, inWater);
    expect(sim.driller!.drill).toBeNull();
    await host.leave();
    await guest.leave();
  });

  it('avannosta nostettu kala kirjataan kisaan', async () => {
    const { host, guest, room } = await winterRace();
    const stock = room.stock!;
    // Ahven kotipaikallaan: kelkka sen viereen ja avanto kohdalle.
    const slot = stock.fish.findIndex((f) => f.species === 'perch');
    const home = fishHome(stock, slot, 0)!;
    const sim = room.sims.get(host.sessionId)!;
    sim.tube = createTube({ x: home.x - ICE.holeAhead, y: home.y }, 0);
    await hold(host, true, () => sim.driller!.working);
    sim.driller!.drill!.progress = 0.97;
    await hold(host, true, () => state(guest).holes.length === 1);
    const hole = state(guest).holes.at(0)!;
    const at = { x: hole.x, y: hole.y };
    const fish = { slot, gen: 0 };
    type Catches = { length: number; at(i: number): { angler: string; species: string } };
    const catches = () => (state(guest) as unknown as { catches: Catches }).catches;
    // Ilman pilkin laskua saalis ei kelpaa.
    host.send(ClientMsg.input, { i: [], l: [at.x, at.y, 3] });
    host.send(ClientMsg.catch, { species: 'perch', name: 'Ahven', weight: 0.3, fish });
    host.send(ClientMsg.input, { i: [], l: [at.x, at.y, 0] });
    // Avovesivarusteet ovat tilassa; pilkki kulkee varusteviestissä.
    host.send(ClientMsg.tackle, { method: 'fly', iceLure: 'mormyshka', line: 'thin' });
    // Lasku avantoon, tärppi avannon alla ja nosto.
    host.send(ClientMsg.splash, at);
    host.send(ClientMsg.input, { i: [], l: [at.x, at.y, 2] });
    host.send(ClientMsg.input, { i: [], l: [at.x, at.y, 3] });
    host.send(ClientMsg.catch, { species: 'perch', name: 'Ahven', weight: 0.3, fish });
    await until(() => catches().length === 1);
    expect(catches().at(0)).toMatchObject({ angler: 'A', species: 'perch' });
    // Ennätys kertoo pilkin eikä tilan avovesitapaa.
    const perch = () => Object.values(records.board()).flatMap((d) => d?.perch ?? []);
    await until(() => perch().length === 1);
    const record = perch()[0]!;
    expect(record).toMatchObject({ season: 'winter', method: 'ice', iceLure: 'mormyshka' });
    expect(record.line).toBe('thin');
    expect(record.fly).toBeUndefined();
    expect(record.lure).toBeUndefined();
    await guest.leave();
    await host.leave();
  });

  it('lähtölaskennassa nappi ei kairaa, ja uusi kisa alkaa ehjältä jäältä', async () => {
    const host = await sdk().create(ROOM_NAME, {
      ...opts('A'),
      testTiming: { countdown: 0.6, duration: 3 },
    });
    await until(() => entries(host).length === 1);
    host.send(ClientMsg.settings, { season: 'winter', weather: 'calm' });
    await until(() => state(host).settings.season === 'winter');
    host.send(ClientMsg.start);
    await until(() => state(host).phase === 'countdown');
    const room = inner(host);
    const sim = room.sims.get(host.sessionId)!;
    sim.tube = createTube(OPEN, 0);
    // Laskennan aikana pohjassa pidetty nappi ei kairaa...
    await hold(host, true, () => sim.inputs.lastSeq >= 6);
    expect(room.state.phase).toBe('countdown');
    expect(sim.driller!.drill).toBeNull();
    // ...mutta kairaa heti kisan alkaessa, kuten selaimessa: selain voi olla
    // laskennassa askeleen palvelinta edellä, eikä painallus saa hukkua.
    await hold(host, true, () => sim.driller!.working);
    expect(room.state.phase).toBe('playing');
    sim.driller!.drill!.progress = 0.97;
    await hold(host, true, () => state(host).holes.length === 1);
    await until(() => state(host).phase === 'finished', 15_000);
    host.send(ClientMsg.restart);
    await until(() => state(host).phase === 'lobby' && state(host).holes.length === 0);
    expect(room.iceHoles).toHaveLength(0);
    await host.leave();
  }, 30_000);

  it('heikko jää pettää: sama rangaistus kuin kaatumisesta, ja kaikki kuulevat aukon', async () => {
    const { host, guest, room } = await winterRace({ capsizePenalty: 'time-out' });
    const spot: WeakSpot = { pos: OPEN, r: 3 };
    room.weakIce = [spot];
    const sim = room.sims.get(host.sessionId)!;
    // Ensin kantavalle jäälle laikun viereen, sitten laikulle.
    sim.tube = createTube({ x: OPEN.x + 8, y: OPEN.y }, Math.PI);
    await hold(host, false, () => Math.abs(me(host).x - (OPEN.x + 8)) < 0.01);
    const falls: IceFallMessage[] = [];
    guest.onMessage(ServerMsg.iceFall, (m: IceFallMessage) => falls.push(m));
    sim.tube = createTube({ x: OPEN.x + 1, y: OPEN.y }, Math.PI);
    await until(() => falls.length === 1);
    expect(falls[0]!.falls).toHaveLength(1);
    const fall = falls[0]!.falls[0]!;
    expect(fall.id).toBe(host.sessionId);
    expect(distance(fall, OPEN)).toBeCloseTo(spot.r - ICE_BREAK.hole, 1);

    await until(() => me(host).capsizedUntil > 0);
    expect(me(host).outUntil).toBeGreaterThan(room.state.clock);
    expect(me(guest).capsizedUntil).toBe(0);
    // Ylös kömmitään kantavalle jäälle laikun ulkopuolelle.
    expect(distance(sim.tube.pos, OPEN)).toBeCloseTo(spot.r + ICE_BREAK.out, 1);
    expect(water.isWater(sim.tube.pos)).toBe(true);
    // Sama aukko ei pudota toista kertaa.
    await new Promise((r) => setTimeout(r, 100));
    expect(falls).toHaveLength(1);
    await guest.leave();
    await host.leave();
  });

  it('railo paukahtaa kaikille, pudottaa kohdalle jääneen ja kerrotaan liittyvälle', async () => {
    const { host, guest, room } = await winterRace();
    const cracks: Crack[] = [];
    guest.onMessage(ServerMsg.crack, (m: Crack) => cracks.push(m));
    const falls: IceFallMessage[] = [];
    guest.onMessage(ServerMsg.iceFall, (m: IceFallMessage) => falls.push(m));
    // Molemmat samaan kohtaan selälle: railo repeää heidän lähelleen.
    const tubes = (): TubeState[] => [host, guest].map((r) => room.sims.get(r.sessionId)!.tube);
    room.sims.get(host.sessionId)!.tube = createTube(OPEN, 0);
    room.sims.get(guest.sessionId)!.tube = createTube({ x: OPEN.x + 1, y: OPEN.y }, 0);
    // Varoitusaika on jo kulunut: paukahdus tulee heti ja railo aukeaa pian.
    // Odotukset eivät saa nojata kellon ja seinäajan tahtiin (kuormitettu CI).
    const t = room.state.clock + 1.5;
    room.crackEvents = [{ t, seed: 7 }];
    room.nextCrack = 0;
    await until(() => cracks.length === 1);
    const crack = cracks[0]!;
    expect(isCrack(crack)).toBe(true);
    expect(crack.t).toBeCloseTo(t, 3);
    // Paikka ratkesi paukkuhetkellä pilkkijöiden lähelle.
    const near = Math.min(...tubes().map((tube) => distance(tube.pos, crack.at)));
    expect(near).toBeLessThan(ICE_CRACK.pass + ICE_CRACK.lead[1] + 2);

    // Kesken kisan liittyvä saa auki olevan railon.
    const late = sdk();
    const got: Crack[] = [];
    const joined = await late.joinById(host.roomId, opts('C'));
    joined.onMessage(ServerMsg.crack, (m: Crack) => got.push(m));
    await until(() => got.length === 1);
    expect(got[0]).toEqual(crack);
    expect(craftOf(room.sims.get(joined.sessionId)!)).toBe(SLED_CRAFT);

    // Railon alkukohdassa seisova putoaa, kun repeämä on auki.
    room.sims.get(host.sessionId)!.tube = createTube(crack.at, 0);
    await until(() => falls.length === 1, 10_000);
    expect(falls[0]!.falls.map((f) => f.id)).toEqual([host.sessionId]);
    await until(() => me(host).capsizedUntil > 0);
    for (const r of [joined, guest, host]) await r.leave();
  }, 20_000);

  it('vanha asiakas ei pääse talvihuoneeseen, eikä talvea valita sen ollessa aulassa', async () => {
    const refusal = (p: Promise<unknown>) =>
      p.then(
        () => 'liittyi',
        (e: unknown) => (e instanceof Error ? e.message : String(e)),
      );
    const host = await sdk().create(ROOM_NAME, opts('A'));
    await until(() => entries(host).length === 1);
    host.send(ClientMsg.settings, { season: 'winter' });
    await until(() => state(host).settings.season === 'winter');
    expect(await refusal(sdk().joinById(host.roomId, opts('O', ICE_PROTOCOL - 1)))).toBe(
      JoinRefusal.outdated,
    );
    // Kesään vanha pääsee, ja sen ollessa aulassa talvi jää valitsematta.
    host.send(ClientMsg.settings, { season: 'summer' });
    await until(() => state(host).settings.season === 'summer');
    const old = await sdk().joinById(host.roomId, opts('O', ICE_PROTOCOL - 1));
    await until(() => entries(host).length === 2);
    const errors: RoomError[] = [];
    host.onMessage(ServerMsg.error, (m: RoomError) => errors.push(m));
    host.send(ClientMsg.settings, { season: 'winter' });
    await until(() => errors.length === 1);
    expect(errors[0]).toEqual({ code: 'outdated-peer', names: ['O'] });
    expect(state(host).settings.season).toBe('summer');
    // Kun vanha lähtee, talvi käy.
    await old.leave();
    await until(() => entries(host).length === 1);
    host.send(ClientMsg.settings, { season: 'winter' });
    await until(() => state(host).settings.season === 'winter');
    await host.leave();
  });

  it('yhteislähtö rannasta: pelaajat ja botit rivissä jäällä rannan edessä', async () => {
    const host = await sdk().create(ROOM_NAME, {
      ...opts('A'),
      maxPlayers: 4,
      testTiming: { countdown: 0.1, duration: 60 },
    });
    const guest = await sdk().joinById(host.roomId, opts('B'));
    await until(() => entries(host).length === 2);
    host.send(ClientMsg.settings, {
      season: 'winter',
      weather: 'calm',
      bots: 'fill',
      inflate: true,
    });
    await until(() => entries(host).length === 4);
    guest.send(ClientMsg.ready, true);
    await until(() => entries(host).every(([, p]) => p.name === 'A' || p.ready));
    host.send(ClientMsg.start);
    await until(() => state(host).phase !== 'lobby');
    const sleds = [...inner(host).sims.values()].map((sim) => sim.tube);
    expect(sleds).toHaveLength(4);
    for (const t of sleds) {
      expect(water.isWater(t.pos)).toBe(true);
      expect(t.shore).toBeUndefined();
      expect(water.closestShorePoint(t.pos)!.distance).toBeLessThan(SLED_ROW.out + 0.5);
      for (const o of sleds) {
        if (o === t) continue;
        expect(distance(o.pos, t.pos)).toBeGreaterThanOrEqual(SLED_ROW.spacing * 0.8);
        expect(distance(o.pos, t.pos)).toBeLessThan(SLED_ROW.spacing * 6);
      }
    }
    await guest.leave();
    await host.leave();
  });

  it('jäällä ei ole veneitä, ja botit kairaavat ja pilkkivät', async () => {
    const host = await sdk().create(ROOM_NAME, {
      ...opts('A'),
      maxPlayers: 4,
      testTiming: { countdown: 0.1, duration: 120 },
    });
    const guest = await sdk().joinById(host.roomId, opts('B'));
    await until(() => entries(host).length === 2);
    const bots = () => entries(host).filter(([id]) => isBotId(id));
    host.send(ClientMsg.settings, { bots: 'fill', weather: 'calm' });
    await until(() => bots().length === 2);
    // Venekunta kesällä: talvi purkaa sen, botit jäävät.
    host.send(ClientMsg.boat, 0);
    await until(() => me(host).boat === 1);
    host.send(ClientMsg.settings, { season: 'winter' });
    await until(() => state(host).settings.season === 'winter');
    expect(bots()).toHaveLength(2);
    expect(me(host).boat).toBe(0);
    // Veneeseen ei pääse talvella.
    host.send(ClientMsg.boat, 0);
    host.send(ClientMsg.settings, { durationMinutes: 30 });
    await until(
      () => (state(host).settings as unknown as { durationMinutes: number }).durationMinutes === 30,
    );
    expect(me(host).boat).toBe(0);

    // Kisassa botilla on kelkka, se kairaa avannon ison napin syötteellä kuten
    // pelaaja, ja avanto on kaikkien: sitten pilkki avantoon.
    guest.send(ClientMsg.ready, true);
    await until(() => entries(host).every(([, p]) => p.name === 'A' || p.ready));
    host.send(ClientMsg.start);
    await until(() => state(host).phase === 'playing');
    const room = inner(host);
    expect(craftOf(room.sims.get(bots()[0]![0])!)).toBe(SLED_CRAFT);
    await until(() => bots().some(([, p]) => p.drill > 1), 15_000);
    await until(() => state(guest).holes.length > 0, 20_000);
    await until(() => bots().some(([, p]) => p.lureStage === LureStage.water), 20_000);
    // Pilkki on avannossa botin edessä.
    const [jigging] = bots().find(([, p]) => p.lureStage === LureStage.water)!;
    const at = room.sims.get(jigging)!.tube;
    const spot = drillSpot(at.pos, at.heading);
    expect(room.iceHoles.some((h) => distance(h, spot) <= ICE.holeReach)).toBe(true);
    await guest.leave();
    await host.leave();
  }, 60_000);
});

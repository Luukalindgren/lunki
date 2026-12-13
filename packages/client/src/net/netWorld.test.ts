import { afterEach, describe, expect, it } from 'vitest';
import { LUNKINJARVI, WaterBody } from '@lunki/shared';
import { setLangForTest } from '../i18n';
import { NetWorld, lerpKickPhase } from './netWorld';
import type { NetSession } from './session';

const player = (name: string, tube: number, fins: number, lure: string) => ({
  name,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  heading: 0,
  angVel: 0,
  kickPhase: 0,
  stamina: 1,
  ack: 0,
  tubeColor: tube,
  finColor: fins,
  shirtColor: fins,
  lineColor: 0xc3cbd2,
  rod: 'medium',
  lure,
  line: 'medium',
  leader: false,
  method: 'spin',
});

/** Kaksi saman selaimen ikkunaa: kummankin oma maailma omasta sessionId:stä. */
const worldFor = (sessionId: string) => {
  const players = new Map([
    ['x', player('X', 0x1c232b, 0x1c232b, 'spoon')],
    ['y', player('Y', 0xeef2f3, 0xeef2f3, 'wobbler')],
  ]);
  const session = { sessionId, room: { state: { players } } } as unknown as NetSession;
  return new NetWorld(session, new WaterBody(LUNKINJARVI));
};

describe('omat tiedot moninpelissä', () => {
  it('värit, varusteet ja nimi tulevat palvelimen tilasta, eivät selaimen muistista', () => {
    const x = worldFor('x');
    const y = worldFor('y');
    expect(x.ownAppearance).toMatchObject({ tube: 0x1c232b, fins: 0x1c232b });
    expect(y.ownAppearance).toMatchObject({ tube: 0xeef2f3, fins: 0xeef2f3 });
    expect(x.ownTackle?.lure).toBe('spoon');
    expect(y.ownTackle?.lure).toBe('wobbler');
    expect(x.ownName).toBe('X');
  });
});

describe('poistuneen ilmoitus', () => {
  afterEach(() => setLangForTest('fi'));

  for (const lang of ['fi', 'en'] as const)
    it(`katkenneen pelaajan nimeen ei jää katkosmerkintää (${lang}, #281)`, () => {
      setLangForTest(lang);
      const players = new Map([
        ['me', { ...player('Minä', 0, 0, 'spoon'), connected: true }],
        ['y', { ...player('Ystävä', 0, 0, 'spoon'), connected: true }],
      ]);
      const state = { players, catches: [] };
      const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
      const world = new NetWorld(session, new WaterBody(LUNKINJARVI));
      const left: string[] = [];
      world.onPeerLeft = (name) => left.push(name);
      session.onState?.(state as never);
      players.get('y')!.connected = false;
      session.onState?.(state as never);
      players.delete('y');
      session.onState?.(state as never);
      expect(left).toEqual(['Ystävä']);
    });
});

describe('botti luovuttaa paikkansa kesken kisan (#631)', () => {
  it('liittyjästä ilmoitetaan, botin poistumisesta ei', () => {
    setLangForTest('fi');
    const players = new Map([
      ['me', { ...player('Minä', 0, 0, 'spoon'), connected: true }],
      ['bot:2', { ...player('Kuha-Kalle', 0, 0, 'spoon'), connected: true }],
    ]);
    const state = { players, catches: [] };
    const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI));
    const notices: string[] = [];
    world.onPeerLeft = (name) => notices.push(`lähti ${name}`);
    world.onPeerJoined = (name) => notices.push(`tuli ${name}`);
    session.onState?.(state as never);
    // Sama tilapäivitys tuo liittyjän ja vie botin.
    players.set('y', { ...player('Myöhä', 0, 0, 'spoon'), connected: true });
    players.delete('bot:2');
    session.onState?.(state as never);
    expect(notices).toEqual(['tuli Myöhä']);
  });
});

describe('täyttökisan sija vesille', () => {
  it('rannalla pumppaavat eivät ole edellä, eivätkä vesiltä aloittavat botit kilpaile sijoista', () => {
    const players = new Map([
      ['me', { ...player('Minä', 0, 0, 'spoon'), shore: 1, boat: 0 }],
      ['y', { ...player('Ystävä', 0, 0, 'spoon'), shore: 1, boat: 0 }],
      ['z', { ...player('Nopea', 0, 0, 'spoon'), shore: 0, boat: 0 }],
      ['bot:1', { ...player('Kuha-Kalle', 0, 0, 'spoon'), shore: 0, boat: 0 }],
      ['bot:2', { ...player('Hauki-Heikki', 0, 0, 'spoon'), shore: 0, boat: 0 }],
    ]);
    const state = { players, catches: [] };
    const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI));
    session.onState?.(state as never);
    expect(world.afloatPlace()).toBe(2);
    players.get('y')!.shore = 0;
    session.onState?.(state as never);
    expect(world.afloatPlace()).toBe(3);
  });
});

describe('muiden liike verkon heitellessä', () => {
  it('kisan aikana tasainen liike piirtyy tasaisena, vaikka tilat saapuvat epätasaisesti', () => {
    const players = new Map([
      ['me', player('Minä', 0, 0, 'spoon')],
      ['y', player('Ystävä', 0, 0, 'spoon')],
    ]);
    const state = { players, catches: [], phase: 'playing', clock: 0 };
    const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
    let now = 0;
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI), () => now);
    // Palvelin lähettää 50 ms välein, ystävä etenee 1 m/s; viive vaihtelee 0–40 ms.
    const jitter = [0, 0.04, 0.01, 0.03, 0, 0.04, 0.02, 0, 0.035, 0.01, 0.04, 0];
    const arrivals = jitter.map((j, i) => ({ at: 1 + i * 0.05 + j, clock: i * 0.05 }));
    const xs: number[] = [];
    let k = 0;
    for (now = 1; now < 1.6; now += 1 / 60) {
      while (k < arrivals.length && arrivals[k]!.at <= now) {
        state.clock = arrivals[k]!.clock;
        players.get('y')!.x = state.clock;
        session.onState?.(state as never);
        k++;
      }
      const x = world.others()[0]?.pos.x;
      if (x !== undefined && now > 1.2) xs.push(x);
    }
    const steps = xs.slice(1).map((x, i) => x - xs[i]!);
    // Saapumishetkellä leimattuna askeleet vaihtelisivat pysähdyksestä 2,5-kertaiseen.
    for (const s of steps) expect(Math.abs(s * 60 - 1)).toBeLessThan(0.1);
  });
});

describe('muiden räpylät', () => {
  it('potkuvaihe interpoloidaan eteenpäin kiertäen', () => {
    expect(lerpKickPhase(0.2, 0.3, 0.5)).toBeCloseTo(0.25);
    expect(lerpKickPhase(0.95, 0.05, 0.5)).toBeCloseTo(0);
    expect(lerpKickPhase(0.9, 0.04, 0.25)).toBeCloseTo(0.935);
    // Potku alkaa tai loppuu: ei liu'uteta nollasta.
    expect(lerpKickPhase(0, 0.06, 0.5)).toBe(0.06);
    expect(lerpKickPhase(0.5, 0, 0.5)).toBe(0);
  });
});

describe('muut lyhyessä verkkokatkossa', () => {
  const setup = () => {
    const players = new Map([
      ['me', player('Minä', 0, 0, 'spoon')],
      ['y', player('Ystävä', 0, 0, 'spoon')],
    ]);
    const state = { players, catches: [], phase: 'playing', clock: 0 };
    const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
    const clock = { now: 0 };
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI), () => clock.now);
    const send = (at: number, serverTime: number, x: number) => {
      clock.now = at;
      state.clock = serverTime;
      players.get('y')!.x = x;
      session.onState?.(state as never);
    };
    return { world, clock, send };
  };

  it('ystävä ui eteenpäin jumin ajan eikä jähmety', () => {
    const { world, clock, send } = setup();
    // 1 m/s, sitten tilat lakkaavat tulemasta.
    for (let i = 0; i <= 10; i++) send(1 + i * 0.05, i * 0.05, i * 0.05);
    const last = 0.5;
    clock.now = 1.5 + 0.12 + 0.1;
    expect(world.others()[0]!.pos.x).toBeCloseTo(last + 0.1, 3);
    // Pitkässä katkossa liike pysähtyy jatkoajan päähän.
    clock.now = 1.5 + 0.12 + 2;
    expect(world.others()[0]!.pos.x).toBeCloseTo(last + 0.25, 3);
  });

  it('siirtoa (esim. trombi) ei jatketa', () => {
    const { world, clock, send } = setup();
    send(1, 0, 0);
    send(1.05, 0.05, 30);
    clock.now = 1.05 + 0.12 + 0.2;
    expect(world.others()[0]!.pos.x).toBe(30);
  });
});

describe('vene (#263)', () => {
  /** Soutaja r ja kyytiläinen p veneessä 1, toinen vene 2 (soutaja o). */
  const boatWorld = (me: string) => {
    const at = (x: number, y: number, heading: number) => ({ x, y, heading });
    const players = new Map([
      ['r', { ...player('Soutaja', 0xd23a2a, 0, 'spoon'), ...at(100, 50, 0), boat: 1, seat: 0 }],
      ['p', { ...player('Kyyti', 0, 0, 'spoon'), ...at(101.2, 50, 2), boat: 1, seat: 1 }],
      ['o', { ...player('Muu', 0, 0, 'spoon'), ...at(300, 50, 1), boat: 2, seat: 0 }],
    ]);
    const state = { players, catches: [], phase: 'playing', clock: 1 };
    const sent: unknown[] = [];
    const session = {
      sessionId: me,
      room: { state },
      sendInput: (m: unknown) => sent.push(m),
    } as unknown as NetSession;
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI), () => 10);
    session.onState?.(state as never);
    return { world, players, sent };
  };
  const row = { kick: 1, turn: 0, sprint: false };

  it('kyytiläinen istuu veneessä eikä soua, mutta kääntyy', () => {
    const { world } = boatWorld('p');
    expect(world.passenger).toBe(true);
    expect(world.effectiveInput(row, 0)).toEqual({ kick: 0, turn: 0, sprint: false });
    const tube = world.stepOwn({ ...row, turn: 1 }, null, 0);
    expect(tube.pos.x).toBeCloseTo(100 + 1.2);
    expect(tube.pos.y).toBeCloseTo(50);
    expect(tube.heading).toBeGreaterThan(2);
    // Veneitä on kaksi: oma (soutaja r) ja muu.
    expect(world.boats().map((b) => [b.boat, b.pos.x])).toEqual([
      [1, 100],
      [2, 300],
    ]);
    expect(world.boats()[0]!.color).toBe(0xd23a2a);
  });

  it('soutaja ei soua heittäessään tai kelatessaan, ja kyytiläinen piirretään omaan veneeseen', () => {
    const { world } = boatWorld('r');
    expect(world.passenger).toBe(false);
    const still = { kick: 0, turn: 0, sprint: false };
    expect(world.effectiveInput(row, 1)).toEqual(still);
    expect(world.effectiveInput(row, 2, true)).toEqual(still);
    // Viehe vedessä kelaamatta: soutu-uistelu.
    expect(world.effectiveInput(row, 2)).toBe(row);
    expect(world.effectiveInput(row, 0)).toBe(row);
    const own = { pos: { x: 110, y: 60 }, heading: Math.PI / 2, kickPhase: 0.3 };
    const rider = world.others(own).find((o) => o.id === 'p')!;
    expect(rider.pos.x).toBeCloseTo(110);
    expect(rider.pos.y).toBeCloseTo(61.2);
    expect(rider.boat).toBe(1);
    expect(world.boats(own)[0]).toMatchObject({ boat: 1, pos: own.pos, kickPhase: 0.3 });
  });
});

describe('talvi moninpelissä (#140)', () => {
  it('avannot ja muiden kairaus tulevat palvelimen tilasta', () => {
    const players = new Map([
      ['me', { ...player('Minä', 0, 0, 'spoon'), drill: 0 }],
      ['y', { ...player('Ystävä', 0, 0, 'spoon'), drill: 0 }],
    ]);
    const list: { x: number; y: number }[] = [];
    const holes = {
      get length() {
        return list.length;
      },
      at: (i: number) => list[i],
    };
    const state = {
      players,
      catches: [],
      phase: 'playing',
      clock: 0,
      settings: { season: 'winter' },
      holes,
    };
    const session = { sessionId: 'me', room: { state } } as unknown as NetSession;
    let now = 1;
    const world = new NetWorld(session, new WaterBody(LUNKINJARVI), () => now);
    const tick = () => {
      now += 0.05;
      state.clock += 0.05;
      session.onState?.(state as never);
    };
    tick();
    expect(world.holes).toEqual([]);
    const empty = world.holes;
    tick();
    // Muuttumaton lista on sama olio: piirto ja jää eivät rakenna avantoja uudelleen.
    expect(world.holes).toBe(empty);
    list.push({ x: 3, y: 4 });
    players.get('y')!.drill = 1.6;
    tick();
    tick();
    tick();
    expect(world.holes).toEqual([{ x: 3, y: 4 }]);
    const other = world.others()[0]!;
    expect(other.drill).toBeCloseTo(0.6, 5);
    // Kairaus päättyi: kenttä jää pois.
    players.get('y')!.drill = 0;
    tick();
    tick();
    tick();
    expect(world.others()[0]!.drill).toBeUndefined();
  });
});

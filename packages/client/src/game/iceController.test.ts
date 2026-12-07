import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  ICE,
  RaceStatsCounter,
  Rng,
  createFishing,
  type FishPopulation,
  type LakeBottom,
  type TubeState,
  type WaterBody,
} from '@lunki/shared';
import type { Sounds } from '../audio/sounds';
import type { Hud } from '../ui/hud';
import { IceController, type IceHost } from './iceController';
import { RaceLog } from './raceLog';

const DT = 1 / 60;

function setup(season: 'summer' | 'winter' = 'winter', onWater = true) {
  const messages: string[] = [];
  const played: string[] = [];
  const host = {
    hud: { showMessage: (text: string) => messages.push(text) } as unknown as Hud,
    sounds: { play: (id: string) => played.push(id) } as unknown as Sounds,
    water: { isWater: () => onWater } as unknown as WaterBody,
    bottom: { depthAt: () => 4 } as unknown as LakeBottom,
    fishing: createFishing(),
    fish: { fish: [] } as unknown as FishPopulation,
    rng: new Rng(1),
    settings: { ...DEFAULT_SETTINGS, season },
    spectating: false,
    sharedHoles: false,
    tube: {
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      heading: 0,
      angVel: 0,
      kickPhase: 0,
      stamina: 1,
    } as TubeState,
    facing: 0,
    raceStatsCounter: new RaceStatsCounter(),
    raceLog: new RaceLog(),
  } satisfies IceHost;
  const ice = new IceController(host);
  /** Askeleita `seconds` ajan nappi pohjassa; ensimmäinen askel on painallus. */
  const hold = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / DT); i++)
      ice.step(DT, { frozen: false, held: true, pressed: i === 0, time: 0 });
  };
  const idle = (seconds = DT) => {
    for (let i = 0; i < Math.round(seconds / DT); i++)
      ice.step(DT, { frozen: false, held: false, pressed: false, time: 0 });
  };
  return { host, ice, hold, idle, messages, played };
}

describe('jää ja avannot (#140)', () => {
  it('avovesikaudella osa ei tee mitään', () => {
    const { ice, hold } = setup('summer');
    expect(ice.active).toBe(false);
    hold(1);
    expect(ice.drill).toBeNull();
    expect(ice.hint).toBeNull();
  });

  it('nappi pohjassa kairaa avannon, ja valmis avanto on pilkin paikka', () => {
    const { host, ice, hold, idle, played } = setup();
    expect(ice.main).toBe('drill');
    hold(ICE.drillTime / 2);
    expect(ice.working).toBe(true);
    expect(ice.drill!.progress).toBeGreaterThan(0.4);
    expect(ice.hintBars![0]!.state).toBe('active');
    // Kairaus vie kuntoa.
    expect(host.tube.stamina).toBeLessThan(1);
    // Nappi irti: reikä jää odottamaan, ja sama painallus jatkaa siitä.
    idle();
    expect(ice.working).toBe(false);
    expect(ice.hintBars![0]!.state).toBe('todo');
    hold(ICE.drillTime);
    expect(ice.drill).toBeNull();
    expect(ice.holes).toHaveLength(1);
    expect(ice.holes[0]!.x).toBeCloseTo(ICE.holeAhead, 2);
    expect(ice.hole).toBe(ice.holes[0]);
    expect(ice.main).toBe('jigDrop');
    // Kairauksen painallus ei laske pilkkiä.
    expect(host.fishing.needRelease).toBe(true);
    expect(played).toContain('holeDone');
    // Tilastoihin oma avanto (#919).
    expect(host.raceStatsCounter.stats.holes).toBe(1);
    // Tulossivun kartalle oma avanto (#918).
    expect(host.raceLog.data().holes).toEqual([{ pos: ice.holes[0], mine: true }]);
  });

  it('liikkeessä painettu nappi jarruttaa ensin ja kairaa sitten samalla painalluksella', () => {
    const { host, ice } = setup();
    host.tube = { ...host.tube, vel: { x: 1.5, y: 0 } };
    ice.step(DT, { frozen: false, held: true, pressed: true, time: 0 });
    expect(ice.stopping).toBe(true);
    expect(ice.drill).toBeNull();
    // Kelkka pysähtyi: kairaus alkaa ilman uutta painallusta, ja liuku loppuu.
    host.tube = { ...host.tube, vel: { x: ICE.maxSpeed / 2, y: 0 } };
    ice.step(DT, { frozen: false, held: true, pressed: false, time: 0 });
    expect(ice.stopping).toBe(false);
    expect(ice.working).toBe(true);
    expect(host.tube.vel).toEqual({ x: 0, y: 0 });
    // Napin irrotus liikkeessä peruu aikeen.
    const moving = setup();
    moving.host.tube = { ...moving.host.tube, vel: { x: 1.5, y: 0 } };
    moving.ice.step(DT, { frozen: false, held: true, pressed: true, time: 0 });
    moving.ice.step(DT, { frozen: false, held: false, pressed: false, time: 0 });
    expect(moving.ice.stopping).toBe(false);
  });

  it('maalle ei kairata, ja avannon ääressä nappi ei kairaa uutta', () => {
    const land = setup('winter', false);
    land.hold(0.5);
    expect(land.ice.drill).toBeNull();
    expect(land.messages).toHaveLength(1);

    const { ice, hold, idle } = setup();
    hold(ICE.drillTime + 0.2);
    idle();
    // Avannon ääressä iso nappi laskee pilkin eikä kairaa uutta.
    hold(0.5);
    expect(ice.holes).toHaveLength(1);
    expect(ice.drill).toBeNull();
  });

  it('kelkan lähtö liikkeelle jättää kesken jääneen reiän taakse', () => {
    const { host, ice, hold, idle } = setup();
    hold(1);
    idle();
    expect(ice.drill).not.toBeNull();
    host.tube = { ...host.tube, vel: { x: 1, y: 0 } };
    idle();
    expect(ice.drill).toBeNull();
    expect(ice.holes).toHaveLength(0);
  });

  it('asento: kairatessa seistään avannolla, avannon ääressä ja pilkillä istutaan', () => {
    const { host, ice, hold, idle } = setup();
    expect(ice.poseAt(1)).toEqual({ sit: 0, drill: 0 });
    hold(1);
    expect(ice.poseAt(1).drill).toBe(1);
    expect(ice.seated).toBe(false);
    hold(ICE.drillTime);
    idle(1);
    expect(ice.seated).toBe(true);
    expect(ice.poseAt(1)).toEqual({ sit: 1, drill: 0 });
    // Piirto liukuu edellisen ja nykyisen askeleen välillä.
    host.tube = { ...host.tube, vel: { x: 1, y: 0 } };
    idle();
    const now = ice.poseAt(1).sit;
    expect(ice.poseAt(0).sit).toBe(1);
    expect(ice.poseAt(0.5).sit).toBeCloseTo((1 + now) / 2, 6);
  });

  it('moninpelissä avannot tulevat palvelimelta, ja oma avanto odottaa kuittausta', () => {
    const { host, ice, hold } = setup();
    (host as { sharedHoles: boolean }).sharedHoles = true;
    // Toisen kairaama avanto näkyy heti.
    const far = [{ x: 30, y: 4 }];
    ice.syncHoles(far, DT);
    expect(ice.holes).toEqual(far);
    const version = ice.version;
    // Sama lista uudestaan ei muuta mitään.
    ice.syncHoles(far, DT);
    expect(ice.version).toBe(version);

    // Oma avanto valmistuu ensin omassa selaimessa ja pysyy listassa.
    hold(ICE.drillTime + 0.2);
    expect(ice.awaiting).toBe(true);
    const mine = ice.hole!;
    ice.syncHoles(far, DT);
    expect(ice.holes).toHaveLength(2);
    expect(ice.holes).toContainEqual(mine);
    // Palvelin kuittaa: avanto on listassa vain kerran, eikä nappia enää pidetä.
    ice.syncHoles([...far, { x: mine.x, y: mine.y }], DT);
    expect(ice.awaiting).toBe(false);
    expect(ice.holes).toHaveLength(2);
  });

  it('kuittaamaton oma avanto katoaa hetken päästä', () => {
    const { host, ice, hold } = setup();
    (host as { sharedHoles: boolean }).sharedHoles = true;
    const none: never[] = [];
    hold(ICE.drillTime + 0.2);
    expect(ice.awaiting).toBe(true);
    for (let i = 0; i < 4 * 60; i++) ice.syncHoles(none, DT);
    expect(ice.awaiting).toBe(false);
    expect(ice.holes).toHaveLength(0);
  });

  it('palvelimen avanto päättää oman kesken olevan kairauksen', () => {
    const { host, ice, hold, played } = setup();
    (host as { sharedHoles: boolean }).sharedHoles = true;
    hold(ICE.drillTime * 0.9);
    expect(ice.drill).not.toBeNull();
    const at = ice.drill!.at;
    ice.syncHoles([{ x: at.x, y: at.y }], DT);
    expect(ice.drill).toBeNull();
    expect(ice.working).toBe(false);
    expect(ice.awaiting).toBe(false);
    expect(ice.holes).toHaveLength(1);
    expect(played).toContain('holeDone');
  });
});

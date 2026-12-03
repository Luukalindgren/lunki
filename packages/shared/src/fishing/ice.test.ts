import { describe, expect, it } from 'vitest';
import { Rng } from '../rng';
import { createTube, stepTube, STAMINA } from '../physics/tube';
import { SLED_PHYSICS } from '../physics/sled';
import type { Vec2 } from '../vec2';
import { DIFFICULTIES } from './difficulty';
import { createFishPopulation, lureAppeal, stepFishPopulation, type Fish } from './fish';
import {
  createFishing,
  jigRest,
  lureInfo,
  stepFishing,
  type FishingContext,
  type FishingInput,
  type FishingState,
} from './fishing';
import {
  DEFAULT_TACKLE,
  ICE_LURES,
  ICE_LURE_IDS,
  ICE_ROD,
  isTackle,
  parseTackle,
  seasonTackle,
  type Tackle,
} from './gear';
import {
  ICE,
  addHole,
  drillBlock,
  drillSpook,
  drillSpot,
  holeInReach,
  newDriller,
  stepDrill,
  stepDriller,
  type Drill,
} from './ice';

const DT = 1 / 60;
const ICE_TACKLE: Tackle = { ...DEFAULT_TACKLE, method: 'ice' };
const IDLE: FishingInput = { aim: { x: 0, y: 0 }, castHeld: false, reel: false, cancel: false };
const HOLE: Vec2 = { x: 0.9, y: 0 };

function ctx(bottom = 4, hole: Vec2 | null = HOLE): FishingContext {
  return {
    tubePos: { x: 0, y: 0 },
    heading: 0,
    isWater: () => true,
    depthAt: () => bottom,
    hole,
  };
}

function run(
  s: FishingState,
  input: Partial<FishingInput>,
  c: FishingContext,
  seconds: number,
): void {
  for (let t = 0; t < seconds; t += DT) stepFishing(s, { ...IDLE, ...input }, c, DT);
}

/** Laskee pilkin avantoon ja odottaa, että se on perillä. */
function dropped(bottom = 4, tackle = ICE_TACKLE): { s: FishingState; c: FishingContext } {
  const s = createFishing(tackle);
  const c = ctx(bottom);
  stepFishing(s, { ...IDLE, castHeld: true, reel: true }, c, DT);
  run(s, {}, c, 10);
  return { s, c };
}

describe('kauden varusteet', () => {
  it('jäällä kalastetaan pilkillä ja avovedessä pelaajan valitsemalla tavalla', () => {
    const fly: Tackle = { ...DEFAULT_TACKLE, method: 'fly' };
    expect(seasonTackle(fly, 'winter').method).toBe('ice');
    expect(seasonTackle(fly, 'summer')).toBe(fly);
    expect(seasonTackle(ICE_TACKLE, 'autumn').method).toBe('spin');
    // Muut valinnat säilyvät kauden vaihtuessa.
    expect(seasonTackle(fly, 'winter').fly).toBe(fly.fly);
  });

  it('vanha tallennus ilman pilkkiä saa oletuspilkin', () => {
    const { iceLure: _, ...old } = DEFAULT_TACKLE;
    expect(parseTackle(old)?.iceLure).toBe('vertical');
    expect(isTackle({ ...DEFAULT_TACKLE, iceLure: 'spoon' })).toBe(false);
  });
});

describe('avannot ja kairaus', () => {
  it('avanto kairataan vavan kärjen alle ja on siitä ulottuvilla', () => {
    const spot = drillSpot({ x: 10, y: 5 }, Math.PI / 2);
    expect(spot.x).toBeCloseTo(10);
    expect(spot.y).toBeCloseTo(5 + ICE.holeAhead);
    const holes: Vec2[] = [];
    const hole = addHole(holes, spot);
    expect(holeInReach(holes, { x: 10, y: 5 }, Math.PI / 2)).toBe(hole);
    // Selän takana oleva avanto ei ole ulottuvilla.
    expect(holeInReach(holes, { x: 10, y: 5 }, -Math.PI / 2)).toBeNull();
    expect(holeInReach(holes, { x: 14, y: 5 }, Math.PI / 2)).toBeNull();
  });

  it('lähin avanto valitaan', () => {
    const holes: Vec2[] = [];
    addHole(holes, { x: 1.5, y: 0.3 });
    const near = addHole(holes, { x: 1, y: 0 });
    expect(holeInReach(holes, { x: 0, y: 0 }, 0)).toBe(near);
  });

  it('ei kairata vauhdissa, maalle eikä toisen avannon viereen', () => {
    const holes: Vec2[] = [{ x: 0, y: 0 }];
    const water = (p: Vec2) => p.x < 50;
    expect(drillBlock(holes, { x: 5, y: 0 }, water, 0)).toBeNull();
    expect(drillBlock(holes, { x: 5, y: 0 }, water, 1)).toBe('moving');
    expect(drillBlock(holes, { x: 60, y: 0 }, water, 0)).toBe('land');
    expect(drillBlock(holes, { x: 0.4, y: 0 }, water, 0)).toBe('hole');
  });

  it('kairaus kestää muutaman sekunnin ja vie kuntoa', () => {
    const d: Drill = { at: { x: 0, y: 0 }, progress: 0 };
    let stamina = 1;
    let t = 0;
    let tube = createTube({ x: 0, y: 0 });
    while (d.progress < 1) {
      // Kelkka seisoo: kunto palautuisi, mutta kairaus kuluttaa enemmän.
      tube = stepTube(
        { ...tube, stamina },
        { kick: 0, turn: 0, sprint: false },
        DT,
        undefined,
        1,
        SLED_PHYSICS,
      );
      stamina = stepDrill(d, tube.stamina, DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(ICE.drillTime - 0.1);
    expect(t).toBeLessThan(ICE.drillTime + 0.1);
    expect(stamina).toBeCloseTo(1 - ICE.drillStamina, 1);
  });

  it('väsyneenä kairaus on hitaampaa', () => {
    const d: Drill = { at: { x: 0, y: 0 }, progress: 0 };
    let t = 0;
    while (d.progress < 1) {
      stepDrill(d, 0, DT);
      t += DT;
    }
    expect(t).toBeGreaterThan(ICE.drillTime / STAMINA.minThrust - 0.2);
  });

  it('avantoja on enintään rajan verran: vanhin jäätyy umpeen', () => {
    const holes: Vec2[] = [];
    for (let i = 0; i <= ICE.maxHoles; i++) addHole(holes, { x: i * 2, y: 0 });
    expect(holes).toHaveLength(ICE.maxHoles);
    expect(holes[0]).toEqual({ x: 2, y: 0 });
  });
});

describe('kairaajan tilakone (stepDriller)', () => {
  const DT = 1 / 60;
  const water = () => true;
  const press = (pressed: boolean) => ({ held: true, pressed, ready: true });
  const idle = { held: false, pressed: false, ready: true };

  it('sama syöte antaa saman avannon selaimessa ja palvelimella', () => {
    const run = () => {
      const d = newDriller();
      const holes: Vec2[] = [];
      let tube = createTube({ x: 12.345, y: -6.789 }, 0.7);
      let made: Vec2 | null = null;
      for (let i = 0; i < 400 && !made; i++) {
        const out = stepDriller(d, tube, tube.heading, holes, water, press(i === 0), DT);
        tube = out.tube;
        made = out.hole;
      }
      return { made, holes, stamina: tube.stamina };
    };
    const a = run();
    expect(a.made).not.toBeNull();
    expect(a.holes).toEqual([a.made]);
    expect(a).toEqual(run());
  });

  it('pohjaan jäänyt nappi ei kairaa: tarvitaan uusi painallus', () => {
    const d = newDriller();
    const tube = createTube({ x: 0, y: 0 }, 0);
    for (let i = 0; i < 30; i++) stepDriller(d, tube, 0, [], water, press(false), DT);
    expect(d.drill).toBeNull();
    stepDriller(d, tube, 0, [], water, press(true), DT);
    expect(d.working).toBe(true);
  });

  it('kun kairata ei voi (pilkki vedessä, jäähy), nappi ei tee mitään', () => {
    const d = newDriller();
    const tube = createTube({ x: 0, y: 0 }, 0);
    const busy = { held: true, pressed: true, ready: false };
    for (let i = 0; i < 30; i++) stepDriller(d, tube, 0, [], water, busy, DT);
    expect(d.drill).toBeNull();
    expect(d.stopping).toBe(false);
  });

  it("liikkeessä painettu nappi odottaa pysähtymistä ja pysäyttää viimeisen liu'un", () => {
    const d = newDriller();
    const moving = { ...createTube({ x: 0, y: 0 }, 0), vel: { x: 2, y: 0 } };
    stepDriller(d, moving, 0, [], water, press(true), DT);
    expect(d.stopping).toBe(true);
    expect(d.drill).toBeNull();
    const slow = { ...moving, vel: { x: ICE.maxSpeed * 0.9, y: 0 } };
    const out = stepDriller(d, slow, 0, [], water, press(false), DT);
    expect(d.working).toBe(true);
    expect(out.tube.vel).toEqual({ x: 0, y: 0 });
    // Irrotus kesken jarrutuksen peruu kairauksen.
    const e = newDriller();
    stepDriller(e, moving, 0, [], water, press(true), DT);
    stepDriller(e, moving, 0, [], water, idle, DT);
    stepDriller(e, slow, 0, [], water, press(false), DT);
    expect(e.drill).toBeNull();
  });

  it('maalle ei kairata, ja avannon ääressä nappi ei kairaa uutta', () => {
    const tube = createTube({ x: 0, y: 0 }, 0);
    const land = stepDriller(newDriller(), tube, 0, [], () => false, press(true), DT);
    expect(land.block).toBe('land');
    const d = newDriller();
    const holes = [drillSpot(tube.pos, 0)];
    const out = stepDriller(d, tube, 0, holes, water, press(true), DT);
    expect(out.block).toBeNull();
    expect(d.drill).toBeNull();
    expect(holes).toHaveLength(1);
  });
});

describe('pilkki avannossa', () => {
  it('ilman avantoa pilkkiä ei voi laskea', () => {
    const s = createFishing(ICE_TACKLE);
    run(s, { castHeld: true, reel: true }, ctx(4, null), 1);
    expect(s.stage).toBe('idle');
  });

  it('laskettu pilkki vajoaa pohjan tuntumaan ja jää siihen', () => {
    const s = createFishing(ICE_TACKLE);
    const c = ctx(4);
    const ev = stepFishing(s, { ...IDLE, castHeld: true, reel: true }, c, DT);
    expect(ev.splash).toEqual(HOLE);
    expect(s.stage).toBe('water');
    expect(s.lure).toEqual(HOLE);
    // Laskun painallus pohjassa ei kelaa pilkkiä takaisin.
    run(s, { castHeld: true, reel: true }, c, 6);
    expect(s.depth).toBeCloseTo(jigRest(4), 5);
    expect(s.depth).toBeCloseTo(4 - ICE_ROD.offBottom, 5);
    expect(s.stillTime).toBeGreaterThan(1);
  });

  it('matalassa pilkki jää pohjaan asti', () => {
    const { s } = dropped(0.3);
    expect(s.depth).toBeCloseTo(0.3, 5);
  });

  it('lyhyt painallus nykäisee: pilkki nousee ja palaa paikalleen', () => {
    const { s, c } = dropped();
    const rest = s.depth;
    const ev = stepFishing(s, { ...IDLE, reel: true }, c, DT);
    expect(ev.twitch).toBe(true);
    expect(s.depth).toBeCloseTo(rest - ICE_LURES.vertical.lift, 1);
    expect(s.depth).toBeLessThan(rest - ICE_LURES.vertical.lift * 0.9);
    expect(s.stillTime).toBe(0);
    run(s, {}, c, ICE_LURES.vertical.settle + 0.1);
    expect(s.depth).toBeCloseTo(rest, 5);
    expect(s.stage).toBe('water');
  });

  it('pito kelaa pilkin ylös avannosta', () => {
    const { s, c } = dropped(3);
    let home = false;
    for (let t = 0; t < 6 && !home; t += DT)
      home = stepFishing(s, { ...IDLE, reel: true }, c, DT).home === true;
    expect(home).toBe(true);
    expect(s.stage).toBe('idle');
  });

  it('peruutus kelaa pilkin pois pikakelauksella, vaikka nappi päästetään', () => {
    const { s, c } = dropped(8);
    const gear = s.gear;
    stepFishing(s, { ...IDLE, cancel: true }, c, DT);
    let t = 0;
    while (s.stage === 'water' && t < 10) {
      stepFishing(s, IDLE, c, DT);
      t += DT;
    }
    expect(s.stage).toBe('idle');
    expect(t).toBeLessThan(8 / ICE_ROD.fastReel + 0.2);
    expect(s.gear).toBe(gear);
  });

  it('syvyyttä säädetään askelin pohjan ja pinnan väliltä', () => {
    const { s, c } = dropped(4);
    stepFishing(s, { ...IDLE, jigDepth: -1 }, c, DT);
    stepFishing(s, { ...IDLE, jigDepth: -1 }, c, DT);
    expect(s.lineLength).toBeCloseTo(4 - ICE_ROD.offBottom - 2 * ICE_ROD.depthStep, 5);
    for (let i = 0; i < 10; i++) stepFishing(s, { ...IDLE, jigDepth: 1 }, c, DT);
    expect(s.lineLength).toBe(4);
    for (let i = 0; i < 40; i++) stepFishing(s, { ...IDLE, jigDepth: -1 }, c, DT);
    expect(s.lineLength).toBe(ICE_ROD.minDepth);
  });

  it('avannolta poistuva nostaa pilkin', () => {
    const { s } = dropped();
    const ev = stepFishing(s, IDLE, ctx(4, null), DT);
    expect(ev.home).toBe(true);
    expect(s.stage).toBe('idle');
  });

  it('kala ei säiky jään päällä olevaa kalastajaa', () => {
    const { s, c } = dropped();
    expect(lureInfo(s, c)?.covered).toBe(true);
    expect(lureInfo(s, c)?.pos).toEqual(HOLE);
  });
});

describe('pilkin houkuttelevuus', () => {
  const fish = (species: Fish['species'], depth: number): Fish =>
    ({ species, weight: 0.2, depth, pos: { x: 0, y: 0 } }) as Fish;
  const lure = (tackle: Tackle, twitch: number, depth = 3.7) => ({
    pos: HOLE,
    depth,
    speed: 0,
    fishable: true,
    tip: HOLE,
    tackle,
    twitch,
    covered: true,
  });

  it('kala ottaa mieluiten nykäisyn jälkeisellä tauolla', () => {
    for (const id of ICE_LURE_IDS) {
      const t: Tackle = { ...ICE_TACKLE, iceLure: id };
      const l = ICE_LURES[id];
      const moving = lureAppeal(fish('perch', 3.7), lure(t, l.settle / 2));
      const pause = lureAppeal(fish('perch', 3.7), lure(t, l.settle + 0.5));
      const still = lureAppeal(fish('perch', 3.7), lure(t, 60));
      expect(pause).toBeGreaterThan(moving);
      expect(pause).toBeGreaterThan(still);
    }
  });

  it('morri toimii paikallaankin, tasapainopilkki ei', () => {
    const morri = lureAppeal(fish('roach', 3.7), lure({ ...ICE_TACKLE, iceLure: 'mormyshka' }, 60));
    const tasuri = lureAppeal(fish('roach', 3.7), lure({ ...ICE_TACKLE, iceLure: 'balance' }, 60));
    expect(morri).toBeGreaterThan(tasuri * 5);
  });

  it('väärällä syvyydellä pilkki ei kiinnosta', () => {
    const at = lureAppeal(fish('perch', 3.7), lure(ICE_TACKLE, 1));
    const far = lureAppeal(fish('perch', 3.7), lure(ICE_TACKLE, 1, 0.5));
    expect(at).toBeGreaterThan(0.5);
    expect(far).toBe(0);
  });
});

describe('tärppi ja väsytys avannosta', () => {
  /** Järvi, jossa on yksi ahven avannon alla. */
  function lake(difficulty: 'easy' | 'normal', bottom = 4) {
    const world = { isWater: () => true, depthAt: () => bottom };
    const rng = new Rng(7);
    const pop = createFishPopulation(
      world,
      { minX: -30, maxX: 30, minY: -30, maxY: 30 },
      rng,
      40,
      ['perch'],
      'winter',
    );
    for (const f of pop.fish) {
      f.pos = { x: HOLE.x + 0.5, y: 0 };
      f.home = { ...f.pos };
      f.depth = bottom - 0.5;
    }
    return { world, rng, pop, diff: DIFFICULTIES[difficulty] };
  }

  it('helpolla nostelu tuo kalan, kelaus väsyttää ja oma painallus nostaa sen avannosta', () => {
    const { world, rng, pop, diff } = lake('easy');
    const s = createFishing(ICE_TACKLE);
    const c: FishingContext = { ...ctx(4), ...world };
    stepFishing(s, { ...IDLE, castHeld: true, reel: true }, c, DT);
    let caught = null;
    let surfaced = false;
    let landedBy = '';
    for (let t = 0; t < 180 && !caught; t += DT) {
      const fe = stepFishPopulation(pop, lureInfo(s, c), world, diff, rng, DT, {
        light: 1,
        twilight: 0,
        cloud: 0,
        wind: { x: 0, y: 0 },
        storm: false,
        preStorm: false,
        season: 'winter',
      });
      // Nykäisy sekunnin välein, kala kiinni: kelaus pohjassa.
      const beat = Math.floor(t) !== Math.floor(t - DT);
      const hooked = s.hookedId !== null;
      const ev = stepFishing(
        s,
        {
          ...IDLE,
          reel: hooked && !s.landing,
          twitch: !hooked && beat,
          land: s.landing !== null && s.landing.age > 0.5,
        },
        { ...c, fish: { pop, diff, rng, strike: fe.strike } },
        DT,
      );
      if (ev.surfaced) {
        surfaced = true;
        // Nostettava kala on avannossa, ja se nostetaan käsin.
        expect(s.landing?.net).toBe(false);
      }
      if (ev.landed) landedBy = ev.landed.by;
      if (ev.caught) caught = ev.caught;
    }
    expect(caught?.species).toBe('perch');
    expect(surfaced).toBe(true);
    expect(landedBy).not.toBe('net');
    expect(s.stage).toBe('idle');
  });

  it('normaalilla tärppi vaatii vastaiskun ajoissa', () => {
    const { world, rng, pop, diff } = lake('normal');
    const f = pop.fish[0]!;
    const s = createFishing(ICE_TACKLE);
    const c: FishingContext = { ...ctx(4), ...world };
    stepFishing(s, { ...IDLE, castHeld: true, reel: true }, c, DT);
    run(s, {}, c, 5);
    // Kala iskee: ilman vastaiskua se pääsee irti.
    f.mode = 'struck';
    let ev = stepFishing(s, IDLE, { ...c, fish: { pop, diff, rng, strike: f.id } }, DT);
    expect(ev.strike).toBe(true);
    let missed = false;
    for (let t = 0; t < 2 && !missed; t += DT)
      missed = stepFishing(s, IDLE, { ...c, fish: { pop, diff, rng } }, DT).missed === true;
    expect(missed).toBe(true);
    // Nykäisy heti iskun jälkeen tarttuu (useimmiten): kokeillaan monta kertaa.
    let hooked = 0;
    for (let i = 0; i < 40; i++) {
      const g = pop.fish[i % pop.fish.length]!;
      g.mode = 'struck';
      const s2 = createFishing(ICE_TACKLE);
      stepFishing(s2, { ...IDLE, castHeld: true, reel: true }, c, DT);
      run(s2, {}, c, 5);
      stepFishing(s2, IDLE, { ...c, fish: { pop, diff, rng, strike: g.id } }, DT);
      ev = stepFishing(s2, { ...IDLE, twitch: true }, { ...c, fish: { pop, diff, rng } }, DT);
      if (ev.hooked) {
        hooked++;
        // Väsytys alkaa kalan syvyydestä siima kireänä.
        expect(s2.lineLength).toBeCloseTo(s2.depth, 5);
        g.mode = 'roam';
      }
    }
    expect(hooked).toBeGreaterThan(28);
  });

  it('kairaus säikyttää matalan veden kalat, syvässä ei', () => {
    const { rng, pop } = lake('normal', 2);
    expect(drillSpook(pop, HOLE, 6, rng)).toBe(0);
    expect(pop.fish.every((f) => f.cooldown === 0)).toBe(true);
    expect(drillSpook(pop, HOLE, 2, rng)).toBe(pop.fish.length);
    expect(pop.fish.every((f) => f.cooldown >= ICE.spookQuiet[0])).toBe(true);
    // Kaukana olevat eivät säiky.
    for (const f of pop.fish) {
      f.cooldown = 0;
      f.pos = { x: 50, y: 0 };
    }
    expect(drillSpook(pop, HOLE, 2, rng)).toBe(0);
  });
});

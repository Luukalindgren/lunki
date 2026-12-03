import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../fishing/difficulty';
import { DAYTIME, FISH_COUNT, NATIVE_SPECIES, createFishPopulation } from '../fishing/fish';
import { holeInReach, newDriller, stepDriller } from '../fishing/ice';
import { LakeBottom } from '../map/bottom';
import { findLaunchPoint } from '../map/geometry';
import { LUNKINJARVI, LUNKINJARVI_BOTTOM } from '../map/lunkinjarvi';
import { WaterBody } from '../map/waterBody';
import { LureStage } from '../net/protocol';
import { NET_DT, stepPlayerTube } from '../net/tubeSync';
import { sledRow } from '../physics/shore';
import { SLED_CRAFT } from '../physics/sled';
import { createTube, type TubeInput } from '../physics/tube';
import { Rng } from '../rng';
import { distance, type Vec2 } from '../vec2';
import { iceBreak, type WeakSpot } from '../weather/iceHazards';
import {
  BOT_NAMES,
  BOT_SKILLS,
  BotAngler,
  botId,
  botName,
  botSkillFor,
  isBotId,
  type BotSkill,
} from './botAngler';

const water = new WaterBody(LUNKINJARVI);
const bottom = new LakeBottom(
  water,
  LUNKINJARVI.bounds,
  LUNKINJARVI_BOTTOM,
  LUNKINJARVI.reeds,
  LUNKINJARVI.piers,
);
const REST: TubeInput = { kick: 0, turn: 0, sprint: false };
const world = {
  isWater: (p: Vec2) => water.isWater(p),
  depthAt: (p: Vec2) => bottom.depthAt(p),
  structures: bottom.structures,
};

/** Yksi botti järvellä `minutes` minuuttia: rengas ja kalastus kuten palvelimella. */
function simulate(
  skill: BotSkill,
  seed: number,
  minutes: number,
  difficulty: Difficulty = 'normal',
) {
  const pop = createFishPopulation(world, LUNKINJARVI.bounds, new Rng(seed), FISH_COUNT, [
    ...NATIVE_SPECIES,
  ]);
  const bot = new BotAngler({ index: seed % 7, skill, seed, difficulty, water, bottom, pop });
  const startRng = new Rng(seed ^ 0x5bd1e995);
  const start = findLaunchPoint(water, LUNKINJARVI.bounds, () => startRng.next());
  let tube = createTube(start);
  const others = [{ x: start.x + 30, y: start.y }];
  const r = { casts: 0, caught: 0, weight: 0, hooked: 0, lost: 0, emotes: 0, moved: 0, dry: 0 };
  /** Pinnassa oloaika saaliin tullessa (s) ja tieto, nostettiinko haavilla. */
  const surfaced: { age: number; net: boolean }[] = [];
  let landing: { age: number; net: boolean } | null = null;
  /** Pinnasta karanneet: riuhtaisu nostettaessa. */
  let landEsc = 0;
  let input = { kick: 0, turn: 0, sprint: false };
  const steps = Math.round((minutes * 60) / NET_DT);
  for (let i = 0; i < steps; i++) {
    const before = tube.pos;
    tube = stepPlayerTube(tube, input, water, NET_DT);
    r.moved += distance(before, tube.pos);
    if (!water.isWater(tube.pos)) r.dry++;
    if (i % 2 === 1) continue;
    const out = bot.step(
      { tube, canFish: true, tangled: false, thunder: false, others, cond: DAYTIME },
      NET_DT * 2,
    );
    input = out.input;
    const ev = out.events;
    const l = bot.fishing.landing;
    if (l) landing = { age: l.age, net: l.net };
    if (ev.caught && landing) surfaced.push(landing);
    if (!l) landing = null;
    if (ev.cast !== undefined) r.casts++;
    if (ev.hooked) r.hooked++;
    if (ev.caught) {
      r.caught++;
      r.weight += ev.caught.weight;
    }
    if (ev.escaped || ev.lineBroken || ev.bitOff) r.lost++;
    if (out.emote) r.emotes++;
    if (ev.escaped && landing) landEsc++;
  }
  return { ...r, surfaced, landEsc };
}

/**
 * Yksi botti jäällä `minutes` minuuttia: kelkka, kairaus, pilkki ja jään
 * pettäminen kuten palvelimella (`stepSims`, `stepBots`, `stepIce`).
 * `shared` = muiden kairaamat avannot, `weakIce` = heikon jään kohdat.
 */
function simulateIce(
  skill: BotSkill,
  seed: number,
  minutes: number,
  o: {
    difficulty?: Difficulty;
    shared?: (start: Vec2) => Vec2[];
    weakIce?: (start: Vec2) => WeakSpot[];
    /** Lähtöpaikan etäisyys rannasta (m); oletuksena rannan tuntumasta kuten kisassa. */
    offshore?: number;
    /** Talven yhteislähtö: botti lähtee rantaviivan rivistä. */
    lineStart?: boolean;
  } = {},
) {
  const pop = createFishPopulation(
    world,
    LUNKINJARVI.bounds,
    new Rng(seed),
    FISH_COUNT,
    [...NATIVE_SPECIES],
    'winter',
  );
  const startRng = new Rng(seed ^ 0x5bd1e995);
  const launch = findLaunchPoint(water, LUNKINJARVI.bounds, () => startRng.next(), o.offshore);
  const slot = o.lineStart ? sledRow(water, launch, 1)[0] : undefined;
  const start = slot?.pos ?? launch;
  const weakIce = o.weakIce?.(start) ?? [];
  const bot = new BotAngler({
    index: seed % 7,
    skill,
    seed,
    difficulty: o.difficulty ?? 'normal',
    water,
    bottom,
    pop,
    ice: true,
    weakIce,
    ...(o.lineStart && { lineStart: true }),
  });
  let tube = slot ?? createTube(start);
  const others = o.shared?.(start) ?? [];
  const holes = [...others];
  const driller = newDriller();
  const cond = { ...DAYTIME, season: 'winter' as const };
  const r = { drops: 0, borrowed: 0, caught: 0, hooked: 0, strikes: 0, lost: 0, falls: 0 };
  let moved = 0;
  let dry = 0;
  let drilled = 0;
  let firstHole: Vec2 | null = null;
  let input: TubeInput = { kick: 0, turn: 0, sprint: false };
  let held = false;
  let stage = bot.lureStage;
  let outUntil = 0;
  const steps = Math.round((minutes * 60) / NET_DT);
  for (let i = 0; i < steps; i++) {
    const now = i * NET_DT;
    const out = now < outUntil;
    const before = tube.pos;
    tube = stepPlayerTube(tube, out ? REST : input, water, NET_DT, undefined, SLED_CRAFT);
    const main = !out && !!input.main;
    const d = stepDriller(
      driller,
      tube,
      tube.heading,
      holes,
      (p) => water.isWater(p),
      { held: main, pressed: main && !held, ready: stage === LureStage.none },
      NET_DT,
    );
    held = main;
    tube = d.tube;
    if (d.hole) drilled++;
    if (d.hole) firstHole ??= d.hole;
    moved += distance(before, tube.pos);
    if (!water.isWater(tube.pos)) dry++;
    const fall = out ? null : iceBreak(weakIce, [], now, before, tube.pos);
    if (fall) {
      r.falls++;
      tube = { ...tube, pos: fall.out, vel: { x: 0, y: 0 }, angVel: 0 };
      driller.drill = null;
      outUntil = now + 3;
    }
    if (i % 2 === 1) continue;
    const hole = holeInReach(holes, tube.pos, tube.heading);
    const step = bot.step(
      {
        tube,
        canFish: now >= outUntil,
        tangled: false,
        thunder: false,
        others: [],
        cond,
        hole,
        holes,
      },
      NET_DT * 2,
    );
    input = step.input;
    stage = bot.lureStage;
    const ev = step.events;
    if (ev.cast !== undefined) {
      r.drops++;
      if (hole && others.includes(hole)) r.borrowed++;
    }
    if (ev.strike) r.strikes++;
    if (ev.hooked) r.hooked++;
    if (ev.caught) r.caught++;
    if (ev.escaped || ev.lineBroken || ev.bitOff) r.lost++;
  }
  return { ...r, moved, dry, drilled, start, firstHole };
}

describe('bottipelaaja (#624)', () => {
  it('nimet, tunnisteet ja taidot', () => {
    expect(isBotId(botId(3))).toBe(true);
    expect(isBotId('abc')).toBe(false);
    expect(new Set(BOT_NAMES).size).toBe(BOT_NAMES.length);
    for (const n of BOT_NAMES) expect(n.length).toBeLessThanOrEqual(16);
    expect(botName(BOT_NAMES.length)).toBe(`${BOT_NAMES[0]} 2`);
    expect(BOT_SKILLS.map((_, i) => botSkillFor('mixed', i)).sort()).toEqual(
      [...BOT_SKILLS].sort(),
    );
    expect(botSkillFor('veteran', 5)).toBe('veteran');
  });

  it('botit liikkuvat, heittävät ja saavat kalaa; konkari ei menetä kalaa pinnasta', () => {
    const total = (skill: BotSkill) => {
      let caught = 0;
      let moved = 0;
      for (const seed of [100, 102]) {
        const r = simulate(skill, seed, 6);
        // Konkari odottaa riuhtaisun loppuun eikä nosta kesken sen (#823).
        if (skill === 'veteran') expect(r.landEsc).toBe(0);
        expect(r.casts).toBeGreaterThan(2);
        moved += r.moved;
        expect(r.dry).toBe(0);
        caught += r.caught;
      }
      expect(moved).toBeGreaterThan(10);
      return caught;
    };
    const novice = total('novice');
    const regular = total('regular');
    const veteran = total('veteran');
    // Saaliit vaihtelevat siemenittäin enemmän kuin taidoittain: 6 siementä × 10 min
    // (normaali, #823) aloittelija 3–4,5, tavallinen 4 ja konkari 4 kalaa.
    // Pinnassa odottaminen ei muuttanut tahtia: kiinni saaduista nostetaan yhtä moni.
    expect(novice).toBeGreaterThan(0);
    expect(regular).toBeGreaterThan(0);
    expect(veteran).toBeGreaterThan(0);
  }, 120_000);

  it('konkarinkin kala on pinnassa ennen nostoa, haavikala pidempään (#823)', () => {
    const all = [100, 101, 102].flatMap((seed) => simulate('veteran', seed, 6).surfaced);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) expect(s.age).toBeGreaterThan(s.net ? 1.6 : 0.85);
  }, 120_000);
});

describe('botit jäällä (#140)', () => {
  // Normaalilla 9 siementä × 10 min: aloittelija 26, tavallinen 25 ja konkari 37
  // kalaa (pelaajaa matkiva `simulateIceAngler` noin 7 kalaa / 10 min); helpolla
  // 13–16 kalaa / 10 min. Paikka ratkaisee: osa kymmenminuuttisista jää tyhjäksi.
  it('botti kulkee kelkalla, kairaa avantoja ja saa pilkillä kalaa', () => {
    let caught = 0;
    for (const skill of BOT_SKILLS) {
      const r = simulateIce(skill, 200, 6, { difficulty: 'easy' });
      expect(r.drilled).toBeGreaterThan(0);
      expect(r.drops).toBeGreaterThan(0);
      // Lähtöpaikalle kairataan heti, ja kelkka pysyy jäällä.
      expect(r.dry).toBe(0);
      expect(r.borrowed).toBe(0);
      caught += r.caught;
    }
    expect(caught).toBeGreaterThan(5);
  }, 120_000);

  it('yhteislähdössä botti potkii rantaviivalta kalapaikalle ennen ensimmäistä avantoa', () => {
    for (const skill of BOT_SKILLS) {
      const r = simulateIce(skill, 31, 2, { lineStart: true });
      expect(r.dry).toBe(0);
      expect(r.firstHole).not.toBeNull();
      expect(distance(r.firstHole!, r.start)).toBeGreaterThan(8);
      // Ilman yhteislähtöä ensimmäinen avanto kairataan lähtöpaikalle.
      const still = simulateIce(skill, 31, 1);
      expect(distance(still.firstHole!, still.start)).toBeLessThan(3);
    }
  }, 60_000);

  it('aloittelija tulee toisen kairaamalle avannolle, konkari kairaa omansa', () => {
    // Valmiita avantoja lähtöpaikan ympärillä.
    const shared = (start: Vec2): Vec2[] =>
      [0, 1, 2, 3, 4, 5].map((k) => ({
        x: start.x + Math.cos(k) * (8 + 3 * k),
        y: start.y + Math.sin(k) * (8 + 3 * k),
      }));
    const open = (start: Vec2) => shared(start).filter((h) => water.isWater(h));
    let borrowed = 0;
    for (const seed of [200, 201, 203])
      borrowed += simulateIce('novice', seed, 8, { shared: open }).borrowed;
    expect(borrowed).toBeGreaterThan(0);
    expect(simulateIce('veteran', 200, 6, { shared: open }).borrowed).toBe(0);
  }, 120_000);

  it('jäätä lukeva botti kiertää heikon jään; aloittelija putoaa kerran ja oppii', () => {
    // Heikon jään kehä lähtöpaikan ympärillä: ulos pääsee vain sen yli.
    const ring = (start: Vec2): WeakSpot[] =>
      Array.from({ length: 16 }, (_, k) => ({
        pos: {
          x: start.x + Math.cos((k / 16) * Math.PI * 2) * 26,
          y: start.y + Math.sin((k / 16) * Math.PI * 2) * 26,
        },
        r: 6,
      }));
    let novice = 0;
    for (const seed of [200, 201, 203]) {
      const r = simulateIce('novice', seed, 8, { weakIce: ring, offshore: 45 });
      expect(r.falls).toBeLessThanOrEqual(1);
      novice += r.falls;
    }
    expect(novice).toBeGreaterThan(0);
    for (const skill of ['regular', 'veteran'] as const)
      expect(simulateIce(skill, 200, 8, { weakIce: ring, offshore: 45 }).falls).toBe(0);
  }, 120_000);
});

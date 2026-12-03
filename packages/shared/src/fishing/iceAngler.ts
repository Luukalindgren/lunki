import { LUNKINJARVI, LUNKINJARVI_BOTTOM } from '../map/lunkinjarvi';
import { LakeBottom } from '../map/bottom';
import { WaterBody } from '../map/waterBody';
import { findLaunchPoint } from '../map/geometry';
import { Rng } from '../rng';
import type { Vec2 } from '../vec2';
import { DIFFICULTIES, type Difficulty } from './difficulty';
import {
  DAYTIME,
  FISH_COUNT,
  NATIVE_SPECIES,
  createFishPopulation,
  stepFishPopulation,
  type FishConditions,
  type SpeciesId,
} from './fish';
import { createFishing, lureInfo, stepFishing, type FishingContext } from './fishing';
import { DEFAULT_TACKLE, type IceLureId } from './gear';
import { ICE, drillSpook } from './ice';

/** Pilkkijän saldo simulaatiosta. */
export interface IceResult {
  minutes: number;
  holes: number;
  follows: number;
  strikes: number;
  hooked: number;
  caught: number;
  missed: number;
  escaped: number;
  lineBroken: number;
  /** Saaliin yhteispaino (kg). */
  weight: number;
  /** Saalis lajeittain. */
  species: Partial<Record<SpeciesId, number>>;
}

export interface IceAnglerOptions {
  dt?: number;
  /** Nykäisyjen väli (s): nykäisy ja tauko. Infinity = pilkki paikallaan. */
  beat?: number;
  /** Näin kauan (s) ilman tärppiä, ja pilkkijä vaihtaa paikkaa. */
  patience?: number;
  /** Matka uudelle avannolle (s kelkalla). */
  travel?: number;
  /** Avantojen etäisyys rannasta (m); oletuksena vaihtelee 15–70 m. */
  shore?: number;
  /** Vastaiskun viive tärpistä (s). */
  react?: number;
  lure?: IceLureId;
  cond?: FishConditions;
}

let lake: { water: WaterBody; bottom: LakeBottom } | null = null;
function lunkinjarvi() {
  if (!lake) {
    const water = new WaterBody(LUNKINJARVI);
    const bottom = new LakeBottom(
      water,
      LUNKINJARVI.bounds,
      LUNKINJARVI_BOTTOM,
      LUNKINJARVI.reeds,
      LUNKINJARVI.piers,
    );
    lake = { water, bottom };
  }
  return lake;
}

/**
 * Tavallinen pilkkijä talven Lunkinjärvellä (#140): kairaa avannon, laskee
 * pilkin pohjan tuntumaan, nykäisee tasaiseen tahtiin ja vaihtaa paikkaa, kun
 * tärppiä ei kuulu. Vastaisku tulee pienellä viiveellä, ja kala kelataan
 * ylös jarruun koskematta. Saalistahdin viritykseen ja testeihin.
 */
export function simulateIceAngler(
  difficulty: Difficulty,
  seed: number,
  minutes = 10,
  opts: IceAnglerOptions = {},
): IceResult {
  const dt = opts.dt ?? 1 / 30;
  const beat = opts.beat ?? 2.5;
  const patience = opts.patience ?? 75;
  const travel = opts.travel ?? 12;
  const react = opts.react ?? 0.3;
  const cond = { ...(opts.cond ?? DAYTIME), season: 'winter' as const };
  const { water, bottom } = lunkinjarvi();
  const rng = new Rng(seed);
  const me = new Rng(seed ^ 0x9e3779b9);
  const world = {
    isWater: (p: Vec2) => water.isWater(p),
    depthAt: (p: Vec2) => bottom.depthAt(p),
  };
  const pop = createFishPopulation(
    { ...world, structures: bottom.structures },
    LUNKINJARVI.bounds,
    rng,
    FISH_COUNT,
    [...NATIVE_SPECIES],
    'winter',
  );
  const diff = DIFFICULTIES[difficulty];
  const s = createFishing({ ...DEFAULT_TACKLE, method: 'ice', iceLure: opts.lure ?? 'vertical' });
  const r: IceResult = {
    minutes,
    holes: 0,
    follows: 0,
    strikes: 0,
    hooked: 0,
    caught: 0,
    missed: 0,
    escaped: 0,
    lineBroken: 0,
    weight: 0,
    species: {},
  };
  let hole: Vec2 = { x: 0, y: 0 };
  /** Kalastus alkaa, kun matka ja kairaus on tehty. */
  let ready = 0;
  let quietSince = 0;
  let strikeAt = Infinity;
  let nextTwitch = 0;
  let press = false;
  const relocate = (t: number, first: boolean) => {
    hole = findLaunchPoint(
      water,
      LUNKINJARVI.bounds,
      () => me.next(),
      opts.shore ?? me.range(15, 70),
    );
    ready = t + (first ? 0 : travel) + ICE.drillTime;
    drillSpook(pop, hole, world.depthAt(hole), rng);
    r.holes++;
  };
  relocate(0, true);
  const end = minutes * 60;
  for (let t = 0; t < end; t += dt) {
    const fishing = t >= ready;
    const ctx: FishingContext = {
      tubePos: { x: hole.x - ICE.holeAhead, y: hole.y },
      heading: 0,
      ...world,
      structureAt: (p) => bottom.structureAt(p),
      bottomTypeAt: (p) => bottom.bottomTypeAt(p),
      hole: fishing ? hole : null,
    };
    const fe = stepFishPopulation(pop, lureInfo(s, ctx), world, diff, rng, dt, cond);
    if (fe.follow !== undefined) r.follows++;
    const hooked = s.hookedId !== null;
    if (fishing && s.stage === 'idle' && quietSince < ready) {
      quietSince = t;
      nextTwitch = t + 3;
    }
    // Pilkki lasketaan uudella painalluksella: nappi käy välillä ylhäällä.
    press = !press;
    const drop = fishing && s.stage === 'idle' && press;
    const twitch = !hooked && s.stage === 'water' && (t >= strikeAt || t >= nextTwitch);
    if (twitch) {
      nextTwitch = t + beat;
      strikeAt = Infinity;
    }
    const ev = stepFishing(
      s,
      {
        aim: hole,
        castHeld: drop,
        reel: drop || (hooked && !s.landing),
        twitch,
        cancel: false,
        land: s.landing !== null && s.landing.age > 0.8,
      },
      { ...ctx, fish: { pop, diff, rng, strike: fe.strike } },
      dt,
    );
    if (ev.strike) {
      r.strikes++;
      strikeAt = t + react;
      quietSince = t;
    }
    if (ev.hooked) r.hooked++;
    if (ev.caught) {
      r.caught++;
      r.weight += ev.caught.weight;
      r.species[ev.caught.species] = (r.species[ev.caught.species] ?? 0) + 1;
      quietSince = t;
    }
    if (ev.missed) r.missed++;
    if (ev.escaped) r.escaped++;
    if (ev.lineBroken) r.lineBroken++;
    // Hiljainen avanto: pilkki ylös ja uuteen paikkaan.
    if (fishing && !hooked && s.struckId === null && t - quietSince > patience) {
      stepFishing(
        s,
        { aim: hole, castHeld: false, reel: false, cancel: false },
        { ...ctx, hole: null },
        dt,
      );
      relocate(t, false);
    }
  }
  return r;
}

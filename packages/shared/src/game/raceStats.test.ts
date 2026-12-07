import { describe, expect, it } from 'vitest';
import { SPECIES } from '../fishing/fish';
import { addRaceStats, emptyRaceStats, parseRaceStats, RaceStatsCounter } from './raceStats';

const isSpecies = (s: string) => s in SPECIES;
const tube = { x: 0, y: 0 };
const pike = { species: 'pike' as const, weight: 3.2 };

describe('kisan tilastot (#367)', () => {
  it('heitot lasketaan laskeutumisesta: pituus, pisin ja maalle heitot', () => {
    const c = new RaceStatsCounter();
    c.fishing({ cast: 0.8 }, tube, tube, null);
    c.fishing({ splash: { x: 30, y: 40 } }, tube, { x: 30, y: 40 }, null);
    c.fishing({ stuck: true }, tube, { x: 0, y: 12 }, null);
    expect(c.stats).toMatchObject({ casts: 2, longestCast: 50, castMeters: 62, landCasts: 1 });
  });

  it('jäällä pilkin lasku avantoon ei ole heitto (#140)', () => {
    const c = new RaceStatsCounter();
    c.ice = true;
    const hole = { x: 1, y: 0 };
    c.fishing({ cast: 0, splash: hole }, tube, hole, null);
    c.fishing({ cast: 0, splash: hole }, tube, hole, null);
    c.fishing({ strike: true }, tube, hole, null);
    expect(c.stats).toMatchObject({
      drops: 2,
      casts: 0,
      castMeters: 0,
      longestCast: 0,
      strikes: 1,
    });
    // Laskut lasketaan yhteen ja luetaan muistista kuten muutkin luvut.
    expect(addRaceStats(c.stats, c.stats).drops).toBe(4);
    expect(parseRaceStats({ drops: 7 }, isSpecies).drops).toBe(7);
    expect(parseRaceStats({}, isSpecies).drops).toBe(0);
  });

  it('kairatut avannot ja pisin aika samalla avannolla (#919)', () => {
    const c = new RaceStatsCounter();
    const a = { x: 0, y: 0 };
    const b = { x: 30, y: 0 };
    c.drilled();
    c.atHole(a, 0);
    c.atHole(a, 40);
    // Lyhyt siirtely ja paluu samalle avannolle: aika jatkuu.
    c.atHole(null, 41);
    c.atHole(null, 50);
    c.atHole({ x: 0.1, y: 0 }, 50);
    c.atHole(a, 70);
    expect(c.stats.longestHole).toBe(60);
    // Toinen avanto aloittaa alusta, eikä lyhyempi aika muuta pisintä.
    c.drilled();
    c.atHole(b, 80);
    c.atHole(b, 100);
    c.atHole(a, 110);
    c.atHole(a, 115);
    expect(c.stats).toMatchObject({ holes: 2, longestHole: 60 });
    const sum = addRaceStats(c.stats, { ...c.stats, holes: 1, longestHole: 90 });
    expect(sum).toMatchObject({ holes: 3, longestHole: 90 });
    expect(parseRaceStats({ holes: 4, longestHole: 75 }, isSpecies)).toMatchObject({
      holes: 4,
      longestHole: 75,
    });
    expect(parseRaceStats({}, isSpecies)).toMatchObject({ holes: 0, longestHole: 0 });
  });

  it('karannut kala muistetaan, vaikka koukku on jo tyhjä', () => {
    const c = new RaceStatsCounter();
    c.fishing({ strike: true, hooked: true }, tube, tube, pike);
    c.fishing({}, tube, tube, pike);
    c.fishing({ escaped: true }, tube, tube, null);
    c.fishing({ hooked: true }, tube, tube, { species: 'perch', weight: 0.2 });
    c.fishing({ lineBroken: true }, tube, tube, null);
    expect(c.stats).toMatchObject({
      strikes: 1,
      hooked: 2,
      escaped: 1,
      lineBreaks: 1,
      luresLost: 1,
      biggestLost: pike,
    });
  });

  it('pohjaan jäänyt viehe ei ole karannut kala', () => {
    const c = new RaceStatsCounter();
    c.fishing({ snagged: true }, tube, tube, null);
    c.fishing({ lineBroken: true, lureLost: true }, tube, tube, null);
    c.fishing({ lineCut: true }, tube, tube, null);
    expect(c.stats).toMatchObject({ snags: 1, luresLost: 2, biggestLost: null });
  });

  it('matka ja paikallaanolo kerran sekunnissa, trombin lento ei ole matkaa', () => {
    const c = new RaceStatsCounter();
    c.move({ x: 0, y: 0 }, 0);
    c.move({ x: 0.5, y: 0 }, 0.5); // liian pian: ohitetaan
    c.move({ x: 2, y: 0 }, 1);
    c.move({ x: 2.1, y: 0 }, 2);
    c.move({ x: 400, y: 0 }, 3);
    expect(c.stats.distance).toBeCloseTo(2.1);
    expect(c.stats.idleSeconds).toBe(1);
  });

  it('salama: lähin etäisyys ja osumat', () => {
    const c = new RaceStatsCounter();
    expect(c.stats.closestLightning).toBeNull();
    c.lightning(300, false);
    c.lightning(120, false);
    expect(c.stats.closestLightning).toBe(120);
    c.lightning(0, true);
    expect(c.stats).toMatchObject({ lightningHits: 1, closestLightning: 0 });
  });

  it('yhteistilastot: laskurit summataan, ennätykset paremman mukaan', () => {
    const a = { ...emptyRaceStats(), casts: 3, longestCast: 40, closestLightning: 90 };
    const b = { ...emptyRaceStats(), casts: 2, longestCast: 25, biggestLost: pike };
    expect(addRaceStats(a, b)).toMatchObject({
      casts: 5,
      longestCast: 40,
      closestLightning: 90,
      biggestLost: pike,
    });
  });

  it('muualta tulleet tilastot siistitään', () => {
    const s = parseRaceStats(
      {
        casts: 4,
        strikes: -3,
        escaped: 'kolme',
        longestCast: 1e9,
        closestLightning: 'lähellä',
        biggestLost: { species: 'valas', weight: 1000 },
        extra: 1,
      },
      isSpecies,
    );
    expect(s).toEqual({ ...emptyRaceStats(), casts: 4, longestCast: 1000 });
    expect(parseRaceStats(null, isSpecies)).toEqual(emptyRaceStats());
    expect(parseRaceStats({ biggestLost: pike, closestLightning: 12 }, isSpecies)).toMatchObject({
      biggestLost: pike,
      closestLightning: 12,
    });
  });
});

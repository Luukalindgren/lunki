import { describe, expect, it } from 'vitest';
import { LUNKINJARVI } from '../map/lunkinjarvi';
import { WaterBody } from '../map/waterBody';
import {
  ICE_BREAK,
  ICE_CRACK,
  WEAK_ICE,
  crackSpan,
  iceBreak,
  inCrack,
  isCrack,
  nearestWeakIce,
  openCrack,
  planCracks,
  planWeakIce,
  weakIceAt,
  type Crack,
} from './iceHazards';
import { planWeather, type WeatherLevel } from './weather';

const water = new WaterBody(LUNKINJARVI);
const { bounds } = LUNKINJARVI;
const winter = (seed: number, level: WeatherLevel) => planWeather(seed, level, 1800, 'winter');
const weak = (seed: number, level: WeatherLevel) =>
  planWeakIce(winter(seed, level), seed, water, bounds);

describe('heikko jää (#140)', () => {
  it('on vain talvella eikä tyynellä tasolla, ja kaaoksessa eniten', () => {
    expect(planWeakIce(planWeather(3, 'chaos', 1800), 3, water, bounds)).toEqual([]);
    expect(weak(3, 'calm')).toEqual([]);
    expect(weak(3, 'realistic').length).toBe(WEAK_ICE.count.realistic);
    expect(weak(3, 'chaos').length).toBe(WEAK_ICE.count.chaos);
  });

  it('on sama samalla siemenellä, jäällä ja irti rannasta ja toisistaan', () => {
    const spots = weak(7, 'lots');
    expect(weak(7, 'lots')).toEqual(spots);
    expect(weak(8, 'lots')).not.toEqual(spots);
    for (const s of spots) {
      expect(water.isWater(s.pos)).toBe(true);
      expect(water.closestShorePoint(s.pos, WEAK_ICE.shore)).toBeNull();
      expect(s.r).toBeGreaterThanOrEqual(WEAK_ICE.radius[0]);
      expect(s.r).toBeLessThanOrEqual(WEAK_ICE.radius[1]);
    }
    for (const a of spots)
      for (const b of spots)
        if (a !== b)
          expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeGreaterThanOrEqual(
            WEAK_ICE.gap - 0.2,
          );
  });

  it('enemmistö kohdista on rannan lähellä', () => {
    const spots = weak(11, 'chaos');
    const near = spots.filter((s) => water.closestShorePoint(s.pos, WEAK_ICE.near) !== null);
    expect(near.length).toBeGreaterThan(spots.length * 0.4);
  });

  it('pettää tultaessa, ei päältä lähdettäessä', () => {
    const spot = weak(5, 'some')[0]!;
    const inside = { x: spot.pos.x + spot.r - 0.1, y: spot.pos.y };
    const outside = { x: spot.pos.x + spot.r + 0.1, y: spot.pos.y };
    expect(weakIceAt([spot], inside)).toBe(spot);
    expect(weakIceAt([spot], outside)).toBeNull();
    expect(nearestWeakIce([spot], outside)!.edge).toBeCloseTo(0.1);
    expect(iceBreak([spot], [], 0, inside, inside)).toBeNull();
    expect(iceBreak([spot], [], 0, outside, outside)).toBeNull();
    const fall = iceBreak([spot], [], 0, outside, inside)!;
    expect(fall.cause).toBe('weak');
    // Ylös kömmitään reunan ulkopuolelle siltä puolelta, jolta tultiin.
    expect(weakIceAt([spot], fall.out)).toBeNull();
    expect(fall.out.x - (spot.pos.x + spot.r)).toBeCloseTo(ICE_BREAK.out);
    expect(weakIceAt([spot], fall.hole)).toBe(spot);
    // Kantavalta jäältä ei pudota uudelleen.
    expect(iceBreak([spot], [], 0, fall.out, fall.out)).toBeNull();
  });
});

describe('railot (#140)', () => {
  const count = (level: WeatherLevel) => {
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) n += planCracks(winter(seed, level), seed, 1800).length;
    return n;
  };

  it('repeävät vain kovimmilla säätasoilla ja vain jäähän', () => {
    expect(count('calm')).toBe(0);
    expect(count('realistic')).toBe(0);
    expect(count('some')).toBe(0);
    const lots = count('lots');
    expect(lots).toBeGreaterThan(0);
    expect(count('chaos')).toBeGreaterThan(lots * 2);
    expect(planCracks(planWeather(4, 'chaos', 1800), 4, 1800)).toEqual([]);
  });

  it('ovat samat samalla siemenellä ja varoitusajan päässä toisistaan', () => {
    const events = planCracks(winter(9, 'chaos'), 9, 1800);
    expect(planCracks(winter(9, 'chaos'), 9, 1800)).toEqual(events);
    for (let i = 1; i < events.length; i++)
      expect(events[i]!.t - events[i - 1]!.t).toBeGreaterThanOrEqual(ICE_CRACK.warning * 3 - 0.02);
    expect(events[0]!.t).toBeGreaterThan(ICE_CRACK.warning);
  });

  const target = { x: 0, y: 0 };
  const event = planCracks(winter(9, 'chaos'), 9, 1800)[0]!;

  it('kulkee pilkkijän läheltä ja pysyy jäällä', () => {
    expect(water.isWater(target)).toBe(true);
    for (let seed = 1; seed <= 40; seed++) {
      const c = openCrack({ t: 100, seed }, [target], water, bounds);
      expect(openCrack({ t: 100, seed }, [target], water, bounds)).toEqual(c);
      expect(water.isWater(c.at)).toBe(true);
      const ux = Math.cos(c.dir);
      const uy = Math.sin(c.dir);
      const side = -(target.x - c.at.x) * uy + (target.y - c.at.y) * ux;
      expect(Math.abs(side)).toBeLessThanOrEqual(ICE_CRACK.pass + 0.05);
      expect(c.until - c.t).toBeGreaterThanOrEqual(ICE_CRACK.open[0] - 0.01);
      for (const d of [c.ahead, -c.behind])
        expect(water.isWater({ x: c.at.x + ux * d, y: c.at.y + uy * d })).toBe(true);
    }
  });

  it('ilman pilkkijöitä repeää jonnekin järvelle', () => {
    const c = openCrack(event, [], water, bounds);
    expect(water.isWater(c.at)).toBe(true);
  });

  const crack: Crack = { t: 10, until: 60, at: { x: 0, y: 0 }, dir: 0, ahead: 100, behind: 50 };

  it('repeää alkukohdastaan kumpaankin suuntaan ja jäätyy umpeen', () => {
    expect(crackSpan(crack, 9.9)).toBeNull();
    expect(crackSpan(crack, 11)).toEqual({ ahead: ICE_CRACK.speed, behind: ICE_CRACK.speed });
    expect(crackSpan(crack, 30)).toEqual({ ahead: 100, behind: 50 });
    expect(crackSpan(crack, 60)).toBeNull();
    const far = { x: 40, y: 0 };
    expect(inCrack(crack, 11, far)).toBe(false);
    expect(inCrack(crack, 20, far)).toBe(true);
    expect(inCrack(crack, 20, { x: 40, y: ICE_CRACK.width / 2 + 0.1 })).toBe(false);
    expect(inCrack(crack, 20, { x: -60, y: 0 })).toBe(false);
  });

  it('pudottaa kohdalla olevan ja nostaa hänet lähemmälle reunalle', () => {
    const p = { x: 20, y: 0.3 };
    expect(iceBreak([], [crack], 5, p, p)).toBeNull();
    const fall = iceBreak([], [crack], 20, p, p)!;
    expect(fall.cause).toBe('crack');
    expect(fall.hole).toEqual({ x: 20, y: 0 });
    expect(fall.out.y).toBeCloseTo(ICE_CRACK.width / 2 + ICE_BREAK.out);
    expect(inCrack(crack, 20, fall.out)).toBe(false);
    const other = iceBreak([], [crack], 20, { x: 20, y: -0.3 }, { x: 20, y: -0.3 })!;
    expect(other.out.y).toBeCloseTo(-(ICE_CRACK.width / 2 + ICE_BREAK.out));
  });
});

describe('railo verkon yli (#140)', () => {
  it('vain kokonainen railo kelpaa viestiksi', () => {
    const crack = openCrack({ t: 60, seed: 5 }, [{ x: 0, y: 0 }], water, bounds);
    expect(isCrack(crack)).toBe(true);
    expect(isCrack(JSON.parse(JSON.stringify(crack)))).toBe(true);
    expect(isCrack(null)).toBe(false);
    expect(isCrack({ ...crack, at: null })).toBe(false);
    expect(isCrack({ ...crack, dir: 'x' })).toBe(false);
    expect(isCrack({ ...crack, until: Infinity })).toBe(false);
    expect(isCrack({ ...crack, at: { x: 1 } })).toBe(false);
  });
});

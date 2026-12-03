import { describe, expect, it } from 'vitest';
import { SLED_PHYSICS, craftFor, SLED_CRAFT } from './sled';
import { CRAFTS } from './boat';
import { createTube, stepTube, type TubeInput, type TubeState } from './tube';

const DT = 1 / 60;
const REST: TubeInput = { kick: 0, turn: 0, sprint: false };

function run(s: TubeState, input: TubeInput, seconds: number, wind?: { x: number; y: number }) {
  for (let t = 0; t < seconds; t += DT) s = stepTube(s, input, DT, wind, 1, SLED_PHYSICS);
  return s;
}

const speed = (s: TubeState) => Math.hypot(s.vel.x, s.vel.y);

describe('potkukelkka', () => {
  it('kulkee katseen suuntaan, rengas selkä edellä', () => {
    const sled = run(createTube({ x: 0, y: 0 }, 0), { kick: 1, turn: 0, sprint: false }, 3);
    expect(sled.pos.x).toBeGreaterThan(2);
    let tube = createTube({ x: 0, y: 0 }, 0);
    for (let t = 0; t < 3; t += DT) tube = stepTube(tube, { kick: 1, turn: 0, sprint: false }, DT);
    expect(tube.pos.x).toBeLessThan(-1);
  });

  it('vauhti on noin 3 m/s ja kiivain potkuin yli 4 m/s', () => {
    const cruise = run(createTube({ x: 0, y: 0 }, 0), { kick: 1, turn: 0, sprint: false }, 30);
    expect(cruise.pos.x / 30).toBeGreaterThan(2.3);
    expect(speed(cruise)).toBeLessThan(4);
    let s = createTube({ x: 0, y: 0 }, 0);
    let top = 0;
    for (let t = 0; t < 12; t += DT) {
      s = stepTube(s, { kick: 1, turn: 0, sprint: true }, DT, undefined, 1, SLED_PHYSICS);
      top = Math.max(top, speed(s));
    }
    expect(top).toBeGreaterThan(4);
    expect(top).toBeLessThan(6);
  });

  it('liukuu potkujen jälkeen pitkään ja pysähtyy lopulta kokonaan', () => {
    const moving = run(createTube({ x: 0, y: 0 }, 0), { kick: 1, turn: 0, sprint: false }, 15);
    const after = run(moving, REST, 3);
    expect(after.pos.x - moving.pos.x).toBeGreaterThan(4);
    const stopped = run(moving, REST, 60);
    expect(speed(stopped)).toBe(0);
    expect(stopped.pos.x - moving.pos.x).toBeGreaterThan(12);
    expect(stopped.pos.x - moving.pos.x).toBeLessThan(40);
  });

  it('jarruttaa vastapotkulla muutamassa metrissä eikä lähde heti peruuttamaan', () => {
    const moving = run(createTube({ x: 0, y: 0 }, 0), { kick: 1, turn: 0, sprint: false }, 15);
    const braked = run(moving, { kick: -1, turn: 0, sprint: false }, 1.5);
    expect(braked.pos.x - moving.pos.x).toBeLessThan(4);
    expect(braked.vel.x).toBeLessThan(0.5);
    expect(braked.vel.x).toBeGreaterThan(-0.6);
  });

  it('käännös kääntää vauhdin: jalakset eivät liu’u sivuttain', () => {
    let s = run(createTube({ x: 0, y: 0 }, 0), { kick: 1, turn: 0, sprint: false }, 10);
    s = run(s, { kick: 1, turn: 1, sprint: false }, 4);
    const dir = Math.atan2(s.vel.y, s.vel.x);
    const off = Math.abs(Math.atan2(Math.sin(dir - s.heading), Math.cos(dir - s.heading)));
    expect(off).toBeLessThan(0.35);
    expect(speed(s)).toBeGreaterThan(1.5);
  });

  it('tuuli ei liikuta seisovaa kelkkaa', () => {
    const s = run(createTube({ x: 5, y: 5 }, 1), REST, 30, { x: 14, y: 0 });
    expect(s.pos).toEqual({ x: 5, y: 5 });
  });

  it('talvella kulkupeli on aina potkukelkka', () => {
    expect(craftFor('boat', 'winter')).toBe(SLED_CRAFT);
    expect(craftFor('tube', 'winter')).toBe(SLED_CRAFT);
    expect(craftFor('boat', 'summer')).toBe(CRAFTS.boat);
    expect(craftFor('tube', 'autumn')).toBe(CRAFTS.tube);
  });
});

import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { fishLengthCm, type Fish } from '@lunki/shared';
import { ICE_PILE, LandingView, landedLength, pileSpot, type LandedFishPose } from './landingView';

const tip = new THREE.Vector3(0, 2, 0);
const tube = { x: 0, y: 0 };
const spriteOf = (view: LandingView) =>
  view.group.children.find((c): c is THREE.Sprite => (c as THREE.Sprite).isSprite)!;

describe('nostonäkymä', () => {
  it('kertoo kalan lajin ja asennon modernia ilmettä varten (#650)', () => {
    const view = new LandingView();
    expect(view.group.name).toBe('landing');
    expect(view.group.children.some((c) => c.name === 'landing-net')).toBe(true);
    const sprite = spriteOf(view);
    const fish = { species: 'pike', weight: 2, pos: { x: 3, y: 1 }, heading: 0.8 } as Fish;

    // Väsynyt kala kyljellään pinnassa.
    view.update(fish, true, tip, tube, 0);
    const surfaced = sprite.userData.fish as LandedFishPose;
    expect(surfaced.species).toBe('pike');
    expect(surfaced.hang).toBe(0);
    expect(surfaced.heading).toBe(0.8);

    // Ei kalaa: asento tyhjenee kuvan mukana.
    view.update(null, false, tip, tube, 0);
    expect(sprite.visible).toBe(false);
    expect(sprite.userData.fish).toBeNull();

    // Nosto siimasta kalastajan silmin: kala roikkuu pää ylöspäin.
    view.pov = true;
    view.start({ by: 'hand', at: { x: 3, y: 1 } }, 'perch', 0.3);
    view.update(null, false, tip, tube, 0);
    const lifted = sprite.userData.fish as LandedFishPose;
    expect(lifted.species).toBe('perch');
    expect(lifted.hang).toBe(1);
    view.dispose();
  });

  it('avannolla kalan pää nousee avannosta pystyssä (#140)', () => {
    const view = new LandingView();
    view.pov = true;
    const fish = { species: 'perch', weight: 0.3, pos: { x: 3, y: 1 }, heading: 0.8 } as Fish;
    const hole = { x: 0.9, y: 0 };
    view.update(fish, false, tip, tube, 0, hole);
    const sprite = spriteOf(view);
    expect((sprite.userData.fish as LandedFishPose).hang).toBe(1);
    // Kala on avannon kohdalla, ja suurin osa siitä on jään alla.
    expect(sprite.position.x).toBeCloseTo(0.9, 6);
    expect(sprite.position.y).toBeGreaterThan(0);
    expect(sprite.position.y).toBeLessThan(landedLength('perch', 0.3) / 2);
    view.dispose();
  });

  it('avannosta kala nostetaan kyljelleen jäälle eikä vavan kärjen yläpuolelle (#906)', () => {
    for (const pov of [true, false]) {
      let clock = 1000;
      const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
      const view = new LandingView();
      view.pov = pov;
      // Pilkkivavan kärki on matalalla kalastajan edessä.
      const iceTip = new THREE.Vector3(0.8, 0.6, 0);
      view.start({ by: 'hand', at: { x: 0.9, y: 0 } }, 'pike', 1.8, true);
      // Noston alussa kala on vielä avannolla.
      view.update(null, false, iceTip, tube, 0);
      const sprite = spriteOf(view);
      expect(sprite.position.x).toBeCloseTo(0.9, 1);
      clock += 1500;
      view.update(null, false, iceTip, tube, 0);
      const pose = sprite.userData.fish as LandedFishPose;
      // Lopussa kala makaa poikittain jäällä, ei roiku pystyssä.
      expect(pose.hang).toBe(0);
      expect(pose.heading).toBeCloseTo(Math.PI / 2, 6);
      if (pov) expect(sprite.position.y).toBeLessThan(iceTip.y);
      view.dispose();
      spy.mockRestore();
    }
  });

  it('jäälle nostetut kalat jäävät avannon viereen, kunnes kalastaja lähtee (#913)', () => {
    let clock = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const view = new LandingView();
    const iceTip = new THREE.Vector3(0.8, 0.6, 0);
    const pileFish = () =>
      view.group.children
        .filter((c) => c.name === 'landing')
        .map((g) => g.children[0] as THREE.Sprite)
        .filter((s) => s.visible);
    // Rivin kalat ovat omia landing-ryhmiään (Moderni tekee niistä mallit).
    expect(view.group.children.filter((c) => c.name === 'landing')).toHaveLength(ICE_PILE.max);
    const catchOne = (species: 'perch' | 'pike') => {
      view.start({ by: 'hand', at: { x: 0.9, y: 0 } }, species, 0.3, true);
      view.update(null, false, iceTip, tube, 0);
      clock += 3000;
      view.update(null, false, iceTip, tube, 0);
    };
    catchOne('perch');
    expect(view.onIce).toBe(1);
    const [first] = pileFish();
    expect((first!.userData.fish as LandedFishPose).species).toBe('perch');
    // Rivi on kalastajan vasemmalla puolella, ei avannon takana siiman päällä (#937).
    const spot = pileSpot(tube, 0);
    expect(spot.y - tube.y).toBeCloseTo(ICE_PILE.side, 6);
    expect(first!.position.x).toBeCloseTo(spot.x, 6);
    expect(first!.position.z).toBeCloseTo(-spot.y, 6);
    // Toinen kala laskeutuu noston paikalle ja edellinen väistää taaksepäin.
    view.start({ by: 'hand', at: { x: 0.9, y: 0 } }, 'pike', 0.8, true);
    view.update(null, false, iceTip, tube, 0);
    expect(pileFish()[0]!.position.x).toBeCloseTo(spot.x - ICE_PILE.step, 6);
    clock += 3000;
    view.update(null, false, iceTip, tube, 0);
    const two = pileFish();
    expect(two.map((s) => (s.userData.fish as LandedFishPose).species)).toEqual(['pike', 'perch']);
    expect(two[0]!.position.x).toBeCloseTo(spot.x, 6);
    expect(two[1]!.position.x).toBeCloseTo(spot.x - ICE_PILE.step, 6);
    // Kalastaja potkii pois: kalat lähtevät mukaan.
    view.update(null, false, iceTip, { x: -ICE_PILE.carry - 0.5, y: 0 }, 0);
    expect(view.onIce).toBe(0);
    expect(pileFish()).toHaveLength(0);
    // Avovedellä nostettu kala ei jää mihinkään.
    view.start({ by: 'hand', at: { x: 3, y: 0 } }, 'perch', 0.3);
    view.update(null, false, tip, tube, 0);
    clock += 3000;
    view.update(null, false, tip, tube, 0);
    expect(view.onIce).toBe(0);
    view.dispose();
    spy.mockRestore();
  });

  it('haavissa kala on poikittain kalastajan edessä (#773)', () => {
    for (const pov of [true, false]) {
      const view = new LandingView();
      view.pov = pov;
      view.start({ by: 'net', at: { x: 3, y: 1 } }, 'pike', 4);
      view.update(null, false, tip, tube, 0.4);
      const pose = spriteOf(view).userData.fish as LandedFishPose;
      expect(pose.hang).toBe(0);
      // Kuono kalastajasta katsoen vasemmalle, ei menosuuntaan.
      expect(pose.heading).toBeCloseTo(0.4 + Math.PI / 2, 6);
      view.dispose();
    }
  });
});

describe('nostetun kalan koko', () => {
  const lift = (pov: boolean, species: 'perch' | 'pike', weight: number) => {
    const view = new LandingView();
    view.pov = pov;
    view.start({ by: 'net', at: { x: 3, y: 1 } }, species, weight);
    view.update(null, false, tip, tube, 0);
    const sprite = spriteOf(view);
    const size = { w: sprite.scale.x, x: sprite.position.x, z: sprite.position.z };
    view.dispose();
    return size;
  };

  it('on sama järven tasolta ja ylhäältä, samassa paikassa', () => {
    const level = lift(true, 'pike', 6);
    const top = lift(false, 'pike', 6);
    expect(top.w).toBeCloseTo(level.w, 6);
    expect(top.w).toBeCloseTo(landedLength('pike', 6), 6);
    expect(top.x).toBeCloseTo(level.x, 1);
    expect(top.z).toBeCloseTo(level.z, 1);
  });

  it('tulee kalan pituudesta: iso kala on kuvassa yhtä monta kertaa pidempi', () => {
    const ratio = fishLengthCm('pike', 10) / fishLengthCm('perch', 0.1);
    expect(ratio).toBeGreaterThan(4);
    for (const pov of [true, false])
      expect(lift(pov, 'pike', 10).w / lift(pov, 'perch', 0.1).w).toBeCloseTo(ratio, 6);
  });
});

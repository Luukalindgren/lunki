import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { ICE_CRACK, type Crack } from '@lunki/shared';
import { IceHazardsView, PLUNGE_HOLE } from './iceHazardsView';

const spots = [
  { pos: { x: 10, y: 20 }, r: 3 },
  { pos: { x: -40, y: 5 }, r: 4.5 },
];
const crack: Crack = { t: 10, until: 60, at: { x: 0, y: 0 }, dir: 0, ahead: 100, behind: 40 };

describe('jään vaarojen näkymä (#140)', () => {
  it('heikon jään kohdat ovat kaksi piirtokutsua oikeilla paikoillaan', () => {
    const view = new IceHazardsView(spots);
    const weak = view.group.getObjectByName('weak-ice') as THREE.InstancedMesh;
    expect(weak.count).toBe(2);
    expect(view.group.children.filter((c) => c.name.startsWith('weak-ice')).length).toBe(2);
    const m = new (weak.matrix.constructor as typeof THREE.Matrix4)();
    weak.getMatrixAt(0, m);
    // Pelin y on maailman -z.
    expect(m.elements[12]).toBeCloseTo(10);
    expect(m.elements[14]).toBeCloseTo(-20);
  });

  it('ilman vaaroja mitään ei piirretä', () => {
    const view = new IceHazardsView([]);
    const weak = view.group.getObjectByName('weak-ice') as THREE.InstancedMesh;
    expect(weak.count).toBe(0);
    view.update([], 5, null);
    expect(view.shownCracks).toBe(0);
  });

  it('railo kasvaa alkukohdastaan ja häviää jäätyessään', () => {
    const view = new IceHazardsView([]);
    view.update([crack], 9, null);
    expect(view.shownCracks).toBe(0);
    view.update([crack], 11, null);
    expect(view.shownCracks).toBe(1);
    const group = view.group.getObjectByName('ice-crack')!;
    const water = group.children[1]!;
    expect(water.scale.x).toBeCloseTo(ICE_CRACK.speed * 2);
    expect(water.scale.y).toBeCloseTo(ICE_CRACK.width);
    view.update([crack], 30, null);
    expect(water.scale.x).toBeCloseTo(140);
    // Keskikohta on auki olevan osan puolivälissä.
    expect(group.position.x).toBeCloseTo(30);
    // Lopussa railo kapenee umpeen.
    view.update([crack], 59, null);
    expect(water.scale.y).toBeLessThan(ICE_CRACK.width / 2);
    view.update([crack], 60, null);
    expect(view.shownCracks).toBe(0);
  });

  it('ylhäältä railo on vähintään parin kuvapisteen levyinen', () => {
    const view = new IceHazardsView([]);
    view.update([crack], 30, 2);
    const water = view.group.getObjectByName('ice-crack')!.children[1]!;
    expect(water.scale.y).toBeCloseTo(4);
  });

  it('jäihin pudonneen aukko näkyy hetken ja jäätyy umpeen', () => {
    const view = new IceHazardsView([]);
    view.addPlunge({ x: 3, y: 4 }, 100);
    view.update([], 101, null);
    const hole = view.group.children.find((c) => c.name === 'ice-plunge' && c.visible)!;
    expect(hole.position.x).toBeCloseTo(3);
    expect(hole.position.z).toBeCloseTo(-4);
    view.update([], 100 + PLUNGE_HOLE.seconds + 1, null);
    expect(view.group.children.some((c) => c.name === 'ice-plunge' && c.visible)).toBe(false);
  });
});

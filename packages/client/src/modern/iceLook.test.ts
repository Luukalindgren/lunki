import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ICE } from '@lunki/shared';
import { IceHolesView } from '../game/iceHolesView';
import { IceHazardsView } from '../game/iceHazardsView';
import { holeShape, IceLook, weakShape } from './iceLook';

const added = (o: THREE.Object3D) => o.children.filter((c) => c.name === 'modern-ice');
/** Kärjet etäisyyden mukaan: [säde, punainen, peitto]. */
const rings = (shape: THREE.BufferGeometry) => {
  const pos = shape.getAttribute('position');
  const col = shape.getAttribute('color');
  return Array.from({ length: pos.count }, (_, i) => ({
    r: Math.hypot(pos.getX(i), pos.getY(i)),
    red: col.getX(i),
    alpha: col.getW(i),
  }));
};

describe('jää modernissa ilmeessä (#140)', () => {
  it('avanto on pyöreä, vesi tumma ja sohjo häipyy lumeen', () => {
    const r = ICE.holeRadius;
    const shape = holeShape(r);
    const points = rings(shape);
    // Vesi avannon säteen sisällä on tumma ja peittävä.
    for (const p of points.filter((p) => p.r < r * 0.9)) {
      expect(p.red).toBeLessThan(0.05);
      expect(p.alpha).toBe(1);
    }
    // Reuna yltää pelin sohjorenkaan kokoiseksi ja on siellä läpinäkyvä.
    const edge = Math.max(...points.map((p) => p.r));
    expect(edge).toBeGreaterThan(r * 2.4);
    expect(edge).toBeLessThan(r * 3.2);
    for (const p of points.filter((p) => p.r > r * 2.4)) expect(p.alpha).toBe(0);
    // Pinta näkyy jään päältä: kolmiot kiertävät vastapäivään ylhäältä (+z).
    const pos = shape.getAttribute('position');
    const index = shape.getIndex()!;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1)).sub(a);
      c.fromBufferAttribute(pos, index.getX(i + 2)).sub(a);
      expect(b.cross(c).z).toBeGreaterThanOrEqual(0);
    }
  });

  it('kesken olevan kairauksen sohjossa ei ole vettä', () => {
    for (const p of rings(holeShape(ICE.holeRadius, false))) expect(p.red).toBeGreaterThan(0.2);
  });

  it('heikko jää näkyy vaaran kokoisena ja sulautuu reunaltaan', () => {
    const points = rings(weakShape());
    // Laikku peittää vahvasti lähelle vaaran reunaa (säde 1) asti.
    for (const p of points.filter((p) => p.r < 0.8)) expect(p.alpha).toBeGreaterThan(0.75);
    const edge = Math.max(...points.map((p) => p.r));
    expect(edge).toBeGreaterThan(1);
    expect(edge).toBeLessThan(1.2);
    for (const p of points.filter((p) => p.r > 1)) expect(p.alpha).toBe(0);
  });

  it('piirtää avannot ja heikon jään pelin paikoille ja palauttaa pelin pinnat', () => {
    const scene = new THREE.Scene();
    const holes = new IceHolesView();
    const hazards = new IceHazardsView([{ pos: { x: 30, y: 10 }, r: 6 }]);
    scene.add(holes.group, hazards.group);
    holes.update([{ x: 1, y: 2 }], 1, [{ at: { x: 4, y: 4 }, progress: 0.5 }], null);
    const [slush, water] = holes.group.children as THREE.InstancedMesh[];
    const weak = hazards.group.getObjectByName('weak-ice') as THREE.InstancedMesh;
    const core = hazards.group.getObjectByName('weak-ice-core') as THREE.InstancedMesh;
    const pending = holes.group.children.find(
      (c) => (c as THREE.Mesh).isMesh && !(c as THREE.InstancedMesh).isInstancedMesh,
    )!;

    const look = new IceLook(scene);
    look.update();
    const game = [slush, water, weak, core].map((m) => m!.material as THREE.Material);
    for (const material of game) expect(material.visible).toBe(false);
    const [hole] = added(holes.group) as THREE.InstancedMesh[];
    const [patch] = added(hazards.group) as THREE.InstancedMesh[];
    // Sama paikkataulukko: avannot ja laikut ovat pelin kohdissa ja määrä pelin.
    expect(hole!.instanceMatrix).toBe(slush!.instanceMatrix);
    expect(hole!.count).toBe(1);
    expect(patch!.instanceMatrix).toBe(weak.instanceMatrix);
    expect(patch!.count).toBe(1);
    // Läpikuultava pinta ei kirjoita alfaan (usvan tiheys) eikä syvyyteen.
    const material = hole!.material as THREE.MeshBasicMaterial;
    expect(material.blendDstAlpha).toBe(THREE.OneFactor);
    expect(material.depthWrite).toBe(false);
    // Kesken oleva kairaus saa sohjon pelin renkaan lapsena (koko edistymisestä).
    expect(added(pending)).toHaveLength(1);

    holes.update(
      [
        { x: 1, y: 2 },
        { x: 5, y: 5 },
      ],
      2,
      [],
      null,
    );
    look.update();
    expect(hole!.count).toBe(2);

    look.dispose();
    for (const material of game) expect(material.visible).toBe(true);
    expect(added(holes.group)).toHaveLength(0);
    expect(added(hazards.group)).toHaveLength(0);
    expect(added(pending)).toHaveLength(0);
  });
});

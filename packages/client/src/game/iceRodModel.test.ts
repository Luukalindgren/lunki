import * as THREE from 'three';
import { DEFAULT_APPEARANCE } from '@lunki/shared';
import { describe, expect, it } from 'vitest';
import { buildIceRod, ICE_ROD_MODEL } from './iceRodModel';
import { ROD_COLOR } from './rodModel';
import { ROD_BUTT, aimRod, applyAppearance, createTubeMesh, setRodKind } from './tubeMesh';

describe('pilkkivapa (#899)', () => {
  it('malli on puolavapa: vihreä puola ja siima pelaajan värillä', () => {
    const line = new THREE.MeshBasicMaterial({ color: 0xd23a2a });
    const rod = buildIceRod((color) => new THREE.MeshBasicMaterial({ color }), line, true);
    const colors = new Set<number>();
    let lineParts = 0;
    rod.group.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (!m) return;
      colors.add(m.color.getHex());
      if (m === line) lineParts++;
    });
    expect(colors.has(ROD_COLOR.iceSpool)).toBe(true);
    expect(colors.has(ROD_COLOR.cork)).toBe(true);
    // Siimakerros ja kyljen reiät.
    expect(lineParts).toBe(9);
    expect(rod.spool.children).toContain(rod.line);
    // Malli ulottuu kahvan päästä aihion päähän; kärkilangan piirtää kutsuja.
    const box = new THREE.Box3().setFromObject(rod.group);
    expect(box.min.x).toBeCloseTo(ICE_ROD_MODEL.butt, 3);
    expect(box.max.x).toBeCloseTo(ICE_ROD_MODEL.blank, 3);
  });

  it('kalastajan kädessä puolavapa vaihtuu virvelin tilalle ja takaisin', () => {
    const g = createTubeMesh();
    const part = (name: string) => g.getObjectByName(name)!;
    expect(part('rod-ice').visible).toBe(false);
    expect(part('rod-bead').visible).toBe(false);

    setRodKind(g, 'ice');
    expect(part('rod-ice').visible).toBe(true);
    expect(part('rod-bead').visible).toBe(true);
    expect(part('rod-reel').visible).toBe(false);
    expect(part('rod-grip').visible).toBe(false);
    // Kärki on alle metrin päässä kädestä, ja merkkihelmi on kärjessä.
    const tip = g.worldToLocal(aimRod(g));
    expect(tip.distanceTo(ROD_BUTT)).toBeCloseTo(0.27 + ICE_ROD_MODEL.tip * 1.3, 2);
    expect(part('rod-bead').position.distanceTo(tip)).toBeLessThan(1e-6);

    setRodKind(g, 'spin');
    expect(part('rod-ice').visible).toBe(false);
    expect(part('rod-bead').visible).toBe(false);
    expect(part('rod-reel').visible).toBe(true);
    expect(part('rod-grip').visible).toBe(true);
    expect(g.worldToLocal(aimRod(g)).distanceTo(ROD_BUTT)).toBeCloseTo(2.1, 2);
  });

  it('puolan siima seuraa pelaajan siiman väriä', () => {
    const g = createTubeMesh({ ...DEFAULT_APPEARANCE, line: 0xf6d04d });
    const colors = () => {
      const seen = new Set<number>();
      g.getObjectByName('rod-ice')!.traverse((c) => {
        if (c.userData.tint === 'line')
          seen.add(((c as THREE.Mesh).material as THREE.MeshLambertMaterial).color.getHex());
      });
      return [...seen];
    };
    expect(colors()).toEqual([0xf6d04d]);
    applyAppearance(g, { ...DEFAULT_APPEARANCE, line: 0xd23a2a });
    expect(colors()).toEqual([0xd23a2a]);
  });
});

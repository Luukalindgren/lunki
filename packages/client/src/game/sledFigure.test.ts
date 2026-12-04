import type * as THREE from 'three';
import { DEFAULT_APPEARANCE } from '@lunki/shared';
import { describe, expect, it } from 'vitest';
import { poseSled, setSledFigure, showSledBody, type SledPose } from './sledFigure';
import { createTubeMesh } from './tubeMesh';

const pose = (over: Partial<SledPose>): SledPose => ({
  sit: 0,
  drill: 0,
  progress: null,
  kickPhase: 0,
  emoting: false,
  time: 0,
  ...over,
});

/** Näkyvät saappaat: jalkojen osat, jotka on värjätty räpylöiden värillä. */
function boots(group: THREE.Group): number {
  let n = 0;
  group.traverseVisible((c) => {
    if (c.userData.tint === 'fins' && c.name === '') n++;
  });
  return n;
}

const arms = (group: THREE.Group) =>
  group.children.filter((c) => c.name === 'arm-left' || c.name === 'arm-right');

describe('talven hahmo kalastajan silmin (#903)', () => {
  const figure = () => {
    const group = createTubeMesh(DEFAULT_APPEARANCE);
    setSledFigure(group, true, DEFAULT_APPEARANCE);
    return group;
  };

  it('omin silmin ylävartalo on piilossa mutta jalat näkyvät', () => {
    const group = figure();
    showSledBody(group, false);
    for (const p of [pose({}), pose({ drill: 1, progress: 0.5 }), pose({ sit: 1 })]) {
      poseSled(group, p);
      expect(arms(group).some((a) => a.visible)).toBe(false);
      // Kaksi saapasta, kummassakin varsi ja terä.
      expect(boots(group)).toBe(4);
    }
  });

  it('takaa koko hahmo näkyy, ja jalkoja on yhdet kerrallaan', () => {
    const group = figure();
    showSledBody(group, true);
    poseSled(group, pose({ sit: 1 }));
    expect(arms(group).every((a) => a.visible)).toBe(true);
    expect(boots(group)).toBe(4);
    poseSled(group, pose({}));
    expect(boots(group)).toBe(4);
  });
});

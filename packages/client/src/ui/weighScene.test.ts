import { describe, expect, it } from 'vitest';
import { fishPixels } from './fishArt';
import { SCENE_HEIGHT, SCENE_LOOKS, SCENE_WIDTH, sceneFishWidth, sceneLayout } from './weighScene';

describe('punnituskortin kuva muotoina', () => {
  it('kala ja kädet ovat kuvassa, ja kädet pitelevät kalaa', () => {
    for (const [species, kg] of [
      ['perch', 0.1],
      ['pike', 3],
      ['pike', 12],
    ] as const) {
      const px = fishPixels(species, sceneFishWidth(species, kg));
      const { fish, hands } = sceneLayout(px.width, px.height);
      expect(fish.x).toBeGreaterThanOrEqual(0);
      expect(fish.x + fish.width).toBeLessThanOrEqual(SCENE_WIDTH);
      expect(fish.y + fish.height).toBeLessThan(SCENE_HEIGHT);
      for (const hand of hands) {
        expect(hand.x).toBeGreaterThanOrEqual(fish.x - 3);
        expect(hand.x).toBeLessThanOrEqual(fish.x + fish.width + 3);
        expect(hand.y).toBeGreaterThan(fish.y);
        expect(hand.y).toBeLessThan(fish.y + fish.height);
      }
    }
  });

  it('jokaisella vuorokaudenajalla on taivas kummassakin ilmeessä', () => {
    for (const look of Object.values(SCENE_LOOKS)) {
      for (const time of ['morning', 'day', 'evening', 'night'] as const) {
        expect(look.skies[time].sky).toHaveLength(3);
      }
    }
    // Moderni maalaa kaukaisen metsän, Terävä ei.
    expect(SCENE_LOOKS.modern.skies.day.farTrees).toBeDefined();
    expect(SCENE_LOOKS.sharp.painted).toBe(false);
  });
});

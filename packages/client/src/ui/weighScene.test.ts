import { describe, expect, it } from 'vitest';
import { fishPixels } from './fishArt';
import { GROUND, WATERLINE, figureShapes, shapeBounds, shapeContains } from './weighFigure';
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

  it('talvella järven tilalla on hanki joka vuorokaudenaikana (#140)', () => {
    for (const look of Object.values(SCENE_LOOKS)) {
      for (const time of ['morning', 'day', 'evening', 'night'] as const) {
        expect(look.winter[time].snow).toBeDefined();
        expect(look.skies[time].snow).toBeUndefined();
        // Hanki on vaaleampi kuin saman hetken järvi.
        const light = (c: number) => (c >> 16) + ((c >> 8) & 0xff) + (c & 0xff);
        expect(light(look.winter[time].water[0])).toBeGreaterThan(light(look.skies[time].water[0]));
      }
    }
  });
});

describe('punnituskortin kalastaja (#857)', () => {
  const look = { tube: 0xf6d04d, fins: 0xc05bb4, shirt: 0x2f9e8f, line: 0x9ef0d6 };
  const layout = sceneLayout(40, 10);
  const colors = (craft: 'tube' | 'boat') =>
    figureShapes(layout, look, craft).flatMap((s) => ('c' in s ? [s.c] : []));

  it('renkaassa näkyvät pelaajan kaikki värit, jalat ja räpylät veden alla', () => {
    const shapes = figureShapes(layout, look, 'tube');
    for (const c of [look.tube, look.fins, look.shirt, look.line])
      expect(colors('tube')).toContain(c);
    expect(shapes.some((s) => 'c' in s && s.c === look.fins && s.under)).toBe(true);
  });

  it('veneessä kylki on renkaan värinen eikä räpylöitä näy', () => {
    expect(colors('boat')).toContain(look.tube);
    expect(colors('boat')).toContain(look.line);
    expect(colors('boat')).not.toContain(look.fins);
  });

  it('veneen vedenalainen osa on kyljen muotoinen vesirajan alta (#876)', () => {
    const shapes = figureShapes(layout, look, 'boat');
    const hull = shapes.find((s) => s.t === 'poly' && s.c === look.tube);
    const under = shapes.find((s) => s.t === 'poly' && s.under && s.clip);
    expect(hull && under && hull.t === 'poly' && under.t === 'poly').toBe(true);
    if (hull?.t !== 'poly' || under?.t !== 'poly') return;
    expect(under.pts).toBe(hull.pts);
    // Keulan kaari ulottuu vesirajan alle, ja rajaus pitää osan veden alla.
    expect(shapeBounds(under)[3]).toBeGreaterThan(WATERLINE + 2);
    expect(shapeContains(under, 60, WATERLINE - 2)).toBe(false);
    expect(shapeContains(under, 60, WATERLINE + 4)).toBe(true);
  });

  it('hattu on paidan värinen ja leukanaru kulkee pään ulkopuolella leuan alle', () => {
    const shapes = figureShapes(layout, look, 'tube');
    const hat = shapes.find((s) => s.t === 'ellipse' && s.top);
    expect(hat && 'c' in hat && hat.c).toBe(look.shirt);
    const cords = shapes.filter((s) => s.t === 'line' && s.c === 0x0b0f14);
    expect(cords).toHaveLength(2);
    for (const cord of cords) {
      const pts = cord.t === 'line' ? cord.pts : [];
      expect(Math.max(...pts.map((p) => p[1]))).toBeGreaterThan(layout.headY + 7.5);
    }
  });
});

describe('punnituskortin talvikalastaja (#140)', () => {
  const look = { tube: 0xf6d04d, fins: 0xc05bb4, shirt: 0x2f9e8f, line: 0x9ef0d6 };
  const layout = sceneLayout(40, 10);
  const shapes = figureShapes(layout, look, 'sled');
  const painted = shapes.flatMap((s) => ('c' in s ? [s] : []));

  it('värit siirtyvät: kelkka renkaan, saappaat ja rukkaset räpylöiden, haalari ja lakki paidan', () => {
    const colors = painted.map((s) => s.c);
    for (const c of [look.tube, look.fins, look.shirt, look.line]) expect(colors).toContain(c);
    // Karvalakin kupu on haalarin värinen.
    const cap = painted.find((s) => s.t === 'ellipse' && s.top);
    expect(cap?.c).toBe(look.shirt);
    // Rukkaset piirretään kalan päälle.
    const fish = shapes.findIndex((s) => s.t === 'fish');
    expect(fish).toBeGreaterThan(0);
    expect(shapes.slice(fish + 1).some((s) => 'c' in s && s.c === look.fins)).toBe(true);
  });

  it('jäällä mikään ei ole veden alla, ja saappaat ovat hangen tasolla', () => {
    expect(shapes.some((s) => s.t === 'water')).toBe(false);
    expect(painted.some((s) => s.under)).toBe(false);
    const boots = painted.filter((s) => s.t === 'rect' && s.c === look.fins);
    expect(boots).toHaveLength(2);
    for (const boot of boots) expect(shapeBounds(boot)[3]).toBeCloseTo(GROUND, 0);
    for (const s of painted) expect(shapeBounds(s)[3]).toBeLessThan(SCENE_HEIGHT);
  });
});

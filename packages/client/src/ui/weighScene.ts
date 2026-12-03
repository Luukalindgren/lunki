import { fishLengthCm, type Appearance, type SpeciesId, type TimeOfDay } from '@lunki/shared';
import { pixelBytes } from '../engine/smoothPixels';
import { fishPixels } from './fishArt';
import {
  WATERLINE,
  figureShapes,
  shade,
  shapeBounds,
  type FigureCraft,
  type FigureShape,
  type SnowTones,
} from './weighFigure';

export { WATERLINE, shade };

/**
 * Punnituskortin kuva muotoina näytön tarkkuudella: Taulutelkkarin (Terävä)
 * ja Kotiteatterin (Moderni) kortti. Sama kohtaus kuin Retron pikselikuvassa
 * (`anglerScene`, `weighCard.ts`): kalastaja kelluntarenkaassa pitelee kalaa
 * järvellä vuorokaudenajan valossa, ja kala on samassa mittakaavassa.
 *
 * Mitat ovat kuvan yksikköinä (128 × 96, sama kuin Retron pikseleissä), ja
 * piirtäjä skaalaa ne kortin kuvapisteiksi. Terävä piirtää tasavärein ja
 * terävin reunoin (`SCENE_LOOKS.sharp`), Moderni maalaten: liukuvärit, hehku,
 * kerroksellinen metsä ja läpikuultava vesi (`SCENE_LOOKS.modern`).
 */

export const SCENE_WIDTH = 128;
export const SCENE_HEIGHT = 96;
/** Kuvan mittakaava: yksikköä senttimetriä kohden (rengas ~110 cm). */
export const PX_PER_CM = 0.7;
export const HORIZON = 44;

/** Toistettava satunnaisluku 0–1 puiden, tähtien ja välkkeiden paikoille. */
export function hash(x: number, salt: number): number {
  let h = (x * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Kahden värin sekoitus (k = 0 … 1). */
export function blend(a: number, b: number, k: number): number {
  const ch = (shift: number) =>
    Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export const css = (hex: number, alpha = 1): string =>
  alpha >= 1
    ? `#${hex.toString(16).padStart(6, '0')}`
    : `rgb(${(hex >> 16) & 0xff} ${(hex >> 8) & 0xff} ${hex & 0xff} / ${alpha})`;

/** Vuorokaudenajan valo kuvassa. */
export interface SkyLook {
  /** Taivas ylhäältä horisonttiin. */
  sky: [number, number, number];
  trees: number;
  /** Kaukainen metsä (vain maalattu kuva). */
  farTrees?: number;
  /** Vesi horisontissa ja edessä. */
  water: [number, number];
  glint: number;
  /** Aurinko tai kuu: paikka, säde ja väri. */
  light: { x: number; y: number; r: number; color: number; moon?: boolean };
  mist?: number;
  stars?: boolean;
  /**
   * Talven kuva (#140): järvi on jäässä ja lumen peitossa. `water` on silloin
   * hangen väri (kaukana ja edessä), ja tässä ovat lumen varjo ja puiden lumi.
   */
  snow?: SnowTones;
}

/** Retron ja Terävän värit (pelin paletti). */
export const SKIES: Record<TimeOfDay, SkyLook> = {
  morning: {
    sky: [0x4d9cc2, 0x83c2db, 0xfff3b0],
    trees: 0x24502c,
    water: [0x2b7aa6, 0x2b7aa6],
    glint: 0xfff3b0,
    light: { x: 104, y: 42, r: 6, color: 0xf6d04d },
    mist: 0xc3cbd2,
  },
  day: {
    sky: [0x2b7aa6, 0x4d9cc2, 0x83c2db],
    trees: 0x14301e,
    water: [0x1b5a84, 0x1b5a84],
    glint: 0x83c2db,
    light: { x: 108, y: 14, r: 6, color: 0xfff3b0 },
  },
  evening: {
    sky: [0x6b2d6e, 0xc05bb4, 0xf08a2c],
    trees: 0x14301e,
    water: [0x123a5c, 0x123a5c],
    glint: 0xf08a2c,
    light: { x: 104, y: 43, r: 7, color: 0xf6d04d },
  },
  night: {
    sky: [0x0b0f14, 0x0d2238, 0x123a5c],
    trees: 0x0b0f14,
    water: [0x0d2238, 0x0d2238],
    glint: 0xc3cbd2,
    light: { x: 106, y: 15, r: 5, color: 0xeef2f3, moon: true },
    stars: true,
  },
};

/** Talven värit Retrossa ja Terävässä: hanki ja matala aurinko pelin paletilla. */
export const WINTER_SKIES: Record<TimeOfDay, SkyLook> = {
  morning: {
    sky: [0x4d9cc2, 0x83c2db, 0xfff3b0],
    trees: 0x24502c,
    water: [0xeef2f3, 0xeef2f3],
    glint: 0xfff3b0,
    light: { x: 104, y: 42, r: 6, color: 0xf6d04d },
    snow: { drift: 0xc3cbd2, cap: 0xeef2f3 },
  },
  day: {
    sky: [0x2b7aa6, 0x4d9cc2, 0x83c2db],
    trees: 0x14301e,
    water: [0xeef2f3, 0xeef2f3],
    glint: 0xfff3b0,
    light: { x: 108, y: 24, r: 5, color: 0xfff3b0 },
    snow: { drift: 0xc3cbd2, cap: 0xeef2f3 },
  },
  evening: {
    sky: [0x6b2d6e, 0xc05bb4, 0xf08a2c],
    trees: 0x14301e,
    water: [0xc3cbd2, 0xc3cbd2],
    glint: 0xfff3b0,
    light: { x: 104, y: 43, r: 7, color: 0xf6d04d },
    snow: { drift: 0x8e99a4, cap: 0xc3cbd2 },
  },
  night: {
    sky: [0x0b0f14, 0x0d2238, 0x123a5c],
    trees: 0x0b0f14,
    water: [0x8e99a4, 0x8e99a4],
    glint: 0xc3cbd2,
    light: { x: 106, y: 15, r: 5, color: 0xeef2f3, moon: true },
    stars: true,
    snow: { drift: 0x5f6b78, cap: 0x8e99a4 },
  },
};

/** Kotiteatterin talvi: sinertävät varjot hangella ja lämmin, matala valo. */
const MODERN_WINTER_SKIES: Record<TimeOfDay, SkyLook> = {
  morning: {
    sky: [0x9fc0d4, 0xe3dfd6, 0xf8dcb4],
    trees: 0x2f4a3e,
    farTrees: 0x93a8a8,
    water: [0xf6efe2, 0xdde5ee],
    glint: 0xfff1c8,
    light: { x: 104, y: 40, r: 6, color: 0xffe3a0 },
    mist: 0xf2ece0,
    snow: { drift: 0xb4c2d4, cap: 0xf4f1ea },
  },
  day: {
    sky: [0x6fa6c8, 0xa9cbdb, 0xe4ecec],
    trees: 0x21392f,
    farTrees: 0x7f9aa0,
    water: [0xf3f6f8, 0xd3dfea],
    glint: 0xfffbe6,
    light: { x: 108, y: 24, r: 5, color: 0xfff6d8 },
    snow: { drift: 0xa6bacd, cap: 0xf4f7f8 },
  },
  evening: {
    sky: [0x4e3a68, 0xb86f8a, 0xf2a65a],
    trees: 0x26202c,
    farTrees: 0x7a5c6c,
    water: [0xe9cbc2, 0xa7a2bd],
    glint: 0xffc27a,
    light: { x: 104, y: 42, r: 7, color: 0xffd27a },
    snow: { drift: 0x827e9f, cap: 0xdcc4c6 },
  },
  night: {
    sky: [0x0c1520, 0x152738, 0x23405a],
    trees: 0x081018,
    farTrees: 0x1b2b3b,
    water: [0x587590, 0x2c4058],
    glint: 0xd8e2ea,
    light: { x: 106, y: 15, r: 5, color: 0xeef2f3, moon: true },
    stars: true,
    snow: { drift: 0x1f3046, cap: 0x6c88a0 },
  },
};

/**
 * Kotiteatterin värit: maalatun maailman sinivihreä järvi ja lämmin valo
 * (sama sävymaailma kuin latausnäkymän kuvassa, `modern/bootArt.ts`).
 */
const MODERN_SKIES: Record<TimeOfDay, SkyLook> = {
  morning: {
    sky: [0x8fbfd0, 0xd6e2d4, 0xf6dcae],
    trees: 0x2c4a36,
    farTrees: 0x7d958a,
    water: [0x8db8b0, 0x2b6a6c],
    glint: 0xfff1c8,
    light: { x: 104, y: 40, r: 6, color: 0xffe3a0 },
    mist: 0xeae6d8,
  },
  day: {
    sky: [0x5c9cc0, 0x9ac6d6, 0xdbe8de],
    trees: 0x1f3d2c,
    farTrees: 0x5f8378,
    water: [0x5aa29e, 0x1b555c],
    glint: 0xeef7f0,
    light: { x: 108, y: 14, r: 6, color: 0xfff6d8 },
  },
  evening: {
    sky: [0x4e3a68, 0xb86f8a, 0xf2a65a],
    trees: 0x26202c,
    farTrees: 0x7a5c6c,
    water: [0x8a6f80, 0x1d3644],
    glint: 0xffc27a,
    light: { x: 104, y: 42, r: 7, color: 0xffd27a },
  },
  night: {
    sky: [0x0c1520, 0x152738, 0x23405a],
    trees: 0x081018,
    farTrees: 0x1b2b3b,
    water: [0x22404e, 0x0a1820],
    glint: 0xd8e2ea,
    light: { x: 106, y: 15, r: 5, color: 0xeef2f3, moon: true },
    stars: true,
  },
};

/** Ilmeen tapa piirtää kuva. */
export interface SceneLook {
  skies: Record<TimeOfDay, SkyLook>;
  /** Talven kuva (#140): jää ja hanki järven tilalla. */
  winter: Record<TimeOfDay, SkyLook>;
  /** Liukuvärit, hehku, kaukainen metsä ja läpikuultava vesi. */
  painted: boolean;
}

export const SCENE_LOOKS = {
  sharp: { skies: SKIES, winter: WINTER_SKIES, painted: false },
  modern: { skies: MODERN_SKIES, winter: MODERN_WINTER_SKIES, painted: true },
} satisfies Record<string, SceneLook>;

/** Kalan kuvan leveys kortilla: samassa mittakaavassa kuin kalastaja. */
export function sceneFishWidth(species: SpeciesId, weightKg: number): number {
  return Math.max(10, Math.round(fishLengthCm(species, weightKg) * PX_PER_CM));
}

/** Kuvan asettelu yksikköinä: sama kalastaja, kala ja kädet kaikissa ilmeissä. */
export interface SceneLayout {
  cx: number;
  shoulder: number;
  headY: number;
  ringY: number;
  /** Kalan vasen yläkulma ja koko. */
  fish: { x: number; y: number; width: number; height: number };
  /** Otteiden paikat kalan kyljessä (vasen, oikea). */
  hands: [{ x: number; y: number }, { x: number; y: number }];
}

/**
 * Asettelu kalan leveydestä (`width`) ja korkeudesta yksikköinä. Retron
 * pikselikuva ja muotoina piirretty kuva käyttävät samoja lukuja.
 */
export function sceneLayout(width: number, height: number): SceneLayout {
  const cx = SCENE_WIDTH / 2;
  const shoulder = WATERLINE - 46;
  const x = Math.round(cx - width / 2);
  const y = Math.round(shoulder + 18 - height / 2);
  const grip = Math.max(Math.min(Math.round(width * 0.3), 24), 8);
  const hy = y + Math.round(height / 2);
  return {
    cx,
    shoulder,
    headY: shoulder - 10,
    ringY: WATERLINE - 4,
    fish: { x, y, width, height },
    hands: [
      { x: cx - grip, y: hy },
      { x: cx + grip, y: hy },
    ],
  };
}

type Ctx = CanvasRenderingContext2D;

/** Kuvan kuvapisteitä yksikköä kohden kalan tarkassa kuvassa. */
const FISH_DETAIL = 4;

/**
 * Piirtää kuvan kankaalle alueelle (x, y), `scale` kuvapistettä yksikköä
 * kohden. Kala on lajin oma kuva laskettuna suoraan tarkkana (`fishPixels`).
 */
export function paintScene(
  ctx: Ctx,
  x: number,
  y: number,
  scale: number,
  scene: {
    species: SpeciesId;
    fishWidth: number;
    appearance: Appearance;
    time: TimeOfDay;
    /** `'sled'` piirtää talven kuvan (#140): kelkka, hanki ja avanto. */
    craft?: FigureCraft;
  },
  look: SceneLook,
): void {
  const sky = (scene.craft === 'sled' ? look.winter : look.skies)[scene.time];
  const fishImage = fishPixels(scene.species, scene.fishWidth, FISH_DETAIL);
  const layout = sceneLayout(fishImage.width / FISH_DETAIL, fishImage.height / FISH_DETAIL);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  paintSky(ctx, sky, look.painted);
  paintForest(ctx, sky, look.painted);
  if (sky.snow) paintSnow(ctx, sky, sky.snow, look.painted);
  else paintWater(ctx, sky, look.painted);
  const figure = figureShapes(layout, scene.appearance, scene.craft, sky.snow);
  paintFigure(ctx, figure, sky, look.painted, () => {
    const layer = document.createElement('canvas');
    layer.width = fishImage.width;
    layer.height = fishImage.height;
    const img = new ImageData(fishImage.width, fishImage.height);
    img.data.set(pixelBytes(fishImage));
    layer.getContext('2d')?.putImageData(img, 0, 0);
    const f = layout.fish;
    if (look.painted) {
      ctx.save();
      ctx.shadowColor = 'rgb(0 0 0 / 35%)';
      ctx.shadowBlur = 3 * scale;
      ctx.shadowOffsetY = 1.2 * scale;
      ctx.drawImage(layer, f.x, f.y, f.width, f.height);
      ctx.restore();
    } else {
      ctx.drawImage(layer, f.x, f.y, f.width, f.height);
    }
  });
  ctx.restore();
}

function paintSky(ctx: Ctx, sky: SkyLook, painted: boolean): void {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.sky.forEach((c, i) => g.addColorStop(i / (sky.sky.length - 1), css(c)));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCENE_WIDTH, HORIZON + 1);

  if (sky.stars) {
    for (let k = 0; k < 40; k++) {
      const r = painted ? 0.25 + hash(k, 4) * 0.35 : 0.4;
      ctx.fillStyle = css(
        hash(k, 3) < 0.3 ? 0xf6d04d : 0xc3cbd2,
        painted ? 0.5 + hash(k, 5) * 0.5 : 1,
      );
      if (painted) {
        ctx.beginPath();
        ctx.arc(hash(k, 1) * SCENE_WIDTH, hash(k, 2) * (HORIZON - 12), r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(hash(k, 1) * SCENE_WIDTH - r, hash(k, 2) * (HORIZON - 12) - r, r * 2, r * 2);
      }
    }
  }

  const l = sky.light;
  if (painted) {
    // Hehku auringon tai kuun ympärillä.
    const glow = ctx.createRadialGradient(l.x, l.y, l.r * 0.6, l.x, l.y, l.r * (l.moon ? 3 : 5));
    glow.addColorStop(0, css(l.color, l.moon ? 0.35 : 0.6));
    glow.addColorStop(1, css(l.color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, SCENE_WIDTH, HORIZON);
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = css(l.color);
  if (l.moon) {
    // Kuunsirppi: varjo peittää toisen reunan.
    ctx.beginPath();
    ctx.rect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    ctx.arc(l.x - 3, l.y + 1, l.r, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
  } else {
    ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
  }
  ctx.restore();
}

/** Vastarannan kuuset vasemmalta oikealle: samat paikat ja koot joka ilmeessä. */
export function treeline(): { x: number; h: number; half: number }[] {
  const trees: { x: number; h: number; half: number }[] = [];
  let x = 0;
  while (x < SCENE_WIDTH) {
    const h = 5 + Math.floor(hash(x, 7) * 12);
    trees.push({ x, h, half: 2 + Math.floor(h / 4) });
    x += 3 + Math.floor(hash(x, 9) * 4);
  }
  return trees;
}

/** Lumi kuusen latvassa: vain korkeissa puissa, osuus korkeudesta ja leveydestä. */
export const SNOW_CAP = { minHeight: 10, drop: 0.42, width: 0.5 } as const;
/** Kinoksen varjon osuus hangen viivapaikoista. */
export const SNOW_DRIFT = 0.3;

/** Kuusen siluetti: Terävällä yksi kolmio, maalattuna oksakerrokset. */
function spruce(ctx: Ctx, x: number, h: number, half: number, painted: boolean): void {
  const base = HORIZON;
  const top = base - h;
  if (!painted) {
    ctx.moveTo(x, top);
    ctx.lineTo(x + half * 1.15, base);
    ctx.lineTo(x - half * 1.15, base);
    ctx.closePath();
    return;
  }
  const tiers = 4;
  ctx.moveTo(x, top);
  for (let i = 1; i <= tiers; i++) {
    const yb = top + (h * i) / tiers;
    const w = half * (0.35 + (0.85 * i) / tiers);
    ctx.lineTo(x + w, yb);
    if (i < tiers) ctx.lineTo(x + w * 0.45, yb - h * 0.06);
  }
  for (let i = tiers; i >= 1; i--) {
    const yb = top + (h * i) / tiers;
    const w = half * (0.35 + (0.85 * i) / tiers);
    if (i < tiers) ctx.lineTo(x - w * 0.45, yb - h * 0.06);
    ctx.lineTo(x - w, yb);
  }
  ctx.closePath();
}

function paintForest(ctx: Ctx, sky: SkyLook, painted: boolean): void {
  if (painted && sky.farTrees !== undefined) {
    // Kaukainen metsä usvan takana.
    ctx.fillStyle = css(sky.farTrees);
    ctx.beginPath();
    for (let x = -4; x < SCENE_WIDTH + 4; x += 2.5 + hash(x * 10, 21) * 2) {
      spruce(ctx, x, 6 + hash(x * 10, 22) * 8, 2.4, true);
    }
    ctx.fill();
    ctx.fillRect(0, HORIZON - 5, SCENE_WIDTH, 5);
  }
  ctx.fillStyle = css(sky.trees);
  ctx.beginPath();
  for (const t of treeline()) spruce(ctx, t.x, t.h, t.half, painted);
  ctx.fill();
  ctx.fillRect(0, HORIZON - 3, SCENE_WIDTH, 3.2);
  if (!sky.snow) return;
  // Talvi: lumi korkeimpien kuusten latvoissa ja rannan penkalla.
  ctx.fillStyle = css(sky.snow.cap, painted ? 0.9 : 1);
  ctx.beginPath();
  for (const t of treeline()) {
    if (t.h < SNOW_CAP.minHeight) continue;
    const top = HORIZON - t.h;
    const drop = t.h * SNOW_CAP.drop;
    const w = t.half * SNOW_CAP.width;
    ctx.moveTo(t.x, top);
    ctx.lineTo(t.x + w, top + drop);
    ctx.lineTo(t.x + w * 0.3, top + drop * 0.7);
    ctx.lineTo(t.x - w * 0.4, top + drop * 1.15);
    ctx.lineTo(t.x - w, top + drop * 0.85);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillRect(0, HORIZON - 0.9, SCENE_WIDTH, 1.1);
}

/**
 * Hanki jään päällä (#140): tasainen lumi, jonka kinosten varjot ovat
 * lyhyitä kaaria (kauempana tiheässä), ja matalan valon kajo lumella.
 */
function paintSnow(ctx: Ctx, sky: SkyLook, snow: SnowTones, painted: boolean): void {
  const l = sky.light;
  const depth = SCENE_HEIGHT - HORIZON;
  if (painted) {
    const g = ctx.createLinearGradient(0, HORIZON, 0, SCENE_HEIGHT);
    g.addColorStop(0, css(sky.water[0]));
    g.addColorStop(1, css(sky.water[1]));
    ctx.fillStyle = g;
    ctx.fillRect(0, HORIZON, SCENE_WIDTH, depth);
    const r = ctx.createLinearGradient(0, HORIZON, 0, SCENE_HEIGHT);
    r.addColorStop(0, css(sky.glint, l.moon ? 0.16 : 0.34));
    r.addColorStop(0.8, css(sky.glint, 0));
    ctx.fillStyle = r;
    ctx.beginPath();
    ctx.moveTo(l.x - l.r * 1.6, HORIZON);
    ctx.lineTo(l.x + l.r * 1.6, HORIZON);
    ctx.lineTo(l.x + l.r * 3.2, SCENE_HEIGHT);
    ctx.lineTo(l.x - l.r * 3.2, SCENE_HEIGHT);
    ctx.fill();
  } else {
    ctx.fillStyle = css(sky.water[0]);
    ctx.fillRect(0, HORIZON, SCENE_WIDTH, depth);
  }
  for (let y = HORIZON + 2; y < SCENE_HEIGHT; y += 2.6) {
    const near = (y - HORIZON) / depth;
    const len = 5 + near * 16;
    const row = Math.round(y * 10);
    ctx.lineWidth = painted ? 0.4 + near * 0.6 : 0.5;
    ctx.strokeStyle = css(snow.drift, painted ? 0.55 : 1);
    for (let x = -8; x < SCENE_WIDTH; x += len * 1.5) {
      if (hash(Math.round(x * 3) + row * 131, 17) > SNOW_DRIFT) continue;
      const x0 = x + hash(row, Math.round(x) + 5) * len;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      if (painted) ctx.quadraticCurveTo(x0 + len / 2, y - 0.8 - near, x0 + len, y);
      else ctx.lineTo(x0 + len, y);
      ctx.stroke();
    }
  }
  if (sky.mist) {
    const m = ctx.createLinearGradient(0, HORIZON - 6, 0, HORIZON + 10);
    m.addColorStop(0, css(sky.mist, 0));
    m.addColorStop(0.4, css(sky.mist, 0.5));
    m.addColorStop(1, css(sky.mist, 0));
    ctx.fillStyle = m;
    ctx.fillRect(0, HORIZON - 6, SCENE_WIDTH, 16);
  }
}

function paintWater(ctx: Ctx, sky: SkyLook, painted: boolean): void {
  const l = sky.light;
  const depth = SCENE_HEIGHT - HORIZON;
  if (painted) {
    const g = ctx.createLinearGradient(0, HORIZON, 0, SCENE_HEIGHT);
    g.addColorStop(0, css(sky.water[0]));
    g.addColorStop(1, css(sky.water[1]));
    ctx.fillStyle = g;
    ctx.fillRect(0, HORIZON, SCENE_WIDTH, depth);
    // Valon heijastus pehmeänä kiilana.
    const r = ctx.createLinearGradient(0, HORIZON, 0, SCENE_HEIGHT);
    r.addColorStop(0, css(sky.glint, 0.55));
    r.addColorStop(1, css(sky.glint, 0));
    ctx.fillStyle = r;
    ctx.beginPath();
    ctx.moveTo(l.x - l.r * 0.9, HORIZON);
    ctx.lineTo(l.x + l.r * 0.9, HORIZON);
    ctx.lineTo(l.x + l.r * 0.5, SCENE_HEIGHT);
    ctx.lineTo(l.x - l.r * 0.5, SCENE_HEIGHT);
    ctx.fill();
  } else {
    ctx.fillStyle = css(sky.water[0]);
    ctx.fillRect(0, HORIZON, SCENE_WIDTH, depth);
  }
  // Väreet viivoina: kauempana lyhyitä ja tiheitä, lähellä pitkiä.
  for (let y = HORIZON + 1; y < SCENE_HEIGHT; y += 1.4) {
    const near = (y - HORIZON) / depth;
    const len = 2 + near * 8;
    const row = Math.round(y * 10);
    ctx.lineWidth = painted ? 0.35 + near * 0.5 : 0.5;
    for (let x = -4; x < SCENE_WIDTH; x += len * 1.8) {
      const k = hash(Math.round(x * 3) + row * 131, 11);
      const inGlint = Math.abs(x + len / 2 - l.x) < l.r * (1.2 - near * 0.6);
      if (inGlint ? k < 0.7 : k < 0.18 + near * 0.08) {
        const color = inGlint ? sky.glint : shade(sky.water[0], painted ? 1.25 : 1.35);
        ctx.strokeStyle = css(color, painted ? (inGlint ? 0.8 : 0.45) : 1);
        const dx = hash(row, Math.round(x)) * len;
        ctx.beginPath();
        if (painted) {
          ctx.moveTo(x + dx, y);
          ctx.quadraticCurveTo(x + dx + len / 2, y - 0.5, x + dx + len, y);
        } else {
          ctx.moveTo(x + dx, y);
          ctx.lineTo(x + dx + len, y);
        }
        ctx.stroke();
      }
    }
  }
  if (sky.mist) {
    const m = ctx.createLinearGradient(0, HORIZON - 6, 0, HORIZON + 10);
    m.addColorStop(0, css(sky.mist, 0));
    m.addColorStop(0.4, css(sky.mist, painted ? 0.6 : 0.55));
    m.addColorStop(1, css(sky.mist, 0));
    ctx.fillStyle = m;
    ctx.fillRect(0, HORIZON - 6, SCENE_WIDTH, 16);
  }
}

/** Muodon polku kankaalle. */
function tracePath(ctx: Ctx, sh: FigureShape): void {
  ctx.beginPath();
  switch (sh.t) {
    case 'ellipse':
      ctx.ellipse(sh.x, sh.y, sh.rx, sh.ry, 0, sh.top ? Math.PI : 0, sh.top ? 0 : Math.PI * 2);
      if (sh.top) ctx.closePath();
      return;
    case 'rect':
      ctx.roundRect(sh.x, sh.y, sh.w, sh.h, Math.min(sh.r, sh.w / 2, sh.h / 2));
      return;
    default:
      sh.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (sh.t === 'poly') ctx.closePath();
  }
}

/**
 * Kalastaja ja kulkupeli muotoluettelosta (`figureShapes`). Maalattuna
 * muodot saavat liukuvärin ja veden alla oleva osa kuultaa veden läpi;
 * tasavärein varjot ovat omina muotoinaan ja veden alla väri on vedellä
 * sävytetty.
 */
function paintFigure(
  ctx: Ctx,
  steps: ReturnType<typeof figureShapes>,
  sky: SkyLook,
  painted: boolean,
  drawFish: () => void,
): void {
  for (const sh of steps) {
    if (sh.t === 'fish') {
      drawFish();
      continue;
    }
    if (sh.t === 'water') {
      paintFrontWater(ctx, sky, painted);
      continue;
    }
    if (painted ? sh.flat : sh.painted) continue;
    let color = sh.c;
    let alpha = 1;
    if (sh.under) {
      if (painted) alpha = 0.55;
      else color = blend(sh.c, sky.water[0], 0.4);
    }
    if (sh.painted) alpha = 0.35;
    ctx.save();
    if (sh.clip) {
      ctx.beginPath();
      sh.clip.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.clip();
    }
    let style: string | CanvasGradient = css(color, alpha);
    if (painted && sh.shade !== undefined) {
      const [x0, , x1] = shapeBounds(sh);
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, css(shade(color, sh.shade), alpha));
      g.addColorStop(0.55, css(color, alpha));
      g.addColorStop(1, css(shade(color, 0.68), alpha));
      style = g;
    }
    tracePath(ctx, sh);
    if (sh.t === 'line') {
      ctx.strokeStyle = style;
      ctx.lineWidth = sh.w;
      ctx.stroke();
    } else {
      ctx.fillStyle = style;
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Edessä oleva vesi peittää kulkupelin alaosan: maalattuna läpikuultavasti. */
function paintFrontWater(ctx: Ctx, sky: SkyLook, painted: boolean): void {
  const near = sky.water[1];
  if (painted) {
    const front = ctx.createLinearGradient(0, WATERLINE, 0, SCENE_HEIGHT);
    front.addColorStop(0, css(blend(sky.water[0], near, 0.6), 0.78));
    front.addColorStop(1, css(near, 0.92));
    ctx.fillStyle = front;
  } else {
    ctx.fillStyle = css(sky.water[0]);
  }
  ctx.fillRect(0, WATERLINE + 1, SCENE_WIDTH, SCENE_HEIGHT - WATERLINE);
  // Pinnan vaalea vana.
  ctx.strokeStyle = css(shade(sky.water[0], 1.7), painted ? 0.7 : 1);
  ctx.lineWidth = painted ? 0.7 : 0.6;
  ctx.beginPath();
  ctx.moveTo(8, WATERLINE + 1.2);
  if (painted) {
    for (let x = 8; x < 120; x += 8)
      ctx.quadraticCurveTo(x + 4, WATERLINE + 0.3, x + 8, WATERLINE + 1.2);
  } else {
    ctx.lineTo(120, WATERLINE + 1.2);
  }
  ctx.stroke();
}

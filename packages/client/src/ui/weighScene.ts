import { fishLengthCm, type Appearance, type SpeciesId, type TimeOfDay } from '@lunki/shared';
import { pixelBytes } from '../engine/smoothPixels';
import { fishPixels } from './fishArt';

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
export const WATERLINE = 80;
export const SKIN = 0xe0a87c;

/** Toistettava satunnaisluku 0–1 puiden, tähtien ja välkkeiden paikoille. */
export function hash(x: number, salt: number): number {
  let h = (x * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Värin tummennus tai vaalennus varjoja ja kiiltoja varten. */
export function shade(hex: number, k: number): number {
  const c = (v: number) => Math.min(255, Math.max(0, Math.round(v * k)));
  return (c((hex >> 16) & 0xff) << 16) | (c((hex >> 8) & 0xff) << 8) | c(hex & 0xff);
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
  /** Liukuvärit, hehku, kaukainen metsä ja läpikuultava vesi. */
  painted: boolean;
}

export const SCENE_LOOKS = {
  sharp: { skies: SKIES, painted: false },
  modern: { skies: MODERN_SKIES, painted: true },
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
  scene: { species: SpeciesId; fishWidth: number; appearance: Appearance; time: TimeOfDay },
  look: SceneLook,
): void {
  const sky = look.skies[scene.time];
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
  paintWater(ctx, sky, look.painted);
  paintAngler(ctx, layout, scene.appearance, sky, look.painted, () => {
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
  let x = 0;
  while (x < SCENE_WIDTH) {
    const h = 5 + Math.floor(hash(x, 7) * 12);
    const half = 2 + Math.floor(h / 4);
    spruce(ctx, x, h, half, painted);
    x += 3 + Math.floor(hash(x, 9) * 4);
  }
  ctx.fill();
  ctx.fillRect(0, HORIZON - 3, SCENE_WIDTH, 3.2);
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

/** Täyttö: maalattuna liukuväri vaaleasta tummaan, Terävällä tasaväri. */
function fill(
  ctx: Ctx,
  color: number,
  painted: boolean,
  x0: number,
  x1: number,
  light = 1.15,
): void {
  if (!painted) {
    ctx.fillStyle = css(color);
    return;
  }
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, css(shade(color, light)));
  g.addColorStop(0.55, css(color));
  g.addColorStop(1, css(shade(color, 0.68)));
  ctx.fillStyle = g;
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function paintAngler(
  ctx: Ctx,
  layout: SceneLayout,
  look: Appearance,
  sky: SkyLook,
  painted: boolean,
  drawFish: () => void,
): void {
  const { cx, shoulder, headY, ringY, hands } = layout;
  const tube = look.tube;

  // Vapa nojaa olkaa vasten, ja siima kaartuu sen kärjestä veteen.
  const tip = { x: cx + 50, y: 3 };
  ctx.strokeStyle = css(0x3b2a1e);
  ctx.lineWidth = painted ? 0.9 : 0.8;
  ctx.beginPath();
  ctx.moveTo(cx + 18, WATERLINE - 14);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = css(look.line, painted ? 0.8 : 1);
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo(tip.x + 3, 40, tip.x + 1, WATERLINE + 1);
  ctx.stroke();

  // Renkaan takaosa vyötärön takana (rengas on U, auki katsojaan päin).
  fill(ctx, tube, painted, cx - 34, cx + 34);
  ellipse(ctx, cx, ringY - 3, 34, 6);
  if (!painted) {
    ctx.fillStyle = css(shade(tube, 1.3));
    ctx.fillRect(cx - 26, ringY - 8.5, 52, 1.2);
  }

  // Vartalo: paita, varjo oikealla.
  const top = shoulder;
  const bottom = WATERLINE - 4;
  fill(ctx, look.shirt, painted, cx - 14, cx + 14, 1.2);
  ctx.beginPath();
  ctx.roundRect(cx - 14, top, 28, bottom - top, [5, 5, 2, 2]);
  ctx.fill();
  if (!painted) {
    ctx.fillStyle = css(shade(look.shirt, 0.75));
    ctx.beginPath();
    ctx.roundRect(cx + 8, top + 1.5, 6, bottom - top - 1.5, [0, 4, 2, 0]);
    ctx.fill();
  }
  // Kaula ja pää.
  ctx.fillStyle = css(shade(SKIN, 0.85));
  ctx.fillRect(cx - 2.5, shoulder - 4, 5, 5);
  fill(ctx, SKIN, painted, cx - 6.5, cx + 6.5, 1.08);
  ellipse(ctx, cx, headY, 6.5, 7.5);
  // Lippis lipan kera, silmät ja hymy.
  fill(ctx, 0x9a2420, painted, cx - 7.5, cx + 7.5, 1.2);
  ctx.beginPath();
  ctx.ellipse(cx, headY - 3.2, 7.2, 5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = css(0x5c1010);
  ctx.beginPath();
  ctx.ellipse(cx, headY - 3, 8.8, 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(0x0b0f14);
  ellipse(ctx, cx - 2.6, headY + 0.8, 0.75, painted ? 0.95 : 0.75);
  ellipse(ctx, cx + 2.4, headY + 0.8, 0.75, painted ? 0.95 : 0.75);
  if (painted) {
    ctx.fillStyle = css(0xd9734f, 0.35);
    ellipse(ctx, cx - 4.2, headY + 3, 1.5, 1);
    ellipse(ctx, cx + 4.2, headY + 3, 1.5, 1);
  }
  ctx.strokeStyle = css(0x8c1c1c);
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(cx, headY + 2.6, 2.2, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  // Kädet olkapäiltä otteisiin.
  ctx.strokeStyle = css(shade(look.shirt, 0.72));
  ctx.lineWidth = 3.4;
  for (const [i, side] of [-1, 1].entries()) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 11.5, shoulder + 3.5);
    ctx.lineTo(hands[i]!.x, hands[i]!.y);
    ctx.stroke();
  }
  drawFish();
  for (const hand of hands) {
    fill(ctx, SKIN, painted, hand.x - 2.4, hand.x + 2.4);
    ellipse(ctx, hand.x, hand.y, 2.4, 2.2);
  }

  // Renkaan sivut tulevat katsojaa kohti kalastajan molemmin puolin.
  for (const side of [-1, 1]) {
    const px = cx + side * 31;
    fill(ctx, tube, painted, px - 10, px + 10, 1.3);
    ctx.beginPath();
    ctx.roundRect(px - 10, ringY - 7, 20, 15, 7);
    ctx.fill();
    // Kiilto päällä.
    ctx.fillStyle = css(shade(tube, 1.45), painted ? 0.6 : 1);
    ctx.beginPath();
    ctx.roundRect(px - 6, ringY - 6, 9, painted ? 1.6 : 1.2, 0.8);
    ctx.fill();
  }

  // Vesi peittää renkaan alaosan: maalattuna läpikuultavasti.
  const front = ctx.createLinearGradient(0, WATERLINE, 0, SCENE_HEIGHT);
  const near = sky.water[1];
  front.addColorStop(0, css(blend(sky.water[0], near, 0.6), painted ? 0.78 : 1));
  front.addColorStop(1, css(near, painted ? 0.92 : 1));
  ctx.fillStyle = painted ? front : css(sky.water[0]);
  ctx.fillRect(0, WATERLINE + 1, SCENE_WIDTH, SCENE_HEIGHT - WATERLINE);
  // Renkaan heijastus pinnan alla.
  ctx.fillStyle = css(shade(tube, 0.45), painted ? 0.45 : 1);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(cx + side * 31 - 9, WATERLINE + 2.5, 18, painted ? 6 : 1.2, painted ? 3 : 0.4);
    ctx.fill();
  }
  // Pinnan vaalea vana renkaan ympärillä.
  ctx.strokeStyle = css(shade(sky.water[0], 1.7), painted ? 0.7 : 1);
  ctx.lineWidth = painted ? 0.7 : 0.6;
  ctx.beginPath();
  ctx.moveTo(cx - 44, WATERLINE + 1.2);
  if (painted) {
    for (let x = cx - 44; x < cx + 44; x += 8)
      ctx.quadraticCurveTo(x + 4, WATERLINE + 0.3, x + 8, WATERLINE + 1.2);
  } else {
    ctx.lineTo(cx + 44, WATERLINE + 1.2);
  }
  ctx.stroke();
}

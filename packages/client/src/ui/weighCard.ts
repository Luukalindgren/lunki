import {
  DEFAULT_APPEARANCE,
  fishLengthCm,
  formatElapsed,
  hasIce,
  type Appearance,
  type Craft,
  type CatchRecord,
  type RecordEntry,
  type Season,
  type SpeciesId,
  type TimeOfDay,
} from '@lunki/shared';
import { activeLook, type Look } from '../engine/look';
import { fishPixels, type FishPixels } from './fishArt';
import { lookArt, titleFont, uiFont } from './lookArt';
import {
  HORIZON,
  SCENE_HEIGHT,
  SCENE_LOOKS,
  SCENE_WIDTH,
  SKIES,
  SNOW_CAP,
  SNOW_DRIFT,
  WINTER_SKIES,
  blend,
  WATERLINE,
  css,
  hash,
  paintScene,
  sceneFishWidth,
  sceneLayout,
  shade,
  treeline,
  type SceneLook,
} from './weighScene';
import { figureShapes, rasterizeShape, type FigureCraft } from './weighFigure';
import { formatDay, formatWeight, t } from '../i18n';
import { seasonName, speciesName, timeOfDayName } from '../i18n/names';

/**
 * Punnituskortti: kuva, jossa kalastaja pitelee saalista renkaassaan, ja
 * saaliin tiedot. Kortin voi tallentaa kuvana tai jakaa kavereille.
 * Kortti on ilmeen näköinen (`CARD_LOOKS`): Retrossa pikselikuva pelin
 * paletilla, Terävällä sama kohtaus terävinä muotoina ja Modernissa maalattuna
 * mökin lautaseinällä paperilapun kera (`weighScene.ts`).
 */

export { SCENE_HEIGHT, SCENE_WIDTH, sceneFishWidth };

export interface WeighCardInfo {
  fish: CatchRecord;
  angler: string;
  appearance: Appearance;
  timeOfDay: TimeOfDay;
  /** Vuodenaika (#427); vanhoissa ennätyksissä ei ole. */
  season?: Season;
  /** Paikan kuvaus järvellä, esim. "Syvyys 2,1 m · Isokivi (kivikko)". */
  spot: string | null;
  date: Date;
  /** Kulkupeli, jolla kala saatiin (#857); puuttuva on rengas. */
  craft?: Craft;
}

/** Kortin kulkupeli: jäällisellä kaudella (#140) potkukelkka kaikilla. */
export const cardCraft = (info: Pick<WeighCardInfo, 'season' | 'craft'>): FigureCraft =>
  info.season && hasIce(info.season) ? 'sled' : (info.craft ?? 'tube');

/**
 * Retron kortin kuva pikseleinä: kalastaja renkaassa pitelee kalaa järvellä.
 * Asettelu on sama kuin muiden ilmeiden kuvassa (`sceneLayout`). Kelkalla
 * (`'sled'`) kuva on talven: hanki, luminen metsä ja avanto.
 */
export function anglerScene(
  species: SpeciesId,
  weightKg: number,
  look: Appearance,
  time: TimeOfDay,
  craft: FigureCraft = 'tube',
): FishPixels {
  const W = SCENE_WIDTH;
  const H = SCENE_HEIGHT;
  const data = new Int32Array(W * H);
  const set = (x: number, y: number, c: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) data[y * W + x] = c;
  };
  const sky = (craft === 'sled' ? WINTER_SKIES : SKIES)[time];

  // Taivas kolmena kaistana, rajoilla ruudukkorasterointi.
  for (let y = 0; y < HORIZON; y++) {
    const band = (y / HORIZON) * 3;
    for (let x = 0; x < W; x++) {
      const i = Math.floor(band);
      const next = Math.min(2, i + 1);
      const dither = band - i > 0.75 && (x + y) % 2 === 0;
      set(x, y, sky.sky[dither ? next : i]!);
    }
  }
  if (sky.stars) {
    for (let k = 0; k < 40; k++) {
      set(hash(k, 1) * W, hash(k, 2) * (HORIZON - 12), hash(k, 3) < 0.3 ? 0xf6d04d : 0xc3cbd2);
    }
  }
  const l = sky.light;
  for (let dy = -l.r; dy <= l.r; dy++) {
    for (let dx = -l.r; dx <= l.r; dx++) {
      if (dx * dx + dy * dy > l.r * l.r + 1) continue;
      // Kuunsirppi: varjo peittää toisen reunan.
      const shadow = l.moon && (dx + 3) ** 2 + (dy - 1) ** 2 <= l.r * l.r;
      if (!shadow) set(l.x + dx, l.y + dy, l.color);
    }
  }

  // Vastaranta: kuusimetsän siluetti.
  for (const { x, h, half } of treeline()) {
    for (let dx = -half; dx <= half; dx++) {
      const top = HORIZON - h + Math.abs(dx) * 2;
      for (let y = top; y < HORIZON; y++) set(x + dx, y, sky.trees);
    }
  }
  for (let x = 0; x < W; x++) for (let y = HORIZON - 3; y < HORIZON; y++) set(x, y, sky.trees);
  if (sky.snow) {
    // Talvi: lumi korkeimpien kuusten latvoissa ja rannan penkalla.
    for (const { x, h, half } of treeline()) {
      if (h < SNOW_CAP.minHeight) continue;
      const reach = Math.max(1, Math.round(half * SNOW_CAP.width));
      for (let dx = -reach; dx <= reach; dx++) {
        const top = HORIZON - h + Math.abs(dx) * 2;
        const rows = Math.round(h * SNOW_CAP.drop) - Math.abs(dx) * 2 + (dx < 0 ? 1 : 0);
        for (let y = top; y < top + rows; y++) set(x + dx, y, sky.snow.cap);
      }
    }
    for (let x = 0; x < W; x++) set(x, HORIZON - 1, sky.snow.cap);
  }

  for (let y = HORIZON; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = sky.water[0];
      const near = (y - HORIZON) / (H - HORIZON);
      if (sky.snow) {
        // Hanki: kinosten varjot harvoina viivoina, kauempana lyhyempinä.
        const drift = hash(Math.floor(x / (6 + near * 14)) + y * 131, 17);
        if (y % 2 === 0 && y > HORIZON + 1 && drift < SNOW_DRIFT * 0.6) c = sky.snow.drift;
        set(x, y, c);
        continue;
      }
      // Vesi: viivoina välkkeitä ja valon heijastus.
      const wave = hash(Math.floor(x / (4 + near * 10)) + y * 131, 11);
      if (wave < 0.12 + near * 0.08) c = shade(sky.water[0], 1.35);
      // Valon heijastus kapenee kohti katsojaa ja hajoaa väreiksi.
      if (Math.abs(x - l.x) < l.r * (1 - near * 0.6) && hash(x + y * 97, 13) < 0.3) c = sky.glint;
      if (sky.mist && y < HORIZON + 8 && (x + y) % 2 === 0) c = sky.mist;
      set(x, y, c);
    }
  }

  const fish = fishPixels(species, sceneFishWidth(species, weightKg));
  const layout = sceneLayout(fish.width, fish.height);
  // Kalastaja ja kulkupeli samoista muodoista kuin muissa ilmeissä (#857).
  const background = data.slice();
  const under = (c: number) => blend(c, sky.water[0], 0.4);
  for (const step of figureShapes(layout, look, craft, sky.snow)) {
    if (step.t === 'fish') {
      for (let j = 0; j < fish.height; j++)
        for (let i = 0; i < fish.width; i++) {
          const c = fish.data[j * fish.width + i]!;
          if (c >= 0) set(layout.fish.x + i, layout.fish.y + j, c);
        }
    } else if (step.t === 'water') {
      // Edessä oleva vesi: järven pikselit takaisin pinnan alle ja vaalea vana.
      for (let y = WATERLINE + 1; y < H; y++)
        for (let x = 0; x < W; x++) data[y * W + x] = background[y * W + x]!;
      for (let x = 8; x < 120; x++) set(x, WATERLINE + 1, shade(sky.water[0], 1.6));
    } else {
      rasterizeShape(step, set, under);
    }
  }
  return { width: W, height: H, data };
}

const CARD_SCALE = 4;
const PANEL_WIDTH = 384;
const FRAME = 8;
export const CARD_WIDTH = SCENE_WIDTH * CARD_SCALE + PANEL_WIDTH + FRAME * 3;
export const CARD_HEIGHT = SCENE_HEIGHT * CARD_SCALE + FRAME * 2;
/** Pystykortin tietopaneelin korkeus kuvan alla (#868). */
const TALL_PANEL_HEIGHT = 392;

/**
 * Kortin muoto (#868): vaaka (kuva vasemmalla, tiedot oikealla) tai pysty
 * kapealle ruudulle (kuva ylhäällä, tiedot alla koko leveydellä). Tallennettu ja
 * jaettu kuva on sama kuin näkyvä kortti.
 */
export type CardShape = 'wide' | 'tall';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Kortin mitat ja osien paikat muodon mukaan. */
export function cardGeometry(shape: CardShape): { width: number; height: number; panel: Rect } {
  const sceneW = SCENE_WIDTH * CARD_SCALE;
  const sceneH = SCENE_HEIGHT * CARD_SCALE;
  if (shape === 'tall')
    return {
      width: sceneW + FRAME * 2,
      height: sceneH + TALL_PANEL_HEIGHT + FRAME * 3,
      panel: { x: FRAME, y: sceneH + FRAME * 2, w: sceneW, h: TALL_PANEL_HEIGHT },
    };
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    panel: { x: FRAME * 2 + sceneW, y: FRAME, w: PANEL_WIDTH, h: CARD_HEIGHT - FRAME * 2 },
  };
}

/** Pystypuhelimella kortti piirretään pystyyn (#868). */
export const preferredCardShape = (width: number, height: number): CardShape =>
  width < 600 && height > width ? 'tall' : 'wide';

/**
 * Punnituskortti ennätysrivistä (#238). Vanhoista ennätyksistä puuttuvat
 * ulkonäkö (oletusvärit), vuorokaudenaika (päivä) ja kisa-aika (ei näytetä).
 * `spot` = paikan kuvaus tallennetusta sijainnista, jos se on tallessa.
 */
export function recordCard(r: RecordEntry, spot: string | null): WeighCardInfo {
  const fish: CatchRecord = {
    species: r.species,
    name: speciesName(r.species),
    weight: r.weight,
    time: r.raceTime ?? NaN,
  };
  if (r.x !== undefined && r.y !== undefined) fish.at = { x: r.x, y: r.y };
  return {
    fish,
    angler: r.angler,
    appearance: r.appearance ?? DEFAULT_APPEARANCE,
    timeOfDay: r.timeOfDay ?? 'day',
    season: r.season,
    craft: r.craft,
    spot,
    // Vanhoissa ennätyksissä on vain päivä: keskipäivä, ettei aikavyöhyke siirrä päivää.
    date: new Date(r.at ?? `${r.date}T12:00:00Z`),
  };
}

export const formatCardDate = (d: Date) =>
  formatDay(d.getDate(), d.getMonth() + 1, d.getFullYear());

/** Lyhyt jaettava teksti saaliista. */
export function weighCardText(info: WeighCardInfo, url?: string): string {
  const f = info.fish;
  const length = Math.round(fishLengthCm(f.species, f.weight));
  const text = t('card.shareText', {
    who: info.angler ? `${info.angler}: ` : '',
    fish: speciesName(f.species).toLowerCase(),
    weight: formatWeight(f.weight),
    length,
  });
  return `${text}${url ? ` ${url}` : ''}`;
}

/** Kortin pinnat ja tekstien värit ilmeittäin. */
interface CardLook {
  /** Kuva muotoina; Retrossa pikselikuva (`anglerScene`). */
  scene?: SceneLook;
  /** Kehys ja tietopaneeli. */
  frame: (ctx: CanvasRenderingContext2D, panel: Rect) => void;
  heading: number;
  species: number;
  weight: number;
  length: number;
  info: number;
  footer: number;
}

const slateFrame: CardLook['frame'] = (ctx, p) => {
  ctx.fillStyle = css(0x39424d);
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = css(0x1c232b);
  ctx.fillRect(p.x, p.y, p.w, p.h);
};

/**
 * Kotiteatteri: kortti on mökin lautaseinää puukehyksessä kuten valikot
 * (`modern/boot.css`: --wood, --wall), ja tiedot ovat paperilapulla musteella.
 */
const WALL = {
  wood: 0x6e4c2c,
  light: 0x8a6540,
  dark: 0x3a2614,
  paper: 0xefe5c8,
  edge: 0x8b7a52,
  line: 0xb9a878,
};

const cabinFrame: CardLook['frame'] = (ctx, p) => {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = css(WALL.wood);
  ctx.fillRect(0, 0, width, height);
  // Laudat ja niiden syyt.
  for (let x = 0; x < width; x += 1) {
    const grain = hash(x, 31);
    if (grain < 0.25) {
      ctx.fillStyle = css(grain < 0.1 ? 0x000000 : 0xffffff, grain < 0.1 ? 0.06 : 0.03);
      ctx.fillRect(x, 0, 1, height);
    }
  }
  for (let x = 120; x < width; x += 120) {
    ctx.fillStyle = css(0x000000, 0.3);
    ctx.fillRect(x - 2, 0, 2, height);
    ctx.fillStyle = css(0xffffff, 0.05);
    ctx.fillRect(x - 3, 0, 1, height);
  }
  ctx.strokeStyle = css(WALL.dark);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);
  ctx.strokeStyle = css(WALL.light);
  ctx.strokeRect(3, 3, width - 6, height - 6);
  // Kuvan ympärillä tumma rako.
  ctx.fillStyle = css(WALL.dark);
  ctx.fillRect(FRAME - 2, FRAME - 2, SCENE_WIDTH * CARD_SCALE + 4, SCENE_HEIGHT * CARD_SCALE + 4);
  // Paperilappu varjoineen, kulmat hieman pyöreinä.
  ctx.save();
  ctx.shadowColor = 'rgb(0 0 0 / 45%)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = css(WALL.paper);
  ctx.beginPath();
  ctx.roundRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8, 3);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = css(WALL.edge);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(p.x + 4.5, p.y + 4.5, p.w - 9, p.h - 9, 3);
  ctx.stroke();
  // Viiva painon ja lisätietojen välissä kuin punnituslomakkeessa.
  ctx.fillStyle = css(WALL.line);
  ctx.fillRect(p.x + 20, p.y + 240, p.w - 40, 1);
  // Messinkinasta lapun yläreunassa.
  const nail = ctx.createRadialGradient(p.x + p.w / 2 - 2, p.y + 13, 1, p.x + p.w / 2, p.y + 15, 6);
  nail.addColorStop(0, '#fbe6a8');
  nail.addColorStop(1, '#a8782c');
  ctx.fillStyle = nail;
  ctx.beginPath();
  ctx.arc(p.x + p.w / 2, p.y + 15, 5, 0, Math.PI * 2);
  ctx.fill();
};

const CARD_LOOKS: Record<Look, CardLook> = {
  retro: {
    frame: slateFrame,
    heading: 0x8e99a4,
    species: 0xfff3b0,
    weight: 0xf6d04d,
    length: 0xeef2f3,
    info: 0xc3cbd2,
    footer: 0x8e99a4,
  },
  sharp: {
    scene: SCENE_LOOKS.sharp,
    frame: slateFrame,
    heading: 0x8e99a4,
    species: 0xfff3b0,
    weight: 0xf6d04d,
    length: 0xeef2f3,
    info: 0xc3cbd2,
    footer: 0x8e99a4,
  },
  modern: {
    scene: SCENE_LOOKS.modern,
    frame: cabinFrame,
    heading: 0x8a5a2a,
    species: 0x1f4a30,
    weight: 0x8a2a22,
    length: 0x24362a,
    info: 0x4a4a36,
    footer: 0x8a5a2a,
  },
};

/**
 * Piirtää kortin kankaalle käytössä olevan ilmeen mukaan. Kortti piirretään
 * uudelleen, kun fontti on latautunut tai ilme vaihtuu.
 */
export function drawWeighCard(info: WeighCardInfo, shape: CardShape = 'wide'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const geo = cardGeometry(shape);
  canvas.width = geo.width;
  canvas.height = geo.height;
  canvas.className = `weigh-card weigh-card-${shape}`;
  return lookArt(canvas, (c) => {
    paintCard(c, info, geo.panel);
    void Promise.all([document.fonts?.load(uiFont(40)), document.fonts?.load(titleFont(40))]).then(
      () => paintCard(c, info, geo.panel),
      () => undefined,
    );
  });
}

function paintCard(canvas: HTMLCanvasElement, info: WeighCardInfo, panel: Rect): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const f = info.fish;
  const look = CARD_LOOKS[activeLook()];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  look.frame(ctx, panel);

  if (look.scene) {
    paintScene(
      ctx,
      FRAME,
      FRAME,
      CARD_SCALE,
      {
        species: f.species,
        fishWidth: sceneFishWidth(f.species, f.weight),
        appearance: info.appearance,
        time: info.timeOfDay,
        craft: cardCraft(info),
      },
      look.scene,
    );
  } else {
    const scene = anglerScene(
      f.species,
      f.weight,
      info.appearance,
      info.timeOfDay,
      cardCraft(info),
    );
    const img = ctx.createImageData(scene.width, scene.height);
    scene.data.forEach((c, k) => {
      img.data[k * 4] = (c >> 16) & 0xff;
      img.data[k * 4 + 1] = (c >> 8) & 0xff;
      img.data[k * 4 + 2] = c & 0xff;
      img.data[k * 4 + 3] = 255;
    });
    const small = document.createElement('canvas');
    small.width = scene.width;
    small.height = scene.height;
    small.getContext('2d')?.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, FRAME, FRAME, scene.width * CARD_SCALE, scene.height * CARD_SCALE);
  }

  const left = panel.x + 20;
  const maxWidth = panel.w - 40;
  let y = panel.y + 14;
  const line = (text: string, size: number, color: number, gap = 6, font = uiFont) => {
    ctx.font = font(size);
    // Pitkä rivi pienenee, jotta se mahtuu paneeliin.
    let s = size;
    while (s > 16 && ctx.measureText(text).width > maxWidth) {
      s -= 2;
      ctx.font = font(s);
    }
    ctx.fillStyle = css(color);
    ctx.textBaseline = 'top';
    ctx.fillText(text, left, y);
    y += s + gap;
  };
  if (look.scene === SCENE_LOOKS.modern) y += 14;
  line(t('card.heading'), 26, look.heading, 10);
  line(speciesName(f.species), 56, look.species, 0, titleFont);
  line(formatWeight(f.weight), 76, look.weight, 2, titleFont);
  line(`${Math.round(fishLengthCm(f.species, f.weight))} cm`, 36, look.length, 14);
  // Kausi vuorokaudenajan eteen: "Syksy · Aamu" (#427).
  const when = info.season
    ? `${seasonName(info.season)} · ${timeOfDayName(info.timeOfDay)}`
    : timeOfDayName(info.timeOfDay);
  line(
    Number.isFinite(f.time)
      ? t('card.raceTime', { time: formatElapsed(f.time), timeOfDay: when })
      : when,
    26,
    look.info,
  );
  if (info.spot) line(info.spot, 26, look.info);
  if (info.angler) line(t('card.angler', { name: info.angler }), 26, look.info);
  y = panel.y + panel.h - 38;
  line(t('card.place', { date: formatCardDate(info.date) }), 24, look.footer);
}

/** Kortti PNG-kuvana. */
export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export const cardFileName = (info: WeighCardInfo) =>
  `lunkinjarvi-${info.fish.species}-${info.fish.weight.toFixed(2).replace('.', '_')}kg.png`;

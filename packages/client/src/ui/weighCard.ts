import {
  DEFAULT_APPEARANCE,
  fishLengthCm,
  formatTime,
  type Appearance,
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
  SKIN,
  WATERLINE,
  css,
  hash,
  paintScene,
  sceneFishWidth,
  sceneLayout,
  shade,
  type SceneLook,
} from './weighScene';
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
}

/**
 * Retron kortin kuva pikseleinä: kalastaja renkaassa pitelee kalaa järvellä.
 * Asettelu on sama kuin muiden ilmeiden kuvassa (`sceneLayout`).
 */
export function anglerScene(
  species: SpeciesId,
  weightKg: number,
  look: Appearance,
  time: TimeOfDay,
): FishPixels {
  const W = SCENE_WIDTH;
  const H = SCENE_HEIGHT;
  const data = new Int32Array(W * H);
  const set = (x: number, y: number, c: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) data[y * W + x] = c;
  };
  const sky = SKIES[time];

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
  let x = 0;
  while (x < W) {
    const h = 5 + Math.floor(hash(x, 7) * 12);
    const half = 2 + Math.floor(h / 4);
    for (let dx = -half; dx <= half; dx++) {
      const top = HORIZON - h + Math.abs(dx) * 2;
      for (let y = top; y < HORIZON; y++) set(x + dx, y, sky.trees);
    }
    x += 3 + Math.floor(hash(x, 9) * 4);
  }
  for (let x = 0; x < W; x++) for (let y = HORIZON - 3; y < HORIZON; y++) set(x, y, sky.trees);

  // Vesi: viivoina välkkeitä ja valon heijastus.
  for (let y = HORIZON; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = sky.water[0];
      const near = (y - HORIZON) / (H - HORIZON);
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
  const { cx, shoulder, headY, ringY } = layout;
  // Vapa nojaa olkaa vasten ja siima kaartuu veteen.
  for (let t = 0; t <= 1; t += 0.01) set(cx + 22 + t * 30, WATERLINE - 14 - t * 70, 0x3b2a1e);

  // Kalastajan vartalo, kaula ja pää.
  for (let y = shoulder; y < WATERLINE - 6; y++) {
    const round = y - shoulder < 3 ? 3 - (y - shoulder) : 0;
    for (let dx = -14 + round; dx <= 13 - round; dx++) {
      set(cx + dx, y, dx > 8 ? shade(look.shirt, 0.75) : look.shirt);
    }
  }
  for (let y = shoulder - 3; y < shoulder; y++)
    for (let dx = -2; dx <= 2; dx++) set(cx + dx, y, SKIN);
  for (let dy = -7; dy <= 7; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      if ((dx * dx) / 42 + (dy * dy) / 56 <= 1) set(cx + dx, headY + dy, SKIN);
    }
  }
  // Lippis lipan kera, silmät ja hymy.
  for (let dy = -8; dy <= -3; dy++) {
    for (let dx = -7; dx <= 7; dx++) {
      if ((dx * dx) / 49 + ((dy + 2) * (dy + 2)) / 40 <= 1) set(cx + dx, headY + dy, 0x8c1c1c);
    }
  }
  for (let dx = -8; dx <= 8; dx++) set(cx + dx, headY - 2, 0x5c1010);
  set(cx - 3, headY + 1, 0x0b0f14);
  set(cx + 2, headY + 1, 0x0b0f14);
  for (let dx = -2; dx <= 2; dx++)
    set(cx + dx, headY + 4 + (Math.abs(dx) === 2 ? -1 : 0), 0x8c1c1c);

  // Rengas: ellipsi vedenpinnalla, varjo alla ja kiilto päällä.
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -40; dx <= 40; dx++) {
      if ((dx * dx) / 1600 + (dy * dy) / 81 > 1) continue;
      const c = dy > 3 ? shade(look.tube, 0.7) : dy < -6 ? shade(look.tube, 1.3) : look.tube;
      set(cx + dx, ringY + dy, c);
    }
  }

  // Kala käsissä rinnan edessä.
  const { x: fx, y: fy } = layout.fish;
  // Kädet olkapäiltä otteisiin.
  for (const [k, side] of [-1, 1].entries()) {
    const sx = cx + side * 12;
    const hx = layout.hands[k]!.x;
    for (let t = 0; t <= 1; t += 0.05) {
      const ax = sx + (hx - sx) * t;
      const ay = shoulder + 3 + (fy + fish.height / 2 - shoulder - 3) * t;
      for (let w = -1; w <= 1; w++) set(ax + w, ay, shade(look.shirt, 0.7));
      set(ax + side * 2, ay, 0x0b0f14);
    }
  }
  for (let j = 0; j < fish.height; j++) {
    for (let i = 0; i < fish.width; i++) {
      const c = fish.data[j * fish.width + i]!;
      if (c >= 0) set(fx + i, fy + j, c);
    }
  }
  for (const { x: hx, y: hy } of layout.hands) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) < 4)
          set(hx + dx, hy + dy, Math.abs(dx) === 2 ? shade(SKIN, 0.75) : SKIN);
      }
    }
  }

  // Vesi peittää renkaan alaosan, pinnassa vaalea vana.
  for (let x = 0; x < W; x++) {
    for (let y = WATERLINE + 2; y < H; y++) {
      if (y >= ringY + 3 && Math.abs(x - cx) <= 42) {
        if (y === WATERLINE + 2) set(x, y, shade(sky.water[0], 1.6));
        else if (y <= ringY + 9 && hash(x + y * 71, 17) < 0.3) set(x, y, shade(look.tube, 0.45));
      }
    }
  }
  return { width: W, height: H, data };
}

const CARD_SCALE = 4;
const PANEL_WIDTH = 384;
const FRAME = 8;
export const CARD_WIDTH = SCENE_WIDTH * CARD_SCALE + PANEL_WIDTH + FRAME * 3;
export const CARD_HEIGHT = SCENE_HEIGHT * CARD_SCALE + FRAME * 2;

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
  frame: (
    ctx: CanvasRenderingContext2D,
    panel: { x: number; y: number; w: number; h: number },
  ) => void;
  heading: number;
  species: number;
  weight: number;
  length: number;
  info: number;
  footer: number;
}

const slateFrame: CardLook['frame'] = (ctx, p) => {
  ctx.fillStyle = css(0x39424d);
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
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
  ctx.fillStyle = css(WALL.wood);
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  // Laudat ja niiden syyt.
  for (let x = 0; x < CARD_WIDTH; x += 1) {
    const grain = hash(x, 31);
    if (grain < 0.25) {
      ctx.fillStyle = css(grain < 0.1 ? 0x000000 : 0xffffff, grain < 0.1 ? 0.06 : 0.03);
      ctx.fillRect(x, 0, 1, CARD_HEIGHT);
    }
  }
  for (let x = 120; x < CARD_WIDTH; x += 120) {
    ctx.fillStyle = css(0x000000, 0.3);
    ctx.fillRect(x - 2, 0, 2, CARD_HEIGHT);
    ctx.fillStyle = css(0xffffff, 0.05);
    ctx.fillRect(x - 3, 0, 1, CARD_HEIGHT);
  }
  ctx.strokeStyle = css(WALL.dark);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2);
  ctx.strokeStyle = css(WALL.light);
  ctx.strokeRect(3, 3, CARD_WIDTH - 6, CARD_HEIGHT - 6);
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
export function drawWeighCard(info: WeighCardInfo): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  canvas.className = 'weigh-card';
  return lookArt(canvas, (c) => {
    paintCard(c, info);
    void Promise.all([document.fonts?.load(uiFont(40)), document.fonts?.load(titleFont(40))]).then(
      () => paintCard(c, info),
      () => undefined,
    );
  });
}

function paintCard(canvas: HTMLCanvasElement, info: WeighCardInfo): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const f = info.fish;
  const look = CARD_LOOKS[activeLook()];
  const px = FRAME * 2 + SCENE_WIDTH * CARD_SCALE;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  look.frame(ctx, { x: px, y: FRAME, w: PANEL_WIDTH, h: CARD_HEIGHT - FRAME * 2 });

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
      },
      look.scene,
    );
  } else {
    const scene = anglerScene(f.species, f.weight, info.appearance, info.timeOfDay);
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

  const left = px + 20;
  const maxWidth = PANEL_WIDTH - 40;
  let y = FRAME + 14;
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
      ? t('card.raceTime', { time: formatTime(f.time), timeOfDay: when })
      : when,
    26,
    look.info,
  );
  if (info.spot) line(info.spot, 26, look.info);
  if (info.angler) line(t('card.angler', { name: info.angler }), 26, look.info);
  y = CARD_HEIGHT - FRAME - 38;
  line(t('card.place', { date: formatCardDate(info.date) }), 24, look.footer);
}

/** Kortti PNG-kuvana. */
export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export const cardFileName = (info: WeighCardInfo) =>
  `lunkinjarvi-${info.fish.species}-${info.fish.weight.toFixed(2).replace('.', '_')}kg.png`;

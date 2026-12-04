import * as THREE from 'three';
import {
  LATITUDE,
  moonAt,
  moonIllumination,
  Rng,
  SEASONS,
  sunAt,
  type CelestialPosition,
  type Season,
  type Vec2,
} from '@lunki/shared';
import type { StormFront } from './stormFront';

/**
 * Jälkikäsittelyn sävytys palettiin pyöristämisen jälkeen: väri =
 * (harmaa ↔ väri `sat`) × `mul` + `add`. Valaistusta ei himmennetä yöksi,
 * koska paletissa tummat sävyt sulautuisivat yhteen ja vihertyisivät;
 * sävytys vaihtaa koko paletin yön tai illan sävyihin kuten vanhoissa peleissä.
 * Taivas jää sävytyksen ja paletin ulkopuolelle (ks. RetroRenderer).
 */
export interface Grade {
  mul: THREE.Vector3;
  add: THREE.Vector3;
  sat: number;
  /** Usvan väri sRGB-arvoina (ks. MistView). */
  mist: THREE.Color;
  /** Salama aivan vieressä: kuva kääntyy hetkeksi negatiiviksi. */
  invert: boolean;
  /**
   * Kaukosumu kalastajan silmin (m): alku ja loppu, null = ei sumua
   * (ylhäältä). Sumu on usvan väristä ja lasketaan jälkikäsittelyssä
   * syvyydestä, joten usva ja kaukainen ranta ovat yhtä kerrosta.
   */
  fog: [number, number] | null;
}

export const neutralGrade = (): Grade => ({
  mul: new THREE.Vector3(1, 1, 1),
  add: new THREE.Vector3(0, 0, 0),
  sat: 1,
  mist: new THREE.Color().setHex(0xc3cbd2, THREE.LinearSRGBColorSpace),
  invert: false,
  fog: null,
});

type Rgb = [number, number, number];

/** Vuorokaudenajan ilme yhdellä hetkellä; hetkien välillä arvot liukuvat. */
interface Look {
  /** Taivaan liukuväri: zeniitti, keskikorkeus ja taivaanranta. */
  zenith: number;
  mid: number;
  horizon: number;
  /** Hehku auringon tai kuun ympärillä: sisin ja uloin väri. */
  glowIn: number;
  glowOut: number;
  glowAmount: number;
  /** Hehkun leveys (suurempi = laajempi). */
  glowSize: number;
  /** Pilvet: aurinkoon päin valaistu ja varjon puoli sekä pilvisyys 0–1 selkeällä säällä. */
  cloudLit: number;
  cloudShade: number;
  clouds: number;
  mul: Rgb;
  add: Rgb;
  sat: number;
  /** POV-näkymän sumu (m): alku ja loppu. */
  fog: [number, number];
  /** Usva vedenpinnalla 0–1. */
  mist: number;
  /** Tähtien kirkkaus 0–1. */
  stars: number;
  /** Ympäristövalon ja suoran valon kertoimet. */
  ambient: number;
  direct: number;
  /** Auringon tai kuun kimallus vedessä: väri ja voimakkuus. */
  glitter: number;
  glitterAmount: number;
}

const DAY: Look = {
  zenith: 0x2a6fb0,
  mid: 0x5d9fd6,
  horizon: 0xb4dbee,
  glowIn: 0xfffbe8,
  glowOut: 0xd6eefa,
  glowAmount: 0.5,
  glowSize: 0.03,
  cloudLit: 0xffffff,
  cloudShade: 0xa4b2c4,
  clouds: 0.35,
  mul: [1, 1, 1],
  add: [0, 0, 0],
  sat: 1,
  fog: [500, 2600],
  mist: 0,
  stars: 0,
  ambient: 1,
  direct: 1,
  glitter: 0xfff3b0,
  glitterAmount: 0.5,
};

/** Vuorokauden hetkiä; niiden välillä ilme liukuu pelikellon mukaan. */
const DAWN: Look = {
  // Sarastus: aurinko vielä horisontin alla, viimeiset tähdet ja paksu usva.
  zenith: 0x24406e,
  mid: 0x7b87b4,
  horizon: 0xf2c4a8,
  glowIn: 0xffeec0,
  glowOut: 0xf3a27a,
  glowAmount: 1,
  glowSize: 0.22,
  cloudLit: 0xffc4a4,
  cloudShade: 0x5e6286,
  clouds: 0.2,
  mul: [0.86, 0.86, 1],
  add: [0.06, 0.05, 0.1],
  sat: 0.75,
  fog: [40, 700],
  mist: 1,
  stars: 0.35,
  ambient: 0.9,
  direct: 0.5,
  glitter: 0xfff3b0,
  glitterAmount: 1,
};

const SUNRISE: Look = {
  // Aurinko noussut: lämmin aamuvalo, usva hälvenee.
  zenith: 0x3474b4,
  mid: 0x88b6dc,
  horizon: 0xf4e0c4,
  glowIn: 0xfffbe0,
  glowOut: 0xf8d49c,
  glowAmount: 0.85,
  glowSize: 0.12,
  cloudLit: 0xfff2dc,
  cloudShade: 0x9ea6ba,
  clouds: 0.3,
  mul: [1.08, 1, 0.88],
  add: [0.03, 0.02, 0],
  sat: 1.05,
  fog: [250, 1900],
  mist: 0.3,
  stars: 0,
  ambient: 1,
  direct: 0.9,
  glitter: 0xfff3b0,
  glitterAmount: 1,
};

const GOLDEN: Look = {
  // Kultainen tunti: aurinko matalalla lännessä, maisema kellertävän ruskea,
  // taivaanranta kultainen ja pilvet hunajaisia.
  zenith: 0x3a6696,
  mid: 0x9aa8b0,
  horizon: 0xf2c47c,
  glowIn: 0xfff0b4,
  glowOut: 0xf0a44a,
  glowAmount: 1.05,
  glowSize: 0.2,
  cloudLit: 0xffcc78,
  cloudShade: 0x8a7464,
  clouds: 0.35,
  mul: [1.18, 0.95, 0.84],
  add: [0.05, 0.02, 0],
  sat: 1.12,
  fog: [400, 2400],
  mist: 0,
  stars: 0,
  ambient: 1,
  direct: 0.9,
  glitter: 0xf6d04d,
  glitterAmount: 1,
};

const SUNSET: Look = {
  // Auringonlasku: oranssi hehku, punertava taivaanranta ja hehkuvat pilvet.
  zenith: 0x263a74,
  mid: 0x866496,
  horizon: 0xf0864c,
  glowIn: 0xfff0a0,
  glowOut: 0xee5c2c,
  glowAmount: 1.2,
  glowSize: 0.3,
  cloudLit: 0xff8c5a,
  cloudShade: 0x563c5c,
  clouds: 0.4,
  // Sininen kanava jätetään riittävän vahvaksi, ettei järvi muutu vihreäksi.
  mul: [1.12, 0.8, 0.74],
  add: [0.06, 0.02, 0.04],
  sat: 1.05,
  fog: [300, 2000],
  mist: 0.1,
  stars: 0,
  ambient: 0.95,
  direct: 0.6,
  glitter: 0xf08a2c,
  glitterAmount: 1,
};

const DUSK: Look = {
  // Hämärä: aurinko laskenut, taivaanrannassa punainen juova, tähdet syttyvät.
  zenith: 0x0c1836,
  mid: 0x282e5e,
  horizon: 0x9c3e4e,
  glowIn: 0xee7c40,
  glowOut: 0x9a2e40,
  glowAmount: 0.85,
  glowSize: 0.25,
  cloudLit: 0xb85a6a,
  cloudShade: 0x26223c,
  clouds: 0.3,
  mul: [0.58, 0.52, 0.74],
  add: [0.04, 0.02, 0.08],
  sat: 0.75,
  fog: [200, 1600],
  mist: 0.45,
  stars: 0.6,
  ambient: 0.9,
  direct: 0.3,
  glitter: 0xd23a2a,
  glitterAmount: 0.6,
};

const NIGHT: Look = {
  // Kuutamo: tähtitaivas, kuu kaakossa ja kuun silta järvellä.
  zenith: 0x040916,
  mid: 0x0c1834,
  horizon: 0x203252,
  glowIn: 0xc8d8f0,
  glowOut: 0x34507e,
  glowAmount: 1,
  glowSize: 0.05,
  cloudLit: 0x8496b8,
  cloudShade: 0x121a2e,
  clouds: 0.2,
  mul: [0.56, 0.68, 0.96],
  add: [0.01, 0.02, 0.06],
  sat: 0.5,
  fog: [150, 1400],
  mist: 0.35,
  stars: 1,
  ambient: 0.9,
  direct: 0.8,
  glitter: 0xeef2f3,
  glitterAmount: 0.8,
};

const WHITE_NIGHT: Look = {
  // Yötön yö: aurinko vain vähän horisontin alla pohjoisessa, taivaanranta
  // hehkuu ruusuisena koko yön eikä tähtiä juuri näy.
  zenith: 0x1c3766,
  mid: 0x4a6596,
  horizon: 0xd9a8a0,
  glowIn: 0xf8d0a0,
  glowOut: 0xc87a80,
  glowAmount: 0.9,
  glowSize: 0.35,
  cloudLit: 0xe0a0a0,
  cloudShade: 0x4a4a70,
  clouds: 0.25,
  mul: [0.8, 0.84, 1],
  add: [0.04, 0.03, 0.08],
  sat: 0.75,
  fog: [200, 1800],
  mist: 0.55,
  stars: 0.08,
  ambient: 0.95,
  direct: 0.45,
  glitter: 0xf0b080,
  glitterAmount: 0.7,
};

const DARK_NIGHT: Look = {
  // Syysyö: pitkä ja pimeä, kirkkaat tähdet ja usvainen järvi.
  ...NIGHT,
  zenith: 0x02050e,
  mid: 0x071026,
  horizon: 0x142238,
  mul: [0.5, 0.62, 0.92],
  add: [0, 0.015, 0.05],
  sat: 0.45,
  fog: [120, 1200],
  mist: 0.5,
  stars: 1.2,
};

/**
 * Salaman välähdys sävyttää koko kuvan (paletin jälkeen) kirkkaaksi ja
 * kylmäksi: muodot ja itse salama näkyvät, eikä kuva peity valkoiseen.
 */
const FLASH_MUL: Rgb = [1.45, 1.5, 1.6];
const FLASH_ADD: Rgb = [0.1, 0.11, 0.14];
const FLASH_SAT = 0.55;
/** Tällä etäisyydellä (m) välähdys on puolet täydestä (ks. flashStrength). */
const FLASH_HALF_DISTANCE = 375;

/**
 * Välähdyksen voimakkuus 0–1 salaman etäisyydestä (m). Käyrä on jatkuva:
 * vieressä täysi, 220 metrissä noin 0,63 (kierros 2: 0,7 × entinen) ja
 * kahden kilometrin päästä enää 0,16, jolloin kaukainen salama lähinnä
 * kirkastaa taivasta eikä vaalenna järveä.
 */
export function flashStrength(distance: number): number {
  return 1 / (1 + Math.max(0, distance) / FLASH_HALF_DISTANCE);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Pilvisen sään taivas: vuorokaudenajan taivaanranta harmaana (yöllä tumma,
 * päivällä vaalea), ja mitä synkempi sää, sitä tummempi.
 */
function overcastColor(look: Look, darkness: number): THREE.Color {
  const c = new THREE.Color(look.horizon);
  const lum = 0.75 * (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return new THREE.Color(lum * 0.94, lum, lum * 1.08)
    .lerp(c, 0.15)
    .multiplyScalar(1 - 0.85 * smoothstep(0.3, 0.8, darkness));
}

/** Taivaan värit pilvisyyden mukaan: harmaantuvat ja tummuvat (ks. overcastColor). */
function cloudy(look: Look, darkness: number): (hex: number) => THREE.Color {
  const cloud = smoothstep(0.15, 0.6, darkness);
  const overcast = overcastColor(look, darkness);
  return (hex) =>
    new THREE.Color(hex).lerp(overcast, cloud * 0.85).multiplyScalar(1 - 0.35 * cloud);
}

/**
 * Lumisateen taivas (#140): pilvisyys sateen sakeudesta (pohja ja lisä),
 * kuinka paljon vähemmän pyry synkentää kuvaa kuin vesisade, kuinka paljon
 * taivas vaihtuu pyryn sävyyn (`pale`), sävyn kirkkaus usvan pohjasävystä
 * (`sky`) ja kuinka paljon sävy harmaantuu lumipilven viileään harmaaseen
 * (`grey`, `tint`; ks. `snowSkyColor`).
 */
const SNOW_SKY = {
  cover: [0.25, 0.5],
  bright: 0.6,
  pale: 0.85,
  sky: 0.92,
  grey: 0.75,
  tint: [0.95, 0.99, 1.04],
} as const;
/** Usva ja kaukosumu ovat taivaanrannan sävyä näin paljon tätä vaaleaa kohti. */
const MIST_PALE = { color: 0xe8ecf0, amount: 0.35 } as const;

/** Usvan ja kaukosumun pohjasävy sRGB-arvoina: taivaanranta vaalennettuna. */
function mistTone(horizon: number, out: THREE.Color): THREE.Color {
  return out
    .setHex(horizon, THREE.LinearSRGBColorSpace)
    .lerp(mistPale.setHex(MIST_PALE.color, THREE.LinearSRGBColorSpace), MIST_PALE.amount);
}
const mistPale = new THREE.Color();

/**
 * Pyrytaivaan väri (#888): kaukosumun sävyn kirkkaus, jotta taivaanranta katoaa
 * pyryyn joka vuorokaudenaikana, ja väri enimmäkseen lumipilven harmaata, ettei
 * illan lämmin taivaanranta värjää koko taivasta. Kiinteä vaalea väri oli
 * yökisassa päivänvaalea, koska taivas ohittaa kuvan sävytyksen.
 */
export function snowSkyColor(horizon: number, out = new THREE.Color()): THREE.Color {
  mistTone(horizon, out);
  const luma = 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b;
  const [r, g, b] = SNOW_SKY.tint;
  out.lerp(snowGrey.setRGB(luma * r, luma * g, luma * b), SNOW_SKY.grey);
  out.multiplyScalar(SNOW_SKY.sky);
  return out.setRGB(out.r, out.g, out.b, THREE.SRGBColorSpace);
}
const snowGrey = new THREE.Color();

/** Pilvipeite 0–0,95 taivaan tummuuden mukaan. */
const cloudCover = (look: Look, darkness: number) => Math.min(0.95, look.clouds + darkness * 1.1);

/** Suunta taivaalle Three.js-maailmassa (y ylös, z = -pohjoinen). */
export function skyDirection(p: CelestialPosition, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(p.elevation);
  return out.set(c * Math.cos(p.azimuth), Math.sin(p.elevation), -c * Math.sin(p.azimuth));
}

const COLOR_KEYS = [
  'zenith',
  'mid',
  'horizon',
  'glowIn',
  'glowOut',
  'cloudLit',
  'cloudShade',
  'glitter',
] as const;
const NUMBER_KEYS = [
  'glowAmount',
  'glowSize',
  'clouds',
  'sat',
  'mist',
  'stars',
  'ambient',
  'direct',
  'glitterAmount',
] as const;

/** Ilmeiden numeroarvot liukuvat; värit sekoitetaan lineaarisessa tilassa. */
function blend(a: Look, b: Look, t: number): Look {
  const out = { ...a };
  for (const k of COLOR_KEYS)
    out[k] = new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t).getHex();
  for (const k of NUMBER_KEYS) out[k] = lerp(a[k], b[k], t);
  const mixRgb = (x: Rgb, y: Rgb) => x.map((v, i) => lerp(v, y[i]!, t)) as Rgb;
  out.mul = mixRgb(a.mul, b.mul);
  out.add = mixRgb(a.add, b.add);
  out.fog = [lerp(a.fog[0], b.fog[0], t), lerp(a.fog[1], b.fog[1], t)];
  return out;
}

/** Kauden sävy koko vuorokaudelle: värikerroin ja kylläisyyden kerroin. */
/** Talviyön sävytys (#892): hanki on kuutamon harmaansininen eikä hehku sinisenä. */
const WINTER_NIGHT: Pick<Look, 'mul' | 'add'> = { mul: [0.44, 0.52, 0.7], add: [0, 0.01, 0.03] };

function tinted(mul: Rgb, sat: number) {
  return (l: Look, extra: Partial<Look> = {}): Look => ({
    ...l,
    mul: l.mul.map((v, i) => v * mul[i]!) as Rgb,
    sat: l.sat * sat,
    ...extra,
  });
}

/**
 * Ilmeet pelikellon mukaan (tunti, ilme) vuodenajoittain (#427). Hetket on
 * sovitettu kisapäivän aurinkoon (ks. sunAt ja SEASONS), ja kausien erot on
 * hieman korostettu: kesällä lämmin ja kylläinen valo ja yötön yö, keväällä
 * raikas ja kirkas, syksyllä matala kultainen päivä, usvaiset aamut ja
 * pitkä pimeä yö.
 */
function seasonLooks(season: Season): [number, Look][] {
  if (season === 'spring') {
    // 5.5.: aurinko 5.10–21.34 ja yöllä 13° horisontin alla.
    const t = tinted([0.95, 1, 1.07], 1);
    const night = t(blend(NIGHT, WHITE_NIGHT, 0.25));
    const day = t(DAY, { clouds: 0.12, horizon: 0xd2ecf8 });
    return [
      [0, night],
      [2.7, night],
      [4.15, t(DAWN, { mist: 0.1 })],
      [6.4, t(SUNRISE, { mist: 0 })],
      [8.9, day],
      [17, day],
      [19.55, t(GOLDEN)],
      [21.45, t(SUNSET)],
      [22.45, t(DUSK)],
      [23.6, night],
      [24, night],
    ];
  }
  if (season === 'autumn') {
    // 1.10.: aurinko 7.27–18.59 ja korkeimmillaan 26°.
    const t = tinted([1.08, 0.98, 0.85], 0.85);
    const dark = t(DARK_NIGHT);
    const day = t(blend(DAY, GOLDEN, 0.22), { clouds: 0.5, fog: [350, 2200] });
    return [
      [0, dark],
      [5, dark],
      [6.45, t(DAWN, { mist: 1 })],
      [8.7, t(SUNRISE, { mist: 0.7 })],
      [11, day],
      [14.5, day],
      [17, t(GOLDEN, { mist: 0.15 })],
      [18.9, t(SUNSET, { mist: 0.3 })],
      [19.9, t(DUSK, { mist: 0.6 })],
      [21, dark],
      [24, dark],
    ];
  }
  if (season === 'winter') {
    // 15.2.: aurinko 9.15–18.05 (kesäaikaa kuten muillakin kausilla) ja
    // korkeimmillaan 16°. Valo on koko päivän matalaa ja kylmää, ja lumi
    // heijastaa sen: päivä on kirkas, mutta sävy on sinertävä.
    const t = tinted([0.94, 1, 1.1], 0.8);
    // Yön sävytys on tehty tummalle vedelle, ja valkoinen hanki ottaa siitä koko
    // sinisen: talviyö saa oman, harmaamman kuutamon sävyn (#892).
    const dark = t(DARK_NIGHT, WINTER_NIGHT);
    const day = t(blend(DAY, GOLDEN, 0.12), { clouds: 0.25, horizon: 0xdcebf4, fog: [500, 2600] });
    return [
      [0, dark],
      [7.7, dark],
      [8.5, t(DAWN, { mist: 0.2 })],
      [9.3, t(SUNRISE, { mist: 0.1 })],
      [10.7, day],
      [16.5, day],
      [17.2, t(GOLDEN)],
      [18, t(SUNSET)],
      [18.8, t(DUSK)],
      [19.5, dark],
      [24, dark],
    ];
  }
  // 1.7.: aurinko 3.56–23.00, yötön yö.
  const t = tinted([1.05, 1.02, 0.93], 1.15);
  const night = t(WHITE_NIGHT);
  const day = t(DAY, { clouds: 0.5 });
  return [
    [0, night],
    [1.7, night],
    [2.9, t(DAWN, { stars: 0, mist: 1 })],
    [5.2, t(SUNRISE, { mist: 0.55 })],
    [7.7, day],
    [18.5, day],
    [21, t(GOLDEN)],
    [22.9, t(SUNSET)],
    [23.7, night],
    [24, night],
  ];
}

export const SEASON_LOOKS: Record<Season, [number, Look][]> = {
  spring: seasonLooks('spring'),
  summer: seasonLooks('summer'),
  autumn: seasonLooks('autumn'),
  winter: seasonLooks('winter'),
};

/** Ilme pelikellon aikaan `hours` (0–24) vuodenaikana `season`. */
export function lookAt(hours: number, season: Season = 'summer'): Look {
  const looks = SEASON_LOOKS[season];
  const h = ((hours % 24) + 24) % 24;
  for (let i = 1; i < looks.length; i++) {
    const [h1, b] = looks[i]!;
    const [h0, a] = looks[i - 1]!;
    if (h <= h1) return h1 === h0 ? b : blend(a, b, (h - h0) / (h1 - h0));
  }
  return looks[looks.length - 1]![1];
}

/**
 * Revontulet (#427): keväällä ja syksyllä osa kisoista saa revontulet, jotka
 * näkyvät pimeällä pohjoistaivaalla. Arvonta tulee kisan siemenestä, joten
 * moninpelissä kaikki näkevät samat. Kesän valoisa yö peittää ne.
 */
export const AURORA: Partial<Record<Season, number>> = { spring: 0.3, autumn: 0.45 };

/** Kisan revontulten voimakkuus 0–1 (0 = ei revontulia). */
export function auroraFor(seed: number, season: Season): number {
  const rng = new Rng(seed ^ 0x2a0ba5);
  return rng.next() < (AURORA[season] ?? 0) ? rng.range(0.5, 1) : 0;
}

/**
 * Kisan kuun vaihe 0–1 (0 = uusikuu, 0,5 = täysikuu) kisan siemenestä, joten
 * moninpelissä kaikilla on sama kuu.
 */
export function moonPhaseFor(seed: number): number {
  return new Rng(seed ^ 0x6d00e5).next();
}

/** Kisan taivaan arvotut osat (ks. auroraFor ja moonPhaseFor). */
export interface RaceSky {
  aurora?: number;
  moonPhase?: number;
}

/** Taivaannapa Three.js-maailmassa: pohjoisessa (-z) leveysasteen korkeudella. */
const CELESTIAL_POLE = new THREE.Vector3(0, Math.sin(LATITUDE), -Math.cos(LATITUDE));
/** Tähtivuorokausi on 23 h 56 min. */
const SIDEREAL_DAY = 23.9345;

/**
 * Tähtitaivaan kierto pelikellon aikaan: tähdet kiertävät taivaannavan
 * ympäri samaan suuntaan kuin aurinko. Kauden päivä kääntää lähtökohtaa,
 * joten eri vuodenaikoina yöllä näkyy eri tähtitaivas.
 */
export function starTurn(hours: number, season: Season): number {
  const day = SEASONS[season].dayOfYear / 365.2422;
  return 2 * Math.PI * (hours / SIDEREAL_DAY + day);
}

const DOME_RADIUS = 2800;
/** Auringon ja kuun kiekon säde (rad); liioiteltu, jotta ne erottuvat pienestä kuvasta. */
const SUN_RADIUS = 0.024;
const MOON_RADIUS = 0.02;

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Taivas: pehmeä liukuväri, auringon tai kuun hehku, tuikkivat tähdet,
 * aurinko, kuu ja tuulen mukana ajelehtivat pilvet. Taivas piirretään
 * paletin ohi (alfa 0 = taivas, ks. RetroRenderer), jotta liukuvärit ja
 * pilvet eivät hajoa pisteiksi.
 */
const DOME_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGlowIn;
  uniform vec3 uGlowOut;
  uniform vec3 uGlowDir;
  uniform float uGlowAmount;
  uniform float uGlowSize;
  uniform vec3 uSunDir;
  uniform float uSun;
  uniform vec3 uMoonDir;
  uniform float uMoon;
  uniform float uMoonLit;
  uniform float uStars;
  uniform mat3 uStarFrame;
  uniform float uTime;
  uniform vec2 uCloudOffset;
  uniform float uClouds;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform float uFlash;
  uniform float uAurora;
  uniform float uFront;
  uniform vec2 uFrontDir;
  uniform float uFrontDist;
  uniform vec3 uFrontZenith;
  uniform vec3 uFrontMid;
  uniform vec3 uFrontHorizon;
  uniform vec3 uFrontLit;
  uniform vec3 uFrontShade;
  uniform float uFrontClouds;
  varying vec3 vDir;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
    c = mix(c, uZenith, smoothstep(0.18, 0.75, h));

    // Hehku leviää taivaanrantaa pitkin enemmän kuin ylöspäin.
    float toGlow = dot(d, uGlowDir);
    float spread = exp((toGlow - 1.0) / max(uGlowSize, 1e-3));
    float low = 1.0 - smoothstep(0.0, 0.45, h) * 0.75;
    float g = uGlowAmount * spread * low;
    c = mix(c, uGlowOut, clamp(g, 0.0, 1.0));
    c = mix(c, uGlowIn, clamp(g * g * 0.9, 0.0, 1.0));

    // Tähdet: satunnaisia pisteitä suuntaruudukossa, tuikkivat hiljalleen.
    if (uStars > 0.0 && d.y > 0.03) {
      // Tähdet ovat kiinni taivaankannessa, joka kiertyy yön mittaan.
      vec3 sp = (uStarFrame * d) * 160.0;
      vec3 cell = floor(sp);
      float r = hash13(cell);
      if (r > 0.93) {
        vec3 starPos = cell + vec3(hash13(cell + 1.3), hash13(cell + 2.7), hash13(cell + 4.1));
        float dist = length(sp - starPos);
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + r * 3.0) + r * 40.0);
        float bright = (r - 0.93) / 0.07;
        float star = (1.0 - smoothstep(0.12, 0.32, dist)) * twinkle * (0.35 + 0.65 * bright);
        c += vec3(0.9, 0.93, 1.0) * star * uStars * smoothstep(0.03, 0.2, d.y);
      }
    }

    // Kuu: kiekko, jossa on tummempia "meriä", ja pehmeä kehä.
    if (uMoon > 0.0) {
      float a = acos(clamp(dot(d, uMoonDir), -1.0, 1.0));
      vec3 side = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec3 up = cross(side, uMoonDir);
      vec2 q = vec2(dot(d, side), dot(d, up)) / ${MOON_RADIUS.toFixed(4)};
      float disc = 1.0 - smoothstep(${(MOON_RADIUS * 0.85).toFixed(4)}, ${MOON_RADIUS.toFixed(4)}, a);
      float maria = smoothstep(0.45, 0.7, noise(q * 2.2 + 3.0)) * 0.22;
      // Vaihe: kuun pallon pinnan kohta, jota aurinko valaisee. Varjopuoli
      // näkyy vain himmeänä maavalona.
      vec3 normal = normalize(side * q.x + up * q.y - uMoonDir * sqrt(max(0.0, 1.0 - dot(q, q))));
      float lit = smoothstep(-0.08, 0.08, dot(normal, uSunDir));
      vec3 moon = vec3(0.96, 0.94, 0.86) * (1.0 - maria);
      c = mix(c, mix(c + moon * 0.06, moon, lit), disc * uMoon);
      c += vec3(0.45, 0.55, 0.75) * exp(-a / 0.035) * 0.35 * uMoon * uMoonLit * (1.0 - disc);
    }

    // Aurinko: kirkas kiekko, matalalla kellertävä.
    if (uSun > 0.0) {
      float a = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
      float disc = 1.0 - smoothstep(${(SUN_RADIUS * 0.8).toFixed(4)}, ${SUN_RADIUS.toFixed(4)}, a);
      vec3 sunColor = mix(vec3(1.0, 0.72, 0.32), vec3(1.0, 0.98, 0.9), smoothstep(0.0, 0.25, uSunDir.y));
      c = mix(c, sunColor, disc * uSun);
    }

    // Ukkosrintama (#414): sama pilvikerros, mutta rintaman alla on jo
    // seuraavan sään taivas. Reuna on suora viiva pilvikerroksella, joten
    // perspektiivissä se kaartuu tuulen yläpuolelta taivaanrantaan
    // molemmissa päissä. Reuna kumpuilee pilvikohinan mukaan, ja sen
    // etuosa on paksuin ja tummin pilvivalli.
    float front = 0.0;
    float rim = 0.0;
    if (uFront > 0.0) {
      vec2 p = d.xz / (max(d.y, 0.0) + 0.08) * 0.9;
      vec2 q = p + uCloudOffset;
      float bump = (fbm(q * 0.7 + 4.0) - 0.5) * 1.8 + (fbm(q * 2.4 + 9.0) - 0.5) * 0.8;
      float inside = dot(p, uFrontDir) + bump - uFrontDist;
      front = smoothstep(-0.08, 0.08, inside);
      rim = front * (1.0 - smoothstep(0.0, 1.6, inside));
      float fringe = front * (1.0 - smoothstep(0.0, 0.3, inside)) * smoothstep(0.02, 0.1, d.y);
      vec3 fc = mix(uFrontHorizon, uFrontMid, smoothstep(0.0, 0.22, h));
      fc = mix(fc, uFrontZenith, smoothstep(0.18, 0.75, h));
      fc = mix(fc * (1.0 - 0.3 * rim), uFrontLit, fringe * 0.45);
      c = mix(c, fc, front);
    }
    vec3 horizon = mix(uHorizon, uFrontHorizon, front);

    // Pilvet: tasaiselle pilvikerrokselle projisoitu kohina, joka ajelehtii tuulen mukana.
    float clouds = mix(uClouds, uFrontClouds, front) + rim * 0.25;
    if (clouds > 0.0 && d.y > 0.0) {
      vec2 uv = d.xz / (d.y + 0.08) * 0.9 + uCloudOffset;
      float n = fbm(uv);
      float edge = 1.0 - min(clouds, 0.97);
      float cover = smoothstep(edge * 0.75, edge * 0.75 + 0.22, n);
      cover *= smoothstep(0.0, 0.12, d.y);
      float toSun = max(dot(d, uGlowDir), 0.0);
      float thick = smoothstep(edge * 0.75, edge * 0.75 + 0.5, n);
      float lit = clamp(0.35 + 0.65 * pow(toSun, 6.0) + 0.3 * (1.0 - thick), 0.0, 1.0);
      vec3 cloud = mix(mix(uCloudShade, uFrontShade, front), mix(uCloudLit, uFrontLit, front), lit);
      cloud *= 1.0 - 0.35 * rim * thick;
      // Kaukana taivaanrannassa pilvet häipyvät usvaan.
      cloud = mix(horizon, cloud, smoothstep(0.0, 0.18, d.y));
      c = mix(c, cloud, cover * 0.95);
    }

    // Revontulet: pohjoistaivaalla hitaasti liikkuvia vihreitä verhoja,
    // joiden yläreuna sinertää violetiksi; pystysäteet väreilevät.
    if (uAurora > 0.0 && d.y > 0.01) {
      float north = smoothstep(-0.1, 0.6, -d.z);
      float az = atan(d.x, -d.z);
      float base = 0.04 + 0.07 * noise(vec2(az * 2.5 + uTime * 0.02, 3.0));
      float top = base + 0.12 + 0.28 * noise(vec2(az * 4.0 - uTime * 0.03, 7.0));
      float band = smoothstep(base, base + 0.012, h) * (1.0 - smoothstep(base + 0.02, top, h));
      float rays = 0.25 + 0.75 * noise(vec2(az * 140.0 + uTime * 0.6, 2.0)) * noise(vec2(az * 23.0, 9.0));
      float cover = smoothstep(0.3, 0.7, noise(vec2(az * 3.0 + uTime * 0.04, uTime * 0.02)));
      vec3 col = mix(vec3(0.25, 1.0, 0.55), vec3(0.6, 0.35, 0.8), smoothstep(base + 0.04, top, h));
      c += col * band * rays * cover * north * uAurora;
    }
    c += vec3(0.55, 0.6, 0.75) * uFlash;
    gl_FragColor = vec4(c, 0.0);
  }
`;

/**
 * Pilvikerroksen mittakaava: montako metriä yksi taivaankuvun
 * pilvikerroksen yksikkö on (ks. DOME_FRAG). Rintaman reuna on
 * taivaalla samassa kohdassa kuin sen etäisyys metreinä.
 */
export const FRONT_PLANE = 150;

/** Valaistus, jonka peli (WeatherController) ottaa käyttöön joka ruudulla. */
export interface SkyLighting {
  /** Ympäristövalon ja suoran valon kertoimet. */
  ambient: number;
  direct: number;
  /** Suora valo tulee tästä suunnasta (aurinko tai kuu, varjostusta varten korkealla). */
  lightDir: THREE.Vector3;
  /** Taivaanrannan väri: POV:n sumu ja tausta. */
  horizon: THREE.Color;
  fog: [number, number];
}

/**
 * Vuorokaudenajan näkyvä puoli: taivas, aurinko, kuu, tähdet, pilvet,
 * kimallus vedessä ja jälkikäsittelyn sävytys. Taivas näkyy vain POV:ssa;
 * usva ja sävytys myös ylhäältä.
 */
export class SkyView {
  /** Taivas seuraa kameraa (vain POV). */
  readonly dome = new THREE.Group();
  /** Usvan määrä 0–1 (ks. MistView). */
  mist = 0;
  readonly grade = neutralGrade();
  readonly lighting: SkyLighting = {
    ambient: 1,
    direct: 1,
    lightDir: new THREE.Vector3(-50, 100, -30).normalize(),
    horizon: new THREE.Color(DAY.horizon),
    fog: [500, 2600],
  };
  /** Kimallus vesishaderille: suunta, väri ja voimakkuus. */
  readonly glitter = {
    dir: new THREE.Vector3(0, 1, 0),
    color: new THREE.Color(0xfff3b0),
    amount: 0,
  };
  private readonly domeMaterial: THREE.ShaderMaterial;
  private clock = 0;
  private readonly cloudOffset = new THREE.Vector2();

  /** Kisan revontulten voimakkuus 0–1 (ks. auroraFor). */
  readonly aurora: number;
  /** Kuun vaihe 0–1 (0,5 = täysikuu, ks. moonPhaseFor). */
  readonly moonPhase: number;
  private readonly starFrame = new THREE.Matrix3();
  private readonly turn = new THREE.Matrix4();

  /**
   * Vuodenaika (#427): auringon rata ja vuorokauden ilmeet. `sky` on kisan
   * siemenestä arvotut revontulet ja kuun vaihe; puuttuva on täysikuu ilman
   * revontulia.
   */
  constructor(
    readonly season: Season = 'summer',
    sky: RaceSky = {},
  ) {
    this.aurora = sky.aurora ?? 0;
    this.moonPhase = sky.moonPhase ?? 0.5;
    const color = () => ({ value: new THREE.Color() });
    this.domeMaterial = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      uniforms: {
        uZenith: color(),
        uMid: color(),
        uHorizon: color(),
        uGlowIn: color(),
        uGlowOut: color(),
        uGlowDir: { value: new THREE.Vector3(0, 1, 0) },
        uGlowAmount: { value: 0 },
        uGlowSize: { value: 0.1 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSun: { value: 0 },
        uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
        uMoon: { value: 0 },
        uMoonLit: { value: 1 },
        uStars: { value: 0 },
        uStarFrame: { value: this.starFrame },
        uTime: { value: 0 },
        uCloudOffset: { value: this.cloudOffset },
        uClouds: { value: 0 },
        uCloudLit: color(),
        uCloudShade: color(),
        uFlash: { value: 0 },
        uAurora: { value: 0 },
        uFront: { value: 0 },
        uFrontDir: { value: new THREE.Vector2(1, 0) },
        uFrontDist: { value: 0 },
        uFrontZenith: color(),
        uFrontMid: color(),
        uFrontHorizon: color(),
        uFrontLit: color(),
        uFrontShade: color(),
        uFrontClouds: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      // Alfa 0 merkitsee taivaan: kirjoitetaan sellaisenaan ilman sekoitusta.
      blending: THREE.NoBlending,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 32, 16), this.domeMaterial);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.dome.add(dome);
    this.dome.name = 'sky';
    this.dome.visible = false;
  }

  /**
   * Lumisateen sakeus 0–1 (#140): pyry lyhentää näkyvyyttä kaukosumulla,
   * lumimyrskyssä vastaranta katoaa.
   */
  snow = 0;
  private readonly snowSky = new THREE.Color();

  /**
   * Päivittää ilmeen pelikellon (tuntia 0–24), pilvisyyden (taivaan tummuus 0–1)
   * ja salaman välähdyksen (0–1, jo kerrottu iskun etäisyydellä) mukaan; `dt`
   * liikuttaa pilviä ja tähtien tuiketta. `front` = lähestyvä ukkosrintama:
   * sen alla taivas on jo seuraavan sään (#414).
   */
  update(
    hours: number,
    darkness: number,
    flash: number,
    wind: Vec2,
    dt = 0,
    front: StormFront | null = null,
  ): void {
    const look = lookAt(hours, this.season);
    // Lumisateessa taivas on pilvessä: sakea pyry peittää sen kokonaan.
    if (this.snow > 0)
      darkness = Math.max(darkness, SNOW_SKY.cover[0] + SNOW_SKY.cover[1] * this.snow);
    // Pilvisellä säällä taivas harmaantuu ja pilvet peittävät auringon, kuun ja tähdet.
    const cloud = smoothstep(0.15, 0.6, darkness);
    const sunPos = sunAt(hours, this.season);
    const moonPos = moonAt(hours, this.season, this.moonPhase);
    // Kapea sirppi valaisee ja kimaltaa vähemmän kuin täysikuu.
    const moonLit = moonIllumination(this.moonPhase);
    const sunDir = skyDirection(sunPos);
    const moonUp = moonPos.elevation > -MOON_RADIUS;
    const moonDir = skyDirection(moonPos);
    // Hehku ja kimallus: aurinko, kun se on lähellä horisonttia tai ylempänä, muuten kuu.
    const byMoon = moonUp && sunPos.elevation < -0.1;
    const bodyDir = byMoon ? moonDir : sunDir;

    this.clock += dt;
    // Pilvet ajelehtivat tuulen mukana (kuvakulmassa hitaasti) ja aina vähän.
    this.cloudOffset.x += dt * (0.004 + wind.x * 0.004);
    this.cloudOffset.y -= dt * (0.002 + wind.y * 0.004);

    const u = this.domeMaterial.uniforms;
    const cloudDim = cloudy(look, darkness);
    // Pyryssä taivas vaalenee lumen väriin, jolloin taivaanranta katoaa sumuun.
    const pale = SNOW_SKY.pale * this.snow;
    const snowSky = pale > 0 ? snowSkyColor(look.horizon, this.snowSky) : null;
    const dim = (hex: number) => (snowSky ? cloudDim(hex).lerp(snowSky, pale) : cloudDim(hex));
    (u.uZenith!.value as THREE.Color).copy(dim(look.zenith));
    (u.uMid!.value as THREE.Color).copy(dim(look.mid));
    (u.uHorizon!.value as THREE.Color).copy(dim(look.horizon));
    (u.uGlowIn!.value as THREE.Color).set(look.glowIn);
    (u.uGlowOut!.value as THREE.Color).set(look.glowOut);
    (u.uGlowDir!.value as THREE.Vector3).copy(bodyDir);
    u.uGlowAmount!.value = look.glowAmount * (1 - cloud) * (byMoon ? moonLit : 1);
    u.uGlowSize!.value = look.glowSize;
    (u.uSunDir!.value as THREE.Vector3).copy(sunDir);
    u.uSun!.value = sunPos.elevation > -SUN_RADIUS ? 1 - cloud : 0;
    (u.uMoonDir!.value as THREE.Vector3).copy(moonDir);
    // Kuu kalpenee valoisalla taivaalla.
    u.uMoon!.value = moonUp
      ? (1 - cloud) * (1 - 0.7 * smoothstep(-0.1, 0.05, sunPos.elevation))
      : 0;
    u.uMoonLit!.value = moonLit;
    u.uStars!.value = look.stars * (1 - cloud);
    this.starFrame.setFromMatrix4(
      this.turn.makeRotationAxis(CELESTIAL_POLE, starTurn(hours, this.season)),
    );
    // Revontulet näkyvät vain siellä, missä tähdetkin.
    u.uAurora!.value = this.aurora * Math.min(1, look.stars) * (1 - cloud);
    u.uTime!.value = this.clock;
    u.uClouds!.value = cloudCover(look, darkness);
    (u.uCloudLit!.value as THREE.Color).copy(dim(look.cloudLit));
    (u.uCloudShade!.value as THREE.Color).copy(dim(look.cloudShade));
    u.uFlash!.value = flash * 0.8;

    u.uFront!.value = front ? 1 : 0;
    if (front) {
      (u.uFrontDir!.value as THREE.Vector2).set(front.dir.x, -front.dir.y);
      u.uFrontDist!.value = front.distance / FRONT_PLANE;
      const fDim = cloudy(look, front.darkness);
      (u.uFrontZenith!.value as THREE.Color).copy(fDim(look.zenith));
      (u.uFrontMid!.value as THREE.Color).copy(fDim(look.mid));
      (u.uFrontHorizon!.value as THREE.Color).copy(fDim(look.horizon));
      (u.uFrontLit!.value as THREE.Color).copy(fDim(look.cloudLit));
      (u.uFrontShade!.value as THREE.Color).copy(fDim(look.cloudShade));
      u.uFrontClouds!.value = cloudCover(look, front.darkness);
    }

    // Tuuli hajottaa usvan.
    this.mist = look.mist * (1 - smoothstep(3, 8, Math.hypot(wind.x, wind.y)));

    const l = this.lighting;
    // Pilvisellä säällä valo on hajavaloa: varjot heikkenevät, mutta vaakapinnat
    // (vesi, maa) pysyvät yhtä kirkkaina, jotteivät niiden palettivärit vaihdu.
    // Synkkyys tulee sävytyksestä alempana.
    l.ambient = look.ambient + 0.4 * look.direct * cloud;
    l.direct = look.direct * (1 - 0.5 * cloud);
    // Varjostus pidetään korkealla: matala valo tummentaisi tasaisen veden ja maan.
    const shade = byMoon ? moonPos : sunPos;
    l.lightDir.copy(skyDirection({ ...shade, elevation: Math.max(shade.elevation, 0.98) }));
    l.horizon.copy(u.uHorizon!.value as THREE.Color);
    const fogScale = 1 - 0.3 * cloud;
    // Lumipyry on sumua: mitä sakeampi sade, sitä lähemmäs näkyvyys loppuu.
    const snowNear = 1 - 0.95 * this.snow;
    const snowFar = 1 - 0.88 * this.snow;
    l.fog = [look.fog[0] * fogScale * snowNear, look.fog[1] * fogScale * snowFar];

    this.glitter.dir.copy(bodyDir);
    this.glitter.color.set(look.glitter);
    // Silta näkyy vain matalasta auringosta tai kuusta: korkealta paistaessa
    // peilikuva olisi aivan kalastajan edessä ja näyttäisi tikkailta.
    this.glitter.amount =
      bodyDir.y > -0.02
        ? look.glitterAmount *
          (1 - cloud) *
          (1 - smoothstep(0.4, 0.6, bodyDir.y)) *
          (byMoon ? moonLit : 1)
        : 0;

    // Koko kuvan valo yhdessä paikassa: vuorokaudenaika, pilvisyys (himmentää
    // ja harmaannuttaa) ja salaman välähdys (kirkastaa hetkeksi).
    const g = this.grade;
    // Lumipilvi on vaalea: pyry ei synkennä kuvaa kuten ukkospilvi.
    const gloom = 1 - 0.4 * darkness * (1 - SNOW_SKY.bright * this.snow);
    const mix = (base: Rgb, scale: number, to: Rgb, out: THREE.Vector3) =>
      out.set(
        lerp(base[0] * scale, to[0], flash),
        lerp(base[1] * scale, to[1], flash),
        lerp(base[2] * scale, to[2], flash),
      );
    mix(look.mul, gloom, FLASH_MUL, g.mul);
    mix(look.add, 1, FLASH_ADD, g.add);
    g.sat = lerp(look.sat * (1 - 0.4 * darkness), FLASH_SAT, flash);
    // Usva saa taivaanrannan sävyn vaalennettuna; sRGB-arvot sellaisinaan jälkikäsittelyyn.
    mistTone(look.horizon, g.mist).multiplyScalar(1 - 0.3 * cloud);
  }

  /** Taivas kameran ympärille. */
  follow(camera: THREE.Vector3): void {
    this.dome.position.copy(camera);
  }
}

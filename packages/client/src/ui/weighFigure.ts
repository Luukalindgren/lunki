import type { Appearance, Craft } from '@lunki/shared';

/**
 * Punnituskortin kalastaja ja kulkupeli muotoina (#857): sama luettelo
 * piirretään Retrossa pikseleinä (`rasterizeFigure`) ja muissa ilmeissä
 * kankaalle (`weighScene.ts`), joten jalat, rengastaso, hattu leukanaruineen ja
 * vene ovat kaikissa ilmeissä samat. Värit tulevat pelaajan valinnoista: paita
 * ja hattu (`shirt`), rengas tai veneen kylki (`tube`), räpylät (`fins`) ja
 * siima (`line`), kuten pelin mallissa (`game/tubeMesh.ts`, `game/boatView.ts`).
 *
 * Mitat ovat kuvan yksikköinä (128 × 96).
 */

export type Pt = readonly [number, number];

/** Kuvan kulkupeli: talvella (#140) potkukelkka kaikilla. */
export type FigureCraft = Craft | 'sled';

interface Base {
  c: number;
  /** Maalattuna liukuväri vasemmalta oikealle (vaalea → tumma), `light` vaalean pään kerroin. */
  shade?: number;
  /** Vain tasaväreillä (Retro, Terävä): maalattu kuva saa varjon liukuväristä. */
  flat?: boolean;
  /** Vain maalatussa kuvassa. */
  painted?: boolean;
  /** Veden alla: piirretään veden päälle läpikuultavana tai vedellä sävytettynä. */
  under?: boolean;
  /** Muoto rajataan tämän monikulmion sisään. */
  clip?: readonly Pt[];
}

export type FigureShape =
  | (Base & { t: 'ellipse'; x: number; y: number; rx: number; ry: number; top?: boolean })
  | (Base & { t: 'rect'; x: number; y: number; w: number; h: number; r: number })
  | (Base & { t: 'poly'; pts: readonly Pt[] })
  | (Base & { t: 'line'; pts: readonly Pt[]; w: number });

/** Kohta luettelossa, johon kala tai edessä oleva vesi piirretään. */
export type FigureStep = FigureShape | { t: 'fish' } | { t: 'water' };

export const WATERLINE = 80;
export const SKIN = 0xe0a87c;
/** Kahluuhousut ja rengastaso kuten pelin mallissa. */
const LEG = 0x3b4630;
const APRON = 0x1c232b;
const CORD = 0x0b0f14;
/** Veneen puuosat (`game/boatView.ts`). */
const BOAT_WOOD = { lining: 0x8a6a42, wood: 0x5e432b, oar: 0xb98a4e } as const;

/** Värin tummennus tai vaalennus. */
export function shade(hex: number, k: number): number {
  const c = (v: number) => Math.min(255, Math.max(0, Math.round(v * k)));
  return (c((hex >> 16) & 0xff) << 16) | (c((hex >> 8) & 0xff) << 8) | c(hex & 0xff);
}

export interface FigureLayout {
  cx: number;
  shoulder: number;
  headY: number;
  hands: readonly [{ x: number; y: number }, { x: number; y: number }];
}

const mirror = (cx: number, pts: readonly Pt[]): Pt[] => pts.map(([x, y]) => [2 * cx - x, y]);

/** Toisen asteen käyrä murtoviivana. */
function curve(a: Pt, ctrl: Pt, b: Pt, n = 12): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([
      u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1],
    ]);
  }
  return pts;
}

/** Veneen reunan (parras) korkeus: perä vasemmalla, keula nousee oikealla. */
export function sheerAt(x: number): number {
  const k = (x - 14) / 102;
  return 65 - k * 5 + 2.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, k)));
}

function sheer(from: number, to: number, offset = 0, step = 4): Pt[] {
  const pts: Pt[] = [];
  for (let x = from; x < to; x += step) pts.push([x, sheerAt(x) + offset]);
  pts.push([to, sheerAt(to) + offset]);
  return pts;
}

/** Veneen kylki: peräpeili vasemmalla, keula kaartuu oikealla veteen. */
const HULL: readonly Pt[] = [
  ...sheer(14, 116),
  ...curve([116, sheerAt(116)], [113, 76], [104, 88]).slice(1),
  [16, 88],
  [14, sheerAt(14)],
];

/** Vesirajan alapuolinen osa kuvasta: veden alle jatkuvan muodon rajaus. */
const BELOW_WATER: readonly Pt[] = [
  [0, WATERLINE + 1],
  [128, WATERLINE + 1],
  [128, 96],
  [0, 96],
];

/** Kaula, pää, silmät, posket ja hymy: samat kesällä ja talvella. */
function face(s: FigureStep[], { cx, shoulder, headY: hy }: FigureLayout): void {
  s.push({ t: 'rect', x: cx - 2.5, y: shoulder - 4, w: 5, h: 5, r: 0, c: shade(SKIN, 0.85) });
  s.push({ t: 'ellipse', x: cx, y: hy, rx: 6.5, ry: 7.5, c: SKIN, shade: 1.08 });
  s.push({ t: 'ellipse', x: cx - 2.6, y: hy + 0.8, rx: 0.75, ry: 0.9, c: 0x0b0f14 });
  s.push({ t: 'ellipse', x: cx + 2.4, y: hy + 0.8, rx: 0.75, ry: 0.9, c: 0x0b0f14 });
  for (const side of [-1, 1])
    s.push({
      t: 'ellipse',
      x: cx + side * 4.2,
      y: hy + 3,
      rx: 1.5,
      ry: 1,
      c: 0xd9734f,
      painted: true,
    });
  const smile: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (0.2 + 0.6 * (i / 8)) * Math.PI;
    smile.push([cx + Math.cos(a) * 2.2, hy + 2.6 + Math.sin(a) * 2.2]);
  }
  s.push({ t: 'line', pts: smile, w: 0.6, c: 0x8c1c1c });
}

/** Vartalo (paita tai haalari) varjoineen olkapäiltä `bottom`iin. */
function torso(s: FigureStep[], { cx, shoulder }: FigureLayout, color: number, bottom: number) {
  s.push({
    t: 'rect',
    x: cx - 14,
    y: shoulder,
    w: 28,
    h: bottom - shoulder,
    r: 5,
    c: color,
    shade: 1.2,
  });
  s.push({
    t: 'rect',
    x: cx + 8,
    y: shoulder + 1.5,
    w: 6,
    h: bottom - shoulder - 1.5,
    r: 2.5,
    c: shade(color, 0.75),
    flat: true,
  });
}

/** Kädet olkapäiltä otteisiin kalan takana. */
function arms(s: FigureStep[], { cx, shoulder, hands }: FigureLayout, color: number): void {
  for (const [i, side] of [-1, 1].entries()) {
    s.push({
      t: 'line',
      pts: [
        [cx + side * 11.5, shoulder + 3.5],
        [hands[i]!.x, hands[i]!.y],
      ],
      w: 3.4,
      c: shade(color, 0.72),
    });
  }
}

/** Hangen taso talven kuvassa: jalakset ja saappaat ovat tällä. */
export const GROUND = 91;
/** Kelkan teräsjalakset, kaira (`game/sledFigure.ts`) ja avannon vesi. */
const SLED = { steel: 0x2a2f36, shaft: 0x6d7780, bit: 0x2e6a94, grip: 0xc8692c, hole: 0x0d2238 };

/** Hangen sävyt talven kuvassa: varjot tulevat kuvan valosta (`SkyLook.snow`). */
export interface SnowTones {
  /** Lumen varjo (kinosten viivat, sohjo avannon ympärillä). */
  drift: number;
  /** Lumi puiden latvoissa ja rannan penkalla. */
  cap: number;
}
const SNOW_TONES: SnowTones = { drift: 0xc3cbd2, cap: 0xeef2f3 };

/**
 * Talven kuva (#140): kalastaja istuu potkukelkan istuimella jäällä
 * pilkkihaalarissa ja karvalakissa. Värit siirtyvät kuten pelin hahmossa
 * (`game/sledFigure.ts`): renkaan väri on kelkan, räpylöiden saappaiden ja
 * rukkasten ja paidan haalarin ja lakin. Kaira on pystyssä hangessa, ja
 * pilkkivapa odottaa avannon vieressä.
 */
function sledShapes(layout: FigureLayout, look: Appearance, snow: SnowTones): FigureStep[] {
  const { cx, shoulder, headY: hy, hands } = layout;
  const sled = look.tube;
  const suit = look.shirt;
  const s: FigureStep[] = [];

  // Kaira pystyssä hangessa: varsi, kampi kahvoineen ja kierreterä.
  const ax = cx - 47;
  s.push({ t: 'ellipse', x: ax, y: GROUND - 1, rx: 5, ry: 1.3, c: snow.drift });
  s.push({
    t: 'line',
    pts: [
      [ax, GROUND - 2],
      [ax, 56],
      [ax + 5, 56],
      [ax + 5, 51],
    ],
    w: 1.1,
    c: SLED.shaft,
  });
  for (let i = 0; i < 4; i++) {
    const y = GROUND - 18 + i * 4;
    s.push({
      t: 'poly',
      pts: [
        [ax - 3, y],
        [ax + 3, y + 2],
        [ax + 3, y + 4],
        [ax - 3, y + 2],
      ],
      c: i % 2 ? shade(SLED.bit, 0.8) : SLED.bit,
    });
  }
  s.push({ t: 'rect', x: ax - 1.4, y: 57, w: 2.8, h: 5, r: 1.2, c: SLED.grip, shade: 1.2 });
  s.push({ t: 'rect', x: ax + 3.6, y: 46.5, w: 2.8, h: 5, r: 1.2, c: SLED.grip, shade: 1.2 });

  // Avanto sohjoineen, ja pilkkivapa hangessa sen vieressä siima avannossa.
  const hx = cx + 45;
  const hole: Pt = [hx, GROUND - 2];
  s.push({ t: 'ellipse', x: hole[0], y: hole[1], rx: 8.5, ry: 2.5, c: snow.drift });
  s.push({ t: 'ellipse', x: hole[0], y: hole[1], rx: 4.8, ry: 1.3, c: SLED.hole });
  const tip: Pt = [hx + 2, GROUND - 19];
  // Puolavapa (#899): korkkikahva hangessa, vihreä puola, keltainen aihio ja merkkihelmi.
  const grip: Pt = [hx + 7.9, GROUND - 4.6];
  s.push({ t: 'line', pts: [[hx + 9.5, GROUND - 0.5], grip], w: 1.5, c: 0xb99a68 });
  s.push({ t: 'line', pts: [grip, tip], w: 0.6, c: 0xf6d04d });
  s.push({ t: 'ellipse', x: hx + 7, y: GROUND - 6.4, rx: 2.4, ry: 2.4, c: 0x3b7337 });
  s.push({ t: 'ellipse', x: hx + 7, y: GROUND - 6.4, rx: 1.5, ry: 1.5, c: 0x6a9a3e });
  s.push({ t: 'ellipse', x: hx + 7, y: GROUND - 6.4, rx: 0.5, ry: 0.5, c: 0x1c232b });
  s.push({ t: 'ellipse', x: tip[0], y: tip[1], rx: 0.8, ry: 0.8, c: 0xf08a2c });
  s.push({
    t: 'line',
    pts: curve(tip, [hx + 0.5, GROUND - 10], [hole[0], hole[1] - 0.4]),
    w: 0.3,
    c: look.line,
  });

  // Kelkan aisat ja käsipuu kalastajan takana.
  for (const side of [-1, 1])
    s.push({
      t: 'rect',
      x: cx + side * 17.5 - 1.2,
      y: shoulder + 2,
      w: 2.4,
      h: 76 - shoulder,
      r: 1,
      c: shade(sled, 0.85),
      shade: 1.2,
    });
  s.push({ t: 'rect', x: cx - 20, y: shoulder + 0.5, w: 40, h: 2.8, r: 1.4, c: sled, shade: 1.3 });
  // Varjo hangella ja jalakset kalastajan alta katsojaa kohti.
  s.push({ t: 'ellipse', x: cx, y: GROUND + 0.5, rx: 31, ry: 3.4, c: snow.drift, painted: true });
  for (const side of [-1, 1])
    s.push({
      t: 'line',
      pts: [
        [cx + side * 15, 77],
        [cx + side * 25, GROUND + 3.5],
      ],
      w: 1.1,
      c: SLED.steel,
    });
  // Istuin ja sen kannattimet.
  for (const side of [-1, 1])
    s.push({ t: 'rect', x: cx + side * 15 - 1, y: 70, w: 2, h: 8, r: 0.5, c: shade(sled, 0.7) });
  s.push({ t: 'rect', x: cx - 17, y: 67.5, w: 34, h: 3.6, r: 1, c: sled, shade: 1.3 });
  s.push({ t: 'rect', x: cx - 17, y: 70.2, w: 34, h: 1, r: 0.4, c: shade(sled, 0.65), flat: true });

  // Pilkkihaalari: vartalo, reidet istuimella, sääret ja saappaat hangella.
  torso(s, layout, suit, 69);
  for (const x of [cx - 13, cx + 3]) {
    s.push({ t: 'rect', x, y: 64, w: 10, h: 11, r: 3, c: suit, shade: 1.25 });
    s.push({
      t: 'rect',
      x: x + 1.2,
      y: 73,
      w: 7.6,
      h: 12.5,
      r: 1.5,
      c: shade(suit, 0.82),
      shade: 1.2,
    });
    s.push({ t: 'rect', x: x + 0.2, y: 84, w: 9.8, h: 7.4, r: 2.4, c: look.fins, shade: 1.25 });
    s.push({ t: 'rect', x: x + 0.2, y: 90.4, w: 9.8, h: 1.1, r: 0.5, c: 0x0b0f14 });
  }

  face(s, layout);
  // Karvalakki haalarin värillä: kupu, vaaleampi turkisreunus ja korvaläpät.
  for (const side of [-1, 1])
    s.push({
      t: 'rect',
      x: cx + side * 7.2 - 1.8,
      y: hy - 3.5,
      w: 3.6,
      h: 9,
      r: 1.7,
      c: shade(suit, 0.8),
    });
  s.push({ t: 'ellipse', x: cx, y: hy - 3.8, rx: 7.6, ry: 6.4, top: true, c: suit, shade: 1.25 });
  s.push({
    t: 'rect',
    x: cx - 8,
    y: hy - 5.2,
    w: 16,
    h: 2.8,
    r: 1.3,
    c: shade(suit, 1.4),
    shade: 1.15,
  });

  arms(s, layout, suit);
  s.push({ t: 'fish' });
  // Rukkaset saappaiden värillä, peukalo kalan päällä.
  for (const [i, h] of hands.entries()) {
    s.push({ t: 'ellipse', x: h.x, y: h.y, rx: 3, ry: 2.7, c: look.fins, shade: 1.15 });
    s.push({
      t: 'ellipse',
      x: h.x + (i ? -1.8 : 1.8),
      y: h.y - 2.3,
      rx: 1.1,
      ry: 1.4,
      c: shade(look.fins, 0.85),
    });
  }
  return s;
}

/**
 * Kalastaja ja kulkupeli piirtojärjestyksessä. Renkaassa näkyvät vatsan päällä
 * oleva taso, sen alta polvet ja sääret, ja veden alla räpylät. Veneessä
 * kalastaja istuu tuhdolla laidan takana, ja airo lepää hangassa.
 */
export function figureShapes(
  layout: FigureLayout,
  look: Appearance,
  craft: FigureCraft = 'tube',
  snow: SnowTones = SNOW_TONES,
): FigureStep[] {
  if (craft === 'sled') return sledShapes(layout, look, snow);
  const { cx, headY: hy, hands } = layout;
  const tube = look.tube;
  const s: FigureStep[] = [];
  const tip: Pt = [cx + 50, 3];
  const boat = craft === 'boat';

  // Vapa nojaa olkaa vasten, ja siima kaartuu sen kärjestä veteen.
  s.push({ t: 'line', pts: [[cx + 18, 66], tip], w: 0.8, c: 0x3b2a1e });
  s.push({
    t: 'line',
    pts: curve(tip, [tip[0] + 3, 40], [tip[0] + 1, WATERLINE + 1]),
    w: 0.3,
    c: look.line,
  });

  if (boat) {
    // Vastapuolen laita ja sen sisäpuoli kalastajan takana.
    s.push({
      t: 'poly',
      pts: [...sheer(16, 112, -2.2), ...sheer(16, 112).reverse()],
      c: BOAT_WOOD.lining,
    });
    s.push({ t: 'line', pts: sheer(16, 112, -2.4), w: 0.9, c: BOAT_WOOD.wood });
  } else {
    // Renkaan takaosa vyötärön takana (rengas on U, auki katsojaan päin).
    s.push({ t: 'ellipse', x: cx, y: 73, rx: 34, ry: 6, c: tube, shade: 1.15 });
    s.push({
      t: 'rect',
      x: cx - 26,
      y: 67.6,
      w: 52,
      h: 1.2,
      r: 0.4,
      c: shade(tube, 1.3),
      flat: true,
    });
  }

  // Vartalo: paita, varjo oikealla.
  torso(s, layout, look.shirt, boat ? 69 : 66);

  if (!boat) {
    // Polvet tason alta ja sääret veteen.
    for (const x of [cx - 13, cx + 3]) {
      s.push({ t: 'rect', x, y: 65, w: 10, h: 9, r: 3, c: LEG, shade: 1.25 });
      s.push({
        t: 'rect',
        x: x + 1.5,
        y: 72,
        w: 7,
        h: 10,
        r: 1.5,
        c: shade(LEG, 0.85),
        shade: 1.2,
      });
    }
    // Rengastaso reisien päällä renkaan kärkien välissä.
    s.push({
      t: 'poly',
      pts: [
        [cx - 21, 63.5],
        [cx + 21, 63.5],
        [cx + 25, 69],
        [cx - 25, 69],
      ],
      c: APRON,
      shade: 1.6,
    });
    s.push({
      t: 'line',
      pts: [
        [cx - 25, 69],
        [cx + 25, 69],
      ],
      w: 0.8,
      c: 0x39424d,
    });
  }

  face(s, layout);

  // Kalastushattu paidan värillä: matala kupu ja alas viettävät lierit.
  s.push({
    t: 'ellipse',
    x: cx,
    y: hy - 4.4,
    rx: 6.2,
    ry: 4.6,
    top: true,
    c: look.shirt,
    shade: 1.25,
  });
  s.push({
    t: 'poly',
    pts: [
      [cx - 6.4, hy - 4.8],
      [cx + 6.4, hy - 4.8],
      [cx + 10, hy - 2],
      [cx + 9.2, hy - 1.3],
      [cx - 9.2, hy - 1.3],
      [cx - 10, hy - 2],
    ],
    c: shade(look.shirt, 0.82),
    shade: 1.3,
  });
  s.push({
    t: 'line',
    pts: [
      [cx - 6.2, hy - 4.8],
      [cx + 6.2, hy - 4.8],
    ],
    w: 0.7,
    c: shade(look.shirt, 0.6),
  });
  // Musta leukanaru lieriltä posken vierestä leuan alle, pään ulkopuolella.
  const cord: Pt[] = [
    [cx - 8, hy - 1.6],
    [cx - 7.3, hy + 2],
    [cx - 4.8, hy + 6.3],
    [cx, hy + 8],
  ];
  s.push({ t: 'line', pts: cord, w: 0.35, c: CORD });
  s.push({ t: 'line', pts: mirror(cx, cord), w: 0.35, c: CORD });

  // Kädet olkapäiltä otteisiin.
  arms(s, layout, look.shirt);
  s.push({ t: 'fish' });
  for (const h of hands)
    s.push({ t: 'ellipse', x: h.x, y: h.y, rx: 2.4, ry: 2.2, c: SKIN, shade: 1.15 });

  if (boat) {
    // Kylki pelaajan värillä: kolme limisaumaista lautaa, alin tummin.
    s.push({ t: 'poly', pts: HULL, c: tube, shade: 1.15 });
    s.push({
      t: 'poly',
      pts: [...sheer(14, 116, 5), [116, 92], [14, 92]],
      c: shade(tube, 0.86),
      clip: HULL,
    });
    s.push({
      t: 'poly',
      pts: [...sheer(14, 116, 10), [116, 92], [14, 92]],
      c: shade(tube, 0.72),
      clip: HULL,
    });
    for (const off of [5, 10])
      s.push({ t: 'line', pts: sheer(14, 116, off), w: 0.6, c: shade(tube, 0.5), clip: HULL });
    // Parras ulottuu laidan yli.
    s.push({ t: 'line', pts: sheer(12, 118, -0.2, 2), w: 1.8, c: BOAT_WOOD.wood });
    s.push({ t: 'line', pts: sheer(13, 117, -0.8, 2), w: 0.5, c: BOAT_WOOD.lining });
    // Airo lepää hangassa ja lapa on vedessä.
    s.push({ t: 'rect', x: cx - 30, y: sheerAt(cx - 29) - 2.6, w: 2, h: 2.4, r: 0.4, c: 0x3a3a3a });
    s.push({
      t: 'line',
      pts: [
        [cx - 24, 58],
        [cx - 49, WATERLINE + 1],
      ],
      w: 1.1,
      c: BOAT_WOOD.oar,
    });
  } else {
    // Renkaan sivut tulevat katsojaa kohti kalastajan molemmin puolin.
    for (const side of [-1, 1]) {
      const px = cx + side * 31;
      s.push({ t: 'rect', x: px - 10, y: 69, w: 20, h: 15, r: 7, c: tube, shade: 1.3 });
      s.push({ t: 'rect', x: px - 6, y: 70, w: 9, h: 1.4, r: 0.7, c: shade(tube, 1.45) });
    }
  }

  s.push({ t: 'water' });

  if (boat) {
    s.push({
      t: 'poly',
      pts: [
        [cx - 50, WATERLINE + 1],
        [cx - 47, WATERLINE + 1],
        [cx - 50, WATERLINE + 9],
        [cx - 54, WATERLINE + 8],
      ],
      c: BOAT_WOOD.oar,
      under: true,
    });
    // Kylki jatkuu veden alle omassa muodossaan: keula kaartuu, perä on suora (#876).
    s.push({ t: 'poly', pts: HULL, c: shade(tube, 0.6), under: true, clip: BELOW_WATER });
  } else {
    for (const side of [-1, 1]) {
      // Sääret ja räpylät veden alla.
      const x = side < 0 ? cx - 11.5 : cx + 4.5;
      s.push({
        t: 'rect',
        x,
        y: WATERLINE + 1,
        w: 7,
        h: 9,
        r: 1.5,
        c: shade(LEG, 0.85),
        under: true,
      });
      const fin: Pt[] = [
        [cx - 11.5, 89],
        [cx - 4.5, 89],
        [cx - 2.5, 95.5],
        [cx - 15, 95.5],
      ];
      s.push({ t: 'poly', pts: side < 0 ? fin : mirror(cx, fin), c: look.fins, under: true });
      s.push({
        t: 'rect',
        x: cx + side * 31 - 9,
        y: WATERLINE + 2.5,
        w: 18,
        h: 3,
        r: 1.5,
        c: shade(tube, 0.6),
        under: true,
      });
    }
  }
  return s;
}

/** Muodon rajat (x0, y0, x1, y1). */
export function shapeBounds(sh: FigureShape): [number, number, number, number] {
  switch (sh.t) {
    case 'ellipse':
      return [sh.x - sh.rx, sh.y - sh.ry, sh.x + sh.rx, sh.top ? sh.y : sh.y + sh.ry];
    case 'rect':
      return [sh.x, sh.y, sh.x + sh.w, sh.y + sh.h];
    default: {
      const pad = sh.t === 'line' ? Math.max(sh.w / 2, 0.5) : 0;
      const xs = sh.pts.map((p) => p[0]);
      const ys = sh.pts.map((p) => p[1]);
      return [
        Math.min(...xs) - pad,
        Math.min(...ys) - pad,
        Math.max(...xs) + pad,
        Math.max(...ys) + pad,
      ];
    }
  }
}

function inPoly(pts: readonly Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Onko piste muodon sisällä; pikseliviiva on vähintään yhden pikselin levyinen. */
export function shapeContains(sh: FigureShape, x: number, y: number): boolean {
  if (sh.clip && !inPoly(sh.clip, x, y)) return false;
  switch (sh.t) {
    case 'ellipse': {
      if (sh.top && y > sh.y) return false;
      const dx = (x - sh.x) / sh.rx;
      const dy = (y - sh.y) / sh.ry;
      return dx * dx + dy * dy <= 1;
    }
    case 'rect': {
      if (x < sh.x || x > sh.x + sh.w || y < sh.y || y > sh.y + sh.h) return false;
      const r = Math.min(sh.r, sh.w / 2, sh.h / 2);
      const qx = Math.max(sh.x + r - x, x - (sh.x + sh.w - r), 0);
      const qy = Math.max(sh.y + r - y, y - (sh.y + sh.h - r), 0);
      return qx * qx + qy * qy <= r * r;
    }
    case 'poly':
      return inPoly(sh.pts, x, y);
    case 'line': {
      const half = Math.max(sh.w / 2, 0.5);
      for (let i = 1; i < sh.pts.length; i++)
        if (segmentDistance([x, y], sh.pts[i - 1]!, sh.pts[i]!) <= half) return true;
      return false;
    }
  }
}

/**
 * Retron pikselikuva: muodot pikselin keskipisteen kohdalta, varjot omana
 * muotonaan (`flat`). Veden alla olevan osan väri tulee `underColor`ilta.
 */
export function rasterizeShape(
  sh: FigureShape,
  set: (x: number, y: number, c: number) => void,
  underColor: (c: number) => number,
): void {
  if (sh.painted) return;
  const [x0, y0, x1, y1] = shapeBounds(sh);
  const c = sh.under ? underColor(sh.c) : sh.c;
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++)
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++)
      if (shapeContains(sh, x + 0.5, y + 0.5)) set(x, y, c);
}

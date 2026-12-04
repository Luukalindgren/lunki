import type { Appearance, Craft } from '@lunki/shared';
import { activeLook, smoothLook } from '../engine/look';

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

/**
 * Pieni pikselikuva omasta renkaasta ylhäältä, katse ylöspäin: räpylät
 * edessä, U-muotoinen rengas, hartiat ja siima vavan kärjestä veteen. Canvas on 40×40;
 * CSS suurentaa sen terävänä.
 */
export function drawTubePreview(canvas: HTMLCanvasElement, a: Appearance): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const fill = (hex: number, x: number, y: number, w: number, h: number) => {
    g.fillStyle = css(hex);
    g.fillRect(x, y, w, h);
  };
  fill(0x1b5a84, 0, 0, 40, 40);

  // Siima löysänä mutkana vavan kärjestä ylös oikealle.
  g.fillStyle = css(a.line);
  for (let y = 0; y < 12; y++) g.fillRect(29 + Math.round(Math.sin(y * 0.7) * 2), y, 1, 1);

  // Lyhyet sääret ja räpylät renkaan avoimen etupään edessä.
  fill(0x3b4630, 15, 8, 3, 6);
  fill(0x3b4630, 22, 8, 3, 6);
  fill(a.fins, 14, 3, 5, 6);
  fill(a.fins, 21, 3, 5, 6);

  // U-muotoinen rengas: kaari takana ja sivuponttoonit, joiden kärjet
  // jatkuvat siimatason ohi eteen.
  g.fillStyle = css(a.tube);
  g.beginPath();
  g.arc(20, 24, 12, 0, Math.PI);
  g.arc(20, 24, 6, Math.PI, 0, true);
  g.fill();
  fill(a.tube, 8, 12, 6, 12);
  fill(a.tube, 26, 12, 6, 12);
  for (const x of [11, 29]) {
    g.beginPath();
    g.arc(x, 12, 3, 0, Math.PI * 2);
    g.fill();
  }

  // Himmeä siimataso reisien päällä ponttoonien välissä.
  fill(0x1c232b, 14, 13, 12, 6);
  for (let y = 14; y < 18; y += 2) for (let x = 15; x < 25; x += 2) fill(0x3a4652, x, y, 1, 1);

  fill(0x3b4630, 14, 19, 12, 3); // reidet

  // Hartiat ja paidan värinen kalastushattu tummalla nauhalla; vapa oikealta kädeltä eteen.
  fill(a.shirt, 13, 22, 14, 5);
  fill(a.shirt, 16, 18, 8, 7);
  fill(0x1c232b, 17, 19, 6, 5);
  fill(a.shirt, 18, 20, 4, 3);
  fill(0xf6d04d, 27, 12, 2, 12);
  fill(0xf6d04d, 28, 11, 1, 2);
}

/** Esikatselun kulkupeli: jäällisellä kaudella (#140) potkukelkka kaikilla. */
export type PreviewCraft = Craft | 'sled';

/** Esikatselu kulkupelin mukaan: rengas, vene tai talven potkukelkka. */
export function drawCraftPreview(
  canvas: HTMLCanvasElement,
  a: Appearance,
  craft: PreviewCraft,
): void {
  // Terävällä (#674) sama piirros nelinkertaisella tarkkuudella: kaaret ovat sileitä.
  const k = smoothLook(activeLook()) ? 4 : 1;
  canvas.width = canvas.height = 40 * k;
  canvas.getContext('2d')?.setTransform(k, 0, 0, k, 0, 0);
  if (craft === 'sled') drawSledPreview(canvas, a);
  else if (craft === 'boat') drawBoatPreview(canvas, a);
  else drawTubePreview(canvas, a);
}

/** Talven esikatselun hanki: pohja, kinoksen varjo ja avannon sohjo. */
const SNOW = { ground: 0xd3e0ea, drift: 0xb6c8d6, slush: 0xf4f7f8 } as const;

/**
 * Pieni pikselikuva talven kalastajasta ylhäältä (#140), katse ylöspäin:
 * potkukelkka hangella, kalastaja jalaksilla ja avanto edessä. Värit siirtyvät
 * kuten pelin hahmossa (`game/sledFigure.ts`): renkaan väri on kelkan,
 * räpylöiden saappaiden ja rukkasten ja paidan haalarin ja karvalakin.
 */
export function drawSledPreview(canvas: HTMLCanvasElement, a: Appearance): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const fill = (hex: number, x: number, y: number, w: number, h: number) => {
    g.fillStyle = css(hex);
    g.fillRect(x, y, w, h);
  };
  // Hanki on sinertävä, jotta valkoinen kelkka ja vaalea siima erottuvat siitä.
  fill(SNOW.ground, 0, 0, 40, 40);
  // Kinosten varjot hangella.
  for (const [x, y, w] of [
    [2, 6, 7],
    [30, 15, 8],
    [1, 27, 6],
    [31, 34, 7],
    [5, 37, 5],
  ] as const)
    fill(SNOW.drift, x, y, w, 1);

  // Avanto sohjoineen kelkan edessä ja siima vavan kärjestä siihen.
  g.fillStyle = css(SNOW.slush);
  g.beginPath();
  g.arc(20, 5, 4.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(0x0d2238);
  g.beginPath();
  g.arc(20, 5, 2.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(a.line);
  for (let i = 0; i <= 6; i++) g.fillRect(Math.round(27 - i * 1.1), Math.round(11 - i), 1, 1);

  // Jalakset: kapeat teräkset istuimen alta kauas taakse, kärjet käyristyvät sisään.
  for (const x of [14, 25]) {
    fill(0x39424d, x, 10, 1, 27);
    fill(0x39424d, x === 14 ? 15 : 24, 9, 1, 1);
  }
  // Istuin rimoineen ja käsipuu aisojen päällä.
  fill(a.tube, 13, 12, 14, 7);
  for (let y = 13; y < 19; y += 2) fill(0x1c232b, 14, y, 12, 1);
  fill(a.tube, 11, 20, 18, 2);

  // Kalastaja seisoo jalaksilla: saappaat, haalarin hartiat ja karvalakki korvaläppineen.
  fill(a.fins, 13, 29, 3, 6);
  fill(a.fins, 24, 29, 3, 6);
  fill(a.shirt, 13, 25, 14, 5);
  fill(a.shirt, 12, 23, 2, 4);
  fill(a.shirt, 26, 23, 2, 4);
  fill(a.shirt, 16, 21, 8, 7);
  fill(0x1c232b, 17, 22, 6, 5);
  fill(a.shirt, 18, 23, 4, 3);
  fill(a.shirt, 15, 23, 1, 3);
  fill(a.shirt, 24, 23, 1, 3);
  // Rukkaset käsipuulla ja lyhyt pilkkivapa oikeassa kädessä.
  fill(a.fins, 11, 19, 3, 4);
  fill(a.fins, 26, 19, 3, 4);
  fill(0xf6d04d, 27, 11, 1, 8);
  // Puolavavan vihreä puola (#899) käden edessä ja merkkihelmi kärjessä.
  fill(0x3b7337, 26, 15, 3, 3);
  fill(0x6a9a3e, 27, 16, 1, 1);
  fill(0xf08a2c, 27, 10, 1, 1);
}

/**
 * Pieni pikselikuva omasta veneestä ylhäältä, keula ylhäällä: renkaan väri
 * on veneen ulkokuori, soutaja tuhdolla airot sivuilla ja siima perästä
 * veteen. Mittasuhteet kuten `drawTubePreview`.
 */
export function drawBoatPreview(canvas: HTMLCanvasElement, a: Appearance): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const fill = (hex: number, x: number, y: number, w: number, h: number) => {
    g.fillStyle = css(hex);
    g.fillRect(x, y, w, h);
  };
  fill(0x1b5a84, 0, 0, 40, 40);

  // Airot hankaimista sivuille, lavat vedessä.
  fill(0xb98a4e, 3, 21, 34, 1);
  fill(0xb98a4e, 1, 20, 4, 3);
  fill(0xb98a4e, 35, 20, 4, 3);

  // Runko: ulkokuori, laidat ja pohja; keula suippenee ylös, perä suora.
  const hull = (inset: number, hex: number) => {
    for (let y = 3 + inset; y < 37 - inset; y++) {
      const bow = Math.min(1, (y - 3) / 12);
      const half = Math.max(0, Math.round(7 * Math.sqrt(bow)) - inset);
      fill(hex, 20 - half, y, half * 2, 1);
    }
  };
  hull(0, a.tube);
  hull(2, 0x9c6b3c);
  hull(3, 0x8a5a32);
  // Tuhdot keulassa, keskellä ja perässä.
  for (const y of [11, 21, 31]) fill(0x5e3a1e, 14, y, 12, 2);

  // Soutaja keskituhdolla selkä keulaan: hartiat ja kalastushattu.
  fill(a.shirt, 14, 19, 12, 5);
  fill(a.shirt, 16, 17, 8, 7);
  fill(0x1c232b, 17, 18, 6, 5);
  fill(a.shirt, 18, 19, 4, 3);

  // Vapa perän yli ja siima löysänä mutkana veteen.
  fill(0xf6d04d, 27, 23, 1, 14);
  g.fillStyle = css(a.line);
  for (let y = 37; y < 40; y++) g.fillRect(27 + Math.round(Math.sin(y * 0.7)), y, 1, 1);
}

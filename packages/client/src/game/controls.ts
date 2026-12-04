import { isFly, isIce, isPole, type FishingState } from '@lunki/shared';
import type { PadKind } from '../engine/gamepad';
import type { Input } from '../engine/input';
import { hasKey, t, type MsgKey } from '../i18n';

/**
 * Yksi toimintokartta: jokaiselle pelaajan toiminnolle näppäimet, kosketusohjaimen
 * nappi tai ele, peliohjaimen napit sekä nimet ohjeisiin. Peli kysyy toimintoja
 * eikä näppäimiä, kosketusnapit painavat toimintoja suoraan, ja ohjetekstien
 * {toiminto}-kohdat täytetään tästä kartasta pelaajan ohjaustavan mukaan.
 */
interface Binding {
  /** KeyboardEvent.code tai hiiren nappi (Mouse0 = vasen, Mouse2 = oikea). */
  readonly keys: readonly string[];
  /** Näppäimistön ja hiiren nimi ohjeessa, kun se ei ole näppäin (hiiren liike, rulla). */
  readonly label?: MsgKey;
  /** Kosketusnapin teksti tai ele (sanakirjan avain tai symboli); puuttuu = ei kosketuksella. */
  readonly touch?: MsgKey | string;
  /** Kosketusnapin vihje (title). */
  readonly title?: MsgKey;
  /** Kosketusnapin teksti ja vihje jäällä, kun ne eroavat avovedestä (`setIceTackle`). */
  readonly iceTouch?: MsgKey;
  readonly iceTitle?: MsgKey;
  /**
   * Peliohjaimen napit vakioasettelussa (`Pad0` = A/✕, ks. engine/gamepad.ts)
   * ja tattien suunnat (`PadLsUp`, `PadRsLeft`…).
   */
  readonly pad?: readonly string[];
  /**
   * Peliohjaimen nappi, jonka pitää olla pohjassa `pad`-nappien kanssa
   * (yhdistelmä, esim. LT + ristiohjain). Samojen nappien muut toiminnot
   * eivät silloin toimi.
   */
  readonly padWith?: string;
  /** Peliohjaimen nimi ohjeessa, kun se ei ole nappi (oikea tatti). */
  readonly padLabel?: MsgKey;
}

/** Ristiohjain. */
const DPAD = { up: 'Pad12', down: 'Pad13', left: 'Pad14', right: 'Pad15' } as const;
/** A/✕ ja oikea liipaisin: heitto, kelaus ja nosto kuten välilyönti. */
const PAD_MAIN = ['Pad0', 'Pad7'];

/**
 * Vasen liipaisin pohjassa ristiohjain zoomaa (muuten se säätää jarrua) ja
 * oikean tatin painallus piilottaa ohjeen (muuten se vaihtaa luotainta).
 */
const PAD_ZOOM = 'Pad6';

export const CONTROLS = {
  // Liikkuminen: W vie katseen suuntaan kohti räpylöitä, S selkä edellä (nopein potku).
  forward: { keys: ['KeyW', 'ArrowUp'], touch: 'ctl.stickUp', pad: ['PadLsUp'] },
  back: { keys: ['KeyS', 'ArrowDown'], touch: 'ctl.stickDown', pad: ['PadLsDown'] },
  left: { keys: ['KeyA', 'ArrowLeft'], pad: ['PadLsLeft'] },
  right: { keys: ['KeyD', 'ArrowRight'], pad: ['PadLsRight'] },
  /** Ohjeen rivi: kääntymisen näppäimet ovat `left` ja `right`. */
  turn: {
    keys: ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'],
    touch: 'ctl.stickSide',
    padLabel: 'pad.stickSide',
  },
  /**
   * Kalastajan silmin peliohjaimen oikea tatti kääntää kuten vasen: vasen
   * tatti jää eteen ja taakse. Ylhäältä oikea tatti on heiton suunta (`aim`).
   */
  lookLeft: { keys: [], pad: ['PadRsLeft'] },
  lookRight: { keys: [], pad: ['PadRsRight'] },
  /**
   * Takaa-näkymän kamera (#691): nuolet kiertävät kameraa kalastajan ympäri ja
   * nostavat tai laskevat sitä. Ne toimivat vain takaa-näkymässä
   * (`setOrbitCamera`), jolloin nuolet eivät liikuta kalastajaa.
   */
  camLeft: { keys: ['ArrowLeft'] },
  camRight: { keys: ['ArrowRight'] },
  camUp: { keys: ['ArrowUp'] },
  camDown: { keys: ['ArrowDown'] },
  /**
   * Ohjeen rivi kameralle. Peliohjaimella vasen liipaisin pohjassa oikea tatti
   * on kamera (muuten se kääntää kalastajaa tai on perhovapa), ja kosketuksella
   * sormen veto järvellä.
   */
  camera: {
    keys: [],
    label: 'ctl.arrows',
    touch: 'ctl.swipe',
    pad: ['PadRsLeft', 'PadRsRight', 'PadRsUp', 'PadRsDown'],
    padWith: PAD_ZOOM,
    padLabel: 'pad.rightStick',
  },
  /** Peliohjaimella vasen liipaisin: tatti on reunassa jo tavallisessa potkussa. */
  sprint: { keys: ['ShiftLeft', 'ShiftRight'], touch: 'ctl.stickEdge', pad: ['Pad6'] },
  /**
   * Veneen soutaja: airot tai vapa (#263). Kosketuksella asento vaihtuu itse:
   * heitto vie vapaan ja soutaminen airoihin.
   */
  oars: { keys: ['KeyB'] },
  /** Ankkuri alas tai ylös: rengas ja veneen soutaja (#355). */
  anchor: { keys: ['KeyN'], touch: '⚓', title: 'touch.anchorTitle', pad: ['Pad10'] },
  /**
   * Paikanvaihto veneessä (#357): vapaalle paikalle tai pyyntö vaihtaa; sama
   * toiminto hyväksyy toisen pyynnön.
   */
  seat: { keys: ['KeyT'], touch: '⇄', title: 'touch.seatTitle' },
  /**
   * Maalla (#457) pääkonteksti on välilyönti kuten heitto: renkaan otto,
   * lasku maahan ja vesirajassa kyytiin hyppy. Maalta ei heitetä, joten
   * napit eivät mene ristiin.
   */
  pickUp: { keys: ['Space'], touch: 'touch.pickUp', title: 'touch.pickUpTitle', pad: PAD_MAIN },
  putDown: { keys: ['Space'], touch: 'touch.putDown', title: 'touch.putDownTitle', pad: PAD_MAIN },
  board: { keys: ['Space'], touch: 'touch.board', title: 'touch.boardTitle', pad: PAD_MAIN },
  /**
   * Täyttökisa (#458): yksi veto käsipumpulla. Letku siirretään seuraavaan
   * ponttooniin liikkeen suunnilla (nuolisarja), joten omaa nappia ei tarvita.
   */
  pump: { keys: ['Space'], touch: 'touch.pump', title: 'touch.pumpTitle', pad: PAD_MAIN },
  /** Veneen äyskäröinti rannalla (#458): yksi kauhallinen. */
  bail: { keys: ['Space'], touch: 'touch.bail', title: 'touch.bailTitle', pad: PAD_MAIN },

  // Kalastus. Hiiren vasen ja sormi järvellä tähtäävät, heittävät ja kelaavat.
  pointer: { keys: ['Mouse0'], label: 'ctl.mouse', touch: 'ctl.finger' },
  /** Peliohjaimen oikea tatti on ylhäältä katsottuna heiton suunta (castControl.ts). */
  aim: { keys: [], padLabel: 'pad.rightStick' },
  castForward: { keys: ['Space'], touch: 'touch.cast', title: 'touch.castTitle', pad: PAD_MAIN },
  reel: { keys: ['Space'], touch: 'touch.reel', title: 'touch.reelTitle', pad: PAD_MAIN },
  /**
   * Nosto väsytyksen lopuksi (#366): uusi painallus, kun kala on pinnassa.
   * Pohjassa pidetty kelaus ei nosta. Haavi isoimmille kaloille.
   */
  land: { keys: ['Space', 'Mouse0'], touch: 'touch.land', title: 'touch.landTitle', pad: PAD_MAIN },
  landNet: {
    keys: ['Space', 'Mouse0'],
    touch: 'touch.landNet',
    title: 'touch.landNetTitle',
    pad: PAD_MAIN,
  },
  /**
   * Peliohjaimen oikean tatin nopea nykäisy taakse on vavan nykäisy (#595,
   * game/stickFlick.ts), X/□-napin rinnalla.
   */
  flick: { keys: [], padLabel: 'pad.stickFlick' },
  cancel: { keys: ['KeyX'], touch: 'touch.cancel', title: 'touch.cancelTitle', pad: ['Pad1'] },
  /** Hiiren oikea peruu latauksen; heitossa se on veto ja vedessä perhon nosto. */
  cancelCharge: { keys: ['Mouse2'] },
  gear: { keys: [], label: 'ctl.gearKeys', touch: 'ctl.gearButton', pad: [DPAD.right] },
  gear1: { keys: ['Digit1'] },
  gear2: { keys: ['Digit2'] },
  gear3: { keys: ['Digit3'] },
  gearFast: { keys: ['Digit4'], touch: 'touch.gearFast' },
  /** Kosketuksen NOP-nappi ja ristiohjain oikealle kiertävät vaihteet ja pikakelauksen. */
  gearNext: { keys: [], title: 'touch.gearTitle', pad: [DPAD.right] },
  dragLess: {
    keys: ['KeyQ'],
    touch: 'touch.dragLess',
    title: 'touch.dragLessTitle',
    pad: [DPAD.down],
  },
  dragMore: {
    keys: ['KeyE'],
    touch: 'touch.dragMore',
    title: 'touch.dragMoreTitle',
    pad: [DPAD.up],
  },
  cut: { keys: ['KeyC'], touch: 'touch.cut', title: 'touch.cutTitle', pad: [DPAD.left] },
  /** Virvelin nykäisy (#363): hiiren oikea tai J, kosketuksella KATKO-napin paikalla. */
  twitch: {
    keys: ['Mouse2', 'KeyJ'],
    touch: 'touch.twitch',
    title: 'touch.twitchTitle',
    pad: ['Pad2'],
  },

  // Perho.
  // Peliohjaimella oikea tatti on vapa: alas takaheitto, ylös eteenheitto.
  backCast: { keys: [], label: 'ctl.mouseBack', touch: 'ctl.swipeDown', pad: ['PadRsDown'] },
  forwardCast: { keys: [], label: 'ctl.mouseForward', touch: 'ctl.swipeUp', pad: ['PadRsUp'] },
  /** Perhoheitto sormella: pyyhkäisy järvellä (hiirellä vavan liike, ei erillistä nimeä). */
  swipe: { keys: [], touch: 'ctl.swipe' },
  /**
   * Siimakäsi heiton aikana: välilyönti tai hiiren vasen (pointer), kosketuksella
   * SIIMA. Käsi on automaattinen, kunnes pelaaja painaa sitä (#400). Sormi
   * järvellä on myös Mouse0, joten hiiren nappi luetaan pointerista.
   */
  lineGrip: {
    keys: ['Space'],
    label: 'ctl.lineGripKeys',
    touch: 'touch.line',
    title: 'touch.lineTitle',
    pad: PAD_MAIN,
  },
  /** Siimakäden veto heiton aikana: kosketuslevyllä F toisella kädellä (#400). */
  haul: {
    keys: ['Mouse2', 'KeyF'],
    touch: 'touch.strip',
    title: 'touch.stripTitle',
    pad: ['Pad2'],
  },
  strip: {
    keys: ['Space'],
    label: 'ctl.stripKeys',
    touch: 'touch.strip',
    title: 'touch.stripTitle',
    pad: PAD_MAIN,
  },
  lift: { keys: ['Mouse2', 'KeyJ'], touch: 'touch.lift', title: 'touch.liftTitle', pad: ['Pad2'] },

  // Onki (#570).
  /**
   * NOSTA kelauksen paikalla: painallus on tärpissä vastaisku ja muulloin
   * nostaa kohon vedestä, ja väsytyksessä pito pitää vavan pystyssä. Hiiren
   * vasen luetaan pointerista; sormi järvellä ei nosta (`fingerLifts`).
   */
  poleLift: {
    keys: ['Space'],
    label: 'ctl.poleLiftKeys',
    touch: 'touch.poleLift',
    title: 'touch.poleLiftTitle',
    pad: PAD_MAIN,
  },
  /** Kohon syvyys (#570) jarrun näppäimillä, koska ongessa ei ole kelaa. */
  floatShallower: {
    keys: ['KeyQ'],
    touch: 'touch.floatShallower',
    title: 'touch.floatShallowerTitle',
    pad: [DPAD.down],
  },
  floatDeeper: {
    keys: ['KeyE'],
    touch: 'touch.floatDeeper',
    title: 'touch.floatDeeperTitle',
    pad: [DPAD.up],
  },
  // Pilkki (#140).
  /**
   * Jäällä pääkonteksti on sama nappi kuin heitto ja kelaus: pysähdyksissä se
   * kairaa avannon (pito), avannolla laskee pilkin ja vedessä nykäisee pilkkiä
   * (lyhyt painallus; tärpissä vastaisku) tai kelaa ylös (pito).
   */
  drill: { keys: ['Space'], touch: 'touch.drill', title: 'touch.drillTitle', pad: PAD_MAIN },
  jigDrop: { keys: ['Space'], touch: 'touch.jigDrop', title: 'touch.jigDropTitle', pad: PAD_MAIN },
  jig: { keys: ['Space'], touch: 'touch.jig', title: 'touch.jigTitle', pad: PAD_MAIN },
  /** Pilkin syvyys jarrun näppäimillä, kun kalaa ei ole kiinni. */
  jigShallower: {
    keys: ['KeyQ'],
    touch: 'touch.jigShallower',
    title: 'touch.jigShallowerTitle',
    pad: [DPAD.down],
  },
  jigDeeper: {
    keys: ['KeyE'],
    touch: 'touch.jigDeeper',
    title: 'touch.jigDeeperTitle',
    pad: [DPAD.up],
  },
  reelSlack: {
    keys: ['KeyF'],
    touch: 'touch.reelSlack',
    title: 'touch.reelSlackTitle',
    pad: ['Pad1'],
  },
  flyPanel: { keys: ['KeyP'], touch: 'touch.depth' },

  // Työkalut.
  lure: {
    keys: ['KeyR'],
    touch: 'touch.lure',
    title: 'touch.lureTitle',
    iceTouch: 'touch.iceLure',
    iceTitle: 'touch.iceLureTitle',
    pad: ['Pad4'],
  },
  /** Kalastustavan pikavalikko kisan aikana: virveli tai perho. */
  method: { keys: ['KeyM'], touch: 'touch.method', title: 'touch.methodTitle', pad: ['Pad5'] },
  sonar: { keys: ['KeyK'], touch: 'touch.sonar', title: 'touch.sonarTitle', pad: ['Pad11'] },
  lureSonar: { keys: ['KeyL'], touch: 'touch.depth', title: 'touch.depthTitle' },
  view: { keys: ['KeyV'], touch: 'touch.cam', title: 'touch.camTitle', pad: ['Pad3'] },
  emote: { keys: ['KeyG'], touch: 'touch.emote', title: 'touch.emoteTitle', pad: ['Pad8'] },
  /** Ohjeen rivi; peliohjaimella vasen liipaisin pohjassa ja ristiohjain ylös tai alas. */
  zoom: {
    keys: [],
    label: 'ctl.wheel',
    touch: '+/−',
    pad: [DPAD.up, DPAD.down],
    padWith: PAD_ZOOM,
  },
  zoomIn: { keys: [], pad: [DPAD.up], padWith: PAD_ZOOM },
  zoomOut: { keys: [], pad: [DPAD.down], padWith: PAD_ZOOM },
  /** Ohje piiloon tai esiin; peliohjaimella vasen liipaisin pohjassa ja oikean tatin painallus. */
  help: {
    keys: ['KeyH'],
    touch: '?',
    title: 'touch.helpTitle',
    pad: ['Pad11'],
    padWith: PAD_ZOOM,
  },
  /**
   * Koko tulostaulu HUDiin niin kauan kuin nappi on pohjassa (#735);
   * peliohjaimella vasen liipaisin pohjassa ja View/Share. Kosketuksella koko
   * taulu on taukovalikossa.
   */
  scoreboard: { keys: ['Tab'], pad: ['Pad8'], padWith: PAD_ZOOM },
  pause: { keys: ['Escape'], touch: 'II', title: 'touch.pauseTitle', pad: ['Pad9'] },
  /** Taukovalikossa Backspace tai B/○ jatkaa peliä (muissa valikoissa se palaa takaisin). */
  resume: { keys: ['Backspace'], pad: ['Pad1'] },
  /** Chat kuuntelee Enteriä itse (ui/chat.ts); tässä vain ohjetta varten. */
  chat: { keys: ['Enter'], touch: 'touch.chat', title: 'touch.chatTitle' },

  // Katsoja.
  spectate: { keys: [], label: 'ctl.spectateKeys', touch: 'ctl.tap', pad: ['Pad0'] },
  next: { keys: ['ArrowRight', 'KeyD', 'Mouse0'], pad: ['Pad0', 'PadLsRight', DPAD.right] },
  prev: { keys: ['ArrowLeft', 'KeyA'], pad: ['PadLsLeft', DPAD.left] },
  /** Automaattinen ohjaaja päälle tai pois (#564). */
  director: {
    keys: ['KeyO'],
    touch: 'touch.director',
    title: 'touch.directorTitle',
    pad: ['Pad2'],
  },

  // Kehittäjälle.
  palette: { keys: ['F2'] },
  fps: { keys: ['F3'] },
} as const satisfies Record<string, Binding>;

export type Action = keyof typeof CONTROLS;

/** Kosketusnapin painama toiminto syötteessä (ei ole oikea näppäin). */
const virtual = (a: Action) => `@${a}`;

/** Toiminnon näppäimet ja peliohjaimen napit syötteen koodeina. */
const CODES = {} as Record<Action, readonly string[]>;
for (const a of Object.keys(CONTROLS) as Action[]) {
  const b: Binding = CONTROLS[a];
  CODES[a] = [...b.keys, ...(b.pad ?? [])];
}

/** Toiminnon peliohjaimen napit; perhoheiton tatti voi olla käänteinen (#594). */
function padCodes(a: Action): readonly string[] {
  const b: Binding = CONTROLS[a];
  if (flyInverted && a === 'backCast') return CONTROLS.forwardCast.pad;
  if (flyInverted && a === 'forwardCast') return CONTROLS.backCast.pad;
  return b.pad ?? [];
}

let flyInverted = false;

/** Toiminnot, jotka ovat olemassa vain takaa-näkymässä (#691). */
const ORBIT_ONLY: ReadonlySet<string> = new Set([
  'camLeft',
  'camRight',
  'camUp',
  'camDown',
  'camera',
]);
/** Sormen eleet järvellä, jotka väistävät takaa-näkymässä kameran vetoa. */
const ORBIT_TOUCH_OFF: ReadonlySet<string> = new Set([
  'pointer',
  'swipe',
  'backCast',
  'forwardCast',
]);
const ARROW_KEY = /^Arrow/;
const ARROW_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const;

let orbit = false;

/**
 * Takaa-näkymä päälle tai pois (#691). Päällä nuolinäppäimet, vasen liipaisin +
 * oikea tatti ja sormen veto järvellä ohjaavat kameraa eivätkä tee muuta:
 * nuolet eivät liikuta kalastajaa, eikä sormi järvellä kelaa tai heitä perhoa.
 * Ohjetekstit seuraavat samaa tilaa.
 */
export function setOrbitCamera(on: boolean): void {
  orbit = on;
}

let iceTackle = false;

/**
 * Pilkkivälineet käytössä (#893): kosketusnappien nimet ja ohjetekstit sanovat
 * jäällä sen, mitä nappi siellä tekee (VIEHE on PILKKI).
 */
export function setIceTackle(on: boolean): void {
  iceTackle = on;
}

/** Toiminnon kosketusnapin vihje (title) tai null. */
export function touchTitle(a: Action): MsgKey | null {
  const b: Binding = CONTROLS[a];
  return (iceTackle && b.iceTitle) || b.title || null;
}

export function orbitCamera(): boolean {
  return orbit;
}

/**
 * Perhoheiton tatti käänteisenä (asetus, #594): takaheitto ylös ja
 * eteenheitto alas. Vaihtaa toimintojen napit ja ohjetekstit kerralla.
 */
export function setFlyStickInverted(on: boolean): void {
  flyInverted = on;
  for (const a of ['backCast', 'forwardCast'] as const)
    CODES[a] = [...CONTROLS[a].keys, ...padCodes(a)];
}

/** Yhdistelmien napit: koodi → napit, joiden kanssa se on jonkin toiminnon yhdistelmä. */
const COMBOS = new Map<string, { held: string; orbit: boolean }[]>();
for (const [a, b] of Object.entries(CONTROLS) as [string, Binding][]) {
  if (!b.padWith) continue;
  for (const k of b.pad ?? []) {
    const combos = COMBOS.get(k) ?? [];
    if (!combos.some((c) => c.held === b.padWith))
      combos.push({ held: b.padWith, orbit: ORBIT_ONLY.has(a) });
    COMBOS.set(k, combos);
  }
}

const NO_STICK = { x: 0, y: 0 };

/** Kameran ohjaus askeleelta: kierto vasemmalle (+) ja nosto (+), sormen veto pikseleinä. */
export interface CameraInput {
  turn: number;
  tilt: number;
  drag: { dx: number; dy: number } | null;
}

/** Toimintojen tila askeleen syötteestä: näppäimet, peliohjain ja kosketusnapit yhdessä. */
export class Controls {
  /** Tilanneohjeen nuolisarja on kesken (täyttökisan letku, veneen vesillelasku). */
  private sequence = false;
  /** Nuolet, jotka olivat pohjassa sarjan alkaessa tai päättyessä: ne eivät tee mitään ennen irrotusta. */
  private readonly carried = new Set<string>();

  constructor(readonly input: Input) {}

  /**
   * Nuolisarja alkoi tai päättyi. Takaa-näkymässä (#691) nuolet kuuluvat
   * sarjan ajan sarjalle eivätkä kameralle. Vaihdon hetkellä pohjassa ollut
   * nuoli ei siirry toiselle: kameraa kääntänyt nuoli olisi sarjassa väärä
   * nuoli, joka irrottaa letkun.
   */
  setArrowSequence(on: boolean): void {
    for (const k of ARROW_KEYS) {
      if (!this.input.isDown(k)) this.carried.delete(k);
      else if (on !== this.sequence) this.carried.add(k);
    }
    this.sequence = on;
  }

  isDown(a: Action): boolean {
    return (
      this.input.isDown(virtual(a)) || CODES[a].some((k) => this.live(a, k) && this.input.isDown(k))
    );
  }

  wasPressed(a: Action): boolean {
    return (
      this.input.wasPressed(virtual(a)) ||
      CODES[a].some((k) => this.live(a, k) && this.input.wasPressed(k))
    );
  }

  /** Toiminnon nappi irrotettiin edellisen askeleen jälkeen. */
  wasReleased(a: Action): boolean {
    return (
      this.input.wasReleased(virtual(a)) ||
      CODES[a].some((k) => this.live(a, k) && this.input.wasReleased(k))
    );
  }

  /**
   * Koskeeko koodi nyt tätä toimintoa: yhdistelmä vaatii toisen nappinsa
   * pohjaan, ja saman napin tavallinen toiminto jää silloin väliin.
   */
  private live(a: Action, k: string): boolean {
    const b: Binding = CONTROLS[a];
    // Takaa-näkymässä nuolet ja sormi järvellä kuuluvat kameralle (#691),
    // nuolisarjan ajan nuolet kuitenkin sarjalle.
    const arrow = orbit && ARROW_KEY.test(k);
    if (arrow && this.carried.has(k)) return false;
    if (ORBIT_ONLY.has(a)) {
      if (!orbit || (arrow && this.sequence)) return false;
    } else if (orbit) {
      if (arrow && !this.sequence) return false;
      if (a === 'pointer' && this.input.finger) return false;
    }
    if (b.padWith && b.pad?.includes(k)) return this.input.isDown(b.padWith);
    return !COMBOS.get(k)?.some((c) => (!c.orbit || orbit) && this.input.isDown(c.held));
  }

  /**
   * Sormi pelikuvalla. Ongella (#570) se ei nosta kohoa: puhelimella järveen
   * osui vahingossa, joten nosto tulee vain NOSTA-napista.
   */
  get finger(): boolean {
    return this.input.finger;
  }

  /** Oikea tatti kameralle: takaa-näkymässä vasen liipaisin pohjassa (#691). */
  private get stickOrbits(): boolean {
    return orbit && this.input.isDown(PAD_ZOOM);
  }

  /**
   * Oikea tatti heiton suunnalle, perhovavalle ja pikavalikolle. Kun tatti
   * kääntää kameraa, se ei tee muuta.
   */
  get aimStick(): { x: number; y: number } {
    return this.stickOrbits ? NO_STICK : this.input.padAim;
  }

  /** Takaa-näkymän kameran ohjaus tältä askeleelta (#691). */
  cameraInput(): CameraInput {
    const stick = this.stickOrbits ? this.input.padAim : NO_STICK;
    const key = (plus: Action, minus: Action) =>
      (this.isDown(plus) ? 1 : 0) - (this.isDown(minus) ? 1 : 0);
    return {
      turn: key('camLeft', 'camRight') - stick.x,
      tilt: key('camUp', 'camDown') - stick.y,
      drag: orbit && this.input.finger ? { dx: this.input.dragDX, dy: this.input.dragDY } : null,
    };
  }

  /** Kosketusnappi pohjaan tai irti. */
  set(a: Action, down: boolean): void {
    this.input.simulate(virtual(a), down);
  }

  /** Napautus: painallus ja irrotus samalle askeleelle, peli näkee "painettiin juuri". */
  tap(a: Action): void {
    this.set(a, true);
    this.set(a, false);
  }
}

/** Ison napin toiminto maalla (#457). */
export type ShoreMain = 'pump' | 'bail' | 'pickUp' | 'putDown' | 'board';
/** Ison napin toiminto jäällä, kun pilkki on kädessä (#140). */
export type IceMain = 'drill' | 'jigDrop';

/**
 * Tilannenappien toiminnot kosketuksella: iso nappi, perhon siimanappi ja
 * katkaisunappi tekevät eri asioita kalastuksen vaiheen mukaan.
 */
export interface ContextActions {
  /**
   * Iso punainen nappi: HEITÄ, KELAA, VETO, ongella NOSTA, nostossa
   * NOSTA/HAAVI ja maalla PUMPPAA/OTA/LASKE/KYYTIIN.
   */
  main:
    | 'castForward'
    | 'reel'
    | 'strip'
    | 'haul'
    | 'poleLift'
    | 'land'
    | 'landNet'
    | 'jig'
    | IceMain
    | ShoreMain;
  /** Perhon nappi: SIIMA heitossa, NOSTA vedestä ja tärpissä, KELALLE kalan kanssa. */
  line: 'lineGrip' | 'lift' | 'reelSlack';
  /** KATKO, heiton aikana PERU, virvelin vapaalla vieheellä ja tärpissä NYKÄISE. */
  tool: 'cut' | 'cancel' | 'twitch';
}

/**
 * Mitä tilannenapit tekevät nyt. `rhythm`: perhoa heitetään rytmissä
 * (välilyönti tai HEITÄ), jolloin iso nappi on yhä HEITÄ. `tangled`: siima
 * on sotkussa toisen kanssa, ja KATKO katkaisee sen.
 */
export function contextActions(
  f: FishingState,
  rhythm: boolean,
  tangled = false,
  /** Maalla (#457): pääkonteksti renkaalle; null = maalla, mutta rengas ei ulotu. */
  shore?: ShoreMain | null,
  /** Jäällä (#140) pilkki kädessä: kairaus tai lasku avantoon. */
  ice: IceMain = 'drill',
): ContextActions {
  if (isIce(f.tackle) && !shore) {
    const hooked = f.hookedId !== null;
    return {
      // Kala kiinni: pidetty nappi kelaa, joten se on KELAA kuten virvelillä (#889).
      main: f.landing ? 'land' : hooked ? 'reel' : f.stage === 'water' ? 'jig' : ice,
      line: 'lineGrip',
      // Pilkki vedessä: PERU kelaa sen pois avannosta. Kala kiinni: KATKO.
      tool: f.stage === 'water' && !hooked ? 'cancel' : 'cut',
    };
  }
  const fly = isFly(f.tackle);
  const inHand = fly && !f.onReel;
  const casting = f.stage === 'casting';
  const free = f.hookedId === null && f.struckId === null && f.snag === null && !f.onLand;
  return {
    main: shore
      ? shore
      : f.landing
        ? f.landing.net
          ? 'landNet'
          : 'land'
        : f.stage === 'idle' || f.stage === 'charging' || (casting && rhythm)
          ? 'castForward'
          : casting
            ? 'haul'
            : inHand && f.stage === 'water'
              ? 'strip'
              : isPole(f.tackle)
                ? 'poleLift'
                : 'reel',
    // Tärpissä NOSTA on vastaisku (#399).
    line:
      f.stage !== 'water'
        ? 'lineGrip'
        : inHand && !free && f.struckId === null
          ? 'reelSlack'
          : 'lift',
    tool:
      f.stage === 'charging' || casting
        ? 'cancel'
        : !fly &&
            !isPole(f.tackle) &&
            f.stage === 'water' &&
            (free || f.struckId !== null) &&
            !tangled
          ? 'twitch'
          : 'cut',
  };
}

/** Peliohjaimen nappien nimet vakioasettelun järjestyksessä. */
const PAD_NAMES: Record<PadKind, readonly string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
};

const ARROWS: Record<string, string> = {
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
};

/** Peliohjaimen napin nimi: Pad0 → A tai ✕, Pad12 → ✚↑, PadLsUp → vasen tatti ↑. */
function padName(code: string, kind: PadKind): string {
  const stick = /^Pad([LR])s(\w+)$/.exec(code);
  if (stick)
    return `${t(stick[1] === 'L' ? 'pad.leftStick' : 'pad.rightStick')} ${ARROWS[stick[2]!] ?? ''}`;
  const i = Number(code.slice(3));
  const dpad = ['Up', 'Down', 'Left', 'Right'][i - 12];
  if (dpad) return `✚${ARROWS[dpad]}`;
  return PAD_NAMES[kind][i] ?? code;
}

/** Näppäimen nimi ohjeessa: KeyW → W, ArrowUp → ↑, Space → välilyönti, Pad0 → A. */
export function keyName(code: string, kind: PadKind = padKind): string {
  if (code.startsWith('Pad')) return padName(code, kind);
  const named: Partial<Record<string, MsgKey>> = {
    Space: 'key.space',
    Mouse0: 'key.mouseLeft',
    Mouse2: 'key.mouseRight',
    Escape: 'key.esc',
  };
  const key = named[code];
  if (key) return t(key);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Shift')) return 'Shift';
  const arrows: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  return arrows[code] ?? code;
}

/** Ohjaustapa ohjeteksteihin: näppäimistö ja hiiri, kosketus tai peliohjain. */
export type ControlMode = 'keys' | 'touch' | 'pad';

let mode: ControlMode = 'keys';
let padKind: PadKind = 'xbox';

/**
 * Ohjaustapa ohjeteksteihin. Asetetaan käynnistyksessä ja aina, kun pelaaja
 * vaihtaa näppäimistön tai kosketuksen peliohjaimeen tai takaisin.
 */
export function setControlMode(m: ControlMode, kind: PadKind = padKind): void {
  mode = m;
  padKind = kind;
}

export function controlMode(): ControlMode {
  return mode;
}

/** Viimeksi käytetyn peliohjaimen merkintätapa (ohjainkuva Ohjeissa). */
export function currentPadKind(): PadKind {
  return padKind;
}

/** Peliohjaimen napin nimi ohjainkuvaan: Pad0 → A tai ✕. */
export function padButtonName(code: string, kind: PadKind = padKind): string {
  return padName(code, kind);
}

/** Toiminnon ohjaus pelaajan ohjaustavalla, tai null, jos sitä ei ole. */
export function bindingText(a: Action, m: ControlMode = mode): string | null {
  const b: Binding = CONTROLS[a];
  if (m === 'touch') {
    if (!b.touch || (orbit && ORBIT_TOUCH_OFF.has(a))) return null;
    if (iceTackle && b.iceTouch) return t(b.iceTouch);
    return hasKey(b.touch) ? t(b.touch) : b.touch;
  }
  if (m === 'pad') {
    const held = b.padWith ? `${keyName(b.padWith)}+` : '';
    if (b.padLabel) return held + t(b.padLabel);
    const names = [...new Set(padCodes(a).map((c) => keyName(c)))];
    if (!names.length) return null;
    return held + names.join('/');
  }
  if (b.label) return t(b.label);
  // Takaa-näkymässä nuolet ovat kameran, joten muiden toimintojen ohjeissa niitä ei ole.
  const keys = orbit && !ORBIT_ONLY.has(a) ? b.keys.filter((k) => !ARROW_KEY.test(k)) : b.keys;
  const names = [...new Set(keys.map((c) => keyName(c)))];
  return names.length ? names.join('/') : null;
}

/**
 * Otsikko ja sen näppäin, esim. "Viehe (R)" tai peliohjaimella "Viehe (LB)".
 * Kosketuksella pelkkä otsikko: nappi on samanniminen (VIEHE).
 */
export function withKey(label: MsgKey, a: Action, m: ControlMode = mode): string {
  const b = m === 'touch' ? null : bindingText(a, m);
  return b ? `${t(label)} (${b})` : t(label);
}

const isAction = (k: string): k is Action => Object.hasOwn(CONTROLS, k);

/**
 * Teksti, jonka {toiminto}-kohdat täytetään ohjauksella. Osat erotetaan
 * merkillä " · ": osa, jonka toimintoa ei ole tällä ohjaustavalla (tai joka
 * on `skip`-joukossa), jätetään pois. `{a|b}` on "a tai b" niistä, jotka
 * ohjaustavalla on. Rivin alku isolla kirjaimella.
 */
export function controlText(
  key: MsgKey,
  vars: Record<string, string | number> = {},
  opts: { mode?: ControlMode; skip?: readonly Action[] } = {},
): string {
  const m = opts.mode ?? mode;
  return t(key, vars)
    .split('\n')
    .map((line) =>
      capitalize(
        line
          .split(' · ')
          .map((part) => fillPart(part, m, opts.skip ?? []))
          .filter((p): p is string => p !== null)
          .join(' · '),
      ),
    )
    .filter((line) => line !== '')
    .join('\n');
}

function fillPart(part: string, m: ControlMode, skip: readonly Action[]): string | null {
  let missing = false;
  const text = part.replace(/\{(\w+(?:\|\w+)*)\}/g, (whole, ks: string) => {
    const actions = ks.split('|');
    if (!actions.every(isAction)) return whole;
    const names = actions
      .map((a) => (skip.includes(a) ? null : bindingText(a, m)))
      .filter((b): b is string => b !== null);
    const unique = [...new Set(names)];
    if (unique.length === 0) missing = true;
    return unique.join(` ${t('ctl.or')} `);
  });
  return missing ? null : text;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

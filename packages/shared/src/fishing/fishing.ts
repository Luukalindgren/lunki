import type { Structure } from '../map/bottom';
import type { BottomType } from '../map/scatter';
import { distance, type Vec2 } from '../vec2';
import type { Rng } from '../rng';
import { DIFFICULTIES, type DifficultyParams } from './difficulty';
import {
  SPECIES,
  fishHome,
  spawnFish,
  sizeClass,
  stepHookedFish,
  type FishPopulation,
  type LureInfo,
  type SpeciesId,
} from './fish';
import {
  DEFAULT_TACKLE,
  FLY_CAST_FACTOR,
  ICE_LURES,
  ICE_ROD,
  POLE,
  baitOf,
  biteOffRate,
  breakingStrength,
  RODS,
  isFly,
  isIce,
  isPole,
  rodPower,
  tackleCastFactor,
  type Tackle,
} from './gear';
import {
  FLY_CAST,
  createFlyCast,
  stepFlyCast,
  type FlyCastEvents,
  type FlyCastInput,
  type FlyCastState,
} from './flyCast';
import { createLine, stepLine, straightenLine, type VerletLine } from './line';
import {
  chargePower,
  clampCastAngle,
  CAST,
  launchLure,
  rodTip,
  stepFlight,
  tackleTip,
  type LureFlight,
} from './cast';
import { hookSpook } from './ice';

/**
 * Kalastuksen vaiheet: vapa valmiina, heiton lataus, viehe ilmassa, viehe
 * vedessä. Perhoheitossa (#235) vapaa heilutetaan vaiheessa `casting`.
 */
export type FishingStage = 'idle' | 'charging' | 'casting' | 'flight' | 'water';

export interface FishingInput {
  /** Tähtäyspiste maailmassa (hiiri). */
  aim: Vec2;
  /** Heittonappi pohjassa (hiiren vasen). */
  castHeld: boolean;
  /**
   * Kelaus (hiiren vasen vieheen ollessa vedessä, tai välilyönti). Ongella
   * (#570) NOSTA pohjassa: painallus on vastaisku tai nostaa kohon vedestä,
   * ja väsytyksessä pito pitää vavan pystyssä.
   */
  reel: boolean;
  /** Peruu latauksen (hiiren oikea). */
  cancel: boolean;
  /** Jarrun säätö tällä askeleella: -1 löysää, +1 kiristää. */
  dragDelta?: number;
  /** Kelan vaihde 0–3 (3 = pikakelaus), jos vaihdettiin tällä askeleella. */
  gear?: number;
  /** Uudet varusteet; vaihtuvat vain vieheen ollessa kelalla. */
  tackle?: Tackle;
  /** Katkaisee siiman, kun viehe on juuttunut maalle (C). */
  cut?: boolean;
  /** Virveli: vavan nykäisy (#363) nostaa viehettä, ja se vajoaa taas (jigi). */
  twitch?: boolean;
  /** Perho: siimakäsi puristaa siimaa (hiiren vasen, välilyönti tai VEDÄ). */
  lineHand?: boolean;
  /** Perho: siimakäden veto tällä askeleella (m). */
  strip?: number;
  /** Perho: vastaisku vapaa nostamalla (hiiri ylös). */
  rodLift?: boolean;
  /** Perho: löysä siima kelataan kelalle (F). */
  reelSlack?: boolean;
  /**
   * Perho: aloittaa heiton heiluttamalla (#235), kelalta tai nostamalla
   * enintään `FLY_CAST.pickupMax` metrin siiman vedestä.
   */
  startFlyCast?: boolean;
  /** Nosto (#366): pelaaja nostaa pinnassa olevan kalan tällä askeleella. */
  land?: boolean;
  /** Perho: vavan liike ja siimakäsi heiton aikana. */
  flyCast?: FlyCastInput;
  /** Pilkki (#140): syvyyden säätö tällä askeleella, -1 ylemmäs ja +1 alemmas. */
  jigDepth?: number;
}

export interface FishingState {
  stage: FishingStage;
  /** Latausaika sekunteina. */
  charge: number;
  /** Viimeisimmän heiton voima 0–1. */
  power: number;
  flight: LureFlight | null;
  /** Vieheen sijainti vaakatasossa ja syvyys (m, positiivinen alaspäin). */
  lure: Vec2;
  depth: number;
  /**
   * Viehe on heitetty maalle tai laiturille ja juuttunut kiinni: sitä ei saa
   * kelattua takaisin, vaan siima on katkaistava.
   */
  onLand: boolean;
  /** Heittonappi pitää päästää irti ennen uutta latausta (esim. kelauksen jälkeen). */
  needRelease: boolean;
  /** Ulkona olevan siiman pituus (m). */
  lineLength: number;
  line: VerletLine;
  /** Siiman jännitys (kg). */
  tension: number;
  /** Jarrun asetus (kg): tätä suurempi veto vie siimaa kelalta. */
  drag: number;
  /** Kelan vaihde: indeksi REEL.gears-taulukkoon. */
  gear: number;
  /** Vaihde, jolle pikakelaus palaa vieheen tultua kotiin. */
  gearBeforeFast: number;
  /** Vieheen nopeus vedessä (m/s), syvyyttä ja kalojen kiinnostusta varten. */
  lureSpeed: number;
  /** Onko jarru luistanut tällä askeleella (äänimerkkiä varten). */
  dragSlipping: boolean;
  /** Vieheeseen iskenyt kala, joka ei vielä ole tarttunut, ja iskusta kulunut aika. */
  struckId: number | null;
  strikeAge: number;
  /** Iskenyt kala on niin iso, että kelaus ei pistä: tarvitaan nykäisy (#402). */
  strikeBig: boolean;
  /** Väsytettävä kala. */
  hookedId: number | null;
  /** Viehe, siima ja peruke. */
  tackle: Tackle;
  /** Pohjaan tarttunut viehe: kuinka kauan sitä on yritetty irrottaa (s), null = vapaa. */
  snag: number | null;
  /** Kevyt tartunta (jigi liejussa): irtoaa aina ensimmäisellä vedolla. */
  softSnag: boolean;
  /** Viehe on kerännyt uposkasvustosta rikkaa: kalat eivät juuri kiinnostu ennen puhdistusta. */
  fouled: boolean;
  /** Kuinka kauan viehe on ollut paikallaan vedessä (s). */
  stillTime: number;
  /** Aika viimeisestä nykäisystä (s); Infinity = ei nykäisty tällä heitolla. */
  twitchAge: number;
  /** Perho: renkaan eteen vedetty löysä siima (m). */
  slack: number;
  /** Perho: löysä on kelattu, ja väsytys käyttää kelan jarrua. */
  onReel: boolean;
  /** Perho: siima luistaa sormien läpi tällä askeleella. */
  fingerSlip: boolean;
  /** Perhoheiton tila vaiheessa `casting`. */
  flyCast: FlyCastState | null;
  /** Perho: tuulisolmu heikentää siimaa, kunnes siima kelataan kotiin. */
  knot: boolean;
  /** Väsytetty kala pinnassa renkaan vieressä odottaa nostoa (#366). */
  landing: LandingState | null;
  /** Riuhtaisun jälkeen kala ei ole heti uudelleen nostettavissa (s). */
  landCooldown: number;
  /** Onki (#570): tärppi kohossa, ensin näykintää ja sitten vienti. */
  bite: PoleBite | null;
  /** Onki: NOSTA oli pohjassa edellisellä askeleella (painalluksen tunnistus). */
  liftWas: boolean;
  /** Onki (#805): kuinka pystyyn vapa on nostettu väsytyksessä, 0–1. */
  poleLift: number;
}

/** Ongen tärppi (#570): kala näykkii syöttiä ja lähtee sitten viemään kohoa. */
export interface PoleBite {
  phase: 'nibble' | 'run';
  /** Näykkäisyjä jäljellä ennen vientiä. */
  left: number;
  /** Aikaa seuraavaan näykkäisyyn tai viennin loppuun (s). */
  timer: number;
}

/** Nostovaihe (#366): kala pinnassa, pelaaja nostaa käsin tai haaviin. */
export interface LandingState {
  /** Aika pinnassa (s). */
  age: number;
  /** Iso kala otetaan haaviin, muut käsin. */
  net: boolean;
  /** Riuhtaisu käynnissä: aikaa jäljellä ennen kuin kala syöksyy pois (s). */
  lunge: number;
}

export interface FishingContext {
  tubePos: Vec2;
  heading: number;
  isWater(p: Vec2): boolean;
  depthAt(p: Vec2): number;
  /** Tuulen nopeusvektori (m/s): kaartaa heittoa. */
  wind?: Vec2;
  /** Kaislikko: perhon takaheitto tarttuu kaisloihin. */
  reedsAt?(p: Vec2): boolean;
  /** Rakenne (kivikko, puu) vieheen kohdalla: viehe voi tarttua pohjaan. */
  structureAt?(p: Vec2): Structure | null;
  /** Pohjan laatu: liejussa jigi tarttuu kevyesti, kivikossa se kolisee. */
  bottomTypeAt?(p: Vec2): BottomType;
  /**
   * Pilkki (#140): avanto, jonka ääressä kalastaja seisoo paikallaan
   * (`holeInReach`); null tai puuttuu, kun avantoa ei ole ulottuvilla.
   */
  hole?: Vec2 | null;
  /** Kalat: ilman tätä kalastetaan tyhjää järveä (testit, harjoittelu). */
  fish?: {
    pop: FishPopulation;
    diff: DifficultyParams;
    rng: Rng;
    /** Kala, joka iski tällä askeleella (stepFishPopulation). */
    strike?: number | undefined;
  };
}

/** Kaikille vieheille yhteiset vakiot; uppoaminen ja uinti ovat vieheen ominaisuuksia (LURES). */
export const LURE = {
  /** Vieheen vastus vedessä: jännitys = base + coeff · v² (kg). */
  dragBase: 0.05,
  dragCoeff: 0.35,
  /** Viehe on kotona, kun se on näin lähellä vavan kärkeä. */
  homeDistance: 1.5,
  /** Tätä nopeammin viehe liukuu pinnassa, eikä vastus enää kasva. */
  planeSpeed: 1.5,
} as const;

export const REEL = {
  /**
   * Kelausnopeudet (m/s) vaihteittain: hidas, normaali, nopea ja pikakelaus.
   * Pikakelaus tuo vieheen nopeasti takaisin, mutta niin nopea viehe ei
   * kiinnosta kaloja (lureAppeal) ja nousee pintaan.
   */
  gears: [0.45, 0.9, 1.5, 3],
  /** Pikakelauksen vaihde: palaa edelliseen, kun viehe tulee kotiin. */
  fastGear: 3,
  /** Jarrun säätöväli ja askel (kg). */
  minDrag: 0.25,
  maxDrag: 8,
  dragStep: 0.25,
  defaultDrag: 2,
  /** Kelan kapasiteetti (m). */
  spool: 150,
  /** Löysää siimaa veteen osuessa (osuus heiton pituudesta). */
  landingSlack: 0.04,
} as const;

export const createFishing = (tackle: Tackle = DEFAULT_TACKLE): FishingState => ({
  stage: 'idle',
  charge: 0,
  power: 0,
  flight: null,
  lure: { x: 0, y: 0 },
  depth: 0,
  onLand: false,
  needRelease: false,
  lineLength: 0,
  line: createLine({ x: 0, y: 0 }, { x: 0, y: 0 }),
  tension: 0,
  drag: REEL.defaultDrag,
  gear: 1,
  gearBeforeFast: 1,
  lureSpeed: 0,
  dragSlipping: false,
  struckId: null,
  strikeAge: 0,
  strikeBig: false,
  hookedId: null,
  tackle: { ...tackle },
  snag: null,
  softSnag: false,
  fouled: false,
  stillTime: 0,
  twitchAge: Infinity,
  slack: 0,
  onReel: false,
  fingerSlip: false,
  flyCast: null,
  knot: false,
  landing: null,
  landCooldown: 0,
  bite: null,
  liftWas: false,
  poleLift: 0,
});

/** Kalan tunniste kalakannassa: paikka (indeksi) ja sukupolvi. */
export interface FishTag {
  slot: number;
  gen: number;
}

/** Verkosta tulleen kalatunnisteen tarkistus. */
export function isFishTag(v: unknown): v is FishTag {
  const t = v as Partial<FishTag> | null;
  return (
    !!t &&
    Number.isInteger(t.slot) &&
    Number.isInteger(t.gen) &&
    t.slot! >= 0 &&
    t.slot! < 10000 &&
    t.gen! >= 0 &&
    t.gen! < 65536
  );
}

export interface Catch {
  species: SpeciesId;
  name: string;
  weight: number;
  /** Mikä kala saatiin (moninpelissä sama kala voidaan nostaa vain kerran). */
  fish?: FishTag;
}

export interface FishingEvents {
  cast?: number;
  splash?: Vec2;
  home?: boolean;
  /** Kala iski (tärppi); ongella koho lähtee viemään. */
  strike?: boolean;
  /** Onki (#570): kala näykkäisi syöttiä, ja koho nytkähti. */
  nibble?: boolean;
  /** Kala tarttui. */
  hooked?: boolean;
  /** Isku meni ohi (ei vastaiskua ajoissa). */
  missed?: boolean;
  /** Ohi meni iso kala, joka olisi vaatinut nykäisyn (#402). */
  missedTwitch?: boolean;
  /**
   * Ongen ohi (#570): vastaisku näykinnässä (`early`), vienti jäi ilman
   * vastaiskua (`late`) tai koukku ei tarttunut vastaiskusta (`set`).
   */
  missedPole?: 'early' | 'late' | 'set';
  /** Kala irtosi väsytyksessä. */
  escaped?: boolean;
  /** Kala hyppäsi väsytyksessä (kirjolohi, säyne, taimen). */
  jumped?: boolean;
  /** Siima katkesi. */
  lineBroken?: boolean;
  /** Hauki katkaisi siiman hampaillaan (ei peruketta). */
  bitOff?: boolean;
  /** Varusteet vaihdettiin. */
  tackleChanged?: boolean;
  /** Viehe tarttui pohjaan / irtosi / jäi pohjaan (siima katkesi). */
  snagged?: boolean;
  unsnagged?: boolean;
  /** Viehe keräsi rikkaa uposkasvustosta. */
  fouled?: boolean;
  /** Jigi kolahti kivikkopohjaan (ääni). */
  rattle?: boolean;
  /** Virveli: vapaa nykäistiin, ja viehe pomppasi (#363). */
  twitch?: boolean;
  lureLost?: boolean;
  /** Viehe juuttui maalle tai laiturille. */
  stuck?: boolean;
  /** Perho: löysä siima on kelalla. */
  onReel?: boolean;
  /** Perho: liian iso löysä sotkeutui heitossa, ja heitto jäi lyhyeksi. */
  flyTangle?: boolean;
  /** Perho: popperi pulpahti vedettäessä. */
  pop?: boolean;
  /** Perhoheiton tapahtumat (#235). */
  flyCast?: FlyCastEvents;
  /** Perho: vedessä on liikaa siimaa heiton nostoon. */
  pickupFar?: boolean;
  /** Pelaaja katkaisi siiman maalle juuttuneen vieheen takia. */
  lineCut?: boolean;
  /** Nosto (#366): väsytetty kala nousi pintaan nostettavaksi. */
  surfaced?: boolean;
  /** Nosto: kala riuhtaisee viimeisen kerran. */
  lunged?: boolean;
  /** Kala nousi kyytiin (näkymän nostoanimaatio): miten ja mistä. */
  landed?: { by: 'swing' | 'hand' | 'net'; at: Vec2 };
  caught?: Catch;
}

/** Pohjaan tarttuminen kivikossa ja kaatuneen puun oksissa. */
export const SNAG = {
  /**
   * Todennäköisyys sekunnissa, kun liikkuva viehe hipoo pohjaa rakenteen
   * kohdalla (kertoimena vaikeustason snagRate).
   */
  rate: 0.9,
  /** Kuinka lähellä pohjaa (m) viehe voi tarttua. */
  nearBottom: 0.35,
  /** Irrotusyrityksen kesto (s); onnistuminen riippuu vaikeustasosta (snagFreeChance). */
  pullTime: 1.2,
  /** Tartuntariskin kerroin rakenteittain; kasvusto vie viehettä vain harvoin. */
  kindRisk: {
    rocks: 1,
    tree: 1.2,
    reeds: 1,
    dropoff: 0,
    boulder: 1.5,
    brush: 1.6,
    weed: 0.12,
  } satisfies Record<Structure['kind'], number>,
  /** Liejupohjaa laahaavan jigin kevyt tartunta (todennäköisyys sekunnissa). */
  mudRate: 0.15,
  /** Kuinka paljon ruohosuoja auttaa rakenteittain (1 = täysi suoja). */
  guardHelp: {
    rocks: 0.5,
    boulder: 0.5,
  } as Partial<Record<Structure['kind'], number>>,
  /** Ruohosuoja heikentää iskun tarttumista: kerroin = 1 − hookLoss · suoja. */
  hookLoss: 0.3,
} as const;

/** Uposkasvustot (#226). */
export const WEED = {
  /** Todennäköisyys sekunnissa täysin tiheässä kasvustossa, että viehe kerää rikkaa. */
  foulRate: 1.5,
} as const;

/** Kivikkopohjassa jigi kolisee (kertaa sekunnissa pohjaa laahatessa). */
const RATTLE_RATE = 2.5;

/** Perhokalastus (#234): uitto siimakädellä vedoin, väsytys sormin tai kelalta. */
export const FLY = {
  /** Nopein veto (m/s): hiiren nopeampi liike ei vedä enempää. */
  maxStripSpeed: 3.5,
  /** Tasainen veto välilyönnillä tai VEDÄ-napilla (m/s). */
  steadyStrip: 0.9,
  /** Avoimen siimakäden kitka (kg): kala vie siimaa sormien läpi. */
  fingerDrag: 0.5,
  /** Löysän siiman kelausnopeus kelalle (m/s). */
  reelSlackSpeed: 4,
  /**
   * Heitossa ammutaan löysä siima. Heiton yli jäävä löysä (m) sotkeutuu
   * herkemmin: tämän ylittävästä osasta riski kasvaa.
   */
  safeSlack: 5,
  slackPerTangle: 30,
  /** Sotkeutunut heitto jää tähän osaan. */
  tangledCast: 0.4,
  /** Vapaa nostamalla hauen kova suu ei aina pistä (realistinen). */
  liftHookChance: 0.6,
  /** Popperi pulpahtaa, kun veto alkaa. */
  popSpeed: 0.3,
} as const;

/**
 * Nosto väsytyksen lopuksi (#366). Jokainen kala nostetaan omalla
 * painalluksella: pienin kokoluokka heilautetaan kyytiin, isommat nostetaan
 * käsin ja suurimmat haaviin. Voimissaan oleva kala voi riuhtaista viimeisen
 * kerran, ja nosto juuri silloin voi päästää sen irti.
 */
export const LANDING = {
  /** Kokoluokasta (`sizeClass`) alkaen nostetaan käsin; pienemmät heilautetaan kyytiin. */
  handSize: 1,
  /** Kokoluokasta alkaen haaviin (suurkala ja jättikala). */
  netSize: 3,
  /** Pintaan noussut kala on näin kauan rauhallinen (s). */
  calm: 0.6,
  /** Riuhtaisun alku (roiske) ennen kuin kala syöksyy pois (s). */
  lungeTime: 0.7,
  /** Riuhtaisun jälkeen kalaa ei voi nostaa näin kauan (s). */
  cooldown: 1.5,
  /** Pinnassa lepäävä kala toipuu (voimia sekunnissa): odottelu kostautuu. */
  recover: 0.03,
} as const;

/**
 * Miten kala nostetaan kyytiin (#366): pieni heilautetaan siimasta, keskikokoinen
 * nostetaan käsin ja iso haaviin. Lajista ja painosta, joten muiden kuvassa
 * nosto näkyy samana kuin kalastajalla (#813).
 */
export function landingBy(
  species: SpeciesId,
  weight: number,
): NonNullable<FishingEvents['landed']>['by'] {
  const size = sizeClass(species, weight);
  return size >= LANDING.netSize ? 'net' : size < LANDING.handSize ? 'swing' : 'hand';
}

export const FIGHT = {
  /**
   * Kala nostetaan, kun se on näin lähellä nostopaikkaa ja pinnassa: virvelin
   * kärkeä, ongella samaa kohtaa renkaan edessä (#805).
   */
  landDistance: 2.2,
  landDepth: 1,
  /** Kalan vastus vedettäessä: kg per kg kalaa ja per (m/s)². */
  bodyDrag: 0.3,
  /** Siimaa ei voi kelata tätä lyhyemmäksi kalan ollessa kiinni. */
  minLine: 1.2,
} as const;

/** Vieheen tiedot kalojen tekoälylle. */
export function lureInfo(s: FishingState, ctx: FishingContext): LureInfo | null {
  if (s.stage !== 'water' || s.onLand) return null;
  return {
    pos: s.lure,
    depth: s.depth,
    speed: s.lureSpeed,
    fishable: s.hookedId === null,
    // Ongen kärki on kohon lähellä, joten kala säikkyy kalastajaa itseään.
    tip: isPole(s.tackle) ? { ...ctx.tubePos } : tackleTip(s.tackle, ctx.tubePos, ctx.heading),
    // Jään alla kala ei näe kalastajaa (#140).
    ...(isIce(s.tackle) && { covered: true }),
    tackle: s.tackle,
    fouled: s.fouled,
    snagged: s.snag !== null,
    pause: s.stillTime,
    twitch: s.twitchAge,
  };
}

/** Heiton suunta: hiiren suunta renkaasta, rajattuna kalastajan ulottuville. */
export function castAngle(ctx: FishingContext, aim: Vec2, tackle?: Tackle): number {
  const tip = tackleTip(tackle, ctx.tubePos, ctx.heading);
  return clampCastAngle(Math.atan2(aim.y - tip.y, aim.x - tip.x), ctx.heading);
}

/** Etenee yhden askeleen. Muokkaa tilaa paikallaan ja palauttaa askeleen tapahtumat. */
export function stepFishing(
  s: FishingState,
  input: FishingInput,
  ctx: FishingContext,
  dt: number,
): FishingEvents {
  const events: FishingEvents = {};
  if (input.dragDelta) {
    s.drag = Math.max(
      REEL.minDrag,
      Math.min(REEL.maxDrag, s.drag + Math.sign(input.dragDelta) * REEL.dragStep),
    );
  }
  if (input.gear !== undefined) setGear(s, input.gear);
  if (input.tackle && (s.stage === 'idle' || s.stage === 'charging')) {
    // Virveliin vaihdettaessa perhon löysä siima kelataan pois.
    if (input.tackle.method !== s.tackle.method) s.slack = 0;
    s.tackle = { ...input.tackle };
    events.tackleChanged = true;
  }
  const tip = tackleTip(s.tackle, ctx.tubePos, ctx.heading);
  s.dragSlipping = false;
  s.fingerSlip = false;
  if (isIce(s.tackle)) {
    stepIce(s, input, ctx, tip, events, dt);
    return events;
  }

  switch (s.stage) {
    case 'idle':
      s.lure = tip;
      s.depth = 0;
      s.lineLength = 0;
      s.tension = 0;
      s.lureSpeed = 0;
      if (input.startFlyCast && isFly(s.tackle)) beginFlyCast(s, FLY_CAST.startAerial, false);
      else if (!input.castHeld) s.needRelease = false;
      else if (!s.needRelease) {
        s.stage = 'charging';
        s.charge = 0;
      }
      break;

    case 'charging':
      s.lure = tip;
      if (input.cancel) {
        s.stage = 'idle';
        break;
      }
      if (input.castHeld) {
        s.charge += dt;
        break;
      }
      s.power = chargePower(s.charge);
      s.flight = launchLure(
        tip,
        castAngle(ctx, input.aim, s.tackle),
        s.power,
        tackleCastFactor(s.tackle) * shootSlack(s, ctx, tip, input.aim, events),
      );
      if (isPole(s.tackle)) s.flight.height = POLE.tipHeight;
      s.stage = 'flight';
      s.onReel = false;
      events.cast = s.power;
      break;

    case 'casting':
      stepCasting(s, input, ctx, tip, events, dt);
      break;

    case 'flight': {
      const f = s.flight!;
      let landed = stepFlight(f, dt, ctx.wind);
      // Ongen siima on vavan mittainen: koho putoaa, kun siima loppuu.
      const out = distance(tip, f.pos);
      if (isPole(s.tackle) && out >= POLE.line) {
        f.pos = {
          x: tip.x + ((f.pos.x - tip.x) / out) * POLE.line,
          y: tip.y + ((f.pos.y - tip.y) / out) * POLE.line,
        };
        landed = true;
      }
      s.lure = { ...f.pos };
      s.lineLength = Math.min(REEL.spool, f.travelled);
      straightenLine(s.line, tip, s.lure);
      if (landed) {
        s.flight = null;
        s.stage = 'water';
        // Laiturit ovat vesialueessa saarina, joten nekin ovat "maata".
        s.onLand = !ctx.isWater(s.lure);
        s.depth = 0;
        s.lineLength = isPole(s.tackle)
          ? Math.min(POLE.line, distance(tip, s.lure))
          : Math.min(REEL.spool, distance(tip, s.lure) * (1 + REEL.landingSlack));
        // Heiton jälkeen pohjassa pysynyt nappi ei ole vastaisku.
        s.liftWas = true;
        if (s.onLand) events.stuck = true;
        else events.splash = { ...s.lure };
      }
      break;
    }

    case 'water': {
      if (isPole(s.tackle)) {
        stepPole(s, input, ctx, tip, events, dt);
        break;
      }
      const fish = ctx.fish;
      const hooked =
        s.hookedId !== null && fish ? fish.pop.fish.find((f) => f.id === s.hookedId) : undefined;
      const minLine = hooked ? FIGHT.minLine : 0;
      // Perhoa ei kelata: siimakäsi vetää siimaa renkaan eteen, kunnes löysät kelataan.
      const hand = handLine(s);
      const free = !hooked && s.struckId === null && s.snag === null && !s.onLand;
      if (input.startFlyCast && hand && free) {
        if (s.lineLength > FLY_CAST.pickupMax) events.pickupFar = true;
        else {
          beginFlyCast(s, s.lineLength, true);
          break;
        }
      }
      let reeling: boolean;
      if (hand) {
        const strip = Math.max(0, Math.min(input.strip ?? 0, FLY.maxStripSpeed * dt));
        const before = s.lineLength;
        s.lineLength = Math.max(minLine, s.lineLength - strip);
        s.slack += before - s.lineLength;
        reeling = strip > 0 && !input.cancel;
        if (
          reeling &&
          baitOf(s.tackle).surface &&
          s.lureSpeed < FLY.popSpeed &&
          strip / dt >= FLY.popSpeed
        )
          events.pop = true;
        if (input.reelSlack) {
          s.slack = Math.max(0, s.slack - FLY.reelSlackSpeed * dt);
          if (s.slack === 0) {
            s.onReel = true;
            events.onReel = true;
          }
        }
      } else {
        reeling = input.reel && !input.cancel;
        if (reeling) s.lineLength = Math.max(minLine, s.lineLength - REEL.gears[s.gear]! * dt);
      }
      // Nykäisy pomppauttaa vapaata viehettä ja toimii virvelissä vastaiskuna.
      const twitch = input.twitch === true && !hand && !hooked && s.snag === null && !s.onLand;
      s.twitchAge += dt;
      if (twitch && s.twitchAge >= TWITCH.cooldown && s.struckId === null)
        twitchLure(s, tip, events);
      // Vastaisku: kelaus tai perhossa siimakäden veto; vavan nosto pistää huonommin.
      // Virvelissä iso kala tarttuu vain nykäisyyn (#402).
      const set = reeling || (hand && input.rodLift === true) || twitch;
      const setChance = hand && !reeling ? FLY.liftHookChance : 1;

      if (fish && s.struckId === null && !hooked && fish.strike !== undefined) {
        s.struckId = fish.strike;
        s.strikeAge = 0;
        s.strikeBig =
          !hand &&
          needsTwitch(
            fish.pop.fish.find((f) => f.id === s.struckId),
            fish.diff,
          );
        events.strike = true;
      }
      if (fish && s.struckId !== null)
        resolveStrike(s, s.strikeBig ? twitch : set, setChance, twitch, fish, events, dt);

      if (s.onLand) {
        holdStuck(s, tip, reeling, input.cut === true, events, holdForce(s, input));
        if (s.stage !== 'water') break;
      } else if (hooked && fish) {
        fight(s, hooked, tip, ctx, fish, events, dt, holdForce(s, input), input.land === true);
      } else if (s.snag !== null) {
        pullSnag(s, tip, reeling, fish, events, dt, holdForce(s, input));
        if (s.stage !== 'water') break;
      } else {
        pullLure(s, tip, dt, holdForce(s, input));
        const lure = baitOf(s.tackle);
        const rate = lure.sinkRate - lure.lift * s.lureSpeed;
        // Vaappu sukeltaa vain lippansa syvyyteen; syvemmältä se ei kelatessa painu.
        const bottom = ctx.depthAt(s.lure);
        const limit = Math.min(bottom, Math.max(lure.maxDepth, s.depth));
        s.depth = Math.max(0, Math.min(limit, s.depth + rate * dt));
        if (s.lureSpeed > 0.05 && s.struckId === null && fish)
          touchBottom(s, ctx, bottom, fish, events, dt);
      }
      s.stillTime = s.lureSpeed < 0.05 ? s.stillTime + dt : 0;
      stepLine(s.line, tip, s.lure, s.lineLength, dt, { x: 0.15, y: 0.1 });

      if (s.hookedId === null && distance(s.lure, tip) <= LURE.homeDistance) {
        resetFishing(s);
        if (s.gear === REEL.fastGear) s.gear = s.gearBeforeFast;
        events.home = true;
      }
      break;
    }
  }
  return events;
}

/**
 * Vavan nykäisy (#363): viehe pomppaa ylös ja kohti kalastajaa, minkä
 * jälkeen se vajoaa löysällä siimalla. Kevyt jigi nousee enemmän kuin raskas.
 */
export const TWITCH = {
  /** Nousu (m) vieheellä, joka vajoaa 0,8 m/s (10 g jigi). */
  lift: 0.7,
  /** Vieheen siirtymä kohti vavan kärkeä (m). */
  pull: 0.5,
  /** Uusi nykäisy aikaisintaan näin pian (s). */
  cooldown: 0.4,
} as const;

function twitchLure(s: FishingState, tip: Vec2, events: FishingEvents): void {
  const bait = baitOf(s.tackle);
  const lift = TWITCH.lift * Math.sqrt(0.8 / Math.max(0.3, bait.sinkRate));
  s.depth = Math.max(0, s.depth - lift);
  const d = distance(s.lure, tip);
  const move = Math.min(TWITCH.pull, Math.max(0, d - LURE.homeDistance));
  if (d > 0) {
    s.lure = {
      x: s.lure.x + ((tip.x - s.lure.x) / d) * move,
      y: s.lure.y + ((tip.y - s.lure.y) / d) * move,
    };
    s.lineLength = Math.min(s.lineLength, distance(s.lure, tip));
  }
  s.twitchAge = 0;
  s.stillTime = 0;
  events.twitch = true;
}

/** Vaihtaa kelan vaihteen; pikakelaus uudestaan valittuna palaa edelliseen. */
function setGear(s: FishingState, gear: number): void {
  const next = Math.max(0, Math.min(REEL.gears.length - 1, gear));
  if (next === REEL.fastGear) {
    if (s.gear === REEL.fastGear) {
      s.gear = s.gearBeforeFast;
      return;
    }
    s.gearBeforeFast = s.gear;
  }
  s.gear = next;
}

/** Siiman kestävyys (kg): tuulisolmu heikentää perhon siimaa. */
export const lineStrength = (s: FishingState) =>
  breakingStrength(s.tackle) * (s.knot ? FLY_CAST.knotStrength : 1);

/** Perhoheitto alkaa: siima nousee ilmaan, ja perho on vavan kärjen luona. */
function beginFlyCast(s: FishingState, aerial: number, inWater: boolean): void {
  s.stage = 'casting';
  s.flyCast = createFlyCast(aerial, inWater);
  s.onReel = false;
  s.stillTime = 0;
}

/**
 * Perhoheiton askel: vapa heiluu, ja kun siima laskeutuu eteen, perho on
 * vedessä heiton suunnassa. Tuuli siirtää perhoa, leveää silmukkaa enemmän.
 */
function stepCasting(
  s: FishingState,
  input: FishingInput,
  ctx: FishingContext,
  tip: Vec2,
  events: FishingEvents,
  dt: number,
): void {
  const c = s.flyCast!;
  s.lure = tip;
  s.depth = 0;
  s.tension = 0;
  s.lureSpeed = 0;
  if (input.cancel && c.phase !== 'stroke') {
    // Heitto keskeytetään: siima vedetään renkaan eteen löysäksi.
    s.slack += c.aerial;
    resetFishing(s);
    return;
  }
  const fish = ctx.fish;
  const heading = ctx.heading + c.aim;
  const behind = (d: number) => ({
    x: tip.x - Math.cos(heading) * d,
    y: tip.y - Math.sin(heading) * d,
  });
  const wind = ctx.wind ?? { x: 0, y: 0 };
  const ev = stepFlyCast(
    c,
    input.flyCast ?? { rod: 0, grip: true },
    {
      assist: (fish?.diff ?? DIFFICULTIES.normal).flyCast,
      power: tackleCastFactor(s.tackle) / FLY_CAST_FACTOR,
      blockedBehind: (d) => {
        const p = behind(d);
        return !ctx.isWater(p) || ctx.reedsAt?.(p) === true;
      },
      // Oikea käsi: tuuli oikealta puhaltaa vasemmalle (x itään, y pohjoiseen).
      sideWind: -wind.x * Math.sin(ctx.heading) + wind.y * Math.cos(ctx.heading),
      random: () => fish?.rng.next() ?? 1,
    },
    dt,
  );
  s.lineLength = c.aerial;
  // Siimakädestä luistava siima tulee ensin löysästä, sitten kelalta.
  if (ev.slipped) s.slack = Math.max(0, s.slack - ev.slipped);
  if (ev.knot) s.knot = true;
  if (Object.keys(ev).length > 0) events.flyCast = ev;
  if (ev.flyLost) {
    events.lureLost = true;
    resetFishing(s);
    return;
  }
  const landed = ev.landed;
  if (!landed) return;
  const angle = clampCastAngle(ctx.heading + landed.aim, ctx.heading);
  const drift = (landed.wide ? 0.5 : 0.25) / rodPower(s.tackle);
  s.lure = {
    x: tip.x + Math.cos(angle) * landed.distance + wind.x * drift,
    y: tip.y + Math.sin(angle) * landed.distance + wind.y * drift,
  };
  s.flyCast = null;
  s.stage = 'water';
  s.onLand = !ctx.isWater(s.lure);
  s.lineLength = Math.min(REEL.spool, distance(tip, s.lure) * (1 + REEL.landingSlack));
  straightenLine(s.line, tip, s.lure);
  if (s.onLand) events.stuck = true;
  else events.splash = { ...s.lure };
}

/** Perhon siima on siimakädessä (ei vielä kelalla). */
const handLine = (s: FishingState) => isFly(s.tackle) && !s.onReel;

/**
 * Voima (kg), jolla siima pidetään: kelan jarru, tai perhossa siimakäsi.
 * Puristettu siima ei anna periksi ja voi katketa; avoimesta kädestä siima
 * luistaa sormien läpi.
 */
export function holdForce(s: FishingState, input: Pick<FishingInput, 'lineHand'>): number {
  if (!handLine(s)) return s.drag;
  return input.lineHand ? Infinity : FLY.fingerDrag;
}

/**
 * Perhoheitto ampuu renkaan eteen kertyneen löysän siiman. Heiton yli jäävä
 * löysä jää renkaan eteen ja voi sotkeutua (ei helpolla): sotkeutunut heitto
 * jää lyhyeksi. Palauttaa heiton kertoimen.
 */
function shootSlack(
  s: FishingState,
  ctx: FishingContext,
  tip: Vec2,
  aim: Vec2,
  events: FishingEvents,
): number {
  if (!isFly(s.tackle)) return 1;
  const reach = distance(tip, aim);
  const excess = Math.max(0, s.slack - Math.max(reach, 10));
  s.slack = excess;
  const fish = ctx.fish;
  if (!fish || fish.diff.autoHook) return 1;
  const risk = Math.min(0.6, Math.max(0, excess - FLY.safeSlack) / FLY.slackPerTangle);
  if (risk <= 0 || fish.rng.next() >= risk) return 1;
  events.flyTangle = true;
  return FLY.tangledCast;
}

/**
 * Liikkuva viehe rakenteen kohdalla tai pohjassa: tarttuu kiveen, oksiin tai
 * risukkoon, kerää rikkaa kasvustosta, tarttuu kevyesti liejuun tai kolisee
 * kivikossa. Kivet, kasvustot ja risukot kohoavat pohjasta korkeutensa verran;
 * kaislikon varret ulottuvat pintaan asti.
 */
function touchBottom(
  s: FishingState,
  ctx: FishingContext,
  bottom: number,
  fish: NonNullable<FishingContext['fish']>,
  events: FishingEvents,
  dt: number,
): void {
  const { rng } = fish;
  const often = fish.diff.snagRate;
  const lure = baitOf(s.tackle);
  const structure = ctx.structureAt?.(s.lure);
  if (structure) {
    const top = bottom - (structure.height ?? 0) - SNAG.nearBottom;
    if (structure.kind === 'reeds' || s.depth >= top) {
      const density = structure.density ?? 1;
      // Ruohosuoja (#364) auttaa täysin kasvillisuudessa ja risuissa, kivissä vähemmän.
      // Lanka ja keinuva lapa ohjaavat kasvit ohi, joten rikkaa kertyy vain harvoin.
      const guard = lure.weedGuard * (SNAG.guardHelp[structure.kind] ?? 1);
      if (
        structure.kind === 'weed' &&
        !s.fouled &&
        rng.chance(WEED.foulRate * density * often * (1 - guard) ** 2, dt)
      ) {
        s.fouled = true;
        events.fouled = true;
      }
      // Kasvusto tarttuu vain tiheänä; tavallisen vieheen muoto ei siinä auta.
      const risk =
        SNAG.kindRisk[structure.kind] *
        (structure.kind === 'weed' ? density * density : lure.snagRisk) *
        (1 - guard);
      if (risk > 0 && rng.chance(SNAG.rate * risk * often, dt)) {
        snagLure(s, false, events);
        return;
      }
    }
  }
  if (s.depth < bottom - 0.05 || !ctx.bottomTypeAt || isFly(s.tackle) || s.tackle.lure !== 'jig')
    return;
  const floor = ctx.bottomTypeAt(s.lure);
  if (floor === 'mud' && rng.chance(SNAG.mudRate * often, dt)) snagLure(s, true, events);
  else if (floor === 'rock' && rng.chance(RATTLE_RATE, dt)) events.rattle = true;
}

function snagLure(s: FishingState, soft: boolean, events: FishingEvents): void {
  s.snag = 0;
  s.softSnag = soft;
  s.lureSpeed = 0;
  events.snagged = true;
}

/**
 * Siima vetää viehettä kohti vavan kärkeä, jos se on kireällä. Jos vieheen
 * vastus ylittäisi jarrun, jarru luistaa ja kela antaa siimaa.
 */
function pullLure(s: FishingState, tip: Vec2, dt: number, hold: number): void {
  const d = distance(s.lure, tip);
  const over = d - s.lineLength;
  if (over <= 0 || d === 0) {
    s.tension = 0;
    s.lureSpeed = 0;
    return;
  }
  let speed = over / dt;
  const water = Math.min(speed, LURE.planeSpeed);
  // Syvän vaapun iso lippa vetää raskaammin (#363).
  const coeff = LURE.dragCoeff * baitOf(s.tackle).drag;
  let tension = LURE.dragBase + coeff * water * water;
  if (tension > hold) {
    // Nopeus, jolla vastus on täsmälleen jarrun suuruinen.
    speed = Math.sqrt(Math.max(0, hold - LURE.dragBase) / coeff);
    tension = hold;
    s.dragSlipping = true;
  }
  const move = Math.min(over, speed * dt);
  s.lure = {
    x: s.lure.x + ((tip.x - s.lure.x) / d) * move,
    y: s.lure.y + ((tip.y - s.lure.y) / d) * move,
  };
  s.lineLength = Math.min(REEL.spool, distance(s.lure, tip));
  s.tension = tension;
  s.lureSpeed = move / dt;
}

/**
 * Maalle tai laiturille juuttunut viehe ei irtoa: kelaaminen vain kiristää
 * siiman, ja ainoa keino on katkaista siima (viehe jää maalle).
 */
function holdStuck(
  s: FishingState,
  tip: Vec2,
  reeling: boolean,
  cut: boolean,
  events: FishingEvents,
  hold: number,
): void {
  s.lureSpeed = 0;
  s.lineLength = Math.max(s.lineLength, distance(s.lure, tip));
  s.tension = reeling ? pullTension(s, hold) : 0;
  if (!cut) return;
  events.lineCut = true;
  events.lureLost = true;
  resetFishing(s);
}

/**
 * Pohjaan tarttunut viehe: kelaaminen kiristää siiman jarrun voimalla ja
 * hetken vedon jälkeen viehe joko irtoaa tai siima katkeaa ja viehe jää pohjaan.
 */
function pullSnag(
  s: FishingState,
  tip: Vec2,
  reeling: boolean,
  fish: FishingContext['fish'],
  events: FishingEvents,
  dt: number,
  hold: number,
): void {
  s.lureSpeed = 0;
  // Viehe ei liiku: kelattu siima vain kiristyy (rengas voi silti ajautua kauemmas).
  s.lineLength = Math.max(s.lineLength, distance(s.lure, tip));
  if (!reeling) {
    s.tension = 0;
    return;
  }
  s.tension = pullTension(s, hold);
  s.snag = (s.snag ?? 0) + dt;
  // Liian kireä jarru katkaisee siiman heti; siimakädellä vedetään tunnustellen.
  const snap = fish?.diff.lineCanBreak === true && s.tension > lineStrength(s);
  if (!snap && s.snag < SNAG.pullTime) return;
  const freeChance = (fish?.diff ?? DIFFICULTIES.normal).snagFreeChance;
  if (!snap && (s.softSnag || (fish?.rng.next() ?? 0) < freeChance)) {
    s.snag = null;
    s.softSnag = false;
    events.unsnagged = true;
  } else {
    events.lineBroken = true;
    events.lureLost = true;
    resetFishing(s);
  }
}

/**
 * Jumissa olevan vieheen veto: jarrun voima, tai siimakädellä vedettäessä
 * reilusti alle siiman kestävyyden.
 */
const pullTension = (s: FishingState, hold: number) =>
  Number.isFinite(hold) ? hold : lineStrength(s) * 0.7;

/**
 * Viehe takaisin kelalle (esim. kun palvelin hylkää heiton). Jos kala oli
 * kiinni, `fish` vapauttaa sen: muuten se jäisi jumiin väsytystilaan.
 */
export function resetFishing(s: FishingState, fish?: { pop: FishPopulation; rng: Rng }): void {
  const hooked =
    fish && s.hookedId !== null ? fish.pop.fish.find((f) => f.id === s.hookedId) : null;
  if (hooked?.mode === 'hooked') release(hooked, fish!.rng);
  s.snag = null;
  s.softSnag = false;
  // Kotiin kelattu viehe puhdistetaan rikasta.
  s.fouled = false;
  s.onLand = false;
  s.stage = 'idle';
  s.needRelease = true;
  s.lineLength = 0;
  s.tension = 0;
  s.struckId = null;
  s.hookedId = null;
  s.stillTime = 0;
  s.twitchAge = Infinity;
  s.onReel = false;
  s.flyCast = null;
  s.knot = false;
  s.landing = null;
  s.landCooldown = 0;
  s.bite = null;
  s.poleLift = 0;
}

/**
 * Vaatiiko iskenyt kala virvelissä nykäisyn (#402): kelaus kiristää siiman,
 * mutta pistää koukun vain pieniin kaloihin. Helpolla koukku tarttuu itsestään.
 */
export function needsTwitch(
  f: { species: SpeciesId; weight: number } | undefined,
  diff: DifficultyParams,
): boolean {
  return !!f && !diff.autoHook && sizeClass(f.species, f.weight) > diff.reelHookSize;
}

/**
 * Vavan jäykkyys nykäisyssä (#402): ohi menneiden osuuden kerroin. Hauen
 * kova suu korostaa eroa, joten kevyellä vavalla hauki pääsee useammin irti.
 */
export function rodHookMiss(t: Tackle, species: SpeciesId): number {
  if (isFly(t) || isPole(t) || isIce(t)) return 1;
  const miss = RODS[t.rod].hookMiss;
  return species === 'pike' ? miss * miss : miss;
}

/**
 * Iskun jälkeen: tarttuuko kala (vastaisku = kelaus tai nykäisy ajoissa) vai
 * sylkeekö se vieheen. `set` on tähän kalaan kelpaava vastaisku.
 */
function resolveStrike(
  s: FishingState,
  set: boolean,
  setChance: number,
  twitch: boolean,
  fish: NonNullable<FishingContext['fish']>,
  events: FishingEvents,
  dt: number,
): void {
  const f = fish.pop.fish.find((x) => x.id === s.struckId);
  if (!f || f.mode !== 'struck') {
    s.struckId = null;
    return;
  }
  s.strikeAge += dt;
  const { diff, rng } = fish;
  // Kuhan varovainen napsu: viehe on suussa vain hetken.
  const window = diff.hookWindow * (SPECIES[f.species].behavior.strikeWindow ?? 1);
  if (diff.autoHook || (set && s.strikeAge <= window)) {
    s.struckId = null;
    // Vavan nosto ei pistä hauen kovaan suuhun yhtä varmasti kuin siimakäden veto.
    // Ruohosuojan lanka työntää kalan suuta pois koukusta (#364).
    let chance =
      diff.hookChance *
      (f.species === 'pike' && diff.hookChance < 0.8 ? setChance : 1) *
      (1 - SNAG.hookLoss * baitOf(s.tackle).weedGuard);
    // Nykäisyssä vavan jäykkyys ratkaisee, kuinka hyvin koukku uppoaa.
    if (twitch) chance = 1 - (1 - chance) * rodHookMiss(s.tackle, f.species);
    if (diff.autoHook || rng.next() < Math.min(1, chance)) hookFish(s, f, rng, events);
    else missFish(f, rng, events);
  } else if (s.strikeAge > window) {
    s.struckId = null;
    missFish(f, rng, events);
    if (s.strikeBig) events.missedTwitch = true;
  }
}

/** Koukku tarttui: väsytys alkaa. */
function hookFish(
  s: FishingState,
  f: FishPopulation['fish'][number],
  rng: Rng,
  events: FishingEvents,
): void {
  f.mode = 'hooked';
  f.stamina = 1;
  f.running = true;
  f.timer = rng.range(1, 2.5);
  f.slack = 0;
  s.hookedId = f.id;
  events.hooked = true;
}

/** Isku meni ohi: kala ui pois eikä hetkeen kiinnostu. */
function missFish(f: FishPopulation['fish'][number], rng: Rng, events: FishingEvents): void {
  f.mode = 'roam';
  f.cooldown = rng.range(10, 20);
  events.missed = true;
}

/**
 * Kuinka pystyssä onkivapa on väsytyksessä 0–1 (#805), pehmeästi tasattuna.
 * Ilman kalaa vapa on laskettuna.
 */
export function poleUpright(s: FishingState): number {
  if (!isPole(s.tackle) || s.hookedId === null || s.stage !== 'water') return 0;
  const c = Math.max(0, Math.min(1, s.poleLift));
  return c * c * (3 - 2 * c);
}

/**
 * Ongen kärki väsytyksessä (#805): pystyyn nostetun vavan kärki on lähempänä
 * kalastajaa, pystyssä virvelin kärjen kohdalla. Kala vedetään ja nostetaan
 * tästä kärjestä, joten se pintautuu renkaan edessä kuten virvelillä.
 */
export function poleFightTip(s: FishingState, tubePos: Vec2, heading: number): Vec2 {
  const reach = POLE.reach + (CAST.rodReach - POLE.reach) * poleUpright(s);
  return rodTip(tubePos, heading, reach);
}

/** Vavan kärki, josta siima lähtee: ongen väsytyksessä nostetun vavan kärki. */
export function fishingTip(s: FishingState, tubePos: Vec2, heading: number): Vec2 {
  return poleUpright(s) > 0
    ? poleFightTip(s, tubePos, heading)
    : tackleTip(s.tackle, tubePos, heading);
}

/**
 * Onki (#570) vedessä. Koho pitää syötin säädetyssä syvyydessä (tai pohjalla,
 * jos pohja on matalammalla), eikä siimaa kelata: NOSTA-painallus on
 * vastaisku viennin aikana, ja muulloin se nostaa kohon vedestä. Väsytyksessä
 * pystyyn nostettu vapa lyhentää siimaa ja pitää kalan, ja laskettu vapa
 * antaa kalan vetää siiman mitan verran. Kalastaja voi myös potkia kauemmas.
 */
function stepPole(
  s: FishingState,
  input: FishingInput,
  ctx: FishingContext,
  tip: Vec2,
  events: FishingEvents,
  dt: number,
): void {
  const fish = ctx.fish;
  const held = input.reel && !input.cancel;
  const press = held && !s.liftWas;
  s.liftWas = held;
  s.lureSpeed = 0;
  if (s.onLand) {
    // Rannalle lentänyt koho nousee vavalla irti, tai siiman voi katkaista.
    s.tension = 0;
    if (input.cut) {
      events.lineCut = true;
      events.lureLost = true;
      resetFishing(s);
    } else if (press) liftOut(s, events);
    return;
  }
  const hooked =
    s.hookedId !== null && fish ? fish.pop.fish.find((f) => f.id === s.hookedId) : undefined;
  if (!hooked) s.poleLift = 0;
  if (hooked && fish) {
    if (held) s.lineLength = Math.max(FIGHT.minLine, s.lineLength - POLE.liftSpeed * dt);
    const hold = held || s.lineLength >= POLE.line ? Infinity : POLE.giveForce;
    // Väsytyksen lopussa (lyhyt siima) NOSTA pohjassa vapa nousee pystyyn ja
    // tuo kärjen ja kalan renkaan eteen; laskettu vapa vie kärjen takaisin.
    // Pinnassa odottavaa kalaa nostettaessa vapa on pystyssä (#805).
    const lifting = held && s.lineLength <= POLE.uprightLine;
    const raise = s.landing || lifting ? 1 : held ? 0 : -1;
    s.poleLift = Math.max(0, Math.min(1, s.poleLift + (raise * dt) / POLE.raiseTime));
    const near = poleFightTip(s, ctx.tubePos, ctx.heading);
    // Kala pintautuu renkaan edessä kuten virvelillä, ei kaukaisen kärjen alla,
    // ja nostossa pystyyn nouseva vapa tuo sen siiman mitan päähän kärjestä.
    const landAt = s.landing ? near : rodTip(ctx.tubePos, ctx.heading);
    const reach = s.landing ? Math.min(FIGHT.landDistance, s.lineLength) : FIGHT.landDistance;
    fight(s, hooked, near, ctx, fish, events, dt, hold, input.land === true, landAt, reach);
    if (s.stage !== 'water') return;
    s.lineLength = Math.min(s.lineLength, POLE.line);
    stepLine(s.line, near, s.lure, s.lineLength, dt, { x: 0.15, y: 0.1 });
    return;
  }
  if (fish && s.struckId === null && fish.strike !== undefined) {
    // Tärppi alkaa näykinnällä: koho nytkähtää 1–4 kertaa ennen vientiä.
    s.struckId = fish.strike;
    s.strikeAge = 0;
    const [lo, hi] = POLE.nibbles;
    s.bite = {
      phase: 'nibble',
      left: Math.floor(fish.rng.range(lo, hi + 1)) - 1,
      timer: fish.rng.range(...POLE.nibbleGap),
    };
    events.nibble = true;
  }
  if (fish && s.struckId !== null && s.bite && stepBite(s, s.bite, press, fish, events, dt)) return;
  if (press) {
    liftOut(s, events);
    return;
  }
  pullLure(s, tip, dt, Infinity);
  s.lureSpeed = 0;
  const bottom = ctx.depthAt(s.lure);
  const limit = Math.min(bottom, s.tackle.floatDepth);
  s.depth = Math.min(limit, s.depth + POLE.sinkRate * dt);
  s.stillTime += dt;
  stepLine(s.line, tip, s.lure, s.lineLength, dt, { x: 0.15, y: 0.1 });
  if (distance(s.lure, tip) <= LURE.homeDistance) {
    resetFishing(s);
    events.home = true;
  }
}

/**
 * Ongen tärpin askel. Liian aikainen vastaisku näykinnässä vie syötin kalan
 * suulta, ja koho nousee vedestä. Viennin aikana vastaisku tarttuu kuten
 * virvelissä; jos sitä ei tule, kala hylkää syötin. Helpolla koukku tarttuu
 * itsestään viennin alkaessa. Palauttaa true, kun askel on käsitelty (kala
 * tarttui tai koho nousi vedestä).
 */
function stepBite(
  s: FishingState,
  b: PoleBite,
  press: boolean,
  fish: NonNullable<FishingContext['fish']>,
  events: FishingEvents,
  dt: number,
): boolean {
  const f = fish.pop.fish.find((x) => x.id === s.struckId);
  if (!f || f.mode !== 'struck') {
    s.struckId = null;
    s.bite = null;
    return false;
  }
  const { diff, rng } = fish;
  s.strikeAge += dt;
  b.timer -= dt;
  if (b.phase === 'nibble') {
    if (press && !diff.autoHook) {
      s.struckId = null;
      s.bite = null;
      missFish(f, rng, events);
      events.missedPole = 'early';
      liftOut(s, events);
      return true;
    }
    if (b.timer > 0) return false;
    if (b.left > 0) {
      b.left--;
      b.timer = rng.range(...POLE.nibbleGap);
      events.nibble = true;
      return false;
    }
    b.phase = 'run';
    b.timer = diff.hookWindow * POLE.runWindow * (SPECIES[f.species].behavior.strikeWindow ?? 1);
    events.strike = true;
    if (!diff.autoHook) return false;
  } else if (!press) {
    if (b.timer > 0) return false;
    // Vienti jäi ilman vastaiskua: kala sylkee syötin, ja koho nousee pintaan.
    s.struckId = null;
    s.bite = null;
    missFish(f, rng, events);
    events.missedPole = 'late';
    return false;
  }
  s.struckId = null;
  s.bite = null;
  if (diff.autoHook || rng.next() < diff.hookChance) hookFish(s, f, rng, events);
  else {
    missFish(f, rng, events);
    events.missedPole = 'set';
    liftOut(s, events);
  }
  // Vastaiskun painallus on käytetty: se ei saa enää nostaa kohoa vedestä.
  return true;
}

/** Pilkin lepokohta laskettaessa (m): hieman pohjan yläpuolella. */
export const jigRest = (bottom: number): number =>
  Math.max(Math.min(ICE_ROD.minDepth, bottom), bottom - ICE_ROD.offBottom);

/**
 * Pilkki (#140). Kalastaja seisoo avannon ääressä (`ctx.hole`), ja pilkki kulkee
 * vain pystysuunnassa: `lineLength` on säädetty syvyys ja `depth` pilkin
 * syvyys nyt. Heittonappi laskee pilkin avantoon pohjan tuntumaan. Vedessä
 * lyhyt painallus (tai nykäisy) nostaa pilkkiä ja toimii vastaiskuna, pito
 * kelaa ylös, ja peruutus kelaa pilkin pikakelauksella pois avannosta.
 * Väsytys ja nosto ovat virvelin: kela, jarru ja oma nostopainallus.
 */
function stepIce(
  s: FishingState,
  input: FishingInput,
  ctx: FishingContext,
  tip: Vec2,
  events: FishingEvents,
  dt: number,
): void {
  const hole = ctx.hole ?? null;
  const fish = ctx.fish;
  s.lureSpeed = 0;
  if (s.stage !== 'water') {
    // Pilkki kädessä: avannolla heittonappi laskee sen veteen.
    s.stage = 'idle';
    s.flight = null;
    s.flyCast = null;
    s.lure = tip;
    s.depth = 0;
    s.lineLength = 0;
    s.tension = 0;
    if (!input.castHeld) s.needRelease = false;
    else if (!s.needRelease && hole) {
      s.stage = 'water';
      s.lure = { ...hole };
      s.lineLength = jigRest(ctx.depthAt(hole));
      // Laskun painallus ei ole nykäisy eikä kelausta.
      s.needRelease = true;
      s.liftWas = true;
      s.charge = 0;
      s.twitchAge = Infinity;
      s.stillTime = 0;
      straightenLine(s.line, tip, s.lure);
      events.cast = 0;
      events.splash = { ...hole };
    }
    return;
  }
  if (!hole) {
    // Kalastaja ei ole enää avannolla: pilkki nousee, ja kala pääsee irti.
    const lost = s.hookedId !== null;
    resetFishing(s, fish);
    if (lost) events.escaped = true;
    events.home = true;
    return;
  }
  if (!input.reel && !input.castHeld) s.needRelease = false;
  const held = input.reel && !s.needRelease && !input.cancel;
  const press = held && !s.liftWas;
  s.liftWas = held;
  s.charge = held ? s.charge + dt : 0;
  const tap = press || input.twitch === true;
  straightenLine(s.line, tip, hole);

  const hooked =
    s.hookedId !== null && fish ? fish.pop.fish.find((f) => f.id === s.hookedId) : undefined;
  if (hooked && fish) {
    if (s.gear === REEL.fastGear) s.gear = s.gearBeforeFast;
    if (held) s.lineLength = Math.max(FIGHT.minLine, s.lineLength - ICE_ROD.reelSpeed * dt);
    fight(
      s,
      hooked,
      hole,
      ctx,
      fish,
      events,
      dt,
      s.drag,
      input.land === true,
      hole,
      ICE_ROD.landReach,
      true,
    );
    // Avannosta kala nostetaan käsin, isokin: haavi ei mahdu avantoon.
    if (s.landing) s.landing.net = false;
    if (events.landed?.by === 'net') events.landed.by = 'hand';
    return;
  }

  const bottom = ctx.depthAt(hole);
  const jig = ICE_LURES[s.tackle.iceLure];
  if (input.jigDepth) {
    const want = s.lineLength + Math.sign(input.jigDepth) * ICE_ROD.depthStep;
    s.lineLength = Math.max(Math.min(ICE_ROD.minDepth, bottom), want);
  }
  s.lineLength = Math.min(bottom, s.lineLength);
  // Peruutus kelaa pilkin pois avannosta pikakelauksella, vaikka nappi päästetään.
  if (input.cancel && s.gear !== REEL.fastGear) {
    s.gearBeforeFast = s.gear;
    s.gear = REEL.fastGear;
  }
  const fast = s.gear === REEL.fastGear;
  if (fast || (held && s.charge >= ICE_ROD.holdTime)) {
    s.lineLength -= (fast ? ICE_ROD.fastReel : ICE_ROD.reelSpeed) * dt;
    s.depth = Math.min(s.depth, Math.max(0, s.lineLength));
    s.stillTime = 0;
    if (s.lineLength <= (fast ? 0 : ICE_ROD.minDepth - ICE_ROD.depthStep)) {
      liftJig(s, fish, events);
      return;
    }
  }
  s.twitchAge += dt;
  if (tap && !fast && s.struckId === null && s.twitchAge >= ICE_ROD.twitchCooldown) {
    // Nykäisy nostaa pilkkiä; pohjasta nostettu pilkki kopauttaa kivikkoa.
    if (s.depth >= bottom - 0.05 && ctx.bottomTypeAt?.(hole) === 'rock') events.rattle = true;
    s.depth = Math.max(0, s.depth - jig.lift);
    s.twitchAge = 0;
    s.stillTime = 0;
    events.twitch = true;
  }
  if (fish && s.struckId === null && fish.strike !== undefined) {
    s.struckId = fish.strike;
    s.strikeAge = 0;
    s.strikeBig = false;
    events.strike = true;
  }
  if (fish && s.struckId !== null) {
    resolveStrike(s, tap, 1, false, fish, events, dt);
    // Väsytys alkaa kalan syvyydestä siima kireänä. Matalastakaan kala ei
    // nouse avantoon saman tien: se ehtii ensin riuhtaista.
    if (s.hookedId !== null) {
      s.lineLength = Math.max(FIGHT.minLine, s.depth);
      s.landCooldown = LANDING.cooldown;
      if (s.gear === REEL.fastGear) s.gear = s.gearBeforeFast;
      // Avannon alla riuhtova kala hiljentää parven hetkeksi.
      hookSpook(fish.pop, hole, fish.rng);
      return;
    }
  }
  // Nykäisyn jälkeen pilkki palaa paikalleen `settle` sekunnissa, muuten se vajoaa.
  const rest = Math.max(0, s.lineLength);
  const sink = s.twitchAge < jig.settle ? jig.lift / jig.settle : jig.sinkRate;
  if (s.depth < rest - 1e-3) {
    s.depth = Math.min(rest, s.depth + sink * dt);
    s.stillTime = 0;
  } else {
    s.depth = rest;
    s.stillTime += dt;
  }
  s.tension = 0;
}

/** Pilkki nousee avannosta: valmis siirtymään tai laskemaan uudelleen. */
function liftJig(s: FishingState, fish: FishingContext['fish'], events: FishingEvents): void {
  const fast = s.gear === REEL.fastGear;
  resetFishing(s, fish);
  if (fast) s.gear = s.gearBeforeFast;
  events.home = true;
}

/** Ongen koho nostetaan vedestä: valmis uuteen heittoon. */
function liftOut(s: FishingState, events: FishingEvents): void {
  resetFishing(s);
  events.home = true;
}

/** Väsytys: kala ui ja vetää, siima ja jarru rajoittavat, kelaus tuo lähemmäs. */
function fight(
  s: FishingState,
  f: FishPopulation['fish'][number],
  tip: Vec2,
  ctx: FishingContext,
  fish: NonNullable<FishingContext['fish']>,
  events: FishingEvents,
  dt: number,
  hold: number,
  land: boolean,
  /** Nostopaikka: kala nostetaan, kun se on tämän lähellä (oletuksena kärki). */
  landAt: Vec2 = tip,
  /** Nostossa kala pysyy näin lähellä nostopaikkaa (m). */
  landReach: number = FIGHT.landDistance,
  /**
   * Pilkki (#140): siima kulkee avannosta suoraan alas, joten kireys lasketaan
   * kalan etäisyydestä avannon suulta syvyys mukaan lukien ja kelaus nostaa
   * kalaa. Muuten siima on vaakasuora ja syvyys seuraa sen pituutta.
   */
  vertical = false,
): void {
  const { diff, rng } = fish;
  const world = { isWater: ctx.isWater, depthAt: ctx.depthAt };
  if (s.landing) {
    stepLanding(s, f, landAt, fish, world, events, dt, land, landReach);
    return;
  }
  s.landCooldown = Math.max(0, s.landCooldown - dt);
  const res = stepHookedFish(f, tip, s.tension, world, diff, rng, dt, rodPower(s.tackle));

  const speed = res.outSpeed;
  let next = {
    x: f.pos.x + Math.cos(f.heading) * Math.abs(speed) * dt,
    y: f.pos.y + Math.sin(f.heading) * Math.abs(speed) * dt,
  };
  if (!ctx.isWater(next)) {
    f.heading += Math.PI / 2;
    next = { ...f.pos };
  }

  // Kalan veto siiman suuntaan: pakeneva kala vetää täysillä, sivulle uiva vähemmän.
  const away = Math.atan2(f.pos.y - tip.y, f.pos.x - tip.x);
  const outward = Math.max(0.25, Math.cos(f.heading - away));
  let raw = res.pull * outward;

  const d = vertical ? Math.hypot(distance(next, tip), f.depth) : distance(next, tip);
  let tension = 0;
  if (d > s.lineLength) {
    const pulledSpeed = (d - s.lineLength) / dt;
    raw += f.weight * FIGHT.bodyDrag * diff.bodyDrag * (1 + pulledSpeed * pulledSpeed);
    if (raw > hold) {
      // Jarru luistaa (perhossa siima sormien läpi): kala vie siimaa, ensin löysästä.
      if (handLine(s)) {
        s.slack = Math.max(0, s.slack - (d - s.lineLength));
        s.fingerSlip = true;
      }
      s.lineLength = Math.min(REEL.spool, d);
      tension = hold;
      s.dragSlipping = true;
    } else {
      next = {
        x: tip.x + ((next.x - tip.x) / d) * s.lineLength,
        y: tip.y + ((next.y - tip.y) / d) * s.lineLength,
      };
      // Pystysuora siima nostaa kalaa samassa suhteessa kuin tuo sitä avannolle.
      if (vertical) f.depth *= s.lineLength / d;
      tension = raw;
    }
  }
  s.tension = tension;
  f.pos = next;
  // Siiman pituus rajaa syvyyttä: lähelle kelattu kala nousee.
  if (!vertical) f.depth = Math.min(f.depth, s.lineLength * 0.7);
  s.lure = { ...f.pos };
  s.depth = f.depth;
  s.lureSpeed = 0;

  if (diff.lineCanBreak && tension > lineStrength(s)) {
    events.lineBroken = true;
    release(f, rng);
    resetFishing(s);
    return;
  }
  const biteOff = biteOffRate(s.tackle, f.stamina);
  if (diff.lineCanBreak && f.species === 'pike' && biteOff > 0 && rng.chance(biteOff, dt)) {
    events.lineBroken = true;
    events.bitOff = true;
    release(f, rng);
    resetFishing(s);
    return;
  }

  // Hyppivä kala: hypyssä löysälle jäänyt siima päästää koukun irti.
  const jumps = SPECIES[f.species].behavior.jumps ?? 0;
  const jumped = jumps > 0 && f.running && rng.chance(jumps, dt);
  if (jumped) events.jumped = true;
  f.slack = tension > 0.01 ? 0 : f.slack + dt;
  if (f.slack > diff.slackEscape || (jumped && f.slack > 0 && Number.isFinite(diff.slackEscape))) {
    events.escaped = true;
    release(f, rng);
    s.hookedId = null;
    return;
  }

  // Avannolla kala on nostettavissa, kun siima on kelattu loppuun eikä kala vie sitä.
  const near = vertical
    ? s.lineLength <= FIGHT.minLine
    : distance(f.pos, landAt) <= FIGHT.landDistance && f.depth <= FIGHT.landDepth;
  if (near && s.landCooldown === 0) {
    // Pintaan noussut kala odottaa aina erillistä nostopainallusta: pohjassa
    // pidetty kelaus ei nosta pientäkään kalaa.
    s.landing = { age: 0, net: landingBy(f.species, f.weight) === 'net', lunge: 0 };
    events.surfaced = true;
  }
}

/** Kala kyytiin: saalis ja tilalle uusi kala kantaan. */
function landFish(
  s: FishingState,
  f: FishPopulation['fish'][number],
  pop: FishPopulation,
  world: Parameters<typeof spawnFish>[3],
  rng: Rng,
  events: FishingEvents,
  by: NonNullable<FishingEvents['landed']>['by'],
): void {
  const slot = pop.fish.indexOf(f);
  events.landed = { by, at: { ...f.pos } };
  events.caught = {
    species: f.species,
    name: SPECIES[f.species].name,
    weight: f.weight,
    fish: { slot, gen: f.gen },
  };
  replaceFish(pop, slot, world, rng);
  resetFishing(s);
}

/**
 * Nostovaihe (#366): kala lepää pinnassa vavan kärjen edessä. Nosto onnistuu,
 * ellei kala ole riuhtaisemassa; riuhtaisun aikana yritys voi päästää kalan
 * irti (`landing.lungeEscape`). Riuhtaisu vie kalan takaisin väsytykseen.
 * Arvonnat väsytyksen rng:llä kuten hypyt, ei kalakannan arvonnoilla.
 */
function stepLanding(
  s: FishingState,
  f: FishPopulation['fish'][number],
  tip: Vec2,
  fish: NonNullable<FishingContext['fish']>,
  world: Parameters<typeof spawnFish>[3],
  events: FishingEvents,
  dt: number,
  land: boolean,
  reach: number = FIGHT.landDistance,
): void {
  const l = s.landing!;
  const { diff, rng, pop } = fish;
  l.age += dt;
  // Kala pysyy pinnassa kärjen ulottuvilla, vaikka rengas liikkuu.
  const d = distance(f.pos, tip);
  if (d > reach)
    f.pos = {
      x: tip.x + ((f.pos.x - tip.x) / d) * reach,
      y: tip.y + ((f.pos.y - tip.y) / d) * reach,
    };
  f.depth = 0;
  f.slack = 0;
  f.stamina = Math.min(1, f.stamina + LANDING.recover * dt);
  s.lure = { ...f.pos };
  s.depth = 0;
  s.lureSpeed = 0;
  s.tension = 0;
  s.dragSlipping = false;

  if (l.lunge > 0) {
    if (land && rng.next() < diff.landing.lungeEscape) {
      events.escaped = true;
      release(f, rng);
      s.hookedId = null;
      s.landing = null;
      return;
    }
    l.lunge -= dt;
    if (l.lunge <= 0) {
      // Syöksy takaisin väsytykseen: pakoretki poispäin kalastajasta.
      s.landing = null;
      s.landCooldown = LANDING.cooldown;
      f.running = true;
      f.timer = rng.range(0.8, 1.6);
      f.heading = Math.atan2(f.pos.y - tip.y, f.pos.x - tip.x) + rng.normal(0, 0.6);
    }
    return;
  }
  if (land) {
    landFish(s, f, pop, world, rng, events, landingBy(f.species, f.weight));
    return;
  }
  if (l.age > LANDING.calm && rng.chance(diff.landing.lungeRate * f.stamina, dt)) {
    l.lunge = LANDING.lungeTime;
    events.lunged = true;
  }
}

/**
 * Saatu kala poistuu ja järveen ilmestyy uusi saman lajin parven luo (seuraava
 * sukupolvi). Paikka ja paino tulevat kannan siemenestä, joten ne ovat samat
 * kaikilla pelaajilla ja palvelimella.
 */
export function replaceFish(
  pop: FishPopulation,
  slot: number,
  world: Parameters<typeof spawnFish>[3],
  rng: Rng,
): void {
  const f = pop.fish[slot];
  if (!f) return;
  const gen = f.gen + 1;
  const home = fishHome(pop, slot, gen);
  const pos = home ? { ...home } : respawnPoint(pop, f, rng);
  pop.fish[slot] = spawnFish(pop, f.species, pos, world, rng, slot, gen);
}

/**
 * Moninpeli: toinen pelaaja nosti kalan. Jos sama kala on vielä omassa
 * kopiossa, se korvautuu. Palauttaa true, jos kala oli juuri omassa
 * väsytyksessä (silloin oma kalastus nollataan).
 */
export function removeCaughtFish(
  s: FishingState,
  pop: FishPopulation,
  tag: FishTag,
  world: Parameters<typeof spawnFish>[3],
  rng: Rng,
): boolean {
  const f = pop.fish[tag.slot];
  if (!f || f.gen !== tag.gen) return false;
  const mine = s.hookedId === f.id;
  replaceFish(pop, tag.slot, world, rng);
  if (mine) resetFishing(s);
  return mine;
}

function release(f: FishPopulation['fish'][number], rng: Rng) {
  f.mode = 'roam';
  f.cooldown = rng.range(20, 40);
  f.stamina = 1;
}

/** Uusi kala syntyy saman lajin toisen kalan lähelle (parvet ja elinalueet säilyvät). */
function respawnPoint(
  pop: FishPopulation,
  caught: { id: number; species: SpeciesId },
  rng: Rng,
): Vec2 {
  const roaming = pop.fish.filter((x) => x.id !== caught.id && x.mode === 'roam');
  const same = roaming.filter((x) => x.species === caught.species);
  const others = same.length > 0 ? same : roaming;
  const host = others[Math.floor(rng.next() * others.length)];
  return host ? { ...host.pos } : { x: 0, y: 0 };
}

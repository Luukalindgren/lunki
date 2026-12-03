import { CAST, predictLanding, rodTip } from '../fishing/cast';
import { DIFFICULTIES, type Difficulty } from '../fishing/difficulty';
import { stepFishPopulation, type FishConditions, type FishPopulation } from '../fishing/fish';
import {
  REEL,
  createFishing,
  lineStrength,
  lureInfo,
  needsTwitch,
  removeCaughtFish,
  resetFishing,
  stepFishing,
  type FishTag,
  type FishingContext,
  type FishingEvents,
  type FishingState,
} from '../fishing/fishing';
import {
  DEFAULT_TACKLE,
  ICE_LURE_IDS,
  tackleCastFactor,
  type LureId,
  type Tackle,
} from '../fishing/gear';
import { ICE, drillBlock, drillSpook, drillSpot } from '../fishing/ice';
import type { LakeBottom } from '../map/bottom';
import type { WaterBody } from '../map/waterBody';
import type { EmoteId } from '../net/emote';
import { LureStage } from '../net/protocol';
import { SLED_PHYSICS } from '../physics/sled';
import { wrapAngle, type TubeInput, type TubeState } from '../physics/tube';
import { Rng } from '../rng';
import { distance, type Vec2 } from '../vec2';
import { ICE_CRACK, crackOffset, type Crack, type WeakSpot } from '../weather/iceHazards';

/**
 * Bottipelaaja (#624). Botti tuottaa joka askeleella samat syötteet kuin
 * pelaaja: renkaan potkut ja käännökset sekä kalastuksen syötteen, jonka
 * `stepFishing` laskee samalla koodilla kuin pelaajalle. Botti ei siis voi
 * tehdä mitään, mihin pelaaja ei pysty. Sama luokka ajetaan palvelimella
 * (moninpeli) ja laitteella (yksinpeli).
 *
 * Botilla on oma kopionsa kalakannasta kuten jokaisella pelaajalla. Se ei
 * lue kalojen paikkoja: paikan se valitsee kartasta (rannat, rakenteet) ja
 * muista kalastajista. Arvonnat tulevat botin omasta `Rng`:stä, eivät
 * kalakannan arvonnasta.
 *
 * Jäällä (#140, `BotOptions.ice`) sama botti kulkee potkukelkalla, kairaa
 * avannon ison napin syötteellä (`TubeInput.main`, kairauksen laskee isäntä
 * `stepDriller`illä kuten pelaajalle) ja pilkkii siitä. Avannot ovat yhteisiä,
 * joten aloittelija hakeutuu myös muiden kairaamille avannoille.
 */
export const BOT_SKILLS = ['novice', 'regular', 'veteran'] as const;
export type BotSkill = (typeof BOT_SKILLS)[number];
export const isBotSkill = (v: unknown): v is BotSkill =>
  typeof v === 'string' && (BOT_SKILLS as readonly string[]).includes(v);

/** Bottien taito kisan sääntönä: yksi taso tai sekalainen joukko. */
export const BOT_LEVELS = ['mixed', ...BOT_SKILLS] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const isBotLevel = (v: unknown): v is BotLevel =>
  typeof v === 'string' && (BOT_LEVELS as readonly string[]).includes(v);

/** Botin taito tason ja järjestysnumeron mukaan (sekalaisessa joka kolmas kutakin). */
export const botSkillFor = (level: BotLevel, index: number): BotSkill =>
  level === 'mixed' ? BOT_SKILLS[(index + 1) % BOT_SKILLS.length]! : level;

/** Botin tunniste pelaajalistassa alkaa tällä: muuta merkintää ei tarvita. */
export const BOT_ID_PREFIX = 'bot:';
export const isBotId = (id: string): boolean => id.startsWith(BOT_ID_PREFIX);
export const botId = (index: number): string => `${BOT_ID_PREFIX}${index}`;
/** Botin järjestysnumero tunnisteesta. */
export const botIndex = (id: string): number => Number(id.slice(BOT_ID_PREFIX.length)) || 0;

/** Bottien nimet järjestyksessä; pidemmässä listassa nimi saa numeron. */
export const BOT_NAMES = [
  'Ahven-Arska',
  'Hauki-Heikki',
  'Kuha-Kalle',
  'Siika-Sirpa',
  'Lahna-Lasse',
  'Made-Maija',
  'Säyne-Seppo',
  'Kiiski-Kaija',
  'Särki-Sakke',
  'Taimen-Tiina',
  'Muikku-Mauri',
  'Salakka-Salli',
  'Suutari-Simo',
  'Ruutana-Raili',
  'Sorva-Sami',
  'Pasuri-Pirjo',
  'Toutain-Tane',
  'Lohi-Liisa',
  'Nieriä-Niko',
  'Harjus-Hanna',
  'Kuore-Kimmo',
  'Turpa-Tuula',
  'Rapu-Reiska',
  'Simppu-Sini',
  'Mutu-Matti',
  'Vimpa-Ville',
  'Seipi-Seija',
  'Kivennuoliainen',
  'Törö-Tapsa',
  'Nahkiais-Nelli',
  'Karppi-Kake',
  'Monni-Mervi',
] as const;
export const botName = (index: number): string => {
  const base = BOT_NAMES[index % BOT_NAMES.length]!;
  const round = Math.floor(index / BOT_NAMES.length);
  return round === 0 ? base : `${base.slice(0, 13)} ${round + 1}`;
};

/** Bottien vieheet vuorotellen (virveli; perhoheittoa botti ei osaa). */
const BOT_LURES: readonly LureId[] = ['spoon', 'spinner', 'wobbler', 'jig', 'weedless'];
export const botTackle = (index: number): Tackle => ({
  ...DEFAULT_TACKLE,
  lure: BOT_LURES[index % BOT_LURES.length]!,
});
/** Jäällä (#140) boteilla on pilkit vuorotellen. */
export const botIceTackle = (index: number): Tackle => ({
  ...botTackle(index),
  method: 'ice',
  iceLure: ICE_LURE_IDS[index % ICE_LURE_IDS.length]!,
});

interface SkillParams {
  /** Heiton suunnan hajonta (rad) ja voiman vaihteluväli (osuus latauksesta). */
  aimSpread: number;
  power: readonly [number, number];
  /**
   * Viive ennen pinnassa olevan kalan nostoa (s). Vähintään noin sekunti kaikilla
   * taidoilla, jotta muut ja katsoja näkevät kalan pinnassa (#823).
   */
  landDelay: readonly [number, number];
  /** Todennäköisyys, että botti nykäisee ison kalan tärppiin. */
  twitch: number;
  /** Hellittää kelausta, kun siima on katkeamaisillaan. */
  easeOff: boolean;
  /** Odottaa riuhtaisun loppuun ennen nostoa. */
  waitLunge: boolean;
  /** Osuus paikanvalinnoista, joissa botti hakeutuu toisen kalastajan viereen. */
  crowd: number;
  /** Heittoja samasta paikasta ennen paikan vaihtoa. */
  casts: readonly [number, number];
  /** Kelaa vieheen sisään ukkosella. */
  shelter: boolean;
  /** Tauot kelauksessa: todennäköisyys sekunnissa ja kesto (s). */
  pause: number;
  /** Käsimerkin todennäköisyys saaliista ja karkuutuksesta. */
  cheer: number;
  sulk: number;
  /**
   * Pilkillä (#140): nykäisyjen väli (s), vastaiskun viive tärpistä (s) ja
   * kuinka kauan hiljaisella avannolla istutaan ennen uuden kairaamista (s).
   */
  jigBeat: readonly [number, number];
  jigReact: readonly [number, number];
  jigPatience: readonly [number, number];
  /** Kiertää heikon jään laikut ja railot ja väistää repeävää railoa. */
  readsIce: boolean;
  /** Ei kairaa näin matalaan (m): matalassa kairaus säikyttää kalat. */
  minDepth: number;
}

export const BOT_SKILL: Record<BotSkill, SkillParams> = {
  // Aloittelija: heittää minne sattuu, tulee muiden viereen ja sotkee siimoja.
  novice: {
    aimSpread: 1.1,
    power: [0.3, 1],
    landDelay: [1.4, 2.8],
    twitch: 0,
    easeOff: false,
    waitLunge: false,
    crowd: 0.6,
    casts: [2, 4],
    shelter: false,
    pause: 0.12,
    cheer: 0.9,
    sulk: 0.5,
    // Nykii milloin sattuu, huomaa tärpin myöhään ja ajaa heikolle jäälle.
    jigBeat: [0.5, 7],
    jigReact: [0.45, 1.1],
    jigPatience: [30, 200],
    readsIce: false,
    minDepth: 0,
  },
  regular: {
    aimSpread: 0.5,
    power: [0.5, 1],
    landDelay: [1.1, 1.6],
    twitch: 0.5,
    easeOff: true,
    waitLunge: false,
    crowd: 0.15,
    casts: [4, 7],
    shelter: true,
    pause: 0.03,
    cheer: 0.6,
    sulk: 0.2,
    jigBeat: [2, 3.6],
    jigReact: [0.3, 0.55],
    jigPatience: [70, 120],
    readsIce: true,
    minDepth: 0,
  },
  // Konkari: rakenteiden reunat, tarkat heitot ja väsytys jarrua varoen; väistää muita.
  veteran: {
    aimSpread: 0.18,
    power: [0.7, 1],
    landDelay: [0.9, 1.2],
    twitch: 1,
    easeOff: true,
    waitLunge: true,
    crowd: 0,
    casts: [5, 9],
    shelter: true,
    pause: 0.05,
    cheer: 0.35,
    sulk: 0.05,
    // Tasainen nostelu ja tauko, nopea vastaisku, ja hiljainen avanto vaihtuu pian.
    jigBeat: [2.3, 2.8],
    jigReact: [0.2, 0.3],
    jigPatience: [55, 80],
    readsIce: true,
    minDepth: ICE.spookDepth,
  },
};

const BOT = {
  /** Perillä, kun paikkaan on enintään näin pitkä matka (m). */
  arrive: 5,
  /** Paikka valitaan tältä etäisyydeltä (m). */
  near: 25,
  far: 110,
  /** Rannasta pidetään tämä väli (m). */
  shoreGap: 5,
  /** Tavallinen kalastaja pysyy rannan tuntumassa: etäisyys rannasta (m). */
  shoreNear: 10,
  shoreFar: 35,
  /** Jumissa, jos matka ei lyhene tässä ajassa (s) tämän vertaa (m). */
  stuckTime: 5,
  stuckGain: 1.5,
  /** Suunta on kohdallaan tällä tarkkuudella (rad). */
  facing: 0.2,
  /** Tervehdys, kun toinen kalastaja on näin lähellä (m), enintään näin usein (s). */
  greetRange: 25,
  greetEvery: 180,
  /** Isosta kalasta (kg) näytetään kalan mitta. */
  bigFish: 1,
  /** Jännitys, jolla hellitetään (osuus siiman lujuudesta). */
  ease: 0.75,
  /** Haavilla nostettava kala odottaa lisäksi tämän verran: haavin ottaminen (s, #823). */
  netWait: 0.8,
  /** Jäällä (#140) uusi avanto kairataan tältä etäisyydeltä (m) ja näin kauas rannasta (m). */
  iceNear: 12,
  iceFar: 60,
  iceShore: [12, 70],
  /** Kelkka on perillä näin lähellä (m); valmiille avannolle ajetaan tarkemmin. */
  iceArrive: 2,
  holeArrive: 0.3,
  /** Varattu avanto: toinen kalastaja on näin lähellä sitä (m). */
  holeTaken: 2.5,
  /** Heikko jää ja railo kierretään tällä varalla (m). */
  iceMargin: 1.5,
  /** Railon alta väistetään näin kauas sivuun (m). */
  crackEscape: [6, 10],
  /** Kairaus ei onnistu: uusi paikka tämän ajan päästä (kertaa `ICE.drillTime`). */
  drillGiveUp: 4,
} as const;

const REST: TubeInput = { kick: 0, turn: 0, sprint: false };
/** Kelkan jarrutus ja kairan nappi pohjassa. */
const BRAKE: TubeInput = { kick: -1, turn: 0, sprint: false };
const DRILL: TubeInput = { kick: 0, turn: 0, sprint: false, main: true };

/** Mitä botti havaitsee askeleella: oma rengas, kisan tila ja muut kalastajat. */
export interface BotSenses {
  tube: TubeState;
  /** Voi kalastaa: ei jäähyä, ei kumossa, ei maalla. */
  canFish: boolean;
  /** Siima sotkussa toisen kanssa: kalastus on jäissä, kelaus selvittää. */
  tangled: boolean;
  /** Ukkonen: vapa ylhäällä on vaarassa. */
  thunder: boolean;
  /** Muiden kalastajien paikat. */
  others: readonly Vec2[];
  wind?: Vec2;
  cond: FishConditions;
  /** Jäällä (#140): avanto, jonka ääressä botti on (`holeInReach`), ja kisan avannot. */
  hole?: Vec2 | null;
  holes?: readonly Vec2[];
  /** Paukahtaneet railot, jotka eivät ole vielä jäätyneet umpeen. */
  cracks?: readonly Crack[];
}

export interface BotStep {
  /** Renkaan syöte seuraaville askelille. */
  input: TubeInput;
  events: FishingEvents;
  /** Käsimerkki (ja repliikki) tällä askeleella. */
  emote?: EmoteId;
}

export interface BotOptions {
  index: number;
  skill: BotSkill;
  /** Kisan siemen: botin arvonnat johdetaan siitä ja järjestysnumerosta. */
  seed: number;
  difficulty: Difficulty;
  water: WaterBody;
  bottom: LakeBottom;
  /** Botin oma kopio kisan kalakannasta. */
  pop: FishPopulation;
  tackle?: Tackle;
  /** Jääkausi (#140): botti kulkee kelkalla, kairaa ja pilkkii. */
  ice?: boolean;
  /** Kisan heikon jään kohdat: taitava botti kiertää ne. */
  weakIce?: readonly WeakSpot[];
  /**
   * Talven yhteislähtö: lähtöviiva on rantamatalassa, joten botti potkii
   * ensin kalapaikalle eikä kairaa ensimmäistä avantoa lähtöpaikalle.
   */
  lineStart?: boolean;
}

export class BotAngler {
  readonly index: number;
  readonly skill: BotSkill;
  readonly fishing: FishingState;
  readonly pop: FishPopulation;
  /** Kelaa juuri nyt (siimasotkun selvitys, veneen säännöt). */
  reeling = false;
  private readonly rng: Rng;
  private readonly fishRng: Rng;
  private readonly water: WaterBody;
  private readonly bottom: LakeBottom;
  private readonly difficulty: Difficulty;
  private readonly world: { isWater(p: Vec2): boolean; depthAt(p: Vec2): number };
  /** Määränpää; null = kalastetaan tässä. */
  private spot: Vec2 | null = null;
  /** Mitä kohti paikalla heitetään (rakenne, ranta tai toinen kalastaja). */
  private look: Vec2 | null = null;
  /** Kohteen säde (m): heitto mitoitetaan sen reunaan. */
  private lookRadius = 0;
  /** Heiton pituus (m) voiman mukaan tyynellä: [voima, matka]. */
  private readonly reach: (readonly [number, number])[];
  private face = 0;
  private castsLeft = 0;
  /** Saaliista saatavat lisäheitot tällä paikalla. */
  private bonusCasts = 0;
  private charge = 0;
  private aim: Vec2 = { x: 0, y: 0 };
  /** Tauko ennen seuraavaa heittoa tai kelauksen jatkoa (s). */
  private wait = 0;
  private pause = 0;
  private landDelay = 1;
  /** Tämän tärpin nykäisy on jo päätetty. */
  private strikeSeen: number | null = null;
  private twitchNow = false;
  private stuckTimer = 0;
  private stuckFrom = Infinity;
  private greetIn = 5;
  private started = false;
  private readonly ice: boolean;
  private readonly weakIce: readonly WeakSpot[];
  private readonly lineStart: boolean;
  /** Jäihin pudonnut varoo jatkossa heikkoa jäätä, aloittelijakin. */
  private wary = false;
  /** Kairausta yritetty tässä näin kauan (s); 0 = ei kairata. */
  private drilling = 0;
  /** Avanto, jolla viimeksi pilkittiin. */
  private atHole: Vec2 | null = null;
  /** Aika viimeisestä tärpistä tällä avannolla (s) ja kärsivällisyys (s). */
  private quiet = 0;
  private patience = 60;
  private jigIn = 0;
  private strikeIn = 0;
  /** Pilkki kelataan ylös, ja sitten vaihdetaan paikkaa. */
  private leaving = false;

  constructor(o: BotOptions) {
    this.index = o.index;
    this.skill = o.skill;
    this.water = o.water;
    this.bottom = o.bottom;
    this.pop = o.pop;
    this.difficulty = o.difficulty;
    this.rng = new Rng((o.seed ^ Math.imul(o.index + 1, 0x9e3779b1)) >>> 0);
    this.fishRng = new Rng((o.seed ^ Math.imul(o.index + 1, 0x85ebca6b)) >>> 0);
    this.ice = o.ice ?? false;
    this.weakIce = o.weakIce ?? [];
    this.lineStart = o.lineStart ?? false;
    this.fishing = createFishing(
      o.tackle ?? (this.ice ? botIceTackle(o.index) : botTackle(o.index)),
    );
    this.world = {
      isWater: (p) => o.water.isWater(p),
      depthAt: (p) => o.bottom.depthAt(p),
    };
    const factor = tackleCastFactor(this.fishing.tackle);
    this.reach = [0.2, 0.35, 0.5, 0.65, 0.8, 1].map(
      (power) => [power, predictLanding({ x: 0, y: 0 }, 0, power, factor).x] as const,
    );
  }

  /** Vieheen vaihe ja paikka muille näytettäväksi (kuten pelaajan asiakas kertoo). */
  get lureStage(): LureStage {
    const f = this.fishing;
    return f.hookedId !== null
      ? LureStage.hooked
      : f.stage === 'flight' || f.stage === 'casting'
        ? LureStage.flight
        : f.stage === 'water'
          ? LureStage.water
          : LureStage.none;
  }

  get lure(): Vec2 {
    return this.fishing.lure;
  }

  /** Toinen kalastaja nosti kalan: se poistuu botinkin kopiosta. */
  removeCaught(tag: FishTag): void {
    removeCaughtFish(this.fishing, this.pop, tag, this.world, this.fishRng);
  }

  /** Siima poikki (rangaistus, sotkun selvitys): viehe takaisin kelalle. */
  reset(): void {
    resetFishing(this.fishing, { pop: this.pop, rng: this.fishRng });
    this.charge = 0;
    this.reeling = false;
    this.wait = this.rng.range(1, 3);
  }

  step(sn: BotSenses, dt: number): BotStep {
    if (this.ice) return this.stepOnIce(sn, dt);
    const s = this.fishing;
    const k = BOT_SKILL[this.skill];
    const diff = DIFFICULTIES[this.difficulty];
    const { pos, heading } = sn.tube;
    const ctx: FishingContext = {
      tubePos: pos,
      heading,
      ...this.world,
      ...(sn.wind && { wind: sn.wind }),
      reedsAt: (p) => this.water.reedsAt(p) !== null,
      structureAt: (p) => this.bottom.structureAt(p),
      bottomTypeAt: (p) => this.bottom.bottomTypeAt(p),
    };
    const fe = stepFishPopulation(
      this.pop,
      lureInfo(s, ctx),
      this.world,
      diff,
      this.fishRng,
      dt,
      sn.cond,
    );
    const out: BotStep = { input: REST, events: {} };
    this.reeling = false;
    if (!sn.canFish) {
      if (s.stage !== 'idle' || s.hookedId !== null) this.reset();
      return out;
    }
    if (sn.tangled) {
      // Sotku selviää kelaamalla; oma kalastus odottaa.
      this.reeling = true;
      return out;
    }
    if (!this.started) {
      // Kisa alkaa lähtöpaikalta heittäen kuten muillakin; paikkaa vaihdetaan vasta sitten.
      this.started = true;
      this.arrived(sn);
    }
    this.greet(sn, dt, out);

    const idle = s.stage === 'idle';
    const shelter = k.shelter && sn.thunder;
    this.wait = Math.max(0, this.wait - dt);
    if (idle && this.charge <= 0) {
      if (this.spot) out.input = this.travel(sn, dt);
      else {
        const err = wrapAngle(this.face - heading);
        out.input = this.turnTo(err, sn.tube.angVel);
        if (Math.abs(err) < BOT.facing && this.wait <= 0 && !shelter && !s.needRelease) {
          if (this.castsLeft <= 0) this.pickSpot(sn);
          else this.startCast(pos, heading, k);
        }
      }
    }

    // Tärppi: nykäisy päätetään kerran iskua kohden.
    if (s.struckId !== null && s.struckId !== this.strikeSeen) {
      this.strikeSeen = s.struckId;
      const fish = this.pop.fish.find((f) => f.id === s.struckId);
      this.twitchNow = needsTwitch(fish, diff) && this.rng.next() < k.twitch;
    } else if (s.struckId === null) this.strikeSeen = null;

    const inWater = s.stage === 'water';
    const hooked = s.hookedId !== null;
    // Kelauksen tauot: aloittelija unohtuu katselemaan, konkari uittaa pysäytellen.
    this.pause = Math.max(0, this.pause - dt);
    if (inWater && !hooked && this.pause <= 0 && this.rng.next() < k.pause * dt)
      this.pause = this.rng.range(0.6, 1.8);
    const tight = k.easeOff && s.tension > lineStrength(s) * BOT.ease;
    const reel =
      inWater &&
      !s.onLand &&
      (shelter || s.struckId !== null || (hooked ? !tight : this.pause <= 0));
    const charging = idle || s.stage === 'charging';
    const castHeld = charging && this.charge > 0 && !(idle && s.needRelease);
    if (s.stage === 'charging') this.charge -= dt;
    const landing = s.landing;
    const land =
      landing !== null &&
      landing.age > this.landDelay + (landing.net ? BOT.netWait : 0) &&
      !(k.waitLunge && landing.lunge > 0);
    const fast = shelter && inWater && !hooked && s.gear !== REEL.fastGear;
    const ev = stepFishing(
      s,
      {
        aim: this.aim,
        castHeld,
        reel,
        cancel: false,
        cut: inWater && s.onLand,
        land,
        ...(this.twitchNow && s.struckId !== null && { twitch: true }),
        ...(fast && { gear: REEL.fastGear }),
      },
      { ...ctx, fish: { pop: this.pop, diff, rng: this.fishRng, strike: fe.strike } },
      dt,
    );
    this.reeling = reel;
    out.events = ev;
    if (ev.cast !== undefined) {
      this.charge = 0;
      this.castsLeft--;
    }
    if (ev.hooked) this.landDelay = this.rng.range(k.landDelay[0], k.landDelay[1]);
    if (ev.home || ev.lineCut || ev.lureLost || ev.lineBroken || ev.bitOff)
      this.wait = this.rng.range(0.4, 1.5);
    if (ev.caught) {
      // Kala tuli: tästä kannattaa heittää vielä, mutta ei loputtomiin.
      if (this.bonusCasts > 0) {
        this.bonusCasts--;
        this.castsLeft++;
      }
    }
    this.react(ev, out);
    return out;
  }

  /** Tervehdys, kun toinen kalastaja on lähellä. */
  private greet(sn: BotSenses, dt: number, out: BotStep): void {
    this.greetIn -= dt;
    if (this.greetIn > 0 || !sn.others.some((o) => distance(o, sn.tube.pos) < BOT.greetRange))
      return;
    this.greetIn = BOT.greetEvery * this.rng.range(0.7, 1.5);
    if (this.skill !== 'veteran' || this.rng.next() < 0.3) out.emote = 'wave';
  }

  /** Saaliin ja karkuutuksen jälkeen: hengähdys ja käsimerkki taidon mukaan. */
  private react(ev: FishingEvents, out: BotStep): void {
    const k = BOT_SKILL[this.skill];
    if (ev.caught) {
      this.wait = this.rng.range(2, 4);
      if (this.rng.next() < k.cheer)
        out.emote = ev.caught.weight >= BOT.bigFish ? 'bigFish' : 'thumbsUp';
    } else if ((ev.escaped || ev.lineBroken || ev.bitOff) && this.rng.next() < k.sulk)
      out.emote = this.skill === 'novice' && this.rng.next() < 0.5 ? 'middleFinger' : 'fist';
  }

  /**
   * Askel jäällä (#140): kelkalla paikalle, avanto eteen ja pilkki avantoon.
   * Nykäisy ja tauko vuorottelevat taidon tahdissa, tärppiin vastataan
   * viiveellä, ja hiljainen avanto vaihtuu uuteen.
   */
  private stepOnIce(sn: BotSenses, dt: number): BotStep {
    const s = this.fishing;
    const k = BOT_SKILL[this.skill];
    const diff = DIFFICULTIES[this.difficulty];
    const rng = this.rng;
    const { pos, heading, vel, angVel } = sn.tube;
    const hole = sn.hole ?? null;
    const ctx: FishingContext = {
      tubePos: pos,
      heading,
      ...this.world,
      structureAt: (p) => this.bottom.structureAt(p),
      bottomTypeAt: (p) => this.bottom.bottomTypeAt(p),
      hole,
    };
    const fe = stepFishPopulation(
      this.pop,
      lureInfo(s, ctx),
      this.world,
      diff,
      this.fishRng,
      dt,
      sn.cond,
    );
    const out: BotStep = { input: REST, events: {} };
    this.reeling = false;
    if (!sn.canFish) {
      // Jäihin pudonnut kömpii ylös: pilkki kelalle, uusi paikka ja oppi talteen.
      if (s.stage !== 'idle' || s.hookedId !== null) this.reset();
      this.wary = true;
      this.spot = null;
      this.atHole = null;
      this.leaving = true;
      return out;
    }
    if (!this.started) {
      // Kisa alkaa lähtöpaikalta: ensimmäinen avanto kairataan siihen, kukin omaan tahtiinsa.
      this.started = true;
      this.settle(sn, null);
      this.wait = rng.range(0.3, 4);
      // Yhteislähdössä lähtöviivalta potkitaan ensin kalapaikalle.
      if (this.lineStart) this.leaving = true;
    }
    this.greet(sn, dt, out);
    this.wait = Math.max(0, this.wait - dt);

    const idle = s.stage === 'idle';
    const inWater = s.stage === 'water';
    const hooked = s.hookedId !== null;
    // Repeävä railo omalla kohdalla: pilkki ylös ja sivuun.
    const flee = !hooked && this.readsIce && this.spot === null && this.crackAt(sn, pos);
    if (flee) this.leaving = true;
    let drop = false;
    if (idle) {
      if (flee) this.escape(sn, flee);
      else if (this.leaving) this.pickIceSpot(sn);
      this.leaving = false;
      if (this.spot) {
        this.drilling = 0;
        out.input = this.sled(sn, dt);
      } else if (Math.hypot(vel.x, vel.y) > ICE.maxSpeed) out.input = BRAKE;
      else if (hole) {
        if (hole !== this.atHole) {
          // Uusi avanto: oma kairaus matalassa säikyttää kalat kuten pelaajalla.
          if (this.drilling > 0) drillSpook(this.pop, hole, this.world.depthAt(hole), this.fishRng);
          this.atHole = hole;
          this.quiet = 0;
          this.patience = rng.range(k.jigPatience[0], k.jigPatience[1]);
          this.wait = Math.max(this.wait, rng.range(0.5, 1.5));
        }
        this.drilling = 0;
        drop = this.wait <= 0 && !s.needRelease;
      } else {
        const err = wrapAngle(this.face - heading);
        if (Math.abs(err) > BOT.facing) out.input = this.turnTo(err, angVel);
        else if (this.wait <= 0 || this.drilling > 0) {
          // Kairataan eteen nappi pohjassa. Maalle tai toisen avannon viereen ei voi.
          const blocked = drillBlock(
            sn.holes ?? [],
            drillSpot(pos, heading),
            this.world.isWater,
            0,
          );
          this.drilling += dt;
          if (blocked || this.drilling > ICE.drillTime * BOT.drillGiveUp) this.pickIceSpot(sn);
          else out.input = DRILL;
        }
      }
    }

    let twitch = false;
    if (inWater && !hooked) {
      this.quiet += dt;
      if (s.struckId !== null) {
        // Tärppi: vastaisku taidon viiveellä.
        if (s.struckId !== this.strikeSeen) {
          this.strikeSeen = s.struckId;
          this.strikeIn = rng.range(k.jigReact[0], k.jigReact[1]);
          this.quiet = 0;
        }
        this.strikeIn -= dt;
        twitch = this.strikeIn <= 0;
      } else {
        this.strikeSeen = null;
        this.jigIn -= dt;
        if (this.jigIn <= 0) {
          twitch = true;
          this.jigIn = rng.range(k.jigBeat[0], k.jigBeat[1]);
        }
        if (this.quiet > this.patience) this.leaving = true;
      }
    }
    const tight = k.easeOff && s.tension > lineStrength(s) * BOT.ease;
    const landing = s.landing;
    const reel = hooked && !landing && !tight;
    const land =
      landing !== null && landing.age > this.landDelay && !(k.waitLunge && landing.lunge > 0);
    const ev = stepFishing(
      s,
      {
        aim: hole ?? pos,
        castHeld: drop,
        reel: drop || reel,
        // Pilkki kelataan pois ennen paikan vaihtoa.
        cancel: inWater && !hooked && this.leaving,
        land,
        ...(twitch && !this.leaving && { twitch: true }),
      },
      { ...ctx, fish: { pop: this.pop, diff, rng: this.fishRng, strike: fe.strike } },
      dt,
    );
    this.reeling = reel;
    out.events = ev;
    if (ev.cast !== undefined) this.jigIn = rng.range(2, 3.5);
    if (ev.hooked) this.landDelay = rng.range(k.landDelay[0], k.landDelay[1]);
    if (ev.strike || ev.caught) this.quiet = 0;
    if (ev.home || ev.lureLost || ev.lineBroken || ev.bitOff) this.wait = rng.range(0.4, 1.5);
    this.react(ev, out);
    return out;
  }

  /** Taitava ja kerran pudonnut botti lukee jäätä. */
  private get readsIce(): boolean {
    return this.wary || BOT_SKILL[this.skill].readsIce;
  }

  /** Railo, jonka kohdalla piste on (varan kanssa), tai null. */
  private crackAt(sn: BotSenses, p: Vec2): Crack | null {
    const m = ICE_CRACK.width / 2 + BOT.iceMargin;
    for (const c of sn.cracks ?? []) {
      const o = crackOffset(c, p);
      if (Math.abs(o.side) < m && o.along < c.ahead + m && o.along > -c.behind - m) return c;
    }
    return null;
  }

  /** Vaarallinen kohta jäällä: heikko jää tai railo. */
  private thinIce(sn: BotSenses, p: Vec2): boolean {
    return (
      this.weakIce.some((w) => distance(w.pos, p) < w.r + BOT.iceMargin) ||
      this.crackAt(sn, p) !== null
    );
  }

  /** Suora reitti jäällä: ei maata, eikä jäätä lukevalla heikkoa jäätä tai railoa. */
  private clearIce(sn: BotSenses, a: Vec2, b: Vec2): boolean {
    const d = distance(a, b);
    const n = Math.max(1, Math.ceil(d / 1.5));
    for (let i = 1; i <= n; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
      if (!this.water.isWater(p)) return false;
      if (this.readsIce && this.thinIce(sn, p)) return false;
    }
    return true;
  }

  /** Perillä jäällä: kelkka pysähtyy, katse avantoon tai menosuuntaan. */
  private settle(sn: BotSenses, look: Vec2 | null): void {
    const { pos, heading } = sn.tube;
    this.spot = null;
    this.look = look;
    this.face = look ? Math.atan2(look.y - pos.y, look.x - pos.x) : heading;
    this.atHole = null;
    this.drilling = 0;
    this.wait = this.rng.range(0.3, 1.2);
  }

  /** Sivuun repeävän railon alta: lähemmälle puolelle, kantavalle jäälle. */
  private escape(sn: BotSenses, c: Crack): void {
    const pos = sn.tube.pos;
    const side = crackOffset(c, pos).side >= 0 ? 1 : -1;
    const nx = -Math.sin(c.dir);
    const ny = Math.cos(c.dir);
    for (const sign of [side, -side]) {
      const r = this.rng.range(BOT.crackEscape[0], BOT.crackEscape[1]);
      const target = { x: pos.x + nx * r * sign, y: pos.y + ny * r * sign };
      if (!this.water.isWater(target) || this.thinIce(sn, target)) continue;
      this.setSpot(target, null);
      return;
    }
    this.pickIceSpot(sn);
  }

  private setSpot(target: Vec2, look: Vec2 | null): void {
    this.spot = target;
    this.look = look;
    this.atHole = null;
    this.drilling = 0;
    this.stuckTimer = 0;
    this.stuckFrom = Infinity;
  }

  /**
   * Potkii kelkalla kohti määränpäätä katse menosuuntaan. Kelkka liukuu
   * pitkään, joten jarrutus alkaa jarrutusmatkan päässä. Jäätä lukeva botti
   * valitsee uuden paikan, jos reitille repeää railo.
   */
  private sled(sn: BotSenses, dt: number): TubeInput {
    const { pos, heading, vel, angVel, stamina } = sn.tube;
    const spot = this.spot!;
    const d = distance(pos, spot);
    const speed = Math.hypot(vel.x, vel.y);
    const reach = this.look ? BOT.holeArrive : BOT.iceArrive;
    if (d <= reach + (speed * speed) / (2 * SLED_PHYSICS.brake)) {
      if (speed > ICE.maxSpeed) return BRAKE;
      if (d <= reach + 0.3) {
        this.settle(sn, this.look);
        return REST;
      }
    }
    this.stuckTimer += dt;
    if (this.stuckTimer >= BOT.stuckTime) {
      if (this.stuckFrom - d < BOT.stuckGain || !this.clearIce(sn, pos, spot)) {
        // Ei etene tai reitti katkesi: kairataan tähän tai valitaan uusi paikka.
        if (this.rng.next() < 0.5 && !this.thinIce(sn, pos)) this.settle(sn, null);
        else this.pickIceSpot(sn);
        return speed > ICE.maxSpeed ? BRAKE : REST;
      }
      this.stuckTimer = 0;
      this.stuckFrom = d;
    }
    if (this.readsIce) {
      // Edessä heikkoa jäätä tai railo: uusi paikka ennen kuin jää pettää.
      const k = Math.min(1, 4 / d);
      const ahead = { x: pos.x + (spot.x - pos.x) * k, y: pos.y + (spot.y - pos.y) * k };
      if (this.thinIce(sn, ahead)) {
        this.pickIceSpot(sn);
        return speed > ICE.maxSpeed ? BRAKE : REST;
      }
    }
    const err = wrapAngle(Math.atan2(spot.y - pos.y, spot.x - pos.x) - heading);
    // Lähellä hiljaa, jotta kelkka pysähtyy avannolle eikä liu'u ohi.
    const slow = d < 8 ? 1.2 : Infinity;
    return {
      kick: Math.abs(err) < 0.5 && speed < slow ? 1 : Math.abs(err) > 1.2 && speed > 1 ? -1 : 0,
      turn: this.turnTo(err, angVel).turn,
      sprint: this.skill !== 'novice' && d > 50 && stamina > 0.6 && Math.abs(err) < 0.3,
    };
  }

  /**
   * Seuraava pilkkipaikka (#140): aloittelija hakeutuu usein valmiille
   * avannolle, jonka ääressä ei ole ketään, tai minne sattuu. Muut kairaavat
   * uuden avannon lähistölle sopivalle etäisyydelle rannasta; konkari jättää
   * väliin matalan, jossa kairaus säikyttää kalat, ja väistää muita.
   */
  private pickIceSpot(sn: BotSenses): void {
    const k = BOT_SKILL[this.skill];
    const me = sn.tube.pos;
    const rng = this.rng;
    const holes = sn.holes ?? [];
    for (let i = 0; i < 40; i++) {
      const a = rng.range(-Math.PI, Math.PI);
      let target: Vec2;
      let look: Vec2 | null = null;
      if (holes.length > 0 && rng.next() < k.crowd) {
        const h = holes[Math.floor(rng.next() * holes.length) % holes.length]!;
        const d = distance(h, me);
        if (d < 4 || d > BOT.iceFar * 2) continue;
        if (sn.others.some((o) => distance(o, h) < BOT.holeTaken)) continue;
        // Avannon eteen: vavan kärki tulee avannon päälle.
        const back = ICE.holeAhead / d;
        target = { x: h.x - (h.x - me.x) * back, y: h.y - (h.y - me.y) * back };
        look = h;
      } else {
        const r = rng.range(BOT.iceNear, BOT.iceFar);
        target = { x: me.x + Math.cos(a) * r, y: me.y + Math.sin(a) * r };
      }
      if (!this.water.isWater(target)) continue;
      if (!look) {
        const strict = this.skill !== 'novice' && i < 30;
        const shore = this.water.closestShorePoint(target, BOT.iceShore[1]);
        if (
          strict
            ? !shore || shore.distance < BOT.iceShore[0]
            : shore && shore.distance < BOT.shoreGap
        )
          continue;
        if (i < 30 && this.world.depthAt(target) < k.minDepth) continue;
        if (sn.others.some((o) => distance(o, target) < (this.skill === 'veteran' ? 10 : 3)))
          continue;
      }
      if (this.readsIce && this.thinIce(sn, target)) continue;
      if (!this.clearIce(sn, me, target)) continue;
      this.setSpot(target, look);
      return;
    }
    // Ei löytynyt: kairataan tähän.
    this.settle(sn, null);
  }

  /**
   * Uusi heitto: suunta katseen ympäriltä ja voima taidon mukaan. Konkari
   * mitoittaa heiton rakenteen reunaan, muut heittävät summassa.
   */
  private startCast(pos: Vec2, heading: number, k: SkillParams): void {
    const a = heading + this.rng.range(-k.aimSpread, k.aimSpread);
    const tip = rodTip(pos, heading);
    this.aim = { x: tip.x + Math.cos(a) * 20, y: tip.y + Math.sin(a) * 20 };
    let power = this.rng.range(k.power[0], k.power[1]);
    if (this.skill === 'veteran' && this.look) {
      const edge = distance(tip, this.look) - this.lookRadius * this.rng.range(0.2, 0.9);
      power = this.powerFor(Math.max(8, edge + this.rng.range(-2, 3)));
    }
    this.charge = power * CAST.chargeTime;
  }

  /** Voima, jolla viehe lentää tyynellä `d` metriä. */
  private powerFor(d: number): number {
    const t = this.reach;
    for (let i = 1; i < t.length; i++) {
      const [p0, d0] = t[i - 1]!;
      const [p1, d1] = t[i]!;
      if (d <= d1) return Math.max(p0, p0 + ((p1 - p0) * (d - d0)) / (d1 - d0));
    }
    return 1;
  }

  /**
   * Potkii kohti määränpäätä. Renkaalla liikutaan selkä edellä, joten katse
   * käännetään poispäin kohteesta. Jumiin jäänyt (ranta, toinen rengas)
   * valitsee uuden paikan.
   */
  private travel(sn: BotSenses, dt: number): TubeInput {
    const { pos, heading, angVel, stamina } = sn.tube;
    const spot = this.spot!;
    const d = distance(pos, spot);
    if (d <= BOT.arrive) {
      this.arrived(sn);
      return REST;
    }
    this.stuckTimer += dt;
    if (this.stuckTimer >= BOT.stuckTime) {
      if (this.stuckFrom - d < BOT.stuckGain) {
        // Ei etene: kalastetaan tässä, jos vettä riittää, muuten uusi paikka.
        if (this.rng.next() < 0.5) this.arrived(sn);
        else this.pickSpot(sn);
        return REST;
      }
      this.stuckTimer = 0;
      this.stuckFrom = d;
    }
    const want = Math.atan2(pos.y - spot.y, pos.x - spot.x);
    const err = wrapAngle(want - heading);
    const turn = this.turnTo(err, angVel);
    return {
      kick: Math.abs(err) < 0.7 ? 1 : 0,
      turn: turn.turn,
      sprint: this.skill !== 'novice' && d > 50 && stamina > 0.5 && Math.abs(err) < 0.3,
    };
  }

  /** Käännös kohti suuntaa; ennakoi kääntymisnopeuden, ettei heilu kohteen yli. */
  private turnTo(err: number, angVel: number): TubeInput {
    const ahead = err - angVel * 0.25;
    return { kick: 0, turn: ahead > 0.06 ? 1 : ahead < -0.06 ? -1 : 0, sprint: false };
  }

  /** Perillä: katse kohteeseen (tai rantaan päin) ja muutama heitto. */
  private arrived(sn: BotSenses): void {
    const k = BOT_SKILL[this.skill];
    const pos = sn.tube.pos;
    this.spot = null;
    // Ilman kohdetta heitetään rannasta poispäin ja sen suuntaisesti; aloittelija minne sattuu.
    const shore = this.skill === 'novice' ? null : this.water.closestShorePoint(pos, 60);
    this.face = this.look
      ? Math.atan2(this.look.y - pos.y, this.look.x - pos.x)
      : shore
        ? Math.atan2(pos.y - shore.point.y, pos.x - shore.point.x) + this.rng.range(-1.2, 1.2)
        : this.rng.range(-Math.PI, Math.PI);
    this.castsLeft = Math.round(this.rng.range(k.casts[0], k.casts[1]));
    this.bonusCasts = 2;
    this.wait = this.rng.range(0.3, 1.5);
  }

  /** Vesireitti suoraan: pisteet 4 m välein ovat vettä. */
  private clearPath(a: Vec2, b: Vec2): boolean {
    const d = distance(a, b);
    const n = Math.max(1, Math.ceil(d / 4));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!this.water.isWater({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return false;
    }
    return true;
  }

  /**
   * Seuraava kalapaikka taidon mukaan: aloittelija hakeutuu usein muiden
   * viereen, konkari rakenteen (kivikko, kaislikon reuna, kaatunut puu)
   * heittoetäisyydelle muita väistäen, ja muuten paikka on lähivesiltä.
   */
  private pickSpot(sn: BotSenses): void {
    const k = BOT_SKILL[this.skill];
    const me = sn.tube.pos;
    const rng = this.rng;
    this.stuckTimer = 0;
    this.stuckFrom = Infinity;
    const structures =
      this.skill === 'veteran'
        ? this.bottom.structures
            .filter((st) => distance(st.pos, me) < 250 && distance(st.pos, me) > 20)
            .sort((a, b) => distance(a.pos, me) - distance(b.pos, me))
            .slice(0, 6)
        : [];
    for (let i = 0; i < 40; i++) {
      const a = rng.range(-Math.PI, Math.PI);
      let target: Vec2;
      let look: Vec2 | null = null;
      let radius = 0;
      let open = false;
      if (sn.others.length > 0 && rng.next() < k.crowd) {
        const o = sn.others[Math.floor(rng.next() * sn.others.length) % sn.others.length]!;
        const r = rng.range(7, 16);
        target = { x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r };
        look = o;
      } else if (structures.length > 0 && i < 25) {
        const st = structures[Math.floor(rng.next() * structures.length) % structures.length]!;
        const r = st.radius + rng.range(10, 18);
        target = { x: st.pos.x + Math.cos(a) * r, y: st.pos.y + Math.sin(a) * r };
        look = st.pos;
        radius = st.radius;
      } else if (i === 30 && this.skill !== 'novice') {
        // Selällä: lähimmän rannan tuntumaan.
        const shore = this.water.closestShorePoint(me);
        if (!shore || shore.distance < BOT.shoreFar) continue;
        const k = 20 / shore.distance;
        target = {
          x: shore.point.x + (me.x - shore.point.x) * k,
          y: shore.point.y + (me.y - shore.point.y) * k,
        };
      } else {
        open = this.skill !== 'novice';
        const r = rng.range(BOT.near, BOT.far);
        target = { x: me.x + Math.cos(a) * r, y: me.y + Math.sin(a) * r };
      }
      if (!this.water.isWater(target)) continue;
      const shore = this.water.closestShorePoint(target, open ? BOT.shoreFar : BOT.shoreGap);
      if (shore ? shore.distance < (open ? BOT.shoreNear : BOT.shoreGap) : open && i < 30) continue;
      if (this.skill === 'veteran' && sn.others.some((o) => distance(o, target) < 15)) continue;
      if (!this.clearPath(me, target)) continue;
      this.spot = target;
      this.look = look;
      this.lookRadius = radius;
      return;
    }
    // Ei löytynyt: kalastetaan tässä.
    this.look = null;
    this.arrived(sn);
  }
}

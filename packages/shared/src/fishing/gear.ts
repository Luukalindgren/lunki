import { hasIce, type Season } from '../weather/season';
import type { SpeciesId } from './fish';

/** Vieheet: uppoaminen, uinti, heitettävyys ja houkuttelevuus lajeittain. */
export type LureId = 'spoon' | 'wobbler' | 'jig' | 'spinner' | 'weedless';

export interface Lure {
  id: LureId;
  name: string;
  /** Uppoamisnopeus löysällä siimalla (m/s); negatiivinen = kelluu pintaan. */
  sinkRate: number;
  /** Nousu (m/s) vieheen vauhtia (m/s) kohden; negatiivinen = sukeltaa (vaapun lippa). */
  lift: number;
  /** Syvin uintisyvyys kelattaessa (m). */
  maxDepth: number;
  /** Heittomatkan kerroin (paino ja ilmanvastus). */
  castFactor: number;
  /** Houkuttelevuus lajeittain (kerroin, 1 = tavallinen). */
  appeal: Record<SpeciesId, number>;
  /** Paikallaan olevan tai vajoavan vieheen houkuttelevuus (0–1). */
  stillAppeal: number;
  /**
   * Tartuntariskin kerroin kivissä, oksissa ja risukoissa: jigi laahaa
   * pohjaa, vaapun kaksi kolmihaarakoukkua jäävät esteeseen helposti ja
   * lipan pyörivä siipi suojaa koukkua.
   */
  snagRisk: number;
  /**
   * Ruohosuoja 0–1 (#364): koukun kärkeä suojaava lanka liukuu kasvuston,
   * kaislojen ja risujen läpi, mutta työntää myös kalan suuta pois koukusta.
   */
  weedGuard: number;
  /**
   * Hauen puraisu ilman peruketta (#512): osuus kiinni saaduista hauista,
   * joilla viehe menee niin syvälle suuhun, että hampaat katkaisevat
   * siiman. Pieni viehe nielaistaan, iso jää suupieleen.
   */
  biteRisk: number;
  /** Lyhyt kuvaus valikkoon. */
  hint: string;
}

export const LURES: Record<LureId, Lure> = {
  spoon: {
    id: 'spoon',
    name: 'Lusikka',
    sinkRate: 0.45,
    lift: 0.5,
    maxDepth: Infinity,
    castFactor: 1.1,
    appeal: {
      perch: 1,
      pike: 1.15,
      roach: 0.3,
      zander: 0.6,
      trout: 1.15,
      bream: 0.15,
      ruffe: 0.4,
      burbot: 0.3,
      ide: 1.1,
      rainbow: 1.3,
      carp: 0.1,
      whitefish: 0.6,
    },
    stillAppeal: 0.2,
    snagRisk: 1,
    weedGuard: 0,
    biteRisk: 0.15,
    hint: 'Heittyy pitkälle ja uppoaa, monipuolinen',
  },
  wobbler: {
    id: 'wobbler',
    name: 'Vaappu',
    sinkRate: -0.1,
    lift: -1.1,
    maxDepth: 2.5,
    castFactor: 0.85,
    appeal: {
      perch: 0.8,
      pike: 1.4,
      roach: 0.2,
      zander: 1,
      trout: 1,
      bream: 0.1,
      ruffe: 0.15,
      burbot: 0.3,
      ide: 0.7,
      rainbow: 1,
      carp: 0.1,
      whitefish: 0.4,
    },
    stillAppeal: 0.1,
    snagRisk: 0.7,
    weedGuard: 0,
    biteRisk: 0.07,
    hint: 'Kelluu, sukeltaa kelatessa n. 2,5 m:iin, hauen herkku',
  },
  jig: {
    id: 'jig',
    name: 'Jigi',
    sinkRate: 0.8,
    lift: 0.7,
    maxDepth: Infinity,
    castFactor: 1.15,
    appeal: {
      perch: 1.2,
      pike: 0.6,
      roach: 0.5,
      zander: 1.5,
      trout: 0.5,
      bream: 1.3,
      ruffe: 1.4,
      burbot: 1.5,
      ide: 0.5,
      rainbow: 0.6,
      carp: 1.2,
      whitefish: 1.2,
    },
    stillAppeal: 0.7,
    snagRisk: 1.4,
    weedGuard: 0,
    biteRisk: 0.3,
    hint: 'Painuu pohjaan, toimii nykien ja tauottaen. Hauelle peruke',
  },
  spinner: {
    id: 'spinner',
    name: 'Lippa',
    sinkRate: 0.25,
    lift: 0.6,
    maxDepth: Infinity,
    castFactor: 0.9,
    appeal: {
      perch: 1.3,
      pike: 0.7,
      roach: 0.9,
      zander: 0.4,
      trout: 1.3,
      bream: 0.4,
      ruffe: 1.2,
      burbot: 0.4,
      ide: 1.4,
      rainbow: 1.3,
      carp: 0.2,
      whitefish: 1.0,
    },
    stillAppeal: 0.1,
    snagRisk: 0.5,
    weedGuard: 0,
    biteRisk: 0.35,
    hint: 'Pieni lippa, ahvenen ja taimenen suosikki. Hauki nielaisee sen: käytä peruketta',
  },
  weedless: {
    id: 'weedless',
    name: 'Ruoholusikka',
    // Kevyt lapa keinuu pyörimättä ja nousee kelatessa pinnan tuntumaan.
    sinkRate: 0.3,
    lift: 0.7,
    maxDepth: Infinity,
    castFactor: 1,
    appeal: {
      perch: 0.6,
      pike: 1.3,
      roach: 0.15,
      zander: 0.3,
      trout: 0.5,
      bream: 0.05,
      ruffe: 0.1,
      burbot: 0.1,
      ide: 0.8,
      rainbow: 0.6,
      carp: 0.05,
      whitefish: 0.2,
    },
    stillAppeal: 0.15,
    // Yksi koukku: kivikossakin vähemmän tarttuva kuin kolmihaarainen.
    snagRisk: 0.6,
    weedGuard: 0.85,
    biteRisk: 0.12,
    hint: 'Ruohosuojattu: liukuu kaislojen ja kasvuston läpi hauelle, mutta isku tarttuu harvemmin',
  },
};

export const LURE_IDS = Object.keys(LURES) as LureId[];

/**
 * Vieheen säädöt (#363): jigin paino ja vaapun uintisyvyys. Säätö on vieheen
 * parametri eikä uusi viehe, joten R-kierto ja ennätysten viehe pysyvät
 * ennallaan. Oletussäätö (10 g, keski) antaa täsmälleen LURES-taulun arvot.
 */
export interface LureTuning {
  /** Vieheen paino (g): vavan heittopaino ratkaisee, heittyykö se hyvin. */
  grams: number;
  sinkRate: number;
  lift: number;
  maxDepth: number;
  castFactor: number;
  snagRisk: number;
  stillAppeal: number;
  /** Suurkalojen mieltymys. */
  bigFish: number;
  /** Vieheen vastus vedessä (iso lippa vetää raskaammin). */
  drag: number;
  /** Lajikohtaiset houkuttelevuuden kertoimet vieheen omien päälle. */
  appeal: Partial<Record<SpeciesId, number>>;
}

/** Jigin paino: kevyt vajoaa hitaasti välivedessä, raskas pysyy pohjassa. */
export type JigWeightId = 'g5' | 'g10' | 'g20';

export const JIG_WEIGHTS: Record<JigWeightId, LureTuning> = {
  g5: {
    grams: 5,
    sinkRate: 0.45,
    lift: 0.9,
    maxDepth: Infinity,
    castFactor: 1,
    snagRisk: 1.1,
    // Hidas vajoaminen kiinnostaa ahventa ja kiiskeä.
    stillAppeal: 0.8,
    bigFish: 0.7,
    drag: 1,
    appeal: { perch: 1.15, ruffe: 1.15 },
  },
  g10: {
    grams: 10,
    sinkRate: 0.8,
    lift: 0.7,
    maxDepth: Infinity,
    castFactor: 1.15,
    snagRisk: 1.4,
    stillAppeal: 0.7,
    bigFish: 0.8,
    drag: 1,
    appeal: {},
  },
  g20: {
    grams: 20,
    sinkRate: 1.2,
    lift: 0.5,
    maxDepth: Infinity,
    castFactor: 1.25,
    snagRisk: 1.7,
    stillAppeal: 0.65,
    // Syvänteen kuha ja made sekä suurkalat.
    bigFish: 1.1,
    drag: 1,
    appeal: { zander: 1.15, burbot: 1.15, perch: 0.9 },
  },
};

export const JIG_WEIGHT_IDS = Object.keys(JIG_WEIGHTS) as JigWeightId[];

/** Vaapun uintisyvyys lipan koon mukaan. */
export type CrankDepthId = 'shallow' | 'mid' | 'deep';

export const CRANK_DEPTHS: Record<CrankDepthId, LureTuning> = {
  shallow: {
    grams: 7,
    sinkRate: -0.1,
    lift: -0.8,
    maxDepth: 0.8,
    castFactor: 0.9,
    // Uii kasvustojen päältä ja kaislikon reunasta.
    snagRisk: 0.5,
    stillAppeal: 0.1,
    bigFish: 1.2,
    drag: 0.8,
    appeal: {},
  },
  mid: {
    grams: 10,
    sinkRate: -0.1,
    lift: -1.1,
    maxDepth: 2.5,
    castFactor: 0.85,
    snagRisk: 0.7,
    stillAppeal: 0.1,
    bigFish: 1.3,
    drag: 1,
    appeal: {},
  },
  deep: {
    grams: 16,
    sinkRate: -0.1,
    lift: -1.4,
    maxDepth: 4.5,
    castFactor: 0.8,
    snagRisk: 0.8,
    stillAppeal: 0.1,
    bigFish: 1.35,
    // Iso lippa: kelaaminen on raskaampaa, ja syvänteen reunan kuha kiinnostuu.
    drag: 1.5,
    appeal: { zander: 1.2 },
  },
};

export const CRANK_DEPTH_IDS = Object.keys(CRANK_DEPTHS) as CrankDepthId[];

/** Vieheiden paino (g), kun vieheellä ei ole säätöä. */
const LURE_GRAMS: Record<LureId, number> = {
  spoon: 15,
  wobbler: 10,
  jig: 10,
  spinner: 7,
  weedless: 15,
};

/** Siimat: paksumpi kestää enemmän, mutta heittyy lyhyemmälle ja näkyy kaloille. */
export type LineId = 'thin' | 'medium' | 'thick';

export interface Line {
  id: LineId;
  name: string;
  /** Kestävyys (kg). */
  strength: number;
  castFactor: number;
  appeal: number;
}

export const LINES: Record<LineId, Line> = {
  thin: { id: 'thin', name: '0,20 mm', strength: 3.5, castFactor: 1.07, appeal: 1.1 },
  medium: { id: 'medium', name: '0,25 mm', strength: 5, castFactor: 1, appeal: 1 },
  thick: { id: 'thick', name: '0,30 mm', strength: 7, castFactor: 0.92, appeal: 0.85 },
};

export const LINE_IDS = Object.keys(LINES) as LineId[];

/**
 * Vavat: kevyt joustaa ja suojaa siimaa nykäyksiltä mutta väsyttää kalaa
 * hitaasti; järeä väsyttää nopeasti, mutta kova veto katkaisee siiman
 * helpommin.
 */
export type RodId = 'light' | 'medium' | 'heavy';

export interface Rod {
  id: RodId;
  name: string;
  castFactor: number;
  /** Siiman kestävyyden kerroin: vapa joustaa ja vaimentaa piikit. */
  flex: number;
  /** Kalan väsymisen kerroin. */
  power: number;
  /**
   * Jäykkyys vastaiskussa (#402): nykäisyn ohi menneiden kerroin. Järeä vapa
   * pistää koukun varmemmin, kevyt joustaa. Hauen kovaan suuhun kerroin
   * vaikuttaa toiseen potenssiin.
   */
  hookMiss: number;
  /** Heittopaino (g): tätä kevyempi tai painavampi viehe heittyy lyhyemmälle. */
  castWeight: readonly [number, number];
  hint: string;
}

export const RODS: Record<RodId, Rod> = {
  light: {
    id: 'light',
    name: 'Kevyt vapa',
    castFactor: 1.05,
    flex: 1.15,
    power: 0.8,
    hookMiss: 1.4,
    castWeight: [3, 15],
    hint: 'Pitkä heitto ja armollinen siimalle, mutta väsytys kestää kauan ja vastaisku jää pehmeäksi',
  },
  medium: {
    id: 'medium',
    name: 'Perusvapa',
    castFactor: 1,
    flex: 1,
    power: 1,
    hookMiss: 1,
    castWeight: [7, 25],
    hint: 'Tasapainoinen kaikkeen kalastukseen',
  },
  heavy: {
    id: 'heavy',
    name: 'Järeä vapa',
    castFactor: 0.94,
    flex: 0.9,
    power: 1.3,
    hookMiss: 0.6,
    castWeight: [15, 60],
    hint: 'Väsyttää isonkin kalan nopeasti ja pistää koukun hauenkin suuhun, mutta siima katkeaa helpommin',
  },
};

export const ROD_IDS = Object.keys(RODS) as RodId[];

/**
 * Kalastustapa: virveli (heittovapa ja viehe), perho (#234), onki (#570:
 * kelaton onkivapa, koho ja syötti) tai pilkki (#140: lyhyt vapa ja pilkki
 * avannosta). Jäällä kalastetaan vain pilkillä ja avovedessä muilla
 * (`seasonTackle`).
 */
export type Method = 'spin' | 'fly' | 'pole' | 'ice';

export const METHODS: Record<Method, string> = {
  spin: 'Virveli',
  fly: 'Perho',
  pole: 'Onki',
  ice: 'Pilkki',
};

/** Avoveden kalastustavat: näistä pelaaja valitsee kisassa (M). */
export const OPEN_WATER_METHODS: readonly Method[] = ['spin', 'fly', 'pole'];

/** Ongen syötit (#570): mato kiinnostaa ahventa ja kiiskeä, toukka särkikaloja. */
export type BaitId = 'worm' | 'maggot';

export interface PoleBait {
  id: BaitId;
  name: string;
  /** Houkuttelevuus lajeittain (kerroin, 1 = tavallinen). */
  appeal: Record<SpeciesId, number>;
  /** Hauen puraisun riski ilman peruketta (#512): syötti nielaistaan syvälle. */
  biteRisk: number;
}

export const BAITS: Record<BaitId, PoleBait> = {
  worm: {
    id: 'worm',
    name: 'Mato',
    appeal: {
      perch: 1.15,
      pike: 0.6,
      roach: 0.9,
      zander: 0.8,
      trout: 1.1,
      bream: 1,
      ruffe: 1.25,
      burbot: 1.3,
      ide: 1,
      rainbow: 1.1,
      carp: 1,
      whitefish: 0.7,
    },
    biteRisk: 0.5,
  },
  maggot: {
    id: 'maggot',
    name: 'Toukka',
    appeal: {
      perch: 0.85,
      pike: 0.2,
      roach: 1.3,
      zander: 0.4,
      trout: 0.9,
      bream: 1.15,
      ruffe: 1,
      burbot: 0.5,
      ide: 1.1,
      rainbow: 0.9,
      carp: 1,
      whitefish: 1.3,
    },
    biteRisk: 0.4,
  },
};

export const BAIT_IDS = Object.keys(BAITS) as BaitId[];

/**
 * Kelaton onkivapa (#570). Vavan kärki on kauempana kalastajasta kuin
 * virvelissä, ja siima on vavan mittainen: koho heitetään heilauttamalla
 * enintään siiman mitan päähän kärjestä. Kala väsytetään vapaa nostamalla.
 */
export const POLE = {
  name: 'Onkivapa 5 m',
  /** Vavan kärki on näin kaukana kalastajasta katsesuuntaan (m). */
  reach: 4.2,
  /** Kärjen korkeus vedenpinnasta (m). */
  tipHeight: 3.2,
  /** Kärjestä kohoon ulottuva siima (m): pisin heitto kärjestä. */
  line: 5,
  /** Heittokerroin: heilautus on lyhyt, täydellä voimalla siima loppuu. */
  castFactor: 0.42,
  /** Kohon syvyyden säätö (m): syötti on näin syvällä kohon alla. */
  minDepth: 0.5,
  maxDepth: 4,
  depthStep: 0.25,
  defaultDepth: 1.5,
  /** Syötin vajoaminen kohon alle (m/s). */
  sinkRate: 0.5,
  /** Vavan jousto (siiman kestävyyden kerroin) ja väsytysvoima. */
  flex: 1.3,
  power: 0.75,
  /** Vapaa nostettaessa siima lyhenee kärjen ja kalan välillä (m/s). */
  liftSpeed: 0.7,
  /**
   * Väsytyksen loppu (#805): kun siimaa on kärjestä tätä vähemmän (m), NOSTA
   * pohjassa vapa nousee pystyyn `raiseTime` sekunnissa ja kärki tulee
   * kalastajaa kohti virvelin kärjen kohdalle. Näin kala nostetaan renkaan
   * edestä eikä neljän metrin päästä. NOSTA irti vapa laskeutuu yhtä nopeasti.
   */
  uprightLine: 3,
  raiseTime: 2.5,
  /**
   * Laskettu vapa antaa kalan vetää näin kevyesti (kg), kunnes koko siima on
   * ulkona; sen jälkeen veto on vavan ja siiman varassa.
   */
  giveForce: 0.6,
  /** Näykkäisyjä ennen vientiä (vähintään, enintään). */
  nibbles: [1, 4] as const,
  /** Näykkäisyjen väli (s). */
  nibbleGap: [0.5, 1.3] as const,
  /** Vienti kestää vaikeustason iskuikkunan tällä kertoimella. */
  runWindow: 1.5,
  /** Syötti kiinnostaa suurkaloja vähemmän kuin iso viehe. */
  bigFish: 0.7,
  /**
   * Kala säikkyy kalastajaa: kalastajan ja kohon väli (m), jota lähempänä
   * kala kääntyy pois. Mitataan kalastajasta, koska kärki on kaukana.
   */
  shyDistance: 3.5,
} as const;

/** Kohon syvyys sallitulle välille ja säätöaskeleeseen. */
export function clampFloatDepth(d: number): number {
  const step = Math.round(d / POLE.depthStep) * POLE.depthStep;
  return Math.max(
    POLE.minDepth,
    Math.min(POLE.maxDepth, Number.isFinite(step) ? step : POLE.defaultDepth),
  );
}

/**
 * Pilkit (#140). Pilkkiä ei uiteta vaan nostellaan: nykäisy nostaa sen,
 * se vajoaa takaisin (`settle` s) ja jää hetkeksi paikalleen. Kala kiinnostuu
 * liikkeestä (`moveAppeal`) ja ottaa useimmin nykäisyn jälkeisellä tauolla
 * (`pauseAppeal`, `pauseTime` s). Pitkään paikallaan ollut pilkki kiinnostaa
 * vain, jos siinä on syötti (`stillAppeal`).
 */
export type IceLureId = 'vertical' | 'balance' | 'mormyshka';

export interface IceLure {
  id: IceLureId;
  name: string;
  /** Vajoaminen avannosta alas (m/s). */
  sinkRate: number;
  /** Nykäisyn nosto (m) ja aika, jossa pilkki palaa takaisin paikalleen (s). */
  lift: number;
  settle: number;
  moveAppeal: number;
  pauseAppeal: number;
  /** Tauko houkuttaa näin kauan (s), sitten kiinnostus hiipuu `stillAppeal`iin. */
  pauseTime: number;
  stillAppeal: number;
  /** Houkuttelevuus lajeittain (kerroin, 1 = tavallinen). */
  appeal: Record<SpeciesId, number>;
  /** Suurkalojen kiinnostus (kerroin). */
  bigFish: number;
  /** Hauen puraisun riski ilman peruketta (#512). */
  biteRisk: number;
}

export const ICE_LURES: Record<IceLureId, IceLure> = {
  // Yleispilkki: välkkyy vajotessaan, kelpaa ahvenelle ja mateelle.
  vertical: {
    id: 'vertical',
    name: 'Pystypilkki',
    sinkRate: 1.2,
    lift: 0.5,
    settle: 0.6,
    moveAppeal: 0.55,
    pauseAppeal: 1,
    pauseTime: 5,
    stillAppeal: 0.12,
    appeal: {
      perch: 1.2,
      pike: 0.7,
      roach: 0.5,
      zander: 0.8,
      trout: 0.9,
      bream: 0.3,
      ruffe: 0.8,
      burbot: 1.2,
      ide: 0.5,
      rainbow: 0.9,
      carp: 0.1,
      whitefish: 0.7,
    },
    bigFish: 1,
    biteRisk: 0.9,
  },
  // Tasapainopilkki liukuu nykäisystä kaaressa sivulle ja palaa avannon alle:
  // isojen ahventen ja petokalojen pilkki, joka ottaa lyhyellä tauolla.
  balance: {
    id: 'balance',
    name: 'Tasapainopilkki',
    sinkRate: 1,
    lift: 0.6,
    settle: 1.1,
    moveAppeal: 0.75,
    pauseAppeal: 1.15,
    pauseTime: 3,
    stillAppeal: 0.06,
    appeal: {
      perch: 1.25,
      pike: 1,
      roach: 0.2,
      zander: 1.2,
      trout: 1.1,
      bream: 0.1,
      ruffe: 0.4,
      burbot: 0.5,
      ide: 0.4,
      rainbow: 1,
      carp: 0,
      whitefish: 0.5,
    },
    bigFish: 1.3,
    biteRisk: 1.2,
  },
  // Morri ja toukka: pieni värisevä pilkki, joka kelpaa särkikaloille ja
  // kiiskelle ja toimii syötin ansiosta paikallaankin.
  mormyshka: {
    id: 'mormyshka',
    name: 'Morri ja toukka',
    sinkRate: 0.5,
    lift: 0.15,
    settle: 0.3,
    moveAppeal: 0.8,
    pauseAppeal: 1,
    pauseTime: 8,
    stillAppeal: 0.5,
    appeal: {
      perch: 1,
      pike: 0.15,
      roach: 1.3,
      zander: 0.3,
      trout: 0.8,
      bream: 1,
      ruffe: 1.3,
      burbot: 0.6,
      ide: 0.9,
      rainbow: 0.8,
      carp: 0.3,
      whitefish: 1.2,
    },
    bigFish: 0.6,
    biteRisk: 0.4,
  },
};

export const ICE_LURE_IDS = Object.keys(ICE_LURES) as IceLureId[];

/**
 * Kuinka herkästi laji ottaa pilkkiin (#140, kerroin kuten `lureInterest`):
 * ahven, kiiski ja made ovat talven pilkkikaloja, särkikalat ottavat morriin
 * ja hauki tarttuu pilkkiin harvoin.
 */
export const ICE_INTEREST: Record<SpeciesId, number> = {
  perch: 1,
  pike: 0.25,
  roach: 1.1,
  zander: 0.6,
  trout: 0.6,
  bream: 0.3,
  ruffe: 0.9,
  burbot: 0.9,
  ide: 0.4,
  rainbow: 0.6,
  carp: 0.05,
  whitefish: 0.7,
};

/**
 * Pilkki pysyy yhdessä kohdassa, joten kala ehtii tutkia sitä: se lähtee
 * perään ja iskee harvemmin kuin ohi uivaan vieheeseen. Kerroin lajin
 * `ICE_INTEREST`-arvolle; viritetty pilkkijäsimulaatiolla (`iceAngler.test.ts`).
 */
export const ICE_BITE = 0.4;

/**
 * Paikallaan nouseva ja laskeva pilkki näkyy ja kuuluu lähemmäs kuin järven
 * halki uiva viehe: kerroin kalan havaintoetäisyydelle. Vaikeustason
 * havaintokerroin (`senseRange`) vaikuttaa lievempänä (potenssiin 0,75), jotta
 * avannon paikka ratkaisee helpollakin ja kalaa etsitään kairaamalla.
 */
export const ICE_SENSE = 0.8;

/**
 * Pilkkivapa (#140): lyhyt vapa ja pieni kela. Kalastaja on avannon vieressä,
 * ja siima kulkee suoraan alas.
 */
export const ICE_ROD = {
  name: 'Pilkkivapa',
  /** Vavan kärki on näin kaukana kalastajasta katsesuuntaan (m). */
  reach: 0.9,
  /** Kärjen korkeus jäästä (m). */
  tipHeight: 0.6,
  /** Vavan jousto (siiman kestävyyden kerroin) ja väsytysvoima. */
  flex: 1.15,
  power: 0.7,
  /** Kelaus (m/s) ja pikakelaus, kun pilkki nostetaan pois avannosta. */
  reelSpeed: 0.9,
  fastReel: 4,
  /** Pilkin syvyyden säätö (m): matalin kohta ja askel. */
  minDepth: 0.5,
  depthStep: 0.25,
  /** Laskettaessa pilkki pysähtyy näin paljon pohjan yläpuolelle (m). */
  offBottom: 0.3,
  /** Uusi nykäisy aikaisintaan näin pian (s). */
  twitchCooldown: 0.25,
  /** Napin pito tätä pidempään kelaa pilkkiä ylös; lyhyempi painallus on nykäisy (s). */
  holdTime: 0.35,
  /** Nostettava kala on näin lähellä avantoa (m). */
  landReach: 0.3,
} as const;

/**
 * Perhovavat luokittain: luokka määrää, kuinka isoa perhoa vapa kääntää ja
 * kuinka nopeasti kala väsyy. Perhovapa on virvelivapaa pehmeämpi.
 */
export type FlyRodId = 'fly6' | 'fly8' | 'fly10';

export interface FlyRod {
  id: FlyRodId;
  name: string;
  castFactor: number;
  /** Tippetin kestävyyden kerroin: pehmeä vapa vaimentaa nykäykset. */
  flex: number;
  /** Kalan väsymisen kerroin. */
  power: number;
  /** Suurin perho (cm), jonka vapa kääntää; isompi lyhentää heittoa. */
  maxFly: number;
}

export const FLY_RODS: Record<FlyRodId, FlyRod> = {
  fly6: { id: 'fly6', name: 'Perhovapa #6', castFactor: 1.05, flex: 1.25, power: 0.75, maxFly: 10 },
  fly8: { id: 'fly8', name: 'Perhovapa #8', castFactor: 1, flex: 1.1, power: 1, maxFly: 20 },
  fly10: { id: 'fly10', name: 'Perhovapa #10', castFactor: 0.95, flex: 1, power: 1.3, maxFly: 30 },
};

export const FLY_ROD_IDS = Object.keys(FLY_RODS) as FlyRodId[];

/** Perhosiimat: kelluva pitää perhon pinnan tuntumassa, uppoava vie sen syvälle. */
export type FlyLineId = 'floating' | 'intermediate' | 'sinking';

export interface FlyLine {
  id: FlyLineId;
  name: string;
  /** Siiman vajoaminen (m/s), lisätään perhon omaan vajoamiseen. */
  sinkRate: number;
  /** Vedon nosto (m/s per m/s): uppoava siima pitää perhon syvällä vedossakin. */
  lift: number;
  /** Syvin perhon syvyys (m): kelluvalla siimalla perukkeen mitta. */
  maxDepth: number;
  castFactor: number;
}

export const FLY_LINES: Record<FlyLineId, FlyLine> = {
  floating: {
    id: 'floating',
    name: 'Kelluva',
    sinkRate: 0,
    lift: 0,
    maxDepth: 1.2,
    castFactor: 1,
  },
  intermediate: {
    id: 'intermediate',
    name: 'Intermediate',
    sinkRate: 0.05,
    lift: 0,
    maxDepth: Infinity,
    castFactor: 1.03,
  },
  sinking: {
    id: 'sinking',
    name: 'Uppoava',
    sinkRate: 0.12,
    lift: -0.1,
    maxDepth: Infinity,
    castFactor: 0.97,
  },
};

export const FLY_LINE_IDS = Object.keys(FLY_LINES) as FlyLineId[];

/** Perhon peruke: tavallinen, näkymätön fluorohiili tai hauen hampaat kestävä teräs. */
export type FlyLeaderId = 'mono' | 'fluoro' | 'steel';

export interface FlyLeader {
  id: FlyLeaderId;
  name: string;
  /** Perukkeen kestävyys (kg). */
  strength: number;
  /** Hauen hampaiden puraisun kerroin (1 = katkeaa kuten ilman peruketta). */
  biteOff: number;
  /** Houkuttelevuus muille kuin hauelle (hauki ei arkaile). */
  appeal: number;
}

export const FLY_LEADERS: Record<FlyLeaderId, FlyLeader> = {
  mono: { id: 'mono', name: 'Tavallinen', strength: 7, biteOff: 1, appeal: 1 },
  fluoro: { id: 'fluoro', name: 'Fluorohiili', strength: 9, biteOff: 0.35, appeal: 1.08 },
  steel: { id: 'steel', name: 'Teräs', strength: 11, biteOff: 0, appeal: 0.85 },
};

export const FLY_LEADER_IDS = Object.keys(FLY_LEADERS) as FlyLeaderId[];

/** Perhot. */
export type FlyId = 'pikeStreamer' | 'popper' | 'perchStreamer' | 'nymph' | 'weedlessStreamer';

export interface Fly {
  id: FlyId;
  name: string;
  /** Pituus (cm). */
  size: number;
  /** Vajoaminen (m/s) kelluvalla siimalla; negatiivinen kelluu pinnassa. */
  sinkRate: number;
  /** Nousu vedettäessä (m/s per m/s). */
  lift: number;
  /** Syvin uintisyvyys (m); popperi pysyy pinnassa. */
  maxDepth: number;
  castFactor: number;
  appeal: Record<SpeciesId, number>;
  /** Paikallaan leijuvan perhon houkuttelevuus (0–1). */
  stillAppeal: number;
  /** Vedon jälkeisen tauon houkuttelevuus hauelle ja suurkaloille (0–1). */
  pauseAppeal: number;
  snagRisk: number;
  /** Ruohosuoja 0–1 (#364), kuten vieheillä. */
  weedGuard: number;
  /** Hauen puraisun riski ilman teräsperuketta (#512), kuten vieheillä. */
  biteRisk: number;
  /** Suurkalojen mieltymys. */
  bigFish: number;
  /** Pintaperho roiskii vedettäessä. */
  surface: boolean;
}

export const FLIES: Record<FlyId, Fly> = {
  pikeStreamer: {
    id: 'pikeStreamer',
    name: 'Hauki-streameri',
    size: 20,
    sinkRate: 0.04,
    lift: 0.15,
    maxDepth: Infinity,
    castFactor: 0.92,
    appeal: {
      perch: 0.45,
      pike: 1.6,
      roach: 0.1,
      zander: 0.7,
      trout: 0.8,
      bream: 0.05,
      ruffe: 0.1,
      burbot: 0.5,
      ide: 0.4,
      rainbow: 0.9,
      carp: 0.05,
      whitefish: 0.2,
    },
    stillAppeal: 0.45,
    pauseAppeal: 0.95,
    snagRisk: 0.6,
    weedGuard: 0,
    biteRisk: 0.07,
    bigFish: 1.5,
    surface: false,
  },
  popper: {
    id: 'popper',
    name: 'Pintapopperi',
    size: 8,
    sinkRate: -0.5,
    lift: 0,
    maxDepth: 0,
    castFactor: 0.9,
    appeal: {
      perch: 1,
      pike: 1.3,
      roach: 0.3,
      zander: 0.2,
      trout: 0.9,
      bream: 0.1,
      ruffe: 0.05,
      burbot: 0.05,
      ide: 1.2,
      rainbow: 1,
      carp: 0.1,
      whitefish: 0.4,
    },
    stillAppeal: 0.2,
    pauseAppeal: 0.6,
    snagRisk: 0.15,
    weedGuard: 0,
    biteRisk: 0.15,
    bigFish: 1.1,
    surface: true,
  },
  perchStreamer: {
    id: 'perchStreamer',
    name: 'Ahven-streameri',
    size: 6,
    sinkRate: 0.07,
    lift: 0.2,
    maxDepth: Infinity,
    castFactor: 1,
    appeal: {
      perch: 1.4,
      pike: 0.8,
      roach: 0.4,
      zander: 1,
      trout: 1.3,
      bream: 0.3,
      ruffe: 0.8,
      burbot: 0.8,
      ide: 1.1,
      rainbow: 1.3,
      carp: 0.2,
      whitefish: 0.6,
    },
    stillAppeal: 0.3,
    pauseAppeal: 0.6,
    snagRisk: 0.8,
    weedGuard: 0,
    biteRisk: 0.3,
    bigFish: 0.8,
    surface: false,
  },
  nymph: {
    id: 'nymph',
    name: 'Nymfi',
    size: 1.5,
    sinkRate: 0.12,
    lift: 0.25,
    maxDepth: Infinity,
    castFactor: 1.05,
    appeal: {
      perch: 1,
      pike: 0.2,
      roach: 1.5,
      zander: 0.6,
      trout: 1.4,
      bream: 1.2,
      ruffe: 1.2,
      burbot: 0.6,
      ide: 1.3,
      rainbow: 1.4,
      carp: 1.3,
      whitefish: 1.5,
    },
    stillAppeal: 0.7,
    pauseAppeal: 0.7,
    snagRisk: 1.1,
    weedGuard: 0,
    biteRisk: 0.35,
    bigFish: 0.6,
    surface: false,
  },
  weedlessStreamer: {
    id: 'weedlessStreamer',
    name: 'Ruohostreameri',
    size: 18,
    sinkRate: 0.03,
    lift: 0.15,
    maxDepth: Infinity,
    castFactor: 0.9,
    appeal: {
      perch: 0.4,
      pike: 1.5,
      roach: 0.1,
      zander: 0.6,
      trout: 0.7,
      bream: 0.05,
      ruffe: 0.1,
      burbot: 0.4,
      ide: 0.4,
      rainbow: 0.8,
      carp: 0.05,
      whitefish: 0.3,
    },
    stillAppeal: 0.45,
    pauseAppeal: 0.95,
    snagRisk: 0.3,
    weedGuard: 0.85,
    biteRisk: 0.08,
    bigFish: 1.4,
    surface: false,
  },
};

export const FLY_IDS = Object.keys(FLIES) as FlyId[];

/**
 * Perhoheiton kantama suhteessa vieheeseen: painoton perho lentää siiman
 * varassa, joten renkaasta heitto jää noin 12–24 metriin.
 */
export const FLY_CAST_FACTOR = 0.5;

/**
 * Pelaajan varusteet. Vaihdetaan vieheen ollessa kelalla. Kalastajalla on
 * mukana sekä virveli- että perhovälineet; `method` kertoo, kumpi on käytössä.
 */
export interface Tackle {
  rod: RodId;
  lure: LureId;
  /** Jigin paino ja vaapun uintisyvyys (#363); muut vieheet eivät käytä niitä. */
  jigWeight: JigWeightId;
  crankDepth: CrankDepthId;
  line: LineId;
  /** Teräsperuke: hauki ei katkaise siimaa, mutta muut lajit arkailevat. */
  leader: boolean;
  method: Method;
  flyRod: FlyRodId;
  flyLine: FlyLineId;
  flyLeader: FlyLeaderId;
  fly: FlyId;
  /** Onki (#570): syötti ja kohon syvyys (m). Siima ja peruke ovat virvelin. */
  bait: BaitId;
  floatDepth: number;
  /** Pilkki (#140). Siima ja peruke ovat virvelin. */
  iceLure: IceLureId;
}

/**
 * Aloittelijan varusteet: monipuolinen lusikka, keskipaksu siima ja
 * perusvapa; perhona #8, kelluva siima, teräsperuke ja hauki-streameri.
 */
export const DEFAULT_TACKLE: Tackle = {
  rod: 'medium',
  lure: 'spoon',
  jigWeight: 'g10',
  crankDepth: 'mid',
  line: 'medium',
  leader: false,
  method: 'spin',
  flyRod: 'fly8',
  flyLine: 'floating',
  flyLeader: 'steel',
  fly: 'pikeStreamer',
  bait: 'worm',
  floatDepth: POLE.defaultDepth,
  iceLure: 'vertical',
};

export const isFly = (t: Tackle) => t.method === 'fly';

/** Onki (#570): kelaton vapa, koho ja syötti. */
export const isPole = (t: Tackle) => t.method === 'pole';

/** Pilkki (#140): lyhyt vapa ja pilkki avannosta. */
export const isIce = (t: Tackle) => t.method === 'ice';

/**
 * Kauden varusteet (#140): jäällä kalastetaan pilkillä ja avovedessä pelaajan
 * valitsemalla tavalla. Muut varusteet (siima, peruke, vieheet) säilyvät, joten
 * kauden vaihto ei hukkaa pelaajan valintoja.
 */
export function seasonTackle(t: Tackle, season: Season): Tackle {
  if (hasIce(season)) return isIce(t) ? t : { ...t, method: 'ice' };
  return isIce(t) ? { ...t, method: 'spin' } : t;
}

/** Siiman (perhossa perukkeen) todellinen kestävyys (kg) vavan jousto huomioiden. */
export const breakingStrength = (t: Tackle) =>
  isFly(t)
    ? FLY_LEADERS[t.flyLeader].strength * FLY_RODS[t.flyRod].flex
    : LINES[t.line].strength * (isPole(t) ? POLE.flex : isIce(t) ? ICE_ROD.flex : RODS[t.rod].flex);

/** Vavan väsytysvoima. */
export const rodPower = (t: Tackle) =>
  isPole(t)
    ? POLE.power
    : isIce(t)
      ? ICE_ROD.power
      : (isFly(t) ? FLY_RODS[t.flyRod] : RODS[t.rod]).power;

/** Teräsperuke karkottaa muita kuin haukea hieman. */
export const LEADER_SHYNESS = 0.85;

/**
 * Hauen hampaat (#512): siima katkeaa yleensä heti iskun jälkeen, kun
 * voimissaan oleva hauki riuhtoo vieheen nielaistuna. Kun kalan kestävyys on
 * yli `early`, puraisun todennäköisyys sekunnissa on `rate` · vieheen
 * `biteRisk`; väsyneempi hauki puraisee harvoin (`late`).
 */
export const BITE_OFF = { early: 0.75, rate: 0.25, late: 0.002 };

/** Hauen puraisun todennäköisyys sekunnissa näillä varusteilla. */
export function biteOffRate(t: Tackle, stamina: number): number {
  const guard = isFly(t) ? FLY_LEADERS[t.flyLeader].biteOff : t.leader ? 0 : 1;
  const risk = isFly(t)
    ? FLIES[t.fly].biteRisk
    : isPole(t)
      ? BAITS[t.bait].biteRisk
      : isIce(t)
        ? ICE_LURES[t.iceLure].biteRisk
        : LURES[t.lure].biteRisk;
  return guard * (stamina > BITE_OFF.early ? risk * BITE_OFF.rate : BITE_OFF.late);
}

/** Suurkalat pitävät isosta ja hitaasta vieheestä. */
const BIG_FISH_LURE: Record<LureId, number> = {
  wobbler: 1.3,
  spoon: 1.2,
  jig: 0.8,
  spinner: 0.6,
  weedless: 1.2,
};

/** Vieheen tai perhon ominaisuudet vedessä ja kaloille (siima ja vapa mukana). */
export interface Bait {
  sinkRate: number;
  lift: number;
  maxDepth: number;
  castFactor: number;
  stillAppeal: number;
  /** Vedon jälkeisen tauon houkuttelevuus hauelle ja suurkaloille. */
  pauseAppeal: number;
  snagRisk: number;
  /** Ruohosuoja 0–1 (#364). */
  weedGuard: number;
  bigFish: number;
  /** Pintaperho (popperi). */
  surface: boolean;
  /** Vastuksen kerroin vedessä (syvän vaapun iso lippa). */
  drag: number;
}

/** Heiton kerroin, kun viehe ei sovi vavan heittopainoon (kuten liian iso perho). */
export const CAST_WEIGHT_PENALTY = 0.8;

/** Virvelin vieheen ominaisuudet säätöineen (jigin paino, vaapun syvyys). */
export function lureTuning(t: Pick<Tackle, 'lure' | 'jigWeight' | 'crankDepth'>): LureTuning {
  if (t.lure === 'jig') return JIG_WEIGHTS[t.jigWeight];
  if (t.lure === 'wobbler') return CRANK_DEPTHS[t.crankDepth];
  const l = LURES[t.lure];
  return {
    grams: LURE_GRAMS[t.lure],
    sinkRate: l.sinkRate,
    lift: l.lift,
    maxDepth: l.maxDepth,
    castFactor: l.castFactor,
    snagRisk: l.snagRisk,
    stillAppeal: l.stillAppeal,
    bigFish: BIG_FISH_LURE[t.lure],
    drag: 1,
    appeal: {},
  };
}

/** Viehe sopii vavan heittopainoon. */
export function fitsCastWeight(t: Tackle): boolean {
  const g = lureTuning(t).grams;
  const [min, max] = RODS[t.rod].castWeight;
  return g >= min && g <= max;
}

/** Käytössä olevan vieheen tai perhon ominaisuudet. */
export function baitOf(t: Tackle): Bait {
  if (isIce(t)) {
    // Pilkki kulkee vain pystysuunnassa; liike ja tauot lasketaan `ICE_LURES`ista.
    const l = ICE_LURES[t.iceLure];
    return {
      sinkRate: l.sinkRate,
      lift: 0,
      maxDepth: Infinity,
      castFactor: 0,
      stillAppeal: l.stillAppeal,
      pauseAppeal: l.pauseAppeal,
      snagRisk: 0,
      weedGuard: 0,
      bigFish: l.bigFish,
      surface: false,
      drag: 1,
    };
  }
  if (isPole(t))
    // Koho pitää syötin paikallaan säädetyssä syvyydessä (pohja voi tulla vastaan).
    return {
      sinkRate: POLE.sinkRate,
      lift: 0,
      maxDepth: t.floatDepth,
      castFactor: POLE.castFactor * LINES[t.line].castFactor,
      stillAppeal: 1,
      pauseAppeal: 1,
      snagRisk: 0,
      weedGuard: 0,
      bigFish: POLE.bigFish,
      surface: false,
      drag: 1,
    };
  if (!isFly(t)) {
    const l = lureTuning(t);
    const rod = RODS[t.rod];
    // Vavan heittopainon ulkopuolinen viehe: vapa ei lataudu tai ei jaksa heittää.
    const fits = l.grams >= rod.castWeight[0] && l.grams <= rod.castWeight[1];
    return {
      sinkRate: l.sinkRate,
      lift: l.lift,
      maxDepth: l.maxDepth,
      castFactor:
        l.castFactor * LINES[t.line].castFactor * rod.castFactor * (fits ? 1 : CAST_WEIGHT_PENALTY),
      stillAppeal: l.stillAppeal,
      pauseAppeal: l.stillAppeal,
      snagRisk: l.snagRisk,
      weedGuard: LURES[t.lure].weedGuard,
      bigFish: l.bigFish,
      surface: false,
      drag: l.drag,
    };
  }
  const f = FLIES[t.fly];
  const line = FLY_LINES[t.flyLine];
  const rod = FLY_RODS[t.flyRod];
  // Liian iso perho kevyelle vavalle: siima ei käänny, ja heitto lyhenee.
  const turnover = f.size > rod.maxFly ? 0.8 : 1;
  return {
    // Uppoava siima vetää popperinkin pinnan alle vedettäessä, mutta se nousee tauolla.
    sinkRate: f.sinkRate + line.sinkRate,
    lift: f.lift + line.lift,
    maxDepth: Math.min(f.surface && line.id !== 'sinking' ? 0 : f.maxDepth, line.maxDepth),
    castFactor: FLY_CAST_FACTOR * f.castFactor * line.castFactor * rod.castFactor * turnover,
    stillAppeal: f.stillAppeal,
    pauseAppeal: f.pauseAppeal,
    snagRisk: f.snagRisk,
    weedGuard: f.weedGuard,
    bigFish: f.bigFish,
    surface: f.surface,
    drag: 1,
  };
}

/** Varusteiden houkuttelevuuskerroin lajille. */
export function tackleAppeal(t: Tackle, species: SpeciesId): number {
  if (isFly(t)) {
    const leader = species === 'pike' ? 1 : FLY_LEADERS[t.flyLeader].appeal;
    return FLIES[t.fly].appeal[species] * leader;
  }
  if (isPole(t)) {
    const leader = t.leader && species !== 'pike' ? LEADER_SHYNESS : 1;
    return BAITS[t.bait].appeal[species] * LINES[t.line].appeal * leader;
  }
  if (isIce(t)) {
    const leader = t.leader && species !== 'pike' ? LEADER_SHYNESS : 1;
    return ICE_LURES[t.iceLure].appeal[species] * LINES[t.line].appeal * leader;
  }
  const leader = t.leader && species !== 'pike' ? LEADER_SHYNESS : 1;
  const tuning = lureTuning(t).appeal[species] ?? 1;
  return LURES[t.lure].appeal[species] * tuning * LINES[t.line].appeal * leader;
}

export function tackleCastFactor(t: Tackle): number {
  return baitOf(t).castFactor;
}

/**
 * Suurin mahdollinen heittokerroin millä tahansa varusteilla (palvelimen
 * tarkistus). Perhoheitto jää aina virveliheittoa lyhyemmäksi.
 */
export const MAX_CAST_FACTOR = Math.max(
  ...ROD_IDS.flatMap((rod) =>
    LINE_IDS.flatMap((line) =>
      LURE_IDS.flatMap((lure) =>
        JIG_WEIGHT_IDS.flatMap((jigWeight) =>
          CRANK_DEPTH_IDS.map((crankDepth) =>
            tackleCastFactor({ ...DEFAULT_TACKLE, rod, line, lure, jigWeight, crankDepth }),
          ),
        ),
      ),
    ),
  ),
);

const isKey = (table: object, v: unknown) => typeof v === 'string' && Object.hasOwn(table, v);

export function isTackle(v: unknown): v is Tackle {
  if (!v || typeof v !== 'object') return false;
  const t = v as Record<string, unknown>;
  return (
    isKey(RODS, t.rod) &&
    isKey(LURES, t.lure) &&
    isKey(JIG_WEIGHTS, t.jigWeight) &&
    isKey(CRANK_DEPTHS, t.crankDepth) &&
    isKey(LINES, t.line) &&
    typeof t.leader === 'boolean' &&
    isKey(METHODS, t.method) &&
    isKey(FLY_RODS, t.flyRod) &&
    isKey(FLY_LINES, t.flyLine) &&
    isKey(FLY_LEADERS, t.flyLeader) &&
    isKey(FLIES, t.fly) &&
    isKey(BAITS, t.bait) &&
    typeof t.floatDepth === 'number' &&
    clampFloatDepth(t.floatDepth) === t.floatDepth &&
    isKey(ICE_LURES, t.iceLure)
  );
}

/**
 * Tallennetut tai verkosta tulleet varusteet: puuttuvat kentät (esim. vanha
 * tallennus ilman vapaa tai perhovälineitä) täytetään oletuksilla. Kelvoton
 * arvo antaa null.
 */
export function parseTackle(v: unknown): Tackle | null {
  if (!v || typeof v !== 'object') return null;
  const given = Object.entries(v).filter(([, x]) => x !== undefined);
  const t = { ...DEFAULT_TACKLE, ...(Object.fromEntries(given) as Partial<Tackle>) };
  if (!isTackle(t)) return null;
  return {
    rod: t.rod,
    lure: t.lure,
    jigWeight: t.jigWeight,
    crankDepth: t.crankDepth,
    line: t.line,
    leader: t.leader,
    method: t.method,
    flyRod: t.flyRod,
    flyLine: t.flyLine,
    flyLeader: t.flyLeader,
    fly: t.fly,
    bait: t.bait,
    floatDepth: t.floatDepth,
    iceLure: t.iceLure,
  };
}

/** Säätö palvelimen lokeihin: "5 g", "syvä". */
const VARIANT_NAMES: Record<JigWeightId | CrankDepthId, string> = {
  g5: '5 g',
  g10: '10 g',
  g20: '20 g',
  shallow: 'matala',
  mid: 'keski',
  deep: 'syvä',
};

/** Vieheen säätö, jos vieheellä on sellainen (jigi ja vaappu). */
export function lureVariant(
  t: Pick<Tackle, 'lure' | 'jigWeight' | 'crankDepth'>,
): JigWeightId | CrankDepthId | null {
  return t.lure === 'jig' ? t.jigWeight : t.lure === 'wobbler' ? t.crankDepth : null;
}

export const isLureVariant = (v: unknown): v is JigWeightId | CrankDepthId =>
  isKey(VARIANT_NAMES, v);

/** Vieheen nimi säätöineen: "Jigi 20 g", "Vaappu syvä". */
function lureLabel(t: Tackle): string {
  const v = lureVariant(t);
  return v ? `${LURES[t.lure].name} ${VARIANT_NAMES[v]}` : LURES[t.lure].name;
}

/** Varusteet lyhyesti HUD:iin. */
export function describeTackle(t: Tackle): string {
  if (isIce(t))
    return `${ICE_LURES[t.iceLure].name} · ${LINES[t.line].name}${t.leader ? ' · peruke' : ''}`;
  if (isPole(t))
    return `${BAITS[t.bait].name} · koho ${fmtDepth(t.floatDepth)} m · ${LINES[t.line].name}${t.leader ? ' · peruke' : ''}`;
  if (isFly(t))
    return `${FLIES[t.fly].name} · ${FLY_LINES[t.flyLine].name} · ${FLY_LEADERS[t.flyLeader].name}`;
  return `${lureLabel(t)} · ${LINES[t.line].name}${t.leader ? ' · peruke' : ''}`;
}

/** Varusteet kokonaan, vapa mukaan lukien (aula ja tulostaulu). */
export function describeFullTackle(t: Tackle): string {
  const rod = isIce(t)
    ? ICE_ROD.name
    : isPole(t)
      ? POLE.name
      : isFly(t)
        ? FLY_RODS[t.flyRod].name
        : RODS[t.rod].name;
  return `${rod} · ${describeTackle(t)}`;
}

/** Kohon syvyys tekstinä: "1,25". */
const fmtDepth = (d: number) => String(d).replace('.', ',');

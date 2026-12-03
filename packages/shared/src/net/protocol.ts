import { isSpeciesId, type SpeciesId } from '../fishing/fish';
import { clampFloatDepth } from '../fishing/gear';
import type { RaceStats } from '../game/raceStats';
import { CONTROL_CHARS, INVISIBLE_CHARS } from './text';

/** Yhteiset määrittelyt asiakkaan ja palvelimen välille. */

/** Colyseus-huonetyypin nimi. */
export const ROOM_NAME = 'lunki';

/**
 * Palvelimen protokollaversio (LunkiState.protocol). Uusi asiakas voi
 * olla jo julkaistu, vaikka pelikoneen palvelinta ei ole käynnistetty
 * uudelleen: asiakas ei lähetä vanhemmalle palvelimelle viestejä, joita se
 * ei tunne. Vanha palvelin ilman kenttää = 1.
 */
export const PROTOCOL_VERSION = 20;
/** Chat tuli versiossa 2. */
export const CHAT_PROTOCOL = 2;
/** Maalle juuttuneen vieheen siiman katkaisu (ClientMsg.landCut) tuli versiossa 3. */
export const LAND_CUT_PROTOCOL = 3;
/** Katsojat (JoinOptions.spectate, ClientMsg.spectate) tulivat versiossa 4. */
export const SPECTATE_PROTOCOL = 4;
/** Käsimerkit (ClientMsg.emote, ServerMsg.emote) tulivat versiossa 5. */
export const EMOTE_PROTOCOL = 5;
/**
 * Veneet (ClientMsg.boat, PlayerState.boat/seat/look) pelaajan omana
 * kulkupelinä tulivat versiossa 7 (versiossa 6 venekisa oli huoneen asetus).
 * Asiakas kertoo versionsa (JoinOptions.protocol): vanha asiakas ei osaa
 * venettä, joten se ei pääse huoneeseen, jossa joku on valinnut veneen.
 */
export const BOAT_PROTOCOL = 7;
/**
 * Ankkuri (#355): syötteen bitti 32 ja PlayerState.anchor… tulivat versiossa 8.
 * Vanha palvelin ei laske ankkuria, joten asiakas ei silloin tarjoa sitä.
 */
export const ANCHOR_PROTOCOL = 8;
/**
 * Paikanvaihto veneessä (#357): ClientMsg.seat ja PlayerState.seatAsk tulivat
 * versiossa 9. Vanha palvelin ei vaihda paikkoja, joten asiakas ei tarjoa sitä.
 */
export const SEAT_PROTOCOL = 9;
/**
 * Kisan tilastot tulossivulle (#367): ClientMsg.stats ja ServerMsg.stats
 * tulivat versiossa 10. Vanhan palvelimen kanssa näkyvät vain omat tilastot.
 */
export const STATS_PROTOCOL = 10;
/**
 * Vuodenaika (#427): SettingsState.season tuli versiossa 11. Vanha palvelin
 * ei tunne kautta, joten aula ei silloin tarjoa sitä ja kisa on kesällä.
 */
export const SEASON_PROTOCOL = 11;
/**
 * Rantautuminen (#457): syötteen bitti 64 (pääkonteksti maalla) ja
 * PlayerState.shore… tulivat versiossa 12. Vanhan palvelimen kanssa ranta on
 * seinä kuten ennen, eikä vanhan asiakkaan pelaaja nouse maihin.
 */
export const SHORE_PROTOCOL = 12;
/**
 * Täyttökisa (#458): SettingsState.inflate ja PlayerState.inflate…/fill…
 * tulivat versiossa 13. Vanha asiakas ei pääse huoneeseen, jossa täyttökisa
 * on valittu, eikä aula tarjoa sitä vanhan palvelimen kanssa.
 */
export const INFLATE_PROTOCOL = 13;
/**
 * Veneen vesillelasku täyttökisassa (#458): PlayerState.launch…/bail… tulivat
 * versiossa 14. Täyttökisaan pääsee vain asiakas, joka osaa äyskäröinnin.
 */
export const BAIL_PROTOCOL = 14;
/**
 * Aloitus ilman muiden valmiutta (#539): ClientMsg.start ottaa vastaan
 * StartOptions-viestin versiosta 15. Vanha palvelin odottaa aina kaikkia,
 * joten asiakas ei silloin tarjoa Aloita silti -nappia.
 */
export const FORCE_START_PROTOCOL = 15;
/**
 * Siika (#535) tuli lajiksi versiossa 16, ja se on oletuslajistossa. Vanha
 * asiakas ei tunne sitä ja arpoisi eri kalakannan, joten se ei pääse
 * huoneeseen, jonka lajistossa on siika.
 */
export const WHITEFISH_PROTOCOL = 16;
/**
 * Botit (#624): SettingsState.bots ja botLevel tulivat versiossa 17. Vanha
 * palvelin ei tunne botteja, joten aula ei silloin tarjoa niitä. Vanhalle
 * asiakkaalle botit näkyvät tavallisina pelaajina.
 */
export const BOT_PROTOCOL = 17;
/**
 * Pintaan noussut kala muille (#813): ClientMsg.surfaced ja ServerMsg.surfaced
 * tulivat versiossa 18. Vanhan palvelimen kanssa muut näkevät vain siiman ja
 * noston saaliin tullessa.
 */
export const SURFACED_PROTOCOL = 18;
/**
 * Muiden kohon syvyys (#822): ServerMsg.floatDepth tuli versiossa 19. Palvelin
 * saa syvyyden varusteista (ClientMsg.tackle). Vanhan palvelimen kanssa muiden
 * koho on aina pystyssä.
 */
export const FLOAT_DEPTH_PROTOCOL = 19;

/**
 * Talvi ja pilkki (#140): kelkan fysiikka, kairaus (syötteen bitti 64 jäällä),
 * `LunkiState.holes`, `PlayerState.drill`, ServerMsg.crack ja ServerMsg.iceFall
 * tulivat versiossa 20. Vanha palvelin ei tunne jäätä, joten aula ei silloin
 * tarjoa talvea, eikä vanha asiakas pääse talven huoneeseen.
 */
export const ICE_PROTOCOL = 20;

/** Oletuspelaajamäärä huoneessa. Rakenne sallii isomman. */
export const DEFAULT_MAX_PLAYERS = 8;
export const MAX_PLAYERS_LIMIT = 32;

export const NAME_MAX_LENGTH = 16;

/** Huonekoodin merkit: ei sekoittuvia (0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;
export const CODE_PREFIX = 'LUNKI-';

/** Arpoo huonekoodin (pelkkä tunnisteosa, esim. "4F7K"). */
export function randomRoomCode(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++)
    s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]!;
  return s;
}

/** Näytettävä muoto: LUNKI-4F7K. */
export const formatRoomCode = (code: string) => `${CODE_PREFIX}${code}`;

/**
 * Tulkitsee käyttäjän kirjoittaman koodin tai linkin. Hyväksyy esim.
 * "lunki-4f7k", "4F7K", " 4f 7k " ja "https://…/?huone=LUNKI-4F7K".
 * Palauttaa tunnisteosan tai null, jos koodi ei kelpaa.
 */
export function parseRoomCode(input: string): string | null {
  let s = input.trim();
  const fromUrl = /[?&]huone=([^&#]+)/i.exec(s);
  if (fromUrl) s = decodeURIComponent(fromUrl[1]!);
  s = s.toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith('LUNKI')) s = s.slice(5);
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/** Siistii nimimerkin: ei ohjausmerkkejä, korkeintaan 16 merkkiä. */
export function sanitizeName(name: unknown): string {
  const s = typeof name === 'string' ? name.slice(0, NAME_MAX_LENGTH * 4) : '';
  const printable = s.replace(CONTROL_CHARS, '').replace(INVISIBLE_CHARS, '');
  const clean = printable.trim().replace(/\s+/g, ' ');
  return [...clean].slice(0, NAME_MAX_LENGTH).join('') || 'Kalastaja';
}

/** Liittymisen valinnat (create/join). */
export interface JoinOptions {
  name: string;
  /** Selaimen muistiin tallennettu satunnainen tunniste. */
  playerId: string;
  /**
   * Kisan aikana: jos kisaan ei pääse mukaan (huoneen asetus), liitytään
   * katsojaksi. Vanha palvelin ei tunne valintaa ja hylkää liittymisen.
   */
  spectate?: boolean;
  /**
   * Iso näyttö (#564): liitytään aina katsojaksi, myös aulaan ja kesken
   * kisan, eikä uudessa kisassa siirrytä kalastajaksi. Vanha palvelin ei
   * tunne valintaa; asiakas pyytää silloin aulassa katsojaksi.
   */
  watch?: boolean;
  /** Asiakkaan PROTOCOL_VERSION; vanha asiakas ei lähetä. */
  protocol?: number;
}

/**
 * Palvelimen syyt hylätä liittyminen koodeina (virheen viesti); asiakas
 * kääntää ne pelaajan kielelle.
 */
export const JoinRefusal = {
  closed: 'late-join-closed',
  returnOnly: 'late-join-return-only',
  full: 'room-full',
  /** Palvelimella on jo enimmäismäärä huoneita. */
  serverFull: 'server-full',
  /** Asiakas on liian vanha huoneen kisaan (esim. huoneessa on vene). */
  outdated: 'client-outdated',
} as const;
export type JoinRefusalCode = (typeof JoinRefusal)[keyof typeof JoinRefusal];

/**
 * Palvelimen virheilmoitus aulassa (ServerMsg.error): koodi ja tarvittaessa
 * pelaajien nimet. Asiakas kääntää koodin; vanha palvelin lähetti valmiin
 * suomenkielisen lauseen.
 */
export type RoomErrorCode = 'host-only' | 'need-angler' | 'not-ready' | 'outdated-peer';
export interface RoomError {
  code: RoomErrorCode;
  /**
   * not-ready: pelaajat, joita odotetaan. outdated-peer: pelaajat, joiden
   * vanha pelin versio esti isännän valitseman asetuksen (#552).
   */
  names?: string[];
}

/**
 * Isännän aloitus (ClientMsg.start). `force`: aloitetaan, vaikka kaikki eivät
 * ole valmiina; hekin kalastavat mukana tavallisina pelaajina (#539).
 */
export interface StartOptions {
  force?: boolean;
}

/** Huoneen vaiheet. */
export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished';

/** Asiakkaan viestit palvelimelle. */
export const ClientMsg = {
  ready: 'ready',
  start: 'start',
  name: 'name',
  /** Isäntä muuttaa asetuksia: Partial<RoomSettings>. */
  settings: 'settings',
  /** Renkaan syötteet ja vieheen sijainti, ks. InputMessage. */
  input: 'input',
  /** Viehe osui veteen: palvelin tarkistaa heiton uskottavuuden. */
  splash: 'splash',
  /** Kala nostettu: palvelin punnitsee (Catch). */
  catch: 'catch',
  /** Isäntä palauttaa huoneen aulaan uutta kisaa varten. */
  restart: 'restart',
  /** Sotkeutunut pelaaja katkaisee oman siimansa. */
  cutLine: 'cutLine',
  /** Pelaajan varusteet (Tackle): aulassa ja kisan aikana vieheen vaihtuessa. */
  tackle: 'tackle',
  /** Chat-viesti muille (teksti), ks. ChatMessage. */
  chat: 'chat',
  /** Pelaajan värit (Appearance): aulassa. */
  appearance: 'appearance',
  /** Pelaaja katkaisi siiman maalle juuttuneen vieheen takia: aikasakko. */
  landCut: 'landCut',
  /** Aulassa: seuraava kisa katsojana (true) tai kalastajana (false). */
  spectate: 'spectate',
  /** Käsimerkki muille (EmoteId). */
  emote: 'emote',
  /**
   * Aulassa kulkupeli: veneeseen n (1…) kyytiin, omaan uuteen veneeseen (0)
   * tai kelluntarenkaalle (BOAT_TUBE).
   */
  boat: 'boat',
  /**
   * Veneessä paikka (BoatSeat), johon pelaaja haluaa (#357): vapaalle
   * siirrytään, varatusta pyydetään vaihtoa; -1 perii pyynnön.
   */
  seat: 'seat',
  /** Kisan lopussa omat tilastot (RaceStats) muiden tulossivulle (#367). */
  stats: 'stats',
  /**
   * Oma yhteysviive (ms, Colyseuksen ping) aulan yhteyspalkkeihin (#575).
   * Vanha palvelin ohittaa viestin.
   */
  latency: 'latency',
  /** Oma kala nousi pintaan nostettavaksi (SurfacedFish), muiden kuvaan (#813). */
  surfaced: 'surfaced',
} as const;

/** Viive (ms), joka mahtuu tilan uint16-kenttään; suurempi näkyy tällä. */
export const MAX_LATENCY_MS = 9999;
/** Pienin viiveen muutos (ms), jonka palvelin jakaa muille: heilunta ei kasvata liikennettä. */
export const LATENCY_STEP_MS = 5;

/** Vieheen tila muille näytettäväksi. */
export const LureStage = { none: 0, flight: 1, water: 2, hooked: 3 } as const;
export type LureStage = (typeof LureStage)[keyof typeof LureStage];

/**
 * Soutajan kädet ovat vavassa: viehe lentää tai hän kelaa. Silloin soutaa ei
 * voi; viehe vedessä soutaa saa (soutu-uistelu, #263).
 */
export const rodInHand = (stage: number, reeling: boolean): boolean =>
  stage === LureStage.flight || reeling;

export interface InputMessage {
  /** encodeInputs()-muodossa. */
  i: number[];
  /** Viehe: [x, y, LureStage, kelaa (1/0)]. */
  l?: [number, number, number, number?];
  /** Soutaja kääntyneenä tuhdolla: kulma veneen suunnasta (rad); puuttuu = 0. */
  look?: number;
}

/** ClientMsg.boat: kelluntarenkaalle veneestä. */
export const BOAT_TUBE = -1;

export interface SplashMessage {
  x: number;
  y: number;
}

/** Palvelimen viestit asiakkaille. */
export const ServerMsg = {
  started: 'started',
  error: 'error',
  /** Palvelin hylkäsi heiton: viehe takaisin kelalle. */
  castRejected: 'castRejected',
  /** Palvelin ei hyväksynyt saalista punnitukseen. */
  catchRejected: 'catchRejected',
  /** Salama iski, ks. LightningMessage. */
  lightning: 'lightning',
  /** Iso aalto osui, ks. BigWaveMessage. */
  bigWave: 'bigWave',
  /** Trombi nappasi renkaita, ks. SpoutMessage. */
  spout: 'spout',
  /** Sotku selvisi, ks. UntangledMessage. */
  untangled: 'untangled',
  /** Saalis pääsi järven ennätyslistalle, ks. RecordMessage. */
  record: 'record',
  /** Uusi chat-viesti (ChatMessage). */
  chat: 'chat',
  /** Viimeisimmät viestit liittyvälle tai palaavalle (ChatMessage[]). */
  chatHistory: 'chatHistory',
  /** Viestiä ei välitetty: liian tiheään. */
  chatRejected: 'chatRejected',
  /** Toisen pelaajan käsimerkki (EmoteMessage). */
  emote: 'emote',
  /** Kisan tilastot tulossivulle: kaikki tähän mennessä saadut (RaceStatsMessage). */
  stats: 'stats',
  /** Toisen pelaajan kala nousi pintaan (SurfacedMessage, #813). */
  surfaced: 'surfaced',
  /** Muiden ongen kohon syvyys (FloatDepthMessage, #822). */
  floatDepth: 'floatDepth',
  /** Jää paukahti ja railo repeää (Crack, #140); liittyvälle auki olevat railot. */
  crack: 'crack',
  /** Jää petti kalastajien alta (IceFallMessage, #140). */
  iceFall: 'iceFall',
} as const;

/** Jäihin pudonneet: kuka ja missä aukko on (#140). */
export interface IceFallMessage {
  falls: { id: string; x: number; y: number }[];
}

/**
 * Ongen kohon syvyys (m) kalastajan sessionId:n mukaan (#822): liittyvälle
 * kaikki tunnetut, muuten muuttunut. Muut päättelevät siitä, makaako koho
 * kyljellään, kun syötti on pohjassa.
 */
export type FloatDepthMessage = Record<string, number>;

/** Kelpaako viesti kohon syvyyksiksi: vain sallitut syvyydet. */
export function isFloatDepthMessage(v: unknown): v is FloatDepthMessage {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.values(v).every(
    (d) => typeof d === 'number' && Number.isFinite(d) && clampFloatDepth(d) === d,
  );
}

/** Pintaan noussut kala: laji ja paino, jotta muut piirtävät saman kalan (#813). */
export interface SurfacedFish {
  species: SpeciesId;
  weight: number;
}

/** Palvelin välittää pintaan nousseen kalan muille. */
export interface SurfacedMessage extends SurfacedFish {
  /** Kalastajan sessionId (myös botin `bot:N`). */
  from: string;
}

/** Suurin uskottava paino (kg) pintaan nousseelle kalalle. */
const SURFACED_MAX_WEIGHT = 60;

/** Kelpaako viesti pintaan nousseeksi kalaksi (laji tunnettu, paino järkevä). */
export function isSurfacedFish(v: unknown): v is SurfacedFish {
  if (!v || typeof v !== 'object') return false;
  const m = v as Partial<SurfacedFish>;
  return (
    isSpeciesId(m.species) &&
    typeof m.weight === 'number' &&
    Number.isFinite(m.weight) &&
    m.weight > 0 &&
    m.weight <= SURFACED_MAX_WEIGHT
  );
}

/** ServerMsg.stats: pelaajien tilastot sessionId:n mukaan. */
export type RaceStatsMessage = Record<string, RaceStats>;

export interface RecordMessage {
  /** Saajan sessionId. */
  player: string;
  angler: string;
  species: SpeciesId;
  weight: number;
  /** Sija lajin listalla samalla vaikeustasolla (1 = järven ennätys). */
  place: number;
}

export interface UntangledMessage {
  /** Sotkussa olleet sessionId:t. */
  players: [string, string];
  /** Selvitettiin yhdessä kelaamalla, tai `by` katkaisi siimansa. */
  how: 'untangled' | 'cut';
  by: string;
}

export interface BigWaveMessage {
  /** Kaatuneiden sessionId:t. */
  victims: string[];
}

/** Trombi nappasi renkaita ja lennätti ne muualle järvelle. */
export interface SpoutMessage extends BigWaveMessage {
  /** Lennot: kuka, mistä ja minne (palvelin on jo siirtänyt renkaan perille). */
  flights: { id: string; fromX: number; fromY: number; toX: number; toY: number }[];
}

export interface LightningMessage {
  x: number;
  y: number;
  /** Osuman saaneiden sessionId:t. */
  victims: string[];
}

export interface StartedMessage {
  seed: number;
}

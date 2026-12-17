import { lakeLevel, type ViewMode } from './chaseCamera';
import { simpleControls } from './controlStyle';
import {
  DIFFICULTIES,
  REEL,
  STAMINA,
  breakingStrength,
  chargePower,
  distance,
  formatElapsed,
  formatTime,
  holdForce,
  isAshore,
  isFly,
  isIce,
  isPole,
  POLE,
  isUntimed,
  loopProgress,
  tackleTip,
  sonarPing,
  timeLeft,
  type CompetitionSettings,
  type CompetitionState,
  type Fish,
  type FishPopulation,
  type FishingState,
  type LakeBottom,
  type TubeState,
  type WaterBody,
  type PlayerResult,
} from '@lunki/shared';
import type { Sounds } from '../audio/sounds';
import type { NetWorld } from '../net/netWorld';
import type { Hud, SituationBar } from '../ui/hud';
import type { BiteAction } from '../ui/lureSonar';
import { decimal, formatWeight, t, type MsgKey } from '../i18n';
import { describeTackle, speciesName } from '../i18n/names';
import { bindingText, controlText, type Action } from './controls';
import type { Guide } from './guide';
import type { Penalties } from './penalties';
import type { Shot } from './director';
import { raceEndCue } from './raceEnd';
import { challengeProgress, type Challenge } from './challenge';
import type { Line } from '../ui/columns';
import {
  CatchFlashes,
  SCOREBOARD_TOP,
  accentRow,
  scoreboardHead,
  scoreboardRows,
  type ScoreRow,
} from './raceScoreboard';

/** Katsojan tulostaulussa rivejä: LAN-kisan kaikki kalastajat (#564). */
const SPECTATOR_ROWS = 12;

/** Mitä HUD tarvitsee pelistä. */
export interface HudHost {
  readonly hud: Hud;
  readonly sounds: Sounds;
  readonly netWorld: NetWorld | undefined;
  readonly competition: CompetitionState;
  /** Kaverin haaste, jota vastaan kisa käydään (#897). */
  readonly challenge: Challenge | null;
  readonly settings: CompetitionSettings;
  readonly penalties: Penalties;
  readonly fishing: FishingState;
  readonly fish: FishPopulation;
  readonly water: WaterBody;
  readonly bottom: LakeBottom;
  readonly tube: TubeState;
  readonly prevTube: TubeState;
  readonly facing: number;
  readonly viewMode: ViewMode;
  readonly inBoat: boolean;
  /** Kisa käydään jäällä potkukelkalla ja pilkillä (#140). */
  readonly onIce: boolean;
  /** Kalastaja on pysähtynyt avannolle, johon pilkin voi laskea. */
  readonly atHole: boolean;
  readonly rower: boolean;
  /** Soutaja on airoissa (muuten vapa kädessä, #639). */
  readonly rowing: boolean;
  readonly crewSeats: boolean;
  /** Lennetään trombin mukana. */
  readonly flying: boolean;
  /** Ukkonen tai myrsky päällä. */
  readonly thunderNow: boolean;
  /** Perhoa heitetään näppäimillä (rytmissä), ei hiirellä tai sormella. */
  readonly flyKeyboard: boolean;
  /** Kulkupelin tilanneohje (paikanvaihto, ankkuri, soutu). */
  readonly craftHint: string | null;
  /** Täyttökisan palkit kulkupelin ohjeen alle (#482). */
  readonly craftHintBars: SituationBar[] | null;
  readonly guide: Guide;
}

/** Kalastajan askeleen tilanne HUD:lle. */
export interface HudStep {
  tangle: NetWorld['tangle'];
  /** Perhon siima kädessä (jarrun pito). */
  lineHand: boolean;
  lureOut: boolean;
}

/**
 * HUD yhdestä paikasta: mittarit, rangaistukset, ohjeet, tilanneohje ja
 * tilarivi, luotaimet, kello ja saalis- tai tulostaulu. Tilanneohje valitaan
 * tärkeysjärjestyksessä, jotta sama tieto ei toistu ilmoituksena, ohjeessa ja
 * tilarivillä (docs/kehitys.md).
 */
/** Perho näin kauan vedessä ilman tärppiä (s): tilanneohje nostosta (#638). */
const FLY_WATER_HINT = 12;
/**
 * Avannon näyttö (#140): poikkileikkauksen puolikas (m) ja kuinka läheltä
 * avantoa (m) helpolla näkyvät kalat, jotka eivät ole vielä huomanneet pilkkiä.
 */
const HOLE_VIEW = { half: 5, near: 3 } as const;

export class HudPresenter {
  private raceHudTimer = 0;
  private fullScoreboard = false;
  private readonly catchFlashes = new CatchFlashes();
  /** Edellisen askeleen jäljellä oleva aika kisan lopun merkkeihin (#566). */
  private prevLeft: number | null = null;
  /** Loppulaskennan numero lähtölaskennan paikalle, tai null. */
  private endCount: string | null = null;

  /** Kuinka kauan perho on ollut vedessä ilman tärppiä (s). */
  private flyIdle = 0;

  /**
   * Perho vedessä eikä mitään tapahdu (#638): ohje kertoo, miten siimaa
   * vedetään ja miten se nostetaan uuteen heittoon. LAN-illassa pelaaja jäi
   * tähän tilaan minuuteiksi.
   */
  private flyWaterHint(dt: number): string | null {
    const f = this.host.fishing;
    const waiting =
      isFly(f.tackle) && f.stage === 'water' && f.struckId === null && f.hookedId === null;
    this.flyIdle = waiting ? this.flyIdle + dt : 0;
    return this.flyIdle >= FLY_WATER_HINT ? controlText('game.flyWaterHint') : null;
  }

  /**
   * Opastuksen rivi. Yksinkertaisella ohjauksella (#653) kelaus tartuttaa
   * myös ison kalan, jarrua ja vieheen vaihtoa ei ole, ja kosketuksella
   * luotainten napit ovat piilossa: niistä kertovat kohdat jäävät pois.
   */
  private guideText(guide: MsgKey | null, touch: boolean): string | null {
    if (!guide) return null;
    if (!simpleControls()) return controlText(guide);
    // Viehettä ei yksinkertaisella vaihdeta: vinkistä jäisi pelkkä loppuosa (#664).
    if (guide === 'guide.tipLure') return null;
    const key =
      guide === 'guide.strikeBig'
        ? 'guide.strike'
        : guide === 'guide.move'
          ? 'guide.moveSimple'
          : guide;
    const skip: Action[] = touch
      ? ['dragLess', 'lure', 'sonar', 'lureSonar']
      : ['dragLess', 'lure'];
    return controlText(key, {}, { skip }) || null;
  }

  constructor(private readonly host: HudHost) {}

  /** Kalastajan HUD yhdeltä askeleelta. */
  show(dt: number, s: HudStep): void {
    const host = this.host;
    const { hud, fishing: f, tube } = host;
    const touch = hud.touchMode;
    const simple = simpleControls();
    hud.setStamina(tube.stamina, STAMINA.tired);
    if (tube.stamina <= 0 && host.prevTube.stamina > 0)
      hud.showMessage(t('game.tired'), 2.5, 'info');
    const cast = f.stage === 'casting' ? f.flyCast : null;
    const marker = DIFFICULTIES[host.settings.difficulty].flyCast.marker;
    hud.flyPanel.update(dt, cast, marker);
    if (cast) {
      // Ajoitusmittari: silmukka aukeaa, ja suorassa siimassa "nyt!" (helppo ja normaali).
      hud.setFlyLoop(
        loopProgress(cast),
        marker && cast.phase === 'loop' && cast.loopAge >= cast.loopTime,
      );
    } else hud.setPower(f.stage === 'charging' ? chargePower(f.charge) : null);
    const hold = holdForce(f, { lineHand: s.lineHand });
    hud.setSimple(simple);
    // Ongella mittarin jarrumerkki on laskettu vapa: kala vie siimaa tämän vedon yli.
    const give = isPole(f.tackle) ? POLE.giveForce : Math.min(hold, f.drag);
    hud.setTension(f.tension, give, breakingStrength(f.tackle));
    // Rangaistukset ajastimineen isona ilmoitusalueelle, ei tilapaneelin sekaan.
    host.penalties.show(hud, host.flying);
    const ashore =
      host.tube.bailer || host.tube.shore?.inflate ? 'race' : host.tube.shore ? 'walk' : undefined;
    hud.setAshore(isAshore(tube));
    const rowing = host.rower && !ashore ? host.rowing : null;
    hud.setSeatBadge(
      rowing === null ? null : controlText(rowing ? 'game.badgeOars' : 'game.badgeRod'),
      rowing === false,
    );
    hud.setHelpContext({
      method: f.tackle.method,
      pov: lakeLevel(host.viewMode),
      chase: host.viewMode === 'chase',
      seat: host.onIce
        ? 'sled'
        : !host.inBoat
          ? 'tube'
          : !host.rower
            ? 'passenger'
            : host.rowing
              ? 'rower'
              : 'rowerRod',
      crew: host.crewSeats,
      simple,
      ashore,
    });
    const tangle = s.tangle;
    // Opastus seuraa pelaajaa joka askeleella, vaikka tärkeämpi ohje on näkyvissä.
    // Jäällä (#140) opastus on pilkin: kairaa, laske, nostele ja väsytä.
    const guide = host.guide.update(dt, {
      fishing: f,
      fly: isFly(f.tackle),
      pole: isPole(f.tackle),
      pos: tube.pos,
      seat: !host.inBoat ? 'tube' : host.rower ? 'rower' : 'passenger',
      ...(host.onIce && { ice: { hole: host.atHole } }),
    });
    // Tilanneohje: mitä nyt pitää tehdä. Yksi kerrallaan, tärkein ensin.
    const situation = tangle
      ? `${t('game.tangleStatus', { name: tangle.with, pct: Math.round(tangle.progress * 100) })}\n${controlText('help.tangle')}`
      : f.landing
        ? f.landing.lunge > 0
          ? t('game.lunge')
          : controlText(
              isIce(f.tackle) ? 'game.landIce' : f.landing.net ? 'game.landNet' : 'game.landHand',
            )
        : f.onLand && f.stage === 'water'
          ? controlText('game.stuckOnLand')
          : cast
            ? cast.busy > 0
              ? t('game.flyUntangle', { s: Math.ceil(cast.busy) })
              : host.flyKeyboard
                ? controlText('game.flyCastKeys')
                : `${controlText('game.flyCastSwing')}\n${controlText(
                    'game.flyCastButtons',
                    {},
                    // Kosketuksella PERU-nappi kertoo itse itsestään: rivi mahtuu pystyruudulle.
                    { skip: touch ? ['cancel'] : [] },
                  )}`
            : host.thunderNow && (s.lureOut || f.hookedId !== null)
              ? t('help.thunder')
              : (host.craftHint ?? this.flyWaterHint(dt) ?? this.guideText(guide, touch));
    hud.setSituation(
      situation,
      situation !== null && situation === host.craftHint ? host.craftHintBars : null,
    );
    hud.sonar.update(dt, () =>
      sonarPing(tube.pos, host.fish.fish, host.bottom.depthAt(tube.pos), {
        floor: host.bottom.bottomTypeAt(tube.pos),
        structure: host.bottom.structureAt(tube.pos),
      }),
    );
    // Pilkillä (#140) sama näyttö on avannon poikkileikkaus: avanto keskellä,
    // pohja kummallekin puolelle katseen suunnassa.
    const jig = isIce(f.tackle);
    const face = { x: Math.cos(host.facing), y: Math.sin(host.facing) };
    hud.lureSonar.update(dt, f.stage === 'water' && !f.onLand, () => ({
      tip: jig
        ? { x: f.lure.x - face.x * HOLE_VIEW.half, y: f.lure.y - face.y * HOLE_VIEW.half }
        : tackleTip(f.tackle, tube.pos, host.facing),
      lure: f.lure,
      depth: f.depth,
      depthAt: (p) => host.bottom.depthAt(p),
      isWater: (p) => host.water.isWater(p),
      structureAt: (p) => host.bottom.structureAt(p),
      bottomTypeAt: (p) => host.bottom.bottomTypeAt(p),
      fish: jig
        ? this.holeFish(f)
        : host.fish.fish.filter(
            (x) => x.mode === 'follow' || x.mode === 'struck' || x.id === f.hookedId,
          ),
      bite: f.struckId !== null,
      biteAction: biteAction(f),
      bait: isPole(f.tackle),
      jig,
      fly: isFly(f.tackle),
      hooked: f.hookedId !== null,
      snag: f.snag !== null,
      fouled: f.fouled,
    }));
    const lureOut = s.lureOut;
    // Yksinkertaisella ohjauksella (#653) tilapaneelia ei ole: viehe on aina
    // lippa, siimaa ja jarrua ei tarvitse seurata, ja pohjan syvyys näkyy luotaimessa.
    // Täydellä vieheen ja pohjan syvyys ovat paneelissa vain, kun vieheluotain
    // ei näytä niitä (#786): sama tieto ei toistu kahdessa paikassa.
    const ice = jig;
    // Ennen pilkin laskua syvyyden ja pilkin rivit olisivat nollia (#893).
    const jigUp = ice && f.stage !== 'water';
    // Pilkin säädetty syvyys näkyy avannon näytön otsikossa (#908), joten
    // paneelin rivi on vain silloin, kun näyttö ei ole esillä (kuten #786).
    const jigShown = ice && hud.lureSonar.showing;
    if (simple) hud.setStatus([]);
    else
      hud.setStatus([
        describeTackle(f.tackle),
        // Pilkillä siiman pituus on säädetty syvyys, johon pilkki vajoaa.
        ...(jigUp || jigShown
          ? []
          : [t(ice ? 'game.jigLine' : 'game.line', { m: decimal(f.lineLength, 1) })]),
        // Ongella (#570) ei ole kelaa eikä jarrua.
        ...(isPole(f.tackle)
          ? []
          : ice
            ? [t('game.iceDrag', { kg: decimal(f.drag, 2) })]
            : [
                isFly(f.tackle) && !f.onReel
                  ? t('game.flyHand', { m: decimal(f.slack, 1) })
                  : t('game.drag', {
                      kg: decimal(f.drag, 2),
                      gear: f.gear === REEL.fastGear ? t('game.fastGear') : f.gear + 1,
                    }),
              ]),
        ...(hud.lureSonar.showing
          ? []
          : [
              ...(jigUp
                ? []
                : [
                    t(
                      isPole(f.tackle)
                        ? 'game.baitDepth'
                        : ice
                          ? 'game.jigDepth'
                          : isFly(f.tackle)
                            ? 'game.flyDepth'
                            : 'game.lureDepth',
                      { m: decimal(f.stage === 'water' && !f.onLand ? f.depth : 0, 1) },
                    ),
                  ]),
              t('game.bottom', { m: decimal(host.bottom.depthAt(lureOut ? f.lure : tube.pos), 1) }),
            ]),
      ]);
  }

  /**
   * Avannon näytön kalat tasoittain (#140): helpolla kaikki avannon lähellä
   * olevat, normaalilla vain pilkistä kiinnostuneet ja kiinni oleva,
   * realistisella ei kaloja (pohja ja pilkki riittävät oikeallekin pilkkijälle).
   */
  private holeFish(f: FishingState): Fish[] {
    const { fish, settings } = this.host;
    if (settings.difficulty === 'realistic') return [];
    const all = settings.difficulty === 'easy';
    return fish.fish.filter(
      (x) =>
        x.mode === 'follow' ||
        x.mode === 'struck' ||
        x.id === f.hookedId ||
        (all && distance(x.pos, f.lure) < HOLE_VIEW.near),
    );
  }

  /**
   * Katsojan HUD: kenen kisaa seurataan. Ohjaajan ollessa päällä (#564)
   * tilarivi on lähetyksen alaotsikko: SUORA, kuvattava ja mitä tapahtuu,
   * ja viimeisin tapahtuma. Näppäimet ovat ohjeessa (H piilottaa sen).
   * `state` on seurattavan tapa ja tilanne (#814, `anglerState`).
   */
  showSpectator(
    followed: string | null,
    shot: Shot | null = null,
    news: string | null = null,
    state: string | null = null,
  ): void {
    const hud = this.host.hud;
    const name = followed ? this.host.netWorld!.playerName(followed) : null;
    hud.setPower(null);
    hud.setAshore(false);
    hud.setSeatBadge(null);
    hud.setHelpContext({ method: 'spin', pov: lakeLevel(this.host.viewMode), seat: 'tube' });
    hud.setSituation(null);
    if (shot) {
      const who = shot.view === 'overview' || !name ? t('broadcast.lake') : name;
      hud.setStatus(
        [
          t('broadcast.live', { who, what: t(`broadcast.${shot.reason}`) }),
          ...(state && shot.view !== 'overview' ? [state] : []),
          ...(news ? [news] : []),
        ],
        true,
      );
      return;
    }
    hud.setStatus([
      t('mp.spectating'),
      name ? t('game.following', { name }) : t('game.nobody'),
      ...(name && state ? [state] : []),
      controlText('game.next'),
      controlText('game.viewToggle'),
    ]);
  }

  /** Kisan kello: jäljellä oleva aika, aikarajattomassa sessiossa kulunut aika (#360). */
  updateTimer(): void {
    const { hud, settings, competition } = this.host;
    if (isUntimed(settings)) {
      hud.setTimer(formatElapsed(competition.elapsed), false);
      return;
    }
    const left = timeLeft(competition);
    hud.setTimer(formatTime(left), left < 60);
    this.raceEnd(left);
  }

  /**
   * Kisan loppu (#566): ilmoitus ja äänimerkki minuuttia ennen, viimeiset
   * kymmenen sekuntia isoina numeroina ja piippauksin. Moninpelissä numero
   * menee lähtölaskennan kanssa samaan paikkaan (`updateRaceHud`).
   */
  private raceEnd(left: number): void {
    const { hud, sounds } = this.host;
    const cue = raceEndCue(this.prevLeft, left);
    this.prevLeft = left;
    if (cue.minute) {
      hud.showMessage(t('game.lastMinute'), 4, 'event');
      sounds.play('raceMinute');
    }
    if (cue.tick !== null) sounds.play('raceTick');
    this.endCount = cue.count === null ? null : String(cue.count);
    if (!this.host.netWorld) hud.setCountdown(this.endCount);
  }

  /**
   * Moninpelin lähtölaskenta ja tulostaulu (top 5 + oma sijoitus). Katsojalle
   * koko taulu ja seurattavan rivi merkittynä (`followed`, #564).
   */
  updateRaceHud(followed?: string | null): void {
    const w = this.host.netWorld!;
    const cd = w.phase === 'countdown' ? Math.ceil(w.countdown) : 0;
    this.host.hud.setCountdown(
      w.phase === 'countdown'
        ? String(Math.max(1, cd))
        : this.host.competition.elapsed < 1.2
          ? t('game.go')
          : this.endCount,
    );
    if ((this.raceHudTimer = (this.raceHudTimer + 1) % 15) !== 1) return;
    const standings = w.standings();
    this.setScoreboard(
      standings,
      followed === undefined
        ? scoreboardRows(standings, w.myId, this.scoreRows(), this.fullScoreboard)
        : // Lähetysnäkymän taulu on aina koko taulu: nimet kokonaan ja kalojen määrä (#743).
          scoreboardRows(standings, followed ?? '', this.scoreRows(SPECTATOR_ROWS), true),
      w.myId,
    );
  }

  /**
   * Koko tulostaulu näkyy niin kauan kuin toiminto `scoreboard` on pohjassa
   * (#735). Taulu päivittyy heti, kun nappi painetaan tai päästetään.
   */
  setFullScoreboard(held: boolean): void {
    if (this.fullScoreboard === held) return;
    this.fullScoreboard = held;
    this.raceHudTimer = 0;
  }

  private scoreRows(rows = SCOREBOARD_TOP): number {
    return this.fullScoreboard ? Infinity : rows;
  }

  /** Tulostaulu HUDiin; juuri kalan saaneen rivi korostuu ja näyttää saaliin (#635). */
  private setScoreboard(
    standings: readonly PlayerResult[],
    rows: readonly ScoreRow[],
    myId: string,
  ): void {
    const fresh = this.catchFlashes.update(standings, myId, this.host.competition.elapsed);
    const notes = new Map<number, string>();
    rows.forEach((row, i) => {
      const fish = row.id === null ? undefined : fresh.get(row.id);
      if (fish)
        notes.set(
          i + 1,
          t('game.scoreCatch', {
            weight: formatWeight(fish.weight),
            species: speciesName(fish.species).toLowerCase(),
          }),
        );
    });
    // Kun kaikki eivät mahdu tauluun, otsikko kertoo napin, jolla loput näkee.
    const shown = rows.filter((row) => row.id !== null).length;
    const key = shown < standings.length ? bindingText('scoreboard') : null;
    const title = key ? t('game.scoreboardMore', { key }) : t('game.scoreboard');
    const head = scoreboardHead(title, rows, {
      count: t('game.scoreboardCount'),
      score: t('game.scoreboardWeight'),
    });
    this.host.hud.setCatches([head, ...rows, ...this.challengeRow()], notes);
  }

  /** Haasteen tavoite ja ero omaan tulokseen saalislaatikon alimpana rivinä (#897). */
  private challengeRow(): Line[] {
    const c = this.host.challenge;
    return c ? [accentRow(challengeProgress(c, this.host.competition.catches))] : [];
  }

  /** Yksinpelin tulostaulu, kun järvellä on botteja (#624). */
  showScoreboard(standings: readonly PlayerResult[], myId: string): void {
    if ((this.raceHudTimer = (this.raceHudTimer + 1) % 15) !== 1) return;
    this.setScoreboard(
      standings,
      scoreboardRows(standings, myId, this.scoreRows(), this.fullScoreboard),
      myId,
    );
  }

  /** Yksinpelin saalislista: määrä ja paino sekä viisi viimeisintä. */
  showSoloCatches(): void {
    const catches = this.host.competition.catches;
    const total = catches.reduce((a, c) => a + c.weight, 0);
    this.host.hud.setCatches([
      ...(catches.length === 0
        ? []
        : [
            t('game.catches', { n: catches.length, total: formatWeight(total) }),
            ...catches
              .slice(-5)
              .reverse()
              .map(
                (c) =>
                  `${formatElapsed(c.time)} ${speciesName(c.species)} ${formatWeight(c.weight)}`,
              ),
          ]),
      ...this.challengeRow(),
    ]);
  }
}

/** Vieheluotaimen tärppiteksti: sama toiminto, joka tärpissä tarttuttaa kalan. */
export function biteAction(f: FishingState): BiteAction | undefined {
  if (f.struckId === null) return undefined;
  if (isPole(f.tackle)) return f.bite?.phase === 'run' ? 'lift' : 'wait';
  // Pilkillä (#140) vastaisku on aina nykäisy.
  if (f.strikeBig || isIce(f.tackle)) return 'twitch';
  return isFly(f.tackle) && !f.onReel ? 'strip' : 'reel';
}

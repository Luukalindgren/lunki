import { lakeLevel, type ViewMode } from './chaseCamera';
import {
  BoatSeat,
  craftFor,
  hasIce,
  type Season,
  LaunchStage,
  isAshore,
  type BoatLaunch,
  formatTime,
  inflateSequence,
  type InflateState,
  type Bailer,
  launchSequence,
  launchSequenceKind,
  type RaceStatsCounter,
  SHORE,
  TUBE_RADIUS,
  shoreActionAt,
  type ShoreAction,
  LureStage,
  SEAT_SWAP,
  nextSeatTarget,
  stepPlayerTube,
  type FishingState,
  type LakeBottom,
  type TubeInput,
  type TubeState,
  type Vec2,
  type WaterBody,
} from '@lunki/shared';
import type { Sounds } from '../audio/sounds';
import type { NetWorld } from '../net/netWorld';
import type { Hud, SituationBar } from '../ui/hud';
import { decimal, t, type MsgKey } from '../i18n';
import { seatName } from '../i18n/names';
import { padSettings, TurnPulse } from '../engine/padSettings';
import { controlMode, controlText, type Controls } from './controls';
import type { FishingView } from './fishingView';
import { RowerSeat } from './rowing';
import { loadCraft } from './tackle';

/**
 * Näppäinasettelu: WASD tai nuolet. W vie katseen suuntaan kohti räpylöitä
 * (hitaampi melonta), S selkä edellä (tavallinen, nopeampi potkiminen).
 */
export function readTubeInput(c: Controls, ashore = false, look = false): TubeInput {
  const main =
    ashore &&
    (c.wasPressed('pump') ||
      c.wasPressed('bail') ||
      c.wasPressed('pickUp') ||
      c.wasPressed('putDown') ||
      c.wasPressed('board'));
  // Maalla lyhytkin napautus on nuoli (täyttökisan letku, #458), vaikka se ei
  // olisi pohjassa askeleen hetkellä.
  const on = (a: 'back' | 'forward' | 'left' | 'right') =>
    c.isDown(a) || (ashore && c.wasPressed(a)) ? 1 : 0;
  return {
    kick: on('back') - on('forward'),
    // Kalastajan silmin (`look`) myös peliohjaimen oikea tatti kääntää.
    turn: Math.max(
      -1,
      Math.min(
        1,
        on('left') -
          on('right') +
          (look ? (c.isDown('lookLeft') ? 1 : 0) - (c.isDown('lookRight') ? 1 : 0) : 0),
      ),
    ),
    sprint: c.isDown('sprint'),
    ...(main && { main }),
  };
}

/** Mitä kulkupeli tarvitsee pelistä. */
export interface CraftHost {
  /**
   * Jäällä (#140) kairan nappi pitää kelkan paikallaan: `brake` jarruttaa
   * liikkeestä avannon paikalle, `still` on kairaus käynnissä.
   */
  readonly iceHold: 'brake' | 'still' | null;
  readonly hud: Hud;
  readonly sounds: Sounds;
  readonly controls: Controls;
  readonly netWorld: NetWorld | undefined;
  readonly water: WaterBody;
  readonly bottom: LakeBottom;
  readonly fishing: FishingState;
  readonly fishingView: FishingView;
  readonly spectating: boolean;
  readonly viewMode: ViewMode;
  /** Kisan kausi: jäällä kulkupeli on potkukelkka (#140). */
  readonly season: Season;
  tube: TubeState;
  prevTube: TubeState;
  /** Renkaaseen vaikuttava tuuli (sää ja trombin imu). */
  readonly tubeWind: Vec2;
  /** Jäähyä jäljellä (s). */
  readonly timeOutLeft: number;
  /** Katsojan kamera: seurattava kalastaja (`step` vaihtaa). */
  followTube(step: number): TubeState | null;
  /** Kisa-aika (s): täyttökisan aika vesille. */
  readonly competition: { readonly elapsed: number };
  readonly raceStatsCounter: RaceStatsCounter;
}

/** Letkun siirron nuolet tilanneohjeessa (#458): W/↑ ylös, S/↓ alas, A/← ja D/→. */
const ARROW_GLYPHS = ['', '↑', '↓', '←', '→'];
const PONTOONS: readonly MsgKey[] = ['game.pontoonLeft', 'game.pontoonRight', 'game.pontoonFloor'];

/** Askeleen tilanne kulkupelille. */
export interface CraftStep {
  frozen: boolean;
  capsized: boolean;
  reelHeld: boolean;
  /** Jäällä (#140) iso nappi on pohjassa: palvelin kairaa siitä (syötteen `main`). */
  iceMain: boolean;
}

/**
 * Oma kulkupeli: kelluntarengas tai vene (#263), soutu ja airot, kääntyminen
 * tuhdolla, ankkuri (#355) ja paikanvaihto veneessä (#357). Yksinpelissä
 * rengas liikkuu täällä, moninpelissä ennakoidaan ja palvelin on totuus.
 */
export class CraftController {
  /** Yksinpelin kulkupeli; moninpelissä se tulee palvelimelta (aulan valinta). */
  readonly soloCraft = loadCraft();
  /** Veneen soutaja: airot tai vapa ja kääntyminen tuhdolla (#263). */
  readonly seat = new RowerSeat();
  /** Tuhdolla kääntyminen edellisellä askeleella (piirron interpolointiin). */
  prevLook = 0;
  private readonly turnPulse = new TurnPulse();
  /** Pikapotku päällä (kalastajan silmin näkyvät räpylät, #230). */
  sprinting = false;
  /** Potkuvaiheen puolikas edellisellä päivityksellä (räpylöiden äänet). */
  private strokes = 0;
  /** Yritys soutaa, kun soutaminen ei käy (kyydissä tai viehe ulkona): tilanneohje. */
  private rowHint: string | null = null;
  /** Ankkurin tilanneohje: vajoaa, nousee tai pitää paikallaan. */
  private anchorHint: string | null = null;
  /** Myrskyn laahaus on jo ilmoitettu tälle laskulle. */
  private anchorDragWarned = false;
  /** Paikanvaihdon tilanneohje (#357): toinen pyytää vaihtamaan kanssasi. */
  private seatHint: string | null = null;
  /** Oma paikka veneessä edellisellä askeleella: vaihtuessa ilmoitus. */
  private seenSeat: { boat: number; seat: number } | null = null;
  /** Rantautumisen tilanneohje (#457): maihin nousu tai mitä maalla tehdään. */
  private shoreHint: string | null = null;
  /** Täyttökisa (#458) kesken: ensimmäinen kyytiin hyppy on maali. */
  private inflateRace = false;

  constructor(private readonly host: CraftHost) {}

  /** Kisa käydään jäällä potkukelkalla (#140): venettä, ankkuria ja rantautumista ei ole. */
  get onIce(): boolean {
    return hasIce(this.host.season);
  }

  /** Oma kalastaja istuu veneessä (#263): moninpelissä aulan valinta, yksinpelissä oma. */
  get inBoat(): boolean {
    if (this.onIce) return false;
    const w = this.host.netWorld;
    return w ? w.boat > 0 : this.soloCraft === 'boat';
  }

  /** Oma kalastaja soutaa venettä (yksinpelissä aina, moninpelissä soutajan paikalla). */
  get rower(): boolean {
    return this.inBoat && !this.host.spectating && !this.host.netWorld?.passenger;
  }

  /** Kalastajan katsesuunta: soutaja voi kääntyä tuhdolla veneen suunnasta. */
  get facing(): number {
    return this.host.tube.heading + (this.rower ? this.seat.look : 0);
  }

  /** Moninpelin veneessä paikkaa voi vaihtaa venekunnan kesken (#357). */
  get crewSeats(): boolean {
    const w = this.host.netWorld;
    return !!w && w.boat > 0 && !this.host.spectating && w.canSwapSeats;
  }

  /** Kulkupelin tilanneohje: rantautuminen, paikanvaihto, ankkuri tai soutuyritys. */
  get hint(): string | null {
    return this.shoreHint ?? this.seatHint ?? this.anchorHint ?? this.rowHint;
  }

  /**
   * Täyttökisan palkit tilanneohjeen alle: renkaan ponttoonit (#482) ja
   * veneen keula ja perä äyskäröinnin ajan (#494).
   */
  get hintBars(): SituationBar[] | null {
    if (this.shoreHint === null) return null;
    const f = this.host.tube.shore?.inflate;
    if (f) return inflateBars(f);
    const launch = this.boatLaunch;
    const b = this.host.tube.bailer;
    return launch && b && !this.host.spectating ? launchBars(launch, b) : null;
  }

  /**
   * Tilanneohjeessa on nuolisarja: letkun siirto, veneen osan vaihto, työntö
   * tai airot (#458). Nuolinäppäimet kuuluvat silloin sarjalle myös
   * takaa-näkymässä, jossa ne muuten kääntävät kameraa (#691).
   */
  get arrowSequence(): boolean {
    const tube = this.host.tube;
    return (tube.shore?.inflate?.moving ?? null) !== null || (tube.bailer?.moving ?? null) !== null;
  }

  /** Kalastaja on maalla (#457), myös kyytiin hypätessä ja veneen vesillelaskussa (#458). */
  get ashore(): boolean {
    return isAshore(this.host.tube);
  }

  /** Mitä pääkonteksti tekee nyt maalla (ison napin teksti). */
  get shoreAction(): ShoreAction | 'bail' {
    const b = this.host.tube.bailer;
    if (b) return b.moving === null && b.stage === LaunchStage.bail ? 'bail' : null;
    return shoreActionAt(this.host.tube, this.host.water);
  }

  /** Oman veneen vesillelasku (#458): soutajalla omassa tilassa, kyydissä soutajalta. */
  get boatLaunch(): BoatLaunch | undefined {
    return this.host.tube.launch ?? this.host.netWorld?.ownBoatLaunch();
  }

  /** Vieheen vaihe palvelimelle ja veneen säännöille. */
  private lureStage(f: FishingState): LureStage {
    return f.hookedId !== null
      ? LureStage.hooked
      : f.stage === 'flight' || f.stage === 'casting'
        ? LureStage.flight
        : f.stage === 'water'
          ? LureStage.water
          : LureStage.none;
  }

  /** Liikkeen askel: potkut tai soutu, ankkuri, paikanvaihto ja katsojan kamera. */
  step(dt: number, s: CraftStep): void {
    const host = this.host;
    const c = host.controls;
    const { frozen, capsized, reelHeld } = s;
    const still = { kick: 0, turn: 0, sprint: false };
    host.prevTube = host.tube;
    this.prevLook = this.seat.look;
    // Veneen soutaja airoissa soutaa ja kääntää venettä, myös viehe vedessä
    // (soutu-uistelu). Heittäessä ja kelatessa kädet ovat vavassa: vene liukuu
    // ja soutaja kääntyy tuhdolla (#263).
    const wasAshore = this.ashore;
    // Pikavalikon ollessa pohjassa oikea tatti osoittaa sen lohkoa eikä käännä.
    const look =
      lakeLevel(host.viewMode) && !c.isDown('lure') && !c.isDown('method') && !c.isDown('emote');
    const hold = host.iceHold;
    const read = frozen || capsized || hold === 'still' ? still : readTubeInput(c, wasAshore, look);
    // Peliohjaimen kääntymisen herkkyys (#594).
    const turned =
      controlMode() === 'pad'
        ? { ...read, turn: this.turnPulse.step(read.turn, padSettings().turn) }
        : read;
    // Kelkalla kalastaja katsoo menosuuntaan: {forward} potkii eteen ja {back} jarruttaa.
    const onIce = this.onIce;
    const raw = onIce
      ? { ...turned, kick: hold === 'brake' ? -1 : -turned.kick, ...(s.iceMain && { main: true }) }
      : turned;
    const rodStage = host.fishing.stage;
    const rodInHand =
      rodStage === 'charging' ||
      rodStage === 'casting' ||
      rodStage === 'flight' ||
      (rodStage === 'water' && reelHeld && !frozen);
    const oars = this.rower && c.wasPressed('oars') && !rodInHand && !frozen;
    // Rannalla (#458) liikesuunnat ovat nuolia eivätkä soutua.
    const wasRowing = this.seat.rowing;
    const move = this.rower && !wasAshore ? this.seat.step(raw, rodInHand, oars, dt) : raw;
    // Ankkuri (#355): renkaalla ja veneen soutajalla, ei kyydissä eikä vanhalla palvelimella.
    let anchor = !onIce && c.wasPressed('anchor') && !frozen && !capsized && !host.spectating;
    const net = host.netWorld;
    const refused =
      !anchor || !net
        ? null
        : net.passenger
          ? 'game.anchorPassenger'
          : net.canAnchor
            ? null
            : 'game.anchorOld';
    if (refused) {
      host.hud.showMessage(t(refused), 2, 'info');
      anchor = false;
    }
    const step: TubeInput = anchor ? { ...move, anchor } : move;
    const f = host.fishing;
    const lureStage = this.lureStage(f);
    this.updateSeat(c.wasPressed('seat') && !frozen && !capsized, lureStage);
    // Asennon vaihto kerrotaan aina, myös kun heitto tai soutu vaihtaa sen (#639).
    if (this.rower && this.seat.rowing !== wasRowing)
      host.hud.showMessage(
        controlText(this.seat.rowing ? 'game.oarsOut' : 'game.oarsIn'),
        2,
        'info',
      );
    if (host.spectating) {
      const step = c.wasPressed('next') ? 1 : c.wasPressed('prev') ? -1 : 0;
      host.tube = host.followTube(step) ?? host.tube;
    } else if (net) {
      // Veneessä kyytiläinen ei soua, eikä soutaja soua heittäessään tai kelatessaan (#263).
      this.rowHint =
        this.inBoat && raw.kick !== 0 && net.effectiveInput(move, lureStage, rodInHand).kick === 0
          ? t(net.passenger ? 'game.passengerRow' : 'game.rowFishing')
          : null;
      host.tube = net.stepOwn(
        step,
        // Perhoheitossa muille välitetään perhon paikka ilmassa (#236).
        (f.stage === 'casting' && host.fishingView.flyInAir) || f.lure,
        lureStage,
        frozen ? undefined : host.tubeWind,
        !frozen && reelHeld,
        this.rower ? this.seat.look : 0,
      );
    } else {
      host.tube = stepPlayerTube(
        host.tube,
        step,
        host.water,
        dt,
        host.tubeWind,
        craftFor(this.soloCraft, host.season),
        // Jäällä ei ankkuroida eikä nousta maihin.
        onIce ? undefined : (p) => host.bottom.depthAt(p),
        !onIce && !this.inBoat && f.stage === 'idle',
      );
      this.rowHint = this.inBoat && raw.kick !== 0 && move.kick === 0 ? t('game.rowFishing') : null;
    }
    this.updateAnchor(!host.spectating && raw.kick !== 0);
    this.updateShore(raw, host.spectating ? false : !this.inBoat && f.stage !== 'idle');
    this.sprinting = !capsized && !this.ashore && readTubeInput(c).sprint;
  }

  /**
   * Rantautumisen äänet ja tilanneohje (#457): maihin potkiminen, maalla
   * renkaan otto ja lasku sekä vesirajassa kyytiin hyppy. `lureOut`:
   * viehe ulkona, jolloin maihin ei nousta ennen kelaamista.
   */
  private updateShore(input: TubeInput, lureOut: boolean): void {
    const host = this.host;
    // Veneen vesillelasku täyttökisassa (#458).
    const bailer = host.tube.bailer;
    const wasBailing = host.prevTube.bailer;
    if (bailer || wasBailing) {
      this.updateLaunch(wasBailing, bailer);
      if (bailer) return;
    }
    const was = host.prevTube.shore;
    const now = host.tube.shore;
    const sounds = host.sounds;
    if (now?.inflate) this.inflateRace = true;
    if (was?.inflate && now) this.inflateSounds(was.inflate, now.inflate);
    if (!was && now) sounds.play('shoreLanded');
    else if (was && !now) {
      sounds.play('boarded');
      if (this.inflateRace) this.afloat();
    } else if (was && now) {
      if (!was.carrying && now.carrying) sounds.play('tubeLifted');
      if (was.carrying && !now.carrying && now.board === undefined) sounds.play('tubeDropped');
    }
    if (host.spectating) {
      this.shoreHint = null;
      return;
    }
    if (now?.inflate) {
      this.shoreHint = inflateHint(now.inflate);
      return;
    }
    if (now) {
      const action = this.shoreAction;
      this.shoreHint =
        now.board !== undefined
          ? null
          : action === 'pickUp'
            ? controlText('game.shorePickUp')
            : action === 'board'
              ? controlText('game.shoreBoard')
              : action === 'putDown'
                ? controlText('game.shoreCarry')
                : controlText('game.shoreWalk');
      return;
    }
    const landing = host.tube.landing;
    if (landing !== undefined) {
      this.shoreHint = t('game.shoreLanding', {
        pct: Math.min(100, Math.round((landing / SHORE.landTime) * 100)),
      });
      return;
    }
    // Selkä rantaa vasten, mutta viehe ulkona: kerrotaan, miksi maihin ei nousta.
    const touching =
      !this.onIce &&
      lureOut &&
      input.kick > 0 &&
      (host.water.closestShorePoint(host.tube.pos, TUBE_RADIUS + SHORE.landReach) ?? null) !== null;
    this.shoreHint = touching ? t('game.shoreReelIn') : null;
  }

  /** Pumpun veto, täysi ponttooni ja letkun siirto (#458). */
  private inflateSounds(was: InflateState, now: InflateState | undefined): void {
    const sounds = this.host.sounds;
    const fill = now?.fill ?? [1, 1, 1];
    if (fill.some((f, i) => f > was.fill[i]!)) sounds.play('pumpStroke');
    if (fill.some((f, i) => f >= 1 && was.fill[i]! < 1)) sounds.play('pontoonFull');
    if (!now) return;
    if (now.valve > was.valve) sounds.play('hoseOn');
    else if (was.moving !== null && now.moving === null) {
      sounds.play('hoseOff');
      this.host.hud.showMessage(t('game.inflateSlipped'), 2, 'event');
    }
  }

  /**
   * Veneen vesillelasku (#458): kauhan ja osan vaihdon äänet, väärä nuoli,
   * työnnön ja airojen vaiheet sekä tilanneohje. Vesille päästessä maali.
   */
  private updateLaunch(was: Bailer | undefined, now: Bailer | undefined): void {
    const host = this.host;
    const sounds = host.sounds;
    if (!now) {
      sounds.play('boarded');
      if (this.inflateRace) this.afloat();
      return;
    }
    this.inflateRace = true;
    const launch = this.boatLaunch;
    if (was) {
      if (now.handle < was.handle && now.moving === null) sounds.play('bailScoop');
      if (now.part !== was.part || now.stage !== was.stage) sounds.play('partEmptied');
      if (
        was.moving !== null &&
        now.moving !== null &&
        now.moving < was.moving &&
        now.stage === was.stage
      ) {
        sounds.play('hoseOff');
        host.hud.showMessage(t('game.launchSlipped'), 2, 'event');
      } else if (was.moving !== null && now.moving === null && now.part === was.part) {
        sounds.play('hoseOff');
        host.hud.showMessage(t('game.bailSpilled'), 2, 'event');
      }
    }
    if (host.spectating || !launch) {
      this.shoreHint = null;
      return;
    }
    this.shoreHint = launchHint(launch, now);
  }

  /** Täyttökisan maali (#458): kyydissä vesillä. Moninpelissä myös sija. */
  private afloat(): void {
    this.inflateRace = false;
    const host = this.host;
    const time = host.competition.elapsed;
    host.raceStatsCounter.inflated(time);
    const place = host.netWorld?.afloatPlace();
    host.hud.showMessage(
      place
        ? t('game.inflateAfloatPlace', { time: formatTime(Math.round(time)), place })
        : t('game.inflateAfloat', { time: formatTime(Math.round(time)) }),
      4,
      'event',
    );
  }

  /** Potkuvaihe kiertää 0–1; kumpikin räpylä loiskahtaa kerran kierroksessa. */
  paddleSounds(): void {
    const strokes = Math.floor(this.host.tube.kickPhase * 2);
    if (strokes !== this.strokes) {
      this.strokes = strokes;
      // Kelkalla potku rahisee jäällä kerran kierroksessa.
      if (!this.onIce) this.host.sounds.play('paddle');
      else if (strokes === 1) this.host.sounds.play('sledKick');
    }
  }

  /**
   * Ankkurin ilmoitukset ja tilanneohje (#355): pohjaan ja ylös ilmoituksena,
   * vajoaminen, nosto ja potkuyritys ankkurissa tilanneohjeena.
   */
  private updateAnchor(kicking: boolean): void {
    const hud = this.host.hud;
    const was = this.host.prevTube.anchor;
    const a = this.host.tube.anchor;
    const m = (v: number) => decimal(v, 1);
    const bottom = (x: typeof a) => !!x && !x.raising && x.drop >= x.depth;
    if (was?.raising && !a) hud.showMessage(t('game.anchorUp'), 2, 'info');
    if (bottom(a) && was && !bottom(was))
      hud.showMessage(t('game.anchorDown', { m: m(a!.depth) }), 3, 'info');
    if (!bottom(a)) this.anchorDragWarned = false;
    else if (bottom(was) && !this.anchorDragWarned) {
      const moved = Math.hypot(a!.pos.x - was!.pos.x, a!.pos.y - was!.pos.y);
      if (moved > 0) {
        this.anchorDragWarned = true;
        hud.showMessage(t('game.anchorDrag'), 3, 'alert');
      }
    }
    this.anchorHint = !a
      ? null
      : a.raising
        ? controlText('game.anchorRaising', { m: m(a.drop) })
        : a.drop < a.depth
          ? t('game.anchorSinking', { m: m(a.drop), depth: m(a.depth) })
          : kicking
            ? controlText('game.anchorHold')
            : null;
  }

  /**
   * Paikanvaihto veneessä (#357). {seat} hyväksyy toisen pyynnön tai valitsee
   * seuraavan paikan: vapaalle siirrytään, varatusta pyydetään vaihtoa.
   * Tilanneohje kertoo, kun joku pyytää vaihtamaan kanssasi.
   */
  private updateSeat(pressed: boolean, lureStage: LureStage): void {
    const hud = this.host.hud;
    const w = this.host.netWorld;
    if (!w || !w.boat || this.host.spectating) {
      this.seatHint = null;
      this.seenSeat = null;
      return;
    }
    const was = this.seenSeat;
    if (was && was.boat === w.boat && was.seat !== w.seat) {
      this.seat.reset();
      const key =
        w.seat === BoatSeat.rower
          ? 'game.seatRower'
          : w.seat === BoatSeat.stern
            ? 'game.seatStern'
            : 'game.seatBow';
      hud.showMessage(t(key), 3, 'info');
    }
    this.seenSeat = { boat: w.boat, seat: w.seat };
    const crew = w.crewmates();
    const offer = crew.find((m) => m.seatAsk === w.seat);
    this.seatHint =
      offer && w.canSwapSeats ? controlText('game.seatOffer', { name: offer.name }) : null;
    if (!pressed) return;
    const refuse = (key: MsgKey) => hud.showMessage(t(key), 3, 'info');
    if (!w.canSwapSeats) return refuse('game.seatOld');
    if (crew.length === 0) return refuse('game.seatNone');
    if (
      lureStage !== LureStage.none ||
      this.host.timeOutLeft > 0 ||
      w.boatSpeed > SEAT_SWAP.maxSpeed
    )
      return refuse('game.seatBusy');
    const target = offer
      ? offer.seat
      : nextSeatTarget(w.seat, new Set(crew.map((m) => m.seat)), w.seatAsk);
    if (target === null) return refuse('game.seatNone');
    w.sendSeat(target);
    const holder = crew.find((m) => m.seat === target);
    if (holder && !offer)
      hud.showMessage(
        t('game.seatAsked', { name: holder.name, place: seatName(target) }),
        3,
        'info',
      );
  }
}

/**
 * Kosketuksella iso nappi on jo PUMPPAA tai ÄYSKÄRÖI, joten ohje ei toista
 * napin nimeä ("Pumppaa PUMPPAA") vaan kertoo vain, mitä tehdään (#495).
 */
const pressKey = (key: MsgKey, touch: MsgKey): MsgKey => (controlMode() === 'touch' ? touch : key);

/**
 * Täyttökisan tilanneohje (#458): pumpatessa ponttooni, letkua
 * siirrettäessä nuolisarja, jossa osutut nuolet on kuitattu.
 */
export function inflateHint(s: InflateState): string {
  if (s.moving !== null) {
    const seq = inflateSequence(s.seed, s.valve);
    const arrows = seq.map((a, i) => (i < s.moving! ? '✓' : ARROW_GLYPHS[a])).join(' ');
    return t('game.inflateHose', { part: t(PONTOONS[s.valve + 1]!), arrows });
  }
  // Prosentit näkyvät palkeissa (#487), joten ohje kertoo vain osan.
  return controlText(pressKey('game.inflatePump', 'game.inflatePumpTouch'), {
    part: t(PONTOONS[s.valve]!),
  });
}

const BAR_LABELS: readonly MsgKey[] = ['game.barLeft', 'game.barRight', 'game.barFloor'];

/**
 * Täyttökisan palkit (#482): vasen, oikea ja istuin. Täysi on valmis, letkun
 * ponttooni työn alla (kirkas, kun kahva on ylhäällä) ja loput odottavat.
 */
export function inflateBars(s: InflateState): SituationBar[] {
  return s.fill.map((f, i) => ({
    label: t(BAR_LABELS[i]!),
    pct: Math.floor(f * 100),
    state:
      f >= 1
        ? 'full'
        : i === s.valve && s.moving === null
          ? s.handle >= 1
            ? 'ready'
            : 'active'
          : 'todo',
  }));
}

const BOAT_PARTS: readonly MsgKey[] = ['game.boatBow', 'game.boatStern'];
const BOAT_BAR_LABELS: readonly MsgKey[] = ['game.barBow', 'game.barStern'];

/**
 * Veneen äyskäröinnin palkit (#494): keulan ja perän kuiva osuus, samoin
 * kuin renkaan täytössä täysi palkki on valmis osa. Näkyvät vain
 * äyskäröintivaiheessa; työnnössä ja airoissa on pelkkä nuolisarja.
 */
export function launchBars(launch: BoatLaunch, b: Bailer): SituationBar[] | null {
  if (launch.stage !== LaunchStage.bail) return null;
  const full = Math.max(1e-9, launch.full);
  return launch.water.map((w, i) => {
    const dry = w <= 0 ? 100 : Math.min(99, Math.floor((1 - w / full) * 100));
    return {
      label: t(BOAT_BAR_LABELS[i]!),
      pct: dry,
      state:
        dry >= 100
          ? 'full'
          : i === b.part && b.moving === null
            ? b.handle >= 1
              ? 'ready'
              : 'active'
            : 'todo',
    };
  });
}
const BOAT_PARTS_TO: readonly MsgKey[] = ['game.boatToBow', 'game.boatToStern'];

/**
 * Veneen vesillelaskun tilanneohje (#458): äyskäröidessä oma osa (vesi näkyy
 * palkeissa, #494), nuolisarjoissa osan vaihto, työntö tai airot.
 */
export function launchHint(launch: BoatLaunch, b: Bailer): string {
  const kind = launchSequenceKind({ ...launch, stage: b.stage }, b);
  if (kind === null)
    return controlText(pressKey('game.bailScoop', 'game.bailScoopTouch'), {
      part: t(BOAT_PARTS[b.part]!),
    });
  const seq = launchSequence(launch.seed, kind);
  const arrows = seq.map((a, i) => (i < b.moving! ? '✓' : ARROW_GLYPHS[a])).join(' ');
  if (kind === 12) return t('game.launchPush', { arrows });
  if (kind === 13) return t('game.launchOars', { arrows });
  return t('game.bailMove', { part: t(BOAT_PARTS_TO[1 - b.part]!), arrows });
}

import {
  ICE,
  distance,
  drillSpook,
  hasIce,
  holeInReach,
  newDriller,
  seasonOf,
  stepDriller,
  type CompetitionSettings,
  type Drill,
  type DrillBlock,
  type Driller,
  type FishPopulation,
  type FishingState,
  type LakeBottom,
  type Rng,
  type TubeState,
  type Vec2,
  type WaterBody,
} from '@lunki/shared';
import type { Sounds } from '../audio/sounds';
import { decimal, t, type MsgKey } from '../i18n';
import type { Hud, SituationBar } from '../ui/hud';
import { controlText, type IceMain } from './controls';

/** Mitä jää ja avannot tarvitsevat pelistä. */
export interface IceHost {
  readonly hud: Hud;
  readonly sounds: Sounds;
  readonly water: WaterBody;
  readonly bottom: LakeBottom;
  readonly fishing: FishingState;
  readonly fish: FishPopulation;
  readonly rng: Rng;
  readonly settings: CompetitionSettings;
  readonly spectating: boolean;
  tube: TubeState;
  /** Kalastajan katsesuunta (rad). */
  readonly facing: number;
  /** Moninpeli: avannot tulevat palvelimelta (`syncHoles`). */
  readonly sharedHoles: boolean;
}

/** Askeleen tilanne jäälle. */
export interface IceStep {
  /** Lähtölaskenta tai jäähy: kairata ei voi. */
  frozen: boolean;
  /** Pääkonteksti (KAIRAA, LASKE, NYKÄISE) on pohjassa ja painettiin tällä askeleella. */
  held: boolean;
  pressed: boolean;
}

/** Asennon vaihdon kesto (s): istuutuminen ja siirtyminen kairalle. */
const POSE_TIME = { sit: 0.45, drill: 0.4 } as const;
/** Kairan rahina: kertaa sekunnissa. */
const DRILL_SOUND = 5;
/** Ohje kairaamisesta ja pilkin laskusta näytetään näin monta kertaa kisassa. */
const TEACH = 2;
/** Oma avanto odottaa palvelimen kuittausta enintään näin kauan (s). */
const PENDING_SECONDS = 3;

const BLOCKED: Record<Exclude<DrillBlock, 'moving'>, MsgKey> = {
  land: 'game.iceNoIce',
  hole: 'game.iceHoleNear',
};

const approach = (v: number, to: number, step: number) =>
  to > v ? Math.min(to, v + step) : Math.max(to, v - step);

/**
 * Jää ja avannot (#140): kisan avannot, kairaus ja kalastajan asento kelkalla
 * (seisoo jalaksilla, kairaa kelkan edessä tai istuu pilkillä). Säännöt ovat
 * jaetussa koodissa (`fishing/ice.ts`); tämä osa lukee pääkontekstin
 * painalluksen, kuljettaa kairauksen ja kertoo kalastukselle, minkä avannon
 * ääressä kalastaja on. Avovesikausina osa ei tee mitään.
 */
export class IceController {
  /** Kisa käydään jäällä. */
  readonly active: boolean;
  /** Kisan avannot. */
  readonly holes: Vec2[] = [];
  /** Kairaus: sama tilakone kuin palvelimella (`stepDriller`). */
  private readonly driller: Driller = newDriller();
  /** Avantojen lista muuttui: piirto päivittää avannot, kun luku vaihtuu. */
  version = 0;
  /** Omat avannot, joita palvelin ei ole vielä kuitannut (moninpeli). */
  private pending: { hole: Vec2; at: number }[] = [];
  private pendingShown = 0;
  private synced: readonly Vec2[] | null = null;
  private clock = 0;
  /** Avanto, jonka ääressä kalastaja on paikallaan; null, kun avantoa ei ole ulottuvilla. */
  hole: Vec2 | null = null;
  /** Kesken oleva kairaus; jää odottamaan, kun nappi päästetään, kunnes kelkka liikkuu. */
  get drill(): Drill | null {
    return this.driller.drill;
  }

  /** Kaira pyörii tällä askeleella. */
  get working(): boolean {
    return this.driller.working;
  }

  /**
   * Iso nappi painettiin liikkeessä ja on yhä pohjassa: kalastaja jarruttaa
   * kelkan pysähdyksiin, ja kairaus alkaa samalla painalluksella.
   */
  get stopping(): boolean {
    return this.driller.stopping;
  }

  /** Toinen kalastaja (yksinpelin botti) kairasi avannon kisan listaan: piirto päivittyy. */
  holesChanged(): void {
    this.version++;
  }

  /**
   * Oma avanto odottaa palvelimen kuittausta (moninpeli): iso nappi pidetään
   * palvelimelle pohjassa, jotta sen kairaus ehtii valmiiksi, vaikka se olisi
   * askeleen jäljessä.
   */
  get awaiting(): boolean {
    return this.pending.length > 0;
  }

  /** Kairan pyörimisaika (s) piirtoon. */
  turned = 0;
  /** Asento 0–1 ja edellisen askeleen arvo piirron liukua varten. */
  private sit = 0;
  private prevSit = 0;
  private drillPose = 0;
  private prevDrillPose = 0;
  private soundTimer = 0;
  private drilled = 0;
  private dropped = 0;
  private wasInWater = false;
  private text: string | null = null;

  constructor(private readonly host: IceHost) {
    this.active = hasIce(seasonOf(host.settings));
  }

  /** Kalastaja istuu kelkalla (pilkki vedessä tai valmiina avannolla). */
  get seated(): boolean {
    return this.sit > 0.5;
  }

  /** Ison napin toiminto, kun pilkki on kädessä: avannolla lasku, muuten kairaus. */
  get main(): IceMain {
    return this.hole ? 'jigDrop' : 'drill';
  }

  /** Tilanneohje: kairaus kesken tai mitä pysähtynyt kalastaja tekee seuraavaksi. */
  get hint(): string | null {
    return this.text;
  }

  /** Kairauksen edistyminen palkkina tilanneohjeen alle. */
  get hintBars(): SituationBar[] | null {
    const d = this.drill;
    if (!d) return null;
    return [
      {
        label: t('game.barHole'),
        pct: Math.floor(d.progress * 100),
        state: this.working ? 'active' : 'todo',
      },
    ];
  }

  /** Asento piirtohetkellä: istuminen ja kairaus 0–1. */
  poseAt(alpha: number): { sit: number; drill: number } {
    return {
      sit: this.prevSit + (this.sit - this.prevSit) * alpha,
      drill: this.prevDrillPose + (this.drillPose - this.prevDrillPose) * alpha,
    };
  }

  /** Jään askel kulkupelin jälkeen ja ennen kalastusta. */
  step(dt: number, s: IceStep): void {
    this.prevSit = this.sit;
    this.prevDrillPose = this.drillPose;
    const host = this.host;
    if (!this.active || host.spectating) return;
    const f = host.fishing;
    const d = this.driller;
    const wasWorking = d.working;
    const out = stepDriller(
      d,
      host.tube,
      host.facing,
      this.holes,
      (p) => host.water.isWater(p),
      { held: s.held, pressed: s.pressed, ready: f.stage !== 'water' && !s.frozen },
      dt,
    );
    host.tube = out.tube;
    if (out.block) host.hud.showMessage(t(BLOCKED[out.block]), 2, 'info');
    if (d.working || (wasWorking && out.hole)) this.turn(dt);
    if (out.hole) this.finished(out.hole);
    const tube = host.tube;
    const still = Math.hypot(tube.vel.x, tube.vel.y) <= ICE.maxSpeed;
    this.hole = still ? holeInReach(this.holes, tube.pos, host.facing) : null;
    // Pilkki vedessä tai valmiina avannolla istutaan; kairalla ja potkiessa seistään.
    const sitting = f.stage === 'water' || (this.hole !== null && !d.drill);
    this.sit = approach(this.sit, sitting ? 1 : 0, dt / POSE_TIME.sit);
    this.drillPose = approach(this.drillPose, d.drill ? 1 : 0, dt / POSE_TIME.drill);
    const inWater = f.stage === 'water';
    if (inWater && !this.wasInWater) this.dropped++;
    this.wasInWater = inWater;
    this.text = s.frozen ? null : this.situation(still, inWater);
  }

  /** Kairan kierros: pyöriminen ja ääni. */
  private turn(dt: number): void {
    this.turned += dt;
    this.soundTimer -= dt;
    if (this.soundTimer <= 0) {
      this.soundTimer = 1 / DRILL_SOUND;
      this.host.sounds.play('drillTurn');
    }
  }

  /**
   * Avanto valmistui: ääni, ilmoitus ja matalassa säikähtävät kalat. `own`:
   * avanto valmistui omassa selaimessa, eikä palvelin ole vielä kuitannut sitä.
   */
  private finished(hole: Vec2, own = true): void {
    const host = this.host;
    this.hole = hole;
    this.drilled++;
    this.version++;
    if (own && host.sharedHoles) this.pending.push({ hole, at: this.clock });
    // Kairauksen painallus ei laske pilkkiä: lasku on oma painalluksensa.
    host.fishing.needRelease = true;
    host.sounds.play('holeDone');
    const depth = host.bottom.depthAt(hole);
    const spooked = drillSpook(host.fish, hole, depth, host.rng) > 0;
    host.hud.showMessage(
      t(
        spooked && host.settings.difficulty !== 'realistic'
          ? 'game.iceHoleSpooked'
          : 'game.iceHoleDone',
        {
          m: decimal(depth, 1),
        },
      ),
      2.5,
      'info',
    );
  }

  /**
   * Moninpelissä avannot ovat palvelimen (#140): lista korvataan palvelimen
   * avannoilla, ja oma juuri valmistunut avanto pysyy mukana, kunnes palvelin
   * on kuitannut sen.
   */
  syncHoles(server: readonly Vec2[], dt: number): void {
    this.clock += dt;
    const known = (h: Vec2) => server.some((q) => distance(q, h) < ICE.holeGap);
    this.pending = this.pending.filter(
      (p) => this.clock - p.at < PENDING_SECONDS && !known(p.hole),
    );
    if (server === this.synced && this.pending.length === this.pendingShown) return;
    this.synced = server;
    this.pendingShown = this.pending.length;
    this.holes.length = 0;
    for (const h of server) this.holes.push({ x: h.x, y: h.y });
    for (const p of this.pending) this.holes.push(p.hole);
    this.version++;
    // Palvelimen kairaus ehti valmiiksi ennen omaa: oma kairaus päättyy siihen.
    const mine = this.driller.drill;
    const done = mine && this.holes.find((h) => distance(h, mine.at) < ICE.holeGap);
    if (done) {
      this.driller.drill = null;
      this.driller.working = false;
      this.finished(done, false);
    }
  }

  private situation(still: boolean, inWater: boolean): string | null {
    if (this.drill)
      return this.working ? t('game.iceDrilling') : controlText('game.iceDrillResume');
    if (inWater || !still) return null;
    if (this.hole) return this.dropped < TEACH ? controlText('game.iceDropHint') : null;
    return this.drilled < TEACH ? controlText('game.iceDrillHint') : null;
  }
}

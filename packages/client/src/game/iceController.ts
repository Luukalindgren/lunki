import {
  ICE,
  addHole,
  distance,
  drillBlock,
  drillSpot,
  drillSpook,
  hasIce,
  holeInReach,
  seasonOf,
  stepDrill,
  type CompetitionSettings,
  type Drill,
  type DrillBlock,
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
  /** Kesken oleva kairaus; jää odottamaan, kun nappi päästetään, kunnes kelkka liikkuu. */
  drill: Drill | null = null;
  /** Avanto, jonka ääressä kalastaja on paikallaan; null, kun avantoa ei ole ulottuvilla. */
  hole: Vec2 | null = null;
  /** Kaira pyörii tällä askeleella. */
  working = false;
  /**
   * Iso nappi painettiin liikkeessä ja on yhä pohjassa: kalastaja jarruttaa
   * kelkan pysähdyksiin, ja kairaus alkaa samalla painalluksella.
   */
  stopping = false;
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
    const tube = host.tube;
    const f = host.fishing;
    const speed = Math.hypot(tube.vel.x, tube.vel.y);
    const still = speed <= ICE.maxSpeed;
    const spot = drillSpot(tube.pos, host.facing);
    this.hole = still ? holeInReach(this.holes, tube.pos, host.facing) : null;
    // Kesken jäänyt reikä jää taakse, kun kelkka lähtee liikkeelle tai kääntyy pois.
    if (this.drill && (!still || distance(spot, this.drill.at) > ICE.holeReach / 2))
      this.drill = null;
    const inHand = f.stage !== 'water' && !this.hole && !s.frozen;
    if (inHand && s.pressed) this.stopping = true;
    if (!inHand || !s.held) this.stopping = false;
    if (this.stopping && still) {
      this.stopping = false;
      const block = this.drill
        ? null
        : drillBlock(this.holes, spot, (p) => host.water.isWater(p), speed);
      if (block && block !== 'moving') host.hud.showMessage(t(BLOCKED[block]), 2, 'info');
      else if (!block) {
        this.drill ??= { at: spot, progress: 0 };
        this.working = true;
        // Kalastaja nousee kelkalta: viimeinenkin liuku pysähtyy avannon kohdalle.
        host.tube = { ...tube, vel: { x: 0, y: 0 }, angVel: 0 };
      }
    }
    if (!inHand || !s.held || !this.drill) this.working = false;
    if (this.working && this.drill) this.turn(this.drill, dt);
    // Pilkki vedessä tai valmiina avannolla istutaan; kairalla ja potkiessa seistään.
    const sitting = f.stage === 'water' || (this.hole !== null && !this.drill);
    this.sit = approach(this.sit, sitting ? 1 : 0, dt / POSE_TIME.sit);
    this.drillPose = approach(this.drillPose, this.drill ? 1 : 0, dt / POSE_TIME.drill);
    const inWater = f.stage === 'water';
    if (inWater && !this.wasInWater) this.dropped++;
    this.wasInWater = inWater;
    this.text = s.frozen ? null : this.situation(still, inWater);
  }

  /** Kairan kierros: edistyminen, kunto ja ääni; valmiina avanto listaan. */
  private turn(drill: Drill, dt: number): void {
    const host = this.host;
    host.tube = { ...host.tube, stamina: stepDrill(drill, host.tube.stamina, dt) };
    this.turned += dt;
    this.soundTimer -= dt;
    if (this.soundTimer <= 0) {
      this.soundTimer = 1 / DRILL_SOUND;
      host.sounds.play('drillTurn');
    }
    if (drill.progress < 1) return;
    const hole = addHole(this.holes, drill.at);
    this.drill = null;
    this.working = false;
    this.hole = hole;
    this.drilled++;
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

  private situation(still: boolean, inWater: boolean): string | null {
    if (this.drill)
      return this.working ? t('game.iceDrilling') : controlText('game.iceDrillResume');
    if (inWater || !still) return null;
    if (this.hole) return this.dropped < TEACH ? controlText('game.iceDropHint') : null;
    return this.drilled < TEACH ? controlText('game.iceDrillHint') : null;
  }
}

import {
  BIG_WAVE,
  BotAngler,
  ICE,
  LureStage,
  NET_DT,
  RaceStatsCounter,
  Rng,
  TangleBook,
  botId,
  botName,
  botSkillFor,
  capsizeTimeOut,
  collideCraftWithShore,
  collideTubes,
  craftFor,
  createTube,
  findLaunchPoint,
  findStartNear,
  holeInReach,
  iceBreak,
  isAshore,
  newDriller,
  penaltyOutcome,
  randomAppearance,
  rankPlayers,
  removeCaughtFish,
  rodTip,
  seasonOf,
  tackleTip,
  stepDriller,
  stepPlayerTube,
  type Appearance,
  type BotLevel,
  type CatchRecord,
  type CompetitionSettings,
  type CompetitionState,
  type Crack,
  type Driller,
  type FishConditions,
  type FishPopulation,
  type FishTag,
  type FishingState,
  type LakeBottom,
  type LakeMap,
  type LineInWater,
  type PlayerResult,
  type RaceStats,
  type TanglePair,
  type TubeInput,
  type TubeState,
  type Vec2,
  type WaterBody,
  type WeakSpot,
} from '@lunki/shared';
import type { Sounds } from '../audio/sounds';
import type { VoiceId } from '../audio/voice';
import { capsizeRoll, type RemotePlayer } from '../net/netWorld';
import type { Hud } from '../ui/hud';
import { t } from '../i18n';
import { SOLO_ID } from './fishingController';
import { KnotView } from './knotView';
import type { RaceLog } from './raceLog';
import { RemotePlayersView } from './remotePlayersView';
import { tangleEnded, tangleStarted, type TangleNoticeHost } from './tangleNotices';

/** Yksinpelin bottimäärät (#624); 0 = ei botteja. */
export const SOLO_BOT_COUNTS = [0, 3, 7, 11] as const;
export const isSoloBotCount = (v: unknown): v is number =>
  (SOLO_BOT_COUNTS as readonly unknown[]).includes(v);

/** Joka toinen botti aloittaa pelaajan läheltä tältä säteeltä (m), muut muualta järveltä. */
const NEAR_START = 60;
const REST: TubeInput = { kick: 0, turn: 0, sprint: false };

/** Mitä yksinpelin botit tarvitsevat pelistä. */
export interface SoloBotsHost extends TangleNoticeHost {
  readonly hud: Hud;
  readonly sounds: Sounds;
  readonly competition: CompetitionState;
  readonly settings: CompetitionSettings;
  readonly fishing: FishingState;
  readonly fish: FishPopulation;
  readonly rng: Rng;
  readonly water: WaterBody;
  readonly bottom: LakeBottom;
  readonly map: LakeMap;
  readonly raceLog: RaceLog;
  /** Talven yhteislähdön rivi (#140): oma kelkka ensimmäisenä, sitten botit. */
  readonly startRow: readonly TubeState[];
  /** Oma kulkupeli: botin tönäisy siirtää sitä. */
  tube: TubeState;
  readonly inBoat: boolean;
  /** Kalastajan katsesuunta (vavan kärki). */
  readonly facing: number;
  /** Trombi lennättää pelaajaa: ilmassa ei törmätä. */
  readonly flying: boolean;
  readonly wind: Vec2;
  /** Ukkonen nyt: taitava botti kelaa sisään. */
  readonly thunder: boolean;
  readonly conditions: FishConditions;
  /** Jää (#140): kisan yhteiset avannot; botin kairaama avanto lisätään listaan. */
  readonly ice: { readonly active: boolean; readonly holes: Vec2[]; holesChanged(): void };
  /** Heikko jää ja paukahtaneet railot: jää pettää botinkin alta. */
  readonly iceHazards: { weakIce: readonly WeakSpot[]; cracks: readonly Crack[] };
  /** Botti putosi jäihin: aukko näkyviin ja loiskahdus suunnastaan. */
  onRemoteIceFall(hole: Vec2): void;
  speakAt(id: VoiceId, speaker: string, at: Vec2): void;
}

interface SoloBot {
  id: string;
  name: string;
  angler: BotAngler;
  tube: TubeState;
  input: TubeInput;
  appearance: Appearance;
  catches: CatchRecord[];
  stats: RaceStatsCounter;
  /** Maalle heiton jälkeen uusi viehe solmitaan tähän kisa-aikaan asti (s). */
  outUntil: number;
  /** Jäällä (#140): kairaus kuten pelaajalla, ja jäihin pudonnut kömpii ylös tähän asti (s). */
  driller: Driller;
  mainHeld: boolean;
  capsizedUntil: number;
  icePos: Vec2 | null;
}

/**
 * Yksinpelin botit (#624): samat `BotAngler`-kalastajat kuin moninpelissä,
 * mutta askel lasketaan selaimessa, koska yksinpeli toimii ilman palvelinta.
 * Botit piirretään kuten muut pelaajat (`RemotePlayersView`), ja niiden saaliit
 * menevät kisan tulostauluun ja tulossivulle. Botteihin törmää ja siimat
 * sotkeutuvat niiden kanssa samoilla säännöillä kuin moninpelissä
 * (`collideTubes`, `TangleBook`).
 *
 * Jäällä (#140) botit kulkevat kelkalla, kairaavat kisan yhteiseen
 * avantolistaan (`stepDriller`) ja putoavat heikkoihin jäihin samalla
 * säännöllä kuin pelaaja (`iceBreak`); siimat eivät sotkeudu.
 */
export class SoloBots {
  readonly remoteView: RemotePlayersView;
  /** Sotkujen merkit järvellä kuten moninpelissä. */
  readonly knots = new KnotView();
  private readonly book = new TangleBook();
  private readonly bots: SoloBot[] = [];
  private acc = 0;
  private tick = 0;

  constructor(
    private readonly host: SoloBotsHost,
    count: number,
    level: BotLevel,
    seed: number,
    overlay: HTMLElement,
  ) {
    this.remoteView = new RemotePlayersView(overlay, host.hud.root);
    const rng = new Rng((seed ^ 0x624b07) >>> 0);
    const random = () => rng.next();
    const { water, bottom, map, settings } = host;
    for (let i = 0; i < count; i++) {
      // Yhteislähdössä botti on rivissä pelaajan vieressä; muuten joka toinen
      // aloittaa läheltä ja joka toinen muualta järveltä.
      const slot = host.startRow[i + 1];
      const start =
        slot?.pos ??
        (i % 2 === 0
          ? findStartNear(water, host.tube.pos, NEAR_START, random)
          : findLaunchPoint(water, map.bounds, random));
      const shore = water.closestShorePoint(start)?.point ?? start;
      const look = new Rng(0x62077 + i);
      this.bots.push({
        id: botId(i),
        name: botName(i),
        angler: new BotAngler({
          index: i,
          skill: botSkillFor(level, i),
          seed,
          difficulty: settings.difficulty,
          water,
          bottom,
          pop: structuredClone(host.fish),
          ...(host.ice.active && {
            ice: true,
            weakIce: host.iceHazards.weakIce,
            lineStart: slot !== undefined,
          }),
        }),
        tube: slot ?? createTube(start, Math.atan2(start.y - shore.y, start.x - shore.x)),
        input: REST,
        appearance: randomAppearance(() => look.next()),
        catches: [],
        stats: Object.assign(new RaceStatsCounter(), { ice: host.ice.active }),
        outUntil: 0,
        driller: newDriller(),
        mainHeld: false,
        capsizedUntil: 0,
        icePos: null,
      });
    }
  }

  /** Bottien askel kiinteällä 60 Hz:n askeleella; kalastus joka toisella, botit vuorotellen. */
  update(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= NET_DT) {
      this.acc -= NET_DT;
      this.step();
    }
  }

  private step(): void {
    const host = this.host;
    const now = host.competition.elapsed;
    const ice = host.ice.active;
    const craft = craftFor('tube', seasonOf(host.settings));
    this.tick++;
    for (const b of this.bots) {
      const capsized = now < b.capsizedUntil;
      if ((this.tick + b.angler.index) % 2 === 0) {
        const others = [host.tube.pos];
        for (const o of this.bots) if (o !== b) others.push(o.tube.pos);
        const out = b.angler.step(
          {
            tube: b.tube,
            // Jäihin pudonnut kömpii ensin ylös.
            canFish: now >= b.outUntil && !capsized,
            tangled: this.book.of(b.id) !== null,
            thunder: host.thunder,
            others,
            wind: host.wind,
            cond: host.conditions,
            ...(ice && {
              hole: holeInReach(host.ice.holes, b.tube.pos, b.tube.heading),
              holes: host.ice.holes,
              cracks: host.iceHazards.cracks.filter((c) => c.until > now),
            }),
          },
          NET_DT * 2,
        );
        b.input = out.input;
        const a = b.angler;
        const ev = out.events;
        const f = a.fishing;
        const hooked = f.hookedId !== null ? a.pop.fish.find((x) => x.id === f.hookedId) : null;
        b.stats.fishing(ev, b.tube.pos, a.lure, hooked ?? null);
        b.stats.move(b.tube.pos, now);
        if (ev.splash) host.sounds.playAt(ice ? 'jigDrop' : 'lureSplash', a.lure);
        if (ev.lineCut) {
          b.outUntil = now + (host.settings.landPenalty ?? 30);
          a.reset();
        }
        if (ev.surfaced && hooked) {
          // Pintaan noussut kala näkyy kuten moninpelissä (#813).
          const at = this.remoteView.surface(b.id, hooked);
          if (at) host.sounds.playAt('surfaced', at);
        }
        if (ev.caught) {
          this.remoteView.land(b.id, ev.caught.species, ev.caught.weight, ev.landed?.at);
          this.caught(b, ev.caught);
        }
        if (out.emote) {
          this.remoteView.showEmote(b.id, out.emote);
          host.speakAt(out.emote, b.id, b.tube.pos);
        }
      }
      b.tube = stepPlayerTube(
        b.tube,
        capsized ? REST : b.input,
        host.water,
        NET_DT,
        host.wind,
        craft,
      );
      if (ice) this.stepIce(b, now, capsized);
    }
    this.collide();
  }

  /**
   * Botin askel jäällä kuten palvelimella (`stepSims`, `stepIce`): iso nappi
   * kairaa avannon kisan yhteiseen listaan, ja jää pettää heikolla jäällä ja
   * railossa samalla rangaistuksella kuin pelaajalta.
   */
  private stepIce(b: SoloBot, now: number, capsized: boolean): void {
    const host = this.host;
    const held = !capsized && !!b.input.main;
    const out = stepDriller(
      b.driller,
      b.tube,
      b.tube.heading,
      host.ice.holes,
      (p) => host.water.isWater(p),
      {
        held,
        pressed: held && !b.mainHeld,
        ready: b.angler.lureStage === LureStage.none && now >= b.outUntil,
      },
      NET_DT,
    );
    b.mainHeld = held;
    b.tube = out.tube;
    // Tilastot (#919): kairatut avannot ja aika avannolla kuten pelaajalla.
    const still = Math.hypot(b.tube.vel.x, b.tube.vel.y) <= ICE.maxSpeed;
    b.stats.atHole(still ? holeInReach(host.ice.holes, b.tube.pos, b.tube.heading) : null, now);
    if (out.hole) {
      b.stats.drilled();
      host.ice.holesChanged();
      host.sounds.playAt('holeDone', out.hole);
    }
    const from = b.icePos ?? b.tube.pos;
    b.icePos = b.tube.pos;
    if (capsized) return;
    const { weakIce, cracks } = host.iceHazards;
    const fall = iceBreak(weakIce, cracks, now, from, b.tube.pos);
    if (!fall) return;
    // Ylös kömmitään kantavalle jäälle; rannan vieressä jäädään paikalleen.
    const to = host.water.isWater(fall.out) ? fall.out : from;
    b.tube = { ...b.tube, pos: to, vel: { x: 0, y: 0 }, angVel: 0 };
    b.driller.drill = null;
    b.icePos = to;
    b.capsizedUntil = now + BIG_WAVE.recover;
    const penalty = penaltyOutcome(
      host.settings.capsizePenalty ?? 'none',
      now,
      capsizeTimeOut(seasonOf(host.settings)),
    );
    b.outUntil = Math.max(b.outUntil, penalty.outUntil);
    if (penalty.loseCatch) b.catches.length = 0;
    this.remoteView.plunge(b.id, fall.hole);
    host.onRemoteIceFall(fall.hole);
  }

  /**
   * Törmäykset kuten palvelimen askeleessa (`stepSims`): pelaajan kulkupeli ja
   * bottien renkaat tönäisevät toisiaan, ja tönäisty ei päädy rantaan.
   */
  private collide(): void {
    const host = this.host;
    const own = !host.flying && !isAshore(host.tube);
    const before = [...(own ? [host.tube] : []), ...this.bots.map((b) => b.tube)];
    const mine = craftFor(host.inBoat ? 'boat' : 'tube', seasonOf(host.settings));
    const theirs = craftFor('tube', seasonOf(host.settings));
    const specs = before.map((_, k) => (own && k === 0 ? mine : theirs));
    const after = [...before];
    for (const k of collideTubes(after, specs)) {
      const tube = collideCraftWithShore(before[k]!, after[k]!, host.water, specs[k]);
      if (own && k === 0) host.tube = tube;
      else this.bots[own ? k - 1 : k]!.tube = tube;
    }
  }

  /** Oma siima on sotkussa botin siiman kanssa (kosketuksen KATKO-nappi). */
  get tangled(): boolean {
    return this.book.of(SOLO_ID) !== null;
  }

  /** Käynnissä olevat sotkut tulossivun karttaan. */
  tangleSpots(): { key: string; pos: Vec2 }[] {
    return this.book.active.map((p) => ({ key: `${p.a}|${p.b}`, pos: p.at }));
  }

  /**
   * Siimasotkut (vrt. palvelimen `updateTangles`): oma ja bottien siimat
   * sotkeutuvat ristissä, kun jompikumpi kelaa, ja selviävät yhdessä kelaamalla
   * tai omalla katkaisulla. Palauttaa oman sotkun tilanneohjeeseen tai null.
   */
  updateTangle(
    dt: number,
    cut: boolean,
    reelHeld: boolean,
  ): { with: string; at: Vec2; progress: number } | null {
    const host = this.host;
    // Jäällä siimat kulkevat avannoista suoraan alas eivätkä sotkeudu (#140).
    if (host.ice.active) return null;
    const now = host.competition.elapsed;
    const book = this.book;
    const mine = book.of(SOLO_ID);
    if (mine && cut) {
      book.cut(SOLO_ID, now);
      this.resetBots(mine);
      tangleEnded(host, 'cut', null);
    }
    const lines: LineInWater[] = [];
    if (host.fishing.stage === 'water')
      lines.push({
        id: SOLO_ID,
        tip: tackleTip(host.fishing.tackle, host.tube.pos, host.facing),
        lure: host.fishing.lure,
        reeling: reelHeld,
      });
    for (const b of this.bots)
      if (b.angler.lureStage >= LureStage.water)
        lines.push({
          id: b.id,
          tip: rodTip(b.tube.pos, b.tube.heading),
          lure: b.angler.lure,
          reeling: b.angler.reeling,
        });
    const { started, untangled, dropped } = book.step(lines, now, dt);
    for (const p of untangled) {
      this.resetBots(p);
      if (this.otherOf(p)) tangleEnded(host, 'untangled', null);
    }
    // Siima katosi sotkusta (rangaistus, kaatuminen): toinenkin kelaa sisään.
    for (const p of dropped) this.resetBots(p);
    for (const p of started) {
      const other = this.otherOf(p);
      if (other) tangleStarted(host, other);
    }
    this.knots.update(book.active.map((p) => p.at));
    const own = book.of(SOLO_ID);
    return own ? { with: this.otherOf(own)!, at: own.at, progress: own.progress } : null;
  }

  /** Oman sotkun toisen osapuolen nimi; null, jos sotku on bottien välinen. */
  private otherOf(p: TanglePair): string | null {
    if (p.a !== SOLO_ID && p.b !== SOLO_ID) return null;
    const id = p.a === SOLO_ID ? p.b : p.a;
    return this.bots.find((b) => b.id === id)?.name ?? '?';
  }

  /** Sotkusta päässeet botit kelaavat siimansa sisään kuten palvelimella. */
  private resetBots(p: TanglePair): void {
    for (const b of this.bots) if (b.id === p.a || b.id === p.b) b.angler.reset();
  }

  /** Botti nosti kalan: tulostauluun, kartalle ja sama kala pois muiden kalakannoista. */
  private caught(
    b: SoloBot,
    c: { species: CatchRecord['species']; name: string; weight: number; fish?: FishTag },
  ): void {
    const host = this.host;
    const record: CatchRecord = {
      species: c.species,
      name: c.name,
      weight: c.weight,
      time: host.competition.elapsed,
    };
    b.catches.push(record);
    host.raceLog.addCatch({ ...record, id: b.name, pos: b.tube.pos });
    host.sounds.playAt('caught', b.tube.pos);
    if (!c.fish) return;
    for (const o of this.bots) if (o !== b) o.angler.removeCaught(c.fish);
    const world = {
      isWater: (p: Vec2) => host.water.isWater(p),
      depthAt: (p: Vec2) => host.bottom.depthAt(p),
    };
    if (removeCaughtFish(host.fishing, host.fish, c.fish, world, host.rng))
      host.hud.showMessage(t('game.stolen', { name: b.name }), 3);
  }

  /** Pelaaja nosti kalan: botit eivät saa samaa kalaa. */
  ownCatch(tag: FishTag): void {
    for (const b of this.bots) b.angler.removeCaught(tag);
  }

  /** Botit piirrettäviksi kuten moninpelin muut pelaajat. */
  others(): RemotePlayer[] {
    const now = this.host.competition.elapsed;
    return this.bots.map((b) => {
      const stage = b.angler.lureStage;
      return {
        id: b.id,
        name: b.name,
        pos: b.tube.pos,
        heading: b.tube.heading,
        kickPhase: b.tube.kickPhase,
        lure: stage === LureStage.none ? null : { ...b.angler.lure },
        lureStage: stage,
        appearance: b.appearance,
        boat: 0,
        seat: 0,
        look: 0,
        roll: capsizeRoll(now - (b.capsizedUntil - BIG_WAVE.recover)),
        ...(b.driller.drill && { drill: b.driller.drill.progress }),
      };
    });
  }

  /** Kisan tulostaulu: pelaaja ja botit. */
  standings(): PlayerResult[] {
    const c = this.host.competition;
    return rankPlayers(
      [
        { id: SOLO_ID, name: t('common.youCapital'), catches: c.catches },
        ...this.bots.map((b) => ({ id: b.id, name: this.label(b), catches: b.catches })),
      ],
      c.settings.winRule,
    );
  }

  /** Bottien saaliit ja tilastot tulossivun palkintoihin. */
  entrants(): { id: string; name: string; catches: CatchRecord[]; stats: RaceStats }[] {
    return this.bots.map((b) => ({
      id: b.id,
      name: this.label(b),
      catches: b.catches,
      stats: b.stats.stats,
    }));
  }

  /** Reitit tulossivun karttaan (tunnisteena nimi kuten saaliissa). */
  routes(): { id: string; name: string; pos: Vec2 }[] {
    return this.bots.map((b) => ({ id: b.name, name: b.name, pos: b.tube.pos }));
  }

  /** Voimaan jääneet saaliit kartalle. */
  catches(): (CatchRecord & { id: string })[] {
    return this.bots.flatMap((b) => b.catches.map((c) => ({ ...c, id: b.name })));
  }

  private label(b: SoloBot): string {
    return t('results.bot', { name: b.name });
  }

  dispose(): void {
    this.remoteView.dispose();
  }
}

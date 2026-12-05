import * as THREE from 'three';
import {
  CAST,
  EMOTE_DURATION,
  FIGHT,
  LureStage,
  landingBy,
  type SpeciesId,
  type SurfacedFish,
  inflateProgress,
  distance,
  type Appearance,
  type EmoteId,
  type Vec2,
  wrapAngle,
} from '@lunki/shared';
import type { RemotePlayer } from '../net/netWorld';
import { toWorld } from '../world/lakeMesh';
import { AIR_SAMPLES, flightLine, hangLine, rodSideOffset, writeLine } from './lineHang';
import { FAR_BUBBLE, SpeechBubble, type BubbleContent } from './speechBubble';
import {
  SEATED_LIFT,
  aimRod,
  animateEmote,
  animateFins,
  applyAppearance,
  createTubeMesh,
  setRodKind,
  setSeated,
} from './tubeMesh';
import {
  FLY_LINE_POINTS,
  RemoteFlyLine,
  flyLineProfile,
  flyLineWorld,
  type FlyLinePose,
} from './flyLine';
import { flyRodLift, flyRodTip } from './povRod';
import { stackTags, type TagBox } from './nameTagStack';
import { screenAnchor } from './screenAnchor';
import { REMOTE_FIGHT, RemoteFight } from './remoteFight';
import { SplashRings } from './splashRings';
import { turnScull } from './turnScull';
import { REST_POSE, ROD_MOTION, RodMotion, type RodPose } from './rodMotion';
import { FloatMarker, floatLie, sunkBait } from './floatMarker';
import { LureMarker, markerPosition } from './lureMarker';
import { lureColor } from './lureColor';
import { AshoreFigure } from './shoreView';
import { LandingView } from './landingView';
import { poseSled, setSledFigure, showSledBody } from './sledFigure';

/**
 * Pintaan noussut kala on nostettavana tätä lähempänä kalastajaa (m): kärjen
 * ulottuma ja nostoetäisyys väljästi. Kauempana kala riuhtaisi takaisin
 * väsytykseen (#813).
 */
const SURFACED_RANGE = CAST.rodReach + FIGHT.landDistance + 0.6;
/** Pintaan nousu voi tulla perille ennen tilaa, jossa kala on kiinni (ms). */
const SURFACED_LEAD = 1500;

const cssColor = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
/** Muiden siiman kireyttä ei tiedetä: piirretään puolikireänä. */
const REMOTE_TAUT = 0.5;
/** Siiman kärkivälit: ilmassa roikkuva osuus ja suora pätkä vieheelle. */
const LINE_VERTS = AIR_SAMPLES + 2;

/** Suurin uskottava kääntymisen nopeus (rad/s): suunnan hyppäys ei heilauta räpylöitä. */
const TURN_MAX = 1.5;
/** Kelkalla (#140) asennon vaihdon kesto (s) kuten omassa kuvassa: istuutuminen ja kairalle siirtyminen. */
const SLED_POSE_TIME = { sit: 0.45, drill: 0.4 } as const;
/** Jäihin pudonnut vajoaa näin paljon (m) ja kallistuu (rad), kuten omassa kuvassa. */
const PLUNGE = { sink: 1.1, tilt: 0.3 } as const;
/** Kaira pysähtyy, kun kairaus ei ole edennyt näin pitkään aikaan (ms): tila tulee 20 kertaa sekunnissa. */
const DRILL_IDLE_MS = 250;

const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

interface Entry {
  tube: THREE.Group;
  /** Vieheen merkki; muiden vieheen tilaa ei tiedetä. */
  lure: LureMarker;
  /** Ongen koho (#570) merkin paikalla, kun pelaaja onkii. */
  float: FloatMarker;
  pole: boolean;
  /** Milloin koho putosi veteen (ms): syötin vajoaminen (#822). */
  inWater: number;
  line: THREE.Line;
  /** Perhoheiton siima silmukkana (#236). */
  flyLine: THREE.Line;
  fly: RemoteFlyLine;
  tag: HTMLDivElement;
  /** Kyltin teksti ja mitattu koko: mitataan vain tekstin vaihtuessa (#633). */
  tagText: string;
  tagSize: { w: number; h: number };
  bubble: SpeechBubble;
  /** Käynnissä oleva käsimerkki ja sen alku (ms). */
  emote: { id: EmoteId; start: number } | null;
  /** Viimeksi käytetyt värit: vaihdetaan vain muuttuessa. */
  appearance: Appearance;
  /** Väsytys (#368): vavan taipuma ja kalan molskahdukset. */
  fight: RemoteFight;
  /** Vavan nosto: heitto ja vastaisku näkyvät myös muilla. */
  rod: RodMotion;
  /** Vieheen edellinen vaihe (LureStage): vaihdoksista heitto ja vastaisku. */
  stage: number;
  /** Edellinen suunta ja siitä tasoitettu kääntymisen nopeus (rad/s): räpylöiden melonta. */
  heading: number | null;
  turn: number;
  /** Viimeksi piirretty vavan asento: katsojan silmin -kuvan vapa (#564). */
  pose: RodPose;
  /** Maalla seisova kalastaja ja rengas (#457); luodaan, kun pelaaja nousee maihin. */
  ashore: AshoreFigure | null;
  /** Pintaan noussut kala (#813) kalastajan kertomana; null väsytyksessä. */
  surfaced: SurfacedFish | null;
  /** Koho makaa kyljellään: syötti on pohjassa (#828, katsojan tilarivi). */
  lying: boolean;
  /** Milloin kala nousi pintaan (ms) ja onko sen roiske vielä piirtämättä. */
  surfacedAt: number;
  surfaceSplash: boolean;
  /** Kiinni olleen kalan viimeisin paikka: nosto alkaa siitä (#813). */
  fishAt: Vec2 | null;
  /** Kalan pinta ja nosto kuten omassa kuvassa (#813); luodaan ensimmäisestä. */
  landing: LandingView | null;
  /** Kelkalla (#140): istuminen ja kairaus 0–1 sekä kairan pyörimisaika (s). */
  sit: number;
  drill: number;
  turned: number;
  /** Viimeksi nähty kairauksen edistyminen ja sen hetki (ms): kaira pyörii vain, kun reikä syvenee. */
  drilled: number;
  drilledAt: number;
  /** Aukko, johon hän putosi jään pettäessä; null, kun hän on jäällä. */
  plunge: Vec2 | null;
}

/** Piirtää muut pelaajat, heidän vieheensä ja nimilaput. */
export class RemotePlayersView {
  readonly group = new THREE.Group();
  private readonly entries = new Map<string, Entry>();
  private readonly tags: HTMLDivElement;
  private readonly v = new THREE.Vector3();
  /** Ele tai viesti pelaajalle, jota ei vielä ole piirretty. */
  private readonly pending = new Map<string, { content: BubbleContent; at: number }>();
  /** Muiden väsyttämien kalojen molskahdukset (#368). */
  private readonly splashes = new SplashRings(6);
  private readonly tip = new THREE.Vector3();
  private lastUpdate = performance.now();
  /** Näkymä vieheiden merkkejä varten (kuten `FishingView`). */
  pov = false;
  pixel = 0.125;
  /** Maanpinnan korkeus maalla seisoville (#457); ylhäältä 0. */
  heightAt: (p: Vec2) => number = () => 0;
  /** Järven syvyys: muiden koho makaa, kun syötti on pohjassa (#822). */
  depthAt: ((p: Vec2) => number) | null = null;
  /**
   * Kisa käydään jäällä (#140): muut ovat potkukelkalla talviasussa, ja
   * `holeAt` kertoo, onko kalastajan edessä avanto (istuuko hän pilkillä).
   */
  ice = false;
  holeAt: ((pos: Vec2, heading: number) => Vec2 | null) | null = null;
  /**
   * Katsoja seuraa tätä kalastajaa tämän silmin (#564): hahmo ja nimilappu
   * piiloon, ja siima lähtee katsojan kuvan vavan kärjestä `tip`.
   */
  firstPerson: { id: string; tip: THREE.Vector3 } | null = null;

  /** `below`: lappukerros tämän (HUD) alle, ettei se peitä nappeja ja paneeleja (#277). */
  constructor(parent: HTMLElement, below: Element | null = null) {
    this.tags = document.createElement('div');
    this.tags.className = 'name-tags';
    parent.insertBefore(this.tags, below?.parentNode === parent ? below : null);
    this.group.add(this.splashes.group);
  }

  /** Pelaajan käsimerkki: animaatio ja kupla. */
  showEmote(id: string, emote: EmoteId, now = performance.now()): void {
    this.bubble(id, { emote }, now);
  }

  /** Pelaajan chat-viesti kuplana. */
  showChat(id: string, text: string, now = performance.now()): void {
    this.bubble(id, { text }, now);
  }

  /**
   * Pelaajan kala nousi pintaan (#813): kala kyljellään siiman päässä ja iso
   * kala haavi valmiina, kuten kalastajan omassa kuvassa. Palauttaa kalan
   * paikan (ääntä varten) tai null, jos kalaa ei näy.
   */
  surface(id: string, fish: SurfacedFish, now = performance.now()): Vec2 | null {
    const e = this.entries.get(id);
    if (!e) return null;
    e.surfaced = { species: fish.species, weight: fish.weight };
    // Viesti voi ehtiä ennen tilaa, jossa kala on kiinni: roiske piirretään sitten.
    e.surfacedAt = now;
    e.surfaceSplash = true;
    return e.fishAt ?? { x: e.tube.position.x, y: -e.tube.position.z };
  }

  /**
   * Pelaaja nosti kalan (#813): nosto siimasta tai haavilla kalan
   * viimeisimmästä paikasta, sama animaatio kuin kalastajalla. `at` = noston
   * paikka, kun se tiedetään (yksinpelin botit).
   */
  land(id: string, species: SpeciesId, weight: number, at?: Vec2): void {
    const e = this.entries.get(id);
    const from = at ?? e?.fishAt;
    if (!e || !from) return;
    // Avannosta kala nostetaan käsin, isokin: haavi ei mahdu avantoon (#140).
    const size = landingBy(species, weight);
    const by = this.ice && size === 'net' ? 'hand' : size;
    if (!e.landing) {
      e.landing = new LandingView();
      this.group.add(e.landing.group);
    }
    e.landing.start({ by, at: { ...from } }, species, weight, this.ice);
    // Roiske nostopaikkaan kuten kalastajan omassa kuvassa saaliin tullessa.
    if (!this.ice) this.splashes.start(from);
    e.rod.pulse(ROD_MOTION.landed[by], 0.35);
    e.surfaced = null;
    e.fishAt = null;
  }

  /** Jää petti pelaajan alta kohdassa `hole` (#140): hän vajoaa aukkoon kumossa-ajan. */
  plunge(id: string, hole: Vec2): void {
    const e = this.entries.get(id);
    if (e) e.plunge = hole;
  }

  /** Kelkalla olevan asento (istuminen ja kairaus 0–1) katsojan silmin -kuvaan. */
  sledPoseOf(id: string): { sit: number; drill: number } {
    const e = this.entries.get(id);
    return { sit: e?.sit ?? 0, drill: e?.drill ?? 0 };
  }

  private bubble(id: string, content: BubbleContent, now: number): void {
    const e = this.entries.get(id);
    if (!e) {
      this.pending.set(id, { content, at: now });
      return;
    }
    e.bubble.show(content, now);
    if ('emote' in content) e.emote = { id: content.emote, start: now };
  }

  /** `me` = oma paikka: kala kiinni -merkki näkyy vain lähellä oleville (#368). */
  update(
    players: RemotePlayer[],
    camera: THREE.Camera,
    canvas: HTMLCanvasElement,
    me: Vec2 | null = null,
  ): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    this.splashes.update(dt);
    const seen = new Set<string>();
    const rect = canvas.getBoundingClientRect();
    const boxes: TagBox[] = [];
    const placing: {
      e: Entry;
      id: string;
      text: string;
      at: { x: number; y: number } | null;
      far: boolean;
    }[] = [];
    for (const p of players) {
      seen.add(p.id);
      const e = this.entries.get(p.id) ?? this.add(p.id, p.appearance);
      const waiting = this.pending.get(p.id);
      if (waiting) {
        this.pending.delete(p.id);
        this.bubble(p.id, waiting.content, waiting.at);
      }
      const age = e.emote ? (now - e.emote.start) / 1000 : Infinity;
      if (age > EMOTE_DURATION) e.emote = null;
      animateEmote(e.tube, e.emote?.id ?? null, age);
      if (!sameAppearance(e.appearance, p.appearance)) this.recolor(e, p.appearance);
      // Veneessä kalastaja istuu (vene piirretään BoatsView'ssa); soutaja voi
      // kääntyä tuhdolla (look), ja kaatuessa koko miehistö kallistuu veneen mukana.
      if (!this.ice) setSeated(e.tube, p.boat > 0);
      e.tube.position.copy(toWorld(p.pos, (p.lift ?? 0) + (p.boat > 0 ? SEATED_LIFT : 0)));
      e.tube.rotation.y = p.heading + p.look;
      e.tube.rotation.x = p.tumble ?? p.roll;
      setRodKind(
        e.tube,
        this.ice ? 'ice' : p.fly === true ? 'fly' : p.pole === true ? 'pole' : 'spin',
      );
      e.pole = p.pole === true && !this.ice;
      // Kääntymisen nopeus piirretyistä suunnista: verkon yli tulee vain suunta.
      const turned = e.heading === null || dt <= 0 ? 0 : wrapAngle(p.heading - e.heading) / dt;
      e.turn += (Math.max(-TURN_MAX, Math.min(TURN_MAX, turned)) - e.turn) * Math.min(1, dt * 8);
      e.heading = p.heading;
      animateFins(e.tube, p.kickPhase, turnScull(p.heading, e.turn));
      const standing = !!p.shore || !!p.bailing;
      const eyes = this.firstPerson?.id === p.id ? this.firstPerson : null;
      // Kelkalla (#140) hahmo piirretään silminkin: vartalo piiloon, kelkka ja kaira näkyviin.
      e.tube.visible = !standing && (!eyes || this.ice);
      if (this.ice) this.poseOnIce(e, p, dt, eyes !== null);
      if (standing && !e.ashore) {
        e.ashore = new AshoreFigure(p.appearance);
        this.group.add(e.ashore.group);
      }
      // Täyttökisan vene rannalla (#458): kyytiläinen ja soutaja äyskäröivät laidan vieressä.
      if (p.bailing) e.ashore!.updateBailer(p.bailing, this.heightAt);
      else if (p.shore) {
        e.ashore!.update(
          { pos: p.pos, heading: p.heading, step: p.kickPhase, shore: p.shore },
          this.heightAt,
        );
      } else e.ashore?.hide();
      if (eyes) e.ashore?.hide();
      // Saaliin viesti voi tulla ennen tilaa, joka on vielä hetken "kala kiinni":
      // nostetun kalan rinnalle ei piirretä väsytyksen siimaa avantoon eikä vieheen merkkiä.
      const lifted = p.lureStage === LureStage.hooked && e.landing?.lifting === true;
      const hooked = !lifted && p.lure !== null && p.lureStage === LureStage.hooked;
      if (p.lureStage !== e.stage) {
        const m = ROD_MOTION;
        if (p.lureStage === LureStage.flight && !p.fly)
          e.rod.pulse(m.castThrow.lift, m.castThrow.time);
        if (hooked) e.rod.pulse(m.hookSet.lift, m.hookSet.time);
        if (p.lureStage === LureStage.water) e.inWater = now;
        e.stage = p.lureStage;
      }
      const showLure = !lifted && p.lure !== null && p.lureStage !== LureStage.none;
      // Perhovälineillä lento on perhoheittoa: perho kulkee edestakaisin silmukan kärjessä.
      const casting = showLure && p.fly === true && p.lureStage === LureStage.flight;
      // Perhoheitossa vapa heiluu silmukan suuntaan kuten omassa heitossa.
      const fly = casting ? this.flyCastPose(e, p) : null;
      if (!casting) e.fly.reset();
      let tip: THREE.Vector3;
      if (hooked) tip = this.drawFight(e, p, dt, eyes?.tip);
      else {
        e.fight.reset();
        if (now - e.surfacedAt > SURFACED_LEAD) e.surfaced = null;
        e.pose = { ...e.rod.step(fly ? flyRodLift(fly.dir) : 0, 0, dt), pull: null };
        tip = eyes?.tip ?? aimRod(e.tube, e.pose, this.tip);
      }

      if (!showLure) {
        e.lure.hide();
        e.float.hide();
      }
      if (e.landing) {
        // Pinta ja nosto (#813) samasta kuvasta kuin omassa kuvassa.
        const heading = p.heading + p.look;
        const fish = hooked && e.surfaced ? this.surfacedFish(e, p) : null;
        e.landing.pov = this.pov;
        e.landing.update(
          fish,
          !this.ice && fish !== null && landingBy(fish.species, fish.weight) === 'net',
          tip,
          p.pos,
          heading,
          // Avannolla kalan pää nousee avannosta (#140).
          this.ice ? (this.holeAt?.(p.pos, p.heading) ?? p.lure) : null,
        );
      } else if (hooked && e.surfaced) {
        e.landing = new LandingView();
        this.group.add(e.landing.group);
      }
      e.line.visible = showLure && !casting;
      e.flyLine.visible = casting;
      if (fly) this.drawFlyCast(e, p, fly, tip);
      e.lying = false;
      if (showLure && !casting && !hooked) {
        // Siima lähtee hahmon vavan kärjestä.
        const from = { x: tip.x, y: -tip.z };
        const flying = p.lureStage === LureStage.flight;
        const lure = markerPosition(p.lure!, flying ? 1 : 0, this.pov);
        const lie = flying ? undefined : this.floatLie(e, p, from, now);
        e.lying = lie !== undefined;
        this.mark(e, p.lure!, flying ? 1 : 0, 0, lie);
        const pts = flying
          ? flightLine(
              { ...from, h: tip.y },
              { x: lure.x, y: -lure.z, h: lure.y },
              LINE_VERTS,
              0.05,
            )
          : hangLine([from, p.lure!], tip.y, REMOTE_TAUT, 0.05);
        const pos = e.line.geometry.attributes.position as THREE.BufferAttribute;
        writeLine(pos, pts);
        pos.needsUpdate = true;
        e.line.geometry.computeBoundingSphere();
      }

      // Nimilappu renkaan yläpuolelle näytön koordinaateissa.
      // Kameran takana oleva piste karsitaan, muuten lappu näkyisi peilattuna.
      const body = standing && e.ashore ? e.ashore.anchor.position : e.tube.position;
      const at = screenAnchor(
        this.v.copy(body).setY(body.y + (standing ? 2.3 : 1.5)),
        camera,
        rect,
      );
      // Täyttökisa (#458): täyttö palkkina nimilapun alareunassa ja lukuna.
      const fill = p.shore?.inflate;
      const pct = fill ? Math.floor(inflateProgress(fill) * 100) : null;
      e.tag.classList.toggle('inflating', pct !== null);
      if (pct !== null) e.tag.style.setProperty('--fill', `${pct}%`);
      const shown = at && !eyes;
      if (shown)
        boxes.push({
          id: p.id,
          x: at.x,
          y: at.y,
          w: e.tagSize.w,
          h: e.tagSize.h,
          dist: camera.position.distanceTo(body),
        });
      // Kaukana (kalastajan silmin) kupla pienenee eikä näytä viestin tekstiä.
      const far = camera.position.distanceTo(e.tube.position) > FAR_BUBBLE;
      if (hooked && me && distance(me, p.pos) < REMOTE_FIGHT.markRange)
        e.bubble.hold('fishOn', now);
      placing.push({
        e,
        id: p.id,
        text: pct === null ? p.name : `${p.name} ${pct} %`,
        at: shown ? at : null,
        far,
      });
    }
    // Samassa suunnassa olevien kyltit pinoon (#633): lähin pitää paikkansa.
    const slots = stackTags(boxes);
    for (const { e, id, text, at, far } of placing) {
      const slot = slots.get(id);
      e.tag.hidden = !at || !slot || slot.hidden;
      const lift = slot?.lift ?? 0;
      if (at && slot && !slot.hidden) {
        const label = slot.more > 0 ? `${text} +${slot.more}` : text;
        if (e.tagText !== label) {
          e.tag.textContent = e.tagText = label;
          e.tagSize = { w: e.tag.offsetWidth, h: e.tag.offsetHeight };
        }
        e.tag.style.left = `${at.x}px`;
        e.tag.style.top = `${at.y}px`;
        e.tag.style.setProperty('--lift', `${lift}px`);
        e.tag.classList.toggle('lifted', lift > 0);
        // Alempi kyltti piirtyy ylemmän viivan päälle.
        e.tag.style.zIndex = String(1000 - Math.round(lift));
      }
      e.bubble.place(at && { x: at.x, y: at.y - lift }, far, now);
    }
    for (const [id, e] of this.entries) if (!seen.has(id)) this.remove(id, e);
  }

  /**
   * Toisella kala kiinni (#368): vapa taipuu kalaa kohti ja nykii kalan
   * liikkeen mukaan, siima on kireä vavan kärjestä kalaan ja kala
   * molskahtaa silloin tällöin. Kalan paikka on vieheen paikka. Palauttaa
   * vavan kärjen.
   */
  private drawFight(e: Entry, p: RemotePlayer, dt: number, eyes?: THREE.Vector3): THREE.Vector3 {
    const fish = p.lure!;
    e.fishAt = { x: fish.x, y: fish.y };
    // Riuhtaisu vei kalan takaisin väsytykseen. Juuri tullut viesti voi
    // olla tilaa edellä, joten kalan annetaan ensin ehtiä kohdalle.
    const settled = performance.now() - e.surfacedAt > SURFACED_LEAD;
    if (e.surfaced && settled && distance(fish, p.pos) > SURFACED_RANGE) e.surfaced = null;
    const surfaced = e.surfaced !== null;
    const pose = e.fight.update(fish, dt, e.pole ? p.pos : undefined);
    // Vapa pystyssä ja taipuneena kalaa kohti; nykiminen näkyy taipumassa.
    // Onkivapa nousee väsytyksen lopussa pystyyn kuten omassa kuvassa (#811).
    // Pinnassa lepäävä kala ei kiristä siimaa: vapa nousee nostoasentoon (#813).
    const max = e.pole ? REMOTE_FIGHT.poleBend : ROD_MOTION.maxBend.spin;
    const bend = surfaced ? 0 : max * Math.min(1, pose.bend + pose.jerk * 4);
    const base = surfaced ? ROD_MOTION.landing : ROD_MOTION.fight;
    const lift = Math.max(base, ROD_MOTION.pole.uprightLift * pose.upright);
    // Jäällä (#140) kala ui jään alla, ja siima kulkee avannosta suoraan alas.
    const end = (this.ice && this.holeAt?.(p.pos, p.heading)) || fish;
    e.pose = { ...e.rod.step(lift, bend, dt), pull: { ...end, depth: surfaced ? 0 : 1 } };
    const w = eyes ?? aimRod(e.tube, e.pose, this.tip);
    const pts = hangLine([{ x: w.x, y: -w.z }, end], w.y, surfaced ? REMOTE_TAUT : 1, 0.05);
    const pos = e.line.geometry.attributes.position as THREE.BufferAttribute;
    writeLine(pos, pts);
    pos.needsUpdate = true;
    e.line.geometry.computeBoundingSphere();
    if (surfaced) {
      if (e.surfaceSplash) this.splashes.start(fish, this.ice ? 0.2 : 0.6);
      e.surfaceSplash = false;
      // Kala näkyy itse pinnassa (LandingView), joten merkkiä ei piirretä.
      e.lure.hide();
      e.float.hide();
      return w;
    }
    this.mark(e, fish, 0, 1);
    // Jään alla riuhtova kala ei molski pinnassa.
    if (pose.splash !== null && !this.ice) this.splashes.start(fish, pose.splash);
    return w;
  }

  /** Pintaan noussut kala kyljellään kuono kalastajaa kohti (#813). */
  private surfacedFish(e: Entry, p: RemotePlayer) {
    const at = p.lure!;
    return {
      species: e.surfaced!.species,
      weight: e.surfaced!.weight,
      pos: at,
      heading: Math.atan2(p.pos.y - at.y, p.pos.x - at.x),
    };
  }

  /** Muun pelaajan perhoheiton silmukka perhon paikasta päätellen. */
  private flyCastPose(e: Entry, p: RemotePlayer): FlyLinePose {
    const heading = p.heading + p.look;
    const side = rodSideOffset(heading);
    const rest = flyRodTip(1);
    const x = p.pos.x + side.x + Math.cos(heading) * rest.forward;
    const y = p.pos.y + side.y + Math.sin(heading) * rest.forward;
    const along = (p.lure!.x - x) * Math.cos(heading) + (p.lure!.y - y) * Math.sin(heading);
    return e.fly.pose(along, rest);
  }

  /** Muun pelaajan perhosiima piirretyn vavan kärjestä `tip` perhoon. */
  private drawFlyCast(e: Entry, p: RemotePlayer, pose: FlyLinePose, tip: THREE.Vector3): void {
    const pts = flyLineWorld(
      flyLineProfile({ ...pose, tipS: 0, tipH: tip.y }),
      { x: tip.x, y: -tip.z },
      p.heading + p.look,
    );
    const pos = e.flyLine.geometry.attributes.position as THREE.BufferAttribute;
    writeLine(pos, pts);
    pos.needsUpdate = true;
    const end = pts[pts.length - 1]!;
    this.mark(e, end, end.h);
  }

  /**
   * Muun onkijan koho makaa kuten omassa kuvassa (#822): kohon syvyys tulee
   * palvelimelta, pohja jaetusta kartasta ja syötti vajoaa samaa tahtia.
   */
  private floatLie(e: Entry, p: RemotePlayer, tip: Vec2, now: number): Vec2 | undefined {
    if (!e.pole || p.floatDepth === undefined || !this.depthAt || p.lureStage !== LureStage.water)
      return undefined;
    const bait = sunkBait(p.floatDepth, this.depthAt(p.lure!), (now - e.inWater) / 1000);
    return floatLie(p.floatDepth, bait, tip, p.lure!);
  }

  /** Vieheen merkki: muiden vieheen syvyyttä ja tilaa ei tiedetä; ongen koho voi maata. */
  private mark(e: Entry, at: Vec2, height: number, dip = 0, lie?: Vec2): void {
    // Pilkki on jään alla (#140): merkkiä ei piirretä.
    if (this.ice) {
      e.lure.hide();
      e.float.hide();
      return;
    }
    if (e.pole) {
      e.lure.hide();
      e.float.update({ at, height, pov: this.pov, pixel: this.pixel, dip, lie });
      return;
    }
    e.float.hide();
    e.lure.update({ at, height, color: lureColor(0), pov: this.pov, pixel: this.pixel });
  }

  private add(id: string, appearance: Appearance): Entry {
    const tube = createTubeMesh(appearance);
    const lure = new LureMarker();
    const float = new FloatMarker();
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: LINE_VERTS }, () => new THREE.Vector3()),
      ),
      new THREE.LineBasicMaterial({ color: appearance.line }),
    );
    line.frustumCulled = false;
    const flyLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: FLY_LINE_POINTS }, () => new THREE.Vector3()),
      ),
      line.material,
    );
    flyLine.frustumCulled = false;
    flyLine.visible = false;
    this.group.add(tube, lure.group, float.group, line, flyLine);
    const tag = document.createElement('div');
    tag.className = 'name-tag';
    tag.style.borderColor = cssColor(appearance.tube);
    tag.style.setProperty('--tube', cssColor(appearance.tube));
    this.tags.appendChild(tag);
    const bubble = new SpeechBubble(this.tags);
    const e: Entry = {
      tube,
      lure,
      float,
      pole: false,
      inWater: 0,
      line,
      flyLine,
      fly: new RemoteFlyLine(),
      tag,
      tagText: '',
      tagSize: { w: 0, h: 0 },
      bubble,
      emote: null,
      appearance,
      fight: new RemoteFight(),
      rod: new RodMotion(),
      stage: LureStage.none,
      heading: null,
      turn: 0,
      pose: REST_POSE,
      ashore: null,
      surfaced: null,
      lying: false,
      surfacedAt: 0,
      surfaceSplash: false,
      fishAt: null,
      landing: null,
      sit: 0,
      drill: 0,
      turned: 0,
      drilled: 0,
      drilledAt: 0,
      plunge: null,
    };
    this.entries.set(id, e);
    return e;
  }

  /**
   * Talven hahmo (#140): sama kelkka, kaira ja asennot kuin omassa kuvassa.
   * Kairaus tulee palvelimen tilasta; pilkillä istutaan, kun pilkki on vedessä
   * tai kalastaja on pysähtynyt avannon ääreen.
   */
  private poseOnIce(e: Entry, p: RemotePlayer, dt: number, eyes: boolean): void {
    setSledFigure(e.tube, true, p.appearance);
    const drilling = p.drill !== undefined;
    const sitting =
      !drilling &&
      (p.lureStage !== LureStage.none || (p.kickPhase === 0 && !!this.holeAt?.(p.pos, p.heading)));
    e.sit = approach(e.sit, sitting ? 1 : 0, dt / SLED_POSE_TIME.sit);
    e.drill = approach(e.drill, drilling ? 1 : 0, dt / SLED_POSE_TIME.drill);
    // Kesken jätetty reikä odottaa kaira pystyssä: se pyörii vain, kun tila etenee.
    const now = performance.now();
    if (p.drill !== undefined && p.drill !== e.drilled) {
      e.drilled = p.drill;
      e.drilledAt = now;
    }
    if (drilling && now - e.drilledAt < DRILL_IDLE_MS) e.turned += dt;
    showSledBody(e.tube, !eyes);
    const o = poseSled(e.tube, {
      sit: e.sit,
      drill: e.drill,
      progress: p.drill ?? null,
      kickPhase: p.kickPhase,
      emoting: e.emote !== null,
      time: e.turned,
    });
    let at = {
      x: p.pos.x + Math.cos(p.heading) * o.x,
      y: p.pos.y + Math.sin(p.heading) * o.x,
    };
    let height = o.y;
    // Jään pettäessä hän vajoaa aukkoon hartioitaan myöten ja kömpii lopuksi ylös.
    const sunk = p.roll / Math.PI;
    e.tube.rotation.x = 0;
    if (sunk <= 0) e.plunge = null;
    else if (e.plunge) {
      at = { x: at.x + (e.plunge.x - at.x) * sunk, y: at.y + (e.plunge.y - at.y) * sunk };
      height -= PLUNGE.sink * sunk;
      e.tube.rotation.x = PLUNGE.tilt * sunk;
    }
    e.tube.position.copy(toWorld(at, height));
  }

  private recolor(e: Entry, a: Appearance): void {
    applyAppearance(e.tube, a);
    e.ashore?.recolor(a);
    (e.line.material as THREE.LineBasicMaterial).color.setHex(a.line);
    e.tag.style.borderColor = cssColor(a.tube);
    e.tag.style.setProperty('--tube', cssColor(a.tube));
    e.appearance = a;
  }

  /** Onko pelaajan kala pinnassa nostettavana (#813, katsojan tilarivi #814). */
  isSurfaced(id: string): boolean {
    return this.entries.get(id)?.surfaced != null;
  }

  /** Muun onkijan koho makaa kuvassa kyljellään, eli syötti on pohjassa (#828). */
  isFloatLying(id: string): boolean {
    return this.entries.get(id)?.lying === true;
  }

  /** Kalastajan vavan viimeisin asento (katsojan silmin -kuva, #564). */
  poseOf(id: string): RodPose {
    return this.entries.get(id)?.pose ?? REST_POSE;
  }

  private remove(id: string, e: Entry): void {
    this.group.remove(e.tube, e.lure.group, e.float.group, e.line, e.flyLine);
    if (e.landing) {
      this.group.remove(e.landing.group);
      e.landing.dispose();
    }
    if (e.ashore) {
      this.group.remove(e.ashore.group);
      e.ashore.dispose();
    }
    e.tag.remove();
    e.bubble.remove();
    this.entries.delete(id);
  }

  dispose(): void {
    for (const [id, e] of this.entries) this.remove(id, e);
    this.tags.remove();
  }
}

const sameAppearance = (a: Appearance, b: Appearance) =>
  a.tube === b.tube && a.fins === b.fins && a.shirt === b.shirt && a.line === b.line;

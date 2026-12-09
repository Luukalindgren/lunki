import * as THREE from 'three';
import {
  distance,
  fishLengthCm,
  type Fish,
  type FishingEvents,
  type SpeciesId,
  type Vec2,
} from '@lunki/shared';
import { toWorld } from '../world/lakeMesh';
import { fishPixels, fishSpriteWidth } from '../ui/fishArt';
import { pixelTexture } from './pixelSprite';

type Landed = NonNullable<FishingEvents['landed']>;

/** Nostettavan kalan asento kuvassa (`userData.fish`): Moderni ilme tekee siitä mallin. */
export interface LandedFishPose {
  species: SpeciesId;
  /** 1 = roikkuu siimassa pää ylöspäin, 0 = kyljellään. */
  hang: number;
  /** Sätkintä (rad). */
  wiggle: number;
  /** Kuonon suunta järvellä (rad), kun kala on kyljellään. */
  heading: number;
}

/** Noston kesto (s): heilautus on nopea, haavilla ensin haavi kalan alle. */
const LIFT_TIME: Record<Landed['by'], number> = { swing: 0.7, hand: 1.1, net: 1.4 };
/** Noston kesto (s): punnituskortti odottaa, että kala on kalastajan edessä. */
export const liftTime = (by: Landed['by']): number => LIFT_TIME[by];
/** Avannosta (#140) näkyy tämä osuus kalan pituudesta ennen nostoa. */
const HOLE_SHOWS = 0.4;
/** Haavi kalan alle tämän osuuden ajasta, sitten nosto. */
const NET_DIP = 0.35;
/** Kala näkyy vielä hetken kalastajan edessä ennen punnitusta (s). */
const HOLD_TIME = 0.6;
/**
 * Kala piirretään järvellä tämän verran mittaansa pidempänä, jotta se erottuu
 * myös takaa ja ylhäältä. Kerroin on sama joka näkymässä ja joka kalalle:
 * kalan koko kalastajaan, renkaaseen ja vapaan nähden ei riipu näkymästä, ja
 * kaksi kertaa pidempi kala on kuvassakin kaksi kertaa pidempi.
 */
export const LANDED_SCALE = 2;
/** Nostettu kala jää tähän kalastajan eteen (m) ja vähintään tälle korkeudelle. */
const HOLD = { ahead: 1.5, height: 0.42 } as const;
/** Jäälle nostettu kala (#140) lepää tällä korkeudella hangen päällä (m). */
const ON_ICE = 0.05;
/** Avannosta jäälle nostetun kalan kaaren korkeus (m). */
const ICE_ARC = 0.5;
/**
 * Jäälle nostetut kalat (#913) jäävät avannon viereen riviin. Rivi on
 * kalastajan vasemmalla puolella (#937): uusin kala `ahead` metriä eteen ja
 * `side` metriä vasemmalle, ja vanhemmat `step` metrin välein kelkan
 * suuntaisesti taaksepäin, vuorotellen hieman vinossa (`tilt`, rad). Näin
 * avanto ja pilkin siima jäävät vapaiksi, ja takaa kalat näkyvät kalastajan
 * vieressä. Rivissä on enintään `max` kalaa. Kun kalastaja lähtee yli `carry`
 * metrin päähän rivistä, hän ottaa kalat mukaansa, ja kauempana kuin `join`
 * noston paikasta alkaa uusi rivi.
 */
export const ICE_PILE = {
  ahead: 1.1,
  side: 0.9,
  step: 0.22,
  tilt: 0.18,
  max: 8,
  carry: 3,
  join: 1,
} as const;
/** Rivin alun etäisyys kalastajasta (m). */
const PILE_REACH = Math.hypot(ICE_PILE.ahead, ICE_PILE.side);

/** Jäälle nostetun kalan paikka kalastajan vasemmalla puolella (#937). */
export function pileSpot(tube: Vec2, heading: number): Vec2 {
  const left = heading + Math.PI / 2;
  return {
    x: tube.x + Math.cos(heading) * ICE_PILE.ahead + Math.cos(left) * ICE_PILE.side,
    y: tube.y + Math.sin(heading) * ICE_PILE.ahead + Math.sin(left) * ICE_PILE.side,
  };
}
/** Siimassa roikkuvan kalan pyrstö jää vähintään tämän verran veden yläpuolelle (m). */
const TAIL_CLEAR = 0.08;
/** Ylhäältä pinnan kuvat piirretään tähän korkeuteen veden päälle (m), kuten viehe. */
const TOP_SURFACE_Y = 0.3;
/** Haavin kehän säde (m) ja pussin syvyys. */
const HOOP = 0.4;
const BAG = 0.35;
/** Haavissa kala on poikittain: kuono kalastajasta katsoen vasemmalle (rad). */
const NET_TURN = Math.PI / 2;
/** Haavin kehän halkaisija kalan piirretystä pituudesta ja haavin koon rajat. */
const NET_FIT = { perLength: 0.55, min: 1, max: 1.6 } as const;

/** Kalan pituus järvellä piirrettynä (m): sama luku joka näkymässä. */
export function landedLength(species: SpeciesId, weight: number): number {
  return (fishLengthCm(species, weight) / 100) * LANDED_SCALE;
}

const NET_FRAME = 0x3d3428;
const NET_MESH = 0x8a949e;

/**
 * Nosto näkyväksi (#366): väsynyt kala kyljellään pinnassa vavan edessä ja
 * nosto kyytiin siimasta tai haavilla. Kala on lajin pikselikuva
 * (`fishArt`), haavi viivoista. Kalan pituus tulee sen painosta
 * (`landedLength`) ja on sama kalastajan silmin, takaa ja ylhäältä.
 */
export class LandingView {
  readonly group = new THREE.Group();
  pov = false;
  private readonly sprite: THREE.Sprite;
  private readonly net: THREE.Group;
  private readonly line: THREE.Line;
  private readonly textures = new Map<string, { tex: THREE.Texture; aspect: number }>();
  /**
   * Jäällä saadut kalat avannon vieressä (#913), uusin ensin. Jokainen on oma
   * `landing`-ryhmänsä, jotta Moderni tekee siitä mallin kuten nostettavasta
   * kalasta; ryhmät luodaan valmiiksi, ettei kuva välähdä ennen mallia.
   */
  private readonly pileSlots: { group: THREE.Group; sprite: THREE.Sprite }[] = [];
  private pile: { species: SpeciesId; weight: number }[] = [];
  /** Rivin alku (uusimman kalan paikka) ja kalojen suunta. */
  private pileAt: { pos: Vec2; heading: number; lying: number } | null = null;
  private lift: {
    by: Landed['by'];
    from: Vec2;
    species: SpeciesId;
    weight: number;
    start: number;
    ice: boolean;
  } | null = null;

  constructor() {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5 }));
    this.sprite.visible = false;
    this.net = createNet();
    this.net.visible = false;
    this.line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xc3cbd2 }),
    );
    this.line.visible = false;
    this.group.name = 'landing';
    this.net.name = 'landing-net';
    this.group.add(this.sprite, this.net, this.line);
    for (let i = 0; i < ICE_PILE.max; i++) {
      const group = new THREE.Group();
      group.name = 'landing';
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5 }));
      sprite.visible = false;
      sprite.userData.fish = null;
      group.add(sprite);
      this.pileSlots.push({ group, sprite });
      this.group.add(group);
    }
  }

  /** Avannon vieressä makaavat kalat (#913). */
  get onIce(): number {
    return this.pile.length;
  }

  /**
   * Kala nousi: nostoanimaatio alkaa kalan paikalta. `ice` = nosto avannosta
   * jäälle (#140): kala nousee siimassa ja laskeutuu kyljelleen jään päälle.
   */
  start(landed: Landed, species: SpeciesId, weight: number, ice = false): void {
    this.lift = { ...landed, from: { ...landed.at }, species, weight, start: now(), ice };
  }

  /** Nostetaanko juuri (kala näkyy tämän näkymän kuvana eikä varjona). */
  get lifting(): boolean {
    return this.lift !== null;
  }

  /**
   * Yksi kuva. `surfaced` = nostovaihe kesken (kala pinnassa), `net` = isolle
   * kalalle haavi valmiina. `tip` on vavan kärki maailmassa, `tube` ja
   * `heading` kalastajan paikka ja katse.
   */
  update(
    surfaced: Pick<Fish, 'species' | 'weight' | 'pos' | 'heading'> | null,
    net: boolean,
    tip: THREE.Vector3,
    tube: Vec2,
    heading: number,
    hole: Vec2 | null = null,
  ): void {
    const t = now();
    const front = (d: number, h: number) =>
      toWorld({ x: tube.x + Math.cos(heading) * d, y: tube.y + Math.sin(heading) * d }, h);
    this.line.visible = false;
    this.net.visible = false;
    this.sprite.visible = false;
    this.sprite.userData.fish = null;
    this.showPile(tube);

    if (this.lift) {
      const l = this.lift;
      const dur = LIFT_TIME[l.by];
      const age = t - l.start;
      if (age > dur + HOLD_TIME) {
        this.lift = null;
        // Jäälle nostettu kala jää makaamaan noston paikalle (#913).
        if (l.ice) {
          this.addToPile(l.species, l.weight, pileSpot(tube, heading), heading);
          this.showPile(tube);
        }
        return;
      }
      const k = Math.min(1, age / dur);
      // Kala kalastajan eteen katseen alle, samaan paikkaan joka näkymässä.
      // Siimassa roikkuva pitkä kala nostetaan niin ylös, ettei pyrstö jää veteen.
      const { w } = this.size(l.species, l.weight);
      const hung = l.by !== 'net' && this.pov;
      const end = front(HOLD.ahead, hung ? Math.max(HOLD.height, w / 2 + TAIL_CLEAR) : HOLD.height);
      const from = toWorld(l.from, 0.05);
      let pos: THREE.Vector3;
      let hang = 0;
      if (l.ice) {
        // Avannosta (#140) kala nostetaan jäälle: pilkkivavan kärki on matalalla,
        // joten kärjen yläpuolelle roikkumaan jäänyt kala seisoi pystyssä jäällä.
        // Kala nousee avannosta pää edellä ja asettuu kyljelleen poikittain
        // kuten haavissa avannon viereen vasemmalle, rivin alkuun (#937);
        // siima kulkee kärjestä kalan suuhun.
        const rest = toWorld(pileSpot(tube, heading), ON_ICE);
        pos = arc(toWorld(l.from, ON_ICE), rest, ease(k), ICE_ARC);
        const lying = heading + NET_TURN;
        hang = this.pov ? 1 - ease(k) : 0;
        const snout = new THREE.Vector3(Math.cos(lying), 0, -Math.sin(lying));
        const mouth = pos
          .clone()
          .add(snout.multiplyScalar((w / 2) * (1 - hang)))
          .setY(pos.y + (w / 2) * hang);
        this.showLine(tip, mouth);
        this.showFish(l.species, l.weight, pos, hang, Math.sin(age * 22) * 0.25 * (1 - k), lying);
        return;
      }
      if (l.by === 'net') {
        const dip = Math.min(1, k / NET_DIP);
        const up = Math.max(0, (k - NET_DIP) / (1 - NET_DIP));
        // Haavi painuu kalan alle ja nousee sen kanssa.
        const hoopStart = front(0.9, 0.1);
        const under = from.clone().setY(-0.12);
        const hoop =
          up > 0
            ? arc(under, end.clone().setY(end.y - 0.05), ease(up), 0.25)
            : hoopStart.lerp(under, ease(dip));
        this.showNet(hoop, tube, heading, l.species, l.weight);
        pos = hoop.clone().setY(hoop.y + 0.06);
      } else {
        pos = arc(from, end, ease(k), l.by === 'swing' ? 0.5 : 0.3);
        // Siima vavan kärjestä kalan suuhun: silmin kala roikkuu pää ylöspäin,
        // ylhäältä kuono osoittaa vapaa kohti.
        hang = this.pov ? 1 : 0;
        const mouth = this.pov
          ? pos.clone().setY(pos.y + w / 2)
          : pos
              .clone()
              .add(
                new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading)).multiplyScalar(w / 2),
              );
        this.showLine(tip, mouth);
      }
      const wiggle = Math.sin(age * 22) * 0.25 * (1 - k * 0.5);
      // Haavissa kala makaa poikittain kalastajan edessä kuono vasemmalle kuten
      // kuvassa: kuono menosuuntaan siitä näkyisi silmin vain pyrstö (#773).
      const lying = l.by === 'net' ? heading + NET_TURN : heading;
      this.showFish(l.species, l.weight, pos, hang, wiggle, lying);
      return;
    }

    if (!surfaced) return;
    const wiggle = Math.sin(t * 9) * 0.12;
    if (hole) {
      // Avannolla (#140) kalan pää nousee avannosta; loppu on jään alla.
      const { w } = this.size(surfaced.species, surfaced.weight);
      const at = toWorld(hole, w * (0.5 - HOLE_SHOWS));
      this.showFish(surfaced.species, surfaced.weight, at, this.pov ? 1 : 0, wiggle, heading);
      return;
    }
    // Nostovaihe: väsynyt kala kyljellään pinnassa, iso kala haavi valmiina.
    this.showFish(
      surfaced.species,
      surfaced.weight,
      toWorld(surfaced.pos, 0.04),
      0,
      wiggle,
      surfaced.heading,
    );
    if (net) this.showNet(front(0.9, 0.02), tube, heading, surfaced.species, surfaced.weight);
  }

  private size(species: SpeciesId, weight: number): { w: number; h: number } {
    const { aspect } = this.texture(species, weight);
    const w = landedLength(species, weight);
    return { w, h: w * aspect };
  }

  /** Kala kuvana; `hang` 1 = roikkuu siimassa pää ylöspäin. */
  private showFish(
    species: SpeciesId,
    weight: number,
    pos: THREE.Vector3,
    hang: number,
    wiggle: number,
    heading: number,
    sprite = this.sprite,
  ): void {
    const mat = sprite.material;
    const { tex } = this.texture(species, weight);
    if (mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    const { w, h } = this.size(species, weight);
    sprite.scale.set(w, h, 1);
    sprite.position.copy(pos);
    if (!this.pov) sprite.position.y = Math.max(pos.y, TOP_SURFACE_Y);
    // Kuvassa kuono on vasemmalla. Ylhäältä kala osoittaa uintisuuntaansa,
    // silmin se on kyljellään, ja siimassa se roikkuu pää ylöspäin.
    const lying = this.pov ? 0 : heading - Math.PI;
    sprite.material.rotation = lying + hang * (-Math.PI / 2 - lying) + wiggle;
    sprite.visible = true;
    sprite.userData.fish = { species, hang, wiggle, heading } satisfies LandedFishPose;
  }

  /**
   * Uusi kala jäälle (#913): noston paikalle rivin alkuun. Kauempana kuin
   * `join` edellisestä rivistä kalastaja on uudella avannolla, ja rivi alkaa alusta.
   */
  private addToPile(species: SpeciesId, weight: number, rest: Vec2, heading: number): void {
    if (this.pileAt && distance(this.pileAt.pos, rest) > ICE_PILE.join) this.pile = [];
    this.pile.unshift({ species, weight });
    this.pile.length = Math.min(this.pile.length, ICE_PILE.max);
    this.pileAt = { pos: rest, heading, lying: heading + NET_TURN };
  }

  /**
   * Avannon vieressä makaavat kalat. Kun kalastaja on lähtenyt, rivi tyhjenee:
   * hän otti kalat mukaansa. Nostossa rivi väistää yhden paikan kauemmas, jotta
   * nostettava kala laskeutuu tyhjään kohtaan.
   */
  private showPile(tube: Vec2): void {
    const at = this.pileAt;
    if (at && distance(at.pos, tube) > PILE_REACH + ICE_PILE.carry) {
      this.pile = [];
      this.pileAt = null;
    }
    const shift = this.lift?.ice ? 1 : 0;
    this.pileSlots.forEach(({ sprite }, i) => {
      const fish = this.pile[i];
      if (!fish || !at) {
        sprite.visible = false;
        sprite.userData.fish = null;
        return;
      }
      // Vanhemmat kalat kelkan suuntaisesti taaksepäin (#937).
      const d = -(i + shift) * ICE_PILE.step;
      const pos = toWorld(
        { x: at.pos.x + Math.cos(at.heading) * d, y: at.pos.y + Math.sin(at.heading) * d },
        ON_ICE,
      );
      const tilt = i % 2 === 0 ? 0 : ICE_PILE.tilt * (i % 4 === 1 ? 1 : -1);
      this.showFish(fish.species, fish.weight, pos, 0, 0, at.lying + tilt, sprite);
    });
  }

  private showLine(tip: THREE.Vector3, mouth: THREE.Vector3): void {
    const pos = this.line.geometry.attributes.position as THREE.BufferAttribute;
    pos.setXYZ(0, tip.x, tip.y, tip.z);
    pos.setXYZ(1, mouth.x, mouth.y, mouth.z);
    pos.needsUpdate = true;
    this.line.geometry.computeBoundingSphere();
    this.line.visible = true;
  }

  /** Haavin kehä kohdassa `hoop`; varsi kalastajan käteen. Haavi kasvaa kalan mukana. */
  private showNet(
    hoop: THREE.Vector3,
    tube: Vec2,
    heading: number,
    species: SpeciesId,
    weight: number,
  ): void {
    const fit = (landedLength(species, weight) * NET_FIT.perLength) / (HOOP * 2);
    const g = Math.max(NET_FIT.min, Math.min(NET_FIT.max, fit));
    this.net.position.copy(hoop);
    if (!this.pov) this.net.position.y = Math.max(hoop.y, TOP_SURFACE_Y);
    this.net.scale.setScalar(g);
    const hand = toWorld(
      { x: tube.x + Math.cos(heading) * 0.25, y: tube.y + Math.sin(heading) * 0.25 },
      0.35,
    );
    const handle = this.net.userData.handle as THREE.Line;
    const pos = handle.geometry.attributes.position as THREE.BufferAttribute;
    // Varsi kehän takareunasta käteen (ryhmän paikallisissa koordinaateissa).
    const back = new THREE.Vector3(-Math.cos(heading) * HOOP, 0, Math.sin(heading) * HOOP);
    pos.setXYZ(0, back.x, back.y, back.z);
    const o = this.net.position;
    pos.setXYZ(1, (hand.x - o.x) / g, (hand.y - o.y) / g, (hand.z - o.z) / g);
    pos.needsUpdate = true;
    handle.geometry.computeBoundingSphere();
    this.net.visible = true;
  }

  private texture(species: SpeciesId, weight: number): { tex: THREE.Texture; aspect: number } {
    const width = fishSpriteWidth(species, weight);
    const key = `${species}:${width}`;
    let entry = this.textures.get(key);
    if (!entry) {
      const px = fishPixels(species, width);
      const tex = pixelTexture(px);
      entry = { tex, aspect: px.height / px.width };
      this.textures.set(key, entry);
    }
    return entry;
  }

  dispose(): void {
    for (const { sprite } of this.pileSlots) sprite.material.dispose();
    for (const { tex } of this.textures.values()) tex.dispose();
    this.textures.clear();
  }
}

const now = () => performance.now() / 1000;
const ease = (k: number) => k * k * (3 - 2 * k);

/** Kaari kahden pisteen välillä; `lift` = lisäkorkeus keskellä (m). */
function arc(a: THREE.Vector3, b: THREE.Vector3, k: number, lift: number): THREE.Vector3 {
  return a
    .clone()
    .lerp(b, k)
    .setY(a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * lift);
}

/** Haavi: kehä, pussi ja varsi viivoina. */
function createNet(): THREE.Group {
  const g = new THREE.Group();
  const ring: THREE.Vector3[] = [];
  const bag: THREE.Vector3[] = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a0) * HOOP, 0, Math.sin(a0) * HOOP);
    ring.push(p0, new THREE.Vector3(Math.cos(a1) * HOOP, 0, Math.sin(a1) * HOOP));
    // Pussin viivat kehältä pohjaan.
    if (i % 2 === 0) bag.push(p0, new THREE.Vector3(p0.x * 0.25, -BAG, p0.z * 0.25));
  }
  g.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(ring),
      new THREE.LineBasicMaterial({ color: NET_FRAME }),
    ),
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(bag),
      new THREE.LineBasicMaterial({ color: NET_MESH }),
    ),
  );
  const handle = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: NET_FRAME }),
  );
  g.add(handle);
  g.userData.handle = handle;
  return g;
}

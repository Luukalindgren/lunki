import {
  ECHO_STYLE,
  distance,
  sizeClass,
  sonarRange,
  type BottomType,
  type SpeciesId,
  type Structure,
  type Vec2,
} from '@lunki/shared';
import { lureColor } from '../game/lureColor';
import { decimal, t, type MsgKey } from '../i18n';
import {
  sonarColors,
  drawBed,
  drawCover,
  drawFishShape,
  drawWater,
  panelContext,
  type BedColumn,
} from './sonarArt';

/** Näytön koko sisäisinä pikseleinä (yksi pikseli = HUD:n --u). */
const WIDTH = 96;
const HEIGHT = 44;
/** Pinta on ylimmällä rivillä; syvyysasteikko alkaa sen alta. */
const SURFACE_ROW = 0;
/** Pohjan profiili ja vieheen jälki päivittyvät näin usein (s). */
const SAMPLE_TIME = 0.1;
/** Vieheen jälki: näin monta näytettä (noin puoli minuuttia). */
const TRAIL_MAX = 300;
/** Lähempänä pohjaa (m) viehe voi tarttua rakenteisiin. */
const NEAR_BOTTOM = 0.35;

export interface LureSonarFish {
  pos: Vec2;
  depth: number;
  weight: number;
  species: SpeciesId;
}

export type BiteAction = 'reel' | 'twitch' | 'strip' | 'lift' | 'wait';

const BITE_LABEL = {
  reel: 'lureSonar.biteReel',
  twitch: 'lureSonar.biteTwitch',
  strip: 'lureSonar.biteStrip',
  lift: 'lureSonar.biteLift',
  wait: 'lureSonar.biteWait',
} as const satisfies Record<BiteAction, MsgKey>;

/** Yhden hetken tiedot vieheestä ja järvestä siiman suunnassa. */
export interface LureSonarFrame {
  /** Vavan kärki: näytön vasen reuna. */
  tip: Vec2;
  lure: Vec2;
  depth: number;
  depthAt(p: Vec2): number;
  isWater(p: Vec2): boolean;
  structureAt?(p: Vec2): Structure | null;
  bottomTypeAt?(p: Vec2): BottomType;
  /** Vieheen perässä uivat kalat ja kiinni oleva kala. */
  fish: readonly LureSonarFish[];
  /** Kala iski. */
  bite: boolean;
  /**
   * Mitä tärpissä tehdään: kelaa, nykäise (iso kala virvelillä, #402), vedä
   * siimaa (perho kädessä) tai nosta (ongen vienti, #570). `wait` on ongen
   * näykintä, jossa vastaisku on vielä liian aikaisin. Puuttuva = kelaa.
   */
  biteAction?: BiteAction;
  /** Ongella (#570) vieheen paikalla on syötti (#799). */
  bait?: boolean;
  /** Pilkillä (#140) vieheen paikalla on pilkki avannon alla. */
  jig?: boolean;
  /** Perholla vieheen paikalla on perho (#964). */
  fly?: boolean;
  /** Kala on kiinni. */
  hooked: boolean;
  /** Viehe on tarttunut pohjaan. */
  snag: boolean;
  /** Viehe on kerännyt rikkaa uposkasvustosta. */
  fouled?: boolean;
}

/** Yksi sarake pohjan profiilia: syvyys (m) ja rakenne, null = maata. */
export interface ProfileColumn {
  bottom: number | null;
  structure: Exclude<Structure['kind'], 'dropoff'> | null;
  /** Rakenteen korkeus pohjasta (m): kivi, kasvusto, risukko. */
  height: number;
  /** Pohjan laatu, jos tiedossa. */
  floor: BottomType | null;
}

/** Näytön leveys metreinä: viiden metrin portaissa, vähintään 10 m. */
export function lureSonarSpan(dist: number): number {
  return Math.max(10, Math.ceil((dist * 1.1 + 1) / 5) * 5);
}

/** Etäisyys vavan kärjestä siiman suuntaan (projektio kärjestä vieheeseen kulkevalle suoralle). */
export function alongLine(tip: Vec2, dir: Vec2, p: Vec2): number {
  return (p.x - tip.x) * dir.x + (p.y - tip.y) * dir.y;
}

/** Pohjan profiili kärjestä vieheen suuntaan `span` metrin matkalta, `columns` saraketta. */
export function lureProfile(
  frame: Pick<LureSonarFrame, 'tip' | 'depthAt' | 'isWater' | 'structureAt' | 'bottomTypeAt'>,
  dir: Vec2,
  span: number,
  columns = WIDTH,
): ProfileColumn[] {
  return Array.from({ length: columns }, (_, i) => {
    const d = (i / (columns - 1)) * span;
    const p = { x: frame.tip.x + dir.x * d, y: frame.tip.y + dir.y * d };
    if (!frame.isWater(p)) return { bottom: null, structure: null, height: 0, floor: null };
    const st = frame.structureAt?.(p);
    const kind = st && st.kind !== 'dropoff' ? st.kind : null;
    return {
      bottom: frame.depthAt(p),
      structure: kind,
      height: (kind && st?.height) || 0,
      floor: frame.bottomTypeAt?.(p) ?? null,
    };
  });
}

/**
 * Vieheluotain: poikkileikkaus järvestä siiman suunnassa. Vasemmalla
 * kalastaja, oikealla viehe; pinta ylhäällä ja pohja alhaalla. Viehe jättää
 * jäljen, joten uppoaminen ja kelauksen nousu näkyvät kaarena. Vieheen
 * perässä uivat kalat näkyvät kaikuina ja tärppi välkkyy.
 */
export class LureSonarDisplay {
  readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly label: HTMLDivElement;
  /** Pelaaja on piilottanut näkymän (L / SYV). */
  private off = false;
  private active = false;
  private timer = 0;
  private blink = 0;
  private span = 0;
  private range = 3;
  private dir: Vec2 = { x: 1, y: 0 };
  private profile: ProfileColumn[] = [];
  /** Vieheen kulkema reitti maailmassa ja syvyys. */
  private readonly trail: { pos: Vec2; depth: number }[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud-lure-sonar hud-panel';
    this.root.hidden = true;
    this.canvas = document.createElement('canvas');
    this.label = document.createElement('div');
    this.label.className = 'hud-sonar-label';
    this.root.append(this.canvas, this.label);
    parent.appendChild(this.root);
  }

  /** Luotain on ruudulla: viehe vedessä, eikä pelaaja ole piilottanut sitä. */
  get showing(): boolean {
    return !this.root.hidden;
  }

  /** Näkymä päälle tai pois; palauttaa uuden tilan. */
  toggle(): boolean {
    this.off = !this.off;
    this.root.hidden = this.off || !this.active;
    return !this.off;
  }

  /**
   * Kutsutaan joka askeleella; `frame` luodaan vain, kun näyttö päivittyy.
   * `inWater` = viehe on vedessä (ei ilmassa, kelalla tai maalla).
   */
  update(dt: number, inWater: boolean, frame: () => LureSonarFrame): void {
    if (!inWater) {
      this.active = false;
      this.root.hidden = true;
      this.trail.length = 0;
      this.span = 0;
      return;
    }
    // Uusi heitto: näyttö aloittaa heti, leveys heiton pituudesta.
    if (!this.active) this.timer = 0;
    this.active = true;
    this.root.hidden = this.off;
    this.blink += dt;
    this.timer -= dt;
    if (this.timer > 0 || this.off) return;
    this.timer += SAMPLE_TIME;
    if (this.timer < 0) this.timer = SAMPLE_TIME;
    const f = frame();
    if (this.span === 0) this.span = lureSonarSpan(distance(f.tip, f.lure));
    this.sample(f);
    this.draw(f);
  }

  private sample(frame: LureSonarFrame): void {
    const d = distance(frame.tip, frame.lure);
    if (d > 0.01) {
      this.dir = { x: (frame.lure.x - frame.tip.x) / d, y: (frame.lure.y - frame.tip.y) / d };
    }
    // Rengas voi ajautua kauemmas vieheestä: näyttö levenee tarvittaessa.
    if (d > this.span * 0.95) this.span = lureSonarSpan(d);
    this.profile = lureProfile(frame, this.dir, this.span);
    this.trail.push({ pos: { ...frame.lure }, depth: frame.depth });
    if (this.trail.length > TRAIL_MAX) this.trail.shift();
    const deepest = Math.max(
      frame.depth,
      ...this.profile.map((c) => c.bottom ?? 0),
      ...frame.fish.map((f) => f.depth),
    );
    this.range = sonarRange(deepest);
    const bottom = frame.depthAt(frame.lure);
    this.label.textContent = labelFor(frame, bottom, this.blink);
    this.label.classList.toggle('alert', frame.bite || frame.snag);
    this.label.classList.toggle(
      'warn',
      !frame.bite &&
        !frame.snag &&
        !frame.hooked &&
        // Pilkki lepää pohjan tuntumassa eikä tartu siihen.
        (frame.fouled === true || (!frame.jig && bottom - frame.depth < NEAR_BOTTOM)),
    );
  }

  private draw(frame: LureSonarFrame): void {
    const panel = panelContext(this.canvas, WIDTH, HEIGHT);
    if (!panel) return;
    const { g } = panel;
    if (panel.sharp) {
      this.drawSharp(g, frame);
      return;
    }
    const x = (dist: number) => Math.round((dist / this.span) * (WIDTH - 1));
    const y = (depth: number) =>
      SURFACE_ROW + 1 + Math.round((depth / this.range) * (HEIGHT - SURFACE_ROW - 2));
    g.fillStyle = sonarColors().water;
    g.fillRect(0, 0, WIDTH, HEIGHT);
    // Metrin välein himmeä apuviiva.
    g.fillStyle = sonarColors().grid;
    for (let d = 1; d < this.range; d++) {
      for (let px = (d % 2) * 2; px < WIDTH; px += 4) g.fillRect(px, y(d), 1, 1);
    }
    g.fillStyle = sonarColors().surface;
    g.fillRect(0, SURFACE_ROW, WIDTH, 1);

    this.profile.forEach((c, i) => {
      if (c.bottom === null) {
        g.fillStyle = sonarColors().land;
        g.fillRect(i, SURFACE_ROW, 1, HEIGHT - SURFACE_ROW);
        return;
      }
      const by = y(c.bottom);
      g.fillStyle = sonarColors().bottom;
      g.fillRect(i, by, 1, HEIGHT - by);
      // Kova pohja kaikuu paksumpana ja kirkkaampana viivana.
      g.fillStyle =
        c.floor === 'rock'
          ? sonarColors().rockLine
          : c.floor === 'mud'
            ? sonarColors().mudLine
            : sonarColors().bottomLine;
      g.fillRect(i, by, 1, c.floor === 'rock' ? 2 : 1);
      // Kivi, kasvusto ja risukko kohoavat pohjasta korkeutensa verran.
      const top = Math.min(by - 1, y(c.bottom - c.height));
      if (c.structure === 'boulder') {
        g.fillStyle = sonarColors().rocks;
        g.fillRect(i, top, 1, by - top);
      } else if (c.structure === 'weed') {
        g.fillStyle = sonarColors().weed;
        for (let py = top + (i % 2); py < by; py += 2) g.fillRect(i, py, 1, 1);
      } else if (c.structure === 'brush') {
        g.fillStyle = sonarColors().brush;
        for (let py = top + (i % 3); py < by; py += 2) g.fillRect(i, py, 1, 1);
      } else if (c.structure === 'reeds') {
        // Kaislat kasvavat pohjasta pintaan asti.
        g.fillStyle = sonarColors().reeds;
        for (let py = SURFACE_ROW + 1; py < by; py += 2) g.fillRect(i, py, 1, 1);
      } else if (c.structure === 'rocks') {
        g.fillStyle = sonarColors().rocks;
        g.fillRect(i, by - 2 + (i % 2), 1, 2 - (i % 2));
      } else if (c.structure === 'tree') {
        g.fillStyle = sonarColors().tree;
        g.fillRect(i, by - 1 - (i % 3), 1, 1 + (i % 3));
      }
    });

    // Vieheen jälki himmeänä: uppoaminen ja nousu kaarena.
    g.fillStyle = sonarColors().trail;
    for (const t of this.trail) {
      const tx = x(alongLine(frame.tip, this.dir, t.pos));
      if (tx >= 0 && tx < WIDTH) g.fillRect(tx, y(t.depth), 1, 1);
    }

    for (const f of frame.fish) {
      const fx = x(alongLine(frame.tip, this.dir, f.pos));
      if (fx < 0 || fx >= WIDTH) continue;
      // Isompi kala näkyy isompana kaikuna, samoin värein kuin renkaan luotaimessa.
      const size = sizeClass(f.species, f.weight);
      const half = ECHO_STYLE[size]!.px;
      const fy = y(f.depth);
      // Jättikala näkyy suurimpana, mustana kaarena.
      g.fillStyle = ECHO_STYLE[size]!.color;
      g.fillRect(fx - half, fy, half * 2 + 1, 1);
      if (half > 1) g.fillRect(fx - half + 1, fy - 1, half * 2 - 1, 1);
    }

    const lx = Math.min(WIDTH - 2, x(distance(frame.tip, frame.lure)));
    const ly = Math.min(HEIGHT - 2, y(frame.depth));
    const flash = Math.floor(this.blink / 0.15) % 2 === 0;
    if (frame.bite && flash) {
      // Tärppi: punainen rengas vieheen ympärillä.
      g.fillStyle = sonarColors().bite;
      g.fillRect(lx - 2, ly - 2, 6, 1);
      g.fillRect(lx - 2, ly + 3, 6, 1);
      g.fillRect(lx - 2, ly - 1, 1, 4);
      g.fillRect(lx + 3, ly - 1, 1, 4);
    }
    g.fillStyle = frame.snag ? sonarColors().bite : hex(lureColor(frame.depth));
    g.fillRect(lx, ly, 2, 2);
    g.fillStyle = sonarColors().glint;
    g.fillRect(lx, ly, 1, 1);
  }

  /**
   * Terävä kuva: sama poikkileikkaus tarkempana. Pohja on kaari, rakenteet
   * piirretään muotoina, vieheen jälki on viiva ja kalat näkyvät sivulta.
   */
  private drawSharp(g: CanvasRenderingContext2D, frame: LureSonarFrame): void {
    const x = (dist: number) => (dist / this.span) * (WIDTH - 1) + 0.5;
    const y = (depth: number) =>
      SURFACE_ROW + 1 + (depth / this.range) * (HEIGHT - SURFACE_ROW - 2);
    drawWater(
      g,
      WIDTH,
      HEIGHT,
      Array.from({ length: Math.max(0, Math.ceil(this.range) - 1) }, (_, i) => y(i + 1)),
    );
    // Pohja vesijaksoittain; maa nousee pinnan yläpuolelle asti.
    let run: BedColumn[] = [];
    const flush = () => {
      drawBed(g, run, HEIGHT);
      drawCover(g, run);
      run = [];
    };
    this.profile.forEach((c, i) => {
      if (c.bottom === null) {
        flush();
        g.fillStyle = sonarColors().land;
        g.fillRect(i, SURFACE_ROW, 1.02, HEIGHT - SURFACE_ROW);
        g.fillStyle = sonarColors().landDark;
        g.fillRect(i, SURFACE_ROW + 3, 1.02, HEIGHT - SURFACE_ROW - 3);
        return;
      }
      const by = y(c.bottom);
      // Kaislat kasvavat pohjasta pintaan asti, muut korkeutensa verran.
      const top =
        c.structure === 'reeds' ? SURFACE_ROW + 1 : Math.min(by - 1, y(c.bottom - c.height));
      run.push({
        x: i + 0.5,
        y: by,
        floor: c.floor,
        cover: c.structure ? { kind: c.structure, top } : null,
        key: i,
      });
    });
    flush();
    g.fillStyle = sonarColors().surface;
    g.fillRect(0, SURFACE_ROW, WIDTH, 0.6);

    // Vieheen jälki: uppoaminen ja nousu yhtenä kaarena.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = sonarColors().trail;
    g.lineWidth = 0.5;
    g.beginPath();
    this.trail.forEach((t, i) => {
      const tx = x(alongLine(frame.tip, this.dir, t.pos));
      if (i === 0) g.moveTo(tx, y(t.depth));
      else g.lineTo(tx, y(t.depth));
    });
    g.stroke();

    const lx = Math.min(WIDTH - 2, x(distance(frame.tip, frame.lure)));
    const ly = Math.min(HEIGHT - 2, y(frame.depth));
    for (const f of frame.fish) {
      const fx = x(alongLine(frame.tip, this.dir, f.pos));
      if (fx < 0 || fx >= WIDTH) continue;
      drawFishShape(g, fx, y(f.depth), sizeClass(f.species, f.weight), fx <= lx ? 1 : -1);
    }

    const flash = Math.floor(this.blink / 0.15) % 2 === 0;
    if (frame.bite && flash) {
      // Tärppi: punainen rengas vieheen ympärillä.
      g.strokeStyle = sonarColors().bite;
      g.lineWidth = 0.7;
      g.beginPath();
      g.arc(lx, ly, 3, 0, Math.PI * 2);
      g.stroke();
    }
    // Viehe: pieni pisara, kärki kalastajaa kohti, ja kiilto.
    g.fillStyle = frame.snag ? sonarColors().bite : hex(lureColor(frame.depth));
    g.beginPath();
    g.ellipse(lx, ly, 1.5, 0.8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = sonarColors().glint;
    g.beginPath();
    g.ellipse(lx - 0.4, ly - 0.25, 0.5, 0.22, 0, 0, Math.PI * 2);
    g.fill();
  }
}

export function labelFor(frame: LureSonarFrame, bottom: number, blink: number): string {
  if (frame.bite) {
    const act = frame.biteAction ?? 'reel';
    if (act === 'wait') return t(BITE_LABEL.wait);
    return t(Math.floor(blink / 0.3) % 2 === 0 ? BITE_LABEL[act] : 'lureSonar.bite');
  }
  if (frame.snag) return t('lureSonar.snag');
  if (frame.fouled) return t('lureSonar.fouled');
  return t(
    frame.bait
      ? 'lureSonar.baitDepth'
      : frame.jig
        ? 'lureSonar.jigDepth'
        : frame.fly
          ? 'lureSonar.flyDepth'
          : 'lureSonar.depth',
    {
      lure: decimal(frame.depth, 1),
      bottom: decimal(bottom, 1),
    },
  );
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

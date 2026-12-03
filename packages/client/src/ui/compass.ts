import { t } from '../i18n';

/**
 * Näkyvän kaistaleen leveys HUD-pikseleinä (--u) ja montako astetta yksi
 * pikseli on: 200° näkyy kerralla ja jokainen viiva osuu kokonaiseen pikseliin.
 */
const WIDTH = 80;
const DEG_PER_U = 2.5;
/** Pieni väliviiva näin monen asteen välein. */
const TICK_DEG = 15;

/** Pää- ja väli-ilmansuuntien asteet; lyhenteet sanakirjassa (hud.compass) samassa järjestyksessä. */
const POINTS = [0, 45, 90, 135, 180, 225, 270, 315];

/** Katsesuunta (rad, 0 = itä, π/2 = pohjoinen) kompassisuunnaksi asteina 0–360, myötäpäivään pohjoisesta. */
export function bearingDeg(heading: number): number {
  const deg = 90 - (heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/**
 * Kaistaleen siirto (u), jolla `bearing` osuu keskelle. Kaistaleella on
 * suunnat -180…540°, joten näkyvä ±90° löytyy aina ilman saumaa. Siirto on
 * kokonaisia pikseleitä, kuten muukin retrografiikka.
 */
export function stripOffset(bearing: number): number {
  return Math.round(WIDTH / 2 - (bearing + 180) / DEG_PER_U);
}

/** Vaaran merkki nauhassa (#852): iso aalto, lähin trombi tai jäähän repeävä railo (#140). */
export interface CompassMark {
  kind: 'wave' | 'spout' | 'crack';
  /** Suunta, josta vaara tulee tai jossa se on (kompassiasteet, kuten `bearingDeg`). */
  bearing: number;
}

/** Merkin kuva: aalto, trombin suppilo ja railon viiva. */
const MARK_GLYPH: Record<CompassMark['kind'], string> = { wave: '≈', spout: 'T', crack: '/' };
const MARK_KINDS = Object.keys(MARK_GLYPH) as CompassMark['kind'][];

/** Kulma `bearing` katsesuunnasta -180…180°, myötäpäivään positiivinen. */
export function relativeDeg(bearing: number, view: number): number {
  return ((((bearing - view + 180) % 360) + 360) % 360) - 180;
}

/**
 * Kompassinauha HUD:n yläreunassa: kaistale ilmansuunnista liukuu sen mukaan,
 * mihin kalastaja katsoo, ja keskimerkki näyttää katsesuunnan.
 */
export class CompassDisplay {
  readonly root: HTMLDivElement;
  private readonly strip: HTMLDivElement;
  private offset = NaN;
  private readonly labels: HTMLDivElement[] = [];
  private bearing = 0;
  private marks: readonly CompassMark[] = [];
  private markKey = '';
  private readonly markEls: HTMLDivElement[] = [];

  constructor(parent: HTMLElement) {
    this.root = div('hud-compass hud-panel');
    // Pystypuhelimella kapeampi (--compass-u), jotta mahtuu kellon viereen keskelle.
    this.root.style.width = `calc(var(--u) * var(--compass-u, ${WIDTH}))`;
    this.strip = div('hud-compass-strip');
    for (let deg = -180; deg <= 540; deg += TICK_DEG) {
      const x = (deg + 180) / DEG_PER_U;
      const point = POINTS.indexOf(((deg % 360) + 360) % 360);
      const tick = div(point >= 0 ? 'hud-compass-tick major' : 'hud-compass-tick');
      tick.style.left = `calc(var(--u) * ${x})`;
      this.strip.appendChild(tick);
      if (point >= 0) {
        // Pääilmansuunnat (joka toinen) isommalla.
        const label = div(point % 2 === 0 ? 'hud-compass-label main' : 'hud-compass-label');
        label.dataset.point = String(point);
        // Viivan keskelle (viiva on pikselin levyinen).
        label.style.left = `calc(var(--u) * ${x + 0.5})`;
        this.strip.appendChild(label);
        this.labels.push(label);
      }
    }
    this.root.append(this.strip, div('hud-compass-needle'));
    for (const kind of MARK_KINDS) {
      const mark = div(`hud-compass-mark ${kind}`);
      mark.textContent = MARK_GLYPH[kind];
      mark.hidden = true;
      this.root.appendChild(mark);
      this.markEls.push(mark);
    }
    parent.appendChild(this.root);
    this.relabel();
  }

  /** Ilmansuuntien lyhenteet pelaajan kielellä. */
  relabel(): void {
    const names = t('hud.compass').split(',');
    for (const label of this.labels) label.textContent = names[Number(label.dataset.point)] ?? '';
  }

  /** `heading` = katsesuunta radiaaneina (TubeState.heading). */
  update(heading: number): void {
    this.bearing = bearingDeg(heading);
    this.placeMarks();
    const offset = stripOffset(this.bearing);
    if (offset === this.offset) return;
    this.offset = offset;
    // Kaistale alkaa nauhan keskeltä (left: 50 %), joten leveys voi vaihdella.
    this.strip.style.transform = `translateX(calc(var(--u) * ${offset - WIDTH / 2}))`;
  }

  /**
   * Vaarojen merkit (#852): aalto punaisena ja trombi harmaana suunnassaan.
   * Näkyvän kaistaleen ulkopuolella oleva merkki jää nauhan reunaan, jolloin
   * pelaaja tietää, kumpaan suuntaan kääntyä.
   */
  setMarks(marks: readonly CompassMark[]): void {
    this.marks = marks;
    this.placeMarks();
  }

  private placeMarks(): void {
    const key = this.marks
      .map((m) => `${m.kind}:${Math.round(relativeDeg(m.bearing, this.bearing) / DEG_PER_U)}`)
      .join(',');
    if (key === this.markKey) return;
    this.markKey = key;
    for (const el of this.markEls) {
      const mark = this.marks.find((m) => el.classList.contains(m.kind));
      el.hidden = !mark;
      if (!mark) continue;
      const x = Math.round(relativeDeg(mark.bearing, this.bearing) / DEG_PER_U);
      el.style.setProperty('--mark-x', String(x));
    }
  }
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

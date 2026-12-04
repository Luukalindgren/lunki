import { REEL, type Tackle } from '@lunki/shared';
import {
  bindingText,
  touchTitle,
  type Action,
  type ContextActions,
  type Controls,
} from '../game/controls';
import { onLangChange, t, type MsgKey } from '../i18n';
import { rodImage } from './lureArt';

/** Kalastustavan napin vavan kuvan mittakaava (kuva on 32 × 16 pikseliä). */
const METHOD_ART_SCALE = '1.5px';

/** Tatin säde CSS-pikseleinä: näin pitkä työntö on täysi potku. */
const STICK_RADIUS = 52;
/** Tatin kuollut alue (osuus säteestä). */
const DEAD_ZONE = 0.35;
/** Tätä pidempi työntö ylös tai alas = pikapotku. */
const SPRINT_AT = 0.95;

/** Laitteessa on kosketusnäyttö pääosoittimena (tai ?kosketus kehitystä varten). */
export function isTouchDevice(): boolean {
  if (new URLSearchParams(location.search).has('kosketus')) return true;
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * Puhelimen ja tabletin ohjaimet HUD:n päällä. Napit painavat toimintokartan
 * toimintoja (game/controls.ts) samoin kuin näppäimistö, joten peli ei erottele
 * ohjaustapoja. Pelikuvan koskettaminen toimii hiirenä (tähtäys, heitto, kelaus).
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly gearButton: HTMLButtonElement;
  private readonly chatButton: HTMLButtonElement;
  /** Paikanvaihto (#357): vain moninpelin veneessä. */
  private readonly seatButton: HTMLButtonElement;
  /** Iso punainen nappi: HEITÄ, KELAA tai VETO kalastuksen vaiheen mukaan. */
  private readonly mainButton: ContextButton<ContextActions['main']>;
  /** Perhon nappi: SIIMA heitossa, NOSTA vedestä, KELALLE kalan kanssa. */
  private readonly lineButton: ContextButton<ContextActions['line']>;
  /** KATKO, heiton aikana PERU. */
  private readonly toolButton: ContextButton<ContextActions['tool']>;
  private method: Tackle['method'] = 'spin';
  /** Kalastustavan nappi: kuvana käytössä oleva vapa (#833). */
  private readonly methodButton: HTMLButtonElement;
  /** Jarrun napit; ongella (#570) niiden paikalla ovat kohon syvyyden napit. */
  private readonly dragButtons: HTMLButtonElement[];
  private readonly floatButtons: HTMLButtonElement[];
  private readonly jigButtons: HTMLButtonElement[];
  /** KAM: ruudukossa, yksinkertaisella ohjauksella työkalupinossa tauon alla. */
  private readonly camButton: HTMLButtonElement;
  private readonly helpButton: HTMLButtonElement;
  private readonly directorButton: HTMLButtonElement;
  private camInTools = false;
  private spectator = false;
  /** VIESTI-nappi: avaa moninpelin chatin. */
  onChat: (() => void) | null = null;
  private stickPointer: number | null = null;
  private gear = 1;
  /** Nappien tekstit ja vihjeet nykyisellä kielellä. */
  private readonly relabels: (() => void)[] = [];

  constructor(
    parent: HTMLElement,
    private readonly controls: Controls,
  ) {
    this.root = div('touch-controls');

    const stick = div('touch-stick');
    this.knob = div('touch-stick-knob');
    stick.appendChild(this.knob);
    stick.addEventListener('pointerdown', (e) => {
      if (this.stickPointer !== null) return;
      this.stickPointer = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      this.moveStick(stick, e);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickPointer) this.moveStick(stick, e);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      this.stickPointer = null;
      this.setStick(0, 0);
    };
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);

    // Napautus (click), jotta puhelin avaa näppäimistön kenttään siirryttäessä.
    this.chatButton = this.labelled(() => 'chat');
    this.chatButton.className = 'touch-chat';
    this.chatButton.hidden = true;
    this.chatButton.addEventListener('click', () => this.onChat?.());
    // Ankkuri liikkumisen vieressä: tatin yllä pystyssä, oikealla vaakatasossa (#355).
    const anchorButton = this.tap('anchor');
    anchorButton.classList.add('touch-anchor');
    this.seatButton = this.tap('seat');
    this.seatButton.classList.add('touch-seat');
    this.seatButton.hidden = true;
    // Kalastustapaa vaihdetaan harvoin: VAPA ankkurin luona, ei 3×3-ruudukossa.
    const methodButton = (this.methodButton = this.hold('method'));
    methodButton.classList.add('touch-method');
    this.helpButton = this.tap('help');
    const helpButton = this.helpButton;
    helpButton.classList.add('touch-help');
    const zoomIn = this.button('+', 'common.closer', () => controls.input.scroll(-1));
    const zoomOut = this.button('−', 'common.farther', () => controls.input.scroll(1));
    zoomIn.classList.add('touch-zoom');
    zoomOut.classList.add('touch-zoom');
    const tools = div('touch-tools');
    tools.append(this.tap('pause'), helpButton, zoomIn, zoomOut, this.chatButton);

    this.gearButton = this.tap('gearNext');
    this.toolButton = this.contextButton<ContextActions['tool']>('cut');
    this.toolButton.b.classList.add('touch-tool');
    this.lineButton = this.contextButton<ContextActions['line']>('lineGrip');
    this.lineButton.b.hidden = true;
    this.camButton = this.tap('view');
    const camButton = this.camButton;
    camButton.classList.add('touch-cam');
    // Katsojan ohjaaja (#564): näkyy vain katsojalle.
    this.directorButton = this.tap('director');
    const directorButton = this.directorButton;
    directorButton.classList.add('touch-director');
    const emoteButton = this.hold('emote');
    emoteButton.classList.add('touch-emote');
    this.dragButtons = [this.tap('dragLess'), this.tap('dragMore')];
    this.floatButtons = [this.tap('floatShallower'), this.tap('floatDeeper')];
    this.jigButtons = [this.tap('jigShallower'), this.tap('jigDeeper')];
    for (const b of [...this.floatButtons, ...this.jigButtons]) b.hidden = true;
    const grid = div('touch-grid');
    grid.append(
      this.hold('lure'),
      this.tap('sonar'),
      this.tap('lureSonar'),
      camButton,
      directorButton,
      emoteButton,
      ...this.dragButtons,
      ...this.floatButtons,
      ...this.jigButtons,
      this.gearButton,
      this.lineButton.b,
      this.toolButton.b,
    );
    this.mainButton = this.contextButton<ContextActions['main']>('castForward');
    this.mainButton.b.classList.add('touch-reel');
    const actions = div('touch-actions');
    actions.append(grid, this.mainButton.b);

    this.root.append(stick, anchorButton, this.seatButton, methodButton, tools, actions);
    parent.appendChild(this.root);
    this.relabel();
    onLangChange(() => this.relabel());
  }

  /** Nappien tekstit pelaajan kielellä. */
  private relabel(): void {
    for (const r of this.relabels) r();
    this.gearButton.textContent = this.gearLabel();
    this.paintMethod();
  }

  /**
   * Kalastustavan napissa on käytössä olevan tavan vapa samana kuvana kuin
   * pikavalikossa (#833): sana VAPA sekoittui veneen "vapa kädessä" -asentoon.
   * Napin nimi (ruudunlukija) on toimintokartan teksti.
   */
  private paintMethod(): void {
    const b = this.methodButton;
    b.setAttribute('aria-label', bindingText('method', 'touch') ?? '');
    b.replaceChildren(rodImage(this.method, METHOD_ART_SCALE));
  }

  /** Vaihteen numero, pikakelauksella PIKA. */
  private gearLabel(): string {
    return this.gear === REEL.fastGear
      ? t('touch.gearFast')
      : t('touch.gear', { n: this.gear + 1 });
  }

  /** Chat on vain moninpelissä. */
  setMultiplayer(multiplayer: boolean): void {
    this.chatButton.hidden = !multiplayer;
  }

  /** Paikanvaihdon nappi näkyy moninpelin veneessä (#357). */
  setCrew(crew: boolean): void {
    if (this.seatButton.hidden === crew) this.seatButton.hidden = !crew;
  }

  /** Katsojalle vain näkymän napit: kalastajan ohjaimet eivät tee mitään (#280). */
  setSpectator(spectator: boolean): void {
    this.spectator = spectator;
    this.root.classList.toggle('spectator', spectator);
  }

  /**
   * Maalla (#457) kalastusnapit piiloon: maalta ei kalasteta. Jäljelle jäävät
   * tatti, työkalut, näkymä ja käsimerkit. Iso nappi näkyy vain, kun rannan
   * toiminto (OTA, LASKE, KYYTIIN, PUMPPAA, ÄYSKÄRÖI) on ulottuvilla; tyhjänä
   * se pitää paikkansa, jotta napit eivät hypi renkaan luo kävellessä.
   */
  setAshore(ashore: boolean, action: boolean): void {
    this.root.classList.toggle('ashore', ashore);
    this.root.classList.toggle('no-action', ashore && !action);
  }

  /**
   * Yksinkertainen ohjaus (#653): näkyvissä vain tatti, iso nappi sekä
   * vasemmassa yläkulmassa tauko ja sen alla KAM. Napit, jotka eivät yksinkertaisella tee mitään (jarru,
   * kelausnopeus, VIEHE, VAPA) tai joita ensimmäiseen kalaan ei tarvita (luotainten
   * valinnat, ankkuri, käsimerkit, ohje), ovat piilossa. Zoom näkyy vain
   * ylhäältä katsottaessa, ja KATKO vain, kun viehe on jumissa tai siima sotkussa.
   */
  setSimple(simple: boolean, pov: boolean, cut: boolean): void {
    const c = this.root.classList;
    c.toggle('simple', simple);
    c.toggle('pov', pov);
    c.toggle('need-cut', cut);
    // KAM tauon alle samaan pinoon: yksin ruudukossa se jäisi kellumaan keskelle
    // ruutua. Katsojalla se pysyy ruudukossa ohjaajan napin vieressä.
    const inTools = simple && !this.spectator;
    if (inTools === this.camInTools) return;
    this.camInTools = inTools;
    if (inTools) this.helpButton.before(this.camButton);
    else this.directorButton.before(this.camButton);
  }

  /**
   * Kalastuksen tilanne joka ruudulla: tilannenapit vaihtavat toimintoa
   * (contextActions). Perhovälineillä SIIMA-nappi on kelausnopeuden tilalla,
   * ja ongella (#570), jossa ei ole kelaa eikä jarrua, jarrun ja
   * kelausnopeuden paikalla ovat kohon syvyyden napit.
   */
  update(context: ContextActions, method: Tackle['method'], gear: number): void {
    if (method !== this.method) {
      this.method = method;
      const fly = method === 'fly';
      const pole = method === 'pole';
      // Jäällä (#140) ei ankkuroida eikä vaihdeta kalastustapaa, pilkkivavan
      // kelalla on yksi nopeus, ja jarrun paikalla ovat pilkin syvyyden napit.
      const ice = method === 'ice';
      this.root.classList.toggle('on-ice', ice);
      this.lineButton.b.hidden = !fly;
      this.gearButton.hidden = fly || pole || ice;
      for (const b of this.dragButtons) b.hidden = pole || ice;
      for (const b of this.floatButtons) b.hidden = !pole;
      for (const b of this.jigButtons) b.hidden = !ice;
      // Jäällä osa napeista saa oman nimensä (VIEHE on PILKKI, #893).
      this.relabel();
    }
    this.mainButton.set(context.main);
    this.lineButton.set(context.line);
    this.toolButton.set(context.tool);
    if (gear !== this.gear) {
      this.gear = gear;
      this.gearButton.textContent = this.gearLabel();
    }
  }

  private moveStick(stick: HTMLElement, e: PointerEvent) {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / STICK_RADIUS;
    let y = (e.clientY - (r.top + r.height / 2)) / STICK_RADIUS;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.setStick(x, y);
  }

  /**
   * Tatin asento (-1…1, y alas) toiminnoiksi kuten W/S: ylös liikuttaa kohti
   * räpylöitä eli katseen suuntaan, alas selkä edellä (nopeampi potku).
   */
  private setStick(x: number, y: number) {
    this.knob.style.transform = `translate(${x * STICK_RADIUS}px, ${y * STICK_RADIUS}px)`;
    const kicking = Math.abs(y) > DEAD_ZONE;
    this.controls.set('forward', y < -DEAD_ZONE);
    this.controls.set('back', y > DEAD_ZONE);
    this.controls.set('left', x < -DEAD_ZONE);
    this.controls.set('right', x > DEAD_ZONE);
    this.controls.set('sprint', kicking && Math.hypot(x, y) >= SPRINT_AT);
  }

  /** Nappi, jonka teksti ja vihje tulevat toimintokartasta; teksti seuraa kieltä. */
  private labelled(action: () => Action): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    const relabel = () => {
      const a = action();
      const label = bindingText(a, 'touch');
      if (label !== null) b.textContent = label;
      const title = touchTitle(a);
      b.title = title ? t(title) : '';
    };
    this.relabels.push(relabel);
    return b;
  }

  /** Napautus painaa toimintoa kerran. */
  private tap(action: Action): HTMLButtonElement {
    const b = this.labelled(() => action);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.controls.tap(action);
    });
    return b;
  }

  /**
   * Pohjassa pidettävä nappi: toiminto on pohjassa niin kauan kuin sormi on
   * päällä (VIEHE: napautus vaihtaa, pito avaa viehepakin, #365). Pikavalikossa
   * sormi liu'utetaan lohkon päälle ja irrotus valitsee sen (#387).
   */
  private hold(action: Action): HTMLButtonElement {
    const b = this.labelled(() => action);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      this.controls.set(action, true);
    });
    const up = () => this.controls.set(action, false);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    return b;
  }

  /** Symbolinappi (+, −) omalla toiminnollaan. */
  private button(label: string, title: MsgKey, onPress: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    this.relabels.push(() => (b.title = t(title)));
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onPress();
    });
    return b;
  }

  /**
   * Tilannenappi: pysyy pohjassa niin kauan kuin sormi on päällä. Toiminto
   * valitaan painettaessa, ja irrotus päästää saman toiminnon, vaikka teksti
   * ehtisi vaihtua kesken (esim. HEITÄ → KELAA heiton lähtiessä).
   */
  private contextButton<A extends Action>(initial: A): ContextButton<A> {
    let current = initial;
    let pressed: Action | null = null;
    const b = this.labelled(() => current);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      if (pressed) this.controls.set(pressed, false);
      pressed = current;
      this.controls.set(pressed, true);
    });
    const up = () => {
      b.classList.remove('down');
      if (pressed) this.controls.set(pressed, false);
      pressed = null;
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    const relabel = this.relabels[this.relabels.length - 1]!;
    return {
      b,
      set: (a) => {
        if (a === current) return;
        current = a;
        relabel();
      },
    };
  }
}

interface ContextButton<A extends Action> {
  b: HTMLButtonElement;
  set(action: A): void;
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

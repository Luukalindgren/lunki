import * as THREE from 'three';
import { CAST, REEL, type FishingState, type Vec2 } from '@lunki/shared';
import { toWorld } from '../world/lakeMesh';
import { ROD_TIP_Y, type LinePoint } from './lineHang';
import { ROD_COLOR } from './rodModel';
import {
  REST_POSE,
  bearing,
  bendRod,
  lakePoint,
  liftRod,
  pullDirection,
  type RodPose,
} from './rodMotion';

const COLOR = ROD_COLOR;

/**
 * Vavan mitat (m). Kelan istukka on oikeassa kädessä vähän silmien alapuolella,
 * niin ylhäällä, ettei vieheluotaimen ruutu peitä kelaa.
 */
const ROD = {
  seatForward: 0.55,
  seatSide: 0.28,
  seatHeight: 0.38,
  /** Kahva istukasta taaksepäin ja etukahva eteenpäin. */
  butt: 0.38,
  seatLength: 0.035,
  foreGrip: 0.07,
  /** Siimanohjaimet: paikka vavan pituuden osuutena ja korkeus vavan alla (m). */
  guides: [
    [0.3, 0.045],
    [0.5, 0.022],
    [0.66, 0.015],
    [0.79, 0.011],
    [0.9, 0.008],
  ],
} as const;

/** Vavan pituus istukasta kärkeen lepoasennossa. */
const ROD_LENGTH = Math.hypot(CAST.rodReach - ROD.seatForward, ROD_TIP_Y - ROD.seatHeight);
/** Lepoasennon kulma vaakatasosta. */
const ROD_REST = Math.atan2(ROD_TIP_Y - ROD.seatHeight, CAST.rodReach - ROD.seatForward);
/** Takaheiton pysäytys (vapa hieman pystyn yli, kello 1). */
const ROD_BACK = THREE.MathUtils.degToRad(115);
/** Onkivavan (#570) kärjen korkeus vedestä lepoasennossa (m): pitkä vapa on pystympi. */
export const POLE_TIP_Y = 2.6;

/**
 * Perhoheitossa (#235) vavan kulma -1 (taakse) … +1 (eteen): kärjen
 * etäisyys renkaan keskeltä eteenpäin ja korkeus. +1 on lepoasento.
 */
export function flyRodTip(rod: number): { forward: number; height: number } {
  const angle = flyRodAngle(rod);
  return {
    forward: ROD.seatForward + Math.cos(angle) * ROD_LENGTH,
    height: ROD.seatHeight + Math.sin(angle) * ROD_LENGTH,
  };
}

/** Perhovavan kulma vaakatasosta (rad): lepoasennosta (+1) takaheiton pysäytykseen (-1). */
export function flyRodAngle(rod: number): number {
  const k = (1 - Math.max(-1, Math.min(1, rod))) / 2;
  return ROD_REST + (ROD_BACK - ROD_REST) * k;
}

/** Perhoheiton vavan nosto lepoasennosta (rad): sama heilahdus jokaiselle vavan mallille. */
export const flyRodLift = (rod: number): number => flyRodAngle(rod) - flyRodAngle(1);

/** Kelan osien paikat kelan omassa kehyksessä: x = vapaa pitkin eteen, y = ylös, z = oikealle. */
const SPOOL = { x: 0.04, y: -0.05, radius: 0.018, lip: 0.021, half: 0.012 };
const BAIL_RADIUS = 0.024;
const ROTOR_X = 0.016;
/** Kelan välityssuhde: roottori kiertää näin monta kierrosta kammen kierroksella. */
const GEAR_RATIO = 5.2;
/** Kammen kierrosnopeus (kierrosta/s) normaalilla vaihteella. */
const CRANK_RPS = 1.6;
/** Ruudun kiertonopeuden yläraja (rad/s): nopeampi kierto näyttäisi seisovan. */
const MAX_SPIN = 40;

/** Kohta vavalla: metrejä istukasta, tai `{ blank }` = osuus aihiosta etukahvasta kärkeen. */
type Station = number | { blank: number };

interface RodPiece {
  /** Siirtymä vavan keskiviivasta pikseleinä (+ = vavan alapuoli ruudulla). */
  off: number;
  from: Station;
  to: Station;
}

/** Aihio on paloina, jotta vapa taipuu kaarelle (#236). */
const BLANK_SEGMENTS = 12;
/** Taipuneen aihion pisteet (tasavälein etukahvasta kärkeen). */
const BLANK_POINTS = 24;
/**
 * Väsytyksessä vapa kääntyy kalaa kohti enintään näin paljon (rad), jottei
 * se karkaa kuvasta; loppu näkyy taipumana sivulle.
 */
const POV_YAW = 0.3;
/** Käsi nousee vavan noston mukana (m/rad). */
const SEAT_RAISE = 0.25;
const blank = (off: number): RodPiece[] =>
  Array.from({ length: BLANK_SEGMENTS }, (_, i) => ({
    off,
    from: { blank: i / BLANK_SEGMENTS },
    to: { blank: (i + 1) / BLANK_SEGMENTS },
  }));

/** Siimakäden kohta kelan suulta ensimmäiselle ohjaimelle (osuus matkasta). */
const SLACK_HAND = 0.3;

/** Perhokela vavan tyvessä (kelan kehyksessä): keskipiste, säde ja leveys. */
const FLY_REEL = { x: -ROD.butt + 0.04, y: -0.055, radius: 0.045, width: 0.022 };

/** Yhden pikselin levyiset viivat, jotka yhdessä piirtävät vavan. */
const ROD_PARTS: { color: number; pieces: RodPiece[] }[] = (() => {
  const s0 = -ROD.seatLength;
  const s1 = ROD.seatLength;
  const grip = (off: number): RodPiece[] => [
    { off, from: -ROD.butt, to: s0 },
    { off, from: s1, to: ROD.foreGrip },
  ];
  return [
    { color: COLOR.rod, pieces: blank(0) },
    { color: COLOR.rodShade, pieces: blank(1) },
    { color: COLOR.cork, pieces: [...grip(-1), ...grip(0)] },
    { color: COLOR.corkShade, pieces: grip(1) },
    {
      color: COLOR.seat,
      pieces: [-1, 0, 1].map((off) => ({ off, from: s0, to: s1 })),
    },
  ];
})();

const COIL_POINTS = 13;

/**
 * Kalastajan silmin näkyvä virveli: vapa on siimaa pikselin paksumpi, siima
 * kulkee kelalta ohjainten kautta vavan kärkeen ja kela on kahvan alla.
 *
 * Vapa piirretään pikselin levyisinä viivoina, jotka siirretään toistensa
 * viereen ruudun pikseleinä, joten se on terävä kaikilla etäisyyksillä.
 * Kela on oikea pieni kappale: kampi ja roottori pyörivät kelatessa, ja
 * heitossa kaari on auki ja siima kiertää kelan reunalta ulos.
 */
export class PovRod {
  readonly group = new THREE.Group();
  private readonly rodLines: {
    line: THREE.LineSegments;
    pieces: RodPiece[];
    color: number;
  }[];
  /** Perhokela (#236) virvelin kelan tilalla. */
  private readonly flyReel = new THREE.Group();
  private readonly along: THREE.Line;
  private readonly coil: THREE.Line;
  /**
   * Perhon löysän siiman päät maailmassa: kelan suu ja siimakäden kohta
   * vavalla. Rengas ripustaa löysän siiman näistä (`PovTube.hangSlack`).
   */
  readonly slackEnds = { reel: new THREE.Vector3(), hand: new THREE.Vector3() };
  private readonly reel = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly bail = new THREE.Group();
  private readonly roller: THREE.Mesh;
  private readonly spool = new THREE.Group();
  private readonly spoolLine: THREE.Mesh;
  private readonly crank = new THREE.Group();
  private readonly lineMaterials: { color: THREE.Color }[] = [];
  /** Taipuneen aihion keskiviiva. */
  private readonly blankPts = Array.from({ length: BLANK_POINTS + 1 }, () => new THREE.Vector3());

  private prevLength = 0;
  private rate = 0;
  private crankAngle = 0;
  private coilAngle = 0;
  private lastTime = NaN;
  /** Ruudun akseli, jonka suuntaan vavan rivit siirtyvät (vaihtuu hystereesillä). */
  private sideways = true;

  private readonly v = {
    seat: new THREE.Vector3(),
    tip: new THREE.Vector3(),
    f: new THREE.Vector3(),
    u: new THREE.Vector3(),
    r: new THREE.Vector3(),
    camFwd: new THREE.Vector3(),
    camAxis: new THREE.Vector3(),
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    pull: new THREE.Vector3(),
    m: new THREE.Matrix4(),
  };

  constructor() {
    this.rodLines = ROD_PARTS.map(({ color, pieces }) => {
      const line = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(
          Array.from({ length: pieces.length * 2 }, () => new THREE.Vector3()),
        ),
        new THREE.LineBasicMaterial({ color }),
      );
      line.frustumCulled = false;
      // Vapa piirretään siiman päälle, kun ne osuvat samoihin pikseleihin kärjessä.
      line.renderOrder = 2;
      this.group.add(line);
      return { line, pieces, color };
    });

    this.along = this.lineObject(ROD.guides.length + 2);
    this.along.renderOrder = 1;
    this.coil = this.lineObject(COIL_POINTS);
    this.group.add(this.along, this.coil);

    const box = (
      w: number,
      h: number,
      d: number,
      color: number,
      x: number,
      y: number,
      z: number,
    ) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ color }),
      );
      m.position.set(x, y, z);
      return m;
    };
    const drum = (r: number, len: number, color: number, x: number, mat?: THREE.Material) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, len, 10),
        mat ?? new THREE.MeshBasicMaterial({ color }),
      );
      m.rotation.z = Math.PI / 2;
      m.position.x = x;
      return m;
    };

    // Jalka vavan alla, varsi ja runko.
    this.reel.add(box(0.05, 0.005, 0.01, COLOR.dark, 0.005, -0.004, 0));
    this.reel.add(box(0.012, 0.03, 0.007, COLOR.dark, 0, -0.02, 0));
    this.reel.add(box(0.04, 0.032, 0.024, COLOR.body, -0.01, SPOOL.y, 0));

    // Roottori: kuppi, kaaren varret, kaari ja rulla.
    this.rotor.position.set(ROTOR_X, SPOOL.y, 0);
    this.rotor.add(drum(0.017, 0.016, COLOR.rotor, 0));
    for (const z of [-1, 1]) {
      this.rotor.add(box(0.03, 0.004, 0.004, COLOR.rotor, 0.014, 0, z * 0.019));
    }
    this.bail.position.x = SPOOL.x - ROTOR_X;
    const bailLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 9 }, (_, i) => {
          const a = (i / 8) * Math.PI;
          return new THREE.Vector3(0, -Math.sin(a) * BAIL_RADIUS, Math.cos(a) * BAIL_RADIUS);
        }),
      ),
      new THREE.LineBasicMaterial({ color: COLOR.light }),
    );
    this.bail.add(bailLine);
    this.roller = box(0.005, 0.005, 0.005, COLOR.light, 0, 0, BAIL_RADIUS);
    this.bail.add(this.roller);
    this.rotor.add(this.bail);
    this.reel.add(this.rotor);

    // Puola: siimakerros pelaajan siiman värisenä, etureuna ja jarrun merkki.
    this.spool.position.set(SPOOL.x, SPOOL.y, 0);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xc3cbd2 });
    this.lineMaterials.push(lineMat);
    this.spoolLine = drum(SPOOL.radius, SPOOL.half * 2 - 0.004, 0, 0, lineMat);
    this.spool.add(this.spoolLine);
    this.spool.add(drum(SPOOL.lip, 0.004, COLOR.light, SPOOL.half));
    this.spool.add(drum(0.008, 0.006, COLOR.dark, SPOOL.half + 0.004));
    this.spool.add(box(0.005, 0.006, 0.004, COLOR.dark, SPOOL.half, SPOOL.lip, 0));
    this.reel.add(this.spool);

    // Kampi kelan vasemmalla puolella: akseli, varsi ja nuppi.
    const handle = new THREE.Group();
    handle.position.set(-0.01, SPOOL.y, -0.012);
    handle.add(box(0.004, 0.004, 0.016, COLOR.dark, 0, 0, -0.008));
    this.crank.position.z = -0.016;
    this.crank.add(box(0.005, 0.036, 0.004, COLOR.dark, 0, 0.018, 0));
    this.crank.add(box(0.008, 0.009, 0.013, COLOR.knob, 0, 0.036, -0.007));
    handle.add(this.crank);
    this.reel.add(handle);

    this.reel.name = 'pov-reel';
    this.group.add(this.reel);

    // Perhokela: kehä, siimakerros ja kampinuppi; akseli osoittaa sivulle.
    const flyDrum = (r: number, w: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), mat);
      m.rotation.x = Math.PI / 2;
      return m;
    };
    this.flyReel.position.set(FLY_REEL.x, FLY_REEL.y, 0);
    this.flyReel.add(
      flyDrum(FLY_REEL.radius, FLY_REEL.width, new THREE.MeshBasicMaterial({ color: COLOR.body })),
    );
    const flyLineMat = new THREE.MeshBasicMaterial({ color: 0xc3cbd2 });
    this.lineMaterials.push(flyLineMat);
    this.flyReel.add(flyDrum(FLY_REEL.radius * 0.8, FLY_REEL.width + 0.002, flyLineMat));
    this.flyReel.add(
      flyDrum(
        FLY_REEL.radius * 0.35,
        FLY_REEL.width + 0.004,
        new THREE.MeshBasicMaterial({ color: COLOR.dark }),
      ),
    );
    this.flyReel.add(box(0.008, 0.008, 0.012, COLOR.knob, 0, FLY_REEL.radius * 0.6, -0.016));
    this.flyReel.add(box(0.012, 0.03, 0.007, COLOR.dark, 0, FLY_REEL.radius + 0.008, 0));
    this.flyReel.visible = false;
    this.reel.add(this.flyReel);
  }

  private lineObject(points: number): THREE.Line {
    const material = new THREE.LineBasicMaterial({ color: 0xc3cbd2 });
    this.lineMaterials.push(material);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: points }, () => new THREE.Vector3()),
      ),
      material,
    );
    line.frustumCulled = false;
    return line;
  }

  /**
   * Talvella (#140) vapaa pitää rukkanen: `color` = rukkasen väri (pelaajan
   * räpylöiden väri), null = paljas käsi. Käden piirtää Moderni ilme
   * (`modern/gear.ts`); muissa ilmeissä kättä ei ole.
   */
  setGlove(color: number | null): void {
    this.reel.userData.glove = color;
  }

  /**
   * `tip` = kärjen lepopaikka (oikeassa kädessä), `pixelSize` = pikselin
   * koko metrin päässä kamerasta, `cranking` = pelaaja kelaa. `style`:
   * kärjen korkeus perhoheitossa, perhovapa (#236), heiton taipuma (m,
   * neljäsosa näkyy vavan keskellä, + = vavan yläpuolelle) ja vavan liike
   * (`pose`: nosto ja kuorman taipuma). Palauttaa piirretyn kärjen, josta
   * siima lähtee.
   */
  update(
    camera: THREE.PerspectiveCamera,
    pixelSize: number,
    pos: Vec2,
    heading: number,
    tip: Vec2,
    s: FishingState,
    cranking: boolean,
    lineColor: number,
    style: {
      tipY?: number;
      fly?: boolean;
      pole?: boolean;
      bend?: number;
      pose?: RodPose;
      /** Käden korkeus renkaan istuinta ylempänä (m): kelkalla istuva on korkeammalla (#140). */
      raise?: number;
    } = {},
  ): LinePoint {
    const pole = style.pole === true;
    const tipY = style.tipY ?? (pole ? POLE_TIP_Y : ROD_TIP_Y);
    const fly = style.fly === true;
    const bend = style.bend ?? 0;
    const pose = style.pose ?? REST_POSE;
    const now = performance.now() / 1000;
    const dt = Number.isFinite(this.lastTime) ? Math.min(0.1, Math.max(0, now - this.lastTime)) : 0;
    this.lastTime = now;
    const v = this.v;

    // Istukka pysyy kuvassa myös kapealla (pystyasentoisella) ruudulla.
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const side = Math.min(ROD.seatSide, ROD.seatForward * halfWidth * 0.7);
    const seat2 = {
      x: pos.x + Math.cos(heading) * ROD.seatForward + Math.cos(heading - Math.PI / 2) * side,
      y: pos.y + Math.sin(heading) * ROD.seatForward + Math.sin(heading - Math.PI / 2) * side,
    };
    v.seat.copy(toWorld(seat2, ROD.seatHeight + (style.raise ?? 0)));
    v.tip.copy(toWorld(tip, tipY));
    const length = v.seat.distanceTo(v.tip);
    v.f.subVectors(v.tip, v.seat).normalize();
    // Nykäisyssä ja nostossa käsi nousee: koko vapa kelaa myöten liikkuu ylös.
    v.seat.y += Math.max(-0.05, pose.lift) * SEAT_RAISE;
    // Nosto ja kääntö kalaa kohti kahvan ympäri; kuorma taivuttaa aihion vedon suuntaan.
    const yaw = pose.pull
      ? Math.max(-POV_YAW, Math.min(POV_YAW, bearing(pos, pose.pull, heading))) *
        Math.min(1, pose.bend / 0.6)
      : 0;
    liftRod(v.f, pose.lift, yaw, v.f);
    v.u.set(0, 1, 0).addScaledVector(v.f, -v.f.y).normalize();
    v.r.crossVectors(v.f, v.u);
    const blankLength = length - ROD.foreGrip;
    const pts = this.blankPts;
    v.a.copy(v.seat).addScaledVector(v.f, length);
    const pull = pullDirection(v.a, pose.pull, v.pull);
    bendRod(
      v.b.copy(v.seat).addScaledVector(v.f, ROD.foreGrip),
      v.f,
      blankLength,
      pull,
      pose.bend,
      pose.flex,
      pts,
    );
    // Perhoheiton taipuma kaarena kahvan ja kärjen välissä; kärki pysyy paikallaan.
    if (bend !== 0)
      pts.forEach((p, i) => {
        const k = i / BLANK_POINTS;
        p.addScaledVector(v.u, bend * k * (1 - k));
      });
    v.tip.copy(pts[BLANK_POINTS]!);

    camera.updateMatrixWorld();
    camera.getWorldDirection(v.camFwd);
    const sign = this.chooseAxis(camera);
    // Kahva on suora; aihio seuraa taipunutta keskiviivaa.
    const along = (sAlong: number, out: THREE.Vector3) => {
      if (sAlong <= ROD.foreGrip) return out.copy(v.seat).addScaledVector(v.f, sAlong);
      const at = Math.min(1, (sAlong - ROD.foreGrip) / Math.max(1e-3, blankLength)) * BLANK_POINTS;
      const i = Math.min(BLANK_POINTS - 1, Math.floor(at));
      return out.lerpVectors(pts[i]!, pts[i + 1]!, at - i);
    };
    const station = (st: Station) =>
      typeof st === 'number' ? st : ROD.foreGrip + st.blank * blankLength;
    // Siirtää pisteen `px` pikseliä valitulla ruudun akselilla.
    const shift = (p: THREE.Vector3, px: number) => {
      const depth = Math.max(0.05, v.a.subVectors(p, camera.position).dot(v.camFwd));
      return p.addScaledVector(v.camAxis, px * sign * depth * pixelSize);
    };

    for (const { line, pieces, color } of this.rodLines) {
      // Perhovapa on ohut: aihion varjoriviä ei piirretä, ja aihio on vihreä.
      line.visible = !fly || color !== COLOR.rodShade;
      (line.material as THREE.LineBasicMaterial).color.setHex(
        fly && color === COLOR.rod
          ? COLOR.flyRod
          : pole && color === COLOR.rod
            ? COLOR.poleRod
            : color,
      );
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      pieces.forEach((piece, i) => {
        shift(along(station(piece.from), v.b), piece.off);
        attr.setXYZ(i * 2, v.b.x, v.b.y, v.b.z);
        shift(along(station(piece.to), v.b), piece.off);
        attr.setXYZ(i * 2 + 1, v.b.x, v.b.y, v.b.z);
      });
      attr.needsUpdate = true;
    }

    // Kela vavan alle: x vapaa pitkin, y vavan yläpuoli, z oikealle.
    v.m.makeBasis(v.f, v.u, v.r);
    this.reel.quaternion.setFromRotationMatrix(v.m);
    this.reel.position.copy(v.seat);
    this.animateReel(s, cranking, dt);
    // Perhovavassa kela on tyvessä; virvelin kelan osat piiloon.
    // Onkivavassa (#570) ei ole kelaa eikä ohjaimia: siima on sidottu kärkeen.
    for (const part of this.reel.children) part.visible = !pole && (part === this.flyReel) === fly;
    this.along.visible = !pole;
    this.reel.updateMatrixWorld(true);

    for (const m of this.lineMaterials) m.color.setHex(lineColor);
    const bailOpen = !fly && (s.stage === 'charging' || s.stage === 'flight');
    const exit = fly
      ? this.reel.localToWorld(v.b.set(FLY_REEL.x, FLY_REEL.y + FLY_REEL.radius * 0.8, 0))
      : bailOpen
        ? this.reel.localToWorld(
            v.b.set(
              SPOOL.x + SPOOL.half,
              SPOOL.y + Math.cos(this.coilAngle) * SPOOL.radius,
              Math.sin(this.coilAngle) * SPOOL.radius,
            ),
          )
        : this.roller.getWorldPosition(v.b);
    const attr = this.along.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setXYZ(0, exit.x, exit.y, exit.z);
    this.slackEnds.reel.copy(exit);
    ROD.guides.forEach(([at, drop], i) => {
      along(at * length, v.b);
      // Ohjain riippuu vavan alla; vähintään kahden pikselin päässä, jotta siima erottuu vavasta.
      const depth = v.a.subVectors(v.b, camera.position).dot(v.camFwd);
      shift(v.b, Math.max(2, Math.round(drop / (depth * pixelSize))));
      attr.setXYZ(i + 1, v.b.x, v.b.y, v.b.z);
      // Siimakäsi pitää siimaa kelan ja ensimmäisen ohjaimen välissä.
      if (i === 0) this.slackEnds.hand.lerpVectors(this.slackEnds.reel, v.b, SLACK_HAND);
    });
    attr.setXYZ(ROD.guides.length + 1, v.tip.x, v.tip.y, v.tip.z);
    attr.needsUpdate = true;

    this.updateCoil(!pole && bailOpen && this.rate > 0.5, now);
    return lakePoint(v.tip);
  }

  /**
   * Valitsee ruudun akselin, jonka suuntaan rivit siirretään: jyrkkä vapa
   * paksunee sivuttain, loiva pystysuunnassa. Palauttaa suunnan merkin, joka
   * vie siirtymän vavan alapuolelle (kelan ja ohjainten puolelle).
   */
  private chooseAxis(camera: THREE.PerspectiveCamera): number {
    const v = this.v;
    const a = v.a.copy(v.seat).project(camera);
    const b = v.b.copy(v.tip).project(camera);
    const dx = Math.abs(b.x - a.x) * camera.aspect;
    const dy = Math.abs(b.y - a.y);
    if (this.sideways ? dx > dy * 1.2 : dy > dx * 1.2) this.sideways = !this.sideways;
    v.camAxis
      .set(this.sideways ? 1 : 0, this.sideways ? 0 : 1, 0)
      .applyQuaternion(camera.quaternion);
    // Kumpaan suuntaan vavan alapuoli (kela) näkyy tällä akselilla: perspektiivi
    // ratkaisee, joten verrataan ruutupisteitä eikä suuntavektoreita.
    v.a.copy(v.seat).lerp(v.tip, 0.3);
    v.b.copy(v.a).addScaledVector(v.u, -0.05).project(camera);
    v.a.project(camera);
    const below = this.sideways ? (v.b.x - v.a.x) * camera.aspect : v.b.y - v.a.y;
    return below < 0 ? -1 : 1;
  }

  private animateReel(s: FishingState, cranking: boolean, dt: number): void {
    const out = s.stage === 'flight' || s.stage === 'water';
    const length = out ? s.lineLength : 0;
    const raw = dt > 0 && out ? (length - this.prevLength) / dt : 0;
    this.prevLength = length;
    // Siiman pituus muuttuu kiinteillä askelilla: tasoitetaan ruudun nopeudeksi.
    this.rate += (Math.max(-5, Math.min(40, raw)) - this.rate) * Math.min(1, dt * 10);
    if (!out) this.rate = 0;

    const bailOpen = s.stage === 'charging' || s.stage === 'flight';
    // Kaari käännetään heiton ajaksi auki taaksepäin.
    this.bail.rotation.z = bailOpen ? 1.7 : 0;
    if (cranking && !bailOpen) {
      const rps = (CRANK_RPS * (REEL.gears[s.gear] ?? 0.9)) / REEL.gears[1];
      // Kymmenen kammen kierrosta = 52 roottorin kierrosta: kulmat pysyvät jatkuvina.
      this.crankAngle = (this.crankAngle + rps * Math.PI * 2 * dt) % (Math.PI * 20);
    }
    this.crank.rotation.z = -this.crankAngle;
    this.rotor.rotation.x = this.crankAngle * GEAR_RATIO;
    // Heitossa siima kiertää puolan reunalta; kiinni olevalla kaarella jarru antaa ja puola pyörii.
    const spin = Math.min(MAX_SPIN, Math.max(0, this.rate) / SPOOL.radius) * dt;
    if (bailOpen) this.coilAngle = (this.coilAngle + spin) % (Math.PI * 2);
    else if (this.rate > 0.05)
      this.spool.rotation.x = (this.spool.rotation.x - spin) % (Math.PI * 2);
    // Puolalla on sitä vähemmän siimaa, mitä enemmän sitä on ulkona.
    const fill = 0.75 + 0.25 * (1 - Math.min(1, length / REEL.spool));
    this.spoolLine.scale.set(fill, 1, fill);
  }

  /** Heitossa puolalta purkautuva siima näkyy huojuvana kierteenä puolan edessä. */
  private updateCoil(visible: boolean, now: number): void {
    this.coil.visible = visible;
    if (!visible) return;
    const attr = this.coil.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < COIL_POINTS; i++) {
      const a = (i / (COIL_POINTS - 1)) * Math.PI * 2 + this.coilAngle;
      const wobble = Math.sin(a * 3 + now * 23) * 0.004;
      this.v.b.set(
        SPOOL.x + SPOOL.half + 0.008 + Math.sin(a * 2 + now * 17) * 0.004,
        SPOOL.y + Math.cos(a) * (SPOOL.lip + 0.004 + wobble),
        Math.sin(a) * (SPOOL.lip + 0.004 + wobble),
      );
      this.reel.localToWorld(this.v.b);
      attr.setXYZ(i, this.v.b.x, this.v.b.y, this.v.b.z);
    }
    attr.needsUpdate = true;
  }
}

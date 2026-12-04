import * as THREE from 'three';
import { ICE, SLED, type Appearance } from '@lunki/shared';
import { playerColorMaterial } from './playerColor';
import { REST } from './tubeMesh';

/**
 * Talven kalastaja ja potkukelkka (#140). Hahmo on sama kuin renkaassa
 * (`createTubeMesh`): talvella renkaan osat piilotetaan ja tilalle tulevat
 * kelkka, kaira ja talvivaatteet, joten oma kalastaja, muut pelaajat ja botit
 * vaihtuvat samalla kutsulla. Pelaajan värit siirtyvät: renkaan väri on
 * kelkan, räpylöiden saappaiden ja rukkasten ja paidan pilkkihaalarin ja
 * karvalakin.
 *
 * Hahmon ryhmän origo on kalastajan lantio. Kelkka pysyy jäällä kulkupelin
 * paikassa, ja kalastaja liikkuu sen suhteen: potkiessa hän seisoo jalaksilla
 * kelkan takana, kairatessa kelkan edessä ja pilkkiessä istuu istuimella.
 * `poseSled` palauttaa lantion siirtymän kulkupelin paikasta, ja kelkka
 * siirretään ryhmän sisällä vastaavasti takaisin.
 */

/** Seisovan kalastajan jalkojen pituus (m), sama kuin maalla (`shoreView.ts`). */
const LEG = 0.82;
/** Lantion paikka kelkan suhteen (m eteen kulkupelin paikasta, m jäästä). */
const RIDE = { x: -0.62, y: LEG + 0.03 } as const;
const SIT = { x: -0.04, y: SLED.seat + 0.04 } as const;
const DRILL = { x: ICE.holeAhead - 0.52, y: LEG } as const;
/** Jalakset: takapää ja etupää istuimen keskeltä (m), korkeus ja leveys. */
const RUNNER = { back: -1.35, front: 0.34, height: 0.03, width: 0.045 } as const;
/** Kahva ja selkänoja istuimen takana. */
const HANDLE_X = -0.24;
const STEEL = 0x2f353c;
const FUR = 0x4a3626;
const AUGER = { shaft: 1.15, blade: 0.36, radius: ICE.holeRadius } as const;
const AUGER_COLOR = { shaft: 0x8f989e, blade: 0x3f7fb0, grip: 0xf08a2c } as const;
/** Kairan kierrosnopeus (rad/s) ja uppoama valmiissa avannossa (m). */
const AUGER_SPIN = 9;
const AUGER_SINK = 0.3;

/** Talviasennon osat hahmon ryhmässä. */
interface SledParts {
  sled: THREE.Group;
  auger: THREE.Group;
  crank: THREE.Group;
  standing: THREE.Group[];
  seated: THREE.Object3D[];
  hat: THREE.Object3D[];
  mitten: THREE.Material;
  skin: THREE.Material | null;
}

/** Kalastajan asento jäällä piirtohetkellä. */
export interface SledPose {
  /** 0 = seisoo jalaksilla, 1 = istuu kelkan istuimella pilkillä. */
  sit: number;
  /** 0 = ei kairaa, 1 = seisoo kelkan edessä kaira avannolla. */
  drill: number;
  /** Kairauksen edistyminen 0–1; null, kun kaira on kelkassa. */
  progress: number | null;
  /** Potkuvaihe 0–1 (kulkupelin `kickPhase`). */
  kickPhase: number;
  /** Käsimerkki käynnissä: kädet ovat eleen. */
  emoting: boolean;
  /** Aika (s) kairan pyöritykseen. */
  time: number;
}

/** Lantion siirtymä kulkupelin paikasta: eteen (m) ja ylös jäästä (m). */
export interface SledOffset {
  x: number;
  y: number;
}

const smooth = (k: number) => k * k * (3 - 2 * k);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Lantion paikka asennosta (`sit`, `drill` 0–1). */
export function sledOffset(
  sit: number,
  drill: number,
  out: SledOffset = { x: 0, y: 0 },
): SledOffset {
  const s = smooth(Math.max(0, Math.min(1, sit)));
  const d = smooth(Math.max(0, Math.min(1, drill)));
  out.x = mix(mix(RIDE.x, SIT.x, s), DRILL.x, d);
  out.y = mix(mix(RIDE.y, SIT.y, s), DRILL.y, d);
  return out;
}

/**
 * Silmien paikka kalastajan silmin: seisten pään korkeudella, istuen
 * matalammalla (m jäästä).
 */
export const SLED_EYE = { standing: 1.62, seated: SLED.seat + 0.78 } as const;

/** Silmien korkeus jäästä asennon mukaan. */
export function sledEye(sit: number, drill: number): number {
  const s = smooth(Math.max(0, Math.min(1, sit)));
  const d = smooth(Math.max(0, Math.min(1, drill)));
  return mix(mix(SLED_EYE.standing, SLED_EYE.seated, s), SLED_EYE.standing, d);
}

function box(
  material: THREE.Material,
  size: [number, number, number],
  at: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  m.position.set(...at);
  return m;
}

/** Potkukelkka: teräsjalakset, puinen istuin, selkänoja ja kahva pelaajan värillä. */
function buildSled(color: number): THREE.Group {
  const sled = new THREE.Group();
  sled.name = 'sled';
  const steel = new THREE.MeshLambertMaterial({ color: STEEL });
  const wood = playerColorMaterial(color);
  const tinted = (m: THREE.Mesh) => {
    m.userData.tint = 'tube';
    return m;
  };
  const half = SLED.width / 2;
  const length = RUNNER.front - RUNNER.back;
  for (const z of [-half, half]) {
    sled.add(
      box(
        steel,
        [length, RUNNER.height, RUNNER.width],
        [(RUNNER.front + RUNNER.back) / 2, RUNNER.height / 2, z],
      ),
    );
    // Jalaksen kärki kaartuu ylös.
    const curl = box(steel, [0.26, RUNNER.height, RUNNER.width], [RUNNER.front + 0.1, 0.075, z]);
    curl.rotation.z = 0.55;
    sled.add(curl);
    // Etujalat istuimen alla ja takatolpat kahvaan asti.
    sled.add(box(steel, [0.04, SLED.seat, 0.04], [0.16, SLED.seat / 2, z * 0.9]));
    sled.add(tinted(box(wood, [0.045, SLED.handle, 0.045], [HANDLE_X, SLED.handle / 2, z * 0.9])));
  }
  sled.add(
    tinted(box(wood, [0.44, 0.04, SLED.width + 0.02], [-0.03, SLED.seat, 0])),
    tinted(box(wood, [0.035, 0.13, SLED.width - 0.02], [HANDLE_X, SLED.seat + 0.26, 0])),
    tinted(box(wood, [0.055, 0.055, SLED.width + 0.14], [HANDLE_X, SLED.handle, 0])),
  );
  return sled;
}

/** Jääkaira: varsi, kierreterä ja kampi; origo terän kärjessä. */
function buildAuger(): { auger: THREE.Group; crank: THREE.Group } {
  const auger = new THREE.Group();
  auger.name = 'auger';
  const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, AUGER.shaft, 6),
    mat(AUGER_COLOR.shaft),
  );
  shaft.position.y = AUGER.shaft / 2;
  const blade = new THREE.Mesh(
    new THREE.CylinderGeometry(AUGER.radius, AUGER.radius * 0.85, AUGER.blade, 8),
    mat(AUGER_COLOR.blade),
  );
  blade.position.y = AUGER.blade / 2;
  // Kampi pyörii varren ympäri: poikkivarsi ja kädensijat.
  const crank = new THREE.Group();
  crank.position.y = AUGER.shaft;
  const grip = mat(AUGER_COLOR.grip);
  crank.add(
    box(mat(AUGER_COLOR.shaft), [0.03, 0.03, 0.32], [0, -0.08, 0.14]),
    box(grip, [0.05, 0.14, 0.05], [0, 0, 0]),
    box(grip, [0.05, 0.14, 0.05], [0, -0.08, 0.3]),
  );
  auger.add(shaft, blade, crank);
  return { auger, crank };
}

/** Karvalakki: kupu haalarin värillä, korvaläpät ja otsalippa turkista. */
function buildFurHat(suit: THREE.Material): THREE.Object3D[] {
  const fur = new THREE.MeshLambertMaterial({ color: FUR });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.185, 0.15, 10), suit);
  cap.position.set(0.04, 1.0, 0);
  cap.userData.tint = 'shirt';
  const parts: THREE.Object3D[] = [cap, box(fur, [0.06, 0.09, 0.3], [0.2, 0.98, 0])];
  for (const z of [-0.17, 0.17]) parts.push(box(fur, [0.2, 0.2, 0.05], [0.02, 0.89, z]));
  return parts;
}

/** Seisovan jalat: haalarin lahje ja saapas räpylöiden värillä. */
function buildStandingLegs(suit: THREE.Material, boot: THREE.Material): THREE.Group[] {
  return [-0.2, 0.2].map((z) => {
    const leg = new THREE.Group();
    leg.position.set(0, 0, z);
    const thigh = box(suit, [0.18, LEG - 0.2, 0.18], [0, -(LEG - 0.2) / 2, 0]);
    thigh.userData.tint = 'shirt';
    const shaft = box(boot, [0.19, 0.2, 0.19], [0, -LEG + 0.1, 0]);
    const foot = box(boot, [0.3, 0.09, 0.19], [0.06, -LEG + 0.045, 0]);
    for (const b of [shaft, foot]) b.userData.tint = 'fins';
    leg.add(thigh, shaft, foot);
    return leg;
  });
}

/** Istuvan jalat: reidet istuimelta eteen ja sääret jäälle. */
function buildSeatedLegs(suit: THREE.Material, boot: THREE.Material): THREE.Object3D[] {
  const parts: THREE.Object3D[] = [];
  const drop = SIT.y;
  for (const z of [-0.15, 0.15]) {
    const thigh = box(suit, [0.44, 0.16, 0.18], [0.2, 0.06, z]);
    const shin = box(suit, [0.17, drop - 0.2, 0.17], [0.38, -(drop - 0.2) / 2, z]);
    for (const p of [thigh, shin]) p.userData.tint = 'shirt';
    const shaft = box(boot, [0.19, 0.2, 0.19], [0.38, -drop + 0.1, z]);
    const foot = box(boot, [0.3, 0.09, 0.19], [0.44, -drop + 0.045, z]);
    for (const b of [shaft, foot]) b.userData.tint = 'fins';
    parts.push(thigh, shin, shaft, foot);
  }
  return parts;
}

/** Hahmon talviosat: rakennetaan ensimmäisellä kerralla. */
function sledParts(group: THREE.Group, a: Appearance): SledParts {
  const existing = group.userData.sledParts as SledParts | undefined;
  if (existing) return existing;
  const suit = playerColorMaterial(a.shirt);
  const boot = playerColorMaterial(a.fins);
  const sled = buildSled(a.tube);
  const { auger, crank } = buildAuger();
  const standing = buildStandingLegs(suit, boot);
  const seated = buildSeatedLegs(suit, boot);
  const hat = buildFurHat(suit);
  const mitten = playerColorMaterial(a.fins);
  group.add(sled, auger, ...standing, ...seated, ...hat);
  const parts: SledParts = { sled, auger, crank, standing, seated, hat, mitten, skin: null };
  group.userData.sledParts = parts;
  return parts;
}

const SUMMER_PARTS = new Set(['tube', 'seat', 'fin', 'apron', 'leg']);

/**
 * Vaihtaa hahmon talviasuun ja kelkkaan tai takaisin renkaaseen. Talvella
 * `poseSled` asettaa asennon joka ruudulla.
 */
export function setSledFigure(group: THREE.Group, winter: boolean, a: Appearance): void {
  if (!winter && !group.userData.sledParts) return;
  const p = sledParts(group, a);
  if (group.userData.winter === winter) return;
  group.userData.winter = winter;
  for (const child of group.children) {
    if (SUMMER_PARTS.has(child.name) || child.userData.seated || child.userData.hat)
      child.visible = !winter && !child.userData.seated;
  }
  for (const part of [p.sled, p.auger, ...p.standing, ...p.seated, ...p.hat]) part.visible = winter;
  // Rukkaset: kädet räpylöiden värillä.
  group.traverse((c) => {
    if (c.name !== 'hand' && c.name !== 'thumb' && c.name !== 'finger') return;
    const mesh = c as THREE.Mesh;
    p.skin ??= mesh.material as THREE.Material;
    mesh.material = winter ? p.mitten : p.skin;
    mesh.userData.tint = winter ? 'fins' : undefined;
  });
  if (!winter) {
    const rod = group.getObjectByName('rod');
    if (rod) rod.visible = true;
  }
}

/** Onko hahmo talviasussa. */
export const isSledFigure = (group: THREE.Object3D): boolean => group.userData.winter === true;

/**
 * Kalastajan ylävartalo piiloon (kalastajan silmin): kelkka, kaira, avanto ja
 * omat jalat näkyvät kuten renkaassa sääret ja räpylät, pää, vartalo ja kädet
 * eivät. Tulee voimaan seuraavassa `poseSled`-kutsussa.
 */
export function showSledBody(group: THREE.Group, show: boolean): void {
  group.userData.sledBody = show;
}

const offset: SledOffset = { x: 0, y: 0 };

/**
 * Asettaa talviasennon: kelkka kulkupelin paikalle, jalat seisten tai istuen,
 * kädet kahvalle tai kairalle ja kaira avannolle tai kelkan kylkeen.
 * Palauttaa lantion siirtymän kulkupelin paikasta; kutsuja sijoittaa hahmon
 * ryhmän sen mukaan.
 */
export function poseSled(group: THREE.Group, pose: SledPose): SledOffset {
  const p = group.userData.sledParts as SledParts;
  const o = sledOffset(pose.sit, pose.drill, offset);
  p.sled.position.set(-o.x, -o.y, 0);
  const drilling = pose.drill > 0.5;
  const sitting = !drilling && pose.sit > 0.55;
  const shown = group.userData.sledBody !== false;
  // Ylävartalon osat; renkaan osat ja lierihattu pysyvät talvella piilossa.
  // Jalat näkyvät myös omin silmin: ne asetetaan alempana asennon mukaan.
  for (const child of group.children) {
    if (child === p.sled || child === p.auger) continue;
    if (SUMMER_PARTS.has(child.name) || child.userData.seated || child.userData.hat) continue;
    child.visible = shown;
  }
  // Seisovan jalat lyhenevät istuutuessa, jotteivät ne painu jään läpi.
  const stride = pose.drill > 0.05 ? 0 : Math.sin(pose.kickPhase * Math.PI * 2);
  p.standing.forEach((leg, i) => {
    leg.visible = !sitting;
    leg.scale.y = Math.min(1, o.y / LEG);
    // Potkujalka (oikea) heilahtaa taakse, tukijalka pysyy jalaksella.
    leg.rotation.z = i === 1 ? Math.min(0, stride) * 0.7 * (1 - pose.sit) : 0;
  });
  for (const part of p.seated) part.visible = sitting;
  // Pilkkivapa on kädessä vain istuessa; potkiessa ja kairatessa se on kelkassa.
  const rod = group.getObjectByName('rod');
  if (rod) rod.visible = shown && sitting;
  if (!pose.emoting) {
    const turn = pose.time * AUGER_SPIN;
    const work = pose.progress !== null ? 1 : 0;
    for (const child of group.children) {
      const left = child.name === 'arm-left';
      if (!left && child.name !== 'arm-right') continue;
      const rest = left ? REST.left : REST.right;
      // Potkiessa kädet kahvalla, kairatessa kairan kammella.
      const ride = 0.62;
      const crank = 1.0 + work * 0.14 * Math.sin(turn + (left ? 0 : Math.PI));
      const stand = mix(ride, crank, smooth(pose.drill));
      child.rotation.z = mix(stand, rest, drilling ? 0 : smooth(pose.sit));
      child.rotation.x = drilling ? work * 0.12 * Math.cos(turn) * (left ? 1 : -1) : 0;
    }
  }
  // Kaira: kairatessa avannon kohdalla pystyssä ja pyörien, muuten kelkan kyljessä.
  const auger = p.auger;
  if (pose.progress !== null) {
    auger.position.set(ICE.holeAhead - o.x, 0.12 - o.y - AUGER_SINK * pose.progress, 0);
    auger.rotation.set(0, pose.time * AUGER_SPIN, 0);
  } else {
    auger.position.set(-0.95 - o.x, 0.13 - o.y, -SLED.width / 2 - 0.02);
    auger.rotation.set(0, 0, -Math.PI / 2);
  }
  p.crank.rotation.y = 0;
  return o;
}

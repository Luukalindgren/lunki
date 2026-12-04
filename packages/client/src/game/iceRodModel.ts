import * as THREE from 'three';
import { ROD_COLOR } from './rodModel';

/**
 * Pilkkivavan (#899) mitat metreinä vavan omassa kehyksessä: x vapaa pitkin
 * kärkeen, y ylös, z kalastajan oikealle, origo puolan akselilla vavan
 * keskiviivalla. Perinteinen puolavapa: lyhyt korkkikahva, sen edessä kyljellä
 * pyörivä puola, lyhyt aihio ja pehmeä kärkilanka, jonka päässä on merkkihelmi.
 * Kalastajan silmin ja kalastajan kädessä malli on sama eri kokoisena.
 */
export const ICE_ROD_MODEL = {
  /** Kahvan pää ja kahvan etureuna. */
  butt: -0.2,
  grip: -0.045,
  /** Käden keskikohta kahvalla. */
  hand: -0.115,
  /** Jäykkä osa päättyy holkkiin; siitä alkaa aihio. */
  ferrule: 0.08,
  /** Aihio päättyy tähän, ja loppu on taipuvaa kärkilankaa. */
  blank: 0.24,
  tip: 0.335,
  /** Siimanohjain aihiolla. */
  guide: 0.165,
  /** Puola vavan vasemmalla kyljellä: akselin paikka, säde ja siimakerroksen säde. */
  spoolSide: -0.02,
  spool: 0.037,
  line: 0.032,
  /** Kyljen reikien kehän säde. */
  holes: 0.0215,
} as const;

const M = ICE_ROD_MODEL;
const C = ROD_COLOR;

export interface IceRodParts {
  group: THREE.Group;
  /** Akselinsa (z) ympäri pyörivä puola. */
  spool: THREE.Group;
  /** Puolan siimakerros laippojen välissä: ohenee, kun siimaa on ulkona. */
  line: THREE.Mesh;
}

/**
 * Rakentaa pilkkivavan mallin. `material` tekee pinnan värille (kalastajan
 * silmin tasavärinen, kalastajan kädessä valaistu), ja `lineMaterial` on
 * puolalla olevan siiman pinta: runko on kaikilla vihreä, ja pelaajan siiman
 * väri näkyy laippojen välistä ja kyljen rei'istä. `blank` = jäykkä aihio ja
 * ohjain mukana; ilman sitä malli päättyy holkkiin, ja kutsuja piirtää aihion
 * itse taipuvana.
 */
export function buildIceRod(
  material: (color: number) => THREE.Material,
  lineMaterial: THREE.Material,
  blank: boolean,
): IceRodParts {
  const mats = new Map<number, THREE.Material>();
  const mat = (color: number) => {
    let m = mats.get(color);
    if (!m) mats.set(color, (m = material(color)));
    return m;
  };
  /** Lieriö vapaa pitkin välille `from`–`to`. */
  const along = (from: number, to: number, r0: number, r1: number, color: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, to - from, 8), mat(color));
    m.rotation.z = -Math.PI / 2;
    m.position.x = (from + to) / 2;
    return m;
  };
  /** Kiekko puolan akselilla (z): `at` = keskikohdan paikka akselilla. */
  const disc = (r: number, w: number, surface: THREE.Material, at: number, x = 0, y = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), surface);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, at);
    return m;
  };

  const group = new THREE.Group();
  group.add(
    along(M.butt, M.butt + 0.01, 0.0165, 0.0165, C.rodShade),
    along(M.butt + 0.01, M.grip, 0.0155, 0.0155, C.cork),
    along(M.grip, 0.05, 0.0105, 0.0105, C.seat),
    along(0.05, M.ferrule, 0.0075, 0.006, C.dark),
  );
  if (blank) {
    group.add(along(M.ferrule, M.blank, 0.0042, 0.003, C.rod));
    const guide = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.012, 0.004), mat(C.dark));
    guide.position.set(M.guide, 0.007, 0);
    group.add(guide);
  }
  // Jarruvipu rungon päällä puolan takana.
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.006), mat(C.rod));
  brake.position.set(-0.04, 0.018, -0.006);
  group.add(brake);

  // Puola: kaksi laippaa ja napa, niiden välissä siima. Ulkokyljessä on
  // vaaleampi pinta, reiät siimaan asti, napa ja kaksi nuppia.
  const spool = new THREE.Group();
  spool.position.z = M.spoolSide;
  const line = disc(M.line, 0.014, lineMaterial, 0);
  spool.add(
    disc(M.spool, 0.004, mat(C.iceSpool), 0.009),
    disc(M.spool, 0.004, mat(C.iceSpool), -0.009),
    disc(0.012, 0.02, mat(C.iceSpool), 0),
    line,
    disc(M.spool - 0.003, 0.002, mat(C.iceFace), -0.0115),
    disc(0.013, 0.003, mat(C.iceSpool), -0.012),
    disc(0.005, 0.003, mat(C.dark), -0.013),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    spool.add(
      disc(0.0042, 0.002, lineMaterial, -0.012, Math.cos(a) * M.holes, Math.sin(a) * M.holes),
    );
  }
  for (const side of [-1, 1]) spool.add(disc(0.0045, 0.012, mat(C.dark), -0.016, side * 0.029, 0));
  group.add(spool);
  return { group, spool, line };
}

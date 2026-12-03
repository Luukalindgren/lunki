import * as THREE from 'three';
import { ICE } from '@lunki/shared';
import { clamp01, noise3, sstep } from './shapes';
import { VEIL } from './veil';

/** Kohtaus käydään läpi näin monen ruudun välein (kisa vaihtuu, valikon tausta). */
const SCAN_FRAMES = 30;
/** Lisätyn osan nimi: pyöristys ohittaa sen (`SKIP`), eikä valaisematon pinta heitä varjoa. */
const ADDED = 'modern-ice';

/**
 * Avanto (säteet avannon säteen kerrannaisina, pelin `IceHolesView`): tumma
 * vesi, jään märkä reuna, kairan nostama sohjo ja sen reunan häivytys lumeen.
 */
const HOLE = {
  water: 0x0a2530,
  deep: 0x061a22,
  // Pinta on valaisematon: sävyt on valittu niin, että sohjo on päivänvalossa
  // lunta hieman harmaampi eikä hohda sinisenä.
  /** Avannon reunan paljas jää: vaalea kehä veden ja sohjon välissä. */
  lip: 0xbfd0d9,
  lipEnd: 1.1,
  slush: 0xaab7c0,
  snow: 0xc2cbcf,
  rim: 1.22,
  pile: 1.9,
  /** Pelin sohjorenkaan säde (`HOLE.slush`): häivytys päättyy hieman sen ulkopuolelle. */
  edge: 2.75,
  around: 40,
} as const;

/**
 * Heikko jää (säde 1 = laikun säde): tumma märkä keskus, joka sulautuu
 * lumeen. Laikku on vaaran kokoinen: peitto pysyy vahvana lähelle reunaa.
 */
const WEAK = {
  core: 0x3d5567,
  rim: 0x617a8c,
  coreSize: 0.55,
  solid: 0.86,
  edge: 1.08,
  alpha: 0.9,
  wobble: 0.07,
  around: 36,
} as const;

/** Renkaista koottu kiekko xy-tasoon: `bands` = [säde, väri, peitto] keskeltä reunalle. */
function bandedDisc(
  bands: readonly (readonly [number, number, number])[],
  around: number,
  radiusAt: (angle: number, r: number) => number = (_, r) => r,
): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  bands.forEach(([r, tone, alpha]) => {
    c.set(tone);
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      const k = radiusAt(a, r);
      position.push(Math.cos(a) * k, Math.sin(a) * k, 0);
      color.push(c.r, c.g, c.b, alpha);
    }
  });
  for (let b = 0; b + 1 < bands.length; b++)
    for (let i = 0; i < around; i++) {
      const p = b * around + i;
      const q = b * around + ((i + 1) % around);
      // Kierto vastapäivään ylhäältä (+z): pinta näkyy jään päältä.
      index.push(p, p + around, q, q, p + around, q + around);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  return geometry;
}

/** Avanto: `radius` = avannon säde (m). `water` = false jättää veden pois (kesken oleva kairaus). */
export function holeShape(radius: number, water = true): THREE.BufferGeometry {
  // Sohjon reuna on epätasainen: kaira heittää sitä eri verran eri suuntiin.
  const ragged = (a: number, r: number) =>
    r * (1 + 0.1 * sstep(HOLE.rim, HOLE.edge, r / radius) * noise3(Math.cos(a), Math.sin(a), 3.7));
  const slush: (readonly [number, number, number])[] = [
    [HOLE.rim * radius, HOLE.slush, 1],
    [HOLE.pile * radius, HOLE.snow, 0.85],
    [HOLE.edge * radius, HOLE.snow, 0],
  ];
  if (!water) return bandedDisc([[0, HOLE.slush, 1], ...slush], HOLE.around, ragged);
  return bandedDisc(
    [
      [0, HOLE.deep, 1],
      [0.82 * radius, HOLE.water, 1],
      [radius, HOLE.water, 1],
      [radius, HOLE.lip, 1],
      [HOLE.lipEnd * radius, HOLE.lip, 1],
      ...slush,
    ],
    HOLE.around,
    ragged,
  );
}

/** Heikon jään laikku: säde 1, reuna vaihtelee hieman eikä ole ympyrä. */
export function weakShape(): THREE.BufferGeometry {
  const wobble = (a: number, r: number) =>
    r * (1 + WEAK.wobble * clamp01(r) * noise3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 8.1));
  return bandedDisc(
    [
      [0, WEAK.core, WEAK.alpha],
      [WEAK.coreSize, WEAK.core, WEAK.alpha],
      // Keskuksen reuna on selvä: laikku erottuu paljaan jään pehmeistä läikistä.
      [WEAK.coreSize + 0.05, WEAK.rim, WEAK.alpha],
      [WEAK.solid, WEAK.rim, WEAK.alpha * 0.9],
      [WEAK.edge, WEAK.rim, 0],
    ],
    WEAK.around,
    wobble,
  );
}

const veiled = () => new THREE.MeshBasicMaterial({ vertexColors: true, ...VEIL });

/** Pelin monistettu osa ja sen tilalle piirretty: sama paikkataulukko, joten paikat ovat pelin. */
interface Twin {
  source: THREE.InstancedMesh;
  mesh: THREE.InstancedMesh;
}

/**
 * Jää Modernissa ilmeessä (#140): pelin kulmikkaiden kiekkojen tilalla
 * avanto on pyöreä ja sen sohjo häipyy lumeen, ja heikko jää on märkä laikku,
 * joka sulautuu reunoiltaan. Peli piirtää ne edelleen itse (`ice-holes`,
 * `weak-ice`); tämä piilottaa pelin pinnan ja piirtää omansa samoihin
 * paikkoihin pelin omasta paikkataulukosta, joten paikat, koot ja määrät
 * ovat pelin. Pinnat ovat läpikuultavia (`VEIL`) eivätkä kirjoita alfaan.
 */
export class IceLook {
  private holes: THREE.Object3D | null = null;
  private weak: THREE.Object3D | null = null;
  private readonly twins: Twin[] = [];
  private readonly hidden: THREE.Material[] = [];
  /** Kesken olevien kairausten sohjo pelin renkaan lapsena. */
  private readonly piles = new Map<THREE.Object3D, THREE.Mesh>();
  private readonly material = veiled();
  private holeGeo: THREE.BufferGeometry | null = null;
  private pileGeo: THREE.BufferGeometry | null = null;
  private weakGeo: THREE.BufferGeometry | null = null;
  private frames = 0;

  constructor(private readonly scene: THREE.Scene) {}

  update(): void {
    if (this.frames++ % SCAN_FRAMES === 0) this.find();
    for (const { source, mesh } of this.twins) mesh.count = source.count;
    if (this.holes) this.fitPiles(this.holes);
  }

  private find(): void {
    let holes: THREE.Object3D | null = null;
    let weak: THREE.Object3D | null = null;
    this.scene.traverse((o) => {
      if (o.name === 'ice-holes') holes ??= o;
      else if (o.name === 'weak-ice') weak ??= o;
    });
    if (holes === this.holes && weak === this.weak) return;
    this.release();
    this.holes = holes;
    this.weak = weak;
    if (holes) this.bindHoles(holes);
    if (weak) this.bindWeak(weak as THREE.InstancedMesh);
  }

  private hide(mesh: THREE.Mesh): void {
    const material = mesh.material as THREE.Material;
    material.visible = false;
    this.hidden.push(material);
  }

  private twin(source: THREE.InstancedMesh, geometry: THREE.BufferGeometry): void {
    const mesh = new THREE.InstancedMesh(geometry, this.material, 1);
    // Pelin paikkataulukko sellaisenaan: avannot ja laikut ovat pelin kohdissa.
    mesh.instanceMatrix = source.instanceMatrix;
    mesh.count = source.count;
    mesh.name = ADDED;
    mesh.frustumCulled = false;
    // Ennen muita läpikuultavia (usva, sade, roiskeet): jää on niiden alla.
    mesh.renderOrder = -1;
    source.parent?.add(mesh);
    this.twins.push({ source, mesh });
  }

  private bindHoles(group: THREE.Object3D): void {
    const parts = group.children.filter(
      (c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh,
    );
    const [slush, water] = parts;
    if (!slush || !water) return;
    const radius = (water.geometry as THREE.CircleGeometry).parameters?.radius ?? ICE.holeRadius;
    this.holeGeo = holeShape(radius);
    this.pileGeo = holeShape(radius, false);
    this.hide(slush);
    this.hide(water);
    this.twin(slush, this.holeGeo);
  }

  private bindWeak(rim: THREE.InstancedMesh): void {
    this.weakGeo = weakShape();
    this.hide(rim);
    for (const c of rim.parent?.children ?? [])
      if (c.name === 'weak-ice-core') this.hide(c as THREE.Mesh);
    this.twin(rim, this.weakGeo);
  }

  /** Kesken oleva kairaus: peli kasvattaa rengasta edistymisen mukana, sohjo kasvaa sen lapsena. */
  private fitPiles(group: THREE.Object3D): void {
    if (!this.pileGeo) return;
    for (const c of group.children) {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || c.name === ADDED)
        continue;
      if (this.piles.has(c)) continue;
      const pile = new THREE.Mesh(this.pileGeo, this.material);
      pile.name = ADDED;
      pile.renderOrder = -1;
      c.add(pile);
      this.piles.set(c, pile);
    }
  }

  private release(): void {
    for (const material of this.hidden) material.visible = true;
    this.hidden.length = 0;
    for (const { mesh } of this.twins) mesh.removeFromParent();
    this.twins.length = 0;
    for (const pile of this.piles.values()) pile.removeFromParent();
    this.piles.clear();
    for (const geo of [this.holeGeo, this.pileGeo, this.weakGeo]) geo?.dispose();
    this.holeGeo = this.pileGeo = this.weakGeo = null;
    this.holes = this.weak = null;
  }

  dispose(): void {
    this.release();
    this.material.dispose();
  }
}

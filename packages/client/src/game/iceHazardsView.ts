import * as THREE from 'three';
import { ICE_CRACK, crackSpan, type Crack, type Vec2, type WeakSpot } from '@lunki/shared';

/**
 * Jään vaarat näkyvinä (#140): heikko jää on tumma, märkä laikku lumen
 * keskellä, railo tumma vesijuova vaaleine reunoineen ja jäihin pudonneen
 * aukko sohjoinen reikä. Heikon jään kohdat ovat kaksi piirtokutsua.
 */
const WEAK = {
  /** Laikun reuna ja tummempi keskus (osuus säteestä). */
  rim: 0x6d8496,
  core: 0x3d5567,
  coreSize: 0.62,
  /** Reunan kulmien määrä ja säteen vaihtelu: laikku ei ole ympyrä. */
  sides: 13,
  wobble: 0.12,
  y: 0.008,
} as const;

const CRACK = {
  water: 0x0d2238,
  edge: 0x8fa3b6,
  /** Reunan sohjo railon kummallakin puolella (m). */
  edgeWidth: 0.35,
  /** Railo kapenee umpeen viimeisten sekuntien aikana. */
  closing: 4,
  /** Ylhäältä railon leveys vähintään näin monta kuvapistettä. */
  minPx: 2,
  /** Yhtä aikaa näkyvien railojen enimmäismäärä. */
  max: 6,
  y: 0.014,
} as const;

/** Jäihin pudonneen aukko: säde (m) ja kuinka kauan se pysyy auki (s). */
export const PLUNGE_HOLE = { r: 0.85, slush: 1.25, seconds: 45, max: 8 } as const;

const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

/** Toistettava luku 0–1 järjestysnumerosta. */
const vary = (i: number): number => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** Epäsäännöllinen laikku: monikulmio, jonka kulmien säde vaihtelee. */
function blotch(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, WEAK.sides);
  const pos = g.getAttribute('position');
  // Kärki 0 on keskipiste; viimeinen kehän kärki on sama kuin ensimmäinen.
  for (let i = 1; i <= WEAK.sides + 1; i++) {
    const k = 1 - WEAK.wobble * vary(((i - 1) % WEAK.sides) + 1);
    pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k);
  }
  return g;
}

interface CrackMesh {
  group: THREE.Group;
  water: THREE.Mesh;
  edge: THREE.Mesh;
}

export class IceHazardsView {
  readonly group = new THREE.Group();
  private readonly cracks: CrackMesh[] = [];
  private readonly holes: { mesh: THREE.Group; until: number }[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(spots: readonly WeakSpot[]) {
    this.group.name = 'ice-hazards';
    const shape = blotch();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const layer = (color: number, size: number, y: number, name: string) => {
      const mat = new THREE.MeshBasicMaterial({ color });
      const mesh = new THREE.InstancedMesh(shape, mat, Math.max(1, spots.length));
      mesh.count = spots.length;
      mesh.frustumCulled = false;
      mesh.name = name;
      spots.forEach((spot, i) => {
        q.copy(turn.setFromAxisAngle(up, vary(i + 1) * Math.PI * 2)).multiply(FLAT);
        m.compose(v.set(spot.pos.x, y, -spot.pos.y), q, s.set(spot.r * size, spot.r * size, 1));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      this.disposables.push(mat);
      this.group.add(mesh);
      return mesh;
    };
    layer(WEAK.rim, 1, WEAK.y, 'weak-ice');
    layer(WEAK.core, WEAK.coreSize, WEAK.y + 0.003, 'weak-ice-core').renderOrder = 1;
    this.disposables.push(shape);

    const plane = new THREE.PlaneGeometry(1, 1);
    const waterMat = new THREE.MeshBasicMaterial({ color: CRACK.water });
    const edgeMat = new THREE.MeshBasicMaterial({ color: CRACK.edge });
    this.disposables.push(plane, waterMat, edgeMat);
    for (let i = 0; i < CRACK.max; i++) {
      const group = new THREE.Group();
      const edge = new THREE.Mesh(plane, edgeMat);
      const water = new THREE.Mesh(plane, waterMat);
      edge.quaternion.copy(FLAT);
      water.quaternion.copy(FLAT);
      water.position.y = 0.004;
      water.renderOrder = 1;
      group.name = 'ice-crack';
      group.visible = false;
      group.add(edge, water);
      this.group.add(group);
      this.cracks.push({ group, water, edge });
    }

    const disc = new THREE.CircleGeometry(1, 14);
    this.disposables.push(disc);
    for (let i = 0; i < PLUNGE_HOLE.max; i++) {
      const mesh = new THREE.Group();
      const slush = new THREE.Mesh(disc, edgeMat);
      const water = new THREE.Mesh(disc, waterMat);
      slush.quaternion.copy(FLAT);
      water.quaternion.copy(FLAT);
      slush.scale.setScalar(PLUNGE_HOLE.slush);
      water.scale.setScalar(PLUNGE_HOLE.r);
      water.position.y = 0.004;
      water.renderOrder = 1;
      mesh.name = 'ice-plunge';
      mesh.visible = false;
      mesh.add(slush, water);
      this.group.add(mesh);
      this.holes.push({ mesh, until: -Infinity });
    }
  }

  /** Jää petti kohdassa `at`: aukko jää näkyviin, kunnes se jäätyy umpeen. */
  addPlunge(at: Vec2, now: number): void {
    const hole = this.holes.reduce((a, b) => (b.until < a.until ? b : a));
    hole.until = now + PLUNGE_HOLE.seconds;
    hole.mesh.position.set(at.x, CRACK.y, -at.y);
  }

  /**
   * `cracks` = kisan railot, `now` = kisa-aika, `metersPerPixel` = ylhäältä-
   * näkymän mittakaava tai null järven tasolla.
   */
  update(cracks: readonly Crack[], now: number, metersPerPixel: number | null): void {
    let used = 0;
    for (const c of cracks) {
      const span = crackSpan(c, now);
      if (!span || used >= CRACK.max) continue;
      const length = span.ahead + span.behind;
      if (length <= 0) continue;
      const mesh = this.cracks[used++]!;
      const closing = Math.min(1, (c.until - now) / CRACK.closing);
      const min = metersPerPixel === null ? 0 : CRACK.minPx * metersPerPixel;
      const width = Math.max(ICE_CRACK.width * closing, min);
      const mid = (span.ahead - span.behind) / 2;
      mesh.group.visible = true;
      mesh.group.position.set(
        c.at.x + Math.cos(c.dir) * mid,
        CRACK.y,
        -(c.at.y + Math.sin(c.dir) * mid),
      );
      mesh.group.rotation.y = c.dir;
      mesh.water.scale.set(length, width, 1);
      mesh.edge.scale.set(length + CRACK.edgeWidth, width + CRACK.edgeWidth * 2 * closing, 1);
    }
    for (let i = used; i < this.cracks.length; i++) this.cracks[i]!.group.visible = false;
    for (const hole of this.holes) hole.mesh.visible = now < hole.until;
  }

  /** Näkyvien railojen määrä (testeille). */
  get shownCracks(): number {
    return this.cracks.filter((c) => c.group.visible).length;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

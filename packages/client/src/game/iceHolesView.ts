import * as THREE from 'three';
import { ICE, type Vec2 } from '@lunki/shared';

/**
 * Avannot jäällä (#140): tumma vesi ja sen ympärillä kairan nostama sohjo.
 * Avanto on 20 cm leveä, joten ylhäältä se piirretään vähintään muutaman
 * kuvapisteen kokoisena kuten vieheen merkki; järven tasolla se on oikean
 * kokoinen. Kaikki avannot ovat yksi piirtokutsu.
 */
const HOLE = {
  /** Sohjorenkaan ulkosäde avannon säteen kerrannaisena. */
  slush: 2.6,
  /** Ylhäältä avannon säde vähintään näin monta kuvapistettä. */
  minPx: 2,
  water: 0x0d2238,
  slushColor: 0x9fb0c2,
  y: 0.012,
} as const;

export class IceHolesView {
  readonly group = new THREE.Group();
  private readonly water: THREE.InstancedMesh;
  private readonly slush: THREE.InstancedMesh;
  /** Kesken olevat kairaukset (oma ja muiden): sohjorengas kasvaa edistymisen mukana. */
  private readonly pending: THREE.Mesh[] = [];
  private readonly ring: THREE.BufferGeometry;
  private readonly slushMat: THREE.Material;
  /** Piirretty avantojen versio. */
  private shown = -1;
  private scale = NaN;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.PI / 2,
  );
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    this.group.name = 'ice-holes';
    const disc = new THREE.CircleGeometry(ICE.holeRadius, 10);
    const ring = new THREE.CircleGeometry(ICE.holeRadius * HOLE.slush, 12);
    const slushMat = new THREE.MeshBasicMaterial({ color: HOLE.slushColor });
    this.slush = new THREE.InstancedMesh(ring, slushMat, ICE.maxHoles);
    this.water = new THREE.InstancedMesh(
      disc,
      new THREE.MeshBasicMaterial({ color: HOLE.water }),
      ICE.maxHoles,
    );
    for (const mesh of [this.slush, this.water]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
    }
    this.water.renderOrder = 1;
    this.ring = ring;
    this.slushMat = slushMat;
    this.group.add(this.slush, this.water);
  }

  /**
   * `holes` = kisan avannot ja `version` niiden muutoslaskuri, `drills` =
   * kesken olevat kairaukset, `metersPerPixel` = ylhäältä-näkymän mittakaava
   * tai null järven tasolla.
   */
  update(
    holes: readonly Vec2[],
    version: number,
    drills: readonly { at: Vec2; progress: number }[],
    metersPerPixel: number | null,
  ): void {
    const scale =
      metersPerPixel === null ? 1 : Math.max(1, (HOLE.minPx * metersPerPixel) / ICE.holeRadius);
    if (version !== this.shown || scale !== this.scale) {
      this.shown = version;
      this.scale = scale;
      this.s.set(scale, scale, 1);
      holes.slice(0, ICE.maxHoles).forEach((h, i) => {
        this.m.compose(this.v.set(h.x, HOLE.y, -h.y), this.q, this.s);
        this.slush.setMatrixAt(i, this.m);
        this.m.compose(this.v.set(h.x, HOLE.y + 0.004, -h.y), this.q, this.s);
        this.water.setMatrixAt(i, this.m);
      });
      for (const mesh of [this.slush, this.water]) {
        mesh.count = Math.min(holes.length, ICE.maxHoles);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    let used = 0;
    for (const drill of drills) {
      if (drill.progress <= 0) continue;
      let mesh = this.pending[used];
      if (!mesh) {
        mesh = new THREE.Mesh(this.ring, this.slushMat);
        mesh.rotation.x = -Math.PI / 2;
        this.pending.push(mesh);
        this.group.add(mesh);
      }
      used++;
      mesh.visible = true;
      mesh.position.set(drill.at.x, HOLE.y, -drill.at.y);
      mesh.scale.setScalar(scale * (0.35 + 0.65 * drill.progress));
    }
    for (let i = used; i < this.pending.length; i++) this.pending[i]!.visible = false;
  }

  dispose(): void {
    this.water.geometry.dispose();
    this.slush.geometry.dispose();
  }
}

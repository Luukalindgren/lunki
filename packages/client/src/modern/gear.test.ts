import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Gear } from './gear';
import { Softener } from './soften';

const renderer = {
  capabilities: { getMaxAnisotropy: () => 1 },
} as unknown as THREE.WebGLRenderer;
const camera = new THREE.PerspectiveCamera();
const added = (o: THREE.Object3D) => o.children.filter((c) => c.name === 'modern-gear');
/** Varusteiden läpikäynti on joka 20. ruudulla. */
const settle = (gear: Gear) => {
  for (let i = 0; i < 20; i++) gear.update(camera);
};

describe('kalastajan varusteiden modernit osat (#650)', () => {
  it('valaisee kelan samalla värillä ja palauttaa sen', () => {
    const scene = new THREE.Scene();
    const reel = new THREE.Group();
    reel.name = 'pov-reel';
    const flat = new THREE.MeshBasicMaterial({ color: 0x123a5c });
    const body: THREE.Mesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.02), flat);
    reel.add(body);
    const foam = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.02, 0.02),
      new THREE.MeshBasicMaterial(),
    );
    const rod = new THREE.Group();
    rod.add(reel);
    scene.add(rod, foam);
    const plain = body.geometry;

    const gear = new Gear(scene, renderer);
    const softener = new Softener(scene);
    gear.update(camera);
    softener.update();
    const twin = body.material as THREE.MeshLambertMaterial;
    expect(twin).toBeInstanceOf(THREE.MeshLambertMaterial);
    // Peli vaihtaa väriä (siiman väri): sama väri näkyy valaistussa osassa.
    flat.color.setHex(0x335577);
    expect(twin.color.getHex()).toBe(0x335577);
    // Valaistuksi vaihdettu osa pyöristyy; muu tasavärinen osa jää ennalleen.
    expect(body.geometry).not.toBe(plain);
    expect(foam.material).toBeInstanceOf(THREE.MeshBasicMaterial);

    softener.dispose();
    gear.dispose();
    expect(body.material).toBe(flat);
    expect(body.geometry).toBe(plain);
  });

  it('lisää ponttoonin kylkeen päällisen ja istuimeen selkänojan', () => {
    const scene = new THREE.Scene();
    const lit = new THREE.MeshLambertMaterial();
    const part = (geometry: THREE.BufferGeometry, name = 'tube') => {
      const mesh = new THREE.Mesh(geometry, lit);
      mesh.name = name;
      return mesh;
    };
    const side = part(
      new THREE.CylinderGeometry(0.2, 0.2, 0.5, 6).rotateZ(Math.PI / 2).translate(0.25, 0, 0.5),
    );
    const tip = part(new THREE.SphereGeometry(0.2, 6, 4));
    // Täyttökisan rengas: peli muotoilee sen itse, joten päällistä ei lisätä.
    const flat = part(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 6));
    flat.userData.reshape = () => undefined;
    const seat = part(new THREE.BoxGeometry(0.46, 0.14, 0.8).translate(0, 0.07, 0), 'seat');
    const player = new THREE.Group();
    player.add(side, tip, flat, seat);
    scene.add(player);

    const gear = new Gear(scene, renderer);
    gear.update(camera);
    expect(added(side)).toHaveLength(1);
    expect(added(tip)).toHaveLength(0);
    expect(added(flat)).toHaveLength(0);
    expect(added(seat)).toHaveLength(1);
    // Päällinen on ponttoonin päällä: ylin kohta vähän pinnan yläpuolella kyljen kohdalla.
    const pad = (added(side)[0] as THREE.Mesh).geometry;
    pad.computeBoundingBox();
    expect(pad.boundingBox!.max.y).toBeCloseTo(0.208, 2);
    expect(pad.boundingBox!.min.y).toBeGreaterThan(0.1);
    expect(pad.boundingBox!.getCenter(new THREE.Vector3()).z).toBeCloseTo(0.5, 2);
    // Selkänoja nousee istuimen päältä.
    expect(added(seat)[0]!.position.y).toBeCloseTo(0.14, 5);

    // Lähtenyt pelaaja: osat poistetaan seuraavalla läpikäynnillä.
    scene.remove(player);
    settle(gear);
    expect(added(side)).toHaveLength(0);
    scene.add(player);
    settle(gear);
    expect(added(side)).toHaveLength(1);
    gear.dispose();
    expect(added(side)).toHaveLength(0);
    expect(added(seat)).toHaveLength(0);
  });

  it('lisää vapaa pitävän käden, joka seuraa kelaa ja on paidan värinen', () => {
    const scene = new THREE.Scene();
    const rod = new THREE.Group();
    const reel = new THREE.Group();
    reel.name = 'pov-reel';
    rod.add(reel);
    const tube = new THREE.Group();
    tube.name = 'pov-tube';
    const shirt = new THREE.MeshLambertMaterial({ color: 0x24502c });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), shirt);
    sleeve.name = 'shirt';
    tube.add(sleeve);
    scene.add(rod, tube);
    camera.position.set(0, 0.55, 0);
    camera.updateMatrixWorld();

    const gear = new Gear(scene, renderer);
    reel.position.set(0.3, 0.4, -0.55);
    gear.update(camera);
    const [grip, arm] = added(rod) as THREE.Mesh[];
    expect(grip!.position.toArray()).toEqual([0.3, 0.4, -0.55]);
    // Hiha alkaa kyynärpäästä silmien alta ja yltää ranteeseen kahvalla.
    expect(arm!.position.y).toBeLessThan(0.3);
    expect(arm!.scale.y).toBeGreaterThan(0.2);
    expect(arm!.scale.y).toBeLessThan(0.9);
    expect((arm!.material as THREE.MeshLambertMaterial).color).toBe(shirt.color);

    reel.position.y = 0.6;
    gear.update(camera);
    expect(grip!.position.y).toBe(0.6);

    gear.dispose();
    expect(added(rod)).toHaveLength(0);
  });

  it('talvella kahvaa pitää rukkanen pelin kertomassa värissä (#140)', () => {
    const scene = new THREE.Scene();
    const rod = new THREE.Group();
    const reel = new THREE.Group();
    reel.name = 'pov-reel';
    rod.add(reel);
    scene.add(rod);

    const gear = new Gear(scene, renderer);
    gear.update(camera);
    const [grip, , mitten] = added(rod) as THREE.Mesh[];
    const bare = grip!.geometry;
    // Avovedessä käsi on paljas ja rukkanen piilossa.
    expect(mitten!.visible).toBe(false);

    reel.userData.glove = 0x2a5c8a;
    reel.position.set(0.2, 0.5, -0.4);
    gear.update(camera);
    expect(mitten!.visible).toBe(true);
    expect((mitten!.material as THREE.MeshLambertMaterial).color.getHex()).toBe(0x2a5c8a);
    expect(mitten!.position.toArray()).toEqual([0.2, 0.5, -0.4]);
    // Kahva jää, nyrkki vaihtuu rukkaseen: kahvan muodossa on vähemmän kärkiä.
    expect(grip!.geometry).not.toBe(bare);
    expect(grip!.geometry.getAttribute('position').count).toBeLessThan(
      bare.getAttribute('position').count,
    );

    reel.userData.glove = null;
    gear.update(camera);
    expect(mitten!.visible).toBe(false);
    expect(grip!.geometry).toBe(bare);

    gear.dispose();
    expect(added(rod)).toHaveLength(0);
  });

  it('pilkkivavassa on oma kahva, ja pelin oma käsi jää piiloon (#899)', () => {
    const scene = new THREE.Scene();
    const rod = new THREE.Group();
    const reel = new THREE.Group();
    reel.name = 'pov-reel';
    const hand = new THREE.Group();
    hand.name = 'pov-hand';
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshLambertMaterial({ color: 0x1c232b }),
    );
    hand.add(box);
    reel.add(hand);
    rod.add(reel);
    scene.add(rod);

    const gear = new Gear(scene, renderer);
    reel.userData.glove = 0x1c232b;
    reel.userData.ownGrip = true;
    gear.update(camera);
    const [grip, , mitten] = added(rod) as THREE.Mesh[];
    // Rukkanen pitää pilkkivavan omaa kahvaa: virvelin kahvaa ei piirretä.
    expect(grip!.visible).toBe(false);
    expect(mitten!.visible).toBe(true);
    // Pelin laatikkokäsi piiloutuu pinnastaan, ja pelin oma näkyvyys säilyy.
    expect(box.material.visible).toBe(false);
    expect(hand.visible).toBe(true);

    reel.userData.ownGrip = false;
    gear.update(camera);
    expect(grip!.visible).toBe(true);

    gear.dispose();
    expect(box.material.visible).toBe(true);
  });
});

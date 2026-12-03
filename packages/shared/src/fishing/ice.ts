import { STAMINA, staminaThrust } from '../physics/tube';
import type { Rng } from '../rng';
import { distance, type Vec2 } from '../vec2';
import { rodTip } from './cast';
import { spookAround, type FishPopulation } from './fish';
import { ICE_ROD } from './gear';

/**
 * Jää ja avannot (#140). Talvella järven vesialue on jäätä: kalastaja
 * pysähtyy, kairaa avannon eteensä ja pilkkii siitä. Avannot pysyvät koko
 * kisan ja ovat kaikkien käytössä. Kairaus vie aikaa ja kuntoa, joten jokainen
 * uusi reikä on valinta: etsiäkö kalaa vai jatkaako vanhalla avannolla.
 */
export const ICE = {
  /** Avanto kairataan näin kauas kalastajan eteen (m): pilkkivavan kärjen alle. */
  holeAhead: ICE_ROD.reach,
  /** Avanto on ulottuvilla, kun se on näin lähellä kairauskohtaa (m). */
  holeReach: 0.8,
  /** Uutta avantoa ei kairata näin lähelle vanhaa (m). */
  holeGap: 0.7,
  /** Avannon säde (m): kairan terä on 20 cm. */
  holeRadius: 0.1,
  /** Kairaus levänneenä (s) ja sen viemä kunto (osuus täydestä). */
  drillTime: 4,
  drillStamina: 0.2,
  /** Kairata ja pilkkiä voi vain lähes paikallaan (m/s). */
  maxSpeed: 0.3,
  /**
   * Kairaus säikyttää matalan veden kalat: tätä matalammassa (m) säteen
   * `spookRadius` (m) kalat eivät kiinnostu pilkistä `spookQuiet` sekuntiin.
   */
  spookDepth: 2.5,
  spookRadius: 7,
  spookQuiet: [20, 45] as const,
  /**
   * Avannon alla riuhtova kala säikyttää parven: tartutus hiljentää osan
   * (`hookShare`) säteen `hookRadius` (m) kaloista `hookQuiet` sekunniksi.
   * Hyvä avanto ehtyy, ja parven reunalta kannattaa kairata uusi.
   */
  hookRadius: 8,
  hookQuiet: [40, 90] as const,
  hookShare: 0.85,
  /** Avantoja enintään kisassa: vanhin jäätyy umpeen, kun raja täyttyy. */
  maxHoles: 400,
} as const;

/** Kohta, johon kalastaja kairaa ja josta hän pilkkii: vavan kärjen alla. */
export const drillSpot = (pos: Vec2, heading: number): Vec2 => rodTip(pos, heading, ICE.holeAhead);

/** Avanto, jonka ääressä kalastaja on: lähin avanto kairauskohdan ulottuvilla. */
export function holeInReach(holes: readonly Vec2[], pos: Vec2, heading: number): Vec2 | null {
  const spot = drillSpot(pos, heading);
  let best: Vec2 | null = null;
  let bestD: number = ICE.holeReach;
  for (const h of holes) {
    const d = distance(h, spot);
    if (d <= bestD) {
      best = h;
      bestD = d;
    }
  }
  return best;
}

/** Miksi tähän ei voi kairata: vauhtia on liikaa, kohta on maalla tai avanto on jo vieressä. */
export type DrillBlock = 'moving' | 'land' | 'hole';

/** Voiko kohtaan `spot` kairata; null = voi. */
export function drillBlock(
  holes: readonly Vec2[],
  spot: Vec2,
  isWater: (p: Vec2) => boolean,
  speed: number,
): DrillBlock | null {
  if (speed > ICE.maxSpeed) return 'moving';
  if (!isWater(spot)) return 'land';
  return holes.some((h) => distance(h, spot) < ICE.holeGap) ? 'hole' : null;
}

/** Käynnissä oleva kairaus: kohta ja edistyminen 0–1. */
export interface Drill {
  at: Vec2;
  progress: number;
}

/**
 * Kairauksen askel: edistyy levänneenä `ICE.drillTime` sekunnissa, väsyneenä
 * hitaammin (kuten potkut, `staminaThrust`). Palauttaa kunnon askeleen jälkeen:
 * kairaus kuluttaa sitä, vaikka kelkka seisoo ja kunto muuten palautuisi.
 */
export function stepDrill(d: Drill, stamina: number, dt: number): number {
  d.progress = Math.min(1, d.progress + (dt * staminaThrust(stamina)) / ICE.drillTime);
  const drain = STAMINA.restRegen + ICE.drillStamina / ICE.drillTime;
  return Math.max(0, stamina - drain * dt);
}

/**
 * Valmis avanto listaan. Kun avantoja on enimmäismäärä, vanhin jäätyy umpeen.
 * Palauttaa listaan lisätyn avannon.
 */
export function addHole(holes: Vec2[], at: Vec2): Vec2 {
  // Senttimetrin tarkkuus: sama avanto on sama kaikilla pelaajilla.
  const hole = { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 };
  holes.push(hole);
  if (holes.length > ICE.maxHoles) holes.shift();
  return hole;
}

/**
 * Valmistunut kairaus matalassa vedessä säikyttää lähikalat. Palauttaa
 * säikähtäneiden määrän (0 syvässä vedessä).
 */
export function drillSpook(pop: FishPopulation, at: Vec2, depth: number, rng: Rng): number {
  if (depth >= ICE.spookDepth) return 0;
  return spookAround(pop, at, ICE.spookRadius, ICE.spookQuiet, rng);
}

/** Avannosta tartutettu kala säikyttää lähellä olevat: palauttaa säikähtäneiden määrän. */
export function hookSpook(pop: FishPopulation, at: Vec2, rng: Rng): number {
  return spookAround(pop, at, ICE.hookRadius, ICE.hookQuiet, rng, ICE.hookShare);
}

import { hasIce, type Season } from '../weather/season';
import { CRAFTS, type Craft, type CraftSpec } from './boat';
import type { CraftPhysics } from './tube';

/**
 * Potkukelkka (#140): talven kulkupeli jäällä. Kalastaja seisoo jalaksilla
 * katse menosuuntaan ja potkii vauhtia; potkujen välissä kelkka liukuu.
 * Liike on samaa koodia kuin renkaalla ja veneellä (`stepTube`), vain vakiot
 * ovat kelkan: vauhtia on noin 3 m/s ja kiivain potkuin 4,3 m/s (renkaalla
 * 1,8 ja 2,7 m/s), ja täydestä vauhdista kelkka liukuu pysähdyksiin noin
 * 25 m, ellei jarruta. Jalakset pitävät suunnan, joten käännös kääntää myös
 * vauhdin. Tuuli ei liikuta seisovaa kelkkaa.
 */
export const SLED_PHYSICS: CraftPhysics = {
  kickAccel: 0.9,
  sprintFactor: 1.8,
  /** Peruutus potkimalla on hidasta. */
  forwardFactor: 0.35,
  kickRate: 1,
  sprintKickRate: 1.5,
  /** Työntö tulee potkuissa, välissä kelkka liukuu. */
  kickPulse: 0.9,
  linearDrag: 0.12,
  quadraticDrag: 0.06,
  turnAccel: 4,
  turnDrag: 4.5,
  windPush: 0.0003,
  shoreBounce: 0.1,
  thrustDir: 1,
  lateralDrag: 5,
  stopSpeed: 0.25,
  brake: 2.5,
};

/** Kelkan mitat piirtoa varten (m): jalasten pituus ja leveys, istuimen korkeus. */
export const SLED = { length: 1.9, width: 0.45, seat: 0.45, handle: 0.95 } as const;

/** Kelkan ulottuvuus kalastajasta (m): törmäykset ja aloituspaikkojen väli. */
export const SLED_RADIUS = 0.75;

/** Potkukelkka kulkupelinä: yksi törmäysympyrä kuten renkaalla. */
export const SLED_CRAFT: CraftSpec = {
  radius: SLED_RADIUS,
  circles: [{ at: 0, r: SLED_RADIUS }],
  mass: 1,
  physics: SLED_PHYSICS,
  anchorAt: 0,
};

/**
 * Kisan kulkupeli: jäällä jokaisella on potkukelkka, avovedessä pelaajan
 * valitsema rengas tai vene.
 */
export const craftFor = (craft: Craft, season: Season): CraftSpec =>
  hasIce(season) ? SLED_CRAFT : CRAFTS[craft];

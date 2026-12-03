import { describe, expect, it } from 'vitest';
import { simulateIceAngler } from './iceAngler';

describe('pilkkijä talven Lunkinjärvellä (#140)', () => {
  // 6 × 10 min (dt 1/30) mitattuna: helppo 2,1 kalaa/min ja 4,7 kg / 10 min,
  // normaali 0,7 ja 1,3 kg, realistinen 0,2 ja 0,3 kg. Kesän naiivi heittäjä
  // saa helpolla 1,1 kalaa/min ja 6,3 kg, normaalilla 0,4 ja 1,2 kg: pilkillä
  // tulee enemmän pientä ahventa, mutta painoa kesän verran tai vähemmän.
  // Paikka ratkaisee: normaalilla osa kymmenminuuttisista jää tyhjäksi.
  it('saa helpolla kalaa tasaisesti ja normaalilla selvästi vähemmän', () => {
    const easy = simulateIceAngler('easy', 1000, 10);
    expect(easy.caught).toBeGreaterThanOrEqual(12);
    expect(easy.caught).toBeLessThan(45);
    expect(easy.lineBroken).toBe(0);
    expect(easy.escaped).toBe(0);
    const normal = simulateIceAngler('normal', 1000, 10);
    expect(normal.caught).toBeGreaterThan(2);
    expect(normal.caught).toBeLessThan(easy.caught * 0.8);
    // Talven saalis on pääosin ahventa.
    expect(easy.species.perch ?? 0).toBeGreaterThan(easy.caught * 0.6);
  }, 60_000);

  it('nostelu tuo enemmän kalaa kuin paikallaan roikkuva pilkki', () => {
    let jigged = 0;
    let still = 0;
    for (const seed of [1000, 1002]) {
      jigged += simulateIceAngler('normal', seed, 10).caught;
      still += simulateIceAngler('normal', seed, 10, { beat: Infinity }).caught;
    }
    expect(jigged).toBeGreaterThan(still);
  }, 60_000);
});

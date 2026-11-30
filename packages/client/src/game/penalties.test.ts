import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createCompetition } from '@lunki/shared';
import type { Hud } from '../ui/hud';
import { Penalties } from './penalties';

/** Rangaistuskortin selitys sellaisena kuin HUD sen saa. */
function card() {
  const competition = createCompetition(DEFAULT_SETTINGS);
  const penalties = new Penalties(competition, DEFAULT_SETTINGS, undefined);
  let note: string | undefined;
  const hud = { setPenalties: (_rows: unknown, n?: string) => (note = n) } as unknown as Hud;
  return {
    competition,
    penalties,
    at: (elapsed: number) => {
      competition.elapsed = elapsed;
      penalties.show(hud, false);
      return note;
    },
  };
}

describe('rangaistuskortin selitys (#850)', () => {
  it('kaatumisen ohje kumossa, sitten taas jäähyn oma selitys', () => {
    const { penalties, at } = card();
    penalties.outUntil = 60;
    penalties.setNote('Salama iski!');
    expect(at(2)).toBe('Salama iski!');
    penalties.capsizedUntil = 9;
    penalties.setNote('Kaaduit!', '', { capsize: true });
    expect(at(3)).toBe('Kaaduit!');
    expect(at(8)).toBe('Kaaduit!');
    // Pystyssä jäähy jatkuu, ja sen alla on salaman selitys.
    expect(at(10)).toBe('Salama iski!');
    expect(at(61)).toBeUndefined();
  });

  it('kaatumisen jäähy pitää kaatumisen selityksen', () => {
    const { penalties, at } = card();
    penalties.capsizedUntil = 6;
    penalties.outUntil = 40;
    penalties.setNote('Kaaduit!', 'Kylmä vesi', { capsize: true, timeOut: true });
    expect(at(1)).toBe('Kaaduit!\nKylmä vesi');
    expect(at(20)).toBe('Kaaduit!\nKylmä vesi');
    expect(at(41)).toBeUndefined();
  });

  it('pelkkä kaatuminen: selitys poistuu pystyyn noustessa', () => {
    const { penalties, at } = card();
    penalties.capsizedUntil = 6;
    penalties.setNote('Kaaduit!', '', { capsize: true });
    expect(at(5)).toBe('Kaaduit!');
    expect(at(7)).toBeUndefined();
  });
});

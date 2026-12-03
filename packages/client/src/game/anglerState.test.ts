import { describe, expect, it } from 'vitest';
import { LureStage } from '@lunki/shared';
import { setLangForTest } from '../i18n';
import { anglerState } from './anglerState';

describe('seurattavan tilarivi (#814)', () => {
  it('kertoo tavan, vaiheen ja siiman pituuden', () => {
    setLangForTest('fi');
    const pos = { x: 0, y: 0 };
    const lure = { x: 9.1, y: 0 };
    expect(anglerState({ pos, lure, lureStage: LureStage.hooked, pole: true })).toBe(
      'Onki · kala kiinni · 9,1 m',
    );
    expect(anglerState({ pos, lure, lureStage: LureStage.water })).toBe(
      'Virveli · vedessä · 9,1 m',
    );
    expect(anglerState({ pos, lure, lureStage: LureStage.flight, fly: true })).toBe(
      'Perho · heitto',
    );
    expect(anglerState({ pos, lure: null, lureStage: LureStage.none })).toBe(
      'Virveli · siima sisällä',
    );
    expect(anglerState({ pos, lure, lureStage: LureStage.hooked }, true)).toBe(
      'Virveli · kala pinnassa · 9,1 m',
    );
  });

  it('ongella kohon syvyys ja syötti pohjassa (#828)', () => {
    setLangForTest('fi');
    const p = { pos: { x: 0, y: 0 }, lure: { x: 9.2, y: 0 }, pole: true, floatDepth: 4 };
    expect(anglerState({ ...p, lureStage: LureStage.water })).toBe(
      'Onki · koho 4 m · vedessä · 9,2 m',
    );
    expect(anglerState({ ...p, lureStage: LureStage.water }, false, true)).toBe(
      'Onki · koho 4 m · syötti pohjassa · 9,2 m',
    );
    expect(anglerState({ ...p, floatDepth: 1.25, lureStage: LureStage.none })).toBe(
      'Onki · koho 1,25 m · siima sisällä',
    );
  });

  it('jäällä kairaus ja pilkin vaihe (#140)', () => {
    setLangForTest('fi');
    const pos = { x: 0, y: 0 };
    const lure = { x: 0.9, y: 0 };
    const row = (p: Parameters<typeof anglerState>[0], surfaced = false) =>
      anglerState(p, surfaced, false, true);
    expect(row({ pos, lure: null, lureStage: LureStage.none, drill: 0.6 })).toBe(
      'Pilkki · kairaa 60 %',
    );
    expect(row({ pos, lure: null, lureStage: LureStage.none })).toBe('Pilkki · pilkki kädessä');
    expect(row({ pos, lure, lureStage: LureStage.water })).toBe('Pilkki · pilkkii');
    expect(row({ pos, lure, lureStage: LureStage.hooked })).toBe('Pilkki · kala kiinni');
    expect(row({ pos, lure, lureStage: LureStage.hooked }, true)).toBe('Pilkki · kala avannolla');
  });
});

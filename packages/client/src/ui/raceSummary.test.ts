import { describe, expect, it } from 'vitest';
import { AWARD_IDS, type Award } from '@lunki/shared';
import { fi } from '../i18n/fi';
import { awardDetail, awardTitle, formatDistance } from './raceSummary';

const award = (id: Award['id'], value: number, fish?: Award['fish']): Award => ({
  id,
  winners: [{ id: 'a', name: 'A' }],
  value,
  ...(fish ? { fish } : {}),
});

describe('palkintojen selitteet (#367)', () => {
  it('jokaisella palkinnolla on nimi ja selite', () => {
    for (const id of AWARD_IDS) {
      expect(fi[`award.${id}` as keyof typeof fi], id).toBeTruthy();
      expect(fi[`award.${id}.detail` as keyof typeof fi], id).toBeTruthy();
    }
  });

  it('luku ja yksikkö pysyvät samalla rivillä', () => {
    expect(awardDetail(award('longestCast', 31))).not.toMatch(/\d m/);
  });

  it('luvut ja kalat selitteeseen, yksi kerta omalla lauseellaan', () => {
    expect(awardDetail(award('swimmer', 3))).toBe('kaatui 3\u00a0kertaa');
    expect(awardDetail(award('swimmer', 1))).toBe('kävi uimassa');
    expect(awardDetail(award('longestCast', 42))).toBe('pisin heitto 42\u00a0m');
    expect(awardDetail(award('first', 95, { species: 'perch', weight: 0.25 }))).toBe(
      'ahven 250\u00a0g jo ajassa 1:35',
    );
    // Sama aika kuin saalislistassa ja kellossa, ei pyöristettynä ylös (#973).
    expect(awardDetail(award('first', 20.6, { species: 'pike', weight: 1.83 }))).toBe(
      'hauki 1,83\u00a0kg jo ajassa 0:20',
    );
    expect(awardDetail(award('marathon', 1520))).toBe('kulki 1,5\u00a0km');
    expect(awardDetail(award('dockGuard', 330))).toBe('5:30\u00a0paikallaan');
  });

  it('jäällä pudotaan jäihin ja pilkki lasketaan avantoon (#140)', () => {
    expect(awardTitle(award('swimmer', 2), true)).toBe('Avantouimari');
    expect(awardDetail(award('swimmer', 2), true)).toBe('putosi jäihin 2\u00a0kertaa');
    expect(awardDetail(award('swimmer', 1), true)).toBe('kävi avantouinnilla');
    expect(awardTitle(award('busiest', 20), true)).toBe('Ahkerin pilkkijä');
    expect(awardDetail(award('busiest', 20), true)).toBe('20\u00a0laskua avantoon');
    expect(awardDetail(award('sharpshooter', 25), true)).toContain('laskuista');
    expect(awardTitle(award('dockGuard', 400), true)).toBe('Avannon vartija');
    // Muut palkinnot ja avovesi ovat ennallaan.
    expect(awardTitle(award('marathon', 900), true)).toBe('Maratonpotkija');
    expect(awardTitle(award('swimmer', 2))).toBe('Uimari');
    expect(awardDetail(award('busiest', 20))).toBe('20\u00a0heittoa');
  });

  it('matka metreinä tai kilometreinä', () => {
    expect(formatDistance(812.4)).toBe('812 m');
    expect(formatDistance(2345)).toBe('2,3 km');
  });
});

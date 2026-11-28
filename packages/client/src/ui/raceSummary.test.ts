import { describe, expect, it } from 'vitest';
import { AWARD_IDS, type Award } from '@lunki/shared';
import { fi } from '../i18n/fi';
import { awardDetail, formatDistance } from './raceSummary';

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
    expect(awardDetail(award('marathon', 1520))).toBe('kulki 1,5\u00a0km');
    expect(awardDetail(award('dockGuard', 330))).toBe('5:30\u00a0paikallaan');
  });

  it('matka metreinä tai kilometreinä', () => {
    expect(formatDistance(812.4)).toBe('812 m');
    expect(formatDistance(2345)).toBe('2,3 km');
  });
});

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  NATIVE_SPECIES,
  SPECIES_IDS,
  UNTIMED,
  type CatchRecord,
} from '@lunki/shared';
import {
  CHALLENGE_PARAM,
  challengeOutcome,
  challengeProgress,
  challengeUrl,
  decodeChallenge,
  encodeChallenge,
  type Challenge,
} from './challenge';

const anyStart = () => true;

const challenge: Challenge = {
  seed: 0xdeadbeef,
  settings: {
    ...DEFAULT_SETTINGS,
    durationMinutes: 10,
    difficulty: 'realistic',
    winRule: 'biggest',
    weather: 'chaos',
    timeOfDay: 'evening',
    lightningPenalty: 'out',
    capsizePenalty: 'lose-catch',
    landPenalty: 60,
    species: ['pike', 'perch'],
    start: { x: 123.4, y: -56.7 },
  },
  score: 4.35,
  elapsed: 600,
  name: 'Luuka',
};

describe('haastelinkki (#413)', () => {
  it('asetukset, siemen, tulos ja nimi säilyvät linkissä', () => {
    const back = decodeChallenge(encodeChallenge(challenge), anyStart);
    expect(back).toEqual({
      ...challenge,
      settings: {
        ...challenge.settings,
        species: SPECIES_IDS.filter((id) => id === 'pike' || id === 'perch'),
      },
    });
  });

  it('oletusasetukset ja aikarajaton sessio ilman aloituspaikkaa', () => {
    const c: Challenge = {
      seed: 8,
      settings: { ...DEFAULT_SETTINGS, durationMinutes: UNTIMED, start: null },
      score: 0,
      elapsed: 1934,
      name: 'Pekka. P-L',
    };
    const back = decodeChallenge(encodeChallenge(c), anyStart);
    expect(back?.settings).toEqual({ ...c.settings, species: NATIVE_SPECIES });
    expect(back?.name).toBe('Pekka. P-L');
    expect(back?.elapsed).toBe(1934);
  });

  it('linkki kulkee osoitteessa ja nimi koodataan', () => {
    const url = new URL(
      challengeUrl('https://lunkinjarvi.com/?huone=X#y', { ...challenge, name: 'Åke & Co' }),
    );
    expect(url.hash).toBe('');
    expect([...url.searchParams.keys()]).toEqual([CHALLENGE_PARAM]);
    expect(decodeChallenge(url.searchParams.get(CHALLENGE_PARAM), anyStart)?.name).toBe('Åke & Co');
  });

  it('rikkinäinen linkki hylätään', () => {
    const ok = encodeChallenge(challenge);
    const parts = ok.split('.');
    const broken = (i: number, v: string) => parts.map((p, j) => (j === i ? v : p)).join('.');
    expect(decodeChallenge(null, anyStart)).toBeNull();
    expect(decodeChallenge('abc', anyStart)).toBeNull();
    expect(decodeChallenge(broken(0, '!!'), anyStart)).toBeNull();
    // Tuntematon kesto, vaikeustaso tai sää.
    expect(decodeChallenge(broken(1, 'z' + parts[1]!.slice(1)), anyStart)).toBeNull();
    expect(
      decodeChallenge(broken(1, parts[1]!.slice(0, 1) + 'z' + parts[1]!.slice(2)), anyStart),
    ).toBeNull();
    expect(decodeChallenge(broken(1, parts[1]!.slice(0, 7)), anyStart)).toBeNull();
    // Ei yhtään lajia.
    expect(decodeChallenge(broken(2, '0'), anyStart)).toBeNull();
    expect(decodeChallenge(broken(4, '-5'), anyStart)).toBeNull();
    // Aloituspaikka maalla.
    expect(decodeChallenge(ok, () => false)).toBeNull();
    expect(decodeChallenge(ok.toUpperCase(), anyStart)?.seed).toBe(challenge.seed);
  });

  it('vuodenaika linkissä; kesän linkki on vanhan muotoinen (#427)', () => {
    const autumn = { ...challenge, settings: { ...challenge.settings, season: 'autumn' as const } };
    const link = encodeChallenge(autumn);
    expect(link.split('.')[1]).toHaveLength(9);
    expect(decodeChallenge(link, anyStart)?.settings.season).toBe('autumn');
    const summer = encodeChallenge(challenge);
    expect(summer.split('.')[1]).toHaveLength(8);
    expect(decodeChallenge(summer, anyStart)?.settings.season).toBe('summer');
    // Talven pilkkikisan (#140) voi haastaa; tuntematon kausi ei kelpaa.
    const parts = link.split('.');
    parts[1] = parts[1]!.slice(0, 8) + '3';
    expect(decodeChallenge(parts.join('.'), anyStart)?.settings.season).toBe('winter');
    parts[1] = parts[1]!.slice(0, 8) + '9';
    expect(decodeChallenge(parts.join('.'), anyStart)).toBeNull();
  });

  it('täyttökisan ja yhteislähdön alku kulkee linkissä (#894)', () => {
    const shore = { ...challenge, settings: { ...challenge.settings, inflate: true } };
    const link = encodeChallenge(shore);
    expect(link.split('.')[1]).toHaveLength(10);
    const back = decodeChallenge(link, anyStart)?.settings;
    expect(back?.inflate).toBe(true);
    expect(back?.season).toBe('summer');
    const winter = {
      ...challenge,
      settings: { ...challenge.settings, inflate: true, season: 'winter' as const },
    };
    const ice = decodeChallenge(encodeChallenge(winter), anyStart)?.settings;
    expect(ice?.inflate).toBe(true);
    expect(ice?.season).toBe('winter');
    // Vesilähtö ei lisää merkkiä, joten vanhat linkit pysyvät ennallaan.
    expect(decodeChallenge(encodeChallenge(challenge), anyStart)?.settings.inflate).toBeUndefined();
  });

  it('vertailu grammaan pyöristettynä', () => {
    expect(challengeOutcome(4.8, 4.35)).toBe('won');
    expect(challengeOutcome(1, 4.35)).toBe('lost');
    expect(challengeOutcome(4.3501, 4.35)).toBe('tie');
  });
});

describe('haasteen tilanne kisan aikana (#897)', () => {
  const fish = (weight: number): CatchRecord => ({
    species: 'pike',
    name: 'pike',
    weight,
    time: 10,
  });
  const total: Challenge = {
    ...challenge,
    settings: { ...challenge.settings, winRule: 'total' },
    score: 2.5,
  };

  it('ennen ensimmäistä kalaa puuttuu koko tulos', () => {
    expect(challengeProgress(total, [])).toBe('Haaste: Luuka 2,50 kg · puuttuu 2,50 kg');
  });

  it('yhteispainossa ero lasketaan kaikista kaloista', () => {
    expect(challengeProgress(total, [fish(1.83)])).toBe('Haaste: Luuka 2,50 kg · puuttuu 670 g');
    expect(challengeProgress(total, [fish(1.83), fish(0.99)])).toBe(
      'Haaste: Luuka 2,50 kg · johdat 320 g',
    );
  });

  it('suurimmassa kalassa verrataan suurinta ja rivi sanoo säännön', () => {
    const biggest: Challenge = { ...challenge, score: 2.5 };
    expect(challengeProgress(biggest, [fish(1.83), fish(0.99)])).toBe(
      'Haaste: Luuka suurin kala 2,50 kg · puuttuu 670 g',
    );
  });

  it('grammalleen sama tulos on tasan', () => {
    expect(challengeProgress(total, [fish(2.4996)])).toBe('Haaste: Luuka 2,50 kg · tasan');
  });

  it('aikarajattomassa sessiossa rivillä on haastajan aika', () => {
    const untimed: Challenge = {
      ...total,
      settings: { ...total.settings, durationMinutes: UNTIMED },
      elapsed: 725,
    };
    expect(challengeProgress(untimed, [fish(3)])).toBe(
      'Haaste: Luuka 2,50 kg ajassa 12:05 · johdat 500 g',
    );
  });
});

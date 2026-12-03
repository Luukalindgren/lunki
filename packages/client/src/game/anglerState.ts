import { LureStage, distance, type Vec2 } from '@lunki/shared';
import { decimal, shortDecimal, t } from '../i18n';

/** Seurattavan kalastajan tiedot verkon yli tulevasta tilasta (#814). */
export interface FollowedAngler {
  pos: Vec2;
  lure: Vec2 | null;
  lureStage: number;
  fly?: boolean;
  pole?: boolean;
  /** Ongen kohon syvyys (m) palvelimelta (#822). */
  floatDepth?: number | undefined;
  /** Kairaa avantoa jäällä (#140): edistyminen 0–1. */
  drill?: number | undefined;
}

/**
 * Katsojan tilarivi seurattavasta (#814): kalastustapa, vaihe ja siiman
 * pituus, esim. "Onki · kala kiinni · 9,1 m". `surfaced` = kala pinnassa
 * nostettavana (#813). Siiman pituus on suora matka vieheeseen. Ongella
 * mukana on kohon syvyys, ja kun koho makaa kuvassa kyljellään (`lying`,
 * sama sääntö kuin kuvassa), vaihe on "syötti pohjassa" (#828). Jäällä (`ice`,
 * #140) rivi kertoo kairauksen ja pilkin vaiheen, esim. "Pilkki · kairaa 60 %".
 */
export function anglerState(
  p: FollowedAngler,
  surfaced = false,
  lying = false,
  ice = false,
): string {
  if (ice) {
    const stage =
      p.drill !== undefined
        ? t('spectate.iceDrill', { pct: Math.floor(p.drill * 100) })
        : p.lure === null || p.lureStage === LureStage.none
          ? t('spectate.iceIn')
          : p.lureStage === LureStage.hooked
            ? t(surfaced ? 'spectate.iceSurfaced' : 'spectate.stageHooked')
            : t('spectate.iceWater');
    return `${t('method.ice')} · ${stage}`;
  }
  const method = t(p.fly ? 'method.fly' : p.pole ? 'method.pole' : 'method.spin');
  const out = p.lure !== null && p.lureStage !== LureStage.none;
  const hooked = out && p.lureStage === LureStage.hooked;
  const stage = !out
    ? t('spectate.stageIn')
    : p.lureStage === LureStage.flight
      ? t('spectate.stageCast')
      : hooked
        ? t(surfaced ? 'spectate.stageSurfaced' : 'spectate.stageHooked')
        : p.pole && lying
          ? t('spectate.stageBottom')
          : t('spectate.stageWater');
  const parts = [method];
  if (p.pole && p.floatDepth !== undefined)
    parts.push(t('spectate.floatDepth', { m: shortDecimal(p.floatDepth) }));
  parts.push(stage);
  if (out && p.lureStage !== LureStage.flight)
    parts.push(`${decimal(distance(p.pos, p.lure!), 1)} m`);
  return parts.join(' · ');
}

import {
  BAITS,
  ICE_LURES,
  UNTIMED,
  fishLengthCm,
  hasIce,
  BoatSeat,
  LURES,
  lureVariant,
  type BaitId,
  type CrankDepthId,
  type JigWeightId,
  type Craft,
  type Difficulty,
  type FlyId,
  type FlyLeaderId,
  type FlyLineId,
  type FlyRodId,
  type IceLureId,
  type Method,
  type LateJoin,
  type BotFill,
  type BotLevel,
  type BotSkill,
  type LineId,
  type LureId,
  type Penalty,
  type RodId,
  type Season,
  type Sky,
  type SpeciesId,
  type Tackle,
  type TimeOfDay,
  type WeatherLevel,
  type WeatherWarning,
  type WinRule,
} from '@lunki/shared';
import { formatWeight, hasKey, shortDecimal, t } from './index';

/**
 * Jaetun koodin tunnisteiden (laji, viehe, sää…) nimet pelaajan kielellä.
 * Jaetussa paketissa nimet ovat suomeksi palvelimen lokeja varten; asiakas
 * näyttää aina nämä käännökset.
 */
export const speciesName = (id: SpeciesId) => t(`species.${id}`);
export const lureName = (id: LureId) => t(`lure.${id}`);
export const lureHint = (id: LureId) => t(`lure.${id}.hint`);
export const jigWeightName = (id: JigWeightId) => t(`jigWeight.${id}`);
export const jigWeightHint = (id: JigWeightId) => t(`jigWeight.${id}.hint`);
export const crankDepthName = (id: CrankDepthId) => t(`crankDepth.${id}`);
export const crankDepthHint = (id: CrankDepthId) => t(`crankDepth.${id}.hint`);
/** Vieheen säädön nimi: "20 g" tai "syvä". */
export const lureVariantName = (v: JigWeightId | CrankDepthId) =>
  v.startsWith('g') ? jigWeightName(v as JigWeightId) : crankDepthName(v as CrankDepthId);
/** Vieheen nimi säätöineen (#363): "Jigi 20 g", "Vaappu syvä". */
export function lureLabel(lure: LureId, variant?: JigWeightId | CrankDepthId | null): string {
  if (!variant) return lureName(lure);
  return t('lure.withVariant', { lure: lureName(lure), variant: lureVariantName(variant) });
}
/** Käytössä olevan vieheen nimi säätöineen. */
export const tackleLureName = (tk: Tackle) => lureLabel(tk.lure, lureVariant(tk));
export const rodName = (id: RodId) => t(`rod.${id}`);
export const rodHint = (id: RodId) => t(`rod.${id}.hint`);
/** Siiman paksuus, esim. "0,25 mm". */
export const lineName = (id: LineId) => t(`line.${id}`);
export const methodName = (id: Method) => t(`method.${id}`);
export const flyName = (id: FlyId) => t(`fly.${id}`);
export const flyHint = (id: FlyId) => t(`fly.${id}.hint`);
export const flyRodName = (id: FlyRodId) => t(`flyRod.${id}`);
export const flyRodHint = (id: FlyRodId) => t(`flyRod.${id}.hint`);
export const flyLineName = (id: FlyLineId) => t(`flyLine.${id}`);
export const flyLineHint = (id: FlyLineId) => t(`flyLine.${id}.hint`);
export const flyLeaderName = (id: FlyLeaderId) => t(`flyLeader.${id}`);
/** Säätilan nimi; jäällä (#140) sade on lumisadetta ja myrsky lumimyrsky. */
export const skyName = (sky: Sky, season?: Season) =>
  season && hasIce(season) && (sky === 'rain' || sky === 'storm')
    ? t(`sky.snow.${sky}`)
    : t(`sky.${sky}`);
export const timeOfDayName = (v: TimeOfDay) => t(`timeOfDay.${v}`);
export const seasonName = (v: Season) => t(`season.${v}`);
export const difficultyName = (d: Difficulty) => t(`difficulty.${d}`);
export const winRuleName = (w: WinRule) => t(`winRule.${w}`);
/** Kisan kesto: minuutit tai aikarajaton yksinpeli ("Vapaa"). */
export const durationName = (d: number) =>
  d === UNTIMED ? t('settings.untimed') : t('common.minutes', { n: d });
export const penaltyName = (p: Penalty) => t(`penalty.${p}`);
export const weatherLevelName = (w: WeatherLevel) => t(`weather.${w}`);
export const lateJoinName = (v: LateJoin) => t(`lateJoin.${v}`);
/** Botit (#624): tyhjien paikkojen täyttö ja bottien taito. */
export const botFillName = (v: BotFill) => t(`botFill.${v}`);
export const botLevelName = (v: BotLevel) => t(`botLevel.${v}`);
export const botSkillName = (v: BotSkill) => t(`botLevel.${v}`);
export const craftName = (c: Craft) => t(`craft.${c}`);
/** Paikka veneessä (BoatSeat): soutaja, perä tai keula. */
export const seatName = (seat: number) =>
  t(seat === BoatSeat.stern ? 'boat.stern' : seat === BoatSeat.bow ? 'boat.bow' : 'boat.rower');
export const warningText = (w: WeatherWarning) => t(`warning.${w}`);
export const landPenaltyName = (seconds: number) =>
  seconds === 0 ? t('landPenalty.none') : t('landPenalty.seconds', { s: seconds });

/** Värin nimi paletin sävyn mukaan; tuntematon väri saa jaetun nimen. */
export function colorName(hex: number, fallback: string): string {
  const key = `color.${hex.toString(16).padStart(6, '0')}`;
  return hasKey(key) ? t(key) : fallback;
}

/** Varusteet lyhyesti HUD:iin. */
export const describeTackle = (tk: Tackle) =>
  tk.method === 'pole'
    ? `${poleBaitName(tk.bait)} · ${t('tackle.floatShort', { m: floatDepthText(tk.floatDepth) })} · ${lineName(tk.line)}${tk.leader ? ` · ${t('tackle.leaderShort')}` : ''}`
    : tk.method === 'fly'
      ? `${flyName(tk.fly)} · ${flyLineName(tk.flyLine)} · ${flyLeaderName(tk.flyLeader)}`
      : `${tk.method === 'ice' ? iceLureName(tk.iceLure) : tackleLureName(tk)} · ${lineName(tk.line)}${tk.leader ? ` · ${t('tackle.leaderShort')}` : ''}`;

/** Varusteet kokonaan, vapa mukaan lukien (aula ja tulostaulu). */
export const describeFullTackle = (tk: Tackle) =>
  `${tk.method === 'pole' ? t('poleRod') : tk.method === 'ice' ? t('iceRod') : tk.method === 'fly' ? flyRodName(tk.flyRod) : rodName(tk.rod)} · ${describeTackle(tk)}`;

/** Käytössä oleva viehe tai perho nimeltä. */
export const baitName = (tk: Tackle) =>
  tk.method === 'fly'
    ? flyName(tk.fly)
    : tk.method === 'pole'
      ? poleBaitName(tk.bait)
      : tk.method === 'ice'
        ? iceLureName(tk.iceLure)
        : tackleLureName(tk);

/** Pilkki (#140): "Pystypilkki", "Morri ja toukka". */
export const iceLureName = (id: IceLureId) => t(`iceLure.${id}`);
export const iceLureHint = (id: IceLureId) => t(`iceLure.${id}.hint`);

/** Ongen syötti (#570): "Mato", "Toukka". */
export const poleBaitName = (id: BaitId) => t(`bait.${id}`);
export const poleBaitHint = (id: BaitId) => t(`bait.${id}.hint`);

/** Päiväkirjan tai kisan tekstinä tallennettu syötti: perho, ongen syötti tai pilkki. */
export const stringBaitName = (id: FlyId | BaitId | IceLureId) =>
  Object.hasOwn(BAITS, id)
    ? poleBaitName(id as BaitId)
    : Object.hasOwn(ICE_LURES, id)
      ? iceLureName(id as IceLureId)
      : flyName(id as FlyId);

/** Kohon syvyys tekstinä pelaajan kielellä: "1,25 m". */
export const floatDepthText = (m: number) => t('tackle.floatDepthValue', { m: shortDecimal(m) });

/** Viehe tunnetaan, vaikka nimeä ei näytettäisi (tallennetut ennätykset). */
export const isLure = (v: string): v is LureId => Object.hasOwn(LURES, v);

/** Kalan pituus senteissä painosta (#577), esim. "54 cm". */
export const lengthText = (species: SpeciesId, kg: number) =>
  `${Math.round(fishLengthCm(species, kg))} cm`;

/** Paino ja pituus (#577), esim. "1,32 kg (54 cm)". */
export const weightWithLength = (species: SpeciesId, kg: number) =>
  `${formatWeight(kg)} (${lengthText(species, kg)})`;

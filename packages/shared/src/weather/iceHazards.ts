import type { LakeMap } from '../map/types';
import type { WaterBody } from '../map/waterBody';
import { Rng } from '../rng';
import type { Vec2 } from '../vec2';
import { hasIce } from './season';
import type { Sky, WeatherLevel, WeatherPlan } from './weather';

/**
 * Jään vaarat (#140): heikko jää on talven kaatuminen, ja kovimmilla
 * säätasoilla jäähän repeää railoja. Kumpikin pudottaa pilkkijän veteen
 * samalla rangaistuksella kuin kaatuminen (`capsizePenalty`), ja ylös
 * päästään samassa ajassa (`BIG_WAVE.recover`).
 */
export const WEAK_ICE = {
  /** Heikon jään kohtia järvellä säätason mukaan; tyynellä tasolla ei ole. */
  count: { calm: 0, realistic: 70, some: 110, lots: 160, chaos: 220 } as Record<
    WeatherLevel,
    number
  >,
  /** Kohdan säde (m). */
  radius: [2.5, 5] as readonly [number, number],
  /** Vähintään näin kaukana rannasta (m): aloituspaikat ovat rannan tuntumassa. */
  shore: 8,
  /**
   * Heikkoa jäätä on eniten rannan lähellä (kaislikot, laiturit, purot):
   * tätä kauempana rannasta (m) kohta hyväksytään vain osuudella `open`.
   */
  near: 45,
  open: 0.4,
  /** Kohtien keskipisteiden väli vähintään (m). */
  gap: 25,
  /** Jää ritisee, kun reunaan on enää näin vähän (m). */
  creak: 5,
} as const;

/** Heikon jään kohta: lähde tai virtapaikka, jonka päällä jää ei kanna. */
export interface WeakSpot {
  pos: Vec2;
  r: number;
}

/**
 * Heikon jään kohdat koko kisaksi siemenestä. Palvelin ja asiakkaat laskevat
 * saman listan, joten kohdat eivät kulje verkossa.
 */
export function planWeakIce(
  plan: WeatherPlan,
  seed: number,
  water: WaterBody,
  bounds: LakeMap['bounds'],
): WeakSpot[] {
  const count = plan.season && hasIce(plan.season) ? WEAK_ICE.count[plan.level] : 0;
  if (count <= 0) return [];
  const rng = new Rng(seed ^ 0x7f4a7c15);
  const spots: WeakSpot[] = [];
  for (let k = 0; k < count * 40 && spots.length < count; k++) {
    const pos = { x: rng.range(bounds.minX, bounds.maxX), y: rng.range(bounds.minY, bounds.maxY) };
    const r = rng.range(WEAK_ICE.radius[0], WEAK_ICE.radius[1]);
    const keep = rng.next();
    if (!water.isWater(pos)) continue;
    const shore = water.closestShorePoint(pos, WEAK_ICE.near)?.distance ?? Infinity;
    if (shore < WEAK_ICE.shore + r) continue;
    if (shore >= WEAK_ICE.near && keep >= WEAK_ICE.open) continue;
    if (spots.some((s) => Math.hypot(s.pos.x - pos.x, s.pos.y - pos.y) < WEAK_ICE.gap)) continue;
    spots.push({
      pos: { x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 },
      r: Math.round(r * 10) / 10,
    });
  }
  return spots;
}

/** Heikon jään kohta, jonka päällä piste on, tai null. */
export function weakIceAt(spots: readonly WeakSpot[], p: Vec2): WeakSpot | null {
  for (const s of spots) if (Math.hypot(s.pos.x - p.x, s.pos.y - p.y) < s.r) return s;
  return null;
}

/** Lähin heikon jään kohta ja matka sen reunaan (m, negatiivinen = päällä). */
export function nearestWeakIce(
  spots: readonly WeakSpot[],
  p: Vec2,
): { spot: WeakSpot; edge: number } | null {
  let best: { spot: WeakSpot; edge: number } | null = null;
  for (const spot of spots) {
    const edge = Math.hypot(spot.pos.x - p.x, spot.pos.y - p.y) - spot.r;
    if (!best || edge < best.edge) best = { spot, edge };
  }
  return best;
}

export const ICE_CRACK = {
  /** Railojen keskimääräinen väli (s) säätason mukaan; muilla tasoilla ei railoja. */
  interval: { lots: 150, chaos: 50 } as Partial<Record<WeatherLevel, number>>,
  /** Lumimyrskyssä ja tuulella jää liikkuu: väli kerrotaan tällä. */
  skyFactor: { windy: 0.8, storm: 0.5 } as Partial<Record<Sky, number>>,
  /** Jää paukahtaa näin paljon ennen kuin railo aukeaa (s). */
  warning: 4,
  /** Railo repeää alkukohdastaan kumpaankin suuntaan tätä vauhtia (m/s). */
  speed: 12,
  /** Railon pituus alkukohdasta kumpaankin suuntaan (m) ja leveys (m). */
  reach: [60, 160] as readonly [number, number],
  width: 1.6,
  /** Railo on auki näin kauan (s) ja jäätyy sitten umpeen. */
  open: [45, 75] as readonly [number, number],
  /**
   * Railo kulkee jonkun pilkkijän läheltä: enintään näin kaukaa sivusta (m), ja
   * alkukohta on näin kaukana (m), jotta repeämän ehtii nähdä tulevan.
   */
  pass: 7,
  lead: [18, 40] as readonly [number, number],
} as const;

/** Railon ajankohta kisassa: paikka ratkeaa vasta, kun jää paukahtaa. */
export interface CrackEvent {
  /** Kisa-aika (s), jolloin railo alkaa revetä. */
  t: number;
  /** Railon oma siemen: paikka, suunta ja pituus arvotaan tästä. */
  seed: number;
}

/** Railot koko kisan ajaksi sään suunnitelmasta. Avovedessä niitä ei ole. */
export function planCracks(plan: WeatherPlan, seed: number, durationS: number): CrackEvent[] {
  const mean = plan.season && hasIce(plan.season) ? ICE_CRACK.interval[plan.level] : undefined;
  if (!mean) return [];
  const rng = new Rng(seed ^ 0x165667b1);
  const cracks: CrackEvent[] = [];
  plan.segments.forEach((seg, i) => {
    const end = Math.min(durationS, plan.segments[i + 1]?.start ?? durationS);
    const k = ICE_CRACK.skyFactor[seg.sky] ?? 1;
    // Ensimmäinen vasta varoitusajan jälkeen, jotta paukahdus ehtii kuulua.
    let t = seg.start + ICE_CRACK.warning;
    for (;;) {
      t += Math.max(ICE_CRACK.warning * 3, -Math.log(1 - rng.next()) * mean * k);
      if (t >= end) break;
      cracks.push({ t: Math.round(t * 100) / 100, seed: (rng.next() * 2 ** 32) >>> 0 });
    }
  });
  return cracks;
}

/** Jäähän revennyt railo: jana alkukohdan kummallekin puolelle. */
export interface Crack {
  /** Repeäminen alkaa (kisa-aika, s) ja railo jäätyy umpeen. */
  t: number;
  until: number;
  /** Alkukohta ja suunta (rad). */
  at: Vec2;
  dir: number;
  /** Pituus alkukohdasta suuntaan `dir` ja sitä vastaan (m); ranta katkaisee railon. */
  ahead: number;
  behind: number;
}

/** Kelpaako verkon yli tullut viesti railoksi. */
export function isCrack(v: unknown): v is Crack {
  if (!v || typeof v !== 'object') return false;
  const c = v as Partial<Crack>;
  const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  return (
    num(c.t) &&
    num(c.until) &&
    num(c.dir) &&
    num(c.ahead) &&
    num(c.behind) &&
    !!c.at &&
    num(c.at.x) &&
    num(c.at.y)
  );
}

/**
 * Railon paikka paukahduksen hetkellä: se kulkee jonkun jäällä olevan
 * pilkkijän (`targets`) läheltä ja alkaa hänestä sivummalta. Ilman
 * pilkkijöitä railo repeää jonnekin järvelle.
 */
export function openCrack(
  ev: CrackEvent,
  targets: readonly Vec2[],
  water: WaterBody,
  bounds: LakeMap['bounds'],
): Crack {
  const rng = new Rng(ev.seed);
  const dir = rng.range(-Math.PI, Math.PI);
  const pick = rng.next();
  const pass = rng.range(-ICE_CRACK.pass, ICE_CRACK.pass);
  const lead = rng.range(ICE_CRACK.lead[0], ICE_CRACK.lead[1]);
  const reach = rng.range(ICE_CRACK.reach[0], ICE_CRACK.reach[1]);
  const open = rng.range(ICE_CRACK.open[0], ICE_CRACK.open[1]);
  const ux = Math.cos(dir);
  const uy = Math.sin(dir);
  let at: Vec2 = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  const target = targets[Math.min(targets.length - 1, Math.floor(pick * targets.length))];
  if (target) {
    // Sivuun kohteesta ja taaksepäin railon suunnassa: repeämä tulee kohti.
    at = { x: target.x - uy * pass - ux * lead, y: target.y + ux * pass - uy * lead };
    // Rannalle osunut alkukohta siirretään kohteen viereen.
    if (!water.isWater(at)) at = { x: target.x - uy * pass, y: target.y + ux * pass };
    if (!water.isWater(at)) at = { ...target };
  } else {
    for (let k = 0; k < 40; k++) {
      const p = { x: rng.range(bounds.minX, bounds.maxX), y: rng.range(bounds.minY, bounds.maxY) };
      if (!water.isWater(p)) continue;
      at = p;
      break;
    }
  }
  const run = (sign: 1 | -1): number => {
    let d = 0;
    while (d < reach) {
      const n = d + 2;
      if (!water.isWater({ x: at.x + ux * n * sign, y: at.y + uy * n * sign })) break;
      d = n;
    }
    return Math.min(d, reach);
  };
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    t: ev.t,
    until: round(ev.t + open),
    at: { x: round(at.x), y: round(at.y) },
    dir: Math.round(dir * 1000) / 1000,
    ahead: run(1),
    behind: run(-1),
  };
}

/**
 * Railon auki oleva osa hetkellä `now`: matka alkukohdasta suuntaan `dir`
 * (`ahead`) ja sitä vastaan (`behind`), tai null, kun railo ei ole auki.
 */
export function crackSpan(c: Crack, now: number): { ahead: number; behind: number } | null {
  if (now < c.t || now >= c.until) return null;
  const grown = (now - c.t) * ICE_CRACK.speed;
  return { ahead: Math.min(c.ahead, grown), behind: Math.min(c.behind, grown) };
}

/** Piste railon suunnassa (`along`, alkukohdasta) ja sivussa (`side`). */
export function crackOffset(c: Crack, p: Vec2): { along: number; side: number } {
  const dx = p.x - c.at.x;
  const dy = p.y - c.at.y;
  const ux = Math.cos(c.dir);
  const uy = Math.sin(c.dir);
  return { along: dx * ux + dy * uy, side: -dx * uy + dy * ux };
}

/** Onko piste auki olevan railon kohdalla hetkellä `now`. */
export function inCrack(c: Crack, now: number, p: Vec2): boolean {
  const span = crackSpan(c, now);
  if (!span) return false;
  const o = crackOffset(c, p);
  return Math.abs(o.side) < ICE_CRACK.width / 2 && o.along <= span.ahead && o.along >= -span.behind;
}

/**
 * Pudonnut kömpii ylös näin kauas aukon reunasta (m), jottei kelkan keula jää
 * aukon päälle; aukon keskikohta on näin syvällä reunasta.
 */
export const ICE_BREAK = { out: 1.6, hole: 0.75 } as const;

/**
 * Pettääkö jää pilkkijän alta, kun hän siirtyi pisteestä `from` pisteeseen
 * `p`: hän tuli heikon jään päälle tai on auki olevan railon kohdalla.
 * Heikko jää pettää vain sille tultaessa, joten sen päältä alkanut kisa ei
 * pudota heti. Palauttaa aukon keskikohdan ja paikan kantavalla jäällä, jonne
 * hän kömpii ylös, tai null.
 */
export function iceBreak(
  spots: readonly WeakSpot[],
  cracks: readonly Crack[],
  now: number,
  from: Vec2,
  p: Vec2,
): { cause: 'weak' | 'crack'; hole: Vec2; out: Vec2 } | null {
  const on = weakIceAt(spots, p);
  const spot = on && Math.hypot(from.x - on.pos.x, from.y - on.pos.y) >= on.r ? on : null;
  if (spot) {
    const dx = p.x - spot.pos.x;
    const dy = p.y - spot.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = d > 1e-6 ? dx / d : 1;
    const ny = d > 1e-6 ? dy / d : 0;
    const edge = (m: number) => ({
      x: spot.pos.x + nx * (spot.r + m),
      y: spot.pos.y + ny * (spot.r + m),
    });
    return { cause: 'weak', hole: edge(-ICE_BREAK.hole), out: edge(ICE_BREAK.out) };
  }
  for (const c of cracks) {
    if (!inCrack(c, now, p)) continue;
    const o = crackOffset(c, p);
    const side = o.side >= 0 ? 1 : -1;
    const ux = Math.cos(c.dir);
    const uy = Math.sin(c.dir);
    const on = { x: c.at.x + ux * o.along, y: c.at.y + uy * o.along };
    const m = ICE_CRACK.width / 2 + ICE_BREAK.out;
    return { cause: 'crack', hole: on, out: { x: on.x - uy * m * side, y: on.y + ux * m * side } };
  }
  return null;
}

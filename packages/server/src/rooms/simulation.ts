import {
  BoatSeat,
  CRAFTS,
  NET_DT,
  SLED_CRAFT,
  collideCraftWithShore,
  collideTubes,
  finishLaunch,
  isAshore,
  stepBail,
  passengerInput,
  rowerInput,
  seatPos,
  stepDriller,
  stepPlayerTube,
  wrapAngle,
  type CraftSpec,
  type DepthAt,
  type Driller,
  type InputQueue,
  type TubeState,
  type Vec2,
  type WaterBody,
} from '@lunki/shared';

/** Palvelimen tila yhdelle pelaajalle. */
export interface Sim {
  tube: TubeState;
  inputs: InputQueue;
  /** Viehe on käynyt vedessä edellisen saaliin jälkeen. */
  splashed: boolean;
  /** Edellisen saaliin kisa-aika (s). */
  lastCatchAt: number;
  /** Vieheen paikka, kun kala viimeksi tarttui (saaliin tarkistukseen). */
  hookAt?: Vec2 | null;
  /** Vene (#263): vene 1… ja paikka (BoatSeat); puuttuu = kelluntarengas. */
  boat?: number;
  seat?: number;
  /** Viehe ilmassa tai soutaja kelaa: kädet vavassa, soutaa ei voi (#263). */
  rodInHand?: boolean;
  /** Soutaja kääntyneenä tuhdolla kalastaessaan (rad veneen suunnasta). */
  look?: number;
  /** Saa nousta maihin (#457): renkaalla, viehe sisällä, asiakas osaa rantautumisen. */
  canLand?: boolean;
  /** Jäällä (#140): kulkupeli on potkukelkka ja iso nappi kairaa (`stepDriller`). */
  driller?: Driller;
  /** Kairan nappi oli pohjassa edellisellä syötteellä: uusi painallus on nouseva reuna. */
  mainHeld?: boolean;
  /** Pilkki on kädessä eikä jäähy estä kairaamista. */
  canDrill?: boolean;
}

/** Jään säännöt palvelimen askeleelle (#140). */
export interface IceRules {
  /** Kisan avannot; valmistunut avanto lisätään listaan. */
  holes: Vec2[];
  /** Tällä askeleella valmistuneet avannot kairaajineen (sims-indeksi). */
  drilled: { hole: Vec2; by: number }[];
}

export const FROZEN = { kick: 0, turn: 0, sprint: false, anchor: false };

/** Kulkeeko pelaaja omalla aluksellaan (rengas tai veneen soutaja) vai kyydissä. */
export const isPassenger = (sim: Sim) => !!sim.boat && (sim.seat ?? 0) !== BoatSeat.rower;

/** Veneen soutaja eli veneen tila; null, jos veneessä ei ole soutajaa. */
export function rowerOf(sims: Iterable<Sim>, boat: number): Sim | null {
  for (const s of sims) if (s.boat === boat && !isPassenger(s)) return s;
  return null;
}

/**
 * Aluksen laji: jäällä potkukelkka, avovedessä veneen soutaja liikuttaa
 * venettä ja muut ovat renkaalla (tai kyydissä).
 */
export const craftOf = (sim: Sim): CraftSpec =>
  sim.driller ? SLED_CRAFT : sim.boat && !isPassenger(sim) ? CRAFTS.boat : CRAFTS.tube;

/**
 * Yksi palvelimen askel: jokainen alus etenee yhdellä syötteellään
 * (tyhjällä jonolla odottaa; `frozen` = lähtölaskenta), sitten ratkaistaan
 * alusten väliset törmäykset. Veneessä (#263) soutaja liikuttaa venettä,
 * ja kyydissä olevat vain kääntyvät paikoillaan ja seuraavat venettä.
 * Renkaat ja veneet voivat olla samassa kisassa. Jäällä (`ice`, #140) iso
 * nappi kairaa avannon samalla tilakoneella kuin kalastajan selaimessa.
 * Palauttaa muuttuneiden indeksit.
 */
export function stepSims(
  sims: Sim[],
  water: WaterBody,
  frozen = false,
  /** Tuuli; funktiona, kun se riippuu renkaasta (trombi). */
  wind?: Vec2 | ((sim: Sim, index: number) => Vec2),
  /** Pohjan syvyys ankkurille (#355). */
  depthAt?: DepthAt,
  ice?: IceRules,
): Set<number> {
  const moved = new Set<number>();
  // Veneiden suunta ennen askelta: kyytiläiset kääntyvät veneen mukana.
  const turnedFrom = new Map<number, number>();
  for (const s of sims) if (s.boat && !isPassenger(s)) turnedFrom.set(s.boat, s.tube.heading);
  sims.forEach((sim, i) => {
    const input = sim.inputs.next();
    if (!input) return;
    const passenger = isPassenger(sim);
    const spec = craftOf(sim);
    // Täyttökisa (#458): kyytiläinen äyskäröi soutajan venettä rannalla.
    if (passenger && sim.tube.bailer) {
      const rower = rowerOf(sims, sim.boat!);
      if (rower?.tube.launch) {
        const r = stepBail(
          rower.tube.launch,
          sim.tube.bailer,
          frozen ? FROZEN : input,
          sim.tube.stamina,
          NET_DT,
        );
        rower.tube = { ...rower.tube, launch: r.launch };
        sim.tube = { ...sim.tube, bailer: r.bailer, stamina: r.stamina };
        moved.add(sims.indexOf(rower));
      }
    }
    // Lähtölaskennan aikana syötteet kuitataan, mutta rengas ei liiku.
    sim.tube = frozen
      ? stepPlayerTube(sim.tube, FROZEN, water, NET_DT, undefined, spec)
      : stepPlayerTube(
          sim.tube,
          passenger ? passengerInput(input) : rowerInput(input, !!sim.boat && !!sim.rodInHand),
          water,
          NET_DT,
          typeof wind === 'function' ? wind(sim, i) : wind,
          spec,
          depthAt,
          !!sim.canLand && !passenger,
        );
    if (ice && sim.driller) {
      // Lähtölaskennassa nappi ei kairaa. Painallus on pidon nouseva reuna kuten
      // selaimessa: laskennan yli pohjassa pidetty nappi kairaa kisan alkaessa,
      // vaikka palvelimen laskenta päättyisi askeleen selainta myöhemmin.
      const held = !frozen && !!input.main;
      // Käynnissä oleva kairaus jatkuu, vaikka kalastaja ehti jo laskea pilkin:
      // viive tai hidas laite pitää selaimen askelia palvelinta edellä, ja oma
      // avanto on siellä jo valmis. `canDrill` estää vain uuden aloituksen.
      const ready = !frozen && (!!sim.canDrill || sim.driller.working);
      const out = stepDriller(
        sim.driller,
        sim.tube,
        sim.tube.heading,
        ice.holes,
        (p) => water.isWater(p),
        { held, pressed: held && !sim.mainHeld, ready },
        NET_DT,
      );
      sim.mainHeld = held;
      sim.tube = out.tube;
      if (out.hole) ice.drilled.push({ hole: out.hole, by: i });
    }
    moved.add(i);
  });
  // Kyytiläisen tekemä viimeinen sarja laskee veneen vesille (#458).
  sims.forEach((sim, i) => {
    if (!sim.tube.launch) return;
    const launched = finishLaunch(sim.tube, water);
    if (launched !== sim.tube) {
      sim.tube = launched;
      moved.add(i);
    }
  });
  // Törmäävät vain alukset: kyydissä olevat ovat veneen sisällä ja maalla olevat maissa (#457).
  const crafts = sims.flatMap((s, i) => (isPassenger(s) || isAshore(s.tube) ? [] : [i]));
  const specs = crafts.map((i) => craftOf(sims[i]!));
  const before = crafts.map((i) => sims[i]!.tube);
  const after = [...before];
  for (const k of collideTubes(after, specs)) {
    const i = crafts[k]!;
    sims[i]!.tube = collideCraftWithShore(before[k]!, after[k]!, water, specs[k]);
    moved.add(i);
  }
  sims.forEach((sim, i) => {
    if (!isPassenger(sim)) return;
    const boat = rowerOf(sims, sim.boat!);
    if (!boat) return;
    // Vene on vesillä: kyytiläisen äyskäröinti päättyy.
    if (sim.tube.bailer && !boat.tube.launch) {
      const { bailer: _done, ...seated } = sim.tube;
      sim.tube = seated;
    }
    const turn = boat.tube.heading - (turnedFrom.get(sim.boat!) ?? boat.tube.heading);
    sim.tube = followBoat(sim.tube, boat.tube, sim.seat!, turn);
    moved.add(i);
  });
  return moved;
}

/**
 * Kyydissä oleva paikallaan veneessä: paikka ja nopeus veneestä, katse oma.
 * `turn` = veneen kääntymä askeleen aikana (rad): kyytiläinen kääntyy mukana.
 */
export const followBoat = (t: TubeState, boat: TubeState, seat: number, turn = 0): TubeState => ({
  ...t,
  pos: seatPos(boat, seat),
  vel: { ...boat.vel },
  heading: wrapAngle(t.heading + turn),
});

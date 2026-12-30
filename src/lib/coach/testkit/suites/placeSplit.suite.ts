/**
 * Suite « places par cause » (2026-12-30) : départ, stands, piste, abandons, classement.
 * La somme doit toujours redonner les places depuis la grille.
 */
import { section, ok, eq } from "../assert";
import type { LapRow, ResultRow, SessionDetail } from "@/lib/api";
import { computeDebrief, debriefContextText } from "@/lib/debrief/compute";

interface Car {
  name: string;
  grid: number;
  pos: number;
  /** Chronos (s) ; null = tour sans chrono. */
  times: (number | null)[];
  pits?: number[];
  status?: string;
}

/** Course fictive : la 1re voiture est celle du joueur, départs décalés de 0,1 s par place. */
function race(cars: Car[]): SessionDetail {
  const laps: LapRow[] = [];
  for (const c of cars) {
    let et = c.grid * 0.1;
    c.times.forEach((t, i) => {
      laps.push({ driver_name: c.name, lap_num: i + 1, lap_time: t, et, is_pit: !!c.pits?.includes(i + 1), is_valid: true } as LapRow);
      et += t ?? 100;
    });
  }
  const results = cars.map(
    (c, i) =>
      ({ id: i, driver_name: c.name, is_player: i === 0, car_class: "GT3", position: c.pos, class_position: c.pos, class_grid_pos: c.grid, laps_count: c.times.length, pitstops: c.pits?.length ?? 0, finish_status: c.status ?? "Finished Normally" }) as ResultRow,
  );
  return { session: { id: 1, session_type: "Race" }, siblings: [], results, laps, stream: [] } as unknown as SessionDetail;
}

function split(cars: Car[]) {
  const d = computeDebrief(race(cars))!;
  const s = d.placeSplit;
  if (s) eq(Object.values(s).reduce((a, b) => a + b, 0), d.placesGained!, "la somme redonne les places depuis la grille");
  return s;
}
const flat = (n: number, t = 100) => Array.from({ length: n }, () => t);

export function run(): void {
  section("Places par cause");
  eq(split([{ name: "Me", grid: 2, pos: 1, times: [100, 100, 100] }, { name: "A", grid: 1, pos: 2, times: [102, 100, 100] }]),
    { start: 1, pit: 0, track: 0, out: 0, flag: 0 }, "passé au 1er tour : départ");
  eq(split([{ name: "Me", grid: 2, pos: 1, times: [100, 100, 98] }, { name: "A", grid: 1, pos: 2, times: [100, 100, 100] }]),
    { start: 0, pit: 0, track: 1, out: 0, flag: 0 }, "passé au tour 3 : piste");

  // Le rival s'arrête, je passe devant ; je m'arrête, il repasse : rien gagné, aucun dépassement.
  eq(split([
    { name: "Me", grid: 2, pos: 2, times: [100, 100, 100, 130, 100, 100], pits: [4] },
    { name: "A", grid: 1, pos: 1, times: [100, 130, 100, 100, 100, 99], pits: [2] },
  ]), { start: 0, pit: 0, track: 0, out: 0, flag: 0 }, "arrêts croisés : zéro net aux stands, rien en piste");
  // Perte payée sur le tour de sortie seulement : encore les stands.
  eq(split([{ name: "Me", grid: 1, pos: 2, times: [100, 100, 130, 100], pits: [2] }, { name: "A", grid: 2, pos: 1, times: flat(4) }]),
    { start: 0, pit: -1, track: 0, out: 0, flag: 0 }, "place perdue au tour de sortie : stands");

  eq(split([{ name: "Me", grid: 2, pos: 1, times: flat(4) }, { name: "A", grid: 1, pos: 2, times: [99, 99], status: "DNF" }]),
    { start: 0, pit: 0, track: 0, out: 1, flag: 0 }, "le rival abandonne devant : pas un dépassement");
  eq(split([{ name: "Me", grid: 2, pos: 1, times: flat(4) }, { name: "A", grid: 1, pos: 2, times: [99, 140], status: "DNF" }]),
    { start: 0, pit: 0, track: 0, out: 1, flag: 0 }, "rattrapé dans son dernier tour avant l'abandon : abandon");
  eq(split([{ name: "Me", grid: 1, pos: 2, times: flat(3) }, { name: "A", grid: 2, pos: 1, times: flat(3) }]),
    { start: 0, pit: 0, track: 0, out: 0, flag: -1 }, "devant sur la ligne, derrière au classement : pénalité finale");
  eq(split([{ name: "Me", grid: 2, pos: 1, times: [100, null, 97, 100] }, { name: "A", grid: 1, pos: 2, times: [100, 100, null, 100] }]),
    { start: 0, pit: 0, track: 1, out: 0, flag: 0 }, "tours sans chrono : suivis quand même");

  const me = { name: "Me", grid: 2, pos: 1, times: flat(3) };
  eq(split([me, { name: "A", grid: 0, pos: 2, times: flat(3) }]), null, "grille incomplète : rien plutôt qu'un chiffre faux");
  eq(split([me, { name: "A", grid: 1, pos: 2, times: flat(3) }, { name: "A", grid: 3, pos: 3, times: flat(3) }]), null, "deux voitures au même nom : rien");
  eq(split([{ ...me, status: "DNF" }, { name: "A", grid: 1, pos: 2, times: flat(3) }]), null, "abandon du joueur : rien");

  const txt = (cars: Car[]) => debriefContextText(computeDebrief(race(cars))!);
  ok(/on track \+1/.test(txt([{ name: "Me", grid: 2, pos: 1, times: [100, 100, 98] }, { name: "A", grid: 1, pos: 2, times: flat(3) }])), "la répartition est donnée à l'IA");
  ok(!/Where those places/.test(txt([{ name: "Me", grid: 1, pos: 1, times: flat(3) }, { name: "A", grid: 2, pos: 2, times: flat(3) }])), "rien n'a bougé : pas de ligne");
}

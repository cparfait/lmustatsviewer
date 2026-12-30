/**
 * Suite « arrêts face à la classe » (2026-12-30) : on ne compare que des arrêts semblables,
 * et rien n'est dit quand il n'y a rien de comparable.
 */
import { section, ok, eq, approx } from "../assert";
import type { LapRow, ResultRow, SessionDetail } from "@/lib/api";
import { computeDebrief, debriefContextText } from "@/lib/debrief/compute";

interface Stop {
  lap: number;
  /** Perte totale (s), payée sur le tour d'entrée et le tour de sortie. */
  loss: number;
  /** Réservoir après l'arrêt (0..1) ; absent = pas de plein. */
  fuelTo?: number;
  tyres?: boolean;
  /** Stand avant la ligne : le tour d'entrée porte déjà le plein. */
  boxBeforeLine?: boolean;
}

const LAPS = 20;
/** Une voiture : 100 s au tour, 4 % d'essence et 1 % de gomme par tour. `slow` : tours neutralisés. */
function car(name: string, stops: Stop[], slow: number[] = [], noFuel = false): LapRow[] {
  const out: LapRow[] = [];
  let et = 0;
  let fuel = 0.9;
  let wear = 1;
  for (let n = 1; n <= LAPS; n++) {
    const before = stops.find((s) => s.lap === n && s.boxBeforeLine);
    const after = stops.find((s) => s.lap === n - 1 && !s.boxBeforeLine);
    const served = before ?? after;
    fuel -= 0.04;
    wear -= 0.01;
    if (served?.fuelTo) fuel = served.fuelTo;
    if (served?.tyres) wear = 1;
    const paid = stops.filter((s) => s.lap === n || s.lap === n - 1).reduce((a, s) => a + s.loss / 2, 0);
    const t = 100 + paid + (slow.includes(n) ? 60 : 0);
    out.push({ driver_name: name, lap_num: n, lap_time: t, et, fuel: noFuel ? null : fuel, twfl: wear, twfr: wear, twrl: wear, twrr: wear, is_pit: stops.some((s) => s.lap === n), is_valid: true } as LapRow);
    et += t;
  }
  return out;
}

function detail(cars: LapRow[][], sessionType = "Race"): SessionDetail {
  const results = cars.map((laps, i) => ({ id: i, driver_name: laps[0].driver_name, is_player: i === 0, car_class: "GT3", position: i + 1, class_position: i + 1, class_grid_pos: i + 1, laps_count: LAPS, pitstops: 1, finish_status: "Finished Normally" }) as ResultRow);
  return { session: { id: 1, session_type: sessionType }, siblings: [], results, laps: cars.flat(), stream: [] } as unknown as SessionDetail;
}
const compare = (cars: LapRow[][]) => computeDebrief(detail(cars))!.stopCompare;
const full = (lap: number, loss: number): Stop => ({ lap, loss, fuelTo: 0.9, tyres: true });

export function run(): void {
  section("Arrêts face à la classe");
  const rivals = [car("A", [full(9, 50)]), car("B", [full(10, 52)]), car("C", [full(11, 54)])];

  const slow = compare([car("Me", [full(10, 57)]), ...rivals]);
  eq(slow.map((s) => [s.lap, s.cars]), [[10, 3]], "un arrêt comparé à trois voitures");
  approx(slow[0].deltaS, 5, 0.01, "5 s de plus que la médiane");
  approx(compare([car("Me", [full(10, 48)]), ...rivals])[0].deltaS, -4, 0.01, "4 s de moins");
  approx(compare([car("Me", [{ ...full(10, 57), boxBeforeLine: true }]), ...rivals])[0]?.deltaS ?? NaN, 5, 0.01, "stand avant la ligne : même service reconnu");
  eq(compare([car("Me", [full(9, 57), { ...full(18, 52), fuelTo: 0.97 }]), ...rivals]).map((s) => s.lap), [9, 18], "deux arrêts : chacun le sien");
  eq(compare([car("Me", [full(5, 57)]), ...rivals]), [], "arrêt précoce, plein bien plus petit : pas comparé");

  eq(compare([car("Me", [{ lap: 10, loss: 25 }]), ...rivals]), [], "drive-through : pas comparé");
  eq(compare([car("Me", [full(10, 57)]), rivals[0], rivals[1], car("C", [{ lap: 11, loss: 25 }])]), [], "le drive-through d'un rival ne compte pas : deux voitures ne suffisent pas");
  eq(compare([car("Me", [{ lap: 10, loss: 35, fuelTo: 0.9 }]), ...rivals]), [], "plein seul contre plein et pneus : pas comparé");
  eq(compare([car("Me", [{ lap: 10, loss: 40, fuelTo: 0.65, tyres: true }]), ...rivals]), [], "petit plein contre grand plein : pas comparé");
  eq(compare([car("Me", [full(10, 190)]), ...rivals]), [], "perte hors norme (réparations) : pas comparée");
  eq(compare([car("Me", [full(10, 57), { lap: 11, loss: 25 }]), ...rivals]), [], "deux passages de suite : pas comparés");
  eq(compare([car("Me", [full(10, 57)], [10, 11]), car("A", [full(8, 50)], [10, 11]), car("B", [full(7, 52)], [10, 11]), car("C", [full(6, 54)], [10, 11])]), [], "arrêt sous neutralisation : pas comparé");
  eq(compare([car("Me", []), ...rivals]), [], "pas d'arrêt : rien");
  eq(compare([car("Me", [{ lap: 10, loss: 57, fuelTo: 0.9 }], [], true), ...rivals]), [], "essence inconnue et pneus gardés : rien");

  // Une voiture qui s'arrête deux fois ne pèse pas plus que les autres.
  approx(compare([car("Me", [full(10, 52)]), car("A", [full(9, 70), { ...full(18, 70), fuelTo: 0.97 }]), rivals[1], rivals[2]])[0].refS, 54, 0.01, "une valeur par voiture");

  eq(computeDebrief(detail([car("Me", [full(10, 57)]), ...rivals], "Practice1"))!.stopCompare, [], "hors course : rien");
  ok(/Stop on lap 10: 57\.0 s lost, class median for the same service 52\.0 s over 3 cars \(\+5\.0 s;/.test(debriefContextText(computeDebrief(detail([car("Me", [full(10, 57)]), ...rivals]))!)), "la comparaison est donnée à l'IA");
}

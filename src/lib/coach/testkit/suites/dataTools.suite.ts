/**
 * Suite « outils de données » : graphe des positions de course, découpage des virages
 * figé par circuit, libellés lisibles des crans réglés au volant.
 */

import { section, eq, ok, approx } from "../assert";
import type { LapRow, ResultRow, RestSettingBound } from "@/lib/api";
import { buildPositionChart } from "@/lib/positionChart";
import { detectCorners } from "@/lib/telemetry/corners";
import {
  applyCornerReference,
  buildCornerReference,
  cornerRefKey,
  parseCornerReference,
  referenceRefusal,
} from "@/lib/telemetry/cornerReference";
import {
  emptyStepLabels,
  interpolateLabel,
  learnStepLabels,
  parseStepLabels,
  stepLabel,
  stepText,
} from "@/lib/stepLabels";

const res = (o: Partial<ResultRow>): ResultRow =>
  ({ driver_name: "X", is_player: false, car_class: "GT3", position: 1, class_position: 1, grid_pos: 1, class_grid_pos: 1, laps_count: 3, finish_status: "Finished", ...o }) as ResultRow;
const lap = (driver_name: string, lap_num: number, position: number): LapRow =>
  ({ driver_name, lap_num, position, lap_time: 100, is_pit: false, is_valid: true, et: null }) as LapRow;

/** Tour synthétique : vitesse 250 km/h avec des creux (virages) aux distances données. */
function synthLap(apexes: number[], length = 4000, step = 5, shift = 0) {
  const dist: number[] = [];
  const speed: number[] = [];
  const brake: number[] = [];
  for (let d = 0; d <= length; d += step) {
    dist.push(d);
    let v = 250;
    let b = 0;
    for (const a0 of apexes) {
      const a = a0 + shift;
      const k = Math.abs(d - a);
      if (k < 150) v = Math.min(v, 90 + (160 * k) / 150);
      if (d < a && a - d < 120 && a - d > 20) b = 80;
    }
    speed.push(v);
    brake.push(b);
  }
  return { dist, speed, brake };
}

export function run() {
  section("Graphe des positions — construction");
  {
    const results = [
      res({ driver_name: "A", position: 1, grid_pos: 2, car_class: "Hypercar", class_position: 1 }),
      res({ driver_name: "Me", is_player: true, position: 2, grid_pos: 1, car_class: "GT3", class_position: 1 }),
      res({ driver_name: "C", position: 3, grid_pos: 3, car_class: "GT3", class_position: 2 }),
      res({ driver_name: "D", position: 4, grid_pos: 4, car_class: "GT3", class_position: 3 }),
    ];
    const laps = [
      lap("A", 1, 1), lap("Me", 1, 2), lap("C", 1, 3),
      lap("A", 2, 1), lap("Me", 2, 3), lap("C", 2, 2),
      lap("A", 3, 1), lap("Me", 3, 2), lap("C", 3, 3),
    ];
    const g = buildPositionChart(results, laps);
    eq(g.rows.length, 4, "grille + 3 tours");
    eq(g.rows[0], { lap: 0, A: 2, Me: 1, C: 3 }, "tour 0 = grille ; pilote sans tour exclu");
    eq(g.rows[2].Me, 3, "place du joueur au tour 2");
    eq(g.drivers.map((d) => d.name), ["A", "Me", "C"], "légende dans l'ordre d'arrivée");
    ok(g.drivers.find((d) => d.name === "Me")!.isPlayer, "joueur marqué");
    eq(g.maxPos, 3, "borne de l'axe");

    const c = buildPositionChart(results, laps, { classOf: "GT3" });
    eq(c.rows[2], { lap: 2, Me: 2, C: 1 }, "place de classe recalculée par tour");
    eq(c.rows[0], { lap: 0, Me: 1, C: 2 }, "grille de classe");
    eq(c.drivers.map((d) => d.finalPos), [1, 2], "places finales de classe");

    const holes = buildPositionChart(results, [lap("A", 1, 1), lap("Me", 1, 2), lap("A", 2, 1)]);
    eq(holes.rows[2].Me, null, "tour manquant = trou, pas de place inventée");
    const noGrid = buildPositionChart(
      results.map((r) => ({ ...r, grid_pos: 0 })),
      laps,
    );
    eq(noGrid.rows[0].lap, 1, "sans grille connue, le tracé commence au tour 1");
  }

  section("Virages figés par circuit — référence et réapplication");
  {
    const apexes = [600, 1500, 2300, 3300];
    const ref = synthLap(apexes);
    const found = detectCorners(ref.speed, ref.brake, ref.dist);
    eq(found.length, 4, "4 virages détectés sur le tour de référence");
    eq(referenceRefusal(found, ref.dist, { valid: true }), null, "tour propre accepté");
    eq(referenceRefusal(found, ref.dist, { valid: false }), "invalid", "tour annulé refusé");
    eq(referenceRefusal(found.slice(0, 2), ref.dist), "fewCorners", "trop peu de virages refusé");
    eq(referenceRefusal(found, ref.dist.slice(0, 50)), "incomplete", "tour incomplet refusé");
    eq(referenceRefusal(found, ref.dist, { expectedLength: 5000 }), "incomplete", "tour plus court que le circuit refusé");

    const r = buildCornerReference(found, ref.dist, { lap: 3, at: 1 })!;
    eq(r.corners.length, 4, "référence à 4 virages");
    approx(r.corners[1].apex, 1500 / 4000, 0.01, "apex en fraction du tour");
    const back = parseCornerReference(JSON.stringify(r));
    eq(back?.corners.length, 4, "relue depuis la configuration");
    eq(parseCornerReference("{bad"), null, "JSON abîmé ignoré");
    eq(parseCornerReference(JSON.stringify({ ...r, v: 99 })), null, "autre version ignorée");
    eq(parseCornerReference(""), null, "référence effacée = absente");

    // Tour suivant : apex décalés de 20 m et un creux parasite (trafic) entre T1 et T2.
    const shifted = synthLap(apexes, 4000, 5, 20);
    shifted.dist.forEach((d, i) => {
      const k = Math.abs(d - 1050);
      if (k < 150) shifted.speed[i] = Math.min(shifted.speed[i], 150 + (100 * k) / 150);
    });
    const redetected = detectCorners(shifted.speed, shifted.brake, shifted.dist);
    eq(redetected.length, 5, "redétection : un virage de plus, numérotation décalée");
    const fixed = applyCornerReference(r, shifted.speed, shifted.brake, shifted.dist);
    eq(fixed.map((c) => c.n), [1, 2, 3, 4], "numérotation figée");
    approx(fixed[1].apexDist ?? 0, 1520, 10, "apex retrouvé malgré le décalage");
    ok(fixed[1].brakeDist < (fixed[1].apexDist ?? 0) && fixed[1].brakeDist > 1300, "point de freinage avant l'apex");
    eq(applyCornerReference(r, [1, 2], [0, 0], [0, 1]).length, 0, "tour trop court : rien");

    eq(cornerRefKey(" Spa ", "GP  Circuit"), "corner_ref:spa|gp circuit", "clé normalisée");
    eq(cornerRefKey("Spa"), "corner_ref:spa", "clé sans tracé");
  }

  section("Libellés des crans — apprentissage depuis le garage");
  {
    const b = (key: string, value: number, text: string, min = 0, max = 4): RestSettingBound => ({ key, value, min, max, text });
    let t = emptyStepLabels();
    t = learnStepLabels(t, "Ferrari 499P", { front_arb: 3, front_arb_max: 5 }, [b("VM_FRONT_ANTISWAY", 2, "P3")]);
    eq(t.cars["ferrari 499p"]?.front_arb?.labels, { 2: "P3" }, "libellé rangé par index du garage");
    eq(stepLabel(t, "Ferrari 499P", "front_arb", 3, 5), "P3", "cran mémoire → libellé (décalage observé)");
    const same = learnStepLabels(t, "Ferrari 499P", { front_arb: 4, front_arb_max: 5 }, [b("VM_FRONT_ANTISWAY", 2, "P3")]);
    ok(same === t, "même lecture du garage : rien de neuf (cran changé au volant ignoré)");
    t = learnStepLabels(t, "Ferrari 499P", { front_arb: 1, front_arb_max: 5 }, [b("VM_FRONT_ANTISWAY", 0, "P1")]);
    eq(stepLabel(t, "Ferrari 499P", "front_arb", 2, 5), "P2", "index jamais vu : interpolé (P1, P3 → P2)");
    eq(stepLabel(t, "Ferrari 499P", "front_arb", 9, 5), null, "hors bornes : inconnu");
    eq(stepLabel(t, "Autre", "front_arb", 3, 5), null, "autre voiture : inconnu");

    // Sans observation : décalage déduit des bornes (5 index pour des crans 1..5).
    let u = learnStepLabels(emptyStepLabels(), "BMW", {}, [b("VM_BRAKE_MIGRATION", 0, "0.5 %F"), b("N/A_KEY", 0, "n/a")]);
    eq(stepLabel(u, "BMW", "migration", 1, 5), "0.5 %F", "crans 1..max alignés sur min..max");
    u = learnStepLabels(u, "BMW", {}, [b("VM_BRAKE_MIGRATION", 4, "2.5 %F")]);
    eq(stepLabel(u, "BMW", "migration", 3, 5), "1.5 %F", "pas régulier : 1.5 %F interpolé");
    eq(stepText(u, "BMW", "migration", { migration: 3, migration_max: 5 }), "1.5 %F", "texte affiché");
    eq(stepText(null, "BMW", "migration", { migration: 3, migration_max: 5 }), "3/5", "repli « 3/5 »");
    eq(learnStepLabels(u, "BMW", {}, [b("VM_BRAKE_MIGRATION", 2, "N/A")]), u, "« N/A » ignoré");

    // Unité de charge passée de kW à % dans LMU : les anciens textes ne restent pas.
    const mm = (value: number, text: string) => [b("VM_ELECTRIC_MOTOR_MAP", value, text, 0, 5)];
    let k = learnStepLabels(emptyStepLabels(), "BMW", { motor_map: 0 }, mm(0, "Off"));
    k = learnStepLabels(k, "BMW", { motor_map: 3 }, mm(3, "30 kW"));
    k = learnStepLabels(k, "BMW", { motor_map: 5 }, mm(5, "50 kW"));
    const pc = learnStepLabels(k, "BMW", { motor_map: 2 }, mm(5, "25%"));
    eq(pc.cars.bmw?.motor_map?.labels, { 0: "Off", 5: "25%" }, "kW oubliés, « Off » gardé");
    eq(pc.cars.bmw?.motor_map?.offsets, { 0: 3 }, "décalage intact malgré le cran changé au volant");
    eq(stepLabel(pc, "BMW", "motor_map", 3, 5), null, "cran pas encore relu : pas d'ancien texte");
    eq(learnStepLabels(pc, "BMW", { motor_map: 5 }, mm(5, "50 kW")).cars.bmw?.motor_map?.labels, { 0: "Off", 5: "50 kW" }, "retour en kW");
    const al = learnStepLabels(emptyStepLabels(), "Alpine", null, [b("VM_ELECTRIC_MOTOR_MAP", 5, "50kW", 0, 6)]);
    eq(stepLabel(al, "Alpine", "motor_map", 5, 5), "50kW", "maximum du garage un cran trop haut (relevé réel)");
    const ov = learnStepLabels(emptyStepLabels(), "BMW", null, mm(5, "50 kW"));
    eq(stepLabel(ov, "BMW", "motor_map", 3, 5), null, "overlay seul, cran changé au volant : pas de texte d'un autre cran");
    eq(stepLabel(ov, "BMW", "motor_map", 5, 5), "50 kW", "overlay seul, cran du garage : texte lu");

    eq(interpolateLabel({ 0: "30 kW", 2: "50 kW" }, 1), "40 kW", "kW interpolés");
    eq(interpolateLabel({ 0: "A-P1", 1: "B-P1" }, 2), null, "forme irrégulière : rien d'inventé");
    eq(interpolateLabel({ 0: "10 kW", 1: "20 kW", 2: "40 kW" }, 3), null, "pas irrégulier : rien d'inventé");
    eq(parseStepLabels("oops").cars, {}, "table abîmée = vide");
    eq(parseStepLabels(JSON.stringify(u)).cars.bmw?.migration?.key, "VM_BRAKE_MIGRATION", "table relue");
  }
}

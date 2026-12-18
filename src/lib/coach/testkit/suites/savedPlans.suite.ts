/** Suite « stratégies enregistrées » : plusieurs feuilles nommées, relues sans erreur. */

import { section, ok, eq } from "../assert";
import { cleanPlanName, findPlan, parsePlans, removePlan, sameSheet, upsertPlan, type SavedPlan } from "@/lib/racePlan/savedPlans";

const plan = (name: string, track: string): SavedPlan => ({
  name,
  savedAt: 1,
  form: { track, duration: "6:00", lap: "1:45.0" },
  origin: { lap: "prep" },
  pins: { 2: "Nina" },
  tyreSets: { 1: "left" },
});

export function run(): void {
  section("stratégies enregistrées");
  let list = upsertPlan([], plan("Watkins 6h", "Watkins Glen"));
  list = upsertPlan(list, plan("Monza", "Monza"));
  eq(list.map((p) => p.name).join(","), "Monza,Watkins 6h", "deux stratégies gardées, rangées par nom");
  eq(findPlan(list, "watkins 6H")?.form.track, "Watkins Glen", "Monza n'efface pas Watkins");
  list = upsertPlan(list, { ...plan("MONZA", "Monza"), savedAt: 2 });
  eq(list.length, 2, "même nom (majuscules ignorées) : remplacée, pas doublée");
  eq(removePlan(list, "monza").length, 1, "suppression par nom");

  const back = parsePlans(JSON.stringify(list));
  eq(JSON.stringify(back), JSON.stringify(list), "aller-retour en base sans perte");
  eq(parsePlans(null).length, 0, "rien d'enregistré");
  eq(parsePlans("{cassé").length, 0, "JSON illisible : liste vide");
  eq(parsePlans('[null,{"name":"x"},{"name":" ","form":{}},{"name":"ok","form":{"lap":3,"track":"Spa"},"tyreSets":{"1":"six"}}]').length, 1, "entrées abîmées ignorées");
  const p = parsePlans('[{"name":"ok","form":{"lap":3,"track":"Spa"},"tyreSets":{"1":"six"}}]')[0];
  ok(p.form.lap === undefined && p.form.track === "Spa" && !Object.keys(p.tyreSets).length, "valeurs d'un mauvais type écartées");

  const a = plan("a", "Spa");
  ok(sameSheet(a, { ...a, form: { lap: "1:45.0", duration: "6:00", track: "Spa" }, origin: {} }), "même feuille : ordre et provenance ignorés");
  ok(!sameSheet(a, { ...a, form: { ...a.form, lap: "1:44.0" } }), "temps au tour changé : modifiée");
  ok(!sameSheet(a, { ...a, tyreSets: {} }), "pneus changés : modifiée");
  eq(cleanPlanName("  Watkins   6h "), "Watkins 6h", "nom nettoyé");
}

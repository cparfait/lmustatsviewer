/**
 * Suite « suivi des conseils de setup » (`setupAdvice.ts`) : conseils lus dans les
 * changements proposés (sens, crans, roues jumelles), crans et gain signés, ligne
 * du contexte du Coach IA. Le verdict lui-même (suivi / inverse / pas suivi, médianes)
 * est testé côté Rust (`setup_advice.rs`).
 */

import { section, eq, ok } from "../assert";
import type { SvmFile } from "@/lib/api";
import { adviceFollowContext, adviceFollowLine, adviceFromPatches, movedSteps, signedGain, signedSteps, type AdviceFollow } from "@/lib/setupAdvice";

const p = (key: string, value: string, comment: string | null = null) => ({ key, value, comment });

const SVM: SvmFile = {
  header: { vehicle_class: "GT3", upgrade_setting: "", veh_path: null },
  sections: [
    { name: "REARWING", params: [p("RWSetting", "7", "P7")] },
    { name: "FRONTLEFT", params: [p("CamberSetting", "10"), p("PressureSetting", "4")] },
    { name: "FRONTRIGHT", params: [p("CamberSetting", "10"), p("PressureSetting", "4")] },
    { name: "GENERAL", params: [p("Notes", "\"x\"")] },
  ],
};

function patches(): void {
  section("conseils de setup — lus dans les changements");
  const a = adviceFromPatches(SVM, [
    { name: "REARWING", params: [p("RWSetting", "5", null)] },
    { name: "FRONTLEFT", params: [p("CamberSetting", "12", null), p("PressureSetting", "4", null)] },
    { name: "FRONTRIGHT", params: [p("CamberSetting", "12", null)] },
    { name: "GENERAL", params: [p("Notes", "\"y\"", null)] },
  ]);
  eq(a, [
    { param: "REARWING.RWSetting", dir: -1, steps: 2 },
    { param: "FRONTLEFT.CamberSetting", dir: 1, steps: 2 },
  ], "aileron −2, carrossage +2 une seule fois, pression inchangée et texte ignorés");
  // Droite d'abord : c'est elle qui est notée, la gauche jumelle ne l'est pas.
  const b = adviceFromPatches(SVM, [
    { name: "FRONTRIGHT", params: [p("CamberSetting", "9", null)] },
    { name: "FRONTLEFT", params: [p("CamberSetting", "9", null)] },
  ]);
  eq(b, [{ param: "FRONTRIGHT.CamberSetting", dir: -1, steps: 1 }], "roues jumelles dans l'ordre inverse");
  // Roues bougées en sens opposés : deux conseils.
  const c = adviceFromPatches(SVM, [
    { name: "FRONTLEFT", params: [p("CamberSetting", "11", null)] },
    { name: "FRONTRIGHT", params: [p("CamberSetting", "9", null)] },
  ]);
  eq(c.length, 2, "gauche et droite en sens opposés gardées");
  eq(adviceFromPatches(SVM, [{ name: "ABSENT", params: [p("X", "3", null)] }]), [], "réglage absent du setup ignoré");
}

const F: AdviceFollow = {
  id: 1,
  given_at: 1_765_000_000,
  source: "assistant",
  car: "BMW M4 GT3",
  circuit: "Spa",
  param: "REARWING.RWSetting",
  dir: -1,
  steps: 2,
  follow: "followed",
  before: 7,
  after: 5,
  changed_at: 1_765_100_000,
  gain: -0.31,
  laps_before: 5,
  laps_after: 6,
  wet: false,
  setup_ids: [3, 4],
};

function texts(): void {
  section("conseils de setup — crans, gain, contexte du Coach IA");
  eq(signedSteps(-2), "−2", "crans négatifs");
  eq(signedSteps(1), "+1", "crans positifs");
  eq(signedGain(-0.31, "fr"), "−0,3", "gain arrondi, virgule en français");
  eq(signedGain(0.26, "en"), "+0.3", "gain arrondi, point en anglais");
  eq(movedSteps(F), -2, "crans bougés = après − avant");
  eq(movedSteps({ ...F, before: null, after: null }), -2, "sans versions lues : crans conseillés");
  const line = adviceFollowLine(F);
  ok(line.includes("advised −2") && line.includes("followed −2") && line.includes("−0.3 s") && line.includes("6 clean laps"), `ligne suivie : ${line}`);
  ok(adviceFollowLine({ ...F, follow: "unchanged" }).includes("not followed"), "ligne pas suivie");
  ok(adviceFollowLine({ ...F, follow: "opposite", after: 9 }).includes("other way (+2)"), "ligne à l'inverse");
  ok(adviceFollowLine({ ...F, gain: null, laps_after: 2 }).includes("2/3 clean laps"), "rythme pas encore mesuré");
  const ctx = adviceFollowContext([F, { ...F, id: 2, follow: "pending" }, { ...F, id: 3, car: "Autre" }], "BMW M4 GT3");
  eq(ctx.split("\n").filter((l) => l.startsWith("- ")).length, 1, "contexte : voiture demandée, conseils jugés seulement");
  eq(adviceFollowContext([{ ...F, follow: "pending" }], "BMW M4 GT3"), "", "rien de jugé : pas de bloc");
}

export function run(): void {
  patches();
  texts();
}

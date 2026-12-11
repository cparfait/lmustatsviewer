/**
 * Suite « numérotation des virages » du contexte IA : un seul système de numéros
 * officiels (« T… »), virages détectés écrits « C… » avec leur nom officiel quand
 * le tracé le permet, guide de freinage sans ses numéros décalés, setup lié joint
 * au coach télémétrie. Pur.
 */

import { section, ok, eq } from "../assert";
import {
  cornerTag,
  makeCornerNamer,
  officialCornerGroups,
  officialNumberForName,
  DETECTED_CORNERS_NOTE,
} from "@/lib/ai/knowledge/corner-numbering";
import { buildBrakingGuideText } from "@/lib/ai/knowledge/braking-guide";
import { summarizeCorners, type Corner } from "@/lib/telemetry/corners";
import { summarizeTheoreticalBest } from "@/lib/telemetry/theoreticalBest";
import { buildTelemetryContext } from "@/lib/ai/context/telemetry-context";
import type { TelemetryMeta } from "@/lib/api";
import { formatRecentDiagnostics, RADIO_CORNERS_NOTE } from "@/lib/engineer/recentDiag";
import { listLabel } from "@/lib/engineer/cornerVoice";
import { systemPrompt } from "@/lib/ai/prompts/system";
import { radioSystemPrompt } from "@/lib/ai/prompts/radio";

export function run(): void {
  section("Numérotation : numéro officiel retrouvé par le nom");
  const imola = officialCornerGroups("Autodromo Enzo e Dino Ferrari");
  eq(officialNumberForName("Tosa", imola), "T7", "Imola : Tosa = T7 officiel (le guide dit T5)");
  eq(officialNumberForName("Piratella", imola), "T9", "Imola : Piratella = T9 officiel (le guide dit T7)");
  const spa = officialCornerGroups("Circuit de Spa-Francorchamps");
  eq(officialNumberForName("La Source", spa), "T1", "Spa : La Source = T1");
  eq(officialNumberForName("Eau Rouge / Raidillon", spa), "T2-4", "nom composé : du premier au dernier virage");
  eq(officialNumberForName("Bus Stop Chicane", spa), "T18-19", "nom d'usage contenant le nom officiel");
  eq(officialNumberForName("Stavelot", spa), null, "nom absent de la fiche officielle : pas de numéro");
  const monza = officialCornerGroups("Autodromo Nazionale Monza");
  eq(officialNumberForName("Parabolica (Alboreto)", monza), "T11", "nom entre parenthèses reconnu");
  eq(officialNumberForName("Lesmo 1", monza), "T6", "Monza : Lesmo 1 = T6 (le guide dit T7)");
  eq(officialCornerGroups("Circuit de la Sarthe").length, 0, "Le Mans : pas de numérotation officielle");

  section("Numérotation : guide de freinage sans ses numéros décalés");
  const guide = buildBrakingGuideText({ track: "Autodromo Enzo e Dino Ferrari", carClass: "Hypercar" });
  ok(guide.includes("- Tosa (T7):"), "Tosa porte le numéro officiel");
  ok(!guide.includes("T5 Tosa") && !/^- T\d/m.test(guide), "aucun numéro ApexPoints écrit");
  ok(guide.includes("OFFICIAL turn number"), "le bloc dit quelle numérotation il emploie");
  const lm = buildBrakingGuideText({ track: "Circuit de la Sarthe", carClass: "Hypercar" });
  ok(lm.includes("- Tertre Rouge:") && !/- T\d/.test(lm), "Le Mans : noms seuls");

  section("Numérotation : virages détectés rattachés au repère officiel");
  const namer = makeCornerNamer(
    [
      { dist: 20, n: "1", name: "La Source" },
      { dist: 1000, n: "10A", name: null },
    ],
    7000,
  );
  ok(namer != null, "repères officiels → namer");
  eq(makeCornerNamer([], 7000), null, "sans repères officiels : pas de namer");
  eq(cornerTag(3, 60, namer), "C3 [La Source (T1)]", "sommet proche du repère : nom officiel");
  eq(cornerTag(4, 1040, namer), "C4 [T10A]", "repère sans nom : numéro officiel seul");
  eq(cornerTag(5, 6970, namer), "C5 [La Source (T1)]", "tour bouclé : distance mesurée par la ligne");
  eq(cornerTag(6, 2500, namer), "C6", "loin de tout repère : numéro de détection seul");
  eq(cornerTag(7, undefined, namer), "C7", "sommet inconnu : numéro de détection seul");

  const corners: Corner[] = [
    { n: 1, brakeIdx: 0, brakeDist: 0, apexIdx: 5, apexDist: 40, minSpeed: 82 },
    { n: 2, brakeIdx: 10, brakeDist: 2300, apexIdx: 15, apexDist: 2450, minSpeed: 140 },
  ];
  const named = summarizeCorners(corners, namer);
  ok(
    named.startsWith("C1 [La Source (T1)]: braking point at 0.00 km → apex speed 82 km/h"),
    "résumé : nom officiel en tête, position nommée",
  );
  ok(named.includes("\nC2: braking point at"), "résumé : virage sans repère en « C »");
  ok(!/\bT2\b/.test(summarizeCorners(corners)), "sans namer : jamais de « T » de détection");
  const theo = summarizeTheoreticalBest(
    [{ n: 1, brakeDist: 0, apexDist: 40, minSpeed: 80, bestSpeed: 86, delta: -6 }],
    namer,
  );
  ok(
    theo.includes("C1 [La Source (T1)] (braking point at 0.00 km): apex 80"),
    "meilleur théorique : même étiquette, position nommée",
  );

  section("Coach télémétrie : setup lié et note de numérotation");
  const meta = {
    info: {
      track: "Circuit de Spa-Francorchamps",
      track_layout: "Spa",
      session_type: "Practice",
      car_class: "Hypercar",
      car_model: "Test",
      car_name: "Test",
      driver: "Me",
      weather: "Dry",
      recording_time: "",
      path: "x.duckdb",
    },
    metadata: {},
    channels: [],
    laps: [],
    t0: 0,
    duration: 0,
  } as unknown as TelemetryMeta;
  const withSetup = buildTelemetryContext(meta, "", "C1: braking point at 0.00 km → apex speed 82 km/h", "", "", "", "", "", "## Car setup (.svm: test)\nAero: rear wing 7");
  ok(withSetup.text.includes("## Car setup (.svm: test)"), "setup lié joint au contexte");
  ok(!withSetup.text.includes("not linked"), "plus de « not linked » quand le setup est là");
  ok(withSetup.text.includes(DETECTED_CORNERS_NOTE), "note de numérotation jointe avec les virages");
  const without = buildTelemetryContext(meta);
  ok(without.text.includes("- Car setup (.svm): not linked."), "sans setup : la ligne reste");
  ok(!without.text.includes(DETECTED_CORNERS_NOTE), "sans virages : pas de note");

  section("Coach vocal : coaching récent dans la même convention");
  eq(listLabel({ n: "1", name: "La Source" }), "La Source (T1)", "libellé écrit = format de la liste");
  eq(listLabel({ n: "10A", name: null }), "T10A", "numéro officiel seul");
  const diags = [
    { n: 3, uid: "c320", code: "over-slow" as const, magnitude: 6.4, unit: "km/h" as const, sign: -1, lapNum: 4 },
    { n: 5, uid: "c2500", code: "lockup" as const, magnitude: 0, unit: "km/h" as const, sign: 1, lapNum: 4 },
  ];
  const block = formatRecentDiagnostics(diags as never, (uid) => (uid === "c320" ? "La Source (T1)" : null));
  ok(block.includes("- C3 [La Source (T1)]: 6 km/h too slow at apex (lap 4)"), "virage officiel connu : entre crochets");
  ok(block.includes("- C5: brake lockup on entry (lap 4)"), "inconnu : numéro du coach en « C »");
  ok(block.includes(RADIO_CORNERS_NOTE) && !/\bT[35]\b/.test(block), "note radio jointe, aucun « T » de détection");
  eq(formatRecentDiagnostics([]), "", "sans diagnostic : pas de bloc");

  section("Prompts : la convention « Cn » est rappelée");
  for (const lang of ["fr", "en", "es", "de", "it", "pt"]) {
    ok(systemPrompt(lang).includes("Cn"), `${lang} : prompt d'analyse`);
    ok(radioSystemPrompt(lang).includes("Cn"), `${lang} : prompt radio`);
  }
}

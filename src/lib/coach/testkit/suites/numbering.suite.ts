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
import { cornerNamer, listLabel, trackOrderCorners } from "@/lib/engineer/cornerVoice";
import { cornerLabels, gpsOutline } from "@/lib/telemetry/cornerNumbers";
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
  eq(officialNumberForName("Arnage", officialCornerGroups("Circuit de la Sarthe")), "T22", "Le Mans : Arnage = T22 (le guide dit T17)");

  section("Numérotation : guide de freinage sans ses numéros décalés");
  const guide = buildBrakingGuideText({ track: "Autodromo Enzo e Dino Ferrari", carClass: "Hypercar" });
  ok(guide.includes("- Tosa (T7):"), "Tosa porte le numéro officiel");
  ok(!guide.includes("T5 Tosa") && !/^- T\d/m.test(guide), "aucun numéro ApexPoints écrit");
  ok(guide.includes("OFFICIAL turn number"), "le bloc dit quelle numérotation il emploie");
  const lm = buildBrakingGuideText({ track: "Circuit de la Sarthe", carClass: "Hypercar" });
  ok(lm.includes("- Tertre Rouge (T8):") && lm.includes("- Mulsanne Corner (T17):") && !/- T\d/.test(lm), "Le Mans : numéros officiels, pas ceux du guide");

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

  section("Numérotation : sans fiche officielle, l'ordre du tour sur le tracé");
  {
    // Carré de 400 m aux coins arrondis (rayon 50 m), un point tous les 10 m.
    const pts: [number, number][] = [];
    const R = 50;
    const L = 300;
    const seg = (x0: number, y0: number, dx: number, dy: number) => {
      for (let d = 0; d < L; d += 10) pts.push([x0 + dx * d, y0 + dy * d]);
    };
    const arc = (cx: number, cy: number, a0: number) => {
      for (let k = 0; k < 8; k++) {
        const a = a0 + (k / 8) * (Math.PI / 2);
        pts.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
      }
    };
    seg(0, -R, 1, 0); arc(L, 0, -Math.PI / 2);
    seg(L + R, 0, 0, 1); arc(L, L, 0);
    seg(L, L + R, -1, 0); arc(0, L, Math.PI / 2);
    seg(-R, L, 0, -1); arc(0, 0, Math.PI);
    pts.push(...pts.splice(0, 15)); // départ au milieu d'une ligne droite
    const dists: number[] = [];
    pts.forEach((p, i) => dists.push(i === 0 ? 0 : dists[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])));
    const lapLen = dists[dists.length - 1];
    const order = trackOrderCorners(pts, dists);
    eq(order.length, 4, "4 virages détectés sur le carré");
    eq(order.map((c) => c.n), ["1", "2", "3", "4"], "numérotés dans l'ordre du tour");
    cornerNamer.update("Circuit inconnu", pts, dists, lapLen);
    const third = Math.round(order[2].dist);
    eq(cornerNamer.forUid(`c${third + 20}`), "3", "virage du coach rattaché au 3e virage du tracé");
    eq(cornerNamer.numberForUid(`c${third}`), "3", "pastille du widget : même numéro");
    eq(cornerNamer.labelForUid(`c${third}`), null, "contexte IA : pas de faux numéro officiel");
    eq(cornerNamer.known.length, 0, "liste officielle vide");
    cornerNamer.update("Circuit inconnu", pts.slice(0, 60), dists.slice(0, 60), lapLen);
    eq(cornerNamer.forUid(`c${third}`), null, "tracé incomplet : pas de numéro qui bougerait ensuite");
    cornerNamer.update("", [], [], 0);
  }

  section("Numérotation : la télémétrie reprend les virages du circuit");
  {
    const circuit = [
      { dist: 660, n: "1", name: null },
      { dist: 1275, n: "5", name: null },
      { dist: 1310, n: "6", name: null },
      { dist: 2095, n: "7", name: null },
    ];
    const got = cornerLabels([{ n: 1, apexDist: 670 }, { n: 2, apexDist: 1300 }, { n: 3, apexDist: 1700 }, { n: 4, apexDist: 2110 }], circuit, 3912);
    eq([1, 2, 3, 4].map((n) => got.get(n)), ["T1", "T5-6", "C3", "T7"], "numéro du circuit, virages regroupés, creux sans virage");
    eq(cornerLabels([{ n: 1, apexDist: 10 }], [], 0).get(1), "T1", "circuit inconnu : numéro de détection");
    const lat = [0, 0, 0.001];
    const g = gpsOutline(lat, [0, 0.001, 0.001], [0, 111, 222]);
    ok(g.pts.length === 11 && g.dists[0] === 10 && g.pts[10][1] > 90, "tracé GPS : un point tous les 20 m, nord vers le haut");
  }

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

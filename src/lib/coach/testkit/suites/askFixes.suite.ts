/**
 * Suite « phrases mal comprises et réponses « où je perds » » (2026-12-19) :
 * « c'est qui devant », « je perds où », silence « jusqu'à nouvel ordre », point régulier
 * sur un seul écart, « arrête avec les écarts » quand un point tourne, et les quatre
 * réponses de « où je perds » (cause, rien qui coûte, trafic, virage bon → ailleurs).
 */
import { section, ok, eq } from "../assert";
import type { Tr } from "@/i18n";
import { normalize, radioQuietRequest, route } from "@/lib/engineer/router";
import { untilFurtherNotice } from "@/lib/engineer/radioTopics";
import { gapSide, parseLapReport, stopCandidates, type LapReportTopic } from "@/lib/engineer/lapReports";
import { citedLossLine, whereLoseLine } from "@/lib/engineer/answers";
import type { CornerLoss } from "@/lib/coach/service";

const t = ((k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k)) as unknown as Tr;

function whoAhead(): void {
  section("phrases — c'est qui devant / derrière, je perds où");
  const cases: [string, string, string][] = [
    ["fr", "c'est qui devant", "ahead"],
    ["fr", "qui c'est devant ?", "ahead"],
    ["fr", "c'est qui là devant", "ahead"],
    ["fr", "c'est qui derrière", "behind"],
    ["fr", "qui c'est derrière", "behind"],
    ["en", "who's that ahead", "ahead"],
    ["en", "who's the car behind", "behind"],
    ["es", "quién es el de delante", "ahead"],
    ["de", "wer ist das hinter mir", "behind"],
    ["it", "chi è quello davanti", "ahead"],
    ["pt", "quem é esse na frente", "ahead"],
    ["fr", "je perds où", "whereLose"],
    ["fr", "je perds du temps où ?", "whereLose"],
    ["fr", "où je perds le plus", "whereLose"],
    ["en", "where do i lose the most", "whereLose"],
    ["es", "dónde pierdo más", "whereLose"],
    ["de", "wo verliere ich am meisten", "whereLose"],
    ["it", "dove perdo di più", "whereLose"],
    ["pt", "onde eu perco mais", "whereLose"],
  ];
  for (const [l, p, want] of cases) eq(route(p, l).intent, want, `${l} « ${p} »`);
  // Inchangés : les tournures déjà connues.
  eq(route("qui est devant", "fr").intent, "ahead", "« qui est devant » inchangé");
  eq(route("où est-ce que je perds du temps", "fr").intent, "whereLose", "« où est-ce que je perds du temps » inchangé");
}

function untilFurther(): void {
  section("phrases — silence jusqu'à nouvel ordre");
  const ask: Record<string, string[]> = {
    fr: ["tais-toi jusqu'à nouvel ordre", "silence jusqu'à nouvel ordre", "plus un mot jusqu'à ce que je te le dise", "tais-toi tant que je te le dis pas"],
    en: ["quiet until further notice", "not a word until i say so", "shut up until i tell you"],
    es: ["silencio hasta nuevo aviso"],
    de: ["Ruhe bis auf Weiteres"],
    it: ["silenzio fino a nuovo ordine"],
    pt: ["silêncio até nova ordem"],
    nl: ["stilte tot nader order"],
    pl: ["cisza do odwołania"],
  };
  for (const [l, list] of Object.entries(ask))
    for (const p of list) {
      const n = normalize(p, l);
      ok(untilFurtherNotice(n, l), `${l} « ${p} » : jusqu'à nouvel ordre`);
      eq(radioQuietRequest(n, l), "radioQuiet", `${l} « ${p} » : silence`);
    }
  // Un sujet nommé reste un sujet coupé (sans limite).
  eq(route("ne me parle plus de la météo jusqu'à nouvel ordre", "fr").intent, "radioQuiet", "sujet coupé jusqu'à nouvel ordre");
  // Pas un silence : « jusqu'à nouvel ordre on reste dehors ».
  ok(route("jusqu'à nouvel ordre on reste dehors", "fr").intent !== "radioQuiet", "« on reste dehors » n'est pas un silence");
  ok(!untilFurtherNotice(normalize("tais-toi jusqu'à la fin", "fr"), "fr"), "« jusqu'à la fin » reste la fin de course");
}

function oneSideReports(): void {
  section("points réguliers — un seul écart, arrêt du point en cours");
  const lap = (p: string, l = "fr", has?: (tp: LapReportTopic) => boolean) => {
    const r = route(p, l);
    return parseLapReport(r.norm, l, r.intent, has);
  };
  eq(lap("l'écart derrière à chaque tour"), { kind: "add", topic: "behind", every: 1 }, "écart derrière → voiture de derrière");
  eq(lap("l'écart devant tous les deux tours"), { kind: "add", topic: "ahead", every: 2 }, "écart devant tous les 2 tours");
  eq(lap("gap behind every lap", "en"), { kind: "add", topic: "behind", every: 1 }, "EN gap behind");
  eq(lap("mon écart à chaque tour"), { kind: "add", topic: "gap", every: 1 }, "sans côté : les deux écarts (inchangé)");
  eq(lap("l'écart devant et derrière à chaque tour"), { kind: "add", topic: "gap", every: 1 }, "les deux côtés : écart général");
  eq(gapSide("ecart devant", "fr"), "ahead", "gapSide devant");
  eq(gapSide("ecart", "fr"), null, "gapSide sans côté");

  // « Arrête avec les écarts », sans « à chaque tour » : retire le point s'il tourne.
  const running = (list: LapReportTopic[]) => (tp: LapReportTopic) => list.includes(tp);
  eq(lap("arrête avec les écarts", "fr", running(["gap"])), { kind: "remove", topic: "gap" }, "point écart en cours : retiré");
  eq(lap("arrête avec les écarts", "fr", running(["behind"])), { kind: "remove", topic: "behind" }, "point derrière en cours : retiré");
  eq(lap("arrête avec les écarts", "fr", running([])), null, "aucun point : la phrase reste une question");
  eq(lap("arrête avec les écarts", "fr"), null, "sans liste des points : rien de retiré");
  eq(lap("c'est bon pour l'écart derrière", "fr", running(["behind"])), { kind: "remove", topic: "behind" }, "« c'est bon pour… »");
  // Question simple : jamais un retrait.
  eq(lap("quel écart derrière", "fr", running(["behind"])), null, "« quel écart derrière » : question");
  eq(stopCandidates("behind"), ["behind", "gap"], "derrière → aussi le point général");
  eq(stopCandidates("gap"), ["gap", "ahead", "behind"], "écart → aussi devant / derrière");
}

const loss = (n: number, meanDt: number, tip: CornerLoss["tip"] = null): CornerLoss => ({ n, uid: `c${n}`, meanDt, passes: 4, tip });

function lossAnswers(): void {
  section("« où je perds » — cause, rien qui coûte, trafic, ailleurs");
  const brake = { suffix: "vCornerBrakeEarly", vars: { n: 5, d: "10 mètres" } };
  // Cause mesurée : dite.
  const withTip = whereLoseLine(t, [loss(5, 0.32, brake), loss(2, 0.1)], 0);
  ok(withTip.startsWith("live.aWhereLoseTip"), `cause dite : ${withTip}`);
  ok(withTip.includes("live.vCornerBrakeEarly") && withTip.includes('"d":3'), "conseil et dixièmes");
  // Sans cause : le virage seul (comme avant).
  ok(whereLoseLine(t, [loss(7, 0.21)], 0).startsWith('live.aWhereLose{"n":7,"d":2}'), "sans cause : virage et dixièmes");
  // Des passages, mais rien au-dessus d'un demi-dixième : pas « pas assez de passages ».
  eq(whereLoseLine(t, [loss(3, 0.03), loss(4, -0.1)], 0), "live.aCoachNothingCosts", "rien qui coûte");
  eq(whereLoseLine(t, [loss(3, 0.03)], 9), "live.aCoachNothingCosts", "rien qui coûte, même avec du trafic");
  // Aucun passage : trafic, ou pas encore assez.
  eq(whereLoseLine(t, [], 3), "live.aCoachTraffic", "passages écartés par le trafic");
  eq(whereLoseLine(t, [], 2), "live.aCoachNone", "peu de trafic : pas encore assez de passages");
  eq(whereLoseLine(t, [], 0), "live.aCoachNone", "rien du tout");

  // Virage cité.
  const all = [loss(9, 0.4), loss(5, 0.02)];
  eq(citedLossLine(t, "5", [loss(5, 0.02)], all, 0), 'live.aCoachCornerOkElse{"n":"5","m":9,"d":4}', "virage bon → c'est ailleurs");
  eq(citedLossLine(t, "5", [loss(5, 0.02)], [loss(5, 0.02)], 0), 'live.aCoachCornerOk{"n":"5"}', "virage bon, rien ailleurs");
  ok(citedLossLine(t, "9", [loss(9, 0.4)], all, 0).startsWith("live.aCoachMeItem"), "virage qui coûte : sa perte");
  eq(citedLossLine(t, "3", [], all, 0), "live.aCoachNone", "virage pas mesuré");
  eq(citedLossLine(t, "3", [], [], 5), "live.aCoachTraffic", "virage pas mesuré, tout dans le trafic");
}

export function run(): void {
  whoAhead();
  untilFurther();
  oneSideReports();
  lossAnswers();
}

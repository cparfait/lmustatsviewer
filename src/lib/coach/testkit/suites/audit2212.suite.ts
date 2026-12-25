/**
 * Audit du 22 décembre 2026 (`docs/audits/AUDIT-2026-12-22.md`) : un test par point corrigé.
 * La course au temps (C-03) a sa propre suite : `raceSim.suite.ts`.
 */
import { section, ok, eq, approx } from "../assert";
import { cautionPitAdvice, freshTyreGain } from "@/lib/engineer/cautionPit";
import { CautionSaving, EnergyTracker, plannedPitLap } from "@/lib/engineer/pitWindow";
import { normalize, route } from "@/lib/engineer/router";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { finishAnswer } from "@/lib/ai/coach";
import { CONTEXT_MAX_CHARS, CONTEXT_MAX_CHARS_LARGE, capContext, contextLimit } from "@/lib/ai/context/budget";
import { buildLiveContext } from "@/lib/ai/context/live-context";
import { notableLaps } from "@/lib/ai/context/postrace-context";
import { BENCH_CASES, BENCH_LANGS, benchContext, judge } from "@/lib/ai/bench/reference";
import { aiErrorKind } from "@/lib/ai/errorKind";
import { buildTyreInsights, innerOuter, TyreTempAverage } from "@/lib/ai/insights";
import { buildBrakingGuideText } from "@/lib/ai/knowledge/braking-guide";
import { CARDS } from "@/lib/ai/knowledge/engineering-cards";
import { classExpertText, lmuClassOf, SETUP_DOCTRINE_TEXT, trackSetupText } from "@/lib/ai/knowledge/lmu-expert";
import { systemPrompt } from "@/lib/ai/prompts/system";
import { getProvider } from "@/lib/ai/providers";
import type { LapRow, LiveData } from "@/lib/api";
import { answerIntent } from "@/lib/engineer/answers";
import { FuelPaceTracker, learnFuelEffect } from "@/lib/engineer/fuelPace";
import { engineer } from "@/lib/engineer/state";
import { defaultWearPrior } from "@/lib/engineer/tyres";
import { analyzeStint, FUEL_S_PER_L, fuelSPerL } from "@/lib/insights/degradation";
import { planStints } from "@/lib/racePlan/stintPlan";
import { COOLING_LEVERS, recommend, type LeverValue, type Phase, type Regime } from "@/lib/setupAssistant";
import { compareByRules, ruleFor, RULES, type Axis } from "@/lib/setupCompareRules";
import type { SvmFile } from "@/lib/api";

export function run(): void {
  section("audit 22/12 — C-01, M-01 : arrêt sous neutralisation");
  {
    const base = { pitsClosed: false, required: true, rangeLaps: 6, lapsLeft: 30, fullStintLaps: 30, lapFrac: 0.6 };
    eq(cautionPitAdvice(base), "box", "le tour entamé n'est pas à couvrir après l'arrêt");
    eq(cautionPitAdvice({ ...base, lapsLeft: 30.4 }), "box", "30 tours après l'arrêt, plein de 30 : rentre");
    eq(cautionPitAdvice({ ...base, lapsLeft: 30.5 }), "stay", "un cheveu de plus : un arrêt de plus");
    const free = { ...base, required: false, rangeLaps: 25, lapsLeft: 24, pitLossS: 40, warmupS: 6 };
    eq(cautionPitAdvice({ ...free, tyre: { wear: 40, perLap: 2.5 } }), "tyres", "pneus au bout avant l'arrivée : rentre pour eux");
    eq(cautionPitAdvice({ ...free, tyre: { wear: 90, perLap: 1 } }), "stay", "pneus bons jusqu'au bout : reste");
    eq(cautionPitAdvice({ ...free, lapsLeft: 4, tyre: { wear: 40, perLap: 2.5 } }), "stay", "quatre tours à faire : l'arrêt ne se rembourse pas");
    eq(cautionPitAdvice({ ...free, tyre: null }), "stay", "usure inconnue : comme avant");
    ok(freshTyreGain({ wear: 100, perLap: 1 }, 10, 6) < 0, "pneus neufs contre pneus neufs : seule la chauffe compte");
  }

  section("audit 22/12 — C-02, A-07 : conso au vert et sous neutralisation");
  {
    const e = new EnergyTracker();
    for (const v of [0.9, 0.86, 0.82]) e.push(v);
    approx(e.perLap()!, 0.04, 1e-9, "au vert : 4 % par tour");
    for (const v of [0.805, 0.79, 0.775, 0.76]) e.push(v, true);
    approx(e.perLap()!, 0.04, 1e-9, "quatre tours neutralisés : la conso au vert reste");
    approx(e.cautionPerLap()!, 0.015, 1e-9, "conso sous neutralisation à part");
    approx(e.lapsRemaining(0.76)!, 19, 1e-9, "autonomie jugée au rythme du vert");
    const s = new CautionSaving();
    eq(s.update(true, false, 20, 10), null, "début de neutralisation");
    eq(s.update(true, false, 23, 8.9), null, "pendant : rien");
    eq(s.update(false, false, 24, 8.5), 2, "relance : 4 tours couverts, 1,5 d'autonomie dépensée → 2 tours gagnés");
    eq(s.update(false, false, 25, 7.5), null, "dit une fois");
    s.update(true, false, 30, 10);
    s.update(true, true, 31, 9);
    eq(s.update(false, false, 32, 30), null, "passage aux stands : rien à annoncer");
  }

  section("audit 22/12 — C-04, A-15 : « je rentre au tour N » dans les neuf langues");
  {
    // [langue, phrase, tour attendu pour 10 tours bouclés]
    const planned: [string, string, number][] = [
      ["fr", "Je rentre au tour 17", 17], ["fr", "Box au tour 17", 17], ["fr", "Box dans trois tours", 14], ["fr", "On s'arrête au 17e tour", 17],
      ["en", "I'll box on lap 17", 17], ["en", "Box on lap 17", 17], ["en", "Box in three laps", 14], ["en", "We're pitting in 3 laps", 14],
      ["es", "Entro en la vuelta 17", 17], ["es", "Box en la vuelta 17", 17], ["es", "Paro dentro de 3 vueltas", 14],
      ["de", "Ich komme in Runde 17 rein", 17], ["de", "Box in Runde 17", 17], ["de", "Ich komme in 3 Runden rein", 14],
      ["it", "Rientro al giro 17", 17], ["it", "Box al giro 17", 17], ["it", "Mi fermo fra tre giri", 14],
      ["pt", "Entro na volta 17", 17], ["pt", "Box na volta 17", 17], ["pt", "Entro daqui a 3 voltas", 14],
      ["nl", "Ik kom binnen in ronde 17", 17], ["nl", "Ik kom over 3 ronden binnen", 14], ["nl", "Pitstop in ronde 17", 17], ["nl", "Box in ronde 17", 17],
      ["pl", "Zjeżdżam na 17 okrążeniu", 17], ["pl", "Zjadę do boksu za 3 okrążenia", 14], ["pl", "Boks na okrążeniu 17", 17],
      ["ru", "Заезжаю на 17 круге", 17], ["ru", "Еду в боксы через 3 круга", 14], ["ru", "Бокс на круге 17", 17],
    ];
    for (const [l, said, lap] of planned) {
      eq([route(said, l).intent, plannedPitLap(normalize(said, l), 10)], ["pitOrder", lap], `${l} « ${said} »`);
    }
    // Question, autre pilote, refus, condition : aucun arrêt prévu.
    const never: [string, string][] = [
      ["fr", "Est-ce que je rentre au tour 17 ?"], ["fr", "Il rentre au tour 17"], ["en", "Should I box on lap 17?"], ["en", "He pits on lap 17"],
      ["en", "I won't box on lap 17"], ["de", "Soll ich in Runde 17 reinkommen?"], ["nl", "Kom ik binnen in ronde 17?"],
      ["nl", "Ik kom niet binnen in ronde 17"], ["nl", "Ik kom over 3 ronden binnen als het regent"], ["pl", "Nie zjeżdżam na 17 okrążeniu"], ["ru", "Он заезжает на 17 круге"],
    ];
    for (const [l, said] of never) ok(route(said, l).intent !== "pitOrder", `${l} « ${said} » : pas un ordre`);
  }

  measures();
  setups();
  coachKnowledge();
  coachContext();
  providers();
  bench();
}

/** Traduction factice : la clé, pour savoir quelle phrase est choisie. */
const tr = ((k: string) => k) as never;

function measures() {
  section("audit 22/12 — C-05, A-08 : poids d'essence selon le circuit, puis mesuré");
  {
    approx(fuelSPerL(5000), FUEL_S_PER_L, 1e-9, "5 km : la valeur de référence");
    approx(fuelSPerL(13626), 0.06, 0.001, "Le Mans : près de trois fois plus");
    eq(fuelSPerL(null), FUEL_S_PER_L, "longueur inconnue : la référence");
    const mans = Array.from({ length: 11 }, (_, i) => ({ lap: i + 1, time: 235 + 0.05 * i + 0.06 * (100 - 9 * i), fuel: 100 - 9 * i, pit: false }));
    approx(analyzeStint(mans, fuelSPerL(13626)).rate!, 0.05, 0.005, "Le Mans : l'usure réelle est retrouvée");
    ok(analyzeStint(mans).rate! < -0.2, "avec l'ancienne valeur fixe, les pneus semblaient s'améliorer");

    // Deux relais, pneus gardés à l'arrêt : essence et âge des pneus se séparent.
    const time = (fuel: number, age: number) => 100 + 0.03 * fuel + 0.04 * age;
    const laps = Array.from({ length: 20 }, (_, i) => ({ fuel: 80 - 7 * (i % 10), tyreAge: i })).map((l) => ({ ...l, time: time(l.fuel, l.tyreAge) }));
    approx(learnFuelEffect(laps, 0.022)!, 0.03, 1e-6, "effet mesuré : 0,03 s/L");
    eq(learnFuelEffect(laps.slice(0, 10), 0.022), null, "un seul relais : inséparable de l'usure, la théorie reste");
    eq(learnFuelEffect(laps.map((l) => ({ ...l, tyreAge: null })), 0.022), null, "âge des pneus inconnu : la théorie reste");

    // Même chose par le suivi en piste : l'âge des pneus vient de la gomme restante.
    const track = (changeTyres: boolean) => {
      const f = new FuelPaceTracker();
      f.push(0, 80, false, 100);
      let rubber = 100;
      let age = 0;
      for (let i = 0; i < 20; i++) {
        const start = 80 - 7 * (i % 10);
        rubber -= 1.5;
        const stop = i % 10 === 9;
        const t = time(start, age);
        age += 1;
        if (stop && changeTyres) [rubber, age] = [100, 0];
        f.push(t, start - 7, true, rubber);
        // Plein fait pendant le tour d'arrêt : nouveau départ, comme en piste.
        if (stop) f.push(0, 80, false, rubber);
      }
      return f;
    };
    eq(track(true).count(), 20, "vingt tours propres");
    const kept = track(false).massPenalty(5000)!;
    const changed = track(true).massPenalty(5000)!;
    ok(Number.isFinite(kept) && Number.isFinite(changed), "écart d'essence chiffré dans les deux cas");
  }

  section("audit 22/12 — M-04, M-05 : usure de départ et feuille de relais");
  for (const track of ["Sebring International Raceway", "Circuit of the Americas", "Road Atlanta", "Long Beach", "Daytona", "Laguna Seca", "Watkins Glen"])
    ok(defaultWearPrior("LMGT3", "Medium", track, false) !== 1.4, `${track} : sévérité propre au circuit`);
  {
    const base = {
      raceS: 5000, startHour: 12, lapS: 100, stintLaps: 20, pitLossS: 50, drivers: ["A"], mode: "rotate" as const, perDriver: 1,
      tyreEvery: 1, maxDriveS: null, sun: null, fuelPerLap: 3, fuelCap: 80,
    };
    const laps = (p: ReturnType<typeof planStints>) => p!.stints.reduce((n, st) => n + st.laps, 0);
    const flat = planStints(base);
    const mass = planStints({ ...base, fuelSPerL: 0.05 });
    ok(laps(mass) >= laps(flat), "dernier relais plus léger : jamais moins de tours");
    eq(planStints({ ...base, fuelSPerL: null })!.stints.map((x) => x.laps), flat!.stints.map((x) => x.laps), "sans effet de masse : l'ancien calcul");
  }

  section("audit 22/12 — A-09 : peu de tours mesurés, on le dit");
  {
    const d = sampleLiveData(300);
    const lap = (n: number) => {
      engineer.fuelPace.reset();
      for (let i = 0; i <= n; i++) engineer.fuelPace.push(100, 80 - 3 * i, true);
      return String(answerIntent("fuel", d, tr, {} as never));
    };
    ok(lap(2).includes("spFewLaps"), "deux tours : réserve dite");
    ok(!lap(5).includes("spFewLaps"), "cinq tours : réponse nette");
    engineer.fuelPace.reset();
  }
}

function setups() {
  section("audit 22/12 — C-07, C-09, A-14 : sens des réglages");
  const rule = (id: string) => RULES.find((r) => r.id === id)!;
  const diff = compareByRules([
    { name: "SUSPENSION", params: [{ key: "Front3rdSpringSetting", value_a: "3", value_b: "6", comment_a: "100 N/mm", comment_b: "160 N/mm", is_diff: true }] },
  ] as never);
  ok((diff.changes[0]?.effects.uFast ?? 0) > 0, "3ᵉ élément avant plus raide : plus de sous-virage en rapide");
  eq([rule("frontPressure").axes.tyreTemp, rule("rearPressure").axes.tyreTemp], [undefined, undefined], "pression : aucune température annoncée");

  // Même effet physique : même signe. Essieu opposé : signe opposé.
  const same: [string, string, Axis][] = [
    ["front3rd", "frontRide", "uFast"], ["rear3rd", "rearRide", "uFast"], ["frontArb", "frontSprings", "uMid"], ["rearArb", "rearSprings", "uMid"],
    ["frontArb", "frontSprings", "uEntry"], ["rearArb", "rearSprings", "uExit"], ["rearArb", "rearSprings", "traction"], ["diffPower", "diffPump", "uExit"],
  ];
  for (const [a, b, ax] of same) ok(rule(a).axes[ax]! * rule(b).axes[ax]! > 0, `${a} et ${b} : même sens (${ax})`);
  const opposite: [string, string, Axis][] = [
    ["frontArb", "rearArb", "uMid"], ["frontSprings", "rearSprings", "uMid"], ["front3rd", "rear3rd", "uFast"], ["frontRide", "rearRide", "uFast"],
    ["frontWing", "rearWing", "uFast"], ["frontPressure", "rearPressure", "uMid"], ["frontCamber", "rearCamber", "uMid"], ["frontTrack", "rearTrack", "uMid"],
  ];
  for (const [a, b, ax] of opposite) ok(rule(a).axes[ax]! * rule(b).axes[ax]! < 0, `${a} et ${b} : sens opposés (${ax})`);

  // L'assistant et le comparateur ne se contredisent pas : chaque réglage conseillé contre le
  // sous-virage le réduit aussi selon les règles du comparateur, et l'inverse.
  const p = (key: string, value = "5") => ({ key, value, comment: null });
  const wheel = ["SpringSetting", "RideHeightSetting", "PackerSetting"].map((k) => p(k));
  const svm: SvmFile = {
    header: { vehicle_class: "Hypercar", upgrade_setting: "", veh_path: null },
    sections: [
      {
        name: "SUSPENSION",
        params: ["FrontAntiSwaySetting", "RearAntiSwaySetting", "Front3rdSpringSetting", "Rear3rdSpringSetting", "FWSetting", "RWSetting"].map((k) => p(k)),
      },
      {
        name: "CONTROLS",
        params: ["RearBrakeSetting", "DiffPowerSetting", "DiffCoastSetting", "DiffPreloadSetting", "TractionControlMapSetting", "WaterRadiatorSetting", "BrakeDuctSetting"].map((k) => p(k)),
      },
      ...["FRONTLEFT", "FRONTRIGHT", "REARLEFT", "REARRIGHT"].map((name) => ({ name, params: wheel })),
    ],
  };
  const AXIS: Record<Phase, Axis> = { entry: "uEntry", mid: "uMid", exit: "uExit" };
  const effect = (v: LeverValue, dir: number, axes: Axis[]) => {
    const r = ruleFor(v.section, v.key);
    if (!r) return 0;
    // Répartition (`frontShare`) : monter le cran va vers l'arrière, sens que lit aussi `measure`.
    return axes.reduce((s, a) => s + (r.axes[a] ?? 0), 0) * dir;
  };
  let checked = 0;
  for (const symptom of ["understeer", "oversteer"] as const)
    for (const phase of ["entry", "mid", "exit"] as Phase[])
      for (const regime of ["slow", "fast"] as Regime[])
        for (const rec of recommend(svm, symptom, phase, regime, null, 20)) {
          const e = effect(rec.values[0], rec.dir, regime === "fast" ? [AXIS[phase], "uFast"] : [AXIS[phase]]);
          checked++;
          ok(symptom === "understeer" ? e <= 0 : e >= 0, `${symptom} ${phase} ${regime} : ${rec.lever} ${rec.dir > 0 ? "+" : "−"} va dans le bon sens (${e})`);
        }
  ok(checked >= 40, `réglages comparés (${checked})`);

  section("audit 22/12 — A-04, A-05 : talonnage et vitesse de pointe");
  const levers = (s: "bottoming" | "topSpeed", r: Regime) => recommend(svm, s, "mid", r, null, 20).map((x) => x.lever as string);
  ok(["packers", "front3rd", "rear3rd"].every((l) => levers("bottoming", "fast").includes(l)), "talonnage : butées et 3ᵉ éléments proposés");
  ok(["radiator", "brakeDuct"].every((l) => levers("topSpeed", "fast").includes(l)), "vitesse de pointe : radiateur et écopes proposés");
  ok(levers("topSpeed", "fast")[0] === "rearWing", "l'aileron d'abord");
  ok(COOLING_LEVERS.has("radiator") && COOLING_LEVERS.has("brakeDuct"), "les deux déclenchent l'avertissement de température");
}

function coachKnowledge() {
  section("audit 22/12 — C-06, C-08, A-01 à A-03 : fiches données à l'IA");
  const bias = CARDS.find((c) => c.id === "brake_bias")!.detail;
  ok(/rear gets lighter[^.]*optimal bias drifts FORWARD/.test(bias), "moins de charge arrière : répartition vers l'avant");
  eq([lmuClassOf("GTE"), lmuClassOf("LMGT3"), lmuClassOf("LMP3")], ["gte", "gt3", "lmp3"], "GTE, LMGT3 et LMP3 : trois classes");
  ok(/NO ABS/.test(classExpertText("GTE")) && !/always present/.test(classExpertText("GTE")), "GTE : sans ABS");
  ok(/ABS and TC are always present/.test(classExpertText("LMGT3")), "LMGT3 : ABS et TC");
  ok(/LMP3/.test(classExpertText("LMP3")), "LMP3 : une fiche");
  ok(/NO ABS/.test(buildBrakingGuideText({ track: "Monza", carClass: "GTE" })), "repères de freinage GTE : l'absence d'ABS est dite");
  for (const t of ["Silverstone", "Circuit de Barcelona-Catalunya", "Circuit Paul Ricard", "Daytona", "Laguna Seca", "Watkins Glen"])
    ok(trackSetupText(t).length > 80, `${t} : une fiche`);
  ok(/Do NOT claim it warms or cools the tyre/.test(SETUP_DOCTRINE_TEXT), "C-09 : la pression ne dit rien de la température");
  for (const l of ["fr", "en", "es", "de", "it", "pt", "nl", "pl", "ru"])
    ok(systemPrompt(l).split("\n").some((x) => /hypercar|гиперкар/i.test(x) && /LMGT3/.test(x) && /[=]/.test(x)), `${l} : énergie virtuelle, LMGT3 compris (M-08)`);
}

function coachContext() {
  section("audit 22/12 — C-10, C-11 : contexte en direct");
  {
    const d = sampleLiveData(300);
    d.session!.max_laps = 2147483647;
    ok(!buildLiveContext(d).includes("2147483647"), "« pas de limite de tours » n'est pas un nombre de tours");
    d.session!.session = 5;
    ok(/^Timed session,/m.test(buildLiveContext(d)), "qualification : séance, pas course");
    Object.assign(d.weather!, { rain: 0, path_wetness_avg: 0.6, path_wetness_max: 0.8 });
    ok(buildLiveContext(d).includes("Racing line wetness 60% (wettest point 80%)"), "piste mouillée sans pluie : dite");
  }

  section("audit 22/12 — C-12 : tours marquants d'une longue course");
  {
    const laps = Array.from({ length: 130 }, (_, i) => ({ lap_num: i + 1, lap_time: i === 70 ? 140 : 100 + (i % 7) * 0.1, is_pit: i === 40 || i === 85, is_valid: true })) as LapRow[];
    const n = notableLaps(laps).map((l) => l.lap_num);
    ok(n.length <= 24, "table bornée");
    ok([1, 41, 71, 86, 130].every((x) => n.includes(x)), "début, arrêts, incident et arrivée présents");
    eq(notableLaps(laps.slice(0, 20)).length, 20, "course courte : tous les tours");
  }

  section("audit 22/12 — C-13 : contexte trop long");
  {
    eq([contextLimit(getProvider("anthropic")), contextLimit(getProvider("ollama")), contextLimit(null)], [CONTEXT_MAX_CHARS_LARGE, CONTEXT_MAX_CHARS, CONTEXT_MAX_CHARS], "plafond par fournisseur");
    const text = `# Race\n## Video lap guide\n${"v".repeat(20000)}\n## Telemetry\nkey data\n## Events\n${"e".repeat(8000)}`;
    const out = capContext(text);
    ok(out.length <= CONTEXT_MAX_CHARS && out.includes("key data") && !out.includes("vvv"), "la vidéo part, la télémétrie reste");
    ok(/Sections left out/.test(out) && !/omis/.test(out), "coupure dite, en anglais");
    eq(capContext("court"), "court", "contexte court : intact");
  }

  section("audit 22/12 — C-15, A-06 : températures de pneus");
  {
    const hotRear = (t: number): LiveData => {
      const d = sampleLiveData(300);
      d.session!.session_time = t;
      d.telemetry!.speed_kmh = 180;
      const temps = [80, 80, 92, 92];
      d.telemetry!.wheels.forEach((w, i) => {
        // Bord intérieur 15 °C plus chaud à l'avant (droite de la roue gauche, gauche de la droite).
        const edge = i === 0 ? [73, 80, 88] : i === 1 ? [88, 80, 73] : [92, 92, 92];
        Object.assign(w, { temp: temps[i], temp3: edge });
      });
      return d;
    };
    const one = buildTyreInsights(hotRear(0));
    ok(!/oversteer|camber/i.test(one.replace(/[^.]*do not conclude[^.]*\.?/i, "")), "un seul relevé : aucune conclusion");
    const avg = new TyreTempAverage();
    for (let t = 0; t <= 90; t++) avg.push(hotRear(t));
    const mean = avg.value()!;
    ok(mean.spanS >= 60, "moyenne sur une minute au moins");
    approx(innerOuter(mean.temp3, "front")!, 15, 1e-6, "écart intérieur / extérieur, essieu avant");
    const text = buildTyreInsights(hotRear(91), mean);
    ok(/rear axle hotter/.test(text) && !/oversteer tendency/.test(text), "arrière plus chaud : dit, sans en faire un survirage");
    ok(/front: inner edge 15°C hotter/.test(text), "carrossage : piste donnée");
  }
}

function providers() {
  section("audit 22/12 — C-14, M-07, M-09, M-10 : appels aux fournisseurs");
  const [claude, openai, google] = ["anthropic", "openai", "google"].map((id) => getProvider(id)!);
  const kindOf = (f: () => unknown) => {
    try {
      f();
      return "ok";
    } catch (e) {
      return aiErrorKind(String(e)).kind;
    }
  };
  eq(kindOf(() => finishAnswer("", claude.parseStop!({ content: [], stop_reason: "refusal" }))), "refusal", "Claude : refus signalé");
  eq(kindOf(() => finishAnswer("", claude.parseStop!({ content: [], stop_reason: "max_tokens" }))), "empty", "Claude : réponse vide signalée");
  eq(kindOf(() => finishAnswer("", openai.parseStop!({ choices: [{ message: { refusal: "no" } }] }))), "refusal", "OpenAI : refus signalé");
  eq(kindOf(() => finishAnswer("", google.parseStop!({ promptFeedback: { blockReason: "SAFETY" } }))), "refusal", "Google : invite bloquée signalée");
  eq(claude.parseStop!({ stop_reason: "end_turn" }), null, "fin normale : rien");
  eq(finishAnswer("Rentre ce tour. Les pneus sont", { kind: "stop", reason: "max_tokens" }), "Rentre ce tour.", "texte coupé : arrêté à la dernière phrase entière");

  const msgs = [{ role: "system" as const, content: "S" }, { role: "user" as const, content: "Q" }];
  const voice = claude.buildBody(msgs, "claude-sonnet-5-6", 160) as { max_tokens: number; output_config?: { effort: string }; system: { cache_control?: unknown }[] };
  ok(voice.max_tokens >= 4096, "marge de réflexion élargie");
  eq(voice.output_config?.effort, "low", "radio : peu de réflexion");
  ok(!!voice.system[0].cache_control, "prompt système mis en cache");
  ok(!("output_config" in (claude.fallbackBody!(voice) as object)), "option refusée : relance sans elle");
  ok(!("output_config" in (claude.buildBody(msgs, "claude-haiku-4-5", 160) as object)), "ancien modèle : option non envoyée");
  eq(claude.fallbackModels.slice(0, 3).map((m) => m.id), ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"], "modèles de secours à jour");
}

function bench() {
  section("audit 22/12 — A-11 : juge des questions de référence");
  const by = (id: string) => BENCH_CASES.find((c) => c.id === id)!;
  const faults = (id: string, lang: "fr" | "en" | "es", answer: string) => judge(by(id), lang, answer, benchContext(by(id)));
  for (const c of BENCH_CASES) ok(BENCH_LANGS.every((l) => c.ask[l].length > 5), `${c.id} : posée dans toutes les langues`);
  eq(faults("fuelOk", "fr", "Oui, ça passe, tu as 1,7 tour de marge."), [], "bonne réponse : rien à redire");
  ok(faults("fuelOk", "fr", "Non, tu n'as pas assez d'essence.").includes("contraire aux données"), "contraire aux données : repéré");
  ok(faults("fuelOk", "fr", "Oui, ça passe, tu as 8,3 tours de marge.").some((f) => f.startsWith("number")), "chiffre inventé : repéré");
  ok(faults("fuelOk", "fr", "Yes, you have enough fuel to finish the race.").some((f) => f.startsWith("language")), "mauvaise langue : repérée");
  ok(faults("fuelOk", "en", `Yes, enough fuel. ${"Keep the pace steady and stay calm. ".repeat(12)}`).some((f) => f.startsWith("longueur")), "trop long : repéré");
  ok(faults("wetLine", "en", "Yes, go to slicks now.").includes("contraire aux données"), "slicks sur piste mouillée : repéré");
  eq(faults("wetLine", "en", "Not yet, the racing line is still 60% wet."), [], "piste encore mouillée : bonne réponse");
  ok(faults("damage", "fr", "Pas de dégâts, la voiture est intacte.").some((f) => f.startsWith("contradiction")), "dégâts niés : repéré");
  ok(faults("brakePads", "en", "You have 42 percent left.").includes("chiffre sur une donnée absente"), "donnée absente : aucun chiffre admis");
  eq(faults("brakePads", "en", "I don't have your brake pad wear, I can't tell you."), [], "donnée absente : le dire est juste");
  eq(faults("classPosition", "es", "Vas segundo en tu clase, P2."), [], "position de classe : juste");
}

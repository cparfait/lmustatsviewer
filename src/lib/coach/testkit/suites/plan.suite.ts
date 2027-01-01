/**
 * Suite « préparation et feuille de relais » : soleil sur les circuits, plan
 * des relais (rotation, équilibrage, épinglage, pneus, nuit) et programme
 * d'essais coché tout seul.
 */

import { section, ok, eq, approx } from "../assert";
import type { CareerRace, LiveData, SvmFile } from "@/lib/api";
import { EventDetector, eventsForSession } from "@/lib/liveEvents";
import { chooseEnergy, energyItem, energyNeed, energyOptions, EnergyWatch } from "@/lib/pitMenu";
import { parseJsonl, slimFrame, toJsonl, type RecordedFrame } from "@/lib/replay/format";
import { mmss, runBench } from "@/lib/replay/bench";
import { filterRaces, highlights, recurring, summarize } from "@/lib/career";
import { recommend, applyStep, nextVersionName, stepsFor } from "@/lib/setupAssistant";
import { trackSun, trackGeo, isNight } from "@/lib/racePlan/sun";
import { planStints, clock, fullStintLaps, hm, type PlanInput } from "@/lib/racePlan/stintPlan";
import { PrepTracker, emptyPrep, ready, isDone, mergeMeasures, LAP_AVG_MAX, fuelAtMult, WetStreak, wetRun, migratePrepMap, sessionMult, sheetWear, wearAtMult, type PrepState } from "@/lib/racePlan/prep";
import { planStop } from "@/lib/racePlan/stopPlan";
import type { PitMenuItem } from "@/lib/api";

const base: PlanInput = {
  raceS: 3600,
  startHour: 15,
  lapS: 100,
  stintLaps: 10,
  pitLossS: 50,
  drivers: ["A", "B"],
  mode: "rotate",
  perDriver: 1,
  tyreEvery: 2,
  maxDriveS: null,
  sun: null,
};

export function run(): void {
  section("plan.sun");
  {
    ok(trackGeo("Circuit de la Sarthe") != null && trackGeo("Autodromo Enzo e Dino Ferrari") != null, "circuits reconnus");
    eq(trackGeo("Nürburgring"), null, "circuit inconnu");
    // Le Mans mi-juin (heure d'été) : lever ≈ 6 h 05, coucher ≈ 22 h 05.
    const june = trackSun("Circuit de la Sarthe", new Date("2026-06-15T12:00:00Z"))!;
    ok(Math.abs(june.rise - 6.08) < 0.25 && Math.abs(june.set - 22.08) < 0.25, `Le Mans en juin — ${june.rise.toFixed(2)} / ${june.set.toFixed(2)}`);
    // Bahreïn fin novembre (pas d'heure d'été) : coucher ≈ 16 h 45.
    const bah = trackSun("Bahrain International Circuit", new Date("2026-11-28T12:00:00Z"))!;
    ok(Math.abs(bah.set - 16.75) < 0.25, `Bahreïn en novembre — ${bah.set.toFixed(2)}`);
    ok(isNight(23, june) && !isNight(12, june) && isNight(26, june), "nuit / jour (heures > 24 comprises)");
  }

  section("plan.stints — audit du 2026-12-19 (C-7, C-10)");
  {
    // C-7 : 90 L, 8,5 L/tour, 10 tours + formation = 93,5 L : le premier relais perd un tour.
    const f = planStints({ ...base, fuelPerLap: 8.5, fuelCap: 90, formationLap: true })!;
    eq(f.stints[0].laps, 9, "C-7 : formation comprise, 9 tours de course au premier relais");
    eq(planStints({ ...base, fuelPerLap: 8, fuelCap: 90, formationLap: true })!.stints[0].laps, 10, "C-7 : 88 L tiennent, relais entier");
    // C-10 : course de 2 150 s, relais de 1 000 s, arrêts de 100 s → drapeau pendant le 2e arrêt (2 100-2 200 s).
    const e = planStints({ ...base, raceS: 2150, pitLossS: 100 })!;
    eq(e.stints.filter((x) => x.last).length, 1, "C-10 : un relais marqué dernier");
    eq(e.stints[e.stints.length - 1].laps, 1, "C-10 : un tour pour passer le drapeau après l'arrêt");
  }

  section("plan.stints");
  {
    const p = planStints(base)!;
    eq(p.stints.map((s) => [s.startS, s.endS]), [[0, 1000], [1050, 2050], [2100, 3100], [3150, 3600]], "relais + perte au stand");
    eq(p.stops, 3, "3 arrêts");
    eq(p.stints[3].laps, 5, "dernier relais : jusqu'au premier passage après le temps");
    ok(p.stints[3].last && !p.stints[2].last, "dernier relais marqué");
    eq(p.stints.map((s) => s.driver), ["A", "B", "A", "B"], "rotation stricte");
    eq(p.stints.map((s) => s.newTyres), [false, false, true, false], "pneus tous les 2 relais");
    eq(planStints({ ...base, perDriver: 2 })!.stints.map((s) => s.driver), ["A", "A", "B", "B"], "doubles relais");
    eq(planStints({ ...base, pins: { 1: "A" } })!.stints[1].driver, "A", "relais épinglé");
    const bal = planStints({ ...base, mode: "balance", perDriver: 2, drivers: ["A", "B", "C"] })!;
    eq(bal.stints.map((s) => s.driver), ["A", "B", "C", "A"], "équilibrage : le moins chargé");
    const lim = planStints({ ...base, maxDriveS: 1500 })!;
    eq(lim.overLimit, ["A"], "temps de volant maximal dépassé signalé");
    const night = planStints({ ...base, startHour: 21, sun: { rise: 6, set: 21.4 } })!;
    // 21:00-21:16 avant le coucher (21:24) ; 21:17-21:34 à cheval, surtout de nuit ; ensuite nuit.
    eq(night.stints.map((s) => s.night), [false, true, true, true], "relais de nuit (plus de la moitié)");
    eq(planStints({ ...base, lapS: 0 }), null, "saisie incomplète : pas de plan");
    eq(clock(23.5, 3600), "00:30", "horloge qui passe minuit");
    eq(hm(7380), "2:03", "durée h:mm");
    eq(fullStintLaps(30, 0.05), 20, "relais à plein : l'énergie limite");
    eq(fullStintLaps(15, 0.05), 15, "relais à plein : le réservoir limite");
    eq(fullStintLaps(15, null), 15, "sans énergie virtuelle : le réservoir");
    eq(fullStintLaps(null, 0.04), 25, "sans mesure carburant : l'énergie");
    eq(fullStintLaps(null, null), null, "rien de connu");

    // Carburant par relais : tours + 1 tour de marge, plafonné au réservoir ; total sur la course.
    const fuelPlan = planStints({ ...base, fuelPerLap: 3, fuelCap: 32, energyPerLap: 0.05 })!;
    eq(fuelPlan.stints[0].fuelL, 32, "relais plein : plafonné au réservoir (11 tours × 3 L > 32 L)");
    eq(fuelPlan.stints[0].energy, 0.55, "énergie : (10 + 1) × 5 %");
    const lastStint = fuelPlan.stints[fuelPlan.stints.length - 1];
    eq(lastStint.fuelL, (lastStint.laps + 1) * 3, "dernier relais : juste de quoi finir + marge");
    eq(fuelPlan.totalLaps, fuelPlan.stints.reduce((a, s) => a + s.laps, 0), "tours estimés");
    eq(fuelPlan.fuelTotalL, fuelPlan.totalLaps * 3, "carburant total");
    eq(planStints(base)!.stints[0].fuelL, null, "sans conso : pas de carburant");
    const formation = planStints({ ...base, fuelPerLap: 3, fuelCap: 100, energyPerLap: 0.05, formationLap: true })!;
    ok(Math.abs((formation.stints[0].energy ?? 0) - 0.6) < 1e-9, "tour de formation : (10 + 1 + 1) × 5 % au 1er relais");
    eq(formation.stints[1].energy, 0.55, "relais suivants inchangés");
    eq(formation.fuelTotalL, (formation.totalLaps + 1) * 3, "total : un tour de plus");
  }

  section("plan.tyreLeft");
  {
    const left = (o: Partial<PlanInput>) => planStints({ ...base, ...o })!.stints.map((s) => s.tyreLeft);
    eq(left({}), [null, null, null, null], "usure inconnue : rien de prévu");
    const w = [3, 2, 1, 4];
    eq(left({ wearPerLap: w }), [[70, 80, 90, 60], [40, 60, 80, 20], [70, 80, 90, 60], [55, 70, 85, 40]], "pneus gardés : l'usure se cumule ; neufs tous les 2 relais");
    eq(left({ wearPerLap: w, tyreSets: { 1: "left", 2: "right", 3: "front" } }), [[70, 80, 90, 60], [70, 60, 90, 20], [40, 80, 80, 60], [85, 90, 75, 40]], "un côté ou un essieu : seules ces roues repartent à 100 %");
    eq(left({ wearPerLap: w, tyreSets: { 1: "rear" } })[1], [40, 60, 90, 60], "train arrière seul");
    eq(left({ wearPerLap: [12, 1, 1, 1] })[0]![0], 0, "jamais sous 0 %");
    const m = mergeMeasures(undefined, { wearPerLap: 1.5, wearWheels: [1.5, 1, 1.2, 0.9] });
    ok(mergeMeasures(m, { wearWheels: [1.5, 1, 1.2, 0.9] }) === m, "mêmes roues : pas d'écriture");
    eq(wearAtMult(m, 2), { perLap: 3, wheels: [3, 2, 2.4, 1.8] }, "essais x1 → course x2 : usure doublée");
    eq(wearAtMult(mergeMeasures(m, { wearPerLap: 1.8 }), 1).wheels, undefined, "roues plus anciennes que le pneu le plus usé : écartées");
    eq(wearAtMult(undefined, 2), {}, "rien de mesuré");
    eq(sheetWear(1.5, "1.5;1;1.2;0.9"), [1.5, 1, 1.2, 0.9], "les quatre roues mesurées");
    eq(sheetWear(2, "1.5;1;1.2;0.9"), [2, 2, 2, 2], "valeur tapée : la même partout");
    eq([sheetWear(null, ""), sheetWear(0, ""), sheetWear(NaN, "")], [null, null, null], "vide, nulle ou illisible");
  }

  section("plan.measures");
  {
    const m1 = mergeMeasures(undefined, { lapS: 100, bestS: 99, fuelPerLap: 3.2 });
    eq(m1, { lapS: 100, lapN: 1, bestS: 99, fuelPerLap: 3.2, fuelX1: true }, "première mesure (conso marquée x1)");
    const m2 = mergeMeasures(m1, { lapS: 102, bestS: 100, wearPerLap: 1.5 });
    eq([m2.lapS, m2.lapN, m2.bestS, m2.wearPerLap], [101, 2, 99, 1.5], "moyenne du rythme, meilleur tour au minimum");
    ok(mergeMeasures(m2, { fuelPerLap: 3.2, bestS: 105 }) === m2, "rien de neuf : même objet (pas d'écriture)");
    ok(mergeMeasures(m2, { lapS: 0, fuelPerLap: NaN }) === m2, "valeurs nulles ou illisibles ignorées");
    let avg = mergeMeasures(undefined, { lapS: 100 });
    for (let i = 0; i < 40; i++) avg = mergeMeasures(avg, { lapS: 110 });
    ok(avg.lapN === LAP_AVG_MAX && avg.lapS! > 109, "moyenne glissante : suit l'évolution du rythme");
  }

  section("plan.fuelMult");
  {
    eq([sessionMult(2), sessionMult(0), sessionMult(null), sessionMult(25), sessionMult(NaN)], [2, 1, 1, 1, 1], "multiplicateur lisible, sinon x1");
    const m = mergeMeasures(undefined, { fuelPerLap: 3, energyPerLap: 0.04 });
    eq(fuelAtMult(m, 2), { fuelPerLap: 6, energyPerLap: 0.08 }, "essais x1 → course x2 : conso doublée");
    eq(fuelAtMult(m, null), { fuelPerLap: 3, energyPerLap: 0.04 }, "multiplicateur inconnu : x1");
    eq(fuelAtMult({ energyPerLap: 0.3, fuelX1: true }, 5).energyPerLap, 1, "énergie plafonnée à 100 %/tour");
    eq(fuelAtMult({ fuelPerLap: 3 }, 2), {}, "valeur sans marque d'unité : ignorée");
    // Sec et pluie à part (D-137).
    const both = mergeMeasures(m, { fuelWetPerLap: 2.5, energyWetPerLap: 0.03 });
    eq([both.fuelPerLap, both.energyPerLap], [3, 0.04], "un tour sous la pluie ne touche pas la conso du sec");
    eq(fuelAtMult(both, 2, true), { fuelPerLap: 5, energyPerLap: 0.06 }, "conso sous la pluie, au multiplicateur de la séance");
    eq(fuelAtMult(m, 1, true), { fuelPerLap: undefined, energyPerLap: undefined }, "jamais mesurée sous la pluie : inconnue, pas celle du sec");
    const w = (wet: number, tyre: string) => wetRun({ weather: { path_wetness_avg: wet }, telemetry: { front_compound: tyre } } as unknown as LiveData);
    eq([w(0, "Medium"), w(0.3, "Medium"), w(0.05, "Wet")], [false, true, true], "pluie : piste mouillée, ou pneus pluie montés");
    const st = new WetStreak();
    eq([st.lap(false, false), st.lap(false, true)], [false, false], "premières conditions de la séance : rangées tout de suite");
    eq([st.lap(true, false), st.lap(true, true), st.lap(true, true)], [null, null, null], "la pluie arrive : la médiane mélange encore, rien n'est rangé");
    eq(st.lap(true, true), true, "trois tours mesurés sous la pluie : majorité de la médiane");
    eq([st.lap(false, true), st.lap(true, true)], [null, null], "va-et-vient : on attend de nouveau");
    const legacy: Record<string, PrepState> = {
      "Spa::A": { ...emptyPrep(), fuel: 3, m: { fuelPerLap: 6, energyPerLap: 0.08, wearPerLap: 1.2, lapS: 130 } },
      "Spa::B": { ...emptyPrep(), m: { fuelPerLap: 3, fuelX1: true } },
      "Spa::C": emptyPrep(),
    };
    const mig = migratePrepMap(legacy);
    eq(mig["Spa::A"].m, { wearPerLap: 1.2, lapS: 130 }, "ancienne conso (multiplicateur inconnu) oubliée, le reste gardé");
    eq(mig["Spa::A"].fuel, 3, "progression gardée");
    ok(mig["Spa::B"] === legacy["Spa::B"] && mig["Spa::C"] === legacy["Spa::C"], "valeurs x1 et états vides inchangés");
  }

  section("plan.stop");
  {
    const stint = { index: 1, driver: "A", startS: 0, endS: 1000, laps: 10, newTyres: true, night: false, last: false, fuelL: 33, energy: 0.55 };
    const veMenu: PitMenuItem[] = [
      { name: "VIRTUAL ENERGY:", current: 0, options: ["No Change", "40% 8.1 laps", "60% 12.1 laps", "100% 20.2 laps"] },
      { name: "TIRES:", current: 0, options: ["No Change", "Medium", "Hard", "Wet"] },
    ];
    eq(planStop(veMenu, stint, 5), {
      changes: [{ name: "VIRTUAL ENERGY:", index: 2, label: "60% 12.1 laps" }, { name: "TIRES:", index: 1, label: "Medium" }],
      missing: [],
    }, "énergie 55 % → 60 %, pneus neufs");
    const fuelMenu: PitMenuItem[] = [
      { name: "FUEL:", current: 0, options: ["+ 0.0L", "+ 10.0L", "+ 20.0L", "+ 30.0L"] },
      { name: "TIRES:", current: 1, options: ["No Change", "Medium"] },
    ];
    eq(planStop(fuelMenu, { ...stint, energy: null, newTyres: false }, 8).changes, [
      { name: "FUEL:", index: 3, label: "+ 30.0L" },
      { name: "TIRES:", index: 0, label: "No Change" },
    ], "ajout relatif : 33 L visés, 8 L à bord → +30 L ; on garde les pneus");
    eq(planStop([{ name: "TIRES:", current: 0, options: ["No Change", "Medium"] }], { ...stint, energy: null, fuelL: null }, 0).missing, ["fuel"], "conso inconnue : carburant non réglé");
  }

  section("setup.assistant");
  {
    const p = (key: string, value: string, comment: string | null = null) => ({ key, value, comment });
    const svm: SvmFile = {
      header: { vehicle_class: "GT3", upgrade_setting: "", veh_path: null },
      sections: [
        { name: "SUSPENSION", params: [p("FrontAntiSwaySetting", "4", "120 N/mm"), p("RearAntiSwaySetting", "0", "Detached"), p("FrontWingSetting", "2", "N/A")] },
        { name: "CONTROLS", params: [p("RearBrakeSetting", "30", "53.0:47.0")] },
        { name: "DRIVELINE", params: [p("DiffCoastSetting", "5")] },
        { name: "FRONTLEFT", params: [p("SpringSetting", "7")] },
        { name: "FRONTRIGHT", params: [p("SpringSetting", "7")] },
      ],
    };
    const r = recommend(svm, "understeer", "entry", "slow");
    eq(r.map((x) => [x.lever, x.dir]), [["frontArb", -1], ["diffCoast", -1], ["rearBrake", 1]], "sous-virage entrée lent : chaîne ordonnée, 3 au plus");
    eq(recommend(svm, "understeer", "entry", "fast").map((x) => x.lever).includes("frontWing"), false, "aileron figé (N/A) écarté");
    eq(recommend(svm, "frontLocking", "entry", "slow").map((x) => [x.lever, x.dir]), [["rearBrake", 1]], "blocage avant : répartition vers l'arrière");
    eq(recommend(svm, "brakeInstability", "entry", "slow")[0].dir, -1, "arrière instable : répartition vers l'avant");
    const ov = recommend(svm, "oversteer", "mid", "slow");
    ok(ov[ov.length - 1].lever === "rearArb" && ov[ov.length - 1].atLimit, "barre AR déjà à 0 : en butée, rangée en dernier");
    const withBounds = recommend(svm, "understeer", "mid", "slow", [{ key: "VM_FRONT_ANTISWAY", value: 4, min: 0, max: 8, text: "120 N/mm" }]);
    eq(withBounds[0].max, 7, "borne du jeu reprise (pont REST) : 8 crans = index 0 à 7");
    const springs = recommend(svm, "understeer", "entry", "slow", null, 4).find((x) => x.lever === "frontSprings")!;
    eq(applyStep(svm, springs), [
      { name: "FRONTLEFT", params: [{ key: "SpringSetting", value: "6", comment: null }] },
      { name: "FRONTRIGHT", params: [{ key: "SpringSetting", value: "6", comment: null }] },
    ], "un cran sur les deux roues de l'essieu");
    eq(applyStep(svm, springs, stepsFor("strong"))[0].params[0].value, "5", "gêne forte : deux crans");
    eq(stepsFor("light"), 1, "gêne légère : un cran (comme avant)");
    const medium = recommend(svm, "understeer", "entry", "medium", null, 4).map((x) => x.lever);
    ok(medium.length > 0 && new Set(medium).size === medium.length, "virages moyens : chaîne mêlée sans doublon");
    eq(medium[0], recommend(svm, "understeer", "entry", "slow")[0].lever, "virages moyens : commence par le levier des virages lents");
    eq(nextVersionName("Spa course V3"), "Spa course V4", "version suivante");
    eq(nextVersionName("Spa course"), "Spa course V2", "première version");
  }

  section("career");
  {
    const r = (i: number, o: Partial<CareerRace>): CareerRace => ({
      session_id: i, timestamp: Date.UTC(2026, 0, i) / 1000, track: "Spa", track_course: "Spa", online: true, car: "Oreca", car_class: "LMP2",
      position: 5, class_position: 3, grid_pos: 6, class_grid_pos: 4, class_size: 11, finish_status: "Finished Normally", best_lap: 130, laps: 30, pitstops: 1, vmax: 290, ...o,
    });
    const races = [r(1, { class_position: 1, class_grid_pos: 3 }), r(2, { class_position: 5, class_grid_pos: 2 }), r(3, { finish_status: "DNF" }), r(4, { online: false })];
    const s = summarize(races);
    ok(s.races === 4 && s.wins === 1 && s.podiums === 2, "victoires et podiums (courses terminées seulement)");
    approx(s.finishRate, 0.75, 1e-9, "taux d'arrivée");
    approx(s.gainedPerRace!, (2 + -3 + 1) / 3, 1e-9, "places gagnées en classe par course terminée");
    eq(s.best?.session_id, 1, "meilleur résultat");
    eq(filterRaces(races, { online: "offline", cls: "", from: null, to: null }).length, 1, "filtre hors ligne");
    eq(highlights(races)[0].kind, "win", "temps fort : la victoire d'abord");
    eq(recurring(races), null, "moins de 5 courses : pas de défaut récurrent");
    const dnfs = [1, 2, 3, 4, 5].map((i) => r(i, { finish_status: i <= 2 ? "DNF" : "Finished Normally" }));
    eq(recurring(dnfs)?.kind, "dnf", "40 % d'abandons : défaut récurrent");
  }

  section("live.events");
  {
    const det = new EventDetector();
    const surf = (n: number) => [0, 1, 2, 3].map((i) => ({ surface: i < n ? 2 : 0 }));
    const frame = (o: { impact?: number; limits?: number; off?: number; cls?: number; laps?: number; phase?: number; near?: { lat: number; lon: number }[] }) =>
      ({
        connected: true,
        paused: false,
        session: { track: "Spa", session: 10, session_time: 100, end_et: 3600, max_laps: 0, num_vehicles: 3, track_length: 7000, game_phase: o.phase ?? 5 },
        player: { total_laps: o.laps ?? 2 },
        telemetry: { last_impact_magnitude: o.impact ?? 0, wheels: surf(o.off ?? 0) },
        extended: { track_limits: o.limits ?? 0 },
        nearby: o.near ?? [],
        standings: [
          { driver: "Me", is_player: true, in_pits: false, vehicle_class: "GT3", class_position: o.cls ?? 3, total_laps: o.laps ?? 2, lap_dist: 1234 },
          { driver: "Bob", is_player: false, in_pits: false, vehicle_class: "GT3", class_position: (o.cls ?? 3) === 2 ? 3 : 2, total_laps: 2, lap_dist: 1200 },
          { driver: "Ann", is_player: false, in_pits: false, vehicle_class: "GT3", class_position: (o.cls ?? 3) === 3 ? 4 : 1, total_laps: 2, lap_dist: 1100 },
        ],
      }) as unknown as LiveData;
    eq(det.push(frame({}), 0).length, 0, "première trame : rien");
    eq(det.push(frame({ impact: 2500 }), 100).map((e) => [e.kind, e.lapDist]), [["contact", 1234]], "contact placé sur le tour");
    eq(det.push(frame({ impact: 2500, limits: 1 }), 200).map((e) => e.kind), ["trackLimits"], "limites de piste");
    eq(det.push(frame({ off: 2 }), 300).length, 0, "sortie : pas avant 0,5 s");
    eq(det.push(frame({ off: 2 }), 900).map((e) => e.kind), ["offTrack"], "sortie confirmée");
    const ov = det.push(frame({ cls: 2 }), 1000);
    eq(ov.map((e) => [e.kind, e.detail]), [["overtake", "Bob"]], "dépassement sur la voiture désormais derrière");
    for (let i = 0; i < 4; i++) det.push(frame({ cls: 2, near: [{ lat: 2, lon: 1 }] }), 2000 + i * 100);
    ok(det.push(frame({ cls: 2, near: [{ lat: 2, lon: 1 }] }), 2600).length === 0, "roue dans roue : une seule annonce");

    const st2 = new EventDetector();
    st2.push(frame({ cls: 6, laps: 0, phase: 3 }), 0);
    const s1 = st2.push(frame({ cls: 2, laps: 1 }), 1000);
    ok(s1.some((e) => e.kind === "start" && e.value === 4), "départ : 4 places gagnées");

    const evs = [{ kind: "contact", t: 0, track: "Spa", sessionStart: 1000, session: 10, lap: 3, lapDist: 10 }] as const;
    eq(eventsForSession([...evs], "Spa-Francorchamps", 1500, 3600, true).length, 1, "rattachement par circuit (inclusion)");
    eq(eventsForSession([...evs], "Spa", 9000, 3600, true).length, 0, "trop loin dans le temps");
    eq(eventsForSession([...evs], "Spa", 1500, 3600, false).length, 0, "autre type de séance");
  }

  section("pit.menu");
  {
    const menu = [
      { name: "VIRTUAL ENERGY:", current: 0, options: ["No Change", "40% 8.1 laps", "50% 10.1 laps", "60% (12.1 laps)", "100% 20.2 laps"] },
      { name: "TIRES:", current: 0, options: ["No Change", "Medium"] },
    ];
    const item = energyItem(menu)!;
    eq(energyOptions(item).map((o) => [o.index, o.frac]), [[1, 0.4], [2, 0.5], [3, 0.6], [4, 1]], "options lues au pourcentage");
    approx(energyNeed(9, 0.05)!, 0.475, 1e-9, "besoin : 9 tours + ½ à 5 %/tour");
    eq(chooseEnergy(energyOptions(item), 0.475)?.index, 2, "plus petite option qui couvre (50 %)");
    eq(chooseEnergy(energyOptions(item), 1)?.index, 4, "plein");
    eq(energyNeed(30, 0.05), 1, "plus d'un relais : le plein");
    eq(energyItem([menu[1]]), null, "voiture sans énergie virtuelle");
    // Énergie automatique : geste du pilote vu avant toute écriture, échec jamais pris pour un geste.
    const w = new EnergyWatch();
    eq(w.read(2), false, "première lecture : référence");
    eq(w.read(2), false, "valeur inchangée");
    eq(w.read(4), true, "changée avant toute écriture de l'app : le pilote");
    const w2 = new EnergyWatch();
    w2.read(2);
    w2.written(3);
    eq(w2.read(3), false, "notre écriture confirmée n'est pas un geste");
    eq(w2.read(1), true, "changée après notre écriture : le pilote");
    const w3 = new EnergyWatch();
    w3.read(2);
    w3.unconfirmed();
    eq(w3.read(3), false, "écriture non confirmée puis appliquée : pas un geste");
    eq(w3.read(3), false, "valeur stable ensuite");
    w3.reset();
    eq(w3.read(1), false, "après un arrêt : nouvelle référence");
  }

  section("replay.bench");
  {
    const fr = (t: number, laps: number, impact: number) =>
      ({
        t,
        d: {
          connected: true, paused: false,
          session: { track: "Spa", session: 10, session_time: t / 1000, end_et: 3600, max_laps: 0, num_vehicles: 1, track_length: 7000, game_phase: 5 },
          player: { total_laps: laps },
          telemetry: { last_impact_magnitude: impact, wheels: [], front_compound: "Medium", rear_compound: "Medium" },
          extended: { track_limits: 0 },
          weather: { path_wetness_avg: 0, rain: 0 },
          standings: [{ driver: "Me", is_player: true, in_pits: false, vehicle_class: "GT3", class_position: 2, total_laps: laps, lap_dist: 800, num_pitstops: 0 }],
        },
      }) as unknown as RecordedFrame;
    const frames = [fr(0, 1, 0), fr(500, 1, 0), fr(1000, 1, 3000), fr(1500, 2, 3000)];
    const text = toJsonl(frames);
    eq(parseJsonl(text).length, 4, "aller-retour JSON Lines");
    const r = runBench(parseJsonl(text));
    ok(r.lines.some((l) => l.source === "events" && l.text.startsWith("contact")), `contact retrouvé au rejeu — ${JSON.stringify(r.lines)}`);
    eq(r.durationMs, 1500, "durée couverte");
    eq(mmss(61000), "01:01", "horodatage mm:ss");
    eq(slimFrame({ track_points: [[1, 2]], track_dists: [1], rest: {} } as unknown as LiveData).track_points, [], "trame allégée");
  }

  section("plan.prep");
  {
    const tr = new PrepTracker();
    let state: PrepState = emptyPrep();
    const frame = (laps: number, last: number, o: { inPits?: boolean; stops?: number; fuel?: number; wet?: number } = {}) =>
      ({
        connected: true,
        paused: false,
        session: { track: "Spa", session: 1, session_time: 0, end_et: 0, max_laps: 0, num_vehicles: 1, track_length: 7000, game_phase: 5 },
        player: { total_laps: laps, last_lap_time: last, best_lap_time: 100, num_pitstops: o.stops ?? 0 },
        telemetry: { fuel: o.fuel ?? 90, fuel_capacity: 100, fuel_consumption: 3 },
        weather: { path_wetness_avg: o.wet ?? 0 },
        standings: [{ is_player: true, in_pits: o.inPits ?? false, vehicle_class: "GT3" }],
      }) as unknown as LiveData;
    const push = (d: LiveData, x = { pitLossKnown: false, warmupKnown: false, wearKnown: false }) => {
      state = tr.push(d, state, x) ?? state;
    };
    push(frame(0, 0, { inPits: true }));
    push(frame(0, 0, { fuel: 90 })); // sortie des stands, plein à 90 %
    push(frame(1, 130)); // tour de sortie : pas propre
    eq(state.pace, 0, "tour de sortie ignoré");
    for (let l = 2; l <= 4; l++) push(frame(l, 101));
    eq(state.pace, 3, "3 tours propres");
    ok(isDone(state, "pace") && isDone(state, "fuel") && isDone(state, "fullTank"), "rythme, conso, plein faits");
    push(frame(5, 110)); // tour lent : relais long remis à zéro
    eq(state.longRun, 3, "relais long : meilleur série gardée");
    ok(!ready(state), "perte au stand et usure manquent");
    push(frame(5, 110), { pitLossKnown: true, warmupKnown: false, wearKnown: true });
    ok(ready(state), "prêt une fois perte au stand et usure connues");
    const dryFuel = state.fuel;
    for (let l = 6; l <= 9; l++) push(frame(l, 101, { wet: 0.5 }));
    eq(state.fuel, dryFuel, "tours sous la pluie : la conso du sec n'avance pas");
    ok(state.wet >= 3, "… ils comptent dans « rythme sur piste mouillée »");
  }
}

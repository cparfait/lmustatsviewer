/**
 * Suite « Analyses de séance » : dégradation corrigée du carburant et falaise, cause des
 * tête-à-queue, contrôle d'arrêt, duel par zones, virages face au plateau, lieux de
 * dépassement, durée d'arrêt modélisée, usure a priori, fin de pluie, plateforme aéro.
 */

import { section, eq, ok, approx } from "../assert";
import type { LiveStanding } from "@/lib/api";
import { analyzeStint, type DegLap } from "@/lib/insights/degradation";
import { SpinCauseDetector, type SpinSample } from "@/lib/insights/spinCause";
import { expectedChanges, judgeStop, StopChecker } from "@/lib/insights/stopCheck";
import { DuelZones, closestClassRival } from "@/lib/insights/duelZones";
import { FieldRanks, measurePass } from "@/lib/insights/fieldRanks";
import { OvertakeWatch, topSpots } from "@/lib/insights/overtakes";
import { insightsContext } from "@/lib/insights/context";
import { fitStopModel, predictStop, litresFromText, addSample, rulesModel, rulesStop } from "@/lib/racePlan/stopTime";
import { planStints, type PlanInput } from "@/lib/racePlan/stintPlan";
import { fuseWear } from "@/lib/engineer/tyres";
import { rainEnd, fromGameNodes, type WetNode } from "@/lib/engineer/forecast";
import { ChassisRecorder, type ChassisSample } from "@/lib/chassis/measure";

const car = (o: Partial<LiveStanding>): LiveStanding =>
  ({
    id: 0,
    driver: "X",
    vehicle_class: "GT3",
    is_player: false,
    in_pits: false,
    lap_dist: 0,
    total_laps: 0,
    laps_behind_leader: 0,
    time_behind_leader: 0,
    ...o,
  }) as unknown as LiveStanding;

function spinRun(pedal: (t: number) => { throttle: number; brake: number }): string | null {
  const d = new SpinCauseDetector();
  let cause: string | null = null;
  for (let i = 0; i <= 80; i++) {
    const t = i * 0.05;
    // Glisse dès 2,5 s, tête-à-queue (> 50°) à 3,5 s.
    const slip = t < 2.5 ? 2 : t < 3.5 ? 10 + (t - 2.5) * 30 : 60;
    const s: SpinSample = { t, slip, speed: 140, gear: 4, lap: 3, dist: 800 + i, ...pedal(t) };
    const ev = d.feed(s);
    if (ev) cause = ev.cause;
  }
  return cause;
}

export function run(): void {
  section("Analyses — dégradation corrigée du carburant");
  {
    // 10 tours : 100 s + 0,05 s/tour de pneus, carburant qui baisse de 3 L/tour (gain 0,066 s/tour).
    const laps: DegLap[] = Array.from({ length: 10 }, (_, i) => ({
      lap: i + 1,
      time: 100 + 0.05 * i - 0.022 * 3 * i,
      fuel: 60 - 3 * i,
      pit: false,
    }));
    const r = analyzeStint(laps);
    ok(r.reliable, "assez de tours propres");
    approx(r.rate ?? 0, 0.05, 0.002, "pente pneus seule, poids d'essence déduit");
    eq(r.cliffLap, null, "pas de falaise");
    // Falaise : +1 s sur les 3 derniers tours.
    const cliff = laps.map((l, i) => (i >= 7 ? { ...l, time: l.time + 1 } : l));
    const rc = analyzeStint(cliff);
    eq(rc.cliffLap, 8, "falaise au tour 8");
    ok((rc.cliffLossS ?? 0) >= 0.6, "perte de la falaise mesurée");
    // Pic isolé (trafic) ignoré.
    const spike = laps.map((l, i) => (i === 4 ? { ...l, time: l.time + 3 } : l));
    eq(analyzeStint(spike).clean, 8, "tour de sortie et pic exclus");
  }

  section("Analyses — cause du tête-à-queue");
  eq(spinRun(() => ({ throttle: 0, brake: 0.6 })), "brake", "frein à l'amorce = au freinage");
  eq(spinRun((t) => ({ throttle: t < 2.2 ? 0.9 : 0.1, brake: 0 })), "lift", "gaz relâchés juste avant = lever de pied");
  eq(spinRun(() => ({ throttle: 0.9, brake: 0 })), "power", "pleins gaz = remise des gaz");
  eq(spinRun(() => ({ throttle: 0.2, brake: 0 })), "speed", "ni pédale ni levée = vitesse");

  section("Analyses — contrôle de l'arrêt");
  {
    const menu = [
      { name: "FL TIRE:", text: "Medium" },
      { name: "FR TIRE:", text: "Medium" },
      { name: "RL TIRE:", text: "No Change" },
      { name: "RR TIRE:", text: "No Change" },
    ];
    eq(expectedChanges(menu), [true, true, false, false], "pneus demandés par roue");
    eq(expectedChanges([{ name: "FRONT TIRES:", text: "Soft" }]), [true, true, null, null], "essieu avant");
    eq(judgeStop([60, 60, 60, 60], [100, 61, 60, 60], [true, true, false, false]), { missed: [1], changed: [0] }, "avant droit oublié");
    const c = new StopChecker();
    c.frame({ t: 0, inPits: false, wear: [60, 60, 60, 60], menu });
    c.frame({ t: 1, inPits: true, wear: [60, 60, 60, 60], menu });
    c.frame({ t: 30, inPits: false, wear: [100, 100, 60, 60], menu });
    eq(c.frame({ t: 34, inPits: false, wear: [100, 100, 60, 60], menu }), { missed: [], changed: [0, 1] }, "arrêt conforme");
  }

  section("Analyses — duel par zones");
  {
    const me = (lap: number, mini: number[]) => car({ id: 1, driver: "Moi", is_player: true, total_laps: lap, time_behind_leader: 1.0, mini });
    const riv = (mini: number[]) => car({ id: 2, driver: "Rival", total_laps: 0, time_behind_leader: 0.4, mini });
    eq(closestClassRival([me(0, []), riv([])])?.ahead, true, "rival devant à 0,6 s");
    const z = new DuelZones();
    z.update([me(0, [10, 10, 10]), riv([10, 10, 10])], 350);
    z.update([me(1, [10.3, 10, 9.9]), riv([10, 10, 10])], 350);
    const v = z.update([me(2, [10.3, 10, 9.8]), riv([10, 10, 10])], 350);
    eq(v?.lose?.zone, 0, "perd en zone 0");
    eq(v?.lose?.s, 0.3, "0,3 s perdues");
    eq(v?.gain?.zone, 2, "reprend en zone 2");
    eq(v?.lose?.dist, 175, "milieu de la zone");
  }

  section("Analyses — virages face au plateau");
  {
    // Passage mesuré : 60 m/s, ralentit à 20 m/s autour du sommet (500 m).
    const pts: { d: number; t: number; brake: number | null }[] = [];
    let t = 0;
    for (let d = 100; d <= 700; d += 10) {
      const v = d >= 380 && d <= 560 ? 20 : 60;
      pts.push({ d, t, brake: d >= 380 && d < 500 ? 0.8 : 0 });
      t += 10 / v;
    }
    const p = measurePass(pts, 200, 500, 600)!;
    ok(p != null, "passage mesuré");
    approx(p.vmin, 72, 1, "vitesse mini 72 km/h");
    ok(p.brakeM != null && p.brakeM >= 100 && p.brakeM <= 130, "freinage déduit de la vitesse ~120 m avant");
    eq(p.pedalM, 125, "freinage à la pédale (milieu du segment) 125 m avant");

    // Cinq voitures sur 3 tours de 1000 m, le pilote plus lent dans le virage.
    const fr = new FieldRanks();
    fr.setTrack([500], 1000);
    const vmin = [16, 20, 21, 22, 23];
    const pos = vmin.map(() => 0);
    let tt = 0;
    for (let step = 0; step < 6000; step++) {
      const dt = 0.01;
      tt += dt;
      vmin.forEach((vm, k) => {
        const d = pos[k] % 1000;
        pos[k] += (d >= 400 && d <= 560 ? vm : 60) * dt;
      });
      if (step % 20 === 0)
        fr.feed(
          vmin.map((_, k) => car({ id: k + 1, driver: `C${k}`, is_player: k === 0, lap_dist: pos[k] % 1000 })),
          tt,
        );
    }
    const r = fr.ranks("1");
    eq(r.length, 1, "un virage classé");
    eq(r[0]?.rank, 5, "pilote dernier sur 5");
    ok((r[0]?.lossS ?? 0) > 0.3, "temps perdu sur les plus rapides");
    ok((r[0]?.vminDelta ?? 0) < -10, "vitesse mini plus basse");
    eq(r[0]?.fromPedals, false, "sans pédales : déduit de la vitesse");
  }

  section("Analyses — lieux de dépassement");
  {
    const w = new OvertakeWatch();
    w.reset(1000);
    let me = 100;
    let other = 130;
    let made = 0;
    for (let i = 0; i < 20; i++) {
      me += 10;
      other += 7;
      made += w.feed([car({ id: 1, is_player: true, lap_dist: me }), car({ id: 2, lap_dist: other })]).filter((x) => x.made).length;
    }
    eq(made, 1, "un dépassement fait");
    eq(topSpots(w.map.sameClass, "made")[0]?.dist, 200, "dans la tranche des 200 m");
    // Écart physique : un retardataire de l'autre côté de la ligne ne compte pas comme dépassé.
    const w2 = new OvertakeWatch();
    w2.reset(1000);
    w2.feed([car({ id: 1, is_player: true, lap_dist: 990 }), car({ id: 2, lap_dist: 20, vehicle_class: "LMP2" })]);
    const out = w2.feed([car({ id: 1, is_player: true, lap_dist: 5 }), car({ id: 2, lap_dist: 25, vehicle_class: "LMP2" })]);
    eq(out.length, 0, "passage de la ligne sans dépassement");
  }

  section("Analyses — durée d'arrêt modélisée");
  {
    eq(litresFromText("45.0L"), 45, "litres lus");
    eq(litresFromText("+20 litres"), 20, "litres lus (mot)");
    const f = (l: number, ty: number) => 5 + 0.25 * l + 6 * ty;
    let s = addSample([], { litres: 0, tyres: 0, seconds: f(0, 0) });
    s = addSample(s, { litres: 40, tyres: 0, seconds: f(40, 0) });
    s = addSample(s, { litres: 40, tyres: 4, seconds: f(40, 4) });
    s = addSample(s, { litres: 80, tyres: 2, seconds: f(80, 2) });
    eq(addSample(s, s[s.length - 1]).length, 4, "mesure identique ignorée");
    const m = fitStopModel(s)!;
    approx(m.fixedS, 5, 0.1, "fixe");
    approx(m.perLitreS, 0.25, 0.005, "par litre");
    approx(m.perTyreS, 6, 0.1, "par pneu");
    approx(predictStop(m, 60, 4), 44, 0.5, "arrêt prédit");
    eq(fitStopModel(s.slice(0, 2)), null, "pas assez de mesures");
    // Règles du jeu (relevé Alpine LMH) : carburant et énergie se chevauchent, pneus s'ajoutent.
    const rules = { four_tyres_s: 12, two_tyres_s: 4.5, tyres_concurrent: false, fuel_rate: 4, fuel_insert_s: 1, fuel_concurrent: true, energy_rate: 0.025, energy_insert_s: 0, energy_concurrent: true };
    eq(rulesStop(rules, 40, 0), 11, "40 L à 4 L/s + 1 s");
    eq(rulesStop(rules, 40, 4), 23, "pneus ajoutés au carburant");
    eq(rulesStop(rules, 40, 2), 15.5, "2 pneus");
    eq(rulesStop(rules, 40, 4, 0.5), 32, "énergie 50 % (20 s) plus longue que le carburant : elle compte");
    eq(rulesStop(rules, 0, 0), 0, "arrêt sans rien");
    eq(predictStop(rulesModel(rules), 40, 4), 23, "le modèle à règles l'emporte sur les coefficients");
    const base: PlanInput = {
      raceS: 3600,
      startHour: 15,
      lapS: 100,
      stintLaps: 10,
      pitLossS: 50,
      drivers: ["A"],
      mode: "rotate",
      perDriver: 1,
      tyreEvery: 2,
      maxDriveS: null,
      sun: null,
      fuelPerLap: 3,
      fuelCap: 40,
    };
    const fixed = planStints(base)!;
    const modeled = planStints({ ...base, stopLoss: (l, ty) => 20 + predictStop(m, l, ty) })!;
    ok(modeled.stints[1].stopBeforeS != null && modeled.stints[1].stopBeforeS! > 20, "durée de l'arrêt avant le 2ᵉ relais");
    ok(modeled.stints[1].startS !== fixed.stints[1].startS, "le modèle change l'heure de départ du relais");
  }

  section("Analyses — usure a priori et fin de pluie");
  approx(fuseWear(2, null, 0)!, 2, 1e-9, "sans mesure : l'a priori");
  approx(fuseWear(2, 4, 4)!, 3, 1e-9, "4 tours : moitié-moitié");
  ok(fuseWear(2, 4, 40)! > 3.8, "beaucoup de tours : la mesure l'emporte");
  {
    const n = (rain: number): WetNode => ({ Humidity: 50, RainChance: rain, Sky: 6, Temperature: 20 });
    const nodes = [n(80), n(80), n(10), n(10), n(10)];
    const e = rainEnd(nodes, 0, 3600);
    ok(e != null && e.inS > 900 && e.inS < 1800, "fin de pluie au milieu de la séance");
    eq(rainEnd([n(10), n(10)], 0, 3600), null, "pas de pluie : pas de fin");
    const g = fromGameNodes([
      { rain_chance: 70, temperature: 20, sky: 2, humidity: 50 },
      { rain_chance: 70, temperature: 20, sky: 8, humidity: 50 },
    ]);
    eq(g.map((x) => x.RainChance), [0, 70], "ciel dégagé : pas de pluie");
  }

  section("Analyses — plateforme aéro, bosses, amortisseurs");
  {
    const rec = new ChassisRecorder();
    let t = 0;
    for (let lap = 1; lap <= 4; lap++) {
      for (let d = 0; d < 1000; d += 2) {
        const bump = d >= 600 && d < 604;
        const s: ChassisSample = {
          t,
          lap,
          dist: d,
          speed: 250,
          steer: 0,
          gLat: 0,
          bodySlip: 0,
          brake: 0,
          throttle: 1,
          slipFront: 0,
          slipRear: 0,
          ratio: [0, 0, 0, 0],
          ride: d === 500 ? [0.004, 0.005, 0.04, 0.04] : [0.02, 0.02, 0.05, 0.05],
          defl: bump ? [0.06 + (d - 600) * 0.003, 0.05, 0.05, 0.05] : [0.05, 0.05, 0.05, 0.05],
          surface: [0, 0, 0, 0],
          inPits: false,
        };
        rec.feed(s);
        t += 0.03;
      }
    }
    rec.feed({ ...({} as ChassisSample), t, lap: 5, dist: 0, speed: 100, steer: 0, gLat: 0, bodySlip: 0, brake: 0, throttle: 0, slipFront: 0, slipRear: 0, ratio: [0, 0, 0, 0], ride: [0.02, 0.02, 0.05, 0.05], defl: [0.05, 0.05, 0.05, 0.05], surface: [0, 0, 0, 0], inPits: false });
    const r = rec.report();
    ok(r.aero != null, "plateforme mesurée");
    eq(r.aero?.frontMinMm, 4, "hauteur mini avant 4 mm");
    eq(r.aero?.contactLaps, 4, "sous 6 mm à chaque tour");
    approx(r.aero?.rakeMm ?? 0, 30, 0.5, "rake 30 mm");
    ok(r.bumps.some((b) => b.axle === "front" && b.dist === 600), "bosse à l'avant vers 600 m");
    eq(r.dampers.length, 2, "histogramme des deux essieux");
    ok(r.symptoms.some((x) => x.symptom === "bottoming"), "talonnage déduit de la plateforme");
  }

  section("Analyses — talonnage : deux roues, hors vibreur");
  {
    const run = (ride: (d: number) => number[], surface: (d: number) => number[]) => {
      const rec = new ChassisRecorder();
      let t = 0;
      for (let lap = 1; lap <= 5; lap++) {
        for (let d = 0; d < 3000; d += 25) {
          rec.feed({ ...({} as ChassisSample), t, lap, dist: d, speed: 220, steer: 0, gLat: 0, bodySlip: 0, brake: 0, throttle: 1, slipFront: 0, slipRear: 0, ratio: [0, 0, 0, 0], ride: ride(d) as ChassisSample["ride"], defl: [0.05, 0.05, 0.05, 0.05], surface: surface(d) as ChassisSample["surface"], inPits: false });
          t += 0.03;
        }
      }
      return rec.report().bottoming;
    };
    const low = (d: number) => (d >= 1000 && d <= 1050 ? [0.002, 0.002, 0.04, 0.04] : [0.02, 0.02, 0.05, 0.05]);
    const oneLow = (d: number) => (d >= 1000 && d <= 1050 ? [0.002, 0.02, 0.04, 0.04] : [0.02, 0.02, 0.05, 0.05]);
    const flat = () => [0, 0, 0, 0];
    const kerbAt = (d: number) => (d >= 1000 && d <= 1050 ? [5, 0, 0, 0] : [0, 0, 0, 0]);
    ok(run(low, flat).some((z) => z.axle === "front"), "deux roues avant en butée : talonnage");
    eq(run(low, kerbAt).length, 0, "sur vibreur : pas de talonnage");
    eq(run(oneLow, flat).length, 0, "une seule roue basse : pas de talonnage");
  }

  section("Analyses — lacet au freinage, roue intérieure (à calibrer)");
  {
    const run = (f: (d: number) => Partial<ChassisSample>) => {
      const rec = new ChassisRecorder();
      let t = 0;
      for (let lap = 1; lap <= 5; lap++) {
        for (let d = 0; d < 3000; d += 25) {
          rec.feed({ ...({} as ChassisSample), t, lap, dist: d, speed: 150, steer: 0, gLat: 0, bodySlip: 0, brake: 0, throttle: 0, slipFront: 0, slipRear: 0, ratio: [0, 0, 0, 0], ride: [0.03, 0.03, 0.05, 0.05], defl: [0.05, 0.05, 0.05, 0.05], surface: [0, 0, 0, 0], inPits: false, ...f(d) });
          t += 0.03;
        }
      }
      return rec.report();
    };
    const yaw = run((d) => (d >= 1000 && d < 1100 ? { brake: 0.8, yawRate: 0.2 } : {}));
    ok((yaw.electronics?.yawBrakePerLap ?? 0) >= 1, "arrière qui se dérobe au freinage droit : compté");
    ok(yaw.symptoms.some((x) => x.symptom === "brakeInstability"), "→ freinage instable, sans blocage");
    const turning = run((d) => (d >= 1000 && d < 1100 ? { brake: 0.8, yawRate: 0.2, steer: 0.2 } : {}));
    eq(turning.electronics?.yawBrakePerLap ?? 0, 0, "lacet en virage : pas compté");
    const curve = run((d) => (d >= 1000 && d < 1100 ? { brake: 0.8, speed: 250, gLat: 0.7, yawRate: 0.12 } : {}));
    eq(curve.electronics?.yawBrakePerLap ?? 0, 0, "courbe rapide volant droit : le lacet de trajectoire est retiré");
    const inner = run((d) =>
      d >= 1000 && d < 1100
        ? { throttle: 1, speed: 120, gLat: 0.8, ratio: [0, 0, 0.2, 0.02] as ChassisSample["ratio"], defl: [0.05, 0.05, 0.02, 0.07] as ChassisSample["defl"] }
        : {},
    );
    ok((inner.electronics?.innerSpinsPerLap ?? 0) >= 1, "roue intérieure seule qui patine : comptée à part");
    eq(inner.electronics?.spinsPerLap ?? 0, 0, "… et retirée du patinage des deux roues");
  }

  section("Analyses — contexte du Coach IA");
  {
    const txt = insightsContext({
      combo: "",
      deg: { n: 10, clean: 8, reliable: true, rate: 0.05, rmse: 0.1, cliffLap: 8, cliffWear: null, cliffLossS: 0.9 },
      stint: 1,
      spins: [],
      stop: null,
      duel: { rival: "Rival", rivalId: 2, ahead: true, laps: 3, lose: { zone: 0, dist: 175, s: 0.3 }, gain: null },
      ranks: [],
      overtakes: { sameClass: {}, otherClass: {} },
      pedalsSeen: false,
    });
    ok(txt.includes("+0.050 s per lap"), "dégradation");
    ok(txt.includes("Cliff from lap 8"), "falaise");
    ok(txt.includes("loses 0.3 s around 175 m"), "duel");
  }
}

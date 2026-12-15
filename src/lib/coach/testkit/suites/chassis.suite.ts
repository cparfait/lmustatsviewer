/**
 * Suite « Châssis » : mesures en piste (équilibre, pilote ou setup, TC/ABS),
 * verdict d'un essai de réglage et décompte limiteur en entrée des stands.
 */

import { section, eq, ok } from "../assert";
import { ChassisRecorder, phaseOf, regimeOf, symptomsOf, type ChassisSample } from "@/lib/chassis/measure";
import { trialVerdict, outcomeOf, type LapRecord } from "@/lib/chassis/trial";
import { chassisContext } from "@/lib/chassis/context";
import { PitLimiterCountdown, timeToLine } from "@/lib/engineer/pitEntry";

function base(lap: number, dist: number, t: number): ChassisSample {
  return {
    t,
    lap,
    dist,
    speed: 150,
    steer: 0,
    gLat: 0,
    bodySlip: 0,
    brake: 0,
    throttle: 0.6,
    slipFront: 0,
    slipRear: 0,
    ratio: [0, 0, 0, 0],
    ride: [0.03, 0.03, 0.05, 0.05],
    defl: [0.05, 0.05, 0.05, 0.05],
    surface: [0, 0, 0, 0],
    inPits: false,
  };
}

/**
 * Un tour de 1000 m, un point tous les 2 m. Virage à 400–440 m : freinage dès 360 m,
 * braquage dans la zone. `diff` = dérive avant − arrière dans la zone ; `entry` = vitesse
 * au point de freinage.
 */
function lap(rec: ChassisRecorder, n: number, diff: number, entry: number, t0: number): number {
  let t = t0;
  for (let d = 0; d < 1000; d += 2) {
    const s = base(n, d, t);
    if (d >= 340 && d < 360) s.speed = entry;
    if (d >= 360 && d < 440) {
      s.brake = 0.4;
      s.throttle = 0;
      s.speed = d < 400 ? entry : 80;
    }
    if (d >= 400 && d < 440) {
      s.steer = 0.2;
      s.gLat = 1.0;
      s.slipFront = 2 + diff;
      s.slipRear = 2;
    }
    rec.feed(s);
    t += 0.05;
  }
  return t;
}

export function run(): void {
  section("Châssis — phase et type de virage");
  eq(phaseOf(0.3, 0), "entry", "frein > 0,1 = entrée");
  eq(phaseOf(0, 0.8), "exit", "gaz > 0,5 = sortie");
  eq(phaseOf(0, 0.2), "mid", "sinon milieu");
  eq(regimeOf(90), "slow", "< 110 km/h = lent");
  eq(regimeOf(140), "medium", "110–170 km/h = moyen");
  eq(regimeOf(200), "fast", "> 170 km/h = rapide");

  section("Châssis — sous-virage constant : le setup");
  {
    const rec = new ChassisRecorder();
    let t = 0;
    for (let n = 1; n <= 4; n++) t = lap(rec, n, 2, 100, t);
    rec.feed(base(5, 0, t));
    const r = rec.report();
    eq(r.laps, 4, "4 tours terminés");
    const z = r.zones.find((x) => x.dist === 400);
    ok(!!z, "zone 400 m trouvée");
    eq(z?.kind, "understeer", "avant qui glisse plus = sous-virage");
    eq(z?.phase, "entry", "en entrée (freinage)");
    eq(z?.regime, "slow", "virage lent (80 km/h)");
    eq(z?.severity, "strong", "écart de 2° = fort");
    eq(z?.driver, null, "défaut à chaque tour : setup");
    eq(r.style, "understeer", "tendance sous-vireuse");
    const s = r.symptoms.find((x) => x.symptom === "understeer");
    ok(!!s && s.phase === "entry" && s.driver === null, "symptôme prêt pour l'assistant");
    ok(chassisContext(r, null, { car: "BMW", track: "Spa" }).includes("understeer at 400 m"), "contexte du Coach IA");
  }

  section("Châssis — défaut seulement quand le pilote entre plus vite : le pilotage");
  {
    const rec = new ChassisRecorder();
    let t = 0;
    t = lap(rec, 1, 2, 110, t);
    t = lap(rec, 2, 0, 95, t);
    t = lap(rec, 3, 2, 110, t);
    t = lap(rec, 4, 0, 95, t);
    t = lap(rec, 5, 2, 110, t);
    rec.feed(base(6, 0, t));
    const z = rec.report().zones.find((x) => x.dist === 400);
    eq(z?.kind, "understeer", "sous-virage vu");
    eq(z?.driver, "entrySpeed", "seulement aux tours entrés 15 km/h plus vite");
    ok(!rec.report().symptoms.some((s) => s.symptom === "understeer" && !s.driver), "pas de réglage proposé pour ça");
  }

  section("Châssis — survirage et voiture neutre");
  {
    const rec = new ChassisRecorder();
    let t = 0;
    for (let n = 1; n <= 3; n++) t = lap(rec, n, -2, 100, t);
    rec.feed(base(4, 0, t));
    eq(rec.report().zones.find((x) => x.dist === 400)?.kind, "oversteer", "arrière qui glisse plus = survirage");
    const neutral = new ChassisRecorder();
    t = 0;
    for (let n = 1; n <= 3; n++) t = lap(neutral, n, 0.3, 100, t);
    neutral.feed(base(4, 0, t));
    eq(neutral.report().zones.length, 0, "écart de 0,3° : rien à signaler");
    eq(neutral.report().symptoms.length, 0, "aucun symptôme");
  }

  section("Châssis — TC/ABS : patinages et blocages par tour");
  {
    const rec = new ChassisRecorder();
    let t = 0;
    for (let n = 1; n <= 2; n++) {
      for (let k = 0; k < 4; k++) {
        const s = base(n, 100 + k * 2, (t += 0.05));
        s.ratio = [0, 0, 0.12, 0.12];
        rec.feed(s);
      }
      rec.feed(base(n, 120, (t += 0.05)));
      for (let k = 0; k < 3; k++) {
        const s = base(n, 300 + k * 2, (t += 0.05));
        s.brake = 0.6;
        s.throttle = 0;
        s.speed = 120;
        s.ratio = [-0.4, 0, 0, 0];
        rec.feed(s);
      }
      rec.feed(base(n, 320, (t += 0.05)));
    }
    rec.feed(base(3, 0, (t += 0.05)));
    const e = rec.report().electronics;
    eq(e?.spinsPerLap, 1, "1 patinage par tour");
    eq(e?.lockFrontPerLap, 1, "1 blocage avant par tour");
    eq(e?.lockRearPerLap, 0, "aucun blocage arrière");
    const brakes = (lf: number, lr: number, yaw = 0) =>
      symptomsOf([], { ...e!, spinsPerLap: 0, lockFrontPerLap: lf, lockRearPerLap: lr, yawBrakePerLap: yaw }, [], []).map((s) => s.symptom);
    ok(rec.report().symptoms.some((s) => s.symptom === "frontLocking"), "l'avant bloque → blocage avant");
    eq(brakes(0, 1), ["brakeInstability"], "l'arrière bloque → freinage instable");
    eq(brakes(1, 0, 2), ["brakeInstability"], "lacet dominant → freinage instable");
    eq(brakes(3, 2), ["wheelLocking"], "les deux essieux, un peu plus l'avant → pas de répartition");
    eq(brakes(0.4, 0), [], "trop rare : rien");
  }

  section("Châssis — verdict d'un essai de réglage");
  {
    const mk = (setup: string, times: number[], from: number): LapRecord[] =>
      times.map((time, i) => ({ lap: from + i, time, setup, clean: true }));
    const better = trialVerdict([...mk("a", [90.0, 90.1, 90.2], 1), ...mk("b", [89.9, 89.95, 90.0], 4)]);
    eq(better?.outcome, "better", "0,15 s plus rapide = mieux");
    eq(better?.from, "a", "depuis a");
    eq(better?.to, "b", "vers b");
    eq(trialVerdict([...mk("a", [90, 90, 90], 1), ...mk("b", [90.1, 90.1, 90.1], 4)])?.outcome, "same", "+0,1 s = pareil");
    eq(trialVerdict([...mk("a", [90, 90, 90], 1), ...mk("b", [90.3, 90.3, 90.3], 4)])?.outcome, "worse", "+0,3 s = pire");
    eq(trialVerdict([...mk("a", [90, 90, 90], 1), ...mk("b", [89, 89], 4)]), null, "moins de 3 tours après : pas de verdict");
    eq(trialVerdict(mk("a", [90, 90, 90, 90], 1)), null, "sans changement de setup : pas de verdict");
    const dirty = [...mk("a", [90, 90, 90], 1), ...mk("b", [89.5, 89.5, 89.5], 4), { lap: 7, time: 80, setup: "b", clean: false }];
    eq(trialVerdict(dirty)?.after, 89.5, "un tour sale ne compte pas");
    eq(outcomeOf(-0.05), "better", "seuil mieux 0,05 s");
    eq(outcomeOf(0.2), "worse", "seuil pire 0,2 s");
  }

  section("Stands — temps avant la ligne et décompte limiteur");
  {
    eq(timeToLine(100, 50, 0), 2, "sans freinage : distance / vitesse");
    ok(Math.abs(timeToLine(100, 50, 10) - 2.764) < 0.01, "freinage à 10 m/s² : plus long");
    ok(timeToLine(200, 50, 10) > timeToLine(100, 50, 10), "plus loin = plus long");
    const c = new PitLimiterCountdown();
    const marks: number[] = [];
    for (let d = 1000; d >= 0; d -= 2.5) {
      const m = c.update({ requested: true, inPits: false, limiter: false, lapDist: 3000 - d, speedMs: 50, decelMs2: 0, line: 3000, trackLength: 5000 });
      if (m) marks.push(m);
    }
    eq(marks.join(","), "3,2,1", "trois, deux, limiteur, une fois chacun");
    const c2 = new PitLimiterCountdown();
    const none = [400, 200, 100, 50].map((d) =>
      c2.update({ requested: true, inPits: false, limiter: true, lapDist: 3000 - d, speedMs: 50, decelMs2: 0, line: 3000, trackLength: 5000 }),
    );
    ok(none.every((m) => m === null), "limiteur déjà enclenché : silence");
    const c3 = new PitLimiterCountdown();
    eq(
      c3.update({ requested: false, inPits: false, limiter: false, lapDist: 2950, speedMs: 50, decelMs2: 0, line: 3000, trackLength: 5000 }),
      null,
      "arrêt non demandé : silence",
    );
  }
}

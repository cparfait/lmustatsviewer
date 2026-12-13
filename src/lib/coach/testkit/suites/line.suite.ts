/**
 * Suite « trajectoire et lever de pied » :
 *  - `line.ts` : intérieur lu sur la réf (sans connaître le sens de `path_lateral`),
 *    corde et marge de sortie, jugement (étalonnage, silence, confirmation, perte de
 *    temps, anti-répétition) ;
 *  - moteur : la réf capturée porte sa trajectoire, un tour qui manque la corde émet
 *    un `corner-line` avec l'écart ;
 *  - `liftMeasure.ts` : lever mesuré par virage, temps perdu, essence/énergie économisées.
 */

import { section, ok, eq } from "../assert";
import {
  createLineJudge,
  judgeLine,
  lineEndFor,
  measureLine,
  refCornerLine,
  refLinesFromMeta,
  type CornerLinePass,
  type LineSeries,
  type RefCornerLine,
} from "../../line";
import { createStintState, fuelAdvice } from "../../stint";
import {
  cheapestLift,
  createLiftMeasure,
  liftAdvice,
  liftResultFor,
  noteLiftFrame,
  recordLiftPass,
} from "../../liftMeasure";
import { neutralCtx, synthMeasurement, synthSession, DEFAULT_SYNTH } from "../synth";
import { refFromLapFrames, replayEngine } from "../replay";
import type { CoachFrame } from "../../frame";
import type { CornerLinePass as EnginePass } from "../../line";

const near = (a: number, b: number, tol = 0.25) => Math.abs(a - b) <= tol;

/**
 * Position latérale d'un virage à gauche « classique » (intérieur = +) : dehors
 * (−5 m) au freinage, `apexLat` à l'apex, `exitLat` au point de sortie, demi-largeur 6 m.
 */
function latProfile(apexes: number[], apexLat: number, exitLat: number): (d: number) => number {
  return (d) => {
    for (const a of apexes) {
      if (d >= a - 100 && d < a) return -5 + ((apexLat + 5) * (d - (a - 100))) / 100;
      if (d >= a && d < a + 40) return apexLat;
      if (d >= a + 40 && d < a + 140) return apexLat + ((exitLat - apexLat) * (d - (a + 40))) / 100;
      if (d >= a + 140 && d < a + 200) return exitLat;
    }
    return -5;
  };
}

function series(f: (d: number) => number, sign = 1, len = 2000, step = 4): LineSeries {
  const dist: number[] = [];
  const lat: number[] = [];
  const edge: number[] = [];
  for (let d = 0; d <= len; d += step) {
    const l = f(d) * sign;
    dist.push(d);
    lat.push(l);
    edge.push(l >= 0 ? 6 : -6);
  }
  return { dist, lat, edge };
}

function pass(over: Partial<CornerLinePass> & { apexIn?: number; exitOut?: number }): CornerLinePass {
  return {
    corner_uid: "c500",
    n: 4,
    lapNum: over.lapNum ?? 1,
    metrics: { apexIn: over.apexIn ?? 0.5, exitOut: over.exitOut ?? 0.5 },
    dt: over.dt === undefined ? 0.2 : over.dt,
    tainted: over.tainted ?? false,
    ctx: over.ctx ?? neutralCtx(),
  };
}

export function run(): void {
  section("trajectoire — mesure (line.ts)");
  {
    eq(lineEndFor(500, 560, null), 680, "zone de sortie : 150 m après la zone d'apex");
    eq(lineEndFor(500, 560, 650), 640, "…sans entrer dans le freinage suivant (10 m avant)");
    eq(lineEndFor(500, 520, 515), 530, "freinage suivant collé : au moins la zone d'apex");

    const g = { brakeDist: 400, apexDist: 500, lineEnd: 680 };
    const good = series(latProfile([500], 5.5, -5.5));
    const r = refCornerLine(good, g);
    ok(r != null && r.s === 1, "intérieur lu sur la réf (déplacement freinage → apex)");
    ok(r != null && near(r.a, 0.5) && near(r.x, 0.5) && near(r.wi, 6) && near(r.wo, 6), "corde à 0,5 m, sortie à 0,5 m du bord");

    // Sens de path_lateral inversé : même verdict, intérieur négatif.
    const flipped = refCornerLine(series(latProfile([500], 5.5, -5.5), -1), g);
    ok(flipped != null && flipped.s === -1 && near(flipped.a, 0.5) && near(flipped.x, 0.5), "sens inversé : mêmes distances");

    const wide = measureLine(series(latProfile([500], 2.5, -5.5)), g, 1, r ?? undefined);
    ok(near(wide.apexIn, 3.5), "corde manquée de 3 m mesurée");
    // Voiture restée côté intérieur en sortie : largeur extérieure reprise de la réf.
    const noExit = measureLine(series(latProfile([500], 5.5, 1)), g, 1, r ?? undefined);
    ok(near(noExit.exitOut, 7), "sortie restée à l'intérieur : marge = largeur extérieure de la réf + écart");

    eq(refCornerLine(series(() => 0.5), g), null, "pas de déplacement latéral : virage ignoré");
    const noData = series(latProfile([500], 5.5, -5.5));
    eq(refCornerLine({ ...noData, edge: noData.edge.map(() => 0) }, g), null, "bord de piste à 0 (donnée absente) : ignoré");

    const meta = JSON.stringify({ tcMap: 1, line: { c500: { ...r, a: null }, bad: { s: 0 } } });
    const parsed = refLinesFromMeta(meta);
    ok(parsed.c500?.s === 1 && Number.isNaN(parsed.c500.a) && near(parsed.c500.x, 0.5), "méta relue (corde inconnue = NaN)");
    ok(!parsed.bad && Object.keys(refLinesFromMeta("{}")).length === 0 && Object.keys(refLinesFromMeta("x")).length === 0, "méta absente/illisible : rien");
  }

  section("trajectoire — jugement (line.ts)");
  {
    const ref: RefCornerLine = { s: 1, wi: 6, wo: 6, a: 0.5, x: 0.5 };
    const cfg = { calibrationLaps: 5, level: "intermediate" as const };

    const st = createLineJudge();
    eq(judgeLine(st, pass({ lapNum: 1, apexIn: 3 }), ref, cfg), null, "1 passage fautif : rien");
    eq(judgeLine(st, pass({ lapNum: 2, apexIn: 3 }), ref, cfg), null, "2 passages : rien");
    const a3 = judgeLine(st, pass({ lapNum: 3, apexIn: 3.2 }), ref, cfg);
    ok(a3 != null && a3.kind === "line-apex" && a3.suffix === "vCornerMissedApex" && a3.vars.d === 3 && a3.vars.n === 4, "3 passages sur 4 : « corde manquée, 3 m »");
    eq(judgeLine(st, pass({ lapNum: 4, apexIn: 3 }), ref, cfg), null, "anti-répétition (5 tours)");
    eq(judgeLine(st, pass({ lapNum: 8, apexIn: 3 }), ref, cfg)?.kind, "line-apex", "redit après 5 tours");

    const calib = createLineJudge();
    for (let l = 1; l <= 4; l++) judgeLine(calib, pass({ lapNum: l, apexIn: 3 }), ref, { ...cfg, calibrationLaps: 2 });
    eq(judgeLine(calib, pass({ lapNum: 5, apexIn: 3 }), ref, { ...cfg, calibrationLaps: 2 }), null, "étalonnage : silence");

    const muted = createLineJudge();
    for (let l = 1; l <= 3; l++) judgeLine(muted, pass({ lapNum: l, apexIn: 3, ctx: neutralCtx({ yellow: true }) }), ref, cfg);
    for (let l = 4; l <= 5; l++) judgeLine(muted, pass({ lapNum: l, apexIn: 3, ctx: neutralCtx({ gapAheadEntry: 0.8 }) }), ref, cfg);
    eq(judgeLine(muted, pass({ lapNum: 6, apexIn: 3, ctx: neutralCtx({ wheelFlat: true }) }), ref, cfg), null, "jaune / trafic / crevaison : silence, rien compté");
    eq(muted.corners.size, 0, "passages muets non retenus");

    const fast = createLineJudge();
    for (let l = 1; l <= 3; l++) judgeLine(fast, pass({ lapNum: l, apexIn: 3, dt: -0.05 }), ref, cfg);
    eq(judgeLine(fast, pass({ lapNum: 4, apexIn: 3, dt: -0.05 }), ref, cfg), null, "plus rapide que la réf : pas de conseil");

    const looseRef: RefCornerLine = { ...ref, a: 2.5 };
    const loose = createLineJudge();
    for (let l = 1; l <= 3; l++) judgeLine(loose, pass({ lapNum: l, apexIn: 5 }), looseRef, cfg);
    eq(judgeLine(loose, pass({ lapNum: 4, apexIn: 5 }), looseRef, cfg), null, "la réf ne frôle pas la corde : rien à dire");

    const small = createLineJudge();
    for (let l = 1; l <= 4; l++) judgeLine(small, pass({ lapNum: l, apexIn: 1.6 }), ref, cfg);
    eq(judgeLine(small, pass({ lapNum: 5, apexIn: 1.6 }), ref, cfg), null, "écart sous le seuil (1,1 m) : rien");
    const f2 = createLineJudge();
    let got = null;
    for (let l = 1; l <= 3; l++) got = judgeLine(f2, pass({ lapNum: l, apexIn: 1.6 }), ref, { ...cfg, level: "fast" });
    eq(got?.vars.d, 1, "pilote rapide : seuil 1 m");

    const ex = createLineJudge();
    let e = null;
    for (let l = 1; l <= 3; l++) e = judgeLine(ex, pass({ lapNum: l, exitOut: 3.5 }), ref, cfg);
    ok(e != null && e.kind === "line-exit" && e.suffix === "vCornerExitUnused" && e.vars.d === 3, "sortie : « il te reste 3 m »");
    const both = createLineJudge();
    let b = null;
    for (let l = 1; l <= 3; l++) b = judgeLine(both, pass({ lapNum: l, apexIn: 3, exitOut: 3.5 }), ref, cfg);
    eq(b?.kind, "line-apex", "corde et sortie : la corde d'abord");
    const exitOnly = createLineJudge();
    for (let l = 1; l <= 3; l++) judgeLine(exitOnly, pass({ lapNum: l, exitOut: 2.3 }), ref, cfg);
    eq(judgeLine(exitOnly, pass({ lapNum: 4, exitOut: 2.3 }), ref, cfg), null, "sortie : 1,8 m sous le seuil (2 m)");
    eq(judgeLine(createLineJudge(), pass({ apexIn: 3 }), undefined, cfg), null, "virage sans trajectoire de réf : rien");
  }

  section("trajectoire — moteur (réf capturée, corner-line)");
  {
    const apexes = DEFAULT_SYNTH.corners.map((c) => c.dist);
    const withLat = (frames: CoachFrame[], f: (d: number) => number): CoachFrame[] =>
      frames.map((fr) => {
        const l = f(fr.dist);
        return { ...fr, lateral: l, trackEdge: l >= 0 ? 6 : -6 };
      });
    const ref = refFromLapFrames(withLat(synthSession(3), latProfile(apexes, 5.5, -5.5)));
    const lines = refLinesFromMeta(ref?.meta_json);
    eq(Object.keys(lines).length, apexes.length, "la réf capturée porte la trajectoire des virages qui se déplacent (les autres : ignorés)");
    ok(Object.values(lines).every((l) => l.s === 1 && l.a <= 1.5), "corde de la réf au plus près de l'intérieur");

    const bad = replayEngine(withLat(synthSession(3), latProfile(apexes, 2.5, -5.5)), ref);
    const evs = bad.events.filter((e): e is { type: "corner-line"; line: EnginePass } => e.type === "corner-line");
    ok(evs.length >= apexes.length * 2, "un corner-line par virage et par tour");
    ok(evs.every((e) => e.line.metrics.apexIn - lines[e.line.corner_uid].a > 2.5), "écart de corde ≈ 3 m mesuré");
    ok(evs.every((e) => e.line.dt != null), "temps vs réf mesuré jusqu'à la fin de la zone de sortie");

    const none = replayEngine(synthSession(3), ref);
    eq(none.events.filter((e) => e.type === "corner-line").length, 0, "sans donnée latérale : aucun événement");
    const noLat = refFromLapFrames(synthSession(3));
    ok(noLat != null && !("line" in JSON.parse(noLat.meta_json)), "réf sans donnée latérale : pas de clé line");
    const passed = bad.events.find((e) => e.type === "corner-passed");
    ok(passed?.type === "corner-passed" && passed.measurement.liftDist != null && passed.measurement.liftDist < 10, "lever avant freinage mesuré (synthèse : ~0 m)");
  }

  section("lever de pied mesuré (liftMeasure.ts)");
  {
    const st = createLiftMeasure();
    // 4 km à pleins gaz : 0,6 L/km d'essence, 0,1 %/100 m d'énergie.
    for (let d = 0; d <= 4000; d += 10) {
      noteLiftFrame(st, { dist: d, throttle: 100, fuel: 50 - d * 0.0006, energy: 0.8 - d * 0.00001, inPits: false });
    }
    noteLiftFrame(st, { dist: 4010, throttle: 100, fuel: 80, energy: 0.8, inPits: false }); // ravitaillement : ignoré
    const m = (lap: number, lift: number, dt: number, over = {}) =>
      synthMeasurement({ corner_uid: "c900", n: 5, lapNum: lap, liftDist: lift, dtVsRef: dt, ...over });
    for (let l = 1; l <= 3; l++) recordLiftPass(st, m(l, 5, 0));
    for (let l = 4; l <= 5; l++) recordLiftPass(st, m(l, 55, 0.1));
    eq(liftResultFor(st, "c900"), null, "2 passages levés : pas encore");
    recordLiftPass(st, m(6, 55, 0.12, { ctx: neutralCtx({ gapAheadEntry: 0.5 }) }));
    recordLiftPass(st, m(6, 55, 0.12, { ctx: neutralCtx({ yellow: true }) }));
    eq(liftResultFor(st, "c900"), null, "passages dans le trafic / sous jaune : ignorés");
    recordLiftPass(st, m(6, 55, 0.12));
    const r = liftResultFor(st, "c900");
    ok(r != null && near(r.extraM, 50, 0.01), "50 m levés en plus");
    ok(r != null && near(r.costS, 0.1, 0.001), "coût 0,1 s");
    ok(r != null && r.fuelL != null && near(r.fuelL, 0.03, 0.001), "essence : 50 m × 0,6 L/km = 0,03 L");
    ok(r != null && r.energyPct != null && near(r.energyPct, 0.05, 0.001), "énergie : 0,05 % par tour");
    const adv = liftAdvice(st, "c900");
    ok(adv != null && adv.kind === "lift-measure" && adv.suffix === "vStintLiftMeasuredEnergy", "voiture à énergie : annonce en énergie");
    eq(adv?.vars, { n: 5, d: 50, s: "0.1", f: "0.05" }, "« lever 50 m avant le 5 coûte 0,1 s et économise 0,05 % »");
    eq(liftAdvice(st, "c900"), null, "une seule annonce par virage");

    const fuelOnly = createLiftMeasure();
    for (let d = 0; d <= 4000; d += 10) noteLiftFrame(fuelOnly, { dist: d, throttle: 100, fuel: 50 - d * 0.003, energy: null, inPits: false });
    for (let l = 1; l <= 3; l++) recordLiftPass(fuelOnly, m(l, 0, 0));
    for (let l = 4; l <= 6; l++) recordLiftPass(fuelOnly, m(l, 70, 0.15));
    const fa = liftAdvice(fuelOnly, "c900");
    eq(fa?.suffix, "vStintLiftMeasured", "sans énergie virtuelle : en litres");
    eq(fa?.vars.f, "0.2", "70 m × 3 L/km = 0,2 L");

    const noWot = createLiftMeasure();
    for (let l = 1; l <= 3; l++) recordLiftPass(noWot, m(l, 5, 0));
    for (let l = 4; l <= 6; l++) recordLiftPass(noWot, m(l, 55, 0.1));
    eq(liftAdvice(noWot, "c900"), null, "consommation à pleins gaz pas encore mesurée : rien");
    ok(liftResultFor(noWot, "c900")?.fuelL === null, "…mais le temps perdu est connu");

    const chain = createLiftMeasure();
    for (let l = 1; l <= 8; l++) recordLiftPass(chain, m(l, 120 + l, 0));
    eq(liftResultFor(chain, "c900"), null, "enchaînement sans pleins gaz avant : pas de mesure");

    // Course : le virage le moins coûteux mesuré en essais est cité.
    const two = createLiftMeasure();
    for (let d = 0; d <= 4000; d += 10) noteLiftFrame(two, { dist: d, throttle: 100, fuel: 50 - d * 0.003, energy: null, inPits: false });
    const mk = (uid: string, n: number) => (lap: number, lift: number, dt: number) =>
      synthMeasurement({ corner_uid: uid, n, lapNum: lap, liftDist: lift, dtVsRef: dt });
    const c5 = mk("c900", 5), c9 = mk("c1700", 9);
    for (let l = 1; l <= 3; l++) { recordLiftPass(two, c5(l, 0, 0)); recordLiftPass(two, c9(l, 0, 0)); }
    for (let l = 4; l <= 6; l++) { recordLiftPass(two, c5(l, 50, 0.3)); recordLiftPass(two, c9(l, 60, 0.05)); }
    eq(cheapestLift(two, true), null, "énergie demandée, seule l'essence est mesurée : rien");
    const best = cheapestLift(two, false);
    eq(best?.n, 9, "virage 9 : moins de temps perdu pour plus d'essence");
    const race = fuelAdvice(createStintState(), { marginLaps: 0.5, lapNum: 1, onThrottle: true, best });
    eq(race?.suffix, "vStintLiftCoastWhere", "phrase qui cite le virage");
    eq(race?.vars, { n: 9, d: 60, s: "0.1" }, "« lève 60 m avant le 9, 0,1 s par tour » (dixième, réglage par défaut)");
    eq(fuelAdvice(createStintState(), { marginLaps: 0.5, lapNum: 1, onThrottle: true, energy: true, best })?.suffix, "vStintLiftCoastWhereEnergy", "énergie juste : variante énergie");
    eq(fuelAdvice(createStintState(), { marginLaps: 0.5, lapNum: 1, onThrottle: true, best: null })?.suffix, "vStintLiftCoast", "sans mesure : phrase générale");
  }
}

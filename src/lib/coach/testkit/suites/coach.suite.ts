/**
 * Suite « pipeline coach » (COACH-LIVE-SPEC.md §14.2/§14.3/§14.4) :
 *  - **Diagnostics** : mesures synthétiques → `diagnoseCorner` → un diagnostic
 *    précis (et un seul), calibration + confirmation, inhibiteurs, sous-seuil muet.
 *  - **Rejeu moteur** : tours de frames synthétiques → `stepCoach` → détection de
 *    virages + mesures avec réf ; **property tests** (bruit, frames dupliquées, shift)
 *    → détection inchangée.
 */

import { section, ok, eq } from "../assert";
import { createDiagState, diagnoseCorner } from "../../diagnostics";
import { createCoachVoiceState, isCalmWindow, unsayTip } from "../../voice";
import { createDrillState, recordDrillPass, setDrillTargets } from "../../drill";
import { nextCapMs } from "../../report";
import { createPredictiveState, setPredictiveTargets, stepPredictive } from "../../predictive";
import { windowsFromRef, type CoachWindow } from "../../windows";
import type { CoachRef } from "@/lib/api";
import { synthMeasurement, synthSession, noiseSpeed, duplicateFrames, shiftByOne } from "../synth";
import { replayEngine, refFromLapFrames } from "../replay";
import { limitsGainedOn } from "../../engine";
import { angleGap, conditionsFromMeta, diffConditions, rowPhraseKey } from "../../conditionsDiff";
import { createSilenceState, noteLap, noteVerdict } from "../../silence";
import { mutedTipCodes, parseMutedTips } from "../../tipFamilies";
import { createBrakeCueState, stepBrakeCue, CUE_STEP_S } from "@/lib/brakeCue";
import { serializeFramesJsonl, parseFramesJsonl } from "../record";

export function run(): void {
  section("coach — audit (freinage absent, Drill non jugé, objectif, conseil non dit)");
  {
    const cfg = { level: "fast" as const, calibrationLaps: 5 };
    const st = createDiagState();
    // Virage pris à fond : `brakeDist` = début de fenêtre, 150 m avant la réf.
    const flat = () => synthMeasurement({ brakeDist: 150, noBrake: true });
    diagnoseCorner(flat(), st, cfg);
    const r = diagnoseCorner(flat(), st, cfg);
    ok(!(r.kind === "diagnostic" && r.diag.code === "brake-timing"), "pas de freinage : jamais « freine 150 m plus tard »");

    // Conseil « blocage » coupé : jamais dit, et la cause suivante prend sa place.
    const code = (muted?: ReadonlySet<string>) => {
      const s = createDiagState();
      const m = () => synthMeasurement({ lockupProxy: true, wheelspinProxy: true });
      const d = diagnoseCorner(m(), s, { ...cfg, muted });
      return d.kind === "diagnostic" ? d.diag.code : d.kind;
    };
    eq(code(), "lockup", "blocage dit par défaut");
    eq(code(mutedTipCodes(["lockup"])), "wheelspin", "blocage coupé : le patinage est dit");
    eq(code(mutedTipCodes(["lockup", "wheelspin"])), "none", "les deux coupés : rien");
    eq(parseMutedTips('["line","x"]'), ["line"], "familles coupées : valeurs inconnues ignorées");
    eq(parseMutedTips("{"), [], "familles coupées : valeur abîmée");

    const calib = diagnoseCorner(synthMeasurement(), createDiagState(), { ...cfg, calibrationLaps: 1 });
    eq(calib.kind === "none" && calib.unjudged, "calibrating", "étalonnage : « pas jugé », pas « propre »");
    const d = createDrillState();
    setDrillTargets(d, [{ corner_uid: "c500", n: 3 }]);
    eq(recordDrillPass(d, synthMeasurement(), calib), null, "Drill : rien dit pendant l'étalonnage");
    // Erreur qui coûte du temps : sans perte, rien n'est à confirmer (audit du 28/12, A-3).
    const pend = diagnoseCorner(synthMeasurement({ brakeDist: 320, dtVsRef: 0.2 }), createDiagState(), cfg);
    eq(recordDrillPass(d, synthMeasurement(), pend), null, "Drill : erreur en attente de confirmation ≠ « propre »");

    eq(nextCapMs(109_000, [109_800, 111_000]), null, "meilleur tour sous le palier alien : pas d'objectif plus lent");
    eq(nextCapMs(112_000, [109_800, 111_000]), 111_000, "objectif = palier suivant sous le meilleur tour");

    // Conseil délivré puis retenu par l'interface : le coach l'oublie.
    const v = createCoachVoiceState();
    v.focus = { uid: "c500", n: 3, code: "brake-timing", sinceLap: 2, spokenCount: 1, passesSinceSpoken: 0, worstDt: 0, cleanStreak: 0, spokenAtLeastOnce: true, before: [0.1, 0.2], after: [] };
    v.lastByKey.set("c500|brake-timing", { lapNum: 2, magnitude: 20 });
    v.spokenThisLap = 1;
    unsayTip(v, { suffix: "x", vars: {}, kind: "brake-timing", corner: 3, corner_uid: "c500", magnitude: 20, unit: "m", sign: 1, positive: false, follow: true });
    ok(!v.focus.before && !v.focus.spokenAtLeastOnce && !v.lastByKey.size && v.spokenThisLap === 0, "conseil non dit : ni vérification, ni verdict, budget rendu");

    // Virage 1 freiné 80 m après la ligne : annonce avant la ligne, une seule fois.
    const p = createPredictiveState();
    const tg = (uid: string, n: number, brakeDist: number) => ({ corner_uid: uid, n, brakeDist, suffix: "vPredictName", vars: { name: "T" + n } });
    setPredictiveTargets(p, [tg("c80", 1, 80), tg("c2000", 2, 2000)], 2);
    const f = (dist: number, lapNum: number, trackLength?: number) => ({ dist, speed: 250, lapNum, inPits: false, trackLength });
    stepPredictive(p, f(1500, 1, 4000)); // T2 : rien encore
    eq(stepPredictive(p, f(1800, 1, 4000))?.corner, 2, "T2 annoncé avant son freinage");
    eq(stepPredictive(p, f(3700, 1, 4000)), null, "trop tôt pour T1");
    eq(stepPredictive(p, f(3800, 1, 4000))?.corner, 1, "T1 annoncé avant la ligne (≈ 290 m de marge à 250 km/h)");
    eq(stepPredictive(p, f(3900, 1, 4000)), null, "pas deux fois avant la ligne");
    eq(stepPredictive(p, f(10, 1, 4000)), null, "distance remise à zéro avant le tour : pas de doublon");
    eq(stepPredictive(p, f(20, 2, 4000)), null, "nouveau tour : T1 déjà annoncé");
    eq(stepPredictive(p, f(1800, 2, 4000))?.corner, 2, "T2 au tour suivant");
    const q = createPredictiveState();
    setPredictiveTargets(q, [tg("c80", 1, 80)], 1);
    eq(stepPredictive(q, f(3800, 1)), null, "longueur du tour inconnue : comportement d'avant");
    eq(stepPredictive(q, f(5, 2))?.corner, 1, "…le virage 1 reste annoncé après la ligne");
  }

  // ── Diagnostics (§14.3) : un décalage franc → un diagnostic précis ──
  section("diagnostics.brakeTiming");
  {
    const st = createDiagState();
    const cfg = { level: "fast" as const, calibrationLaps: 5 };
    // Mesure alignée sur la réf → jamais de diagnostic (calibration OK).
    ok(diagnoseCorner(synthMeasurement(), st, cfg).kind === "none", "aligned → none");
    ok(diagnoseCorner(synthMeasurement(), st, cfg).kind === "none", "aligned ×2 → none");

    // Décalage franc et constant du point de freinage (+20 m) → confirmé au 2ᵉ passage.
    const st2 = createDiagState();
    // Avec du temps perdu : sans perte, plus de conseil depuis l'audit du 28/12 (A-3).
    const late = () => synthMeasurement({ brakeDist: 320, dtVsRef: 0.2 }); // réf = 300
    const r1 = diagnoseCorner(late(), st2, cfg);
    ok(r1.kind === "none", "1er passage décalé → confirmation en attente");
    const r2 = diagnoseCorner(late(), st2, cfg);
    ok(r2.kind === "diagnostic" && r2.diag.code === "brake-timing", "2ᵉ passage → brake-timing");
  }

  section("diagnostics.calibration");
  {
    const st = createDiagState();
    // Avant 3 tours valides : aucun message même avec un gros écart (§7).
    const r = diagnoseCorner(synthMeasurement({ brakeDist: 340 }), st, { level: "fast", calibrationLaps: 1 });
    ok(r.kind === "none", "calibration < 3 → none");
  }

  section("diagnostics.mute");
  {
    const st = createDiagState();
    const cfg = { level: "fast" as const, calibrationLaps: 5 };
    // Trafic devant à l'entrée → virage muet (§6), pas de diagnostic malgré l'écart.
    const m = synthMeasurement({ brakeDist: 340, ctx: { ...synthMeasurement().ctx, gapAheadEntry: 0.5 } });
    ok(diagnoseCorner(m, st, cfg).kind === "muted", "traffic-ahead → muted");
    // Fenêtre taintée → muet.
    ok(diagnoseCorner(synthMeasurement({ tainted: true }), st, cfg).kind === "muted", "tainted → muted");
    // Sans réf → muet (no-ref).
    ok(diagnoseCorner(synthMeasurement({ hasRef: false }), st, cfg).kind === "muted", "no-ref → muted");
  }

  section("diagnostics.underThreshold");
  {
    const st = createDiagState();
    const cfg = { level: "fast" as const, calibrationLaps: 5 };
    // Écart de 2 m < plancher (5 m niveau fast) → aucun diagnostic, même répété.
    for (let i = 0; i < 4; i++) {
      ok(diagnoseCorner(synthMeasurement({ brakeDist: 302 }), st, cfg).kind === "none", "small offset → none");
    }
  }

  // ── Rejeu moteur (§14.2) : détection de virages sur un tour synthétique ──
  section("engine.detection");
  {
    const frames = synthSession(3);
    const { laps } = replayEngine(frames);
    const withCorners = laps.filter((l) => l.corners.length >= 2);
    ok(laps.length >= 2, "≥2 tours bouclés (3 tours générés)");
    ok(withCorners.length >= 1, "≥1 tour avec ≥2 virages détectés");
  }

  section("engine.suspectLaps (coupures de piste pendant le tour)");
  {
    eq(limitsGainedOn([0, 0, 1, 1, 2]), 2, "deux hausses");
    eq(limitsGainedOn([3, 3, 0, 1]), 1, "remise à zéro ignorée");
    eq(limitsGainedOn([]), 0, "vide");
    const frames = synthSession(3);
    const laps0 = replayEngine(frames).laps;
    // Une coupure au milieu de chaque tour bouclé.
    const cut = frames.map((f) => ({ ...f, trackLimits: f.dist > 800 ? 1 : 0 }));
    const lax = replayEngine(cut).laps;
    const strict = replayEngine(cut, null, { strictLimits: true }).laps;
    ok(lax.some((l) => !l.eligibility.limitsOk), "tour marqué suspect");
    eq(
      lax.map((l) => l.eligibility.eligible),
      laps0.map((l) => l.eligibility.eligible),
      "réglage coupé : éligibilité inchangée",
    );
    ok(
      strict.every((l) => l.eligibility.limitsOk || !l.eligibility.eligible),
      "réglage actif : un tour suspect n'est jamais référence",
    );
  }

  section("engine.gameInvalidated (tour annulé par le jeu)");
  {
    const frames = synthSession(3);
    // Le jeu annule le tour à mi-parcours ; le drapeau tient jusqu'à la ligne.
    const inv = frames.map((f) => ({ ...f, lapInvalidated: f.dist > 800 }));
    const laps = replayEngine(inv).laps;
    ok(laps.length >= 2, "tours bouclés");
    ok(laps.every((l) => l.eligibility.gameInvalidated), "tour annulé repéré");
    ok(laps.every((l) => !l.eligibility.eligible), "jamais une référence, même réglage coupé");
    ok(laps.every((l) => !l.eligibility.limitsOk), "motif de silence : limites");
    // Drapeau vu seulement au tout début du tour (reste du tour précédent) : ignoré.
    const early = frames.map((f) => ({ ...f, lapInvalidated: f.dist > 0 && f.dist < 30 }));
    ok(replayEngine(early).laps.every((l) => !l.eligibility.gameInvalidated), "drapeau retombé avant la ligne : tour valide");
  }

  section("diagnostics.lockup (ABS actif)");
  {
    const cfg = { level: "fast" as const, calibrationLaps: 5 };
    const st1 = createDiagState();
    const st2 = createDiagState();
    let real = false;
    let abs = false;
    for (let i = 0; i < 4; i++) {
      if (diagnoseCorner(synthMeasurement({ lockupProxy: true }), st1, cfg).kind !== "none") real = true;
      if (diagnoseCorner(synthMeasurement({ lockupProxy: true, absActive: true }), st2, cfg).kind !== "none") abs = true;
    }
    ok(real, "blocage sans ABS : signalé");
    ok(!abs, "glissement pendant que l'ABS travaille : pas un blocage");
  }

  section("conditions de la réf vs maintenant");
  {
    const base = { trackTemp: 30, airTemp: 20, wetness: 0, fuel: 40, compoundF: "Medium", compoundR: "Medium", tyreLeft: 98, windSpeed: 8, windDir: 90 };
    eq(diffConditions(base, base).verdict, "none", "mêmes conditions : rien");
    const heavy = diffConditions(base, { ...base, fuel: 70 });
    eq(heavy.verdict, "harder", "30 L de plus : plus dur");
    eq(heavy.maxTier, 2, "palier 2");
    eq(rowPhraseKey(heavy.rows[0]), "cond_fuel_more", "phrase essence en plus");
    eq(diffConditions(base, { ...base, fuel: 10 }).verdict, "easier", "30 L de moins : plus facile");
    eq(diffConditions(base, { ...base, fuel: 70, wetness: 0 , tyreLeft: 80 }).verdict, "harder", "pneus usés + essence : plus dur");
    eq(diffConditions(base, { ...base, fuel: 70, tyreLeft: 99, wetness: 0, trackTemp: 30 }).rows.length, 1, "petit écart de pneus ignoré");
    eq(diffConditions(base, { ...base, fuel: 10, wetness: 0.4 }).verdict, "mixed", "plus léger mais plus mouillé : mixte");
    eq(diffConditions(base, { ...base, trackTemp: 38 }).verdict, "different", "température seule : différent");
    eq(diffConditions({ ...base, trackTemp: 0 }, { ...base, trackTemp: 38 }).verdict, "none", "donnée absente côté réf : rien");
    eq(diffConditions(base, { ...base, compoundF: "Soft" }).rows[0].field, "compound", "composé changé");
    eq(angleGap(350, 10), 20, "écart d'angle à travers 0°");
    eq(diffConditions({ ...base, windSpeed: 15, windDir: 0 }, { ...base, windSpeed: 15, windDir: 120 }).rows[0]?.field, "wind", "vent tourné");
    eq(conditionsFromMeta("pas du json").fuel, 0, "méta illisible : zéro");
    eq(conditionsFromMeta('{"fuelAtStart":55,"compoundF":"Soft"}').fuel, 55, "méta lue");
  }

  section("silence motivé du coach");
  {
    const ok = { eligible: true, clean: true, gapOk: true, noYellow: true, tiresOk: true, minGapAhead: 9, limitsOk: true, limitsGained: 0, gameInvalidated: false };
    const s = createSilenceState();
    eq(noteLap(s, false, { ...ok, eligible: false, gapOk: false }), null, "1er tour muet : on attend");
    eq(noteLap(s, false, { ...ok, eligible: false, gapOk: false }), "noRefTraffic", "2e tour : pas de réf à cause du trafic");
    eq(noteLap(s, false, ok), null, "dit une seule fois");
    noteVerdict(s, "diagnostic");
    noteVerdict(s, "muted", "yellow");
    noteVerdict(s, "muted", "yellow");
    noteVerdict(s, "muted", "traffic-ahead");
    noteLap(s, true, ok);
    eq(noteLap(s, true, ok), "yellow", "réarmé par un diagnostic, motif dominant");
    const c = createSilenceState();
    noteLap(c, true, ok);
    eq(noteLap(c, true, ok), "clean", "rien de mesurable");
  }

  section("bips de freinage 3-2-1");
  {
    const s = createBrakeCueState();
    const v = 50; // m/s
    const at = (tS: number) => 1000 - (tS + 0.15) * v; // position à tS secondes du repère (latence comprise)
    const run = (tS: number) => stepBrakeCue(s, at(tS), v, 4000, [1000, 2500]);
    eq(run(3), null, "trop loin : rien");
    eq(run(3 * CUE_STEP_S - 0.01), "tick", "3");
    eq(run(3 * CUE_STEP_S - 0.05), null, "pas deux fois");
    eq(run(2 * CUE_STEP_S - 0.01), "tick", "2");
    eq(run(CUE_STEP_S - 0.01), "tick", "1");
    eq(run(-0.01), "brake", "freine");
    eq(stepBrakeCue(s, 1100, v, 4000, [1000, 2500]), null, "repère passé : rien");
    eq(stepBrakeCue(s, 2500 - 0.2 * v, 10, 4000, [1000, 2500]), null, "trop lent : rien");
    const w = createBrakeCueState();
    eq(stepBrakeCue(w, 3990, v, 4000, [20]), "tick", "repère après la ligne : distance bouclée");
  }

  section("engine.measurementsWithRef");
  {
    const frames = synthSession(3);
    const ref = refFromLapFrames(frames);
    ok(ref !== null && ref.corners.length >= 2, "réf ghost construite (≥2 virages)");
    const { measurements } = replayEngine(frames, ref);
    ok(measurements.length >= 1, "≥1 mesure de virage avec réf");
    ok(measurements.every((m) => m.hasRef), "toutes les mesures portent la réf");
  }

  // ── Property tests (§14.4) : robustesse au bruit / frames parasites ──
  section("engine.robustness");
  {
    const base = synthSession(3);
    const baseCorners = replayEngine(base).laps.filter((l) => l.corners.length >= 2).length;
    ok(baseCorners >= 1, "baseline détecte des virages");

    const noisy = replayEngine(noiseSpeed(base, 0.5)).laps.filter((l) => l.corners.length >= 2).length;
    ok(noisy >= 1, "bruit σ=0.5 km/h → détection conservée");

    const duped = replayEngine(duplicateFrames(base)).laps.filter((l) => l.corners.length >= 2).length;
    ok(duped >= 1, "frames dupliquées → détection conservée (dist strictement croissante)");

    const shifted = replayEngine(shiftByOne(base)).laps.filter((l) => l.corners.length >= 2).length;
    ok(shifted >= 1, "shift ±1 frame → détection conservée");
  }

  // ── Enregistreur JSONL (§14.1) : round-trip enregistrer → parser → rejouer ──
  section("record.roundtrip");
  {
    const frames = synthSession(3);
    const jsonl = serializeFramesJsonl(frames);
    const parsed = parseFramesJsonl(jsonl);
    eq(parsed.length, frames.length, "toutes les frames récupérées");
    const a = replayEngine(frames).laps.filter((l) => l.corners.length >= 2).length;
    const b = replayEngine(parsed).laps.filter((l) => l.corners.length >= 2).length;
    eq(a, b, "rejeu identique après sérialisation JSONL");
    eq(parseFramesJsonl("").length, 0, "corpus vide → 0 frame");
  }

  // ── Fenêtre de délivrance (§1.1) : ne jamais parler dans un freinage ──
  section("voice.calmWindow");
  {
    // Circuit fictif de 1000 m, deux virages : freinage à 300 m et à 700 m.
    const win = (brakeDist: number, n: number): CoachWindow => ({
      corner_uid: `c${brakeDist}`,
      n,
      startDist: brakeDist - 150,
      endDist: brakeDist + 100,
      brakeDist,
      apexDist: brakeDist + 50,
      exitDist: brakeDist + 100,
      refVmin: 100,
      refVentry: 250,
      refVexit: 150,
      refFullThrottleDist: brakeDist + 100,
    });
    const windows = [win(300, 1), win(700, 2)];
    const LAP_M = 1000;
    // 180 km/h = 50 m/s. Fenêtre requise : 2,2 + 1,5 = 3,7 s, soit 185 m.
    const at = (dist: number, throttle = 100) => ({
      throttle,
      speed: 180,
      dist,
      elapsed: 0,
    });

    ok(!isCalmWindow(at(150), windows, 0, LAP_M), "50 m avant le freinage → pas calme");
    ok(isCalmWindow(at(100), windows, 0, LAP_M), "200 m avant le freinage → calme");
    ok(!isCalmWindow(at(100, 40), windows, 0, LAP_M), "gaz partiel → pas calme");

    // Le cas corrigé : après la dernière fenêtre du tour, le prochain freinage
    // est le **virage 1 du tour suivant**. Circuit avec un premier virage proche
    // de la ligne (La Source à Spa, Turn 1 à Sebring) : freinage à 120 m.
    // Sans bouclage, la ligne droite finale était « calme à l'infini » et un
    // conseil démarré juste avant la ligne finissait dans ce freinage.
    const tight = [win(120, 1), win(600, 2)];
    ok(
      !isCalmWindow(at(950), tight, tight.length, LAP_M),
      "fin de tour, virage 1 à 170 m → pas calme (bouclage)",
    );
    ok(
      isCalmWindow(at(800), tight, tight.length, LAP_M),
      "fin de tour, virage 1 à 320 m → calme",
    );
    // Sans longueur de tour connue, on retombe sur l'ancien comportement.
    ok(
      isCalmWindow(at(950), tight, tight.length, 0),
      "longueur de tour inconnue → pas de contrainte",
    );
    // Mode Découverte : aucune fenêtre → aucune contrainte de freinage.
    ok(isCalmWindow(at(950), [], 0, LAP_M), "sans fenêtre → calme si gaz au plancher");
  }

  section("coach.windows — chicane (audit 2026-12-19, T-2)");
  {
    const row = (n: number, brake: number, apex: number, exit: number) => ({ corner_uid: `c${n}`, n, entry_dist: brake, brake_dist: brake, apex_dist: apex, exit_dist: exit, vmin: 80, ventry: 200, vexit: 150, full_throttle_dist: exit });
    const ws = windowsFromRef({ corners: [row(1, 700, 800, 1000), row(2, 880, 960, 1100)] } as unknown as CoachRef);
    ok(ws[0].endDist <= ws[1].startDist, "fenêtres sans chevauchement");
    ok(ws[0].endDist >= 800 && ws[1].startDist <= 880, "chacune garde son apex et son freinage");
  }
}

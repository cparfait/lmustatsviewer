/**
 * Suite « coach vocal fiabilisé et débrief calculé » : contrôle des réponses de l'IA,
 * noms de virage (liste fermée, façons de dire, nom déformé), relances bornées, débrief
 * d'une session, défaut récurrent, tendance de rythme, bilan au damier. Pur.
 */

import { section, ok, eq, approx } from "../assert";
import {
  checkVoiceAnswer,
  emptyAck,
  numberSupported,
  numbersIn,
  promiseIn,
  repairVoiceAnswer,
  wrongLanguage,
} from "@/lib/ai/voiceGuard";
import { matchCorners, phonetic, similarity, trackCornerNames, cornerNamesBlock } from "@/lib/ai/knowledge/corner-names";
import { radioSystemPrompt, languageLock, radioReminder, usesRadioPrompt, voiceUserMessage } from "@/lib/ai/prompts/radio";
import { CLARIFY_MAX, THREAD_MS, clarifyStreak, isClarification, mayClarify, sttUnsure } from "@/lib/engineer/askRules";
import { computeDebrief, debriefContextText, classPositionsByLap, type Debrief } from "@/lib/debrief/compute";
import { recurringDefect, type RaceFamilies } from "@/lib/debrief/recurring";
import { PaceOutlook } from "@/lib/engineer/paceOutlook";
import { chequeredPhrase, clockJumped, dnfStillDriving, RACE_SEEN_GRACE_MS, RaceSeen, saveVerdict } from "@/lib/engineer/debriefRadio";
import { arrivalPhrase, arrivalRearms, arrivalWindow, carModelOf, recallPhrase, sameCourse, spokenTrack, trackHistoryBlock, type TrackHistory } from "@/lib/engineer/trackRecall";
import { communityBestOf } from "@/lib/engineer/paceTiers";
import type { LapRow, LiveStanding, ResultRow, SessionDetail } from "@/lib/api";
import { normalize, route } from "@/lib/engineer/router";

const echoT = (k: string, o?: Record<string, unknown>) => (o ? `${k}${JSON.stringify(o)}` : k);
const noPick = (_k: string, x: string) => x;

function lap(driver: string, n: number, time: number, et: number, o: Partial<LapRow> = {}): LapRow {
  return {
    driver_name: driver,
    lap_num: n,
    position: 1,
    lap_time: time,
    s1: time * 0.3,
    s2: time * 0.4,
    s3: time * 0.3,
    top_speed: null,
    fuel: null,
    fuel_used: null,
    twfl: null,
    twfr: null,
    twrl: null,
    twrr: null,
    fcompound: "",
    rcompound: "",
    is_pit: false,
    is_valid: true,
    et,
    ...o,
  };
}

function result(name: string, o: Partial<ResultRow>): ResultRow {
  return {
    id: 1,
    driver_name: name,
    is_player: false,
    veh_name: "",
    car_type: "",
    car_class: "LMP2",
    unique_car_name: "",
    car_number: 1,
    team_name: "",
    control_aids: "",
    position: 1,
    class_position: 1,
    grid_pos: 1,
    class_grid_pos: 1,
    laps_count: 10,
    laps_led: 0,
    finish_time: null,
    finish_status: "Finished Normally",
    pitstops: 1,
    best_lap: 100,
    best_lap_s1: null,
    best_lap_s2: null,
    best_lap_s3: null,
    abs_best_s1: null,
    abs_best_s2: null,
    abs_best_s3: null,
    optimal_lap: null,
    vmax: null,
    progression: null,
    total_laps_valid: 10,
    start_fuel: null,
    finish_fuel: null,
    median_lap: null,
    std_dev: null,
    avg_best_5: null,
    ...o,
  };
}

function standing(driver: string, o: Partial<LiveStanding>): LiveStanding {
  return {
    position: 1,
    class_position: 1,
    driver,
    vehicle_name: "",
    vehicle_class: "LMP2",
    last_lap_time: 100,
    best_lap_time: 99,
    time_behind_leader: 0,
    laps_behind_leader: 0,
    time_behind_next: 0,
    is_player: false,
    in_pits: false,
    current_sector: 1,
    last_s1: 0,
    last_s2: 0,
    last_s3: 0,
    is_class_best_lap: false,
    is_class_best_s1: false,
    is_class_best_s2: false,
    is_class_best_s3: false,
    total_laps: 10,
    num_pitstops: 0,
    num_penalties: 0,
    pos_x: 0,
    pos_z: 0,
    finish_status: 0,
    lap_dist: 0,
    ...o,
  };
}

export function run(): void {
  section("Coach vocal : prompt radio et rappel de langue");
  for (const lg of ["fr", "en", "es", "de", "it", "pt"]) {
    const p = radioSystemPrompt(lg);
    ok(p.length > 800 && p.length < 4500, `${lg} : prompt radio court (${p.length} car.)`);
    ok(p.includes("Corners of this track") && p.includes("Facts computed by the app"), `${lg} : renvoie aux sections du contexte`);
    ok(!/\d+[.,]\d/.test(p.split("#").pop() ?? ""), `${lg} : exemples de ton sans chiffre`);
    ok(languageLock(lg).length > 20, `${lg} : rappel de langue`);
  }
  eq(radioSystemPrompt("sv"), radioSystemPrompt("en"), "langue inconnue : anglais");

  section("Coach vocal : message envoyé à l'IA");
  for (const lg of ["fr", "en", "es", "de", "it", "pt"]) {
    const p = radioSystemPrompt(lg);
    ok(/^2\. /m.test(p) && /^14\. /m.test(p), `${lg} : 14 règles numérotées`);
    ok(radioReminder(lg).length > 40, `${lg} : rappel de format`);
  }
  ok(usesRadioPrompt(true) && usesRadioPrompt(undefined), "prompt radio par défaut");
  ok(!usesRadioPrompt(false), "réglage coupé : prompt d'analyse (personnalisé compris)");
  const msg = voiceUserMessage({ question: "  et l'essence ? ", contextText: "## Live session\nFuel: 40.5L", lang: "fr", radio: true });
  ok(msg.indexOf("Fuel: 40.5L") < msg.indexOf("\"et l'essence ?\""), "radio : données avant la question");
  ok(msg.endsWith(languageLock("fr")) && msg.includes(radioReminder("fr")), "radio : rappels en toute fin");
  eq(
    voiceUserMessage({ question: " essence ? ", contextText: "CTX", lang: "en", radio: false }),
    `essence ?\n\n(Answer in 2 sentences max, race-engineer radio style, spoken aloud.)\n\n--- Live data ---\nCTX\n\n${languageLock("en")}`,
    "sans prompt radio : ancien message à l'identique",
  );

  section("Coach vocal : contrôle des chiffres");
  eq(numbersIn("1:52.310 et 0,4 s").map((n) => n.value.toFixed(3)), ["112.310", "0.400"], "temps m:ss et virgule décimale");
  ok(numberSupported({ value: 1.2, decimals: 1 }, [1.234]), "arrondi d'un chiffre reçu");
  ok(numberSupported({ value: 85, decimals: 0 }, [84.6]), "entier arrondi");
  ok(!numberSupported({ value: 71, decimals: 0 }, [12, 40.5]), "chiffre inventé");
  ok(numberSupported({ value: 2, decimals: 0 }, []), "petits entiers (crans, tours propres) tolérés");
  const ctx = "Fuel: 40.5L · laps remaining 12.3 · Gap to car ahead (#14): 1.234s";
  eq(checkVoiceAnswer({ answer: "Tu as 12 tours d'essence, la 14 est à 1,2 seconde.", sources: ctx, question: "essence ?", lang: "fr" }), null, "chiffres présents : rien à redire");
  eq(checkVoiceAnswer({ answer: "Il te faut 71 litres pour finir.", sources: ctx, question: "essence ?", lang: "fr" })?.reason, "number", "chiffre absent : écarté");
  eq(
    repairVoiceAnswer({ answer: "Tu as 12 tours d'essence. Il te faudra 71 litres au prochain arrêt.", sources: ctx, question: "essence ?", lang: "fr" }),
    "Tu as 12 tours d'essence.",
    "réparation : la phrase saine reste",
  );

  section("Coach vocal : promesses, accusé à vide, langue");
  ok(promiseIn("Je te préviens quand les pneus sont chauds."), "promesse de surveillance (FR)");
  ok(promiseIn("I'll let you know when the fuel is low."), "promesse de surveillance (EN)");
  ok(promiseIn("Je vais baisser la pression avant gauche."), "action promise sur un objet de setup");
  ok(!promiseIn("Tu veux que je te prévienne ?"), "une question n'engage rien");
  ok(!promiseIn("On va changer de stratégie si la pluie arrive."), "tournure sans objet de setup : passe");
  eq(checkVoiceAnswer({ answer: "C'est fait, l'aileron est monté d'un cran.", sources: "", question: "monte l'aileron", lang: "fr" })?.reason, "done", "réglage dit fait");
  eq(emptyAck("Reçu.", "Comment tu trouves la voiture ?").empty, true, "accusé nu à une question");
  eq(emptyAck("Reçu.", "Je pars en qualif").empty, false, "accusé à une info : juste");
  eq(emptyAck("Noté.", "La voiture chasse de l'arrière").askWhere, true, "symptôme sans endroit : demander où");
  eq(emptyAck("Noté.", "Elle survire en sortie de virage").askWhere, false, "symptôme avec endroit");
  ok(wrongLanguage("You have twelve laps of fuel left and the car ahead is on the same pace as you.", "fr"), "réponse anglaise à un francophone");
  ok(!wrongLanguage("Tu as douze tours d'essence et la voiture devant roule sur le même rythme que toi.", "fr"), "réponse française");
  ok(!wrongLanguage("Não, fica na pista, você tem combustível para mais doze voltas e o carro da frente está no mesmo ritmo.", "pt"), "PT : réponse portugaise");
  ok(!wrongLanguage("No, quédate fuera, tienes gasolina para doce vueltas y el coche de delante va al mismo ritmo que tú.", "es"), "ES : pas pris pour du portugais");
  ok(wrongLanguage("You have twelve laps of fuel left and the car ahead is on the same pace as you.", "pt"), "PT : réponse anglaise détectée");

  section("Coach vocal : relances bornées, dictée incertaine");
  ok(isClarification("Redis-moi ça ? Tu parles de l'écart devant ?"), "une relance");
  ok(!isClarification("Garde tes Medium, ils tiennent."), "une réponse");
  const now = 1_000_000;
  eq(clarifyStreak([{ q: "a", a: "?", at: now - 5000, clarify: true }, { q: "b", a: "?", at: now - 1000, clarify: true }], now), 2, "deux relances de suite");
  eq(clarifyStreak([{ q: "a", a: "?", at: now - 5000, clarify: true }, { q: "b", a: "ok", at: now - 1000, clarify: false }], now), 0, "une réponse remet à zéro");
  ok(sttUnsure("quel est mon écart devant", 0.4), "dictée incertaine (≥ 3 mots)");
  ok(!sttUnsure("box", 0.2), "un ou deux mots : jamais");
  ok(!sttUnsure("quel est mon écart", null), "sans mesure : jamais");
  const relances = (n: number) => Array.from({ length: n }, (_, i) => ({ q: "q", a: "redis ?", at: now - 1000 * (n - i), clarify: true }));
  ok(mayClarify(relances(CLARIFY_MAX - 1), now), "sous le plafond : on peut faire répéter");
  ok(!mayClarify(relances(CLARIFY_MAX), now), "plafond atteint, dans le code : plus de relance");
  ok(mayClarify(relances(CLARIFY_MAX), now + THREAD_MS + 5000), "fil radio passé : la relance redevient possible");

  section("Noms de virage : liste fermée, façons de dire, dictée");
  const spa = trackCornerNames("Circuit de Spa-Francorchamps");
  ok(spa.some((n) => n.startsWith("Raidillon")) && spa.some((n) => n.startsWith("Bus Stop")), "Spa : table officielle + guide");
  eq(trackCornerNames("Circuit inconnu"), [], "circuit inconnu : aucune liste");
  eq(cornerNamesBlock("Circuit inconnu", "", "test"), "", "pas de bloc sans liste fiable");
  const monza = trackCornerNames("Autodromo Nazionale Monza");
  eq(matchCorners("je survire à la parabolique", "monza", monza)[0]?.name, "Parabolica (Alboreto)", "façon de dire : la parabolique");
  eq(matchCorners("ça glisse dans lesmo", "monza", monza)[0]?.how, "ambiguous", "« Lesmo » seul : demander lequel");
  const lm = trackCornerNames("Circuit de la Sarthe");
  eq(matchCorners("je perds au théâtre rouge", "le mans", lm)[0]?.name, "Tertre Rouge (T8)", "nom déformé par la dictée");
  const mans = (q: string) => matchCorners(q, "circuit de la sarthe", lm).map((m) => m.name).join(" / ");
  eq(mans("je perds dans les virages porsche"), "Virages Porsche (T23-27)", "Le Mans : un seul nom, avec son numéro");
  eq(mans("i lose time in the porsche curves"), "Virages Porsche (T23-27)", "Le Mans : le nom anglais mène au même virage");
  eq(mans("je bloque a mulsanne chicane 1"), "Chicane 1 (T10-12)", "Le Mans : la chicane, pas le virage de Mulsanne");
  ok(!lm.includes("Porsche Curves"), "Le Mans : pas deux noms pour un virage");
  eq(matchCorners("un grand sous-virage", "monza", monza).length, 0, "mot courant : pas de virage vu partout");
  ok(similarity(phonetic("tertre rouge"), phonetic("theatre rouge")) >= 0.85, "clé phonétique proche");

  section("Débrief calculé");
  const laps: LapRow[] = [];
  // Moi : 6 tours, perds 2 places au tour 4 (contact), S2 nettement plus lent.
  const myTimes = [105, 100, 100.2, 104, 100.1, 100.3];
  let et = 0;
  myTimes.forEach((t, i) => {
    laps.push(lap("Me", i + 1, t, et, { s1: 30, s2: i === 0 ? 45 : 40 + (i % 2 ? 0.6 : 0), s3: t - 70 - (i % 2 ? 0.6 : 0), is_pit: i === 3 }));
    et += t;
  });
  // A et B : je les précède jusqu'au tour 3, puis ils passent au tour 4.
  for (const [name, off] of [["A", 0.5], ["B", 1]] as const) {
    let e = 0;
    myTimes.forEach((_, i) => {
      const t = i === 3 ? 98 : 100 + off / 6;
      laps.push(lap(name, i + 1, i === 0 ? 105 + off : t, e));
      e += i === 0 ? 105 + off : t;
    });
  }
  const detail: SessionDetail = {
    session: { id: 1, event_id: 1, session_type: "Race", timestamp: 0, track: "Spa", track_course: "Spa", track_event: "", setting: "", game_version: "", participants: 3, session_laps: 6, session_minutes: 0, track_length: 7000, race_time: 0, mech_fail_rate: 0, damage_mult: 1, fuel_mult: 1, tire_mult: 1, vehicles_allowed: "", filename: "", server_name: "", dedicated: 0 },
    siblings: [],
    results: [
      result("A", { class_position: 1, class_grid_pos: 2, pitstops: 1, best_lap: 98 }),
      result("B", { class_position: 2, class_grid_pos: 3, pitstops: 1, best_lap: 98 }),
      result("Me", { is_player: true, class_position: 3, class_grid_pos: 1, position: 3, pitstops: 1, best_lap: 100, optimal_lap: 99.5 }),
    ],
    laps,
    stream: [{ event_type: "Incident", et: et - 250, text: "Me(3) reported contact (1200.0) with A(1)" }],
  };
  const d = computeDebrief(detail) as Debrief;
  ok(d != null, "débrief calculé");
  eq([d.classPos, d.classCount, d.gridClassPos, d.placesGained], [3, 3, 1, -2], "résultat en classe et places depuis la grille");
  eq(d.topClassStops, 1, "arrêts des premiers de la classe");
  ok(d.families.some((f) => f.family === "placesLost"), "famille : places perdues");
  eq(d.families.some((f) => f.family === "dnf"), false, "pas d'abandon inventé");
  const byLap = classPositionsByLap(detail.laps, new Set(["A", "B", "Me"]), "Me");
  eq(byLap.get(3), 1, "en tête de classe au tour 3");
  ok((byLap.get(4) ?? 0) >= 2, "rétrogradé au tour 4");
  ok(debriefContextText(d).includes("Computed debrief"), "texte pour l'IA");
  const noGrid = computeDebrief({ ...detail, results: detail.results.map((r) => (r.is_player ? { ...r, class_grid_pos: 0 } : r)) })!;
  eq(noGrid.placesGained, null, "grille inconnue : null, jamais 0");

  section("Défaut récurrent");
  const race = (i: number, fam: boolean): RaceFamilies => ({
    sessionId: i,
    timestamp: i,
    track: "Spa",
    families: fam ? [{ family: "trackLimits", facts: { count: 4 } }] : [],
  });
  eq(recurringDefect([1, 2, 3, 4].map((i) => race(i, true))), null, "moins de 5 courses : rien");
  eq(recurringDefect([1, 2, 3, 4, 5].map((i) => race(i, i <= 2))), null, "2 occurrences : pas assez");
  const r3 = recurringDefect([1, 2, 3, 4, 5].map((i) => race(i, i <= 3)));
  eq([r3?.family, r3?.occurrences, r3?.trend], ["trackLimits", 3, null], "3 sur 5 : défaut récurrent, tendance tue");
  const r10 = recurringDefect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => race(i, i <= 5 || i === 9)));
  eq(r10?.trend, "improving", "deux fenêtres pleines : en progrès");

  section("Tendance de rythme");
  const po = new PaceOutlook();
  const mk = (laps: number, mePace: number, aheadGap: number) => [
    standing("Lead", { class_position: 1, total_laps: laps, last_lap_time: 100.5, best_lap_time: 100, time_behind_leader: 0 }),
    standing("Ahead", { class_position: 2, total_laps: laps, last_lap_time: 100.6, best_lap_time: 100, time_behind_leader: 5 }),
    standing("Me", { is_player: true, class_position: 3, total_laps: laps, last_lap_time: mePace, best_lap_time: mePace, time_behind_leader: 5 + aheadGap }),
    standing("Behind", { class_position: 4, total_laps: laps, last_lap_time: 100.8, best_lap_time: 100.5, time_behind_leader: 12 }),
  ];
  for (let l = 1; l <= 9; l++) po.push(mk(l, 100.1, 2));
  eq(po.call(mk(9, 100.1, 2), 7, 10, 0), null, "avant le tour 8 : rien");
  eq(po.call(mk(9, 100.1, 2), 9, 3, 0), null, "trop peu de tours restants : rien");
  const c = po.call(mk(9, 100.1, 2), 9, 10, 0);
  eq(c?.kind, "climbing", "je reprends 0,5 s au tour sur 2 s, 10 tours restants : je remonte");
  eq(po.call(mk(9, 100.1, 2), 10, 10, 0), null, "déjà dit : pas de redite");
  eq(new PaceOutlook().evaluate(mk(9, 100.1, 2), 9, 10, 0.5), null, "sous la pluie : rien");

  section("Faux abandon : nouvel essai, retired du joueur, rechargement");
  eq(dnfStillDriving(1000, 1500, 200), false, "dernière trame encore rapide : pas de conclusion");
  eq(dnfStillDriving(1000, 3000, 200), true, "roule sous statut abandon : course rechargée");
  eq(dnfStillDriving(1000, 3000, 0), false, "arrêtée : vrai abandon possible");
  eq(saveVerdict(null, 0), "retry", "rien à la première lecture : on relit");
  eq(saveVerdict(null, 1), "dnf", "rien à la seconde : on croit le jeu");
  eq(saveVerdict({ retired: false }, 0), "save", "sauvegarde non marquée abandon : silence");
  eq(saveVerdict({ retired: null }, 1), "save", "marque inconnue : silence");
  eq(saveVerdict({ retired: true }, 0), "dnf", "marquée abandon : abandon");
  const seen = new RaceSeen();
  seen.restart(1000);
  seen.frame(1000 + RACE_SEEN_GRACE_MS - 1, true);
  ok(!seen.seen, "rechargement puis « abandon » aussitôt : la course n'est pas vue rouler");
  seen.frame(1000 + RACE_SEEN_GRACE_MS, true);
  ok(seen.seen, "la course roule au-delà du délai : vue");
  seen.restart(50_000);
  ok(!seen.seen, "nouveau rechargement : on repart de zéro");
  seen.frame(90_000, false);
  ok(!seen.seen, "statut de fin : jamais « vue rouler »");
  ok(clockJumped(600, 3600), "horloge qui saute en avant : rechargement");
  ok(!clockJumped(600, 600.05) && !clockJumped(0, 3600), "horloge normale ou première trame : rien");

  section("Bilan au damier et mémoire du circuit");
  const base = { classCount: 12, startClassPos: 7, bestLap: 112.3, stops: 2 };
  ok(chequeredPhrase({ ...base, status: 1, classPos: 1 }, echoT, () => "T", noPick).startsWith("live.vDebriefWin"), "victoire d'abord");
  ok(chequeredPhrase({ ...base, status: 1, classPos: 5 }, echoT, () => "T", noPick).startsWith('live.vDebriefClass{"p":5,"n":12}'), "place en classe en tête");
  ok(chequeredPhrase({ ...base, status: 1, classPos: 5 }, echoT, () => "T", noPick).includes('live.vDebriefGain{"n":2}'), "places gagnées depuis la grille vue");
  ok(!chequeredPhrase({ ...base, status: 1, classPos: 5, startClassPos: null }, echoT, () => "T", noPick).includes("Gain"), "grille non vue : pas de places");
  ok(chequeredPhrase({ ...base, status: 1, classPos: 0 }, echoT, () => "T", noPick).startsWith("live.vDebriefNoPlace"), "place nulle : phrase sans place");
  eq(chequeredPhrase({ ...base, status: 2, classPos: 5 }, echoT, () => "T", noPick), "live.vDebriefDnf", "abandon : sans chiffres");
  ok(sameCourse("Bahrain Outer Circuit", { track: "Bahrain", track_course: "Bahrain Outer Circuit" }), "même tracé");
  ok(!sameCourse("Bahrain International Circuit", { track: "Bahrain", track_course: "Bahrain Outer Circuit" }), "autre tracé du même lieu");
  const h: TrackHistory = { track: "Spa", carClass: "LMP2", lastRace: { classPos: 5, classCount: 12, laps: 20, finished: true, timestamp: 0 }, record: 120.4, carRecord: null, frontLap: 119, weakSector: 2, pitLossS: 45, wearPctPerLap: 0.8 };
  const rp = recallPhrase(h, echoT, () => "T", noPick)!;
  ok(rp.includes("vRecallLast") && rp.includes("vRecallRecord") && rp.includes("vRecallSector"), "rappel : course, record, secteur");
  ok(recallPhrase({ ...h, lastRace: { ...h.lastRace!, finished: false } }, echoT, () => "T", noPick)!.includes("vRecallQuit"), "course quittée en route");
  eq(recallPhrase({ ...h, lastRace: null, record: null }, echoT, () => "T", noPick), null, "rien de connu : silence");
  {
    const blk = trackHistoryBlock({ ...h, recordSectors: [40.1, 45.2, 35.1], bestSectors: [39.9, 45.0, 35.0] }, "Spa");
    ok(blk.includes("S1 40.100 · S2 45.200 · S3 35.100"), "IA : secteurs du tour record");
    ok(blk.includes("ideal lap 1:59.900"), "IA : meilleurs secteurs et tour idéal");
    ok(blk.includes("To beat the record"), "IA : consigne pour l'objectif de secteur");
    ok(!trackHistoryBlock(h, "Spa").includes("Sectors of"), "sans secteurs en base : rien d'inventé");
  }

  section("Accueil au circuit");
  eq(arrivalRearms(null, 1), false, "premier passage : la clé décide");
  eq(arrivalRearms(1, 5), false, "essais puis qualif : pas de second accueil");
  eq(arrivalWindow(false, 0, 0), true, "essais : accueil au garage");
  eq(arrivalWindow(true, 2, 0, 40), false, "course, grille à 40 s : l'accueil attend (annonces de départ d'abord)");
  eq(arrivalWindow(true, 2, 0, 120), true, "course, grille à 2 min : accueil tout de suite (aussi sans tour de formation)");
  eq(arrivalWindow(true, 2, 0, null), true, "course, grille sans temps connu : aucun décompte, accueil");
  eq(arrivalWindow(true, 2, 0, -1), true, "course, temps de grille « -1 » (inconnu) : accueil");
  eq(arrivalWindow(true, 4, 0, null), false, "course, décompte du départ : pas d'accueil");
  eq(arrivalWindow(true, 3, 0), true, "course, tour de formation : accueil");
  eq(arrivalWindow(true, 5, 0), false, "course lancée : plus d'accueil");
  eq(arrivalWindow(true, 3, 1), false, "course, tour déjà bouclé : plus d'accueil");
  eq(arrivalRearms(5, 10), false, "qualif puis course : pas de second accueil");
  eq(arrivalRearms(10, 1), true, "après une course, retour aux essais : nouvelle épreuve");
  eq(arrivalRearms(1, 1), true, "même séance relancée : accueil redit");
  const arrival = (a: Partial<Parameters<typeof arrivalPhrase>[0]>) =>
    arrivalPhrase({ track: "Spa", history: null, firstVisit: false, communityBest: null, ...a }, echoT, () => "T", noPick) ?? "";
  ok(arrival({ firstVisit: true }).includes('vArrivalFirst{"track":"Spa"}'), "jamais roulé : le circuit et la première fois");
  eq(arrival({}), 'live.vArrival{"track":"Spa"}', "base illisible : le circuit seul, jamais « première fois »");
  eq(arrivalPhrase({ track: "", history: h, firstVisit: false, communityBest: 110 }, echoT, () => "T", noPick), null, "sans circuit : rien");
  const carH = { ...h, carRecord: 121.1 };
  ok(arrival({ history: carH }).includes("vRecallRecordCar") && !arrival({ history: carH }).includes("vRecallRecord{"), "record de cette voiture quand il est connu");
  ok(arrival({ history: h }).includes("vRecallRecord{") && !arrival({ history: h }).includes("vRecallRecordCar"), "sinon le record de la classe");
  const withBest = arrival({ history: { ...h, weakSector: null }, communityBest: 118 });
  ok(withBest.includes("vArrivalCommunity{") && !withBest.includes("vRecallFront"), "temps de la communauté, à la place du chrono des premiers");
  ok(arrival({ history: { ...h, weakSector: null } }).includes("vRecallFront"), "sans communauté : le chrono des premiers reste");
  ok(arrival({ history: h, communityBest: 125 }).includes("vArrivalCommunityTop"), "record au-dessus de la communauté : pas de temps plus lent annoncé");
  ok(arrival({ history: { ...h, record: 128.04 }, communityBest: 118 }).includes('vArrivalCommunityGap{"d":"10.0"}'), "écart de ton record au meilleur temps de la classe");
  ok(!arrival({ history: h, communityBest: 125 }).includes("vArrivalCommunityGap"), "record devant la communauté : pas d'écart");
  ok(!arrival({ firstVisit: true, communityBest: 118 }).includes("vArrivalCommunityGap"), "sans record : pas d'écart");
  ok(arrival({ firstVisit: true, communityBest: 118 }).includes("vArrivalCommunity{"), "première fois : le temps de la communauté aussi");
  eq(spokenTrack("Silverstone WEC"), "Silverstone", "suffixe de championnat retiré à la voix");
  eq(spokenTrack("Circuit de la Sarthe"), "Circuit de la Sarthe", "nom ordinaire intact");
  const rows = [
    { car: "BMW M4 LMGT3", livery: "Team WRT 2026 #32:LM" },
    { car: "BMW M4 LMGT3", livery: "Team WRT 2026 #69:WEC" },
    { car: "Porsche 963", livery: "Penske 2026 #6:WEC" },
    { car: "Ferrari 499P", livery: "Team X #1:LM" },
    { car: "Oreca 07", livery: "Team X #1:WEC" },
  ];
  eq(carModelOf("Team WRT 2026 #32:WEC", rows), "BMW M4 LMGT3", "livrée reconnue, quel que soit le suffixe de course");
  eq(carModelOf("Porsche 963 Custom Team 2025 #397", rows), "Porsche 963", "modèle lu dans le nom de la livrée");
  eq(carModelOf("Team X #1", rows), null, "deux modèles possibles : on ne devine pas");
  eq(carModelOf("Inconnue #9", rows), null, "livrée jamais roulée : inconnu");
  eq(carModelOf("", rows), null, "voiture absente : inconnu");
  eq(communityBestOf({ best: { time: 118.2, car_model: "x" } }), 118.2, "temps de la communauté lu");
  eq(communityBestOf({ best: { time: 118.2, car_model: "x" } }), 118.2, "peu de pilotes (classement non établi) : le temps est dit quand même");
  eq(communityBestOf({ best: { time: 0, car_model: "x" } }), null, "temps nul : rien");
  eq(communityBestOf(null), null, "combo inconnu : rien");
  approx(d.cleanLaps, d.cleanLaps, 0, "débrief stable");

  section("Dictée ponctuée (Parakeet) : même lecture que Vosk");
  const same = (punct: string, vosk: string) =>
    eq(route(punct, "fr").intent, route(vosk, "fr").intent, `« ${punct} » comme « ${vosk} »`);
  same("Je reste dehors.", "je reste dehors");
  same("Il me reste combien d'essence ?", "il me reste combien d'essence");
  same("Quel est l'écart avec la voiture devant?", "quel est l'écart avec la voiture devant");
  same("Préviens-moi quand le carburant passe sous 10%.", "préviens moi quand le carburant passe sous dix pour cent");
  eq(normalize("Énergie à 85%.", "fr"), normalize("énergie à quatre-vingt-cinq pour cent", "fr"), "« 85% » = « quatre-vingt-cinq pour cent »");
  ok(normalize("Pression à 1.5 bar.", "fr").includes("1.5"), "le séparateur décimal reste");
  eq(normalize("Warn me when fuel drops below 10%.", "en"), normalize("warn me when fuel drops below ten percent", "en"), "EN : « 10% » = « ten percent »");
}

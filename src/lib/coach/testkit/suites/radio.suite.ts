/**
 * Suite « radio » : quand parler (freinages appris, pilote occupé), qui a le
 * droit de parler (régimes, phases, budgets), anti-redite, variantes et prénom,
 * spotter de proximité, coach rigoureux (verdict mesuré) et commandes vocales.
 * Tout est pur (horloge passée en paramètre) → rejouable sans le jeu.
 */

import { section, ok, eq, approx } from "../assert";
import { VoiceChatHold, BUSY_WINDOW_MS, FORCED_WINDOW_MS, MAX_HOLD_MS, RESUME_MS } from "@/lib/voiceChatHold";
import { effectiveExtras, raceKindOf, ENDURANCE_MIN_S } from "@/lib/radioAuto";
import { DEFAULT_EXTRAS, parsePreset } from "@/lib/radioSettings";
import { BrakeMap, driverBusy, QUIET_BEFORE_BRAKE_M } from "@/lib/engineer/focus";
import { RadioPolicy, classOf, endFreezeS, rivalOf, type PolicyCtx } from "@/lib/engineer/policy";
import { CrippleWatch } from "@/lib/engineer/crippled";
import { RadioArbiter, TEXT_REPEAT_LAPS, type Candidate } from "@/lib/engineer/arbiter";
import { VariantPicker, NameDoser, splitVariants, NAME_GAP_S } from "@/lib/engineer/variants";
import { noAnswerKey, radioErrorKey } from "@/lib/engineer/radioErrors";
import { SIDE_CALLOUT_KEYS } from "@/lib/engineer/sideCallouts";
import { VOICE_MESSAGE_GROUPS } from "@/lib/voiceMessages";
import { aiErrorKind, type AiErrorKind } from "@/lib/ai/errorKind";
import { ProximitySpotter, occupiedSides, skipCallAtStart } from "@/lib/engineer/proximity";
import { normalize, route } from "@/lib/engineer/router";
import { commandFromPhrases, isAction } from "@/lib/engineer/commandPick";
import { buildGrammar, matchIntent } from "@/lib/spotterCommands";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";
import { engineer } from "@/lib/engineer/state";
import { banterFacts, banterMessages, cleanComeback, echoes, goodComeback, isUncensoredModel, keepDecent, pickLine, pickName } from "@/lib/engineer/banter";
import { insultsBack } from "@/lib/engineer/ask";
import { INSULT_WARN_AT, countInsult, hasRequest, isInsult, resetInsults, withoutInsults } from "@/lib/engineer/insults";
import type { LiveStanding, LiveTelemetry } from "@/lib/api";
import {
  CLOUD_PREP_ALERT_KEYS,
  CLOUD_PREP_ANSWER_KEYS,
  CLOUD_PREP_KEYS,
  CLOUD_PREP_EXTRA_KEYS,
  cloudModeFor,
  cloudPrepKeys,
  CLOUD_PREP_WHEEL_KEYS,
  assembleAllowed,
  prepFreesLocalAlerts,
  spokenFixedKeys,
  wheelTemplates,
  estimateCostUsd,
  fixedPhrases,
} from "@/lib/cloudVoicePrep";
import {
  assembleSegments,
  buildLexicon,
  classPieces,
  formBefore,
  isSegmentTemplateKey,
  joinPcm,
  namePieces,
  numberSegments,
  segmentInventory,
  trimSilence,
  valueSegments,
  type SegmentEntry,
} from "@/lib/cloudVoiceSegments";
import { benchFamilies, benchRoute, benchText, type BenchFacts } from "@/lib/cloudVoiceBench";
import { arrivalPhrase, arrivalTrackNames, spokenTrack, type TrackArrival, type TrackHistory } from "@/lib/engineer/trackRecall";
import type { Tr } from "@/i18n";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";
import { readFileSync } from "node:fs";
import { lapVoiceText } from "@/lib/lapVoiceText";
import {
  createCoachVoiceState,
  observeCorner,
  stepCoachVoice,
  judgeTip,
  welch,
  policyFor,
  type CoachDiagnostic,
  type DiagResult,
} from "@/lib/coach";

const c = (key: string, prio: Candidate["prio"], o: Partial<Candidate> = {}): Candidate => ({
  key,
  text: key,
  prio,
  ...o,
});

const ctx = (o: Partial<PolicyCtx> = {}): PolicyCtx => ({
  nowS: 1000,
  lap: 10,
  isRace: true,
  racing: true,
  inPits: false,
  finished: false,
  remainingS: 3600,
  lapsLeft: null,
  pitstops: 0,
  nearestGapS: Infinity,
  phases: true,
  budgets: true,
  ...o,
});

function focusSuite() {
  section("radio — freinages appris + pilote occupé");
  const m = new BrakeMap();
  const L = 5000;
  // Tour 1 : attaque de pédale à 1200 m → vu une fois, pas encore « connu ».
  m.push(1190, 0, 1, 250, L);
  m.push(1200, 0.6, 1, 250, L);
  eq(m.known().length, 0, "un seul tour : pas encore connu");
  // Tour 2 : même freinage à 1215 m (fusionné), puis relâche.
  m.push(1210, 0, 2, 250, L);
  m.push(1215, 0.7, 2, 250, L);
  eq(m.known().length, 1, "vu sur 2 tours : freinage connu");
  ok(Math.abs(m.known()[0] - 1207.5) < 1, "point recalé sur la moyenne");
  ok(Math.abs(m.distToNext(1000, L) - 207.5) < 1, "distance au prochain freinage");
  // Bouclage : depuis 4900 m, le prochain freinage est au tour suivant.
  ok(Math.abs(m.distToNext(4900, L) - (L - 4900 + 1207.5)) < 1, "bouclage du tour");
  // Appui à basse vitesse (stands) : ignoré.
  m.push(3000, 0, 2, 40, L);
  m.push(3010, 0.8, 2, 40, L);
  eq(m.known().length, 1, "appui lent ignoré");

  const snap = { brake: 0, steer: 0, distToBrake: 500, at: 1000 };
  ok(!driverBusy(snap, 1100), "ligne droite loin du freinage : libre");
  ok(driverBusy({ ...snap, distToBrake: QUIET_BEFORE_BRAKE_M - 1 }, 1100), "< 200 m du freinage : occupé");
  ok(driverBusy({ ...snap, brake: 0.2 }, 1100), "frein > 0,15 : occupé");
  ok(driverBusy({ ...snap, steer: -0.35 }, 1100), "volant > 0,30 : occupé");
  ok(!driverBusy({ ...snap, brake: 0.9 }, 3000), "télémétrie figée > 1 s : garde levée");
  ok(!driverBusy(null, 0), "aucune donnée : libre");

  // Le coach nourrit la garde hors page Live : même état, deux appels sur une trame sans effet.
  const tel = { lap_dist_est: 100, lap_dist: 90, brake: 0.4, steering: 0, speed_kmh: 200 } as LiveTelemetry;
  engineer.noteDriving(tel, "Garde", 7000, 3, 5000);
  engineer.noteDriving(tel, "Garde", 7000, 3, 5000);
  ok(driverBusy(engineer.driver, 5100), "trame du coach : frein appuyé, pilote occupé");
  ok(!driverBusy(engineer.driver, 7000), "plus de trame : la garde se lève");
  eq(engineer.brakes.known().length, 0, "une trame vue deux fois ne vaut pas deux tours");
  engineer.resetSession();
}

function policySuite() {
  section("radio — politique : familles, régimes, phases, budgets");
  eq(classOf(c("flag:yellow", "critical")), "safety", "critique = sécurité");
  eq(classOf(c("traffic:pack", "normal")), "safety", "trafic = sécurité");
  eq(classOf(c("pos:change", "chatty")), "situation", "position = situation");
  eq(classOf(c("group:lap", "chatty")), "comfort", "point de tour = confort");
  eq(classOf(c("pit:open", "normal")), "decision", "fenêtre = décision");
  eq(classOf(c("unknown:key", "normal")), "decision", "clé inconnue = décision (jamais bridée)");
  eq(rivalOf("closing:ahead:Jean Dupont"), "Jean Dupont", "rival d'un rapprochement");
  eq(rivalOf("rivalpit:Bob:2"), "Bob", "rival d'un arrêt");
  eq(rivalOf("pos:change"), null, "pas de rival");

  // Gros dégâts : l'essentiel seul, même les alertes de trafic critiques se taisent.
  {
    const pol = new RadioPolicy();
    const keep = (k: string, p: Candidate["prio"]) => pol.filter([c(k, p)], ctx({ crippled: true, phases: false, budgets: false })).length === 1;
    ok(!keep("approach:Hypercar", "normal"), "hors course : voitures qui arrivent tues");
    ok(!keep("rejoin:wait", "critical"), "hors course : retour en piste tu");
    ok(!keep("blue", "normal"), "hors course : drapeau bleu tu");
    ok(!keep("gap:ahead", "normal"), "hors course : écarts tus");
    ok(keep("flag:yellow", "critical"), "hors course : drapeaux gardés");
    ok(keep("pit:box", "critical"), "hors course : stands gardés");
    ok(keep("mech:detached", "critical"), "hors course : mécanique gardée");
    ok(keep("hazard:stopped", "critical"), "hors course : danger devant gardé");
    ok(pol.filter([c("approach:Hypercar", "normal")], ctx({ phases: false, budgets: false })).length === 1, "voiture saine : trafic annoncé");
  }
  {
    const w = new CrippleWatch();
    const at = (nowS: number, o: Partial<{ damage: number; wheelOff: boolean; speedKmh: number; inPits: boolean }> = {}) =>
      w.update({ nowS, damage: 0, wheelOff: false, speedKmh: 200, inPits: false, ...o });
    eq(at(0), false, "voiture saine");
    eq(at(1, { wheelOff: true, speedKmh: 40 }), true, "roue arrachée : hors course (annoncé une fois)");
    eq(at(2, { wheelOff: true, speedKmh: 40 }), false, "pas répété");
    ok(w.active, "état actif");
    at(30, { damage: 5, inPits: true, speedKmh: 0 });
    ok(!w.active, "réparée au stand : de nouveau en course");
    const v = new CrippleWatch();
    v.noteCrash(100);
    for (let tt = 100; tt <= 108; tt++) v.update({ nowS: tt, damage: 30, wheelOff: false, speedKmh: 30, inPits: false });
    ok(!v.active, "8 s au ralenti après le choc : pas encore");
    for (let tt = 109; tt <= 112; tt++) v.update({ nowS: tt, damage: 30, wheelOff: false, speedKmh: 30, inPits: false });
    ok(v.active && v.reason === "crawl", "se traîne 10 s après un gros choc : hors course");
    for (let tt = 113; tt <= 140; tt++) v.update({ nowS: tt, damage: 30, wheelOff: false, speedKmh: 180, inPits: false });
    ok(!v.active, "roule de nouveau vite 20 s : la radio revient");
    const k = new CrippleWatch();
    k.noteCrash(100);
    for (let tt = 100; tt <= 130; tt++) k.update({ nowS: tt, damage: 12.5, wheelOff: false, speedKmh: 30, inPits: false });
    ok(!k.active, "petit choc (12,5) puis 30 s au ralenti : pas hors course");
    const pre = new CrippleWatch();
    for (let tt = 90; tt <= 99; tt++) pre.update({ nowS: tt, damage: 0, wheelOff: false, speedKmh: 40, inPits: false });
    pre.noteCrash(99);
    for (let tt = 99; tt <= 105; tt++) pre.update({ nowS: tt, damage: 30, wheelOff: false, speedKmh: 40, inPits: false });
    ok(!pre.active, "ralenti d'avant le choc non compté");
    const h = new CrippleWatch();
    eq(h.update({ nowS: 0, damage: 50, wheelOff: false, speedKmh: 150, inPits: false }), true, "dégâts lourds : hors course");
    let again = 0;
    for (let tt = 1; tt <= 60; tt++) if (h.update({ nowS: tt, damage: 50, wheelOff: false, speedKmh: 180, inPits: false })) again++;
    ok(!h.active && again === 0, "abîmée mais roule vite : sort de l'état sans y rebasculer");
    eq(h.update({ nowS: 61, damage: 65, wheelOff: false, speedKmh: 180, inPits: false }), true, "nouveaux dégâts : de nouveau hors course");
  }

  // Régimes.
  let p = new RadioPolicy();
  p.setRegime("battle", 10, 0);
  const mixed = [c("flag:yellow", "critical"), c("pos:change", "chatty"), c("pit:open", "normal")];
  eq(p.filter(mixed, ctx({ nearestGapS: 1 })).map((x) => x.key).join(","), "flag:yellow", "bagarre : sécurité seule");
  // Fin de bagarre : voisins > 3 s pendant 8 s.
  p.filter([], ctx({ nowS: 1000, nearestGapS: 5 }));
  p.filter([], ctx({ nowS: 1009, nearestGapS: 5 }));
  eq(p.regime.kind, "normal", "bagarre levée quand les voisins s'éloignent");

  p = new RadioPolicy();
  p.setRegime("home", 10, 1);
  eq(p.filter(mixed, ctx({ pitstops: 1 })).map((x) => x.key).join(","), "flag:yellow,pit:open", "ramener : sécurité + décisions");
  p.filter([], ctx({ pitstops: 2 }));
  eq(p.regime.kind, "normal", "ramener levé au prochain arrêt");

  p = new RadioPolicy();
  p.setRegime("quiet", 10, 0, 12);
  eq(p.filter(mixed, ctx({ lap: 11 })).length, 1, "tais-toi jusqu'au tour 12 : sécurité seule");
  p.filter([], ctx({ lap: 12 }));
  eq(p.regime.kind, "normal", "silence levé au tour 12");

  // Phases.
  p = new RadioPolicy();
  eq(p.filter([c("pos:change", "chatty")], ctx({ lap: 0 })).length, 0, "départ : pas de position au 1er tour");
  eq(p.filter([c("formation", "normal")], ctx({ lap: 0, racing: false })).length, 1, "briefing de formation autorisé");
  eq(p.filter([c("recall:track", "chatty")], ctx({ lap: 0 })).length, 1, "accueil au circuit autorisé avant le départ d'une course");
  p.filter([], ctx({ lap: 1, nowS: 100 }));
  eq(p.filter([c("pos:change", "chatty")], ctx({ lap: 1, nowS: 110 })).length, 0, "moins de 20 s après le tour 1 : silence");
  eq(p.filter([c("pos:change", "chatty")], ctx({ lap: 1, nowS: 125 })).length, 1, "après 20 s : on parle");
  eq(p.filter([c("pos:change", "chatty")], ctx({ inPits: true })).length, 0, "stands : pas de position");
  eq(p.filter([c("pit:done", "normal")], ctx({ inPits: true })).length, 1, "stands : messages de stand");
  eq(p.filter([c("recall:track", "chatty")], ctx({ inPits: true })).length, 1, "stands : l'accueil au circuit passe au garage");
  eq(p.filter([c("pit:open", "normal")], ctx({ remainingS: 600 })).length, 0, "20 dernières minutes : stratégie gelée");
  eq(p.filter([c("pit:box", "critical")], ctx({ remainingS: 600 })).length, 1, "le box critique reste");
  eq(p.filter([c("pit:open", "normal")], ctx({ remainingS: 1000, durationS: 2700 })).length, 1, "course de 45 min : à 16 min de la fin, la stratégie parle encore");
  eq(p.filter([c("pit:open", "normal")], ctx({ remainingS: 600, durationS: 2700 })).length, 0, "… gelée dans le dernier quart (11 min 15)");
  eq(p.filter([c("pit:open", "normal")], ctx({ remainingS: 1100, durationS: 4 * 3600 })).length, 0, "4 h : plafond de 20 min");
  eq(endFreezeS(300), 120, "course de 5 min : plancher de 2 min");
  eq(endFreezeS(null), 1200, "durée inconnue : 20 min");
  eq(p.filter([c("pos:change", "chatty"), c("lap:time", "chatty"), c("pit:open", "normal"), c("flag:yellow", "critical"), c("blue:x", "normal")], ctx({ denseTraffic: true })).map((x) => x.key).join(","), "flag:yellow,blue:x", "trafic dense : sécurité seule (drapeaux, bleus)");
  eq(p.filter([c("pos:change", "chatty")], ctx({ denseTraffic: true, phases: false })).length, 1, "phases coupées : le trafic dense ne bride pas");
  eq(p.filter([c("pos:change", "chatty")], ctx({ finished: true })).length, 0, "après le damier : silence");
  p.noteCrash(2000);
  eq(p.filter([c("pit:open", "normal")], ctx({ nowS: 2010 })).length, 0, "après un choc : sécurité seule");
  eq(p.filter([c("pit:open", "normal")], ctx({ nowS: 2040 })).length, 1, "30 s plus tard : retour");
  p.commit([c("pit:box", "critical")], ctx({ nowS: 3000 }));
  eq(p.filter([c("pos:change", "chatty")], ctx({ nowS: 3005 })).length, 0, "après un box : calme");
  eq(p.filter([c("pit:open", "normal")], ctx({ nowS: 3005 })).length, 1, "… sauf les décisions");
  eq(p.filter([c("pos:change", "chatty")], ctx({ phases: false, lap: 0 })).length, 1, "phases coupées : comportement historique");

  // Budgets.
  p = new RadioPolicy();
  const k = ctx({ lap: 20, nowS: 5000 });
  p.commit([c("pos:change", "chatty")], k);
  eq(p.filter([c("gap:ahead", "chatty")], k).length, 0, "situation : une fois par tour");
  eq(p.filter([c("gap:ahead", "chatty")], ctx({ lap: 21, nowS: 5100 })).length, 1, "tour suivant : de nouveau");
  p.commit([c("group:lap", "chatty")], k);
  eq(p.filter([c("lap:time", "chatty")], ctx({ lap: 22, nowS: 5200 })).length, 0, "confort : pas avant 3 tours");
  eq(p.filter([c("lap:time", "chatty")], ctx({ lap: 23, nowS: 5300 })).length, 1, "confort : au 3e tour");
  p.commit([c("closing:ahead:Bob", "normal"), c("opening:ahead:Bob", "chatty")], ctx({ lap: 30, nowS: 6000 }));
  eq(p.filter([c("rivalpit:Bob:1", "normal")], ctx({ lap: 30, nowS: 6001 })).length, 0, "2 messages max par rival et par tour");
  eq(p.filter([c("rivalpit:Bob:1", "normal")], ctx({ lap: 31, nowS: 6100 })).length, 1, "rival : budget remis à zéro au tour suivant");
  eq(p.filter([c("pos:change", "chatty")], ctx({ budgets: false, lap: 20, nowS: 5000 })).length, 1, "budgets coupés : historique");
  p.setRegime("essential", 40, 0);
  eq(p.filter([c("fastest", "chatty")], ctx({ lap: 50, nowS: 9000 })).length, 0, "essentiel : plus de confort");
}

function arbiterSuite() {
  section("radio — anti-redite (texte, A-B-A)");
  const a = new RadioArbiter();
  a.textRepeatLaps = TEXT_REPEAT_LAPS;
  const rain = (txt: string) => ({ key: "weather:rain", text: txt, prio: "normal" as const });
  eq(a.decide([rain("La pluie arrive")], 0, 1).spoken.length, 1, "A dit");
  eq(a.decide([rain("La pluie s'arrête")], 100, 2).spoken.length, 1, "B dit");
  const r = a.decide([rain("La pluie arrive")], 200, 3);
  eq(r.spoken.length, 0, "A redit 2 tours plus tard : bloqué");
  eq(r.rejected[0]?.reason, "repeat", "motif : redite");
  eq(a.decide([rain("La pluie arrive")], 300, 6).spoken.length, 1, "après 5 tours : de nouveau permis");
  eq(a.decide([c("flag:yellow", "critical")], 400, 7).spoken.length, 1, "sécurité 1");
  eq(a.decide([c("flag:yellow", "critical")], 401, 7).spoken.length, 1, "la sécurité n'est jamais bridée par la redite");
  const off = new RadioArbiter();
  off.decide([rain("La pluie arrive")], 0, 1);
  eq(off.decide([rain("La pluie arrive")], 100, 2).spoken.length, 1, "anti-redite coupé : historique");
}

function variantsSuite() {
  section("radio — variantes + prénom");
  eq(splitVariants("A | B |  C ").join("/"), "A/B/C", "découpe des variantes");
  eq(splitVariants("Sans variante").length, 1, "gabarit simple");
  const v = new VariantPicker(1);
  const said = [0, 1, 2, 3].map(() => v.pick("k", "A | B | C"));
  eq(said.join(""), "BCAB", "rotation depuis le départ tiré, sans répétition consécutive");
  eq(v.pick("simple", "Texte"), "Texte", "texte simple inchangé");

  const n = new NameDoser();
  const always = () => 0;
  eq(n.apply("Cris", "formation", "Briefing", 0, always), "Cris, Briefing", "départ : prénom dit");
  eq(n.apply("Cris", "race:final", "Dernier tour", NAME_GAP_S + 1, always), "Dernier tour", "jamais deux phrases de suite");
  eq(n.apply("Cris", null, "Autre", NAME_GAP_S + 2, always), "Autre", "phrase neutre");
  eq(n.apply("Cris", "race:final", "Dernier tour", NAME_GAP_S + 3, always), "Cris, Dernier tour", "ensuite, de nouveau permis");
  eq(n.apply("Cris", "pos:lead", "En tête", NAME_GAP_S + 10, always), "En tête", "pas avant 210 s");
  eq(n.apply("", "formation", "Briefing", 9999, always), "Briefing", "sans prénom : jamais");
}

// Gabarits livrés à variantes : chaque formulation garde les mêmes {{variables}}
// (sinon une annonce sur trois perd son chiffre), dans les 5 langues ; les
// réflexes (spotter, drapeaux jaune/rouge/FCY) restent une phrase unique.
function variantTemplatesSuite() {
  section("radio — gabarits à variantes (5 langues)");
  const bundles = { fr, en, es, de, it, pt, "pt-PT": ptPT } as unknown as Record<string, { live: Record<string, unknown> }>;
  const varsOf = (s: string) => [...new Set([...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].sort().join(",");
  const reflex = (k: string) => k.startsWith("vSpot") || ["vFlagYellow", "vFlagFcy", "vFlagStopped"].includes(k);
  const withVariants: Record<string, Set<string>> = {};
  for (const [lang, b] of Object.entries(bundles)) {
    const keys = new Set<string>();
    for (const [key, text] of Object.entries(b.live ?? {})) {
      if (!/^v[A-Z]/.test(key) || typeof text !== "string") continue;
      const v = splitVariants(text);
      if (v.length < 2) continue;
      keys.add(key);
      const ref = varsOf(v[0]);
      const odd = v.filter((x) => varsOf(x) !== ref);
      eq(odd, [], `${lang} ${key} : mêmes variables dans chaque variante (${ref || "aucune"})`);
      // Jusqu'à 8 formulations (D-50 : « énormément de variations », ça ne coûte que du stockage).
      const max = 8;
      ok(v.length <= max, `${lang} ${key} : au plus ${max} variantes`);
      ok(!reflex(key), `${lang} ${key} : réflexe sans variante`);
    }
    for (const k of ["vBoxBox", "vPuncture"]) ok(splitVariants(String(b.live[k])).length <= 2, `${lang} ${k} : 2 variantes au plus`);
    ok(keys.size >= 40, `${lang} : au moins 40 gabarits à variantes (${keys.size})`);
    withVariants[lang] = keys;
  }
  const ref = [...withVariants.fr].sort().join(",");
  for (const lang of ["en", "es", "de", "it", "pt", "pt-PT"]) {
    eq([...withVariants[lang]].sort().join(","), ref, `${lang} : mêmes gabarits à variantes qu'en français`);
  }
}

// Échec d'une réponse : la radio dit une phrase courte (jamais le message
// technique de l'écran), le rappel modèle / clé une seule fois.
function radioErrorsSuite() {
  section("radio — phrases d'échec (pas compris, coach indisponible)");
  eq(aiErrorKind("HTTP 404: {\"error\":\"models/x is not found\"}").kind, "model", "404 → modèle");
  eq(aiErrorKind("HTTP 400: model is no longer available to new users").kind, "model", "modèle retiré (400)");
  eq(aiErrorKind("HTTP 401: invalid key").kind, "key", "401 → clé");
  eq(aiErrorKind("HTTP 429: slow down").kind, "rate", "429 → limite");
  eq(aiErrorKind("HTTP 503: busy").code, "503", "5xx : code gardé pour l'écran");
  eq(aiErrorKind("error sending request for url").kind, "network", "réseau");
  eq(aiErrorKind("Pas de données live").kind, "other", "autre");

  const hinted = new Set<AiErrorKind>();
  eq(radioErrorKey("model", hinted), "coach.voiceHintModel", "1er échec de modèle : rappel");
  eq(radioErrorKey("model", hinted), "coach.voiceUnavailable", "ensuite : phrase courte");
  eq(radioErrorKey("key", hinted), "coach.voiceHintKey", "clé : son propre rappel");
  eq(radioErrorKey("network", new Set()), "coach.voiceUnavailable", "réseau : jamais de rappel");
  // Sans réponse locale : « pas compris » sans coach IA, « vérifie qu'il est branché » s'il est activé.
  eq(noAnswerKey(false, "auto"), "coach.voiceNotUnderstood", "coach IA coupé : pas compris");
  eq(noAnswerKey(true, "auto"), "coach.voiceUnavailable", "coach IA activé mais incomplet : vérifier le branchement");
  eq(noAnswerKey(true, "local"), "coach.voiceNotUnderstood", "test « sans IA » : pas compris");
  // Banc d'essai (assistant du premier lancement, Config) : la question demande le coach IA.
  eq(noAnswerKey(true, "auto", true), "coach.voiceTestNeedsAi", "banc d'essai, coach incomplet : il faut le coach IA");
  eq(noAnswerKey(false, "auto", true), "coach.voiceTestNeedsAi", "banc d'essai, coach coupé : il faut le coach IA");
  eq(noAnswerKey(true, "local", true), "coach.voiceNotUnderstood", "banc d'essai « sans IA » : pas compris");
  hinted.clear();
  eq(radioErrorKey("model", hinted), "coach.voiceHintModel", "après une réponse réussie : rappel de nouveau");

  const bundles = { fr, en, es, de, it } as unknown as Record<string, { coach: Record<string, string> }>;
  for (const [lang, b] of Object.entries(bundles)) {
    for (const k of ["voiceUnclear", "voiceUnavailable", "voiceNotUnderstood"]) {
      const v = splitVariants(b.coach[k] ?? "");
      ok(v.length === 3, `${lang} coach.${k} : 3 variantes`);
      ok(v.every((x) => x.length <= 70 && !x.includes("→")), `${lang} coach.${k} : phrases radio courtes`);
    }
    for (const k of ["voiceHintModel", "voiceHintKey"]) {
      const s = b.coach[k] ?? "";
      ok(!!s && splitVariants(s).length === 1 && s.length <= 90, `${lang} coach.${k} : rappel court, sans variante`);
    }
    // « Préparer la voix » : chaque formulation devient une phrase fixe préparée
    // (sinon Piper la dit à la place de la voix en ligne).
    for (const k of CLOUD_PREP_ANSWER_KEYS) {
      const [ns, key] = k.split(".");
      const tpl = (b as unknown as Record<string, Record<string, string>>)[ns]?.[key] ?? "";
      eq(fixedPhrases([tpl], (x) => x).length, splitVariants(tpl).length, `${lang} ${k} : toutes les formulations préparables`);
    }
  }
}

function proximitySuite() {
  section("radio — easter egg insultes");
  ok(isInsult("ta mère", "fr"), "FR : ta mère");
  ok(isInsult("Putain !", "fr"), "FR : putain, ponctuation");
  ok(isInsult("espèce d'enculé", "fr"), "FR : accents ignorés");
  ok(isInsult("fuck", "fr") && isInsult("fuick", "fr"), "anglais valable en français (et la faute de frappe)");
  ok(!isInsult("contrôle de traction", "fr"), "FR : « con » seulement en mot entier");
  ok(!isInsult("réputation des pneus", "fr"), "FR : « pute » seulement en mot entier");
  ok(!isInsult("con gasolina", "es") && !isInsult("con la benzina", "it"), "ES/IT : « con » = avec");
  ok(isInsult("Scheiße", "de") && isInsult("vaffanculo", "it") && isInsult("mierda", "es"), "DE/IT/ES");
  ok(["PD !", "pé dé", "tarlouze", "trou du cul"].every((word) => isInsult(word, "fr")), "FR : formes courtes et expressions");
  ok(!isInsult("fichier PDF", "fr") && !isInsult("pdv", "fr"), "FR : pd reste un mot entier");
  ok(isInsult("dickhead", "en") && isInsult("maricón", "es") && isInsult("Schwuchtel", "de") && isInsult("testa di cazzo", "it"), "EN/ES/DE/IT : nouvelles entrées");
  ok(isInsult("porra", "pt") && isInsult("vai tomar no cu", "pt") && isInsult("filho da puta", "pt") && isInsult("Desgraçado!", "pt"), "PT : jurons courants, accents ignorés");
  ok(!isInsult("quanto combustível eu tenho", "pt") && !isInsult("cuidado com o carro de trás", "pt"), "PT : mots entiers seulement (« cu » ≠ « cuidado »)");
  eq(withoutInsults("Porra, quanto combustível?", "pt"), "quanto combustivel", "PT : juron retiré avant la question");
  eq(withoutInsults("Trou du cul, combien d’essence ?", "fr"), "combien d essence", "expression retirée avant la question");
  ok(!route("ta mère", "fr").intent, "« ta mère » : aucune intention, l'easter egg répond");
  ok(!!route("putain combien d'essence", "fr").intent, "juron + vraie question : la question gagne");
  eq(withoutInsults("Putain mais donne-moi les pneus", "fr"), "mais donne moi les pneus", "jurons retirés");
  eq(withoutInsults("espèce de fils de pute", "fr"), "espece de", "expression longue retirée d'un bloc");
  ok(hasRequest(withoutInsults("putain mais donne moi les pneus", "fr")), "juron + demande : demande gardée");
  ok(!hasRequest(withoutInsults("ta mère la pute", "fr")), "juron seul : pas de demande");
  ok(!hasRequest(withoutInsults("putain de merde", "fr")), "juron seul (de) : pas de demande");
  resetInsults();
  eq(countInsult(1_000), 1, "série : 1re");
  eq(countInsult(2_000), 2, "série : 2e");
  for (let i = 3; i <= INSULT_WARN_AT; i++) countInsult(i * 1_000);
  eq(INSULT_WARN_AT, 5, "avertissement à la 5e insulte d'affilée");
  eq(countInsult(400_000), 1, "série remise à zéro après 2 min");
  resetInsults();

  section("radio — répartie sans filtre (D-133)");
  const FACTS = ["T'es P# sur #", "T'es à # s du meilleur", "Ton dernier tour est # s plus lent", "T'as même pas purgé ta pénalité"];
  for (const m of ["huihui_ai/qwen3-abliterated:8b", "Llama-3.1-8B-Lexi-Uncensored", "dolphin3:8b", "gemma-3-12b-it-heretic"]) ok(isUncensoredModel(m), `non censuré : ${m}`);
  for (const m of ["", "qwen3:8b", "gemini-3-flash", "gpt-5-mini", "claude-haiku-5-5", "mistral-small", "llama-3.3-70b-versatile"]) ok(!isUncensoredModel(m), `classique : ${m}`);
  const voice = { aiProvider: "ollama", aiModel: "dolphin3:8b", aiVoiceProvider: "", aiVoiceModel: "", aiProviderKeys: {}, aiInsultBack: true };
  ok(insultsBack(voice), "réglage + modèle non censuré : il rend les insultes");
  ok(!insultsBack({ ...voice, aiInsultBack: false }), "réglage coupé : non");
  ok(!insultsBack({ ...voice, aiVoiceModel: "qwen3:8b" }), "c'est le modèle vocal qui compte");
  const car = (o: Partial<LiveStanding>) => ({ vehicle_class: "GT3", class_position: 1, best_lap_time: 100, last_lap_time: 100, num_penalties: 0, is_player: false, ...o }) as LiveStanding;
  const grid = [car({}), car({ class_position: 2 }), car({ class_position: 3, best_lap_time: 102.4, last_lap_time: 104.4, num_penalties: 1, is_player: true }), car({ vehicle_class: "Hyper", best_lap_time: 80 })];
  eq(banterFacts(grid, FACTS), ["T'es P3 sur 3", "T'es à 2.4 s du meilleur", "Ton dernier tour est 2.0 s plus lent", "T'as même pas purgé ta pénalité"], "munitions : les vrais chiffres, dans sa classe");
  eq(banterFacts([], FACTS), [], "hors séance : aucune munition");
  eq(banterFacts([car({ is_player: true, best_lap_time: 0, last_lap_time: 0 })], FACTS), [], "seul et sans tour : aucune munition");
  const msgs = (n: number, line: string) => banterMessages({ name: "Alex", woman: n > 0.5, language: "French", said: "ta gueule", line, swear: "abruti", examples: ["a", "b"], past: [{ said: "nul", reply: "déjà dit" }], rand: () => n });
  const old = (reply: string) => [{ said: "", reply }];
  const idioms = ["Tu fais pitié", "T'es une brêle"];
  eq([pickLine(["T'es P14 sur 17"], idioms, [], () => 0.1), pickLine(["T'es P14 sur 17"], idioms, [], () => 0.9), pickLine(["T'es P14 sur 17"], idioms, old("P14, bravo."), () => 0.1)], ["T'es P14 sur 17", "T'es une brêle", "Tu fais pitié"], "un fait de temps en temps, jamais deux fois le même");
  eq([pickLine([], idioms, old("Tu fais vraiment pitié, connard."), () => 0), pickLine([], ["Tu fais pitié"], old("Tu fais pitié"), () => 0), pickLine([], [], [])], ["T'es une brêle", "Tu fais pitié", ""], "une expression par réponse, pas deux fois de suite");
  eq([pickName(["connard", "abruti", "tocard"], "sale connard", old("Tu fais pitié, abruti."), "fr", () => 0), pickName(["connard"], "connard", [], "fr")], ["tocard", ""], "gros mot : ni celui du pilote, ni un déjà servi");
  ok(msgs(0, "FAIT")[0].content.includes("FAIT"), "consigne : la munition choisie");
  const say = (reply: string, line = "Tu fais pitié") => goodComeback(reply, { said: "ta gueule", line, past: [{ said: "nul", reply: "Ton cerveau rame, mais le mien parle encore." }], lang: "fr" });
  eq([say("T'es 14e sur 17, champion.", "T'es P14 sur 17"), say("Tu fais pitié avec tes 200 mètres."), say("Ton cerveau rame encore, le mien aussi.", "Ton cerveau rame"), say("Tu fais pitié, abruti."), say("T'es un marteau pincé.")], [true, false, false, true, false], "chiffre inventé, redite et phrase hors consigne refusés");
  ok(/Answer only the insult/.test(msgs(0, "")[0].content) && /Never about origin/.test(msgs(0, "")[0].content), "consigne : l'injure seule, et les limites");
  eq(msgs(0, "").slice(1).map((m) => `${m.role}:${m.content}`), ["user:nul", "assistant:déjà dit", "user:ta gueule"], "la dispute continue : échanges d'avant, puis l'injure telle quelle");
  ok(echoes("Tu es trop conne, mais au moins tu parles.", "t'es conne", "fr") && echoes("Connard toi-même.", "sale connard", "fr"), "injure répétée : refusée");
  ok(!echoes("Venant de toi, c'est presque un diplôme.", "t'es conne", "fr") && !echoes("Tu me fatigues, abruti.", "tu me dis de la merde", "fr"), "vraie réponse : gardée");
  eq(cleanComeback("Ingénieur : « Ferme-la, connard. »\n(explication)", "fr"), "Ferme-la, connard.", "étiquette, guillemets et explication retirés");
  eq(cleanComeback("t'es le boulet de l'équipe", "fr"), "T'es le boulet de l'équipe.", "majuscule et point ajoutés");
  eq(cleanComeback("Ta mère conduit mieux.", "fr"), "", "rien de dicible : phrase toute prête");
  const salty = "Alex, tu freines comme une merde. T'as 1.5 s de retard, connard.";
  eq(keepDecent(salty, "fr"), salty, "gros mots gardés tels quels, décimale comprise");
  eq(keepDecent("Tu roules comme un pied. Ta mère conduit mieux ! Allez, pousse.", "fr"), "Tu roules comme un pied. Allez, pousse.", "phrase sur la famille retirée");
  const never: [string, string][] = [["Sale PD.", "fr"], ["Hijo de puta.", "es"], ["Du Hurensohn!", "de"], ["Frocio.", "it"], ["Seu viado!", "pt"], ["Ты пидор.", "ru"], ["Ty pedale!", "pl"], ["Vuile flikker.", "nl"], ["Kill yourself.", "fr"]];
  for (const [text, l] of never) eq(keepDecent(text, l), "", `jamais dit (${l})`);
  for (const [text, l] of [["Tu pilotes en violet, enfin presque.", "fr"], ["Behind you, idiot.", "en"], ["Du fährst wie ein Idiot.", "de"], ["Tes pneus sont râpés, tu es en retard.", "fr"], ["Wciśnij pedał, idioto.", "pl"], ["O macaco está pronto, idiota.", "pt"]]) eq(keepDecent(text, l), text, `mot voisin gardé (${l})`);

  section("radio — spotter de proximité");
  const none = { left: false, right: false };
  ok(occupiedSides([{ lat: -2.5, lon: 1, dv: 0 }], none).left, "voiture à gauche");
  ok(occupiedSides([{ lat: 2.5, lon: -4, dv: 0 }], none).right, "voiture à droite, un peu derrière");
  ok(!occupiedSides([{ lat: 0.3, lon: 3, dv: 0 }], none).right, "juste devant (même ligne) : pas à côté");
  ok(!occupiedSides([{ lat: 2.5, lon: 8, dv: 0 }], none).right, "trop loin devant");
  ok(!occupiedSides([{ lat: 2.5, lon: 0, dv: 20 }], none).right, "passe en éclair : ignorée");
  ok(occupiedSides([{ lat: 2.5, lon: 5.2, dv: 0 }], { left: false, right: true }).right, "hystérésis de sortie");

  const s = new ProximitySpotter();
  const L = [{ lat: -2.5, lon: 0, dv: 0 }];
  eq(s.update(L, 50, false, 0), null, "non calibré : muet");
  eq(s.update(L, 50, true, 1), null, "1re trame : on attend la confirmation");
  eq(s.update(L, 50, true, 1.05), "left", "2e trame : voiture à gauche");
  const both = [...L, { lat: 2.4, lon: 1, dv: 0 }];
  s.update(both, 50, true, 2);
  eq(s.update(both, 50, true, 2.05), "three", "trois de front");
  s.update(L, 50, true, 3);
  eq(s.update(L, 50, true, 3.05), "clearRight", "la droite se libère");
  eq(s.update(L, 50, true, 8.1), "still", "rappel « toujours là »");
  s.update([], 50, true, 9);
  eq(s.update([], 50, true, 9.05), "clear", "libre");
  eq(s.update(L, 5, true, 10), null, "à l'arrêt : muet");
  ok(skipCallAtStart("still", 10, 0), "course, 1er tour : pas de « toujours là »");
  ok(!skipCallAtStart("left", 10, 0), "course, 1er tour : « voiture à gauche » reste");
  ok(!skipCallAtStart("clear", 10, 0), "course, 1er tour : « libre » reste");
  ok(!skipCallAtStart("still", 10, 1), "course, après le 1er tour : « toujours là » revient");
  ok(!skipCallAtStart("still", 5, 0), "essais : « toujours là » inchangé");
}

const diag = (lap: number, uid = "c3", n = 3): CoachDiagnostic =>
  ({
    code: "brake-timing",
    corner_uid: uid,
    n,
    lapNum: lap,
    magnitude: 20,
    sign: 1,
    unit: "m",
    relative: false,
  }) as unknown as CoachDiagnostic;

const diagnostic = (d: CoachDiagnostic): DiagResult => ({ kind: "diagnostic", diag: d }) as unknown as DiagResult;
const none = { kind: "none" } as unknown as DiagResult;
const calm = (t: number) => ({ throttle: 100, speed: 200, dist: 0, elapsed: t });

function rigorSuite() {
  section("radio — coach rigoureux (verdict mesuré)");
  ok(judgeTip([0.4, 0.5, 0.45], [0.1]) === null, "pas assez de passages après : pas de verdict");
  eq(judgeTip([0.4, 0.5, 0.45, 0.42], [0.1, 0.12, 0.08]), "better", "net progrès : mieux");
  eq(judgeTip([0.1, 0.12, 0.08], [0.4, 0.5, 0.45]), "worse", "net recul : pire");
  eq(judgeTip([0.3, 0.32, 0.29], [0.31, 0.3, 0.3]), null, "pas encore d'écart : on attend");
  eq(judgeTip([0.3, 0.32, 0.29], [0.31, 0.3, 0.3, 0.29, 0.32, 0.31]), "unchanged", "6 passages sans écart : inchangé");
  ok(welch([0.4, 0.5], [0.1, 0.1]).diff < 0, "diff négative = plus rapide après");

  const practice = policyFor("practice");
  const run = (before: number[], after: number[]) => {
    const st = createCoachVoiceState();
    let t = 0;
    let lap = 1;
    // Passages mesurés propres (la base « avant »), puis le passage fautif
    // confirmé par le moteur → conseil dit dans la fenêtre calme.
    for (const dt of before) {
      observeCorner(st, { corner_uid: "c3", n: 3, lapNum: lap++, dtVsRef: dt }, none, (t += 10), practice);
    }
    observeCorner(st, { corner_uid: "c3", n: 3, lapNum: lap, dtVsRef: before[0] }, diagnostic(diag(lap)), (t += 10), practice);
    lap++;
    const tip = stepCoachVoice(st, calm(t), [], 0);
    const outs = [];
    for (const dt of after) {
      observeCorner(st, { corner_uid: "c3", n: 3, lapNum: lap++, dtVsRef: dt }, none, (t += 10), practice);
      const m = stepCoachVoice(st, calm(t), [], 0);
      if (m) outs.push(m);
    }
    return { st, tip, outs };
  };
  const better = run([0.4, 0.45, 0.5], [0.05, 0.06, 0.04]);
  ok(!!better.tip, "conseil dit");
  ok(!!better.tip?.follow, "1re fois : annonce de la vérification");
  ok(better.outs.some((m) => m.kind === "resolved"), "progrès mesuré → « c'est mieux »");

  const worse = run([0.1, 0.12, 0.08], [0.5, 0.55, 0.6]);
  ok(worse.outs.some((m) => m.kind === "worse"), "recul mesuré → « oublie mon conseil »");
  ok(worse.st.closed.has("c3"), "virage clos pour la séance");
  // Un nouveau défaut sur un virage clos ne relance pas de conseil.
  observeCorner(worse.st, { corner_uid: "c3", n: 3, lapNum: 99, dtVsRef: 0.5 }, diagnostic(diag(99)), 9999, practice);
  ok(!worse.st.pending, "virage clos : plus de conseil");

  // Historique (rigueur coupée) : deux passages propres → « voilà, c'est ça ».
  const st = createCoachVoiceState();
  let t = 0;
  observeCorner(st, { corner_uid: "c3", n: 3, lapNum: 1, dtVsRef: 0.4 }, diagnostic(diag(1)), (t += 10), practice);
  stepCoachVoice(st, calm(t), [], 0);
  observeCorner(st, { corner_uid: "c3", n: 3, lapNum: 2, dtVsRef: 0.3 }, none, (t += 10), practice);
  observeCorner(st, { corner_uid: "c3", n: 3, lapNum: 3, dtVsRef: 0.3 }, none, (t += 10), practice);
  const legacy = stepCoachVoice(st, calm(t), [], 0);
  eq(legacy?.kind, "resolved", "rigueur coupée : comportement historique");
}

function commandsSuite() {
  section("radio — nombres allemands");
  eq(normalize("wie groß ist der abstand zur dreiundneunzig", "de"), "wie gross ist der abstand zur 93", "soudé, comme Vosk l'écrit");
  eq(normalize("drei und neunzig", "de"), "93", "en mots séparés");
  eq(normalize("einundsiebzig", "de"), "71", "71");
  eq(normalize("fünfundachtzig prozent", "de"), "85 prozent", "85");
  eq(normalize("neunundneunzig", "de"), "99", "99");
  eq(normalize("achtunddreißig", "de"), "38", "dizaines d'avant, soudées aussi");
  eq(normalize("zwanzig liter", "de"), "20 liter", "dizaine seule inchangée");
  eq(normalize("drei und vier", "de"), "3 und 4", "« und » entre deux unités : pas un composé");

  section("radio — oui / non en reconnaissance stricte");
  for (const [lang, yes, no] of [["fr", "oui", "non"], ["en", "yes", "no"], ["es", "sí", "no"], ["de", "ja", "nein"], ["it", "sì", "no"], ["pt", "sim", "não"]]) {
    ok(buildGrammar(lang).includes(yes) && buildGrammar(lang).includes(no), `${lang} : dans la grammaire`);
    eq(matchIntent(yes, lang), "yes", `${lang} : « ${yes} »`);
    eq(matchIntent(no, lang), "no", `${lang} : « ${no} »`);
    eq(commandFromPhrases("", yes, lang, true), "yes", `${lang} : stricte seule, avec IA`);
  }
  eq(matchIntent("pit now", "en"), "pit", "« no » n'est pas cherché à l'intérieur des mots");
  eq(matchIntent("si entro", "es"), "pit", "« si » seul ne détourne pas « si entro »");
  eq(matchIntent("wie viele runden", "de"), "remaining", "le reste de la grammaire ne bouge pas");
  eq(commandFromPhrases("bla bla", "non", "fr", true), null, "un « non » strict ne remplace pas une dictée libre");

  section("radio — libellés du testeur");
  const labelled = [
    ...PIT_CMDS,
    "watch", "alarm", "voiceNote", "yes", "no",
    "lapPrefEvery", "lapPrefBest", "lapPrefNone", "lapPrefAuto",
    "rateUseful", "rateUseless", "rateLate", "rateWrong",
    "radioBattle", "radioHome", "radioEssential", "radioQuiet", "radioNormal",
  ];
  for (const [lang, dict] of Object.entries({ fr, en, es, de, it })) {
    const cfg = (dict as unknown as { config: Record<string, string> }).config;
    const missing = labelled.filter((id) => !cfg[`spotterCmd${id[0].toUpperCase()}${id.slice(1)}`]);
    eq(missing, [], `${lang} : toutes les commandes ont un libellé`);
  }
  eq((fr as unknown as { config: Record<string, string> }).config.engineerTestVia_fallback, "Pas compris (rien de reconnu)", "le testeur dit ce que la réponse dit");

  section("radio — câblage de la boucle (lecture du code)");
  {
    const loop = readFileSync("src/lib/engineer/useRaceEngineer.ts", "utf8");
    ok(!/say\("prefs:ask"[^\n]*\n\s*engineer\.markAsked/.test(loop), "question des chronos : pas marquée à la proposition");
    ok(/onHeard: \(\) => engineer\.markAsked/.test(loop), "… mais une fois entendue");
    ok(/lastLapWasOut\.current\)\s*\n?\s*say\("fastest:me"/.test(loop), "« meilleur temps » : pas au bout de l'out-lap");
    ok(/useEffect\(\(\) => \{\s*if \(!voiceOn \|\| !quietZones\)/.test(loop), "garde du pilote : suit l'interrupteur vocal, pas la page Live");
  }

  section("radio — commandes vocales");
  eq(route("on se bat", "fr").intent, "radioBattle", "FR : on se bat");
  eq(route("juste l'essentiel", "fr").intent, "radioEssential", "FR : juste l'essentiel");
  const q = route("tais-toi jusqu'au tour 12", "fr");
  eq(q.intent, "radioQuiet", "FR : tais-toi jusqu'au tour N");
  eq(q.entities.lap, 12, "FR : tour lu");
  eq(route("tais toi", "fr").intent, "mute", "« tais-toi » seul = coupure totale (inchangé)");
  eq(route("on ramène la voiture", "fr").intent, "radioHome", "FR : on ramène la voiture");
  eq(route("tu peux reparler", "fr").intent, "radioNormal", "FR : reprise");
  eq(route("coach moi", "fr").intent, "coachMe", "FR : coach-moi");
  // Sans IA utilisable : une supposition même sous le seuil, sans changer la décision.
  const sure = route("combien d'essence", "fr");
  eq(sure.guess, sure.intent, "supposition = intention quand elle est sûre");
  const judged = route("tu penses que les pneus vont tenir", "fr");
  eq(judged.intent, null, "question de jugement : toujours laissée à l'IA");
  ok(judged.guess !== null, "… mais une supposition locale existe pour le cas sans IA");
  eq(route("raconte-moi une blague", "fr").guess, null, "rien de reconnu : aucune supposition");
  // Liste des commandes (phrases éditables) : dictée libre puis stricte.
  eq(commandFromPhrases("carburant", "", "fr", true), "fuel", "phrase courte de la liste, même avec IA");
  eq(commandFromPhrases("bla bla", "carburant", "fr", true), "fuel", "secours : la lecture stricte trouve la commande");
  eq(commandFromPhrases("est-ce que tu penses que celui de devant va craquer", "", "fr", true), null, "question longue → laissée à l'IA");
  ok(commandFromPhrases("est-ce que tu penses que celui de devant va craquer", "", "fr", false) !== null, "… mais sans IA, la liste répond");
  ok(isAction("radioBattle") && isAction("mute") && !isAction("fuel"), "commandes qui agissent repérées");
  eq(route("où est-ce que je perds du temps", "fr").intent, "whereLose", "FR : où je perds");
  eq(route("quiet until lap 20", "en").entities.lap, 20, "EN : lap read");
  eq(route("just the essentials", "en").intent, "radioEssential", "EN : essentials");
  eq(route("where am i losing time", "en").intent, "whereLose", "EN : where am I losing");
  eq(route("solo lo esencial", "es").intent, "radioEssential", "ES");
  eq(route("wo verliere ich zeit", "de").intent, "whereLose", "DE");
  eq(route("silenzio radio", "it").intent, "radioQuiet", "IT");
  eq(route("só o essencial", "pt").intent, "radioEssential", "PT");
  eq(route("onde eu perco tempo", "pt").intent, "whereLose", "PT");
  eq(route("silêncio no rádio", "pt").intent, "radioQuiet", "PT");
  eq(route("cala a boca", "pt").intent, "mute", "PT : « cala a boca » coupe la radio");
  eq(route("ma bagarre", "fr").intent, "rival", "« ma bagarre » reste une question sur le rival");
}

// ── « Préparer la voix » (voix en ligne) ────────────────────────────────────

function cloudPrepSuite() {
  section("radio — préparer la voix en ligne");
  // Priorité de chaque gabarit sans variable dit par l'ingénieur, relue dans le
  // source : la 1re priorité littérale qui suit `"live.vX"` dans l'instruction, ou
  // dans la suivante (texte choisi d'abord, puis `say(…)`). Seuls les littéraux
  // passés à `t(…)`, y compris en ternaire, comptent (pas les listes ni les tables).
  const src = readFileSync("src/lib/engineer/useRaceEngineer.ts", "utf8");
  const prios = new Map<string, Set<string>>();
  const PRIO = /"(spotter|critical|normal|chatty|coach)"/;
  for (const m of src.matchAll(/"live\.(v\w+)"(?=\s*[):])/g)) {
    const rest = src.slice(m.index! + m[0].length);
    const end = rest.search(/;|\},/);
    const stmt = end < 0 ? rest : rest.slice(0, end);
    const next = end < 0 ? "" : rest.slice(end + 1, end + 1 + Math.max(0, rest.slice(end + 1).search(/;|\},/)));
    const p = PRIO.exec(stmt)?.[1] ?? PRIO.exec(next)?.[1] ?? "?";
    if (!prios.has(m[1])) prios.set(m[1], new Set());
    prios.get(m[1])!.add(p);
  }
  // Phrases fixes = sans variable dans le catalogue des annonces. Exceptions :
  // jamais dites seules (suivies d'un temps au tour, préfixe de « Répète ») ou plus dites.
  // Morceaux jamais dits seuls : le bilan au damier et la mémoire du circuit sont
  // assemblés morceau par morceau (`debriefRadio.ts`, `trackRecall.ts`) ; la phrase entière
  // n'est jamais préparée (l'accueil se recolle : `SEGMENT_PHRASE_KEYS`).
  const NOT_ALONE = new Set([
    "vBestLap",
    "vLastLap",
    "vRepeatPrefix",
    "vCornerWatching",
    "vDebriefWin",
    "vDebriefNoPlace",
    "vDebriefGain1",
    "vDebriefLost1",
    "vDebriefEnd",
    "vChequeredHome",
    "vDebriefDnf",
    "vDebriefDq",
    "vRecallIntro",
    "vArrivalCommunityTop",
    // Morceau du résumé de reprise du volant (`takeoverBrief.ts`), jamais dit seul.
    "vTakeoverDamage",
  ]);
  const catalog = new Map(VOICE_MESSAGE_GROUPS.flatMap((g) => g.items.map((m) => [m.key, m] as const)));
  for (const k of [...prios.keys()]) if (catalog.get(k)?.vars.length || NOT_ALONE.has(k)) prios.delete(k);
  const cloudOnly = (k: string) => [...(prios.get(k) ?? [])].every((p) => p === "normal" || p === "chatty");
  for (const k of CLOUD_PREP_KEYS) {
    ok(prios.has(k), `${k} est dit par l'ingénieur`);
    ok(cloudOnly(k), `${k} jamais en critical/spotter/coach (vu : ${[...(prios.get(k) ?? [])].join(",")})`);
  }
  for (const [k] of prios) {
    if (cloudOnly(k)) ok(CLOUD_PREP_KEYS.includes(k), `${k} (normal/chatty, sans variable) est préparé`);
  }
  for (const k of ["vFlagYellow", "vPuncture", "vBoxBox", "vPenalty", "vSpotLeft", "vCornerWatching"]) {
    ok(!CLOUD_PREP_KEYS.includes(k), `${k} (sécurité, spotter ou coach) hors de la liste « information »`);
  }

  // Phrases urgentes : chaque gabarit critique/spotter sans variable est préparé
  // (la voix en ligne ne les dit que depuis le cache), et seulement eux.
  for (const [k, ps] of prios) {
    if ([...ps].some((p) => p === "critical" || p === "spotter")) {
      ok(CLOUD_PREP_ALERT_KEYS.includes(k), `${k} (urgent, sans variable) est dans les phrases urgentes`);
    }
  }
  for (const m of src.matchAll(/"live\.(vSpot\w+)"/g)) {
    ok(CLOUD_PREP_ALERT_KEYS.includes(m[1]), `spotter ${m[1]} préparé`);
  }
  ok(CLOUD_PREP_ALERT_KEYS.every((k) => !CLOUD_PREP_KEYS.includes(k)), "aucune clé dans les deux listes");
  eq(cloudPrepKeys().length, CLOUD_PREP_KEYS.length + CLOUD_PREP_EXTRA_KEYS.length + CLOUD_PREP_ALERT_KEYS.length, "tout est préparé : information + urgentes, quel que soit le réglage");
  eq([...CLOUD_PREP_EXTRA_KEYS], [...SIDE_CALLOUT_KEYS], "records et repères : tous préparés");
  ok(CLOUD_PREP_EXTRA_KEYS.every((k) => !CLOUD_PREP_KEYS.includes(k) && !CLOUD_PREP_ALERT_KEYS.includes(k)), "records et repères : dans une seule liste");
  // Toute phrase fixe du catalogue des annonces est préparée, même dite hors de l'ingénieur.
  const prepared = new Set(cloudPrepKeys());
  for (const g of VOICE_MESSAGE_GROUPS)
    for (const m of g.items)
      if (!m.vars.length && !NOT_ALONE.has(m.key)) ok(prepared.has(m.key), `${m.key} (phrase fixe du catalogue) est préparée`);

  // Voix en ligne : en direct pour l'information et les réponses, depuis le cache
  // pour l'urgent, jamais pour l'urgent avec « alertes en voix locale ».
  eq(cloudModeFor("normal", false, false), "live", "information : en direct");
  eq(cloudModeFor("chatty", false, true), "live", "bavard : en direct, même alertes locales");
  eq(cloudModeFor("critical", true, true), "live", "réponse au pilote : en direct");
  for (const p of ["critical", "spotter", "coach"] as const) {
    eq(cloudModeFor(p, false, false), "cached", `${p} : seulement préparé`);
    eq(cloudModeFor(p, false, true), "off", `${p} : Piper (alertes en voix locale)`);
  }
  eq(cloudModeFor("spotter", true, false), "cached", "le spotter n'attend jamais le réseau");

  // Toutes les variantes sans variable, y compris les chiffres fixes.
  eq(
    fixedPhrases(["Box | Box | Rentre au stand", "Écart {{d}}", "Tour 3 | Dernier tour"], (s) => s),
    ["Box", "Rentre au stand", "Tour 3", "Dernier tour"],
    "variantes découpées, doublons et gabarit à variable écartés, chiffre fixe conservé",
  );
  eq(fixedPhrases(["a | b"], (s) => s.toUpperCase()), ["A", "B"], "normalisation appliquée à chaque variante");
  const bundles = { fr, en, es, de, it } as unknown as Record<string, { live: Record<string, string> }>;
  for (const [lang, b] of Object.entries(bundles)) {
    ok(CLOUD_PREP_EXTRA_KEYS.every((k) => typeof b.live[k] === "string" && b.live[k].includes("|") && !b.live[k].includes("{{")), `${lang} : records et repère, avec variantes, sans variable`);
    const tpls = CLOUD_PREP_KEYS.map((k) => b.live[k]);
    ok(tpls.every((x) => typeof x === "string" && x.length > 0), `${lang} : chaque gabarit existe`);
    const phrases = fixedPhrases(tpls, (s) => s);
    ok(phrases.length >= CLOUD_PREP_KEYS.length, `${lang} : au moins une phrase par gabarit (${phrases.length})`);
    ok(phrases.every((p) => !p.includes("{{") && !p.includes("|")), `${lang} : phrases fixes, une variante chacune`);
    const alerts = CLOUD_PREP_ALERT_KEYS.map((k) => b.live[k]);
    ok(alerts.every((x) => typeof x === "string" && x.length > 0 && !x.includes("{{")), `${lang} : chaque gabarit urgent existe, sans variable`);
    const alertPhrases = fixedPhrases(alerts, (s) => s);
    ok(alertPhrases.length >= CLOUD_PREP_ALERT_KEYS.length, `${lang} : au moins une phrase urgente par gabarit (${alertPhrases.length})`);
    // Crevaison / roue arrachée nommées : chaque roue préparée, variante par variante.
    const wb = b as unknown as { live: { wheelVoice: Record<string, string> } };
    const names = ["fl", "fr", "rl", "rr"].map((w) => wb.live.wheelVoice[w]);
    for (const k of CLOUD_PREP_WHEEL_KEYS) {
      const tpl = b.live[k];
      ok(typeof tpl === "string" && tpl.includes("{{wheel}}"), `${lang} ${k} : gabarit à roue nommée`);
      const wheelPhrases = fixedPhrases(wheelTemplates(tpl, names), (s) => s);
      eq(wheelPhrases.length, 4 * splitVariants(tpl).length, `${lang} ${k} : 4 roues × variantes préparées`);
      ok(wheelPhrases.some((p) => p.includes(names[0])), `${lang} ${k} : la roue est dans la phrase`);
    }
  }

  // TOUTES les phrases fixes de l'ingénieur sont préparées : réponses, débrief, notes…
  for (const [lang, b] of Object.entries(bundles)) {
    const live = b.live as Record<string, unknown>;
    const keys = new Set(spokenFixedKeys(live));
    const all = Object.keys(live).filter((k) => /^(v|sp|note)[A-Z]/.test(k) && typeof live[k] === "string" && !(live[k] as string).includes("{{"));
    eq(all.filter((k) => !keys.has(k)), [], `${lang} : toute phrase fixe de l'ingénieur est préparée`);
    ok([...keys].every((k) => !(live[k] as string).includes("{{")), `${lang} : aucun gabarit à variable dans la préparation`);
    for (const k of ["spNoSession", "spUnmuted", "spAck", "noteNoSession", "spInPits"]) ok(keys.has(k), `${lang} ${k} préparé`);
  }
  // Phrases du coach dites à la radio (accusé, garde-fous, erreurs) : toutes préparées.
  const coachSrc = readFileSync("src/lib/engineer/ask.ts", "utf8") + readFileSync("src/lib/engineer/radioErrors.ts", "utf8");
  for (const m of coachSrc.matchAll(/"(coach\.(?:voice|guard)[A-Za-z0-9]+)"/g)) {
    if (m[1].endsWith("Toast")) continue; // toast, pas la radio
    // Gabarit à variable (tour, voiture) : synthétisé au moment de le dire, jamais préparé.
    const tpl = (bundles.fr as Record<string, Record<string, unknown>>).coach?.[m[1].slice("coach.".length)];
    if (typeof tpl === "string" && tpl.includes("{{")) continue;
    ok(CLOUD_PREP_ANSWER_KEYS.includes(m[1]), `${m[1]} (dit à la radio) est préparé`);
  }
  // Réponses au pilote (questions, boutons, notes) : voix en ligne permise (announceAnswer),
  // jamais traitées comme une alerte (sinon Piper avec « alertes en voix locale »).
  for (const f of ["src/lib/engineer/ask.ts", "src/lib/useRadioAudio.ts", "src/lib/useSpotter.ts", "src/lib/useVoiceNotes.ts"]) {
    ok(!/\bannounce\(/.test(readFileSync(f, "utf8")), `${f} : réponses au pilote par announceAnswer`);
  }

  approx(estimateCostUsd("openai", "gpt-4o-mini-tts", 1_000_000), 15, 1e-9, "OpenAI ≈ 15 $/M caractères");
  approx(estimateCostUsd("openai", "tts-1-hd", 1_000_000), 30, 1e-9, "tts-1-hd plus cher");
  approx(estimateCostUsd("inconnu", "", 2_000), 0.1, 1e-9, "fournisseur inconnu : tarif prudent");
}

// ── Annonces chiffrées assemblées (voix en ligne) ───────────────────────────

function cloudSegmentsSuite() {
  section("radio — annonces chiffrées assemblées");
  const n = (v: number, lang: string, form?: "plain" | "masc" | "fem") => numberSegments(v, lang, form);

  // Nombres en toutes lettres, accords compris.
  eq(n(1, "fr", "fem"), ["une"], "FR : une minute");
  eq(n(21, "fr", "fem"), ["vingt-et-une"], "FR : vingt-et-une");
  eq(n(71, "fr"), ["soixante-et-onze"], "FR : soixante-et-onze");
  eq(n(80, "fr"), ["quatre-vingts"], "FR : quatre-vingts");
  eq(n(81, "fr", "fem"), ["quatre-vingt-une"], "FR : quatre-vingt-une");
  eq(n(99, "fr"), ["quatre-vingt-dix-neuf"], "FR : quatre-vingt-dix-neuf");
  eq(n(200, "fr"), ["deux cents"], "FR : deux cents");
  eq(n(201, "fr"), ["deux cent", "un"], "FR : deux cent un");
  eq(n(42, "en"), ["forty-two"], "EN : forty-two");
  eq(n(105, "en"), ["one hundred and", "five"], "EN : one hundred and five");
  eq(n(1, "es", "masc"), ["un"], "ES : un segundo");
  eq(n(21, "es", "fem"), ["veintiuna"], "ES : veintiuna vueltas");
  eq(n(35, "es"), ["treinta y cinco"], "ES : treinta y cinco");
  eq(n(100, "es"), ["cien"], "ES : cien");
  eq(n(101, "es"), ["ciento", "uno"], "ES : ciento uno");
  eq(n(200, "es", "fem"), ["doscientas"], "ES : doscientas vueltas");
  eq(n(1, "de"), ["eins"], "DE : eins");
  eq(n(1, "de", "fem"), ["eine"], "DE : eine Runde");
  eq(n(21, "de"), ["einundzwanzig"], "DE : einundzwanzig");
  eq(n(97, "de"), ["siebenundneunzig"], "DE : siebenundneunzig");
  eq(n(21, "it"), ["ventuno"], "IT : ventuno");
  eq(n(28, "it"), ["ventotto"], "IT : ventotto");
  eq(n(23, "it"), ["ventitré"], "IT : ventitré");
  eq(n(1, "it", "masc"), ["un"], "IT : un giro");
  eq(n(1, "pt"), ["um"], "PT : um");
  eq(n(2, "pt", "fem"), ["duas"], "PT : duas voltas");
  eq(n(21, "pt", "fem"), ["vinte e uma"], "PT : vinte e uma voltas");
  eq(n(32, "pt", "masc"), ["trinta e dois"], "PT : trinta e dois segundos");
  eq(n(16, "pt"), ["dezesseis"], "PT : dezesseis (Brésil)");
  eq(n(100, "pt"), ["cem"], "PT : cem");
  eq(n(103, "pt"), ["cento e", "três"], "PT : cento e três");
  eq(n(200, "pt", "fem"), ["duzentas"], "PT : duzentas voltas");
  eq(n(245, "pt"), ["duzentos e", "quarenta e cinco"], "PT : duzentos e quarenta e cinco");
  eq(formBefore(" voltas restantes", "pt"), "fem", "PT : voltas → uma");
  eq(formBefore(" segundos", "pt"), "masc", "PT : segundos → um");
  eq(normalize("vinte e duas voltas", "pt"), "22 voltas", "PT : « vinte e duas » → 22");
  eq(normalize("Quanto combustível pra trinta e cinco minutos?", "pt"), "quanto combustivel pra 35 minutos", "PT : accents retirés, nombre composé");
  eq(n(1000, "fr"), null, "au-delà de 999 : pas assemblable");
  eq(formBefore(" tours restants", "fr"), "plain", "FR : tours → un");
  eq(formBefore(" minutes restantes", "fr"), "fem", "FR : minutes → une");
  eq(formBefore(" vueltas", "es"), "fem", "ES : vueltas → una");
  eq(formBefore(" segundos", "es"), "masc", "ES : segundos → un");
  eq(formBefore(" Runden", "de"), "fem", "DE : Runden → eine");
  eq(formBefore(", place", "fr"), "plain", "ponctuation : nombre seul");

  // Valeurs chiffrées : décimaux, signes, secondes, chronos.
  const texts = (v: string, lang: string) => valueSegments(v, lang)?.map((x) => x.text) ?? null;
  eq(texts("0.4", "fr"), ["zéro virgule quatre"], "écart court d'un seul morceau");
  eq(texts("12.3", "fr"), ["douze", "virgule", "trois"], "décimal composé");
  eq(texts("23.456", "en"), ["twenty-three", "point", "four", "five", "six"], "EN : décimales chiffre par chiffre");
  eq(texts("23.456", "fr"), ["vingt-trois", "virgule", "quatre cent", "cinquante-six"], "FR : décimales en nombre");
  eq(texts("0.05", "it"), ["zero", "virgola", "zero", "cinque"], "zéro de tête conservé");
  eq(texts("0.4", "pt"), ["zero vírgula quatro"], "PT : zero vírgula quatro");
  eq(texts("+1.2s", "pt"), ["mais", "um vírgula dois", "segundos"], "PT : signe et secondes");
  eq(texts("+1.2s", "fr"), ["plus", "un virgule deux", "secondes"], "signe et secondes");
  eq(texts("1:42.881", "fr"), ["une", "quarante-deux", "huit cent", "quatre-vingt-un"], "chrono : une, 42, 881");
  eq(texts("Hypercar", "fr"), null, "texte libre : pas un nombre");

  // Reconnaissance des annonces (gabarits réels, FR) et découpe.
  const entries = (b: { live: Record<string, unknown> }): SegmentEntry[] =>
    Object.keys(b.live)
      .filter((k) => typeof b.live[k] === "string" && isSegmentTemplateKey(k))
      .map((key) => ({ key, text: b.live[key] as string }));
  const frLex = buildLexicon("fr", entries(fr as never), (s) => s);
  const say = (text: string) => assembleSegments(text, frLex)?.map((x) => x.text) ?? null;
  eq(say("Carburant : environ 2 tours restants"), ["Carburant : environ", "deux", "tours restants"], "carburant");
  eq(say("Bien joué, tu passes P21"), ["Bien joué, tu passes P", "vingt-et-un"], "position (variante)");
  eq(say("P3, place gagnée"), ["P", "trois", "place gagnée"], "position (1re variante)");
  eq(say("Tu gagnes 0.4"), ["Tu gagnes", "zéro virgule quatre"], "écart au tour");
  eq(say("12 tours restants"), ["douze", "tours restants"], "tours restants (réponse)");
  eq(say("1 tour restant"), ["un", "tour restant"], "tours restants (singulier)");
  eq(
    say("Écart au leader : une minute, 23, 4"),
    ["Écart au leader", "une", "minute", "vingt-trois", "quatre"],
    "chrono imbriqué (vLapTime dans vGapLeader)",
  );
  eq(
    say("Écart au leader : 2 minutes, 8, 127"),
    ["Écart au leader", "deux", "minutes", "huit", "cent", "vingt-sept"],
    "chrono imbriqué, plusieurs minutes (vLapTimeMany)",
  );
  const trFr = ((k: string, vars?: Record<string, unknown>) =>
    String((fr as never as { live: Record<string, string> }).live[k.replace("live.", "")]).replace(
      /\{\{(\w+)\}\}/g,
      (_m, n: string) => String(vars?.[n] ?? ""),
    )) as never;
  eq(lapVoiceText(1, "53.760", trFr), "une minute, 53, 760", "chrono dit : une minute, 53, 760");
  eq(lapVoiceText(2, "8.127", trFr), "2 minutes, 8, 127", "chrono dit : 2 minutes, 8, 127");
  eq(lapVoiceText(2, "23.4", trFr), "2 minutes, 23, 4", "chrono dit au dixième");
  eq(lapVoiceText(0, "53.760", trFr), "53 secondes, 760", "moins d'une minute : 53 secondes, 760");
  eq(lapVoiceText(0, "53.7", trFr), "53 secondes, 7", "moins d'une minute, au dixième");
  eq(lapVoiceText(0, "53", trFr), "53 secondes", "moins d'une minute, secondes entières");
  eq(
    say("Tour bouclé, 53 secondes, 760"),
    ["Tour bouclé", "cinquante-trois", "secondes", "sept cent", "soixante"],
    "chrono sous la minute en voix préparée",
  );
  eq(
    say("Pluie probable, 40 pour cent, dans environ 5 minutes"),
    ["Pluie probable", "quarante", "pour cent", "dans environ", "cinq", "minutes"],
    "délai imbriqué (inMinutes)",
  );
  eq(
    say("Je répète : P3, place gagnée, Tu gagnes 0.4"),
    ["Je répète", "P", "trois", "place gagnée", "Tu gagnes", "zéro virgule quatre"],
    "annonce fusionnée, reprise après coupure",
  );
  eq(say("Tu reprends 0.4 au tour sur Dupont, sur lui dans environ 3 tours"), null, "nom propre : Piper");
  eq(say("Drapeau jaune, attention"), null, "phrase sans chiffre : chemin des phrases fixes");
  eq(say("Il fait 3 fois rien"), null, "phrase inconnue : Piper");
  // Noms de classe dits à la radio : morceaux connus quand le lexique en a la liste.
  eq(say("Position 2 en LMP2, 1.7 sur le leader"), null, "classe sans liste : Piper");
  const clsLex = buildLexicon("fr", entries(fr as never), (s) => s, ["Hypercar", "LMP2", "GT3"]);
  const sayCls = (text: string) => assembleSegments(text, clsLex)?.map((x) => x.text) ?? null;
  eq(
    sayCls("Position 2 en LMP2, 1.7 sur le leader"),
    ["Position", "deux", "en", "LMP2", "un virgule sept", "sur le leader"],
    "position en classe + écart au leader (deux gabarits)",
  );
  eq(sayCls("En tête en Hypercar"), ["En tête en", "Hypercar"], "classe sans chiffre : reconnue");
  eq(sayCls("En tête en LMP3"), null, "classe hors liste : Piper");
  eq(sayCls("Devant toi, J. Weber, P1 en LMP2, à 1.7 secondes"), null, "nom de pilote : toujours Piper");
  eq(sayCls("Drapeau jaune, attention"), null, "sans chiffre ni classe : chemin des phrases fixes");
  ok(classPieces(clsLex).includes("LMP2") && classPieces(clsLex).length === 3, "morceaux des classes à préparer");
  // Annonces du stand : la liste des réglages est faite de phrases connues (`live.pitSay*`).
  eq(say("Je mets des pneus pluie neufs. Dis oui pour confirmer"), ["Je mets", "des pneus pluie neufs", "Dis oui pour confirmer"], "stand : relecture");
  eq(
    say("Je mets des pneus mediums neufs, la réparation complète. Pas de tendres sur cette voiture. Dis oui pour confirmer"),
    ["Je mets", "des pneus mediums neufs", "la réparation complète", "Pas de tendres sur cette voiture", "Dis oui pour confirmer"],
    "stand : liste + remarque",
  );
  eq(say("C'est noté au stand : 121 litres, 26 tours"), ["C'est noté au stand", "cent", "vingt-et-un", "litres", "vingt-six", "tours"], "stand : carburant");
  eq(say("Je mets Aileron P3. Dis oui pour confirmer"), null, "stand : libellé inconnu → Piper");
  const pauses = assembleSegments("P3, place gagnée", frLex)!.map((x) => x.pauseMs);
  ok(pauses[0] === 0 && pauses[2] > pauses[1], `silence plus long à la virgule (${pauses.join(",")})`);

  // Gabarit personnalisé : reconnu tel que l'utilisateur l'a écrit ; ordinal collé refusé.
  const custom = buildLexicon(
    "fr",
    [
      { key: "vFuelLaps", text: "Essence : {{n}} tours" },
      { key: "vX", text: "Rapport {{gear}}ᵉ" },
    ],
    (s) => s,
  );
  eq(assembleSegments("Essence : 2 tours", custom)?.map((x) => x.text) ?? null, ["Essence", "deux", "tours"], "gabarit personnalisé");
  eq(assembleSegments("Rapport 3ᵉ", custom), null, "ordinal collé : pas assemblable");

  // Couverture, 5 langues : chaque gabarit chiffré sans nom propre se dit avec
  // des morceaux tous présents dans l'inventaire à préparer.
  const bundles = { fr, en, es, de, it } as unknown as Record<string, { live: Record<string, string> }>;
  const sample: Record<string, string> = { d: "0.4", time: "12.3", sec: "23.456" };
  const freeVar = /\{\{\s*(name|driver|cls|what|wheels|marker|sector|car|no|corner)\s*\}\}/;
  for (const [lang, b] of Object.entries(bundles)) {
    const list = entries(b);
    const lex = buildLexicon(lang, list, (s) => s);
    const inv = new Set(segmentInventory(lex));
    // Plafond relevé avec le résumé de reprise du volant et les réponses des virages muets,
    // puis avec les trois conseils aux pédales (gaz relâchés, roue libre, frein peu appuyé),
    // puis avec le verdict des essais de réglage (dixièmes, tours qui manquent, effet mesuré),
    // puis avec l'énergie « pour N tours » et l'arrivée au classement général (audit du 01/01),
    // puis avec « un ou deux tours de plus » chiffrés (D-136, +5),
    // puis avec le rang, le nombre de pilotes et le secteur de la communauté (D-139, +5).
    ok(inv.size > 200 && inv.size < 1_330, `${lang} : inventaire raisonnable (${inv.size} morceaux)`);
    const chars = [...inv].reduce((k, x) => k + x.length, 0);
    // Plafond relevé avec les annonces du ratio carburant, les réponses chiffrées du stand (1.0.11),
    // puis les 6 formulations du coach par virage (D-49), puis jusqu'à 8 formulations (D-50),
    // puis les 3 tournures des conseils locaux (pousser, rythme, relais, puis TC, ABS,
    // répartition, blocages, dépassement, undercut, boîte), puis le résumé de reprise du
    // volant et les virages muets, puis le verdict du virage travaillé et les prévisions vérifiées (D-87),
    // puis la fenêtre d'arrêt au tour annoncé, « box box » énergie et le dixième au singulier (audit des messages),
    // puis le verdict des essais de réglage, et l'essai pas tranché (29/12, +200 caractères),
    // puis l'énergie « pour N tours » et l'arrivée au classement général (01/01, +400 caractères),
    // puis « un ou deux tours de plus » chiffrés (D-136, +150 caractères),
    // puis les réponses sur la communauté (D-139, +300 caractères).
    ok(chars < 29_650, `${lang} : préparation bon marché (${chars} caractères)`);
    ok([...inv].every((x) => x && !/\d/.test(x) && !x.includes("{{") && !x.includes("|")), `${lang} : morceaux sans chiffre ni variable`);
    const when = b.live.inLaps.replace(/\{\{\s*n\s*\}\}/, "2");
    let covered = 0;
    const keys = new Set<string>();
    for (const { key, text } of list) {
      for (const variant of splitVariants(text)) {
        if (!variant.includes("{{") || freeVar.test(variant)) continue;
        if (/\}\}\p{L}/u.test(variant)) continue; // ordinal collé
        const filled = variant.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) => (v === "when" ? when : (sample[v] ?? "3")));
        const segs = assembleSegments(filled, lex);
        ok(segs !== null, `${lang} ${key} : « ${filled} » assemblable`);
        if (!segs) continue;
        const absent = segs.map((x) => x.text).filter((x) => !inv.has(x) && !lex.known.has(x));
        eq(absent, [], `${lang} ${key} : morceaux tous préparés`);
        covered++;
        keys.add(key);
      }
    }
    ok(covered >= 60, `${lang} : au moins 60 formulations chiffrées couvertes (${covered})`);
    const must = ["vFuelLaps", "vPosGain", "vPosLoss", "vPodium", "vDeltaGain", "vDeltaLoss", "vGapLeader", "vSectorLost"];
    for (const k of [...must, "vTimeRemaining", "spLapsLeft_other", "vCornerBrakeEarly"]) {
      ok(keys.has(k), `${lang} : ${k} couvert`);
    }
  }

  // Accueil au circuit, 5 langues : recollé de bout en bout, nom du circuit compris.
  eq(spokenTrack("Paul Ricard - ELMS"), "Paul Ricard", "suffixe de championnat retiré avec son tiret");
  const known = arrivalTrackNames([{ track: "Autodromo Nazionale Monza", track_course: "Mon Tracé Inconnu" }]);
  ok(known.includes("Mon Tracé Inconnu"), "un tracé déjà roulé est préparé");
  ok(known.includes("Circuit de la Sarthe"), "un circuit connu est préparé sans y avoir roulé");
  eq(namePieces(["Paul Ricard - 1A-V2", "Monza (curvagrande)", "Fuji Speedway", "Fuji Speedway"], (s) => s), ["Fuji Speedway"], "noms chiffrés ou entre parenthèses écartés, sans doublon");
  eq(assembleAllowed("live", "alerts"), false, "information chiffrée en réglage alertes : en direct");
  eq(assembleAllowed("live", "alerts", true), true, "accueil préparé en réglage alertes : recollé");
  eq(assembleAllowed("live", "all", true), true, "accueil préparé en réglage tout recollé");
  eq(assembleAllowed("live", "off", true), false, "réglage rien de recollé : il garde la main");
  eq(prepFreesLocalAlerts("done", 40, 0), true, "tout généré : alertes en voix IA");
  eq(prepFreesLocalAlerts("done", 40, 2), false, "des phrases ratées : le réglage ne bouge pas");
  eq(prepFreesLocalAlerts("done", 0, 0), false, "rien à générer : le choix du pilote tient");
  for (const o of ["cancelled", "paused", "changed"]) eq(prepFreesLocalAlerts(o, 40, 0), false, `préparation ${o} : le réglage ne bouge pas`);
  const history = (o: Partial<TrackHistory>): TrackHistory => ({
    track: "x",
    carClass: "GT3",
    lastRace: null,
    record: null,
    carRecord: null,
    frontLap: null,
    weakSector: null,
    pitLossS: null,
    wearPctPerLap: null,
    ...o,
  });
  const finished = { classPos: 3, classCount: 12, laps: 20, finished: true, timestamp: 1 };
  const arrivals: TrackArrival[] = [
    { track: "x", firstVisit: false, communityBest: 130.2, history: history({ lastRace: finished, record: 134.5, carRecord: 134.5, weakSector: 2 }) },
    { track: "x", firstVisit: false, communityBest: null, history: history({ lastRace: { ...finished, finished: false, laps: 12 }, record: 85.3, frontLap: 84.1 }) },
    { track: "x", firstVisit: false, communityBest: 140, history: history({ lastRace: finished, record: 134.5, weakSector: 1 }) },
    { track: "x", firstVisit: true, communityBest: null, history: null },
    { track: "x", firstVisit: false, communityBest: null, history: null },
  ];
  const fill = (tpl: string, vars: Record<string, unknown> = {}) =>
    tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, v: string) => String(vars[v]));
  for (const [lang, b] of Object.entries(bundles)) {
    const lex = buildLexicon(lang, entries(b), (s) => s);
    const inv = new Set([...segmentInventory(lex), ...namePieces(arrivalTrackNames([]), lex.normalize)]);
    const tr = ((k: string, vars?: Record<string, unknown>) => fill(b.live[k.replace("live.", "")], vars)) as unknown as Tr;
    const lap = (s: number) => {
      const m = Math.floor(s / 60);
      return lapVoiceText(m, (s - m * 60).toFixed(1), tr as never);
    };
    for (const name of ["Autodromo Nazionale Monza", "Circuit de Spa-Francorchamps", "Paul Ricard - ELMS"]) {
      // Toutes les formulations (jusqu'à 8, D-50) : chacune doit se recoller.
      for (const variant of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const pick = (_k: string, x: string) => {
          const v = splitVariants(x);
          return v[Math.min(variant, v.length - 1)];
        };
        for (const a of arrivals) {
          const text = arrivalPhrase({ ...a, track: name }, tr, lap, pick)!;
          const segs = assembleSegments(text, lex);
          ok(segs !== null, `${lang} accueil assemblable : « ${text} »`);
          if (!segs) continue;
          eq(segs.map((x) => x.text).filter((x) => !inv.has(x)), [], `${lang} accueil : morceaux tous préparés (« ${text} »)`);
          ok(segs.some((x) => x.text === spokenTrack(name)), `${lang} accueil : le circuit est un seul morceau`);
        }
      }
    }
  }
  eq(say("Nous voilà sur Monza, il fait 3 fois rien"), null, "accueil suivi d'une phrase inconnue : pas assemblable");
  eq(say("Nous voilà sur Monza. Je te connais ici : Il fait 3 fois rien."), null, "le nom de circuit n'avale pas une phrase entière");


  // Recollage : silence rogné, pause insérée, fondu aux bords.
  const sr = 1000;
  const tone = new Float32Array(300);
  for (let i = 100; i < 200; i++) tone[i] = 0.5;
  eq(trimSilence(tone, sr, 0.01, 10).length, 120, "silence rogné, marge gardée");
  const joined = joinPcm([new Float32Array(50).fill(1), new Float32Array(50).fill(1)], [0, 30], sr, 5);
  eq(joined.length, 130, "pause de 30 ms entre deux morceaux");
  ok(joined[0] === 0 && joined[49] === 0 && joined[25] === 1, "fondu aux bords, plein au milieu");
  ok(joined.slice(50, 80).every((x) => x === 0), "silence au raccord");
}

// ── Banc d'écoute de la voix en ligne ───────────────────────────────────────

function cloudBenchSuite() {
  section("radio — banc d'écoute de la voix IA");
  const base: BenchFacts = {
    cloudOn: true,
    mode: "cached",
    fixed: true,
    wholeCached: true,
    segments: null,
    missing: [],
    numbers: "alerts",
  };
  const r = (o: Partial<BenchFacts>) => benchRoute({ ...base, ...o });
  eq(r({}), { engine: "cloud", reason: "cached" }, "alerte préparée : voix IA du cache");
  eq(r({ cloudOn: false }), { engine: "piper", reason: "cloudOff" }, "voix IA coupée : Piper");
  eq(r({ mode: "off" }), { engine: "piper", reason: "alertsLocal" }, "alertes en voix locale : Piper");
  eq(r({ wholeCached: false }), { engine: "piper", reason: "notPrepared" }, "alerte non préparée : Piper");
  eq(r({ mode: "live", wholeCached: false }), { engine: "piper", reason: "liveOnly" }, "information non préparée : réseau, donc Piper");
  const num = { fixed: false, wholeCached: false, segments: ["deux", "tours"] };
  eq(r(num), { engine: "assembled", reason: "assembled" }, "chiffrée, morceaux prêts : assemblée");
  eq(r({ ...num, missing: ["deux"] }), { engine: "piper", reason: "segmentsMissing" }, "morceau manquant : Piper");
  eq(r({ ...num, numbers: "off" }), { engine: "piper", reason: "numbersOff" }, "annonces chiffrées sur Piper");
  eq(r({ ...num, mode: "live" }), { engine: "piper", reason: "liveOnly" }, "information chiffrée en réglage alertes : en direct");
  eq(r({ ...num, mode: "live", numbers: "all" }), { engine: "assembled", reason: "assembled" }, "tout assemblé : l'information aussi");
  eq(r({ ...num, segments: null }), { engine: "piper", reason: "notAssemblable" }, "nom propre : pas assemblable");
  eq(r({ ...num, mode: "off", numbers: "all" }), { engine: "piper", reason: "alertsLocal" }, "alertes en voix locale l'emportent");

  eq(benchText("Box | Rentre", {}), "Box", "1re formulation");
  eq(benchText("Carburant : {{n}} tours", { n: "3" }), "Carburant : 3 tours", "variables remplacées");
  eq(benchText("Écart {{d}}", {}), "Écart {{d}}", "variable sans valeur laissée visible");

  // Familles : chaque phrase existe dans les 5 langues ; les exemples chiffrés s'assemblent partout.
  const fams = benchFamilies();
  eq(fams.map((f) => f.family), ["info", "safety", "spotter", "coach", "numbers"], "5 familles");
  ok(fams.every((f) => f.phrases.length > 0), "aucune famille vide");
  eq(fams.find((f) => f.family === "spotter")!.phrases.every((p) => p.priority === "spotter"), true, "spotter en priorité spotter");
  const bundles = { fr, en, es, de, it } as unknown as Record<string, { live: Record<string, string> }>;
  for (const [lang, b] of Object.entries(bundles)) {
    const lex = buildLexicon(
      lang,
      Object.keys(b.live)
        .filter((k) => typeof b.live[k] === "string" && isSegmentTemplateKey(k))
        .map((key) => ({ key, text: b.live[key] })),
      (s) => s,
    );
    for (const f of fams) {
      for (const p of f.phrases) {
        const tpl = b.live[p.key];
        ok(typeof tpl === "string" && tpl.length > 0, `${lang} ${p.key} existe`);
        if (f.family !== "numbers" || typeof tpl !== "string") continue;
        const text = benchText(tpl, p.vars);
        ok(!text.includes("{{"), `${lang} ${p.key} : toutes les variables ont un exemple`);
        ok(assembleSegments(text, lex) !== null, `${lang} ${p.key} : « ${text} » assemblable`);
      }
    }
  }
}

function autoProfileSuite() {
  section("radio · profil d'annonces Auto");
  eq(raceKindOf(null), "sprint", "séance inconnue → course courte");
  eq(raceKindOf({ end_et: 1800, game_mode: 0 }), "sprint", "30 min hors ligne → course courte");
  eq(raceKindOf({ end_et: ENDURANCE_MIN_S + 1, game_mode: 0 }), "endurance", "plus d'une heure → endurance");
  eq(raceKindOf({ end_et: 6000 }), "endurance", "mode de jeu absent → durée seule");
  eq(raceKindOf({ end_et: 6000, game_mode: 2 }), "online", "client en ligne → en ligne, même long");
  eq(raceKindOf({ end_et: 900, game_mode: 3 }), "online", "serveur et client → en ligne");
  eq(raceKindOf({ end_et: 900, game_mode: 1 }), "sprint", "serveur seul (dédié) → pas en ligne côté pilote");
  const stored = { ...DEFAULT_EXTRAS, endgame: false };
  eq(effectiveExtras("custom", stored, { end_et: 900 }).endgame, false, "Personnalisé : réglages tels quels");
  eq(effectiveExtras("auto", stored, { end_et: 900 }).endgame, true, "Auto course courte : fin de course");
  eq(effectiveExtras("auto", DEFAULT_EXTRAS, { end_et: 900 }).pitTraffic, false, "Auto course courte : pas de trafic aux stands");
  eq(effectiveExtras("auto", DEFAULT_EXTRAS, { end_et: 7200 }).endgame, false, "Auto endurance : pas de compte à rebours de fin");
  eq(effectiveExtras("auto", DEFAULT_EXTRAS, { end_et: 7200 }).pitTraffic, true, "Auto endurance : trafic aux stands");
  eq(effectiveExtras("auto", DEFAULT_EXTRAS, { end_et: 900 }).voiceNotes, DEFAULT_EXTRAS.voiceNotes, "Auto : familles hors profil inchangées");
  eq(parsePreset(undefined), "auto", "aucun choix enregistré → Auto");
  eq(parsePreset("auto"), "auto", "auto lu");
  eq(parsePreset("sprint"), "custom", "ancien profil manuel → Personnalisé (réglages gardés)");
  eq(parsePreset("custom"), "custom", "personnalisé lu");
}

/** « Attendre quand mes amis parlent » : décision pure, échantillons à 10 Hz. */
function voiceChatHoldSuite() {
  section("radio.voiceChatHold");
  const feed = (h: VoiceChatHold, from: number, to: number, peak: (t: number) => number | null) => {
    let held = false;
    for (let t = from; t <= to; t += 100) {
      h.push(t, peak(t));
      held = h.holding(t);
    }
    return held;
  };
  {
    const h = new VoiceChatHold();
    ok(!feed(h, 0, 1000, () => 0.001), "silence : l'ingénieur parle");
    ok(feed(h, 1100, 3000, () => 0.2), "voix au-dessus du seuil : il attend");
    h.push(3100, 0);
    ok(h.holding(3100) && h.holding(3000 + RESUME_MS - 50), "attente juste après la fin de la voix");
    ok(!h.holding(3000 + RESUME_MS + 10), "reprise 0,9 s après la fin");
    ok(!feed(h, 4000, 5000, () => null), "lecture impossible : silence");
  }
  {
    const h = new VoiceChatHold();
    // Conversation animée : voix 60 % du temps, sans silence de 0,9 s.
    const chat = (t: number) => (t % 1000 < 600 ? 0.2 : 0);
    ok(feed(h, 0, MAX_HOLD_MS - 200, chat), "longue conversation : retenue jusqu'à 20 s");
    ok(!feed(h, MAX_HOLD_MS - 100, MAX_HOLD_MS + 100, chat), "20 s : l'ingénieur parle quand même");
    ok(!feed(h, MAX_HOLD_MS + 200, MAX_HOLD_MS + FORCED_WINDOW_MS - 200, chat), "fenêtre d'au moins 8 s");
    ok(feed(h, MAX_HOLD_MS + FORCED_WINDOW_MS + 100, MAX_HOLD_MS + FORCED_WINDOW_MS + 500, chat), "puis il peut attendre de nouveau");
  }
  {
    const h = new VoiceChatHold();
    // Musique : active 90 % du temps sur 30 s → ignorée.
    const music = (t: number) => (t % 1000 < 900 ? 0.3 : 0);
    feed(h, 0, BUSY_WINDOW_MS + 500, music);
    ok(h.busySource(BUSY_WINDOW_MS + 500), "source active > 70 % sur 30 s : musique ou stream");
    ok(!feed(h, BUSY_WINDOW_MS + 600, BUSY_WINDOW_MS + 5000, music), "musique ignorée : l'ingénieur parle");
    const h2 = new VoiceChatHold();
    ok(!h2.busySource(0), "rien d'observé : pas de source continue");
    feed(h2, 0, 10_000, () => 0.3);
    ok(!h2.busySource(10_000), "10 s de voix : fenêtre pas pleine, pas jugée");
    const talk = (t: number) => (t % 10_000 < 5000 ? 0.2 : 0);
    feed(h2, 10_100, 40_000, talk);
    ok(!h2.busySource(40_000), "conversation à 50 % : prise en compte");
  }
}

export function run() {
  voiceChatHoldSuite();
  autoProfileSuite();
  focusSuite();
  policySuite();
  arbiterSuite();
  variantsSuite();
  variantTemplatesSuite();
  radioErrorsSuite();
  proximitySuite();
  rigorSuite();
  commandsSuite();
  cloudPrepSuite();
  cloudSegmentsSuite();
  cloudBenchSuite();
}

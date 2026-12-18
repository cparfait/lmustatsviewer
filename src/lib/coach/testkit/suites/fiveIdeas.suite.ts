/**
 * Suite « cinq idées » (2026-12-16) : spotter en stéréo, extrait gardé quand une annonce est
 * fausse, « tu veux dire… ? » et tournures retenues, coût des contacts au débrief, virages
 * comparés à la dernière fois.
 */
import { section, ok, eq, approx } from "../assert";
import type { LapRow, LiveData, ResultRow } from "@/lib/api";
import { SPOT_PAN, spotPan } from "@/lib/engineer/spotPan";
import { EXCERPT_MS, ExcerptBuffer } from "@/lib/replay/excerpt";
import { anonymize, nameHider, parseJsonl, parseMeta, type RecordedFrame, type RecordedQuestion } from "@/lib/replay/format";
import { benchT, replayAsks } from "@/lib/replay/askBench";
import { RadioLog } from "@/lib/engineer/radioFeedback";
import { LEARNED_MAX, LearnedPhrases, isAskable, learnedPhrases, pendingGuess } from "@/lib/engineer/didYouMean";
import { route, type AnswerIntent } from "@/lib/engineer/router";
import { cleanLaps } from "@/lib/debrief/compute";
import { contactCost } from "@/lib/debrief/contactCost";
import { buildProgression, compareCorners, createSessionHistory, recordPass, summarizeSession, toHistoryRows, type CornerSessionStat } from "../../history";
import { buildSessionReport } from "../../report";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { useAppStore } from "@/stores/app";

function stereo(): void {
  section("idées — spotter en stéréo");
  eq([spotPan("left", true), spotPan("clearLeft", true)], [-SPOT_PAN, -SPOT_PAN], "gauche : oreille gauche");
  eq([spotPan("right", true), spotPan("clearRight", true)], [SPOT_PAN, SPOT_PAN], "droite : oreille droite");
  eq((["three", "still", "clear"] as const).map((c) => spotPan(c, true)), [0, 0, 0], "trois de front, toujours là, libre : au centre");
  eq((["left", "right"] as const).map((c) => spotPan(c, false)), [0, 0], "option coupée : au centre, comme avant");
  ok(SPOT_PAN < 1, "jamais dans une seule oreille");
}

function excerpt(): void {
  section("idées — extrait d'une annonce fausse");
  const b = new ExcerptBuffer();
  eq(b.export([], 0), null, "rien roulé : pas d'extrait");
  const T0 = 1_000_000;
  const name = sampleLiveData(300).standings.find((s) => !s.is_player)!.driver;
  const rest = {
    chat: { state: "fresh", age_ms: 0, data: [{ at_ms: 0, text: "message privé" }] },
    rivals: { state: "fresh", age_ms: 0, data: [{ slot_id: 1, driver: name, team: `Team ${name}` }] },
    stops: { state: "fresh", age_ms: 0, data: [{ driver: name, team: `Team ${name}` }] },
  } as unknown as LiveData["rest"];
  const game_events = [`${name} touche le mur`];
  for (let ms = 0; ms <= 200_000; ms += 100) b.push({ ...sampleLiveData(300), rest, game_events }, T0 + ms);
  const wrongAt = T0 + 195_000;
  const raw = b.export(
    [
      { at: T0 + 10_000, key: "gap", text: "trop vieux" },
      { at: wrongAt, key: `rivalpit:${name}:2`, text: `${name} s'arrête`, wrong: true },
    ],
    wrongAt,
  );
  ok(raw != null, "annonce récente : extrait");
  const frames = parseJsonl(raw ?? "");
  const span = frames[frames.length - 1].t - frames[0].t;
  ok(span <= EXCERPT_MS && span > EXCERPT_MS - 2_000, `90 s gardées, pas plus (${span} ms)`);
  ok(frames.length <= 182, `2 trames par seconde (${frames.length})`);
  ok(frames.every((f) => !!f.d.rest), "chaque trame retrouve l'instantané du jeu au rejeu");
  ok(frames.every((f) => f.d.standings.some((s) => s.driver === name)), "vrais noms gardés dans les trames");
  ok((raw ?? "").includes(`${name} s'arrête`), "vrai nom gardé dans la phrase dite");
  ok(frames.every((f) => f.d.standings.every((s) => !s.steam_id)), "identifiants Steam retirés");
  // L'enregistreur de séance, lui, remplace les noms partout.
  const shared = JSON.stringify(anonymize([{ t: 0, d: { ...sampleLiveData(300), rest, game_events } }]));
  ok(!shared.includes(name), "enregistreur : nom remplacé au classement, voiture, événements, rivaux, arrêts");
  ok(!(raw ?? "").includes("message privé"), "messages du chat jamais gardés");
  ok((raw ?? "").includes('"wrong":true') && !(raw ?? "").includes("trop vieux"), "l'annonce fausse est marquée, les anciennes sont hors extrait");
  eq(parseMeta(raw ?? "")?.anonymized, false, "bilan : noms gardés");
  eq(b.export([], T0 + 10_000), null, "annonce trop ancienne : pas d'extrait");
  const hide = nameHider(new Map([["jean martin", "Pilote 7"], ["martin", "Pilote"]]));
  eq(hide("Jean Martin touche Martin, martingale"), "Pilote 7 touche Pilote, martingale", "nom complet, nom seul ; un mot qui contient le nom reste");

  const log = new RadioLog();
  const seen: number[] = [];
  log.onWrong = (e) => seen.push(e.id);
  log.record([{ key: "gap", text: "a" }, { key: "fuel", text: "b" }], "s", 1);
  log.rate(1, "late");
  eq(seen, [], "« trop tard » : pas d'extrait");
  log.rate(2, "wrong");
  log.setExcerpt(2, "C:/x.jsonl");
  log.rate(2, "useful");
  log.rate(2, "wrong");
  eq(seen, [2], "« faux » : un seul extrait par annonce");
  eq(log.entries[1].excerpt, "C:/x.jsonl", "chemin gardé pour la revue");
}

function learned(): void {
  section("idées — tournures retenues");
  const l = new LearnedPhrases();
  l.learn("mes gommes ca donne quoi", "fr-FR", "tyres");
  eq(l.find("mes gommes ca donne quoi", "fr"), "tyres", "retenue, variante de langue comprise");
  eq(l.find("mes gommes ca donne quoi", "en"), null, "pas dans une autre langue");
  for (const id of ["pitFuelAdd", "pitOrder", "mute", "yes", "no", "rateWrong", "lapPrefNone", "ackBox", "stayOut"] as AnswerIntent[]) {
    l.learn("phrase", "fr", id);
    eq(l.find("phrase", "fr"), null, `jamais une action : ${id}`);
  }
  ok(isAskable("tyres") && isAskable("gap") && !isAskable("pitTyresAll"), "questions oui, ordres non");
  l.load('[{"lang":"fr","norm":"x","intent":"pitOrder"},{"lang":"fr","norm":"y","intent":"fuel"},{"bad":1},null]');
  eq(l.items.map((x) => x.norm), ["y"], "liste abîmée ou action ajoutée à la main : écartée");
  l.load("{pas du json");
  eq(l.items.length, 0, "réglage illisible : liste vide");
  for (let i = 0; i < LEARNED_MAX + 5; i++) l.learn(`p${i}`, "fr", "fuel");
  eq([l.items.length, l.find("p0", "fr"), l.find("p104", "fr")], [LEARNED_MAX, null, "fuel"], "les plus anciennes partent d'abord");
  ok(l.forget("p104", "fr") && l.find("p104", "fr") === null, "oubli");
}

const ask = (at: number, text: string): RecordedQuestion => ({ t: at, q: { text, confidence: 0.9, via: "", answered: true, cancelled: false } });
const frames = (untilMs: number): RecordedFrame[] =>
  Array.from({ length: untilMs / 500 + 1 }, (_, k) => ({ t: k * 500, d: sampleLiveData(300 + k * 10) }));

async function didYouMean(): Promise<void> {
  section("idées — « tu veux dire… ? »");
  const t = await benchT("fr");
  // Mot-clé seul (« reste ») : le routeur ne suppose rien, un indice ne suffit plus à répondre.
  const odd = "on tient combien avec ce qu'il reste";
  const r = route(odd, "fr");
  ok(!r.intent && !r.ambiguous, `« ${odd} » : pas comprise par le routeur (${r.intent})`);
  const isQuestion = (s: string) => /^Tu veux dire|c'est ça \?$|^Tu me demandes/.test(s);
  learnedPhrases.load("[]");
  pendingGuess.set(null);
  try {
    const a = await replayAsks(frames(40_000), [ask(2_000, odd), ask(6_000, "oui"), ask(12_000, odd), ask(16_000, "oui")], "fr", t);
    ok(isQuestion(a[0].text), `première fois : demande (${a[0].text})`);
    ok(!!a[1].text && !isQuestion(a[1].text) && /tour|minute|reste/i.test(a[1].text), `« oui » : la réponse à la question (${a[1].text})`);
    ok(!isQuestion(a[2].text) && !a[2].ai && /tour|minute|reste/i.test(a[2].text), `même tournure : comprise d'emblée (${a[2].text})`);
    eq(learnedPhrases.items.map((x) => x.intent), ["remaining"], "une tournure retenue");

    learnedPhrases.load("[]");
    const b = await replayAsks(frames(40_000), [ask(2_000, odd), ask(6_000, "non"), ask(9_000, odd), ask(12_000, "combien d'essence"), ask(15_000, "oui")], "fr", t);
    ok(/autrement|autres mots|redemande/.test(b[1].text), `« non » : redis-le (${b[1].text})`);
    ok(!isQuestion(b[3].text), `autre question : réponse normale (${b[3].text})`);
    eq(learnedPhrases.items.length, 0, "« non », ou « oui » après une autre question : rien retenu");

    const same = await replayAsks(frames(10_000), [ask(2_000, "ça tient les gommes là")], "fr", t);
    ok(!isQuestion(same[0].text) && /pneu/i.test(same[0].text), `mot-clé et routeur d'accord : réponse directe (${same[0].text})`);

    useAppStore.setState({ didYouMean: false });
    const c = await replayAsks(frames(10_000), [ask(2_000, odd)], "fr", t);
    ok(!isQuestion(c[0].text) && !!c[0].text, `réglage coupé : réponse directe, comme avant (${c[0].text})`);
  } finally {
    useAppStore.setState({ didYouMean: true });
    learnedPhrases.load("[]");
    pendingGuess.set(null);
  }
}

const lap = (driver: string, n: number, time: number, o: Partial<LapRow> = {}): LapRow =>
  ({ driver_name: driver, lap_num: n, lap_time: time, is_valid: true, is_pit: false, ...o }) as LapRow;
const res = (driver: string, pos: number, finish: number, o: Partial<ResultRow> = {}): ResultRow =>
  ({ driver_name: driver, is_player: driver === "Me", car_class: "GT3", class_position: pos, laps_count: 8, finish_time: finish, ...o }) as ResultRow;

function contacts(): void {
  section("idées — coût des contacts");
  const N = [1, 2, 3, 4, 5, 6, 7, 8];
  const me = (extra: Record<number, number>, o: Record<number, Partial<LapRow>> = {}) => N.map((n) => lap("Me", n, 100 + (extra[n] ?? 0), o[n]));
  const others = (slow: Record<number, number> = {}) => ["A", "B", "C"].flatMap((d) => N.map((n) => lap(d, n, 100 + (slow[n] ?? 0))));
  const rows = [res("A", 1, 790), res("B", 2, 803), res("C", 3, 806), res("Me", 4, 808)];
  const run = (mine: LapRow[], contactLaps: number[], rivals = others(), classRows = rows, finished = true) =>
    contactCost({ me: classRows.find((r) => r.is_player)!, finished, classRows, laps: [...mine, ...rivals], myLaps: mine, contactLaps: new Set(contactLaps), clean: cleanLaps });

  eq(run(me({}), []), null, "pas de contact : rien");
  const a = run(me({ 4: 4, 5: 2 }), [4]);
  approx(a?.lostS ?? 0, 6, 1e-9, "tour du contact et tour suivant");
  eq(a?.classPosWithout, 2, "808 − 6 = 802 : devant B et C, derrière A");
  eq(run(me({ 4: 0.3 }), [4])?.lostS, 0, "contact sans conséquence : 0 s");
  approx(run(me({ 4: 10 }), [4], others({ 4: 8 }))?.lostS ?? 0, 2, 1e-9, "neutralisation : le retard de toute la classe est retiré");
  eq(run(me({ 1: 9 }), [1]), null, "contact au premier tour : non mesurable");
  const pit = run(me({ 4: 4, 6: 30, 7: 5 }, { 6: { is_pit: true } }), [4, 6]);
  eq([pit?.measured, pit?.unmeasured], [1, 1], "tour de stand : compté à part, jamais chiffré");
  approx(pit?.lostS ?? 0, 4, 1e-9, "le temps du stand n'est pas mis sur le contact");
  approx(run(me({ 4: 4, 5: 4 }), [4, 5])?.lostS ?? 0, 8, 1e-9, "deux contacts de suite : chaque tour compté une fois");
  eq(run(me({ 4: 4 }), [4], others(), rows, false)?.classPosWithout, null, "abandon : pas de place estimée");
  const lapped = [res("A", 1, 790), res("B", 2, 812, { laps_count: 9 }), res("C", 3, 807), res("Me", 4, 808)];
  eq(run(me({ 4: 4 }), [4], others(), lapped)?.classPosWithout, 3, "une voiture avec un tour de plus reste devant");
}

function corners(): void {
  section("idées — virages comparés à la dernière fois");
  const build = (brake: (number | null)[], vmin: number[], dt: number) => {
    const h = createSessionHistory();
    brake.forEach((b, i) => recordPass(h, { corner_uid: "c4", n: 4, dt, success: true, brake: b, vmin: vmin[i] }));
    return summarizeSession(h);
  };
  const before = build([1000, 1002, 1001], [90, 91, 92], 0.4);
  const progress = buildProgression(toHistoryRows(before));
  const now = build([1009, 1010, 1008], [94, 95, 93], 0.1);
  const [c] = compareCorners(now, progress);
  eq([c.brakeM, c.apexKmh], [8, 3], "freinage 8 m plus tard, 3 km/h de plus");
  approx(c.dt, -0.3, 1e-9, "0,3 s gagnées");
  eq(build([null, null, 1000], [90, 90, 90], 0)[0].brakeM, null, "virage passé à fond : pas de point de freinage");
  const old = buildProgression([{ corner_uid: "c4", n: 4, session_at: 1, passes: 3, median_dt: 0.4, iqr_dt: 0, success_rate: 1, best_dt: 0.4 }]);
  eq(compareCorners(now, old), [], "séance d'avant sans ces mesures : rien à comparer");
  eq(compareCorners(now, []), [], "premier passage sur ce circuit : rien");
  eq(compareCorners([{ ...now[0], brakeM: 4000 } as CornerSessionStat], progress)[0].brakeM, null, "écart absurde : écarté");
  const lines = buildSessionReport(now, progress, null).lines;
  eq(lines.map((l) => l.kind), ["progress", "compare"], "rapport : le progrès, puis ce qui l'explique");
  eq(lines[1].parts, [{ suffix: "vCmpBrakeLater", vars: { m: 8 } }, { suffix: "vCmpApexUp", vars: { v: 3 } }], "mètres et km/h arrondis");
  const small = buildSessionReport(build([1002, 1003, 1001], [91, 92, 91], 0.1), progress, null).lines;
  eq(small.map((l) => l.kind), ["progress"], "écarts dans la dispersion normale : rien de plus à dire");
}

export async function run(): Promise<void> {
  stereo();
  excerpt();
  learned();
  contacts();
  corners();
  await didYouMean();
}

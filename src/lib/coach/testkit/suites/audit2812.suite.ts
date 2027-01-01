/**
 * Audit du 28 décembre 2026 : un test par défaut corrigé (commandes et questions à la voix,
 * ordres au stand, annonces après deux neutralisations, écart au leader, coach).
 */
import { readFileSync } from "node:fs";
import { section, ok, eq, approx } from "../assert";
import { synthMeasurement } from "../synth";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, PitMenuItem } from "@/lib/api";
import { LIVE_DATA_HEADER, dropOldLiveData, type LiveTurn } from "@/lib/ai/liveTurns";
import { GUIDE_TO_OFFICIAL, guideMacroCorners, mapMacroToWindows } from "@/lib/coach/apex";
import { createDiagState, diagnoseCorner, type DiagConfig } from "@/lib/coach/diagnostics";
import type { CoachWindow } from "@/lib/coach/windows";
import { cornerTableFor } from "@/lib/trackCorners";
import { cancelHeldAnswer, heldOrder, holdAnswer } from "@/lib/engineer/answerHold";
import { pitOrderAnswer, refusesOrder } from "@/lib/engineer/answerPick";
import { NEWS_REPEAT_S, RadioArbiter, TEXT_REPEAT_LAPS, type Candidate } from "@/lib/engineer/arbiter";
import { askEngineer } from "@/lib/engineer/ask";
import { commandFromPhrases } from "@/lib/engineer/commandPick";
import type { NamedCorner } from "@/lib/engineer/cornerVoice";
import { parsePitOrder, unclearParts } from "@/lib/engineer/pitRequest";
import { planPitRequest } from "@/lib/engineer/pitVoice";
import { normalize, route } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import { gapsToLeader, lapEndTimes } from "@/lib/leaderGaps";
import { benchT } from "@/lib/replay/askBench";
import { matchIntent } from "@/lib/spotterCommands";
import { cancelSpeech } from "@/lib/voice";
import { useAppStore } from "@/stores/app";

const t = ((k: string, o?: Record<string, unknown>) =>
  o && Object.keys(o).length ? `${k}(${Object.entries(o).map(([a, b]) => `${a}=${b}`).join(",")})` : k) as never;

// ── R-1, R-2, R-3 : commandes et questions ───────────────────────────────────
function voiceCommands(): void {
  section("audit 28/12 — une commande n'est pas un mot au milieu d'une phrase (R-1)");
  const notMute: [string, string][] = [["fr", "le moteur coupe"], ["fr", "ça coupe au freinage"], ["en", "is it quiet out there"], ["en", "the engine cuts out"]];
  for (const [l, q] of notMute) {
    eq(matchIntent(q, l), null, `${l} « ${q} » : pas une commande`);
    eq(commandFromPhrases(q, l === "fr" ? "coupe" : "quiet", l, true), null, `${l} « ${q} » : ni par la reconnaissance stricte`);
  }
  const mute: [string, string][] = [
    ["fr", "coupe"], ["fr", "tais-toi s'il te plaît"], ["en", "shut up please"], ["es", "cállate por favor"], ["de", "ruhe bitte"],
    ["it", "stai zitto per favore"], ["ru", "тихо пожалуйста"], ["pl", "cicho proszę"], ["nl", "stil alsjeblieft"],
  ];
  for (const [l, q] of mute) eq(matchIntent(q, l), "mute", `${l} « ${q} » : silence, politesse comprise`);
  eq(commandFromPhrases("", "coupe", "fr", true), "mute", "la lecture stricte seule vaut toujours");

  section("audit 28/12 — « quand » et « ou pas » sont des questions, pas des ordres (R-2)");
  const when: [string, string][] = [
    ["fr", "je rentre quand"], ["fr", "je rentre ou je reste dehors"], ["en", "when do I come in"], ["en", "box or stay out"],
    ["es", "entro o me quedo fuera"], ["de", "ich komme wann rein"], ["de", "box oder draußen bleiben"], ["it", "rientro o resto fuori"],
    ["pt", "entro ou fico na pista"], ["ru", "заезжать или остаюсь на трассе"], ["pl", "zjeżdżam czy zostaję na torze"], ["nl", "kom ik binnen of blijf ik buiten"],
  ];
  for (const [l, q] of when) eq(route(q, l).intent, "pitWindow", `${l} « ${q} » : la fenêtre d'arrêt`);
  eq(route("je rentre", "fr").intent, "pitOrder", "« je rentre » reste un ordre");
  eq(route("stay out", "en").intent, "stayOut", "« stay out » reste un ordre");

  section("audit 28/12 — autonomie et tours restants (R-3)");
  const range: [string, string][] = [
    ["fr", "combien de tours je peux faire"], ["en", "how many laps can I do"], ["es", "cuántas vueltas puedo hacer"], ["de", "wie viele Runden kann ich noch fahren"],
    ["it", "quanti giri posso fare"], ["pt", "quantas voltas posso fazer"], ["ru", "сколько кругов я могу проехать"], ["pl", "ile okrążeń mogę przejechać"], ["nl", "hoeveel ronden kan ik"],
  ];
  for (const [l, q] of range) eq(route(q, l).intent, "extendStint", `${l} « ${q} » : autonomie`);
  eq(route("combien de tours il reste", "fr").intent, "remaining", "« il reste » : tours de course");
  eq(route("how many laps left", "en").intent, "remaining", "« laps left » : tours de course");
}

// ── R-4 : annonces après deux neutralisations proches ────────────────────────
function repeatedNews(): void {
  section("audit 28/12 — la 2ᵉ neutralisation est annoncée comme la première (R-4)");
  const green: Candidate = { key: "flag:green", text: "Drapeau vert", prio: "normal", score: 90, repeatS: NEWS_REPEAT_S };
  const plain: Candidate = { key: "gap", text: "Écart stable", prio: "normal", score: 40 };
  const a = new RadioArbiter();
  a.textRepeatLaps = TEXT_REPEAT_LAPS;
  const said = (c: Candidate, at: number, lap: number) => a.decide([c], at, lap).spoken.length;
  eq(said(green, 100, 3), 1, "premier drapeau vert");
  eq(said(green, 110, 3), 0, "10 s après : un état qui hésite ne se répète pas");
  eq(said(green, 400, 5), 1, "2ᵉ drapeau vert, deux tours plus tard : dit");
  eq(said(plain, 1000, 10), 1, "phrase ordinaire");
  eq(said(plain, 1300, 12), 0, "la même deux tours plus tard : toujours tue");
}

// ── R-8, R-9 : enlever de l'essence, refuser une pièce ───────────────────────
const FUEL_MENU = (at: number): PitMenuItem[] => [
  { name: "FUEL:", current: at, options: Array.from({ length: 76 }, (_, i) => `${i}l/${Math.floor(i / 2.5)} laps`) },
  { name: "TIRES:", current: 0, options: ["No Change", "New Soft", "New Medium"] },
  { name: "DAMAGE:", current: 0, options: ["Do Not Repair", "Repair Body", "Repair All"] },
];
function lessFuel(): void {
  const p = (q: string, l: string) => parsePitOrder(normalize(q, l), l);
  section("audit 28/12 — « enlève 10 litres » retire (R-8)");
  const less: [string, string][] = [
    ["fr", "enlève 10 litres"], ["fr", "10 litres de moins"], ["en", "remove 10 litres"], ["en", "10 litres less"], ["es", "quita 10 litros"], ["de", "10 Liter weniger"],
    ["it", "togli 10 litri"], ["pt", "tira 10 litros"], ["ru", "убери 10 литров"], ["pl", "odejmij 10 litrów"], ["nl", "haal 10 liter eraf"], ["nl", "10 liter minder"],
  ];
  for (const [l, q] of less) eq(p(q, l)?.fuel, { kind: "less", value: 10, unit: "l" }, `${l} « ${q} »`);
  // Refusée jusqu'ici (`dutchOrders.suite.ts`) : elle aurait ajouté 20 litres. Elle les retire maintenant.
  eq(p("Tank 20 liter minder", "nl")?.fuel, { kind: "less", value: 20, unit: "l" }, "nl « Tank 20 liter minder »");
  eq(p("mets 10 pour cent de moins", "fr")?.fuel, { kind: "less", value: 10, unit: "pct" }, "en pourcentage");
  eq(p("baisse à 40 litres", "fr")?.fuel, { kind: "litres", value: 40 }, "« baisse à » vise un niveau");
  eq(p("enlève les pneus pluie et mets 10 litres", "fr")?.fuel, { kind: "litres", value: 10 }, "le verbe porte sur les pneus, pas sur l'essence");
  const plan = (at: number, pending?: { name: string; index: number; label: string }[]) =>
    planPitRequest({ fuel: { kind: "less", value: 10, unit: "l" } }, FUEL_MENU(at), { fuelNow: 20, fuelPerLap: 2.5, lapsLeft: 5, capacityL: 75, pending }, t);
  eq(plan(40).changes[0]?.index, 30, "40 l au menu : 30");
  eq(plan(0, [{ name: "FUEL:", index: 50, label: "50l/20 laps" }]).changes[0]?.index, 40, "ordre de 50 l en attente : 40, pas le menu");
  const none = plan(0);
  eq(none.changes, [], "rien de prévu : rien d'écrit");
  ok(none.notes.some((n) => n.key === "live.pitReqNothingToRemove"), "… et c'est dit");

  section("audit 28/12 — « touche pas les pneus » est respecté, le reste est signalé (R-9)");
  const keep: [string, string][] = [
    ["fr", "mets 40 litres et change pas les pneus"], ["en", "40 litres and leave the tyres alone"], ["es", "pon 40 litros y no cambies las ruedas"],
    ["de", "40 Liter und fass die Reifen nicht an"], ["it", "metti 40 litri e non cambiare le gomme"], ["pt", "coloca 40 litros e não troca os pneus"],
    ["ru", "40 литров и не меняй шины"], ["pl", "40 litrów i nie zmieniaj opon"], ["nl", "40 liter en laat de banden zitten"],
  ];
  for (const [l, q] of keep) {
    const o = p(q, l);
    eq(o?.fuel, { kind: "litres", value: 40 }, `${l} « ${q} » : 40 litres`);
    eq(o?.tyres?.kind, "keep", `${l} « ${q} » : pneus gardés`);
  }
  eq(p("répare pas", "fr")?.repair, "none", "« répare pas »");
  eq(p("n'oublie pas de changer les pneus", "fr")?.tyres?.kind, "change", "« n'oublie pas de changer » : on change");
  const partial = (q: string) => unclearParts(normalize(q, "fr"), { fuel: { kind: "litres", value: 40 } }, "fr");
  eq(partial("40 litres et bidule les pneus"), ["tyres"], "pneus cités mais pas compris : signalé");
  eq(partial("mets 40 litres d'essence"), [], "tout compris : aucune remarque");
}

// ── R-7 : refus d'un ordre ───────────────────────────────────────────────────
function refusals(): void {
  section("audit 28/12 — refuser un ordre relu (R-7)");
  const no: [string, string][] = [
    ["fr", "annule tout"], ["fr", "non mets 30"], ["fr", "attends"], ["en", "no wait"], ["en", "cancel everything"], ["es", "no espera"], ["de", "nein warte"],
    ["it", "no aspetta"], ["pt", "não espera"], ["ru", "нет подожди"], ["pl", "nie czekaj"], ["nl", "nee wacht"],
  ];
  for (const [l, q] of no) ok(refusesOrder(normalize(q, l), l), `${l} « ${q} » : refus`);
  const notNo: [string, string][] = [["en", "no problem"], ["es", "no te preocupes"], ["pl", "nie ma problemu"], ["fr", "oui"], ["fr", "je rentre"], ["de", "ja genau"]];
  for (const [l, q] of notNo) ok(!refusesOrder(normalize(q, l), l), `${l} « ${q} » : pas un refus`);
  eq(pitOrderAnswer("oui"), "yes", "« oui » inchangé");
}

// ── R-5 : relecture retenue par le freinage ──────────────────────────────────
async function heldReadBack(): Promise<void> {
  section("audit 28/12 — l'ordre ne s'ouvre qu'une fois relu (R-5)");
  let clock = 0;
  let braking = true;
  const log: string[] = [];
  const snapshot = () => ({ brake: braking ? 1 : 0, steer: 0, distToBrake: 5000, speedMs: 50, at: clock });
  const text = "Quarante litres et quatre pneus mediums neufs, tu confirmes ?";
  holdAnswer({ text, snapshot, now: () => clock, speak: (s) => log.push(`dit ${s === text}`), order: { text, changes: [], open: () => log.push("ouvert") } });
  ok(heldOrder() != null, "relecture retenue pendant le freinage");
  await new Promise((r) => setTimeout(r, 450));
  eq(log, [], "rien d'ouvert, rien de dit");
  braking = false;
  clock = 1_000;
  await new Promise((r) => setTimeout(r, 450));
  eq(log, ["ouvert", "dit true"], "freinage fini : ouvert à l'instant où il est relu");
  eq(heldOrder(), null, "plus rien en attente");
  cancelHeldAnswer();
}

/** Faux pont vers l'app et voix muette : `writes` = réglages écrits dans le menu du jeu. */
export function fakeApp(menu: PitMenuItem[], frame: LiveData, other: (cmd: string, a: unknown) => unknown = () => null) {
  const g = globalThis as unknown as Record<string, unknown>;
  const before = { window: g.window, utt: g.SpeechSynthesisUtterance };
  const writes: string[] = [];
  const spoken: string[] = [];
  const invoke = async (cmd: string, a: { name: string; index: number }) => {
    if (cmd === "get_live_data") return structuredClone(frame);
    if (cmd === "get_pit_menu") return structuredClone(menu);
    if (cmd !== "set_pit_menu_item") return other(cmd, a);
    writes.push(`${a.name}${a.index}`);
    const it = menu.find((m) => m.name === a.name);
    if (it) it.current = a.index;
    return true;
  };
  class Utt {
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public text: string) {}
  }
  g.SpeechSynthesisUtterance = Utt;
  const base: Record<string, unknown> = {
    SpeechSynthesisUtterance: Utt,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    speechSynthesis: {
      getVoices: () => [],
      addEventListener: () => {},
      cancel: () => {},
      speak: (u: Utt) => {
        spoken.push(u.text);
        u.onend?.();
      },
    },
  };
  g.window = new Proxy(base, {
    has: (o, k) => k in o,
    get: (o, k) => (k === "__TAURI_INTERNALS__" ? { invoke, transformCallback: () => 0 } : o[k as string]),
  });
  return {
    writes,
    spoken,
    restore: () => {
      cancelSpeech();
      g.window = before.window;
      g.SpeechSynthesisUtterance = before.utt;
    },
  };
}

/** R-5, R-7, R-8 : la chaîne complète, de la phrase du pilote au menu du jeu. */
async function orderFlow(): Promise<void> {
  const frame = structuredClone(sampleLiveData(0)) as LiveData;
  if (frame.player) frame.player.pit_state = 0;
  // Réservoir presque vide : « 40 litres » tient dans le menu, « moins 10 » aussi.
  if (frame.telemetry) Object.assign(frame.telemetry, { fuel: 8, fuel_capacity: 75 });
  for (const s of frame.standings) if (s.is_player) s.control = 0;
  const menu = FUEL_MENU(0);
  const app = fakeApp(menu, frame);
  const st = useAppStore.getState();
  const saved = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true });
  try {
    for (const lang of ["fr", "en"] as const) {
      const L = lang === "fr"
        ? { order: "mets 40 litres", yes: "oui", got: "reçu", no: "annule tout", less: "enlève 10 litres", ask: "non j'ai combien d'essence" }
        : { order: "put 40 litres", yes: "yes", got: "copy", no: "cancel everything", less: "remove 10 litres", ask: "no how much fuel do I have" };
      const tr = await benchT(lang);
      const ask = (q: string) => askEngineer(q, { lang, t: tr });
      const reset = () => {
        cancelHeldAnswer();
        engineer.pitOrders.reset();
        engineer.questions.reset();
        engineer.driver = null;
        app.writes.length = 0;
        menu[0].current = 0;
      };
      section(`audit 28/12 — ordre au stand, de la phrase au menu (${lang})`);
      reset();
      await ask(L.order);
      ok(engineer.pitOrders.waiting, `« ${L.order} » : relu, attend le oui`);
      eq(app.writes, [], "rien d'écrit avant le oui");
      await ask(L.yes);
      eq(app.writes.length, 1, `« ${L.yes} » : écrit une fois`);
      // Le menu de cette voiture affiche un niveau : 40 litres de plus que ce qui reste au box.
      const level = Number(app.writes[0]?.slice(5));
      ok(level >= 40 && level < 60, `« ${L.order} » : niveau ${level} au menu`);

      reset();
      await ask(L.order);
      await ask(L.no);
      ok(!engineer.pitOrders.waiting, `« ${L.no} » : ordre abandonné`);
      await ask(L.yes);
      eq(app.writes, [], "le « oui » suivant n'écrit rien");

      reset();
      await ask(L.order);
      const both = await ask(L.ask);
      ok(!engineer.pitOrders.waiting, `« ${L.ask} » : ordre abandonné`);
      ok(both.text.length > String(tr("live.spPitOrderCancelled")).length, `… et la question a sa réponse (${both.text})`);

      reset();
      await ask(L.order);
      await ask(L.less);
      await ask(L.yes);
      eq(app.writes, [`FUEL:${level - 10}`], `« ${L.less} » corrige l'ordre en attente : 10 de moins`);

      // Freinage : la relecture attend, « reçu » n'écrit rien, l'ordre reste ouvert ensuite.
      reset();
      const brake = () => (engineer.driver = { brake: 1, steer: 0, distToBrake: 5000, speedMs: 50, at: Date.now() });
      brake();
      await ask(L.order);
      ok(heldOrder() != null && !engineer.pitOrders.waiting, "au freinage : relecture retenue, ordre pas encore ouvert");
      brake();
      await ask(L.got);
      eq(app.writes, [], `« ${L.got} » avant la relecture : rien d'écrit`);
      ok(heldOrder() != null, "… et la relecture attend toujours");
      engineer.driver = null;
      await new Promise((r) => setTimeout(r, 500));
      ok(engineer.pitOrders.waiting, "freinage fini : relu, attend le oui");
      await ask(L.yes);
      eq(app.writes, [`FUEL:${level}`], "puis écrit au « oui »");
      reset();
    }
  } finally {
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    engineer.questions.reset();
    engineer.driver = null;
    useAppStore.setState(saved);
    app.restore();
  }
}

// ── C-1 : écart au leader ────────────────────────────────────────────────────
function leaderGaps(): void {
  section("audit 28/12 — un tour sans chrono ne fait plus gagner un tour (C-1)");
  const laps = (start: number, times: (number | null)[]) => {
    let at = start;
    return times.map((lap_time, i) => {
      const lap = { lap_num: i + 1, lap_time, et: at };
      at += lap_time ?? 130;
      return lap;
    });
  };
  const g = gapsToLeader(new Map([
    ["A", laps(0, [100, 100, 100, 100])],
    ["B", laps(2, [101, null, 101, 101])],
  ]));
  eq(g.get("A")?.get(4), 0, "le leader est à zéro");
  approx(g.get("B")?.get(1) ?? -1, 3, 0.001, "tour 1 : 3 s");
  approx(g.get("B")?.get(2) ?? -1, 33, 0.001, "tour 2 sans chrono : 33 s, d'après le départ du tour suivant");
  approx(g.get("B")?.get(4) ?? -1, 35, 0.001, "tour 4 : 35 s, pas 100 s d'avance");
  eq([...lapEndTimes(laps(0, [100, null]))], [[1, 100]], "dernier tour sans chrono : pas de point");
  eq([...lapEndTimes([{ lap_num: 1, lap_time: 100 }, { lap_num: 2, lap_time: null }, { lap_num: 3, lap_time: 100 }])], [[1, 100]], "sans heures de tour : arrêt au premier trou");
}

// ── A-2 : noms des virages ───────────────────────────────────────────────────
function cornerNames(): void {
  section("audit 28/12 — virage nommé d'après sa position officielle (A-2)");
  const win = (n: number, apexDist: number) => ({ corner_uid: `c${apexDist}`, n, apexDist, brakeDist: apexDist - 80 }) as unknown as CoachWindow;
  // Le Mans : sommets relevés sur un vrai tour, positions officielles sur le tracé du jeu.
  const official: NamedCorner[] = ([
    ["2", "Chicane Dunlop", 846], ["6", "Esses de la Forêt", 1494], ["8", "Tertre Rouge", 1926], ["11", "Chicane 1", 4122], ["14", "Chicane 2", 6102],
    ["17", "Mulsanne", 7740], ["21", "Indianapolis", 9846], ["22", "Arnage", 10170], ["23", "Virages Porsche", 11520], ["33", "Chicane Ford", 13446],
  ] as [string, string, number][]).map(([n, name, dist]) => ({ n, name, dist }) as NamedCorner);
  const wins = [852, 1458, 1932, 4122, 6090, 7734, 9840, 10158, 11568, 13422].map((d, i) => win(i + 1, d));
  const macros = guideMacroCorners("le-mans", "gt3");
  const at = (name: string, m = mapMacroToWindows("le-mans", macros, wins, official, 13614)) => {
    const x = m.find((c) => c.corner.number === name);
    return x?.windowIndex != null ? wins[x.windowIndex].apexDist : null;
  };
  eq([at("T5"), at("T13"), at("T15"), at("T17"), at("T32-T33")], [1932, 7734, 9840, 10158, 13422], "Tertre Rouge, Mulsanne, Indianapolis, Arnage, chicane Ford à leur place");
  const without = mapMacroToWindows("le-mans", macros, wins.filter((w) => w.apexDist !== 7734), official, 13614);
  eq(without.find((c) => c.corner.number === "T13")?.windowIndex, null, "Mulsanne sans zone de freinage : pas de nom, et aucun autre virage ne le prend");
  ok(mapMacroToWindows("le-mans", macros, wins, [], 13614).every((c) => c.windowIndex === null), "positions officielles inconnues : aucun nom");
  ok(mapMacroToWindows("inconnu", macros, wins, official, 13614).every((c) => c.windowIndex === null), "circuit sans correspondance : aucun nom");

  // La table de correspondance ne cite que des virages qui existent des deux côtés.
  const tracks: Record<string, string> = {
    "le-mans": "Circuit de la Sarthe", monza: "Autodromo Nazionale Monza", spa: "Circuit de Spa-Francorchamps Endurance", imola: "Autodromo Enzo e Dino Ferrari",
    "road-atlanta": "Michelin Raceway Road Atlanta", daytona: "Daytona International Speedway Road Course", "laguna-seca": "WeatherTech Raceway Laguna Seca", "long-beach": "Grand Prix of Long Beach",
  };
  for (const [id, map] of Object.entries(GUIDE_TO_OFFICIAL)) {
    const corners = cornerTableFor(tracks[id])?.corners ?? [];
    ok(corners.length > 0, `${id} : fiche officielle présente`);
    const guide = new Set(["hypercar", "lmp2", "gt3"].flatMap((c) => guideMacroCorners(id, c).map((x) => x.number)));
    for (const [num, refs] of Object.entries(map)) {
      ok(guide.has(num), `${id} ${num} : virage du guide`);
      for (const r of refs) ok(corners.some((c) => (r.startsWith("#") ? c.n === r.slice(1) : c.name === r)), `${id} ${num} : « ${r} » est sur la fiche`);
    }
  }
}

// ── A-3 : conseil de rythme sans temps perdu ─────────────────────────────────
function paceAdvice(): void {
  section("audit 28/12 — pas de « freine plus tôt » à un pilote qui gagne du temps (A-3)");
  const run = (dtVsRef: number | null, over: Partial<DiagConfig> = {}) => {
    const st = createDiagState();
    const codes: string[] = [];
    for (let lapNum = 4; lapNum < 8; lapNum++) {
      const ref = synthMeasurement();
      const r = diagnoseCorner(synthMeasurement({ lapNum, brakeDist: ref.brakeDist + 15, dtVsRef }), st, { level: "fast", calibrationLaps: 5, ...over });
      codes.push(r.kind === "none" ? "none" : JSON.stringify(r).includes("brake-timing") ? "brake-timing" : r.kind);
    }
    return codes;
  };
  ok(run(-0.15).every((c) => c === "none"), "15 m plus tard et 0,15 s gagnées : rien");
  ok(run(0).every((c) => c === "none"), "15 m plus tard sans rien perdre : rien");
  ok(run(0.2).includes("brake-timing"), "15 m plus tard et 0,2 s perdues : le conseil est donné");
  ok(run(null).includes("brake-timing"), "temps inconnu : rien n'est écarté");
}

// ── A-1 : données fraîches pour l'IA en course ───────────────────────────────
function freshLiveData(): void {
  section("audit 28/12 — l'IA en course a les données du moment (A-1)");
  const turns: LiveTurn[] = [
    { role: "user", content: `Ma position ?\n\n${LIVE_DATA_HEADER}\nTour 3, Spa, P8`, display: "Ma position ?", live: true },
    { role: "assistant", content: "Tu es huitième." },
  ];
  const out = dropOldLiveData(turns);
  ok(!out[0].content.includes("Tour 3") && out[0].content.startsWith("Ma position ?"), "les données du tour 3 sont retirées, la question reste");
  eq(out[1], turns[1], "la réponse est inchangée");
  eq(out[0].display, "Ma position ?", "l'affichage aussi");
  ok(turns[0].content.includes("Tour 3"), "le fil d'origine n'est pas modifié");
  const typed: LiveTurn[] = [{ role: "user", content: "Question d'après course", display: "Question" }];
  eq(dropOldLiveData(typed), typed, "message sans données de course : intact");
}

// ── Câblage (lecture du code, comme `radio.suite.ts`) ────────────────────────
function wiring(): void {
  section("audit 28/12 — câblage de la boucle et du coach (lecture du code)");
  const loop = readFileSync("src/lib/engineer/useRaceEngineer.ts", "utf8");
  // R-6 : la proposition du ratio ouvrait son ordre avant d'être dite, par-dessus celui du pilote.
  eq((loop.match(/openPitOrder\(/g) ?? []).length, 1, "ratio : un seul endroit ouvre l'ordre");
  ok(/onHeard: \(\) => \{\s*if \(!offer \|\| pilotOrdering\(\)\) return;\s*if \(offer\.changes\.length\) openPitOrder\(/.test(loop), "… une fois la question entendue, jamais sur un ordre du pilote");
  // R-4 : ces annonces redeviennent des nouvelles.
  for (const key of ["flag:\\$\\{flag\\}", "sc:pits", "sc:advice", "weather:grip", "weather:rain", "weather:heavy"])
    ok(new RegExp(`say\\(["\`]${key}["\`].*repeatS: `).test(loop), `${key.replace(/\\/g, "")} : redite si elle redevient vraie`);
  const panel = readFileSync("src/components/AICoachPanel.tsx", "utf8");
  ok(/buildLiveCoachContext\(await live\.getData\(\), q\)\}\s*freshContext/.test(panel), "coach en course : données fraîches à chaque question");
}

export async function run(): Promise<void> {
  wiring();
  voiceCommands();
  repeatedNews();
  lessFuel();
  refusals();
  leaderGaps();
  cornerNames();
  paceAdvice();
  freshLiveData();
  await heldReadBack();
  await orderFlow();
}

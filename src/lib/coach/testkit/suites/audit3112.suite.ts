/**
 * Corrections de l'audit du 31 décembre 2026 (`docs/audits/AUDIT-2026-12-31.md`), un test par
 * défaut : calculs, ingénieur et ordres au stand, Coach IA, voix, affichage et textes.
 */
import { readFileSync } from "node:fs";
import { section, ok, eq, approx } from "../assert";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { veRate } from "@/lib/overlayEnergy";
import { live, type LapRow, type LiveData, type PitMenuItem, type ResultRow } from "@/lib/api";
import { askEngineer } from "@/lib/engineer/ask";
import { cancelHeldAnswer } from "@/lib/engineer/answerHold";
import { asksBoxOrStay } from "@/lib/engineer/boxOrStay";
import { maskNames } from "@/lib/engineer/missedPhrases";
import { amendedAmount } from "@/lib/engineer/orderAmend";
import { parsePitOrder } from "@/lib/engineer/pitRequest";
import { normalize, quietTopics, route } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import { benchT, replaySession } from "@/lib/replay/askBench";
import { commandFromPhrases, repairFromList } from "@/lib/engineer/commandPick";
import { RejoinWatch } from "@/lib/engineer/rejoin";
import { startPlace, StartTyreWatch, wetsFitted } from "@/lib/engineer/startTyres";
import { ArrivalPrep } from "@/lib/engineer/trackRecall";
import { WetnessTrend } from "@/lib/engineer/tyres";
import { buildGrammar, matchIntent, REPAIR_PHRASES, type RepairIntent } from "@/lib/spotterCommands";
import { isJunkTranscript } from "@/lib/voicePolicy";
import { spokenNumbers } from "@/lib/cloudVoiceSegments";
import { splitRadio } from "@/lib/engineer/radioSplit";
import { lapVoiceText } from "@/lib/lapVoiceText";
import { agreeCounts } from "@/lib/slavicAgreement";
import { localPronunciation } from "@/lib/voice";
import { useAppStore } from "@/stores/app";
import { activeUnits, setUnits } from "@/lib/units";
import i18next from "i18next";
import { aiUnitText } from "@/lib/ai/aiUnits";
import { checkWritten } from "@/lib/ai/coach";
import { tokensCost } from "@/lib/ai/costEstimate";
import { aiErrorKind } from "@/lib/ai/errorKind";
import { setFreeFallbackSource, withFreeFallback } from "@/lib/ai/freeFallback";
import { defaultModel } from "@/lib/ai/models";
import { anthropicProvider } from "@/lib/ai/providers/anthropic";
import { cohereProvider, freeLimitsText, groqProvider } from "@/lib/ai/providers/free";
import { googleProvider } from "@/lib/ai/providers/google";
import { factsFrom } from "@/lib/ai/voiceGuard";
import { guardWritten, writtenSources } from "@/lib/ai/writtenGuard";
import { fakeApp } from "./audit2812.suite";
import { placeSplit } from "@/lib/debrief/placeSplit";
import { gapsToLeader } from "@/lib/leaderGaps";
import { EMPTY_LAP_RATE, LapQuality, ratePerLap, stepLapRate } from "@/lib/overlayCalc";
import { PitLaneTracker, type PitLaneMeasure } from "@/lib/pitLoss";
import { stopTotals } from "@/lib/usePitLoss";
import frTexts from "@/i18n/fr";
import { readsEnglishLog } from "@/lib/changelogTranslate";
import { quoted } from "@/lib/quotes";

// ── Calculs ─────────────────────────────────────────────────────────────────

/** Une trame de l'overlay : `lap` tours bouclés, énergie restante, neutralisé, aux stands. */
function frame(lap: number, ve: number, fcy = false, inPits = false): LiveData {
  const d = structuredClone(sampleLiveData(0)) as LiveData;
  d.session!.track = "Audit";
  d.player!.total_laps = lap;
  d.extended!.virtual_energy = ve;
  d.flags = { ...d.flags!, game_phase: fcy ? 6 : 5, yellow_flag_state: 0 };
  d.rules = null as unknown as LiveData["rules"];
  d.rest = null as unknown as LiveData["rest"];
  for (const s of d.standings) if (s.is_player) s.in_pits = inPits;
  return d;
}

function overlayEnergy(): void {
  section("audit 31/12 — énergie de l'overlay après une neutralisation (C-1)");
  let ve = 1;
  veRate(frame(0, ve));
  const laps = [0.06, 0.06, 0.06, 0.06, 0.02, 0.02, 0.02, 0.06];
  let rate: number | null = null;
  laps.forEach((use, i) => {
    const fcy = use < 0.05;
    // Une trame pendant le tour, une à la ligne.
    veRate(frame(i, ve - use / 2, fcy));
    ve -= use;
    rate = veRate(frame(i + 1, ve, fcy && laps[i + 1] < 0.05));
  });
  approx(rate ?? 0, 0.06, 1e-9, "6 % par tour, neutralisation écartée");
  approx(ve / (rate ?? 1), 10.67, 0.01, "10,7 tours, pas 21");

  const q = new LapQuality();
  eq(q.update(4, false, false), null, "tour en cours : rien");
  q.update(4, true, false);
  eq(q.update(5, false, false), { neutral: true, pitted: false }, "tour neutralisé en partie");
  q.update(5, false, true);
  eq(q.update(6, false, false), { neutral: false, pitted: true }, "tour passé par les stands");
  eq(q.update(7, false, false), { neutral: false, pitted: false }, "le suivant est propre");

  let st = stepLapRate(EMPTY_LAP_RATE, 0, 100);
  for (const [lap, wear, skip] of [[1, 99, false], [2, 97, false], [3, 95, false], [4, 94.9, true], [5, 94.8, true], [6, 92.8, false]] as const)
    st = stepLapRate(st, lap, wear, 4, skip);
  approx(ratePerLap(st) ?? 0, 2, 1e-9, "usure des pneus : même règle");
}

/** Arrêt de `stop` s au tour 5 ; pénalité à purger, dégâts à l'entrée puis à la sortie. */
function stopWith(stop: number, penalties: number, damage: [number, number]): PitLaneMeasure[] {
  const tr = new PitLaneTracker();
  const ends = [100, 200, 300, 400, 500 + 22 + stop];
  for (let i = 0; i < 4; i++) ends.push(ends[ends.length - 1] + 100);
  const out: PitLaneMeasure[] = [];
  for (let i = 0; i * 0.1 <= ends[ends.length - 1]; i++) {
    const et = i * 0.1;
    const inPits = et >= 440 && et < 460 + stop;
    const e = tr.push({
      et,
      inPits,
      inGarage: false,
      speedKmh: et >= 450 && et < 450 + stop ? 0 : 60,
      totalLaps: ends.filter((x) => x <= et + 1e-9).length,
      penalties: et < 460 + stop ? penalties : 0,
      damage: et < 455 ? damage[0] : damage[1],
    });
    if (e?.kind === "measured") out.push(...e.measures);
  }
  return out;
}

function firstStop(): void {
  section("audit 31/12 — un premier arrêt atypique n'est pas la perte du circuit (C-3)");
  approx(stopTotals(stopWith(38, 0, [0, 0]))[0], 60, 0.3, "arrêt normal : 60 s, dès le premier");
  approx(stopTotals(stopWith(38, 0, [3, 0]))[0], 60, 0.3, "éraflure disparue : arrêt normal");
  const pen = stopWith(10, 1, [0, 0]);
  eq(stopTotals(pen), [], "stop-and-go : pas une perte type");
  approx(pen[0].lane, 22, 0.3, "mais le temps de voie est appris");
  eq(stopTotals(stopWith(90, 0, [40, 0])), [], "réparation : pas une perte type");
}

const row = (name: string, grid: number, place: number, status: string, finish: number | null, me = false) =>
  ({ driver_name: name, is_player: me, class_grid_pos: grid, class_position: place, finish_status: status, finish_time: finish, best_lap: 100 }) as ResultRow;
const run5 = (name: string, laps: number, late: number, lastTimed = true) =>
  Array.from({ length: laps }, (_, i) => ({ driver_name: name, lap_num: i + 1, et: 10 + late + i * 100, lap_time: i + 1 === laps && !lastTimed ? null : 100, is_pit: false }) as LapRow);

function lastLap(): void {
  section("audit 31/12 — dernier tour du leader sans chrono (C-5)");
  const by = new Map([
    ["Leader", run5("Leader", 3, 0, false)],
    ["B", run5("B", 3, 4)],
    ["Me", run5("Me", 3, 9)],
  ]);
  const finish = new Map([["Leader", 300], ["B", 304], ["Me", 309]]);
  eq([2, 3].map((n) => gapsToLeader(by, finish).get("Me")?.get(n)), [9, 9], "9 s au dernier tour aussi");
  eq(gapsToLeader(by).get("Leader")?.get(3), undefined, "sans temps de course : pas de point inventé");
}

function vanished(): void {
  section("audit 31/12 — places par cause, rival sans statut d'arrivée (C-4)");
  const status = (r: ResultRow) => (r.finish_status === "Finished" ? "finished" : r.finish_status === "DNF" ? "out" : "unknown");
  const me = row("Me", 2, 1, "Finished", 1000, true);
  const split = (his: ResultRow, laps: LapRow[]) => placeSplit({ me, classRows: [me, his], laps: [...run5("Me", 10, 5), ...laps], outcome: status });
  eq(split(row("X", 1, 2, "None", null), run5("X", 4, 0))?.out, 1, "arrêté depuis 6 tours : sa place vient de son abandon");
  eq(split(row("X", 1, 2, "Driver Swap", null), run5("X", 4, 0))?.out, 1, "« Driver Swap » : pareil");
  const slow = run5("X", 9, 0).map((l) => (l.lap_num >= 6 ? { ...l, et: l.et! + 12 } : l));
  eq(split(row("X", 1, 2, "None", null), slow), { start: 0, pit: 0, track: 1, out: 0, flag: 0 }, "roulait encore : doublé en piste");
}

function indexing(): void {
  section("audit 31/12 — réindexation après D-120 (C-2)");
  const v = /INDEX_LOGIC_VERSION = "(\d+)"/.exec(readFileSync("src/stores/app.ts", "utf8"))?.[1];
  ok(Number(v) >= 4, "la version de lecture a changé avec la règle des abandons");
}

// ── Ingénieur ───────────────────────────────────────────────────────────────

/** L'ingénieur complet, sur un faux jeu : chaque ligne est dite à la suite, `writes` = réglages écrits. */
async function talks(cases: [lang: string, said: string[], writes: string[], what: string][]): Promise<void> {
  const f = structuredClone(sampleLiveData(0)) as LiveData;
  f.player!.pit_state = 0;
  Object.assign(f.telemetry!, { fuel: 30, fuel_capacity: 75 });
  for (const s of f.standings) if (s.is_player) s.control = 0;
  const menu = [
    { name: "FUEL:", current: 0, options: Array.from({ length: 76 }, (_, i) => `+${i}l/${Math.round(i / 3)} laps`) },
    { name: "TIRES:", current: 0, options: ["No Change", "New Medium", "New Soft", "New Wet"] },
    { name: "DAMAGE:", current: 0, options: ["Do Not Repair", "Repair All"] },
  ] as unknown as PitMenuItem[];
  const app = fakeApp(menu, f);
  if (!i18next.isInitialized) await i18next.init({ lng: "fr", resources: {} });
  const st = useAppStore.getState();
  const before = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites, voiceAnnouncements: st.voiceAnnouncements };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true, voiceAnnouncements: true });
  for (const [lang, said, writes, what] of cases) {
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    engineer.questions.reset();
    engineer.driver = null;
    app.writes.length = 0;
    for (const m of menu) m.current = 0;
    const t = await benchT(lang);
    for (const q of said) await askEngineer(q, { lang, t });
    eq(app.writes, writes, `${lang} ${said.map((q) => `« ${q} »`).join(", ")} : ${what}`);
  }
  engineer.pitOrders.reset();
  useAppStore.setState(before);
  app.restore();
}

async function orders(): Promise<void> {
  section("audit 31/12 — corriger, compléter ou refuser l'ordre relu (R-3, R-4, R-7, R-10)");
  await talks([
    ["fr", ["mets 30 litres", "non putain", "ok"], [], "le refus annule, malgré le juron"],
    ["fr", ["mets 30 litres", "putain oui"], ["FUEL:30"], "le oui valide, malgré le juron"],
    ["en", ["put 30 litres", "no shit wait", "ok"], [], "refus en anglais"],
    ["fr", ["mets 30 litres et change les pneus", "rajoute 10 litres", "oui"], ["FUEL:40", "TIRES:1"], "10 de plus, pneus gardés"],
    ["en", ["put 30 litres and change tyres", "add 10 more litres", "yes"], ["FUEL:40", "TIRES:1"], "10 de plus, pneus gardés"],
    ["fr", ["change les pneus", "rajoute 10 litres", "oui"], ["FUEL:10", "TIRES:1"], "pas d'essence prévue : 10 litres, pneus gardés"],
    ["fr", ["rajoute 10 litres", "oui"], ["FUEL:10"], "sans ordre qui attend : comme avant"],
    ["fr", ["mets 30 litres", "35 en fait", "oui"], ["FUEL:35"], "quantité corrigée"],
    ["fr", ["mets 30 litres et change les pneus", "non, 35", "oui"], ["FUEL:35", "TIRES:1"], "corrigée, pneus gardés"],
    ["en", ["put 30 litres", "actually 35", "yes"], ["FUEL:35"], "quantité corrigée"],
    ["de", ["30 Liter tanken", "nein lieber 35", "ja"], ["FUEL:35"], "quantité corrigée"],
    ["ru", ["залей 30 литров", "лучше 35", "да"], ["FUEL:35"], "quantité corrigée"],
    ["pl", ["zatankuj 30 litrów", "nie, raczej 35", "tak"], ["FUEL:35"], "quantité corrigée"],
    ["fr", ["mets 30 litres et change les pneus", "juste de l'essence", "oui"], ["TIRES:0", "FUEL:30"], "essence seule, sa quantité reste"],
    ["fr", ["mets 30 litres", "annule tout", "ok"], [], "refus simple : inchangé"],
  ]);
  const more: [string, string][] = [
    ["fr", "10 litres de plus"], ["en", "10 litres more"], ["en", "another 10 litres"], ["es", "añade 10 litros más"], ["de", "10 Liter mehr"], ["it", "aggiungi 10 litri"],
    ["pt", "mais 10 litros"], ["ru", "добавь 10 литров"], ["pl", "dodaj 10 litrów"], ["nl", "10 liter extra"],
  ];
  for (const [l, q] of more) eq(parsePitOrder(normalize(q, l), l)?.fuel, { kind: "more", value: 10, unit: "l" }, `${l} « ${q} » : en plus`);
  eq(parsePitOrder(normalize("mets 40 litres", "fr"), "fr")?.fuel, { kind: "litres", value: 40 }, "« mets 40 litres » : une quantité");
  eq(parsePitOrder(normalize("enlève 10 litres", "fr"), "fr")?.fuel, { kind: "less", value: 10, unit: "l" }, "« enlève 10 litres » : inchangé");
  for (const q of ["35", "oui", "non", "non la 35 est où", "en fait je rentre au tour 35"]) eq(amendedAmount(normalize(q, "fr"), "fr"), null, `« ${q} » : pas une quantité corrigée`);
}

function understood(): void {
  section("audit 31/12 — phrases mal rangées (R-1, R-5, R-6, R-8 à R-11)");
  for (const q of ["сколько топлива осталось", "какой отрыв до лидера", "да"]) ok(!isJunkTranscript(q), `« ${q} » : une vraie phrase`);
  for (const q of ["Спасибо за просмотр!", "Продолжение следует...", "euh", "merci d'avoir regardé"]) ok(isJunkTranscript(q), `« ${q} » : inventée par la dictée`);

  const to: [string, string, string | null][] = [
    ["fr", "les stands sont ouverts ou pas ?", "pitsOpen"], ["fr", "les stands sont ouverts ou fermés ?", "pitsOpen"], ["en", "are the pits open or not?", "pitsOpen"],
    ["de", "ist die Box offen oder nicht?", "pitsOpen"], ["fr", "je rentre ou pas ?", "pitWindow"], ["en", "box or stay out?", "pitWindow"], ["fr", "on box ?", "pitWindow"], ["fr", "on box", "pitOrder"],
    ["fr", "c'est le dernier tour ou pas ?", "remaining"], ["en", "is this the last lap or not?", "remaining"], ["fr", "juste de l'essence", "pitTyresNone"],
    ["fr", "parle-moi moins", "radioEssential"], ["de", "sprich weniger", "radioEssential"], ["es", "háblame menos", "radioEssential"], ["en", "talk to me less", "radioEssential"],
    ["pt-PT", "muda os pneus", "pitOrder"], ["pt-PT", "atesta o depósito", "pitOrder"], ["pt-PT", "quando é que paro", "pitWindow"],
    ["fr", "change les pneus", "pitOrder"], ["fr", "tu peux changer les pneus ?", "pitOrder"], ["fr", "on peut mettre 30 litres ?", "pitOrder"],
    ["fr", "coupe la météo", "radioQuiet"], ["en", "no more fuel updates", "radioQuiet"], ["en", "cut the weather updates", "radioQuiet"], ["de", "weniger Infos zum Wetter", "radioEssential"],
    ["fr", "ne me parle plus de la météo, merci", "radioQuiet"],
  ];
  for (const [l, q, want] of to) eq(route(q, l).intent, want, `${l} « ${q} »`);
  eq(parsePitOrder(normalize("atesta o depósito", "pt-PT"), "pt-PT")?.fuel, { kind: "full" }, "« atesta o depósito » : le plein");
  ok(route("on change les pneus ?", "fr").intent !== "pitOrder", "« on change les pneus ? » : une question");
  ok(!asksBoxOrStay(normalize("les stands sont fermés ou pas", "fr"), "fr"), "l'état des stands n'est pas « je rentre ou pas »");

  const told: [string, string][] = [
    ["fr", "j'ai coupé la chicane, j'ai une pénalité ?"], ["fr", "le moteur coupe quand j'ai peu d'essence"], ["en", "no more grip on the tyres"],
    ["en", "stop telling me I'm slow, what's my gap"], ["de", "weniger Grip an den Reifen"], ["es", "no más agarre en los neumáticos"], ["en", "I cut the corner, any penalty?"],
  ];
  for (const [l, q] of told) ok(!["radioQuiet", "radioEssential"].includes(route(q, l).intent ?? ""), `${l} « ${q} » : ne coupe aucun sujet`);
  const cut = route("garde les drapeaux mais coupe la météo", "fr");
  eq(quietTopics(cut.norm, "fr"), ["weather"], "« mais coupe la météo » : ce sujet seul");

  eq(maskNames("dis à Bo et à Li de passer", ["Bo Xu", "Li Wei"]), "dis à [nom] et à [nom] de passer", "noms de deux lettres masqués");
  eq(maskNames("la voiture de devant", ["Nyck de Vries", "Jean La Rue"]), "la voiture de devant", "« de », « la » restent lisibles");
}

// ── Coach IA ────────────────────────────────────────────────────────────────

const DATA = [
  "## Session", "Laps driven: 40", "Overall position: P26", "Conditions: rain 0%, track 34 °C", "- L36 1:42.300", "Rival: J. Weber, gap 1.7 s",
].join("\n");
const kept = (data: string, lang: string, text: string) => guardWritten(text, writtenSources([{ role: "user", content: data }], lang)).text.trim();

async function writtenChecks(): Promise<void> {
  section("audit 31/12 — phrases justes gardées, fausses retirées (A-1, A-2, A-3, A-7, A-8)");
  const good: [string, string][] = [
    ["fr", "Au 36e tour, tu as perdu du temps au freinage."], ["fr", "Tu finis 26e au général, sans faute."], ["en", "On the 36th lap you lost time under braking."],
    ["de", "In der 36. Runde hast du beim Bremsen Zeit verloren."], ["ru", "На 36-м круге ты потерял время на торможении."], ["es", "En la 36ª vuelta perdiste tiempo al frenar."],
    ["it", "Al 36º giro hai perso tempo in frenata."], ["pl", "Na 36. okrążeniu straciłeś czas na hamowaniu."], ["nl", "In de 36e ronde verloor je tijd bij het remmen."],
    ["ru", "Ты догнал Вебера за несколько кругов."],
  ];
  for (const [l, s] of good) eq(kept(DATA, l, s), s, `${l} « ${s} » : gardée`);
  const bad: [string, string][] = [
    ["fr", "Au 58e tour, tu as perdu du temps au freinage."], ["fr", "Tu finis 14e au général, sans faute."], ["en", "On the 58th lap you lost time under braking."],
    ["fr", "Tu as perdu du temps à cause de la pluie."], ["en", "You lost time because of the rain."],
  ];
  for (const [l, s] of bad) eq(kept(DATA, l, s), "", `${l} « ${s} » : absent des données, retirée`);
  const wet = DATA.replace("rain 0%", "rain 40%");
  eq(kept(wet, "fr", "Tu as perdu du temps à cause de la pluie."), "Tu as perdu du temps à cause de la pluie.", "il pleuvait : gardée");
  eq(kept(DATA, "fr", "Tu freines trop tôt au premier virage. 87 tours restent à faire."), "Tu freines trop tôt au premier virage.", "chiffre faux dans la seconde phrase : la première reste");

  const f = factsFrom("Tyre temp (carcass): FL 194°F · FR 194°F · RL 185°F · RR 185°F\nwind 10 mph");
  approx(f.tyreTempsC[0] ?? 0, 90, 0.1, "pneus lus en °F");
  approx(f.windKmh ?? 0, 16.1, 0.1, "vent lu en mph");
  eq(factsFrom("Tyre temp (carcass): FL 90°C · FR 90°C · RL 85°C · RR 85°C").tyreTempsC, [90, 90, 85, 85], "en °C : inchangé");

  const units = activeUnits();
  setUnits({ mph: true, imperial: true });
  try {
    const setup = "Top speed 280 km/h, tyres 90 °C";
    const sent = aiUnitText(setup);
    const mph = /(\d+) mph/.exec(sent)?.[1];
    const line = `Your top speed is ${mph} mph on the straight.`;
    eq(checkWritten(line, [{ role: "user", content: setup }], "en").text.trim(), line, "réglages envoyés en métrique, réponse en mph : gardée (A-4)");
    eq(checkWritten("Your top speed is 212 mph on the straight.", [{ role: "user", content: setup }], "en").text.trim(), "", "valeur inventée en mph : retirée");
  } finally {
    setUnits(units);
  }
}

async function providers(): Promise<void> {
  section("audit 31/12 — modèles, coûts et erreurs du Coach IA (A-5, A-6, A-9, A-10, A-12)");
  const listed = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"].map((id) => ({ id, label: id }));
  eq(defaultModel(anthropicProvider, listed), "claude-haiku-5-5", "Claude : le moins cher choisi d'office");
  eq(tokensCost("claude-opus-5-6", "anthropic", 1e6, 1e6), 24, "Opus : coût connu");
  eq(tokensCost("claude-mystere-9", "anthropic", 1e6, 1e6), null, "modèle inconnu : pas de prix inventé");
  const body = googleProvider.buildBody([{ role: "user", content: "a" }, { role: "assistant", content: "" }, { role: "user", content: "b" }], "gemini", 100) as { contents: unknown[] };
  eq(body.contents.length, 2, "Gemini : un tour vide n'est pas envoyé");

  for (const m of ["HTTP 413: Request too large", "HTTP 400: prompt is too long: 210000 tokens", "HTTP 400: context_length_exceeded"]) eq(aiErrorKind(m).kind, "tooLong", `« ${m} » : trop long`);
  eq(aiErrorKind("HTTP 429: too many requests").kind, "rate", "limite de débit : inchangé");

  const fr = await benchT("fr");
  const en = await benchT("en");
  eq(freeLimitsText(groqProvider.freeTier!, fr, "en"), "10 req/min · 100 req/jour · 8,000 tokens/min (par modèle)", "limites en français");
  eq(freeLimitsText(groqProvider.freeTier!, en, "en"), "10 req/min · 100 req/day · 8,000 tokens/min (per model)", "limites en anglais");

  // Le repli annoncé au pilote : le modèle qui a répondu, pas celui qui était prévu.
  const told: string[] = [];
  const { warn } = console;
  const spoken = i18next.t;
  console.warn = () => {};
  i18next.t = ((_k: string, v?: { model?: string }) => (told.push(v?.model ?? ""), "")) as never;
  setFreeFallbackSource(() => ({ enabled: true, configured: ["cohere", "groq"], keys: { cohere: "k", groq: "k" }, models: {} }) as never);
  const answer = await withFreeFallback({ provider: cohereProvider, model: cohereProvider.fallbackModels[0].id, apiKey: "k" }, async (tg) => {
    if (tg.provider.id === "cohere" || tg.model === groqProvider.fallbackModels[0].id) throw new Error("HTTP 429: rate limit reached, try again in 1ms");
    return tg.model;
  }).catch((e) => String(e));
  console.warn = warn;
  i18next.t = spoken;
  await new Promise((r) => setTimeout(r, 5));
  eq(answer, groqProvider.fallbackModels[1].id, "repli : le second modèle de Groq répond");
  eq(told.at(-1), answer, "repli : c'est son nom qui est annoncé");
}

// ── Voix ────────────────────────────────────────────────────────────────────

function voices(): void {
  section("audit 31/12 — voix : nombres et phrases coupées (V-2 à V-5)");
  const long = "You lose 2.3 seconds in sector 2, mostly under braking at the first chicane. Brake a little later there, about 1.5 metres, and the rest of the lap will follow without any other change.";
  const cut = splitRadio(long);
  eq(cut.join(" "), long, "découpe : le texte est rendu tel quel");
  ok(cut.length > 1 && cut.every((c) => !/\d\.$/.test(c) && !/^\d/.test(c)), "découpe : jamais au milieu d'un nombre");
  eq(splitRadio("In der 36. Runde warst du schnell. Weiter so.", 10), ["In der 36. Runde warst du schnell.", "Weiter so."], "rang allemand : entier");
  eq(splitRadio("Tu es P3. Reste calme.", 5), ["Tu es P3.", "Reste calme."], "« P3. » finit bien une phrase");

  const fr = (k: string, v?: Record<string, unknown>) => (k === "live.vLapTimeShortFrac" ? `${v!.sec} secondes, ${v!.frac}` : `${v!.sec} secondes`);
  eq([lapVoiceText(0, "1.4", fr), lapVoiceText(0, "2.4", fr), lapVoiceText(0, "21.4", fr)], ["1 seconde, 4", "2 secondes, 4", "21 secondes, 4"], "français : singulier avant 2");
  eq(localPronunciation("1 secondes, 4 et 21 secondes", "fr"), "une seconde, 4 et 21 secondes", "« 1 secondes » dit « une seconde »");

  for (const [lang, from, to] of [
    ["ru", "Круг 12 из 40", "Круг двенадцать из сорока"], ["pl", "2 z 5", "dwa z pięciu"], ["pl", "P4 z 12 w klasie", "P4 z dwunastu w klasie"],
    ["ru", "около 2 кругов", "около двух кругов"], ["pl", "mniej niż 5", "mniej niż pięć"], ["ru", "ты теряешь 1 десятую", "ты теряешь одну десятую"],
  ] as const) eq(spokenNumbers(from, lang), to, `${lang} « ${from} »`);
  for (const [lang, from, to] of [
    ["ru", "ты теряешь 1 десятую", "ты теряешь 1 десятую"], ["pl", "tracisz 1 sekundę", "tracisz 1 sekundę"], ["pl", "1 sekundy", "1 sekunda"],
    ["ru", "через 1 минута", "через 1 минуту"], ["pl", "5 sekundę", "5 sekund"],
  ] as const) eq(agreeCounts(from, lang), to, `${lang} « ${from} » accordé`);
}

// ── Séance de Cris du 31/12 ───────────────────────────────────────────────

/** « Répare tout » (entendu « elle est partout ») et menu sans réparation possible. */
async function repairs(): Promise<void> {
  section("séance 31/12 — « répare tout » compris, et rien à réparer");
  for (const [lang, table] of Object.entries(REPAIR_PHRASES)) {
    const list = buildGrammar(lang);
    for (const [intent, phrases] of Object.entries(table) as [RepairIntent, string[]][]) {
      for (const p of phrases) {
        ok(list.includes(p), `${lang} « ${p} » : dans la liste de la reconnaissance`);
        eq(repairFromList("xx", p, lang, true), intent, `${lang} « ${p} » lu par la liste seule`);
        const want = intent === "pitRepairAll" ? "all" : intent === "pitRepairBody" ? "body" : "none";
        eq(parsePitOrder(normalize(p, lang), lang)?.repair, want, `${lang} « ${p} » en dictée libre : même ordre`);
      }
    }
  }
  eq(repairFromList("", "répartition", "fr", false), null, "« répartition » : pas une réparation");
  eq(commandFromPhrases("", "répartition", "fr", false), matchIntent("répartition", "fr"), "… mais toujours la répartition de freinage");
  eq(repairFromList("", "tout", "fr", false), null, "un mot de la phrase seul : pas un ordre");
  eq(repairFromList("tu penses quoi de la voiture devant moi", "répare tout", "fr", true), null, "longue question pour l'IA : pas un ordre");
  eq(repairFromList("carburant", "répare tout", "fr", false), null, "la dictée libre a compris une commande : elle passe d'abord");

  const f = structuredClone(sampleLiveData(0)) as LiveData;
  f.player!.pit_state = 0;
  for (const s of f.standings) if (s.is_player) s.control = 0;
  const menu = [{ name: "DAMAGE:", current: 0, options: ["Do Not Repair", "Repair All"] }] as unknown as PitMenuItem[];
  if (!i18next.isInitialized) await i18next.init({ lng: "fr", resources: {} });
  const app = fakeApp(menu, f);
  const st = useAppStore.getState();
  const before = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites, voiceAnnouncements: st.voiceAnnouncements };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true, voiceAnnouncements: true });
  try {
    const t = await benchT("fr");
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    await askEngineer("elle est partout", { lang: "fr", t, strict: "répare tout" });
    ok(engineer.pitOrders.waiting, "« elle est partout » + liste « répare tout » : ordre relu");
    eq(app.writes, [], "… rien d'écrit avant le oui");
    await askEngineer("oui", { lang: "fr", t });
    eq(app.writes, ["DAMAGE:1"], "« oui » : réparation complète au menu");
    engineer.pitOrders.reset();
    menu[0].options = ["N/A"];
    menu[0].current = 0;
    for (const q of ["il faut tout réparer", "répare tout et mets 10 litres"]) {
      const r = await askEngineer(q, { lang: "fr", t });
      ok(/rien à réparer|aucun dégât/i.test(r.text), `« ${q} », menu « N/A » : dit pourquoi (${r.text})`);
      ok(!/Aucune option/i.test(r.text), "… et plus « aucune option du menu »");
      engineer.pitOrders.reset();
    }
  } finally {
    useAppStore.setState(before);
    app.restore();
  }
}

/** Accueil : combo changé à la trame où l'épreuve recommence, une seule préparation parle. */
function arrival(): void {
  section("séance 31/12 — accueil au circuit dit une seule fois");
  const p = new ArrivalPrep();
  const a = p.start("Algarve|GT3|fr");
  ok(a != null && p.start("Algarve|GT3|fr") === null, "déjà en préparation : pas relancée");
  p.rearm();
  const b = p.start("Algarve|GT3|fr");
  ok(b != null && !p.isLast(a!) && p.isLast(b!), "nouvelle épreuve : seule la dernière préparation parle");
  const c = p.start("Sebring|GT3|fr");
  ok(!p.isLast(b!) && p.isLast(c!), "autre circuit : l'ancien accueil est abandonné");
  p.rearm();
  ok(!p.isLast(c!), "réarmé : l'accueil en cours de préparation ne parle plus");
}

/** Voiture qui arrive : sa vitesse, à 20 trames par seconde. */
function rejoinSpeed(): void {
  section("séance 31/12 — plus de voiture à 399 km/h au retour en piste");
  const L = 4600;
  const run = (posAt: (t: number) => number, dtS = 0.05) => {
    const w = new RejoinWatch();
    let top = 0;
    let warned = false;
    for (let s = 0; s <= 6; s += dtS) {
      const other = posAt(s);
      if (w.update(s, [
        { id: 1, driver: "Moi", is_player: true, in_pits: false, finish_status: 0, lap_dist: 700 },
        { id: 2, driver: "Lui", is_player: false, in_pits: false, finish_status: 0, lap_dist: other },
      ], 0, L)) warned = true;
      top = Math.max(top, w.last?.closingMs ?? 0);
    }
    return { warned, top };
  };
  eq(run((s) => 600 + (s > 3 ? 5.5 : 0)), { warned: false, top: 0 }, "voiture arrêtée, position recalée de 5,5 m : rien");
  eq(run((s) => 600 + 5.5 * Math.floor(s)), { warned: false, top: 0 }, "recalée chaque seconde : rien");
  const fast = run((s) => 350 + 60 * s);
  ok(fast.warned, "voiture lancée à 216 km/h : annoncée");
  approx(fast.top, 60, 1, "… à sa vraie vitesse");
  // Classement rafraîchi cinq fois par seconde, trames vingt fois par seconde.
  const steps = run((s) => 350 + 60 * (Math.floor(s * 5 + 1e-6) / 5));
  ok(steps.warned, "positions par paliers : annoncée aussi");
  approx(steps.top, 60, 3, "… sans être faussée par les paliers");
}

/** Pluie ou slicks avant le départ : règles, puis la vraie boucle de l'ingénieur. */
async function startTyres(): Promise<void> {
  section("pneus au départ — pluie ou slicks proposés avant le vert");
  eq([wetsFitted(null), wetsFitted({ front_compound: "", rear_compound: "" })], [null, null], "gomme pas encore nommée par le jeu : rien");
  eq([wetsFitted({ front_compound: "Wet", rear_compound: "Wet" }), wetsFitted({ front_compound: "Medium", rear_compound: "Medium" })], [true, false], "pluie, slicks");
  eq([startPlace(true, 0, 0, true), startPlace(true, 2, 0, false), startPlace(true, 3, 0, false)], ["garage", "grid", "grid"], "garage, grille, formation");
  eq([startPlace(true, 5, 0, false), startPlace(true, 3, 1, false), startPlace(false, 0, 0, true)], [null, null, null], "course lancée ou essais : non");
  const w = new StartTyreWatch();
  const at = (s: number, o: Partial<Parameters<StartTyreWatch["update"]>[1]> = {}) => w.update(s, { place: "garage", call: "toWets", rainInS: null, busy: false, ...o });
  eq([at(0), at(3)], [null, null], "écart pas encore tenu");
  eq(at(5), { call: "toWets", place: "garage" }, "tenu cinq secondes : dit au garage");
  eq(at(30), null, "une seule fois au garage");
  eq([at(40, { place: "grid", busy: true }), at(50, { place: "grid", busy: true })], [null, null], "un ordre du pilote attend son oui : après");
  eq(at(51, { place: "grid" }), { call: "toWets", place: "grid" }, "pas suivi : proposé sur la grille");
  w.reset();
  eq([at(60, { call: "toSlicks", rainInS: 300 }), at(70, { call: "toSlicks", rainInS: 300 })], [null, null], "piste sèche mais pluie dans cinq minutes : garde les pneus pluie");
  eq([at(80, { call: "toSlicks", rainInS: 1800 }), at(86, { call: "toSlicks", rainInS: 1800 })?.call], [null, "toSlicks"], "pluie lointaine : slicks");
  const rainy = new WetnessTrend();
  rainy.push(0, 0.02);
  eq([rainy.call(true, 0.4), rainy.call(true, 0)], [null, "toSlicks"], "il pleut sur une piste encore sèche : pas « repasse en slicks »");

  const grid = async (o: { wet: number; tyre: string; garage?: boolean; session?: number; menu?: string[] | null; phase?: (s: number) => number }) => {
    const frames = Array.from({ length: 141 }, (_, i) => {
      const s = i / 2;
      const d = structuredClone(sampleLiveData(0)) as LiveData;
      Object.assign(d, { connected: true, paused: false, player_in_garage_stall: !!o.garage });
      Object.assign(d.session!, { session: o.session ?? 10, game_phase: o.phase ? o.phase(s) : 3, session_time: 1 + s });
      if (d.flags) d.flags.game_phase = d.session!.game_phase;
      Object.assign(d.weather!, { rain: o.wet > 0.2 ? 0.4 : 0, path_wetness_avg: o.wet, path_wetness_max: o.wet });
      Object.assign(d.telemetry!, { front_compound: o.tyre, rear_compound: o.tyre, speed_kmh: 0 });
      d.player!.total_laps = 0;
      for (const c of d.standings) if (c.is_player) Object.assign(c, { total_laps: 0, in_pits: !!o.garage, control: 0 });
      return { t: s * 1000, d };
    });
    const real = live.pitMenu;
    const saved = useAppStore.getState().gameWrites;
    useAppStore.setState({ gameWrites: o.menu !== undefined });
    if (o.menu) live.pitMenu = async () => [{ name: "TIRES:", current: 0, options: o.menu }] as unknown as PitMenuItem[];
    engineer.pitOrders.reset();
    try {
      const r = await replaySession(frames, [], "fr");
      return { said: r.announcements.filter((a) => /^tyres:(start|crossover)/.test(a.key)).map((a) => `${a.key} ${a.text}`), waiting: engineer.pitOrders.waiting };
    } finally {
      live.pitMenu = real;
      useAppStore.setState({ gameWrites: saved });
      engineer.pitOrders.reset();
    }
  };
  const TYRES = ["No Change", "New Medium", "New Wet"];
  const one = (r: { said: string[] }, re: RegExp, what: string) => ok(r.said.length === 1 && re.test(r.said[0]), `${what} (${r.said.join(" / ") || "rien"})`);
  const asked = await grid({ wet: 0.6, tyre: "Medium", menu: TYRES });
  one(asked, /^tyres:startAsk .*pluie.*Dis oui/, "formation, piste mouillée en slicks : pneus pluie proposés, une fois");
  ok(asked.waiting, "… et l'ordre attend le « oui »");
  const dry = await grid({ wet: 0, tyre: "Wet", menu: TYRES });
  one(dry, /^tyres:startAsk .*slicks au menu.*Dis oui/, "formation, piste sèche en pneus pluie : slicks proposés, une fois");
  one(await grid({ wet: 0.6, tyre: "Medium" }), /^tyres:start .*(rentre tôt|prévois vite)/, "écritures dans le jeu interdites : simple conseil");
  one(await grid({ wet: 0.6, tyre: "Medium", menu: null }), /^tyres:start .*(rentre tôt|prévois vite)/, "menu illisible : simple conseil");
  one(await grid({ wet: 0.6, tyre: "Medium", garage: true, phase: () => 0 }), /^tyres:start .*garage/, "au garage : à changer avant de sortir");
  eq((await grid({ wet: 0.6, tyre: "Medium", menu: ["No Change", "New Medium", "N/A"] })).said, [], "pas de pneus pluie au menu : rien");
  eq((await grid({ wet: 0, tyre: "Medium", menu: TYRES })).said, [], "bonne gomme : rien");
}

// ── Affichage et textes ───────────────────────────────────────────────────

/** Vrais pluriels : deux pilotes, ou tous ceux qui aident. Et la page Classements, verrouillée. */
const PLURAL_YOU = new Set(["live.spSectorsNone", "config.creditsCommunityThanks", "debrief.placeSplitHint", "insights.rivalDesc"]);

function texts(node: unknown, path = ""): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (!node || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

function display(): void {
  section("audit 31/12 — affichage et textes (U-1, U-5, U-9, U-12)");
  const formal = texts(frTexts)
    .filter(([k, v]) => /(?<!\p{L})(?:vous|votre|vos)(?!\p{L})/iu.test(v) && !k.startsWith("leaderboard.") && !PLURAL_YOU.has(k))
    .map(([k]) => k);
  eq(formal, [], "français : l'app tutoie partout");
  eq([quoted("box", "fr"), quoted("box", "de"), quoted("box", "pt-PT"), quoted("box", "xx")], ["« box »", "„box“", "«box»", "“box”"], "guillemets de la langue");
  eq(["nl", "pl", "ru", "fr", "pt-PT", "en"].map(readsEnglishLog), [true, true, true, false, false, false], "« Traduire » pour les langues sans notes");
  // La phrase citée dans les nouveautés pour rallumer la voix doit être comprise.
  for (const [lang, said] of [
    ["en", "You can talk again"], ["fr", "Tu peux reparler"], ["es", "Ya puedes hablar"], ["de", "Du kannst wieder reden"], ["it", "Puoi riparlare"], ["pt", "Pode voltar a falar"],
  ] as const) {
    ok(readFileSync("src/lib/changelog.ts", "utf8").includes(said), `${lang} « ${said} » : cité dans les nouveautés`);
    eq(route(normalize(said, lang), lang).intent, "radioNormal", `${lang} « ${said} » : compris`);
  }
  const sizes = [...readFileSync("src/components/overlay/look.css", "utf8").matchAll(/font-size:\s*(\d+)px/g)].map((m) => +m[1]);
  ok(sizes.length > 5 && Math.min(...sizes) >= 12, "overlays : aucun texte sous 12 px (D-130)");
}

export async function run(): Promise<void> {
  display();
  arrival();
  rejoinSpeed();
  await repairs();
  await startTyres();
  voices();
  await writtenChecks();
  await providers();
  await orders();
  understood();
  overlayEnergy();
  firstStop();
  lastLap();
  vanished();
  indexing();
}

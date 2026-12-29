/**
 * Corrections du 29 décembre 2026 : sujets coupés à la voix (sécurité, essais ou course),
 * vitesse de parole, place finale avec les arrêts, mise à jour pendant le jeu, essai de
 * réglage plus petit que la dispersion des tours.
 */
import { section, ok, eq } from "../assert";
import { st } from "./strategy.suite";
import type { LiveData } from "@/lib/api";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { trialNoise, trialVerdict, type LapRecord } from "@/lib/chassis/trial";
import { answerIntent } from "@/lib/engineer/answers";
import type { Candidate } from "@/lib/engineer/arbiter";
import { expectedFinish } from "@/lib/engineer/endgame";
import { RadioPolicy, type PolicyCtx } from "@/lib/engineer/policy";
import { nextVoiceRate } from "@/lib/engineer/radioHabitReplies";
import { muteScope, resumedTopics } from "@/lib/engineer/radioMutes";
import { normalize, quietTopics, route } from "@/lib/engineer/router";
import { TrialAnnouncer, trialLine } from "@/lib/engineer/setupTrial";
import { engineer } from "@/lib/engineer/state";
import { AUTO_CHECK_MS, autoCheckDue } from "@/lib/updater";

const t = ((k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k)) as never;

function topics(): void {
  section("29/12 — couper un seul sujet : drapeaux, voitures arrêtées, spotter");
  const cut: [string, string, string, string | null][] = [
    ["fr", "ne me parle plus des voitures arrêtées", "hazards", null],
    ["fr", "ne m'annonce plus les accidents", "hazards", null],
    ["fr", "arrête de me parler des drapeaux", "flags", null],
    ["fr", "ne me préviens plus des accidents", "hazards", null],
    ["fr", "arrête avec les drapeaux", "flags", null],
    ["fr", "en essais ne m'annonce plus les drapeaux", "flags", "offRace"],
    ["fr", "ne me parle plus des drapeaux ni des accidents", "hazards,flags", null],
    ["fr", "ne m'annonce plus la météo", "weather", null],
    ["fr", "coupe le trafic en essais seulement", "traffic", "offRace"],
    ["fr", "en course ne me parle plus des écarts", "gaps", "race"],
    ["fr", "coupe le trafic sauf en course", "traffic", "offRace"],
    ["fr", "garde les drapeaux mais coupe les limites de piste", "penalties", null],
    ["en", "stop telling me about stopped cars", "hazards", null],
    ["en", "don't talk about flags in practice", "flags", "offRace"],
    ["es", "no me avises de los coches parados", "hazards", null],
    ["es", "no me hables de las banderas", "flags", null],
    ["de", "keine Ansagen über stehende Autos", "hazards", null],
    ["de", "hör auf mit den Flaggen im Training", "flags", "offRace"],
    ["it", "non parlarmi delle auto ferme", "hazards", null],
    ["it", "basta con le bandiere", "flags", null],
    ["pt", "não fala mais dos acidentes", "hazards", null],
    ["pt", "chega de bandeiras", "flags", null],
    ["nl", "niet meer over stilstaande auto's", "hazards", null],
    ["nl", "praat niet over de vlaggen", "flags", null],
    ["pl", "nie mów o wypadkach", "hazards", null],
    ["pl", "nie mów o flagach w treningu", "flags", "offRace"],
    ["ru", "не говори про аварии", "hazards", null],
    ["ru", "не говори о флагах в гонке", "flags", "race"],
  ];
  for (const [l, q, want, scope] of cut) {
    const r = route(q, l);
    eq(r.intent, "radioQuiet", `${l} « ${q} » : une coupure`);
    eq(quietTopics(r.norm, l).join(), want, `${l} « ${q} » : ${want}`);
    eq(muteScope(r.norm, l), scope, `${l} « ${q} » : séance`);
  }
  for (const [l, q] of [["fr", "silence radio jusqu'au drapeau"], ["en", "stop talking until the flag"], ["pl", "cisza do flagi"]] as const) {
    const r = route(q, l);
    eq(quietTopics(r.norm, l), [], `${l} « ${q} » : toute la radio`);
    eq(r.intent, "radioQuiet", `${l} « ${q} » : silence`);
  }
  eq(quietTopics(normalize("tais-toi, j'ai eu un accident", "fr"), "fr"), [], "« tais-toi, j'ai eu un accident » : pas un sujet");
  for (const [l, q] of [["fr", "ne me parle plus du spotter"], ["en", "stop talking about the spotter"], ["ru", "не говори про споттера"]] as const)
    eq(route(q, l).intent, "spotterOff", `${l} « ${q} » : le spotter seul`);
  for (const [l, q] of [["fr", "remets les drapeaux"], ["fr", "reparle-moi des voitures arrêtées"], ["en", "bring back the flags"], ["de", "sag mir wieder die Flaggen an"], ["it", "rimetti le bandiere"]] as const)
    eq(route(q, l).intent, "radioNormal", `${l} « ${q} » : rouvert`);
  for (const [l, q] of [["en", "what are the flags again"], ["de", "gibt es wieder Unfälle"], ["nl", "zijn er weer ongevallen"], ["fr", "il y a encore des accidents"]] as const)
    eq(resumedTopics(normalize(q, l), l), [], `${l} « ${q} » : une question`);
  eq(resumedTopics(normalize("remets des pneus", "fr"), "fr"), [], "« remets des pneus » : un ordre, pas un sujet");
}

function policy(): void {
  section("29/12 — la sécurité reste dite en course");
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const pol = new RadioPolicy(store);
  const base = { nowS: 1000, lap: 5, racing: true, finished: false, inPits: false, remainingS: null, lapsLeft: null, pitstops: 0, nearestGapS: Infinity, phases: false, budgets: false } as unknown as PolicyCtx;
  const c = (key: string, prio: string) => ({ key, text: key, prio }) as unknown as Candidate;
  const all = [c("hazard:stopped", "critical"), c("flag:yellow", "critical"), c("flag:stopped", "critical"), c("hazard:wrongWay", "critical"), c("weather:rain", "normal")];
  const said = (p: RadioPolicy, isRace: boolean) => p.filter(all, { ...base, isRace }).map((x) => x.key);
  pol.muteTopic("hazards");
  pol.muteTopic("flags");
  eq(said(pol, false), ["flag:stopped", "hazard:wrongWay", "weather:rain"], "essais : coupés, sauf drapeau rouge et contresens");
  eq(said(pol, true), all.map((x) => x.key), "course : tout est dit");
  eq(said(new RadioPolicy(store), false).length, 3, "retenu d'un lancement à l'autre");
  pol.unmuteTopic("hazards");
  pol.unmuteTopic("flags");
  eq(said(pol, false).length, 5, "remis");
  pol.muteTopic("weather", null, "race");
  ok(!said(pol, true).includes("weather:rain") && said(pol, false).includes("weather:rain"), "météo coupée en course seulement");
  eq([pol.mutedTopicList(), pol.mutedTopicList(true), pol.mutedTopicList(false)], [[], ["weather"], []], "liste selon la séance");
  pol.muteTopic("weather", null, "offRace");
  eq(pol.mutedTopicList(), ["weather"], "essais puis course : partout");

  const d = sampleLiveData(300);
  const ask = (q: string, race: boolean) => {
    const live = { ...d, session: { ...d.session!, session: race ? 10 : 1 } } as LiveData;
    const r = route(q, "fr");
    return answerIntent(r.intent!, live, t, { pitLossSec: 25, fuelReserveLaps: 1, lang: "fr", norm: r.norm, entities: r.entities } as never);
  };
  engineer.policy.clearTopics();
  engineer.policy.setRegime("normal", 0, 0);
  ok(ask("ne me parle plus des voitures arrêtées", true).startsWith("live.aRadioSafetyOff"), "en course : coupé hors course, et c'est dit");
  eq(engineer.policy.regime.kind, "normal", "la radio ne se tait plus en entier");
  ok(ask("en course ne me parle plus des drapeaux", true).startsWith("live.aRadioSafetyKept"), "demandé pour la course : gardé, et c'est dit");
  eq(engineer.policy.scopedMutes().map((m) => m.topic), ["hazards"], "rien coupé pour la course");
  ok(ask("en course ne me parle plus des écarts", false).startsWith("live.aRadioTopicOffIn"), "sujet ordinaire : en course seulement");
  ok(ask("remets les voitures arrêtées", true).startsWith("live.aRadioTopicOn"), "remis à la voix");
  engineer.policy.clearTopics();
}

function speed(): void {
  section("29/12 — « parle moins vite » n'est pas « parle moins »");
  const slow: Record<string, string> = { fr: "parle moins vite", en: "speak slower", es: "habla más despacio", de: "sprich langsamer", it: "parla più lentamente", pt: "fala mais devagar", nl: "praat langzamer", pl: "mów wolniej", ru: "говори медленнее" };
  const fast: Record<string, string> = { fr: "parle un peu plus vite", en: "can you speak faster", es: "habla más rápido", de: "rede schneller", it: "parla più veloce", pt: "fala mais rápido", nl: "praat sneller", pl: "mów szybciej", ru: "говори быстрее" };
  for (const [l, q] of Object.entries(slow)) eq(route(q, l).intent, "voiceSlower", `${l} « ${q} »`);
  for (const [l, q] of Object.entries(fast)) eq(route(q, l).intent, "voiceFaster", `${l} « ${q} »`);
  for (const [l, q] of [["fr", "tu parles trop vite"], ["fr", "parle plus lentement s'il te plaît"], ["en", "you talk too fast"]] as const) eq(route(q, l).intent, "voiceSlower", `${l} « ${q} »`);
  eq(route("parle moins", "fr").intent, "radioEssential", "« parle moins » : toujours moins d'annonces");
  eq([nextVoiceRate(1.05, -1), nextVoiceRate(0.65, -1), nextVoiceRate(0.6, -1), nextVoiceRate(1.6, 1)], [0.95, 0.6, null, null], "un cran, dans les bornes du curseur");
}

function finish(): void {
  section("29/12 — place finale avec les arrêts restants");
  const car = (driver: string, pos: number, dist: number, stops: number, me = false) =>
    st({ driver, is_player: me, class_position: pos, total_laps: 20, lap_dist: dist, num_pitstops: stops, finish_status: 0, last_lap_time: 100, best_lap_time: 100 });
  // Deux voitures devant de 10 s, encore un arrêt à faire ; nous, déjà arrêtés.
  const field = [car("A", 1, 800, 0), car("B", 2, 400, 0), car("Moi", 3, 0, 1, true)];
  const run = (left: Record<string, number | null>, lossS = 30) => expectedFinish(field, 4000, { remainingS: 1800 }, { stopsLeft: (s) => left[s.driver] ?? null, lossS });
  eq(expectedFinish(field, 4000, { remainingS: 1800 }, { stopsLeft: () => null, lossS: 30 }), { pos: 3, of: 3, stops: "unknown" }, "sans arrêts connus : dit comme tel");
  eq(run({ A: 1, B: 1, Moi: 0 }), { pos: 1, of: 3, stops: "counted" }, "ils doivent encore s'arrêter : on passe devant");
  eq(run({ A: 1, B: null, Moi: 0 }), { pos: 1, of: 3, stops: "counted" }, "inconnu : autant d'arrêts en tout que la classe");
  eq(run({ A: 0, B: 0, Moi: 0 }), { pos: 3, of: 3, stops: "none" }, "plus d'arrêt : ordre de la piste");
  eq(run({ A: 1, B: 1, Moi: 1 })?.pos, 3, "un arrêt chacun : personne n'est avantagé");
  eq(expectedFinish(field, 4000, { lapsLeft: 10 }, { stopsLeft: (s) => (s.is_player ? 0 : 1), lossS: 30 })?.pos, 1, "course aux tours : pareil");
}

function update(): void {
  section("29/12 — mise à jour : jamais pendant le jeu");
  const base = { enabled: true, gameRunning: false, busy: false, lastAt: 0, now: 10 * AUTO_CHECK_MS };
  ok(autoCheckDue(base), "au démarrage");
  ok(!autoCheckDue({ ...base, gameRunning: true }), "jeu ouvert : attend");
  ok(!autoCheckDue({ ...base, enabled: false }), "réglage coupé");
  ok(!autoCheckDue({ ...base, busy: true }), "bandeau déjà affiché");
  ok(!autoCheckDue({ ...base, lastAt: base.now - AUTO_CHECK_MS + 1 }), "moins de 6 h");
  ok(autoCheckDue({ ...base, lastAt: base.now - AUTO_CHECK_MS }), "6 h passées");
}

function trial(): void {
  section("29/12 — essai de réglage : l'écart doit dépasser la dispersion");
  const mk = (setup: string, times: number[], from: number): LapRecord[] => times.map((time, i) => ({ lap: from + i, time, setup, clean: true }));
  const noisy = trialVerdict([...mk("A", [100, 100.4, 100.8], 1), ...mk("B", [99.9, 100.3, 100.7], 4)])!;
  eq([noisy.outcome, noisy.unsure], ["same", true], "un dixième, tours étalés sur 0,8 s : pas tranché");
  eq(trialLine(t, noisy, ["frontNoTouch"]), "live.spTrialUnsure", "dit comme tel, sans effet cité");
  const clear = trialVerdict([...mk("A", [100, 100.1, 100.2], 1), ...mk("B", [99.6, 99.7, 99.8], 4)])!;
  eq([clear.outcome, clear.unsure], ["better", false], "quatre dixièmes, tours réguliers : mieux");
  const worse = trialVerdict([...mk("A", [100, 100.5, 101], 1), ...mk("B", [100.3, 100.8, 101.3], 4)])!;
  eq([worse.outcome, worse.unsure], ["same", true], "pire aussi doit dépasser la dispersion");
  ok(trialNoise([100, 100, 100], [100, 100, 100]) === 0, "tours identiques : seuils d'origine");
  const say = new TrialAnnouncer();
  eq(say.next(t, noisy, []), null, "pas tranché à 3 tours : attend");
  eq(say.next(t, { ...noisy, lapsAfter: 6 }, []), "live.spTrialUnsure", "à 6 tours : le dit");
  eq(say.next(t, { ...noisy, lapsAfter: 7 }, []), null, "une seule fois");
  ok(say.next(t, { ...clear }, []) != null, "un verdict net peut suivre");
}

export function run(): void {
  topics();
  policy();
  speed();
  finish();
  update();
  trial();
}

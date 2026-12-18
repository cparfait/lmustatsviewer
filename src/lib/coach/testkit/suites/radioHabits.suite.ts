/**
 * Suite « habitudes radio » (D-87) : silence jusqu'à la fin, parle plus / moins, mémoire des
 * demandes, alerte derrière répétée, verdict du virage travaillé, prévisions vérifiées.
 */
import { section, ok, eq } from "../assert";
import type { LiveData, LiveStanding } from "@/lib/api";
import type { Tr } from "@/i18n";
import { normalize, route } from "@/lib/engineer/router";
import { untilEnd } from "@/lib/engineer/radioTopics";
import { RadioHabits, asksEveryTime, onlyThisSession, parseHabits, radioHabitIntent } from "@/lib/engineer/radioHabits";
import { forgetRadio, radioRecap, talkLess, talkMore } from "@/lib/engineer/radioHabitReplies";
import { LAP_REPORT_TOPICS } from "@/lib/engineer/lapReports";
import { answerIntent, registerWatch } from "@/lib/engineer/answers";
import { RadioPolicy, type PolicyCtx } from "@/lib/engineer/policy";
import { WatchList } from "@/lib/engineer/watches";
import { CallCheck, SETTLE_S, callLine } from "@/lib/engineer/callCheck";
import { engineer } from "@/lib/engineer/state";
import { workVerdict } from "../../cornerWork";
import type { CornerProgress, CornerSessionStat } from "../../history";
import { sampleLiveData } from "@/components/overlay/sampleData";

const t = ((k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k)) as unknown as Tr;
const say = (k: string, v?: Record<string, unknown>) => (v ? `${k}${JSON.stringify(v)}` : k);

function quietToEnd(): void {
  section("habitudes — silence jusqu'à la fin");
  const ask: Record<string, string[]> = {
    fr: ["tais-toi jusqu'à la fin", "silence jusqu'à la fin de la course", "plus un mot jusqu'à la fin", "tais-toi jusqu'au damier", "silence jusqu'à l'arrivée", "ne me parle plus jusqu'à la fin"],
    en: ["silence until the end of the race", "quiet until the finish", "be quiet until the end", "not a word until the flag", "stop talking until the chequered flag"],
    es: ["silencio hasta el final", "cállate hasta la meta", "no me hables hasta el final de la carrera"],
    de: ["Ruhe bis zum Ende", "Funkstille bis ins Ziel", "sei still bis zum Schluss"],
    it: ["silenzio fino alla fine", "silenzio fino al traguardo", "non parlarmi fino alla bandiera"],
    pt: ["silêncio até o fim", "cala a boca até o fim da corrida", "silêncio até a bandeirada"],
    ru: ["молчи до конца гонки", "тишина до финиша"],
    pl: ["cisza do końca", "milcz do mety"],
    nl: ["stil tot het einde", "zwijg tot de finish"],
  };
  for (const [l, list] of Object.entries(ask))
    for (const p of list) {
      const r = route(p, l);
      eq(r.intent, "radioQuiet", `${l} « ${p} » : silence`);
      ok(untilEnd(r.norm, l), `${l} « ${p} » : jusqu'à la fin`);
    }
  for (const [p, l] of [["mets l'essence jusqu'à la fin", "fr"], ["le plein jusqu'à la fin", "fr"], ["fuel to the end", "en"]] as const) {
    const i = route(p, l).intent;
    ok(i != null && i !== "radioQuiet" && i !== "radioEssential", `« ${p} » reste un ordre du stand (${i})`);
  }
  ok(!untilEnd(normalize("silence jusqu'à la fin du tour", "fr"), "fr"), "fin du tour : pas la fin de la course");
  ok(!untilEnd(normalize("quiet until the end of the lap", "en"), "en"), "end of the lap : idem");

  const d = sampleLiveData(300);
  const opts = { pitLossSec: 30, fuelReserveLaps: 1, lang: "fr" };
  engineer.policy.reset();
  const quiet = answerIntent("radioQuiet", d, t, { ...opts, norm: normalize("tais-toi jusqu'à la fin", "fr") });
  ok(quiet.startsWith("live.aRadioQuietEnd"), "réponse « jusqu'au damier »");
  const p = new RadioPolicy(null);
  p.setRegime("quiet", 3, 0, Infinity);
  const ctx = { nowS: 1000, lap: 40, isRace: true, racing: true, inPits: false, finished: false, remainingS: null, lapsLeft: null, pitstops: 0, nearestGapS: Infinity, phases: true, budgets: true } as PolicyCtx;
  const debrief = { key: "race:debrief", text: "bilan", prio: "normal" as const };
  eq(p.filter([{ key: "weather:x", text: "pluie", prio: "normal" }], ctx).length, 0, "pendant la course : silence");
  eq(p.filter([debrief], { ...ctx, finished: true }).length, 1, "au damier : le bilan se dit");
  const lap = answerIntent("radioQuiet", d, t, { ...opts, norm: normalize("silence jusqu'à la fin du tour", "fr") });
  ok(lap.includes(`"n":${d.player!.total_laps + 1}`), "fin du tour : jusqu'au tour suivant");
  const topic = answerIntent("radioQuiet", d, t, { ...opts, norm: normalize("ne me parle plus de la météo jusqu'à la fin", "fr") });
  ok(topic.startsWith("live.aRadioTopicOffEnd") && engineer.policy.regime.kind === "quiet", "sujet nommé : seul ce sujet");
  engineer.policy.reset();
  ok(!engineer.policy.mutedTopicList().includes("weather"), "sujet coupé jusqu'à la fin : rouvert à la séance suivante");
}

function phrases(): void {
  section("habitudes — phrases reconnues");
  const want: Record<string, [string, string][]> = {
    fr: [["parle plus", "radioMore"], ["donne-moi plus d'infos", "radioMore"], ["parle-moi un peu plus", "radioMore"], ["comment on travaille ensemble ?", "radioRecap"], ["rappelle-moi nos réglages radio", "radioRecap"], ["qu'est-ce que tu retiens de moi", "radioRecap"], ["quelles alertes sont actives", "radioRecap"], ["oublie mes réglages radio", "radioForget"], ["parle moins", "radioEssential"], ["parle-moi moins des pneus", "radioEssential"], ["plus d'annonces", "radioQuiet"], ["arrête l'alerte derrière", "watchCancel"], ["mon chrono à chaque tour", "lapPrefEvery"]],
    en: [["talk more", "radioMore"], ["give me more info", "radioMore"], ["how do we work together", "radioRecap"], ["what do you remember about me", "radioRecap"], ["reset my radio settings", "radioForget"]],
    es: [["habla más", "radioMore"], ["dame más información", "radioMore"], ["qué recuerdas de mí", "radioRecap"], ["olvida mis ajustes de radio", "radioForget"]],
    de: [["rede mehr", "radioMore"], ["gib mir mehr Infos", "radioMore"], ["wie arbeiten wir zusammen", "radioRecap"], ["vergiss meine Funkeinstellungen", "radioForget"]],
    it: [["parla di più", "radioMore"], ["dammi più informazioni", "radioMore"], ["come lavoriamo insieme", "radioRecap"], ["dimentica le mie impostazioni radio", "radioForget"]],
    pt: [["fala mais", "radioMore"], ["me dá mais informações", "radioMore"], ["o que você lembra de mim", "radioRecap"], ["esquece os meus ajustes de rádio", "radioForget"]],
    ru: [["говори больше", "radioMore"], ["дай мне больше информации", "radioMore"], ["как мы работаем вместе", "radioRecap"], ["сбрось настройки радио", "radioForget"]],
    pl: [["mów więcej", "radioMore"], ["daj mi więcej informacji", "radioMore"], ["jak razem pracujemy", "radioRecap"], ["zresetuj ustawienia radia", "radioForget"]],
    nl: [["praat meer", "radioMore"], ["geef me meer info", "radioMore"], ["hoe werken we samen", "radioRecap"], ["vergeet mijn radio-instellingen", "radioForget"]],
  };
  for (const [l, list] of Object.entries(want)) for (const [p, id] of list) eq(route(p, l).intent, id, `${l} « ${p} »`);
  for (const p of ["donne-moi plus d'infos sur la voiture devant et ses pneus", "il reste combien de tours", "plus de carburant"])
    eq(radioHabitIntent(normalize(p, "fr"), "fr"), null, `« ${p} » : pas un réglage`);
  ok(onlyThisSession(normalize("mon écart à chaque tour, juste pour cette course", "fr"), "fr"), "« juste pour cette course »");
  ok(!onlyThisSession(normalize("mon écart à chaque tour pendant la course", "fr"), "fr"), "« pendant la course » : retenu");
}

function moreLess(): void {
  section("habitudes — parle plus, parle moins, mémoire");
  const d = sampleLiveData(300);
  engineer.resetSession();
  engineer.habits.forget();
  engineer.lapPrefs = { prefs: {}, asked: [] };
  engineer.policy.setRegime("essential", 1, 0);
  eq(talkMore(d, say, true), "live.spMoreBack", "depuis « juste l'essentiel » : retour à la normale");
  eq([1, 2, 3, 4].map(() => talkMore(d, say, true)), ["live.spMoreLap", "live.spMoreGap", "live.spMorePos", "live.spMoreFull"], "un palier par demande");
  const recap = radioRecap(d, t, say, (x) => x, "normal");
  ok(recap.includes("lapPrefEvery") && recap.includes("gap, position"), "relecture : chrono, écarts et position");
  engineer.resetSession();
  eq(engineer.lapReports.size, 0, "nouvelle séance : vide…");
  engineer.restoreHabits("race", 0);
  eq(engineer.lapReports.all().map((x) => x.topic), ["gap", "position"], "… puis les demandes reviennent");
  eq(talkLess(d, say), "live.spLessExtras", "parle moins : les ajouts partent");
  eq([engineer.lapReports.size, engineer.lapPrefs.prefs.race, engineer.habits.reports("race").length], [0, "auto", 0], "tout ce qui avait été ajouté est retiré");
  eq(talkLess(d, say), null, "redit : plus rien à retirer, l'essentiel prend le relais");
  eq(radioRecap(d, t, say, (x) => x, "normal"), "live.spRecapNone", "relecture : rien de particulier");
  talkMore(d, say, false);
  eq(talkMore(d, say, false), "live.spMoreFull", "points réguliers coupés en Config : pas de fausse promesse");
  forgetRadio(d, say);
  eq(engineer.lapPrefs.prefs.race, "auto", "oublie tout : chronos comme d'habitude");

  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const a = new RadioHabits(store, LAP_REPORT_TOPICS);
  a.keepReport("race", "fuel", 3, 3);
  a.keepGapBehind(20);
  const b = new RadioHabits(store, LAP_REPORT_TOPICS);
  eq([b.reports("race"), b.reports("quali").length, b.gapBehind], [[{ topic: "fuel", every: 3 }], 0, 8], "relu après redémarrage, seuil borné");
  eq(parseHabits("{abîmé", LAP_REPORT_TOPICS).gapBehind, null, "mémoire abîmée : ignorée");
  eq(parseHabits('{"reports":{"race":[{"topic":"nope","every":1},null]}}', LAP_REPORT_TOPICS).reports, {}, "sujet inconnu : ignoré");
}

const car = (o: Partial<LiveStanding>): LiveStanding => ({ ...sampleLiveData(300).standings[0], is_player: false, in_pits: false, laps_behind_leader: 0, num_pitstops: 0, ...o });

function gapWatch(): void {
  section("habitudes — alerte derrière");
  const asks: [string, string, boolean][] = [
    ["préviens-moi à chaque fois que derrière est à moins de 2 secondes", "fr", true],
    ["surveille derrière à 2 secondes", "fr", false],
    ["warn me every time the car behind is within 2 seconds", "en", true],
    ["avísame cada vez que el de detrás esté a 2 segundos", "es", true],
    ["sag mir jedes Mal wenn der Hintermann hinter mir auf 2 Sekunden ist", "de", true],
    ["avvisami ogni volta che quello dietro è a 2 secondi", "it", true],
    ["me avisa toda vez que o carro de trás estiver a 2 segundos", "pt", true],
    ["предупреждай каждый раз, когда сзади меньше 2 секунд", "ru", true],
    ["ostrzegaj mnie za każdym razem, gdy z tyłu jest mniej niż 2 sekundy", "pl", true],
    ["zeg het me elke keer als de auto achter me binnen 2 seconden zit", "nl", true],
  ];
  for (const [p, l, every] of asks) {
    const r = route(p, l);
    eq(r.watch, { kind: "gapBehind", seconds: 2 }, `${l} « ${p} »`);
    eq(asksEveryTime(r.norm, l), every, `${l} : ${every ? "à chaque fois" : "une fois"}`);
  }
  const base = sampleLiveData(300);
  // Une GT3 à 10 s derrière moi dans ma classe, un prototype collé au général.
  const at = (gap: number): LiveData => ({
    ...base,
    player: { ...base.player!, position: 5 },
    standings: [
      car({ driver: "moi", is_player: true, position: 5, class_position: 1, vehicle_class: "LMGT3", time_behind_leader: 60 }),
      car({ driver: "proto", position: 6, class_position: 4, vehicle_class: "LMP2", time_behind_leader: 60.5, time_behind_next: 0.5 }),
      car({ driver: "rival", position: 7, class_position: 2, vehicle_class: "LMGT3", time_behind_leader: 60 + gap, time_behind_next: gap - 0.5 }),
    ],
  });
  const w = new WatchList();
  w.add({ kind: "gapBehind", seconds: 2, repeat: true });
  eq([10, 1.9, 1.5, 2.5, 1.8, 3.5, 1.9].map((g) => w.evaluate(at(g), null).length), [0, 1, 0, 0, 0, 0, 1], "dans la classe ; redite seulement après réouverture");
  eq(w.evaluate(at(10), null, false).length, 0, "au général, déjà dite : attend aussi");
  const once = new WatchList();
  once.add({ kind: "gapBehind", seconds: 2 });
  eq([1.9, 10, 1.9].map((g) => once.evaluate(at(g), null).length), [1, 0, 0], "sans « à chaque fois » : une seule fois");

  engineer.watches.clear();
  engineer.habits.forget();
  const n = normalize("préviens-moi à chaque fois que derrière est à moins de 2 secondes", "fr");
  ok(registerWatch({ kind: "gapBehind", seconds: 2 }, {}, n, base, t).includes("spKept"), "retenue, et dit");
  eq(engineer.habits.gapBehind, 2, "seuil retenu");
  engineer.resetSession();
  engineer.restoreHabits("quali", 0);
  eq(engineer.watches.size, 0, "pas en qualif");
  engineer.restoreHabits("race", 0);
  eq(engineer.watches.size, 1, "reposée à la course suivante");
  answerIntent("watchCancel", base, t, { pitLossSec: 30, fuelReserveLaps: 1 });
  eq([engineer.watches.size, engineer.habits.gapBehind], [0, null], "annulée pour de bon");
}

function corner(): void {
  section("habitudes — verdict du virage travaillé");
  const st = (n: number, dt: number) => ({ corner_uid: `c${n}`, n, medianDt: dt }) as CornerSessionStat;
  const pr = (n: number, dt: number) => ({ corner_uid: `c${n}`, n, latestMedianDt: dt }) as CornerProgress;
  const prog = [pr(1, 0.4), pr(2, 0.1), pr(3, 0.1), pr(4, 0.1)];
  const v = (c1: number, rest: number) => workVerdict([st(1, c1), st(2, rest), st(3, rest), st(4, rest)], prog, "c1");
  eq(v(0.2, 0.1), { kind: "better", n: 1, d: 2 }, "deux dixièmes gagnés");
  eq(v(0.42, 0.1), { kind: "same", n: 1, d: 0 }, "pareil");
  eq(v(0.7, 0.1), { kind: "worse", n: 1, d: 3 }, "trois dixièmes perdus");
  eq(v(0.2, -0.1), { kind: "same", n: 1, d: 0 }, "tout le circuit va plus vite : pas un progrès du virage");
  eq(workVerdict([st(1, 0.2), st(2, 0.1)], prog, "c1"), null, "trop peu de virages : pas de verdict");
  eq(workVerdict([st(2, 0.1)], prog, "c1"), null, "virage pas encore mesuré : pas de verdict");
}

function calls(): void {
  section("habitudes — prévisions d'arrêt vérifiées");
  const grid = (rivalPos: number, pits: boolean, mine: Partial<LiveStanding> = {}) => [
    car({ driver: "moi", is_player: true, class_position: 3, ...mine }),
    car({ driver: "A", class_position: rivalPos, in_pits: pits }),
  ];
  const play = (said: boolean, outcome: "behind" | "front", pos: number, mine: Partial<LiveStanding> = {}) => {
    const c = new CallCheck();
    c.predict("rivalpit:A:0", "A", outcome, 0);
    if (said) c.markSaid("rivalpit:A:0");
    c.update(grid(2, true), 0);
    c.update(grid(pos, false, mine), 30);
    c.update(grid(pos, false, mine), 30 + SETTLE_S);
    return c.summary();
  };
  eq(play(true, "behind", 4), { right: 1, wrong: 0, miss: null }, "ressorti derrière comme annoncé");
  eq(play(true, "behind", 2).miss, { driver: "A", said: "behind" }, "ressorti devant : erreur");
  eq(play(true, "front", 4).miss, { driver: "A", said: "front" }, "ressorti derrière : erreur");
  eq(play(false, "behind", 2), { right: 0, wrong: 0, miss: null }, "jamais dite : ne compte pas");
  eq(play(true, "behind", 2, { num_pitstops: 1 }), { right: 0, wrong: 0, miss: null }, "je me suis arrêté aussi : pas de verdict");
  const line = (right: number, miss: "behind" | "front" | null) => callLine({ right, wrong: miss ? 1 : 0, miss: miss && { driver: "A", said: miss } }, (x) => x, say);
  ok(line(3, "behind").startsWith("live.vCallMissBehind") && line(0, "front").startsWith("live.vCallMissFront"), "l'erreur se dit, même avec des prévisions justes");
  ok(line(2, null).startsWith("live.vCallsRight") && line(1, null) === "", "deux justes : dites ; une seule : rien");
}

export function run(): void {
  quietToEnd();
  phrases();
  moreLess();
  gapWatch();
  corner();
  calls();
}

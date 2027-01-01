/**
 * Échanges à la radio : ordre corrigé à moitié (D-141), consigne « s'il pleut… » (D-144),
 * ressenti de la voiture (D-143). Faux jeu, aucun appel réseau.
 */
import { readFileSync } from "node:fs";
import type { TFunction } from "i18next";
import { section, ok, eq } from "../assert";
import { fakeApp } from "./audit2812.suite";
import { talks } from "./audit3112.suite";
import { sampleLiveData } from "@/components/overlay/sampleData";
import type { LiveData, PitMenuItem } from "@/lib/api";
import { cancelHeldAnswer } from "@/lib/engineer/answerHold";
import { feelAdvice } from "@/lib/engineer/answers";
import { askEngineer } from "@/lib/engineer/ask";
import { feelPending, parseFeel, parseFeelPhase } from "@/lib/engineer/carFeel";
import { dropsPlan, parseConditional, PLAN_RETRY_S, PLAN_TRIES, PlanList, type PlanCond } from "@/lib/engineer/conditionalOrder";
import { isPlanKey, preparePlanOffer } from "@/lib/engineer/planOffer";
import { normalize, route } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import type { SvmFile } from "@/lib/api";
import { benchT } from "@/lib/replay/askBench";
import { useAppStore } from "@/stores/app";

const LANGS = ["fr", "en", "es", "de", "it", "pt", "pt-PT", "ru", "pl", "nl"];

async function halfFix(): Promise<void> {
  section("« garde les pneus et mets-en seulement 25 » : les deux moitiés comptent (D-141)");
  const said: [string, string, string, string][] = [
    ["fr", "prépare 40 litres et 4 pneus neufs", "finalement garde les pneus et mets-en seulement 25", "oui"],
    ["fr", "prépare 40 litres et 4 pneus neufs", "mets-en 25 et garde les pneus", "oui"],
    ["en", "put 40 litres and change the tyres", "actually keep the tyres and put only 25", "yes"],
    ["es", "pon 40 litros y cambia los neumáticos", "al final mantén los neumáticos y pon solo 25", "sí"],
    ["de", "40 Liter und 4 neue Reifen", "doch die Reifen behalten und nur 25 tanken", "ja"],
    ["it", "prepara 40 litri e 4 gomme nuove", "alla fine tieni le gomme e mettine solo 25", "sì"],
    ["pt", "prepara 40 litros e 4 pneus novos", "afinal mantém os pneus e coloca só 25", "sim"],
    ["pt-PT", "prepara 40 litros e 4 pneus novos", "afinal mantém os pneus e mete só 25", "sim"],
    ["ru", "залей 40 литров и поменяй шины", "лучше оставь шины и залей только 25", "да"],
    ["pl", "wlej 40 litrów i zmień opony", "jednak zostaw opony i wlej tylko 25", "tak"],
    ["nl", "doe 40 liter en nieuwe banden", "toch de banden houden en doe maar 25", "ja"],
  ];
  await talks(said.map(([l, order, fix, yes]) => [l, [order, fix, yes], ["FUEL:25", "TIRES:0"], "25 litres, pneus gardés"]));
  await talks([
    ["fr", ["mets 40 litres", "mets-en 30 et répare tout", "oui"], ["FUEL:30", "DAMAGE:1"], "l'autre moitié s'ajoute"],
    ["fr", ["mets 40 litres", "combien d'essence il me reste ?", "oui"], ["FUEL:40"], "question au milieu : l'ordre relu, inchangé"],
  ]);
}

/** Une consigne par condition et par langue. */
const PLANS: [string, string, PlanCond][] = [
  ["fr", "S'il commence à pleuvoir, on passe en pneus pluie", "rain"], ["fr", "mets les pneus pluie s'il pleut", "rain"], ["fr", "en cas de pluie, pneus pluie et 30 litres", "rain"],
  ["fr", "s'il arrête de pleuvoir on remet les slicks", "dry"], ["fr", "si la piste sèche, passe en slicks", "dry"], ["fr", "s'il y a une safety car on rentre", "neutral"],
  ["en", "if it starts to rain we go to wet tyres", "rain"], ["en", "if it stops raining fit slicks", "dry"], ["en", "if there's a safety car we box", "neutral"],
  ["es", "si empieza a llover ponemos neumáticos de lluvia", "rain"], ["es", "si para de llover pon slicks", "dry"], ["es", "si sale el safety car pon 30 litros", "neutral"],
  ["de", "wenn es anfängt zu regnen wechseln wir auf Regenreifen", "rain"], ["de", "wenn es aufhört zu regnen mach Slicks drauf", "dry"], ["de", "bei Safety Car 30 Liter tanken", "neutral"],
  ["it", "se inizia a piovere mettiamo le gomme da bagnato", "rain"], ["it", "se smette di piovere metti le slick", "dry"], ["it", "se esce la safety car metti 30 litri", "neutral"],
  ["pt", "se começar a chover colocamos pneus de chuva", "rain"], ["pt", "se parar de chover coloca slicks", "dry"], ["pt", "se entrar o safety car coloca 30 litros", "neutral"],
  ["pt-PT", "se começar a chover metemos pneus de chuva", "rain"],
  ["ru", "если пойдёт дождь, ставим дождевые шины", "rain"], ["ru", "если дождь закончится, поставь слики", "dry"], ["ru", "если выедет машина безопасности, залей 30 литров", "neutral"],
  ["pl", "jeśli zacznie padać, zakładamy opony deszczowe", "rain"], ["pl", "jeśli przestanie padać, załóż slicki", "dry"], ["pl", "jeśli wyjedzie safety car, wlej 30 litrów", "neutral"],
  ["nl", "als het begint te regenen gaan we naar regenbanden", "rain"], ["nl", "als het stopt met regenen doe slicks erop", "dry"], ["nl", "als de safety car komt doe 30 liter", "neutral"],
];
const NOT_PLANS: [string, string][] = [
  ["fr", "s'il pleut je mets quoi"], ["fr", "s'il pleut on passe en pneus pluie ou on reste"], ["fr", "est-ce qu'on passe en pneus pluie s'il pleut"], ["fr", "les pneus pluie s'il pleut c'est bien"],
  ["fr", "mets les pneus pluie"], ["fr", "il pleut, mets les pneus pluie"], ["fr", "préviens-moi s'il pleut"], ["fr", "si je mets 30 litres je finis"], ["fr", "si ça glisse mets les pneus pluie"],
  ["fr", "quand il pleut les pneus pluie tiennent combien de tours"], ["en", "should we go to wets if it rains"], ["en", "if it rains what tyres do we need"], ["en", "when will it rain"],
  ["es", "sí, pon neumáticos de lluvia"], ["es", "si llueve qué neumáticos pongo"], ["de", "wenn es regnet welche Reifen nehmen wir"], ["it", "sì, metti le gomme da bagnato"], ["it", "se piove che gomme metto"],
  ["pt", "se chover que pneus coloco"], ["ru", "какие шины если дождь"], ["pl", "jakie opony jeśli pada"], ["nl", "welke banden als het regent"],
];
const DROPS: Record<string, string> = { fr: "oublie la consigne", en: "cancel the instruction", es: "olvida la consigna", de: "vergiss die Anweisung", it: "annulla la consegna", pt: "cancela a instrução", ru: "отмени указание", pl: "anuluj polecenie", nl: "vergeet de instructie" };
const YES: Record<string, string> = { fr: "oui", en: "yes", es: "sí", de: "ja", it: "sì", pt: "sim", ru: "да", pl: "tak", nl: "ja" };

function frameOf(): LiveData {
  const f = structuredClone(sampleLiveData(0)) as LiveData;
  f.player!.pit_state = 0;
  Object.assign(f.weather!, { rain: 0, path_wetness_avg: 0 });
  Object.assign(f.telemetry!, { fuel: 30, fuel_capacity: 75, front_compound: "Medium", rear_compound: "Medium" });
  for (const w of f.telemetry!.wheels ?? []) w.temp = 85;
  for (const s of f.standings) if (s.is_player) s.control = 0;
  return f;
}
const menuOf = () =>
  [
    { name: "FUEL:", current: 0, options: Array.from({ length: 76 }, (_, i) => `+${i}l/${Math.round(i / 3)} laps`) },
    { name: "TIRES:", current: 0, options: ["No Change", "New Medium", "New Soft", "New Wet"] },
  ] as unknown as PitMenuItem[];

function planWords(): void {
  section("« s'il pleut, on passe en pneus pluie » : une consigne, pas une question (D-144)");
  for (const [l, q, c] of PLANS) eq(parseConditional(normalize(q, l), l)?.cond ?? null, c, `${l} « ${q} »`);
  for (const [l, q] of NOT_PLANS) eq(parseConditional(normalize(q, l), l), null, `${l} « ${q} » : pas une consigne`);
  for (const [l, q] of Object.entries(DROPS)) ok(dropsPlan(normalize(q, l), l), `${l} « ${q} » : oubliée`);
  ok(!dropsPlan(normalize("annule l'arrêt", "fr"), "fr"), "« annule l'arrêt » : ne touche pas aux consignes");
}

/** Ce que citent les nouveautés doit être compris tel quel. */
async function quotedInNotes(): Promise<void> {
  section("nouveautés : les phrases citées sont comprises (D-141, D-143, D-144)");
  const notes = readFileSync("src/lib/changelog.ts", "utf8");
  const quoted: [string, string, string, string, string, string][] = [
    ["fr", "mets 40 litres et change les pneus", "garde les pneus et mets-en 25", "oui", "S'il pleut, pneus pluie", "Je survire"],
    ["en", "put 40 litres and change the tyres", "keep the tyres and put 25", "yes", "If it rains, wet tyres", "The rear is sliding"],
    ["es", "pon 40 litros y cambia los neumáticos", "mantén los neumáticos y pon 25", "sí", "Si llueve, neumáticos de lluvia", "El coche sobrevira"],
    ["de", "40 Liter und 4 neue Reifen", "Reifen behalten und mach 25", "ja", "Wenn es regnet, Regenreifen", "Das Heck rutscht"],
    ["it", "metti 40 litri e cambia le gomme", "tieni le gomme e mettine 25", "sì", "Se piove, gomme da pioggia", "La macchina sovrasterza"],
    ["pt", "coloca 40 litros e troca os pneus", "mantém os pneus e coloca 25", "sim", "Se chover, pneus de chuva", "A traseira escorrega"],
  ];
  for (const [l, , fix, , plan, feel] of quoted) {
    for (const q of [fix, plan, feel]) ok(notes.includes(q), `${l} « ${q} » : citée`);
    eq(parseConditional(normalize(plan, l), l)?.cond ?? null, "rain", `${l} « ${plan} » : une consigne`);
    eq(route(feel, l).intent, "carFeel", `${l} « ${feel} » : un ressenti`);
  }
  await talks(quoted.map(([l, order, fix, yes]) => [l, [order, fix, yes], ["FUEL:25", "TIRES:0"], "corrigé comme cité"]));
}

function planClock(): void {
  section("consigne : tenue, reposée, pas répétée sans fin (D-144)");
  const f = frameOf();
  const c = parseConditional(normalize("s'il pleut mets les pneus pluie", "fr"), "fr")!;
  const dry = parseConditional(normalize("si la piste sèche mets les slicks", "fr"), "fr")!;
  const rain = (v: number, wet = v) => Object.assign(f.weather!, { rain: v, path_wetness_avg: wet });
  const p = new PlanList();
  p.add(c, "fr", "s'il pleut");
  eq(p.due(f, 0, false), null, "pas de pluie : rien");
  rain(0.4);
  eq(p.due(f, 10, false), null, "pluie d'un instant : rien");
  rain(0);
  p.due(f, 11, false);
  rain(0.4);
  eq(p.due(f, 12, false), null, "pluie qui clignote : le délai repart");
  eq(p.due(f, 16, true), null, "un ordre attend déjà : la consigne patiente");
  ok(!!p.due(f, 17, false), "pluie installée : reposée");
  eq(p.due(f, 18, false), null, "pas deux fois de suite");
  let n = 1;
  for (let s = 18; s < 18 + PLAN_RETRY_S * 10; s++) if (p.due(f, s, false)) n++;
  eq(n, PLAN_TRIES, "jamais entendue : elle se tait après quelques essais");

  const two = new PlanList();
  const first = two.add(c, "fr", "a");
  const second = two.add(c, "fr", "b");
  eq(two.size, 1, "même condition : la nouvelle remplace");
  two.done(first.id);
  eq(two.size, 1, "l'ancienne n'emporte pas la nouvelle");
  two.done(second.id);
  eq(two.size, 0, "entendue : elle a servi");

  rain(0);
  const late = new PlanList();
  late.add(dry, "fr", "si la piste sèche", false);
  late.due(f, 0, false);
  eq(late.due(f, 60, false), null, "« si la piste sèche », dit au sec : rien tant qu'il n'a pas plu");
  rain(0.4);
  late.due(f, 61, false);
  rain(0);
  late.due(f, 62, false);
  ok(!!late.due(f, 66, false), "la pluie est passée, la piste est sèche : reposée");
}

async function dialogues(): Promise<void> {
  const f = frameOf();
  const menu = menuOf();
  const app = fakeApp(menu, f);
  const st = useAppStore.getState();
  const before = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, gameWrites: st.gameWrites, voiceAnnouncements: st.voiceAnnouncements };
  useAppStore.setState({ aiCoachEnabled: false, localAnswers: true, gameWrites: true, voiceAnnouncements: true });
  const reset = () => {
    cancelHeldAnswer();
    engineer.pitOrders.reset();
    engineer.questions.reset();
    engineer.plans.clear();
    feelPending.set(null);
    engineer.driver = null;
    app.writes.length = 0;
    for (const m of menu) m.current = 0;
    Object.assign(f.weather!, { rain: 0, path_wetness_avg: 0 });
    f.telemetry!.front_compound = "Medium";
    f.telemetry!.rear_compound = "Medium";
  };
  const clean = (x: string) => !/[|{}]|undefined|live\./.test(x) && !/[.]{2}|[?!] ?\./.test(x);
  try {
    section("consigne : notée, reposée à la pluie, écrite après le « oui » (D-144)");
    for (const lang of LANGS) {
      const l = lang.slice(0, 2);
      const t = await benchT(lang);
      const ask = (q: string) => askEngineer(q, { lang, t });
      const q = PLANS.find(([x, , c]) => x === lang && c === "rain")![1];
      reset();
      const set = await ask(q);
      eq([engineer.plans.size, engineer.pitOrders.waiting, app.writes.length], [1, false, 0], `${lang} : retenue, aucun ordre, rien d'écrit`);
      ok(clean(set.text), `${lang} : phrase propre (${set.text})`);
      await ask(YES[l]);
      eq(app.writes, [], `${lang} : un « oui » avant la pluie n'écrit rien`);
      f.weather!.rain = 0.4;
      engineer.plans.due(f, 100, false);
      const plan = engineer.plans.due(f, 104, false);
      ok(!!plan, `${lang} : la pluie arrive, la consigne revient`);
      if (!plan) continue;
      const offer = await preparePlanOffer(plan, f, t as unknown as TFunction, { gameWrites: true, reserveLaps: 1 });
      eq([isPlanKey(offer.key), offer.changes.map((c) => c.label), app.writes.length], [true, ["New Wet"], 0], `${lang} : pneus pluie proposés, rien d'écrit`);
      ok(offer.text.split("|").every((x) => clean(x.trim())), `${lang} : annonce propre (${offer.text})`);
      const off = await preparePlanOffer(plan, f, t as unknown as TFunction, { gameWrites: false, reserveLaps: 1 });
      ok(!off.changes.length && off.text.includes(q.replace(/[.!]+$/, "")), `${lang} : écritures coupées, ses mots sont rappelés (${off.text})`);
      f.weather!.rain = 0;
      ok(clean((await ask(DROPS[l])).text), `${lang} : annulation propre`);
      eq(engineer.plans.size, 0, `${lang} : consigne annulée`);
    }
    const t = await benchT("fr");
    const ask = (q: string) => askEngineer(q, { lang: "fr", t });
    reset();
    f.weather!.rain = 0.4;
    await ask("s'il pleut mets les pneus pluie");
    eq([engineer.plans.size, app.writes.length], [0, 0], "il pleut déjà : ordre relu tout de suite");
    await ask("oui");
    eq(app.writes, ["TIRES:3"], "et écrit après le oui");
    reset();
    await ask("si la piste sèche mets les tendres");
    eq([engineer.plans.size, engineer.pitOrders.waiting], [1, false], "au sec, en slicks : pour plus tard");
    reset();
    f.telemetry!.front_compound = f.telemetry!.rear_compound = "Wet";
    await ask("si la piste sèche mets les tendres");
    eq([engineer.plans.size, engineer.pitOrders.waiting], [0, true], "en pneus pluie sur piste sèche : ordre relu");
    reset();
    const ask2 = await ask("s'il pleut, mets les pneus pluie ?");
    eq(engineer.plans.size, 0, `une question ne pose pas de consigne (${ask2.text})`);
    await ask("s'il y a une safety car on rentre");
    eq(engineer.plans.size, 1, "« on rentre » se retient aussi");
    engineer.resetSession();
    eq(engineer.plans.size, 0, "nouvelle session : plus de consigne");

    section("« j'ai l'arrière qui décroche » : où dans le virage, puis un conseil (D-143)");
    const FEEL: [string, string, string][] = [
      ["fr", "j'ai l'arrière qui décroche au freinage", "en entrée"], ["fr", "je sous-vire", "au milieu"], ["fr", "ça survire", "en sortie"],
      ["en", "the rear is stepping out under braking", "on entry"], ["es", "la trasera se me va al frenar", "a la entrada"], ["de", "das Heck bricht beim Bremsen aus", "am Eingang"],
      ["it", "il posteriore scivola in frenata", "in ingresso"], ["pt", "a traseira está a fugir na travagem", "na entrada"], ["pt-PT", "a traseira está a fugir na travagem", "na entrada"],
      ["ru", "зад срывает на торможении", "на входе"], ["pl", "tył ucieka przy hamowaniu", "na wejściu"], ["nl", "de achterkant breekt uit bij het remmen", "bij de ingang"],
    ];
    const tips = (tr: (k: string) => string, key: string) => String(tr(`live.${key}`)).split("|").map((x) => x.trim());
    for (const [lang, q, where] of FEEL) {
      const tr = await benchT(lang);
      reset();
      const r = await askEngineer(q, { lang, t: tr });
      ok(!!feelPending.get() && /\?$/.test(r.text) && clean(r.text), `${lang} « ${q} » : il demande où (${r.text})`);
      const feel = parseFeel(normalize(q, lang));
      const said = parseFeelPhase(normalize(where, lang));
      const a = await askEngineer(where, { lang, t: tr });
      const phase = /brak|frein|frenar|brems|frenata|travagem|тормож|hamow|remmen/i.test(q) ? "brake" : said;
      ok(tips(tr as unknown as (k: string) => string, `spFeelTip_${feel}_${phase}`).some((x) => a.text.startsWith(x)) && clean(a.text), `${lang} « ${where} » : le conseil de ce moment-là (${a.text})`);
      eq(feelPending.get(), null, `${lang} : question refermée`);
    }
    reset();
    const direct = await ask("la voiture survire en sortie de virage");
    ok(!feelPending.get() && !/\?/.test(direct.text), `moment déjà dit : conseil sans question (${direct.text})`);
    reset();
    await ask("je sous-vire");
    await ask("quel est l'écart devant");
    eq(feelPending.get(), null, "autre question : on passe à autre chose");
    const stray = await ask("en entrée");
    ok(!tips(t as unknown as (k: string) => string, "spFeelTip_understeer_entry").some((x) => stray.text.includes(x)), `« en entrée » dit plus tard : pas pris pour la réponse (${stray.text})`);
    reset();
    await ask("mets 40 litres");
    const busy = await ask("je sous-vire");
    ok(!feelPending.get() && /40/.test(busy.text), `un ordre attend : pas de seconde question, l'ordre est relu (${busy.text})`);
    await ask("oui");
    eq(app.writes, ["FUEL:40"], "et le oui vaut pour l'ordre");
  } finally {
    reset();
    useAppStore.setState(before);
    app.restore();
  }
}

async function garage(): Promise<void> {
  section("ressenti : le réglage à essayer, seulement si la voiture le permet (D-143)");
  const svm = (arb: string): SvmFile => ({
    header: { vehicle_class: "GT3", upgrade_setting: "", veh_path: null },
    sections: [{ name: "SUSPENSION", params: [{ key: "FrontAntiSwaySetting", value: arb, comment: "120 N/mm" }, { key: "RearAntiSwaySetting", value: "3", comment: "90 N/mm" }] }],
  });
  for (const lang of LANGS) {
    const t = await benchT(lang);
    const stays = String(t("live.spFeelStays", { what: "@" })).split("@")[0];
    const text = feelAdvice("understeer", "mid", t, svm("4"));
    ok(text.includes(stays) && text.includes(String(t("setupAssistant.lever.frontArb"))) && !/[|{}]|undefined|setupAssistant/.test(text), `${lang} : conseil et réglage (${text})`);
    eq(feelAdvice("understeer", "mid", t, null).includes(stays), false, `${lang} : réglage non lu, rien d'inventé`);
  }
}

export async function run(): Promise<void> {
  await garage();
  await halfFix();
  planWords();
  await quotedInNotes();
  planClock();
  await dialogues();
}

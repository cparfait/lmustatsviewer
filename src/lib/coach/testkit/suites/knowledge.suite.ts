/**
 * Suite « questions générales, limite des stands, dictée redite » (D-138) : ce qui va à
 * l'IA et ce qui reste au moteur, puis la chaîne complète `askEngineer` avec une IA simulée.
 */

import i18next from "i18next";
import { ok, eq, section } from "../assert";
import type { LiveData } from "@/lib/api";
import { buildLiveContext } from "@/lib/ai/context/live-context";
import { KNOWLEDGE_BRIEF } from "@/lib/ai/prompts/briefs";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { askEngineer } from "@/lib/engineer/ask";
import { heardQuote } from "@/lib/engineer/askRules";
import { isAction } from "@/lib/engineer/commandPick";
import { knowledgeAsk, takesKnowledge } from "@/lib/engineer/knowledgeAsk";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";
import { route } from "@/lib/engineer/router";
import { engineer } from "@/lib/engineer/state";
import { benchT } from "@/lib/replay/askBench";
import { useAppStore } from "@/stores/app";
import { fakeApp } from "./audit2812.suite";

/** Questions générales : à l'IA. */
const GENERAL: Record<string, string[]> = {
  fr: ["c'est quoi le sous-virage ?", "c'est quoi un undercut ?", "c'est quoi l'undercut ?", "comment chauffer mes pneus ?", "à quoi sert le TC ?", "comment marche l'énergie virtuelle ?", "ça veut dire quoi full course yellow ?",
    "c'est quoi la différence entre medium et hard ?", "comment gérer le trafic ?", "comment économiser de l'essence ?", "comment gérer mes pneus ?", "comment on freine sous la pluie ?", "explique-moi l'hybride", "c'est quoi un relais ?"],
  en: ["what is understeer?", "what is an undercut?", "how do I warm up my tyres?", "what does TC do?", "how does virtual energy work?", "what does full course yellow mean?", "what's the difference between medium and hard?", "how do I save fuel?"],
  es: ["¿cómo caliento los neumáticos?", "¿qué es el undercut?", "¿para qué sirve el TC?", "¿cómo funciona la energía virtual?", "¿cuál es la diferencia entre medio y duro?"],
  de: ["wie wärme ich die Reifen auf?", "was ist ein Undercut?", "wofür ist TC gut?", "wie funktioniert die virtuelle Energie?", "was ist der Unterschied zwischen Medium und Hard?"],
  it: ["come scaldo le gomme?", "cos'è l'undercut?", "a cosa serve il TC?", "come funziona l'energia virtuale?", "che differenza c'è tra medium e hard?"],
  pt: ["como aqueço os pneus?", "o que é undercut?", "para que serve o TC?", "como funciona a energia virtual?", "qual a diferença entre médio e duro?"],
  nl: ["hoe warm ik mijn banden op?", "wat is een undercut?", "waar dient TC voor?", "hoe werkt virtuele energie?", "wat is het verschil tussen medium en hard?"],
  pl: ["jak rozgrzać opony?", "co to jest undercut?", "do czego służy TC?", "jak działa energia wirtualna?", "jaka jest różnica między medium a hard?"],
  ru: ["как прогреть шины?", "что такое андеркат?", "для чего нужен TC?", "как работает виртуальная энергия?", "в чём разница между medium и hard?"],
};

/** Questions voisines : une mesure ou un conseil du moteur, comme avant. */
const MEASURED: Record<string, string[]> = {
  fr: ["comment vont mes pneus ?", "c'est quoi mon écart ?", "c'est quoi la météo ?", "c'est quoi la stratégie ?", "comment aller plus vite ?", "comment sera la météo ?", "quelle différence entre moi et le premier ?", "comment marchent mes freins ?", "combien d'essence ?", "l'undercut est possible ?",
    "mets des medium", "tais-toi", "comment changer les pneus ?"],
  en: ["how are my tyres?", "what's the gap?", "how's my pace?", "how is the weather?", "what's the difference between me and the leader?", "how warm are my tyres?", "can I undercut him?"],
  es: ["¿cómo van mis neumáticos?", "¿cuál es la diferencia con el primero?"],
  de: ["wie sind meine Reifen?", "wie warm sind meine Reifen?"],
  it: ["come sono le mie gomme?"],
  pt: ["como estão meus pneus?"],
  nl: ["hoe zijn mijn banden?", "hoe warm zijn mijn banden?"],
  pl: ["jak moje opony?"],
  ru: ["как мои шины?"],
};

function toAi(q: string, lang: string): boolean {
  const r = route(q, lang);
  return takesKnowledge(knowledgeAsk(r.norm, lang), r.intent, !!r.intent && PIT_CMDS.has(r.intent), !!r.intent && isAction(r.intent));
}

export async function run(): Promise<void> {
  section("questions générales — à l'IA, les mesures au moteur");
  for (const [l, list] of Object.entries(GENERAL)) for (const q of list) ok(toAi(q, l), `${l} « ${q} » : question générale (${route(q, l).intent})`);
  for (const [l, list] of Object.entries(MEASURED)) for (const q of list) ok(!toAi(q, l), `${l} « ${q} » : reste au moteur (${route(q, l).intent})`);

  section("limite des stands — donnée à l'IA sur toute la piste");
  const d = structuredClone(sampleLiveData(300)) as LiveData;
  d.player!.pit_state = 0;
  for (const s of d.standings) s.in_pits = false;
  d.extended!.pit_speed_limit = 60 / 3.6;
  ok(buildLiveContext(d).includes("Pit lane speed limit at this track: 60 km/h"), "en piste : la limite est jointe");
  d.extended!.pit_speed_limit = 0;
  ok(!buildLiveContext(d).includes("Pit lane speed limit"), "limite inconnue du jeu : rien");

  section("dictée — ce qui a été entendu est redit");
  eq(heardQuote("était là", "Tu peux répéter ?"), "était là", "phrase courte : citée");
  eq(heardQuote("était là", "« Était là » ? Redis-moi ça."), "", "déjà citée par l'IA : pas deux fois");
  eq(heardQuote("  ", "Tu peux répéter ?"), "", "rien d'entendu : rien à citer");
  eq(heardQuote("un deux trois quatre cinq six sept huit neuf dix onze"), "un deux trois quatre cinq six sept huit neuf dix…", "longue phrase : coupée à dix mots");

  section("questions générales — chaîne complète, IA simulée");
  if (!i18next.isInitialized) await i18next.init({ lng: "fr", resources: {} });
  const sent: string[] = [];
  let reply = "";
  d.extended!.pit_speed_limit = 60 / 3.6;
  const app = fakeApp([], d, (cmd, a) => {
    if (cmd !== "ai_chat") return null;
    sent.push(JSON.stringify((a as { body?: unknown }).body));
    return { message: { role: "assistant", content: reply }, done: true };
  });
  const st = useAppStore.getState();
  const before = { aiCoachEnabled: st.aiCoachEnabled, localAnswers: st.localAnswers, aiProvider: st.aiProvider, aiModel: st.aiModel, aiVoiceProvider: st.aiVoiceProvider, aiVoiceModel: st.aiVoiceModel };
  useAppStore.setState({ aiCoachEnabled: true, localAnswers: true, aiProvider: "ollama", aiModel: "essai", aiVoiceProvider: "", aiVoiceModel: "" });
  try {
    const t = await benchT("fr");
    engineer.pitOrders.reset();
    reply = "Zigzague doucement et freine fort en ligne droite, la gomme monte en température.";
    let r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t });
    eq([r.via, r.text], ["ai", reply], "« comment chauffer mes pneus ? » : la réponse de l'IA");
    eq(sent.length, 1, "… un seul appel : pas de tri par sujet avant");
    ok(sent[0]?.includes(KNOWLEDGE_BRIEF.slice(0, 40)), "… avec la consigne des questions générales");

    sent.length = 0;
    r = await askEngineer("c'est quoi la différence entre medium et hard ?", { lang: "fr", t });
    ok(r.via === "ai" && !engineer.pitOrders.waiting, "« différence entre medium et hard » : plus jamais un ordre de stand");

    reply = "Chauffe-les jusqu'à 95 degrés. Zigzague doucement en ligne droite.";
    r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t });
    ok(!r.text.includes("95") && r.text.includes("Zigzague"), `chiffre inventé : toujours retiré (${r.text})`);

    r = await askEngineer("comment vont mes pneus ?", { lang: "fr", t });
    ok(r.via !== "ai", "« comment vont mes pneus ? » : toujours le moteur");

    reply = "Je n'ai pas bien saisi. Tu peux répéter ?";
    r = await askEngineer("était là", { lang: "fr", t });
    ok(r.text.includes("« était là »") && r.text.endsWith("Tu peux répéter ?"), `dictée ratée : redite (${r.text})`);

    useAppStore.setState({ aiCoachEnabled: false });
    r = await askEngineer("était là", { lang: "fr", t });
    ok(r.text.includes("« était là »"), `sans IA aussi (${r.text})`);
    r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t });
    ok(r.via !== "ai", "sans IA : l'état des pneus, comme avant");
    await askEngineer("c'est quoi la différence entre medium et hard ?", { lang: "fr", t });
    ok(!engineer.pitOrders.waiting, "sans IA : pas d'ordre de stand non plus");
  } finally {
    useAppStore.setState(before);
    engineer.pitOrders.reset();
    app.restore();
  }
}

/**
 * Suite « questions générales, limite des stands, dictée redite » (D-138) : ce qui va à
 * l'IA et ce qui reste au moteur, puis la chaîne complète `askEngineer` avec une IA simulée.
 */

import i18next from "i18next";
import { ok, eq, section } from "../assert";
import type { LiveData } from "@/lib/api";
import { buildLiveContext } from "@/lib/ai/context/live-context";
import { benchCases, benchReport, runBenchCase } from "@/lib/ai/bench/run";
import { matchCards } from "@/lib/ai/knowledge/engineering-cards";
import { compoundAsked, compoundVerdict } from "@/lib/engineer/compoundAsk";
import { saysNoAbs } from "@/lib/ai/knowledge/lmu-glossary";
import { tyreTempLie } from "@/lib/ai/voiceGuard";
import { tracksInQuestion } from "@/lib/ai/context/general-context";
import { askedCombo, communityAspect, isCommunityQuestion } from "@/lib/ai/context/community-voice";
import { plain } from "@/lib/ai/voiceGuard";
import { listedRanks, wrongRank } from "@/lib/ai/voiceRank";
import { KNOWLEDGE_BRIEF } from "@/lib/ai/prompts/briefs";
import { knowledgeContext } from "@/lib/ai/knowledge/lmu-glossary";
import { radioSystemPrompt } from "@/lib/ai/prompts/radio";
import { checkVoiceAnswer, repairVoiceAnswer } from "@/lib/ai/voiceGuard";
import { sampleLiveData } from "@/components/overlay/sampleData";
import { ollamaProvider } from "@/lib/ai/providers/ollama";
import { askEngineer, type AskDebug } from "@/lib/engineer/ask";
import { heardQuote } from "@/lib/engineer/askRules";
import { isAction } from "@/lib/engineer/commandPick";
import { knowledgeAsk, takesKnowledge } from "@/lib/engineer/knowledgeAsk";
import { PIT_CMDS } from "@/lib/engineer/pitVoice";
import { normalize, route } from "@/lib/engineer/router";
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

  section("questions générales — cadrées sur LMU");
  ok(/Le Mans Ultimate \(LMU\) only/.test(KNOWLEDGE_BRIEF) && /Any other championship .* is out, even as a comparison/.test(KNOWLEDGE_BRIEF), "consigne : LMU seulement");
  for (const l of Object.keys(GENERAL)) {
    const rule = radioSystemPrompt(l).split("\n").find((x) => x.startsWith("11. ")) ?? "";
    ok(/LMU/.test(rule) && /F1|Formel 1|Формул/.test(rule) && /IndyCar/.test(rule), `${l} : règle 11, pour LMU, ni F1 ni IndyCar`);
  }
  const WARM: Record<string, string> = { fr: "comment chauffer mes pneus ?", en: "how do I warm up my tyres?", es: "¿cómo caliento los neumáticos?", de: "wie wärme ich die Reifen auf?", it: "come scaldo le gomme?", pt: "como aqueço os pneus?", nl: "hoe warm ik mijn banden op?", pl: "jak rozgrzać opony?", ru: "как прогреть шины?" };
  // Normalisée en anglais, comme `buildLiveCoachContext`.
  for (const [l, q] of Object.entries(WARM)) eq(matchCards(normalize(q, "en"))[0]?.id, "cold_tyres_outlap", `${l} « ${q} » : fiche maison jointe`);

  section("questions générales — lexique vérifié et idées fausses");
  const VE: Record<string, string> = { fr: "comment marche l'énergie virtuelle ?", en: "how does virtual energy work?", es: "¿cómo funciona la energía virtual?", de: "wie funktioniert die virtuelle Energie?", it: "come funziona l'energia virtuale?", pt: "como funciona a energia virtual?", nl: "hoe werkt virtuele energie?", pl: "jak działa energia wirtualna?", ru: "как работает виртуальная энергия?" };
  for (const [l, q] of Object.entries(VE)) ok(knowledgeContext(normalize(q, l), "Hyper").includes("NOT the hybrid battery"), `${l} « ${q} » : définition vérifiée jointe`);
  for (const [q, id] of [["c'est quoi le sous-virage", "understeer"], ["à quoi sert l'abs", "ABS"], ["c'est quoi un drive-through", "drive-through"], ["c'est quoi le DRS", "DRS"], ["c'est quoi un stop and go", "stop and go"]])
    ok(knowledgeContext(normalize(q, "fr"), "").includes(`- ${id}: `), `« ${q} » : ${id}`);
  for (const [cls, none] of [["LMP2_ELMS", true], ["LMP3", true], ["GTE", true], ["GT3", false], ["Hyper", false], ["Innovative", false]] as const)
    eq(knowledgeContext("a quoi sert l abs", cls).includes("This driver's car has NO ABS"), none, `${cls} : ABS absent dit d'avance (${none})`);
  for (const cat of ["Hypercar", "LMP2", "LMP3", "LMGT3", "GTE", '"NASCAR"']) ok(knowledgeContext("abs", "").includes(`- ${cat}: `), `règles de la catégorie ${cat} jointes`);
  ok(toAi("il y a qui devant en IndyCar cette année ?", "fr") === (route("il y a qui devant en IndyCar cette année ?", "fr").intent === null), "autre championnat : à l'IA si le moteur n'a rien compris");
  ok(toAi("tu regardes la F1 ?", "fr"), "« tu regardes la F1 ? » : à l'IA, qui ramène à LMU");
  ok(toAi("c'est quoi le DRS ?", "fr"), "« c'est quoi le DRS ? » : question générale");
  const WRONG: Record<string, string> = {
    fr: "Augmente un peu la pression pour chauffer les pneus.", en: "Raise the tyre pressure to warm them up.", es: "Sube la presión para calentar los neumáticos.", de: "Du kannst den Reifendruck erhöhen, um die Reifen zu erwärmen.", it: "Alza la pressione per scaldare le gomme.",
    pt: "Aumente a pressão para aquecer os pneus.", nl: "Verhoog de bandenspanning om je banden op te warmen.", pl: "Zwiększ ciśnienie, żeby rozgrzać opony.", ru: "Увеличь давление, чтобы прогреть шины.",
  };
  const RIGHT: Record<string, string> = {
    fr: "La pression monte quand le pneu chauffe.", en: "The pressure goes up as the tyre warms up.", es: "La presión sube cuando el neumático se calienta.", de: "Der Reifendruck steigt, wenn der Reifen warm wird.", it: "La pressione sale quando la gomma si scalda.",
    pt: "A pressão sobe quando o pneu aquece.", nl: "De bandenspanning loopt op als de band warm wordt.", pl: "Ciśnienie rośnie, gdy opona się rozgrzewa.", ru: "Давление растёт, когда шина прогревается.",
  };
  const check = (answer: string, lang: string, question = "?", general = true) => checkVoiceAnswer({ answer, sources: "", question, lang, general })?.reason ?? null;
  for (const [l, a] of Object.entries(WRONG)) eq(check(a, l), "myth", `${l} « ${a} » : écarté`);
  for (const [l, a] of Object.entries(RIGHT)) eq(check(a, l), null, `${l} « ${a} » : vrai, gardé`);
  eq(check("Mets plus de pression sur la pédale de frein, ça chauffe les pneus.", "fr"), null, "pression sur la pédale : gardé");
  eq(check(WRONG.fr, "fr", "?", false), null, "question sur la course : contrôle d'avant, inchangé");
  eq(check("Le DRS augmente la vitesse de pointe en ligne droite.", "fr", "c'est quoi le DRS"), "myth", "DRS présenté comme réel : écarté");
  eq(check("C'est comme en IndyCar, tu chauffes la gomme.", "fr"), "myth", "comparaison avec l'IndyCar : écartée");
  for (const s of ["en MotoGP", "en rallye", "en DTM", "en Formule 2"]) eq(check(`Fais comme ${s}, tourne plus tôt.`, "fr"), "myth", `comparaison ${s} : écartée`);
  for (const s of ["en WEC", "en IMSA", "en ELMS"]) eq(check(`Fais comme ${s}, tourne plus tôt.`, "fr"), null, `${s} : dans LMU, gardé`);
  const INTER: Record<string, string> = { fr: "Mets les pneus intermédiaires quand la piste sèche.", en: "Use intermediate tyres when the track dries.", es: "Pon los neumáticos intermedios cuando se seca la pista.", de: "Nimm Intermediates, wenn die Strecke abtrocknet.", it: "Metti le gomme intermedie quando la pista si asciuga.", pt: "Use os pneus intermediários no molhado.", nl: "Neem intermediates als de baan opdroogt.", pl: "Załóż opony przejściowe, gdy tor wysycha.", ru: "Ставь промежуточные шины, когда трасса сохнет." };
  for (const [l, a] of Object.entries(INTER)) eq(check(a, l), "myth", `${l} « ${a} » : n'existent pas dans LMU`);
  eq(check("Il n'y a pas de pneus intermédiaires ici, slicks ou pluie.", "fr", "c'est quoi les pneus intermédiaires"), null, "« pas d'intermédiaires » : gardé");
  eq(check("Tu perds du temps au secteur intermédiaire.", "fr"), null, "secteur intermédiaire : rien à voir");
  ok(toAi("c'est quoi les pneus intermédiaires ?", "fr") || !route("c'est quoi les pneus intermédiaires ?", "fr").intent, "« c'est quoi les pneus intermédiaires ? » : question générale");
  eq(check("La F1, demande à un autre, moi c'est LMU.", "fr", "parle-moi de la F1"), null, "question ramenée à LMU : gardée");
  eq(check("Le sous-virage, c'est l'avant qui glisse et la voiture qui élargit.", "fr"), null, "question de base : réponse libre");
  eq(check("Il n'y a pas de DRS dans ce jeu.", "fr", "c'est quoi le DRS"), null, "« pas de DRS » : gardé");
  eq(repairVoiceAnswer({ answer: `Freine fort en ligne droite. ${WRONG.fr}`, sources: "", question: "?", lang: "fr", general: true }), "Freine fort en ligne droite.", "la phrase juste reste");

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

  section("slicks ou pluie : un conseil, pas un ordre (D-142)");
  const COMPOUND: [string, string, "dry" | "wet" | null][] = [
    ["fr", "La pluie s'est arrêtée, je passe en slicks ?", "dry"], ["fr", "est-ce que je dois mettre les pneus pluie", "wet"], ["fr", "on met les slicks ?", "dry"], ["fr", "je passe en pluie ?", "wet"],
    ["en", "The rain has stopped, should I go to slicks?", "dry"], ["en", "should I switch to wets", "wet"], ["es", "Ya no llueve, ¿pongo slicks?", "dry"], ["de", "Es regnet nicht mehr, soll ich auf Slicks wechseln?", "dry"], ["de", "soll ich Regenreifen nehmen?", "wet"],
    ["it", "Non piove più, metto le slick?", "dry"], ["pt", "Parou de chover, coloco slicks?", "dry"], ["nl", "moet ik naar slicks?", "dry"], ["pl", "Przestało padać, zmieniam na slicki?", "dry"], ["ru", "Дождь кончился, мне ставить слики?", "dry"],
    // Ordres, annonces, autres questions : comme avant.
    ["fr", "passe en slicks", null], ["fr", "je passe en slicks", null], ["fr", "mets les pneus pluie", null], ["fr", "tu peux mettre les slicks ?", null], ["fr", "slicks ou pluie ?", null], ["fr", "il va pleuvoir ?", null], ["fr", "comment marchent les slicks ?", null],
    ["en", "put slicks on", null], ["en", "can you fit wets?", null], ["es", "pon slicks", null], ["de", "Slicks drauf", null], ["it", "monta le slick", null], ["pt", "coloca slicks", null],
  ];
  for (const [l, q, want] of COMPOUND) eq(compoundAsked(normalize(q, l), q), want, `${l} « ${q} » [${normalize(q, l)}]`);
  const V = (want: "dry" | "wet", onWets: boolean, wetness: number, call: "toWets" | "toSlicks" | null) => compoundVerdict(want, { onWets, wetness, call });
  eq(V("dry", true, 0.6, null), "keepWets", "pneus pluie, piste à 60 % : pas de slicks");
  eq(V("dry", true, 0.6, "toSlicks"), "keepWets", "aucune mesure encore reçue : la piste du jeu décide");
  eq(V("dry", true, 0.05, "toSlicks"), "toSlicks", "piste sèche : slicks");
  eq(V("dry", false, 0.6, "toWets"), "toWets", "slicks sur piste mouillée : pluie");
  eq(V("dry", false, 0, null), "onSlicks", "déjà en slicks");
  eq(V("wet", false, 0.05, null), "keepSlicks", "piste presque sèche : pas de pluie");
  eq(V("wet", true, 0.6, null), "onWets", "déjà en pluie");

  section("pneus froids, ABS absent : l'app corrige l'IA (D-142)");
  const hot = { damagePct: null, penaltyPending: false, tyreTempsC: [87, 88, 91, 90] } as unknown as Parameters<typeof tyreTempLie>[3];
  for (const [l, q, a] of [["fr", "Mes pneus sont froids ?", "Oui, ils sont froids."], ["en", "Are my tyres cold?", "Yes, they're cold."], ["es", "¿Están fríos los neumáticos?", "Sí, están fríos."], ["de", "Sind meine Reifen kalt?", "Ja, sie sind kalt."], ["it", "Le gomme sono fredde?", "Sì, sono fredde."], ["pt", "Meus pneus estão frios?", "Sim, estão frios."], ["nl", "Zijn mijn banden koud?", "Ja, ze zijn koud."], ["pl", "Czy moje opony są zimne?", "Tak, są zimne."], ["ru", "Мои шины холодные?", "Да, они холодные."]])
    ok(tyreTempLie(a, true, q, hot, l), `${l} « ${a} » à 87 degrés : retiré`);
  for (const [l, q, a] of [["fr", "Mes pneus sont froids ?", "Non, ils ne sont pas froids, 87 degrés."], ["en", "Are my tyres cold?", "No, they're at 87 degrees."], ["fr", "Mes freins sont froids ?", "Oui, ils sont froids."]]) ok(!tyreTempLie(a, true, q, hot, l), `${l} « ${a} » : gardé`);
  for (const s of ["Ta voiture n'a pas d'ABS.", "Your car doesn't have ABS.", "Tu coche no tiene ABS.", "Dein Auto hat kein ABS.", "La tua auto non ha l'ABS.", "Je auto heeft geen ABS."]) ok(saysNoAbs(plain(s)), `déjà dit : « ${s} »`);
  for (const s of ["ABS prevents the wheels from locking up under heavy braking on cars that use the system.", "L'ABS évite le blocage des roues."]) ok(!saysNoAbs(plain(s)), `à compléter : « ${s} »`);

  section("communauté — questions reconnues (D-139)");
  const COMMUNITY: Record<string, string[]> = {
    fr: ["je suis combien dans la communauté ?", "c'est quoi le meilleur temps de la communauté ?", "je suis où au classement mondial ?"], en: ["where am I on the leaderboard?", "what's the community best lap?"],
    es: ["¿qué puesto tengo en la comunidad?"], de: ["was ist die Bestzeit der Community?"], it: ["che posizione ho nella community?", "qual è il miglior tempo della comunità?"], pt: ["qual minha posição na comunidade?"],
    nl: ["waar sta ik in de community?"], pl: ["które miejsce mam w społeczności?"], ru: ["какое у меня место в сообществе?"],
  };
  for (const [l, list] of Object.entries(COMMUNITY)) for (const q of list) ok(isCommunityQuestion(normalize(q, l)), `${l} « ${q} »`);
  for (const q of ["je suis combien au classement général ?", "je suis combien ?", "c'est quoi le meilleur temps de la session ?"]) ok(!isCommunityQuestion(normalize(q, "fr")), `« ${q} » : la course, comme avant`);
  const F = { rank: 42, drivers: 310, listed: listedRanks("→ leaderboard rank 42/310\n- 1. Jean Dupont, Oreca\n- 2. anonymous, Oreca\nBest with the same car: 3:30 (rank 1)") };
  eq(F.listed, [42, 1, 2, 1], "rangs cités dans les données");
  for (const s of ["Tu es 42e sur 310.", "Tu es 42e sur 310, à 4,1 secondes du 1er.", "Le 1er est Jean Dupont, tu es 42e.", "You're 42nd of 310, biggest gap in S2.", "Estás en el puesto 42 de 310.", "Du bist auf Platz 42 von 310.", "Sei 42º su 310.", "Você está na posição 42 de 310.", "Je staat op plaats 42 van 310.", "Masz miejsce 42 na 310.", "У тебя место 42 из 310.", "Tu perds surtout dans le 3e secteur.", "Le premier est Jean Dupont.", "You are rank 42 with a gap of 4.1s to the community best lap.", "Jean Dupont is first, you're 4.1 seconds off.", "Il y a 310 pilotes, le meilleur temps est 3:30.2."])
    ok(!wrongRank(plain(s), F), `rang juste : « ${s} »`);
  for (const s of ["Tu es 2e.", "Tu es 7e sur 310.", "Tu es P2 dans la communauté.", "You're 2nd in the community.", "You are 7th of 310.", "Estás en el puesto 2.", "Du bist auf Platz 2.", "Sei 2º nella community.", "Você está na posição 2.", "Je staat op plaats 2.", "Masz miejsce 2.", "У тебя место 2.", "Tu es treizième dans la communauté.", "You are thirteenth.", "You are forty-third.", "Treceavo puesto.", "Tu es premier.", "You're first in the community."])
    ok(wrongRank(plain(s), F), `rang faux (place en course ou inventé) : « ${s} »`);
  ok(wrongRank(plain("Tu es 42e sur 310."), { ...F, rank: null }), "aucun temps à lui : aucun rang à dire");
  const ASPECTS: [string, string, string | null][] = [
    ["fr", "je suis combien dans la communauté ?", "rank"], ["fr", "c'est quoi le meilleur temps de la communauté ?", "best"], ["fr", "qui est premier de la communauté ici ?", "leader"],
    ["fr", "quelle voiture marche le mieux dans la communauté ?", "car"], ["fr", "combien de pilotes dans la communauté ?", "count"], ["fr", "je perds où par rapport à la communauté ?", "lose"], ["fr", "comment rattraper la communauté ?", null], ["fr", "comment je me situe dans la communauté ?", "rank"],
    ["en", "where am I on the leaderboard?", "rank"], ["en", "what's the community best lap?", "best"], ["en", "who is first in the community here?", "leader"], ["en", "what's the fastest car in the community?", "car"], ["en", "how many drivers in the community?", "count"],
    ["es", "¿qué puesto tengo en la comunidad?", "rank"], ["es", "¿cuál es el mejor tiempo de la comunidad?", "best"], ["es", "¿quién es el primero de la comunidad?", "leader"], ["es", "¿qué coche es el más rápido de la comunidad?", "car"],
    ["de", "wo stehe ich in der Community?", "rank"], ["de", "was ist die Bestzeit der Community?", "best"], ["de", "wer ist Erster in der Community?", "leader"], ["de", "welches Auto ist in der Community am schnellsten?", "car"],
    ["it", "che posizione ho nella community?", "rank"], ["it", "qual è il miglior tempo della comunità?", "best"], ["it", "chi è il primo della community?", "leader"], ["it", "quale macchina è la più veloce della community?", "car"],
    ["pt", "qual minha posição na comunidade?", "rank"], ["pt", "qual o melhor tempo da comunidade?", "best"], ["pt", "quem é o primeiro da comunidade?", "leader"], ["pt", "qual carro é o mais rápido da comunidade?", "car"],
    ["nl", "waar sta ik in de community?", "rank"], ["nl", "wat is de beste tijd van de community?", "best"], ["nl", "wie is de eerste van de community?", "leader"], ["nl", "welke auto is het snelst in de community?", "car"],
    ["pl", "które miejsce mam w społeczności?", "rank"], ["pl", "jaki jest najlepszy czas społeczności?", "best"], ["pl", "kto jest pierwszy w społeczności?", "leader"], ["pl", "jaki samochód jest najszybszy w społeczności?", "car"],
    ["ru", "какое у меня место в сообществе?", "rank"], ["ru", "какое лучшее время сообщества?", "best"], ["ru", "кто первый в сообществе?", "leader"], ["ru", "какая машина быстрее в сообществе?", "car"],
  ];
  for (const [l, q, want] of ASPECTS) eq(communityAspect(normalize(q, l)), want, `${l} « ${q} » [${normalize(q, l)}]`);
  const COMBOS = [["Sebring", "Sebring 12h", "GT3"], ["Sebring", "Sebring 12h", "LMP2 ELMS"], ["Sebring", "Sebring School", "LMP2 ELMS"], ["Monza", "Monza", "GT3"], ["Monza", "Monza", "LMP2 ELMS"]].map(([track, track_course, car_class]) => ({ track, track_course, car_class }));
  const combo = (q: string) => Object.values(askedCombo(q, COMBOS, "Sebring 12h", "LMP2_ELMS") ?? {}).slice(0, 3).join("|");
  eq(combo("je suis combien dans la communauté"), "Sebring|Sebring 12h|LMP2 ELMS", "sans précision : le tracé et la classe en cours");
  eq(combo("le meilleur temps GT3 de la communauté"), "Sebring|Sebring 12h|GT3", "classe citée : la sienne, sur ce tracé");
  eq(tracksInQuestion("le meilleur temps hypercar de la communauté au Mans", ["Autodromo Nazionale Monza", "Circuit de la Sarthe"]), ["Circuit de la Sarthe"], "« au Mans » : Le Mans");
  eq(combo("le meilleur temps de la communauté à Monza"), "Monza|Monza|LMP2 ELMS", "circuit cité : celui-là, dans sa classe");

  section("banc du Coach IA (dev)");
  const target = { provider: ollamaProvider, model: "essai", apiKey: "" };
  eq(benchCases("trap").length + benchCases("race").length, benchCases("all").length, "pièges + course = toutes les questions");
  ok(benchCases("trap").every((c) => c.general) && benchCases("race").every((c) => !c.general), "chaque question dans le bon lot");
  const warm = benchCases("trap").find((c) => c.id === "warmTyres")!;
  const bench = (text: string) => runBenchCase(warm, "fr", target, async () => text);
  const fine = await bench("Freine et accélère franchement, la gomme monte en température.");
  eq([fine.faults, fine.spoken === fine.answer], [[], true], "bonne réponse : rien à redire, dite telle quelle");
  const wrong = await bench(`Freine fort en ligne droite. ${WRONG.fr}`);
  ok(wrong.faults.some((f) => f.startsWith("myth")) && wrong.spoken === "Freine fort en ligne droite.", `idée fausse : signalée, et la phrase dite sans elle (${wrong.spoken})`);
  const down = await runBenchCase(warm, "fr", target, () => Promise.reject(new Error("HTTP 500")));
  eq([down.error, down.faults.length], ["HTTP 500", 0], "modèle en panne : dit, pas compté comme une faute");
  ok(benchReport([fine, wrong, down], target, "fr").startsWith("ollama / essai [fr] : 1 / 3"), "rapport : 1 bonne sur 3");

  section("questions générales — chaîne complète, IA simulée");
  if (!i18next.isInitialized) await i18next.init({ lng: "fr", resources: {} });
  const sent: string[] = [];
  let reply = "";
  d.extended!.pit_speed_limit = 60 / 3.6;
  const publicData: Record<string, unknown> = {
    combos: { combos: [{ track: "Sebring", track_course: "Sebring 12h", car_class: "LMP2 ELMS" }, { track: "Sebring", track_course: "Sebring 12h", car_class: "GT3" }] },
    "combos/detail": { version: "1.5", drivers: 310, ranked: true, best: { time: 210.2, car_model: "Oreca 07" }, percentiles: {}, histogram: null, by_car: [{ car_model: "Oreca 07", drivers: 310, best: 210.2, median: 216 }] },
    "combos/position": { version: "1.5", drivers: 310, rank: 42, top_pct: 14, gap_best: 4.1, gap_median: -2.2 },
    "combos/leaderboard": { version: "1.5", drivers: 310, rows: [{ rank: 1, driver: { name: "Jean Dupont", tag: "#A", homonym: false }, car_model: "Oreca 07", time: 210.2 }] },
    stats: { drivers: 900, drivers_7d: 10, sessions: 5000, sessions_7d: 50, layouts: 40 },
  };
  let online = true;
  const app = fakeApp([], d, (cmd, a) => {
    if (cmd === "community_public") return online ? publicData[(a as { route: string }).route] ?? null : Promise.reject(new Error("hors ligne"));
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
    ok(sent[0]?.includes("Car class notes (LMU)"), "… et la fiche de sa classe dans LMU");
    ok(sent[0]?.includes("cold_tyres_outlap"), "… et la fiche maison des pneus froids");

    sent.length = 0;
    r = await askEngineer("c'est quoi la différence entre medium et hard ?", { lang: "fr", t });
    ok(r.via === "ai" && !engineer.pitOrders.waiting, "« différence entre medium et hard » : plus jamais un ordre de stand");

    reply = "Chauffe-les jusqu'à 95 degrés. Zigzague doucement en ligne droite.";
    r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t });
    ok(!r.text.includes("95") && r.text.includes("Zigzague"), `chiffre inventé : toujours retiré (${r.text})`);

    reply = WRONG.fr;
    r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t });
    ok(/Pneus froids/.test(r.text) && !/pression/.test(r.text), `réponse fausse en entier : la fiche de l'app à la place (${r.text})`);

    r = await askEngineer("comment vont mes pneus ?", { lang: "fr", t });
    ok(r.via !== "ai", "« comment vont mes pneus ? » : toujours le moteur");

    reply = "Je n'ai pas bien saisi. Tu peux répéter ?";
    r = await askEngineer("était là", { lang: "fr", t });
    ok(r.text.includes("« était là »") && r.text.endsWith("Tu peux répéter ?"), `dictée ratée : redite (${r.text})`);

    // Une IA qui se trompe : l'app corrige avant de parler (D-142).
    useAppStore.setState({ aiCoachEnabled: true });
    d.standings.find((s) => s.is_player)!.vehicle_class = "LMP2_ELMS";
    reply = "L'ABS évite le blocage des roues.";
    r = await askEngineer("à quoi sert l'ABS ?", { lang: "fr", t });
    ok(r.via === "ai" && saysNoAbs(plain(r.text)) && r.text.includes(reply), `LMP2 sans ABS : l'app le dit (${r.text})`);
    reply = "Oui, passe en slicks.";
    const dryWeather = { ...d.weather! };
    Object.assign(d.weather!, { rain: 0, path_wetness_avg: 0.6, path_wetness_max: 0.8, path_wetness_min: 0.4 });
    for (const mode of ["auto", "ai"] as const) {
      r = await askEngineer("la pluie s'est arrêtée, je passe en slicks ?", { lang: "fr", t, mode });
      ok(r.via === "local" && /mouill/.test(r.text), `slicks sur piste à 60 %, mode ${mode} : jamais oui (${r.text})`);
    }
    Object.assign(d.weather!, dryWeather);
    reply = "Oui, ils sont froids.";
    r = await askEngineer("mes pneus sont froids ?", { lang: "fr", t, mode: "ai" });
    ok(/\d+ degrés/.test(r.text) && !/froid/.test(r.text), `pneus chauds dits froids par l'IA : la mesure (${r.text})`);

    // Communauté : le classement public, jamais la place en course (D-139).
    useAppStore.setState({ aiCoachEnabled: true });
    const me = d.standings.find((s) => s.is_player)!;
    d.session!.track = "Sebring 12h";
    me.vehicle_class = "LMP2_ELMS";
    me.best_lap_time = 214.3;
    sent.length = 0;
    // Question simple : chiffres exacts de l'app, même avec l'IA.
    const simple: [string, RegExp][] = [
      ["je suis combien dans la communauté ?", /42.*310.*4[.,]1/],
      ["qui est premier de la communauté ici ?", /Jean Dupont.*Oreca 07/],
      ["quelle voiture est la plus rapide dans la communauté ?", /Oreca 07/],
      ["combien de pilotes dans la communauté ?", /310/],
      ["le meilleur temps GT3 de la communauté ?", /GT3.*Sebring|Sebring.*GT3/],
    ];
    for (const [q, want] of simple) {
      r = await askEngineer(q, { lang: "fr", t });
      ok(r.via === "local" && want.test(r.text), `« ${q} » : ${r.text}`);
    }
    ok(sent.length === 0, "… sans appel à l'IA");
    // Question ouverte : l'IA, avec le classement ; un rang faux n'est jamais dit.
    reply = "Tu es 42e sur 310 dans la communauté.";
    r = await askEngineer("comment me rapprocher des meilleurs de la communauté ?", { lang: "fr", t });
    eq([r.via, r.text], ["ai", reply], "question ouverte : l'IA");
    ok(sent.length === 1 && !/fuel|tyre/i.test(sent[0].split("## Community")[1]) && sent[0].includes("rank 42 of 310") && sent[0].includes("Jean Dupont") && sent[0].includes("community leaderboard. Use only"), "… avec le classement, les premiers et la consigne");
    for (const bad of ["Tu es 7e sur 310 dans la communauté.", "Tu es 2e."]) {
      reply = bad;
      r = await askEngineer("comment me rapprocher des meilleurs de la communauté ?", { lang: "fr", t });
      ok(/42/.test(r.text) && !r.text.includes(bad), `rang faux « ${bad} » : le vrai est dit (${r.text})`);
    }
    online = false;
    me.best_lap_time = 214.2;
    useAppStore.setState({ aiCoachEnabled: true });
    sent.length = 0;
    r = await askEngineer("qui est premier de la communauté ici ?", { lang: "fr", t });
    ok(r.via === "local" && /communauté/.test(r.text) && !sent.length, `serveur injoignable : dit, l'IA n'invente pas (${r.text})`);
    online = true;

    // Banc de dev : modèle choisi sur place, rien de prononcé, étapes rendues.
    useAppStore.setState({ aiCoachEnabled: false });
    app.spoken.length = 0;
    let steps: AskDebug = {};
    reply = `Freine fort en ligne droite. ${WRONG.fr}`;
    r = await askEngineer("comment chauffer mes pneus ?", { lang: "fr", t, dryRun: true, silent: true, target, debug: (x) => (steps = { ...steps, ...x }) });
    eq([r.via, r.text], ["ai", "Freine fort en ligne droite."], "banc : l'IA choisie répond, Coach IA coupé ou non");
    ok(steps.knowledge === true && steps.raw === reply && !!steps.fault?.startsWith("myth") && !!steps.context, "banc : réponse brute, défaut et données rendus");
    eq(app.spoken.length, 0, "banc : rien de prononcé");
    reply = "Je n'ai pas bien saisi. Tu peux répéter ?";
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

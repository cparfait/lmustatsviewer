/**
 * Suite « contrôle des réponses de l'IA avant la radio » : prémisse fausse, formule
 * « d'après mes données », unité demandée, négations contraires aux faits, longueur
 * en roulant. Pur (`src/lib/ai/voiceGuard.ts`).
 */

import { section, ok, eq } from "../assert";
import {
  causeAsked,
  checkVoiceAnswer,
  contradictionIn,
  factsFrom,
  metaIn,
  repairVoiceAnswer,
  RADIO_MAX_WORDS,
  startsWithYes,
  stripMeta,
  trimToWords,
  unitMismatch,
} from "@/lib/ai/voiceGuard";
import { safetyIntentOf } from "@/lib/engineer/safetyTopic";
import { normalize } from "@/lib/engineer/router";

/** Contexte type, au format de `live-context.ts`. */
const CAR = [
  "## Car",
  "Speed 210 km/h · gear 5 · 7800 rpm · water 88°C · oil 102°C",
  "Tyre rubber remaining: FL 82% FR 80% RL 85% RR 84%",
  "Tyre temp (carcass): FL 84°C FR 86°C RL 80°C RR 81°C",
  "Tyre pressure: FL 1.80bar FR 1.81bar RL 1.75bar RR 1.76bar",
].join("\n");
const DAMAGED = `${CAR}\nDamage: 12%`;
const PENALTY = `${CAR}\n\n## Pending penalties\ndrive-through ×1`;
const COLD = CAR.replace("FL 84°C FR 86°C RL 80°C RR 81°C", "FL 48°C FR 50°C RL 45°C RR 46°C");
const GAPS = `${CAR}\nGap to leader: 12.345s · Gap to car ahead: 1.234s\nLaps remaining 14`;

export function run(): void {
  section("Contrôle IA : faits lus dans le contexte");
  const f = factsFrom(DAMAGED);
  eq(f.damagePct, 12, "dégâts lus");
  eq(factsFrom(CAR).damagePct, 0, "voiture lue sans ligne Damage : 0");
  eq(factsFrom("").damagePct, null, "rien de lu : inconnu");
  eq(factsFrom(PENALTY).penaltyPending, true, "pénalité en attente lue");
  eq(factsFrom(CAR).tyreTempsC, [84, 86, 80, 81], "carcasse des 4 pneus");

  section("Contrôle IA : prémisse fausse");
  eq(causeAsked("C'est à cause des pneus ?"), "tyres", "cause demandée (fr)");
  eq(causeAsked("j'ai perdu à cause du trafic ?"), "traffic", "cause demandée, dictée (fr)");
  eq(causeAsked("Is it the tyres?"), "tyres", "forme courte (en)");
  eq(causeAsked("Did I lose time because of traffic?"), "traffic", "cause demandée (en)");
  eq(causeAsked("C'est le bon moment pour changer les pneus ?"), null, "pas une question de cause");
  ok(startsWithYes("Oui, c'est le trafic.", "fr") && startsWithYes("Yeah, traffic cost you.", "en"), "oui (fr, en)");
  ok(startsWithYes("Sí, fue el tráfico.", "es") && !startsWithYes("Si tu pousses, ça passe.", "fr"), "« sí » espagnol, « si » français non");
  eq(
    checkVoiceAnswer({ answer: "Oui, c'est le trafic qui t'a coûté.", sources: CAR, question: "j'ai perdu à cause du trafic ?", lang: "fr" })?.reason,
    "premise",
    "oui sans fait du trafic : écarté",
  );
  eq(
    repairVoiceAnswer({ answer: "Oui, c'est le trafic. Ton rythme reste bon.", sources: CAR, question: "c'est à cause du trafic ?", lang: "fr" }),
    "Ton rythme reste bon.",
    "la confirmation est retirée, le reste est dit",
  );
  eq(
    repairVoiceAnswer({ answer: "Yes. It was the traffic in sector two.", sources: CAR, question: "Is it because of traffic?", lang: "en" }),
    null,
    "« Yes. » seul + phrase de confirmation : tout retiré, repli (en)",
  );
  eq(
    checkVoiceAnswer({ answer: "Oui, tu as pris du trafic au secteur 2.", sources: `${CAR}\nTraffic: 2 lapped cars ahead`, question: "c'est à cause du trafic ?", lang: "fr" }),
    null,
    "trafic dans le contexte : le oui passe",
  );
  eq(
    checkVoiceAnswer({ answer: "Oui, tes pneus sont froids.", sources: COLD, question: "c'est à cause des pneus ?", lang: "fr" }),
    null,
    "pneus froids mesurés : le oui passe",
  );
  eq(
    checkVoiceAnswer({ answer: "Non, tes pneus vont bien.", sources: CAR, question: "c'est à cause des pneus ?", lang: "fr" }),
    null,
    "un non n'est pas une prémisse confirmée",
  );

  section("Contrôle IA : formule « d'après mes données »");
  ok(metaIn("D'après mes données, tu as 14 tours.") && metaIn("According to the data, you're fine."), "formule détectée (fr, en)");
  ok(metaIn("Según los datos, vas bien.") && metaIn("Laut den Daten passt es.") && metaIn("Secondo i dati va bene.") && metaIn("Segundo os dados, está tudo bem."), "formule détectée (es, de, it, pt)");
  ok(!metaIn("Tu as 14 tours d'essence.") && !metaIn("You have 14 laps of fuel."), "phrase normale : rien");
  eq(stripMeta("D'après mes données, tu as 14 tours."), "Tu as 14 tours.", "formule de tête retirée (fr)");
  eq(stripMeta("You have 14 laps left, according to the data."), "You have 14 laps left.", "formule de fin retirée (en)");
  eq(stripMeta("Je ne vois rien dans mes données sur les freins."), null, "formule au milieu : phrase retirée");
  eq(
    repairVoiceAnswer({ answer: "D'après mes données, il te reste 14 tours.", sources: GAPS, question: "combien de tours ?", lang: "fr" }),
    "Il te reste 14 tours.",
    "réponse retouchée, pas écartée",
  );
  eq(
    repairVoiceAnswer({ answer: "I don't see that in my data.", sources: GAPS, question: "brake wear?", lang: "en" }),
    "I don't see that.",
    "formule de fin retirée, l'aveu reste",
  );

  section("Contrôle IA : unité demandée");
  eq(unitMismatch("Tu as 14 tours d'avance.", "Quel écart en temps avec la voiture devant ?"), "time", "temps demandé, réponse en tours (fr)");
  eq(unitMismatch("You're 1.2 seconds behind.", "What's the time gap to the car ahead?"), null, "temps demandé, réponse en temps (en)");
  eq(unitMismatch("1,2 s devant.", "combien de secondes devant ?"), null, "secondes abrégées : passe");
  eq(unitMismatch("Je ne l'ai pas.", "combien de secondes devant ?"), null, "pas de chiffre : pas d'unité à juger");
  eq(unitMismatch("12 seconds to the leader.", "How many laps to the leader?"), "laps", "tours demandés, réponse en temps (en)");
  eq(unitMismatch("Il reste 14 tours.", "combien de tours il reste ?"), null, "tours demandés, tours donnés");
  eq(
    repairVoiceAnswer({ answer: "Tu as 14 tours.", sources: GAPS, question: "combien de secondes devant ?", lang: "fr" }),
    null,
    "unité fausse : repli « en temps ou en tours ? »",
  );

  section("Contrôle IA : négations contraires aux faits");
  eq(contradictionIn("Tu n'as pas de dégâts, continue.", factsFrom(DAMAGED)), "damage", "« pas de dégâts » avec 12 % (fr)");
  eq(contradictionIn("No damage, keep pushing.", factsFrom(DAMAGED)), "damage", "« no damage » avec 12 % (en)");
  eq(contradictionIn("No damage, keep pushing.", factsFrom(CAR)), null, "sans dégâts : juste");
  eq(contradictionIn("Pas de pénalité pour l'instant.", factsFrom(PENALTY)), "penalty", "« pas de pénalité » avec pénalité en attente");
  eq(contradictionIn("No penalty for now.", factsFrom(CAR)), null, "sans pénalité : juste");
  eq(contradictionIn("Tes pneus sont froids, attention.", factsFrom(CAR)), "tyresCold", "pneus « froids » à 80 °C et plus");
  eq(contradictionIn("Your tyres are cold, careful.", factsFrom(COLD)), null, "pneus froids mesurés : juste");
  eq(contradictionIn("Your tyres are overheating.", factsFrom(COLD)), "tyresHot", "« surchauffe » à moins de 70 °C (en)");
  eq(
    repairVoiceAnswer({ answer: "Pas de dégâts. Tu as 14 tours d'essence.", sources: `${DAMAGED}\nLaps remaining 14`, question: "la voiture va bien ?", lang: "fr" }),
    "Tu as 14 tours d'essence.",
    "la phrase fausse est retirée, le reste dit",
  );
  // Sujet de sécurité : tout écarté → l'appelant dit le bilan local (safetyTopic), jamais rien.
  eq(
    repairVoiceAnswer({ answer: "Non, tu n'as pas de dégâts.", sources: DAMAGED, question: "j'ai des dégâts ?", lang: "fr" }),
    null,
    "dégâts niés : rien de sain, le bilan local prend le relais",
  );
  eq(safetyIntentOf(normalize("j'ai des dégâts ?", "fr")), "damage", "… car la question est un sujet de sécurité");
  eq(safetyIntentOf(normalize("did I get a penalty?", "en")), "penaltyStatus", "pénalité : sujet de sécurité (en)");

  section("Contrôle IA : longueur en roulant");
  const short = "Reste dehors, tes pneus tiennent.";
  eq(trimToWords(short), short, "réponse courte intacte");
  const s1 = "Reste dehors encore trois tours, tes pneus tiennent et la voiture devant perd du temps dans le dernier secteur.";
  const long = `${s1} ${s1} ${s1} ${s1} Et la pluie arrive peut-être.`;
  const cut = trimToWords(long);
  ok(cut.split(/\s+/).length <= RADIO_MAX_WORDS, "coupée sous la limite");
  ok(/[.!?]$/.test(cut) && long.startsWith(cut), "coupée à une phrase complète");
  eq(trimToWords(long, 1000), long, "mode détaillé (limite large) : intacte");
  const run = Array.from({ length: 80 }, (_, i) => (i === 30 ? "mot," : "mot")).join(" ");
  eq(trimToWords(run).split(/\s+/).length, 31, "phrase unique trop longue : coupée à la dernière virgule");
}

/** Accord des nombres en russe et en polonais, à l'écran et à la voix (D-85). */
import { agreeCounts } from "@/lib/slavicAgreement";
import { normalizeForTts } from "@/lib/voice";
import { latinize, latinRx } from "@/lib/latinize";
import { eq, ok, section } from "../assert";

export function run(): void {
  section("Russe et polonais : accord des nombres");
  for (const [lang, from, to] of [
    ["ru", "осталось 2 кругов", "осталось 2 круга"],
    ["ru", "осталось 21 кругов", "осталось 21 круг"],
    ["ru", "осталось 12 кругов", "осталось 12 кругов"],
    ["ru", "через 1 минут", "через 1 минуту"],
    ["ru", "около 3 кругов", "около 3 кругов"],
    ["ru", "отрыв 1.5 секунд", "отрыв 1.5 секунды"],
    ["pl", "za 1 okrążeń", "za 1 okrążenie"],
    ["pl", "zostało 3 okrążeń", "zostało 3 okrążenia"],
    ["pl", "zostało 21 okrążeń", "zostało 21 okrążeń"],
    ["pl", "około 2 litry", "około 2 litrów"],
    ["pl", "strata 0.5 sekund", "strata 0.5 sekundy"],
    ["en", "3 laps", "3 laps"],
  ] as const) eq(agreeCounts(from, lang), to, `${lang} : ${from}`);

  eq(agreeCounts("В повороте 2 машина скользит", "ru"), "В повороте 2 машина скользит", "ru : numéro de virage, rien à accorder");
  eq(agreeCounts("W zakręcie 2 samochód się trzyma", "pl"), "W zakręcie 2 samochód się trzyma", "pl : numéro de virage, rien à accorder");

  section("Russe et polonais : ce que la voix reçoit");
  for (const [lang, from, to] of [
    ["ru", "Через 2 минут", "Через две минуты"],
    ["ru", "осталось 22 минут", "осталось двадцать две минуты"],
    ["ru", "через 1 минут", "через одну минуту"],
    ["ru", "через 2 кругов", "через два круга"],
    ["ru", "около 5 кругов", "около пяти кругов"],
    ["pl", "za 2 minut", "za dwie minuty"],
    ["pl", "za 1 okrążeń", "za jedno okrążenie"],
    ["pl", "około 3 okrążeń", "około trzech okrążeń"],
    ["fr", "2 minutes", "2 minutes"],
  ] as const) eq(normalizeForTts(from, lang), to, `${lang} : ${from}`);

  section("Russe et polonais : lettres ramenées au latin");
  eq(latinize("Сколько топлива?"), "skolko topliva?", "cyrillique");
  eq(latinize("żółta łata"), "żółta łata".replace(/ł/g, "l"), "« ł » seul, accents gardés pour le NFD");
  eq(latinize("Déjà 12 tours"), "Déjà 12 tours", "autres langues inchangées");
  ok(latinRx("\\b(шины|шин)\\b").test(latinize("как шины")), "motif écrit en cyrillique, \\b compris");
}

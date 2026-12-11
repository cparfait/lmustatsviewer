/**
 * Suite « conseils locaux » : calculs de `advice.ts` (pousser, rythme, allonger le
 * relais), reconnaissance des questions dans les 6 langues du routeur, et textes
 * dans les 7 langues (3 tournures, mêmes valeurs citées dans chacune).
 */

import { section, eq, ok } from "../assert";
import { paceAdvice, pushAdvice, stintAdvice, tyreLimit, type PushInput } from "@/lib/engineer/advice";
import { route } from "@/lib/engineer/router";
import { splitVariants } from "@/lib/engineer/variants";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";

const base: PushInput = {
  lapsLeft: 20,
  rangeLaps: 25,
  limitedBy: "fuel",
  savePct: null,
  tyres: { wear: [90, 90, 92, 92], perLap: [1, 1, 0.8, 0.8] },
  temps: [90, 90, 88, 88],
  window: [75, 105],
  ahead: null,
  behind: null,
};

export function run(): void {
  section("Conseil « je peux pousser ? »");
  eq(pushAdvice(base), { verdict: "push", toFinish: true, reason: "free", rival: null }, "marges partout : oui, jusqu'à l'arrivée");
  eq(pushAdvice({ ...base, rangeLaps: 20.5 }).verdict, "fuelShort", "0,5 tour d'essence de marge : non");
  eq(pushAdvice({ ...base, rangeLaps: 20.5, limitedBy: "energy" }), { verdict: "fuelShort", marginLaps: 0.5, energy: true }, "limité par l'énergie : dit l'énergie");
  eq(pushAdvice({ ...base, rangeLaps: 21.5 }).verdict, "push", "1,5 tour de marge sur 20 : oui (surplus 0,6 + 3 % × 20)");
  eq(pushAdvice({ ...base, rangeLaps: 10, savePct: 2 }), { verdict: "saveStop", pct: 2 }, "2 % d'économie retirent un arrêt : économiser");
  eq(pushAdvice({ ...base, rangeLaps: 10, savePct: 6 }).verdict, "push", "6 % d'économie : trop cher, on peut pousser");
  eq(pushAdvice({ ...base, rangeLaps: 10 }), { verdict: "push", toFinish: false, reason: "free", rival: null }, "arrêt prévu : oui jusqu'à l'arrêt");
  const worn = { wear: [45, 90, 90, 90], perLap: [1, 1, 1, 1] };
  eq(pushAdvice({ ...base, tyres: worn }), { verdict: "tyresLimit", wheel: "fl", laps: 17, toFinish: true }, "avant gauche à 45 % : ne finira pas en poussant");
  eq(pushAdvice({ ...base, rangeLaps: 10, tyres: worn }).verdict, "push", "le même pneu tient jusqu'à l'arrêt (10 tours)");
  eq(pushAdvice({ ...base, temps: [90, 114, 88, 88] }), { verdict: "tyresHot", wheel: "fr", temp: 114 }, "avant droit à 114 °C : pas tout de suite");
  eq(pushAdvice({ ...base, temps: [90, 108, 88, 88] }).verdict, "push", "108 °C : chaud mais dans la tolérance");
  const behind = { driver: "Durand", gap: 1.2, rate: 0.4, trend: "closing" as const };
  const ahead = { driver: "Martin", gap: 2.5, rate: 0.3, trend: "closing" as const };
  eq(pushAdvice({ ...base, behind }).verdict === "push" && (pushAdvice({ ...base, behind }) as { reason: string }).reason, "defend", "on revient sur moi : défendre");
  eq((pushAdvice({ ...base, ahead }) as { reason: string }).reason, "attack", "je reviens : attaquer");
  eq((pushAdvice({ ...base, ahead, behind }) as { reason: string }).reason, "defend", "les deux : défendre d'abord");
  eq((pushAdvice({ ...base, behind: { ...behind, gap: 6 } }) as { reason: string }).reason, "free", "poursuivant à 6 s : pas une menace");
  eq(pushAdvice({ ...base, rangeLaps: null, lapsLeft: null, tyres: null }).verdict, "unknown", "rien de mesuré : inconnu");

  section("Pneus : tour de la falaise");
  eq(tyreLimit({ wear: [50, 60, 70, 80], perLap: [1, 1, null, 1] }), { wheel: "fl", laps: 25 }, "la roue la plus pressée");
  eq(tyreLimit({ wear: [90, 90, 90, 90], perLap: [null, null, null, null] }), null, "pas d'usure mesurée : pas de limite");

  section("Conseil « mon rythme est bon ? »");
  const cls = [101.0, 101.4, 101.8, 102.2];
  eq(paceAdvice({ last: 100.6, best: 100.4, classPaces: cls }).verdict, "fastest", "plus rapide que toute la classe");
  eq(paceAdvice({ last: 101.2, best: 101.0, classPaces: cls }).verdict, "faster", "mieux que la médiane, pas le plus rapide");
  eq(paceAdvice({ last: 101.5, best: 101.3, classPaces: cls }).verdict, "even", "dans la médiane à ±0,3 s");
  const slower = paceAdvice({ last: 102.5, best: 101.6, classPaces: cls });
  eq(slower, { verdict: "slower", delta: 0.9, faster: 4, of: 5, offBest: 0.9 }, "plus lent : écart à la médiane et au meilleur");
  eq(paceAdvice({ last: 110, best: 101, classPaces: cls }), { verdict: "slowLap", offBest: 9 }, "tour de stand / faute : pas jugé");
  eq(paceAdvice({ last: 101.3, best: 101, classPaces: [] }), { verdict: "ownOnly", offBest: 0.3 }, "seul dans sa classe : comparé à son meilleur");
  eq(paceAdvice({ last: 0, best: 0, classPaces: cls }).verdict, "unknown", "aucun tour : inconnu");
  eq(paceAdvice({ last: 101.2, best: 101.0, classPaces: [101.4, 140] }).verdict, "ownOnly", "un rythme aberrant (tour de stand d'un rival) est écarté");

  section("Conseil « je peux allonger le relais ? »");
  const fresh = { wear: [95, 95, 95, 95], perLap: [1, 1, 1, 1] };
  eq(stintAdvice({ lap: 10, lapsLeft: 15, rangeLaps: 18, limitedBy: "fuel", tyres: fresh }), { verdict: "noStop", marginLaps: 3 }, "finit sans arrêt : rien à allonger");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 20, limitedBy: "fuel", tyres: fresh }), { verdict: "fuel", lastLap: 30, saveLap: null, energy: false }, "20 tours d'autonomie : tour 30, l'économie ne gagne pas un tour entier");
  const s = stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 33, limitedBy: "fuel", tyres: { wear: [95, 95, 95, 95], perLap: [0.5, 0.5, 0.5, 0.5] } });
  eq(s, { verdict: "fuel", lastLap: 43, saveLap: 44, energy: false }, "33 tours d'autonomie, 3 % d'économie : un tour de plus");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "fuel", tyres: { wear: [45, 95, 95, 95], perLap: [1, 1, 1, 1] } }), { verdict: "tyres", lastLap: 30, fuelLap: 35, wheel: "fl" }, "les pneus avant l'essence");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "energy", tyres: null }).verdict === "fuel" && (stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: 25, limitedBy: "energy", tyres: null }) as { energy: boolean }).energy, true, "énergie : dite comme limite");
  eq(stintAdvice({ lap: 10, lapsLeft: 40, rangeLaps: null, limitedBy: "fuel", tyres: fresh }).verdict, "unknown", "conso inconnue");

  section("Conseils : questions reconnues sans IA (6 langues)");
  const cases: [string, string, string][] = [
    ["je peux pousser ?", "fr", "canPush"],
    ["est-ce que je peux attaquer maintenant", "fr", "canPush"],
    ["tu penses que je peux pousser ?", "fr", "canPush"],
    ["mon rythme est bon ?", "fr", "paceVerdict"],
    ["est-ce que je suis rapide", "fr", "paceVerdict"],
    ["je peux allonger le relais ?", "fr", "extendStint"],
    ["je peux rester dehors plus longtemps", "fr", "extendStint"],
    ["can I push?", "en", "canPush"],
    ["should I push now", "en", "canPush"],
    ["is my pace good", "en", "paceVerdict"],
    ["am I fast enough", "en", "paceVerdict"],
    ["can I extend the stint", "en", "extendStint"],
    ["how long can I stay out", "en", "extendStint"],
    ["¿puedo apretar?", "es", "canPush"],
    ["¿mi ritmo es bueno?", "es", "paceVerdict"],
    ["¿puedo alargar el stint?", "es", "extendStint"],
    ["kann ich pushen", "de", "canPush"],
    ["ist mein Tempo gut", "de", "paceVerdict"],
    ["kann ich den Stint verlängern", "de", "extendStint"],
    ["posso spingere?", "it", "canPush"],
    ["il mio passo è buono?", "it", "paceVerdict"],
    ["posso allungare lo stint?", "it", "extendStint"],
    ["posso acelerar?", "pt", "canPush"],
    ["meu ritmo está bom?", "pt", "paceVerdict"],
    ["posso esticar o stint?", "pt", "extendStint"],
  ];
  for (const [q, lang, want] of cases) eq(route(q, lang).intent, want, `${lang} « ${q} »`);
  eq(route("mon dernier tour", "fr").intent, "pace", "« mon dernier tour » reste une lecture du chrono");
  eq(route("je reste dehors", "fr").intent, "stayOut", "« je reste dehors » reste un ordre");

  section("Conseils : textes (7 langues, 3 tournures, mêmes valeurs)");
  const bundles = { fr, en, es, de, it, pt, "pt-PT": ptPT } as unknown as Record<string, { live: Record<string, string> }>;
  const keys = Object.keys((fr as unknown as { live: Record<string, string> }).live).filter((k) => /^sp(Push|Pace|Stint)/.test(k));
  ok(keys.length === 26, `26 phrases de conseil (${keys.length})`);
  const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");
  for (const [lang, b] of Object.entries(bundles)) {
    for (const k of keys) {
      const txt = b.live[k];
      ok(typeof txt === "string" && txt.length > 0, `${lang}.${k} présent`);
      if (typeof txt !== "string") continue;
      const v = splitVariants(txt);
      const fragment = k === "spPaceOffBest" || k === "spStintSave";
      ok(fragment ? v.length === 1 : v.length === 3, `${lang}.${k} : ${fragment ? "1 fragment" : "3 tournures"} (${v.length})`);
      const want = vars(splitVariants(fr.live[k as keyof typeof fr.live] as string)[0]);
      ok(v.every((x) => vars(x) === want), `${lang}.${k} : chaque tournure cite ${want || "rien"}`);
    }
  }
}

/**
 * Suite « commandes libres » : chaque exemple affiché dans la modale des
 * commandes (section « Aussi compris en langage libre ») doit être compris par
 * le routeur, dans chaque langue, et tomber sur une intention de sa ligne.
 */

import { section, ok, eq } from "../assert";
import { route } from "@/lib/engineer/router";
import { FREE_COMMANDS, splitExamples } from "@/lib/engineer/freeCommands";
import { noOrWrong } from "@/lib/engineer/commandPick";
import fr from "@/i18n/fr";
import en from "@/i18n/en";
import es from "@/i18n/es";
import de from "@/i18n/de";
import it from "@/i18n/it";
import pt from "@/i18n/pt";
import ptPT from "@/i18n/pt-PT";
import ru from "@/i18n/ru";
import pl from "@/i18n/pl";

export function run() {
  section("Commandes libres — exemples de la modale compris par le routeur");
  const bundles = { fr, en, es, de, it, pt, "pt-PT": ptPT, ru, pl } as unknown as Record<string, { config: Record<string, string> }>;
  for (const [lang, b] of Object.entries(bundles)) {
    for (const c of FREE_COMMANDS) {
      const label = b.config[`spotterFree${c.key}`];
      const raw = b.config[`spotterFree${c.key}Ex`];
      ok(!!label && !!raw, `${lang} : libellé et exemples de ${c.key}`);
      for (const ex of splitExamples(raw ?? "")) {
        const r = route(ex, lang);
        // Sans question en attente (la modale montre l'usage courant).
        const intent = noOrWrong(r.intent, r.candidates, false);
        const good = !!intent && c.accepts(intent) && (r.intent !== "watch" || !!r.watch);
        ok(good, `${lang} « ${ex} » → ${c.key} (reçu : ${intent ?? `aucune, devinée ${r.guess}`})`);
      }
    }
  }

  section("« C'est faux » : non si une réponse est attendue, sinon note de l'annonce");
  const wrong: [string, string][] = [["c'est faux", "fr"], ["wrong", "en"], ["falsch", "de"], ["sbagliato", "it"], ["errado", "pt"]];
  for (const [q, l] of wrong) {
    const r = route(q, l);
    eq(noOrWrong(r.intent, r.candidates, true), "no", `${l} « ${q} » + question en attente → non`);
    eq(noOrWrong(r.intent, r.candidates, false), "rateWrong", `${l} « ${q} » sans question → note « fausse »`);
  }
  const plain = route("non", "fr");
  eq(noOrWrong(plain.intent, plain.candidates, false), "no", "« non » seul reste un non");
}

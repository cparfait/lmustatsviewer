/**
 * « Je rentre ou je reste dehors ? », « box or stay out? » (module pur).
 *
 * La question cite les deux choix : lue comme une commande, elle valait « on reste
 * dehors » (rappels d'arrêt muets cinq tours) ou « je rentre » (rappels muets deux
 * tours). Le pilote demande, il ne décide pas (audit du 28/12, R-2).
 *
 * Le texte est déjà normalisé (`router.normalize` : minuscules, sans accents, russe et
 * polonais en lettres latines).
 */

import { latinRx } from "@/lib/latinize";

interface Choice {
  or: RegExp;
  box: RegExp;
  stay: RegExp;
}

const CHOICE: Record<string, Choice> = {
  fr: { or: / ou /, box: / (rentre|rentrer|rentres|box|boxe|boxer|stands?|arrete|arreter|pit) /, stay: / (reste|rester|dehors|continue|continuer) / },
  en: { or: / or /, box: / (box|pit|come in|stop) /, stay: / (stay|staying|out|keep going|carry on|continue) / },
  es: { or: / [ou] /, box: / (entro|entrar|entramos|paro|parar|boxes|box) /, stay: / (quedo|quedarme|quedamos|fuera|sigo|seguir) / },
  de: { or: / oder /, box: / (box|boxen|rein|reinkommen|reinfahren|stoppen) /, stay: / (draussen|bleiben|bleibe|weiterfahren) / },
  it: { or: / o /, box: / (rientro|rientrare|rientriamo|fermo|fermarmi|box|entro) /, stay: / (resto|restare|restiamo|rimango|fuori|continuo) / },
  pt: { or: / ou /, box: / (entro|entrar|paro|parar|box|boxes) /, stay: / (fico|ficar|fora|continuo|sigo) / },
  ru: { or: latinRx(" (или|либо) "), box: latinRx(" (заезжа\\w+|заехать|бокс\\w*|пит\\w*) "), stay: latinRx(" (оста\\w+|трасс\\w+|дальше) ") },
  pl: { or: / (czy|lub|albo) /, box: / (zjezdza\w*|zjechac|boks\w*|pit) /, stay: / (zosta\w+|torze|dalej) / },
  nl: { or: / of /, box: / (binnen|box|boxen|pit|pitten|stop|stoppen) /, stay: / (buiten|blijf|blijven|doorrijden|door) / },
};

/** « Je rentre ou pas ? » : le second choix tient en un mot. */
const NOT = /^ (pas|non|not|no|nicht|nein|nao|net|nie|nee|niet) $/;

/** « Les stands sont ouverts ou pas ? » demande l'état de la voie, pas s'il faut rentrer. */
const OPEN_CLOSED =
  / (?:ouverte?s?|fermee?s?|open(?:ed)?|closed|abiert[oa]s?|cerrad[oa]s?|offen|geoffnet|geschlossen|(?:box|boxen|boxengasse) zu|apert[oaie]|chius[oaie]|abert[oa]s?|fechad[oa]s?|otkryt\w*|zakryt\w*|otwart\w*|zamkniet\w*|dicht|gesloten) /;

export function asksBoxOrStay(norm: string, lang: string): boolean {
  const c = CHOICE[(lang || "en").slice(0, 2).toLowerCase()] ?? CHOICE.en;
  const n = ` ${norm.trim()} `;
  if (n.trim().split(" ").length > 12 || OPEN_CLOSED.test(n)) return false;
  const m = c.or.exec(n);
  if (!m) return false;
  const a = n.slice(0, m.index + 1);
  const b = n.slice(m.index + m[0].length - 1);
  return (c.box.test(a) && (c.stay.test(b) || NOT.test(b))) || (c.stay.test(a) && c.box.test(b));
}

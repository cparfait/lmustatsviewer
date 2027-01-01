/**
 * Idées fausses qu'un modèle répète à la radio (module pur), D-138. Seulement pour les
 * questions générales : là, aucune mesure ne vient contredire la réponse.
 *
 *  - « augmente la pression pour chauffer les pneus » : contraire à la fiche de réglage
 *    (`SETUP_DOCTRINE_TEXT`) ;
 *  - autre championnat (F1, IndyCar, MotoGP, rallye…) et ce qui n'existe que là-bas (DRS, pneus
 *    intermédiaires) : pas dans LMU. La règle est dans la consigne (LMU et l'endurance, rien
 *    d'autre) ; cette liste n'est qu'un filet, elle ne sera jamais complète. « Pas de DRS ici » et « je ne parle que de LMU » restent permis.
 *
 * Phrase déjà en minuscules, sans accents, russe en lettres latines.
 */

/** Changer la pression : le verbe d'abord, ou après en allemand et en néerlandais. */
const PRESSURE =
  /\b(?:(?:augment|mont|hauss|baiss|redui|dimin|increas|rais|lower|reduc|drop|aument|sub[aei]|baj|reduz|alz|abbass|ridu|baix|zwieksz|podni|podno|obniz|zmniejsz|povys|povysh|uvelich|podnim|sniz|ponizh|umensh)\w*|plus|moins|more|less|higher|mas|menos|piu|meno|mais|wyzsz\w*|nizsz\w*|wiecej|mniej|bolshe|menshe|vyshe|nizhe)\b.{0,25}?\b(?:pression\w*|pressure\w*|presion\w*|pressao|pressoes|cisnien\w*|davleni\w*)|\b(?:reifen|luft)?druck\w*\b.{0,40}\b(?:erhoh|senk|reduzier)\w*|\b(?:erhoh|senk|reduzier|mehr|weniger|hoher|niedriger)\w*\b.{0,25}?\b(?:reifen|luft)?druck|\b(?:banden)?(?:druk|spanning)\b.{0,40}\b(?:verho|verla)g\w*|\b(?:verhoo?g|verlaa?g|meer|minder|hogere|lagere)\w*\b.{0,25}?\b(?:banden)?(?:druk|spanning)\b/;
/** Pression sur la pédale : appuyer plus fort chauffe bien freins et pneus. */
const PEDAL = /\b(?:pedal\w*|frein\w*|brak\w*|fren\w*|brems\w*|frei[oa]\w*|trav\w*|rem\w*|hamul\w*|tormoz\w*)\b/;
const HEAT =
  /\b(?:chauff|rechauff|chaleur|temperat|refroid|warm|heat|hott?er|cool|calent|calor|enfri|erwarm|aufwarm|aufheiz|hitz|kuhl|abkuhl|scald|raffredd|aquec|esfri|arrefec|opwarm|afkoel|koel|rozgrz|nagrz|grza|ciepl|chlodz|schlodz|progre|nagre|razogre|tepl|okhla|okhlad)\w*/;
const NEGATED = /\b(?:ne|not|no|pas|aucun\w*|doesn't|don't|nicht|kein\w*|non|nessun\w*|nao|sem|niet|geen|nie|brak|net)\b|\bn'/;
/** Autre championnat. WEC, ELMS et IMSA sont dans LMU. */
const ELSEWHERE = /\b(?:f ?-?1|formul(?:a|e|y|u)[ -]?(?:1|one|uno|un|um)|formel[ -]?(?:1|eins)|formul(?:a|e) ?[23]|indy ?car|indy|moto ?gp|wrc|rall[yi]e?|dtm|superbike\w*|nascar cup)\b/;
/** Équipement d'ailleurs, jamais dans LMU : même si la question en parle, seule une négation passe. */
const NOT_HERE =
  /\b(?:drs|push to pass|intermediates|inters|tussenband\w*)\b|\b(?:pneus?|gommes?|tyres?|tires?|neumaticos?|gomme|reifen|banden|opon\w*|shin\w*|rezin\w*)\b.{0,12}\b(?:intermedi\w*|przejsciow\w*|promezhutochn\w*)|\b(?:intermediate|przejsciow\w*|promezhutochn\w*) (?:tyre|tire|reifen|opon|shin|rezin)/;

export function mythIn(plainSentence: string, plainQuestion = "", lang = ""): boolean {
  // « No » portugais = « dans le », pas une négation.
  const s = lang.toLowerCase().startsWith("pt") ? plainSentence.replace(/\bno\b/g, "em") : plainSentence;
  if (NEGATED.test(s)) return false;
  if (NOT_HERE.test(s)) return true;
  // Question sur la F1 ramenée au jeu : « la F1, demande à un autre, moi c'est LMU ».
  if (ELSEWHERE.test(s)) return !(ELSEWHERE.test(plainQuestion) && /\b(?:lmu|le mans)\b/.test(s));
  return PRESSURE.test(s) && HEAT.test(s) && !PEDAL.test(s);
}

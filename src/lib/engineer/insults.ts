/**
 * Easter egg « insultes » : un juron adressé à l'ingénieur (radio ou test de la
 * Config) déclenche une réponse amusée avec le prénom radio du pilote, dite en voix
 * locale (Piper) — jamais l'IA ni la voix en ligne, donc aucun coût.
 *
 * Détection : mots entiers sur le texte normalisé (minuscules, sans accents), pour
 * ne pas confondre « con » et « contrôle ». Une liste de jurons anglais courants
 * est reconnue dans toutes les langues. Les autres entrées dépendent de la langue
 * (« con » veut dire « avec » en espagnol et en italien).
 */

const EN = [
  "fuck", "fuk", "fuick", "fucking", "shit", "asshole", "bitch", "bastard", "wtf", "shut up",
  "stupid", "idiot", "moron", "dumbass",
];

const BY_LANG: Record<string, string[]> = {
  fr: [
    "putain", "merde", "con", "conne", "connard", "connasse", "encule", "enculer", "salope", "salaud", "pute",
    "fdp", "fils de pute", "ta mere", "nique", "niquer", "batard", "abruti", "debile", "cretin", "ta gueule", "ferme la",
    "pd", "p d", "pe de", "pede", "tarlouze", "tapette", "trou du cul", "trou de cul", "trouduc",
    "couillon", "gros con", "sac a merde", "enfoire", "ordure", "sous merde",
  ],
  en: [
    "arsehole", "ass hole", "piece of shit", "son of a bitch", "dickhead", "shithead", "wanker",
    "twat", "prick", "faggot",
  ],
  es: [
    "puta", "puto", "mierda", "joder", "gilipollas", "cabron", "imbecil", "idiota", "estupido",
    "tu madre", "callate", "pendejo", "maricon", "marica", "hijo de puta", "pedazo de mierda",
    "mamon", "subnormal", "culero",
  ],
  de: [
    "scheisse", "scheiss", "arschloch", "fick", "ficken", "wichser", "hurensohn", "blodmann",
    "vollidiot", "halt die klappe", "halts maul", "depp", "schwuchtel", "drecksack",
    "scheisskerl", "du sack", "halt die fresse", "mistkerl",
  ],
  it: [
    "cazzo", "merda", "stronzo", "vaffanculo", "fanculo", "coglione", "puttana", "idiota",
    "stupido", "imbecille", "tua madre", "stai zitto", "frocio", "finocchio", "testa di cazzo",
    "pezzo di merda", "figlio di puttana", "bastardo", "rompicoglioni",
  ],
  // « cala a boca » n'y est pas : c'est la commande « silence » du routeur.
  pt: [
    "porra", "caralho", "merda", "puta", "puta que pariu", "pqp", "filho da puta", "fdp", "foda",
    "foda se", "vai se foder", "vai se fuder", "vsf", "vai tomar no cu", "vtnc", "cu", "cuzao",
    "arrombado", "desgracado", "babaca", "otario", "imbecil", "idiota", "estupido", "viado",
    "sua mae", "pedaco de merda", "corno", "bosta",
  ],
};

/** Texte comparable : minuscules, sans accents, ponctuation → espaces. */
function plain(s: string): string {
  return ` ${s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

function swearWords(lang: string): string[] {
  // Expressions les plus longues d'abord (« fils de pute » avant « pute »).
  return [...EN, ...(BY_LANG[lang.slice(0, 2).toLowerCase()] ?? [])].sort((a, b) => b.length - a.length);
}

/** La phrase contient un juron (mot ou expression entière) dans `lang` ou en anglais. */
export function isInsult(text: string, lang: string): boolean {
  const p = plain(text);
  if (p.trim() === "") return false;
  return swearWords(lang).some((w) => p.includes(` ${w} `));
}

/** La phrase sans ses jurons (texte simplifié : minuscules, sans accents). */
export function withoutInsults(text: string, lang: string): string {
  let p = plain(text);
  for (const w of swearWords(lang)) {
    while (p.includes(` ${w} `)) p = p.replace(` ${w} `, " ");
  }
  return p.trim();
}

/**
 * Il reste une vraie demande une fois les jurons retirés : au moins deux mots de
 * plus de deux lettres (« mais donne-moi les pneus » oui ; « ta mère la pute » non).
 */
export function hasRequest(rest: string): boolean {
  return rest.split(" ").filter((w) => w.length > 2).length >= 2;
}

/** Insultes d'affilée (sans autre question entre deux, moins de 2 min d'écart). */
const STREAK_MS = 120_000;
let streak = 0;
let lastAt = 0;

/** Compte une insulte et renvoie le rang dans la série (1, 2, 3…). */
export function countInsult(now = Date.now()): number {
  streak = now - lastAt <= STREAK_MS ? streak + 1 : 1;
  lastAt = now;
  return streak;
}

/** Une vraie question remet la série à zéro. */
export function resetInsults(): void {
  streak = 0;
  lastAt = 0;
}

/** Rang (dans la série) où l'ingénieur lance son avertissement, une seule fois. */
export const INSULT_WARN_AT = 5;

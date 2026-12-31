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

import { latinize } from "@/lib/latinize";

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
  // « Заткнись », « zamknij się » n'y sont pas : ce sont des demandes de silence. « Тупой »,
  // « głupi » seuls non plus (« тупой поворот ») : il faut qu'ils visent l'ingénieur.
  ru: [
    "бля", "блять", "блядь", "бляди", "сука", "суки", "сучка", "сукин сын", "хуй", "хуя", "хуйня", "хуйню", "хуево", "нахуй", "на хуй", "похуй", "хуесос",
    "пизда", "пиздец", "пиздобол", "пошел ты", "иди нахер", "иди в жопу", "иди к черту", "нахер", "жопа", "ебать", "ебаный", "ебаная", "ебанный", "ебанат", "ебало", "заебал", "заебала", "долбоеб", "долбаеб", "уебок", "уебище",
    "мудак", "мудила", "гандон", "пидор", "пидорас", "пидарас", "говно", "говнюк", "дерьмо", "идиот", "идиоты", "дебил", "кретин", "придурок", "дурак", "козел", "урод", "ублюдок", "мразь", "тварь",
    "лох", "чмо", "ты тупой", "ты тупая", "тупица", "твою мать", "мать твою", "заткни пасть", "завали ебало", "завали хлебало",
  ].map(latinize),
  pl: [
    "kurwa", "kurwy", "kurwo", "kurwe", "kurwa mac", "chuj", "chuju", "chuja", "chujowy", "chujowo", "spierdalaj", "wypierdalaj", "pierdol sie", "odpierdol sie", "pierdolony", "pierdolona", "pierdole", "popierdolony",
    "jebany", "jebana", "jebac", "jebac cie", "zjeb", "zjebie", "zjebany", "pojeb", "pojebie", "pojebany", "skurwysyn", "skurwysynu", "skurwiel", "sukinsyn", "sukinsynu", "pizda", "pizdo", "cipa", "cipo",
    "dupek", "dupku", "gowno", "gnoju", "cwel", "cwelu", "debil", "debilu", "idiota", "idioto", "kretyn", "kretynie", "kretynko", "imbecyl", "glupek", "glupku", "palant", "palancie", "frajer", "frajerze", "matole",
    "dupa wolowa", "ty glupi", "jestes glupi", "jestes glupia", "twoja stara", "twoja matka", "szmato", "zamknij ryj", "zamknij morde", "stul pysk", "stul ryj",
  ],
  // « Hou je mond », « kop dicht » n'y sont pas : ce sont des demandes de silence. « Naar de
  // kloten » parle de la voiture, « stom » d'une bêtise : il faut que le mot vise l'ingénieur.
  nl: [
    "kut", "kutwijf", "klootzak", "klootzakken", "klojo", "lul", "lulhannes", "eikel", "hoer", "hoerenzoon", "hoerenkind", "slet", "teef", "trut", "mietje", "flikker op", "rot op", "rot toch op", "optiefen", "opgeflikkerd",
    "sodemieter op", "donder op", "loop naar de hel", "val dood", "krijg de tering", "krijg de tyfus", "krijg de klere", "krijg de kanker", "kanker", "kankerlijer", "tering", "teringlijer", "tyfus", "tyfuslijer", "kolere",
    "godverdomme", "godver", "gvd", "gadverdamme", "verdomme", "potverdomme", "nondeju", "sukkel", "idioot", "idioten", "debiel", "mongool", "imbeciel", "achterlijke", "randdebiel", "mafkees", "oelewapper", "onnozelaar",
    "stommeling", "stomkop", "stommerik", "domkop", "domoor", "dwaas", "rotzak", "smeerlap", "schoft", "hufter", "lamzak", "droogkloot", "kloothommel", "je bent dom", "jij bent dom", "wat ben je dom",
    "je moeder", "hou je bek", "houd je bek", "hou je muil", "hou je smoel", "bek dicht", "bek houden",
  ],
};

/** Texte comparable : minuscules, sans accents, ponctuation → espaces. */
function plain(s: string): string {
  return ` ${latinize(s)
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

/** « Ta gueule », « halts maul » : grossier, mais c'est la commande « tais-toi ». */
const SHUT_UP: Record<string, string[]> = {
  fr: ["ta gueule", "ferme la"],
  en: ["shut up", "shut the fuck up"],
  es: ["callate"],
  de: ["halt die klappe", "halts maul", "halt die fresse"],
  it: ["stai zitto"],
  ru: ["заткни пасть", "завали ебало", "завали хлебало"].map(latinize),
  pl: ["zamknij ryj", "zamknij morde", "stul pysk", "stul ryj"],
  nl: ["hou je bek", "houd je bek", "hou je muil", "hou je smoel", "bek dicht", "bek houden"],
};
export function wantsSilence(text: string, lang: string): boolean {
  const p = plain(text);
  return (SHUT_UP[lang.slice(0, 2).toLowerCase()] ?? []).some((w) => p.includes(` ${w} `));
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

/**
 * Nombres néerlandais en toutes lettres et singulier du nom compté après « één » (module
 * pur, appelé par `cloudVoiceSegments.ts`).
 *
 * L'unité passe avant la dizaine, en un seul mot : « vijfentwintig », avec un tréma après
 * « twee » et « drie » (« tweeëntwintig »). Le nombre 1 s'écrit toujours « één » : sans
 * accents, la voix dirait l'article (« een ronde »). « uur », « liter », « meter » et
 * « procent » ne varient pas.
 */

const U = [
  "nul", "één", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen",
  "tien", "elf", "twaalf", "dertien", "veertien", "vijftien", "zestien", "zeventien", "achttien", "negentien",
];
const T = ["", "", "twintig", "dertig", "veertig", "vijftig", "zestig", "zeventig", "tachtig", "negentig"];

export function nl99(n: number): string {
  if (n < 20) return U[n];
  const u = n % 10;
  const t = T[Math.floor(n / 10)];
  if (u === 0) return t;
  return `${u === 1 ? "een" : U[u]}${u === 2 || u === 3 ? "ën" : "en"}${t}`;
}

/** Centaine (1 à 9). */
export function nlHundreds(h: number): string {
  return h === 1 ? "honderd" : `${U[h]}honderd`;
}

/** Noms comptés au pluriel → singulier ; les noms d'unité invariables n'y sont pas. */
const SINGULAR: Record<string, string> = {
  ronden: "ronde",
  rondes: "ronde",
  rondjes: "rondje",
  seconden: "seconde",
  minuten: "minuut",
  uren: "uur",
  tienden: "tiende",
  honderdsten: "honderdste",
  duizendsten: "duizendste",
  graden: "graad",
  liters: "liter",
  meters: "meter",
  plaatsen: "plaats",
  plekken: "plek",
  posities: "positie",
  punten: "punt",
  stops: "stop",
  pitstops: "pitstop",
  stints: "stint",
  straffen: "straf",
  waarschuwingen: "waarschuwing",
  "auto's": "auto",
  banden: "band",
  klikken: "klik",
  keren: "keer",
  wielen: "wiel",
  alarmen: "alarm",
  waarden: "waarde",
};
const PLURAL = new RegExp(`^(\\s+)(${Object.keys(SINGULAR).join("|")})(?![\\p{L}'’-])`, "u");

/** « 1 » est ici une étiquette (« bocht 1 », « P 1 »), pas un compte : le nom qui suit reste tel quel. */
const LABEL_BEFORE = /(?:^|[^\p{L}])(?:bocht|ronde|sector|nummer|auto|stint|band|TC|ABS|P|pee)\s+$/iu;
/** Une durée reste comptée même après une étiquette (« elke ronde 1 seconden »). */
const TIME_UNIT = /^\s+(?:seconden|tienden|honderdsten|duizendsten|minuten)(?!\p{L})/u;

/** Texte qui suit le nombre, au singulier après 1 (« 1 ronden » → « 1 ronde »). */
export function nlNext(prev: string, num: string, next: string): string {
  if (num !== "1" || (LABEL_BEFORE.test(prev) && !TIME_UNIT.test(next))) return next;
  return next.replace(PLURAL, (_m, sp: string, noun: string) => sp + SINGULAR[noun]);
}

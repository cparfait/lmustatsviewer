/**
 * Qui parle : Derek (masculin) ou Nina (féminin). Les phrases de l'ingénieur sont écrites au
 * masculin ; quand Nina parle, celles où l'ingénieur parle de **soi** s'accordent ici, en un seul
 * endroit. Celles qui s'adressent au pilote (« prêt », « готов ») ne changent jamais.
 *
 * Voix en ligne (Allan) : masculin, comme les phrases déjà préparées et payées.
 */
import { cloudVoiceSnapshot } from "@/lib/cloudVoice";
import { ninaSpeaks, voicePersona } from "@/lib/voicePersona";

export function womanSpeaks(lang: string): boolean {
  return voicePersona() === "nina" && !cloudVoiceSnapshot().settings.enabled && ninaSpeaks(lang);
}

/** Tournure au masculin → au féminin. Anglais et néerlandais : rien à accorder. */
const PAIRS: Record<string, [string, string][]> = {
  fr: [
    ["désolé", "désolée"],
    ["pas sûr de moi", "pas sûre de moi"],
    ["je suis ton ingénieur", "je suis ton ingénieure"],
    ["je me suis trompé", "je me suis trompée"],
    ["un con, moi", "une conne, moi"],
  ],
  es: [
    ["no estoy seguro", "no estoy segura"],
    ["soy tu ingeniero", "soy tu ingeniera"],
  ],
  it: [
    ["non ne sono sicuro", "non ne sono sicura"],
    ["non sono riuscito", "non sono riuscita"],
    ["sono il tuo ingegnere", "sono la tua ingegnera"],
    ["coglione io", "cogliona io"],
  ],
  de: [
    ["ich bin dein Ingenieur", "ich bin deine Ingenieurin"],
    ["ich bin dein Renningenieur", "ich bin deine Renningenieurin"],
    ["ich, ein Idiot", "ich, eine Idiotin"],
  ],
  pt: [
    ["sou seu engenheiro", "sou sua engenheira"],
    ["sou o teu engenheiro", "sou a tua engenheira"],
    ["obrigado", "obrigada"],
    ["estou atento", "estou atenta"],
    ["estou sempre atento", "estou sempre atenta"],
  ],
  pl: [
    ["jestem twoim inżynierem wyścigowym", "jestem twoją inżynierką wyścigową"],
    ["jestem twoim inżynierem", "jestem twoją inżynierką"],
    ["zostawiłbym", "zostawiłabym"],
    ["wróciłbym", "wróciłabym"],
    ["założyłbym", "założyłabym"],
    ["dałbym", "dałabym"],
    ["widziałem", "widziałam"],
    ["zmierzyłem", "zmierzyłam"],
    ["zrozumiałem", "zrozumiałam"],
    ["zanotowałem", "zanotowałam"],
    ["zapomniałem", "zapomniałam"],
    ["idiota, ja", "idiotka, ja"],
  ],
  ru: [
    ["понял", "поняла"],
    ["записал", "записала"],
    ["запомнил", "запомнила"],
    ["я забыл", "я забыла"],
    ["я обещал", "я обещала"],
    ["я не видел", "я не видела"],
    ["я бы вернулся", "я бы вернулась"],
    ["я бы оставил", "я бы оставила"],
    ["я бы поставил", "я бы поставила"],
    ["я бы ехал", "я бы ехала"],
    ["я бы ничего не менял", "я бы ничего не меняла"],
    ["я сам", "я сама"],
    ["идиот, я", "идиотка, я"],
  ],
};

const RULES = Object.fromEntries(
  Object.entries(PAIRS).map(([lang, pairs]) => [
    lang,
    pairs.map(([m, f]) => [new RegExp(String.raw`(?<!\p{L})${m}(?!\p{L})`, "giu"), f] as const),
  ]),
);

/** Première lettre comme dans le texte d'origine (« Désolé » → « Désolée »). */
const sameCase = (from: string, to: string) => (from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to);

/** La phrase, dite par une femme. */
export function feminine(text: string, lang: string): string {
  let out = text;
  for (const [rx, f] of RULES[(lang || "en").slice(0, 2).toLowerCase()] ?? []) out = out.replace(rx, (m) => sameCase(m, f));
  return out;
}

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `feminine` sans toucher aux mots insérés (`vars` : note du pilote, nom) : ils ne sont pas de l'ingénieur. */
export function feminineAround(text: string, lang: string, vars: readonly unknown[]): string {
  const kept = vars.filter((v): v is string => typeof v === "string" && v !== text && feminine(v, lang) !== v);
  if (!kept.length) return feminine(text, lang);
  return text
    .split(new RegExp(`(${kept.map(escapeRx).join("|")})`))
    .map((part, i) => (i % 2 ? part : feminine(part, lang)))
    .join("");
}

/**
 * Texte dit par la voix du PC. Voix en ligne activée : la phrase est écrite pour Allan, mais en
 * repli c'est Nina qui la dit si elle est choisie.
 */
export function localGender(text: string, lang: string): string {
  return voicePersona() === "nina" && cloudVoiceSnapshot().settings.enabled && ninaSpeaks(lang) ? feminine(text, lang) : text;
}

/**
 * À ajouter au prompt d'une réponse parlée : vide pour Derek, dont les prompts ne changent pas.
 * Russe et polonais : leurs prompts demandent d'éviter toute forme au passé avec un genre, la
 * consigne le garde et ne dit que le genre à prendre s'il en faut un.
 */
export function speakerBrief(lang: string): string {
  if (!womanSpeaks(lang)) return "";
  const slavic = /^(ru|pl)/i.test(lang);
  return slavic
    ? "\n\nYou are Nina, a woman. Still avoid gendered forms as asked above; if one about yourself cannot be avoided, use the feminine. The driver's gender stays unknown."
    : "\n\nYou are Nina, a woman. Whenever you talk about yourself, use the feminine forms of the language you answer in (adjectives, participles, past tenses). The driver's gender does not change.";
}

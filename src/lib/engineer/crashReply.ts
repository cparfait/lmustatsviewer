/**
 * Réponse du pilote à « Ça va ? La voiture repart ? » (module pur).
 *
 * Après un choc, l'ingénieur pose la question (`vCrashCheck`) ; la réponse est
 * rattachée à elle tant qu'elle est ouverte (`questions.ts`, « crashCheck ») :
 *  - « ça va », « oui », « je repars »… → `ok` : « bien reçu, on repart » ;
 *  - « non », « bof », un symptôme (« ça tire à droite », « l'aileron », « ça vibre »)
 *    → `damage` : l'ingénieur fait le point des dégâts que le jeu connaît ;
 *  - autre chose → null : la phrase suit son chemin habituel (une vraie question).
 * Les négations du dégât (« rien de cassé », « no damage ») valent un « ça va ».
 */

import type { Tr as TFunction } from "@/i18n";
import type { LiveData } from "@/lib/api";
import { aeroDamage, aeroPhrase, damagedSuspensionsOrNull } from "@/lib/lmuRest";
import { latinize } from "@/lib/latinize";
import { VariantPicker } from "./variants";

const picker = new VariantPicker();
/** Une tournure de la phrase (les gabarits en ont plusieurs, séparées par « | »). */
const say = (t: TFunction, key: string, vars?: Record<string, unknown>) => picker.pick(key, String(t(key, vars as never)));

export type CrashReply = "ok" | "damage";

interface Words {
  /** « Rien de cassé » : à tester avant les symptômes. */
  fine: string[];
  /** Symptômes et refus (début de mot). */
  hurt: string[];
  /** Tout va bien. */
  ok: string[];
}

const WORDS: Record<string, Words> = {
  fr: {
    fine: ["rien de", "pas de degat", "pas de casse", "aucun degat", "rien du tout"],
    hurt: ["non", "bof", "tire", "aileron", "fume", "vibre", "casse", "degat", "crev", "direction", "bizarre", "pas bien", "va pas", "touche", "abime", "suspension", "roue", "pneu"],
    ok: ["ca va", "oui", "ok", "d accord", "tout va bien", "je repars", "c est bon", "nickel", "ca roule", "impeccable", "pas de souci", "ca repart", "elle repart"],
  },
  en: {
    fine: ["no damage", "nothing broken", "not broken", "nothing", "no problem", "no worries"],
    hurt: ["no", "nope", "not", "pull", "wing", "smok", "vibrat", "broke", "damage", "puncture", "steering", "weird", "bad", "wheel", "tyre", "tire"],
    ok: ["fine", "ok", "okay", "yes", "yeah", "all good", "im good", "i m good", "good", "no problem", "rolling", "moving"],
  },
  es: {
    fine: ["sin danos", "nada roto", "nada", "sin problema"],
    hurt: ["no", "tira", "aleron", "humo", "vibra", "roto", "dano", "pinchazo", "direccion", "mal", "rueda", "neumatico"],
    ok: ["bien", "si", "vale", "todo bien", "estoy bien", "ok", "sigo"],
  },
  de: {
    fine: ["kein schaden", "nichts kaputt", "nichts", "kein problem"],
    hurt: ["nein", "zieht", "flugel", "rauch", "vibri", "kaputt", "schaden", "platt", "lenkung", "schlecht", "rad", "reifen"],
    ok: ["gut", "ja", "alles gut", "passt", "ok", "geht", "weiter"],
  },
  it: {
    fine: ["nessun danno", "niente di rotto", "niente", "nessun problema"],
    hurt: ["no", "tira", "alettone", "fumo", "vibra", "rotto", "dann", "foratura", "sterzo", "male", "ruota", "gomma"],
    ok: ["bene", "si", "tutto bene", "ok", "va bene", "a posto", "riparto"],
  },
  pt: {
    fine: ["sem dano", "nada quebrado", "nada", "sem problema"],
    hurt: ["nao", "puxa", "aerofolio", "fumaca", "fumo", "vibra", "quebr", "dano", "furo", "direcao", "mal", "roda", "pneu"],
    ok: ["bem", "sim", "tudo bem", "ok", "beleza", "tudo certo", "sigo"],
  },
  ru: {
    fine: [
      "нет повреждений", "без повреждений", "повреждений нет", "ничего не сломал", "ничего не сломала", "ничего не сломано", "не сломано", "ничего страшного", "ничего серьезного",
      "все цело", "без проблем", "нет проблем", "нет все нормально", "нет все хорошо", "нет все в порядке", "не пострадал", "не пострадала",
    ].map(latinize),
    hurt: [
      "нет", "плохо", "так себе", "не очень", "не едет", "не могу", "не все", "тянет", "уводит", "ведет", "крыло", "антикрыл", "дымит", "дымится", "вибр", "трясет", "сломал", "сломан",
      "поврежд", "помят", "прокол", "пробил", "пробит", "руль", "рулево", "странно", "подвеск", "колесо", "колеса", "шина", "шины", "отвал", "оторва",
    ].map(latinize),
    ok: [
      "да", "ок", "окей", "ага", "нормально", "норм", "норма", "порядок", "в порядке", "все хорошо", "хорошо", "отлично", "я цел", "цел", "цела", "жив", "жива", "едет", "еду", "едем", "поехали", "поехал",
      "продолжаю", "продолжаем", "на ходу",
    ].map(latinize),
  },
  pl: {
    fine: [
      "bez uszkodzen", "brak uszkodzen", "nie ma uszkodzen", "zadnych uszkodzen", "nic nie peklo", "nic sie nie stalo", "nic mi nie jest", "nic powaznego", "nic zlamanego", "nic nie jest uszkodzone",
      "nie ma problemu", "bez problemu", "zaden problem", "nie wszystko ok", "nie wszystko dobrze", "nie wszystko w porzadku",
    ],
    hurt: [
      "nie", "zle", "slabo", "srednio", "kiepsko", "ciagnie", "sciaga", "znosi", "skrzydl", "dymi", "wibr", "drga", "trzesie", "zlama", "peklo", "pekni", "urwa", "uszkodz", "przebi", "kapec", "kapcia",
      "kierownic", "dziwnie", "zawieszeni", "kolo", "kola", "opona", "opony", "gume",
    ],
    ok: [
      "tak", "ok", "okej", "dobrze", "dobra", "w porzadku", "wszystko gra", "gra", "spoko", "luz", "jade", "jedziemy", "jedzie", "ruszam", "ruszamy", "zyje", "caly", "cala", "jest ok", "daje rade",
    ],
  },
  nl: {
    fine: [
      "geen schade", "geen probleem", "geen problemen", "geen zorgen", "niet kapot", "niet beschadigd", "niks kapot", "niets kapot", "niks stuk", "niets stuk", "niks gebroken", "niets gebroken",
      "niks aan de hand", "niets aan de hand", "niks ergs", "niets ergs", "niks mis", "niets mis", "valt mee", "valt wel mee", "valt best mee", "valt goed mee",
      "nee alles goed", "nee alles ok", "nee alles oke", "nee alles prima", "nee alles in orde", "nee het gaat", "nee gaat goed",
    ],
    hurt: [
      "nee", "neen", "niet", "nope", "mwah", "matig", "slecht", "trekt", "vleugel", "voorvleugel", "achtervleugel", "rook", "trilt", "trilling", "vibreert", "kapot", "schade", "beschadig", "gebroken",
      "afgebroken", "stuk", "lek", "lekke", "klapband", "stuur", "krom", "scheef", "raar", "vreemd", "ophanging", "wiel", "band", "voorband", "achterband", "sleept", "eraf",
    ],
    ok: [
      "ja", "jep", "jawel", "ok", "oke", "okay", "goed", "prima", "top", "in orde", "alles goed", "alles in orde", "het gaat", "gaat wel", "gaat goed", "komt goed", "ik rij", "ik rijd", "we rijden",
      "ik ga door", "we gaan door", "ik ga verder", "we gaan verder", "de auto rijdt", "hij rijdt nog", "hij rijdt goed", "alles heel", "nog heel",
    ],
  },
};

/** Un mot (ou une suite de mots) présent : expression entière, ou début de mot. */
function has(norm: string, toks: string[], w: string): boolean {
  if (w.includes(" ")) return ` ${norm} `.includes(` ${w} `);
  return toks.some((t) => t === w || (w.length >= 4 && t.startsWith(w)));
}

/** `norm` : phrase normalisée du routeur (minuscules, sans accents ni ponctuation). */
export function classifyCrashReply(norm: string, lang: string): CrashReply | null {
  const w = WORDS[lang.slice(0, 2).toLowerCase()] ?? WORDS.en;
  const toks = norm.split(/\s+/).filter(Boolean);
  if (!toks.length) return null;
  if (w.fine.some((x) => has(norm, toks, x))) return "ok";
  if (w.hurt.some((x) => has(norm, toks, x))) return "damage";
  if (w.ok.some((x) => has(norm, toks, x))) return "ok";
  return null;
}

export interface DamageFacts {
  /** Roues crevées (index FL, FR, RL, RR). */
  flat: number[];
  /** Roues perdues. */
  detached: number[];
  /** Suspensions touchées ; null si le jeu ne le dit pas. */
  suspension: number[] | null;
  /** Élément de carrosserie détaché (hors roues). */
  part: boolean;
  /** Dégâts aéro (échelle du jeu, 0 = intact) ; null si inconnu. */
  aero: number | null;
}

/** Ce que le jeu sait des dégâts de la voiture du joueur. */
export function damageFacts(data: LiveData | null | undefined): DamageFacts {
  const wheels = data?.telemetry?.wheels ?? [];
  return {
    flat: wheels.flatMap((w, i) => (w.flat ? [i] : [])),
    detached: wheels.flatMap((w, i) => (w.detached ? [i] : [])),
    part: data?.telemetry?.part_detached === true,
    suspension: damagedSuspensionsOrNull(data?.rest),
    aero: aeroDamage(data?.rest),
  };
}

/** Aucun dégât connu ? null si on ne sait rien (ni suspension ni aéro). */
export function noDamage(f: DamageFacts): boolean | null {
  if (f.flat.length || f.detached.length || f.part || (f.suspension?.length ?? 0) > 0 || (f.aero ?? 0) >= 0.02) return false;
  if (f.suspension == null && f.aero == null) return null;
  return true;
}

const WHEEL = ["fl", "fr", "rl", "rr"] as const;

/** Point des dégâts dit au pilote (réponse à « non, ça tire » après un choc). */
export function damageReport(data: LiveData | null | undefined, t: TFunction, advice = true): string {
  const f = damageFacts(data);
  const wheel = (i: number) => t(`live.wheelVoice.${WHEEL[i]}`);
  const parts: string[] = [];
  for (const i of f.detached) parts.push(say(t, "live.vWheelDetachedWheel", { wheel: wheel(i) }));
  for (const i of f.flat) if (!f.detached.includes(i)) parts.push(say(t, "live.vPunctureWheel", { wheel: wheel(i) }));
  if (f.part) parts.push(say(t, "live.spPartDetached"));
  if (f.suspension?.length) parts.push(say(t, "live.vSuspensionDamage", { wheels: f.suspension.map(wheel).join(", ") }));
  if (f.aero != null && f.aero >= 0.02) parts.push(say(t, aeroPhrase(f.aero)));
  const none = noDamage(f);
  if (none === true) parts.push(say(t, "live.spDamageNone"));
  else if (none === null) parts.push(say(t, "live.spDamageUnknown"));
  // Rien de grave relevé (ou rien de connu) mais le pilote sent quelque chose : conseil.
  if (advice && !f.detached.length && !f.flat.length) parts.push(say(t, "live.spDamageBox"));
  return parts.map((p) => p.replace(/[.!\s]+$/, "")).join(". ");
}

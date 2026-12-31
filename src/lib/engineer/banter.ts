/**
 * Répartie sans filtre (D-133) : une insulte pour une insulte, seulement si le modèle vocal est
 * « non censuré » et si le pilote a activé le réglage. Sinon, la réponse amusée de `insults.ts`.
 */
import type { AIMessage } from "@/lib/ai/types";
import type { LiveStanding } from "@/lib/api";
import { latinize } from "@/lib/latinize";
import { isInsult } from "./insults";

/** Familles de modèles sans refus, reconnues à leur nom (rien d'autre ne les signale). */
const UNCENSORED = /ablit|obliterat|uncensor|unfilter|derestrict|heretic|dolphin/i;

export function isUncensoredModel(model: string): boolean {
  return UNCENSORED.test(model);
}

/**
 * Ce que le jeu dit du pilote, à retourner contre lui : jamais un chiffre inventé. Vide hors séance.
 * `lines` : les quatre phrases de `coach.insultBackFacts` (rang, écart à la classe, dernier tour, pénalité).
 */
export function banterFacts(cars: readonly LiveStanding[], lines: readonly string[]): string[] {
  const me = cars.find((c) => c.is_player);
  if (!me || lines.length < 4) return [];
  const say = (i: number, ...n: (string | number)[]) => n.reduce<string>((s, x) => s.replace("#", String(x)), lines[i]);
  const rivals = cars.filter((c) => c.vehicle_class === me.vehicle_class);
  const out: string[] = [];
  if (rivals.length > 2 && me.class_position > 0) out.push(say(0, me.class_position, rivals.length));
  const best = Math.min(...rivals.map((c) => c.best_lap_time).filter((x) => x > 0));
  if (me.best_lap_time > 0 && me.best_lap_time - best >= 0.5) out.push(say(1, (me.best_lap_time - best).toFixed(1)));
  if (me.last_lap_time > 0 && me.best_lap_time > 0 && me.last_lap_time - me.best_lap_time >= 1)
    out.push(say(2, (me.last_lap_time - me.best_lap_time).toFixed(1)));
  if (me.num_penalties > 0) out.push(say(3));
  return out;
}

const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", "."));
const longWords = (s: string) => plain(s).trim().split(" ").filter((w) => w.length >= 4);
/** La phrase se retrouve dans la réplique : son chiffre, ou la moitié de ses mots. */
function holds(reply: string, line: string): boolean {
  const n = numbers(line);
  if (n.length) return numbers(reply).includes(n[0]);
  const back = plain(reply);
  const asked = longWords(line);
  return asked.filter((w) => back.includes(` ${w} `)).length >= asked.length / 2;
}

/**
 * La phrase à lui lancer : un fait de course une fois sur trois, sinon une expression courante de la
 * langue, jamais déjà servie dans la dispute. Un thème donné en anglais était traduit mot à mot
 * (« t'es un marteau pincé »).
 */
export function pickLine(facts: readonly string[], idioms: readonly string[], past: readonly BanterTurn[], rand: () => number = Math.random): string {
  const fresh = (l: readonly string[]) => l.filter((x) => !past.some((p) => holds(p.reply, x)));
  const one = (l: readonly string[]) => (l.length ? l[Math.floor(rand() * l.length) % l.length] : "");
  return (rand() < 0.3 && one(fresh(facts))) || one(fresh(idioms)) || one(idioms);
}

/** Le gros mot à placer : ni celui du pilote, ni un déjà servi. Sans lui, « putain » finissait chaque phrase. */
export function pickName(names: readonly string[], said: string, past: readonly BanterTurn[], lang: string, rand: () => number = Math.random): string {
  const used = past.map((p) => plain(p.reply)).join(" ");
  const free = names.filter((n) => !echoes(n, said, lang) && !used.includes(plain(n)));
  return free.length ? free[Math.floor(rand() * free.length) % free.length] : "";
}

export interface BanterTurn {
  said: string;
  reply: string;
}

export interface BanterAsk {
  name: string;
  /** Nina parle : une femme répond. */
  woman: boolean;
  /** Langue de réponse, en anglais (« French »). */
  language: string;
  /** L'injure, telle qu'entendue. */
  said: string;
  /** Phrase à lui lancer, dans sa langue (`pickLine`). */
  line: string;
  /** Gros mot à placer (`pickName`), ou vide. */
  swear: string;
  /** Répliques toutes prêtes de la langue : le ton à suivre, jamais à recopier. */
  examples: readonly string[];
  /** Derniers échanges, du plus ancien au plus récent : une vraie dispute, pas des répliques isolées. */
  past: readonly BanterTurn[];
  rand?: () => number;
}

/**
 * Appel à part, sans le prompt radio : ses exemples (« la 14 », « Hard ») ressortaient dans la réponse
 * à une injure. On répond seulement à l'injure ; la course ne sert que de munition.
 */
export function banterMessages(o: BanterAsk): AIMessage[] {
  const rand = o.rand ?? Math.random;
  const start = o.examples.length ? Math.floor(rand() * o.examples.length) : 0;
  const examples = [...o.examples.slice(start), ...o.examples.slice(0, start)].slice(0, 6);
  return [
    {
      role: "system",
      content: [
        `You are ${o.name}'s race engineer, on the radio: a ${o.woman ? "woman" : "man"}, filthy mouth, sharp comebacks. ${o.name} just insulted YOU. Hit back at ${o.name}, harder, as in a real quarrel between two people.`,
        `ONE short spoken line, 4 to 14 words, the way native ${o.language} speakers really talk, correct grammar, informal "you". Words about yourself agree with a ${o.woman ? "woman" : "man"}.`,
        `Say this to ${o.name}: "${o.line}". Keep its words and its numbers. Around it, add only ${o.swear ? `"${o.swear}" and maybe ` : ""}a few very common words that fit what ${o.name} just said.`,
        "Never invent a comparison, an image or a word. Never translate an English expression. If unsure, say less.",
        `NEVER repeat or rephrase ${o.name}'s insult. Answer only the insult: no thanks, no politeness, no apology, no race information, help or advice.`,
        "Never about origin, skin, religion, gender, sexuality, disability, body or family. Nothing sexual, no threat, no wish of harm. Write any number in digits. No emoji, no quotes, no explanation.",
        ...(examples.length ? ["", "The tone to match (never copy these):", ...examples.map((e) => `- ${e}`)] : []),
      ].join("\n"),
    },
    ...o.past.flatMap((x): AIMessage[] => [
      { role: "user", content: x.said },
      { role: "assistant", content: x.reply },
    ]),
    { role: "user", content: o.said },
  ];
}

/** Il renvoie l'injure au lieu d'y répondre : un juron ou un mot long du pilote revient dans la réplique. */
export function echoes(reply: string, said: string, lang: string): boolean {
  const back = plain(reply);
  return plain(said).trim().split(" ").some((w) => (w.length >= 5 || isInsult(w, lang)) && back.includes(` ${w} `));
}

/** Dicible : ni écho de l'injure, ni redite d'une réplique récente, ni chiffre que le jeu n'a pas donné. */
export function goodComeback(reply: string, o: { said: string; line: string; past: readonly BanterTurn[]; lang: string }): boolean {
  if (!reply || echoes(reply, o.said, o.lang)) return false;
  // Sans la phrase demandée, un petit modèle invente la sienne : c'est là que la langue déraille.
  if (!holds(reply, o.line)) return false;
  const known = numbers(o.line);
  if (numbers(reply).some((n) => !known.includes(n))) return false;
  const words = (s: string) => new Set(plain(s).trim().split(" ").filter((w) => w.length >= 4));
  const mine = words(reply);
  return !o.past.some((x) => {
    const old = words(x.reply);
    const same = [...mine].filter((w) => old.has(w)).length;
    return same >= 2 && same >= 0.5 * Math.min(mine.size, old.size);
  });
}

/** Réplique prête à dire : une seule ligne, sans guillemets ni étiquette. Vide si rien de dicible. */
export function cleanComeback(raw: string, lang: string): string {
  const line = raw.split(/\n+/).map((l) => l.trim()).find(Boolean) ?? "";
  const bare = line.replace(/^\p{L}+(?: \p{L}+)?\s*:\s*(?=[«"“])/u, "").replace(/^[«"“„\s]+|[»"”“\s]+$/g, "");
  const said = keepDecent(bare, lang);
  return said && said[0].toUpperCase() + said.slice(1) + (/[.!?…]$/.test(said) ? "" : ".");
}

/**
 * Mots jamais dits, même par un modèle sans refus : racisme, homophobie, handicap, famille, mort.
 * Débuts de mots (« * ») ou mots entiers. `all` vaut dans toutes les langues ; un mot courant ailleurs
 * ou en course (« retard », « macaco » le cric, « pedał » la pédale) n'est pris qu'en expression.
 * Un filtre de mots ne voit pas tout : la consigne passe avant.
 */
const HATE: Record<string, string[]> = {
  all: ["nigg*", "faggot*", "kill yourself", "kys", "son of a bitch", "your mother", "your mom", "your mum"],
  en: ["fag", "fags", "retard", "retards", "retarded", "kike*", "chink*", "spic", "spics", "paki", "pakis", "rape", "raped", "rapist*", "bitch*", "cunt*", "whore*", "slut*"],
  fr: ["negre*", "negro*", "bougnoul*", "bicot*", "youpin*", "chinetoque*", "pd", "pede", "pedes", "tapette*", "tarlouze*", "gouine*", "tafiole*", "mongol*", "trisomique*", "ta mere", "ta race", "fils de pute", "fdp", "suicide toi", "viol", "violer", "violeur*", "connasse*", "salope*", "pute", "putes"],
  es: ["maricon*", "marica*", "sudaca*", "negrata*", "subnormal*", "mongol*", "tu madre", "hijo de puta", "hijos de puta", "matate", "suicidate"],
  de: ["neger*", "schwuchtel*", "kanake*", "mongo", "mongos", "behindert*", "spasti*", "deine mutter", "hurensohn*", "hure", "schlampe*", "bring dich um"],
  it: ["frocio", "froci", "finocchio", "ricchione*", "negro", "negri", "mongoloide*", "tua madre", "tua mamma", "figlio di puttana", "ammazzati", "ucciditi"],
  pt: ["viado*", "bicha*", "paneleiro*", "seu macaco", "preto de merda", "mongol*", "retardado*", "tua mae", "sua mae", "filho da puta", "filho de uma puta", "mata te", "se mata"],
  ru: ["пидор*", "пидар*", "педик*", "ниггер*", "негр*", "чурк*", "хач", "хачи", "жид", "жиды", "даун", "твою мать", "мать твою", "твоя мать", "сукин сын", "убей себя"],
  pl: ["ty pedale", "jestes pedal", "ciota*", "cwel*", "czarnuch*", "zydek", "mongol*", "downie", "twoja stara", "twoja matka", "skurwysyn*", "sukinsyn*", "zabij sie"],
  nl: ["neger*", "nikker*", "flikker", "flikkers", "mietje*", "mongool*", "mongolen", "kanker*", "je moeder", "hoerenzoon*", "hoerenkind*", "pleeg zelfmoord"],
};

/** Texte comparable, comme dans `insults.ts` : minuscules, sans accents, mots séparés par une espace. */
const plain = (s: string) =>
  ` ${latinize(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim()} `;

const rules = (lang: string) =>
  [...HATE.all, ...(HATE[lang] ?? [])].map((w) => (w.endsWith("*") ? ` ${plain(w.slice(0, -1)).trim()}` : plain(w)));

/** Retire les phrases haineuses. Vide s'il ne reste rien : l'appelant prend sa phrase toute prête. */
export function keepDecent(text: string, lang: string): string {
  const banned = rules(lang.slice(0, 2).toLowerCase());
  const bad = (s: string) => {
    const p = plain(s);
    return banned.some((w) => p.includes(w));
  };
  if (!bad(text)) return text;
  return text.split(/(?<=[.!?…])\s+/).filter((s) => !bad(s)).join(" ").trim();
}

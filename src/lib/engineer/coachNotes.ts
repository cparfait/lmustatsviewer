/**
 * Mémoire du coach par circuit : ce que le pilote lui demande de retenir (sans IA).
 *
 * « Retiens que je freine au panneau 100 au virage 1 » : la phrase est gardée sur ce PC
 * pour ce circuit et cette classe, redite à l'arrivée suivante, jointe au coach IA, et
 * relue ou effacée à la voix ou dans la Configuration. À ne pas confondre avec les notes
 * audio d'un virage (« note pour ce virage », `useVoiceNotes.ts`), rejouées à l'endroit précis :
 * « note que… » leur reste réservé.
 */
import { latinize } from "@/lib/latinize";
import { radioClass } from "./text";

/** Notes gardées par circuit et classe ; les plus anciennes partent d'abord. */
export const NOTES_PER_TRACK = 10;
export const NOTES_MAX = 200;
const NOTE_MAX_CHARS = 160;

export interface CoachNote {
  track: string;
  cls: string;
  text: string;
  at: number;
}

export type NoteCommand = { kind: "keep"; text: string } | { kind: "read" | "forgetLast" | "forgetAll" };

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();

/** Minuscules, sans accent ni ponctuation (cyrillique gardé : « й » → « и », « ё » → « е »). */
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/ł/g, "l")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();

interface Words {
  /** Verbes de demande, portée (« pour ce circuit »), mot de liaison (« que »). */
  keep: string;
  scope: string;
  that: string;
  /** Sur la phrase nettoyée. */
  read: RegExp;
  last: RegExp;
  all: RegExp;
}

const W: Record<string, Words> = {
  fr: {
    keep: "retiens(?: bien)?|souviens[- ]toi(?: bien)?|mémorise|n['’]oublie pas|garde en (?:tête|mémoire)",
    scope: "(?:ça )?(?:pour|sur) (?:ce circuit|cette piste|ici)|ici",
    that: "que |qu['’] ?",
    read: /^(?:(?:re)?(?:lis|dis|donne|rappelle)(?: moi)? |(?:quelles sont|c est quoi) )?(?:mes|les) notes (?:(?:de|du|sur|pour) )?(?:le |ce |cette |la )?(?:circuit|piste|d ici|ici)$|^qu est ce que je t ai dit (?:ici|(?:sur|pour) (?:ce circuit|cette piste))$/,
    last: /^(?:oublie|efface|supprime) (?:la |ma )?derniere note$/,
    all: /^(?:oublie|efface|supprime) (?:toutes )?(?:mes|les) notes (?:d ici|du circuit|de la piste|(?:de|sur|pour) (?:ce circuit|cette piste))$/,
  },
  en: {
    keep: "remember|memori[sz]e|don['’]?t forget|keep in mind",
    scope: "(?:this )?(?:for|on|at) this (?:track|circuit)|(?:for )?here",
    that: "that ",
    read: /^(?:(?:re)?(?:read|tell|give)(?: me)? |what are )?my (?:track )?notes(?: (?:for|on|about) (?:this (?:track|circuit)|here)| here)?$|^what did i tell you (?:here|(?:about|for|on) this (?:track|circuit))$/,
    last: /^(?:forget|delete|clear|erase) (?:the |my )?last note$/,
    all: /^(?:forget|delete|clear|erase) (?:all )?my (?:track )?notes(?: (?:for|on|about) (?:this (?:track|circuit)|here)| here)?$/,
  },
  es: {
    keep: "recuerda|acu[eé]rdate(?: de)?|memoriza|no olvides|ten en cuenta",
    scope: "(?:esto )?(?:para|en) (?:este circuito|esta pista|aqu[ií])|aqu[ií]",
    that: "que ",
    read: /^(?:(?:lee|leeme|dime|dame|repite|cuales son) )?mis notas (?:del circuito|de la pista|de aqui|aqui|(?:de|sobre|para) (?:este circuito|esta pista))$|^que te dije (?:aqui|(?:de|sobre|para|en) (?:este circuito|esta pista))$/,
    last: /^(?:olvida|borra|elimina) (?:la |mi )?ultima nota$/,
    all: /^(?:olvida|borra|elimina) (?:todas )?mis notas (?:del circuito|de la pista|de aqui|(?:de|sobre|para) (?:este circuito|esta pista))$/,
  },
  de: {
    keep: "merk(?:e)? dir|behalte|vergiss nicht|denk daran",
    scope: "(?:das )?für (?:diese strecke|hier)|hier",
    that: "dass |das ",
    read: /^(?:(?:lies|sag|gib|nenn)(?: mir)? |was sind )?meine (?:streckennotizen|notizen (?:zu|fur|von) (?:dieser strecke|diese strecke|hier))(?: vor)?$|^was habe ich dir (?:hier|zu dieser strecke) gesagt$/,
    last: /^(?:vergiss|losche|losch|entferne) (?:die |meine )?letzte notiz$/,
    all: /^(?:vergiss|losche|losch|entferne) (?:alle )?meine (?:streckennotizen|notizen (?:zu|fur|von) (?:dieser strecke|diese strecke|hier))$/,
  },
  it: {
    keep: "ricorda(?:ti)?|memorizza|non dimenticare|tieni a mente",
    scope: "(?:questo )?(?:per|su) (?:questa pista|questo circuito|qui)|qui",
    that: "che ",
    read: /^(?:(?:leggi|leggimi|dimmi|dammi|ripeti|quali sono) )?(?:le )?mie note (?:della pista|del circuito|di qui|qui|(?:su|per|di) (?:questa pista|questo circuito))$|^(?:che )?cosa ti ho detto (?:qui|(?:su|per) (?:questa pista|questo circuito))$/,
    last: /^(?:dimentica|cancella|elimina) (?:l |la mia )?ultima nota$/,
    all: /^(?:dimentica|cancella|elimina) (?:tutte )?(?:le )?mie note (?:della pista|del circuito|di qui|(?:su|per|di) (?:questa pista|questo circuito))$/,
  },
  pt: {
    keep: "lembra(?:[- ]te)?(?: de)?|lembre(?:-se)?|memoriza|guarda na mem[oó]ria|não (?:te )?esque[cç]as?",
    scope: "(?:isso )?(?:para|pra|n)(?: )?(?:esta pista|este circuito|aqui)|aqui",
    that: "que ",
    read: /^(?:(?:le|leia|diz|diga|repete|quais sao)(?: me)? )?(?:as )?(?:minhas )?notas (?:da pista|do circuito|daqui|(?:de|desta|deste|sobre) (?:esta |este )?(?:pista|circuito))$|^o que (?:eu )?te disse (?:aqui|(?:sobre|para|n)(?: )?(?:esta pista|este circuito))$/,
    last: /^(?:esquece|esqueca|apaga|apague) (?:a )?(?:minha )?ultima nota$/,
    all: /^(?:esquece|esqueca|apaga|apague) (?:todas )?(?:as )?(?:minhas )?notas (?:da pista|do circuito|daqui|desta pista|deste circuito)$/,
  },
  ru: {
    keep: "запомни|не забудь|имей в виду",
    scope: "(?:это )?(?:для|на|по) (?:этой трассы|этой трассе|здесь)|здесь",
    that: "что ",
    read: /^(?:(?:прочитаи|прочти|скажи|повтори|какие)(?: мне)? )?мои заметки (?:по|о|для|на) (?:этои )?трасс[еы]$|^что я тебе (?:здесь говорил[а]?|говорил[а]? (?:здесь|об этои трассе))$/,
    last: /^(?:забудь|удали|сотри) (?:мою )?последнюю заметку$/,
    all: /^(?:забудь|удали|сотри) (?:все )?мои заметки (?:по|о|для|на) (?:этои )?трасс[еы]$/,
  },
  pl: {
    keep: "zapamiętaj(?: sobie)?|pamiętaj|nie zapomnij|miej na uwadze",
    scope: "(?:to )?(?:dla|na) (?:tego toru|tym torze|tutaj)|tutaj",
    that: "że ",
    read: /^(?:(?:przeczytaj|odczytaj|powiedz|powtorz|jakie sa)(?: mi)? )?moje notatki (?:z|o|dla|na) (?:tego |tym )?tor(?:u|ze)$|^co ci (?:tu|tutaj) mowil[ae]m$|^co ci mowil[ae]m o tym torze$/,
    last: /^(?:zapomnij|usun|skasuj) (?:moja )?ostatnia notatke$/,
    all: /^(?:zapomnij|usun|skasuj) (?:wszystkie )?moje notatki (?:z|o|dla|na) (?:tego |tym )?tor(?:u|ze)$/,
  },
  nl: {
    keep: "onthoud|vergeet niet|hou in gedachten",
    scope: "(?:dit )?(?:voor|op) (?:dit circuit|hier)|hier",
    that: "dat ",
    read: /^(?:(?:lees|zeg|geef|herhaal|wat zijn)(?: me)? )?mijn (?:circuitnotities|notities (?:van|voor|over) (?:dit circuit|hier))(?: voor)?$|^wat heb ik je (?:hier|over dit circuit) gezegd$/,
    last: /^(?:vergeet|wis|verwijder) (?:de |mijn )?laatste notitie$/,
    all: /^(?:vergeet|wis|verwijder) (?:al )?mijn (?:circuitnotities|notities (?:van|voor|over) (?:dit circuit|hier))$/,
  },
};

const KEEP_RX: Record<string, RegExp> = Object.fromEntries(
  Object.entries(W).map(([l, w]) => [
    l,
    // « que » obligatoire, sauf si la portée est dite (« retiens pour ce circuit, … »).
    new RegExp(`^(?:${w.keep})(?:(?:[ ,:]+(?:${w.scope}))+[ ,:]+(?:${w.that})?|[ ,:]+(?:${w.that}))(.+)$`, "iu"),
  ]),
);

/** Demande sur la mémoire du circuit, ou null. */
export function parseNoteCommand(said: string, lang: string): NoteCommand | null {
  const l = W[lng(lang)] ? lng(lang) : "en";
  const p = plain(said);
  if (W[l].last.test(p)) return { kind: "forgetLast" };
  if (W[l].all.test(p)) return { kind: "forgetAll" };
  if (W[l].read.test(p)) return { kind: "read" };
  const text = KEEP_RX[l].exec(said.trim())?.[1].replace(/[.!?…\s]+$/u, "").trim() ?? "";
  // Un mot seul (« retiens que euh ») n'est pas une note.
  return text.split(/\s+/).length >= 2 ? { kind: "keep", text: text.slice(0, NOTE_MAX_CHARS).trim() } : null;
}

const KEY = "lmu.coachNotes";
const trackKey = (s: string) => latinize(s || "").toLowerCase().replace(/[^\p{L}\d]+/gu, "");

export function parseNotes(raw: string | null | undefined): CoachNote[] {
  try {
    const list: unknown = JSON.parse(raw || "[]");
    return (Array.isArray(list) ? list : [])
      .filter(
        (x): x is CoachNote =>
          typeof x?.track === "string" && !!x.track && typeof x.cls === "string" && typeof x.text === "string" && !!x.text.trim() && Number.isFinite(x.at),
      )
      .slice(-NOTES_MAX);
  } catch {
    return [];
  }
}

export class CoachNotes {
  private listeners = new Set<() => void>();

  constructor(private store: Pick<Storage, "getItem" | "setItem"> | null) {}

  /** Relu à chaque fois : la Configuration et la radio peuvent vivre dans deux fenêtres. */
  get items(): CoachNote[] {
    try {
      return parseNotes(this.store?.getItem(KEY));
    } catch {
      return [];
    }
  }

  private save(items: CoachNote[]): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(items));
    } catch {
      /* stockage indisponible */
    }
    for (const fn of this.listeners) fn();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Notes de ce circuit et de cette classe, de la plus ancienne à la plus récente. */
  here(track: string, carClass: string): CoachNote[] {
    const k = trackKey(track);
    const c = radioClass(carClass);
    return k ? this.items.filter((n) => trackKey(n.track) === k && n.cls === c) : [];
  }

  keep(track: string, carClass: string, text: string, at: number): void {
    const old = this.here(track, carClass);
    const same = old.filter((n) => plain(n.text) === plain(text));
    const extra = old.filter((n) => !same.includes(n)).slice(0, -(NOTES_PER_TRACK - 1));
    const gone = new Set([...same, ...extra].map(id));
    this.save([...this.items.filter((n) => !gone.has(id(n))), { track, cls: radioClass(carClass), text, at }].slice(-NOTES_MAX));
  }

  forget(note: CoachNote): void {
    this.save(this.items.filter((n) => id(n) !== id(note)));
  }

  forgetHere(track: string, carClass: string): number {
    const gone = new Set(this.here(track, carClass).map(id));
    if (gone.size) this.save(this.items.filter((n) => !gone.has(id(n))));
    return gone.size;
  }
}

const id = (n: CoachNote) => `${n.track}|${n.cls}|${n.at}|${n.text}`;

export const coachNotes = new CoachNotes(typeof localStorage !== "undefined" ? localStorage : null);

/** Notes dites à voix haute (les trois dernières au plus : la radio reste courte). */
export const spokenNotes = (notes: readonly CoachNote[]) =>
  notes
    .slice(-3)
    .map((n) => n.text)
    .join(". ");

/** Bloc joint au coach IA ; "" sans note. */
export function notesBlock(notes: readonly CoachNote[]): string {
  if (!notes.length) return "";
  return [
    "## The driver's own notes for this track (they asked the app to remember them)",
    "Use them when they help the answer. They are the driver's words, not measurements.",
    ...notes.map((n) => `- ${n.text}`),
  ].join("\n");
}

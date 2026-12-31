/**
 * Questions que l'ingénieur n'a pas comprises (D-132) : gardées sur ce PC, regroupées, à relire
 * dans la Config. Le pilote peut dire ce qu'il demandait (la tournure est alors retenue, comme
 * après un « tu veux dire… ? ») et, s'il le veut, envoyer la liste pour améliorer l'app.
 *
 * Vie privée : les noms des pilotes de la séance et celui du joueur sont masqués AVANT d'être
 * gardés ; la liste montre donc exactement ce qui partirait. Une phrase trop longue (discussion
 * captée par le micro), une adresse ou un long numéro ne sont jamais gardés. L'envoi automatique
 * est coupé par défaut et ne part qu'au démarrage suivant : le temps de relire et d'effacer.
 */
import { latinize } from "@/lib/latinize";
import { STT_UNSURE_CONF } from "./askRules";
import { isAskable, type LearnedPhrases } from "./didYouMean";
import type { DriverUtterance } from "./driverRadio";
import { flagsOf } from "./driverRadio";
import type { AnswerIntent } from "./router";

/** `none` : aucune réponse ; `wrong` : réponse à côté, le pilote a aussitôt corrigé ou redemandé. */
export type MissedWhy = "none" | "wrong";

export interface MissedPhrase {
  /** Texte montré et envoyé, noms masqués. */
  text: string;
  /** Forme lue par le routeur, pour retenir la tournure. Jamais envoyée. */
  norm: string;
  lang: string;
  why: MissedWhy;
  n: number;
  /** Fois déjà envoyées. */
  sent: number;
  /** Dernière fois (ms). */
  last: number;
  /** Ce que le pilote dit avoir demandé. */
  topic?: AnswerIntent;
  /** Sujet indiqué depuis le dernier envoi. */
  topicNew?: boolean;
}

/** Ce qui part au serveur, et rien d'autre. */
export interface SentPhrase {
  text: string;
  lang: string;
  why: MissedWhy;
  n: number;
  topic?: string;
}

export const MISSED_MAX = 150;
/** Au plus par envoi (limite du serveur). */
export const SEND_MAX = 50;
const MIN_WORDS = 2;
const MAX_WORDS = 14;
const MAX_CHARS = 140;
export const NAME_MASK = "[nom]";

const lng = (lang: string) => (lang || "en").slice(0, 2).toLowerCase();
const plain = (s: string) => latinize(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const WORD = /[\p{L}\p{M}]+/gu;

/** Mots de deux lettres courants dans les langues de l'app (texte sans accents, russe en lettres latines). */
const COMMON_2 = new Set(
  (
    "ai as au ca ce de du en es et eu il je la le ma me ne ni on or ou sa se si ta te tu un va vu " +
    "am an at be by do go he hi if in is it my no of oh ok so to up us we " +
    "al da di el ha he lo mi os su tu ya yo da ab er im ob um wo zu ci fa ho io mo po re tre va ve vi " +
    "ao as das do em eu na no pe so ti um by co do ja ku my na od po sa ta to we za ze " +
    "af al ja je nu of om op te uw ze da ee ey ih my na ne ni no nu ob on ot po so ty ya"
  ).split(" "),
);

/**
 * Remplace chaque mot d'un nom de pilote. Deux lettres (« Bo », « Xu », « Li ») : seulement si ce
 * n'est ni une particule (« de », « la ») ni un mot courant de la radio. Sans tenir compte des accents, que
 * la dictée n'écrit pas toujours : `nameHider` (extraits de séance) lit les noms écrits par le jeu.
 */
export function maskNames(text: string, names: readonly string[]): string {
  const known = new Set(names.flatMap((n) => (n.match(WORD) ?? []).map(plain).filter((w) => w.length >= 3 || (w.length === 2 && !COMMON_2.has(w)))));
  if (!known.size) return text;
  const out = text.replace(WORD, (w) => (known.has(plain(w)) ? NAME_MASK : w));
  // Prénom et nom à la suite : un seul repère.
  return out.replace(/\[nom\](?:[\s-]+\[nom\])+/g, NAME_MASK);
}

/** Texte à garder, ou `null` : trop court, trop long, ou contenant une adresse ou un numéro. */
export function keepable(raw: string, names: readonly string[]): string | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || text.length > MAX_CHARS) return null;
  if (/@|https?:|www\./i.test(text) || (text.match(/\d/g) ?? []).length > 6) return null;
  const words = text.split(" ").length;
  if (words < MIN_WORDS || words > MAX_WORDS) return null;
  return maskNames(text, names);
}

/**
 * Assez bien entendue pour être gardée ? Une phrase déformée par la dictée n'apprend rien sur ce que
 * l'ingénieur comprend. Sans mesure (question tapée, moteur sans confiance), elle est gardée.
 */
export function heardWell(u: Pick<DriverUtterance, "confidence">): boolean {
  return u.confidence == null || !isFinite(u.confidence) || u.confidence >= STT_UNSURE_CONF;
}

/** L'énoncé précédent avait reçu une réponse à côté : aussitôt corrigé ou redemandé. */
export function wasWrong(prev: DriverUtterance | undefined, now: DriverUtterance): boolean {
  if (!prev?.answered || prev.cancelled || prev.via === "ai" || prev.via === "none") return false;
  const f = flagsOf(prev, now);
  return f.includes("corrected") || f.includes("rephrase");
}

export class MissedPhrases {
  items: MissedPhrase[] = [];
  /** Envoi tout seul au démarrage (coupé par défaut). */
  auto = false;
  onChanged: ((raw: string) => void) | null = null;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(items: MissedPhrase[]): void {
    this.items = items;
    this.onChanged?.(JSON.stringify({ auto: this.auto, items }));
    for (const fn of this.listeners) fn();
  }

  /** Relit le réglage ; une entrée abîmée est écartée. */
  load(raw: string | null | undefined): void {
    let v: { auto?: unknown; items?: unknown } = {};
    try {
      v = JSON.parse(raw || "{}") ?? {};
    } catch {
      /* réglage illisible : liste vide */
    }
    this.auto = v.auto === true;
    this.items = (Array.isArray(v.items) ? v.items : [])
      .filter((x): x is MissedPhrase =>
        typeof x?.text === "string" && !!x.text && typeof x.norm === "string" && typeof x.lang === "string" &&
        (x.why === "none" || x.why === "wrong") && x.n > 0 && typeof x.sent === "number" && typeof x.last === "number")
      .slice(-MISSED_MAX);
    for (const fn of this.listeners) fn();
  }

  add(raw: string, norm: string, lang: string, why: MissedWhy, names: readonly string[], now = Date.now()): void {
    const text = keepable(raw, names);
    if (!text) return;
    const l = lng(lang);
    const same = (x: MissedPhrase) => x.lang === l && x.why === why && plain(x.text) === plain(text);
    const was = this.items.find(same);
    const item: MissedPhrase = was ? { ...was, n: was.n + 1, last: now } : { text, norm, lang: l, why, n: 1, sent: 0, last: now };
    this.changed([...this.items.filter((x) => !same(x)), item].slice(-MISSED_MAX));
  }

  setAuto(on: boolean): void {
    this.auto = on;
    this.changed(this.items);
  }

  remove(item: MissedPhrase): void {
    this.changed(this.items.filter((x) => x !== item));
  }

  clear(): void {
    this.changed([]);
  }

  /** « Je demandais les pneus » : retenu pour la prochaine fois, et joint au prochain envoi. */
  setTopic(item: MissedPhrase, topic: AnswerIntent, learned: LearnedPhrases): void {
    if (!isAskable(topic)) return;
    learned.learn(item.norm, item.lang, topic);
    this.changed(this.items.map((x) => (x === item ? { ...x, topic, topicNew: true } : x)));
  }

  /** Pas encore envoyées, les plus fréquentes d'abord. */
  pending(): MissedPhrase[] {
    return this.items.filter((x) => x.n > x.sent || x.topicNew).sort((a, b) => b.n - a.n || b.last - a.last);
  }

  /**
   * Envoie la liste en attente par lots ; renvoie le nombre de phrases parties. Un échec laisse
   * la suite en attente. Une phrase effacée ou redite pendant l'envoi garde son état.
   */
  async send(post: (batch: SentPhrase[]) => Promise<void>): Promise<number> {
    const list = this.pending();
    let done = 0;
    for (let i = 0; i < list.length; i += SEND_MAX) {
      const batch = list.slice(i, i + SEND_MAX);
      await post(batch.map((x) => ({ text: x.text, lang: x.lang, why: x.why, n: Math.min(999, x.n - x.sent), ...(x.topic ? { topic: x.topic } : {}) })));
      const sent = new Map(batch.map((x) => [`${x.lang}|${x.why}|${x.text}`, x]));
      this.changed(this.items.map((x) => {
        const s = sent.get(`${x.lang}|${x.why}|${x.text}`);
        return s ? { ...x, sent: s.n, topicNew: x.topic !== s.topic } : x;
      }));
      done += batch.length;
    }
    return done;
  }
}

export const missedPhrases = new MissedPhrases();

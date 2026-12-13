/**
 * Temps au tour cliquables dans les réponses du Coach IA.
 *
 * Le contexte envoyé au coach liste des temps tirés de sessions connues (PB du
 * combo, historique récent, record de chaque voiture sur le circuit). On garde
 * ici, pour chacun, la session d'origine : quand la réponse recopie un de ces
 * temps **à l'identique** (même format `formatTime`), il devient un lien vers
 * cette session. Un temps porté par deux sessions différentes est ambigu → pas
 * de lien (mieux vaut aucun lien qu'un lien faux).
 */

import { formatTime } from "../utils";

export interface LapLink {
  sessionId: number;
  /** Infobulle : de quelle session il s'agit (date, type, voiture). */
  hint: string;
  /** Lien vers une page plutôt qu'une session (temps de la communauté → Classements). */
  href?: string;
}

/** Circuit cité dans une réponse : drapeau, et lien éventuel (classement communautaire). */
export interface TrackMention {
  /** Circuit (drapeau du circuit) ; pour un pilote, son nom. */
  track: string;
  href?: string;
  hint?: string;
  /** Pilote du classement communautaire : drapeau de son pays et avatar au lieu du drapeau du circuit. */
  driver?: { country?: string | null; avatar?: string | null };
}

/** Circuits reconnaissables par jeu de liens (mot-clé en minuscules → circuit). */
const mentions = new WeakMap<LapLinks, Map<string, TrackMention>>();

/**
 * Déclare un circuit du contexte : ses mots-clés (« spa », « monza », « le mans »)
 * recevront son drapeau dans la réponse. Un `href` déjà posé n'est remplacé que par
 * un autre `href` (le plus récent gagne).
 */
export function addTrackMention(links: LapLinks, keywords: string[], mention: TrackMention): void {
  let m = mentions.get(links);
  if (!m) mentions.set(links, (m = new Map()));
  for (const raw of keywords) {
    const kw = raw.trim().toLowerCase();
    if (kw.length < 3) continue;
    const prev = m.get(kw);
    if (prev && prev.track !== mention.track) continue; // mot-clé déjà pris par un autre circuit
    m.set(kw, mention.href || !prev ? mention : prev);
  }
}

/** Temps lié à une page (ex. meilleur temps de la communauté → classement du combo). */
export function addHrefLink(links: LapLinks, seconds: number, href: string, hint: string): void {
  if (!(seconds > 0)) return;
  const key = formatTime(seconds);
  const prev = links.get(key);
  if (prev === undefined) links.set(key, { sessionId: 0, hint, href });
  else if (prev && prev.href !== href) links.set(key, null);
}

/** Liens d'un fil sous forme enregistrable (historique des discussions). */
export interface SavedLinks {
  times: [string, LapLink | null][];
  mentions: [string, TrackMention][];
}

/** Copie enregistrable des liens : temps et circuits/pilotes cités. */
export function exportLinks(links: LapLinks): SavedLinks {
  return { times: [...links], mentions: [...(mentions.get(links) ?? [])] };
}

/** Remplace les liens de `links` par ceux enregistrés (fil rouvert depuis l'historique). */
export function importLinks(links: LapLinks, saved: SavedLinks | undefined): void {
  links.clear();
  mentions.delete(links);
  if (!saved) return;
  for (const [k, v] of saved.times ?? []) links.set(k, v);
  if (saved.mentions?.length) mentions.set(links, new Map(saved.mentions));
}

/**
 * Liens par fil (`resetKey`), le temps de la session de l'app : le fil est gardé quand on
 * quitte la page, ses liens doivent l'être aussi (sinon noms et temps ne sont plus cliquables).
 */
const linksByKey = new Map<string, LapLinks>();
export function keptLapLinks(key: string): LapLinks {
  let l = linksByKey.get(key);
  if (!l) linksByKey.set(key, (l = new Map()));
  return l;
}

/** Lien vers le classement communautaire d'un combo (page Classements). */
export function communityComboHref(track: string, course: string, carClass: string): string {
  return `/classement?tab=position&combo=${encodeURIComponent(`${track}|${course}|${carClass}`)}`;
}

/** Morceau de réponse : texte, temps lié, ou circuit cité. */
export type AnswerPart = string | { time: string; link: LapLink } | { mention: TrackMention; word: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Découpe une réponse : texte, temps lié (session ou page) ou circuit cité (drapeau).
 * Mots-clés comparés sans casse, en mot entier (« espace » n'est pas « spa »).
 */
export function splitAnswer(
  text: string,
  links: LapLinks | undefined,
): AnswerPart[] {
  const parts = splitLapTimes(text, links);
  const m = links ? mentions.get(links) : undefined;
  if (!m || m.size === 0) return parts;
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(${[...m.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`,
    "giu",
  );
  return parts.flatMap<AnswerPart>((part) => {
    if (typeof part !== "string") return [part];
    const out: Array<string | { mention: TrackMention; word: string }> = [];
    let last = 0;
    for (const hit of part.matchAll(re)) {
      const mention = m.get(hit[1].toLowerCase());
      if (!mention) continue;
      // « Spa-Francorchamps », « Paul Ricard » : deux mots-clés du même circuit côte à côte → un seul drapeau.
      const prev = out[out.length - 1];
      const gap = part.slice(last, hit.index);
      if (prev && typeof prev !== "string" && prev.mention.track === mention.track && /^[\s\-–]{0,2}$/.test(gap)) {
        out[out.length - 1] = { mention: prev.mention.href ? prev.mention : mention, word: prev.word + gap + hit[1] };
        last = hit.index + hit[1].length;
        continue;
      }
      if (hit.index > last) out.push(gap);
      out.push({ mention, word: hit[1] });
      last = hit.index + hit[1].length;
    }
    if (last < part.length) out.push(part.slice(last));
    return out;
  });
}

/** Temps formaté → session ; `null` = temps ambigu (plusieurs sessions). */
export type LapLinks = Map<string, LapLink | null>;

export function addLapLink(links: LapLinks, seconds: number, sessionId: number, hint: string): void {
  if (!(seconds > 0) || !sessionId) return;
  const key = formatTime(seconds);
  const prev = links.get(key);
  if (prev === undefined) links.set(key, { sessionId, hint });
  else if (prev && prev.sessionId !== sessionId) links.set(key, null);
}

/** Temps au tour tel que l'écrit `formatTime` (ex. `2:26.707`, `59.812` exclu). */
const LAP_TIME = /(\d{1,2}:\d{2}\.\d{3})/g;

/**
 * Découpe un texte en morceaux : texte brut, ou temps relié à une session.
 * Sans lien connu, le temps reste du texte.
 */
export function splitLapTimes(
  text: string,
  links: LapLinks | undefined,
): Array<string | { time: string; link: LapLink }> {
  if (!links || links.size === 0) return [text];
  const out: Array<string | { time: string; link: LapLink }> = [];
  let last = 0;
  for (const m of text.matchAll(LAP_TIME)) {
    const link = links.get(m[1]);
    if (!link) continue;
    // Pas un morceau d'un nombre plus long (`12:26.7071`, `x2:26.707`).
    const before = text[m.index - 1];
    const after = text[m.index + m[1].length];
    if ((before && /[\d:.]/.test(before)) || (after && /\d/.test(after))) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ time: m[1], link });
    last = m.index + m[1].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

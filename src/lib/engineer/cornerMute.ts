/**
 * Virages muets (module pur) : le pilote choisit des virages où l'ingénieur se tait.
 *
 * - **Virages du circuit** : numérotation officielle quand le tracé colle à la fiche
 *   (`officialCornerLabels`), sinon ordre de détection sur le tracé (comme les notes
 *   vocales). Chaque virage = un numéro (« 3 », « 10A ») et la distance-tour du sommet.
 * - **Zone muette** : du freinage à la sortie, soit `ENTRY_M` m avant le sommet (plus
 *   une anticipation de `LEAD_S` s à la vitesse courante, pour qu'une phrase ne
 *   déborde pas dans le virage) jusqu'à `EXIT_M` m après.
 * - **Commandes** : « ne me parle pas dans ce virage », « silence au virage 3 »,
 *   « tu peux reparler au virage 3 » (six langues, plusieurs tournures).
 *
 * La sécurité et le spotter passent toujours ; le reste attend la sortie du virage
 * (garde de la file vocale, `mutedCornerStore.ts`).
 */

import { detectTrackCorners, officialCornerLabels } from "@/lib/trackCorners";
import type { Pt } from "@/lib/trackMapGeom";

/** Début de la zone muette avant le sommet (m) : freinage et entrée. */
export const ENTRY_M = 150;
/** Fin de la zone après le sommet (m) : sortie du virage. */
export const EXIT_M = 100;
/** Anticipation (s) : une phrase qui commencerait juste avant la zone attend aussi. */
export const LEAD_S = 2;
/** Anticipation maximale (m). */
const LEAD_MAX_M = 160;
/** « Ce virage » : virage le plus proche à moins de cette distance (m). */
export const HERE_MAX_M = 350;

export interface TrackCorner {
  /** Numéro dit par le pilote (« 3 », « 10A »). */
  n: string;
  /** Distance-tour du sommet (m). */
  dist: number;
}

/** Virages du circuit : numéros officiels si le tracé colle, sinon ordre du tour. */
export function trackCornerList(track: string, pts: Pt[], dists: number[]): TrackCorner[] {
  if (!pts || pts.length < 30 || dists.length !== pts.length) return [];
  const official = track ? officialCornerLabels(track, pts, dists) : [];
  if (official.length) return official.map((l) => ({ n: l.n.toUpperCase(), dist: dists[l.idx] })).sort((a, b) => a.dist - b.dist);
  return detectTrackCorners(pts, dists)
    .map((c) => c.dist)
    .sort((a, b) => a - b)
    .map((dist, i) => ({ n: String(i + 1), dist }));
}

/** Écart circulaire entre deux distances-tour (m). */
function gapOnLap(a: number, b: number, lapLen: number): number {
  const d = Math.abs(a - b);
  return lapLen > 0 ? Math.min(d, lapLen - d) : d;
}

/** « Ce virage » : le plus proche de la voiture (dedans, juste avant ou juste après). */
export function cornerHere(list: readonly TrackCorner[], lapDist: number, lapLen: number): TrackCorner | null {
  let best: TrackCorner | null = null;
  let bestGap = HERE_MAX_M;
  for (const c of list) {
    const g = gapOnLap(c.dist, lapDist, lapLen);
    if (g <= bestGap) {
      bestGap = g;
      best = c;
    }
  }
  return best;
}

/** Virage par son numéro (« 3 », « 10a »). */
export function findCorner(list: readonly TrackCorner[], n: string): TrackCorner | null {
  const k = n.replace(/\s+/g, "").toUpperCase();
  return list.find((c) => c.n === k) ?? null;
}

/**
 * La voiture est-elle dans (ou à l'approche immédiate de) un virage muet ?
 * `speedMs` : vitesse (m/s), pour l'anticipation.
 */
export function inMutedZone(muted: readonly TrackCorner[], lapDist: number, lapLen: number, speedMs: number): boolean {
  if (!muted.length || !(lapLen > 0)) return false;
  const lead = Math.min(LEAD_MAX_M, Math.max(0, speedMs) * LEAD_S);
  for (const c of muted) {
    // Distance signée du sommet, ramenée dans ]-L/2, L/2] (tour bouclé compris).
    let d = lapDist - c.dist;
    if (d > lapLen / 2) d -= lapLen;
    if (d <= -lapLen / 2) d += lapLen;
    if (d >= -(ENTRY_M + lead) && d <= EXIT_M) return true;
  }
  return false;
}

// ── Commandes vocales ────────────────────────────────────────────────────────

export interface CornerCommand {
  mute: boolean;
  /** Numéro cité, ou null pour « ce virage ». */
  n: string | null;
}

/** Mot « virage » (texte normalisé : sans accents, minuscules). */
const CORNER_WORD: Record<string, string> = {
  fr: "virage",
  en: "(?:corner|turn)",
  es: "curva",
  de: "kurve",
  it: "curva",
  pt: "curva",
};
/** « Ce virage » (celui où l'on est). */
const HERE_RX: Record<string, RegExp> = {
  fr: /\b(ce|cet|le) virage( la| ci)?\b(?! \d)/,
  en: /\b(this|that|the) (corner|turn)\b(?! \d)/,
  es: /\b(esta|esa|la) curva\b(?! \d)/,
  de: /\b(diese[rnm]?|der|die) kurve\b(?! \d)/,
  it: /\b(questa|quella|la) curva\b(?! \d)/,
  pt: /\b(esta|essa|nesta|nessa|a) curva\b(?! \d)/,
};
/** Demande de silence. */
const MUTE_RX: Record<string, RegExp> = {
  fr: /\b(ne me parle (pas|plus|jamais)|parle moi pas|silence|tais toi|taisez vous|pas d annonces?|pas de radio|aucune annonce|laisse moi tranquille|te tais|tu te tais|chut)\b/,
  en: /\b(don t talk|dont talk|do not talk|don t speak|no talking|silence|quiet|no radio|no calls|mute|shut up|leave me alone)\b/,
  es: /\b(no me hables|no hables|silencio|callate|sin radio|nada de radio|no digas nada)\b/,
  de: /\b(sprich nicht|rede nicht|nicht reden|nicht sprechen|ruhe|still|funkstille|keine ansagen|kein funk|sei leise)\b/,
  it: /\b(non parlarmi|non parlare|silenzio|zitto|niente radio|stai zitto)\b/,
  pt: /\b(nao fala|nao fale|nao fales|nao me fala|nao me fales|silencio|quieto|sem radio|fica calado|fique calado|cala)\b/,
};
/** Levée du silence (cherchée d'abord : « plus de silence » n'est pas un silence). */
const UNMUTE_RX: Record<string, RegExp> = {
  fr: /\b(tu peux (re)?parler|reparle|tu peux de nouveau parler|tu peux parler de nouveau|plus de silence|fin du silence|annule le silence|enleve le silence|retire le silence|parle de nouveau)\b/,
  en: /\b(you can (talk|speak)|talk again|speak again|unmute|no more silence|end the silence|cancel the silence)\b/,
  es: /\b(puedes (volver a )?hablar|vuelve a hablar|ya puedes hablar|quita el silencio|fin del silencio)\b/,
  de: /\b(du kannst wieder|du darfst wieder|wieder reden|wieder sprechen|kein schweigen mehr|stille aufheben)\b/,
  it: /\b(puoi (ri)?parlare|torna a parlare|parla pure|togli il silenzio|niente piu silenzio)\b/,
  pt: /\b(podes? (voltar a )?falar|volta a falar|volte a falar|voltar a falar|tira o silencio|fim do silencio)\b/,
};

const lng = (lang: string) => {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  return l in CORNER_WORD ? l : "en";
};

/**
 * Commande « virage muet » dans un texte normalisé (`router.normalize`), ou null.
 * Il faut un virage cité (numéro ou « ce virage ») **et** une demande de silence
 * (ou sa levée).
 */
export function parseCornerCommand(norm: string, lang: string): CornerCommand | null {
  const l = lng(lang);
  const n = ` ${norm} `;
  const word = CORNER_WORD[l];
  // « virage 3 », « virage numéro 3 », « turn 10a », « Kurve Nummer 3 ».
  const num = new RegExp(`\\b${word} (?:(?:n|no|numero|number|nummer|nr|num)\\s)?(\\d{1,2}[ab]?)(?![a-z0-9])`).exec(n);
  // « au 3e virage », « 3rd turn ».
  const ord = num ? null : new RegExp(`\\b(\\d{1,2})(?:e|eme|er|ere|st|nd|rd|th|o|a|te|ten)? ${word}\\b`).exec(n);
  const here = !num && !ord && HERE_RX[l].test(n);
  if (!num && !ord && !here) return null;
  const unmute = UNMUTE_RX[l].test(n);
  const mute = !unmute && MUTE_RX[l].test(n);
  if (!unmute && !mute) return null;
  const label = num?.[1] ?? ord?.[1] ?? null;
  return { mute, n: label ? label.toUpperCase() : null };
}

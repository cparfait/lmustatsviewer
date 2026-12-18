/**
 * Noms de virages pour la voix (module pur).
 *
 * Le coach numérote ses virages lui-même (ordre de détection sur ses mesures),
 * les cartes affichent la numérotation **officielle** (`trackCorners.ts` : positions
 * de la fiche, contrôlées sur le tracé réel). Ici on rapproche les deux par la distance : le sommet
 * d'un virage du coach (identifiant `c<distance>`) est rattaché au repère
 * officiel le plus proche, à moins de `MATCH_M`. On peut alors dire « virage 1,
 * La Source » au lieu de « virage 3 ».
 */

import { CORNER_LANDMARKS } from "@/data/cornerNames";
import { cornerTableFor, detectTrackCorners, officialCornerLabels, outlineComplete } from "@/lib/trackCorners";
import type { Pt } from "@/lib/trackMapGeom";

/** Écart maximal sommet du coach ↔ repère officiel (m). */
export const MATCH_M = 80;

export interface NamedCorner {
  dist: number;
  n: string;
  name: string | null;
}

/** Repères officiels avec leur distance-tour (vide si le circuit ne colle pas). */
export function officialCornerDists(track: string, pts: Pt[], dists: number[], lapLen = 0): NamedCorner[] {
  return officialCornerLabels(track, pts, dists, undefined, lapLen).map((l) => ({ dist: dists[l.idx], n: l.n, name: l.name }));
}

/** Distance du sommet d'après l'identifiant de virage du coach (`c1234`). */
export function apexFromUid(uid: string | null | undefined): number | null {
  const m = /^c(\d+)$/.exec(uid ?? "");
  return m ? Number(m[1]) : null;
}

/** Repère officiel le plus proche d'une distance-tour (tour bouclé compris). */
export function nearestCorner(list: NamedCorner[], dist: number, lapLen: number): NamedCorner | null {
  let best: NamedCorner | null = null;
  let bestGap = MATCH_M;
  for (const c of list) {
    let gap = Math.abs(c.dist - dist);
    if (lapLen > 0) gap = Math.min(gap, lapLen - gap);
    if (gap <= bestGap) {
      bestGap = gap;
      best = c;
    }
  }
  return best;
}

/**
 * Libellé écrit, au format de la liste « Corners of this track » jointe à l'IA :
 * « La Source (T1) », ou « T10A » (numéro officiel seul).
 */
export function listLabel(c: { n: string; name: string | null }): string {
  return c.name ? `${c.name} (T${c.n})` : `T${c.n}`;
}

/** Libellé parlé : le nom s'il existe (« La Source »), sinon le numéro (« 10A ») ; jamais les deux. */
export function spokenCorner(c: NamedCorner): string {
  return c.name ?? c.n;
}

/**
 * Virages du tracé dans l'ordre du tour, numérotés 1, 2, 3… : la numérotation
 * de repli quand le circuit n'a pas de fiche officielle qui colle. C'est celle
 * des notes vocales et du silence par virage (`cornerMute.trackCornerList`).
 */
export function trackOrderCorners(pts: Pt[], dists: number[]): NamedCorner[] {
  return detectTrackCorners(pts, dists)
    .map((c) => c.dist)
    .sort((a, b) => a - b)
    .map((dist, i) => ({ dist, n: String(i + 1), name: null }));
}

/**
 * Virages d'un circuit, les mêmes partout (radio, carte Live, télémétrie) : fiche
 * officielle si elle colle au tracé, sinon ordre du tour. Vide tant que le tracé est
 * incomplet : compter sur un tour à moitié appris donnerait des numéros qui bougent.
 */
export function circuitCorners(names: readonly (string | null | undefined)[], pts: Pt[], dists: number[], lapLen: number): NamedCorner[] {
  if (pts.length !== dists.length || !outlineComplete(dists, lapLen)) return [];
  for (const name of names) {
    const list = name ? officialCornerDists(name, pts, dists, lapLen) : [];
    if (list.length) return list;
  }
  return withLandmarks(names, trackOrderCorners(pts, dists), detectTrackCorners(pts, dists), lapLen > 0 ? lapLen : dists[dists.length - 1] + 10);
}

/** Étendue maximale d'un nom pour qu'il désigne à lui seul l'endroit d'un conseil (m). */
const NAME_SPAN_M = 400;

/** Écart maximal entre un nom et le virage du tracé qui le porte (m). */
const LANDMARK_M = 80;

/** Ajoute les noms connus d'un circuit sans numérotation officielle (même sens, même endroit). */
function withLandmarks(names: readonly (string | null | undefined)[], list: NamedCorner[], found: { dist: number; dir: number }[], len: number): NamedCorner[] {
  const marks = names.map((n) => (n ? cornerTableFor(n, CORNER_LANDMARKS) : null)).find(Boolean);
  if (!marks || Math.abs(len / marks.measuredM - 1) > 0.025) return list;
  return list.map((c) => {
    const dir = found.find((f) => f.dist === c.dist)?.dir;
    const gap = (at = Infinity) => Math.abs((at * len) / marks.measuredM - c.dist);
    const near = marks.corners.filter((m) => m.dir === dir && gap(m.at) <= LANDMARK_M).sort((a, b) => gap(a.at) - gap(b.at))[0];
    return near ? { ...c, name: near.name } : c;
  });
}

/**
 * Registre partagé des repères du circuit courant, mis à jour par l'ingénieur
 * (qui reçoit le tracé live) et lu par le coach au moment de parler. Sans fiche
 * officielle, la voix prend l'ordre du tour sur le tracé (comme les notes vocales)
 * plutôt que l'ordre de détection du coach, qui bouge d'une référence à l'autre. Le contexte
 * de l'IA (`labelForUid`, `labelAt`) prend les mêmes repères : elle redit ce que la radio a dit.
 */
class CornerNamer {
  private track = "";
  private count = 0;
  private list: NamedCorner[] = [];
  private fallback: NamedCorner[] = [];
  private lapLen = 0;
  private names = true;

  /** `names` : dire les noms et situer les annonces (réglage « noms des virages »). Les numéros sont toujours ceux du circuit. */
  update(track: string, pts: Pt[], dists: number[], lapLen: number, names = true) {
    this.names = names;
    // Recalcul seulement si le circuit change ou si le tracé a grossi.
    if (track === this.track && pts.length === this.count) return;
    this.track = track;
    this.count = pts.length;
    this.lapLen = lapLen;
    this.list = track && pts.length >= 30 ? officialCornerDists(track, pts, dists, lapLen) : [];
    this.fallback = this.list.length ? [] : circuitCorners([track], pts, dists, lapLen);
  }

  /** Repères dits à la radio : officiels, sinon l'ordre du tour sur le tracé. */
  private get spoken(): NamedCorner[] {
    return this.list.length ? this.list : this.fallback;
  }

  /** Nom du virage du coach à dire, sinon son numéro ; null si inconnu. */
  forUid(uid: string | null | undefined): string | null {
    const d = apexFromUid(uid);
    if (d == null || !this.spoken.length) return null;
    const c = nearestCorner(this.spoken, d, this.lapLen);
    if (!c) return null;
    // Un nom qui couvre une longue série (Virages Porsche, 860 m) ne dit pas lequel : numéro.
    const same = this.spoken.filter((k) => k.name === c.name).map((k) => k.dist);
    return this.names && Math.max(...same) - Math.min(...same) <= NAME_SPAN_M ? spokenCorner(c) : c.n;
  }

  /** Numéro seul (« 1 », « 10A ») du virage du coach, pour la pastille du widget ; null si inconnu. */
  numberForUid(uid: string | null | undefined): string | null {
    const d = apexFromUid(uid);
    if (d == null || !this.spoken.length) return null;
    return nearestCorner(this.spoken, d, this.lapLen)?.n ?? null;
  }

  /** Sans fiche officielle, le nom seul : « T12 » passerait pour un numéro officiel. */
  private written(c: NamedCorner): string | null {
    return this.list.length ? listLabel(c) : c.name;
  }

  /** Libellé écrit (« La Source (T1) ») du virage du coach, pour le contexte IA ; null si inconnu. */
  labelForUid(uid: string | null | undefined): string | null {
    const d = apexFromUid(uid);
    if (d == null || !this.spoken.length) return null;
    const c = nearestCorner(this.spoken, d, this.lapLen);
    return c ? this.written(c) : null;
  }

  /** Libellé parlé du repère officiel à moins de `maxM` d'une distance-tour, ou null. */
  near(dist: number, maxM = 150): string | null {
    if (!this.names || !this.spoken.length) return null;
    let best: NamedCorner | null = null;
    let bestGap = maxM;
    for (const c of this.spoken) {
      let gap = Math.abs(c.dist - dist);
      if (this.lapLen > 0) gap = Math.min(gap, this.lapLen - gap);
      if (gap <= bestGap) {
        bestGap = gap;
        best = c;
      }
    }
    return best ? spokenCorner(best) : null;
  }

  /** Libellé écrit (« La Source (T1) ») du repère à moins de `maxM` d'une distance-tour, ou null. */
  labelAt(dist: number, maxM = 150): string | null {
    let best: NamedCorner | null = null;
    let bestGap = maxM;
    for (const c of this.spoken) {
      let gap = Math.abs(c.dist - dist);
      if (this.lapLen > 0) gap = Math.min(gap, this.lapLen - gap);
      if (gap <= bestGap) {
        bestGap = gap;
        best = c;
      }
    }
    return best ? this.written(best) : null;
  }

  get known(): NamedCorner[] {
    return this.list;
  }
}

export const cornerNamer = new CornerNamer();

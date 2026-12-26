/**
 * Preuves d'une zone de freinage face au tour de référence (module pur) : où l'on
 * commence à freiner, vitesse mini, vitesse en sortie, et temps de la zone. Tout
 * vient des traces des deux tours, chacune sur son propre axe de distance.
 */

/** Seuil d'appui sur la pédale de frein (%) qui marque le début du freinage. */
export const BRAKE_ON_PCT = 5;
/** Mètres avant le point de freinage où l'on cherche celui de la référence. */
export const SEARCH_BEFORE_M = 150;
/** Mètres après l'apex où l'on lit la vitesse de sortie. */
export const EXIT_AFTER_M = 100;

export interface LapTrace {
  dist: number[];
  speed: number[];
  brake: number[];
  /** Accélérateur (%) : nécessaire au seul repère « à fond ». */
  throttle?: number[];
}

export interface BrakeZoneEvidence {
  brakeDist: number;
  refBrakeDist: number | null;
  minSpeed: number;
  refMinSpeed: number | null;
  exitSpeed: number | null;
  refExitSpeed: number | null;
  /** Temps perdu (+) ou gagné (−) sur la zone (s). */
  zoneDelta: number | null;
}

/** Index du premier point à la distance `d` ou au-delà (distance croissante). */
function indexAt(dist: number[], d: number): number {
  let lo = 0;
  let hi = dist.length - 1;
  if (hi < 0) return -1;
  if (d > dist[hi]) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] < d) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function speedAt(t: LapTrace, d: number): number | null {
  const i = indexAt(t.dist, d);
  return i >= 0 && Number.isFinite(t.speed[i]) ? t.speed[i] : null;
}

/** Frein relâché puis repris sur moins que ça, sans que la voiture reprenne de la vitesse : un seul freinage. */
const SAME_BRAKING_M = 40;

/** Index où commence vraiment le freinage dont l'appui débute en `k` : une courte levée de pied ne le coupe pas. */
function brakingStart(t: LapTrace, k: number): number {
  let start = k;
  for (;;) {
    let j = start - 1;
    while (j >= 0 && t.brake[j] < BRAKE_ON_PCT && t.dist[start] - t.dist[j] <= SAME_BRAKING_M) j--;
    if (j < 0 || t.brake[j] < BRAKE_ON_PCT || t.speed[start] > t.speed[j] + 1) return start;
    while (j > 0 && t.brake[j - 1] >= BRAKE_ON_PCT) j--;
    start = j;
  }
}

/**
 * Début du freinage de la référence dans la fenêtre [`from`, `to`] ; null s'il n'y en a pas.
 * Même définition que pour le tour courant (`detectCorners`) : début du dernier appui avant
 * l'apex, pas le premier front montant de la fenêtre (audit 2026-12-19, T-12).
 */
function brakeOnset(t: LapTrace, from: number, to: number): number | null {
  const a = indexAt(t.dist, Math.max(from, t.dist[0] ?? 0));
  if (a < 0) return null;
  let onset: number | null = null;
  for (let i = Math.max(a, 1); i < t.dist.length && t.dist[i] <= to; i++) {
    if (t.brake[i] >= BRAKE_ON_PCT && t.brake[i - 1] < BRAKE_ON_PCT) onset = i;
  }
  return onset == null ? null : t.dist[brakingStart(t, onset)];
}

/** Preuves d'un virage (`brakeDist`, `apexDist`, `minSpeed` du tour courant). */
export function brakeZoneEvidence(
  corner: { brakeDist: number; apexDist: number; minSpeed: number; refMinSpeed: number | null; timeLost: number | null },
  cur: LapTrace,
  ref: LapTrace | null,
): BrakeZoneEvidence {
  const exitAt = corner.apexDist + EXIT_AFTER_M;
  const at = indexAt(cur.dist, corner.brakeDist);
  return {
    // Même lecture que la référence : un appui repris ne décale pas le début du freinage.
    brakeDist: at >= 0 && cur.brake[at] >= BRAKE_ON_PCT ? cur.dist[brakingStart(cur, at)] : corner.brakeDist,
    refBrakeDist: ref ? brakeOnset(ref, corner.brakeDist - SEARCH_BEFORE_M, corner.apexDist) : null,
    minSpeed: corner.minSpeed,
    refMinSpeed: corner.refMinSpeed,
    exitSpeed: speedAt(cur, exitAt),
    refExitSpeed: ref ? speedAt(ref, exitAt) : null,
    zoneDelta: corner.timeLost,
  };
}

/**
 * Accélérateur (%) à partir duquel on est « à fond ». Pas 95 : selon la pédale et le mélange, le
 * canal du jeu plafonne entre 88 et 98 % en pleine ligne droite (mesuré à Spa).
 */
export const FULL_THROTTLE_PCT = 85;
/** Mètres pendant lesquels l'accélérateur doit rester à fond : un coup de gaz ne compte pas. */
const FULL_HOLD_M = 15;
/** Marge autour du virage où l'on cherche le point le plus lent de l'autre tour (m). */
const APEX_SEARCH_M = 100;

export const MARKERS = ["brake", "release", "slow", "full"] as const;
export type MarkerKind = (typeof MARKERS)[number];
/** Distance (m) de chaque repère ; `null` quand le virage n'en a pas (ni frein, ni lever de pied). */
export type CornerMarkers = Record<MarkerKind, number | null>;

/**
 * Les quatre repères d'un virage sur un tour : début du freinage, frein lâché, point le plus
 * lent, retour à fond. `end` : début du virage suivant (ou fin du tour), pour ne pas lui prendre
 * ses repères. Avec `own`, le tour est celui où le virage a été découpé : son point le plus lent
 * est déjà connu. Sinon tout est relu sur la trace, autour de l'endroit du virage.
 */
export function cornerMarkers(corner: { brakeDist: number; apexDist: number }, t: LapTrace, end: number, own = false): CornerMarkers {
  const out: CornerMarkers = { brake: null, release: null, slow: null, full: null };
  const n = t.dist.length;
  if (n < 2) return out;
  const near = (d: number) => {
    const k = indexAt(t.dist, d);
    return k < 0 ? n - 1 : k;
  };
  const last = near(end);
  // Point le plus lent.
  let slow: number;
  if (own) slow = near(corner.apexDist);
  else {
    const a = near(Math.max(corner.brakeDist, corner.apexDist - APEX_SEARCH_M));
    const b = Math.min(last, near(corner.apexDist + APEX_SEARCH_M));
    slow = a;
    for (let k = a; k <= b; k++) if (t.speed[k] < t.speed[slow]) slow = k;
    // Au bord de la fenêtre : ce tour ne ralentit pas ici, il n'y a pas de creux à lire.
    if (slow === a || slow === b) slow = -1;
  }
  if (slow >= 0) out.slow = t.dist[slow];
  const apex = slow >= 0 ? slow : near(corner.apexDist);

  // Freinage : pic avant le point le plus lent, puis premier passage sous le seuil.
  const onset = own ? null : brakeOnset(t, corner.brakeDist - SEARCH_BEFORE_M, t.dist[apex]);
  const from = own ? brakingStart(t, near(corner.brakeDist)) : onset != null ? near(onset) : -1;
  if (from >= 0 && from <= apex) {
    let peak = from;
    for (let k = from; k <= apex; k++) if (t.brake[k] > t.brake[peak]) peak = k;
    if (t.brake[peak] >= BRAKE_ON_PCT) {
      out.brake = t.dist[from];
      for (let k = peak; k <= last; k++)
        if (t.brake[k] < BRAKE_ON_PCT) {
          out.release = t.dist[k];
          break;
        }
    }
  }

  // Retour à fond : seulement si le pied a été levé.
  const th = t.throttle;
  if (th?.length && th[apex] < FULL_THROTTLE_PCT) {
    for (let k = apex; k <= last; k++) {
      if (th[k] < FULL_THROTTLE_PCT) continue;
      let j = k;
      while (j < last && th[j + 1] >= FULL_THROTTLE_PCT && t.dist[j] - t.dist[k] < FULL_HOLD_M) j++;
      if (t.dist[j] - t.dist[k] >= FULL_HOLD_M || j === last) {
        out.full = t.dist[k];
        break;
      }
      k = j;
    }
  }
  return out;
}

/** Écart (m) de chaque repère face à la référence : + = plus loin, donc plus tard. */
export function markerGaps(cur: CornerMarkers, ref: CornerMarkers): Record<MarkerKind, number | null> {
  const gap = (k: MarkerKind) => (cur[k] != null && ref[k] != null ? Math.round(cur[k] - ref[k]) : null);
  return { brake: gap("brake"), release: gap("release"), slow: gap("slow"), full: gap("full") };
}

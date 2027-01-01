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

/** Appui repris avant ça (m), sans que la voiture ait repris de la vitesse : toujours le même freinage. */
const SAME_BRAKING_M = 150;
/** Vitesse reprise (km/h) à partir de laquelle l'appui suivant est un autre freinage. */
const REGAIN_KMH = 1;
/** Un appui qui ralentit moins que ça (km/h) est un effleurement : il ne cache pas le vrai freinage. */
const BRUSH_KMH = 10;

/**
 * Début du freinage qui mène à l'apex (indices), cherché à partir de `from` : **la** définition
 * du point de freinage, commune aux virages détectés, à la carte et au coach (tour de
 * référence et tour en cours). Les appuis sont réunis tant que la voiture ne reprend pas de
 * vitesse ; on garde le dernier qui ralentit vraiment, sinon le plus fort. −1 sans freinage,
 * ou s'il finit à plus de `maxBackM` mètres de l'apex.
 *
 * Mesuré sur 23 tours réels (172 freinages) : 14 débuts faux de plus de 8 m, contre 59 avec le
 * seul dernier appui (audit 2027-01-01, K-1).
 */
export function brakingBefore(t: Pick<LapTrace, "dist" | "speed" | "brake">, from: number, apex: number, maxBackM = Infinity): number {
  const on = (i: number) => t.brake[i] >= BRAKE_ON_PCT;
  let last = -1;
  let hardest = -1;
  let hardestDrop = -1;
  let k = Math.max(0, from);
  while (k <= apex) {
    if (!on(k)) {
      k++;
      continue;
    }
    const start = k;
    let low = t.speed[k];
    let released = k;
    for (;;) {
      for (; k <= apex && on(k); k++) low = Math.min(low, t.speed[k]);
      released = k - 1;
      let j = k;
      for (; j <= apex && !on(j) && t.speed[j] <= t.speed[released] + REGAIN_KMH && t.dist[j] - t.dist[released] <= SAME_BRAKING_M; j++) low = Math.min(low, t.speed[j]);
      k = j;
      if (j > apex || !on(j)) break;
    }
    if (t.dist[apex] - t.dist[released] > maxBackM) continue;
    const drop = t.speed[start] - low;
    if (drop >= BRUSH_KMH) last = start;
    if (drop > hardestDrop) {
      hardestDrop = drop;
      hardest = start;
    }
  }
  return last >= 0 ? last : hardest;
}

/** Début du freinage dans la fenêtre [`from`, `to`] (m) ; null s'il n'y en a pas. */
function brakeOnset(t: LapTrace, from: number, to: number): number | null {
  let a = indexAt(t.dist, Math.max(from, t.dist[0] ?? 0));
  if (a < 0) return null;
  // Déjà sur le frein au début de la fenêtre : c'est le freinage du virage d'avant.
  while (a < t.dist.length && t.brake[a] >= BRAKE_ON_PCT) a++;
  let b = a;
  while (b + 1 < t.dist.length && t.dist[b + 1] <= to) b++;
  const k = b < t.dist.length ? brakingBefore(t, a, b) : -1;
  return k < 0 ? null : t.dist[k];
}

/** Preuves d'un virage (`brakeDist`, `apexDist`, `minSpeed` du tour courant). */
export function brakeZoneEvidence(
  corner: { brakeDist: number; apexDist: number; minSpeed: number; refMinSpeed: number | null; timeLost: number | null },
  cur: LapTrace,
  ref: LapTrace | null,
): BrakeZoneEvidence {
  const exitAt = corner.apexDist + EXIT_AFTER_M;
  const from = corner.brakeDist - SEARCH_BEFORE_M;
  return {
    // Même lecture que la référence : un appui repris ne décale pas le début du freinage.
    brakeDist: brakeOnset(cur, from, corner.apexDist) ?? corner.brakeDist,
    refBrakeDist: ref ? brakeOnset(ref, from, corner.apexDist) : null,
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
  // Sur mon tour, un freinage commun à deux virages est coupé entre les deux : on part de là.
  const onset = brakeOnset(t, corner.brakeDist - SEARCH_BEFORE_M, t.dist[apex]) ?? (own ? corner.brakeDist : null);
  const from = onset != null ? near(onset) : -1;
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

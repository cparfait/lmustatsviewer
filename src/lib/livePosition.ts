/**
 * Position du joueur **dans sa classe** (live), partagée par la page Live, les
 * overlays et le coach IA. En multiclasse, la position générale mélange des
 * voitures qui ne se battent pas entre elles : la classe passe en premier, la
 * générale reste affichée à côté.
 *
 * `class_position` est calculé côté Rust en regroupant par `vehicle_class` brut ;
 * on regroupe ici de la même façon pour rester cohérent.
 */

import type { LiveStanding } from "./api";

export interface PlayerClassPosition {
  /** Position dans la classe (1 = leader de classe). */
  classPos: number;
  /** Nombre de voitures de la classe. */
  classCount: number;
  /** Position générale. */
  overall: number;
  /** Nombre total de voitures. */
  total: number;
  /** Plusieurs classes en piste. */
  multiclass: boolean;
  /** Leader de la classe (null si c'est le joueur ou introuvable). */
  classLeader: LiveStanding | null;
  /** Voiture de la classe juste devant (null si leader de classe). */
  classAhead: LiveStanding | null;
}

/** Plusieurs classes présentes dans le classement live. */
export function isMulticlass(standings: readonly Pick<LiveStanding, "vehicle_class">[]): boolean {
  const first = standings[0]?.vehicle_class;
  return standings.some((s) => s.vehicle_class !== first);
}

/**
 * Classe dans laquelle on raisonne pour le joueur (place, meilleur tour, sortie des stands), ou
 * null pour le classement général : réglage coupé, une seule classe en piste, ou joueur **seul
 * de sa classe**, dont la place de classe vaut toujours 1 (« Victoire ! » en finissant 19e sur
 * 19, audit du 01/01, V-2). Seul endroit où cette règle est écrite.
 */
export function scopeClass(
  standings: readonly Pick<LiveStanding, "is_player" | "vehicle_class" | "class_position">[],
  classScope = true,
): string | null {
  const me = standings.find((s) => s.is_player);
  if (!classScope || !me || !(me.class_position > 0) || !isMulticlass(standings)) return null;
  const rival = me.class_position > 1 || standings.some((s) => !s.is_player && s.vehicle_class === me.vehicle_class);
  return rival ? me.vehicle_class : null;
}

export function playerClassPosition(standings: LiveStanding[]): PlayerClassPosition | null {
  const me = standings.find((s) => s.is_player);
  if (!me || me.position <= 0) return null;
  const mates = standings.filter((s) => s.vehicle_class === me.vehicle_class);
  const classPos = me.class_position > 0 ? me.class_position : me.position;
  return {
    classPos,
    classCount: mates.length,
    overall: me.position,
    total: standings.length,
    multiclass: isMulticlass(standings),
    classLeader: classPos > 1 ? (mates.find((s) => s.class_position === 1) ?? null) : null,
    classAhead: classPos > 1 ? (mates.find((s) => s.class_position === classPos - 1) ?? null) : null,
  };
}

/**
 * Moins d'un tour entre ces deux voitures ? Le jeu compte les tours de retard sur le leader
 * **général** : dès qu'il roule entre deux GT3 qui se suivent à 3 s, leurs comptes diffèrent et
 * elles passaient pour « à un tour » (« tu ressors P1 », en vrai P10 ; audit du 01/01, C-2). On
 * compare alors les tours bouclés et la place sur la piste. Seul endroit où cette règle est
 * écrite : ne jamais comparer `laps_behind_leader` de deux voitures ailleurs.
 */
export function sameLap(a: LiveStanding, b: LiveStanding): boolean {
  if (a.laps_behind_leader === b.laps_behind_leader) return true;
  const [front, back] = a.position <= b.position ? [a, b] : [b, a];
  const laps = front.total_laps - back.total_laps;
  // Un tour de plus au compteur : la première a déjà passé la ligne, pas encore la seconde.
  return laps === 0 ? front.lap_dist > back.lap_dist : laps === 1 && front.lap_dist < back.lap_dist;
}

/**
 * Écart (s) entre deux voitures du même tour (`sameLap`) ; null sinon, ou s'il est inconnu.
 * Dans le tour du leader : différence des retards sur lui. Voitures à un tour : ce retard ne dit
 * plus rien de sûr, on additionne les écarts de place en place (`standings`, toutes classes) ;
 * à défaut, la distance qui les sépare au rythme de la seconde (`trackLen`, 0 = inconnue).
 */
export function gapBetween(ahead: LiveStanding, behind: LiveStanding, standings: readonly LiveStanding[], trackLen = 0): number | null {
  if (!sameLap(ahead, behind)) return null;
  const diff = behind.time_behind_leader - ahead.time_behind_leader;
  const byLeader = Number.isFinite(diff) && diff >= 0 ? diff : null;
  const sameCount = ahead.laps_behind_leader === behind.laps_behind_leader;
  if (sameCount && !(ahead.laps_behind_leader > 0)) return byLeader;
  let sum = 0;
  let places = 0;
  for (const s of standings) {
    if (!(s.position > ahead.position && s.position <= behind.position)) continue;
    sum += s.time_behind_next > 0 ? s.time_behind_next : NaN;
    places++;
  }
  if (sum > 0 && places === behind.position - ahead.position) return sum;
  if (sameCount) return byLeader;
  const lap = behind.best_lap_time > 0 ? behind.best_lap_time : behind.last_lap_time;
  const laps = ahead.total_laps - behind.total_laps + (ahead.lap_dist - behind.lap_dist) / trackLen;
  return trackLen > 0 && lap > 0 && laps > 0 ? laps * lap : null;
}

/** Écart (s) avec une autre voiture, devant ou derrière au classement ; null comme `gapBetween`. */
export function gapWith(me: LiveStanding, other: LiveStanding, standings: readonly LiveStanding[], trackLen = 0): number | null {
  const inClass = me.vehicle_class === other.vehicle_class && me.class_position !== other.class_position;
  const ahead = inClass ? other.class_position < me.class_position : other.position < me.position;
  return ahead ? gapBetween(other, me, standings, trackLen) : gapBetween(me, other, standings, trackLen);
}

/**
 * Position « annoncée » du joueur et ses voisins directs, pour l'ingénieur
 * vocal (annonces, statut, réponses parlées). En multiclasse avec
 * `classScope`, tout est ramené à la classe du joueur : place dans la classe,
 * voiture de la classe devant/derrière, écarts entre elles. Sinon (monoclasse,
 * ou réglage désactivé) : classement général, comme historiquement. Seul de sa
 * classe : général aussi, « en tête en GT3 » ne voulait rien dire au 19e rang et
 * aucune place gagnée ou perdue n'était annoncée.
 */
export interface ScopedPosition {
  /** Place annoncée (classe ou générale). */
  pos: number;
  /** Nom brut de la classe si la position est ramenée à la classe, sinon null. */
  cls: string | null;
  /** Voiture juste devant / derrière dans ce classement. */
  ahead: LiveStanding | null;
  behind: LiveStanding | null;
  /** Écarts (s) ; null si inconnus ou à un tour d'écart. */
  gapAhead: number | null;
  gapBehind: number | null;
  gapLeader: number | null;
}

export function scopedPosition(standings: LiveStanding[], classScope: boolean, trackLen = 0): ScopedPosition | null {
  const me = standings.find((s) => s.is_player);
  if (!me || me.position <= 0) return null;
  const pos0 = (x: number | undefined | null) => (x != null && x > 0 ? x : null);

  if (scopeClass(standings, classScope) != null) {
    const pos = me.class_position;
    const mate = (p: number) =>
      standings.find((s) => s.vehicle_class === me.vehicle_class && s.class_position === p) ?? null;
    const ahead = pos > 1 ? mate(pos - 1) : null;
    const behind = mate(pos + 1);
    const leader = pos > 1 ? mate(1) : null;
    return {
      pos,
      cls: me.vehicle_class,
      ahead,
      behind,
      gapAhead: ahead ? pos0(gapBetween(ahead, me, standings, trackLen)) : null,
      gapBehind: behind ? pos0(gapBetween(me, behind, standings, trackLen)) : null,
      gapLeader: leader ? pos0(gapBetween(leader, me, standings, trackLen)) : null,
    };
  }

  const pos = me.position;
  const ahead = pos > 1 ? (standings.find((s) => s.position === pos - 1) ?? null) : null;
  const behind = standings.find((s) => s.position === pos + 1) ?? null;
  return {
    pos,
    cls: null,
    ahead,
    behind,
    // Général : écarts fournis par le jeu (au précédent / au leader), seulement au même
    // tour — sinon le jeu donne un temps sans les tours (« leader à 12 s » à un tour).
    gapAhead: pos > 1 && ahead && sameLap(ahead, me) ? pos0(me.time_behind_next) : null,
    gapBehind: behind && sameLap(me, behind) ? pos0(behind.time_behind_next) : null,
    gapLeader: pos > 1 && me.laps_behind_leader === 0 ? pos0(me.time_behind_leader) : null,
  };
}

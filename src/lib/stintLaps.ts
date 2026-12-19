/**
 * Tours du relais en cours (module pur) : liste des chronos depuis la dernière
 * sortie des stands, moyenne et meilleur du relais, résumé des relais précédents.
 *
 * Alimenté trame par trame par l'overlay « Tours du relais ». Un relais se termine
 * à un arrêt compté par le jeu (`num_pitstops`) ou à une sortie des stands (retour
 * au garage en essais, que le jeu ne compte pas). Les tours passés par la voie des
 * stands (entrée / sortie) sont marqués `pit` et exclus de la moyenne.
 */

export interface StintLap {
  /** Numéro du tour dans la séance. */
  lap: number;
  /** Chrono (s) ; 0 = tour sans temps. */
  time: number;
  /** Tour d'entrée ou de sortie des stands. */
  pit: boolean;
}

export interface StintSummary {
  /** Numéro du relais (1 = premier). */
  stint: number;
  /** Tours bouclés pendant le relais. */
  laps: number;
  /** Moyenne des tours lancés (s) ; 0 si aucun. */
  avg: number;
  /** Meilleur tour lancé (s) ; 0 si aucun. */
  best: number;
}

export interface StintLapsState {
  /** Identité de la séance (circuit + type) : un changement remet tout à zéro. */
  key: string;
  /** -1 tant qu'aucune trame n'a été vue. */
  lastTotal: number;
  lastPits: number;
  lastInPits: boolean;
  lastSessionTime: number;
  /** Le tour en cours est passé par la voie des stands. */
  pitLap: boolean;
  stint: number;
  laps: StintLap[];
  previous: StintSummary[];
}

export interface StintFrame {
  key: string;
  sessionTime: number;
  totalLaps: number;
  lastLapTime: number;
  numPitstops: number;
  inPits: boolean;
}

/** Relais précédents gardés en mémoire. */
const KEEP_PREVIOUS = 12;

export function createStintLaps(): StintLapsState {
  return {
    key: "",
    lastTotal: -1,
    lastPits: 0,
    lastInPits: false,
    lastSessionTime: 0,
    pitLap: false,
    stint: 1,
    laps: [],
    previous: [],
  };
}

/** Moyenne et meilleur des tours lancés (hors stands, avec un temps). */
export function stintStats(laps: readonly StintLap[]): { avg: number; best: number; clean: number } {
  let sum = 0;
  let best = 0;
  let clean = 0;
  for (const l of laps) {
    if (l.pit || !(l.time > 0)) continue;
    sum += l.time;
    clean += 1;
    if (best === 0 || l.time < best) best = l.time;
  }
  return { avg: clean ? sum / clean : 0, best, clean };
}

/** Clôt le relais en cours s'il contient des tours ; sans effet sinon. */
function closeStint(s: StintLapsState): StintLapsState {
  if (s.laps.length === 0) return s;
  const { avg, best } = stintStats(s.laps);
  const done: StintSummary = { stint: s.stint, laps: s.laps.length, avg, best };
  return {
    ...s,
    stint: s.stint + 1,
    laps: [],
    previous: [...s.previous, done].slice(-KEEP_PREVIOUS),
  };
}

/**
 * Avance d'une trame. Renvoie le même objet tant que ni les tours ni les relais
 * n'ont changé (pas de rendu inutile côté widget).
 */
export function stepStintLaps(prev: StintLapsState, f: StintFrame): StintLapsState {
  // Nouvelle séance, redémarrage, ou toute première trame : on repart de zéro
  // sans inventer de tour (arrivée en cours de séance).
  const restarted =
    prev.lastTotal < 0 ||
    f.key !== prev.key ||
    f.totalLaps < prev.lastTotal ||
    f.sessionTime + 5 < prev.lastSessionTime;
  if (restarted) {
    return {
      ...createStintLaps(),
      key: f.key,
      lastTotal: f.totalLaps,
      lastPits: f.numPitstops,
      lastInPits: f.inPits,
      lastSessionTime: f.sessionTime,
      pitLap: f.inPits,
    };
  }

  let s = prev;
  const patch = (p: Partial<StintLapsState>) => {
    s = { ...s, ...p };
  };

  if (f.inPits && !s.pitLap) patch({ pitLap: true });

  // Tour bouclé : il appartient au relais en cours (un tour d'entrée finit le
  // relais, un tour de sortie ouvre le suivant — les deux sont marqués `pit`).
  if (f.totalLaps > s.lastTotal) {
    const lap: StintLap = { lap: f.totalLaps, time: f.lastLapTime > 0 ? f.lastLapTime : 0, pit: s.pitLap };
    patch({ laps: [...s.laps, lap], lastTotal: f.totalLaps, pitLap: f.inPits });
  }

  // Fin de relais : sortie des stands, ou arrêt compté par le jeu hors de la voie. Un arrêt
  // compté dans la voie attend la sortie : la ligne y passe souvent après le stand, et le tour
  // d'entrée ouvrait sinon un relais fantôme d'un tour (audit 2026-12-19, L-12).
  const stopped = f.numPitstops !== s.lastPits && !f.inPits;
  const left = s.lastInPits && !f.inPits;
  if (stopped || left) {
    s = closeStint(s);
    patch({ pitLap: true });
  }

  if (f.numPitstops !== s.lastPits) patch({ lastPits: f.numPitstops });
  if (f.inPits !== s.lastInPits) patch({ lastInPits: f.inPits });
  // Simple repère de retour en arrière de l'horloge : mis à jour sur place pour
  // ne pas créer un nouvel état (donc un rendu) à chaque trame.
  s.lastSessionTime = f.sessionTime;
  return s;
}

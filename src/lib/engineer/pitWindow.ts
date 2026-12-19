/**
 * Fenêtre d'arrêt (module pur).
 *
 * L'autonomie effective est le minimum entre le carburant (estimation du plugin)
 * et, pour les voitures WEC, l'**énergie virtuelle** (mesurée tour après tour ici,
 * car c'est souvent elle qui limite une Hypercar). Si elle ne suffit pas pour
 * finir, un arrêt est requis et l'ingénieur le cadre :
 *  - « fenêtre ouverte » quand il reste ≤ `WINDOW_LAPS` passages de ligne avant `lastLap` ;
 *  - « ta fenêtre se ferme » à ≤ `CLOSING_LAPS` ;
 *  - « box box » (sécurité) quand le tour en cours est le dernier qu'on peut boucler.
 * Tout se compte depuis `lastLap`, le tour que la réponse « quand je rentre ? » annonce
 * (audit des messages, M-2) : annonces et réponse disent le même tour.
 * Chaque message une fois par relais. Si le pilote accuse réception, les rappels
 * se taisent `ACK_SILENCE_LAPS` tours ; s'il annonce qu'il reste dehors,
 * `STAYOUT_SILENCE_LAPS` tours — le « box box » de sécurité, lui, part toujours.
 */

export const WINDOW_LAPS = 4;
export const CLOSING_LAPS = 2;
export const BOX_CRITICAL_LAPS = 1.5;
export const ACK_SILENCE_LAPS = 2;
export const STAYOUT_SILENCE_LAPS = 5;

export interface PitWindowInfo {
  /** Un arrêt est nécessaire pour finir (inconnu → false). */
  required: boolean;
  /** Autonomie effective (tours, fraction). */
  rangeLaps: number;
  /** Dernier tour à boucler avant de rentrer (numéro de tour absolu). */
  lastLap: number;
  limitedBy: "fuel" | "energy";
}

/**
 * `totalLaps` = tours bouclés ; `fuelLaps` / `energyLaps` = autonomie (tours,
 * ≤ 0 ou null si inconnue) ; `sessionLapsLeft` = tours restants (null si inconnu) ;
 * `lapFrac` = part du tour en cours déjà faite (l'autonomie part d'ici).
 */
export function pitWindow(
  totalLaps: number,
  fuelLaps: number,
  energyLaps: number | null,
  sessionLapsLeft: number | null,
  lapFrac = 0,
): PitWindowInfo | null {
  let range = fuelLaps > 0 ? fuelLaps : Infinity;
  let by: PitWindowInfo["limitedBy"] = "fuel";
  if (energyLaps != null && energyLaps > 0 && energyLaps < range) {
    range = energyLaps;
    by = "energy";
  }
  if (!isFinite(range)) return null;
  return {
    required: sessionLapsLeft != null && range < sessionLapsLeft,
    rangeLaps: range,
    // Le tour en cours est déjà entamé : l'autonomie va jusqu'à `lapFrac + range` (C-9).
    lastLap: totalLaps + lastWholeLap(range, lapFrac),
    limitedBy: by,
  };
}

/** Tours entiers qu'on peut encore boucler avec `range` tours d'autonomie, `lapFrac` déjà fait. */
export function lastWholeLap(range: number, lapFrac = 0): number {
  return Math.max(0, Math.floor(range + Math.max(0, Math.min(1, lapFrac)) + 1e-9));
}

/**
 * Arrêts encore nécessaires pour finir (0 si l'autonomie suffit), ou null. On ne rentre
 * qu'en fin de tour : le relais en cours s'arrête au dernier tour entier qu'il permet, et
 * chaque relais suivant compte ses tours entiers (audit 2026-12-19, C-3).
 */
export function stopsNeeded(
  sessionLapsLeft: number | null,
  rangeLaps: number,
  lapsPerStint: number | null,
  lapFrac = 0,
): number | null {
  if (sessionLapsLeft == null || rangeLaps <= 0) return null;
  if (sessionLapsLeft - rangeLaps <= 0) return 0;
  if (!lapsPerStint || lapsPerStint <= 0) return null;
  const perStint = Math.floor(lapsPerStint + 1e-9);
  if (perStint < 1) return null;
  const first = lastWholeLap(rangeLaps, lapFrac) - Math.max(0, Math.min(1, lapFrac));
  return Math.max(1, Math.ceil((sessionLapsLeft - first) / perStint - 1e-9));
}

export type PitWindowEvent = "open" | "closing" | "box" | "planned";

const LAP_WORD = "(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?)";
const ORD = "(?:e|eme|er|ᵉ|th|st|nd|rd|te|ter|o|a|º|ª)?";

/**
 * Tour d'arrêt annoncé par le pilote (« je rentre au tour 17 », « au 17e tour »,
 * « dans 3 tours »), en numéro de tour absolu, ou null. `completedLaps` = tours
 * bouclés : le tour en cours est `completedLaps + 1` ; « dans 1 tour » = le suivant.
 */
export function plannedPitLap(norm: string, completedLaps: number): number | null {
  const n = ` ${norm} `;
  const rel = new RegExp(` (?:dans|in|en|tra|fra|em|daqui a) (\\d{1,2}) ${LAP_WORD} `).exec(n);
  if (rel) {
    const k = Number(rel[1]);
    return k > 0 ? completedLaps + 1 + k : null;
  }
  const abs = new RegExp(` ${LAP_WORD} (\\d{1,3}) `).exec(n) ?? new RegExp(` (\\d{1,3}) ?${ORD} ${LAP_WORD} `).exec(n);
  if (abs) {
    const lap = Number(abs[1]);
    return lap > completedLaps ? lap : null;
  }
  return null;
}

export class PitWindowTracker {
  private stint = -1;
  private said = { open: false, closing: false, box: false };
  private ackUntil = -1;
  private stayOutUntil = -1;
  /** Tour d'arrêt annoncé par le pilote (« je rentre au tour 17 »), ou -1. */
  private plannedLap = -1;
  private plannedSaid = false;

  reset(): void {
    this.plannedLap = -1;
    this.plannedSaid = false;
    this.stint = -1;
    this.said = { open: false, closing: false, box: false };
    this.ackUntil = -1;
    this.stayOutUntil = -1;
  }

  /** Une annonce de fenêtre d'arrêt ou de box a été faite dans ce relais. */
  get announced(): boolean {
    return this.said.open || this.said.closing || this.said.box;
  }

  /** Le pilote a accusé réception (« compris », « box »). */
  ack(lap: number): void {
    this.ackUntil = lap + ACK_SILENCE_LAPS;
  }

  /**
   * Le pilote annonce son tour d'arrêt : rappels « ouverte / se ferme » tus jusque-là,
   * puis « box ce tour, comme prévu » au début de ce tour. Le box critique reste.
   */
  plan(lap: number): void {
    this.plannedLap = lap;
    this.plannedSaid = false;
  }

  /** Tour d'arrêt prévu, ou null. */
  get planned(): number | null {
    return this.plannedLap > 0 ? this.plannedLap : null;
  }

  /** Le pilote reste dehors : rappels tus, puis ré-armés. */
  stayOut(lap: number): void {
    this.stayOutUntil = lap + STAYOUT_SILENCE_LAPS;
    this.said.closing = false;
  }

  update(info: PitWindowInfo | null, lap: number, pitstops: number, inPits: boolean): PitWindowEvent[] {
    if (pitstops !== this.stint) {
      this.stint = pitstops;
      this.said = { open: false, closing: false, box: false };
      // Arrêt fait (ou nouveau relais) : le tour prévu est oublié.
      this.plannedLap = -1;
    }
    if (inPits) return [];
    // Tour prévu passé sans arrêt : oublié, les rappels de fenêtre reprennent.
    if (this.plannedLap > 0 && lap > this.plannedLap) this.plannedLap = -1;
    // Tour prévu : on entre dans le tour annoncé (`lap` = tours bouclés).
    if (this.plannedLap > 0 && !this.plannedSaid && lap >= this.plannedLap - 1) {
      this.plannedSaid = true;
      return ["planned"];
    }
    if (!info || !info.required) return [];
    // Passages de ligne avant `lastLap` (tour en cours compris) : 1 = ce tour est le dernier.
    const margin = info.lastLap - lap;
    if (margin <= 1) {
      if (this.said.box) return [];
      this.said.box = true;
      return ["box"];
    }
    if (lap < this.ackUntil || lap < this.stayOutUntil) return [];
    if (this.plannedLap > 0) return [];
    if (margin <= CLOSING_LAPS && !this.said.closing) {
      this.said.closing = true;
      this.said.open = true;
      return ["closing"];
    }
    if (margin <= WINDOW_LAPS && !this.said.open) {
      this.said.open = true;
      return ["open"];
    }
    return [];
  }
}

/**
 * Autonomie en énergie virtuelle, mesurée à la ligne : consommation moyenne des
 * derniers tours (fraction/tour). Un bond vers le haut (ravitaillement) repart
 * de zéro.
 */
export class EnergyTracker {
  private samples: number[] = [];

  reset(): void {
    this.samples = [];
  }

  /** Tour bouclé : énergie virtuelle restante (0-1). */
  push(ve: number): void {
    if (!(ve > 0)) return;
    const last = this.samples[this.samples.length - 1];
    if (last != null && ve > last + 0.02) this.samples = [];
    this.samples.push(ve);
    if (this.samples.length > 4) this.samples.shift();
  }

  /** Consommation moyenne (fraction/tour), ou null (moins de 2 tours mesurés). */
  perLap(): number | null {
    if (this.samples.length < 3) return null;
    let sum = 0;
    for (let i = 1; i < this.samples.length; i++) sum += this.samples[i - 1] - this.samples[i];
    const mean = sum / (this.samples.length - 1);
    return mean > 0.001 ? mean : null;
  }

  lapsRemaining(ve: number): number | null {
    const per = this.perLap();
    return per && ve > 0 ? ve / per : null;
  }
}

/** Économie (%) au-delà de laquelle l'alternative n'est plus réaliste. */
export const SAVE_MAX_PCT = 8;

/**
 * Alternative « économie » (lift and coast) : le plus petit effort d'économie (%,
 * entier) qui retire un arrêt, et ce que le lift peut coûter au plus par tour pour
 * rester gagnant (temps d'un arrêt réparti sur les tours restants). Null si aucun
 * arrêt n'est en jeu, ou s'il faudrait économiser plus de `SAVE_MAX_PCT` %.
 */
export function saveAlternative(
  sessionLapsLeft: number | null,
  rangeLaps: number,
  lapsPerStint: number | null,
  pitLossS: number,
  lapFrac = 0,
): { pct: number; stops: number; maxCostS: number } | null {
  const n = stopsNeeded(sessionLapsLeft, rangeLaps, lapsPerStint, lapFrac);
  if (!n || sessionLapsLeft == null || !(pitLossS > 0)) return null;
  for (let pct = 1; pct <= SAVE_MAX_PCT; pct++) {
    const k = 1 / (1 - pct / 100);
    const m = stopsNeeded(sessionLapsLeft, rangeLaps * k, lapsPerStint != null ? lapsPerStint * k : null, lapFrac);
    if (m != null && m < n) return { pct, stops: m, maxCostS: Math.round((pitLossS / sessionLapsLeft) * 10) / 10 };
  }
  return null;
}

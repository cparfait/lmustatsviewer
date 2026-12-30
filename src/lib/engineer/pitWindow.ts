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

export type PitWindowEvent = "open" | "closing" | "box" | "planned" | "boxClosed";

// Néerlandais, polonais et russe (latinisé) compris : le tour était perdu dans ces langues.
const LAP_WORD = "(?:tours?|laps?|vueltas?|runden?|giri|giro|voltas?|ronden?|rondes|toer(?:en)?|okrazen\\w*|krug\\w*)";
const ORD = "(?:e|eme|er|ᵉ|th|st|nd|rd|te|ter|ten|ste|de|o|a|º|ª|m|om|y|ym|i)?";
/** « Dans N tours », dans les neuf langues reconnues à la voix. */
const IN_LAPS = `(?:dans|in|en|dentro de|tra|fra|em|daqui a|over|za|cherez) (\\d{1,2}) ${LAP_WORD}`;
/** « Au tour N » : « lap 17 » ou « 17e tour ». */
const AT_LAP = `(?:${LAP_WORD} \\d{1,3}|\\d{1,3} ?${ORD} ${LAP_WORD})`;

/** « Encore N tours, puis… » (« 2 more laps then », « noch 2 Runden, dann ») : le nombre est capturé. */
const MORE_BEFORE = "(?:encore|another|otr[ao]s?|noch|ancora|altr[io]|mais|nog|jeszcze|esche)";
const MORE_AFTER = "(?:more|further|de plus|mas|mais|altr[io]|in piu|meer|extra)";
const THEN = "(?:et|puis|ensuite|apres|and|then|after that|y|luego|despues|und|dann|danach|e|poi|depois|en|dan|daarna|i|a|potem|potom|zatem)";
const LAPS_THEN =
  `(?:${MORE_BEFORE} (\\d{1,2}) (?:${MORE_AFTER} )?${LAP_WORD}|(\\d{1,2}) ${MORE_AFTER} ${LAP_WORD}|(\\d{1,2}) ${LAP_WORD} ${MORE_AFTER})(?: ${MORE_AFTER})?(?: ${THEN})+`;
/** Verbe après « dann / dan » (sujet inversé) et « в боксы » : en plus de `LATER_STOP`. */
const THEN_STOP: Record<string, string> = {
  de: "(?:komme|kommen|boxe|boxen|stoppe|stoppen|gehe|gehen|fahre|fahren) (?:ich|wir)",
  nl: "(?:kom|komen|ga|gaan|stop|stoppen|box|boxen|pit|pitten|duik) (?:ik|we)",
  ru: "(?:v|na) (?:boksy|boks|pity|pit|pit stop)",
  pl: "do (?:boksu|boksow|alei)",
};

/** Annonce d'un arrêt à un tour donné, par langue : le pilote parle de **lui** (début de phrase). */
const LATER_STOP: Record<string, string> = {
  fr: "(?:je|on) (?:rentre|box|m arrete|s arrete|stoppe|passe au stand|fais (?:mon|un) arret)|box|arret|stop",
  en: "(?:i|we) ?(?:ll|m|re|will|am|are)? (?:be )?(?:box|boxing|pit|pitting|come in|coming in|stop|stopping)|box|pit|pit stop|stop",
  es: "(?:entro|entramos|paro|paramos|voy a (?:boxes|entrar|parar)|box|boxes|parada)",
  de: "(?:ich|wir) (?:komme|kommen|boxe|boxen|stoppe|stoppen|gehe|gehen|fahre|fahren)|box|boxenstopp|stopp",
  it: "(?:rientro|rientriamo|mi fermo|ci fermiamo|entro|vado ai box|box|sosta)",
  pt: "(?:eu )?(?:entro|entramos|paro|paramos|vou (?:entrar|parar|aos boxes|pro box|para o box|para os boxes)|box|boxes|parada)",
  nl: "(?:ik|we) (?:kom|komen|ga|gaan|stop|stoppen|box|boxen|pit|pitten|duik)|box|pitstop|pit stop|pit|stop",
  pl: "(?:zjezdzam|zjezdzamy|zjade|zjedziemy|wjezdzam|wjade|staje|jade do (?:boksu|boksow|alei)|boks|box|pit stop|postoj)",
  ru: "(?:ya )?(?:zaezzhayu|zaezzhaem|zaedu|zakhozhu|ostanovlyus|ostanavlivayus|(?:edu|idu|poedu) (?:v|na) (?:boksy|boks|pity|pit|pit stop)|boks|pit stop|pit)",
};
/** La phrase sans la mention du tour (« dan kom ik binnen » redevient « ik kom binnen », sinon lu comme une question). */
export function withoutLapMention(norm: string): string {
  return ` ${norm} `
    .replace(new RegExp(` ${LAPS_THEN} (?:(kom|komen|ga|gaan|stop|stoppen|box|boxen|pit|pitten|duik) (ik|we))?(?= |$)`), (_m, ...g: (string | undefined)[]) => (g[3] ? ` ${g[4]} ${g[3]}` : " "))
    .replace(new RegExp(` (?:${IN_LAPS}|${AT_LAP})(?= )`), " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Refus ou retrait : « ik kom niet binnen in ronde 17 ». */
const LATER_NOT = / (?:pas|plus|not|don t|won t|no|nicht|kein|keinen|non|nao|niet|geen|nie|ne|net) /;

/**
 * « Box au tour 17 », « ik kom over 3 ronden binnen », « еду в боксы через 3 круга » : le
 * pilote annonce son arrêt à un tour donné. Le verbe ouvre la phrase et le tour le suit de
 * près, pour ne pas prendre une phrase sur un autre pilote ou une question.
 */
export function announcesLaterStop(norm: string, lang: string): boolean {
  const verb = LATER_STOP[(lang || "en").slice(0, 2).toLowerCase()];
  if (!verb) return false;
  // « Encore 2 tours et je box », « noch 2 Runden, dann komme ich rein » : le tour d'abord.
  const own = THEN_STOP[(lang || "en").slice(0, 2).toLowerCase()];
  const then = new RegExp(
    `^(?:(?:ok|oke|okay|bon|donc|well|so|allora|dus|vale|gut|dobra|khorosho|(?:je|on) (?:fais|fait|roule)|(?:i|we) ?(?:ll)? (?:do|stay out)|faccio|facciamo|hago|faco|ich fahre|ik rij|ik doe) )?${LAPS_THEN} (?:${own ? `${own}|` : ""}${verb})(?= |$)`,
  ).test(norm);
  if (then) return !LATER_NOT.test(` ${norm} `);
  const m = new RegExp(`^(?:(?:ok|oke|okay|bon|donc|well|so|allora|dus|vale|gut|dobra|khorosho) )?(?:${verb})(?= )((?: \\S+){0,4}?) (?:${IN_LAPS}|${AT_LAP})(?= |$)`).exec(norm);
  return !!m && !LATER_NOT.test(` ${m[0]} `);
}

/**
 * Tour d'arrêt annoncé par le pilote (« je rentre au tour 17 », « au 17e tour »,
 * « dans 3 tours », « encore 3 tours et je box »), en numéro de tour absolu, ou null. `completedLaps` = tours
 * bouclés : le tour en cours est `completedLaps + 1` ; « dans 1 tour » = le suivant.
 */
export function plannedPitLap(norm: string, completedLaps: number): number | null {
  const n = ` ${norm} `;
  const rel = new RegExp(` ${IN_LAPS} `).exec(n);
  if (rel) {
    const k = Number(rel[1]);
    return k > 0 ? completedLaps + 1 + k : null;
  }
  const then = new RegExp(` ${LAPS_THEN} `).exec(n);
  if (then && !LATER_NOT.test(n)) {
    const k = Number(then[1] ?? then[2] ?? then[3]);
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
  /** Tour du dernier « box, box », et nombre de fois où il a été dit dans ce relais. */
  private boxLap = -1;
  private boxCount = 0;
  /** « Stands fermés » déjà dit pour cette fermeture. */
  private closedSaid = false;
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
    this.boxLap = -1;
    this.boxCount = 0;
    this.closedSaid = false;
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
    this.plannedLap = -1;
    this.said.closing = false;
  }

  /**
   * `pitsClosed` : voie des stands fermée (neutralisation). « Box » n'y est jamais dit :
   * « stands fermés » une fois, puis l'appel normal dès l'ouverture.
   */
  update(info: PitWindowInfo | null, lap: number, pitstops: number, inPits: boolean, pitsClosed = false): PitWindowEvent[] {
    if (pitstops !== this.stint) {
      this.stint = pitstops;
      this.said = { open: false, closing: false, box: false };
      this.boxLap = -1;
      this.boxCount = 0;
      // Arrêt fait (ou nouveau relais) : le tour prévu est oublié.
      this.plannedLap = -1;
    }
    if (!pitsClosed) this.closedSaid = false;
    if (inPits) return [];
    // Tour prévu passé sans arrêt : oublié, les rappels de fenêtre reprennent.
    if (this.plannedLap > 0 && lap > this.plannedLap) this.plannedLap = -1;
    // Tour prévu : on entre dans le tour annoncé (`lap` = tours bouclés).
    if (this.plannedLap > 0 && !this.plannedSaid && lap >= this.plannedLap - 1) {
      if (pitsClosed) return this.sayClosed();
      this.plannedSaid = true;
      return ["planned"];
    }
    if (!info || !info.required) return [];
    // Passages de ligne avant `lastLap` (tour en cours compris) : 1 = ce tour est le dernier.
    const margin = info.lastLap - lap;
    if (margin <= 1) {
      // Redit une fois par tour tant que la voiture n'est pas rentrée, sauf « je reste dehors ».
      if (this.said.box && (lap <= this.boxLap || this.boxCount >= BOX_CALLS_MAX || lap < this.stayOutUntil)) return [];
      if (pitsClosed) return this.sayClosed();
      this.said.box = true;
      this.boxLap = lap;
      this.boxCount++;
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

  private sayClosed(): PitWindowEvent[] {
    if (this.closedSaid) return [];
    this.closedSaid = true;
    return ["boxClosed"];
  }
}

/** « Box, box » par relais, au plus. */
const BOX_CALLS_MAX = 3;

/**
 * Autonomie en énergie virtuelle, mesurée à la ligne : consommation médiane des 5 derniers
 * tours **au vert** (fraction/tour), comme l'essence : un tour en économie ne la fausse pas. Un tour touché par une neutralisation consomme bien
 * moins : il ne compte pas, la conso au vert d'avant reste (audit 2026-12-22, C-02). Un
 * tour passé par les stands ne compte pas (même +4 % ajoutés fausseraient la mesure) ; un bond
 * vers le haut hors des stands repart de zéro.
 */
export class EnergyTracker {
  /** Dernier niveau relevé à la ligne. */
  private level: number | null = null;
  /** Conso des derniers tours au vert, et sous neutralisation. */
  private green: number[] = [];
  private caution: number[] = [];

  reset(): void {
    this.level = null;
    this.green = [];
    this.caution = [];
  }

  /** Tour bouclé : énergie virtuelle restante (0-1) ; `neutralised` = FCY ou voiture de sécurité pendant le tour ; `pitted` = passé par les stands. */
  push(ve: number, neutralised = false, pitted = false): void {
    if (!(ve > 0)) return;
    const last = this.level;
    this.level = ve;
    if (last == null || pitted) return;
    if (ve > last + 0.02) {
      this.green = [];
      this.caution = [];
      return;
    }
    const list = neutralised ? this.caution : this.green;
    list.push(last - ve);
    if (list.length > ENERGY_LAPS) list.shift();
  }

  /** Consommation médiane au vert (fraction/tour), ou null (moins de 2 tours mesurés). */
  perLap(): number | null {
    return medianUse(this.green);
  }

  /** Idem sous neutralisation. */
  cautionPerLap(): number | null {
    return medianUse(this.caution);
  }

  lapsRemaining(ve: number): number | null {
    const per = this.perLap();
    return per && ve > 0 ? ve / per : null;
  }
}

/** Tours gardés pour la consommation d'énergie. */
const ENERGY_LAPS = 5;

function medianUse(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  const mid = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  return mid > 0.001 ? mid : null;
}

/** En dessous (tours), l'autonomie gagnée sous neutralisation ne vaut pas une annonce. */
export const CAUTION_SAVED_MIN_LAPS = 2;

/**
 * Autonomie gagnée pendant une neutralisation (A-07) : à la relance, tours couverts depuis
 * le début + autonomie au rythme du vert − autonomie d'alors. Rien après un passage aux stands.
 */
export class CautionSaving {
  private start: { at: number; range: number } | null = null;

  reset(): void {
    this.start = null;
  }

  /** `at` = position (tours bouclés + fraction). Tours entiers gagnés à la relance, sinon null. */
  update(neutralised: boolean, inPits: boolean, at: number, rangeLaps: number | null): number | null {
    if (inPits) {
      this.start = null;
      return null;
    }
    if (neutralised) {
      if (!this.start && rangeLaps != null) this.start = { at, range: rangeLaps };
      return null;
    }
    const s = this.start;
    if (!s || rangeLaps == null) return null;
    this.start = null;
    const saved = Math.floor(at - s.at + rangeLaps - s.range + 1e-9);
    return saved >= CAUTION_SAVED_MIN_LAPS ? saved : null;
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

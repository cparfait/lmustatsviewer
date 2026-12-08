/**
 * Réponse retenue jusqu'après le freinage (module sans React).
 *
 * Une réponse à une question du pilote partait aussitôt, même si elle ne pouvait pas
 * finir avant le prochain freinage connu. Désormais, une réponse assez longue qui ne
 * tient pas (`driverBusy` avec le texte : freinage, virage, ou phrase trop longue pour
 * la distance restante) est précédée d'un bref « je te réponds après le freinage ».
 * Elle part dès que la fenêtre s'ouvre, **recalculée** si possible (l'écart ou le
 * carburant ont pu changer pendant l'attente), au plus tard après `HOLD_MAX_MS`.
 * Une nouvelle question annule la réponse en attente.
 */

import { driverBusy, type DriverSnapshot } from "./focus";

/** En dessous (caractères), la réponse part tout de suite : l'accusé durerait autant. */
export const HOLD_MIN_CHARS = 45;
/** Attente maximale avant de répondre quand même (ms). */
export const HOLD_MAX_MS = 12_000;
/** Pas de revérification (ms). */
export const HOLD_STEP_MS = 200;

/** Faut-il retenir cette réponse ? */
export function shouldHold(s: DriverSnapshot | null, text: string, nowMs: number): boolean {
  return text.length >= HOLD_MIN_CHARS && driverBusy(s, nowMs, text);
}

let generation = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/** Annule la réponse en attente (nouvelle question, coupure). */
export function cancelHeldAnswer(): void {
  generation++;
  if (timer) clearInterval(timer);
  timer = null;
}

export interface HoldOpts {
  text: string;
  /** Dernier état de pilotage (trame la plus récente). */
  snapshot: () => DriverSnapshot | null;
  /** Dit la réponse. */
  speak: (text: string) => void;
  /** Réponse recalculée sur des données fraîches ; vide ou en échec → texte d'origine. */
  recompute?: () => Promise<string>;
  /** Vrai si la question n'a plus lieu d'être (page quittée…). */
  gone?: () => boolean;
  now?: () => number;
}

/** Retient la réponse jusqu'à une fenêtre libre (ou `HOLD_MAX_MS`), puis la dit. */
export function holdAnswer(o: HoldOpts): void {
  cancelHeldAnswer();
  const id = generation;
  const now = o.now ?? (() => Date.now());
  const start = now();
  const release = async () => {
    cancelHeldAnswer();
    let text = o.text;
    if (o.recompute) {
      try {
        const fresh = await o.recompute();
        if (fresh) text = fresh;
      } catch {
        /* données indisponibles : la réponse d'origine */
      }
    }
    // Une autre question est arrivée pendant le recalcul : on se tait.
    if (generation !== id + 1 || o.gone?.()) return;
    o.speak(text);
  };
  timer = setInterval(() => {
    if (id !== generation || o.gone?.()) return cancelHeldAnswer();
    const t = now();
    if (t - start >= HOLD_MAX_MS || !driverBusy(o.snapshot(), t, o.text)) void release();
  }, HOLD_STEP_MS);
}

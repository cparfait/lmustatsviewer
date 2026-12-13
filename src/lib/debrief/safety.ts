/**
 * Score de sécurité d'une session (module pur, sans IA), sur 100.
 *
 * Tout vient du flux du fichier de résultats déjà indexé :
 *  - **contacts** : lignes `Incident` que le joueur **signale** lui-même
 *    (`Cris Tof(0) reported contact (1769.18) with …`). Un contact entre deux voitures
 *    est signalé par chacune : ne compter que les siennes évite de le compter deux fois.
 *    Chaque intensité (plafonnée à 15 000) retire 0 → 20 points entre 0 et 3 000, puis
 *    20 → 100 jusqu'à 15 000 ; la somme est ramenée à la durée de pilotage
 *    (× 2 / (1 + heures) : une heure = ×1, trois heures = ×0,5). Retrait plafonné à 100.
 *  - **limites de piste** : somme des `WarningPoints` du joueur (points de **chaque**
 *    avertissement ; le cumul est `CurrentPoints`, jamais additionné), rapportée au
 *    nombre de tours, sur une courbe de 0 (0 point/tour) à 100 (2 points/tour).
 *  - **pénalités** : chaque drive-through **reçu** retire 25, chaque stop-and-go 40
 *    (quel qu'en soit le motif, purgé ou non ; les autres types ne coûtent rien).
 *
 * Score = 100 − contacts − limites − pénalités, borné à 0..100. Barèmes : voir
 * D-66 (réglages publics du 2026-10-30).
 *
 * Honnêteté : sans durée de pilotage mesurable alors qu'il y a des contacts, ou avec
 * des points de limites sans aucun tour, le score vaut `null` avec sa raison — jamais
 * un chiffre inventé.
 */

import type { LapRow, StreamEventRow } from "@/lib/api";
import { parseIncident, parsePenalty, penaltyTypeKey } from "@/lib/streamEvents";

type Knot = readonly [number, number];

/** Intensité du contact → points retirés (pour une heure de pilotage). */
export const CONTACT_CURVE: readonly Knot[] = [
  [0, 0],
  [3000, 20],
  [15000, 100],
];
export const CONTACT_CEILING = 15000;
/** Points de limites de piste par tour → points retirés. */
export const CUT_CURVE: readonly Knot[] = [
  [0, 0],
  [0.025, 0.5],
  [0.05, 1],
  [0.125, 3],
  [0.25, 8],
  [0.5, 20],
  [1, 50],
  [2, 100],
];
export const DRIVE_THROUGH_COST = 25;
export const STOP_GO_COST = 40;

export type SafetyMissing = "noDrivingTime" | "noLaps";

export interface SafetyScore {
  /** 0..100, arrondi à l'unité ; `null` si non mesurable (voir `missing`). */
  score: number | null;
  missing: SafetyMissing | null;
  contactsDeduction: number;
  cutsDeduction: number;
  penaltiesDeduction: number;
  /** Contacts signalés par le joueur (doublons exacts retirés). */
  contacts: number;
  /** Intensité du plus gros contact, `null` sans contact. */
  hardestContact: number | null;
  cutPoints: number;
  laps: number;
  driveThroughs: number;
  stopGos: number;
  /** Heures de pilotage (somme des temps au tour connus, stands compris). */
  drivingHours: number | null;
  /** Au moins un tour sans temps : durée sous-estimée. */
  drivingTimePartial: boolean;
}

/** Interpolation linéaire entre nœuds, bornée aux extrémités. */
export function interpolate(x: number, curve: readonly Knot[]): number {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i];
    if (x <= x1) {
      const [x0, y0] = curve[i - 1];
      return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
    }
  }
  return curve[curve.length - 1][1];
}

/** Une ligne n'est comptée qu'une fois (même heure, même texte). */
function unique(events: StreamEventRow[]): StreamEventRow[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const k = `${e.event_type}|${e.et}|${e.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Score de sécurité du pilote `me`. `myLaps` : ses tours (temps au tour pour la durée,
 * nombre de tours pour le taux de limites ; tours invalidés et tours aux stands compris).
 */
export function computeSafety(stream: StreamEventRow[], me: string, myLaps: LapRow[]): SafetyScore {
  const name = me.trim();
  const events = unique(stream);

  const intensities: number[] = [];
  for (const e of events) {
    if (e.event_type !== "Incident") continue;
    const inc = parseIncident(e.text);
    if (inc && inc.driver === name && inc.force >= 0) intensities.push(inc.force);
  }

  let cutPoints = 0;
  for (const e of events) {
    if (e.event_type !== "TrackLimits") continue;
    const [, warn, , driver] = e.text.split("|");
    if ((driver ?? "").trim() !== name) continue;
    const pts = Number(warn);
    if (Number.isFinite(pts) && pts > 0) cutPoints += pts;
  }

  let driveThroughs = 0;
  let stopGos = 0;
  for (const e of events) {
    if (e.event_type !== "Penalty") continue;
    const p = parsePenalty(e.text);
    if (p?.kind !== "received" || p.driver !== name) continue;
    const kind = penaltyTypeKey(p.penalty);
    if (kind === "driveThrough") driveThroughs++;
    else if (kind === "stopGo") stopGos++;
  }

  const laps = myLaps.length;
  const timed = myLaps.filter((l) => l.lap_time != null && l.lap_time > 0);
  const seconds = timed.reduce((s, l) => s + (l.lap_time ?? 0), 0);
  const drivingHours = timed.length > 0 ? seconds / 3600 : null;
  const drivingTimePartial = timed.length > 0 && timed.length < laps;

  const base = {
    contacts: intensities.length,
    hardestContact: intensities.length > 0 ? Math.max(...intensities) : null,
    cutPoints,
    laps,
    driveThroughs,
    stopGos,
    drivingHours,
    drivingTimePartial,
  };
  const penaltiesDeduction = driveThroughs * DRIVE_THROUGH_COST + stopGos * STOP_GO_COST;

  const anyContact = intensities.some((x) => x > 0);
  if (anyContact && drivingHours == null) {
    return { ...base, score: null, missing: "noDrivingTime", contactsDeduction: 0, cutsDeduction: 0, penaltiesDeduction };
  }
  if (cutPoints > 0 && laps === 0) {
    return { ...base, score: null, missing: "noLaps", contactsDeduction: 0, cutsDeduction: 0, penaltiesDeduction };
  }

  const contactSum = intensities.reduce((s, x) => s + interpolate(Math.min(x, CONTACT_CEILING), CONTACT_CURVE), 0);
  const contactsDeduction = anyContact ? Math.min(100, (contactSum * 2) / (1 + (drivingHours ?? 0))) : 0;
  const cutsDeduction = laps > 0 ? Math.min(100, interpolate(cutPoints / laps, CUT_CURVE)) : 0;
  const raw = 100 - contactsDeduction - cutsDeduction - penaltiesDeduction;
  const score = Math.round(Math.max(0, Math.min(100, raw)));
  return { ...base, score, missing: null, contactsDeduction, cutsDeduction, penaltiesDeduction };
}

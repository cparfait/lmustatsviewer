/**
 * Silence motivé du coach (module pur).
 *
 * Le coach se tait souvent pour de bonnes raisons (pas de référence propre,
 * trafic, drapeau jaune, incident, calibrage) ou parce qu'il ne trouve rien de
 * mesurable à corriger. Vu du baquet, ce silence ressemble à une panne. Après
 * `SILENT_LAPS` tours bouclés sans aucun diagnostic, ce module donne **une fois**
 * le motif dominant ; il se réarme dès qu'un diagnostic tombe.
 */

import type { LapEligibility } from "./engine";
import type { MuteReason } from "./diagnostics";

/** Tours bouclés sans diagnostic avant d'expliquer le silence. */
export const SILENT_LAPS = 2;

export type SilenceReason =
  | "noRef"
  | "noRefTraffic"
  | "noRefYellow"
  | "noRefTyres"
  | "noRefLimits"
  | "calibrating"
  | "traffic"
  | "yellow"
  | "incidents"
  | "clean";

export interface SilenceState {
  silentLaps: number;
  muted: Partial<Record<MuteReason, number>>;
  noted: boolean;
}

export function createSilenceState(): SilenceState {
  return { silentLaps: 0, muted: {}, noted: false };
}

/** Un verdict de virage : un diagnostic réarme, un silence motivé est compté. */
export function noteVerdict(s: SilenceState, kind: "diagnostic" | "muted" | "none", reason?: MuteReason): void {
  if (kind === "diagnostic") {
    s.silentLaps = 0;
    s.muted = {};
    s.noted = false;
    return;
  }
  if (kind === "muted" && reason) s.muted[reason] = (s.muted[reason] ?? 0) + 1;
}

/** Motif d'un tour non retenu comme référence (ordre : le plus parlant d'abord). */
function ineligibleReason(e: LapEligibility): SilenceReason {
  if (!e.gapOk) return "noRefTraffic";
  if (!e.noYellow) return "noRefYellow";
  if (!e.tiresOk) return "noRefTyres";
  if (!e.limitsOk) return "noRefLimits";
  return "noRef";
}

/**
 * Clôture d'un tour : renvoie le motif à dire (une fois), sinon `null`.
 * `hasRef` = une référence dense est chargée pour ce combo.
 */
export function noteLap(s: SilenceState, hasRef: boolean, elig: LapEligibility | null): SilenceReason | null {
  s.silentLaps++;
  if (s.noted || s.silentLaps < SILENT_LAPS) return null;
  s.noted = true;
  if (!hasRef) return elig && !elig.eligible ? ineligibleReason(elig) : "noRef";
  const m = s.muted;
  const count = (...rs: MuteReason[]) => rs.reduce((a, r) => a + (m[r] ?? 0), 0);
  const groups: [SilenceReason, number][] = [
    ["calibrating", count("calibrating")],
    ["traffic", count("traffic-ahead", "traffic-behind")],
    ["yellow", count("yellow")],
    ["incidents", count("tainted", "spin", "impact", "wheel-flat")],
    ["noRef", count("no-ref")],
  ];
  const best = groups.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : "clean";
}

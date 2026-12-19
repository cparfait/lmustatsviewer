/**
 * Helpers de formatage/calcul pour les overlays.
 *
 * Logique alignée sur `routes/Live.tsx` (lui-même fidèle à la V1, *règle d'or*
 * de CLAUDE.md) : on reprend les mêmes calculs (carburant, classes, chronos)
 * pour garantir la parité d'affichage entre la page Live et les overlays.
 */

import type { LiveData } from "@/lib/api";
import type { Tr } from "@/i18n";
import { liveClassColor } from "@/lib/staticData";
import { computeStrategy } from "@/lib/strategy";
import { playerClassPosition } from "@/lib/livePosition";

/** Étiquettes de position des roues, localisées (ordre rF2 : FL, FR, RL, RR). */
export function wheelLabels(t: Tr): [string, string, string, string] {
  return [
    t("overlays.wheels.fl"),
    t("overlays.wheels.fr"),
    t("overlays.wheels.rl"),
    t("overlays.wheels.rr"),
  ];
}

/** Chrono « M:SS.mmm » (— si invalide). */
export function fmtLap(s: number): string {
  if (!s || s <= 0 || !isFinite(s)) return "—:——.———";
  // Arrondir au ms avant de répartir min/sec (évite "1:60.000", cf. formatTime).
  const totalMs = Math.round(s * 1000);
  const m = Math.floor(totalMs / 60000);
  const sec = (totalMs % 60000) / 1000;
  return `${m}:${sec.toFixed(3).padStart(6, "0")}`;
}

/** Écart signé « +1.234 » / « -0.456 ». */
export function fmtDelta(s: number): string {
  if (!isFinite(s) || s === 0) return "0.000";
  const sign = s > 0 ? "+" : "-";
  return `${sign}${Math.abs(s).toFixed(3)}`;
}

/** Secteur « 12.345 » (— si invalide). */
export function fmtSec(s: number): string {
  if (!s || s <= 0 || !isFinite(s)) return "—.———";
  return s.toFixed(3);
}

// Clé et couleurs de classe : source unique dans `staticData.ts`.
export { liveClassColor } from "@/lib/staticData";

/**
 * Case « Position » des overlays : en multiclasse, position dans la classe
 * (couleur de classe) + générale en petit ; sinon position générale seule.
 */
export function positionStat(
  data: LiveData,
  t: Tr,
): { value: string; unit?: string; color?: string } {
  const cp = playerClassPosition(data.standings);
  if (cp?.multiclass) {
    const me = data.standings.find((s) => s.is_player);
    return {
      value: `P${cp.classPos}`,
      unit: t("overlays.elements.overallShort", { p: cp.overall }),
      color: (me && liveClassColor(me.vehicle_class)) ?? undefined,
    };
  }
  return { value: data.player ? `P${data.player.position}` : "—" };
}

/**
 * Estimation « carburant pour finir ».
 * Délègue à `computeStrategy` (source unique de vérité, cf. lib/strategy.ts)
 * pour garantir la parité EXACTE avec la page Live et le Coach IA — auparavant
 * dupliquée ici et sujette à divergence. Renvoie null si non calculable.
 */
export function computeFuelToFinish(
  sc: LiveData["session"],
  player: LiveData["player"],
  tel: LiveData["telemetry"],
  lapsBehind = 0,
  standings: LiveData["standings"] = [],
): { lapsLeft: number; toCover: number; fuelNeeded: number; fuelToAdd: number } | null {
  const s = computeStrategy(sc, player, tel, lapsBehind, standings);
  if (!s || s.sessionLapsLeft == null || s.fuelNeeded == null || s.fuelToAdd == null)
    return null;
  return {
    lapsLeft: s.sessionLapsLeft,
    // Distance à couvrir depuis la place en piste (marge comprise au temps) : celle de « À ajouter ».
    toCover: s.lapsToCover ?? s.sessionLapsLeft,
    fuelNeeded: s.fuelNeeded,
    fuelToAdd: s.fuelToAdd,
  };
}

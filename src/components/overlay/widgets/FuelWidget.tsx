/**
 * Overlay Carburant : carburant, conso, tours restants, à ajouter — et, sur les
 * voitures à énergie virtuelle (Hypercar, LMGT3), l'énergie restante en tours,
 * la consommation à viser pour finir et la fenêtre d'arrêt d'après la ressource
 * qui s'épuise en premier.
 */

import { toUnit, unitDigits, unitName, unitNum } from "@/lib/units";
import { Fuel } from "lucide-react";
import { lapsBehindLeader } from "@/lib/strategy";
import { Panel, PanelHeader, Stat } from "@/components/overlay/ui";
import { computeFuelToFinish } from "@/components/overlay/format";
import type { LiveData } from "@/lib/api";
import { EMPTY_LAP_RATE, ratePerLap, stepLapRate, type LapRateState } from "@/lib/overlayCalc";
import { saverTargets } from "@/lib/overlayPit";
import type { WidgetProps } from "./types";
import { toneColor, useOverlayLook } from "@/components/overlay/look";

/** Suivi de l'énergie virtuelle par tour, partagé par la fenêtre (survit au masquage). */
let veKey = "";
let veState: LapRateState = EMPTY_LAP_RATE;

/** Énergie virtuelle consommée par tour (fraction 0-1), ou null tant qu'inconnue. */
function veRate(data: LiveData): number | null {
  const ve = data.extended?.virtual_energy ?? 0;
  const sc = data.session;
  const p = data.player;
  if (!sc || !p || ve <= 0) return null;
  if (sc.track === "Sample") return 0.048;
  const key = `${sc.track}|${sc.session}`;
  if (key !== veKey) {
    veKey = key;
    veState = EMPTY_LAP_RATE;
  }
  veState = stepLapRate(veState, p.total_laps, ve);
  return ratePerLap(veState);
}

export function FuelWidget({ data, content, accent, t }: WidgetProps) {
  const look = useOverlayLook();
  const tel = data.telemetry;
  const ext = data.extended;
  const calc = computeFuelToFinish(data.session, data.player, tel, lapsBehindLeader(data), data.standings);
  const ve = ext && ext.virtual_energy > 0 ? ext.virtual_energy : 0;
  const veUse = veRate(data);
  const veLaps = ve > 0 && veUse ? ve / veUse : null;
  const fuelLaps = tel && tel.fuel_laps_remaining > 0 ? tel.fuel_laps_remaining : null;
  // Ressource limitante : celle qui tient le moins de tours.
  const limitLaps =
    veLaps != null && fuelLaps != null ? Math.min(veLaps, fuelLaps) : (veLaps ?? fuelLaps);
  // Même distance que « À ajouter » (depuis la place en piste), comparée à une autonomie
  // qui part elle aussi d'ici : le widget ne dit plus « +0,9 L » et « Sans arrêt » ensemble (C-6).
  const sessionLeft = calc?.toCover ?? null;
  const good = toneColor(look, "gain", "#4ade80");
  const bad = toneColor(look, "loss", "#f87171");
  // Économie : cibles pour tenir 1, 2, 3 tours de plus, sur la ressource limitante.
  const veLimits = ve > 0 && veUse != null && (fuelLaps == null || (veLaps ?? Infinity) <= fuelLaps);
  const saver =
    content.saver === true
      ? veLimits && veUse
        ? { rows: saverTargets(ve * 100, veUse * 100), unit: "%", digits: 1 }
        : tel && tel.fuel_consumption > 0
          ? { rows: saverTargets(toUnit("perLap", tel.fuel), toUnit("perLap", tel.fuel_consumption)), unit: unitName("vol"), digits: unitDigits("perLap", 2) }
          : null
      : null;
  // État pour finir : sûr (≥ 1 tour de marge), juste, insuffisant.
  const status =
    sessionLeft != null && sessionLeft > 0 && limitLaps != null
      ? limitLaps >= sessionLeft + 1
        ? "safe"
        : limitLaps >= sessionLeft
          ? "tight"
          : "short"
      : null;
  const warn = toneColor(look, "reference", "#fbbf24");
  // Unité de la conso dans l'unité du pilote (« gal/tour » en impérial, L-13).
  const perLapUnit = `${unitName("vol")}/${t("overlays.elements.lapUnit")}`;

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <PanelHeader accent={accent} icon={Fuel} title={t("overlays.items.fuel.title")} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3">
        <Stat
          label={t("overlays.elements.fuel")}
          value={tel ? unitNum("vol", tel.fuel, 1) : "—"}
          unit={unitName("vol")}
        />
        {content.consumption !== false && (
          <Stat
            label={t("overlays.elements.consumption")}
            value={tel && tel.fuel_consumption > 0 ? unitNum("perLap", tel.fuel_consumption, 2) : "—"}
            unit={perLapUnit}
          />
        )}
        {content.lapsLeft !== false && (
          <Stat
            label={t("overlays.elements.lapsLeft")}
            value={fuelLaps != null ? fuelLaps.toFixed(1) : "—"}
          />
        )}
        {content.toAdd !== false && (
          <Stat
            label={t("overlays.elements.toAdd")}
            // Seuil « OK » = 0.05 L, cohérent avec la page Live et le Coach IA
            // (strategy.ts) — évite d'afficher « OK » à carburant pile-poil.
            value={calc ? (calc.fuelToAdd > 0.05 ? `+${unitNum("vol", calc.fuelToAdd, 1)}` : "OK") : "—"}
            unit={calc && calc.fuelToAdd > 0.05 ? unitName("vol") : undefined}
            color={calc ? (calc.fuelToAdd > 0.05 ? bad : good) : undefined}
          />
        )}
        {/* Énergie virtuelle (voitures hybrides WEC uniquement) */}
        {content.virtualEnergy !== false && ve > 0 && (
          <>
            <Stat label={t("overlays.elements.virtualEnergy")} value={(ve * 100).toFixed(1)} unit="%" />
            <Stat
              label={t("overlays.elements.veLapsLeft")}
              value={veLaps != null ? veLaps.toFixed(1) : "—"}
              unit={veUse ? `${(veUse * 100).toFixed(1)}%/${t("overlays.elements.lapUnit")}` : undefined}
            />
          </>
        )}
        {/* Consommation à viser pour finir sans s'arrêter (ressource limitante). */}
        {content.fuelTarget !== false && sessionLeft != null && sessionLeft > 0 && tel && (
          <Stat
            label={t("overlays.elements.targetPerLap")}
            value={
              ve > 0 && veUse
                ? ((ve * 100) / sessionLeft).toFixed(1)
                : unitNum("perLap", tel.fuel / sessionLeft, 2)
            }
            unit={ve > 0 && veUse ? `%/${t("overlays.elements.lapUnit")}` : perLapUnit}
            color={limitLaps != null && limitLaps >= sessionLeft ? good : undefined}
          />
        )}
        {content.pitWindow !== false && limitLaps != null && (
          <Stat
            label={t("overlays.elements.pitWindow")}
            value={
              sessionLeft != null && limitLaps >= sessionLeft
                ? t("overlays.elements.noStop")
                : t("overlays.elements.pitInLaps", { count: Math.max(0, Math.floor(limitLaps)) })
            }
            color={sessionLeft != null && limitLaps >= sessionLeft ? good : limitLaps < 2 ? bad : undefined}
          />
        )}
      </div>
      {saver && saver.rows.length > 0 && (
        <div className="border-t border-white/10 px-3 pt-1.5 pb-2">
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-white/50">
            <span>{t("overlays.saver.title")}</span>
            {status && (
              <span style={{ color: status === "safe" ? good : status === "tight" ? warn : bad }}>
                {t(`overlays.saver.status_${status}`)}
              </span>
            )}
          </div>
          <table className="w-full text-[11px] tabular-nums">
            <thead>
              <tr className="text-[9px] text-white/40">
                <th className="text-left font-normal">{t("overlays.saver.laps")}</th>
                <th className="text-right font-normal">{t("overlays.saver.target")}</th>
                <th className="text-right font-normal">{t("overlays.saver.save")}</th>
              </tr>
            </thead>
            <tbody>
              {saver.rows.map((r) => (
                <tr key={r.extra} className={r.extra === 0 ? "text-white/60" : ""}>
                  <td className="font-mono">
                    {r.laps}
                    {r.extra > 0 && <span className="text-white/40"> (+{r.extra})</span>}
                  </td>
                  <td className="text-right font-mono">
                    {r.target.toFixed(saver.digits)} {saver.unit}
                  </td>
                  <td className="text-right font-mono" style={{ color: r.delta > 0 ? warn : good }}>
                    {r.delta > 0 ? `−${r.delta.toFixed(saver.digits)}` : "OK"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

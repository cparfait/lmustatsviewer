/**
 * Overlay Carburant : en grand, les tours restants sur la ressource qui s'épuise en premier
 * et quand s'arrêter. Dessous, carburant et énergie virtuelle (Hypercar, LMGT3) côte à côte,
 * la ressource limitante mise en avant, puis « à ajouter » et la consommation à viser.
 */

import { toUnit, unitDigits, unitName, unitNum } from "@/lib/units";
import { lapsBehindLeader } from "@/lib/strategy";
import { Panel } from "@/components/overlay/ui";
import { computeFuelToFinish } from "@/components/overlay/format";
import type { LiveData } from "@/lib/api";
import { EMPTY_LAP_RATE, ratePerLap, stepLapRate, type LapRateState } from "@/lib/overlayCalc";
import { saverTargets } from "@/lib/overlayPit";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";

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

/** Une ressource : quantité, réserve en barre, consommation et tours qu'elle tient. */
function Resource({
  label,
  value,
  unit,
  pct,
  perLap,
  laps,
  limiting,
  low,
}: {
  label: string;
  value: string;
  unit: string;
  /** Part restante (0-1) ; null = capacité inconnue, pas de barre. */
  pct: number | null;
  perLap: string | null;
  laps: string | null;
  limiting: boolean;
  low: boolean;
}) {
  return (
    <div
      className="min-w-0 flex-1 border-t-[3px] px-2.5 py-2"
      style={{
        borderTopColor: limiting ? "#fff" : "rgba(255,255,255,0.2)",
        background: limiting ? "rgba(255,255,255,0.1)" : undefined,
      }}
    >
      <div className="truncate text-[12px] font-semibold leading-[14px] text-white/75">{label}</div>
      <div className="mt-1 flex items-baseline justify-between gap-0.5 whitespace-nowrap">
        <span className="text-[20px] font-bold">
          {value}
          <span className="ml-0.5 text-[13px] font-semibold text-white/75">{unit}</span>
        </span>
        {laps && <span className="truncate text-[13px] font-semibold text-white/85">{laps}</span>}
      </div>
      {pct != null && (
        <div className="mt-1.5 h-1 bg-white/15">
          <div
            className="h-full"
            style={{ width: `${Math.min(1, Math.max(0, pct)) * 100}%`, background: low ? SEMANTIC.loss : "rgba(255,255,255,0.85)" }}
          />
        </div>
      )}
      {perLap && <div className="mt-1.5 text-[13px] text-white/75">{perLap}</div>}
    </div>
  );
}

export function FuelWidget({ data, content, accent, t }: WidgetProps) {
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
  const good = SEMANTIC.gain;
  const bad = SEMANTIC.loss;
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
  const warn = SEMANTIC.reference;
  // Unité de la conso dans l'unité du pilote (« gal/tour » en impérial, L-13).
  const perLapUnit = `${unitName("vol")}/${t("overlays.elements.lapUnit")}`;
  const canFinish = sessionLeft != null && limitLaps != null && limitLaps >= sessionLeft;
  const low = limitLaps != null && limitLaps < 2 && !canFinish;
  const showLaps = content.lapsLeft !== false;
  const showPit = content.pitWindow !== false;
  const lapsText = (n: number | null) => (n != null ? t("overlays.elements.lapsCount", { count: Number(n.toFixed(1)) }) : null);
  const showTarget = content.fuelTarget !== false && sessionLeft != null && sessionLeft > 0 && tel != null;

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      {(showLaps || showPit) && (
        <div className="flex items-end px-3 pb-2.5 pt-2 leading-none">
          {showLaps && (
            <div className="min-w-0 flex-1">
              <div className="text-[44px] font-bold tabular-nums" style={{ color: low ? bad : undefined }}>
                {limitLaps != null ? limitLaps.toFixed(1) : "—"}
              </div>
              <div className="mt-1 text-[12px] text-white/75">{t("overlays.elements.lapsLeft")}</div>
            </div>
          )}
          {showPit && (
            <div className="min-w-0 flex-1">
              <div className="text-[18px] font-bold leading-tight" style={{ color: canFinish ? good : low ? bad : undefined }}>
                {limitLaps == null
                  ? "—"
                  : canFinish
                    ? t("overlays.elements.noStop")
                    : t("overlays.elements.pitInLaps", { count: Math.max(0, Math.floor(limitLaps)) })}
              </div>
              <div className="mt-1 text-[12px] text-white/75">{t("overlays.elements.pitWindow")}</div>
            </div>
          )}
        </div>
      )}
      <div className="flex leading-none tabular-nums">
        <Resource
          label={t("overlays.elements.fuel")}
          value={tel ? unitNum("vol", tel.fuel, 1) : "—"}
          unit={unitName("vol")}
          pct={tel && tel.fuel_capacity > 0 ? tel.fuel / tel.fuel_capacity : null}
          perLap={
            content.consumption !== false && tel && tel.fuel_consumption > 0
              ? `${unitNum("perLap", tel.fuel_consumption, 2)} ${perLapUnit}`
              : null
          }
          // Une seule ressource : le grand chiffre dit déjà combien de tours elle tient.
          laps={showLaps && ve > 0 ? lapsText(fuelLaps) : null}
          limiting={ve > 0 && fuelLaps != null && !veLimits}
          low={low && !veLimits}
        />
        {/* Énergie virtuelle (Hypercar, LMGT3). */}
        {content.virtualEnergy !== false && ve > 0 && (
          <Resource
            label={t("overlays.elements.virtualEnergy")}
            value={(ve * 100).toFixed(1)}
            unit="%"
            pct={ve}
            perLap={veUse ? `${(veUse * 100).toFixed(1)} %/${t("overlays.elements.lapUnit")}` : null}
            laps={lapsText(veLaps)}
            limiting={veLimits}
            low={low && veLimits}
          />
        )}
      </div>
      {(content.toAdd !== false || showTarget) && (
        <div className="space-y-1.5 border-t border-white/10 px-3 py-2 text-[15px] font-bold leading-none tabular-nums">
          {content.toAdd !== false && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-normal text-white/75">{t("overlays.elements.toAdd")}</span>
              {/* Carburant seul : pas de vert si l'énergie, elle, ne suffit pas. Seuil « OK » = 0.05 L, cohérent avec la page Live et le Coach IA (strategy.ts). */}
              <span style={{ color: calc ? (calc.fuelToAdd > 0.05 ? bad : canFinish ? good : undefined) : undefined }}>
                {calc ? (calc.fuelToAdd > 0.05 ? `+${unitNum("vol", calc.fuelToAdd, 1)} ${unitName("vol")}` : "OK") : "—"}
              </span>
            </div>
          )}
          {/* Consommation à viser pour finir sans s'arrêter (énergie si la voiture en a). */}
          {showTarget && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-normal text-white/75">{t("overlays.elements.fuelTarget")}</span>
              <span style={{ color: canFinish ? good : undefined }}>
                {ve > 0 && veUse
                  ? `${((ve * 100) / sessionLeft).toFixed(1)} %/${t("overlays.elements.lapUnit")}`
                  : `${unitNum("perLap", tel.fuel / sessionLeft, 2)} ${perLapUnit}`}
              </span>
            </div>
          )}
        </div>
      )}
      {saver && saver.rows.length > 0 && (
        <div className="border-t border-white/10 px-3 py-2">
          <div className="mb-1 flex items-center justify-between text-[13px] font-semibold text-white/75">
            <span>{t("overlays.saver.title")}</span>
            {status && (
              <span style={{ color: status === "safe" ? good : status === "tight" ? warn : bad }}>
                {t(`overlays.saver.status_${status}`)}
              </span>
            )}
          </div>
          <table className="w-full text-[14px] tabular-nums">
            <thead>
              <tr className="text-[12px] text-white/70">
                <th className="text-left font-normal">{t("overlays.saver.laps")}</th>
                <th className="text-right font-normal">{t("overlays.saver.target")}</th>
                <th className="text-right font-normal">{t("overlays.saver.save")}</th>
              </tr>
            </thead>
            <tbody>
              {saver.rows.map((r) => (
                <tr key={r.extra} className={r.extra === 0 ? "text-white/75" : "font-semibold"}>
                  <td>
                    {r.laps}
                    {r.extra > 0 && <span className="font-normal text-white/70"> (+{r.extra})</span>}
                  </td>
                  <td className="text-right">
                    {r.target.toFixed(saver.digits)} {saver.unit}
                  </td>
                  <td className="text-right" style={{ color: r.delta > 0 ? warn : good }}>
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

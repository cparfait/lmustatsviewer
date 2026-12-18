/**
 * Overlay Tyres : par roue (FL FR RL RR) température, usure et usure par tour,
 * pression (kPa ou psi), freins ; composé avant / arrière en tête.
 */

import { converts, fmtUnit, unitNum } from "@/lib/units";
import { CircleDot } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
import { wheelLabels } from "@/components/overlay/format";
import type { LiveData, LiveWheel } from "@/lib/api";
import { EMPTY_LAP_RATE, ratePerLap, stepLapRate, type LapRateState } from "@/lib/overlayCalc";
import { compoundColor, compoundTypeLetter, tyreTempColor } from "@/lib/overlayExtras";
import type { WidgetProps } from "./types";


const KPA_PER_PSI = 6.894757;

/** Usure par tour, par roue — partagé par la fenêtre (survit au masquage). */
let wearKey = "";
let wearState: LapRateState[] = [EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE];

function wearRates(data: LiveData): (number | null)[] {
  const w = data.telemetry?.wheels;
  const sc = data.session;
  const p = data.player;
  if (!w || !sc || !p) return [null, null, null, null];
  if (sc.track === "Sample") return [1.1, 1.3, 0.8, 0.9];
  const key = `${sc.track}|${sc.session}`;
  if (key !== wearKey) {
    wearKey = key;
    wearState = [EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE];
  }
  wearState = wearState.map((st, i) => stepLapRate(st, p.total_laps, w[i].wear));
  return wearState.map(ratePerLap);
}

function Tyre({
  w,
  label,
  rate,
  content,
  t,
}: {
  w: LiveWheel;
  label: string;
  rate: number | null;
  content: Record<string, boolean>;
  t: WidgetProps["t"];
}) {
  // Option du widget, ou unités du pilote (D-97).
  const psi = content.psi === true && !converts("pressure");
  // Fenêtre réelle du jeu si connue (option « optimalTemp », active par défaut).
  const opt = content.optimalTemp !== false ? w.optimal_temp ?? null : null;
  const tempColor = (v: number) => tyreTempColor(v, opt);
  // Gomme de ce pneu, lue en mémoire : juste, même avec des gommes mélangées.
  const letter = content.compound !== false ? compoundTypeLetter(w.compound_type) : "";
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-md bg-white/5 px-2 py-1.5">
      <span className="text-[9px] font-bold uppercase tracking-wide text-white/40">
        {label}
        {letter && <span className="ml-1" style={{ color: compoundColor(letter) }}>{letter}</span>}
      </span>
      {content.temps !== false && (
        <span className="font-mono text-sm font-bold" style={{ color: tempColor(w.temp) }}>
          {unitNum("temp", w.temp)}°
          {opt != null && (
            <span className="ml-1 text-[9px] font-normal text-white/40">/{unitNum("temp", opt)}°</span>
          )}
        </span>
      )}
      {content.temp3 === true && w.temp3 && (
        <span className="flex gap-1 font-mono text-[9px]">
          {w.temp3.map((v, i) => (
            <span key={i} style={{ color: tempColor(v) }}>{unitNum("temp", v)}</span>
          ))}
        </span>
      )}
      {content.wear !== false && (
        <span className="font-mono text-[10px] text-white/70">
          {Math.round(w.wear)}%
          {content.wearRate !== false && rate != null && (
            <span className="ml-1 text-white/40">−{rate.toFixed(1)}/{t("overlays.elements.lapUnit")}</span>
          )}
        </span>
      )}
      {content.pressure !== false && (
        <span className="font-mono text-[9px] text-white/45">
          {psi ? `${(w.pressure / KPA_PER_PSI).toFixed(1)} psi` : fmtUnit("pressure", w.pressure)}
        </span>
      )}
      {content.brakes !== false && w.brake_temp >= 0 && (
        <span className="font-mono text-[9px] text-orange-300/80">
          {unitNum("temp", w.brake_temp)}° {t("overlays.elements.brakes")}
        </span>
      )}
    </div>
  );
}

export function TyresWidget({ data, content, accent, t }: WidgetProps) {
  const tel = data.telemetry;
  const wheels = tel?.wheels;
  const labels = wheelLabels(t);
  const rates = wearRates(data);
  const fc = tel?.front_compound?.trim();
  const rc = tel?.rear_compound?.trim();
  const compound = fc && rc && fc !== rc ? `${fc} / ${rc}` : (fc || rc || "");

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <PanelHeader accent={accent} icon={CircleDot} title={t("overlays.items.tyres.title")} />
      {content.compound !== false && compound && (
        <div className="truncate px-3 pt-2 text-center text-[10px] font-semibold uppercase tracking-wide text-white/60">
          {compound}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 p-3">
        {wheels ? (
          wheels.map((w, i) => (
            <Tyre key={i} w={w} label={labels[i]} rate={rates[i]} content={content} t={t} />
          ))
        ) : (
          <div className="col-span-2 py-3 text-center text-[11px] text-white/40">
            {t("overlays.noData")}
          </div>
        )}
      </div>
    </Panel>
  );
}

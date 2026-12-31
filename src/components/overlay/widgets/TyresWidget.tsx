/**
 * Overlay Pneus : les quatre roues à leur place sur la voiture. En grand, la température
 * dans la couleur de la fenêtre du pneu ; puis la gomme restante, la pression et les freins.
 */

import { converts, fmtUnit, unitNum } from "@/lib/units";
import { Panel } from "@/components/overlay/ui";
import { wheelLabels } from "@/components/overlay/format";
import type { LiveData, LiveWheel } from "@/lib/api";
import { neutralisedNow } from "@/lib/engineer/neutralised";
import { EMPTY_LAP_RATE, LapQuality, ratePerLap, stepLapRate, type LapRateState } from "@/lib/overlayCalc";
import { compoundColor, compoundTypeLetter, tyreTempColor } from "@/lib/overlayExtras";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";

const KPA_PER_PSI = 6.894757;

/** Usure par tour, par roue — partagé par la fenêtre (survit au masquage). */
let wearKey = "";
let wearLap = new LapQuality();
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
    wearLap = new LapQuality();
    wearState = [EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE, EMPTY_LAP_RATE];
  }
  const done = wearLap.update(p.total_laps, neutralisedNow(data), data.standings.find((s) => s.is_player)?.in_pits ?? false);
  const slow = !!done && (done.neutral || done.pitted);
  wearState = wearState.map((st, i) => stepLapRate(st, p.total_laps, w[i].wear, 4, slow));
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
  const wear = Math.min(100, Math.max(0, w.wear));
  // Mêmes seuils que la page Live.
  const wearColor = wear < 30 ? SEMANTIC.loss : wear < 60 ? SEMANTIC.reference : "rgba(255,255,255,0.85)";
  return (
    <div className="min-w-0 border-t-[3px] px-2.5 pb-2.5 pt-2" style={{ borderTopColor: tempColor(w.temp) }}>
      <div className="flex h-[19px] items-center justify-between text-[12px] font-semibold text-white/75">
        {label}
        {letter && (
          <span className="ov-tyre" style={{ color: compoundColor(letter), marginRight: 0 }}>
            {letter}
          </span>
        )}
      </div>
      {content.temps !== false && (
        <div className="mt-0.5 text-[30px] font-bold" style={{ color: tempColor(w.temp) }}>
          {unitNum("temp", w.temp)}°
          {opt != null && <span className="ml-1 text-[13px] font-normal text-white/75">/ {unitNum("temp", opt)}°</span>}
        </div>
      )}
      {content.temp3 === true && w.temp3 && (
        <div className="mt-1 flex gap-2.5 text-[13px] font-semibold">
          {w.temp3.map((v, i) => (
            <span key={i} style={{ color: tempColor(v) }}>{unitNum("temp", v)}°</span>
          ))}
        </div>
      )}
      {content.wear !== false && (
        <div className="mt-1.5">
          <div className="flex items-baseline justify-between text-[16px] font-bold">
            {Math.round(w.wear)}%
            {content.wearRate !== false && rate != null && (
              <span className="text-[13px] font-normal text-white/75">−{rate.toFixed(1)}/{t("overlays.elements.lapUnit")}</span>
            )}
          </div>
          <div className="mt-1 h-1 bg-white/15">
            <div className="h-full" style={{ width: `${wear}%`, background: wearColor }} />
          </div>
        </div>
      )}
      {(content.pressure !== false || (content.brakes !== false && w.brake_temp >= 0)) && (
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-1 gap-y-1 text-[13px] text-white/75">
          {content.pressure !== false && (
            <span>{psi ? `${(w.pressure / KPA_PER_PSI).toFixed(1)} psi` : fmtUnit("pressure", w.pressure)}</span>
          )}
          {content.brakes !== false && w.brake_temp >= 0 && (
            <span>
              {t("overlays.elements.brakes")} {unitNum("temp", w.brake_temp)}°
            </span>
          )}
        </div>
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
      {content.compound !== false && compound && (
        <div className="truncate px-3 py-1.5 text-center text-[13px] font-semibold leading-none text-white/85">{compound}</div>
      )}
      {wheels ? (
        <div className="grid grid-cols-2 gap-x-px leading-none tabular-nums">
          {wheels.map((w, i) => (
            <Tyre key={i} w={w} label={labels[i]} rate={rates[i]} content={content} t={t} />
          ))}
        </div>
      ) : (
        <div className="p-3 text-center text-[13px] text-white/75">{t("overlays.noData")}</div>
      )}
    </Panel>
  );
}

/**
 * Overlay Telemetry : vitesse, rapport, RPM, pédales, trace throttle/frein, et
 * Vmax / Vmin du tour (ex-widget « Vitesse »).
 */

import { unitName, unitNum } from "@/lib/units";
import { useEffect, useRef } from "react";
import { Panel, VBar } from "@/components/overlay/ui";
import type { WidgetProps } from "./types";
import { SEMANTIC } from "@/components/overlay/look";
import { TraceCanvas } from "@/components/overlay/TraceCanvas";

const TRACE_LEN = 160;

function gearLabel(gear: number): string {
  if (gear < 0) return "R";
  if (gear === 0) return "N";
  return String(gear);
}

export function TelemetryWidget({ data, content, accent, t }: WidgetProps) {
  const tel = data.telemetry;

  // Buffers de trace (throttle/frein) + dots de blocage.
  const thr = useRef<number[]>([]);
  const brk = useRef<number[]>([]);
  const lock = useRef<boolean[]>([]);
  const prevGear = useRef<number>(0);
  const shiftPulse = useRef<number>(0);
  // Vmax / Vmin du tour en cours (Vmin au-dessus de 20 km/h : hors arrêt).
  const maxRef = useRef(0);
  const minRef = useRef(Infinity);
  const lapRef = useRef(-1);

  useEffect(() => {
    if (!tel) return;
    thr.current.push(tel.throttle);
    brk.current.push(tel.brake);
    // Blocage approximé : freinage marqué + faible adhérence avant.
    const lockup =
      content.lockup !== false &&
      tel.brake > 0.15 &&
      data.connected &&
      (tel.wheels?.[0]?.grip_fract ?? 1) < 0.92;
    lock.current.push(lockup);
    if (thr.current.length > TRACE_LEN) {
      thr.current.shift();
      brk.current.shift();
      lock.current.shift();
    }
    if (tel.gear !== prevGear.current) {
      shiftPulse.current = Date.now();
      prevGear.current = tel.gear;
    }
    const lap = data.player?.total_laps ?? 0;
    if (lap !== lapRef.current) {
      lapRef.current = lap;
      maxRef.current = 0;
      minRef.current = Infinity;
    }
    if (tel.speed_kmh > maxRef.current) maxRef.current = tel.speed_kmh;
    if (tel.speed_kmh > 20 && tel.speed_kmh < minRef.current) minRef.current = tel.speed_kmh;
  }, [tel, content.lockup, data.connected, data.player?.total_laps]);

  const rpmPct = tel && tel.max_rpm > 0 ? tel.rpm / tel.max_rpm : 0;
  const redline = rpmPct > 0.93;
  const shifting =
    content.shiftAnim !== false && Date.now() - shiftPulse.current < 220;

  return (
    <Panel accent={accent} style={{ width: 420 }}>
      <div className="flex items-stretch gap-3 p-3">
        {/* Vitesse + rapport */}
        {(content.speed !== false || content.gear !== false) && (
          <div className="flex min-w-[92px] flex-col items-center justify-center leading-none">
            {content.speed !== false && (
              <div className="flex items-baseline gap-1">
                <span className="text-[34px] font-bold tabular-nums">
                  {tel ? unitNum("speed", tel.speed_kmh) : "—"}
                </span>
                <span className="text-[13px] text-white/75">{unitName("speed")}</span>
              </div>
            )}
            {content.gear !== false && (
              <span
                className="mt-1 text-[48px] font-bold transition-transform"
                style={{
                  color: shifting ? accent : "white",
                  transform: shifting ? "scale(1.18)" : "scale(1)",
                }}
              >
                {tel ? gearLabel(tel.gear) : "—"}
              </span>
            )}
          </div>
        )}

        {/* Pédales */}
        {content.pedals !== false && (
          <div className="flex items-end gap-1.5">
            <VBar value={tel?.throttle ?? 0} color={SEMANTIC.throttle} className="h-[84px]" />
            <VBar value={tel?.brake ?? 0} color={SEMANTIC.brake} className="h-[84px]" />
          </div>
        )}

        {/* Trace */}
        {content.trace !== false && (
          <div className="flex flex-1 flex-col justify-center">
            <TraceCanvas
              throttle={thr.current}
              brake={brk.current}
              lock={lock.current}
              length={TRACE_LEN}
              height={84}
              throttleColor={SEMANTIC.throttle}
              brakeColor={SEMANTIC.brake}
            />
          </div>
        )}
      </div>

      {/* Vmax / Vmin du tour */}
      {content.minMax === true && (
        <div className="flex items-center justify-center gap-6 px-3 pb-2.5 text-[17px] font-bold leading-none tabular-nums">
          <span>
            <span className="mr-1.5 text-[13px] font-normal text-white/75">{t("overlays.elements.topSpeed")}</span>
            <span style={{ color: SEMANTIC.throttle }}>
              {maxRef.current > 0 ? unitNum("speed", maxRef.current) : "—"}
            </span>
          </span>
          <span>
            <span className="mr-1.5 text-[13px] font-normal text-white/75">{t("overlays.elements.minSpeed")}</span>
            <span style={{ color: SEMANTIC.brake }}>
              {Number.isFinite(minRef.current) ? unitNum("speed", minRef.current) : "—"}
            </span>
          </span>
          <span className="text-[13px] font-normal text-white/75">{unitName("speed")}</span>
        </div>
      )}

      {/* Barre RPM */}
      {content.rpm !== false && (
        <div className="px-3 pb-2.5">
          <div className="relative h-2.5 overflow-hidden rounded bg-white/15">
            <div
              className="absolute bottom-0 left-0 top-0 rounded transition-[width] duration-75"
              style={{
                width: `${Math.min(1, rpmPct) * 100}%`,
                background: redline ? SEMANTIC.loss : `linear-gradient(90deg, ${accent}, #eab308)`,
              }}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}

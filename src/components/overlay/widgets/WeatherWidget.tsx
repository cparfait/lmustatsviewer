/** Overlay Weather : températures air/piste, vent, pluie, prévision du jeu (option). */

import { fmtUnit, unitNum } from "@/lib/units";
import { CloudRain, Thermometer, Wind, Droplets } from "lucide-react";
import { Panel } from "@/components/overlay/ui";
import type { LiveData } from "@/lib/api";
import { gameForecast } from "@/lib/lmuRest";
import { fromGameNodes, pickForecast } from "@/lib/engineer/forecast";
import type { WidgetProps } from "./types";

/**
 * Points de prévision à venir dans la séance (nœuds du jeu, répartis sur sa
 * durée), seulement si la prévision colle à l'air mesuré (même garde que
 * l'ingénieur) : `inMin` = dans combien de minutes.
 */
function upcomingForecast(d: LiveData): { inMin: number; rain: number; temp: number }[] {
  const sc = d.session;
  if (!sc || sc.end_et <= 0) return [];
  const game = gameForecast(d.rest, sc.session);
  if (!game) return [];
  const frac = Math.min(1, Math.max(0, sc.session_time / sc.end_et));
  const picked = pickForecast(fromGameNodes(game), null, false, frac, d.weather?.air_temp ?? NaN);
  if (!picked) return [];
  const n = picked.nodes.length;
  return picked.nodes
    .map((node, i) => ({ f: n > 1 ? i / (n - 1) : 0, node }))
    .filter(({ f }) => f > frac + 0.01)
    .slice(0, 4)
    .map(({ f, node }) => ({
      inMin: Math.max(1, Math.round(((f - frac) * sc.end_et) / 60)),
      rain: Math.round(node.RainChance),
      temp: node.Temperature,
    }));
}

export function WeatherWidget({ data, content, accent, t }: WidgetProps) {
  const w = data.weather;

  return (
    <Panel accent={accent} style={{ width: 320 }}>
      <div className="flex flex-col gap-2.5 px-3 py-2.5 text-[13px] leading-none tabular-nums">
        {content.temps !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/75">
              <Thermometer className="h-3.5 w-3.5" /> {t("overlays.elements.air")}
            </span>
            <span className="text-[17px] font-bold">{w ? `${unitNum("temp", w.air_temp, 1)}°` : "—"}</span>
          </div>
        )}
        {content.temps !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/75">
              <Thermometer className="h-3.5 w-3.5" /> {t("overlays.elements.track")}
            </span>
            <span className="text-[17px] font-bold">{w ? `${unitNum("temp", w.track_temp, 1)}°` : "—"}</span>
          </div>
        )}
        {content.wind !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/75">
              <Wind className="h-3.5 w-3.5" /> {t("overlays.elements.wind")}
            </span>
            <span className="text-[17px] font-bold">{w ? fmtUnit("speed", w.wind_speed, 1) : "—"}</span>
          </div>
        )}
        {content.rain !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/75">
              <Droplets className="h-3.5 w-3.5" /> {t("overlays.elements.rain")}
            </span>
            <span
              className="text-[17px] font-bold"
              style={{ color: w && w.rain > 0.05 ? "#60a5fa" : undefined }}
            >
              {w ? `${Math.round(w.rain * 100)}%` : "—"}
            </span>
          </div>
        )}
        {content.forecast === true && <ForecastRow data={data} t={t} />}
      </div>
    </Panel>
  );
}

function ForecastRow({ data, t }: { data: LiveData; t: WidgetProps["t"] }) {
  const pts = upcomingForecast(data);
  return (
    <div className="border-t border-white/10 pt-2.5">
      <div className="mb-2 flex items-center gap-1.5 text-white/75">
        <CloudRain className="h-3.5 w-3.5" /> {t("overlays.elements.forecast")}
      </div>
      {pts.length === 0 ? (
        <div className="leading-tight text-white/75">{t("overlays.elements.forecastNone")}</div>
      ) : (
        <div className="grid grid-cols-4 gap-1 text-center">
          {pts.map((p, i) => (
            <div key={i} className="bg-white/[0.08] px-1 py-1.5">
              <div className="text-[12px] text-white/75">+{p.inMin} min</div>
              <div className="my-1.5 text-[16px] font-bold" style={{ color: p.rain >= 40 ? "#60a5fa" : undefined }}>
                {p.rain}%
              </div>
              <div className="text-[13px] text-white/75">{unitNum("temp", p.temp)}°</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

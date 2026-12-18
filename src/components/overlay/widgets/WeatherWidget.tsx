/** Overlay Weather : températures air/piste, vent, pluie, prévision du jeu (option). */

import { fmtUnit, unitNum } from "@/lib/units";
import { Cloud, CloudRain, Thermometer, Wind, Droplets } from "lucide-react";
import { Panel, PanelHeader } from "@/components/overlay/ui";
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
      <PanelHeader accent={accent} icon={Cloud} title={t("overlays.items.weather.title")} />
      <div className="flex flex-col gap-2 p-3 text-[12px]">
        {content.temps !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/60">
              <Thermometer className="h-3.5 w-3.5" /> {t("overlays.elements.air")}
            </span>
            <span className="font-mono font-semibold">{w ? `${unitNum("temp", w.air_temp, 1)}°` : "—"}</span>
          </div>
        )}
        {content.temps !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/60">
              <Thermometer className="h-3.5 w-3.5" /> {t("overlays.elements.track")}
            </span>
            <span className="font-mono font-semibold">{w ? `${unitNum("temp", w.track_temp, 1)}°` : "—"}</span>
          </div>
        )}
        {content.wind !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/60">
              <Wind className="h-3.5 w-3.5" /> {t("overlays.elements.wind")}
            </span>
            <span className="font-mono font-semibold">{w ? fmtUnit("speed", w.wind_speed, 1) : "—"}</span>
          </div>
        )}
        {content.rain !== false && (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/60">
              <Droplets className="h-3.5 w-3.5" /> {t("overlays.elements.rain")}
            </span>
            <span
              className="font-mono font-semibold"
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
    <div className="border-t border-white/10 pt-2">
      <div className="mb-1 flex items-center gap-1.5 text-white/60">
        <CloudRain className="h-3.5 w-3.5" /> {t("overlays.elements.forecast")}
      </div>
      {pts.length === 0 ? (
        <div className="text-white/40">{t("overlays.elements.forecastNone")}</div>
      ) : (
        <div className="grid grid-cols-4 gap-1 text-center">
          {pts.map((p, i) => (
            <div key={i} className="rounded bg-white/5 px-1 py-1">
              <div className="text-[10px] text-white/50">+{p.inMin} min</div>
              <div className="font-mono font-semibold" style={{ color: p.rain >= 40 ? "#60a5fa" : undefined }}>
                {p.rain}%
              </div>
              <div className="font-mono text-[10px] text-white/60">{unitNum("temp", p.temp)}°</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

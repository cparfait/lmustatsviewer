/**
 * Carte des contacts du joueur (onglet Incidents de la fiche de séance) : ses contacts
 * de cette séance, ou ceux de toutes ses séances sur ce tracé (où il touche le plus).
 * Placement par `eventLocator.ts` / `contactMap.ts` : un contact qu'on ne sait pas
 * situer est compté « non situé », jamais posé au hasard.
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { TableTitle } from "@/components/TableTitle";
import { CornerLabels } from "@/components/CornerLabels";
import type { SessionDetail } from "@/lib/api";
import { loadSessionContacts, loadTrackContacts, type LocatorBase } from "@/lib/eventLocator";
import { contactZones, isPlaced, type ContactSpot } from "@/lib/contactMap";
import { fitTransform, nearestIndex, trackPaths, type Pt } from "@/lib/trackMapGeom";
import { useAppStore } from "@/stores/app";
import { cn } from "@/lib/utils";

type Scope = "session" | "track";

const ROAD = "stroke-[#6b7280] dark:stroke-[#2b3240]";
const ROAD_EDGE = "stroke-[#374151] dark:stroke-[#4b5565]";

function dotColor(force: number): string {
  return force >= 1000 ? "#ef4444" : force >= 200 ? "#f59e0b" : "#94a3b8";
}

export function ContactMap({ detail, playerName }: { detail: SessionDetail; playerName: string }) {
  const { t } = useTranslation();
  const northUp = useAppStore((s) => s.mapNorthUp);
  const [scope, setScope] = useState<Scope>("session");
  const [state, setState] = useState<{
    scope: Scope;
    base: LocatorBase;
    spots: ContactSpot[];
    sessions: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const s = detail.session;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const job =
      scope === "session"
        ? loadSessionContacts(detail, playerName).then((r) => ({ ...r, sessions: 1 }))
        : loadTrackContacts(s.track, s.track_course, s.track_length);
    job
      .then((r) => !cancelled && setState({ scope, ...r }))
      .catch(() => !cancelled && setState(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [detail, playerName, scope, s.track, s.track_course, s.track_length]);

  const outline = state?.base.outline ?? null;
  const view = useMemo(() => {
    if (!outline || outline.points.length < 8) return null;
    const v = fitTransform(outline.points, outline.points, { mode: northUp ? "north" : "auto", width: 1000, pad: 0.07 });
    return { ...v, paths: trackPaths(outline.points, outline.dists, state?.base.length ?? 0, v.project) };
  }, [outline, northUp, state?.base.length]);

  const spots = state && state.scope === scope ? state.spots : [];
  const placed = spots.filter(isPlaced);
  const unplaced = spots.length - placed.length;
  const zones = scope === "track" && state ? contactZones(spots, state.base.length).slice(0, 3) : [];
  if (!playerName) return null;
  // Rien à montrer sur cette séance : la carte ne prend pas de place.
  if (scope === "session" && !loading && state?.scope === "session" && spots.length === 0) {
    return (
      <div className="mb-2 flex justify-end">
        <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setScope("track")}>
          {t("contactMap.showTrack")}
        </button>
      </div>
    );
  }

  return (
    <Card className="mb-4 overflow-hidden">
      <TableTitle
        title={
          <span className="inline-flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5" />
            {t("contactMap.title")}
          </span>
        }
      >
        <div className="flex gap-1">
          {(["session", "track"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setScope(k)}
              className={cn(
                "rounded border px-2 py-0.5 text-micro uppercase tracking-wider",
                scope === k ? "border-primary-foreground bg-primary-foreground/15" : "border-primary-foreground/40 opacity-80",
              )}
            >
              {t(`contactMap.scope_${k}`)}
            </button>
          ))}
        </div>
      </TableTitle>
      <CardContent className="p-3 space-y-2">
        {loading && !state ? (
          <p className="text-sm text-muted-foreground">{t("contactMap.loading")}</p>
        ) : !view ? (
          <p className="text-sm text-muted-foreground">{t("contactMap.noOutline")}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <svg viewBox={`0 0 ${view.width} ${view.height}`} className="w-full max-h-[420px]" preserveAspectRatio="xMidYMid meet">
              {view.paths.map((d, i) => (
                <path key={`e${i}`} d={d} fill="none" className={ROAD_EDGE} strokeWidth={30} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {view.paths.map((d, i) => (
                <path key={`r${i}`} d={d} fill="none" className={ROAD} strokeWidth={24} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {outline && (
                <CornerLabels
                  track={state?.base.course ?? ""}
                  pts={outline.points as Pt[]}
                  dists={outline.dists}
                  lapLen={state?.base.length ?? 0}
                  project={view.project}
                />
              )}
              {outline &&
                placed.map((c, i) => {
                  const idx = nearestIndex(outline.dists, c.dist as number);
                  if (idx < 0 || !outline.points[idx]) return null;
                  const [x, y] = view.project(outline.points[idx] as Pt);
                  const col = dotColor(c.force);
                  const who = c.other ?? c.object ?? "";
                  return (
                    <circle
                      key={i}
                      cx={x}
                      cy={y}
                      r={scope === "track" ? 9 : 12}
                      fill={c.other ? col : "none"}
                      fillOpacity={scope === "track" ? 0.4 : 0.6}
                      stroke={col}
                      strokeWidth={3}
                    >
                      <title>
                        {t("contactMap.dotTip", {
                          lap: c.lap ?? "?",
                          force: Math.round(c.force),
                          who,
                          where: c.corner ?? `≈ ${((c.dist as number) / 1000).toFixed(2)} km`,
                        })}
                      </title>
                    </circle>
                  );
                })}
            </svg>
            <div className="space-y-2 text-sm">
              <p>
                {t(scope === "track" ? "contactMap.countTrack" : "contactMap.countSession", {
                  n: spots.length,
                  placed: placed.length,
                  sessions: state?.sessions ?? 0,
                })}
              </p>
              {unplaced > 0 && <p className="text-xs text-muted-foreground">{t("contactMap.unplaced", { n: unplaced })}</p>}
              {zones.length > 0 && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t("contactMap.zonesTitle")}</p>
                  <ul className="mt-1 space-y-0.5">
                    {zones.map((z, i) => (
                      <li key={i}>
                        {t("contactMap.zone", {
                          where: z.corner ?? `≈ ${(z.dist / 1000).toFixed(2)} km`,
                          n: z.count,
                        })}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-muted-foreground">{t("contactMap.legend")}</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { eventsForSession, type LiveEvent } from "@/lib/liveEvents";
import type { ContactDossier } from "@/lib/contactDossier";
import type { TFunction } from "i18next";
import { loadEvents, useEventsStore } from "@/lib/useLiveEvents";
import { cn } from "@/lib/utils";
import { TITLE_PANEL } from "@/lib/titles";

/** Pastille de couleur par sorte d'événement ; le texte reste neutre. */
const DOT: Record<LiveEvent["kind"], string> = {
  overtake: "bg-emerald-500",
  start: "bg-emerald-500",
  wheelToWheel: "bg-sky-500",
  lostPlace: "bg-amber-500",
  contact: "bg-red-500",
  trackLimits: "bg-amber-500",
  offTrack: "bg-violet-500",
};

/** Les faits d'un contact en une ligne : « avec X, voiture derrière · … ». */
export function dossierLine(d: ContactDossier, t: TFunction): string {
  const parts: string[] = [];
  const where = d.where ? t(`sessionDetail.dWhere_${d.where}`) : "";
  if (d.other) parts.push(where ? t("sessionDetail.dWithWhere", { name: d.other, where }) : t("sessionDetail.dWith", { name: d.other }));
  else if (where) parts.push(where);
  if (d.closingKmh != null && Math.abs(d.closingKmh) >= 3) parts.push(t("sessionDetail.dClosing", { v: `${d.closingKmh > 0 ? "+" : ""}${d.closingKmh}` }));
  parts.push(t("sessionDetail.dSpeed", { v: d.speedKmh }));
  parts.push(d.brakingS > 0 ? t("sessionDetail.dBraking", { s: d.brakingS.toFixed(1) }) : t("sessionDetail.dNoBrake"));
  if (d.blueS != null) parts.push(t("sessionDetail.dBlue", { s: d.blueS }));
  if (d.offTrack) parts.push(t("sessionDetail.dOff"));
  return parts.join(" · ");
}

/**
 * Temps forts et incidents enregistrés en direct pendant cette séance
 * (repères par tour) : rien n'apparaît si la séance n'a pas été roulée avec
 * l'app ouverte.
 */
export function SessionMoments({ track, timestamp, durationS, isRace }: { track: string; timestamp: number; durationS: number; isRace: boolean }) {
  const { t } = useTranslation();
  const events = useEventsStore((s) => s.events);
  useEffect(() => {
    void loadEvents();
  }, []);
  // Le même événement répété dans le même tour tient sur une ligne (« ×3 »).
  const list = useMemo(() => {
    const out: { e: LiveEvent; n: number }[] = [];
    for (const e of eventsForSession(events, track, timestamp, durationS, isRace)) {
      const last = out[out.length - 1];
      if (last && last.e.lap === e.lap && last.e.kind === e.kind && (last.e.detail ?? "") === (e.detail ?? "") && (last.e.value ?? 0) === (e.value ?? 0)) last.n += 1;
      else out.push({ e, n: 1 });
    }
    return out;
  }, [events, track, timestamp, durationS, isRace]);
  if (!list.length) return null;
  return (
    <Card className="mb-4">
      <CardContent className="p-4 flex flex-col gap-2">
        <h3 className={`flex items-center gap-2 ${TITLE_PANEL}`}>
          <Sparkles className="h-4 w-4 text-primary" />
          {t("sessionDetail.moments")}
        </h3>
        <p className="text-xs text-muted-foreground">{t("sessionDetail.momentsDesc")}</p>
        <ul className="text-sm flex flex-col gap-1">
          {list.map(({ e, n }, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{t("sessionDetail.momentLap", { n: e.lap })}</span>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", DOT[e.kind])} aria-hidden="true" />
              <span>
                {t(`live.incident.${e.kind === "start" && (e.value ?? 0) < 0 ? "startLost" : e.kind}`, { name: e.detail ?? "", count: Math.abs(e.value ?? 0) })}
                {n > 1 && <span className="ml-1.5 text-muted-foreground tabular-nums">×{n}</span>}
                {e.dossier && <span className="block text-xs text-muted-foreground">{dossierLine(e.dossier, t)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

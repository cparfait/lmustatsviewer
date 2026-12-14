import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTauri } from "@/lib/api";
import { finishStatusLabel } from "@/lib/finishStatus";
import { formatTime } from "@/lib/utils";
import { getSessionLinks, isLinkHidden, partIndex, setLinkHidden, type SessionLinks } from "@/lib/sessionLinks";

/**
 * Course en ligne coupée par une reconnexion : pastilles « Partie 1 / Partie 2 »
 * pour passer d'un fichier à l'autre, et bilan d'ensemble (résultat final,
 * meilleur tour, tours cumulés). Rien n'est fusionné en base ; « Ne pas relier »
 * masque le bandeau (réversible depuis le lien qui reste affiché).
 */
export function SessionPartsLinks({ sessionId }: { sessionId: number }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [links, setLinks] = useState<SessionLinks | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    setLinks(null);
    getSessionLinks(sessionId)
      .then((l) => {
        if (cancelled) return;
        setLinks(l);
        setHidden(l ? isLinkHidden(l.parts.map((p) => p.session_id)) : false);
      })
      .catch(() => {
        if (!cancelled) setLinks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (!links) return null;
  const ids = links.parts.map((p) => p.session_id);
  const toggle = (h: boolean) => {
    setLinkHidden(ids, h);
    setHidden(h);
  };

  if (hidden) {
    return (
      <div className="min-w-0 col-span-full">
        <button type="button" className="text-micro text-muted-foreground underline-offset-2 hover:underline" onClick={() => toggle(false)}>
          {t("sessionLinks.show", { count: links.parts.length })}
        </button>
      </div>
    );
  }

  const me = partIndex(links, sessionId);
  return (
    <div className="min-w-0 col-span-full rounded-md border border-border/70 bg-muted/30 p-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="inline-flex items-center gap-1.5 text-micro font-medium uppercase tracking-wide text-muted-foreground">
          <Unplug className="h-3.5 w-3.5" />
          {t("sessionLinks.title", { count: links.parts.length })}
        </p>
        <div className="flex flex-wrap gap-1">
          {links.parts.map((p, i) => (
            <Button
              key={p.session_id}
              size="sm"
              variant={p.session_id === sessionId ? "default" : "outline"}
              onClick={() => navigate(`/sessions/${p.session_id}`)}
              className="h-5 px-1.5 text-micro font-semibold uppercase tracking-wide rounded-full"
              title={p.filename}
            >
              {t("sessionLinks.part", { n: i + 1 })}
            </Button>
          ))}
        </div>
        <button
          type="button"
          className="ml-auto text-micro text-muted-foreground underline-offset-2 hover:underline"
          onClick={() => toggle(true)}
        >
          {t("sessionLinks.hide")}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {t("sessionLinks.summary", {
          pos: links.final_position > 0 ? `P${links.final_position}` : "—",
          status: finishStatusLabel(links.final_status, t),
          best: formatTime(links.best_lap),
          laps: links.total_laps,
        })}
        {me > 0 && me < links.parts.length ? ` ${t("sessionLinks.notFinal")}` : ""}
      </p>
    </div>
  );
}

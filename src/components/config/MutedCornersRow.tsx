/**
 * Réglage « Virages muets » : liste des virages où l'ingénieur se tait, pour le
 * circuit courant (ou le dernier circuit vu en piste), avec suppression. Les virages
 * s'ajoutent à la voix (« silence au virage 3 », « ne me parle pas dans ce virage »).
 */

import { useTranslation } from "react-i18next";
import { VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpTip, Tip } from "@/components/ui/tooltip";
import { useMutedCorners } from "@/lib/engineer/mutedCornerStore";

export function MutedCornersRow() {
  const { t } = useTranslation();
  const track = useMutedCorners((s) => s.lastTrack);
  const list = useMutedCorners((s) => (track ? s.byTrack[track] : undefined)) ?? [];
  const unmute = useMutedCorners((s) => s.unmute);
  return (
    <div className="cfg-row flex items-start justify-between gap-4 rounded-md border border-border p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <Tip content={t("config.mutedCornersTip")} side="right">
          <span className="mt-0.5 shrink-0 cursor-help text-primary">
            <VolumeX className="h-4 w-4" />
          </span>
        </Tip>
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-medium leading-tight">
            <HelpTip content={t("config.mutedCornersTip")}>{t("config.mutedCorners")}</HelpTip>
          </div>
          <div className="cfg-desc text-xs text-muted-foreground">
            {track ? t("config.mutedCornersDesc", { track }) : t("config.mutedCornersNoTrack")}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        {list.length === 0 ? (
          <span className="text-xs text-muted-foreground">{t("config.mutedCornersNone")}</span>
        ) : (
          list.map((c) => (
            <span key={c.n} className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-xs">
              {t("config.mutedCornerLabel", { n: c.n })}
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 text-muted-foreground hover:text-destructive"
                title={t("config.mutedCornerRemove", { n: c.n })}
                aria-label={t("config.mutedCornerRemove", { n: c.n })}
                onClick={() => unmute(track, c.n)}
              >
                <X className="h-3 w-3" />
              </Button>
            </span>
          ))
        )}
      </div>
    </div>
  );
}

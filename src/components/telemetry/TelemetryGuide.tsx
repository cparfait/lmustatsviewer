/**
 * Tuto « Activer la télémétrie dans LMU » (page Télémétrie), au style des guides (D-68).
 * Source : guide officiel Studio 397 (« Telemetry Recording », LMU 1.2+ sur PC) — enregistrement
 * automatique dans les réglages Gameplay ou touche à assigner, message au-dessus du compte-tours,
 * fichiers `.duckdb` + `config.json` dans `UserData/Telemetry`.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleHelp, ExternalLink, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuideCard, splitHelp } from "@/components/ui/guide-card";

export const LMU_TELEMETRY_GUIDE_URL =
  "https://guide.lemansultimate.com/hc/en-gb/articles/14524956311695-Telemetry-Recording";

export function TelemetryGuide({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const help = splitHelp(t("telemetry.guideText"));
  return (
    <GuideCard
      icon={<Gauge />}
      eyebrow={t("telemetry.guideEyebrow")}
      title={t("telemetry.guideTitle")}
      intro={help.intro}
      points={help.points}
      onClose={onClose}
    >
      <a
        href={LMU_TELEMETRY_GUIDE_URL}
        target="_blank"
        rel="noreferrer"
        data-no-speech
        className="inline-flex items-center gap-1.5 text-xs text-primary underline"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        {t("telemetry.emptyLink")}
      </a>
    </GuideCard>
  );
}

/** Bouton qui ouvre le tuto. */
export function TelemetryGuideButton({ variant = "outline" }: { variant?: "outline" | "default" }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <CircleHelp className="h-4 w-4" />
        {t("telemetry.guideBtn")}
      </Button>
      {open && <TelemetryGuide onClose={() => setOpen(false)} />}
    </>
  );
}

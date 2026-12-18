/**
 * Réglages du premier lancement (assistant `Onboarding`), faits **pendant l'import** des
 * sessions : choisir Derek ou Nina, activer ou non l'ingénieur vocal et, s'il l'est, vérifier le
 * nom du pilote (D-83). Ingénieur éteint : le prénom trouvé dans le jeu est gardé sans question.
 * Rien d'autre : sons, micro, thème et le reste se règlent ensuite dans Configuration.
 * La voix choisie se télécharge après « Terminer » (`VoiceDownloads` dans `Onboarding`), ou
 * avant si le joueur veut entendre son prénom.
 *
 * Chargé à la demande (`React.lazy`) : ne pèse pas sur le démarrage de l'app.
 */

import { useTranslation } from "react-i18next";
import { CheckCircle, Loader2, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EngineerSetup, useMissingAllanKey } from "@/components/onboarding/EngineerSetup";
import { usePrefillFirstName } from "@/components/config/VoiceSetupRows";
import { cn } from "@/lib/utils";
import { TITLE_SECTION } from "@/lib/titles";

export default function SetupPreferences({
  importing,
  sessions,
  driverName,
  onDone,
}: {
  /** Import des sessions encore en cours. */
  importing: boolean;
  /** Sessions créées, une fois l'import terminé. */
  sessions: number | null;
  /** Nom de pilote retenu à la détection (l'import ne l'a pas encore enregistré). */
  driverName: string;
  /** Écran validé : la visite guidée s'ouvre une fois l'import et la voix prêts. */
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const missingAllanKey = useMissingAllanKey();
  usePrefillFirstName(driverName);

  return (
    <div className="space-y-3">
      {/* Où en est l'import (il continue pendant les réglages). */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
          importing ? "border-primary/30 bg-primary/5" : "border-success/40 bg-success/10",
        )}
        role="status"
      >
        {importing ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        ) : (
          <CheckCircle className="h-3.5 w-3.5 shrink-0 text-success" />
        )}
        <span>
          {importing
            ? t("onboarding.prefsImporting")
            : t("onboarding.prefsImported", { n: sessions ?? 0 })}
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="border-b border-border px-5 py-4 fit:py-3 short:py-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <Volume2 className="h-4 w-4" />
            </div>
            <h2 className={TITLE_SECTION}>{t("onboarding.prefs_voice")}</h2>
          </div>
          <p className="mt-1.5 short:mt-1 text-xs text-muted-foreground">{t("onboarding.prefs_voiceDesc")}</p>
        </div>

        <div className="px-5 py-4 fit:py-3">
          <EngineerSetup driverName={driverName} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3 short:py-2">
          {missingAllanKey && (
            <p id="onboarding-allan-key" role="status" className="text-right text-xs text-muted-foreground">
              {t("onboarding.prefsAllanKeyRequired")}
            </p>
          )}
          <Button
            disabled={missingAllanKey}
            aria-describedby={missingAllanKey ? "onboarding-allan-key" : undefined}
            onClick={onDone}
          >
            {t("onboarding.prefsFinish")}
          </Button>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">{t("onboarding.prefsLater")}</p>
    </div>
  );
}

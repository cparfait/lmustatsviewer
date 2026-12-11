import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { config, isTauri, type GameProfileStatus } from "@/lib/api";
import { useAppStore } from "@/stores/app";

/** Relecture du profil : le pilote peut le corriger dans le jeu pendant que l'app tourne. */
const RECHECK_MS = 60_000;

/**
 * Bannière « profil pilote du jeu vide ou renommé ». Le nom des résultats vient
 * du profil LMU (`Settings.JSON`, « Player Name ») et l'app ne rattache une séance
 * au pilote que si ce nom est identique au sien : un profil vidé (constaté au
 * passage à LMU 1.5) fait disparaître les nouvelles séances sans autre signe.
 * Lecture seule du fichier, aucune requête au jeu.
 */
export function GameProfileBanner() {
  const { t } = useTranslation();
  const lmuPath = useAppStore((s) => s.lmuPath);
  const playerName = useAppStore((s) => s.playerName);
  const [state, setState] = useState<GameProfileStatus | null>(null);

  const check = useCallback(() => {
    if (!isTauri() || !lmuPath) return;
    config
      .gameProfileStatus(lmuPath, playerName)
      .then(setState)
      .catch(() => setState(null));
  }, [lmuPath, playerName]);

  useEffect(() => {
    setState(null);
    check();
    const id = window.setInterval(check, RECHECK_MS);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", check);
    };
  }, [check]);

  if (!state || (state.status !== "empty" && state.status !== "different")) return null;
  const message =
    state.status === "empty"
      ? playerName
        ? t("gameProfile.empty", { name: playerName })
        : t("gameProfile.emptyNoName")
      : t("gameProfile.different", { profile: state.profileName, name: playerName });

  return (
    <div className="border-b border-warning/30 bg-warning/10">
      <div className="mx-auto max-w-[1800px] px-4 py-2 flex items-center gap-3 text-sm">
        <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
        <span className="min-w-0 flex-1">{message}</span>
        <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={check}>
          <RefreshCw className="h-3.5 w-3.5" />
          {t("gameProfile.recheck")}
        </Button>
      </div>
    </div>
  );
}

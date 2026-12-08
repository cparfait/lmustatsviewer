import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { live } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { toastError, toastSuccess } from "@/stores/dialogs";

/**
 * Nom du setup tel que le jeu le charge (« Dossier\Nom ») depuis le chemin du `.svm`
 * (`…/Settings/<dossier>/<nom>.svm`). `null` si le chemin ne s'y prête pas.
 */
export function gameSetupName(svmPath: string): string | null {
  const parts = svmPath.split(/[\\/]/).filter(Boolean);
  if (parts.length < 2) return null;
  const file = parts[parts.length - 1].replace(/\.svm$/i, "");
  const folder = parts[parts.length - 2];
  if (!file || /^settings$/i.test(folder)) return file || null;
  return `${folder}\\${file}`;
}

/** Codes d'erreur du back (`pit_menu:<code>`) → message. */
const ERROR_KEYS: Record<string, string> = {
  no_session: "setupDetail.loadInGameNoSession",
  off_track: "setupDetail.loadInGameOffTrack",
  refused: "setupDetail.loadInGameRefused",
  bad_name: "setupDetail.loadInGameFailed",
  on_track: "setupDetail.loadInGameOnTrack",
};

/**
 * « Charger dans le jeu » : le jeu charge ce setup (API locale, écritures dans le
 * jeu autorisées en Configuration), puis l'appli relit le setup actif.
 */
export function LoadSetupInGameButton({ svmPath }: { svmPath: string }) {
  const { t } = useTranslation();
  const allowed = useAppStore((s) => s.gameWrites);
  const [busy, setBusy] = useState(false);
  const name = gameSetupName(svmPath);
  if (!name) return null;
  const run = async () => {
    setBusy(true);
    try {
      const ok = await live.loadSetupInGame(name);
      if (ok) toastSuccess(t("setupDetail.loadInGameDone"));
      else toastError(t("setupDetail.loadInGameUnconfirmed"));
    } catch (e) {
      const code = /pit_menu:(\w+)/.exec(String(e))?.[1];
      toastError(t(ERROR_KEYS[code ?? ""] ?? "setupDetail.loadInGameFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={!allowed || busy}
      title={allowed ? t("setupDetail.loadInGameHint") : t("setupDetail.loadInGameOff")}
      onClick={() => void run()}
    >
      {t("setupDetail.loadInGame")}
    </Button>
  );
}

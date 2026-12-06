/**
 * Bouton « Lancer LMU » de l'en-tête (petite pastille discrète, texte court) : lance Le Mans Ultimate (par Steam, sinon l'exe du
 * dossier détecté). Pastille verte quand le jeu tourne déjà ; rien à faire alors.
 * Backend : `launch_lmu` / `lmu_is_running` (`src-tauri/src/commands/tools.rs`).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { Loader2, Play } from "lucide-react";
import { isTauri } from "@/lib/api";
import { useAppStore } from "@/stores/app";
import { toast, toastError } from "@/stores/dialogs";
import { cn } from "@/lib/utils";

export function PlayLmuButton() {
  const { t } = useTranslation();
  const lmuPath = useAppStore((s) => s.lmuPath);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);

  // État du jeu, relu toutes les 5 s (instantané des processus, très léger).
  useEffect(() => {
    if (!isTauri()) return;
    const poll = () => void invoke<boolean>("lmu_is_running").then(setRunning).catch(() => {});
    poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  if (!isTauri() || !lmuPath) return null;

  const launch = async () => {
    if (running || busy) return;
    setBusy(true);
    try {
      const how = await invoke<string>("launch_lmu", { lmuPath });
      toast(how === "running" ? t("header.lmuAlreadyRunning") : t("header.lmuLaunching"));
      if (how === "running") setRunning(true);
    } catch (e) {
      toastError(t("header.lmuLaunchError", { error: String(e) }));
    } finally {
      // Steam met quelques secondes à ouvrir le jeu : le bouton reste occupé un instant.
      setTimeout(() => setBusy(false), 8000);
    }
  };

  const label = running ? t("header.lmuRunning") : t("header.playLmu");
  return (
    <button
      type="button"
      onClick={() => void launch()}
      disabled={busy}
      aria-label={label}
      title={label}
      data-tour="play"
      className={cn(
        "mr-1 inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-sm font-medium leading-none transition-colors disabled:opacity-70",
        running
          ? "cursor-default border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 contrast:border-selection-border contrast:bg-transparent contrast:text-accent-foreground contrast:hover:bg-selection",
      )}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : running ? (
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      ) : (
        <Play className="h-3 w-3 fill-current" />
      )}
      {running ? t("header.lmuRunningShort") : t("header.playLmuShort")}
    </button>
  );
}

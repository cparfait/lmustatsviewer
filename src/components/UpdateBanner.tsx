import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import type { Update } from "@tauri-apps/plugin-updater";
import { autoCheckDue, checkForUpdate, downloadUpdate, installAndRelaunch } from "@/lib/updater";
import { isLmuRunning, useLmuRunning } from "@/stores/lmuRunning";
import { useAppStore } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Download, Loader2, CheckCircle2, AlertTriangle, X } from "lucide-react";
import { listenerBag } from "@/lib/listenerBag";

type State =
  | { k: "hidden" }
  | { k: "checking" }
  | { k: "uptodate" }
  | { k: "available"; update: Update; downloaded?: boolean }
  | { k: "downloading"; pct: number }
  | { k: "error" };

/**
 * Bannière de mise à jour — vérifie au démarrage puis toutes les 6 h (si la préférence
 * `auto_update` est active) et sur demande (menu du system tray / page Config,
 * via l'événement `tray-check-update`).
 *
 * Jamais pendant le jeu : la recherche automatique attend sa fermeture, et l'installation,
 * qui ferme l'app (radio et enregistrement compris), est refusée tant qu'il tourne.
 */
export function UpdateBanner() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ k: "hidden" });
  const gameRunning = useLmuRunning();
  /** Dernière recherche, version écartée par la croix, et étape en cours (lus par la minuterie). */
  const lastAt = useRef(0);
  const dismissed = useRef<string | null>(null);
  const step = useRef<State["k"]>("hidden");
  step.current = state.k;

  async function doCheck(manual: boolean) {
    // Une recherche ne remplace pas un téléchargement en cours.
    if (step.current === "downloading") return;
    lastAt.current = Date.now();
    if (manual) setState({ k: "checking" });
    try {
      const upd = await checkForUpdate();
      if (upd && (manual || upd.version !== dismissed.current)) setState({ k: "available", update: upd });
      else setState({ k: manual ? "uptodate" : "hidden" });
    } catch {
      setState({ k: manual ? "error" : "hidden" });
    }
  }

  // Vérification automatique : au démarrage (après le chargement de la config), puis toutes
  // les 6 h. Relue chaque minute : une recherche due pendant le jeu part à sa fermeture.
  useEffect(() => {
    const auto = async () => {
      const due = (gameRunning: boolean) =>
        autoCheckDue({ enabled: useAppStore.getState().autoUpdate, gameRunning, busy: step.current !== "hidden", lastAt: lastAt.current, now: Date.now() });
      if (due(false) && due(await isLmuRunning())) await doCheck(false);
    };
    const first = setTimeout(() => void auto(), 3000);
    const id = setInterval(() => void auto(), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  // Vérification manuelle (tray / Config).
  useEffect(() => {
    const bag = listenerBag();
    listen("tray-check-update", () => doCheck(true)).then(bag.add);
    return () => {
      bag.dispose();
    };
  }, []);

  // Disparition auto des messages transitoires.
  useEffect(() => {
    if (state.k === "uptodate" || state.k === "error") {
      const id = setTimeout(() => setState({ k: "hidden" }), 6000);
      return () => clearTimeout(id);
    }
  }, [state.k]);

  if (state.k === "hidden") return null;

  async function install(update: Update, downloaded: boolean) {
    if (await isLmuRunning()) return; // le bandeau dit déjà pourquoi
    setState({ k: "downloading", pct: downloaded ? 1 : 0 });
    try {
      if (!downloaded) await downloadUpdate(update, (pct) => setState({ k: "downloading", pct }));
      // Jeu lancé pendant le téléchargement : on garde le fichier, l'installation attendra.
      if (await isLmuRunning()) return setState({ k: "available", update, downloaded: true });
      await installAndRelaunch(update);
    } catch {
      setState({ k: "error" });
    }
  }

  return (
    <div className="border-b border-primary/30 bg-primary/10">
      <div className="mx-auto max-w-[1800px] px-4 py-2 flex items-center gap-3 text-sm">
        {state.k === "checking" && (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>{t("updater.checking")}</span>
          </>
        )}

        {state.k === "uptodate" && (
          <>
            <CheckCircle2 className="h-4 w-4 text-success" />
            <span>{t("updater.upToDate")}</span>
          </>
        )}

        {state.k === "error" && (
          <>
            <AlertTriangle className="h-4 w-4 text-destructive" />
            <span>{t("updater.error")}</span>
          </>
        )}

        {state.k === "available" && (
          <>
            <Download className="h-4 w-4 text-primary" />
            <span className="font-medium">
              {t("updater.available", { version: state.update.version })}
            </span>
            {gameRunning && <span className="text-muted-foreground">{t("updater.gameRunning")}</span>}
            <div className="ml-auto flex items-center gap-2">
              <Button
                size="sm"
                disabled={gameRunning}
                onClick={() => void install(state.update, !!state.downloaded)}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                {t("updater.install")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title={t("updater.later")}
                aria-label={t("updater.later")}
                onClick={() => {
                  dismissed.current = state.update.version;
                  setState({ k: "hidden" });
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}

        {state.k === "downloading" && (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>
              {t("updater.downloading", {
                pct: Math.round(state.pct * 100),
              })}
            </span>
            <div className="ml-auto h-1.5 w-48 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${state.pct * 100}%` }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

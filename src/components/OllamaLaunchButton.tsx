/** Bouton « Lancer Ollama », à afficher quand il ne répond pas. Rien s'il n'est pas installé. */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTauri } from "@/lib/api";
import { findOllama, launchOllama } from "@/lib/ai/ollamaLaunch";
import { toastError } from "@/stores/dialogs";

export function OllamaLaunchButton() {
  const { t } = useTranslation();
  const [path, setPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    if (isTauri()) {
      findOllama()
        .then((p) => !gone.current && setPath(p))
        .catch(() => {});
    }
    return () => {
      gone.current = true;
    };
  }, []);

  if (!path) return null;
  const launch = async () => {
    setBusy(true);
    try {
      const ready = await launchOllama(path, () => gone.current);
      if (!ready && !gone.current) toastError(t("config.homeAiState_offline"));
    } catch (e) {
      toastError(`${t("tools.launchFailed", { name: "Ollama" })} ${String(e)}`);
    } finally {
      if (!gone.current) setBusy(false);
    }
  };
  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={() => void launch()} className="relative z-10 h-7 shrink-0 gap-1.5 px-2 text-xs">
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
      {busy ? t("tools.testing") : t("tools.launchTool", { name: "Ollama" })}
    </Button>
  );
}

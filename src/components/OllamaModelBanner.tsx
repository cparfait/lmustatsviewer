/**
 * Bandeau « modèle Ollama pas encore en mémoire », comme sur la page Coach, pour
 * les analyses IA hors du panneau Coach (audit et comparaison de setups). Rien si
 * le fournisseur n'est pas Ollama, si Ollama ne répond pas, ou si le modèle est chargé.
 * Les appels IA chargent de toute façon le modèle avant de partir (`ensureOllamaModel`) :
 * le bandeau permet de le faire à l'avance et explique l'attente.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ai, isTauri } from "@/lib/api";
import { ollamaIsLoaded, ollamaLoadBody, ollamaLoadUrl, ollamaLoadedUrl } from "@/lib/ai/providers/ollama";
import { useAppStore } from "@/stores/app";

export function OllamaModelBanner({ busy = false }: { busy?: boolean }) {
  const { t } = useTranslation();
  const enabled = useAppStore((s) => s.aiCoachEnabled);
  const provider = useAppStore((s) => s.aiProvider);
  const model = useAppStore((s) => s.aiModel);
  const active = isTauri() && enabled && provider === "ollama" && !!model;
  const [loaded, setLoaded] = useState<"yes" | "no" | "loading" | null>(null);

  const check = useCallback(() => {
    if (!active) return;
    ai.listModels(ollamaLoadedUrl(), [])
      .then((raw) => setLoaded((s) => (s === "loading" && !ollamaIsLoaded(raw, model) ? s : ollamaIsLoaded(raw, model) ? "yes" : "no")))
      .catch(() => setLoaded(null));
  }, [active, model]);

  useEffect(() => {
    setLoaded(null);
    if (!active) return;
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [active, check]);

  // Analyse terminée : le modèle vient d'être chargé.
  useEffect(() => {
    if (!busy) check();
  }, [busy, check]);

  if (!active || (loaded !== "no" && loaded !== "loading")) return null;
  const load = () => {
    setLoaded("loading");
    ai.chat(ollamaLoadUrl(), [["Content-Type", "application/json"]], ollamaLoadBody(model))
      .then(() => setLoaded("yes"))
      .catch(() => setLoaded("no"));
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/5 p-3 text-sm text-sky-800 dark:text-sky-300">
      <span className="min-w-0 flex-1 basis-60">
        {loaded === "loading" ? t("coach.modelLoading", { model }) : t("coach.modelCold", { model })}
      </span>
      <Button size="sm" variant="outline" disabled={loaded === "loading"} onClick={load} className="gap-1.5">
        {loaded === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {t("coach.loadModel")}
      </Button>
    </div>
  );
}

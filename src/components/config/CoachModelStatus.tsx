/**
 * Config › Vue d'ensemble, carte Coach IA allumée : le modèle utilisé et s'il peut
 * répondre. Pour Ollama : serveur joignable, modèle téléchargé, puis en mémoire
 * (`/api/ps`) — un modèle absent ou un Ollama arrêté et le coach ne répond pas ;
 * pas en mémoire, la première réponse attend son chargement (bouton « Charger »).
 * Ailleurs : un modèle choisi et, si le fournisseur l'exige, une clé.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { ai, isTauri } from "@/lib/api";
import { getProvider } from "@/lib/ai/providers";
import { findOllamaModel, ollamaIsLoaded, ollamaLoadBody, ollamaLoadUrl, ollamaLoadedUrl } from "@/lib/ai/providers/ollama";
import { useModelList } from "@/lib/ai/useModelList";
import { AiModelPicker } from "@/components/AiModelPicker";
import { OllamaLaunchButton } from "@/components/OllamaLaunchButton";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app";

type State = "checking" | "loaded" | "cold" | "loading" | "missing" | "offline" | "noModel" | "noKey" | "ready";

/** Vert : le coach répond ; ambre : il ne répondra pas ; gris : à vérifier / premier appel lent. */
const TONE: Record<State, "ok" | "warn" | "idle"> = {
  loaded: "ok",
  ready: "ok",
  // Pas encore en mémoire : orange (rien n'est lancé tout seul, « Charger » le fait).
  cold: "warn",
  loading: "warn",
  checking: "idle",
  missing: "warn",
  offline: "warn",
  noModel: "warn",
  noKey: "warn",
};

export function CoachModelStatus({ onOpenConfig }: { onOpenConfig?: () => void } = {}) {
  const { t } = useTranslation();
  const providerId = useAppStore((s) => s.aiProvider);
  const model = useAppStore((s) => s.aiModel);
  const apiKey = useAppStore((s) => s.aiProviderKeys[s.aiProvider] ?? "");
  const provider = getProvider(providerId);
  const isOllama = providerId === "ollama";
  // Liste des modèles : sert au choix sur la carte et, pour Ollama, à savoir s'il est téléchargé.
  const { models, refresh } = useModelList(providerId, apiKey, isTauri());
  const [inMemory, setInMemory] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  // Modèle en mémoire : relu toutes les 30 s (Ollama le décharge après quelques minutes).
  const check = useCallback(() => {
    if (!isOllama || !model || !isTauri()) return;
    ai.listModels(ollamaLoadedUrl(), [])
      .then((raw) => setInMemory(ollamaIsLoaded(raw, model)))
      .catch(() => setInMemory(null));
  }, [isOllama, model]);
  useEffect(() => {
    setInMemory(null);
    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [check]);

  const load = () => {
    setLoading(true);
    ai.chat(ollamaLoadUrl(), [["Content-Type", "application/json"]], ollamaLoadBody(model))
      .then(() => setInMemory(true))
      .catch(() => setInMemory(false))
      .finally(() => setLoading(false));
  };

  const state: State = !model
    ? "noModel"
    : !isOllama
      ? provider?.needsKey && !apiKey
        ? "noKey"
        : "ready"
      : loading
        ? "loading"
        : models === undefined
          ? "checking"
          : models === null
            ? "offline"
            : !findOllamaModel(models, model)
              ? "missing"
              : inMemory
                ? "loaded"
                : "cold";
  const tone = TONE[state];


  return (
    <div className="space-y-1.5 py-0.5 text-sm">
      {/* Choix du modèle sur la carte (même liste que Config › Coach IA). */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground">{t("config.aiModel")}</span>
        <AiModelPicker
          provider={provider}
          models={models}
          value={model}
          onChange={(v) => void useAppStore.getState().setAIModel(v)}
          onRefresh={() => void refresh()}
          tone={tone === "ok" ? "ok" : "warn"}
          onOpenConfig={onOpenConfig}
        />
      </div>
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 flex-1 leading-snug">
        <span
          className={cn(
            "flex items-center gap-1.5 text-xs",
            tone === "ok" ? "text-success" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          {state === "loading" || state === "checking" ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <span
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                tone === "ok" ? "bg-success" : tone === "warn" ? "bg-amber-500" : "bg-muted-foreground/50",
              )}
            />
          )}
          {t(`config.homeAiState_${state}`)}
        </span>
      </span>
      {state === "offline" && <OllamaLaunchButton />}
      {state === "cold" && (
        <button
          type="button"
          onClick={load}
          className="relative z-10 shrink-0 rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
        >
          {t("config.homeAiLoad")}
        </button>
      )}
    </div>
    </div>
  );
}

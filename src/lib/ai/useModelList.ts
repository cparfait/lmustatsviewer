import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/stores/app";
import { fetchModels } from "./models";
import { getProvider } from "./providers";
import type { ModelInfo } from "./types";

/** Une liste indéfinie est en cours de chargement, `null` indique un Ollama non vérifié. */
export function useModelList(providerId: string, apiKey: string, enabled = true) {
  const port = useAppStore((s) => providerId === "ollama" ? s.aiOllamaPort : undefined);
  const source = useMemo(() => ({ providerId, apiKey, port }), [providerId, apiKey, port]);
  const [result, setResult] = useState<{ source: typeof source; models: ModelInfo[] | null }>();
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequest = ++request.current;
    setResult(undefined);
    const provider = getProvider(source.providerId);
    const models = provider ? await fetchModels(provider, source.apiKey) : [];
    // Un ancien serveur, une ancienne clé ou un ancien fournisseur peut répondre en retard.
    if (request.current === currentRequest) setResult({ source, models });
  }, [source]);

  useEffect(() => {
    if (enabled) void refresh();
    return () => { request.current += 1; };
  }, [enabled, refresh]);

  return { models: enabled && result?.source === source ? result.models : undefined, refresh };
}

/**
 * Coach IA sur Ollama : met le modèle en mémoire dès le lancement de l'app, en
 * tâche de fond, pour que la première question ne parte pas à froid (retour
 * joueur, 2026-12-25 : « pourquoi faut-il toujours charger le modèle ? »).
 *
 * Rien si le Coach IA est coupé, si le fournisseur n'est pas Ollama ou si aucun
 * modèle n'est choisi. Ollama arrêté : l'échec est ignoré, la page Coach le dit.
 * Le module du coach est chargé à la demande, pour ne pas alourdir le démarrage.
 */
import { useEffect } from "react";
import { isTauri } from "@/lib/api";
import { useAppStore } from "@/stores/app";

/** Attente après le lancement : laisse l'app et le jeu démarrer avant de charger le modèle. */
const PRELOAD_DELAY_MS = 5000;

export function useOllamaPreload(): void {
  const configLoaded = useAppStore((s) => s.configLoaded);
  const enabled = useAppStore((s) => s.aiCoachEnabled);
  const provider = useAppStore((s) => s.aiProvider);
  const model = useAppStore((s) => s.aiModel);
  const active = isTauri() && configLoaded && enabled && provider === "ollama" && !!model;

  useEffect(() => {
    if (!active) return;
    const id = window.setTimeout(() => {
      void (async () => {
        const [{ ensureOllamaModel }, { getProvider }] = await Promise.all([
          import("./coach"),
          import("./providers"),
        ]);
        const p = getProvider("ollama");
        if (p) await ensureOllamaModel(p, model);
      })().catch(() => {});
    }, PRELOAD_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [active, model]);
}

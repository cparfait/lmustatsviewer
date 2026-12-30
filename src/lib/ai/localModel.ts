/**
 * Modèle local conseillé selon la carte graphique du pilote (guide du Coach IA).
 * Seuils de l'étude `docs/analyses/ETUDE-MODELES-COACH-2026-12-30.md` : le jeu et le
 * modèle partagent la même mémoire vidéo. Rien n'est conseillé pour une carte qu'on
 * n'a pas vérifiée.
 */

/** Modèle conseillé par défaut (carte de 16 Go, ou carte inconnue). */
export const DEFAULT_LOCAL_MODEL = "gemma4:e4b";
/** Modèle conseillé à partir de 24 Go. */
export const LARGE_LOCAL_MODEL = "gemma4:12b";

export interface LocalModelAdvice {
  /** `fits` : conseillé · `untested` : tient peut-être, pas vérifié · `online` : trop juste, IA en ligne. */
  kind: "fits" | "untested" | "online";
  /** Mémoire vidéo arrondie, telle qu'écrite sur la boîte (Go). */
  gb: number;
  model: string;
}

/** Conseil pour une carte de `bytes` octets de mémoire vidéo dédiée. */
export function localModelAdvice(bytes: number): LocalModelAdvice {
  // Windows annonce un peu moins que la taille vendue (15,7 pour 16 Go).
  const gb = Math.round(bytes / 1024 ** 3);
  if (gb >= 23) return { kind: "fits", gb, model: LARGE_LOCAL_MODEL };
  if (gb >= 15) return { kind: "fits", gb, model: DEFAULT_LOCAL_MODEL };
  // 12 Go : le modèle et le jeu tiennent de justesse, jamais mesuré ensemble.
  if (gb >= 11) return { kind: "untested", gb, model: DEFAULT_LOCAL_MODEL };
  return { kind: "online", gb, model: DEFAULT_LOCAL_MODEL };
}

/** Installe Ollama par le gestionnaire de paquets de Windows (vérifié le 2026-12-30). */
export const OLLAMA_INSTALL_COMMAND = "winget install -e --id Ollama.Ollama";

/** Commande qui télécharge le modèle, à coller dans PowerShell une fois Ollama installé. */
export const ollamaPullCommand = (model: string) => `ollama pull ${model}`;

/** Page du modèle sur le site d'Ollama. */
export const ollamaModelUrl = (model: string) => `https://ollama.com/library/${model}`;

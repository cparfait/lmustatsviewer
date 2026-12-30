/**
 * Lancer Ollama depuis l'app quand il ne répond pas : on ouvre le programme trouvé
 * sur le poste, puis on attend que son serveur réponde (plus d'une minute parfois,
 * juste après le démarrage du PC). Les écrans qui affichent son état écoutent
 * `OLLAMA_READY_EVENT` pour se remettre à jour.
 */
import { ai } from "@/lib/api";
import { tools } from "@/lib/toolLauncher";
import { ollamaProvider } from "./providers/ollama";

export const OLLAMA_READY_EVENT = "ollama-ready";
const READY_TIMEOUT_MS = 120_000;
const RETRY_MS = 1_500;

/** Chemin d'Ollama sur ce poste, `null` s'il n'est pas installé. */
export async function findOllama(): Promise<string | null> {
  return (await tools.detectKnown()).find((k) => k.id === "ollama")?.path ?? null;
}

/** Répète `probe` jusqu'à une réponse ; `false` si le délai passe ou si `stop()` devient vrai. */
export async function waitForAnswer(
  probe: () => Promise<unknown>,
  stop: () => boolean,
  timeoutMs = READY_TIMEOUT_MS,
  retryMs = RETRY_MS,
): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (!stop()) {
    try {
      await probe();
      return true;
    } catch {
      if (Date.now() + retryMs > end) return false;
      await new Promise((r) => setTimeout(r, retryMs));
    }
  }
  return false;
}

/** Ouvre Ollama (rien si déjà ouvert) et attend sa réponse. */
export async function launchOllama(path: string, stop: () => boolean): Promise<boolean> {
  await tools.launchNow(path);
  const ready = await waitForAnswer(() => ai.listModels(ollamaProvider.modelsUrl(""), ollamaProvider.buildHeaders("")), stop);
  if (ready) window.dispatchEvent(new Event(OLLAMA_READY_EVENT));
  return ready;
}

/**
 * Mises à jour à proposer après une mise à jour de l'app.
 *
 * Une version de l'app peut publier des téléchargements plus récents que ceux
 * déjà installés (aujourd'hui : les paquets de voix de l'ingénieur). Chaque
 * source déclare ses tâches en attente ; la fenêtre « Mise à jour installée »
 * les liste au-dessus des nouveautés et les lance en un clic.
 *
 * Ajouter une source : une fonction `() => Promise<UpdateTask[]>` dans
 * `SOURCES`, avec ses textes `postUpdate.task_<kind>` / `task_<kind>Desc`.
 * Une tâche n'est jamais lancée d'office : le joueur clique.
 */

import { assets, isTauri, type AssetInfo } from "@/lib/api";
import { loadVoicePacks } from "@/lib/voicePack";

export interface UpdateTask {
  /** Identifiant stable (`voicepack:fr`). */
  id: string;
  /** Famille : choisit les textes `postUpdate.task_<kind>`. */
  kind: "voicepack";
  /** Langue concernée (code à 2 lettres), ou vide. */
  lang: string;
  sizeMb: number;
  /** Lance la mise à jour ; `onProgress` reçoit un pourcentage 0–100. */
  run: (onProgress: (pct: number) => void) => Promise<void>;
}

/** Paquets de voix installés dans une version plus ancienne que la publiée (pur). */
export function outdatedVoicePacks(catalog: AssetInfo[]): AssetInfo[] {
  return catalog.filter((a) => a.kind === "voicepack" && a.installed && (a.update_to ?? 0) > 0);
}

/** Télécharge la version publiée d'un paquet de voix et recharge les manifestes. */
export async function updateVoicePack(id: string, onProgress: (pct: number) => void): Promise<void> {
  const unlisten = await assets.onProgress((p) => {
    if (p.kind === "voicepack" && p.id === id && p.total > 0) {
      onProgress(Math.min(100, Math.round((p.downloaded / p.total) * 100)));
    }
  });
  try {
    await assets.download("voicepack", id);
    await loadVoicePacks();
  } finally {
    unlisten();
  }
}

async function voicePackTasks(): Promise<UpdateTask[]> {
  return outdatedVoicePacks(await assets.catalog()).map((a) => ({
    id: `voicepack:${a.id}`,
    kind: "voicepack" as const,
    lang: a.lang,
    sizeMb: a.size_mb,
    run: (onProgress) => updateVoicePack(a.id, onProgress),
  }));
}

const SOURCES: (() => Promise<UpdateTask[]>)[] = [voicePackTasks];

/** Toutes les mises à jour en attente ; une source en erreur est ignorée. */
export async function pendingUpdateTasks(): Promise<UpdateTask[]> {
  if (!isTauri()) return [];
  const lists = await Promise.all(SOURCES.map((s) => s().catch(() => [] as UpdateTask[])));
  return lists.flat();
}

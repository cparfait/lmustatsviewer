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
 * Les tâches se lancent toutes seules au démarrage (`autoRunUpdateTasks`, une à
 * une, en arrière-plan) : sans ça, le joueur qui ne clique pas n'a jamais les
 * nouveautés. L'ancien téléchargement reste utilisable jusqu'au remplacement.
 */

import { create } from "zustand";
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

/** Avancement d'une tâche lancée (par le démarrage ou par un clic). */
export interface TaskRun {
  pct: number;
  done: boolean;
  failed?: boolean;
}

/** Avancement des tâches en cours ou finies pendant ce lancement, par `UpdateTask.id`. */
export const usePostUpdateRuns = create<{ runs: Record<string, TaskRun> }>(() => ({ runs: {} }));

function setRun(id: string, run: TaskRun) {
  usePostUpdateRuns.setState((s) => ({ runs: { ...s.runs, [id]: run } }));
}

const inflight = new Map<string, Promise<void>>();

/** Lance une tâche ; déjà en cours : rend la même promesse (jamais deux téléchargements du même paquet). */
export function runUpdateTask(task: UpdateTask): Promise<void> {
  const current = inflight.get(task.id);
  if (current) return current;
  setRun(task.id, { pct: 0, done: false });
  const p = task
    .run((pct) => setRun(task.id, { pct, done: false }))
    .then(() => setRun(task.id, { pct: 100, done: true }))
    .catch((e: unknown) => {
      setRun(task.id, { pct: 0, done: false, failed: true });
      throw e;
    })
    .finally(() => inflight.delete(task.id));
  inflight.set(task.id, p);
  return p;
}

let autoStarted = false;

/**
 * Au démarrage : met à jour en arrière-plan, une à une, les tâches en attente.
 * Une seule fois par lancement (un échec est retenté au lancement suivant).
 */
export async function autoRunUpdateTasks(): Promise<{ ok: UpdateTask[]; failed: { task: UpdateTask; error: unknown }[] }> {
  const ok: UpdateTask[] = [];
  const failed: { task: UpdateTask; error: unknown }[] = [];
  if (autoStarted) return { ok, failed };
  autoStarted = true;
  for (const task of await pendingUpdateTasks()) {
    try {
      await runUpdateTask(task);
      ok.push(task);
    } catch (error) {
      failed.push({ task, error });
    }
  }
  return { ok, failed };
}

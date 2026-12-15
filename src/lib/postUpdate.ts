/**
 * Mises à jour à proposer après une mise à jour de l'app.
 *
 * Une version de l'app peut publier des téléchargements plus récents que ceux
 * déjà installés (aujourd'hui : la voix de l'ingénieur choisie et ses phrases, D-58, D-60). Chaque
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
import { VOICE_NAMES } from "@/lib/voiceNames";
import { ninaVoiceFor, voicePersona, type VoicePersona } from "@/lib/voicePersona";

export interface UpdateTask {
  /** Identifiant stable (`piperpack:fr_FR-derek`). */
  id: string;
  /** Famille : choisit les textes `postUpdate.task_<kind>`. */
  kind: "tts" | "piperpack";
  /** Langue concernée (code à 2 lettres), ou vide. */
  lang: string;
  /** Prénom de la voix (Derek, Nina). */
  name: string;
  sizeMb: number;
  /** Lance la mise à jour ; `onProgress` reçoit un pourcentage 0–100. */
  run: (onProgress: (pct: number) => void) => Promise<void>;
}

const isNina = (voiceId: string) => voiceId.endsWith("-nina");

/** Prénom affiché d'une voix du catalogue. */
export function voiceDisplayName(voiceId: string): string {
  return isNina(voiceId) ? VOICE_NAMES.nina : VOICE_NAMES.pc;
}

/**
 * Voix et phrases installées dans une version plus ancienne que la publiée, pour la voix
 * choisie seulement (Derek ou Nina, D-60) : l'autre reste telle quelle jusqu'à ce qu'on la
 * reprenne. Une voix mise à jour ramène ses phrases (`updateDownload`) : ses phrases n'ont
 * leur propre ligne que si la voix, elle, n'a pas changé (pur). Ingénieur vocal éteint : rien
 * (D-81, les joueurs qui ne s'en servent pas ne téléchargent rien ; l'activation s'en charge).
 */
export function outdatedDownloads(catalog: AssetInfo[], persona: VoicePersona = "derek", engineerOn = true): AssetInfo[] {
  if (!engineerOn) return [];
  const used = (a: AssetInfo) =>
    persona === "nina" && ninaVoiceFor(a.lang) ? isNina(a.id) : !isNina(a.id);
  const old = (kind: string) =>
    catalog.filter((a) => a.kind === kind && a.installed && (a.update_to ?? 0) > 0 && used(a));
  const voices = old("tts");
  return [...voices, ...old("piperpack").filter((p) => !voices.some((v) => v.id === p.id))];
}

/** Télécharge la version publiée d'une voix ou de ses phrases préparées. */
export async function updateDownload(kind: "tts" | "piperpack", id: string, onProgress: (pct: number) => void): Promise<void> {
  const unlisten = await assets.onProgress((p) => {
    if (p.kind === kind && p.id === id && p.total > 0) {
      onProgress(Math.min(100, Math.round((p.downloaded / p.total) * 100)));
    }
  });
  try {
    await assets.download(kind, id);
    // Nouvelle voix : ses phrases préparées (effacées avec l'ancienne) reviennent aussitôt.
    if (kind === "tts") await assets.download("piperpack", id).catch(() => {});
  } finally {
    unlisten();
  }
}

async function voiceTasks(): Promise<UpdateTask[]> {
  const { useAppStore } = await import("@/stores/app");
  const engineerOn = useAppStore.getState().voiceAnnouncements;
  return outdatedDownloads(await assets.catalog(), voicePersona(), engineerOn).map((a) => {
    const kind = a.kind as "tts" | "piperpack";
    return {
      id: `${kind}:${a.id}`,
      kind,
      lang: a.lang,
      name: voiceDisplayName(a.id),
      sizeMb: a.size_mb,
      run: (onProgress) => updateDownload(kind, a.id, onProgress),
    };
  });
}

const SOURCES: (() => Promise<UpdateTask[]>)[] = [voiceTasks];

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

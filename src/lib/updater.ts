/**
 * Mises à jour automatiques — bridge vers le plugin Tauri `updater`.
 *
 * L'updater interroge les Releases GitHub (`latest.json`). Une nouvelle
 * version n'atteint l'utilisateur que lorsqu'une Release signée est publiée
 * (jamais sur un simple commit).
 */

import { check, type Update } from "@tauri-apps/plugin-updater";
import { exit } from "@tauri-apps/plugin-process";
import { invoke } from "@tauri-apps/api/core";

/** Vérifie la disponibilité d'une mise à jour. `null` si à jour. */
export async function checkForUpdate(): Promise<Update | null> {
  return await check();
}

/** Délai entre deux recherches automatiques. */
export const AUTO_CHECK_MS = 6 * 3600_000;

/**
 * Recherche automatique à faire maintenant ? Jamais pendant le jeu : elle attend sa fermeture.
 * `lastAt` : dernière recherche de ce lancement (0 = aucune).
 */
export function autoCheckDue(i: { enabled: boolean; gameRunning: boolean; busy: boolean; lastAt: number; now: number }): boolean {
  return i.enabled && !i.gameRunning && !i.busy && (i.lastAt === 0 || i.now - i.lastAt >= AUTO_CHECK_MS);
}

/** Télécharge la mise à jour sans l'installer. `onProgress` reçoit l'avancement (0 → 1). */
export async function downloadUpdate(update: Update, onProgress: (pct: number) => void): Promise<void> {
  let total = 0;
  let downloaded = 0;
  await update.download((event) => {
    if (event.event === "Started") {
      total = event.data.contentLength ?? 0;
    } else if (event.event === "Progress") {
      downloaded += event.data.chunkLength;
      if (total > 0) onProgress(Math.min(1, downloaded / total));
    } else if (event.event === "Finished") {
      onProgress(1);
    }
  });
}

/** Installe la mise à jour déjà téléchargée : l'application se ferme. */
export async function installAndRelaunch(update: Update): Promise<void> {
  // L'installeur arrête l'app sans fermeture normale : taille et place de la fenêtre d'abord.
  await invoke("save_main_window").catch(() => {});
  await update.install();
  // NSIS gere lui-meme le redemarrage de l'app apres installation.
  // On ferme le processus courant pour liberer les fichiers avant que
  // l'installeur les remplace (relaunch() relancerait l'ancien exe).
  await exit(0);
}

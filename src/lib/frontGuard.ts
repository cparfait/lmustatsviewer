/**
 * Filets de fiabilité du front, installés au démarrage de chaque fenêtre Tauri
 * (`main.tsx`) :
 * - erreurs JS globales (`error`, `unhandledrejection`) vers le journal
 *   `app.log`, bornées par `errorThrottle.ts` — seul `ErrorBoundary` les
 *   journalisait, et seulement pour les erreurs de rendu React ;
 * - battement de la page principale vers Rust (`watchdog.rs`), qui recharge la
 *   page si elle se tait alors que la fenêtre est visible.
 */

import { invoke } from "@tauri-apps/api/core";
import { appLog } from "@/lib/api";
import { createErrorThrottle } from "@/lib/errorThrottle";

/** Période du battement (Rust juge la page figée après 10 s de silence). */
const HEARTBEAT_MS = 2500;

/** Période du nettoyage des mesures de React (version de dev). */
const MEASURE_CLEANUP_MS = 2000;

let installed = false;

function describe(reason: unknown): { message: string; stack?: string } {
  if (reason instanceof Error) return { message: `${reason.name}: ${reason.message}`, stack: reason.stack };
  if (typeof reason === "string") return { message: reason };
  try {
    return { message: JSON.stringify(reason) ?? String(reason) };
  } catch {
    return { message: String(reason) };
  }
}

/** Journalise les erreurs JS non capturées de cette fenêtre. `source` = étiquette. */
export function installGlobalErrorLogging(source: string): void {
  if (installed) return;
  installed = true;
  const throttle = createErrorThrottle();
  // Écriture qui ne lève jamais (et ne relance pas `unhandledrejection` si l'IPC échoue).
  const write = (line: string | null) => {
    if (line === null) return;
    try {
      void appLog.write("error", source, line).catch(() => {});
    } catch {
      /* IPC indisponible : rien à faire */
    }
  };

  window.addEventListener("error", (ev: ErrorEvent) => {
    // Erreur de chargement d'une ressource (image, script) : pas d'ErrorEvent utile.
    if (!(ev instanceof ErrorEvent)) return;
    const { message, stack } = describe(ev.error ?? ev.message);
    const where = ev.filename ? ` (${ev.filename.replace(/^.*\//, "")}:${ev.lineno}:${ev.colno})` : "";
    write(throttle.take(`erreur non capturée : ${message}${stack ? "" : where}`, stack));
  });
  window.addEventListener("unhandledrejection", (ev: PromiseRejectionEvent) => {
    const { message, stack } = describe(ev.reason);
    write(throttle.take(`promesse rejetée non gérée : ${message}`, stack));
  });
}

/**
 * Version de dev seulement : React y écrit une mesure (`performance.measure`) par
 * composant rendu, propriétés comprises, et ne les efface jamais. Avec les overlays
 * à 20 trames/s, la page prenait près de 200 Mo par minute, jusqu'à saturer le PC.
 * Les outils de développement reçoivent les mesures à leur création : rien n'y manque.
 */
export function startMeasureCleanup(): void {
  window.setInterval(() => performance.clearMeasures(), MEASURE_CLEANUP_MS);
}

/** Battement de la page principale (à appeler dans la fenêtre `main` seulement). */
export function startHeartbeat(): void {
  const beat = () => {
    void invoke("front_heartbeat", { visible: document.visibilityState === "visible" }).catch(() => {});
  };
  beat();
  window.setInterval(beat, HEARTBEAT_MS);
  // Retour au premier plan : signe de vie immédiat (les minuteries d'une page
  // masquée sont ralenties par WebView2).
  document.addEventListener("visibilitychange", beat);
}

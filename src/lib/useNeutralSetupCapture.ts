/**
 * Base neutre des setups : quand le jeu dit qu'un setup « Balanced » intégré
 * est chargé (sans réglage non enregistré), l'app garde une copie du setup
 * complet que le jeu vient d'écrire (`TempModFile.svm`, `setup_bases.rs`).
 * C'est la base du setup complet que prépare le Coach IA. Monté une fois
 * (App.tsx) ; ne travaille que si le jeu tourne et que le setup chargé est lu.
 */

import { useEffect } from "react";
import { isTauri, live, neutralSetups, type LiveData } from "@/lib/api";
import { isGameNeutralName } from "@/lib/ai/coachSetup";

/** Une tentative par (setup, circuit, voiture) toutes les 10 minutes au plus. */
const RETRY_MS = 10 * 60_000;

export function useNeutralSetupCapture(): void {
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let off: (() => void) | null = null;
    const tried = new Map<string, number>();
    void (async () => {
      off = await live.onData((d: LiveData) => {
        const f = d.rest?.setup;
        if (disposed || f?.state !== "fresh" || !f.data) return;
        const s = f.data;
        // Préréglage du jeu tel quel (aucune modification non enregistrée) : intégré (pas de
        // dossier) ou sauvegardé sous son nom d'origine dans le dossier de ce circuit.
        const savedHere = !!s.folder && s.folder.toLowerCase() === (s.track_folder ?? "").toLowerCase();
        if ((s.folder && !savedHere) || s.unsaved !== false || !s.track_folder || !isGameNeutralName(s.file)) return;
        const key = `${s.file}|${s.track_folder}|${s.car ?? ""}`;
        const now = Date.now();
        if (now - (tried.get(key) ?? 0) < RETRY_MS) return;
        tried.set(key, now);
        void neutralSetups.capture(s.file, s.track_folder, s.car).catch(() => {});
      });
    })();
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
}

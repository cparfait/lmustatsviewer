/** Apprentissage des libellés de crans en séance (voir `stepLabels.ts`) : relit la
 *  dernière lecture du garage déjà faite par l'app (`question = false` : jamais de
 *  requête au jeu) et la range dans `config` quand elle apporte du neuf. */

import { useEffect, useRef, useState } from "react";
import { config, isTauri, live, type LiveData } from "@/lib/api";
import { fresh } from "@/lib/lmuRest";
import {
  STEP_LABELS_CONFIG_KEY,
  cachedStepLabels,
  learnStepLabels,
  parseStepLabels,
  setCachedStepLabels,
  type StepLabelTable,
} from "@/lib/stepLabels";

const EVERY_MS = 10_000;

/** Voiture du joueur selon le jeu (modèle), sinon le nom de sa voiture au classement. */
export function stepLabelCar(d: LiveData | null | undefined): string {
  return d?.extended?.vehicle_model || d?.standings.find((s) => s.is_player)?.vehicle_name || "";
}

/** Charge la table une fois (pour le contexte IA synchrone). */
export async function loadStepLabels(): Promise<void> {
  if (cachedStepLabels() || !isTauri()) return;
  const raw = await config.get(STEP_LABELS_CONFIG_KEY).catch(() => null);
  if (!cachedStepLabels()) setCachedStepLabels(parseStepLabels(raw));
}

/**
 * Table à jour pour une fenêtre d'overlay : relue toutes les 10 s, complétée par la dernière
 * lecture du garage (unité de charge changée dans LMU). Ne l'enregistre pas : c'est la page Live.
 */
export function useStepLabels(data: LiveData | null | undefined): StepLabelTable | null {
  const [table, setTable] = useState<StepLabelTable | null>(null);
  const latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    if (!isTauri()) return;
    let stop = false;
    const tick = async () => {
      const [raw, bounds] = await Promise.all([
        config.get(STEP_LABELS_CONFIG_KEY).catch(() => null),
        live.garageBounds(false).then(fresh).catch(() => null),
      ]);
      if (stop) return;
      // Sans le cran mémoire : il a pu bouger au volant depuis le garage, le décalage serait faux.
      setTable(learnStepLabels(parseStepLabels(raw), stepLabelCar(latest.current), null, bounds));
    };
    void tick();
    const id = window.setInterval(() => void tick(), EVERY_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);
  return table;
}

export function useStepLabelLearning(data: LiveData | null): void {
  const latest = useRef<LiveData | null>(null);
  latest.current = data;
  const on = !!data?.session && !!data.extended;

  useEffect(() => {
    if (!on || !isTauri()) return;
    let stop = false;
    const tick = async () => {
      await loadStepLabels();
      const d = latest.current;
      const car = stepLabelCar(d);
      if (stop || !d?.extended || !car) return;
      const bounds = await live.garageBounds(false).then(fresh).catch(() => null);
      const table = cachedStepLabels();
      if (stop || !bounds || !table) return;
      const next = learnStepLabels(table, car, d.extended, bounds);
      if (next === table) return;
      setCachedStepLabels(next);
      await config.set(STEP_LABELS_CONFIG_KEY, JSON.stringify(next)).catch(() => {});
    };
    void tick();
    const id = window.setInterval(() => void tick(), EVERY_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [on]);
}

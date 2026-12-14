/** Découpage des virages figé d'un circuit : lecture, enregistrement et effacement dans
 *  la table `config` de l'app (voir `cornerReference.ts`). */

import { useCallback, useEffect, useState } from "react";
import { config, isTauri } from "@/lib/api";
import { cornerRefKey, parseCornerReference, type CornerReference } from "./cornerReference";

export function useCornerReference(track: string | null | undefined, layout?: string | null) {
  const key = track ? cornerRefKey(track, layout) : null;
  const [ref, setRef] = useState<CornerReference | null>(null);

  useEffect(() => {
    setRef(null);
    if (!key || !isTauri()) return;
    let alive = true;
    config
      .get(key)
      .then((raw) => {
        if (alive) setRef(parseCornerReference(raw));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  const save = useCallback(
    async (next: CornerReference) => {
      if (!key) return;
      await config.set(key, JSON.stringify(next));
      setRef(next);
    },
    [key],
  );

  // Effacer = valeur vide (la table `config` n'a pas de suppression exposée) : relue comme absente.
  const reset = useCallback(async () => {
    if (!key) return;
    await config.set(key, "");
    setRef(null);
  }, [key]);

  return { ref, save, reset };
}

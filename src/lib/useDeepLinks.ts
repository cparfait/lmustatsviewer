/**
 * Liens `lmustats://` reçus du site (app lancée par le lien, ou déjà ouverte : le second
 * lancement lui passe le lien). Un lien de setup (`lmustats://setup/<id>`) propose son
 * téléchargement, nom du fichier modifiable, puis ouvre sa fiche. Monté une fois, dans `App`.
 * Le code du téléchargement n'est chargé qu'à l'arrivée d'un lien.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "@/lib/api";
import { listenerBag } from "@/lib/listenerBag";

export function useDeepLinks(ready: boolean) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isTauri() || !ready) return;
    let busy = false;
    const drain = async () => {
      if (busy) return;
      busy = true;
      try {
        for (;;) {
          const urls = await invoke<string[]>("deep_link_take").catch(() => [] as string[]);
          if (!urls.length) break;
          const [{ setupIdFromLink }, { downloadSharedSetup }] = await Promise.all([
            import("@/lib/setupSharing"),
            import("@/lib/sharedSetupImport"),
          ]);
          for (const url of urls) {
            const id = setupIdFromLink(url);
            if (id == null) continue;
            const copy = await downloadSharedSetup(id);
            if (copy) navigate(`/setups/${copy.id}`);
          }
        }
      } finally {
        busy = false;
      }
    };
    const bag = listenerBag();
    listen("deep-link", () => void drain()).then(bag.add);
    void drain();
    return () => bag.dispose();
  }, [ready, navigate]);
}

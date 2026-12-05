/**
 * Téléchargement d'un setup partagé dans le jeu, avec le nom du fichier proposé au
 * joueur (renommage) : vue Communauté de la page Setups et liens `lmustats://setup/<id>`
 * du site (`useDeepLinks`). Toujours un NOUVEAU fichier (`Settings/<circuit>/<nom>.svm`) ;
 * un nom déjà pris dans le dossier du circuit est redemandé.
 */
import i18n from "i18next";
import type { SetupEntry } from "@/lib/api";
import { importShared, nameTaken } from "@/lib/setupSharing";
import { safeSetupName } from "@/lib/setupVersion";
import { useAppStore } from "@/stores/app";
import { promptDialog, toastError, toastSuccess } from "@/stores/dialogs";

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

/**
 * Télécharge le setup publié `id` : demande le nom du fichier, l'écrit, prévient le joueur.
 * Rend le setup créé, ou `null` (annulé, dossier du jeu absent, erreur déjà signalée).
 */
export async function downloadSharedSetup(id: number): Promise<SetupEntry | null> {
  const lmuPath = useAppStore.getState().lmuPath;
  if (!lmuPath) {
    toastError(t("lab.share.noLmuPath"));
    return null;
  }
  try {
    const copy = await importShared(
      lmuPath,
      { id },
      (who, version) => t("lab.share.lineage", { who, version }),
      async (proposed, item, taken) => {
        let value = proposed;
        let message = t("lab.share.saveMessage", { car: item.car_model, track: item.track });
        for (;;) {
          const raw = await promptDialog({
            title: t("lab.share.saveTitle"),
            message,
            defaultValue: value,
            confirmLabel: t("lab.share.saveConfirm"),
          });
          if (raw == null) return null;
          const name = safeSetupName(raw.trim());
          if (!name) continue;
          if (!nameTaken(name, taken)) return name;
          value = name;
          message = t("lab.share.nameTaken", { name });
        }
      },
    );
    if (copy) toastSuccess(t("lab.share.downloaded", { name: copy.name }));
    return copy;
  } catch (e) {
    toastError(/not_found|404/.test(String(e)) ? t("lab.share.linkNotFound") : String(e));
    return null;
  }
}

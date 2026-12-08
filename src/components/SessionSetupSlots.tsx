import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { gameSetupName } from "@/components/LoadSetupInGameButton";
import { SETUP_SLOTS, slotsOf, useSessionSetups } from "@/lib/sessionSetups";
import { useAppStore } from "@/stores/app";
import { toastError } from "@/stores/dialogs";

/**
 * « Charger tout seul en » : désigne ce setup pour des types de séance (voiture ×
 * circuit). Au changement de séance, le jeu le charge au garage
 * (`useSessionSetupAutoload`). Exige les écritures dans le jeu.
 */
export function SessionSetupSlots({ svmPath, car }: { svmPath: string; car: string }) {
  const { t } = useTranslation();
  const allowed = useAppStore((s) => s.gameWrites);
  const rules = useSessionSetups((s) => s.rules);
  const loaded = useSessionSetups((s) => s.loaded);
  const toggle = useSessionSetups((s) => s.toggle);
  useEffect(() => {
    if (!loaded) void useSessionSetups.getState().load();
  }, [loaded]);
  const name = gameSetupName(svmPath);
  const folder = name?.includes("\\") ? name.split("\\")[0] : null;
  if (!name || !folder) return null;
  const on = new Set(slotsOf(rules, folder, car, name));
  return (
    <div className="space-y-1 pt-2" title={allowed ? t("setupDetail.sessionSlotsHint") : t("setupDetail.loadInGameOff")}>
      <div className="text-xs text-muted-foreground">{t("setupDetail.sessionSlots")}</div>
      <div className="flex flex-wrap gap-1.5">
        {SETUP_SLOTS.map((slot) => (
          <label key={slot} className="flex items-center gap-1 rounded border px-2 py-0.5 text-xs">
            <input
              type="checkbox"
              disabled={!allowed}
              checked={on.has(slot)}
              onChange={(e) =>
                void toggle({ folder, car, slot, name }, e.target.checked).catch(() =>
                  toastError(t("setupDetail.sessionSlotsSaveFailed")),
                )
              }
            />
            {t(`setupDetail.sessionSlot_${slot}`)}
          </label>
        ))}
      </div>
    </div>
  );
}

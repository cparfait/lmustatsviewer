/**
 * Choix de l'ingénieur après une mise à jour (D-83, point 10) : entre les nouveautés et la visite
 * guidée, une seule fois. Même contenu qu'au premier lancement. Rien n'est téléchargé avant.
 * Fermer (croix, Échap) vaut « Suivant » : les réglages en place sont gardés.
 */
import { useTranslation } from "react-i18next";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { EngineerSetup } from "@/components/onboarding/EngineerSetup";
import { useAppStore } from "@/stores/app";

export function EngineerPickModal() {
  const { t } = useTranslation();
  const close = () => void useAppStore.getState().setEngineerPicked().catch(() => {});
  return (
    <Modal label={t("onboarding.prefsEngineerTitle")} onClose={close} backdropClose={false} speech={false} className="p-4">
      <ModalCard size="lg" className="max-w-2xl">
        <ModalHeader
          icon={Volume2}
          eyebrow={t("whatsNew.kicker")}
          title={t("onboarding.prefs_voice")}
          subtitle={t("onboarding.prefs_voiceDesc")}
          onClose={close}
        />
        <ModalBody>
          <EngineerSetup />
        </ModalBody>
        <ModalFooter>
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t("onboarding.prefsLater")}</p>
          <Button onClick={close}>{t("tour.next")}</Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}

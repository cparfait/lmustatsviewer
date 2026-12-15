/**
 * Modale affichée à l'activation des « Annonces vocales » quand la voix
 * neuronale de la langue active n'est pas installée : explique ce qui va
 * parler (alertes, coach, spotter), pourquoi la voix se télécharge (plus
 * bundlée dans l'installeur) et propose le téléchargement immédiat via
 * `VoiceDownloads`. Fermable sans télécharger : repli voix système.
 */

import { useTranslation } from "react-i18next";
import { Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody, ModalCard, ModalFooter, ModalHeader } from "@/components/ui/modal";
import { VoiceDownloads } from "@/components/VoiceDownloads";

export function VoiceIntroModal({
  onClose,
  onInstalled,
}: {
  onClose: () => void;
  /** Relayé à VoiceDownloads (rafraîchit tts_available côté parent). */
  onInstalled?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Modal label={t("config.voiceIntroTitle")} onClose={onClose} speech={false} className="p-4">
      <ModalCard size="sm" className="max-w-lg">
        <ModalHeader icon={Volume2} title={t("config.voiceIntroTitle")} onClose={onClose} closeLabel={t("config.cancel")} />

        <ModalBody className="space-y-3 text-sm">
          <p className="leading-snug text-muted-foreground">
            {t("config.voiceIntroP1")}
          </p>
          <p className="leading-snug text-muted-foreground">
            {t("config.voiceIntroP2")}
          </p>
          <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2.5">
            <VoiceDownloads kind="tts" onInstalled={onInstalled} />
          </div>
          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs leading-snug text-muted-foreground">
            {t("config.voiceIntroNote")}
          </p>
        </ModalBody>

        <ModalFooter>
          <Button size="sm" variant="outline" onClick={onClose}>
            {t("config.voiceIntroClose")}
          </Button>
        </ModalFooter>
      </ModalCard>
    </Modal>
  );
}

/**
 * Bouton « Tester » des réglages de son (Config › Ingénieur › Son et effet radio) : vitesse,
 * volume, effet radio et son profil, sortie audio, son du jeu baissé. Une seule phrase
 * fixe (drapeau vert), dite par la voix choisie par le même chemin qu'en course
 * (`previewVoice`) : vitesse, volume, effet radio, périphérique de sortie et baisse du son
 * du jeu (`useRadioAudio`) s'appliquent donc tels qu'ils sont réglés.
 */
import { useTranslation } from "react-i18next";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { previewVoice } from "@/lib/voice";
import { getMessageText } from "@/lib/voiceMessages";

/** `text` : phrase plus longue (ambiance du stand : le temps d'entendre passer une voiture). */
export function VoiceTestButton({ text }: { text?: string }) {
  const { t, i18n } = useTranslation();
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-8 shrink-0 gap-1.5"
      onClick={() =>
        previewVoice(text ?? getMessageText(i18n.language.slice(0, 2), "vFlagGreen").split("|")[0].trim(), i18n.language)
      }
    >
      <Play className="h-3.5 w-3.5" />
      {t("config.voiceTest")}
    </Button>
  );
}

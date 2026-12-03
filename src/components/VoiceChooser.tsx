import type { ReactNode } from "react";
/**
 * Config › Audio / Voix › « La voix » : un seul choix, en trois cartes, entre les trois
 * voix possibles de l'ingénieur (réorganisation du 2026-12-02, « on ne comprend rien aux
 * voix ») :
 * - **naturelle** : paquet de phrases préparées (`voicePack.ts`), téléchargé une fois ;
 * - **ordinateur** : Piper (ou la voix de Windows), sur le PC ;
 * - **en ligne** : service en ligne avec la clé du joueur (`cloudVoice.ts`).
 *
 * Le choix ne fait que piloter les réglages existants (`setVoicePackEnabled`,
 * `updateCloudVoice({ enabled })`) ; l'ordre réel de lecture ne change pas (en ligne si
 * activée, sinon le paquet, sinon Piper, et Piper dit toujours ce qui manque).
 */
import { useTranslation } from "react-i18next";
import { Cloud, Laptop, Sparkles } from "lucide-react";
import { ChoiceCards, type ChoiceCard } from "@/components/ui/choice-cards";
import { updateCloudVoice } from "@/lib/cloudVoice";
import { setVoicePackEnabled } from "@/lib/voicePack";
import { useVoiceChoice, type VoiceChoice } from "@/lib/useVoiceChoice";
import { VOICE_NAMES } from "@/lib/voiceNames";

/** `extra` : à côté du prénom de la voix choisie (coche + « Tester ») ; `below` : sous sa carte. */
export function VoiceChooser({ below, extra }: { below?: ReactNode; extra?: ReactNode } = {}) {
  const { t } = useTranslation();
  const { choice, naturalAvailable } = useVoiceChoice();

  const pick = (c: VoiceChoice) => {
    if (c === "online") {
      void updateCloudVoice({ enabled: true });
      return;
    }
    void updateCloudVoice({ enabled: false });
    void setVoicePackEnabled(c === "natural");
  };

  return (
    <ChoiceCards<VoiceChoice>
      title={t("config.voiceChoiceTitle")}
      value={choice}
      onChange={pick}
      below={below}
      cards={([
        {
          value: "natural",
          icon: Sparkles,
          title: VOICE_NAMES.natural,
          desc: `${t("config.voiceChoiceNatural")}. ${naturalAvailable ? t("config.voiceChoiceNaturalDesc") : t("config.voiceChoiceNaturalSoon")}`,
          tag: naturalAvailable ? t("voicePack.recommended") : undefined,
          disabled: !naturalAvailable,
        },
        { value: "pc", icon: Laptop, title: VOICE_NAMES.pc, desc: `${t("config.voiceChoicePc")}. ${t("config.voiceChoicePcDesc")}` },
        { value: "online", icon: Cloud, title: VOICE_NAMES.online, desc: `${t("config.voiceChoiceOnline")}. ${t("config.voiceChoiceOnlineDesc")}` },
      ] as ChoiceCard<VoiceChoice>[]).map((c) => (c.value === choice && extra ? { ...c, extra } : c))}
    />
  );
}

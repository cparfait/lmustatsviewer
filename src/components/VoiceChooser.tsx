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
import { cloudVoiceSnapshot, updateCloudVoice } from "@/lib/cloudVoice";
import { confirmVoiceCost } from "@/lib/useCostNotice";
import { setVoicePackEnabled } from "@/lib/voicePack";
import { useVoiceChoice, type VoiceChoice } from "@/lib/useVoiceChoice";
import { VOICE_NAMES } from "@/lib/voiceNames";
import { useAppStore } from "@/stores/app";
import { CloudVoiceQuick } from "@/components/CloudVoicePrepare";
import { VoiceDownloads, type PiperPick } from "@/components/VoiceDownloads";
import { VoicePackRow } from "@/components/VoicePackRow";

export function VoiceChooser({ piperPick, onInstalled }: { piperPick: PiperPick; onInstalled?: () => void }) {
  const { t } = useTranslation();
  const { choice, naturalAvailable, naturalInstalled } = useVoiceChoice();
  const voiceEngine = useAppStore((s) => s.voiceEngine);
  const piperSelected = choice === "pc" && voiceEngine === "piper";
  const below = choice === "natural" ? (
    <VoicePackRow hideSwitch part="row" />
  ) : piperSelected && onInstalled ? (
    <VoiceDownloads kind="tts" variant="single" noName onInstalled={onInstalled} pick={piperPick} />
  ) : undefined;
  const extra = choice === "natural" && naturalInstalled ? (
    <VoicePackRow hideSwitch part="inline" />
  ) : piperSelected ? (
    <VoiceDownloads kind="tts" variant="single" inline pick={piperPick} />
  ) : choice === "online" ? (
    <CloudVoiceQuick />
  ) : undefined;

  const pick = async (c: VoiceChoice) => {
    if (c === "online") {
      if (choice !== "online" && !(await confirmVoiceCost(cloudVoiceSnapshot().settings.provider))) return;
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
          desc: `${t(naturalInstalled ? "config.voiceChoiceNaturalInstalled" : "config.voiceChoiceNatural")}. ${naturalAvailable ? t("config.voiceChoiceNaturalDesc") : t("config.voiceChoiceNaturalSoon")}`,
          tag: naturalAvailable ? t("voicePack.recommended") : undefined,
          disabled: !naturalAvailable,
        },
        { value: "pc", icon: Laptop, title: VOICE_NAMES.pc, desc: `${t("config.voiceChoicePc")}. ${t("config.voiceChoicePcDesc")}` },
        { value: "online", icon: Cloud, title: VOICE_NAMES.online, desc: `${t("config.voiceChoiceOnline")}. ${t("config.voiceChoiceOnlineDesc")}` },
      ] as ChoiceCard<VoiceChoice>[]).map((c) => (c.value === choice && extra ? { ...c, extra } : c))}
    />
  );
}

/**
 * Config › Audio / Voix › « La voix » : un seul choix, en cartes (D-58) :
 * - **Derek** : notre voix Piper entraînée, sur le PC (ou la voix de Windows) ;
 * - **Nina** : voix féminine sur le PC, dans les langues où elle existe (D-60) ;
 * - **Allan** : service en ligne avec la clé du joueur (`cloudVoice.ts`).
 *
 * Allan, « Voix IA perso », porte la mention « mode expert ». Au premier lancement
 * (`offerOnline` faux), ces cartes ne servent que si Allan est déjà choisi ; sinon `EngineerPicker`.
 *
 * Le choix ne fait que piloter `updateCloudVoice({ enabled })` ; Derek ou Nina, au choix
 * dans Config › « Voix de secours » (affichée avec Allan seulement), dit toujours ce qu'Allan ne dit pas (alertes, délai dépassé, phrases non préparées).
 */
import { useTranslation } from "react-i18next";
import { Cloud, Laptop, UserRound, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import derekAvatar from "@/assets/voices/derek.webp";
import allanAvatar from "@/assets/voices/allan.webp";
import ninaAvatar from "@/assets/voices/nina.webp";
import { ChoiceCards, type ChoiceCard } from "@/components/ui/choice-cards";
import { cloudVoiceSnapshot, updateCloudVoice } from "@/lib/cloudVoice";
import { confirmVoiceCost } from "@/lib/useCostNotice";
import { useVoiceChoice, type VoiceChoice } from "@/lib/useVoiceChoice";
import { VOICE_NAMES } from "@/lib/voiceNames";
import { ninaSpeaks, setVoicePersona } from "@/lib/voicePersona";
import { useAppStore } from "@/stores/app";
import { cardVoiceFor, playVoiceSample, voiceSampleUrl } from "@/lib/voiceSamples";
import { CloudVoiceQuick } from "@/components/CloudVoicePrepare";
import { VoiceDownloads, type PiperPick } from "@/components/VoiceDownloads";

export function VoiceChooser({
  piperPick,
  onInstalled,
  hideTitle = false,
  offerOnline = true,
}: {
  piperPick: PiperPick;
  onInstalled?: () => void;
  /** Config : l'en-tête de l'étape « La voix » pose déjà la question. */
  hideTitle?: boolean;
  /** Carte Allan proposée. Faux au premier lancement : Derek seul. */
  offerOnline?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const withNina = ninaSpeaks(i18n.language || "en");
  const { choice } = useVoiceChoice();
  const showOnline = offerOnline || choice === "online";
  const piperSelected = choice === "pc" || choice === "nina";
  const below =
    piperSelected && onInstalled ? (
      <VoiceDownloads kind="tts" variant="single" noName onInstalled={onInstalled} pick={piperPick} />
    ) : undefined;
  // « Tester » seulement quand la voix choisie est installée ; sinon la carte garde « Écouter »
  // et sa mention (un emplacement vide les masquait).
  const chosenInstalled =
    piperSelected &&
    piperPick.options.some((o) => o.voiceId === cardVoiceFor(choice === "nina" ? "nina" : "pc", i18n.language || "en"));
  const extra = chosenInstalled ? (
    <VoiceDownloads kind="tts" variant="single" inline inlinePart="test" pick={piperPick} />
  ) : choice === "online" ? (
    <CloudVoiceQuick />
  ) : undefined;

  // « Sur ce PC » seulement quand la voix y est vraiment (Cris).
  const roleFor = (card: "pc" | "nina") =>
    piperPick.options.some((o) => o.voiceId === cardVoiceFor(card, i18n.language || "en"))
      ? t("config.voiceChoicePcRole")
      : undefined;

  const voiceVolume = useAppStore((s) => s.voiceVolume);
  // « Écouter » : l'extrait livré avec l'app, pour choisir avant tout téléchargement (Cris).
  // Pas sur la carte choisie dont la voix est installée : « Tester » y fait mieux.
  const listenFor = (card: "pc" | "nina") => {
    const voice = cardVoiceFor(card, i18n.language || "en");
    const url = voiceSampleUrl(voice);
    if (!url) return undefined;
    if (card === choice && piperSelected && piperPick.options.some((o) => o.voiceId === voice)) return undefined;
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        onClick={() => playVoiceSample(url, voiceVolume)}
      >
        <Volume2 className="h-3 w-3" />
        {t("config.voiceSample")}
      </Button>
    );
  };

  const pick = async (c: VoiceChoice) => {
    if (c === "online") {
      if (choice !== "online" && !(await confirmVoiceCost(cloudVoiceSnapshot().settings.provider))) return;
      void updateCloudVoice({ enabled: true });
      return;
    }
    await setVoicePersona(c === "nina" ? "nina" : "derek");
    void updateCloudVoice({ enabled: false });
  };

  return (
    <ChoiceCards<VoiceChoice>
      title={t("config.voiceChoiceTitle")}
      hideTitle={hideTitle}
      columns={withNina && showOnline ? 3 : 2}
      value={choice}
      onChange={pick}
      below={below}
      cards={([
        {
          value: "pc",
          icon: Laptop,
          avatar: derekAvatar,
          accent: "primary",
          title: VOICE_NAMES.pc,
          subtitle: roleFor("pc"),
          chips: [t("config.voiceChipLocal"), t("config.voiceChipOffline")],
          desc: t("config.voiceChoicePcDesc"),
          listen: listenFor("pc"),
        },
        {
          value: "nina",
          icon: UserRound,
          avatar: ninaAvatar,
          accent: "primary",
          title: VOICE_NAMES.nina,
          subtitle: roleFor("nina"),
          chips: [t("config.voiceChipLocal"), t("config.voiceChipOffline")],
          desc: t("config.voiceChoicePcDesc"),
          listen: listenFor("nina"),
        },
        {
          value: "online",
          icon: Cloud,
          avatar: allanAvatar,
          accent: "success",
          title: VOICE_NAMES.online,
          subtitle: t("config.voiceChoiceAi"),
          chips: [t("config.voiceChipNatural"), t("config.voiceChipPaidKey")],
          desc: `${t("config.voiceChoiceAi")}. ${t("config.voiceChoiceOnlineDesc")}`,
          tag: t("config.voiceChoiceExpertTag"),
        },
      ] as ChoiceCard<VoiceChoice>[])
        .filter((c) => c.value === "pc" || (c.value === "nina" ? withNina : showOnline))
        .map((c) =>
          c.value !== choice
            ? c
            : {
                ...c,
                ...(extra ? { extra } : {}),
                ...(piperSelected
                  ? { titleBadge: <VoiceDownloads kind="tts" variant="single" inline inlinePart="check" pick={piperPick} /> }
                  : {}),
              },
        )}
    />
  );
}

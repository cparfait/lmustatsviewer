/** Voix de l'ingénieur choisie dans Config › Audio / Voix (`VoiceChooser`), d'après les réglages enregistrés. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { assets, isTauri } from "@/lib/api";
import { cloudVoiceSnapshot, subscribeCloudVoice } from "@/lib/cloudVoice";
import { subscribeVoicePack, voicePackEnabled, voicePackInfo } from "@/lib/voicePack";

export type VoiceChoice = "natural" | "pc" | "online";

let rev = 0;
const packSnapshot = () => rev;
const packSubscribe = (f: () => void) =>
  subscribeVoicePack(() => {
    rev++;
    f();
  });

/** Voix choisie (d'après les réglages enregistrés) et disponibilité de la voix naturelle. */
export function useVoiceChoice(): { choice: VoiceChoice; naturalAvailable: boolean; naturalInstalled: boolean } {
  const { i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2).toLowerCase();
  useSyncExternalStore(packSubscribe, packSnapshot);
  const cloud = useSyncExternalStore(subscribeCloudVoice, cloudVoiceSnapshot);
  const [published, setPublished] = useState(false);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    assets
      .catalog()
      .then((c) => alive && setPublished(c.some((a) => a.kind === "voicepack" && a.lang === lang)))
      .catch(() => alive && setPublished(false));
    return () => {
      alive = false;
    };
  }, [lang]);
  const naturalInstalled = voicePackInfo(lang) != null;
  const naturalAvailable = published || naturalInstalled;
  const choice: VoiceChoice = cloud.settings.enabled
    ? "online"
    : naturalAvailable && voicePackEnabled()
      ? "natural"
      : "pc";
  return { choice, naturalAvailable, naturalInstalled };
}

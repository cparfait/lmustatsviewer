/**
 * Voix Piper de la langue active (Derek, un seul locuteur) : options, valeur choisie,
 * choisir, choisir + écouter.
 * Partagé par Config › Audio / Voix et l'assistant du premier lancement
 * (passé tel quel à `VoiceDownloads` en `pick`).
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useVoicePersona } from "@/lib/voicePersona";
import { invoke } from "@tauri-apps/api/core";
import { useAppStore } from "@/stores/app";
import { isTauri } from "@/lib/api";
import { piperTarget, previewVoice } from "@/lib/voice";
import { stopVoicePreviews } from "@/lib/voiceSamples";
import type { PiperPick } from "@/components/VoiceDownloads";

interface PiperVoiceInfo {
  id: string;
  lang: string;
  label: string;
  num_speakers: number;
  speakers: string[];
}

const SPK_SEP = "::";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `refresh` : change quand les voix installées changent (recharge la liste). */
export function usePiperPick(refresh: unknown): PiperPick {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2).toLowerCase();
  const voiceCur = useAppStore((s) => s.piperVoiceByLang[lang] ?? "");
  const speakerCur = useAppStore((s) => s.piperSpeakerByLang[lang] ?? 0);
  const [voices, setVoices] = useState<PiperVoiceInfo[]>([]);
  useEffect(() => {
    if (!isTauri()) return setVoices([]);
    invoke<PiperVoiceInfo[]>("tts_list_voices")
      .then(setVoices)
      .catch(() => setVoices([]));
  }, [refresh]);

  // Voix qui parlera (Tiago pour le portugais du Portugal, Nina si choisie) : seule proposée.
  useVoicePersona();
  const target = piperTarget(i18n.language || "fr").voiceId;
  const options = voices
    .filter((v) => v.lang === lang && (!target || v.id === target))
    .flatMap((v) =>
      v.num_speakers > 1
        ? Array.from({ length: v.num_speakers }, (_, i) => ({
            voiceId: v.id,
            value: `${v.id}${SPK_SEP}${i}`,
            label: v.speakers[i] ? cap(v.speakers[i]) : `${v.label} ${t("config.voiceSpeakerN", { n: i })}`,
          }))
        : [{ voiceId: v.id, value: v.id, label: v.label }],
    );
  const numSpeakers = voices.find((v) => v.id === voiceCur)?.num_speakers ?? 1;
  const value = voiceCur ? (numSpeakers > 1 ? `${voiceCur}${SPK_SEP}${speakerCur}` : voiceCur) : "";

  const onSelect = (v: string) => {
    const [id, sp] = v.split(SPK_SEP);
    void useAppStore.getState().setPiperVoice(i18n.language, id);
    void useAppStore.getState().setPiperSpeaker(i18n.language, sp ? Number(sp) : 0);
  };
  /** Choisit la voix puis joue la phrase d'essai. */
  const onTest = (v: string) => {
    onSelect(v);
    stopVoicePreviews();
    setTimeout(() => previewVoice(t("config.voiceTestPhrase"), i18n.language, { localOnly: true }), 150);
  };
  return { options, value, onSelect, onTest };
}

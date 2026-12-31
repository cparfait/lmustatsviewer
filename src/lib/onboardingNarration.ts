/**
 * Voix de l'assistant du premier lancement : une phrase par écran (accueil,
 * détection, ingénieur vocal), puis l'invitation au partage (`shareInvite`).
 *
 * Au premier lancement aucune voix n'est encore téléchargée : ces phrases sont
 * **livrées avec l'app** (`public/voice/onboarding/<langue>/<écran>.mp3`, voix
 * Cartesia, générées par `scripts/voice-pack/build.mjs --onboarding`). Le
 * `manifest.json` de la langue garde l'empreinte du texte de chaque fichier : un
 * texte modifié depuis la génération n'est pas lu (fichier périmé), plutôt que de
 * dire autre chose que ce qui est écrit. Pas de fichier = silence (pas de voix
 * synthétique de repli au tout premier contact).
 *
 * Même préférence que la voix de la visite guidée (`tourNarration.ts`).
 */

import { sha256Hex } from "@/lib/cloudVoice";
import type { FirstRunReply } from "@/lib/engineer/firstRunReplies";
import type { MainMenuKey } from "@/lib/mainMenu";
import { voiceVariant } from "@/lib/cloudVoiceProviders";
import { audioContext } from "@/lib/radioFx";
import { sayGameName, tourPronunciation, tourVoiceEnabled } from "@/lib/tourNarration";
import { womanSpeaks } from "@/lib/speaker";
import { announce, cancelSpeech, normalizeForTts, pronounceFrenchJe } from "@/lib/voice";

export type OnboardingVoiceStep = "welcome" | "detected" | "voice" | "shareInvite";
export type TourSlideKey = MainMenuKey | "welcome" | "spotter" | "play" | "finish";
export const TOUR_BUNDLED_CLIPS = {
  welcome: "tourWelcome",
  profile: "tourProfile",
  records: "tourRecords",
  sessions: "tourSessions",
  community: "tourCommunity",
  setups: "tourSetups",
  live: "tourLive",
  overlays: "tourOverlays",
  telemetry: "tourTelemetry",
  coach: "tourCoach",
  strategy: "tourStrategy",
  config: "tourConfig",
  spotter: "tourSpotter",
  play: "tourPlay",
  finish: "tourFinish",
} as const satisfies Record<TourSlideKey, string>;
export type BundledTourClip = (typeof TOUR_BUNDLED_CLIPS)[keyof typeof TOUR_BUNDLED_CLIPS];
type VoiceClip = OnboardingVoiceStep | FirstRunReply | BundledTourClip;

export async function onboardingClipFingerprint(clip: string, text: string, lang: string) {
  const original = pronounceFrenchJe(normalizeForTts(text, lang), lang);
  const speech = clip.startsWith("tour") ? tourPronunciation(original, lang) : sayGameName(original, lang);
  const [hash, audioVersion] = await Promise.all([sha256Hex(text), sha256Hex(speech)]);
  return {
    speech,
    audioVersion,
    fingerprint: `${hash}:${audioVersion}`,
    // Les anciens manifestes ne vérifiaient que le texte affiché.
    legacyFingerprint: speech === original ? hash : undefined,
  };
}

const manifests = new Map<string, Promise<Record<string, string>>>();
let current: HTMLAudioElement | null = null;
let seq = 0;
/** Réponse du test micro en cours sur la radio (`playFirstRunReply`). */
let replyOnAir = false;

function manifestFor(code: string): Promise<Record<string, string>> {
  let m = manifests.get(code);
  if (!m) {
    m = fetch(`/voice/onboarding/${code}/manifest.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}));
    manifests.set(code, m);
  }
  return m;
}

async function clipUrl(clip: VoiceClip, lang: string, text: string): Promise<string | null> {
  if (!text) return null;
  // « pt-PT » a ses propres pistes (Tiago), comme le paquet Derek (D-53).
  const code = voiceVariant(lang || "en");
  const [manifest, { fingerprint, legacyFingerprint, audioVersion }] = await Promise.all([
    manifestFor(code), onboardingClipFingerprint(clip, text, code),
  ]);
  const entry = manifest[clip];
  if (!entry || (entry !== fingerprint && entry !== legacyFingerprint)) return null;
  return `/voice/onboarding/${code}/${clip}.mp3?v=${audioVersion.slice(0, 12)}`;
}

/** Décode une piste Cartesia locale pour la sortie audio et le filtre de la radio. */
export async function loadTourRecording(
  clip: BundledTourClip | FirstRunReply,
  lang: string,
  text: string,
  signal?: AbortSignal,
): Promise<AudioBuffer | undefined> {
  try {
    const url = await clipUrl(clip, lang, text);
    if (!url || signal?.aborted) return;
    const ctx = audioContext();
    if (!ctx) return;
    const response = await fetch(url, { signal });
    if (response.ok) return await ctx.decodeAudioData(await response.arrayBuffer());
  } catch {
    // Une lecture interrompue ou un fichier illisible ne bloque pas la visite.
  }
}

/** Piste livrée et à jour pour cette phrase dans cette langue ? */
export async function hasOnboardingClip(step: OnboardingVoiceStep, lang: string, text: string): Promise<boolean> {
  return (await clipUrl(step, lang, text).catch(() => null)) != null;
}

/** Coupe la phrase en cours. */
export function stopOnboardingNarration(): void {
  seq++;
  if (current) {
    current.pause();
    current = null;
  }
  if (replyOnAir) {
    replyOnAir = false;
    cancelSpeech({ keepCritical: true });
  }
}

/** Dit la phrase de l'écran `step` (coupe la précédente) si la voix est activée et le fichier à jour. */
export async function narrateOnboarding(step: OnboardingVoiceStep, lang: string, text: string): Promise<void> {
  if (!tourVoiceEnabled()) {
    stopOnboardingNarration();
    return;
  }
  stopOnboardingNarration();
  const id = seq;
  try {
    const url = await clipUrl(step, lang, text);
    if (id !== seq || !url) return;
    const audio = new Audio(url);
    current = audio;
    await audio.play();
  } catch {
    if (id === seq) current = null;
  }
}

/**
 * Réponse enregistrée du test micro : dite à la radio comme en course (bips, filtre, volume,
 * sortie audio), dans toutes les langues. `false` : pas de piste à jour, à l'appelant de la dire.
 */
export async function playFirstRunReply(clip: FirstRunReply, lang: string, text: string): Promise<boolean> {
  stopOnboardingNarration();
  // Pistes enregistrées par Derek : Nina dit ses réponses elle-même, sans mélange de voix.
  if (womanSpeaks(lang)) return false;
  const id = seq;
  const recordedAudio = await loadTourRecording(clip, lang, text);
  if (id !== seq) return true;
  if (!recordedAudio) return false;
  replyOnAir = true;
  announce(text, lang, () => (replyOnAir = false), { localOnly: true, recordedAudio });
  return true;
}

/**
 * Extraits des voix de l'ingénieur livrés avec l'app (D-60) : une phrase de radio par voix,
 * pour choisir entre Derek et Nina avant tout téléchargement (Cris). Fabriqués avec les voix
 * entraînées (`src/assets/voices/samples/<voix>.ogg`, Opus ≈ 30 Ko).
 */
import { stopOnboardingNarration } from "@/lib/onboardingNarration";
import { cancelSpeech } from "@/lib/voice";
import { ninaVoiceFor } from "@/lib/voicePersona";

const FILES = import.meta.glob("../assets/voices/samples/*.ogg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const SAMPLES: Record<string, string> = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.ogg$/g, ""), url]),
);

/** Voix de Derek par langue (comme `default_voice_id` côté Rust, Tiago au Portugal). */
export function derekVoiceFor(lang: string): string | undefined {
  const l = (lang || "en").toLowerCase();
  if (l === "pt-pt") return "pt_PT-derek";
  return (
    { fr: "fr_FR-derek", en: "en_US-derek", es: "es_ES-derek", de: "de_DE-derek", it: "it_IT-derek", pt: "pt_BR-felipe" } as Record<string, string>
  )[l.slice(0, 2)];
}

/** Voix de la carte (`pc` : Derek, `nina` : Nina) dans la langue. */
export function cardVoiceFor(card: "pc" | "nina", lang: string): string | undefined {
  return card === "nina" ? ninaVoiceFor(lang) : derekVoiceFor(lang);
}

/** URL de l'extrait d'une voix, s'il est livré. */
export function voiceSampleUrl(voiceId: string | undefined): string | undefined {
  return voiceId ? SAMPLES[voiceId] : undefined;
}

let playing: HTMLAudioElement | null = null;

/** Coupe ce qui parle déjà (accueil, extrait, phrase d'essai) avant une écoute demandée. */
export function stopVoicePreviews(): void {
  stopOnboardingNarration();
  playing?.pause();
  playing = null;
  cancelSpeech({ keepCritical: true });
}

/** Joue l'extrait (coupe la voix en cours). */
export function playVoiceSample(url: string, volume = 1): void {
  stopVoicePreviews();
  const audio = new Audio(url);
  audio.volume = Math.min(1, Math.max(0, volume));
  playing = audio;
  void audio.play().catch(() => {});
}

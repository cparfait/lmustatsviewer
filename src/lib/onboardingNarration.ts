/**
 * Voix de l'assistant du premier lancement : une phrase par écran (accueil,
 * application, ingénieur vocal, sons, micro, test, bilan), textes `onboardingVoice.*`.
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
import { tourVoiceEnabled } from "@/lib/tourNarration";

export type OnboardingVoiceStep = "welcome" | "app" | "voice" | "sound" | "mic" | "test" | "done";

const manifests = new Map<string, Promise<Record<string, string>>>();
let current: HTMLAudioElement | null = null;
let seq = 0;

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

/** Coupe la phrase en cours. */
export function stopOnboardingNarration(): void {
  seq++;
  if (current) {
    current.pause();
    current = null;
  }
}

/** Dit la phrase de l'écran `step` (coupe la précédente) si la voix est activée et le fichier à jour. */
export async function narrateOnboarding(step: OnboardingVoiceStep, lang: string, text: string): Promise<void> {
  stopOnboardingNarration();
  const id = seq;
  if (!tourVoiceEnabled() || !text) return;
  const code = (lang || "en").slice(0, 2).toLowerCase();
  const [manifest, hash] = await Promise.all([manifestFor(code), sha256Hex(text)]);
  if (id !== seq || manifest[step] !== hash) return;
  const audio = new Audio(`/voice/onboarding/${code}/${step}.mp3`);
  current = audio;
  // Lecture refusée (aucun geste encore sur la page, à l'écran d'accueil) : silence.
  await audio.play().catch(() => {});
}

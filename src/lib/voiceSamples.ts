/**
 * Extraits des voix de l'ingénieur livrés avec l'app (D-60) : une phrase de radio par voix,
 * pour choisir entre Derek et Nina avant tout téléchargement (Cris). Fabriqués avec les voix
 * entraînées (`src/assets/voices/samples/<voix>.ogg`, Opus ≈ 30 Ko), sans effet : les bips et
 * le filtre radio sont ajoutés à la lecture, comme pour une annonce en course.
 */
import { stopOnboardingNarration } from "@/lib/onboardingNarration";
import { audioContext } from "@/lib/radioFx";
import { announce, cancelSpeech } from "@/lib/voice";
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
    { fr: "fr_FR-derek", en: "en_US-derek", es: "es_ES-derek", de: "de_DE-derek", it: "it_IT-derek", pt: "pt_BR-felipe", ru: "ru_RU-derek", pl: "pl_PL-derek", nl: "nl_NL-derek" } as Record<string, string>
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

/** Début de la phrase des extraits, le même dans toutes les langues (sous-titre radio). */
const SAMPLE_TEXT = "Box box box.";

/** Extraits décodés : le rendu du filtre radio est mémorisé par tampon. */
const decoded = new Map<string, AudioBuffer>();
/** Dernière écoute demandée : un extrait décodé trop tard ne parle pas. */
let seq = 0;

/** Coupe ce qui parle déjà (accueil, extrait, phrase d'essai) avant une écoute demandée. */
export function stopVoicePreviews(): void {
  seq++;
  stopOnboardingNarration();
  cancelSpeech({ keepCritical: true });
}

/**
 * Joue l'extrait à la radio (coupe la voix en cours) : bips, filtre, volume et sortie audio
 * réglés, comme « Tester » avec une voix installée.
 */
export async function playVoiceSample(url: string, lang: string): Promise<void> {
  stopVoicePreviews();
  const id = seq;
  try {
    const ctx = audioContext();
    if (!ctx) return;
    let recordedAudio = decoded.get(url);
    if (!recordedAudio) {
      recordedAudio = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      decoded.set(url, recordedAudio);
    }
    if (id !== seq) return;
    announce(SAMPLE_TEXT, lang, undefined, { localOnly: true, recordedAudio });
  } catch {
    // Extrait illisible : rien à dire.
  }
}

/**
 * Paquet de voix préparée (PLAN-VOIX-PREPAREE.md, lot C) : phrases de l'ingénieur
 * générées d'avance avec une voix en ligne (Cartesia), lues sur le disque —
 * **jamais le réseau**, aucune clé nécessaire.
 *
 * Règle : sans voix en ligne active, une phrase présente dans le paquet est dite
 * avec la voix du paquet (phrase entière, ou annonce chiffrée recollée à partir de
 * ses morceaux) ; sinon Piper (noms propres, textes libres, phrases personnalisées
 * ou plus récentes que le paquet). Un joueur qui a sa propre clé garde ses
 * réglages (`cloudVoiceOn`) : le paquet ne sert pas.
 *
 * Vitesse : le paquet est rendu à une seule vitesse (`manifest.rate`) et lu
 * quelle que soit la vitesse réglée (décision D2 du plan) ; celle-ci ne règle que Piper.
 *
 * Réglage `voice_pack` (activé par défaut) : coupé = comportement d'avant.
 */

import { invoke } from "@tauri-apps/api/core";
import { config, isTauri } from "@/lib/api";
import { cloudPhraseKey } from "@/lib/cloudVoice";
import { getCloudVoiceProvider } from "@/lib/cloudVoiceProviders";

export interface VoicePackInfo {
  provider: string;
  model: string;
  voice: string;
  lang: string;
  rate: number;
  count: number;
  total: number;
}

const LANGS = ["fr", "en", "es", "de", "it"] as const;
const packs = new Map<string, VoicePackInfo>();
let enabled = true;
const listeners = new Set<() => void>();

const code = (lang: string) => (lang || "").slice(0, 2).toLowerCase();

/** Charge le réglage et les manifestes installés (démarrage, après installation). */
export async function loadVoicePacks(): Promise<void> {
  if (!isTauri()) return;
  enabled = (await config.get("voice_pack").catch(() => null)) !== "false";
  packs.clear();
  await Promise.all(
    LANGS.map(async (l) => {
      const m = await invoke<VoicePackInfo | null>("voice_pack_manifest", { lang: l }).catch(() => null);
      if (m) packs.set(l, m);
    }),
  );
  listeners.forEach((f) => f());
}

export function subscribeVoicePack(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function voicePackEnabled(): boolean {
  return enabled;
}

export async function setVoicePackEnabled(on: boolean): Promise<void> {
  enabled = on;
  listeners.forEach((f) => f());
  await config.set("voice_pack", on ? "true" : "false");
}

/** Paquet installé pour la langue (activé ou non). */
export function voicePackInfo(lang: string): VoicePackInfo | null {
  return packs.get(code(lang)) ?? null;
}

/** Le paquet de la langue est installé et activé. */
export function voicePackActive(lang: string): boolean {
  return enabled && packs.has(code(lang));
}

/** Identité du rendu du paquet (caches mémoire de `voice.ts`). */
export function voicePackTag(lang: string): string {
  const p = packs.get(code(lang));
  return p ? `pack:${p.provider}:${p.model}:${p.voice}` : "pack:none";
}

/** Empreinte d'un texte dans le paquet (même formule que le cache de la voix en ligne). */
function keyOf(p: VoicePackInfo, text: string): Promise<string> {
  return cloudPhraseKey(p.provider, p.model, p.voice, p.lang, p.rate, text);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Fichiers audio de `texts` dans le paquet, dans l'ordre — ou `null` s'il en
 * manque un (vérifié avant toute lecture). Disque seulement.
 */
export async function voicePackAudioMany(texts: string[], lang: string): Promise<ArrayBuffer[] | null> {
  const p = packs.get(code(lang));
  if (!enabled || !p || texts.length === 0) return null;
  try {
    const keys = await Promise.all(texts.map((t) => keyOf(p, t)));
    const missing = await invoke<string[]>("voice_pack_missing", { lang: p.lang, keys });
    if (missing.length) return null;
    const decode = getCloudVoiceProvider(p.provider).decodeAudio;
    return await Promise.all(
      keys.map(async (key) => {
        const bytes = base64ToArrayBuffer(await invoke<string>("voice_pack_read", { lang: p.lang, key }));
        return decode ? decode(bytes) : bytes;
      }),
    );
  } catch {
    return null;
  }
}

/** Phrases absentes du paquet (toutes s'il n'y en a pas). */
export async function voicePackMissing(texts: string[], lang: string): Promise<string[]> {
  const p = packs.get(code(lang));
  if (!p || !isTauri() || texts.length === 0) return [...texts];
  const keys = await Promise.all(texts.map((t) => keyOf(p, t)));
  const absent = new Set(await invoke<string[]>("voice_pack_missing", { lang: p.lang, keys }));
  return texts.filter((_, i) => absent.has(keys[i]));
}

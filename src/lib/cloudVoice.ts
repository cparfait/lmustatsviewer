/**
 * Voix en ligne avec la clé de l'utilisateur — **option désactivée par défaut**.
 *
 * Piper reste le moteur de secours : la voix en ligne dit l'information et les
 * réponses au pilote en direct, et les phrases urgentes (drapeaux, crevaison,
 * spotter, coach) **seulement préparées** — lues dans le cache, jamais en attente
 * du réseau (cf. `cloudModeFor`, réglage « Alertes en voix locale » pour l'ancien
 * comportement). Les annonces chiffrées sont assemblées à partir de morceaux
 * préparés (nombres, parties fixes : `cloudVoiceSegments.ts`, réglage « Annonces
 * chiffrées »). Toute erreur ou lenteur repasse sur Piper pour la phrase
 * concernée. Après deux échecs d'affilée, la voix en ligne est mise en pause une
 * minute (réseau coupé, quota épuisé…) pour ne pas ajouter un délai à chaque annonce.
 *
 * Réglages : `voice_cloud` (JSON, non secret). Clé : chiffrée côté Rust par
 * fournisseur (`ai_key_enc_tts-<fournisseur>`), comme les clés d'IA.
 * Consommation du mois : `voice_cloud_usage` (caractères envoyés, phrases servies
 * par le cache, replis sur Piper).
 */

import { invoke } from "@tauri-apps/api/core";
import { ai, config, isTauri } from "@/lib/api";
import { prepFreesLocalAlerts } from "@/lib/cloudVoicePrep";
import {
  getCloudVoiceProvider,
  LOCAL_TTS_DEFAULT_URL,
  providerDefaultVoice,
  type CloudVoiceOption,
  type CloudVoiceProviderId,
} from "@/lib/cloudVoiceProviders";

export interface CloudVoiceSettings {
  enabled: boolean;
  provider: CloudVoiceProviderId;
  /** Vide = modèle par défaut du fournisseur. */
  model: string;
  /** Voix saisie pour toutes les langues (ancien réglage) ; vide = voix par défaut. */
  voice: string;
  /** Voix choisie par langue (code 2 lettres), prioritaire sur `voice`. */
  voiceByLang: Record<string, string>;
  /** Alertes, spotter et coach toujours dits par Piper (ancien comportement). */
  alertsLocal: boolean;
  /**
   * Annonces chiffrées assemblées à partir de morceaux préparés (`cloudVoiceSegments.ts`) :
   * `alerts` = alertes, spotter et coach ; `all` = aussi l'information (sans requête
   * quand tout est prêt) ; `off` = jamais (ancien comportement : Piper pour l'urgent).
   */
  numbers: CloudNumbersMode;
  /** Adresse du serveur de voix local (fournisseur `local`) ; vide = adresse par défaut. */
  localUrl: string;
  /** Commande qui lance le serveur local à la demande ; vide = lancé à la main. */
  localCommand: string;
}

/** État du serveur local lancé par l'app (`tts_local_server.rs`). */
export interface LocalServerState {
  state: "off" | "starting" | "ready" | "error";
  error: string | null;
  managed: boolean;
}

/** Pack voix locale installé depuis l'app (`tts_local_install*`). */
export interface LocalInstallState {
  installed: boolean;
  installing: boolean;
  failed: boolean;
}

export type CloudNumbersMode = "alerts" | "all" | "off";

export interface CloudVoiceUsage {
  /** Mois courant (`AAAA-MM`) : remis à zéro au changement de mois. */
  month: string;
  /** Caractères réellement envoyés (facturables). */
  chars: number;
  requests: number;
  /** Phrases fixes servies par le cache disque (gratuites, instantanées). */
  cacheHits: number;
  /** Phrases dites par Piper faute de réponse (erreur, délai, pause). */
  fallbacks: number;
}

export interface CloudVoiceSnapshot {
  settings: CloudVoiceSettings;
  hasKey: boolean;
  usage: CloudVoiceUsage;
  /** Dernière erreur (affichée dans la Config), vide si la dernière requête a réussi. */
  lastError: string;
  /** « Préparer la voix » : en cours ou dernier résultat (null = jamais lancé). */
  prep: CloudPrepState | null;
  localServer: LocalServerState;
  localInstall: LocalInstallState;
}

const DEFAULTS: CloudVoiceSettings = {
  enabled: false,
  provider: "cartesia",
  model: "",
  voice: "",
  voiceByLang: {},
  alertsLocal: false,
  numbers: "alerts",
  localUrl: "",
  localCommand: "",
};
/** Délai d'une annonce en course : au-delà, Piper parle à la place. */
const RADIO_TIMEOUT_MS = 3000;
/** Lecture hors course (Coach IA) : un serveur local lent a le temps de tout dire. */
const PATIENT_TIMEOUT_MS = 180_000;
const FAIL_LIMIT = 2;
const PAUSE_MS = 60_000;

const month = () => new Date().toISOString().slice(0, 7);
const freshUsage = (): CloudVoiceUsage => ({ month: month(), chars: 0, requests: 0, cacheHits: 0, fallbacks: 0 });
const keyId = (p: CloudVoiceProviderId) => `tts-${p}`;

let settings: CloudVoiceSettings = { ...DEFAULTS };
let apiKey = "";
let usage = freshUsage();
let lastError = "";
let failures = 0;
let pausedUntil = 0;
let prep: CloudPrepState | null = null;
let prepCancel = false;
let localServer: LocalServerState = { state: "off", error: null, managed: false };
let localInstall: LocalInstallState = { installed: false, installing: false, failed: false };

// ── Abonnement React (useSyncExternalStore) ─────────────────────────────────

const listeners = new Set<() => void>();
let snapshot: CloudVoiceSnapshot = { settings, hasKey: false, usage, lastError, prep: null, localServer, localInstall };

/** Fournisseur utilisable côté identifiants : clé saisie, ou serveur local (sans clé). */
function hasCredentials(): boolean {
  return apiKey !== "" || getCloudVoiceProvider(settings.provider).local === true;
}

/** Adresse du serveur local en vigueur. */
export function effectiveLocalUrl(): string {
  return settings.localUrl.trim() || LOCAL_TTS_DEFAULT_URL;
}

function emit() {
  snapshot = { settings, hasKey: hasCredentials(), usage, lastError, prep, localServer, localInstall };
  listeners.forEach((l) => l());
}

export function subscribeCloudVoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function cloudVoiceSnapshot(): CloudVoiceSnapshot {
  return snapshot;
}

// ── Réglages ─────────────────────────────────────────────────────────────────

/** Chargement au démarrage (cf. `stores/app.ts`). */
export async function initCloudVoice(raw?: string | null, rawUsage?: string | null) {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      settings = {
        enabled: parsed.enabled === true,
        provider: getCloudVoiceProvider(String(parsed.provider ?? "")).id,
        model: typeof parsed.model === "string" ? parsed.model : "",
        voice: typeof parsed.voice === "string" ? parsed.voice : "",
        voiceByLang:
          parsed.voiceByLang && typeof parsed.voiceByLang === "object"
            ? Object.fromEntries(
                Object.entries(parsed.voiceByLang as Record<string, unknown>).filter(
                  (e): e is [string, string] => typeof e[1] === "string",
                ),
              )
            : {},
        // `scope: "info"` : réglage d'une version de développement (infos seulement) = alertes en voix locale.
        alertsLocal: parsed.alertsLocal === true || parsed.scope === "info",
        numbers: parsed.numbers === "all" || parsed.numbers === "off" ? parsed.numbers : "alerts",
        localUrl: typeof parsed.localUrl === "string" ? parsed.localUrl : "",
        localCommand: typeof parsed.localCommand === "string" ? parsed.localCommand : "",
      };
    }
  } catch {
    settings = { ...DEFAULTS };
  }
  // Ancien champ « voix pour toutes les langues » → choix par langue (même rendu,
  // mais visible et modifiable langue par langue dans la Config).
  if (settings.voice.trim() && Object.keys(settings.voiceByLang).length === 0) {
    const v = settings.voice.trim();
    settings = { ...settings, voice: "", voiceByLang: { fr: v, en: v, es: v, de: v, it: v } };
  }
  try {
    const u = rawUsage ? JSON.parse(rawUsage) : null;
    if (u && u.month === month()) usage = { ...freshUsage(), ...u };
  } catch {
    /* compteur illisible → repart de zéro */
  }
  apiKey = isTauri() ? await ai.getProviderKey(keyId(settings.provider)).catch(() => "") : "";
  emit();
  void refreshLocalInstall();
}

function resetPause() {
  failures = 0;
  pausedUntil = 0;
  lastError = "";
}

export async function updateCloudVoice(patch: Partial<CloudVoiceSettings>) {
  const providerChanged = patch.provider !== undefined && patch.provider !== settings.provider;
  settings = { ...settings, ...patch };
  if (providerChanged) {
    // Modèle et voix sont propres à chaque fournisseur.
    if (patch.model === undefined) settings.model = "";
    if (patch.voice === undefined) settings.voice = "";
    if (patch.voiceByLang === undefined) settings.voiceByLang = {};
    const provider = settings.provider;
    apiKey = "";
    emit();
    const key = await ai.getProviderKey(keyId(provider)).catch(() => "");
    if (provider !== settings.provider) return;
    apiKey = key;
  }
  resetPause();
  emit();
  await config.set("voice_cloud", JSON.stringify(settings));
}

export async function setCloudVoiceKey(value: string) {
  const provider = settings.provider;
  const key = value.trim();
  await ai.setProviderKey(keyId(provider), key);
  if (provider !== settings.provider) return;
  apiKey = key;
  resetPause();
  emit();
}

export function effectiveModel(): string {
  return settings.model.trim() || getCloudVoiceProvider(settings.provider).defaultModel;
}

const langCode = (lang?: string) => (lang ?? "").slice(0, 2).toLowerCase();

/**
 * Voix utilisée pour `lang` : celle choisie pour cette langue, sinon celle saisie
 * pour toutes les langues, sinon la voix par défaut du fournisseur pour la langue.
 */
export function effectiveVoice(lang?: string): string {
  return (
    settings.voiceByLang[langCode(lang)]?.trim() ||
    settings.voice.trim() ||
    providerDefaultVoice(getCloudVoiceProvider(settings.provider), lang)
  );
}

/** Choisit la voix d'une langue (vide = revenir à la voix par défaut). */
export async function setCloudVoiceFor(lang: string, voice: string) {
  const code = langCode(lang);
  const voiceByLang = { ...settings.voiceByLang };
  if (voice.trim()) voiceByLang[code] = voice.trim();
  else delete voiceByLang[code];
  await updateCloudVoice({ voiceByLang });
}

/**
 * Voix proposées par le fournisseur pour `lang` (catalogue fixe ou API, 10 pages
 * de 100 au plus) : **seulement celles de la langue** quand le fournisseur le
 * précise (sinon toutes), triées par nom (ordre du fournisseur conservé à égalité
 * de nom — Google met ses voix Chirp 3 HD en tête).
 */
export async function listCloudVoices(lang: string): Promise<CloudVoiceOption[]> {
  const provider = getCloudVoiceProvider(settings.provider);
  if (provider.staticVoices) return provider.staticVoices;
  if (!provider.listVoices || !hasCredentials()) return [];
  const code = langCode(lang);
  const seen = new Map<string, CloudVoiceOption>();
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const req = provider.listVoices.page({ key: apiKey, lang: code, cursor, base: effectiveLocalUrl() });
    const raw = await invoke<unknown>("tts_cloud_get_json", { url: req.url, headers: req.headers });
    const { voices, next } = provider.listVoices.parse(raw, code);
    for (const v of voices) if (!seen.has(v.id)) seen.set(v.id, v);
    if (!next || next === cursor) break;
    cursor = next;
  }
  const all = [...seen.values()];
  const mine = all.filter((v) => v.match);
  const list = mine.length ? mine : all;
  return provider.id === "google" ? list : list.sort((a, b) => a.label.localeCompare(b.label));
}

/** Vrai si la voix en ligne doit être essayée maintenant (activée, configurée, pas en pause). */
export function cloudVoiceReady(): boolean {
  return (
    settings.enabled && hasCredentials() && effectiveVoice() !== "" && isTauri() && Date.now() >= pausedUntil
  );
}

/**
 * Voix en ligne utilisable **depuis le cache** (activée et configurée), même en
 * pause après des échecs réseau : une phrase préparée se lit sans réseau.
 */
export function cloudVoiceOn(): boolean {
  return settings.enabled && hasCredentials() && effectiveVoice() !== "" && isTauri();
}

/** Réglage « Alertes en voix locale » : alertes, spotter et coach restent sur Piper. */
export function cloudAlertsLocal(): boolean {
  return settings.alertsLocal;
}

/** Réglage « Annonces chiffrées » (assemblage depuis le cache). */
export function cloudNumbersMode(): CloudNumbersMode {
  return settings.numbers;
}

/** Identité du rendu (cache mémoire de `voice.ts`) : change avec le fournisseur, le modèle ou la voix. */
export function cloudVoiceTag(lang?: string): string {
  return `cloud:${settings.provider}:${effectiveModel()}:${effectiveVoice(lang)}`;
}

// ── Serveur local démarré à la demande ───────────────────────────────────────

function setLocalServer(next: LocalServerState) {
  localServer = next;
  emit();
}

/**
 * S'assure que le serveur local répond, s'il est lancé par l'app (`localCommand`).
 * `start` : le démarrer au besoin (attente du chargement du modèle) ; sinon on
 * regarde seulement — une annonce en course n'attend jamais un démarrage.
 * Renvoie vrai si la synthèse peut être demandée.
 */
/** Serveur local lancé par l'app : commande saisie, ou pack installé depuis l'app. */
export function localServerManaged(): boolean {
  return settings.localCommand.trim() !== "" || localInstall.installed;
}

async function ensureLocalServer(start: boolean): Promise<boolean> {
  if (!getCloudVoiceProvider(settings.provider).local || !localServerManaged() || !isTauri()) return true;
  if (start && localServer.state !== "ready") setLocalServer({ ...localServer, state: "starting", error: null });
  try {
    const st = await invoke<LocalServerState>("tts_local_server_ensure", {
      command: settings.localCommand,
      url: effectiveLocalUrl(),
      start,
    });
    setLocalServer(st);
    return st.state === "ready";
  } catch (e) {
    setLocalServer({ state: "error", error: shortError(e), managed: false });
    if (start) throw e;
    return false;
  }
}

/** Voix de l'ingénieur sur le serveur local lancé par l'app (choix « Allan », fournisseur Local). */
export function localVoiceSelected(): boolean {
  return settings.enabled && !!getCloudVoiceProvider(settings.provider).local && localServerManaged() && isTauri();
}

/** État de l'installation du pack voix locale. */
export async function refreshLocalInstall(): Promise<LocalInstallState> {
  if (!isTauri()) return localInstall;
  const st = await invoke<LocalInstallState>("tts_local_install_status").catch(() => null);
  if (st) {
    const justInstalled = st.installed && localInstall.installing && !st.installing;
    localInstall = st;
    emit();
    // Installation terminée : le serveur démarre tout de suite (premier chargement du modèle).
    if (justInstalled && getCloudVoiceProvider(settings.provider).local) void ensureLocalServer(true).catch(() => {});
  }
  return localInstall;
}

/** Bouton « Installer la voix locale » : ouvre la fenêtre d'installation. */
export async function installLocalVoice(): Promise<void> {
  localInstall = await invoke<LocalInstallState>("tts_local_install");
  emit();
}

/** Bouton « Démarrer » de la Config. */
export async function startLocalServer(): Promise<void> {
  await ensureLocalServer(true);
}

/** Bouton « Arrêter » : rend la mémoire vidéo tout de suite. */
export async function stopLocalServer(): Promise<void> {
  setLocalServer(await invoke<LocalServerState>("tts_local_server_stop"));
}

/** Relit l'état (arrêt pour inactivité côté Rust) : appelé régulièrement par la Config. */
export async function refreshLocalServer(): Promise<void> {
  if (!isTauri()) return;
  const st = await invoke<LocalServerState>("tts_local_server_status").catch(() => null);
  // Un démarrage en cours côté front n'est pas écrasé par un « arrêté » transitoire.
  if (st && !(localServer.state === "starting" && st.state === "off")) setLocalServer(st);
}

// ── Consommation ─────────────────────────────────────────────────────────────

let usageTimer: ReturnType<typeof setTimeout> | null = null;

function bumpUsage(patch: Partial<Omit<CloudVoiceUsage, "month">>) {
  if (usage.month !== month()) usage = freshUsage();
  usage = {
    ...usage,
    chars: usage.chars + (patch.chars ?? 0),
    requests: usage.requests + (patch.requests ?? 0),
    cacheHits: usage.cacheHits + (patch.cacheHits ?? 0),
    fallbacks: usage.fallbacks + (patch.fallbacks ?? 0),
  };
  emit();
  if (!usageTimer) {
    usageTimer = setTimeout(() => {
      usageTimer = null;
      config.set("voice_cloud_usage", JSON.stringify(usage)).catch(() => {});
    }, 5000);
  }
}

/** Piper a parlé à la place de la voix en ligne (appelé par `voice.ts`). */
export function noteCloudFallback() {
  bumpUsage({ fallbacks: 1 });
}

// ── Synthèse ─────────────────────────────────────────────────────────────────

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Clé du cache disque d'une phrase fixe : fournisseur, modèle, voix, langue,
 * vitesse et texte. Changer l'un d'eux donne une autre clé — l'ancien audio
 * n'est plus jamais relu (« Vider le cache » libère la place).
 */
function cacheKeyFor(text: string, lang: string, rate: number): Promise<string> {
  return cloudPhraseKey(settings.provider, effectiveModel(), effectiveVoice(lang), lang, rate, text);
}

/**
 * Empreinte d'une phrase rendue (nom du fichier audio) : la même formule sert au
 * cache de la voix en ligne et au paquet de voix préparée (`voicePack.ts`,
 * `scripts/voice-pack`) — un fichier du cache est donc reprenable tel quel.
 */
export function cloudPhraseKey(
  provider: string,
  model: string,
  voice: string,
  lang: string,
  rate: number,
  text: string,
): Promise<string> {
  return sha256Hex(`${provider}|${model}|${voice}|${lang}|${rate}|${text}`);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Erreur affichée quand le serveur local n'est pas démarré (repli sur Piper). */
function localServerOffMessage(): string {
  return "serveur de voix local arrêté";
}

/** Message d'erreur court, sans la clé (le Rust n'inclut jamais la requête). */
function shortError(e: unknown): string {
  const s = typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e);
  return s.length > 160 ? `${s.slice(0, 160)}…` : s;
}

/**
 * Synthétise `text` en ligne. Renvoie le fichier audio (à décoder par Web Audio)
 * ou `null` en cas d'échec — l'appelant parle alors avec Piper.
 * `cacheable` : phrase fixe → cache disque (gratuite et instantanée ensuite).
 * `test` : bouton « Tester » (délai long, ignore la pause, remonte l'erreur).
 * `prep` : « Préparer la voix » — ses échecs ne mettent pas la voix en pause
 * (la préparation compte les siens et s'arrête elle-même).
 */
export async function cloudSynth(
  text: string,
  lang: string,
  rate: number,
  opts: { cacheable: boolean; test?: boolean; prep?: boolean; patient?: boolean; timeoutMs?: number },
): Promise<ArrayBuffer | null> {
  if (!opts.test && !(opts.prep ? cloudVoiceOn() : cloudVoiceReady())) return null;
  const provider = getCloudVoiceProvider(settings.provider);
  const model = effectiveModel();
  const voice = effectiveVoice(lang);
  const req = provider.build({ text, lang, model, voice, rate, key: apiKey, base: effectiveLocalUrl() });
  const cacheKey = opts.cacheable ? await cacheKeyFor(text, lang, rate) : undefined;
  try {
    // Serveur local lancé à la demande : « Tester » et « Préparer la voix » le
    // démarrent ; en course, une phrase absente du cache repasse sur Piper s'il est arrêté.
    if (!cacheKey || opts.test || opts.prep || opts.patient) {
      const start = !!(opts.test || opts.prep || opts.patient);
      if (!(await ensureLocalServer(start))) throw new Error(localServerOffMessage());
    }
    const res = await invoke<{ audio: string; cached: boolean }>("tts_cloud_synthesize", {
      url: req.url,
      headers: req.headers,
      body: req.body,
      cacheKey,
      timeoutMs: opts.timeoutMs ?? (opts.patient ? PATIENT_TIMEOUT_MS : opts.test ? 15000 : RADIO_TIMEOUT_MS),
    });
    if (res.cached) bumpUsage({ cacheHits: 1 });
    else bumpUsage({ chars: text.length, requests: 1 });
    failures = 0;
    if (lastError) {
      lastError = "";
      emit();
    }
    const bytes = base64ToArrayBuffer(res.audio);
    return provider.decodeAudio ? provider.decodeAudio(bytes) : bytes;
  } catch (e) {
    lastError = shortError(e);
    if (!opts.prep) failures += 1;
    if (!opts.test && !opts.prep && failures >= FAIL_LIMIT) {
      pausedUntil = Date.now() + PAUSE_MS;
      failures = 0;
    }
    emit();
    if (opts.test) throw new Error(lastError);
    return null;
  }
}

/** Relit une phrase présente dans le cache disque (le Rust ne touche pas au réseau). */
async function readCached(text: string, lang: string, rate: number, cacheKey: string): Promise<ArrayBuffer> {
  const provider = getCloudVoiceProvider(settings.provider);
  const req = provider.build({
    text,
    lang,
    model: effectiveModel(),
    voice: effectiveVoice(lang),
    rate,
    key: apiKey,
    base: effectiveLocalUrl(),
  });
  const res = await invoke<{ audio: string; cached: boolean }>("tts_cloud_synthesize", {
    url: req.url,
    headers: req.headers,
    body: req.body,
    cacheKey,
    timeoutMs: RADIO_TIMEOUT_MS,
  });
  if (!res.cached) bumpUsage({ chars: text.length, requests: 1 }); // effacée entre-temps
  const bytes = base64ToArrayBuffer(res.audio);
  return provider.decodeAudio ? provider.decodeAudio(bytes) : bytes;
}

/**
 * Phrase déjà prête dans le cache disque (« Préparer la voix » ou déjà dite) :
 * fichier audio, ou `null` si absente. **Aucune requête** au fournisseur — sert
 * aux phrases urgentes, qui ne doivent jamais attendre le réseau.
 */
export async function cloudCachedAudio(
  text: string,
  lang: string,
  rate: number,
  opts?: { count?: boolean },
): Promise<ArrayBuffer | null> {
  const all = await cloudCachedAudioMany([text], lang, rate, opts);
  return all ? all[0] : null;
}

/**
 * Plusieurs phrases du cache disque d'un coup (morceaux d'une annonce chiffrée) :
 * toutes, dans l'ordre, ou `null` s'il en manque une — vérifié **avant** de rien
 * relire, et sans jamais interroger le fournisseur. Compte un seul « servi par le
 * cache » (`count: false` : écoute du banc, hors consommation de course).
 */
export async function cloudCachedAudioMany(
  texts: string[],
  lang: string,
  rate: number,
  opts?: { count?: boolean },
): Promise<ArrayBuffer[] | null> {
  if (!cloudVoiceOn() || texts.length === 0) return null;
  try {
    const keys = await Promise.all(texts.map((t) => cacheKeyFor(t, lang, rate)));
    const missing = await invoke<string[]>("tts_cloud_cache_missing", { keys });
    if (missing.length) return null;
    const audio = await Promise.all(texts.map((t, i) => readCached(t, lang, rate, keys[i])));
    if (opts?.count !== false) bumpUsage({ cacheHits: 1 });
    return audio;
  } catch {
    return null;
  }
}

/**
 * Phrases absentes du cache disque de la voix en ligne actuelle (banc d'écoute) :
 * toutes hors application de bureau. Local uniquement, aucune requête.
 */
export async function cloudCacheMissing(texts: string[], lang: string, rate: number): Promise<string[]> {
  if (!isTauri() || texts.length === 0) return [...texts];
  const keys = await Promise.all(texts.map((t) => cacheKeyFor(t, lang, rate)));
  const absent = new Set(await invoke<string[]>("tts_cloud_cache_missing", { keys }));
  return texts.filter((_, i) => absent.has(keys[i]));
}

/** Vide le cache disque des phrases fixes. Renvoie le nombre de fichiers supprimés. */
export async function clearCloudVoiceCache(): Promise<number> {
  const n = await invoke<number>("tts_cloud_cache_clear");
  prep = null;
  emit();
  return n;
}

// ── « Préparer la voix » : phrases fixes générées d'avance ───────────────────

/** Ce que coûterait la préparation, calculé sans rien envoyer. */
export interface CloudPrepPlan {
  /** Identité du rendu (fournisseur, modèle, voix, langue, vitesse) : périmé si elle change. */
  tag: string;
  lang: string;
  rate: number;
  /** Phrases fixes de la langue (toutes variantes). */
  total: number;
  /** Phrases absentes du cache disque : les seules envoyées. */
  missing: string[];
  /** Caractères facturables (phrases absentes). */
  chars: number;
}

export type CloudPrepOutcome = "done" | "cancelled" | "paused" | "changed";

export interface CloudPrepState {
  running: boolean;
  tag: string;
  done: number;
  /** Phrases à générer (absentes du cache) : seules celles-ci sont envoyées. */
  total: number;
  /** Déjà dans le cache au lancement : jamais renvoyées (reprise d'une préparation). */
  ready: number;
  failed: number;
  outcome: CloudPrepOutcome | null;
}

/** Délai d'une phrase pendant la préparation (hors course : on peut attendre). */
const PREP_TIMEOUT_MS = 30000;
/** Requêtes simultanées pendant la préparation (reste sous les limites de débit courantes). */
const PREP_CONCURRENCY = 3;
/** Attente avant de retenter une phrase ratée pendant la préparation. */
const PREP_RETRY_MS = 3000;

function setPrep(next: CloudPrepState | null) {
  prep = next;
  emit();
}

/** Identité d'une préparation : la voix en ligne (`cloudVoiceTag`) + langue + vitesse. */
export function cloudPrepTag(lang: string, rate: number): string {
  return `${cloudVoiceTag(lang)}|${lang}|${rate}`;
}

/**
 * Prépare le devis : quelles phrases manquent au cache disque pour la voix en
 * ligne actuelle. Local uniquement (aucune requête au fournisseur).
 */
export async function planCloudPrep(texts: string[], lang: string, rate: number): Promise<CloudPrepPlan> {
  const tag = cloudPrepTag(lang, rate);
  const keys = await Promise.all(texts.map((t) => cacheKeyFor(t, lang, rate)));
  const absent = new Set(await invoke<string[]>("tts_cloud_cache_missing", { keys }));
  const missing = texts.filter((_, i) => absent.has(keys[i]));
  return { tag, lang, rate, total: texts.length, missing, chars: missing.reduce((n, t) => n + t.length, 0) };
}

/** Arrête la préparation en cours après la phrase en vol. */
export function cancelCloudPrep() {
  prepCancel = true;
}

/**
 * Génère une à une les phrases absentes du cache (lancé par un clic). S'arrête
 * sur annulation, sur la pause après échecs (réseau, quota : inutile d'insister)
 * ou si fournisseur, modèle, voix, langue ou vitesse changent en route (la
 * suite serait rangée sous une autre voix que celle du devis affiché).
 * `freeLocalAlerts` (bouton « Préparer la voix ») : coupe « Alertes en voix locale »
 * si tout a été généré sans échec.
 */
export async function runCloudPrep(plan: CloudPrepPlan, opts?: { freeLocalAlerts?: boolean }): Promise<CloudPrepOutcome> {
  if (prep?.running) return "cancelled";
  prepCancel = false;
  let state: CloudPrepState = {
    running: true,
    tag: plan.tag,
    done: 0,
    total: plan.missing.length,
    ready: plan.total - plan.missing.length,
    failed: 0,
    outcome: null,
  };
  setPrep(state);
  let outcome: CloudPrepOutcome = "done";
  let next = 0;
  // Au premier échec (fournisseur lent ou limite de débit), on repasse à une seule
  // requête à la fois et chaque phrase ratée est retentée une fois après 3 s :
  // un ralentissement passager n'arrête plus la préparation.
  let slow = false;
  let streak = 0;
  // Quelques requêtes en parallèle : les morceaux des annonces chiffrées se comptent
  // par centaines, une à une la préparation durerait plusieurs minutes.
  const worker = async (index: number) => {
    while (next < plan.missing.length) {
      if (slow && index > 0) return;
      if (prepCancel) outcome = "cancelled";
      else if (cloudPrepTag(plan.lang, plan.rate) !== plan.tag) outcome = "changed";
      else if (!cloudVoiceOn()) outcome = "cancelled"; // désactivée ou clé retirée en route
      if (outcome !== "done") return;
      const text = plan.missing[next++];
      const synth = () =>
        cloudSynth(text, plan.lang, plan.rate, { cacheable: true, prep: true, timeoutMs: PREP_TIMEOUT_MS });
      let audio = await synth();
      if (!audio && !prepCancel) {
        slow = true;
        await new Promise((r) => setTimeout(r, PREP_RETRY_MS));
        audio = await synth();
      }
      // Deux phrases ratées d'affilée malgré le nouvel essai : réseau coupé ou
      // quota épuisé, inutile d'insister (relancer reprend où on s'est arrêté).
      streak = audio ? 0 : streak + 1;
      if (streak >= FAIL_LIMIT) outcome = "paused";
      state = { ...state, done: state.done + 1, failed: state.failed + (audio ? 0 : 1) };
      setPrep(state);
    }
  };
  await Promise.all(Array.from({ length: PREP_CONCURRENCY }, (_, i) => worker(i)));

  setPrep({ ...state, running: false, outcome });
  if (opts?.freeLocalAlerts && settings.alertsLocal && prepFreesLocalAlerts(outcome, state.done, state.failed)) {
    await updateCloudVoice({ alertsLocal: false });
  }
  return outcome;
}

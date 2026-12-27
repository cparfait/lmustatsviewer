/**
 * Circuits non officiels (D-64) : catalogue des mods connus et appels au backend
 * (`commands/track_mods.rs`). La page ne transmet jamais de chemin : le dossier du jeu
 * vient de la config, celui du mod de la boîte ouverte par Rust.
 */

import { invoke } from "@tauri-apps/api/core";

export interface TrackModInfo {
  id: string;
  name: string;
  author: string;
  version: string;
  /** Version du jeu visée, format `Core/Version.txt` (`1.4200`). */
  targetGameVersion: string;
  url: string;
  /** Mots cherchés dans le nom du dossier de circuit. */
  match: string[];
  /** Dossier sous `Installed/Locations` et version de sa fiche `.mft` (dernière publication), vides si inconnus. */
  circuitFolder?: string;
  circuitVersion?: string;
}

/** Circuit non officiel trouvé dans le jeu (scan de `Installed/Locations`). */
export interface InstalledTrack {
  folder: string;
  name: string;
  author: string;
  version: string;
  /** Installé par l'app (mod actif). */
  byApp: boolean;
}

export interface ModFile {
  name: string;
  original: string;
  modded: string;
}

export interface ActiveMod {
  id: string;
  name: string;
  version: string;
  targetGameVersion: string;
  locations: string[];
  files: ModFile[];
  gameVersion: string;
  buildId: string;
  installedAt: number;
}

export interface ModCandidate {
  folder: string;
  locations: string[];
  mas: string[];
  ignored: string[];
  ignoredCount: number;
  sizeMb: number;
}

export interface TrackModsStatus {
  lmuPathOk: boolean;
  gameVersion: string | null;
  buildId: string | null;
  gameRunning: boolean;
  active: ActiveMod | null;
  files: "official" | "mod" | "replaced";
  gameUpdated: boolean;
  /** Jeu 1.5+ : il vérifie ses fichiers au démarrage, activation refusée (D-64 §15). */
  blocked: boolean;
  /** Dernier mod installé, pour le remettre d'un clic. */
  last: LastModInfo | null;
  /** Mods déjà installés une fois, le plus récent en tête : changement de circuit d'un clic. */
  library: LastModInfo[];
  unofficial: InstalledTrack[];
  /** Sauvegardes laissées par les scripts des mods (`LMU_Mod_Backup/<circuit>`). */
  modBackups: string[];
}

export interface LastModInfo {
  id: string;
  name: string;
  version: string;
  targetGameVersion: string;
  /** Son dossier est-il toujours là ? */
  available: boolean;
}

/** Dossier d'attente des circuits (D-64 §12-13). */
export interface StagingInfo {
  path: string;
  /** Mémorisé (choisi ou déjà utilisé) : affiché avec les autres chemins. */
  saved: boolean;
  /** Sur le disque du jeu : activation instantanée. */
  sameDrive: boolean;
}

/** Surveillance du lancement (D-64 §14). */
export interface LaunchWatch {
  running: boolean;
  /** Nom du circuit modé actif. */
  active: string | null;
  /** Jeu lancé par l'app il y a moins de 3 minutes. */
  byApp: boolean;
}

export type RestoreOutcome = "restored" | "replaced" | "verify_steam" | "none";

export const trackMods = {
  status: () => invoke<TrackModsStatus>("track_mods_status"),
  pick: () => invoke<ModCandidate | null>("track_mods_pick"),
  /** Choisit un `.zip` de mod et en extrait les fichiers utiles à côté de l'archive. */
  importZip: () => invoke<ModCandidate | null>("track_mods_import_zip"),
  staging: () => invoke<StagingInfo>("track_mods_staging"),
  watch: () => invoke<LaunchWatch>("track_mods_watch"),
  /** Boîte de choix ouverte par Rust ; mémorise le dossier. */
  pickStaging: () => invoke<StagingInfo | null>("track_mods_pick_staging"),
  install: (meta: Pick<ActiveMod, "id" | "name" | "version" | "targetGameVersion">) =>
    invoke<ActiveMod>("track_mods_install", { meta }),
  restore: () => invoke<RestoreOutcome>("track_mods_restore"),
  reinstall: () => invoke<ActiveMod>("track_mods_reinstall"),
  /** Installe un mod de la bibliothèque, à la place de celui en place s'il y en a un. */
  switchTo: (id: string) => invoke<ActiveMod>("track_mods_switch", { id }),
  /** Supprime un circuit de la bibliothèque (refusé s'il est actif) : dossier rangé effacé, sinon oublié. */
  remove: (id: string) => invoke<"deleted" | "forgotten">("track_mods_delete", { id }),
};

type T = (key: string, opts?: Record<string, unknown>) => string;

/** Message d'erreur traduit d'un code du backend. */
export function errorText(t: T, e: unknown): string {
  const { key, arg } = errorKey(e);
  return t(key, { name: arg });
}

/** Toast du retour au mode officiel. */
export function restoreMessage(t: T, r: RestoreOutcome): { text: string; ok: boolean } | null {
  if (r === "restored") return { text: t("trackMods.restored"), ok: true };
  if (r === "replaced") return { text: t("trackMods.restoredReplaced"), ok: false };
  if (r === "verify_steam") return { text: t("trackMods.restoredVerify"), ok: false };
  return null;
}

/** Date du dernier relevé des versions publiées (`checkedAt` du catalogue), vide si inconnue. */
let catalogCheckedAt = "";
export function trackModCatalogCheckedAt(): string {
  return catalogCheckedAt;
}

export async function loadTrackModCatalog(): Promise<TrackModInfo[]> {
  const resp = await fetch("/data/track-mods.json");
  if (!resp.ok) return [];
  const data = (await resp.json()) as { mods?: TrackModInfo[]; checkedAt?: string };
  catalogCheckedAt = data.checkedAt ?? "";
  return data.mods ?? [];
}

/** `0.1` < `0.10` < `1.01` : comparaison nombre par nombre. Négatif si `a` est plus ancienne. */
export function compareModVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = b.replace(/^v/i, "").split(/[^0-9]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// ── Préférences de la section (D-67) : interrupteur, repli, fenêtre d'explication vue ──
const ENABLED_KEY = "lmusv.trackMods.enabled";
const OPEN_KEY = "lmusv.trackMods.open";
const INTRO_KEY = "lmusv.trackMods.introSeen";
/** Évènement émis quand l'interrupteur change (Vue d'ensemble et section se suivent). */
export const TRACK_MODS_ENABLED_EVENT = "lmusv:track-mods-enabled";

function readFlag(key: string): boolean | null {
  try {
    const v = localStorage.getItem(key);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}
function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* stockage indisponible : vaut pour cette visite */
  }
}

/**
 * Section des circuits modés activée ? Jamais choisie : activée seulement si l'app a déjà
 * servi à installer un circuit (ou s'il y en a un dans le jeu). Un circuit actif l'active toujours.
 */
export function trackModsEnabled(st: TrackModsStatus | null): boolean {
  if (st?.active) return true;
  const saved = readFlag(ENABLED_KEY);
  if (saved !== null) return saved;
  return !!st && (st.library.length > 0 || st.unofficial.length > 0);
}
export function setTrackModsEnabled(on: boolean) {
  writeFlag(ENABLED_KEY, on);
  window.dispatchEvent(new Event(TRACK_MODS_ENABLED_EVENT));
}
export const trackModsOpen = () => readFlag(OPEN_KEY) ?? false;
export const setTrackModsOpen = (on: boolean) => writeFlag(OPEN_KEY, on);
export const trackModsIntroSeen = () => readFlag(INTRO_KEY) ?? false;
export const setTrackModsIntroSeen = () => writeFlag(INTRO_KEY, true);

/** `1.4200` → `1.4.2`, `1.5000` → `1.5` (forme de `Core/Version.txt`). */
export function formatGameVersion(v: string | null | undefined): string {
  if (!v) return "?";
  const [major, minor = ""] = v.split(".");
  const digits = minor.replace(/0+$/, "").split("");
  return [major, ...(digits.length ? digits : ["0"])].join(".");
}

/** Le mod vise-t-il cette version du jeu ? `null` si l'une des deux est inconnue. */
export function sameGameVersion(target: string, game: string | null): boolean | null {
  if (!target || !game) return null;
  return formatGameVersion(target) === formatGameVersion(game);
}

/** Mod du catalogue reconnu au nom d'un de ses dossiers de circuit. */
export function matchCatalog(locations: string[], catalog: TrackModInfo[]): TrackModInfo | null {
  const names = locations.map((l) => l.toLowerCase());
  const exact = catalog.find((m) => m.circuitFolder && names.includes(m.circuitFolder.toLowerCase()));
  return exact ?? catalog.find((m) => m.match.some((k) => names.some((n) => n.includes(k.toLowerCase())))) ?? null;
}

/** Circuits posés hors de l'app (script du mod ou copie à la main). */
export function foreignTracks(st: TrackModsStatus | null): InstalledTrack[] {
  return st?.unofficial.filter((u) => !u.byApp) ?? [];
}

/** Code d'erreur du backend → clé i18n (`trackMods.err.*`) et paramètre éventuel. */
export function errorKey(e: unknown): { key: string; arg?: string } {
  const msg = String(e ?? "");
  const known = ["game_running", "mod_active", "no_game_path", "not_a_mod", "no_location", "no_folder", "no_last", "switch_unsafe", "bad_zip", "zip_too_big", "staging_in_game", "game_checks_files"];
  if (known.includes(msg)) return { key: `trackMods.err.${msg}` };
  if (msg.startsWith("location_exists:")) return { key: "trackMods.err.location_exists", arg: msg.slice(16) };
  if (msg.startsWith("zip_dest_exists:")) return { key: "trackMods.err.zip_dest_exists", arg: msg.slice(16) };
  if (msg.startsWith("foreign_mod:")) return { key: "trackMods.err.foreign_mod", arg: msg.slice(12) };
  return { key: "trackMods.err.io", arg: msg.replace(/^io:/, "") };
}

/**
 * Nouvelle version d'un setup : copie du fichier (jamais d'écrasement de l'original),
 * réglages modifiés, lignée notée dans les notes (« <nom> (#id) : … »). Partagé par
 * l'assistant, l'audit IA, les profils et le bilan au box. `applyToWorkingVersion` :
 * une version de travail pas encore roulée est modifiée sur place (pas une version par clic).
 */

import { setups as setupsApi, type SetupEntry } from "@/lib/api";
import { nextVersionName, type SectionPatch } from "@/lib/setupAssistant";
import { changedSinceDriven } from "@/lib/setupStats";

/** Nom de fichier sans extension. */
export function baseName(entry: Pick<SetupEntry, "name">): string {
  return entry.name.replace(/\.svm$/i, "");
}

/** Réglage « Noms de fichiers compatibles avec le jeu » (config `setup_ascii_names`, défaut oui). */
let asciiNames = true;
export function setAsciiSetupNames(on: boolean): void {
  asciiNames = on;
}

const ASCII_SPECIAL: Record<string, string> = {
  æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", ß: "ss", ø: "o", Ø: "O", ł: "l", Ł: "L", đ: "d", Đ: "D", ı: "i",
  "·": "-", "–": "-", "—": "-", "‐": "-", "‑": "-", "−": "-", "’": "'", "‘": "'", "´": "'",
};

/**
 * Nom de fichier en ASCII, comme `ascii_file_name` côté Rust : accents retirés
 * (« é » → « e »), « œ » → « oe », point médian et tirets typographiques → « - »,
 * tout autre caractère non ASCII remplacé par une espace.
 */
export function asciiFileName(name: string): string {
  const out = [...name]
    .map((c) => {
      if (c.charCodeAt(0) < 128) return c;
      if (ASCII_SPECIAL[c]) return ASCII_SPECIAL[c];
      const base = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return base.length > 0 && [...base].every((x) => x.charCodeAt(0) < 128) ? base : " ";
    })
    .join("");
  return out.split(/\s+/).filter(Boolean).join(" ") || "Setup";
}

/** Nom libre pour Windows et pour le jeu (pas de point, pas de caractère interdit ; ASCII si le réglage est actif). */
export function safeSetupName(name: string): string {
  if (asciiNames) name = asciiFileName(name);
  // Caractères de contrôle (code < 32) retirés aussi : interdits dans un nom de fichier.
  const clean = [...name].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  return clean.replace(/[<>:"/\\|?*.]/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 80) || "Setup";
}

/**
 * Crée la version et rend la nouvelle entrée. `name` imposé (profil), sinon la
 * version suivante (« … V3 » → « … V4 »). `lines` s'ajoutent aux notes, après
 * la ligne de lignée.
 */
export async function createSetupVersion(args: {
  entry: SetupEntry;
  patches: SectionPatch[];
  label: string;
  notes: string | null;
  name?: string;
  lines?: string[];
  /** Autre dossier circuit (absent = celui de l'original). */
  circuit?: string;
  /** Type Course / Qualif / Autres (absent = celui de l'original). */
  setupType?: string;
}): Promise<SetupEntry> {
  const { entry, patches, label, notes } = args;
  // Nom libre dans le dossier du circuit (toutes voitures) : un 2ᵉ essai depuis le même
  // setup redonnait « Base V2 », déjà pris, et la création échouait.
  let name = safeSetupName(args.name ?? nextVersionName(baseName(entry)));
  if (!args.name) {
    const taken = new Set(
      (await setupsApi.entries(null, args.circuit ?? entry.circuit).catch(() => [] as SetupEntry[])).map((e) => baseName(e).toLowerCase()),
    );
    for (let i = 0; i < 50 && taken.has(name.toLowerCase()); i++) name = safeSetupName(nextVersionName(name));
  }
  const copy = await setupsApi.duplicate(entry.id, name, args.circuit);
  if (args.setupType && args.setupType !== copy.setup_type) {
    await setupsApi.setType(copy.id, args.setupType);
    copy.setup_type = args.setupType;
  }
  if (patches.length) await setupsApi.update({ id: copy.id, sections: patches });
  const lineage = `${name} (#${entry.id}) : ${label}`;
  const all = [notes?.trim() || "", lineage, ...(args.lines ?? [])].filter(Boolean).join("\n");
  await setupsApi.setNotes(copy.id, all);
  return copy;
}

/** Parent noté dans la lignée : « (#123) : », ou « ← #123 » (notes écrites avant la 1.0.11). */
const PARENT_RX = /(?:←\s*#(\d+)|\(#(\d+)\) :)/g;

/** Identifiant du dernier parent noté, ou null. */
export function parentId(notes: string | null): number | null {
  const last = [...(notes ?? "").matchAll(PARENT_RX)].pop();
  return last ? Number(last[1] ?? last[2]) : null;
}

/** Premier nom libre « <base> » puis « <base> V2 »… parmi des noms déjà pris. */
export function freeName(base: string, taken: string[]): string {
  const set = new Set(taken.map((n) => n.replace(/\.svm$/i, "").toLowerCase()));
  const b = safeSetupName(base);
  if (!set.has(b.toLowerCase())) return b;
  for (let n = 2; n < 100; n++) {
    const c = `${b} V${n}`;
    if (!set.has(c.toLowerCase())) return c;
  }
  return `${b} ${Date.now()}`;
}

/**
 * Version de travail modifiable sur place : créée par l'app depuis un autre setup (ligne
 * de lignée « (#id) » dans ses notes), sans séance liée et pas roulée depuis sa dernière
 * modification. Un setup du jeu, un setup créé à la main ou une version déjà mesurée en
 * piste ne le sont jamais : ils gardent leur valeur de référence.
 */
export async function isWorkingVersion(entry: SetupEntry, notes: string | null): Promise<boolean> {
  if (entry.source !== "app" || entry.linked_session_id != null) return false;
  if (parentId(notes) == null) return false;
  const st = (await setupsApi.stats().catch(() => null))?.find((x) => x.setup_id === entry.id);
  if (st == null) return true;
  return st.last_driven == null || changedSinceDriven(entry.updated_at, st);
}

/**
 * Applique des changements : sur la version de travail elle-même si elle s'y prête
 * (`isWorkingVersion`), la ligne ajoutée aux notes gardant le parent d'origine pour le
 * verdict mesuré ; sinon dans une nouvelle version (`createSetupVersion`).
 */
export async function applyToWorkingVersion(args: {
  entry: SetupEntry;
  patches: SectionPatch[];
  label: string;
  notes: string | null;
  lines?: string[];
}): Promise<{ setup: SetupEntry; reused: boolean }> {
  const { entry, patches, label, notes } = args;
  if (!(await isWorkingVersion(entry, notes))) return { setup: await createSetupVersion(args), reused: false };
  if (patches.length) await setupsApi.update({ id: entry.id, sections: patches });
  const all = [notes?.trim() || "", `${baseName(entry)} : ${label}`, ...(args.lines ?? [])].filter(Boolean).join("\n");
  await setupsApi.setNotes(entry.id, all);
  return { setup: entry, reused: true };
}

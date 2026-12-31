/**
 * Fenêtre « Mise à jour installée » : quelles versions du journal montrer.
 *
 * Module pur (aucun accès au store ni à l'IPC) : la fenêtre lui passe la
 * dernière version vue et la version installée.
 */

import { compareVersions } from "@/lib/utils";
import {
  APP_VERSION,
  CHANGELOG,
  normalizeItem,
  type ChangelogEntry,
  type ChangelogItem,
  type ChangelogSectionKind,
} from "@/lib/changelog";

/** Versions montrées au plus (un pilote qui saute beaucoup de versions voit les plus récentes). */
export const MAX_ENTRIES = 3;
/** Items montrés au moins par version : les mises en avant, complétées par les
 *  premiers items ordinaires (ajouts d'abord) quand il y en a peu. */
export const MAX_PLAIN_ITEMS = 5;
/** Mises en avant montrées au plus par version : la fenêtre reste courte, le reste est compté. */
export const MAX_HIGHLIGHTS = 7;

/** Ordre des types dans le résumé « Et aussi : … ». */
const KIND_ORDER: ChangelogSectionKind[] = ["added", "improved", "changed", "fixed", "removed"];

/** `version` plus récente que `seen` ; la version finale passe après ses bêtas (« 1.0.11 » > « 1.0.11-beta.2 »). */
function isNewer(version: string, seen: string): boolean {
  const base = (v: string) => v.split("-")[0];
  const d = compareVersions(base(version), base(seen));
  if (d !== 0) return d > 0;
  const beta = version.includes("-");
  if (beta !== seen.includes("-")) return !beta;
  return compareVersions(version, seen) > 0;
}

/**
 * Entrées à montrer, de la plus récente à la plus ancienne : celles postérieures à
 * `lastSeen` et jusqu'à la version installée comprise. `lastSeen` vide (installation
 * mise à jour depuis une version sans ce suivi) → la version installée seule.
 *
 * Versions correctives (`patch`, D-98) : montrées seulement au joueur qui n'a rien d'autre à
 * voir (il vient de la version complète qui précède). Les autres voient la version complète
 * telle quelle, sans la corrective par-dessus.
 */
export function pendingEntries(
  lastSeen: string,
  appVersion: string = APP_VERSION,
  changelog: ChangelogEntry[] = CHANGELOG,
): ChangelogEntry[] {
  if (!isUpgrade(lastSeen, appVersion)) return [];
  const recent = (list: ChangelogEntry[]) => [...list].sort((a, b) => compareVersions(b.version, a.version));
  const upTo = changelog.filter((e) => compareVersions(e.version, appVersion) <= 0);
  const fresh = lastSeen
    ? // Bêta : le journal ne connaît que la version finale, remontrée à chaque nouvelle bêta.
      upTo.filter((e) => isNewer(e.version, lastSeen))
    : upTo.filter((e) => compareVersions(e.version, appVersion) === 0);
  const full = fresh.filter((e) => !e.patch);
  if (full.length) return recent(full).slice(0, MAX_ENTRIES);
  if (lastSeen || !fresh.length) return recent(fresh).slice(0, MAX_ENTRIES);
  // Dernière vue inconnue et version corrective installée : la version complète qui la précède.
  const base = recent(upTo.filter((e) => !e.patch))[0];
  return base ? [base] : recent(fresh);
}

/** Vrai si la version installée est plus récente que la dernière vue. */
export function isUpgrade(lastSeen: string, appVersion: string = APP_VERSION): boolean {
  return !lastSeen || isNewer(appVersion, lastSeen);
}

export interface EntryDigest {
  /** Premiers items mis en avant (`featured`), `MAX_HIGHLIGHTS` au plus. */
  highlights: ChangelogItem[];
  /** Premiers items ordinaires, pour compléter jusqu'à `maxPlain` items montrés. */
  plain: ChangelogItem[];
  /** Ce qui n'est pas montré, par type de section. */
  rest: Partial<Record<ChangelogSectionKind, number>>;
}

/**
 * Résumé d'une version pour la fenêtre : les nouveautés mises en avant, complétées
 * par les premiers items ordinaires (dans l'ordre ajouts, améliorations, …) jusqu'à
 * `maxPlain` items montrés ; le reste est compté par type (« 12 corrections »).
 */
export function digestEntry(entry: ChangelogEntry, maxPlain = MAX_PLAIN_ITEMS): EntryDigest {
  const highlights: ChangelogItem[] = [];
  for (const s of entry.sections)
    for (const it of s.items) if (normalizeItem(it).featured && highlights.length < MAX_HIGHLIGHTS) highlights.push(it);

  const shown = new Set<ChangelogItem>(highlights);
  const plain: ChangelogItem[] = [];
  const ordered = [...entry.sections].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  for (const s of ordered)
    for (const it of s.items)
      if (highlights.length + plain.length < maxPlain && !shown.has(it)) {
        plain.push(it);
        shown.add(it);
      }

  const rest: Partial<Record<ChangelogSectionKind, number>> = {};
  for (const s of ordered) {
    const n = s.items.filter((it) => !shown.has(it)).length;
    if (n) rest[s.kind] = (rest[s.kind] ?? 0) + n;
  }
  return { highlights, plain, rest };
}

/**
 * Résumé d'une version corrective (`patch`, D-98) : ses quelques ajouts et ses lignes marquées
 * `featured`, toutes ses corrections, le reste compté par type.
 */
export function fixesDigest(entry: ChangelogEntry): {
  added: ChangelogItem[];
  fixes: ChangelogItem[];
  rest: EntryDigest["rest"];
} {
  const added: ChangelogItem[] = [];
  const fixes: ChangelogItem[] = [];
  const rest: EntryDigest["rest"] = {};
  for (const kind of KIND_ORDER)
    for (const s of entry.sections.filter((x) => x.kind === kind)) {
      if (kind === "fixed") fixes.push(...s.items);
      else if (kind === "added") added.push(...s.items);
      else {
        const lit = s.items.filter((it) => normalizeItem(it).featured);
        added.push(...lit);
        const n = s.items.length - lit.length;
        if (n) rest[kind] = (rest[kind] ?? 0) + n;
      }
    }
  return { added, fixes, rest };
}

/**
 * Ce qui s'ouvre après une mise à jour, une fois la fenêtre des nouveautés fermée : le choix de
 * l'ingénieur s'il n'a jamais été proposé, l'invitation au partage (D-88), puis la visite guidée
 * (D-83, point 10). Même suite à la fin du premier lancement, sans le choix déjà fait. Rien tant que
 * les nouveautés sont dues ou à l'écran, ou que le joueur lit le journal complet.
 */
export function afterUpdateStep(o: {
  upgradeDue: boolean;
  whatsNewOpen: boolean;
  readingLog: boolean;
  pickDue: boolean;
  tourOpen: boolean;
  tourPending: boolean;
  /** Invitation au partage : réponse donnée, ou rien à proposer. */
  shareSettled: boolean;
}): "pick" | "share" | "tour" | null {
  if (o.upgradeDue || o.whatsNewOpen || o.readingLog || o.tourOpen) return null;
  if (o.pickDue) return "pick";
  if (!o.tourPending) return null;
  return o.shareSettled ? "tour" : "share";
}

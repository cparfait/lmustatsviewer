/**
 * Présentation partagée du journal des versions (page Notes de version et fenêtre
 * « Mise à jour installée ») : icône et couleur par type de section, et découpe
 * « Titre : description » d'une nouveauté mise en avant.
 */

import { normalizeItem, pickLang, type ChangelogEntry, type ChangelogItem, type ChangelogSectionKind } from "@/lib/changelog";

export const SECTION_META: Record<ChangelogSectionKind, { icon: string; color: string }> = {
  added: { icon: "✅", color: "text-success" },
  improved: { icon: "⬆️", color: "text-sky-400" },
  fixed: { icon: "🐛", color: "text-yellow-500" },
  changed: { icon: "♻️", color: "text-purple" },
  removed: { icon: "🗑️", color: "text-destructive" },
};

/** Ponctuation après le titre en gras : espace avant les deux-points en français seulement. */
export function leadSep(lang: string): string {
  return lang.slice(0, 2).toLowerCase() === "fr" ? " : " : ": ";
}

/** Sépare un libellé « Titre : description » pour mettre le titre en gras. */
export function splitLead(text: string): { lead: string | null; rest: string } {
  const idx = text.search(/[:：]/);
  if (idx <= 0 || idx > 40) return { lead: null, rest: text };
  return { lead: text.slice(0, idx).trimEnd(), rest: text.slice(idx + 1).trim() };
}

/** Au-delà, une nouveauté est repliée : titre visible, détail au clic. */
export const ITEM_TITLE_MAX = 90;
/** Longueur maxi d'un sujet en tête (« Télémétrie : … »). */
const LEAD_MAX = 40;

function cutTitle(full: string): { title: string; body: string } {
  if (full.length <= ITEM_TITLE_MAX) return { title: full, body: "" };
  const head = full.slice(0, ITEM_TITLE_MAX + 1);
  const cuts: { at: number; skip: number }[] = [];
  const colon = head.search(/\s?[:：]\s/);
  if (colon >= 0) cuts.push({ at: colon, skip: head.slice(colon).match(/^\s?[:：]\s/)![0].length });
  const paren = head.indexOf(" (");
  if (paren >= 0) cuts.push({ at: paren, skip: 1 });
  const dash = head.indexOf(" — ");
  if (dash >= 0) cuts.push({ at: dash, skip: 3 });
  const semi = head.indexOf(" ; ") >= 0 ? head.indexOf(" ; ") : head.indexOf("; ");
  if (semi >= 0) cuts.push({ at: semi, skip: head.startsWith(" ; ", semi) ? 3 : 2 });
  const stop = head.search(/[.!?]\s/);
  if (stop >= 0) cuts.push({ at: stop, skip: 2 });
  const cut = cuts.filter((c) => c.at >= 8).sort((a, b) => a.at - b.at)[0];
  if (!cut) {
    const space = head.lastIndexOf(" ");
    return { title: `${head.slice(0, space > 20 ? space : ITEM_TITLE_MAX).trimEnd()}…`, body: full };
  }
  const body = full.slice(cut.at + cut.skip).trim();
  return { title: full.slice(0, cut.at).trimEnd(), body: body.charAt(0).toUpperCase() + body.slice(1) };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Découpe une nouveauté pour un journal qui se parcourt : sujet en tête
 * (« Télémétrie : … », facultatif), titre court, détail.
 * Le titre s'arrête au premier « : », « ( », « — », « ; » ou fin de phrase des
 * `ITEM_TITLE_MAX` premiers caractères ; sinon au dernier mot qui tient, et le
 * détail reprend alors le texte entier. Un texte court reste d'un seul tenant.
 */
export function splitItem(text: string): { lead: string | null; title: string; body: string } {
  const full = text.trim();
  const { lead, rest } = splitLead(full);
  if (lead && lead.length <= LEAD_MAX && rest) {
    const { title, body } = cutTitle(cap(rest));
    return { lead, title, body };
  }
  return { lead: null, ...cutTitle(full) };
}

/** En dessous, la première phrase d'un détail est trop courte pour suffire : on en garde deux. */
const SHORT_MIN = 40;

/**
 * L'essentiel d'un détail : sa première phrase (deux si la première est très
 * courte). Le reste — chiffres, cas particuliers, précisions — n'est montré que
 * sur demande. `rest` vide quand le détail tient déjà en une phrase.
 */
export function shortDetail(body: string): { short: string; rest: string } {
  const text = body.trim();
  const ends: number[] = [];
  const rx = /[.!?…](?=\s+[A-ZÀ-ÖØ-Þ«“"(])/g;
  for (let m = rx.exec(text); m && ends.length < 2; m = rx.exec(text)) ends.push(m.index + 1);
  if (ends.length === 0) return { short: text, rest: "" };
  const cut = ends[0] < SHORT_MIN && ends[1] ? ends[1] : ends[0];
  return { short: text.slice(0, cut), rest: text.slice(cut).trim() };
}

/** Thèmes du journal, dans l'ordre d'affichage. */
export const CHANGELOG_THEMES = [
  "engineer",
  "voice",
  "coach",
  "telemetry",
  "strategy",
  "setups",
  "overlays",
  "tablet",
  "community",
  "sessions",
  "app",
] as const;
export type ChangelogTheme = (typeof CHANGELOG_THEMES)[number];

/**
 * Mots-clés par thème, cherchés dans le texte ANGLAIS (toujours présent) : le
 * classement ne dépend pas de la langue affichée. Le premier thème qui reconnaît
 * le titre gagne ; à défaut on cherche dans le texte entier ; sinon « app ».
 */
const THEME_RULES: [ChangelogTheme, RegExp][] = [
  ["engineer", /talk(ing)? to the (race )?engineer|pit stop by voice|voice questions|engineer's microphone|test the engineer|race engineer,|engineer calls|dictation|radio|lap-time markers|saving a race/],
  ["coach", /\bcoach\b|debrief|braking beeps|voice notes|ollama|openrouter|ai (model|provider|settings)/],
  ["telemetry", /telemetr|analysis options/],
  ["tablet", /tablet|race control/],
  ["overlays", /overlay|widget/],
  ["setups", /setup|workshop/],
  ["strategy", /strateg|stint|pit[- ]exit|pit menu|rival|tyre calls|brake pad|energy|fuel|multiplier/],
  ["community", /leaderboard|ranking|website|community|steam sign-in|shared/],
  ["voice", /voice|piper|neural|speech engine|audio|listening bench/],
  ["engineer", /engineer|call|announcement|spotter|wake word|microphone|push-to-talk|speech recognition|flag|penalt|safety car|puncture|lock-up|track limits|track welcome|urgent|damage|traffic|limiter|brake (overheating|temperature)|first name/],
  ["sessions", /session|incident|profile|filter|record|purple sector|\bmap\b|class order|multi-class|results|regularity|\blive\b/],
];
/** Sujets propres à l'application elle-même : cherchés dans le titre seulement. */
const APP_RULE = /database|settings|config|guided tour|first launch|theme|release notes|update|diagnostic|keyboard|launch animation|pc check|tools|top bar|help|game data|data read|new installs/;

export function itemTheme(item: ChangelogItem): ChangelogTheme {
  const norm = normalizeItem(item);
  if (typeof item === "object" && "theme" in item && item.theme) return item.theme as ChangelogTheme;
  const en = pickLang(norm.text, "en").toLowerCase();
  const sp = splitItem(en);
  // Le sujet annoncé en tête fait foi, puis le titre, puis le texte entier.
  for (const hay of [sp.lead, sp.title]) {
    if (!hay) continue;
    for (const [theme, rx] of THEME_RULES) if (rx.test(hay)) return theme;
    if (APP_RULE.test(hay)) return "app";
  }
  for (const [theme, rx] of THEME_RULES) if (rx.test(en)) return theme;
  return "app";
}

/**
 * Taille maxi d'une version depuis la 1.0.0 (D-89), vérifiée par la suite « nouveautés » :
 * seuls les points importants y figurent, le reste va dans le journal technique.
 */
export const CHANGELOG_LIMITS = { perVersion: 22, perTheme: 4, itemChars: 200, introChars: 200, introFrom: 5 } as const;

/** Ordre des types à l'intérieur d'un thème. */
export const KIND_ORDER: ChangelogSectionKind[] = ["added", "improved", "changed", "fixed", "removed"];

export interface ThemeGroup {
  theme: ChangelogTheme;
  items: { item: ChangelogItem; kind: ChangelogSectionKind }[];
}

/** Nouveautés d'une version regroupées par thème (ordre des thèmes, puis ordre du journal). */
export function groupByTheme(entry: ChangelogEntry): ThemeGroup[] {
  const map = new Map<ChangelogTheme, ThemeGroup["items"]>();
  for (const section of entry.sections) {
    for (const item of section.items) {
      const theme = itemTheme(item);
      if (!map.has(theme)) map.set(theme, []);
      map.get(theme)!.push({ item, kind: section.kind });
    }
  }
  return CHANGELOG_THEMES.filter((th) => map.has(th)).map((theme) => ({ theme, items: map.get(theme)! }));
}

// Référencement du site public : liens canonique / hreflang, robots.txt, sitemap.xml.
// Seul ce qui découle de l'adresse est produit ici. Les textes (titre, description)
// vivent dans le dictionnaire du site (`site/assets/site.js`, `site/assets/js/i18n.js`).

/** Langues du site : même liste que `site/assets/boot.js` (anglais par défaut). */
export const SITE_LANGS = ["en", "fr", "es", "de", "it", "pt", "pl", "ru", "nl"] as const;

/**
 * Pages indexables et paramètres qui définissent leur contenu. Les autres paramètres
 * (filtres voiture, version, aides…) ne changent qu'une vue : ils sortent du canonique.
 */
const INDEXED_PAGES: Record<string, { canonicalPath: string; identity: string[] }> = {
  "/": { canonicalPath: "/", identity: [] },
  "/index.html": { canonicalPath: "/", identity: [] },
  "/classements.html": { canonicalPath: "/classements.html", identity: [] },
  "/changelog.html": { canonicalPath: "/changelog.html", identity: [] },
  "/setups.html": { canonicalPath: "/setups.html", identity: [] },
  "/livrees.html": { canonicalPath: "/livrees.html", identity: [] },
  "/combo.html": { canonicalPath: "/combo.html", identity: ["track", "course", "class"] },
  "/pilote.html": { canonicalPath: "/pilote.html", identity: ["tag"] },
};

/** Pages fixes listées dans le sitemap (les classements y sont ajoutés un par un). */
const SITEMAP_PAGES = ["/", "/classements.html", "/setups.html", "/livrees.html", "/changelog.html"];

export function isIndexedPage(path: string): boolean {
  return path in INDEXED_PAGES;
}

// Les caractères de contrôle sont interdits en XML : un seul rendrait tout le sitemap illisible.
const escapeXml = (s: string) =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pageUrl(publicUrl: string, path: string, params: [string, string][], lang?: string): string {
  const q = new URLSearchParams(params);
  if (lang) q.set("lang", lang);
  const s = q.toString();
  return `${publicUrl}${path}${s ? `?${s}` : ""}`;
}

/**
 * Langue de l'adresse SANS `?lang=` pour un robot. `?lang=en` donne la même page : elle désigne
 * donc l'adresse courte comme canonique, sinon Google voit deux pages anglaises en double.
 */
const DEFAULT_LANG = "en";

/** Langue demandée par l'adresse (`?lang=`), anglais si absente ou inconnue. */
export function pageLang(search: URLSearchParams): string {
  const lang = search.get("lang")?.toLowerCase();
  return SITE_LANGS.includes(lang as never) ? lang! : DEFAULT_LANG;
}

/** Adresse d'une page dans une langue : sans `?lang=` pour la langue par défaut. */
const langUrl = (publicUrl: string, path: string, params: [string, string][], lang: string) =>
  pageUrl(publicUrl, path, params, lang === DEFAULT_LANG ? undefined : lang);

/** Variantes d'une page : `x-default` (langue devinée par le navigateur) puis une par langue. */
function alternates(publicUrl: string, path: string, params: [string, string][]) {
  return [
    { hreflang: "x-default", href: pageUrl(publicUrl, path, params) },
    ...SITE_LANGS.map((l) => ({ hreflang: l, href: langUrl(publicUrl, path, params, l) })),
  ];
}

/** Liens `<head>` d'une page indexable, ou `""` pour une page qui ne l'est pas. */
export function seoHeadLinks(publicUrl: string, path: string, search: URLSearchParams): string {
  const page = INDEXED_PAGES[path];
  if (!page) return "";
  const params = page.identity
    .map((k) => [k, search.get(k) ?? ""] as [string, string])
    .filter(([, v]) => v);
  const canonical = langUrl(publicUrl, page.canonicalPath, params, pageLang(search));
  return [
    `<link rel="canonical" href="${escapeXml(canonical)}">`,
    `<meta property="og:url" content="${escapeXml(canonical)}">`,
    ...alternates(publicUrl, page.canonicalPath, params).map(
      (a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${escapeXml(a.href)}">`,
    ),
  ].join("\n");
}

/** Insère les liens juste avant `</head>` (page renvoyée telle quelle sans `</head>`). */
export function injectHead(html: string, links: string): string {
  if (!links) return html;
  const i = html.indexOf("</head>");
  return i < 0 ? html : `${html.slice(0, i)}${links}\n${html.slice(i)}`;
}

/**
 * Lectures publiques de l'API dont les pages ont besoin pour s'afficher. Le contenu des
 * classements (titre compris) arrive par l'API : si Google ne peut pas la lire, toutes les
 * pages combo/pilote rendues sont la même coquille vide et il les fusionne comme doublons.
 * La règle la plus longue l'emporte : ces `Allow` priment sur `Disallow: /api/`.
 */
const ROBOTS_API_READS = ["status", "stats", "combos", "tiers", "cars", "patch", "drivers", "avatar/", "notches", "releases",
  // Page Setups : la liste et ses filtres seulement (`$` = fin d'adresse), ni `mine` ni `item`.
  "setups$", "setups?", "setups/facets"];

/** Textes de titre du site, par langue (lus dans ses dictionnaires, seule source des textes). */
export type MetaTexts = Record<string, Record<string, string>>;

/**
 * Extrait les clés de titre et de description des dictionnaires du site (`assets/site.js`,
 * `assets/js/i18n.js` ; une section `  xx: {` par langue).
 */
export function readMetaTexts(...sources: string[]): MetaTexts {
  const out: MetaTexts = {};
  for (const source of sources) readDictionary(source, out);
  return out;
}

function readDictionary(source: string, out: MetaTexts): void {
  const parts = source.split(/^ {2}([a-z]{2}): \{\r?$/m);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const lang = parts[i];
    if (!SITE_LANGS.includes(lang as never)) continue;
    const texts = (out[lang] ??= {});
    for (const m of parts[i + 1].matchAll(/"(meta\.[A-Za-z]+|cl\.meta[A-Za-z]+|su\.title|su\.lead|lv\.title|lv\.lead)":\s*("(?:[^"\\]|\\.)*")/g)) texts[m[1]] = JSON.parse(m[2]);
  }
}

const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

/** Clés du titre et de la description des pages fixes ; `suffix` : ajouté au titre. */
const PAGE_META: Record<string, { title: string; description: string; suffix?: string }> = {
  "/": { title: "meta.title", description: "meta.description" },
  "/index.html": { title: "meta.title", description: "meta.description" },
  "/classements.html": { title: "meta.lbTitle", description: "meta.lbDesc" },
  "/changelog.html": { title: "cl.metaTitle", description: "cl.metaDescription" },
  "/setups.html": { title: "su.title", description: "su.lead", suffix: " — LMU Stats Viewer" },
  "/livrees.html": { title: "lv.title", description: "lv.lead", suffix: " — LMU Stats Viewer" },
};

/** Titre et description d'une page fixe dans la langue de l'adresse, ou `null` (textes du HTML gardés). */
export function pageMeta(texts: MetaTexts, path: string, search: URLSearchParams): { title: string; description: string } | null {
  const keys = PAGE_META[path];
  const dict = texts[pageLang(search)];
  const title = keys && dict?.[keys.title];
  const description = keys && dict?.[keys.description];
  return title && description ? { title: title + (keys.suffix ?? ""), description } : null;
}

/** Langue annoncée par `<html lang>` : celle de l'adresse, pas celle du fichier. */
export function applyLang(html: string, lang: string): string {
  return html.replace(/(<html\b[^>]*? lang=")[^"]*(")/, (_, a: string, b: string) => `${a}${lang}${b}`);
}

/**
 * Titre et description d'une page combo, comme les écrit `combo.js` (mêmes clés, mêmes
 * variables) : Google les lit dès le HTML, sans attendre le JavaScript. Anglais par défaut.
 */
/** Noms des classes du jeu (même table que `CLASS_LABELS` de `site.js`). */
const SITE_CLASS_LABELS: Record<string, string> = { Hypercar: "Hypercar", Hyper: "Hypercar", LMP2_WEC: "LMP2", "LMP2 WEC": "LMP2", LMP2_ELMS: "LMP2 ELMS", "LMP2 ELMS": "LMP2 ELMS", GT3: "LMGT3", GTE: "LMGTE" };

export function comboMeta(
  texts: MetaTexts,
  search: URLSearchParams,
  /** Mots des circuits de mod (`unofficial` de circuits.json). */
  unofficial: string[] = [],
): { title: string; description: string } | null {
  // Mod qui remplace un circuit du jeu : son nom, pas celui du tracé remplacé (`courseName` de `site.js`).
  const isMod = (s: string) => unofficial.some((w) => s.toLowerCase().includes(w));
  const track = search.get("track") ?? "";
  const asked = search.get("course");
  const course = asked && track.length <= 120 && isMod(track) && !isMod(asked) ? track : asked;
  const cls = search.get("class") ?? "";
  // Mêmes bornes que l'API (`comboQuery`) : au-delà, la page garde son titre générique.
  if (!course || course.length > 120 || cls.length > 32) return null;
  const dict = texts[pageLang(search)] ?? texts.en;
  const all = cls ? "" : "All";
  const title = dict?.[`meta.comboTitle${all}`];
  const description = dict?.[`meta.comboDesc${all}`];
  if (!title || !description) return null;
  const vars = { course, class: SITE_CLASS_LABELS[cls] ?? cls };
  return { title: fill(title, vars), description: fill(description, vars) };
}

/**
 * Remplace `<title>`, la description et leurs équivalents og:* (valeurs échappées ici).
 * Remplacement par FONCTION : les valeurs viennent de l'adresse, et `String.replace`
 * interpréterait leurs `$'`, `` $` `` ou `$&` dans un texte de remplacement.
 */
export function applyMeta(html: string, meta: { title: string; description: string } | null): string {
  if (!meta) return html;
  const t = escapeXml(meta.title);
  const d = escapeXml(meta.description);
  return html
    .replace(/(<title[^>]*>)[^<]*<\/title>/, (_, a: string) => `${a}${t}</title>`)
    .replace(/(<meta name="description"[^>]*? content=")[^"]*(")/, (_, a: string, b: string) => `${a}${d}${b}`)
    .replace(/(<meta property="og:title"[^>]*? content=")[^"]*(")/, (_, a: string, b: string) => `${a}${t}${b}`)
    .replace(/(<meta property="og:description"[^>]*? content=")[^"]*(")/, (_, a: string, b: string) => `${a}${d}${b}`);
}

export function robotsTxt(publicUrl: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    ...ROBOTS_API_READS.map((r) => `Allow: /api/v1/${r}`),
    "Disallow: /packs/",
    "",
    `Sitemap: ${publicUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

export interface SitemapCombo {
  track: string;
  track_course: string;
  car_class: string;
}

/** Sitemap : pages fixes puis un classement par combo circuit × tracé × classe. */
export function sitemapXml(publicUrl: string, combos: SitemapCombo[]): string {
  const seen = new Set<string>();
  const comboParams: [string, string][][] = [];
  for (const c of combos) {
    const params: [string, string][] = [["track", c.track], ["course", c.track_course], ["class", c.car_class]];
    const key = JSON.stringify(params);
    if (seen.has(key)) continue;
    seen.add(key);
    comboParams.push(params);
  }
  const entries = [
    ...SITEMAP_PAGES.map((p) => ({ path: p, params: [] as [string, string][] })),
    ...comboParams.map((params) => ({ path: "/combo.html", params })),
  ];
  const urls = entries.map(({ path, params }) => {
    const links = alternates(publicUrl, path, params)
      .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${escapeXml(a.href)}"/>`)
      .join("\n");
    return `  <url>\n    <loc>${escapeXml(pageUrl(publicUrl, path, params))}</loc>\n${links}\n  </url>`;
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">`,
    ...urls,
    `</urlset>`,
    "",
  ].join("\n");
}


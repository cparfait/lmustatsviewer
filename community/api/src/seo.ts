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
  "/combo.html": { canonicalPath: "/combo.html", identity: ["track", "course", "class"] },
  "/pilote.html": { canonicalPath: "/pilote.html", identity: ["tag"] },
};

/** Pages fixes listées dans le sitemap (les classements y sont ajoutés un par un). */
const SITEMAP_PAGES = ["/", "/classements.html", "/setups.html", "/changelog.html"];

export function isIndexedPage(path: string): boolean {
  return path in INDEXED_PAGES;
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pageUrl(publicUrl: string, path: string, params: [string, string][], lang?: string): string {
  const q = new URLSearchParams(params);
  if (lang) q.set("lang", lang);
  const s = q.toString();
  return `${publicUrl}${path}${s ? `?${s}` : ""}`;
}

/** Variantes d'une page : `x-default` (langue devinée par le navigateur) puis une par langue. */
function alternates(publicUrl: string, path: string, params: [string, string][]) {
  return [
    { hreflang: "x-default", href: pageUrl(publicUrl, path, params) },
    ...SITE_LANGS.map((l) => ({ hreflang: l, href: pageUrl(publicUrl, path, params, l) })),
  ];
}

/** Liens `<head>` d'une page indexable, ou `""` pour une page qui ne l'est pas. */
export function seoHeadLinks(publicUrl: string, path: string, search: URLSearchParams): string {
  const page = INDEXED_PAGES[path];
  if (!page) return "";
  const params = page.identity
    .map((k) => [k, search.get(k) ?? ""] as [string, string])
    .filter(([, v]) => v);
  const lang = search.get("lang")?.toLowerCase();
  const canonical = pageUrl(publicUrl, page.canonicalPath, params, SITE_LANGS.includes(lang as never) ? lang : undefined);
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
const ROBOTS_API_READS = ["status", "stats", "combos", "tiers", "cars", "patch", "drivers", "avatar/", "notches"];

/** Textes `meta.*` du site, par langue (lus dans `site/assets/site.js`, seule source des textes). */
export type MetaTexts = Record<string, Record<string, string>>;

/** Extrait les clés `meta.*` du dictionnaire `I18N` de `site.js` (une section `  xx: {` par langue). */
export function readMetaTexts(siteJs: string): MetaTexts {
  const out: MetaTexts = {};
  const parts = siteJs.split(/^ {2}([a-z]{2}): \{$/m);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const lang = parts[i];
    if (!SITE_LANGS.includes(lang as never)) continue;
    const texts: Record<string, string> = {};
    for (const m of parts[i + 1].matchAll(/"(meta\.[A-Za-z]+)":\s*("(?:[^"\\]|\\.)*")/g)) texts[m[1]] = JSON.parse(m[2]);
    out[lang] = texts;
  }
  return out;
}

const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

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
  const lang = search.get("lang")?.toLowerCase() ?? "";
  const dict = texts[lang] ?? texts.en;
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
    .replace(/<title>[^<]*<\/title>/, () => `<title>${t}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, (_, a: string, b: string) => `${a}${d}${b}`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_, a: string, b: string) => `${a}${t}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (_, a: string, b: string) => `${a}${d}${b}`);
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


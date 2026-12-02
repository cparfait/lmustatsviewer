// Référencement du site public : liens canonique / hreflang, robots.txt, sitemap.xml.
// Seul ce qui découle de l'adresse est produit ici. Les textes (titre, description)
// vivent dans le dictionnaire du site (`site/assets/site.js`, `site/assets/js/i18n.js`).

/** Langues du site : même liste que `site/assets/boot.js` (anglais par défaut). */
export const SITE_LANGS = ["en", "fr", "es", "de", "it"] as const;

/**
 * Pages indexables et paramètres qui définissent leur contenu. Les autres paramètres
 * (filtres voiture, version, aides…) ne changent qu'une vue : ils sortent du canonique.
 */
const INDEXED_PAGES: Record<string, { canonicalPath: string; identity: string[] }> = {
  "/": { canonicalPath: "/", identity: [] },
  "/index.html": { canonicalPath: "/", identity: [] },
  "/classements.html": { canonicalPath: "/classements.html", identity: [] },
  "/changelog.html": { canonicalPath: "/changelog.html", identity: [] },
  "/combo.html": { canonicalPath: "/combo.html", identity: ["track", "course", "class"] },
  "/pilote.html": { canonicalPath: "/pilote.html", identity: ["tag"] },
};

/** Pages fixes listées dans le sitemap (les classements y sont ajoutés un par un). */
const SITEMAP_PAGES = ["/", "/classements.html", "/changelog.html"];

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

export function robotsTxt(publicUrl: string): string {
  return ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /packs/", "", `Sitemap: ${publicUrl}/sitemap.xml`, ""].join("\n");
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


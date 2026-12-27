import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, test } from "node:test";
import { readFileSync } from "node:fs";
import { applyLang, applyMeta, comboMeta, injectHead, isIndexedPage, pageMeta, readMetaTexts, robotsTxt, seoHeadLinks, sitemapXml, SITE_LANGS } from "../src/seo.js";
import { populate, setup } from "./helpers.js";

const URL_ = "https://lmu.example";

describe("seo : liens canonique et hreflang", () => {
  test("pages indexables seulement", () => {
    for (const p of ["/", "/index.html", "/classements.html", "/combo.html", "/pilote.html", "/changelog.html", "/setups.html", "/livrees.html"]) assert.ok(isIndexedPage(p), p);
    for (const p of ["/inconnue.html", "/assets/site.js", "/api/v1/combos"]) assert.ok(!isIndexedPage(p), p);
    assert.equal(seoHeadLinks(URL_, "/inconnue.html", new URLSearchParams()), "");
  });

  test("classements : canonique sans paramètre, une variante par langue et x-default", () => {
    const html = seoHeadLinks(URL_, "/classements.html", new URLSearchParams("sort=az"));
    assert.match(html, /<link rel="canonical" href="https:\/\/lmu\.example\/classements\.html">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/lmu\.example\/classements\.html">/);
    assert.match(html, /hreflang="x-default" href="https:\/\/lmu\.example\/classements\.html"/);
    for (const l of SITE_LANGS.filter((x) => x !== "en")) assert.match(html, new RegExp(`hreflang="${l}" href="https://lmu\\.example/classements\\.html\\?lang=${l}"`));
  });

  test("anglais : l'adresse sans ?lang= est la référence, pas de doublon ?lang=en", () => {
    for (const q of ["", "lang=en", "lang=EN"]) {
      const html = seoHeadLinks(URL_, "/classements.html", new URLSearchParams(q));
      assert.match(html, /rel="canonical" href="https:\/\/lmu\.example\/classements\.html"/, q);
      assert.match(html, /hreflang="en" href="https:\/\/lmu\.example\/classements\.html"/, q);
      assert.doesNotMatch(html, /lang=en"/, q);
    }
    assert.doesNotMatch(sitemapXml(URL_, []), /lang=en"/);
  });

  test("une version linguistique est son propre canonique ; langue inconnue ignorée", () => {
    assert.match(seoHeadLinks(URL_, "/classements.html", new URLSearchParams("lang=FR")), /rel="canonical" href="https:\/\/lmu\.example\/classements\.html\?lang=fr"/);
    assert.match(seoHeadLinks(URL_, "/classements.html", new URLSearchParams("lang=xx")), /rel="canonical" href="https:\/\/lmu\.example\/classements\.html"/);
  });

  test("combo : seuls circuit, tracé et classe restent dans le canonique, échappés", () => {
    const q = new URLSearchParams({ track: "Spa", course: "Spa \"GP\"", class: "GT3", car: "BMW", version: "1.2", lang: "de" });
    const html = seoHeadLinks(URL_, "/combo.html", q);
    assert.match(html, /rel="canonical" href="https:\/\/lmu\.example\/combo\.html\?track=Spa&amp;course=Spa\+%22GP%22&amp;class=GT3&amp;lang=de"/);
    assert.doesNotMatch(html, /car=|version=/);
  });

  test("index.html et / partagent le canonique /", () => {
    assert.match(seoHeadLinks(URL_, "/index.html", new URLSearchParams()), /rel="canonical" href="https:\/\/lmu\.example\/"/);
  });

  test("insertion avant </head>, page sans </head> inchangée", () => {
    assert.equal(injectHead("<head><title>x</title></head><body>", "<link>"), "<head><title>x</title><link>\n</head><body>");
    assert.equal(injectHead("<p>x</p>", "<link>"), "<p>x</p>");
    assert.equal(injectHead("<head></head>", ""), "<head></head>");
  });
});

describe("seo : robots.txt et sitemap.xml", () => {
  test("robots.txt pointe le sitemap et ferme l'API", () => {
    const txt = robotsTxt(URL_);
    assert.match(txt, /^Sitemap: https:\/\/lmu\.example\/sitemap\.xml$/m);
    assert.match(txt, /^Disallow: \/api\/$/m);
    // Lectures publiques ouvertes : sans elles, Google rend des coquilles vides (doublons).
    for (const r of ["combos", "drivers", "tiers", "cars"]) assert.match(txt, new RegExp(`^Allow: /api/v1/${r}$`, "m"));
    assert.doesNotMatch(txt, /Allow: \/api\/v1\/(me|register|steam|rival)/);
    // Page Setups : liste et filtres ouverts, jamais `setups/mine` ni `setups/item`.
    assert.deepEqual(txt.match(/^Allow: \/api\/v1\/setups.*$/gm), ["Allow: /api/v1/setups$", "Allow: /api/v1/setups?", "Allow: /api/v1/setups/facets"]);
  });

  test("sitemap : pages fixes, un combo par circuit × tracé × classe (doublons de version fusionnés)", () => {
    const row = { track: "Le Mans", track_course: "Circuit de la Sarthe", car_class: "Hypercar" };
    const xml = sitemapXml(URL_, [row, { ...row }, { ...row, car_class: "GT3" }]);
    assert.equal(xml.match(/<url>/g)?.length, 5 + 2);
    assert.match(xml, /<loc>https:\/\/lmu\.example\/combo\.html\?track=Le\+Mans&amp;course=Circuit\+de\+la\+Sarthe&amp;class=Hypercar<\/loc>/);
    assert.match(xml, /<xhtml:link rel="alternate" hreflang="it" href="https:\/\/lmu\.example\/classements\.html\?lang=it"\/>/);
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  });
});

describe("seo : titre des pages combo écrit par le serveur", () => {
  const texts = readMetaTexts(readFileSync(resolve("../site/assets/site.js"), "utf8"));

  test("dictionnaire du site lu pour les 5 langues", () => {
    for (const l of SITE_LANGS) assert.ok(texts[l]?.["meta.comboTitle"]?.includes("{course}"), l);
  });

  test("circuit et classe dans le titre, langue demandée, anglais par défaut, valeurs échappées", () => {
    const q = (s: string) => new URLSearchParams(s);
    assert.equal(comboMeta(texts, q("track=Monza&course=Monza&class=GT3"))?.title, "LMU Monza LMGT3 leaderboard — best lap times | LMU Stats Viewer");
    assert.match(comboMeta(texts, q("course=Monza&class=GT3&lang=fr"))!.title, /^Classement LMU Monza LMGT3/);
    assert.match(comboMeta(texts, q("course=Monza"))!.title, /all classes/);
    assert.equal(comboMeta(texts, q("class=GT3")), null);
    // Mod qui remplace Lusail : titre au nom du mod.
    assert.match(comboMeta(texts, q("track=Nurburgring 24h&course=Lusail&class=GT3"), ["nurburgring"])!.title, /^LMU Nurburgring 24h LMGT3/);
    const html = applyMeta(
      '<title>x</title><meta name="description" content="y"><meta property="og:title" content="x"><meta property="og:description" content="y">',
      comboMeta(texts, q('course=<b>"&class=GT3')),
    );
    assert.match(html, /<title>LMU &lt;b&gt;&quot; LMGT3 leaderboard/);
    assert.doesNotMatch(html, /content="[xy]"/);
  });
});

describe("seo : titre et langue des pages fixes écrits par le serveur", () => {
  const read = (f: string) => readFileSync(resolve("../site", f), "utf8");
  const texts = readMetaTexts(read("assets/site.js"), read("assets/js/i18n.js"));

  test("chaque page fixe a un titre et une description propres dans les 9 langues", () => {
    for (const p of ["/", "/classements.html", "/changelog.html", "/setups.html", "/livrees.html"]) {
      const titles = SITE_LANGS.map((l) => {
        const m = pageMeta(texts, p, new URLSearchParams({ lang: l }));
        assert.ok(m?.title && m.description, `${p} ${l}`);
        return m.description;
      });
      assert.equal(new Set(titles).size, SITE_LANGS.length, p);
    }
    assert.equal(pageMeta(texts, "/pilote.html", new URLSearchParams()), null);
  });

  test("balises data-i18n gardées, langue de <html> remplacée", () => {
    const html = applyLang(applyMeta(read("index.html"), pageMeta(texts, "/", new URLSearchParams("lang=de"))), "de");
    assert.match(html, /<html lang="de" data-theme="light"/);
    assert.match(html, /<title data-i18n="meta\.title">LMU Stats Viewer — Statistiken/);
    assert.match(html, /<meta name="description" data-i18n-attr="content" data-i18n="meta\.description" content="Native Windows-App/);
    assert.match(html, /<meta property="og:title" [^>]*content="LMU Stats Viewer — Statistiken/);
    assert.match(html, /<meta property="og:description" [^>]*content="Native Windows-App/);
  });
});

describe("seo : servi par l'application", () => {
  test("pages HTML enrichies, robots.txt et sitemap des combos réels", async () => {
    const ctx = await setup({ siteDir: resolve("../site"), publicUrl: URL_ });
    await populate(ctx.app, 2);

    const page = await ctx.app.request("/classements.html?lang=es");
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("cache-control"), "no-cache");
    assert.equal(page.headers.get("content-length"), null);
    const html = await page.text();
    assert.match(html, /<link rel="canonical" href="https:\/\/lmu\.example\/classements\.html\?lang=es">\n[\s\S]*<\/head>/);
    assert.match(html, /<html lang="es"/);
    assert.match(html, /<title data-i18n="meta\.lbTitle">Clasificaciones LMU/);

    // Sans langue : anglais, comme l'annonce le canonique (fichiers écrits en français).
    for (const [p, title] of [["/", /<title[^>]*>LMU Stats Viewer — stats, telemetry/], ["/setups.html", /<title>Community setups — LMU/], ["/livrees.html", /<title>Official liveries — LMU/], ["/changelog.html", /<title[^>]*>Release notes/]] as const) {
      const en = await (await ctx.app.request(p)).text();
      assert.match(en, /<html lang="en"/, p);
      assert.match(en, title, p);
    }

    // Page Setups : indexée elle aussi.
    assert.match(await (await ctx.app.request("/setups.html")).text(), /rel="canonical" href="[^"]*\/setups\.html"/);

    const combo = await (await ctx.app.request("/combo.html?track=Le+Mans&course=Circuit+de+la+Sarthe&class=Hypercar&lang=de")).text();
    assert.match(combo, /<title>LMU-Rangliste Circuit de la Sarthe Hypercar — /);
    assert.match(combo, /<meta property="og:title" content="LMU-Rangliste Circuit de la Sarthe Hypercar/);

    const robots = await ctx.app.request("/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(await robots.text(), /Sitemap: https:\/\/lmu\.example\/sitemap\.xml/);

    const sitemap = await ctx.app.request("/sitemap.xml");
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get("content-type") ?? "", /application\/xml/);
    assert.match(await sitemap.text(), /combo\.html\?track=Michelin\+Raceway\+Road\+Atlanta&amp;course=Michelin\+Raceway\+Road\+Atlanta&amp;class=GT3<\/loc>/);
    await ctx.close();
  });
});

describe("seo : adresse piégée", () => {
  const PAGE = '<head><title>x</title><meta name="description" content="x"><meta property="og:title" content="x"><meta property="og:description" content="x"></head><body>CORPS</body>';
  const texts = { en: { "meta.comboTitleAll": "LMU {course}", "meta.comboDescAll": "Times {course}" } };

  test("les motifs $ de String.replace restent du texte (la page ne grossit pas)", () => {
    for (const course of ["$'".repeat(60), "$`".repeat(60), "$&".repeat(60), "A$$B", "$1$2"]) {
      const html = applyMeta(PAGE, comboMeta(texts, new URLSearchParams({ course })));
      assert.ok(html.includes(`<title>LMU ${course.replace(/&/g, "&amp;")}</title>`), course);
      assert.equal(html.split("CORPS").length, 2, course);
      assert.ok(html.length < 2_000, course);
    }
  });

  test("tracé ou classe trop longs : titre générique", () => {
    assert.equal(comboMeta(texts, new URLSearchParams({ course: "a".repeat(121) })), null);
    assert.equal(comboMeta(texts, new URLSearchParams({ course: "a", class: "b".repeat(33) })), null);
  });
});

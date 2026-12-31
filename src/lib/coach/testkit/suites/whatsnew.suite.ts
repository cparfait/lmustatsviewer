/**
 * Suite « nouveautés » : quelles versions du journal la fenêtre « Mise à jour
 * installée » montre, et comment elle résume une version. Pur (journal fictif).
 */

import { section, ok, eq } from "../assert";
import { appLang, byLangLabel, langLabel } from "@/i18n/dicts";
import { coachWasUsed, optInDefault } from "@/lib/optInDefaults";
import { afterUpdateStep, digestEntry, fixesDigest, isUpgrade, pendingEntries, MAX_ENTRIES } from "@/lib/whatsNew";
import { CHANGELOG, normalizeItem, pickLang, type ChangelogEntry } from "@/lib/changelog";
import { INVITE_ROUND, nextInvite } from "@/lib/shareInvite";
import { outdatedDownloads } from "@/lib/postUpdate";
import { ninaVoiceFor } from "@/lib/voicePersona";
import { CHANGELOG_LIMITS, CHANGELOG_THEMES, groupByTheme, itemTheme, shortDetail, splitItem } from "@/lib/changelogView";
import type { AssetInfo } from "@/lib/api";
import { startTheme } from "@/stores/theme";
import { startFirstName } from "@/lib/driverName";

const entry = (version: string, featured = 0, plain = 0, fixed = 0): ChangelogEntry => ({
  version,
  date: "2026-01-01",
  localized: true,
  sections: [
    {
      kind: "added",
      items: [
        ...Array.from({ length: featured }, (_, i) => ({ text: { en: `F${i}` }, featured: true })),
        ...Array.from({ length: plain }, (_, i) => ({ en: `A${i}` })),
      ],
    },
    { kind: "fixed", items: Array.from({ length: fixed }, (_, i) => `X${i}`) },
  ],
});

export function run(): void {
  section("Nouveautés : versions à montrer");
  const log = [entry("1.0.10"), entry("1.0.9"), entry("1.0.8"), entry("1.0.7"), entry("1.0.6"), entry("1.0.5")];
  eq(
    pendingEntries("1.0.8", "1.0.10", log).map((e) => e.version),
    ["1.0.10", "1.0.9"],
    "versions postérieures à la dernière vue, la plus récente d'abord",
  );
  eq(pendingEntries("1.0.9", "1.0.9", log).length, 0, "même version : rien");
  eq(
    pendingEntries("1.0.8", "1.0.9", log).map((e) => e.version),
    ["1.0.9"],
    "une version du journal plus récente que l'app (en développement) n'est pas montrée",
  );
  eq(
    pendingEntries("", "1.0.9", log).map((e) => e.version),
    ["1.0.9"],
    "dernière vue inconnue (mise à jour depuis une version sans suivi) : la version installée seule",
  );
  eq(pendingEntries("1.0.1", "1.0.10", log).length, MAX_ENTRIES, "beaucoup de versions sautées : bornées");
  ok(isUpgrade("1.0.9", "1.0.10"), "1.0.10 > 1.0.9 (comparaison numérique, pas alphabétique)");
  ok(!isUpgrade("1.0.10", "1.0.9"), "retour à une version antérieure : pas de fenêtre");
  ok(isUpgrade("", "1.0.9"), "dernière vue inconnue : mise à jour");
  ok(isUpgrade("1.0.11-beta.1", "1.0.11-beta.2"), "bêta suivante : mise à jour");
  ok(isUpgrade("1.0.11-beta.2", "1.0.11"), "version finale après ses bêtas : mise à jour");
  ok(!isUpgrade("1.0.11", "1.0.11-beta.2"), "bêta après la finale : pas de fenêtre");
  ok(isUpgrade("1.0.10", "1.0.11-beta.1"), "première bêta : mise à jour");
  const betaLog = [{ version: "1.0.11", date: "", sections: [] }, { version: "1.0.10", date: "", sections: [] }];
  const shown = (seen: string, app: string) => pendingEntries(seen, app, betaLog).map((e) => e.version).join();
  ok(shown("1.0.11-beta.2", "1.0.11") === "1.0.11", "finale après une bêta : nouveautés montrées");
  ok(shown("1.0.11-beta.1", "1.0.11-beta.2") === "1.0.11", "bêta suivante : nouveautés montrées aussi");
  ok(shown("1.0.11-beta.2", "1.0.11-beta.2") === "", "même bêta relancée : rien");
  ok(shown("1.0.10", "1.0.11-beta.1") === "1.0.11", "première bêta : nouveautés montrées");

  section("Nouveautés : résumé d'une version");
  const d1 = digestEntry(entry("2.0.0", 2, 4, 3), 5);
  eq(d1.highlights.length, 2, "nouveautés mises en avant montrées");
  eq(d1.plain.length, 3, "complétées par les premiers ajouts jusqu'à 5 items");
  eq(d1.rest, { added: 1, fixed: 3 }, "le reste compté par type");
  const d3 = digestEntry(entry("2.0.2", 6, 2, 1), 5);
  eq([d3.highlights.length, d3.plain.length], [6, 0], "beaucoup de mises en avant : toutes, sans complément");
  const d4 = digestEntry(entry("2.0.3", 9, 1, 0), 5);
  eq([d4.highlights.length, d4.plain.length, d4.rest.added], [7, 0, 3], "plus de 7 mises en avant : les 7 premières, les autres comptées");
  const d2 = digestEntry(entry("2.0.1", 0, 3, 4), 5);
  eq(d2.plain.length, 5, "sans mise en avant : les 5 premiers items");
  eq(d2.rest, { fixed: 2 }, "le reste compté");

  section("Version corrective : corrections seules pour qui a déjà la version complète (D-98)");
  const patchLog: ChangelogEntry[] = [
    { ...entry("1.2.2", 0, 1, 2), patch: true },
    { ...entry("1.2.1", 1, 2, 3), patch: true },
    entry("1.2.0", 3, 2, 1),
    entry("1.0.10", 1, 1, 1),
  ];
  const seenTo = (seen: string, app: string) => pendingEntries(seen, app, patchLog).map((e) => e.version);
  eq(seenTo("1.2.0", "1.2.1"), ["1.2.1"], "déjà en 1.2.0 : la corrective seule");
  eq(seenTo("1.2.0", "1.2.2"), ["1.2.2", "1.2.1"], "deux correctives sautées : les deux");
  eq(seenTo("1.2.1", "1.2.2"), ["1.2.2"], "corrective suivante : elle seule");
  eq(seenTo("1.0.10", "1.2.1"), ["1.2.0"], "venu de la 1.0.10 : la 1.2.0 telle quelle, sans la corrective");
  eq(seenTo("1.0.9", "1.2.1"), ["1.2.0", "1.0.10"], "venu de plus loin : les versions complètes seulement");
  eq(seenTo("", "1.2.1"), ["1.2.0"], "dernière vue inconnue : la version complète qui précède");
  eq(seenTo("1.2.0-beta.3", "1.2.1"), ["1.2.0"], "venu d'une bêta de la 1.2.0 : la 1.2.0");
  eq(seenTo("1.2.1", "1.2.1"), [], "même version : rien");
  const fx = fixesDigest(patchLog[1]);
  eq(fx.fixes.length, 3, "toutes les corrections montrées");
  eq(fx.added.length, 3, "les ajouts montrés");
  eq(fx.rest, {}, "rien d'autre à compter");
  const lit: ChangelogEntry = { ...entry("1.2.2", 0, 0, 1), patch: true };
  lit.sections.push({ kind: "changed", items: [{ text: "Fenêtre : nouvelle", featured: true }, "Autre : détail"] });
  const lx = fixesDigest(lit);
  eq([lx.added.length, lx.rest], [1, { changed: 1 }], "corrective : un changement important est montré, les autres comptés");
  const v120 = digestEntry(CHANGELOG.find((e) => e.version === "1.2.0")!);
  ok(
    v120.highlights.some((h) => /imperial/.test(pickLang(normalizeItem(h).text, "en"))),
    "1.2.0 : métrique ou impérial dans la fenêtre de mise à jour",
  );
  const real = CHANGELOG.find((e) => e.version === "1.2.1");
  ok(!!real?.patch && fixesDigest(real).fixes.length >= 6, "1.2.1 du journal : corrective, six corrections au moins");
  ok(!CHANGELOG.find((e) => e.version === "1.2.0")?.patch, "1.2.0 du journal : version complète");

  section("Après une mise à jour : téléchargements périmés");
  const asset = (kind: AssetInfo["kind"], id: string, installed: boolean, update_to?: number): AssetInfo => ({
    kind,
    id,
    lang: id,
    label: id,
    size_mb: 25,
    installed,
    is_default: true,
    deletable: installed,
    update_to,
  });
  eq(
    outdatedDownloads([
      asset("piperpack", "fr", true, 2),
      asset("piperpack", "en", true, 0),
      asset("piperpack", "de", false, 0),
      asset("piperpack", "it", true),
      asset("tts", "es", true, 2),
      asset("tts", "pt", false, 2),
    ]).map((a) => `${a.kind}:${a.id}`),
    ["tts:es", "piperpack:fr"],
    "voix et phrases installées et en retard : la voix d'abord",
  );
  eq(outdatedDownloads([]).length, 0, "catalogue vide : rien");
  const fr = (kind: AssetInfo["kind"], id: string): AssetInfo => ({ ...asset(kind, id, true, 2), lang: "fr" });
  const frAll = [fr("tts", "fr_FR-derek"), fr("piperpack", "fr_FR-derek"), fr("tts", "fr_FR-nina"), fr("piperpack", "fr_FR-nina")];
  eq(outdatedDownloads(frAll, "derek", false).length, 0, "ingénieur vocal éteint : aucune voix mise à jour (D-81)");
  eq(
    outdatedDownloads(frAll).map((a) => `${a.kind}:${a.id}`),
    ["tts:fr_FR-derek"],
    "Derek choisi : sa voix seule (ses phrases viennent avec), Nina laissée telle quelle",
  );
  eq(
    outdatedDownloads(frAll, "nina").map((a) => `${a.kind}:${a.id}`),
    ["tts:fr_FR-nina"],
    "Nina choisie : sa voix seule, Derek laissé tel quel",
  );
  eq(
    outdatedDownloads([fr("piperpack", "fr_FR-derek")]).map((a) => `${a.kind}:${a.id}`),
    ["piperpack:fr_FR-derek"],
    "phrases seules nouvelles : leur propre ligne",
  );
  eq(
    outdatedDownloads([{ ...asset("tts", "sv_SE-derek", true, 2), lang: "sv" }], "nina").map((a) => a.id),
    ["sv_SE-derek"],
    "Nina choisie mais absente de la langue : Derek mis à jour",
  );

  section("Nina dans toutes les langues (D-60)");
  eq(
    ["fr", "en-GB", "es", "de", "it", "pt-BR", "pt-PT", "ru", "pl", "nl"].map(ninaVoiceFor),
    ["fr_FR-nina", "en_US-nina", "es_ES-nina", "de_DE-nina", "it_IT-nina", "pt_BR-nina", "pt_PT-nina", "ru_RU-nina", "pl_PL-nina", "nl_NL-nina"],
    "une Nina par langue, Brésil et Portugal séparés",
  );

  section("Journal : titre court et détail d'une nouveauté");
  eq(
    splitItem("Correction d'un plantage au démarrage."),
    { lead: null, title: "Correction d'un plantage au démarrage.", body: "" },
    "texte court : d'un seul tenant",
  );
  const long1 = "Télémétrie : nouvelle vue Studio (bouton en haut à gauche d'un enregistrement). La piste occupe tout l'écran et la caméra suit la voiture.";
  eq([splitItem(long1).lead, splitItem(long1).title], ["Télémétrie", "Nouvelle vue Studio"], "sujet en tête, puis titre avec majuscule");
  ok(splitItem(long1).body.startsWith("(bouton"), "le détail reprend après le titre");
  const long2 = "Ingénieur de course, huit nouvelles annonces au choix (Config › Voix › Annonces, toutes désactivées par défaut) : il relit un ordre.";
  eq(splitItem(long2).title, "Ingénieur de course, huit nouvelles annonces au choix", "coupe avant la parenthèse");
  const long3 = "Les filtres sont conservés sur chaque page. Quittez une page et revenez-y, vous retrouvez les mêmes filtres, le même tri et la même vue.";
  eq(splitItem(long3).title, "Les filtres sont conservés sur chaque page", "coupe à la fin de la première phrase");
  const long4 = "a".repeat(30) + " " + "b".repeat(200);
  ok(splitItem(long4).title.endsWith("…") && splitItem(long4).body === long4, "aucune coupe naturelle : titre tronqué, détail entier");

  section("Journal : l'essentiel d'un détail");
  eq(
    shortDetail("Parakeet, hors-ligne dans les 5 langues. Sur nos essais, 62 % de phrases exactes au lieu de 42 %, et une réponse 5 fois plus rapide (0,3 s). Téléchargement unique de 640 Mo."),
    { short: "Parakeet, hors-ligne dans les 5 langues.", rest: "Sur nos essais, 62 % de phrases exactes au lieu de 42 %, et une réponse 5 fois plus rapide (0,3 s). Téléchargement unique de 640 Mo." },
    "première phrase seule, le reste sur demande",
  );
  eq(shortDetail("Oui. Il répond maintenant en local. Et plus vite.").short, "Oui. Il répond maintenant en local.", "première phrase trop courte : deux phrases");
  eq(shortDetail("Une seule phrase, avec 0,3 s et 62 % dedans."), { short: "Une seule phrase, avec 0,3 s et 62 % dedans.", rest: "" }, "une phrase : rien à replier");

  section("Journal : classement par thème");
  const th = (en: string) => itemTheme({ en });
  eq(th("Telemetry: new Studio view (button at the top left of a recording). The track fills the screen."), "telemetry", "sujet en tête");
  eq(th("AI Coach: lap times cited in an answer are now links to the session they come from, and nothing else changes."), "coach", "le sujet l'emporte sur le reste du texte");
  eq(th("Race engineer, eight new optional calls (Config › Voice › Announcements, all off by default): he reads back a pit order."), "engineer", "ingénieur");
  eq(th("Online AI voice: new “Prepare the voice” button for the race engineer."), "voice", "voix");
  eq(th("Setup comparison: pick A or B for each setting that differs."), "setups", "setups");
  eq(th("Tablet race control: your sectors in colour."), "tablet", "régie tablette");
  eq(th("Overlays page: active overlays now come first."), "overlays", "overlays");
  eq(th("New Strategy page"), "strategy", "stratégie");
  eq(th("Leaderboards: a click on a driver's name opens all their ranked combos."), "community", "classements");
  eq(th("Filters are now kept when you restart the app"), "sessions", "sessions");
  eq(th("Confirmation windows work fully with the keyboard"), "app", "application");
  eq(th("Something nobody could classify"), "app", "sans mot-clé : application");
  eq(itemTheme({ text: { en: "Telemetry: whatever" }, theme: "voice" }), "voice", "thème imposé sur l'élément");
  for (const e of CHANGELOG) {
    const groups = groupByTheme(e);
    const total = e.sections.reduce((n, sct) => n + sct.items.length, 0);
    eq(groups.reduce((n, g) => n + g.items.length, 0), total, `aucune nouveauté perdue (${e.version})`);
    ok(groups.every((g) => (CHANGELOG_THEMES as readonly string[]).includes(g.theme)), `thèmes connus (${e.version})`);
    eq(
      groups.map((g) => CHANGELOG_THEMES.indexOf(g.theme)),
      groups.map((g) => CHANGELOG_THEMES.indexOf(g.theme)).sort((x, y) => x - y),
      `thèmes dans l'ordre (${e.version})`,
    );
  }
  for (const sct of CHANGELOG[0].sections) {
    for (const it of sct.items) {
      const raw = typeof it === "string" ? it : "text" in it ? it.text : it;
      for (const lg of ["fr", "en"]) {
        const sp = splitItem(pickLang(raw, lg));
        ok(sp.title.length > 0 && sp.title.length <= 92, `titre lisible en ${lg} : ${sp.title.slice(0, 30)}`);
      }
    }
  }

  section("Journal : court, par thème, seulement l'important (D-89)");
  for (const e of CHANGELOG.filter((x) => !x.version.startsWith("0."))) {
    const groups = groupByTheme(e);
    const items = e.sections.flatMap((sct) => sct.items);
    ok(items.length <= CHANGELOG_LIMITS.perVersion, `${e.version} : ${items.length} lignes, ${CHANGELOG_LIMITS.perVersion} au plus`);
    for (const g of groups)
      ok(g.items.length <= CHANGELOG_LIMITS.perTheme, `${e.version}, ${g.theme} : ${g.items.length} lignes, ${CHANGELOG_LIMITS.perTheme} au plus`);
    if (items.length >= CHANGELOG_LIMITS.introFrom) ok(!!e.headline && !!e.intro, `${e.version} : un titre et une phrase d'intro`);
    for (const lg of ["fr", "en", "es", "de", "it", "pt"]) {
      if (e.intro) ok(pickLang(e.intro, lg).length <= CHANGELOG_LIMITS.introChars, `${e.version}, ${lg} : intro courte`);
      for (const it of items) {
        const text = normalizeItem(it).text;
        const line = pickLang(text, lg);
        ok(typeof text !== "string" && !!text[lg as "fr"], `${e.version} traduit en ${lg} : ${line.slice(0, 30)}`);
        ok(line.length <= CHANGELOG_LIMITS.itemChars, `${e.version}, ${lg}, ${line.length} caractères (${CHANGELOG_LIMITS.itemChars} au plus) : ${line.slice(0, 30)}`);
      }
    }
    ok(items.every((it) => typeof it === "object" && "theme" in it && !!it.theme), `${e.version} : thème écrit sur chaque ligne`);
  }

  section("Coach IA et régie : éteints sans activation (D-83)");
  const used = (o: Partial<Parameters<typeof coachWasUsed>[0]>) =>
    coachWasUsed({ cfg: {}, providers: ["google"], customCount: 0, keys: { google: "" }, needsKey: (id) => id !== "ollama", ...o });
  ok(!used({}), "Google posé d'office, sans clé : jamais utilisé");
  ok(used({ keys: { google: "k" } }), "clé saisie : utilisé");
  ok(used({ cfg: { ai_key_enc_google: "" } }), "clé au coffre illisible : pas éteint par erreur");
  ok(!used({ cfg: { ai_key_enc_mistral: "" } }), "fournisseur retiré : ne compte pas");
  ok(used({ providers: ["ollama"], keys: {} }), "Ollama, sans clé : utilisé");
  ok(used({ providers: [], customCount: 1 }), "fournisseur personnalisé : utilisé");
  ok(optInDefault("true", false) && optInDefault("1", false), "activé par le joueur : gardé");
  ok(!optInDefault("false", true) && !optInDefault("0", true), "coupé par le joueur : gardé");
  ok(!optInDefault(undefined, false) && optInDefault(undefined, true), "sans choix : seulement si l'option a servi");

  section("Thème Le Mans à l'installation et à la mise à jour (D-84)");
  eq(startTheme(null, false), "lmu-dark", "installation neuve : Le Mans sombre");
  eq(startTheme("light", false), "lmu-light", "mise à jour en clair : Le Mans clair");
  eq(startTheme("dark", false), "lmu-dark", "mise à jour en sombre : Le Mans sombre");
  eq(startTheme("ivory", false), "lmu-light", "autre famille claire : Le Mans clair");
  eq(startTheme("light", true), "light", "déjà passé : le choix du joueur est gardé");
  eq(startTheme("inconnu", true), "lmu-dark", "valeur illisible : Le Mans sombre");

  section("Prénom trouvé dans le jeu");
  eq(startFirstName(undefined, "Cris Tof"), "Cris", "jamais saisi : premier mot du nom de joueur");
  eq(startFirstName("Christophe", "Cris Tof"), "Christophe", "déjà saisi : gardé");
  eq(startFirstName("", "Cris Tof"), "", "vidé exprès : laissé vide");
  eq(startFirstName(undefined, ""), "", "nom de joueur inconnu : rien");

  section("Après une mise à jour : nouveautés, choix de l'ingénieur, visite (D-83)");
  const base = { upgradeDue: false, whatsNewOpen: false, readingLog: false, pickDue: true, tourOpen: false, tourPending: true, shareSettled: true };
  eq(afterUpdateStep({ ...base, upgradeDue: true }), null, "nouveautés pas encore montrées : rien avant elles");
  eq(afterUpdateStep({ ...base, whatsNewOpen: true }), null, "nouveautés à l'écran : rien par-dessus");
  eq(afterUpdateStep(base), "pick", "nouveautés fermées : choix de l'ingénieur avant la visite");
  eq(afterUpdateStep({ ...base, pickDue: false }), "tour", "ingénieur choisi : la visite");
  eq(afterUpdateStep({ ...base, readingLog: true }), null, "journal complet ouvert : on attend");
  eq(afterUpdateStep({ ...base, pickDue: false, tourPending: false }), null, "lancement ordinaire : rien");
  eq(afterUpdateStep({ ...base, tourPending: false }), "pick", "app fermée avant le choix : proposé au lancement suivant");

  section("Invitation au partage : après l'ingénieur, avant la visite (D-88)");
  const share = { ...base, pickDue: false, shareSettled: false };
  eq(afterUpdateStep({ ...base, shareSettled: false }), "pick", "le choix de l'ingénieur passe avant");
  eq(afterUpdateStep(share), "share", "ingénieur choisi : l'invitation avant la visite");
  eq(afterUpdateStep({ ...share, shareSettled: true }), "tour", "réponse donnée : la visite");
  eq(afterUpdateStep({ ...share, readingLog: true }), null, "journal complet ouvert : on attend");
  eq(afterUpdateStep({ ...share, tourPending: false }), null, "lancement ordinaire : pas dans l'enchaînement");
  eq(nextInvite(null), "invite", "jamais proposée : invitation");
  eq(nextInvite({ stage: "record", bests: {} }), "invite", "« Plus tard » avant la 1.0.11 : reproposée");
  eq(nextInvite({ stage: "record", bests: {}, round: INVITE_ROUND }), "record", "« Plus tard » depuis : seulement après un record");
  eq(nextInvite({ stage: "done" }), null, "partage activé ou refusé deux fois : plus jamais");

  section("Langue du premier lancement");
  for (const [sys, app] of [["fr-FR", "fr"], ["fr-CA", "fr"], ["pt-BR", "pt"], ["pt-PT", "pt-PT"], ["ru-RU", "ru"], ["pl-PL", "pl"], ["nl-NL", "nl"], ["nl-BE", "nl"], ["ja", "en"], ["", "en"]])
    ok(appLang(sys) === app, `système « ${sys} » : app en « ${app} »`);

  section("Sélecteur de langue : un seul nom, dans la langue affichée");
  const codes = ["fr", "en", "es", "de", "it", "pt", "pt-PT", "ru", "pl", "nl"].map((code) => ({ code }));
  for (const { code: ui } of codes) {
    const names = byLangLabel(codes, ui).map((l) => langLabel(l.code, ui));
    ok(new Set(names).size === codes.length, `${ui} : aucun nom en double (${names.join(", ")})`);
  }
  eq(langLabel("pt", "fr"), "Portugais (Brésil)", "portugais du Brésil, en français");
  eq(langLabel("pt-PT", "fr"), "Portugais (Portugal)", "portugais du Portugal, en français");
  eq(langLabel("de", "fr-FR"), "Allemand", "allemand, en français");
  eq(langLabel("pt-PT", "pt-PT", false), "Português", "dans une phrase : sans le pays");

  section("Nouveautés : journal réel");
  for (const e of CHANGELOG.filter((x) => x.headline || x.intro)) {
    for (const lg of ["fr", "en", "es", "de", "it"]) {
      if (e.headline) ok(pickLang(e.headline, lg).length > 0, `titre ${e.version} en ${lg}`);
      if (e.intro) ok(pickLang(e.intro, lg).length > 0, `accroche ${e.version} en ${lg}`);
    }
    ok(
      typeof e.headline !== "string" && !!e.headline?.fr && !!e.headline?.de && !!e.headline?.it && !!e.headline?.es,
      `titre ${e.version} traduit dans les 5 langues`,
    );
  }
}

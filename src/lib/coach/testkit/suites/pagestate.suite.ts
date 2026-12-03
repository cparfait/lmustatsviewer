/**
 * Suite « mémoire des filtres » : filtres retrouvés d'un lancement de l'app à
 * l'autre (`usePageState` avec `persist`) et valeurs relues devenues invalides
 * (circuit, voiture ou version disparus → retour au défaut).
 */

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { section, ok, eq } from "../assert";
import { resolveCat } from "@/lib/configNav";
import { CONFIG_SEARCH } from "@/lib/configSearchIndex";
import {
  PERSIST_STORAGE_KEY,
  isStaleChoice,
  readPersisted,
  readPersistedAll,
  usePageState,
  writePersisted,
  type KeyValueStorage,
  type PageStateOptions,
} from "@/lib/usePageState";

/** Faux `localStorage` en mémoire (même contrat que `Storage`). */
class FakeStorage implements KeyValueStorage {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

/** Valeur que donne `usePageState` au premier rendu (= ouverture de la page). */
function firstRender<T>(key: string, initial: T, options: boolean | PageStateOptions<T>): T {
  let seen: T | undefined;
  const Probe = () => {
    const [v] = usePageState(key, initial, options);
    seen = v;
    return null;
  };
  renderToString(createElement(Probe));
  return seen as T;
}

export function run(): void {
  section("config — menus et anciens liens");
  eq(resolveCat(""), null, "sans ?cat : vue d'ensemble");
  eq(resolveCat("?cat=radio"), { cat: "radio" }, "nouveau menu lu tel quel");
  eq(resolveCat("?cat=voice"), { cat: "radio" }, "ancien Audio / Voix → Ingénieur radio");
  eq(resolveCat("?cat=profile"), { cat: "me" }, "ancien Joueur & dossiers → Le jeu et moi");
  eq(resolveCat("?cat=lab"), { cat: "setups" }, "ancien Atelier → menu Setups");
  eq(resolveCat("?cat=community"), { cat: "share", anchor: "cfg-community" }, "ancien Communauté → Partager");
  eq(resolveCat("?cat=regie"), { cat: "regie" }, "lien Régie (page Live) → menu Régie tablette");
  eq(resolveCat("?cat=tools"), { cat: "advanced", anchor: "cfg-tools" }, "ancien Outils & diagnostic → Maintenance");
  eq(resolveCat("?cat=maintenance"), { cat: "advanced", anchor: "cfg-maintenance" }, "ancienne Maintenance → Avancé");
  eq(resolveCat("?cat=ai"), { cat: "coach", anchor: "cfg-ai" }, "lien Coach IA → Coach, section IA");
  eq(resolveCat("?cat=nimporte"), null, "menu inconnu ignoré");
  ok(CONFIG_SEARCH.length > 100, `index de recherche rempli (${CONFIG_SEARCH.length} réglages)`);
  for (const c of ["me", "radio", "coach", "display", "setups", "share", "regie", "advanced", "credits"] as const)
    ok(CONFIG_SEARCH.some((e) => e.cat === c), `recherche : au moins un réglage dans « ${c} »`);
  section("pageState — aller-retour disque");
  {
    const s = new FakeStorage();
    writePersisted(s, "sessions.track", "Spa-Francorchamps");
    writePersisted(s, "telemetry.hideNoLap", false);
    writePersisted(s, "dashboard.collapsed", new Set(["a", "b"]));
    writePersisted(s, "setups.circuit", null);
    eq(s.data.size, 1, "une seule entrée localStorage pour toutes les clés");
    ok(s.data.has(PERSIST_STORAGE_KEY), "entrée versionnée");
    eq(readPersisted(s, "sessions.track", ""), "Spa-Francorchamps", "texte relu");
    eq(readPersisted(s, "telemetry.hideNoLap", true), false, "booléen relu (false ≠ absent)");
    const set = readPersisted(s, "dashboard.collapsed", new Set<string>());
    ok(set instanceof Set && set.has("a") && set.has("b") && set.size === 2, "Set relu en Set");
    eq(readPersisted<string | null>(s, "setups.circuit", null), null, "null relu");
    eq(readPersisted(s, "records.class", ""), undefined, "clé jamais enregistrée → undefined (défaut)");
    writePersisted(s, "sessions.track", "Monza");
    eq(readPersisted(s, "sessions.track", ""), "Monza", "écrasement de la valeur");
    eq(readPersisted(s, "telemetry.hideNoLap", true), false, "les autres clés restent");
  }

  section("pageState — valeurs relues invalides");
  {
    const s = new FakeStorage();
    writePersisted(s, "sessions.sortBy", "Supprimée");
    eq(readPersisted(s, "sessions.sortBy", "Date", ["Date", "Track"]), undefined, "clé de tri disparue → défaut");
    writePersisted(s, "sessions.sortBy", "Track");
    eq(readPersisted(s, "sessions.sortBy", "Date", ["Date", "Track"]), "Track", "clé de tri connue gardée");
    writePersisted(s, "telemetry.hideNoLap", "oui");
    eq(readPersisted(s, "telemetry.hideNoLap", true), undefined, "type différent du défaut → défaut");
    writePersisted(s, "dashboard.collapsed", ["x"]);
    eq(readPersisted(s, "dashboard.collapsed", new Set<string>()), undefined, "tableau à la place d'un Set → défaut");

    const broken = new FakeStorage();
    broken.setItem(PERSIST_STORAGE_KEY, "{pas du json");
    eq(Object.keys(readPersistedAll(broken)).length, 0, "entrée illisible → aucun filtre");
    writePersisted(broken, "records.class", "GT3");
    eq(readPersisted(broken, "records.class", ""), "GT3", "entrée illisible réécrite proprement");
    broken.setItem(PERSIST_STORAGE_KEY, "[1,2]");
    eq(readPersisted(broken, "records.class", ""), undefined, "entrée d'une autre forme → aucun filtre");
    eq(readPersisted(null, "records.class", ""), undefined, "stockage indisponible → défaut");

    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    writePersisted(full, "records.class", "GT3"); // ne doit pas lever
    ok(true, "stockage plein : écriture ignorée sans erreur");
  }

  section("pageState — choix disparus des données");
  {
    const tracks = ["Le Mans", "Spa-Francorchamps"];
    ok(isStaleChoice("Bahreïn", tracks, ""), "circuit disparu → invalide");
    ok(!isStaleChoice("Le Mans", tracks, ""), "circuit présent → gardé");
    ok(!isStaleChoice("", tracks, ""), "« tous » n'est jamais invalide");
    ok(!isStaleChoice("Bahreïn", null, ""), "liste pas encore chargée → rien n'est jeté");
    ok(!isStaleChoice("Bahreïn", [], ""), "liste vide (hors ligne, aucune donnée) → rien n'est jeté");
    ok(isStaleChoice("1.2", ["1.3", "1.4"], ""), "version disparue → invalide");
  }

  section("pageState — restauration au lancement (hook)");
  {
    // `defineProperty` : Node récent expose son propre `localStorage` en accesseur.
    const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const s = new FakeStorage();
    Object.defineProperty(globalThis, "localStorage", { value: s, configurable: true, writable: true });
    try {
      // Simule le lancement précédent : filtres enregistrés sur le disque.
      writePersisted(s, "test.restore.track", "Spa-Francorchamps");
      writePersisted(s, "test.restore.sort", "Ancienne");
      writePersisted(s, "test.restore.mine", true);
      eq(firstRender("test.restore.track", "", { persist: true }), "Spa-Francorchamps", "filtre retrouvé au lancement");
      eq(firstRender("test.restore.mine", false, { persist: true }), true, "case retrouvée au lancement");
      eq(
        firstRender("test.restore.sort", "Date", { persist: true, allowed: ["Date", "Track"] }),
        "Date",
        "tri inconnu relu → défaut",
      );
      eq(firstRender("test.restore.track", "", { fresh: true, persist: true }), "", "lien profond : impose ses filtres");
      eq(firstRender("test.restore.track", "", false), "", "clé non persistée : défaut, disque ignoré");
      eq(firstRender("test.restore.absent", "Date", { persist: true }), "Date", "rien d'enregistré → défaut");
    } finally {
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
}

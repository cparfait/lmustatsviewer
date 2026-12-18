/**
 * Dictionnaires de traduction, chargés à la demande (audit 5.1).
 *
 * Avant : les cinq langues étaient importées par `index.ts` et pesaient ~2 Mo dans le
 * fichier de démarrage. Maintenant chaque langue est un fichier à part, demandé par
 * i18next quand il en a besoin : la langue active et l'anglais (langue de repli des
 * clés manquantes). Les autres ne sont lues qu'au changement de langue.
 *
 * Ce module ne dépend pas d'i18next : `voiceMessages.ts` y lit les textes par défaut
 * sans réimporter les cinq langues.
 */

/**
 * `pt` = portugais du Brésil (D-51), `pt-PT` = portugais du Portugal (D-53). Seule langue
 * régionale : partout ailleurs que les dictionnaires, `langCode` la ramène à `pt` (les
 * modules du coach sans texte européen reprennent le brésilien).
 */
export const LANGS = ["fr", "en", "de", "es", "it", "pt", "pt-PT", "ru", "pl", "nl"] as const;
export type Lang = (typeof LANGS)[number];

/**
 * Langues en préparation (D-85) : visibles en développement seulement, jamais proposées ni
 * choisies d'office dans l'app publiée. Vider la liste pour les ouvrir à tous.
 * À l'ouverture : reprendre dans `tauri.conf.json` les langues de `tauri.langs.conf.json`
 * (messages et codes de l'installateur déjà prêts) et traduire les libellés de l'app cités par le site.
 * Russe, polonais et néerlandais ouverts avec la 1.2 (Cris, 2026-12-18) : liste vide.
 */
const SOON: readonly string[] = [];

/**
 * Vrai si la langue peut être proposée au joueur. `VITE_ALL_LANGS=1` à la fabrication : bêta de
 * relecture à dix langues (`npm run tauri:build:langs`) ; la version publiée ne le pose pas.
 */
export const langOffered = (code: string) =>
  !SOON.includes(code) || !!import.meta.env?.DEV || import.meta.env?.VITE_ALL_LANGS === "1";

/** Un dictionnaire complet (`translation`), bloc `lab` compris. */
export type Dict = Record<string, unknown> & { live?: Record<string, string> };

const loaders: Record<Lang, () => Promise<{ default: object }>> = {
  fr: () => import("./fr"),
  en: () => import("./en"),
  de: () => import("./de"),
  es: () => import("./es"),
  it: () => import("./it"),
  pt: () => import("./pt"),
  "pt-PT": () => import("./pt-PT"),
  ru: () => import("./ru"),
  pl: () => import("./pl"),
  nl: () => import("./nl"),
};

const loaded: Partial<Record<Lang, Dict>> = {};
const pending: Partial<Record<Lang, Promise<Dict>>> = {};

/** Code à deux lettres (« fr-FR » → « fr »). */
export const langCode = (lang: string) => (lang || "").slice(0, 2).toLowerCase();

/**
 * Clé de dictionnaire d'une langue : « pt-PT » (toute casse, `pt_PT` compris) reste
 * « pt-PT », le reste est ramené à deux lettres (« fr-FR » → « fr », « pt-BR » → « pt »).
 */
export const dictLang = (lang: string) =>
  /^pt[-_]pt\b/i.test(lang || "") ? "pt-PT" : langCode(lang);

/**
 * Nom d'une langue de l'app dans la langue affichée (« Portugais », « Englisch »…).
 * Les deux portugais portent leur pays (« Portugais (Brésil) »), sauf `country` faux (dans une phrase).
 */
export function langLabel(code: string, ui: string, country = true): string {
  const base = langCode(code);
  const tag = country && base === "pt" ? (dictLang(code) === "pt-PT" ? "pt-PT" : "pt-BR") : base;
  try {
    const name =
      new Intl.DisplayNames([dictLang(ui) || "en"], { type: "language", languageDisplay: "standard" }).of(tag) ?? base;
    return name.charAt(0).toLocaleUpperCase(ui || "en") + name.slice(1);
  } catch {
    return base.toUpperCase();
  }
}

/** Langues triées par leur nom affiché. */
export function byLangLabel<T extends { code: string }>(list: readonly T[], ui: string): T[] {
  const order = new Intl.Collator(dictLang(ui) || "en");
  return [...list].sort((a, b) => order.compare(langLabel(a.code, ui), langLabel(b.code, ui)));
}

export const isLang = (lang: string): lang is Lang => (LANGS as readonly string[]).includes(lang);

/** Langue de l'app pour la langue du système : la même si elle est prise en charge, sinon l'anglais. */
export function appLang(lang: string): Lang {
  const l = dictLang(lang);
  return isLang(l) && langOffered(l) ? l : "en";
}

/** Dictionnaire d'origine d'une langue s'il est déjà chargé (jamais les textes personnalisés). */
export function loadedDict(lang: string): Dict | undefined {
  const l = dictLang(lang);
  return isLang(l) ? loaded[l] : undefined;
}

/** Charge le dictionnaire d'une langue (une seule fois). Langue inconnue → `null`. */
export function loadDict(lang: string): Promise<Dict | null> {
  const l = dictLang(lang);
  if (!isLang(l)) return Promise.resolve(null);
  pending[l] ??= Promise.all([loaders[l](), import("./lab")]).then(([dict, lab]) => {
    // Russe, polonais et néerlandais : bloc `lab` dans leur propre dictionnaire.
    const full: Dict = { ...(dict.default as Dict) };
    if (l in lab.default) full.lab = lab.default[l as keyof typeof lab.default];
    loaded[l] = full;
    return full;
  });
  // Un échec de chargement ne doit pas rester en mémoire : le prochain appel réessaie.
  pending[l].catch(() => {
    delete pending[l];
  });
  return pending[l];
}

/** Retouche appliquée à un dictionnaire au moment où i18next le reçoit (textes personnalisés). */
type Patcher = (lang: Lang, dict: Dict) => Dict;
let patcher: Patcher | null = null;

export function setDictPatcher(fn: Patcher) {
  patcher = fn;
}

/** Dictionnaire tel qu'i18next doit le recevoir. Langue inconnue → dictionnaire vide. */
export async function loadDictForI18n(lang: string): Promise<Dict> {
  const dict = await loadDict(lang);
  if (!dict) return {};
  const l = dictLang(lang) as Lang;
  return patcher ? patcher(l, dict) : dict;
}

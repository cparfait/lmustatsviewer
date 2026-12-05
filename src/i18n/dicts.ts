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

export const LANGS = ["fr", "en", "de", "es", "it"] as const;
export type Lang = (typeof LANGS)[number];

/** Un dictionnaire complet (`translation`), bloc `lab` compris. */
export type Dict = Record<string, unknown> & { live?: Record<string, string> };

const loaders: Record<Lang, () => Promise<{ default: object }>> = {
  fr: () => import("./fr"),
  en: () => import("./en"),
  de: () => import("./de"),
  es: () => import("./es"),
  it: () => import("./it"),
};

const loaded: Partial<Record<Lang, Dict>> = {};
const pending: Partial<Record<Lang, Promise<Dict>>> = {};

/** Code à deux lettres (« fr-FR » → « fr »). */
export const langCode = (lang: string) => (lang || "").slice(0, 2).toLowerCase();

export const isLang = (lang: string): lang is Lang => (LANGS as readonly string[]).includes(lang);

/** Dictionnaire d'origine d'une langue s'il est déjà chargé (jamais les textes personnalisés). */
export function loadedDict(lang: string): Dict | undefined {
  const l = langCode(lang);
  return isLang(l) ? loaded[l] : undefined;
}

/** Charge le dictionnaire d'une langue (une seule fois). Langue inconnue → `null`. */
export function loadDict(lang: string): Promise<Dict | null> {
  const l = langCode(lang);
  if (!isLang(l)) return Promise.resolve(null);
  pending[l] ??= Promise.all([loaders[l](), import("./lab")]).then(([dict, lab]) => {
    const full: Dict = { ...(dict.default as Dict), lab: lab.default[l] };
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
  const l = langCode(lang) as Lang;
  return patcher ? patcher(l, dict) : dict;
}

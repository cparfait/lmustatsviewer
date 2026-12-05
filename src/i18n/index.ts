import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { loadDictForI18n } from "./dicts";

/**
 * Fonction de traduction (typage léger pour les helpers/sous-composants qui
 * reçoivent `t` en prop). Le `t` de react-i18next y est assignable.
 */
export type Tr = (key: string, opts?: Record<string, unknown>) => string;

/**
 * Les dictionnaires sont chargés à la demande (`dicts.ts`, audit 5.1) : i18next demande
 * la langue active et l'anglais de repli au démarrage, puis la nouvelle langue à chaque
 * `changeLanguage` — il ne bascule qu'une fois le dictionnaire reçu, donc jamais de clé
 * brute à l'écran.
 */
const lazyDicts = {
  type: "backend" as const,
  init() {},
  read(lng: string, _ns: string, done: (err: unknown, data: object | null) => void) {
    loadDictForI18n(lng).then(
      (dict) => done(null, dict),
      (err) => done(err, null),
    );
  },
};

// `main.tsx` attend cette promesse avant le premier rendu : elle se résout quand les
// dictionnaires de démarrage sont chargés.
export const i18nReady = i18n
  .use(lazyDicts)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // « fr-FR » → « fr » : un seul fichier par langue, pas de variante régionale.
    load: "languageOnly",
    // Anglais par défaut : la langue du système est détectée en premier (un
    // Windows français ouvre l'app en français), mais toute langue hors des
    // cinq supportées retombe sur l'anglais — pas sur le français, qui
    // n'aurait aucun sens pour le public international.
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: "i18nextLng",
    },
  });

export default i18n;

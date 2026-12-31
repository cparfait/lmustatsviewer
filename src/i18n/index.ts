import { invoke } from "@tauri-apps/api/core";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { agreeCounts } from "@/lib/slavicAgreement";
import { feminineAround, womanSpeaks } from "@/lib/speaker";
import { unitsProcessor } from "@/lib/unitPhrases";
import { onUnitsChange } from "@/lib/units";
import { appLang, loadDictForI18n } from "./dicts";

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

/** Phrases de l'ingénieur en russe et polonais : le nom s'accorde avec le nombre inséré (D-85). */
const slavicCounts = {
  type: "postProcessor" as const,
  name: "slavicCounts",
  process(value: string, key: string | string[], opts: { lng?: string }, translator: { language?: string }) {
    const k = Array.isArray(key) ? key[0] : key;
    if (typeof value !== "string" || !k?.startsWith("live.")) return value;
    return agreeCounts(value, opts?.lng ?? translator?.language ?? "");
  },
};

/** Phrases que l'ingénieur dit : accordées au féminin quand Nina parle (`speaker.ts`). */
const SPOKEN = /^(live|coach|onboardingVoice)\./;
const speakerGender = {
  type: "postProcessor" as const,
  name: "speakerGender",
  process(value: string, key: string | string[], opts: { lng?: string }, translator: { language?: string }) {
    const k = Array.isArray(key) ? key[0] : key;
    const lang = opts?.lng ?? translator?.language ?? "";
    return typeof value === "string" && k && SPOKEN.test(k) && womanSpeaks(lang) ? feminineAround(value, lang, Object.values(opts ?? {})) : value;
  },
};

const STORED_LANG = "i18nextLng";

/** Vrai au tout premier lancement : aucune langue mémorisée (lu avant l'init, qui en mémorise une). */
const firstLaunch = (() => {
  try {
    return "__TAURI_INTERNALS__" in window && !localStorage.getItem(STORED_LANG);
  } catch {
    return false;
  }
})();

/**
 * Premier lancement : la langue choisie dans l'installateur passe avant celle de Windows.
 * Ensuite la langue mémorisée fait foi, mises à jour comprises.
 */
async function applyInstallerLanguage(): Promise<void> {
  if (!firstLaunch) return;
  try {
    const lang = await invoke<string | null>("installer_language");
    if (lang && appLang(lang) !== i18n.language) await i18n.changeLanguage(appLang(lang));
  } catch {
    /* valeur illisible : on garde la langue de Windows */
  }
}

// `main.tsx` attend cette promesse avant le premier rendu : elle se résout quand les
// dictionnaires de démarrage sont chargés.
export const i18nReady = i18n
  .use(lazyDicts)
  .use(unitsProcessor)
  .use(slavicCounts)
  .use(speakerGender)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // « fr-FR » → « fr » : un fichier par langue, sauf « pt-PT » (portugais du Portugal,
    // D-53) qui a le sien à côté de « pt » (Brésil). `convertDetectedLanguage` ramène la
    // langue détectée ou mémorisée à cette clé ; i18next ne charge que celle-là.
    load: "currentOnly",
    // Anglais par défaut : la langue du système est détectée en premier (un
    // Windows français ouvre l'app en français), mais toute langue hors de celles
    // supportées retombe sur l'anglais — pas sur le français, qui n'aurait aucun
    // sens pour le public international. Une clé absente en pt-PT reprend le
    // brésilien avant l'anglais.
    fallbackLng: { "pt-PT": ["pt", "en"], default: ["en"] },
    // Unités d'abord : l'accord slave porte sur le nombre converti.
    postProcess: ["units", "slavicCounts", "speakerGender"],
    // Changement d'unités (D-97) : tous les écrans se redessinent, comme pour la langue.
    react: { bindI18n: "languageChanged unitsChanged" },
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: STORED_LANG,
      // Windows en russe, japonais… : « en » tout de suite, sinon la langue active restait
      // « ru » et l'app ne trouvait ni drapeau choisi ni voix à télécharger.
      convertDetectedLanguage: appLang,
    },
  })
  .then(applyInstallerLanguage);

onUnitsChange(() => i18n.emit("unitsChanged"));

export default i18n;

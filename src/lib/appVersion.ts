/**
 * Version de l'app (injectée au build depuis `version.json`).
 *
 * Module à part (audit 5.1) : la demander ne doit pas faire charger tout le journal
 * des versions (`changelog.ts`, ~500 Ko) dès le démarrage.
 */
export const APP_VERSION: string = __APP_VERSION__;

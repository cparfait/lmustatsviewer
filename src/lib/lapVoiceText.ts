/**
 * Chrono en forme parlée, commun à l'ingénieur de course et au spotter.
 *
 * Français : « 2 minutes, 8, 127 » — le mot « minute(s) » accordé, puis des pauses à la
 * place de « virgule » (retour d'écoute du mainteneur, 2026-12-05 : le jeu écrit 1:53.760
 * et dit « 1 53 760 »). Les autres langues gardent leur mot de décimale (« point »,
 * « coma »…) mais accordent aussi « minute(s) ».
 *
 *  - `live.vLapTime` : une minute (« 1 » remplacé par `vMinOne` : « une », « eine »…) ;
 *  - `live.vLapTimeMany` : deux minutes et plus ;
 *  - `live.lapVoiceDec` : ce qui remplace le point décimal des secondes (« , » en français,
 *    « . » ailleurs — lu ensuite par `normalizeForTts`) ;
 *  - `live.vLapTimeShort` : moins d'une minute, secondes entières ;
 *  - `live.vLapTimeShortFrac` : moins d'une minute, avec décimales — « 53 secondes, 760 »
 *    en français (retour du mainteneur, 2026-12-05), « 53.760 seconds » ailleurs.
 */

type Tr = (key: string, vars?: Record<string, unknown>) => string;

/** `sec` : secondes en texte décimal (« 8.127 », « 23.4 »). */
export function lapVoiceText(min: number, sec: string, t: Tr): string {
  if (min <= 0) {
    const [whole, frac] = sec.split(".");
    const said = frac ? t("live.vLapTimeShortFrac", { sec: whole, frac }) : t("live.vLapTimeShort", { sec });
    // Français : singulier jusqu'à 2 (« 1 seconde, 4 »). Les autres langues disent « 1.4 seconds ».
    return said.replace(/(?<!\d)([01]) secondes\b/g, "$1 seconde");
  }
  const said = sec.replace(".", t("live.lapVoiceDec"));
  return min === 1
    ? t("live.vLapTime", { min: t("live.vMinOne"), sec: said })
    : t("live.vLapTimeMany", { min, sec: said });
}

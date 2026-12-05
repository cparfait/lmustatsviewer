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
 *  - `live.vLapTimeShort` : moins d'une minute, inchangé.
 */

type Tr = (key: string, vars?: Record<string, unknown>) => string;

/** `sec` : secondes en texte décimal (« 8.127 », « 23.4 »). */
export function lapVoiceText(min: number, sec: string, t: Tr): string {
  if (min <= 0) return t("live.vLapTimeShort", { sec });
  const said = sec.replace(".", t("live.lapVoiceDec"));
  return min === 1
    ? t("live.vLapTime", { min: t("live.vMinOne"), sec: said })
    : t("live.vLapTimeMany", { min, sec: said });
}

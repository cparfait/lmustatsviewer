/**
 * Cohabitation avec un autre ingénieur radio (module pur).
 *
 * Quand un autre logiciel d'annonces vocales tourne en même temps (détecté par
 * `other_engineer_running`), deux voix disent la même chose. Le mode
 * « cohabitation » (réglage, désactivé par défaut) coupe ici le spotter et les
 * annonces qu'un ingénieur radio classique fait déjà (drapeaux, positions,
 * écarts, chronos, pénalités, limiteur, temps restant…) et garde ce qui fait la
 * valeur propre de l'app : stratégie (fenêtre d'arrêt, arrêts des rivaux,
 * trafic multiclasse), météo et prévision, pneus pluie / slicks, batterie
 * hybride, alertes « préviens-moi », coach.
 */

import type { Candidate } from "./arbiter";

/** Préfixes de clés d'annonces en doublon avec un ingénieur radio classique. */
const OVERLAP = [
  "flag:",
  "fuel:laps",
  "fuel:refuel",
  "pos:",
  "gap:",
  "blue",
  "lap:",
  "delta",
  "sector:",
  "penalty",
  "pen:",
  "limits:",
  "pit:request",
  "pit:exit",
  "pit:done",
  "vigie:",
  "time:",
  "race:",
  "fastest",
  "mech:",
  "tyres:cold",
  "tyres:wear",
  "tyres:hot",
  "closing:",
  "opening:",
  "sc:",
  "fo:",
  "msg:",
  "pressure:",
  "dirt",
  "lock:",
  "crash:",
  "push:",
  "pitx:",
];

export function overlapsOtherEngineer(key: string): boolean {
  return OVERLAP.some((p) => key.startsWith(p));
}

/** Retire les annonces en doublon quand la cohabitation est active. */
export function coexistFilter(cands: Candidate[], active: boolean): Candidate[] {
  return active ? cands.filter((c) => !overlapsOtherEngineer(c.key)) : cands;
}

/**
 * Annonces que le directeur de course de LMU 1.5 dit déjà (relevé de
 * `RaceDirector.mas`, `docs/lmu-sounds/RACEDIRECTOR.md`) : drapeaux et
 * neutralisations, décompte de départ, jaune de secteur, drapeau bleu, limites de
 * piste (avertissement et tour supprimé), voie des stands ouverte/fermée,
 * contresens, phares, **pénalités** (`SayPenaltyReason`, `PlayerReceivePitSpeeding`…)
 * et **disqualification** (`PlayerReceiveDQ`), dernier tour, damier, piste
 * glissante/mouillée. Décision du mainteneur (2026-12-09, « je ne veux pas de
 * doublons ») : tout cela se tait quand le directeur est actif, quitte à ce que
 * l'app ne le redise pas — sauf l'avertissement de limites, que le jeu ne dit qu'au
 * niveau « complet » (voir `overlapsGameDirector`).
 * Restent à l'app ce que le directeur ne dit pas : qu'une pénalité est **purgée**
 * (`pen:served`), le rythme des coupures
 * (`limits:pace`), le briefing de grille, la stratégie, les pneus, la météo à venir…
 */
const DIRECTOR_EXACT = new Set([
  "penalty",
  "msg:dq",
  "race:start",
  "sector:yellow",
  "blue",
  "lap:cancelled",
  "sc:out",
  "sc:in",
  "sc:pits",
  "msg:wrongWay",
  "msg:headlights",
  "msg:blueWarning",
  "race:final",
  "race:chequered",
  "weather:grip",
]);
const DIRECTOR_PREFIX = ["flag:", "blue:", "sector:clear"];
/** Ce que l'app garde même directeur actif (le directeur ne le dit pas). */
const DIRECTOR_KEEP = new Set(["pen:served", "limits:pace"]);

/**
 * `full` = directeur au niveau « complet » (`Race Director Audio` = 2). L'avertissement
 * de limites de piste (`TrackLimits`, `audioVerbosity={full:…}`) n'est dit par le jeu
 * qu'à ce niveau : en « limité », l'app le garde (sinon personne ne le dit).
 */
export function overlapsGameDirector(key: string, full = true): boolean {
  if (DIRECTOR_KEEP.has(key)) return false;
  if (key.startsWith("limits:")) return full;
  return DIRECTOR_EXACT.has(key) || DIRECTOR_PREFIX.some((p) => key.startsWith(p));
}

/**
 * Cohabitation avec les voix du jeu : quand le réglage est actif et que le
 * directeur de course parle, l'ingénieur lui laisse ses annonces.
 */
export function gameVoicesFilter(cands: Candidate[], directorOn: boolean, directorFull = true): Candidate[] {
  return directorOn ? cands.filter((c) => !overlapsGameDirector(c.key, directorFull)) : cands;
}

/**
 * Voix du jeu qui doublent l'ingénieur : directeur de course (LMU 1.5, drapeaux,
 * pénalités, départ, voie des stands) et spotter (« voiture à gauche »). Un réglage
 * absent du profil (ancienne version du jeu) compte comme coupé. Le spotter passe
 * par le directeur (mêmes sons, `RaceDirector.mas`) : directeur coupé, il se tait
 * aussi (constaté en jeu, 2026-12-09).
 */
export function gameVoicesOn(s: {
  raceDirectorAudio: number | null;
  spotterDetail: number | null;
  spotterVolume: number | null;
}): { director: boolean; directorFull: boolean; spotter: boolean } {
  const director = (s.raceDirectorAudio ?? 0) > 0;
  return {
    director,
    // 0 = Off, 1 = limité, 2 = complet (maximum relevé dans `/rest/options/settings`).
    directorFull: (s.raceDirectorAudio ?? 0) >= 2,
    spotter: director && (s.spotterDetail ?? 0) > 0 && (s.spotterVolume ?? 1) > 0,
  };
}

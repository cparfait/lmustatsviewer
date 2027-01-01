/**
 * Catalogue des annonces vocales Live + moteur de personnalisation.
 *
 * Les textes par défaut vivent dans les bundles i18n (`live.v*`). L'utilisateur
 * peut les **personnaliser** depuis la Config : on injecte alors le texte custom
 * dans i18next via `addResource()` — les appels `t("live.v*")` dans `Live.tsx`
 * renvoient automatiquement la version personnalisée, **interpolation comprise**.
 *
 * Périmètre (décision 2026-06-02) : édition de la **langue active uniquement**.
 * Les overrides sont néanmoins stockés par langue (`{ fr: {...}, en: {...} }`)
 * pour qu'un texte FR ne soit jamais prononcé dans une session EN.
 */

import i18n from "@/i18n";
import { config } from "@/lib/api";
import { unitSegmentText } from "@/lib/unitPhrases";
import { isSegmentTemplateKey, type SegmentEntry } from "@/lib/cloudVoiceSegments";
import { dictLang, loadDict, loadedDict, setDictPatcher } from "@/i18n/dicts";

// ── Catalogue (déclencheurs documentés via les clés `vmWhen*`) ─────────────────

export interface VoiceMsgDef {
  /** Suffixe de clé i18n sous `live.` (ex. « vFlagGreen »). */
  key: string;
  /** Placeholders obligatoires à conserver dans le texte (ex. ["n"]). */
  vars: string[];
  /** Valeurs d'exemple pour le bouton « Tester ». */
  sample?: Record<string, string | number>;
  /** Vrai si l'annonce est suivie d'un temps au tour parlé (vBestLap/vLastLap). */
  appendTime?: boolean;
}

export interface VoiceMsgGroup {
  /** Identifiant — libellé i18n `vmCat<Id>`, icône mappée dans la modale. */
  id:
    | "flags"
    | "fuel"
    | "tyres"
    | "positions"
    | "rivals"
    | "sectors"
    | "laps"
    | "incidents"
    | "mech"
    | "pits"
    | "race"
    | "weather"
    | "fastest"
    | "corners";
  items: VoiceMsgDef[];
}

export const VOICE_MESSAGE_GROUPS: VoiceMsgGroup[] = [
  {
    id: "flags",
    items: [
      { key: "vFlagGreen", vars: [] },
      { key: "vFlagYellow", vars: [] },
      { key: "vFlagFcy", vars: [] },
      { key: "vFlagStopped", vars: [] },
      // Neutralisations (zone « Rules » du plugin) : voiture de sécurité, ordre figé.
      { key: "vScOut", vars: [] },
      { key: "vScIn", vars: [] },
      { key: "vRestart", vars: [] },
      { key: "vPitsClosed", vars: [] },
      { key: "vPitsClosedBox", vars: [] },
      { key: "vPitsOpen", vars: [] },
      { key: "vFoSlot", vars: ["p"], sample: { p: 7 } },
      { key: "vFoSlotCol", vars: ["p", "col"], sample: { p: 7, col: "de gauche" } },
      { key: "vFoFollow", vars: ["name"], sample: { name: "Martin" } },
      { key: "vFoFollowCol", vars: ["name", "col"], sample: { name: "Martin", col: "de gauche" } },
      { key: "vFoFollowSc", vars: [] },
      { key: "vFoCatchUp", vars: ["name"], sample: { name: "Martin" } },
      { key: "vFoCatchUpSc", vars: [] },
      { key: "vFoAllowPass", vars: ["name"], sample: { name: "Martin" } },
      { key: "vFoNoPassSc", vars: [] },
      // Neutralisation : rentrer ou rester dehors (réglage).
      { key: "vCautionBox", vars: [] },
      { key: "vCautionStay", vars: [] },
      { key: "vCautionTyres", vars: [] },
      { key: "vCautionSaved", vars: ["n"], sample: { n: 3 } },
    ],
  },
  {
    id: "fuel",
    items: [
      { key: "vRatioLow", vars: ["menu", "need"], sample: { menu: "1,02", need: "1,05" } },
      { key: "vRatioLowLaps", vars: ["menu", "need", "n"], sample: { menu: "1,02", need: "1,05", n: 2 } },
      { key: "vRatioHigh", vars: ["menu", "need"], sample: { menu: "1,02", need: "1,05" } },
      { key: "vRatioAsk", vars: ["v"], sample: { v: "1,05" } },
      { key: "vFuelLaps", vars: ["n"], sample: { n: 3 } },
      { key: "vRefuelNeeded", vars: [] },
      { key: "vFuelBeforeEnergy", vars: [] },
    ],
  },
  {
    id: "tyres",
    items: [
      { key: "vColdTyres", vars: [] },
      { key: "vTyreWear", vars: [] },
      { key: "vTyreCliff", vars: ["s"], sample: { s: "0.8" } },
      { key: "vPuncture", vars: [] },
      { key: "vSpinBrake", vars: [] },
      { key: "vSpinBrakeAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vSpinLift", vars: [] },
      { key: "vSpinLiftAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vSpinPower", vars: [] },
      { key: "vSpinPowerAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vSpinSpeed", vars: [] },
      { key: "vSpinSpeedAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vPunctureWheel", vars: ["wheel"], sample: { wheel: "avant gauche" } },
      { key: "vTyreOverheat", vars: [] },
      { key: "vTyresToWets", vars: [] },
      { key: "vTyresToSlicks", vars: [] },
      { key: "vStartGarageWets", vars: [] },
      { key: "vStartGarageSlicks", vars: [] },
      { key: "vStartAskWets", vars: [] },
      { key: "vStartAskSlicks", vars: [] },
      { key: "vStartGridWets", vars: [] },
      { key: "vStartGridSlicks", vars: [] },
      { key: "vPressureLoss", vars: ["wheel"], sample: { wheel: "avant gauche" } },
      { key: "vPressureOk", vars: [] },
      { key: "vPressureOut", vars: ["list"], sample: { list: "avant gauche +8" } },
      { key: "vTyresDirty", vars: [] },
    ],
  },
  {
    id: "mech",
    items: [
      { key: "vWheelDetached", vars: [] },
      { key: "vWheelDetachedWheel", vars: ["wheel"], sample: { wheel: "arrière droite" } },
      { key: "vBrakeOverheat", vars: [] },
      { key: "vBrakeHotFront", vars: [] },
      { key: "vBrakeHotRear", vars: [] },
      { key: "vBrakePads", vars: ["pct"], sample: { pct: 22 } },
      { key: "vSuspensionDamage", vars: ["wheels"], sample: { wheels: "FL" } },
      { key: "vAeroLight", vars: [] },
      { key: "vAeroHeavy", vars: [] },
      { key: "vEngineTemp", vars: [] },
      { key: "vBatteryCritical", vars: ["soc"], sample: { soc: 12 } },
      { key: "vBatteryDeficit", vars: ["d"], sample: { d: 9 } },
      { key: "vBatterySaturated", vars: [] },
    ],
  },
  {
    id: "positions",
    items: [
      { key: "vPosGain", vars: ["p"], sample: { p: 3 } },
      { key: "vPosGainNext", vars: ["p", "name", "gap"], sample: { p: 3, name: "Martin", gap: "1.8" } },
      { key: "vPosGainPass", vars: ["p"], sample: { p: 3 } },
      { key: "vPosGainPit", vars: ["p", "name"], sample: { p: 3, name: "Martin" } },
      { key: "vPosGainPitAnon", vars: ["p"], sample: { p: 3 } },
      { key: "vPosGainSlow", vars: ["p", "name"], sample: { p: 3, name: "Martin" } },
      { key: "vPosGainSlowAnon", vars: ["p"], sample: { p: 3 } },
      { key: "vPosGainOut", vars: ["p"], sample: { p: 3 } },
      { key: "vRivalPenalty", vars: ["name", "p"], sample: { name: "Martin", p: 4 } },
      { key: "vRivalPenaltyPos", vars: ["p"], sample: { p: 4 } },
      { key: "vPosLoss", vars: ["p"], sample: { p: 5 } },
      { key: "vTakeLead", vars: [] },
      { key: "vTakeClassLead", vars: ["cls"], sample: { cls: "LMP3" } },
      { key: "vPodium", vars: ["p"], sample: { p: 2 } },
    ],
  },
  {
    id: "rivals",
    items: [
      { key: "vPassBehind", vars: ["cls"], sample: { cls: "Hypercar" } },
      { key: "vGroupBehind", vars: ["n", "cls"], sample: { n: 2, cls: "Hypercar" } },
      { key: "vRivalDamageAhead", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalDamageBehind", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRetiredAhead", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRetiredAheadDirect", vars: [] },
      { key: "vRetiredAheadAnon", vars: [] },
      { key: "vDqAhead", vars: ["name"], sample: { name: "Martin" } },
      { key: "vDqAheadAnon", vars: [] },
      { key: "vRiskyAhead", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRiskyBehind", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRiskyAheadAnon", vars: [] },
      { key: "vRiskyBehindAnon", vars: [] },
      { key: "vRiskyAheadNo", vars: ["no"], sample: { no: "7" } },
      { key: "vRiskyBehindNo", vars: ["no"], sample: { no: "7" } },
      { key: "vRivalSwapAhead", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalSwapBehind", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalTyres4", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalTyresNone", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalTyresSome", vars: ["name", "n"], sample: { name: "Martin", n: 2 } },
      { key: "vSectorDuelBoth", vars: ["name", "a", "sa", "b", "sb"], sample: { name: "Martin", a: 2, sa: 1, b: 4, sb: 3 } },
      { key: "vSectorDuelGain", vars: ["name", "a", "sa"], sample: { name: "Martin", a: 2, sa: 1 } },
      { key: "vSectorDuelLoss", vars: ["name", "b", "sb"], sample: { name: "Martin", b: 4, sb: 3 } },
      // Spotter de proximité (réglage, bêta).
      { key: "vSpotLeft", vars: [] },
      { key: "vSpotRight", vars: [] },
      { key: "vSpotThree", vars: [] },
      { key: "vSpotClear", vars: [] },
      { key: "vSpotClearLeft", vars: [] },
      { key: "vSpotClearRight", vars: [] },
      { key: "vSpotStill", vars: [] },
      { key: "vGapAhead", vars: [] },
      { key: "vUnderAttack", vars: [] },
      // Variantes nommées (réglage « noms des rivaux »).
      { key: "vGapAheadName", vars: ["name"], sample: { name: "Martin" } },
      { key: "vUnderAttackName", vars: ["name"], sample: { name: "Martin" } },
      { key: "vGapLeader", vars: ["time"], sample: { time: "12 secondes" } },
      { key: "vGapsBoth", vars: ["ahead", "behind"], sample: { ahead: "2.3 secondes", behind: "1.8 secondes" } },
      { key: "vGapsAhead", vars: ["ahead"], sample: { ahead: "2.3 secondes" } },
      { key: "vDuelZone", vars: ["s", "name"], sample: { s: "0.3", name: "Martin" } },
      { key: "vDuelZoneAt", vars: ["s", "corner", "name"], sample: { s: "0.3", corner: "5", name: "Martin" } },
      { key: "vGapsBehind", vars: ["behind"], sample: { behind: "1.8 secondes" } },
      { key: "vClosingAhead", vars: ["name", "d", "n"], sample: { name: "Martin", d: "0.4", n: 6 } },
      { key: "vPullingAway", vars: ["name", "d"], sample: { name: "Martin", d: "0.3" } },
      { key: "vClosingBehind", vars: ["name", "d", "n"], sample: { name: "Martin", d: "0.5", n: 4 } },
      { key: "vDroppingBehind", vars: ["name", "d"], sample: { name: "Martin", d: "0.3" } },
      { key: "vRivalPitAheadBehind", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalPitAheadFront", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalPitAheadClose", vars: ["name"], sample: { name: "Martin" } },
      { key: "vRivalPitBehind", vars: ["name"], sample: { name: "Martin" } },
      { key: "vLeaderPit", vars: ["name"], sample: { name: "Martin" } },
      { key: "vLeaderPitStint", vars: ["name", "n"], sample: { name: "Martin", n: 24 } },
    ],
  },
  {
    id: "laps",
    items: [
      { key: "vLapCancelled", vars: [] },
      { key: "vLapCancelledBest", vars: [] },
      { key: "vBoxPlanned", vars: [] },
      { key: "vTyresReady", vars: [] },
      { key: "vBestLap", vars: [], appendTime: true },
      { key: "vLastLap", vars: [], appendTime: true },
    ],
  },
  {
    id: "sectors",
    items: [
      { key: "vBestSector", vars: ["sector"], sample: { sector: "S2" } },
      { key: "vPurpleSector", vars: [] },
      { key: "vDeltaGain", vars: ["d"], sample: { d: "0.3" } },
      { key: "vDeltaLoss", vars: ["d"], sample: { d: "0.2" } },
      { key: "vSectorLost", vars: ["s", "d"], sample: { s: 2, d: "0.4" } },
      { key: "vWeakSector", vars: ["s", "d"], sample: { s: 2, d: "0.2" } },
    ],
  },
  {
    id: "incidents",
    items: [
      { key: "vRejoinWait", vars: [] },
      { key: "vRejoinWaitOff", vars: [] },
      { key: "vRejoinGo", vars: [] },
      { key: "vHazardAheadAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vHazardGroup", vars: ["n"], sample: { n: 2 } },
      { key: "vHazardGroupAt", vars: ["n", "corner"], sample: { n: 2, corner: "5" } },
      { key: "vHazardCls", vars: ["cls", "side", "at"], sample: { cls: "LMP2", side: ", côté droit", at: ", au virage 5" } },
      { key: "vHazardClsOff", vars: ["cls", "side", "at"], sample: { cls: "LMP2", side: ", côté droit", at: ", au virage 5" } },
      { key: "vCrashCls", vars: ["cls", "side", "at"], sample: { cls: "LMP2", side: ", côté droit", at: ", au virage 5" } },
      { key: "vOffTrackCls", vars: ["cls", "side", "at"], sample: { cls: "LMP2", side: ", côté droit", at: ", au virage 5" } },
      { key: "vHazardOffAhead", vars: [] },
      { key: "vHazardOffAheadAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vCrashAhead", vars: [] },
      { key: "vCrashAheadAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vOffTrackAhead", vars: [] },
      { key: "vOffTrackAheadAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vHazardClear", vars: [] },
      { key: "vHazardClearAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vWrongWayCar", vars: [] },
      { key: "vCrippled", vars: [] },
      { key: "vWrongWayCarAt", vars: ["corner"], sample: { corner: "5" } },
      { key: "vSectorYellow", vars: ["n"], sample: { n: 2 } },
      { key: "vSectorYellowAt", vars: ["n", "corner"], sample: { n: 2, corner: "5" } },
      { key: "vSectorClear", vars: ["n"], sample: { n: 2 } },
      { key: "vFcyPrep", vars: [] },
      { key: "vFcyCount", vars: [] },
      { key: "vTrackSlippery", vars: [] },
      { key: "vTrackWet", vars: [] },
      { key: "vNightfall", vars: [] },
      { key: "vDaybreak", vars: [] },
      { key: "vHeadlightsNight", vars: [] },
      { key: "vRubberUp", vars: [] },
      { key: "vRubberDown", vars: [] },
      { key: "vRubberGreen", vars: [] },
      { key: "vContactWith", vars: ["name"], sample: { name: "Martin" } },
      { key: "vContactOk", vars: [] },
      { key: "vContactNoMore", vars: [] },
      { key: "vContactLight", vars: [] },
      { key: "vPenalty", vars: [] },
      { key: "vOverheat", vars: [] },
      { key: "vDamage", vars: [] },
      // Centre de messages du jeu : type et cause de la pénalité, avertissements.
      { key: "vPen_stopGo", vars: ["cause"], sample: { cause: "coupure de piste" } },
      { key: "vPen_driveThrough", vars: ["cause"], sample: { cause: "excès de vitesse dans les stands" } },
      { key: "vPen_time", vars: ["cause"], sample: { cause: "coupure de piste" } },
      { key: "vPenaltyServed", vars: [] },
      { key: "vDriverSwap", vars: ["driver"], sample: { driver: "J. Martin" } },
      { key: "vDriverSwapAnon", vars: [] },
      { key: "vDriverSwapYou", vars: [] },
      // Reprise du volant : morceaux du résumé (`takeoverBrief.ts`), dits à la suite.
      { key: "vTakeoverPos", vars: ["p"], sample: { p: 4 } },
      { key: "vTakeoverPosClass", vars: ["p"], sample: { p: 2 } },
      { key: "vTakeoverFuel", vars: ["n"], sample: { n: 12 } },
      { key: "vTakeoverEnergy", vars: ["n"], sample: { n: 11 } },
      { key: "vTakeoverStop", vars: ["n"], sample: { n: 9 } },
      { key: "vTakeoverTyres", vars: ["n"], sample: { n: 64 } },
      { key: "vTakeoverDamage", vars: [] },
      { key: "vTakeoverRain", vars: ["n"], sample: { n: 15 } },
      { key: "vTakeoverAhead", vars: ["gap"], sample: { gap: "3.4" } },
      { key: "vTakeoverBehind", vars: ["gap"], sample: { gap: "1.8" } },
      { key: "vPenOneLap", vars: [] },
      { key: "vPenEnterPits", vars: [] },
      { key: "vLapAllowance", vars: [] },
      { key: "vTooSlow", vars: [] },
      { key: "vUnsportsmanlike", vars: [] },
      { key: "vWrongWay", vars: [] },
      { key: "vHeadlights", vars: [] },
      { key: "vHeadlightFlash", vars: [] },
      { key: "vBlueWarning", vars: [] },
      { key: "vDisqualified", vars: ["cause"], sample: { cause: "nombre de tours dépassé" } },
      { key: "vTrackLimits", vars: ["n", "max"], sample: { n: 0.5, max: 6 } },
      { key: "vTrackLimitsLast", vars: ["n", "max"], sample: { n: 5.25, max: 6 } },
      { key: "vLapInvalidated", vars: [] },
      { key: "vCrashCheck", vars: [] },
      { key: "vCrashResume", vars: [] },
      { key: "vPenMenuSet", vars: [] },
      { key: "vTrackLimitsPace", vars: [] },
      { key: "vHazardAhead", vars: [] },
    ],
  },
  {
    id: "pits",
    items: [
      { key: "vBoxCount1", vars: [] },
      { key: "vBoxNow", vars: [] },
      { key: "vPenMenuRestored", vars: [] },
      { key: "vPenMenuNotRestored", vars: [] },
      { key: "vTyreStockNone", vars: [] },
      { key: "vTyreStockOneSet", vars: [] },
      { key: "vTyreStockLow", vars: ["n"], sample: { n: 2 } },
      { key: "vPitRequest", vars: [] },
      { key: "vPitStopBrief", vars: ["s", "work"], sample: { s: 34, work: "quatre pneus et carburant" } },
      { key: "vPitStopBriefShort", vars: ["s"], sample: { s: 34 } },
      { key: "vPitExitLimiter", vars: [] },
      { key: "vPitGo", vars: [] },
      { key: "vPitDone", vars: [] },
      { key: "vStopTyreMissed", vars: ["wheels"], sample: { wheels: "avant gauche, avant droite" } },
      { key: "vPitWindowOpen", vars: ["lap"], sample: { lap: 26 } },
      { key: "vPitWindowClosing", vars: ["lap"], sample: { lap: 26 } },
      { key: "vBoxBox", vars: [] },
      { key: "vBoxBoxEnergy", vars: [] },
      { key: "vPitLaneLimiter", vars: [] },
      { key: "vLimiterForgotten", vars: [] },
      { key: "vPitEntryLimiter", vars: [] },
      { key: "vPitExitLimiterOn", vars: [] },
      { key: "vPitEntrySoon", vars: [] },
      { key: "vCrewReady", vars: [] },
      { key: "vBoxOccupied", vars: ["name"], sample: { name: "Martin" } },
      { key: "vExitTraffic", vars: [] },
      { key: "vRivalExiting", vars: ["name"], sample: { name: "Martin" } },
    ],
  },
  {
    id: "race",
    items: [
      { key: "vGridFuelTight", vars: [] },
      { key: "vGridFuelShort", vars: ["n"], sample: { n: 2 } },
      { key: "vGarageFuelShort", vars: ["n"], sample: { n: 1.5 } },
      { key: "vGarageEnergyShort", vars: ["n"], sample: { n: 1.5 } },
      { key: "vGridSetupUnsaved", vars: [] },
      { key: "vGridSetupQuali", vars: [] },
      { key: "vGridLowWheel", vars: ["wheel", "n"], sample: { wheel: "avant gauche", n: 2 } },
      { key: "vGridSlot", vars: ["p"], sample: { p: 7 } },
      { key: "vGridSlotClass", vars: ["p", "c"], sample: { p: 7, c: 2 } },
      // Préfixe d'une annonce coupée puis redite (« Je répète : … »).
      { key: "vRepeatPrefix", vars: [] },
      { key: "vFinalLap", vars: [] },
      { key: "vHalfway", vars: [] },
      { key: "vBlueFlag", vars: [] },
      { key: "vTimeRemaining", vars: ["min"], sample: { min: 5 } },
      { key: "vLastMinute", vars: [] },
      { key: "vTrafficPack", vars: ["n", "cls", "when"], sample: { n: 4, cls: "GT3", when: "dans 2 tours" } },
      { key: "vFasterBehind", vars: ["cls", "s"], sample: { cls: "Hypercar", s: 10 } },
      { key: "vFasterContact", vars: ["cls", "s"], sample: { cls: "Hypercar", s: 15 } },
      { key: "vFasterContactAt", vars: ["cls", "s", "corner"], sample: { cls: "Hypercar", s: 15, corner: "5" } },
      { key: "vTierTarget", vars: ["time"], sample: { time: "1:42.8" } },
      { key: "vTierCrossed", vars: ["time"], sample: { time: "1:42.3" } },
      { key: "vTierTop", vars: [] },
      { key: "vFormation", vars: ["fuel"], sample: { fuel: 72 } },
      { key: "vStart30", vars: [] },
      { key: "vStart10", vars: [] },
      { key: "vChequered", vars: [] },
      { key: "vChequeredHome", vars: [] },
      { key: "vPostureAttack", vars: [] },
      { key: "vWatchFired", vars: ["what"], sample: { what: "il reste 10 minutes" } },
      { key: "vPlanAsk", vars: ["now", "what"], sample: { now: "Il pleut", what: "pneus pluie" } },
      { key: "vPlanRemind", vars: ["now", "what"], sample: { now: "Il pleut", what: "ce que tu m'as demandé" } },
      { key: "vPushAttack", vars: ["name", "gap", "d"], sample: { name: "Martin", gap: "1.8", d: "0.6" } },
      { key: "vPushDefend", vars: ["name", "d"], sample: { name: "Martin", d: "0.5" } },
      { key: "vAlarm", vars: ["label"], sample: { label: "14 h 30" } },
      // Bilan au damier (calculé sans IA), assemblé morceau par morceau.
      { key: "vDebriefWin", vars: [] },
      { key: "vDebriefPodium", vars: ["p"], sample: { p: 2 } },
      { key: "vDebriefClass", vars: ["p", "n"], sample: { p: 5, n: 14 } },
      { key: "vDebriefOverall", vars: ["p", "n"], sample: { p: 9, n: 19 } },
      { key: "vDebriefNoPlace", vars: [] },
      { key: "vDebriefGain", vars: ["n"], sample: { n: 3 } },
      { key: "vDebriefGain1", vars: [] },
      { key: "vDebriefLost", vars: ["n"], sample: { n: 2 } },
      { key: "vDebriefLost1", vars: [] },
      { key: "vDebriefBest", vars: ["time"], sample: { time: "1:52.3" } },
      { key: "vDebriefBestStops", vars: ["time", "n"], sample: { time: "1:52.3", n: 2 } },
      { key: "vDebriefBestStop1", vars: ["time"], sample: { time: "1:52.3" } },
      { key: "vDebriefEnd", vars: [] },
      // Prévisions d'arrêt des rivaux, vérifiées (`callCheck.ts`).
      { key: "vCallMissBehind", vars: ["name"], sample: { name: "Vanthoor" } },
      { key: "vCallMissFront", vars: ["name"], sample: { name: "Vanthoor" } },
      { key: "vCallsRight", vars: ["n"], sample: { n: 3 } },
      { key: "vDebriefDnf", vars: [] },
      { key: "vDebriefDq", vars: [] },
      // Accueil au circuit (début de session hors course).
      { key: "vArrival", vars: ["track"], sample: { track: "Spa-Francorchamps" } },
      { key: "vArrivalFirst", vars: ["track"], sample: { track: "Spa-Francorchamps" } },
      { key: "vArrivalCommunity", vars: ["time"], sample: { time: "1:50.8" } },
      { key: "vArrivalCommunityTop", vars: [] },
      { key: "vArrivalCommunityGap", vars: ["d"], sample: { d: "10.2" } },
      { key: "vRecallIntro", vars: [] },
      { key: "vRecallLast", vars: ["p", "n"], sample: { p: 5, n: 14 } },
      { key: "vRecallQuit", vars: ["lap"], sample: { lap: 12 } },
      { key: "vRecallRecord", vars: ["time"], sample: { time: "1:52.3" } },
      { key: "vRecallRecordCar", vars: ["time"], sample: { time: "1:52.3" } },
      { key: "vRecallSector", vars: ["s"], sample: { s: 2 } },
      { key: "vRecallFront", vars: ["time"], sample: { time: "1:51.0" } },
      // Tendance de rythme en course.
      { key: "vPaceClimbing", vars: ["d", "name"], sample: { d: "0.4", name: "Martin" } },
      { key: "vPaceHolding", vars: [] },
    ],
  },
  {
    id: "weather",
    items: [
      { key: "vRainStart", vars: [] },
      { key: "vRainStop", vars: [] },
      { key: "vRainHeavier", vars: [] },
      { key: "vRainForecast", vars: ["pct", "when"], sample: { pct: 60, when: "dans environ 12 minutes" } },
      { key: "vRainForecastPossible", vars: ["pct", "when"], sample: { pct: 60, when: "dans environ 12 minutes" } },
      { key: "vRainEnd", vars: ["when"], sample: { when: "dans environ 12 minutes" } },
    ],
  },
  {
    id: "fastest",
    items: [
      { key: "vFastest", vars: ["driver", "time"], sample: { driver: "Martin", time: "1 minute 22.5" } },
      { key: "vFastestYou", vars: ["time"], sample: { time: "1 minute 22.5" } },
      { key: "vFastestClass", vars: ["driver", "time"], sample: { driver: "Martin", time: "1 minute 22.5" } },
      { key: "vFastestYouClass", vars: ["time"], sample: { time: "1 minute 22.5" } },
    ],
  },
  {
    // Coach par virage (§1/§9, P2.2) : format radio « Virage — verbe — 1 chiffre ».
    // {{n}} = numéro de virage, {{d}} = mètres (freinage) ou km/h (vitesse).
    id: "corners",
    items: [
      { key: "vCornerLockup", vars: ["n"], sample: { n: 5 } },
      { key: "vCornerWheelspin", vars: ["n"], sample: { n: 8 } },
      { key: "vCornerConsistency", vars: ["n"], sample: { n: 3 } },
      { key: "vCornerBrakeEarly", vars: ["n", "d"], sample: { n: 3, d: 50 } },
      { key: "vCornerBrakeLate", vars: ["n", "d"], sample: { n: 3, d: 20 } },
      { key: "vCornerOverSlow", vars: ["n", "d"], sample: { n: 7, d: 10 } },
      // Variantes « que d'habitude » (réf périmée §3.3, P3.2).
      { key: "vCornerBrakeEarlyUsual", vars: ["n", "d"], sample: { n: 3, d: 50 } },
      { key: "vCornerBrakeLateUsual", vars: ["n", "d"], sample: { n: 3, d: 20 } },
      { key: "vCornerOverSlowUsual", vars: ["n", "d"], sample: { n: 7, d: 10 } },
      { key: "vCornerEntryFast", vars: ["n"], sample: { n: 6 } },
      { key: "vCornerLateThrottle", vars: ["n"], sample: { n: 9 } },
      { key: "vCornerGripUnused", vars: ["n"], sample: { n: 4 } },
      { key: "vCornerNoTrail", vars: ["n"], sample: { n: 2 } },
      { key: "vCornerThrottleDip", vars: ["n"], sample: { n: 5 } },
      { key: "vCornerCoasting", vars: ["n"], sample: { n: 4 } },
      { key: "vCornerBrakeLight", vars: ["n"], sample: { n: 1 } },
      // Trajectoire (line.ts) : {{d}} = mètres d'écart à la réf (corde, sortie).
      { key: "vCornerMissedApex", vars: ["n", "d"], sample: { n: 4, d: 2 } },
      { key: "vCornerExitUnused", vars: ["n", "d"], sample: { n: 4, d: 3 } },
      // Renforcement positif §1.4 (P2.4) : {{d}} = dixièmes repris.
      { key: "vCornerResolved", vars: ["n", "d"], sample: { n: 3, d: 2 } },
      { key: "vCornerResolvedOne", vars: ["n"], sample: { n: 3 } },
      { key: "vCornerClean", vars: ["n"], sample: { n: 3 } },
      // Coach rigoureux : conseil retiré (il a empiré le passage) + annonce de
      // la vérification ajoutée au conseil la 1ʳᵉ fois.
      { key: "vCornerWorse", vars: ["n"], sample: { n: 3 } },
      { key: "vCornerWatching", vars: [] },
      // Callouts prédictifs Découverte (§8, P3.3) : repère ApexPoints avant le
      // freinage. {{name}} = nom du virage, {{marker}} = panneau (m), {{gear}} = rapport.
      {
        key: "vPredictBrakeGear",
        vars: ["name", "marker", "gear"],
        sample: { name: "Dunlop", marker: 150, gear: 3 },
      },
      { key: "vPredictBrake", vars: ["name", "marker"], sample: { name: "Dunlop", marker: 150 } },
      { key: "vPredictGear", vars: ["name", "gear"], sample: { name: "Dunlop", gear: 3 } },
      { key: "vPredictName", vars: ["name"], sample: { name: "Dunlop" } },
      // Boucle d'apprentissage §11 (P4.1) : rapport « 1+1+1 » + rappel inter-sessions.
      {
        key: "vReportProgress",
        vars: ["n", "d", "made", "total"],
        sample: { n: 3, d: 2, made: 8, total: 10 },
      },
      { key: "vReportCompare", vars: ["n", "what"], sample: { n: 4, what: "+8 m, +3 km/h" } },
      { key: "vReportChantierPace", vars: ["n"], sample: { n: 9 } },
      { key: "vReportChantierConsistency", vars: ["n"], sample: { n: 9 } },
      { key: "vReportCap", vars: ["time"], sample: { time: "3:52.0" } },
      { key: "vRecallChantier", vars: ["n"], sample: { n: 9 } },
      // Suite du rappel, trois passages plus tard (`cornerWork.ts`) : {{d}} dixièmes.
      { key: "vWorkBetter", vars: ["n", "d"], sample: { n: 9, d: 2 } },
      { key: "vWorkSame", vars: ["n"], sample: { n: 9 } },
      { key: "vWorkWorse", vars: ["n", "d"], sample: { n: 9, d: 2 } },
      // Mode Drill §8/§11 (P4.2) : {{n}} = virage, {{c}} = série de passages propres.
      { key: "vDrillNext", vars: ["n"], sample: { n: 3 } },
      { key: "vDrillClean", vars: ["n"], sample: { n: 3 } },
      { key: "vDrillStreak", vars: ["n", "c"], sample: { n: 3, c: 3 } },
      { key: "vDrillNone", vars: [], sample: {} },
      // Coaching de stint §12 (P5.3) : dérive pneus (par virage), lift & coast.
      { key: "vStintTireFade", vars: ["n"], sample: { n: 7 } },
      { key: "vStintLiftCoast", vars: [], sample: {} },
      { key: "vStintLiftCoastEnergy", vars: [], sample: {} },
      // En course, virage le moins coûteux mesuré en essais : {{n}} virage, {{d}} m levés, {{s}} s perdues par tour.
      { key: "vStintLiftCoastWhere", vars: ["n", "d", "s"], sample: { n: 5, d: 50, s: "0.1" } },
      { key: "vStintLiftCoastWhereEnergy", vars: ["n", "d", "s"], sample: { n: 5, d: 50, s: "0.1" } },
      // Lever de pied mesuré en essais (liftMeasure.ts) : {{d}} m levés, {{s}} s perdues, {{f}} L ou % économisés.
      { key: "vStintLiftMeasured", vars: ["n", "d", "s", "f"], sample: { n: 5, d: 50, s: "0.1", f: "0.2" } },
      { key: "vStintLiftMeasuredEnergy", vars: ["n", "d", "s", "f"], sample: { n: 5, d: 50, s: "0.1", f: "0.4" } },
      // Risque + cible de classe §12 (P5.4) : {{n}} virage, {{c}} coupures, {{s}} secteur, {{d}} écart s.
      { key: "vRiskLimits", vars: ["n", "c"], sample: { n: 7, c: 3 } },
      { key: "vClassTarget", vars: ["s", "d"], sample: { s: 2, d: "0.20" } },
    ],
  },
];

// ── Moteur d'overrides ────────────────────────────────────────────────────────

const NS = "translation";
const fullKey = (suffix: string) => `live.${suffix}`;
// Même clé que les dictionnaires : « pt-PT » garde ses textes personnalisés à part de « pt ».
const norm = (lang: string) => dictLang(lang || "fr");

/** lang → suffixe → texte personnalisé. */
type OverrideMap = Record<string, Record<string, string>>;
let overrides: OverrideMap = {};

/**
 * Annonces d'origine d'une langue. Les dictionnaires sont chargés à la demande
 * (`i18n/dicts.ts`) : la langue active et l'anglais le sont toujours ; une autre langue
 * rend `undefined` tant qu'elle n'a pas été lue.
 */
const sourceLive = (lang: string) => loadedDict(lang)?.live;

/** Texte par défaut (bundle i18n) d'une annonce. */
export function defaultText(lang: string, suffix: string): string {
  return (sourceLive(lang) ?? sourceLive("en"))?.[suffix] ?? "";
}

// Une langue chargée plus tard (changement de langue) reçoit ses textes personnalisés
// en même temps que son dictionnaire.
setDictPatcher((lang, dict) => {
  const own = overrides[lang];
  return own && Object.keys(own).length > 0 ? { ...dict, live: { ...dict.live, ...own } } : dict;
});

/**
 * Charge les overrides persistés et les injecte dans i18next. À appeler une
 * fois au démarrage (après l'init i18n), depuis le store applicatif.
 */
export function initVoiceOverrides(raw?: string | null) {
  overrides = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") overrides = parsed as OverrideMap;
    } catch {
      /* JSON corrompu — on repart des défauts */
    }
  }
  for (const lng of Object.keys(overrides)) {
    // Langue pas encore chargée : ne rien poser dans i18next (il croirait le dictionnaire
    // déjà là et ne le chargerait plus) — le patcher ci-dessus s'en charge à la lecture.
    if (!loadedDict(lng)) continue;
    for (const [suffix, text] of Object.entries(overrides[lng])) {
      i18n.addResource(lng, NS, fullKey(suffix), text);
    }
  }
}

/**
 * Gabarits d'annonces de la langue (texte effectif, personnalisé compris) que la
 * voix en ligne sait assembler par morceaux (`cloudVoiceSegments.ts`).
 */
export function segmentTemplates(lang: string): SegmentEntry[] {
  const live = sourceLive(lang);
  if (!live) {
    // Langue de voix pas encore chargée : rien à assembler cette fois, on la demande.
    void loadDict(lang);
    return [];
  }
  return Object.keys(live)
    .filter((k) => typeof live[k] === "string" && isSegmentTemplateKey(k))
    .map((key) => ({ key, text: getMessageText(lang, key) }))
    .filter((e) => typeof e.text === "string" && e.text !== "")
    .map((e) => ({ key: e.key, text: unitSegmentText(e.key, e.text, lang) }));
}

/** Gabarits des deux systèmes d'unités (D-97) : pour fabriquer les paquets de voix. */
export function segmentTemplatesAllUnits(lang: string): SegmentEntry[] {
  const all = segmentTemplates(lang);
  const imperial = all
    .map((e) => ({ key: e.key, text: unitSegmentText(e.key, e.text, lang, { mph: true, imperial: true }) }))
    .filter((e, i) => e.text !== all[i].text);
  return [...all, ...imperial];
}

/** Texte courant (personnalisé si présent, sinon défaut). */
export function getMessageText(lang: string, suffix: string): string {
  return overrides[norm(lang)]?.[suffix] ?? defaultText(lang, suffix);
}

async function persist() {
  for (const l of Object.keys(overrides)) {
    if (Object.keys(overrides[l]).length === 0) delete overrides[l];
  }
  await config.set("voice_overrides", JSON.stringify(overrides));
}

/**
 * Enregistre un texte personnalisé. Un texte vide ou identique au défaut
 * équivaut à une réinitialisation (on évite de stocker un override inutile ou
 * une annonce muette/cassée).
 */
export async function setMessageOverride(lang: string, suffix: string, text: string) {
  const lng = norm(lang);
  const value = text.trim();
  if (value === "" || value === defaultText(lang, suffix)) {
    if (overrides[lng]) delete overrides[lng][suffix];
    i18n.addResource(lng, NS, fullKey(suffix), defaultText(lang, suffix));
  } else {
    overrides[lng] ??= {};
    overrides[lng][suffix] = value;
    i18n.addResource(lng, NS, fullKey(suffix), value);
  }
  await persist();
}

/** Réinitialise une annonce au texte par défaut. */
export async function resetMessageOverride(lang: string, suffix: string) {
  const lng = norm(lang);
  if (overrides[lng]) delete overrides[lng][suffix];
  i18n.addResource(lng, NS, fullKey(suffix), defaultText(lang, suffix));
  await persist();
}

/** Réinitialise toutes les annonces de la langue. */
export async function resetAllOverrides(lang: string) {
  const lng = norm(lang);
  if (overrides[lng]) {
    for (const suffix of Object.keys(overrides[lng])) {
      i18n.addResource(lng, NS, fullKey(suffix), defaultText(lang, suffix));
    }
    delete overrides[lng];
  }
  await persist();
}

/** Remplit les `{{var}}` d'un texte avec des valeurs (pour la prévisualisation). */
export function fillVars(text: string, sample?: Record<string, string | number>): string {
  if (!sample) return text;
  let out = text;
  for (const [k, v] of Object.entries(sample)) {
    out = out.replace(new RegExp(`{{\\s*${k}\\s*}}`, "g"), String(v));
  }
  return out;
}

/** Variables obligatoires absentes du texte (pour avertir l'utilisateur). */
export function missingVars(text: string, def: VoiceMsgDef): string[] {
  return def.vars.filter(
    (v) => !new RegExp(`{{\\s*${v}\\s*}}`).test(text),
  );
}

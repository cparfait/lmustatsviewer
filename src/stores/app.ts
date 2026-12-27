/**
 * Store applicatif V3 (mono-profil).
 *
 * Remplace l'ancien `useProfileStore` multi-profils de la V2. La V3 ne gère
 * qu'un seul joueur : la configuration (chemin du jeu, nom du joueur) est
 * stockée en base via les commandes `config`. Aucune donnée mockée.
 */

import { parseMutedTips, type CoachTipFamily } from "@/lib/coach/tipFamilies";
import { create } from "zustand";
import { noteEngineerActivated } from "@/lib/voiceAsk";
import { config, dictation, indexer, queries, ai, system, isTauri, type PurgeReport, type WheelBinding } from "@/lib/api";
import { setAppTimezone } from "@/lib/utils";
import { preloadStaticData } from "@/lib/staticData";
import { configureVoice, setCloudSegmentSource, setSpeechReplay, setTalkSilence } from "@/lib/voice";
import { cloudVoiceSnapshot, initCloudVoice } from "@/lib/cloudVoice";
import { initPronunciations } from "@/lib/pronunciation";
import { initVoicePersona } from "@/lib/voicePersona";
import { initVoiceOverrides, segmentTemplates } from "@/lib/voiceMessages";
import { METRIC, gameUnits, parseUnitChoice, resolveUnits, setUnits, type UnitChoice, type Units } from "@/lib/units";
import { initCommandOverrides } from "@/lib/spotterCommands";
import { setAsciiSetupNames } from "@/lib/setupVersion";
import { setRadioEnabled, setRadioStyle, toRadioStyle, MAX_VOICE_VOLUME, MAX_BEEP_VOLUME, setBeepVolume, setPitAmbience, setPitAmbienceVolume, type RadioStyle } from "@/lib/radioFx";
import { MAX_AMBIENCE_VOLUME } from "@/lib/pitAmbience";
import { resetRecordsDigestCache } from "@/lib/ai/context/records-context";
import { setRaceStopSource } from "@/lib/lmuRest";
import { setFreeFallbackSource } from "@/lib/ai/freeFallback";
import { getProvider } from "@/lib/ai/providers";
import { coachWasUsed, hasKnownRegieDevice, optInDefault } from "@/lib/optInDefaults";
import { startFirstName } from "@/lib/driverName";
import { logError } from "@/lib/log";
import { APP_VERSION } from "@/lib/appVersion";
import {
  parseExtras,
  parsePreset,
  parsePressureUnitChoice,
  parsePressureWindows,
  parseWheelActions,
  DEFAULT_EXTRAS,
  RACE_PROFILES,
  type RadioExtra,
  type RadioPreset,
  type WheelAction,
} from "@/lib/radioSettings";
import { autoPressureUnit, type PressureUnit, type PressureUnitChoice, type PressureWindow } from "@/lib/engineer/pressures";
import { setRadioRounding } from "@/lib/engineer/rounding";
import { parsePresence, type CoachPresence } from "@/lib/coach/presence";
import {
  setCustomProviders,
  newCustomProviderId,
  type CustomProviderDef,
} from "@/lib/ai/providers/custom";
import { OLLAMA_DEFAULT_PORT, parseOllamaPort, setOllamaPort, setOllamaThink } from "@/lib/ai/providers/ollama";
import type {
  BestLapRow,
  DashboardStats,
  FilterOptions,
  IndexReport,
} from "@/lib/api";

// Annonces chiffrées de la voix en ligne : reconnues parmi les gabarits effectifs
// (personnalisations comprises, relues à chaque annonce).
setCloudSegmentSource(segmentTemplates);

/** Pose les unités de la fenêtre principale ; renvoie ce que le store doit retenir. */
function applyUnits(units: Units, pressure: PressureUnitChoice) {
  setUnits(units);
  return { units, pressureUnit: pressure === "game" ? autoPressureUnit(units.imperial) : pressure };
}

/** Unités au démarrage : choix du joueur, ou dernières lues dans le jeu (relues juste après). */
function bootUnits(cfg: Record<string, string>) {
  const unitChoice = parseUnitChoice(cfg.unit_system);
  const speedChoice = parseUnitChoice(cfg.unit_speed);
  let last: Partial<Units> | null = null;
  try {
    last = JSON.parse(cfg.units_game_last || "null");
  } catch {
    /* valeur illisible : métrique en attendant la lecture du jeu */
  }
  const unitsGame: Units = { mph: last?.mph === true, imperial: last?.imperial === true };
  const units = resolveUnits(speedChoice, unitChoice, unitsGame);
  return { unitChoice, speedChoice, unitsGame, ...applyUnits(units, parsePressureUnitChoice(cfg.pressure_unit)) };
}

/**
 * Version de la logique d'indexation. À **incrémenter** dès que le parser ou
 * l'indexeur change de comportement : au démarrage, si la base a été indexée
 * avec une version antérieure, une réindexation complète est forcée.
 */
// 3 : carburant de départ lu au tour 1 seulement (D-114).
const INDEX_LOGIC_VERSION = "3";

/** Horodatage de la dernière sync silencieuse (anti-rebond du focus fenêtre). */
let _lastQuietSync = 0;

interface AppState {
  // Cycle de vie
  configLoaded: boolean;
  /** true quand le dossier de résultats est configuré (= onboarding fait). */
  isConfigured: boolean;
  /**
   * L'utilisateur a choisi d'entrer dans l'app sans configurer (pas le jeu
   * installé, découverte de l'outil…). **Volontairement non persisté** : au
   * prochain lancement, si rien n'est renseigné, l'onboarding est reproposé.
   */
  onboardingSkipped: boolean;
  /**
   * Onboarding en cours (import lancé, bilan pas encore validé). `runSetup` passe
   * `isConfigured` à vrai dès la fin de l'import : sans ce drapeau, l'app quittait
   * l'onboarding avant l'écran « Configuration terminée », dont le bouton ouvre la
   * visite guidée — qui ne s'affichait donc jamais après la première configuration.
   */
  onboardingActive: boolean;
  setOnboardingActive: (active: boolean) => void;

  // Configuration
  playerName: string;
  lmuPath: string;
  resultsDir: string;
  telemetryDir: string;

  // Préférences applicatives (persistées en config)
  timezone: string;
  autoIndex: boolean;
  systemTray: boolean;
  autoUpdate: boolean;
  /** Afficher les tiers ohne_speed dans Sessions, SessionDetail et LapChartModal. */
  showOhneSpeed: boolean;
  /** Carte Live : mes incidents passés sur ce circuit (chocs, coupures, sorties). */
  mapIncidents: boolean;
  /** Cartes « nord en haut » (repère brut) au lieu de la rotation automatique. */
  mapNorthUp: boolean;
  /** Réglage « Unités » : celles du jeu (défaut), métrique ou impérial (D-97). */
  /** Choix pour tout sauf la vitesse, et choix pour la vitesse : deux réglages, comme dans LMU. */
  unitChoice: UnitChoice;
  speedChoice: UnitChoice;
  /** Dernières unités lues dans LMU. */
  unitsGame: Units;
  /** Les unités en service viennent d'être lues dans LMU (repère vert de la Configuration). */
  unitsRead: boolean;
  /** Unités en service, déduites de `unitChoice` et des réglages du jeu. */
  units: Units;
  /** L'app peut écrire dans le jeu (menu des stands) — expérimental, coupé par défaut. */
  gameWrites: boolean;
  /** Réglage automatique de l'énergie au menu des stands (exige `gameWrites`). */
  pitAutoEnergy: boolean;
  /** Courte animation (volet + titre) au lancement de l'app. */
  launchIntro: boolean;
  /** Propose d'ouvrir la page Live quand une séance démarre dans le jeu. */
  liveSuggest: boolean;
  /** Fenêtre « Mise à jour installée » au premier lancement après une mise à jour. */
  whatsNew: boolean;
  /** Dernière version dont le pilote a vu les nouveautés ("" = avant ce suivi). */
  lastSeenVersion: string;
  /** Choix Derek / Nina déjà proposé sur ce PC (assistant, ou page après la mise à jour). */
  engineerPicked: boolean;
  /** Pont REST : interroger aussi les écrans du jeu au garage, en pause et aux
   *  menus (ancien comportement ; off par défaut, LMU y plante parfois). */
  restPollOffTrack: boolean;
  /** Pénalités en attente lues sur le flux « interface » du jeu (websocket local,
   *  nouveauté de veille : off par défaut). Appliqué à chaud côté Rust. */
  uiPenaltyFeed: boolean;
  /** Rythme cible de l'overlay live (clé tier ohne_speed : alien/competitive/good/midpack). */
  overlayTargetTier: string;
  /** Modules du menu activés (clé nav → bool). Absent/true = visible. */
  menuModules: Record<string, boolean>;
  /** Annonces vocales sur la page Live (off par défaut). */
  voiceAnnouncements: boolean;
  /**
   * Annonces coupées en voiture (« tais-toi », bouton du volant, raccourci Mute), pas
   * dans la configuration : l'ingénieur continue à veiller et ne dit plus que
   * l'alerte de sécurité « attends » au retour en piste. Non mémorisé.
   */
  voiceMutedInCar: boolean;
  /** Coach par virage — mode Drill (§8/§11) : entraînement ciblé sur les virages-chantiers. */
  coachDrill: boolean;
  /** Coach par virage — coaching de stint (§12) : dérive pneus, lift & coast, out-lap. */
  coachStint: boolean;
  /** Coach par virage — coaching du risque + cible de classe (§12) : track_limits + secteurs. */
  coachRisk: boolean;
  /** voiceURI de la voix système choisie par langue ("" / absent = auto). */
  voiceUriByLang: Record<string, string>;
  /** id du modèle Piper choisi par langue ("" / absent = défaut de la langue). */
  piperVoiceByLang: Record<string, string>;
  /** Locuteur Piper choisi par langue (modèles multi-locuteur type MLS). Défaut 0. */
  piperSpeakerByLang: Record<string, number>;
  /** Vitesse de parole des annonces (0.5–2, défaut 1.05). */
  voiceRate: number;
  /** Volume des annonces (0–1, défaut 0.8) — pour l'équilibrer avec le jeu. */
  voiceVolume: number;
  /** Volume des bips et du souffle par rapport à la voix (0–3, défaut 1). */
  beepVolume: number;
  /** Effet radio/talkie (bips + souffle) autour des annonces (défaut on). */
  voiceRadio: boolean;
  /** Spotter à la demande (raccourcis globaux Statut/Mute/Répète). Défaut off. */
  spotterEnabled: boolean;
  /** Accélérateur global « Statut » (format Tauri, ex. "Alt+S"). */
  spotterKeyStatus: string;
  /** Accélérateur global « Mute » (coupe/réactive les annonces). */
  spotterKeyMute: string;
  /** Accélérateur global « Répète » (rejoue la dernière annonce). */
  spotterKeyRepeat: string;
  /** Accélérateur push-to-talk « Parler » (Couche 2 : reconnaissance par commandes). */
  spotterKeyTalk: string;
  /** Accélérateur push-to-talk « Parler au Coach IA » (dictée libre → réponse LLM parlée). */
  spotterKeyCoach: string;
  /** Accélérateur global « Afficher/Masquer les overlays » ("" = désactivé). */
  overlayToggleKey: string;
  /** Mode du « Parler » : maintenir la touche (`hold`) ou appui/re-appui (`toggle`). */
  spotterPttMode: "hold" | "toggle";
  /** Perte estimée au stand (s) — base de la prédiction « sortie stands » du spotter (T13 #151). */
  pitLossSeconds: number;
  /** Perte au stand saisie à la main (s), repli d'un combo sans mesure ; null = 25 s. */
  pitLossManual: number | null;
  /** Pertes au stand **mesurées** par combo `track::car` (T13 #152) — persistées. */
  pitLossByCombo: Record<string, number>;
  /** Perte au stand tirée des courses passées (tracé × classe), par combo : point de
   *  départ tant qu'aucun arrêt n'est mesuré en direct (D-92). */
  pitLossHistoryByCombo: Record<string, number>;
  /** Perte au stand de la communauté par combo (3e niveau, D-93). */
  pitLossCommunityByCombo: Record<string, number>;
  /** Temps de voie de la communauté par combo : seulement sans mesure ni historique. */
  pitLaneCommunityByCombo: Record<string, number>;
  /** Temps de voie mesuré (perte − durée de l'arrêt) par combo. */
  pitLaneLossByCombo: Record<string, number>;
  /** Temps de voie du combo courant (null = inconnu). */
  pitLaneLoss: number | null;
  /** Réserve carburant (tours) ajoutée au « carburant pour finir » du spotter (T13 #157). */
  fuelReserveLaps: number;
  /**
   * Débit des annonces live : `engineer` = arbitrées (une radio à la fois,
   * point de tour, anti-radotage) ; `full` = tout, à chaque fois (comportement
   * historique). Les deux modes ont exactement les mêmes annonces.
   */
  radioMode: "full" | "engineer";
  /** Push-to-talk du coach : questions factuelles répondues en local (sans IA). */
  localAnswers: boolean;
  /** Coach vocal : prompt radio court et dédié (`false` = prompt d'analyse, comme avant). */
  aiVoiceRadioPrompt: boolean;
  /** Coach vocal : réponse contrôlée avant la radio (chiffres, promesses, langue, accusé à vide). */
  aiVoiceGuard: boolean;
  /** Dictée libre incertaine (confiance Vosk basse) : faire répéter au lieu d'interroger l'IA. */
  sttConfirmUnsure: boolean;
  /** Sans coach IA, question mal comprise : « tu veux dire… ? », et tournure retenue. */
  didYouMean: boolean;
  /** Le coach IA parle de lui-même sur un fait mesuré (`engineer/aiRemarks.ts`). Coupé par défaut : appels payants. */
  aiRemarks: boolean;
  /**
   * Moteur de la dictée libre (questions à l'ingénieur) : `parakeet` (plus juste et plus
   * rapide, modèle à télécharger ; Vosk tant qu'il ne l'est pas) ou `vosk` (comme avant).
   * La liste fermée des commandes reste lue par Vosk dans les deux cas.
   */
  sttEngine: "parakeet" | "vosk";
  /** Bilan calculé dit à la radio au drapeau à damier. */
  debriefRadio: boolean;
  /** À l'arrivée sur un circuit déjà roulé : rappel de la dernière fois et du repère à viser. */
  trackRecallRadio: boolean;
  /** En course : « ton rythme te fait remonter / te garde à ta place » (sans place promise). */
  paceOutlookRadio: boolean;
  /**
   * Reconnaissance de la touche « Parler à l'ingénieur » : `dual` = dictée libre
   * + liste des commandes en secours (défaut) ; `strict` = liste des commandes
   * seule, comme l'ancienne touche « Parler » du spotter.
   */
  /**
   * Annonces live sur toutes les pages (même app réduite) ; `false` = seulement
   * quand la page Live est affichée (comportement historique).
   */
  announceEverywhere: boolean;
  /**
   * Multiclasse : positions annoncées par l'ingénieur (places gagnées/perdues,
   * podium, tête, statut, sortie des stands) **dans la classe** ; `false` =
   * position au général (comportement historique).
   */
  classPositions: boolean;
  /** Profil de l'effet radio : `pitwall` « Radio stand » (défaut), profils plus sales, ou `classic` (historique). */
  radioStyle: RadioStyle;
  /** Ambiance du stand sous la voix de l'ingénieur (D-113, défaut active). */
  pitAmbience: boolean;
  /** Volume de cette ambiance par rapport à la voix (0–2, défaut 1). */
  pitAmbienceVolume: number;
  /** Bips du push-to-talk (1000 Hz ouverture / 700 Hz envoi). */
  pttBeeps: boolean;
  /**
   * Silence anticipé : aucune annonce non critique n'est entamée à moins de
   * 200 m d'un freinage appris, en virage ou pendant que le pilote parle ;
   * `false` = garde historique (frein > 0,5 / braquage > 0,4).
   */
  radioQuietZones: boolean;
  /** Phases de course (départ, stands, fin de course, damier, après un choc). */
  radioPhases: boolean;
  /** Budgets par tour (situation, confort, par rival) en course. */
  radioBudgets: boolean;
  /** L'ingénieur pose une fois par type de séance la question des chronos voulus. */
  radioAskPrefs: boolean;
  /** Annonce coupée redite une fois, annonce importante perdue retentée, anti-redite. */
  radioReplay: boolean;
  /** Chronos dits au dixième (`tenth`) ou au millième (`ms`, historique). */
  voiceLapPrecision: "tenth" | "ms";
  /** Prénom du pilote dit à la radio, avec parcimonie ("" = jamais). */
  radioDriverName: string;
  /** Prononciation du prénom pour la voix ("" = lu tel quel). Voir `lib/driverName.ts`. */
  radioDriverPhonetic: string;
  /** Le coach dit pourquoi il se tait après deux tours sans conseil (veille : off par défaut). */
  coachSilenceNote: boolean;
  /** Le coach dit en quoi les conditions diffèrent de celles de la référence (veille : off par défaut). */
  coachConditionsNote: boolean;
  /** Tours « suspects » (coupures de piste comptées pendant le tour) écartés des références du coach (veille : off par défaut). */
  coachStrictLimits: boolean;
  /** Niveau de présence du coach en roulant (`coach/presence.ts`). */
  coachPresence: CoachPresence;
  /** Conseils de pilotage coupés à la voix (le widget « Coach virage » reste). */
  coachTipsOff: boolean;
  /** Familles de conseils coupées (`tipFamilies.ts`). */
  coachMutedTips: CoachTipFamily[];
  /** Spotter de proximité (voiture à gauche / à droite / libre). */
  proximitySpotter: boolean;
  /** Réglages fins du spotter (longueur de voiture, délai du « libre »…). */
  /** Sortie audio de la radio (libellé du périphérique, "" = défaut de Windows). */
  radioOutputDevice: string;
  /** Son du jeu baissé pendant que l'ingénieur parle (désactivé par défaut). */
  gameDucking: boolean;
  /** Part du son du jeu retirée pendant la radio (0-0,95). */
  gameDuckLevel: number;
  /** Unité des pressions dites (effective : celle de `units` si `pressureUnitChoice` = « game »). */
  pressureUnit: PressureUnit;
  /** Choix de la Config : une unité, ou celle du jeu (défaut). */
  pressureUnitChoice: PressureUnitChoice;
  /** Sensibilité de l'alerte « gros blocage » (strict par défaut, sensible = ancien). */
  /** Fenêtres de pression à chaud par classe (kPa), renseignées par le pilote. */
  pressureWindows: Record<string, PressureWindow>;
  /** Cohabitation : annonces en doublon coupées si un autre ingénieur radio tourne. */
  coexistMode: boolean;
  /** Voix du jeu (directeur de course, spotter) coupées en séance, remises à la fermeture. */
  muteGameVoices: boolean;
  /** Radio de l'ingénieur retenue pendant que les amis parlent (Discord, TeamSpeak, Mumble). */
  waitForVoiceChat: boolean;
  /** Spotter en stéréo (casque) : la voiture à gauche s'entend surtout à gauche. */
  spotterStereo: boolean;
  /** Familles d'annonces ajoutées, activables une à une. */
  radioExtras: Record<RadioExtra, boolean>;
  /** Boutons du volant liés à une action (en plus du push-to-talk). */
  wheelActions: Partial<Record<WheelAction, WheelBinding>>;
  /** Préréglage de radio appliqué (« custom » = réglages à la main). */
  radioPreset: RadioPreset;
  /** Bouton de volant du push-to-talk « Parler à l'ingénieur » (`null` = aucun). */
  pttWheel: WheelBinding | null;
  /**
   * Micro prêt en permanence (capture native) : le premier mot n'est jamais coupé
   * et la bascule envoie seule au silence ; `false` = micro ouvert à l'appui
   * (historique).
   */
  micReady: boolean;
  /** Mot déclencheur (bêta) : le micro écoute le mot pour appeler l'ingénieur. */
  wakeWordEnabled: boolean;
  /** Mot déclencheur choisi ("" = mot par défaut de la langue). */
  wakeWord: string;
  /**
   * Micro de l'ingénieur (nom Windows) : écoute continue, push-to-talk et dictée.
   * "" = micro par défaut de Windows (historique).
   */
  micDevice: string;

  // AI Coach
  /** Coach IA activé : si false, le coach disparaît de toutes les pages. */
  aiCoachEnabled: boolean;
  /** Fournisseur d'IA ACTIF (analyse) : id d'un provider configuré. */
  aiProvider: string;
  /**
   * Fournisseurs intégrés CONFIGURÉS par l'utilisateur (ids de `PROVIDERS`,
   * façon deepseek-harness : on « ajoute » un fournisseur avec sa clé, il
   * apparaît en carte et devient sélectionnable). Les customs sont à part
   * (`aiCustomProviders`).
   */
  aiProviderList: string[];
  /** id du modèle sélectionné (analyse / panneau). */
  aiModel: string;
  /** id du modèle dédié au coach VOCAL (rapide). Vide = même que `aiModel`. */
  aiVoiceModel: string;
  /** Fournisseurs personnalisés (OpenAI-compatibles) définis par l'utilisateur. */
  aiCustomProviders: CustomProviderDef[];
  /** Port du serveur Ollama local. */
  aiOllamaPort: number;
  /** Laisser « réfléchir » le modèle Ollama (désactivé par défaut : plus lent, réponse parfois vide). */
  aiOllamaThink: boolean;
  /**
   * Clé API PAR fournisseur (intégré comme custom), chiffrée côté backend
   * (`ai_set_provider_key`). Remplace les anciens créneaux globaux
   * analyse/vocal, migrés au premier chargement.
   */
  aiProviderKeys: Record<string, string>;
  /** Fournisseur DISTINCT pour le coach vocal. Vide = même que `aiProvider`. */
  aiVoiceProvider: string;
  /** Prompt système personnalisé par langue (code 2 lettres → texte ; absent = défaut). */
  aiSystemPromptByLang: Record<string, string>;
  /**
   * Limite d'une offre gratuite atteinte : rejouer l'appel chez un autre
   * fournisseur gratuit configuré (`lib/ai/freeFallback.ts`). `false` = l'erreur
   * s'affiche, comme avant.
   */
  aiFreeFallback: boolean;
  /**
   * Fournisseurs à double liste (Z.ai) ajoutés depuis la section gratuite : leur
   * carte s'y affiche (`cardInFreeSection`). Les autres restent dans la liste classique.
   */
  aiFreeSectionIds: string[];

  // Données Dashboard
  dashboardStats: DashboardStats | null;
  bestLaps: BestLapRow[];
  filterOptions: FilterOptions | null;
  gameVersions: string[];

  // Filtre de version actif (Header + pages)
  selectedVersion: string | null;
  showOutdated: boolean;
  /** « Cette version uniquement » : filtre `=` au lieu de `>=` (spec §3.8). */
  versionExact: boolean;

  // Indexation
  indexing: boolean;
  indexReport: IndexReport | null;
  /**
   * Compteur incremente a chaque fois que l'index change (session ajoutee,
   * modifiee ou retiree). Les pages qui lisent la base l'incluent dans les
   * dependances de leur chargement : sans ca, une session couru pendant que
   * l'app tourne etait bien indexee au retour du focus, mais les listes
   * continuaient d'afficher l'etat precedent jusqu'a un changement de filtre.
   */
  dataVersion: number;

  loading: boolean;

  // Actions
  init: () => Promise<void>;
  /** Entre dans l'app sans configuration (le temps de la session seulement). */
  skipOnboarding: () => void;
  /** Rouvre l'assistant de configuration depuis la bannière. */
  resumeOnboarding: () => void;
  /**
   * Mode dev : réaffiche l'assistant complet sans toucher à la config enregistrée
   * (le terminer relance l'import, comme une vraie première configuration).
   */
  replayOnboarding: () => void;
  runSetup: (
    lmuPath: string,
    playerName: string,
    resultsDir?: string,
    telemetryDir?: string,
  ) => Promise<IndexReport>;
  syncIndex: () => Promise<void>;
  /** Sync delta silencieuse (focus fenêtre) : sans spinner, anti-rebond. */
  syncQuiet: () => Promise<void>;
  reindexAll: () => Promise<void>;
  clearCache: () => Promise<void>;
  purgeEmptySessions: (purgeType?: "global" | "player") => Promise<PurgeReport>;
  loadDashboard: () => Promise<void>;
  setSelectedVersion: (v: string | null) => void;
  setShowOutdated: (v: boolean) => void;
  setVersionExact: (v: boolean) => void;
  setTimezone: (tz: string) => Promise<void>;
  setAutoIndex: (v: boolean) => Promise<void>;
  setSystemTray: (v: boolean) => Promise<void>;
  setAutoUpdate: (v: boolean) => Promise<void>;
  setShowOhneSpeed: (v: boolean) => Promise<void>;
  setMapIncidents: (v: boolean) => Promise<void>;
  setMapNorthUp: (v: boolean) => Promise<void>;
  setGameWrites: (v: boolean) => Promise<void>;
  setPitAutoEnergy: (v: boolean) => Promise<void>;
  setLaunchIntro: (v: boolean) => Promise<void>;
  setLiveSuggest: (v: boolean) => Promise<void>;
  setWhatsNew: (v: boolean) => Promise<void>;
  setLastSeenVersion: (v: string) => Promise<void>;
  setEngineerPicked: () => Promise<void>;
  setRestPollOffTrack: (v: boolean) => Promise<void>;
  setUiPenaltyFeed: (v: boolean) => Promise<void>;
  setOverlayTargetTier: (v: string) => Promise<void>;
  setMenuModule: (key: string, value: boolean) => Promise<void>;
  /** `inCar` : coupure depuis la voiture (voix, volant, raccourci) → veille de sécurité. */
  setVoiceAnnouncements: (v: boolean, inCar?: boolean) => Promise<void>;
  setCoachDrill: (v: boolean) => Promise<void>;
  setCoachStint: (v: boolean) => Promise<void>;
  setCoachRisk: (v: boolean) => Promise<void>;
  setVoiceUri: (lang: string, v: string) => Promise<void>;
  setPiperVoice: (lang: string, id: string) => Promise<void>;
  setPiperSpeaker: (lang: string, speaker: number) => Promise<void>;
  setVoiceRate: (v: number) => Promise<void>;
  setVoiceVolume: (v: number) => Promise<void>;
  setBeepVolume: (v: number) => Promise<void>;
  setVoiceRadio: (v: boolean) => Promise<void>;
  setSpotterEnabled: (v: boolean) => Promise<void>;
  setSpotterKey: (
    action: "status" | "mute" | "repeat" | "talk" | "coach",
    accel: string,
  ) => Promise<void>;
  setSpotterPttMode: (mode: "hold" | "toggle") => Promise<void>;
  setPitLossSeconds: (v: number) => Promise<void>;
  /** Enregistre une perte au stand mesurée (T13 #152) pour un combo + l'applique
   *  (perte totale `null` : arrêt hors norme, seul le temps de voie est gardé). */
  recordPitLoss: (combo: string, seconds: number | null, laneSeconds?: number | null) => Promise<void>;
  /** Garde la perte tirée de l'historique pour un combo, appliquée sans mesure directe. */
  recordHistoryPitLoss: (combo: string, seconds: number) => Promise<void>;
  recordCommunityPitLoss: (combo: string, seconds: number | null, laneSeconds: number | null) => Promise<void>;
  /** Applique la perte mesurée d'un combo à `pitLossSeconds` si connue (T13 #152). */
  applyPitLossForCombo: (combo: string) => void;
  setFuelReserveLaps: (v: number) => Promise<void>;
  setRadioMode: (m: "full" | "engineer") => Promise<void>;
  setLocalAnswers: (v: boolean) => Promise<void>;
  setAiVoiceRadioPrompt: (v: boolean) => Promise<void>;
  setAiVoiceGuard: (v: boolean) => Promise<void>;
  setAiFreeFallback: (v: boolean) => Promise<void>;
  /** Range (ou non) la carte d'un fournisseur à double liste dans la section gratuite. */
  setProviderInFreeSection: (id: string, inFree: boolean) => Promise<void>;
  setSttConfirmUnsure: (v: boolean) => Promise<void>;
  setDidYouMean: (v: boolean) => Promise<void>;
  setAiRemarks: (v: boolean) => Promise<void>;
  setSttEngine: (v: "parakeet" | "vosk") => Promise<void>;
  setDebriefRadio: (v: boolean) => Promise<void>;
  setTrackRecallRadio: (v: boolean) => Promise<void>;
  setPaceOutlookRadio: (v: boolean) => Promise<void>;
  setAnnounceEverywhere: (v: boolean) => Promise<void>;
  setClassPositions: (v: boolean) => Promise<void>;
  setRadioStyleSetting: (s: RadioStyle) => Promise<void>;
  setPitAmbience: (v: boolean) => Promise<void>;
  setPitAmbienceVolume: (v: number) => Promise<void>;
  setPttBeeps: (v: boolean) => Promise<void>;
  setRadioQuietZones: (v: boolean) => Promise<void>;
  setRadioPhases: (v: boolean) => Promise<void>;
  setRadioAskPrefs: (v: boolean) => Promise<void>;
  setRadioBudgets: (v: boolean) => Promise<void>;
  setRadioReplay: (v: boolean) => Promise<void>;
  setVoiceLapPrecision: (v: "tenth" | "ms") => Promise<void>;
  setRadioDriverName: (v: string) => Promise<void>;
  setRadioDriverPhonetic: (v: string) => Promise<void>;
  setCoachSilenceNote: (v: boolean) => Promise<void>;
  setCoachConditionsNote: (v: boolean) => Promise<void>;
  setCoachStrictLimits: (v: boolean) => Promise<void>;
  setCoachPresence: (v: CoachPresence) => Promise<void>;
  setCoachTipsOff: (v: boolean) => Promise<void>;
  setCoachTip: (f: CoachTipFamily, on: boolean) => Promise<void>;
  setProximitySpotter: (v: boolean) => Promise<void>;
  setRadioOutputDevice: (v: string) => Promise<void>;
  setGameDucking: (v: boolean) => Promise<void>;
  setGameDuckLevel: (v: number) => Promise<void>;
  setPressureUnit: (v: PressureUnitChoice) => Promise<void>;
  /** Relit l'unité du jeu (`Settings.JSON`) quand le choix est « game ». */
  setUnitChoice: (what: "speed" | "rest", v: UnitChoice) => Promise<void>;
  /** Relit les unités du jeu (changées dans LMU entre-temps ?). */
  refreshGameUnits: () => Promise<void>;
  setPressureWindows: (v: Record<string, PressureWindow>) => Promise<void>;
  setCoexistMode: (v: boolean) => Promise<void>;
  setMuteGameVoices: (v: boolean) => Promise<void>;
  setWaitForVoiceChat: (v: boolean) => Promise<void>;
  setSpotterStereo: (v: boolean) => Promise<void>;
  setRadioExtra: (k: RadioExtra, v: boolean) => Promise<void>;
  setWheelAction: (a: WheelAction, b: WheelBinding | null) => Promise<void>;
  applyRadioPreset: (p: RadioPreset) => Promise<void>;
  setPttWheel: (b: WheelBinding | null) => Promise<void>;
  setMicReady: (v: boolean) => Promise<void>;
  setWakeWordEnabled: (v: boolean) => Promise<void>;
  setWakeWord: (v: string) => Promise<void>;
  setMicDevice: (v: string) => Promise<void>;
  setOverlayToggleKey: (accel: string) => Promise<void>;
  setAICoachEnabled: (v: boolean) => Promise<void>;
  setAIProvider: (v: string) => Promise<void>;
  /** Ajoute un fournisseur INTÉGRÉ à la liste configurée (avec sa clé). */
  addProvider: (id: string, apiKey: string) => Promise<void>;
  /** Retire un fournisseur intégré de la liste (efface sa clé). */
  removeProvider: (id: string) => Promise<void>;
  /** Interne : bascule actif/vocal après suppression d'un fournisseur. */
  onProviderRemoved: (id: string) => Promise<void>;
  setAIOllamaPort: (port: number) => Promise<void>;
  setAIOllamaThink: (on: boolean) => Promise<void>;
  addCustomProvider: (name: string, baseUrl: string, apiKey: string) => Promise<string>;
  updateCustomProvider: (id: string, name: string, baseUrl: string) => Promise<void>;
  removeCustomProvider: (id: string) => Promise<void>;
  /** Clé API d'un fournisseur (intégré ou custom), chiffrée côté backend. */
  setProviderKey: (id: string, key: string) => Promise<void>;
  setAIModel: (v: string) => Promise<void>;
  setAIVoiceModel: (v: string) => Promise<void>;
  setAIVoiceProvider: (v: string) => Promise<void>;
  setAISystemPrompt: (lang: string, v: string) => Promise<void>;
}

/** Pose l'interrupteur des arrondis de la parole au chargement des réglages. */
function withRounding<T extends { roundedNumbers: boolean }>(x: T): T {
  setRadioRounding(x.roundedNumbers);
  return x;
}

export const useAppStore = create<AppState>((set, get) => ({
  configLoaded: false,
  isConfigured: false,
  onboardingSkipped: false,
  onboardingActive: false,
  setOnboardingActive: (active) => set({ onboardingActive: active }),
  playerName: "",
  lmuPath: "",
  resultsDir: "",
  telemetryDir: "",
  timezone: "",
  autoIndex: true,
  systemTray: true,
  autoUpdate: true,
  showOhneSpeed: true,
  mapIncidents: true,
  mapNorthUp: false,
  unitChoice: "game",
  speedChoice: "game",
  unitsGame: METRIC,
  unitsRead: false,
  units: METRIC,
  gameWrites: false,
  pitAutoEnergy: false,
  launchIntro: true,
  liveSuggest: true,
  whatsNew: true,
  lastSeenVersion: "",
  engineerPicked: false,
  restPollOffTrack: false,
  uiPenaltyFeed: false,
  overlayTargetTier: "competitive",
  menuModules: {},
  voiceAnnouncements: false,
  voiceMutedInCar: false,
  coachDrill: false,
  coachStint: true,
  coachRisk: false,
  voiceUriByLang: {},
  piperVoiceByLang: {},
  piperSpeakerByLang: {},
  voiceRate: 1.05,
  voiceVolume: 1,
  beepVolume: 1,
  voiceRadio: true,
  spotterEnabled: false,
  spotterKeyStatus: "Alt+S",
  spotterKeyMute: "Alt+M",
  spotterKeyRepeat: "Alt+R",
  spotterKeyTalk: "Alt+T",
  spotterKeyCoach: "Alt+C",
  spotterPttMode: "hold",
  pitLossSeconds: 25,
  pitLossManual: null,
  pitLossByCombo: {},
  pitLossHistoryByCombo: {},
  pitLossCommunityByCombo: {},
  pitLaneCommunityByCombo: {},
  pitLaneLossByCombo: {},
  pitLaneLoss: null,
  fuelReserveLaps: 1,
  radioMode: "engineer",
  localAnswers: true,
  aiVoiceRadioPrompt: true,
  aiVoiceGuard: true,
  sttConfirmUnsure: true,
  didYouMean: true,
  aiRemarks: false,
  sttEngine: "parakeet",
  debriefRadio: true,
  trackRecallRadio: true,
  paceOutlookRadio: true,
  announceEverywhere: true,
  classPositions: true,
  radioStyle: "pitwall",
  pitAmbience: true,
  pitAmbienceVolume: 1,
  pttBeeps: true,
  radioQuietZones: true,
  radioPhases: true,
  radioBudgets: true,
  radioAskPrefs: true,
  radioReplay: true,
  voiceLapPrecision: "tenth",
  radioDriverName: "",
  radioDriverPhonetic: "",
  coachSilenceNote: false,
  coachConditionsNote: false,
  coachStrictLimits: true,
  coachPresence: "normal",
  coachTipsOff: false,
  coachMutedTips: [],
  proximitySpotter: false,
  radioOutputDevice: "",
  gameDucking: false,
  gameDuckLevel: 0.6,
  pressureUnit: "kPa",
  pressureUnitChoice: "game",
  pressureWindows: {},
  coexistMode: false,
  muteGameVoices: false,
  waitForVoiceChat: false,
  spotterStereo: true,
  radioExtras: parseExtras(null),
  wheelActions: {},
  radioPreset: "auto",
  pttWheel: null,
  micReady: true,
  wakeWordEnabled: false,
  wakeWord: "",
  micDevice: "",
  overlayToggleKey: "",
  aiCoachEnabled: false,
  aiProvider: "google",
  aiCustomProviders: [],
  aiOllamaPort: OLLAMA_DEFAULT_PORT,
  aiOllamaThink: false,
  aiProviderList: [],
  aiProviderKeys: {},
  aiModel: "",
  aiVoiceModel: "",
  aiVoiceProvider: "",
  aiSystemPromptByLang: {},
  aiFreeFallback: true,
  aiFreeSectionIds: [],
  dashboardStats: null,
  bestLaps: [],
  filterOptions: null,
  gameVersions: [],
  selectedVersion: null,
  showOutdated: false,
  versionExact: false,
  indexing: false,
  indexReport: null,
  dataVersion: 0,
  loading: false,

  init: async () => {
   try {
    await preloadStaticData();
    const cfg = await config.getAll();
    const resultsDir = cfg.results_dir ?? "";
    const telemetryDir = cfg.telemetry_dir ?? "";
    const isConfigured = resultsDir.length > 0;
    // Nouveautés : à la première installation, rien à montrer → on retient la version
    // courante. Une installation déjà configurée sans ce suivi (mise à jour depuis une
    // version qui ne l'avait pas) garde "" → elle verra les nouveautés de cette version.
    let lastSeenVersion = cfg.last_seen_version ?? "";
    if (!lastSeenVersion && !isConfigured) {
      lastSeenVersion = APP_VERSION;
      await config.set("last_seen_version", APP_VERSION).catch(() => {});
      // Installation neuve : Coach IA et régie tablette éteints, aucun fournisseur (D-83).
      for (const [key, value] of [["ai_coach_enabled", "false"], ["ai_provider_list", "[]"], ["regie_enabled", "0"]]) {
        if (cfg[key]) continue;
        cfg[key] = value;
        await config.set(key, value).catch(() => {});
      }
    }
    // Prénom jamais saisi (mise à jour comprise) : celui du nom trouvé dans le jeu.
    const firstName = startFirstName(cfg.voice_driver_name, cfg.player_name ?? "");
    if (cfg.voice_driver_name === undefined && firstName) {
      cfg.voice_driver_name = firstName;
      await config.set("voice_driver_name", firstName).catch(() => {});
    }
    const timezone = cfg.timezone ?? "";
    const autoIndex = cfg.auto_index !== "false";
    // voice_uri : JSON `{ fr: "uri", en: "uri", … }` (ancien format string ignoré).
    let voiceUriByLang: Record<string, string> = {};
    try {
      const parsed = cfg.voice_uri ? JSON.parse(cfg.voice_uri) : null;
      if (parsed && typeof parsed === "object") voiceUriByLang = parsed;
    } catch {
      /* ancienne valeur (string brute) → on repart d'une map vide */
    }
    let piperVoiceByLang: Record<string, string> = {};
    try {
      const parsed = cfg.piper_voices ? JSON.parse(cfg.piper_voices) : null;
      if (parsed && typeof parsed === "object") piperVoiceByLang = parsed;
    } catch {
      /* JSON corrompu → map vide */
    }
    let piperSpeakerByLang: Record<string, number> = {};
    try {
      const parsed = cfg.piper_speakers ? JSON.parse(cfg.piper_speakers) : null;
      if (parsed && typeof parsed === "object") piperSpeakerByLang = parsed;
    } catch {
      /* JSON corrompu → map vide */
    }
    // Prompt système personnalisé par langue (JSON `{ fr: "...", en: "..." }`).
    let aiSystemPromptByLang: Record<string, string> = {};
    try {
      const parsed = cfg.ai_system_prompt ? JSON.parse(cfg.ai_system_prompt) : null;
      if (parsed && typeof parsed === "object") aiSystemPromptByLang = parsed;
    } catch {
      /* ancienne valeur (string brute) ou JSON corrompu → map vide */
    }
    // Modules du menu (clé nav → bool). Absent/true = visible.
    let menuModules: Record<string, boolean> = {};
    try {
      const parsed = cfg.menu_modules ? JSON.parse(cfg.menu_modules) : null;
      if (parsed && typeof parsed === "object") menuModules = parsed;
    } catch {
      /* JSON corrompu → tous les modules visibles */
    }
    const voiceRate = Number(cfg.voice_rate) > 0 ? Number(cfg.voice_rate) : 1.05;
    const voiceVolume =
      cfg.voice_volume != null && Number(cfg.voice_volume) >= 0
        ? Math.min(MAX_VOICE_VOLUME, Number(cfg.voice_volume))
        : 1;
    const beepVolume =
      cfg.beep_volume != null && Number(cfg.beep_volume) >= 0
        ? Math.min(MAX_BEEP_VOLUME, Number(cfg.beep_volume))
        : 1;
    const voiceRadio = cfg.voice_radio !== "false";
    // « Radio stand » par défaut ; « Classique » seulement si choisi explicitement.
    const radioStyle: RadioStyle = toRadioStyle(cfg.voice_radio_style);
    const pitAmbience = cfg.voice_pit_ambience !== "false";
    const pitAmbienceVolume =
      cfg.voice_pit_ambience_volume != null && Number(cfg.voice_pit_ambience_volume) >= 0
        ? Math.min(MAX_AMBIENCE_VOLUME, Number(cfg.voice_pit_ambience_volume))
        : 1;
    // Fournisseurs custom : définitions (JSON non secret) + clé chiffrée chacun.
    const aiCustomProviders: CustomProviderDef[] = (() => {
      try {
        const parsed = JSON.parse(cfg.ai_custom_providers || "[]");
        return Array.isArray(parsed)
          ? parsed.filter(
              (d): d is CustomProviderDef =>
                d && typeof d.id === "string" && typeof d.baseUrl === "string",
            )
          : [];
      } catch {
        return [];
      }
    })();
    setCustomProviders(aiCustomProviders); // injecte dans le registre (hors store)
    const aiOllamaPort = parseOllamaPort(cfg.ai_ollama_port ?? "") ?? OLLAMA_DEFAULT_PORT;
    setOllamaPort(aiOllamaPort);
    const aiOllamaThink = cfg.ai_ollama_think === "1";
    setOllamaThink(aiOllamaThink);
    // Liste des fournisseurs intégrés configurés (cartes façon harness).
    let aiProviderList: string[] = (() => {
      try {
        const parsed = JSON.parse(cfg.ai_provider_list || "[]");
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
      } catch {
        return [];
      }
    })();
    // Migration depuis les créneaux globaux (≤ 1.0.2) : la clé « analyse »
    // devient celle du fournisseur actif, la clé « vocal » celle du fournisseur
    // vocal. La liste démarre avec ces fournisseurs → rien ne casse à la mise à
    // jour. Les anciens créneaux ne sont plus lus ensuite (mais pas effacés :
    // un retour arrière de version doit retrouver ses clés).
    if (!cfg.ai_provider_list) {
      const active = cfg.ai_provider || "google";
      aiProviderList = [active];
      const legacyKey = await ai.getKey().catch(() => "");
      if (legacyKey) await ai.setProviderKey(active, legacyKey).catch(() => {});
      const voiceP = cfg.ai_voice_provider ?? "";
      if (voiceP && voiceP !== active) {
        if (!aiProviderList.includes(voiceP)) aiProviderList.push(voiceP);
        const legacyVoiceKey = await ai.getVoiceKey().catch(() => "");
        if (legacyVoiceKey) await ai.setProviderKey(voiceP, legacyVoiceKey).catch(() => {});
      }
      await config.set("ai_provider_list", JSON.stringify(aiProviderList)).catch(() => {});
    }
    // Clé par fournisseur (intégrés configurés + customs), déchiffrées côté Rust.
    const aiProviderKeys: Record<string, string> = {};
    for (const id of [...aiProviderList, ...aiCustomProviders.map((d) => d.id)]) {
      aiProviderKeys[id] = await ai.getProviderKey(id).catch(() => "");
    }
    // Mise à jour : Coach IA et régie jamais activés ni utilisés → éteints (D-83). Décidé une
    // fois, puis enregistré ; un choix déjà fait n'est pas touché.
    const aiCoachEnabled = optInDefault(
      cfg.ai_coach_enabled,
      coachWasUsed({
        cfg,
        providers: aiProviderList,
        customCount: aiCustomProviders.length,
        keys: aiProviderKeys,
        needsKey: (id) => getProvider(id)?.needsKey ?? true,
      }),
    );
    if (!cfg.ai_coach_enabled) {
      await config.set("ai_coach_enabled", aiCoachEnabled ? "true" : "false").catch(() => {});
      if (!aiCoachEnabled && aiProviderList.length) {
        // Google posé d'office par les versions précédentes, sans clé.
        aiProviderList = [];
        cfg.ai_model = "";
        await config.set("ai_provider_list", "[]").catch(() => {});
        await config.set("ai_model", "").catch(() => {});
      }
    }
    if (!cfg.regie_enabled) {
      const on = optInDefault(undefined, !!cfg.regie_port || hasKnownRegieDevice());
      await config.set("regie_enabled", on ? "1" : "0").catch(() => {});
    }
    configureVoice({
      voiceByLang: voiceUriByLang,
      piperByLang: piperVoiceByLang,
      speakerByLang: piperSpeakerByLang,
      rate: voiceRate,
      volume: voiceVolume,
    });
    setBeepVolume(beepVolume);
    setRadioEnabled(voiceRadio);
    setRadioStyle(radioStyle);
    setPitAmbienceVolume(pitAmbienceVolume);
    void setPitAmbience(pitAmbience);
    setSpeechReplay(cfg.voice_replay !== "false");
    setTalkSilence(cfg.voice_quiet_zones !== "false");
    initVoiceOverrides(cfg.voice_overrides);
    // Corrections de prononciation du joueur (D-58).
    initPronunciations(cfg.voice_pronunciations);
    // Derek ou Nina sur le PC (D-60).
    initVoicePersona(cfg.voice_persona);
    // Voix en ligne (option, désactivée par défaut) : réglages + clé du fournisseur.
    await initCloudVoice(cfg.voice_cloud, cfg.voice_cloud_usage).catch(() => {});
    // Choix Derek / Nina après une mise à jour : pas pour qui utilise déjà Allan (D-83, point 10).
    let engineerPicked = cfg.engineer_picked === "1";
    if (!engineerPicked && cloudVoiceSnapshot().settings.enabled) {
      engineerPicked = true;
      await config.set("engineer_picked", "1").catch(() => {});
    }
    initCommandOverrides(cfg.spotter_commands);
    // Noms de fichiers de setup en ASCII (le jeu masquerait sinon le fichier) : défaut oui.
    setAsciiSetupNames(cfg.setup_ascii_names !== "0");
    setAppTimezone(timezone);
    set({
      configLoaded: true,
      isConfigured,
      playerName: cfg.player_name ?? "",
      lmuPath: cfg.lmu_path ?? "",
      resultsDir,
      telemetryDir,
      timezone,
      autoIndex,
      systemTray: cfg.system_tray !== "false",
      autoUpdate: cfg.auto_update !== "false",
      showOhneSpeed: cfg.show_ohne_speed !== "false",
      mapIncidents: cfg.map_incidents !== "false",
      mapNorthUp: cfg.map_north_up === "true",
      gameWrites: cfg.game_writes === "true",
      pitAutoEnergy: cfg.pit_auto_energy === "true",
      launchIntro: cfg.launch_intro !== "false",
      liveSuggest: cfg.live_suggest !== "false",
      whatsNew: cfg.whats_new !== "false",
      lastSeenVersion,
      restPollOffTrack: cfg.rest_poll_off_track === "true",
      uiPenaltyFeed: cfg.lmu_ui_socket === "true",
      overlayTargetTier: cfg.overlay_target_tier || "competitive",
      menuModules,
      engineerPicked,
      voiceAnnouncements: cfg.voice_announcements === "true",
      coachDrill: cfg.coach_drill === "true",
      coachStint: cfg.coach_stint !== "false",
      coachRisk: cfg.coach_risk === "true",
      voiceUriByLang,
      piperVoiceByLang,
      piperSpeakerByLang,
      voiceRate,
      voiceVolume,
      beepVolume,
      voiceRadio,
      spotterEnabled: cfg.spotter_enabled === "true",
      spotterKeyStatus: cfg.spotter_key_status || "Alt+S",
      spotterKeyMute: cfg.spotter_key_mute || "Alt+M",
      spotterKeyRepeat: cfg.spotter_key_repeat || "Alt+R",
      spotterKeyTalk: cfg.spotter_key_talk || "Alt+T",
      spotterKeyCoach: cfg.spotter_key_coach || "Alt+C",
      overlayToggleKey: cfg.overlay_toggle_key || "",
      spotterPttMode: cfg.spotter_ptt_mode === "toggle" ? "toggle" : "hold",
      pitLossSeconds: Number(cfg.pit_loss_seconds) > 0 ? Number(cfg.pit_loss_seconds) : 25,
      pitLossManual: Number(cfg.pit_loss_manual) > 0 ? Number(cfg.pit_loss_manual) : null,
      pitLossByCombo: ((): Record<string, number> => {
        try {
          const m = JSON.parse(cfg.pit_loss_map || "{}");
          return m && typeof m === "object" ? (m as Record<string, number>) : {};
        } catch {
          return {};
        }
      })(),
      pitLossHistoryByCombo: ((): Record<string, number> => {
        try {
          const m = JSON.parse(cfg.pit_loss_history_map || "{}");
          return m && typeof m === "object" ? (m as Record<string, number>) : {};
        } catch {
          return {};
        }
      })(),
      pitLossCommunityByCombo: ((): Record<string, number> => {
        try {
          const m = JSON.parse(cfg.pit_loss_community_map || "{}");
          return m && typeof m === "object" ? (m as Record<string, number>) : {};
        } catch {
          return {};
        }
      })(),
      pitLaneCommunityByCombo: ((): Record<string, number> => {
        try {
          const m = JSON.parse(cfg.pit_lane_community_map || "{}");
          return m && typeof m === "object" ? (m as Record<string, number>) : {};
        } catch {
          return {};
        }
      })(),
      pitLaneLossByCombo: ((): Record<string, number> => {
        try {
          const m = JSON.parse(cfg.pit_lane_loss_map || "{}");
          return m && typeof m === "object" ? (m as Record<string, number>) : {};
        } catch {
          return {};
        }
      })(),
      fuelReserveLaps: Number.isFinite(Number(cfg.fuel_reserve_laps)) && Number(cfg.fuel_reserve_laps) >= 0
        ? Number(cfg.fuel_reserve_laps)
        : 1,
      radioMode: cfg.radio_mode === "full" ? "full" : "engineer",
      localAnswers: cfg.engineer_local_answers !== "false",
      aiVoiceRadioPrompt: cfg.ai_voice_radio_prompt !== "false",
      aiVoiceGuard: cfg.ai_voice_guard !== "false",
      sttConfirmUnsure: cfg.stt_confirm_unsure !== "false",
      didYouMean: cfg.did_you_mean !== "false",
      aiRemarks: cfg.ai_remarks === "true",
      sttEngine: cfg.stt_free_engine === "vosk" ? "vosk" : "parakeet",
      debriefRadio: cfg.engineer_debrief_radio !== "false",
      trackRecallRadio: cfg.engineer_track_recall !== "false",
      paceOutlookRadio: cfg.engineer_pace_outlook !== "false",
      announceEverywhere: cfg.voice_everywhere !== "false",
      classPositions: cfg.voice_class_positions !== "false",
      radioStyle,
      pitAmbience,
      pitAmbienceVolume,
      pttBeeps: cfg.ptt_beeps !== "false",
      radioQuietZones: cfg.voice_quiet_zones !== "false",
      radioPhases: cfg.voice_race_phases !== "false",
      radioBudgets: cfg.voice_budgets !== "false",
      radioAskPrefs: cfg.voice_ask_prefs !== "false",
      radioReplay: cfg.voice_replay !== "false",
      voiceLapPrecision: cfg.voice_lap_precision === "ms" ? "ms" : "tenth",
      radioDriverName: cfg.voice_driver_name ?? "",
      radioDriverPhonetic: cfg.voice_driver_phonetic ?? "",
      coachSilenceNote: cfg.coach_silence_note === "true",
      coachConditionsNote: cfg.coach_conditions_note === "true",
      coachStrictLimits: cfg.coach_strict_limits !== "false",
      coachPresence: parsePresence(cfg.coach_presence),
      coachTipsOff: cfg.coach_tips_off === "true",
      coachMutedTips: parseMutedTips(cfg.coach_muted_tips),
      proximitySpotter: cfg.spotter_proximity === "true",
      radioOutputDevice: cfg.radio_output_device ?? "",
      gameDucking: cfg.game_ducking === "true",
      gameDuckLevel: ((v) => (Number.isFinite(v) ? Math.min(0.95, Math.max(0, v)) : 0.6))(Number(cfg.game_duck_level ?? "0.6")),
      ...bootUnits(cfg),
      pressureUnitChoice: parsePressureUnitChoice(cfg.pressure_unit),
      pressureWindows: parsePressureWindows(cfg.pressure_windows),
      coexistMode: cfg.coexist_mode === "true",
      muteGameVoices: cfg.mute_game_voices === "true",
      waitForVoiceChat: cfg.wait_voice_chat === "true",
      spotterStereo: cfg.spotter_stereo !== "false",
      radioExtras: withRounding(parseExtras(cfg.radio_extras)),
      wheelActions: parseWheelActions(cfg.wheel_actions),
      radioPreset: parsePreset(cfg.radio_preset),
      pttWheel: ((): WheelBinding | null => {
        try {
          const b = JSON.parse(cfg.ptt_wheel || "null");
          return b && typeof b === "object" && typeof b.kind === "string" ? (b as WheelBinding) : null;
        } catch {
          return null;
        }
      })(),
      micReady: cfg.mic_ready !== "false",
      wakeWordEnabled: cfg.wake_word_enabled === "true",
      wakeWord: cfg.wake_word ?? "",
      micDevice: cfg.voice_input_device ?? "",
      aiCoachEnabled,
      aiProvider: cfg.ai_provider || "google",
      aiProviderList,
      aiCustomProviders,
      aiOllamaPort,
      aiOllamaThink,
      aiProviderKeys,
      aiModel: cfg.ai_model ?? "",
      aiVoiceModel: cfg.ai_voice_model ?? "",
      aiVoiceProvider: cfg.ai_voice_provider ?? "",
      aiSystemPromptByLang,
      aiFreeFallback: cfg.ai_free_fallback !== "false",
      aiFreeSectionIds: (() => {
        try {
          const parsed = JSON.parse(cfg.ai_free_section_ids || "[]");
          return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
        } catch {
          return [];
        }
      })(),
      selectedVersion: cfg.default_since_version ?? null,
    });
    void get().refreshGameUnits();
    // Moteur de dictée côté Rust (précharge Parakeet s'il est choisi et installé).
    void dictation.setEngine(cfg.stt_free_engine === "vosk" ? "vosk" : "parakeet").catch(() => {});
    if (isConfigured) {
      try {
        let report: IndexReport | null = null;
        if (cfg.index_logic_version !== INDEX_LOGIC_VERSION) {
          // La base a été indexée avec une logique obsolète → reconstruction.
          report = await indexer.reindexAll();
          await config.set("index_logic_version", INDEX_LOGIC_VERSION);
        } else if (autoIndex) {
          // Sync delta : seuls les fichiers nouveaux/modifiés sont relus.
          report = await indexer.syncIndex();
        }
        // Pages déjà ouvertes (Sessions, Records) : elles relisent la base, sinon une course
        // roulée app fermée y manquait jusqu'au prochain changement de filtre.
        if (report && report.added + report.updated + report.removed > 0) {
          set({ indexReport: report, dataVersion: get().dataVersion + 1 });
          resetRecordsDigestCache();
        }
      } catch {
        /* dossier momentanément indisponible — on charge ce qu'on a */
      }
      await get().loadDashboard();
    }
   } catch (e) {
      // Échec IPC/DB au boot (base verrouillée, migration ratée, IPC KO) : ne
      // pas laisser l'app figée sur le spinner infini. On marque la config
      // « chargée » en mode dégradé → l'app rend l'onboarding au lieu de geler.
      logError("app.init", e);
      set({ configLoaded: true, isConfigured: false });
   }
  },

  skipOnboarding: () => set({ onboardingSkipped: true }),

  resumeOnboarding: () => set({ onboardingSkipped: false }),

  replayOnboarding: () => set({ onboardingSkipped: false, onboardingActive: true }),

  runSetup: async (lmuPath, playerName, resultsDir, telemetryDir) => {
    set({ indexing: true, indexReport: null });
    try {
      const report = await indexer.runSetup(
        lmuPath,
        playerName,
        resultsDir,
        telemetryDir,
      );
      await config.set("index_logic_version", INDEX_LOGIC_VERSION);
      // Recharge les chemins effectivement enregistrés (le backend a pu dériver
      // les valeurs par défaut quand les surcharges étaient vides).
      const cfg = await config.getAll();
      set({
        indexReport: report,
        dataVersion: get().dataVersion + 1,
        isConfigured: true,
        onboardingSkipped: false,
        playerName,
        lmuPath,
        resultsDir: cfg.results_dir ?? "",
        telemetryDir: cfg.telemetry_dir ?? "",
      });
      await get().loadDashboard();
      return report;
    } finally {
      set({ indexing: false });
    }
  },

  syncIndex: async () => {
    set({ indexing: true });
    try {
      const report = await indexer.syncIndex();
      set({ indexReport: report, dataVersion: get().dataVersion + 1 });
      await get().loadDashboard();
    } finally {
      set({ indexing: false });
    }
  },

  syncQuiet: async () => {
    const s = get();
    // Conditions : configuré, auto-index actif, pas déjà en cours, anti-rebond 8 s.
    if (!s.isConfigured || !s.autoIndex || s.indexing) return;
    const now = Date.now();
    if (now - _lastQuietSync < 8000) return;
    _lastQuietSync = now;
    try {
      const report = await indexer.syncIndex();
      // Ne rafraîchir le dashboard que si quelque chose a changé (évite un reload inutile).
      if (report.added + report.updated + report.removed > 0) {
        set({ indexReport: report, dataVersion: get().dataVersion + 1 });
        // Les records ont pu changer → invalide le cache du digest coach.
        resetRecordsDigestCache();
        await get().loadDashboard();
      }
    } catch {
      /* dossier momentanément indisponible — silencieux */
    }
  },

  reindexAll: async () => {
    set({ indexing: true });
    try {
      const report = await indexer.reindexAll();
      set({ indexReport: report, dataVersion: get().dataVersion + 1 });
      resetRecordsDigestCache();
      await get().loadDashboard();
    } finally {
      set({ indexing: false });
    }
  },

  loadDashboard: async () => {
    set({ loading: true });
    try {
      const [dashboardStats, bestLaps, filterOptions, gameVersions] =
        await Promise.all([
          queries.getDashboardStats(),
          queries.getBestLaps(),
          queries.getFilterOptions(),
          queries.getGameVersions(),
        ]);
      set({ dashboardStats, bestLaps, filterOptions, gameVersions });
    } finally {
      set({ loading: false });
    }
  },

  clearCache: async () => {
    await indexer.clearCache();
    set({ indexReport: null });
  },

  purgeEmptySessions: async (purgeType: "global" | "player" = "global") => {
    const removed = await indexer.purgeEmptySessions(purgeType);
    await get().loadDashboard();
    return removed;
  },

  setSelectedVersion: (v) => set({ selectedVersion: v }),
  setShowOutdated: (v) => set({ showOutdated: v }),
  setVersionExact: (v) => set({ versionExact: v }),

  setTimezone: async (tz) => {
    await config.set("timezone", tz);
    setAppTimezone(tz);
    set({ timezone: tz });
  },

  setAutoIndex: async (v) => {
    await config.set("auto_index", v ? "true" : "false");
    set({ autoIndex: v });
  },

  setSystemTray: async (v) => {
    await config.set("system_tray", v ? "true" : "false");
    // Crée/retire l'icône du tray immédiatement (sans redémarrage).
    await system.setTrayEnabled(v).catch(() => {});
    set({ systemTray: v });
  },

  setAutoUpdate: async (v) => {
    await config.set("auto_update", v ? "true" : "false");
    set({ autoUpdate: v });
  },

  setGameWrites: async (v) => {
    await config.set("game_writes", v ? "true" : "false");
    set({ gameWrites: v });
  },

  setPitAutoEnergy: async (v) => {
    await config.set("pit_auto_energy", v ? "true" : "false");
    set({ pitAutoEnergy: v });
  },

  setMapNorthUp: async (v) => {
    await config.set("map_north_up", v ? "true" : "false");
    set({ mapNorthUp: v });
  },

  setMapIncidents: async (v) => {
    await config.set("map_incidents", v ? "true" : "false");
    set({ mapIncidents: v });
  },

  setShowOhneSpeed: async (v) => {
    await config.set("show_ohne_speed", v ? "true" : "false");
    set({ showOhneSpeed: v });
  },

  setLaunchIntro: async (v) => {
    await config.set("launch_intro", v ? "true" : "false");
    set({ launchIntro: v });
  },
  setLiveSuggest: async (v) => {
    await config.set("live_suggest", v ? "true" : "false");
    set({ liveSuggest: v });
  },

  setWhatsNew: async (v) => {
    await config.set("whats_new", v ? "true" : "false");
    set({ whatsNew: v });
  },

  setLastSeenVersion: async (v) => {
    // En mémoire d'abord : si l'écriture échoue, la fenêtre des nouveautés ne se
    // rouvre pas en boucle pendant ce lancement.
    set({ lastSeenVersion: v });
    await config.set("last_seen_version", v);
  },

  setEngineerPicked: async () => {
    // En mémoire d'abord, comme ci-dessus : la page ne se rouvre pas si l'écriture échoue.
    set({ engineerPicked: true });
    await config.set("engineer_picked", "1");
  },

  setRestPollOffTrack: async (v) => {
    // Appliqué à chaud côté Rust par `set_config`.
    await config.set("rest_poll_off_track", v ? "true" : "false");
    set({ restPollOffTrack: v });
  },

  setUiPenaltyFeed: async (v) => {
    // Appliqué à chaud côté Rust par `set_config`.
    await config.set("lmu_ui_socket", v ? "true" : "false");
    set({ uiPenaltyFeed: v });
  },

  setCoachStrictLimits: async (v) => {
    await config.set("coach_strict_limits", v ? "true" : "false");
    set({ coachStrictLimits: v });
  },

  setCoachConditionsNote: async (v) => {
    await config.set("coach_conditions_note", v ? "true" : "false");
    set({ coachConditionsNote: v });
  },

  setCoachSilenceNote: async (v) => {
    await config.set("coach_silence_note", v ? "true" : "false");
    set({ coachSilenceNote: v });
  },

  setOverlayTargetTier: async (v) => {
    await config.set("overlay_target_tier", v);
    set({ overlayTargetTier: v });
  },

  setMenuModule: async (key, value) => {
    const next = { ...get().menuModules, [key]: value };
    set({ menuModules: next });
    await config.set("menu_modules", JSON.stringify(next));
  },

  setVoiceAnnouncements: async (v, inCar = false) => {
    // Allumer l'ingénieur vaut accord pour télécharger sa voix (D-81).
    if (v) noteEngineerActivated();
    await config.set("voice_announcements", v ? "true" : "false");
    set({ voiceAnnouncements: v, voiceMutedInCar: !v && inCar });
  },

  setCoachDrill: async (v) => {
    await config.set("coach_drill", v ? "true" : "false");
    set({ coachDrill: v });
  },

  setCoachStint: async (v) => {
    await config.set("coach_stint", v ? "true" : "false");
    set({ coachStint: v });
  },

  setCoachRisk: async (v) => {
    await config.set("coach_risk", v ? "true" : "false");
    set({ coachRisk: v });
  },

  setVoiceUri: async (lang, v) => {
    const code = (lang || "fr").slice(0, 2).toLowerCase();
    const map = { ...get().voiceUriByLang };
    if (v) map[code] = v;
    else delete map[code];
    configureVoice({ voiceByLang: map });
    await config.set("voice_uri", JSON.stringify(map));
    set({ voiceUriByLang: map });
  },

  setPiperVoice: async (lang, id) => {
    const code = (lang || "fr").slice(0, 2).toLowerCase();
    const map = { ...get().piperVoiceByLang };
    if (id) map[code] = id;
    else delete map[code];
    configureVoice({ piperByLang: map });
    await config.set("piper_voices", JSON.stringify(map));
    set({ piperVoiceByLang: map });
  },

  setPiperSpeaker: async (lang, speaker) => {
    const code = (lang || "fr").slice(0, 2).toLowerCase();
    const map = { ...get().piperSpeakerByLang };
    if (speaker > 0) map[code] = speaker;
    else delete map[code]; // 0 = défaut → pas besoin de stocker
    configureVoice({ speakerByLang: map });
    await config.set("piper_speakers", JSON.stringify(map));
    set({ piperSpeakerByLang: map });
  },

  setVoiceRate: async (v) => {
    configureVoice({ rate: v });
    await config.set("voice_rate", String(v));
    set({ voiceRate: v });
  },

  setVoiceVolume: async (v) => {
    configureVoice({ volume: v });
    await config.set("voice_volume", String(v));
    set({ voiceVolume: v });
  },

  setBeepVolume: async (v) => {
    setBeepVolume(v);
    await config.set("beep_volume", String(v));
    set({ beepVolume: v });
  },

  setVoiceRadio: async (v) => {
    setRadioEnabled(v);
    await config.set("voice_radio", v ? "true" : "false");
    set({ voiceRadio: v });
  },

  setSpotterEnabled: async (v) => {
    await config.set("spotter_enabled", v ? "true" : "false");
    set({ spotterEnabled: v });
  },

  setSpotterKey: async (action, accel) => {
    const key =
      action === "status"
        ? "spotter_key_status"
        : action === "mute"
          ? "spotter_key_mute"
          : action === "repeat"
            ? "spotter_key_repeat"
            : action === "coach"
              ? "spotter_key_coach"
              : "spotter_key_talk";
    await config.set(key, accel);
    set(
      action === "status"
        ? { spotterKeyStatus: accel }
        : action === "mute"
          ? { spotterKeyMute: accel }
          : action === "repeat"
            ? { spotterKeyRepeat: accel }
            : action === "coach"
              ? { spotterKeyCoach: accel }
              : { spotterKeyTalk: accel },
    );
  },

  setSpotterPttMode: async (mode) => {
    await config.set("spotter_ptt_mode", mode);
    set({ spotterPttMode: mode });
  },

  setPitLossSeconds: async (v) => {
    const n = Number.isFinite(v) && v > 0 ? Math.round(v) : 25;
    await config.set("pit_loss_seconds", String(n));
    // Gardée à part : c'est elle, et non 25 s, qui sert sur un combo sans mesure (revue 2026-12-19).
    await config.set("pit_loss_manual", String(n));
    set({ pitLossSeconds: n, pitLossManual: n });
  },

  recordPitLoss: async (combo, seconds, laneSeconds) => {
    if (seconds != null && seconds > 0) {
      const n = Math.round(seconds);
      const map = { ...get().pitLossByCombo, [combo]: n };
      await config.set("pit_loss_map", JSON.stringify(map));
      await config.set("pit_loss_seconds", String(n));
      set({ pitLossByCombo: map, pitLossSeconds: n });
    }
    if (laneSeconds != null && laneSeconds > 0) {
      const lane = Math.round(laneSeconds * 10) / 10;
      const lanes = { ...get().pitLaneLossByCombo, [combo]: lane };
      await config.set("pit_lane_loss_map", JSON.stringify(lanes));
      set({ pitLaneLossByCombo: lanes, pitLaneLoss: lane });
    }
  },

  recordHistoryPitLoss: async (combo, seconds) => {
    const n = Math.round(seconds);
    if (!(n > 0) || get().pitLossHistoryByCombo[combo] === n) return;
    const map = { ...get().pitLossHistoryByCombo, [combo]: n };
    await config.set("pit_loss_history_map", JSON.stringify(map));
    set({ pitLossHistoryByCombo: map });
    if (get().pitLossByCombo[combo] == null) set({ pitLossSeconds: n, pitLaneLoss: get().pitLaneLossByCombo[combo] ?? null });
  },

  recordCommunityPitLoss: async (combo, seconds, laneSeconds) => {
    const own = () => get().pitLossByCombo[combo] != null || get().pitLossHistoryByCombo[combo] != null;
    const n = Math.round(seconds ?? 0);
    if (n > 0 && get().pitLossCommunityByCombo[combo] !== n) {
      const map = { ...get().pitLossCommunityByCombo, [combo]: n };
      await config.set("pit_loss_community_map", JSON.stringify(map));
      set({ pitLossCommunityByCombo: map });
      if (!own()) set({ pitLossSeconds: n });
    }
    const lane = Math.round((laneSeconds ?? 0) * 10) / 10;
    if (lane > 0 && get().pitLaneCommunityByCombo[combo] !== lane) {
      const map = { ...get().pitLaneCommunityByCombo, [combo]: lane };
      await config.set("pit_lane_community_map", JSON.stringify(map));
      set({ pitLaneCommunityByCombo: map });
      if (!own() && get().pitLaneLossByCombo[combo] == null) set({ pitLaneLoss: lane });
    }
  },

  applyPitLossForCombo: (combo) => {
    // Mesure directe d'abord, sinon l'historique de ce tracé, sinon la communauté.
    const v = get().pitLossByCombo[combo] ?? get().pitLossHistoryByCombo[combo] ?? get().pitLossCommunityByCombo[combo];
    // Rien de connu sur ce combo : la valeur saisie à la main, sinon 25 s — jamais la perte
    // mesurée sur le circuit précédent (audit 2026-12-19, C-11).
    const next = v && v > 0 ? v : (get().pitLossManual ?? 25);
    if (next !== get().pitLossSeconds) set({ pitLossSeconds: next });
    // Temps de voie : propre au combo (jamais celui d'un autre circuit).
    // Celui de la communauté ne passe jamais devant une perte à toi, mesurée ou d'historique.
    const own = get().pitLossByCombo[combo] ?? get().pitLossHistoryByCombo[combo];
    set({ pitLaneLoss: get().pitLaneLossByCombo[combo] ?? (own == null ? get().pitLaneCommunityByCombo[combo] : null) ?? null });
  },

  setFuelReserveLaps: async (v) => {
    const n = Number.isFinite(v) && v >= 0 ? Math.round(v * 2) / 2 : 1; // pas de 0.5 tour
    await config.set("fuel_reserve_laps", String(n));
    set({ fuelReserveLaps: n });
  },

  setRadioMode: async (m) => {
    await config.set("radio_mode", m);
    set({ radioMode: m });
  },

  setLocalAnswers: async (v) => {
    await config.set("engineer_local_answers", v ? "true" : "false");
    set({ localAnswers: v });
  },

  setAiVoiceRadioPrompt: async (v) => {
    await config.set("ai_voice_radio_prompt", v ? "true" : "false");
    set({ aiVoiceRadioPrompt: v });
  },

  setAiVoiceGuard: async (v) => {
    await config.set("ai_voice_guard", v ? "true" : "false");
    set({ aiVoiceGuard: v });
  },

  setProviderInFreeSection: async (id, inFree) => {
    const cur = get().aiFreeSectionIds.filter((x) => x !== id);
    const next = inFree ? [...cur, id] : cur;
    await config.set("ai_free_section_ids", JSON.stringify(next));
    set({ aiFreeSectionIds: next });
  },

  setAiFreeFallback: async (v) => {
    await config.set("ai_free_fallback", v ? "true" : "false");
    set({ aiFreeFallback: v });
  },

  setSttConfirmUnsure: async (v) => {
    await config.set("stt_confirm_unsure", v ? "true" : "false");
    set({ sttConfirmUnsure: v });
  },

  setDidYouMean: async (v) => {
    await config.set("did_you_mean", v ? "true" : "false");
    set({ didYouMean: v });
  },

  setAiRemarks: async (v) => {
    await config.set("ai_remarks", v ? "true" : "false");
    set({ aiRemarks: v });
  },

  setSttEngine: async (v) => {
    await config.set("stt_free_engine", v);
    await dictation.setEngine(v).catch(() => {});
    set({ sttEngine: v });
  },

  setDebriefRadio: async (v) => {
    await config.set("engineer_debrief_radio", v ? "true" : "false");
    set({ debriefRadio: v });
  },

  setTrackRecallRadio: async (v) => {
    await config.set("engineer_track_recall", v ? "true" : "false");
    set({ trackRecallRadio: v });
  },

  setPaceOutlookRadio: async (v) => {
    await config.set("engineer_pace_outlook", v ? "true" : "false");
    set({ paceOutlookRadio: v });
  },

  setAnnounceEverywhere: async (v) => {
    await config.set("voice_everywhere", v ? "true" : "false");
    set({ announceEverywhere: v });
  },

  setClassPositions: async (v) => {
    await config.set("voice_class_positions", v ? "true" : "false");
    set({ classPositions: v });
  },

  setRadioStyleSetting: async (s) => {
    setRadioStyle(s);
    await config.set("voice_radio_style", s);
    set({ radioStyle: s });
  },

  setPitAmbience: async (v) => {
    void setPitAmbience(v);
    await config.set("voice_pit_ambience", v ? "true" : "false");
    set({ pitAmbience: v });
  },

  setPitAmbienceVolume: async (v) => {
    setPitAmbienceVolume(v);
    await config.set("voice_pit_ambience_volume", String(v));
    set({ pitAmbienceVolume: v });
  },

  setPttBeeps: async (v) => {
    await config.set("ptt_beeps", v ? "true" : "false");
    set({ pttBeeps: v });
  },

  setRadioQuietZones: async (v) => {
    setTalkSilence(v);
    await config.set("voice_quiet_zones", v ? "true" : "false");
    set({ radioQuietZones: v });
  },

  setRadioPhases: async (v) => {
    await config.set("voice_race_phases", v ? "true" : "false");
    set({ radioPhases: v });
  },

  setRadioAskPrefs: async (v) => {
    await config.set("voice_ask_prefs", v ? "true" : "false");
    set({ radioAskPrefs: v });
  },

  setRadioBudgets: async (v) => {
    await config.set("voice_budgets", v ? "true" : "false");
    set({ radioBudgets: v });
  },

  setRadioReplay: async (v) => {
    setSpeechReplay(v);
    await config.set("voice_replay", v ? "true" : "false");
    set({ radioReplay: v });
  },

  setVoiceLapPrecision: async (v) => {
    await config.set("voice_lap_precision", v);
    set({ voiceLapPrecision: v });
  },

  setRadioDriverName: async (v) => {
    const name = v.trim().slice(0, 40);
    await config.set("voice_driver_name", name);
    set({ radioDriverName: name });
  },

  setRadioDriverPhonetic: async (v) => {
    const phonetic = v.trim().slice(0, 40);
    await config.set("voice_driver_phonetic", phonetic);
    set({ radioDriverPhonetic: phonetic });
  },

  setCoachPresence: async (v) => {
    await config.set("coach_presence", v);
    set({ coachPresence: v });
  },

  setCoachTipsOff: async (v) => {
    await config.set("coach_tips_off", v ? "true" : "false");
    set({ coachTipsOff: v });
  },

  setCoachTip: async (f, on) => {
    const next = get().coachMutedTips.filter((x) => x !== f);
    if (!on) next.push(f);
    await config.set("coach_muted_tips", JSON.stringify(next));
    set({ coachMutedTips: next });
  },

  setProximitySpotter: async (v) => {
    await config.set("spotter_proximity", v ? "true" : "false");
    set({ proximitySpotter: v });
  },


  setRadioOutputDevice: async (v) => {
    await config.set("radio_output_device", v);
    set({ radioOutputDevice: v });
  },

  setGameDucking: async (v) => {
    await config.set("game_ducking", v ? "true" : "false");
    set({ gameDucking: v });
  },

  setGameDuckLevel: async (v) => {
    const level = Math.min(0.95, Math.max(0, v));
    await config.set("game_duck_level", String(level));
    set({ gameDuckLevel: level });
  },

  setPressureUnit: async (v) => {
    await config.set("pressure_unit", v);
    set({ pressureUnitChoice: v, pressureUnit: v === "game" ? autoPressureUnit(get().units.imperial) : v });
  },

  setUnitChoice: async (what, v) => {
    await config.set(what === "speed" ? "unit_speed" : "unit_system", v);
    set(what === "speed" ? { speedChoice: v } : { unitChoice: v });
    const s = get();
    set(applyUnits(resolveUnits(s.speedChoice, s.unitChoice, s.unitsGame), s.pressureUnitChoice));
    if (v === "game") await s.refreshGameUnits();
  },

  refreshGameUnits: async () => {
    const { lmuPath } = get();
    if (!lmuPath || !isTauri()) return;
    const s = await config.gameVoiceStatus(lmuPath).catch(() => null);
    // Réglage illisible (profil absent) : on garde les dernières unités connues.
    const read = !!s && (s.measurementUnits != null || s.speedKph != null);
    if (get().unitsRead !== read) set({ unitsRead: read });
    if (!s || !read) return;
    const { unitsGame: last, speedChoice, unitChoice, units: now, pressureUnitChoice } = get();
    const game = gameUnits({ speedKph: s.speedKph, measurement: s.measurementUnits }, last);
    const units = resolveUnits(speedChoice, unitChoice, game);
    if (units.mph !== now.mph || units.imperial !== now.imperial) set(applyUnits(units, pressureUnitChoice));
    if (game.mph === last.mph && game.imperial === last.imperial) return;
    set({ unitsGame: game });
    await config.set("units_game_last", JSON.stringify(game)).catch(() => {});
  },

  setPressureWindows: async (v) => {
    await config.set("pressure_windows", JSON.stringify(v));
    set({ pressureWindows: v });
  },

  setCoexistMode: async (v) => {
    await config.set("coexist_mode", v ? "true" : "false");
    set({ coexistMode: v });
  },

  setMuteGameVoices: async (v) => {
    await config.set("mute_game_voices", v ? "true" : "false");
    set({ muteGameVoices: v });
  },

  setWaitForVoiceChat: async (v) => {
    await config.set("wait_voice_chat", v ? "true" : "false");
    set({ waitForVoiceChat: v });
  },

  setSpotterStereo: async (v) => {
    await config.set("spotter_stereo", v ? "true" : "false");
    set({ spotterStereo: v });
  },



  setRadioExtra: async (k, v) => {
    const next = { ...get().radioExtras, [k]: v };
    await config.set("radio_extras", JSON.stringify(next));
    setRadioRounding(next.roundedNumbers);
    set({ radioExtras: next, radioPreset: "custom" });
    await config.set("radio_preset", "custom");
  },

  setWheelAction: async (a, b) => {
    const next = { ...get().wheelActions };
    if (b) next[a] = b;
    else delete next[a];
    await config.set("wheel_actions", JSON.stringify(next));
    set({ wheelActions: next });
  },

  applyRadioPreset: async (p) => {
    // « Auto » repart des annonces par défaut ; le profil de la séance s'y ajoute en
    // course (`radioAuto.ts`). « Personnalisé » garde les réglages tels quels.
    if (p === "auto") {
      const extras = { ...DEFAULT_EXTRAS };
      await config.set("radio_extras", JSON.stringify(extras));
      setRadioRounding(extras.roundedNumbers);
      // Les quatre réglages du profil (débit, phases, budgets, spotter) : identiques
      // dans les trois profils, ils étaient annoncés par l'aide du préréglage mais
      // jamais appliqués. Appliqués une fois, au choix du préréglage — pas à chaque
      // séance, pour ne pas écraser un réglage fait à la main ensuite.
      const base = RACE_PROFILES.sprint;
      await config.set("radio_mode", base.radioMode);
      await config.set("voice_race_phases", base.radioPhases ? "true" : "false");
      await config.set("voice_budgets", base.radioBudgets ? "true" : "false");
      await config.set("spotter_proximity", base.proximitySpotter ? "true" : "false");
      set({
        radioExtras: extras,
        radioMode: base.radioMode,
        radioPhases: base.radioPhases,
        radioBudgets: base.radioBudgets,
        proximitySpotter: base.proximitySpotter,
      });
    }
    await config.set("radio_preset", p);
    set({ radioPreset: p });
  },

  setPttWheel: async (b) => {
    await config.set("ptt_wheel", b ? JSON.stringify(b) : "");
    set({ pttWheel: b });
  },

  setMicReady: async (v) => {
    await config.set("mic_ready", v ? "true" : "false");
    set({ micReady: v });
  },

  setWakeWordEnabled: async (v) => {
    await config.set("wake_word_enabled", v ? "true" : "false");
    set({ wakeWordEnabled: v });
  },

  setWakeWord: async (v) => {
    const w = v.trim().slice(0, 30);
    await config.set("wake_word", w);
    set({ wakeWord: w });
  },

  setMicDevice: async (v) => {
    const d = v.trim();
    await config.set("voice_input_device", d);
    set({ micDevice: d });
  },

  setOverlayToggleKey: async (accel) => {
    await config.set("overlay_toggle_key", accel);
    set({ overlayToggleKey: accel });
  },

  setAICoachEnabled: async (v) => {
    await config.set("ai_coach_enabled", v ? "true" : "false");
    set({ aiCoachEnabled: v });
  },

  setAIProvider: async (v) => {
    const changed = v !== get().aiProvider;
    await config.set("ai_provider", v);
    set({ aiProvider: v });
    // Un id de modèle n'a de sens que chez SON fournisseur : en changer remet
    // le modèle à zéro (le sondage `/models` ré-amorce ensuite). Sans ça, le
    // modèle de l'ancien fournisseur restait affiché — et échouait au 1er appel.
    if (changed && get().aiModel) {
      await config.set("ai_model", "");
      set({ aiModel: "" });
    }
  },

  addProvider: async (id, apiKey) => {
    const list = get().aiProviderList.includes(id)
      ? get().aiProviderList
      : [...get().aiProviderList, id];
    await config.set("ai_provider_list", JSON.stringify(list));
    if (apiKey) await ai.setProviderKey(id, apiKey);
    set({
      aiProviderList: list,
      aiProviderKeys: { ...get().aiProviderKeys, [id]: apiKey },
    });
  },

  removeProvider: async (id) => {
    const list = get().aiProviderList.filter((x) => x !== id);
    await config.set("ai_provider_list", JSON.stringify(list));
    await ai.setProviderKey(id, "").catch(() => {}); // efface la clé chiffrée
    const keys = { ...get().aiProviderKeys };
    delete keys[id];
    set({ aiProviderList: list, aiProviderKeys: keys });
    // Supprimé : un nouvel ajout repartira de la section choisie à ce moment-là.
    if (get().aiFreeSectionIds.includes(id)) await get().setProviderInFreeSection(id, false);
    await get().onProviderRemoved(id);
  },

  setAIOllamaPort: async (port) => {
    await config.set("ai_ollama_port", String(port));
    setOllamaPort(port);
    set({ aiOllamaPort: port });
  },

  setAIOllamaThink: async (on) => {
    await config.set("ai_ollama_think", on ? "1" : "0");
    setOllamaThink(on);
    set({ aiOllamaThink: on });
  },

  addCustomProvider: async (name, baseUrl, apiKey) => {
    const def: CustomProviderDef = { id: newCustomProviderId(), name, baseUrl };
    const defs = [...get().aiCustomProviders, def];
    await config.set("ai_custom_providers", JSON.stringify(defs));
    if (apiKey) await ai.setProviderKey(def.id, apiKey);
    setCustomProviders(defs);
    set({
      aiCustomProviders: defs,
      aiProviderKeys: { ...get().aiProviderKeys, [def.id]: apiKey },
    });
    return def.id;
  },

  updateCustomProvider: async (id, name, baseUrl) => {
    const defs = get().aiCustomProviders.map((d) =>
      d.id === id ? { ...d, name, baseUrl } : d,
    );
    await config.set("ai_custom_providers", JSON.stringify(defs));
    setCustomProviders(defs);
    set({ aiCustomProviders: defs });
  },

  removeCustomProvider: async (id) => {
    const defs = get().aiCustomProviders.filter((d) => d.id !== id);
    await config.set("ai_custom_providers", JSON.stringify(defs));
    await ai.setProviderKey(id, "").catch(() => {}); // efface la clé chiffrée
    setCustomProviders(defs);
    const keys = { ...get().aiProviderKeys };
    delete keys[id];
    set({ aiCustomProviders: defs, aiProviderKeys: keys });
    await get().onProviderRemoved(id);
  },

  /** Après suppression d'un fournisseur : bascule l'actif/vocal s'il l'utilisait. */
  onProviderRemoved: async (id: string) => {
    if (get().aiProvider === id) {
      const first = get().aiProviderList[0] ?? get().aiCustomProviders[0]?.id ?? "";
      await config.set("ai_provider", first);
      await config.set("ai_model", "");
      set({ aiProvider: first, aiModel: "" });
    }
    if (get().aiVoiceProvider === id) {
      await config.set("ai_voice_provider", "");
      await config.set("ai_voice_model", "");
      set({ aiVoiceProvider: "", aiVoiceModel: "" });
    }
  },

  setProviderKey: async (id, key) => {
    await ai.setProviderKey(id, key); // chiffrée côté backend
    set({ aiProviderKeys: { ...get().aiProviderKeys, [id]: key } });
  },

  setAIModel: async (v) => {
    await config.set("ai_model", v);
    set({ aiModel: v });
  },

  setAIVoiceModel: async (v) => {
    await config.set("ai_voice_model", v);
    set({ aiVoiceModel: v });
  },

  setAIVoiceProvider: async (v) => {
    await config.set("ai_voice_provider", v);
    set({ aiVoiceProvider: v });
  },

  setAISystemPrompt: async (lang, v) => {
    const code = (lang || "fr").slice(0, 2).toLowerCase();
    const map = { ...get().aiSystemPromptByLang };
    if (v.trim()) map[code] = v;
    else delete map[code]; // vide → on retire l'override (repli sur le défaut)
    await config.set("ai_system_prompt", JSON.stringify(map));
    set({ aiSystemPromptByLang: map });
  },
}));

// Bascule entre fournisseurs gratuits : le module IA lit ici les fournisseurs
// configurés et leurs clés (il n'importe pas le store, cf. cycle d'imports).
setFreeFallbackSource(() => {
  const st = useAppStore.getState();
  return { enabled: st.aiFreeFallback, configured: st.aiProviderList, keys: st.aiProviderKeys };
});

// Arrêts à venir d'une course au temps (D-109) : même détour, `lmuRest` n'importe pas le store.
setRaceStopSource(() => {
  const st = useAppStore.getState();
  return { lossS: st.pitLossSeconds, laneLossS: st.pitLaneLoss };
});

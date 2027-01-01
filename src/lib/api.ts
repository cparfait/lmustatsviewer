/**
 * Bridge IPC V3 vers le backend Rust (Tauri).
 *
 * Aucune donnée mockée : V3 fonctionne uniquement comme application Tauri et
 * lit les vraies données du jeu. Les types correspondent exactement aux
 * structures sérialisées par le backend Rust (`src-tauri/src/commands/`).
 */

import { invoke } from "@tauri-apps/api/core";
import i18n from "i18next";
import { toastError } from "@/stores/dialogs";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { enrichLive } from "@/lib/lmuRest";

/**
 * Détecte si on tourne dans le runtime Tauri (et non dans un navigateur seul).
 * Utile pour gater les APIs natives (plugin-dialog, fs…).
 */
export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// ─── Types ──────────────────────────────────────────────────────────────────

/** Bilan d'une indexation (`models::IndexReport`). */
export interface IndexReport {
  added: number;
  updated: number;
  removed: number;
  files_scanned: number;
  sessions_created: number;
  errors: string[];
}

/** Bilan d'une purge (`models::PurgeReport`) : index et disque séparés. */
export interface PurgeReport {
  /** Fichiers retirés de l'index. */
  indexRemoved: number;
  /** XML sortis du dossier de résultats, gardés 30 jours en quarantaine. */
  filesRemoved: number;
  /** XML retirés de l'index mais restés sur le disque (verrouillés, droits). */
  filesFailed: number;
  /** Candidats écartés : XML modifié depuis le dernier scan ou illisible. */
  skippedChanged: number;
}

/** Profil pilote du jeu face au pilote suivi (`config::GameProfileStatus`). */
export interface GameProfileStatus {
  /** `ok`, `empty` (nom vide), `different` (autre nom), `unknown` (illisible : rien à signaler). */
  status: "ok" | "empty" | "different" | "unknown";
  profileName: string;
}

/** Voix du jeu qui doublent l'ingénieur (`config::GameVoiceStatus`), `null` = réglage absent. */
export interface GameVoiceStatus {
  raceDirectorAudio: number | null;
  spotterDetail: number | null;
  spotterVolume: number | null;
  /** `Measurement Units` du jeu : 0 métrique (kPa), 1 impérial (psi). */
  measurementUnits?: number | null;
  /** `Speed Units` du jeu : vrai = km/h, faux = mph. */
  speedKph?: boolean | null;
}

/** Résultat de la détection du jeu (`config::DetectResult`). */
export interface DetectResult {
  lmu_path: string;
  results_dir: string;
  telemetry_dir: string;
  player_name: string;
  /** Noms plausibles, le plus probable d'abord (liste de choix de l'assistant). */
  player_candidates: string[];
  xml_count: number;
}

/** Statistiques globales du Dashboard (`queries::DashboardStats`). */
export interface DashboardStats {
  /** Tous les tours (valides + invalides) depuis la table laps. */
  total_laps: number;
  /** Tours valides : temps et trois secteurs (règle unique, côté Rust). */
  total_laps_valid: number;
  /** Tours avec is_valid = 0 (tours partiels sans temps). */
  total_laps_invalid: number;
  total_driving_hours: number;
  /** Distance en km sur les tours valides (tours valides × longueur du circuit). */
  total_distance_km: number;
  /** Distance en km sur tous les tours (valides + invalides × longueur du circuit). */
  total_distance_all_km: number;
  total_sessions: number;
  best_finish: number | null;
  best_progression: number | null;
  podiums: number;
  wins: number;
  top10: number;
  /** Résultats sur les courses en ligne (Multiplayer) uniquement. */
  online_wins: number;
  online_podiums: number;
  online_top5: number;
  online_top10: number;
  online_races_total: number;
  online_races_finished: number;
  online_dnf: number;
  online_avg_progression: number | null;
  /** Résultats sur les courses hors ligne (setting != Multiplayer) uniquement. */
  offline_wins: number;
  offline_podiums: number;
  offline_top5: number;
  offline_top10: number;
  offline_races_total: number;
  offline_races_finished: number;
  offline_dnf: number;
  offline_avg_progression: number | null;
  offline_best_finish: number | null;
  /** Meilleure progression en course, en ligne / hors ligne (week-end). */
  online_best_progression: number | null;
  offline_best_progression: number | null;
  races_total: number;
  races_finished: number;
  dnf: number;
  fastest_laps: number;
  avg_progression: number | null;
  favorite_track: string | null;
  favorite_car: string | null;
  best_finish_track: string | null;
  best_finish_car: string | null;
  best_progression_track: string | null;
  best_progression_car: string | null;
}

/** Ligne « meilleur tour » groupée (`queries::BestLapRow`). Temps en secondes. */
export interface BestLapRow {
  session_id: number; // event_id de la meilleure session
  track: string;
  track_course: string;
  car_class: string;
  car: string;
  livery: string;
  session_type: string;
  setting: string;
  connection_type: "Online" | "Offline";
  best_lap: number;
  best_lap_s1: number | null;
  best_lap_s2: number | null;
  best_lap_s3: number | null;
  abs_best_s1: number | null;
  abs_best_s2: number | null;
  abs_best_s3: number | null;
  optimal_lap: number | null;
  vmax: number | null;
  class_position: number;
  class_grid_pos: number;
  progression: number | null;
  finish_status: string;
  timestamp: number; // epoch secondes
  game_version: string;
}

export interface LayoutOption {
  track: string;
  layout: string;
}

export interface CarOption {
  car: string;
  car_class: string;
}

/** Options de filtres (`queries::FilterOptions`). */
export interface FilterOptions {
  tracks: string[];
  layouts: LayoutOption[];
  classes: string[];
  cars: CarOption[];
  session_types: string[];
  settings: string[];
  versions: string[];
}

/** Filtres de la liste des sessions (envoyés au backend, clés snake_case). */
export interface SessionFilters {
  track?: string;
  track_course?: string;
  car_class?: string;
  car?: string;
  session_type?: string;
  setting?: string;
  version?: string;
  version_exact?: boolean;
  /** Séances précises (`sessions.id`) ; vide ou absent : pas de restriction. */
  ids?: number[];
}

/** Ligne de la liste des sessions (`queries::SessionListRow`). */
export interface SessionListRow {
  session_id: number; // id interne (navigation vers le détail)
  event_id: number;
  session_type: string;
  timestamp: number;
  track: string;
  track_course: string;
  car: string;
  livery: string;
  car_class: string;
  grid_pos: number;
  class_position: number;
  progression: number | null;
  participants: number;
  pitstops: number;
  finish_status: string;
  best_lap: number | null;
  setting: string;
  game_version: string;
  /** Place de départ dans la classe (cohérente avec `class_position`). */
  class_grid_pos: number;
  /** Nombre de voitures de la classe du joueur dans la séance. */
  class_participants: number;
}

/** Page de résultats de la liste des sessions (`queries::SessionsPage`). */
export interface SessionsPage {
  rows: SessionListRow[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

/** Une course du joueur réduite à date + mode (`queries::RaceActivityRow`). */
export interface RaceActivityRow {
  /** Epoch secondes du départ de la course. */
  timestamp: number;
  /** Course en ligne (`setting = Multiplayer`). */
  online: boolean;
}

/** Élément du menu des stands du jeu (`lmu_rest_write::PitMenuItem`). */
export interface PitMenuItem {
  name: string;
  /** Index de l'option choisie. */
  current: number;
  options: string[];
  /** Catégorie de la ligne pour le jeu (« PMC Value » : 20 aileron arrière, 22 radiateur…), si donnée. */
  pmc?: number;
}

/** Course du joueur pour la section Saison du Profil (`queries::CareerRace`). */
export interface CareerRace {
  session_id: number;
  timestamp: number;
  track: string;
  track_course: string;
  online: boolean;
  car: string;
  car_class: string;
  position: number;
  class_position: number;
  grid_pos: number;
  class_grid_pos: number;
  /** Voitures de la même classe dans la course. */
  class_size: number;
  finish_status: string;
  best_lap: number | null;
  laps: number;
  pitstops: number;
  vmax: number | null;
}

/** Compteurs en-tête de la page Sessions (`queries::SessionsOverview`). */
export interface SessionsOverview {
  total: number;
  races: number;
  qualifs: number;
  practices: number;
  cars: number;
  tracks: number;
  layouts: number;
}

// ─── Détail d'une session (`session_detail`) ────────────────────────────────

export interface SessionInfo {
  id: number;
  event_id: number;
  session_type: string;
  timestamp: number;
  track: string;
  track_course: string;
  track_event: string;
  setting: string;
  game_version: string;
  participants: number;
  session_laps: number;
  session_minutes: number;
  track_length: number;
  race_time: number;
  mech_fail_rate: number;
  damage_mult: number;
  fuel_mult: number;
  tire_mult: number;
  vehicles_allowed: string;
  filename: string;
  /** Serveur de la séance (`<ServerName>`, vide hors ligne). */
  server_name: string;
  /** 1 = serveur dédié, 0 = hébergé par un joueur, -1 = inconnu (réindexer). */
  dedicated: number;
}

export interface ResultRow {
  id: number;
  driver_name: string;
  is_player: boolean;
  veh_name: string;
  car_type: string;
  car_class: string;
  unique_car_name: string;
  car_number: number;
  team_name: string;
  control_aids: string;
  position: number;
  class_position: number;
  grid_pos: number;
  class_grid_pos: number;
  laps_count: number;
  laps_led: number;
  finish_time: number | null;
  finish_status: string;
  pitstops: number;
  best_lap: number | null;
  best_lap_s1: number | null;
  best_lap_s2: number | null;
  best_lap_s3: number | null;
  abs_best_s1: number | null;
  abs_best_s2: number | null;
  abs_best_s3: number | null;
  optimal_lap: number | null;
  vmax: number | null;
  progression: number | null;
  total_laps_valid: number;
  start_fuel: number | null;
  finish_fuel: number | null;
  median_lap: number | null;
  std_dev: number | null;
  avg_best_5: number | null;
}

export interface LapRow {
  driver_name: string;
  lap_num: number;
  position: number;
  lap_time: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  top_speed: number | null;
  fuel: number | null;
  fuel_used: number | null;
  twfl: number | null;
  twfr: number | null;
  twrl: number | null;
  twrr: number | null;
  fcompound: string;
  rcompound: string;
  is_pit: boolean;
  is_valid: boolean;
  /** Heure de session au début du tour (s) ; null si inconnue. */
  et: number | null;
}

export interface StreamEventRow {
  event_type: string;
  et: number;
  text: string;
}

export interface SiblingSession {
  id: number;
  session_type: string;
}

export interface SessionDetail {
  session: SessionInfo;
  siblings: SiblingSession[];
  results: ResultRow[];
  laps: LapRow[];
  stream: StreamEventRow[];
}

// ─── Graphe de tours (`session_detail::LapChartData`) ───────────────────────

export interface ChartLapRow {
  lap_num: number;
  position: number;
  lap_time: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  fuel: number | null;
  fuel_used: number | null;
  fcompound: string;
  is_pit: boolean;
  is_valid: boolean;
}

export interface LapChartData {
  session_id: number;
  track: string;
  track_course: string;
  session_type: string;
  timestamp: number;
  car_type: string;
  unique_car_name: string;
  car_class: string;
  laps: ChartLapRow[];
  /** Meilleur tour perso sur ce circuit + voiture (toutes sessions). */
  personal_record: number | null;
  /** Meilleur tour de la classe dans cette session. */
  class_best: number | null;
}

export interface ChartCompareSession {
  session_id: number;
  session_type: string;
  timestamp: number;
  best_lap: number | null;
  laps_count: number;
}

// ─── Garage — configurations de voiture (.svm) (`setups`) ───────────────────

export interface SvmHeader {
  vehicle_class: string;
  upgrade_setting: string;
  veh_path: string | null;
}

export interface SvmParam {
  key: string;
  value: string;
  comment: string | null;
}

export interface SvmSection {
  name: string;
  params: SvmParam[];
}

export interface SvmFile {
  header: SvmHeader;
  sections: SvmSection[];
}

/** Setup lu dans un fichier choisi sur le disque (`setups::SetupFileCandidate`). */
export interface SetupFileCandidate {
  source: string;
  entry: string;
  name: string;
  content: string;
  car: string;
  readable: boolean;
}

/** Entrée setup (`setups::SetupEntry`) — V3 mono-profil, sans `profile_id`. */
export interface SetupEntry {
  id: number;
  car: string;
  circuit: string;
  name: string;
  svm_path: string;
  updated_at: string;
  /** Type de setup : Course / Qualif / Autres. */
  setup_type: string;
  /** `sessions.id` de la session liée (best lap de référence, V1). */
  linked_session_id: number | null;
  /** Origine : `"game"` (lecture seule) ou `"app"` (éditable). */
  source: string;
  content_json: string | null;
}

/** Session candidate à servir de référence (best lap) pour un setup. */
export interface SetupSessionMatch {
  session_id: number;
  track: string;
  track_course: string;
  session_type: string;
  setting: string;
  car_class: string;
  unique_car_name: string;
  car_type: string;
  best_lap: number | null;
  best_lap_s1: number | null;
  best_lap_s2: number | null;
  best_lap_s3: number | null;
  timestamp: number;
  game_version: string;
}

export interface SetupSummary {
  id: number;
  name: string;
  svm_path: string;
  updated_at: string;
  setup_type: string;
  /** Origine : `"game"` ou `"app"`. */
  source: string;
  /** `sessions.id` de la session liée. `null` si aucune. */
  linked_session_id: number | null;
  /** `sessions.best_lap` de la session liée (secondes). `null` si non lié. */
  best_lap: number | null;
}

export interface SetupTrack {
  name: string;
  setups: SetupSummary[];
}

/** Setup affiché dans la page Race Details (vue inverse : « quel setup pour
 *  cette session ? »). Inclut voiture + circuit pour affichage hors contexte. */
export interface SetupForSession {
  id: number;
  name: string;
  car: string;
  circuit: string;
  setup_type: string;
  source: string;
  updated_at: string;
}

export interface SetupGroup {
  car: string;
  car_class: string;
  tracks: SetupTrack[];
}

export interface SetupDiffParam {
  key: string;
  value_a: string;
  value_b: string;
  comment_a: string | null;
  comment_b: string | null;
  is_diff: boolean;
}

export interface SetupDiffSection {
  name: string;
  params: SetupDiffParam[];
}

export interface UpdateSetupPayload {
  id: number;
  sections: SvmSection[];
}

// ─── Records personnels (`records`) ─────────────────────────────────────────

/** Une ligne de la vue d'ensemble des records (`records::RecordOverviewRow`). */
/** Bilan d'un circuit pour une voiture (`records::TrackCarSummaryRow`). */
export interface TrackCarSummaryRow {
  car: string;
  car_class: string;
  sessions: number;
  /** Courses classées (place en classe connue). */
  races: number;
  first_ts: number;
  last_ts: number;
  best_lap: number | null;
  /** Séance du meilleur tour. */
  best_session_id: number | null;
  avg_class_pos: number | null;
  best_class_pos: number | null;
  podiums: number;
  wins: number;
}

export interface RecordOverviewRow {
  track: string;
  track_course: string;
  car: string;
  car_type: string;
  car_class: string;
  best_lap: number;
  best_lap_s1: number | null;
  best_lap_s2: number | null;
  best_lap_s3: number | null;
  optimal_lap: number | null;
  vmax: number | null;
  record_date: number;
  game_version: string;
  sessions_count: number;
  improvements: number;
  record_session_id: number;
}

/** Un point de la progression d'un combo (`records::ProgressionPoint`). */
export interface ProgressionPoint {
  session_id: number;
  timestamp: number;
  session_type: string;
  setting: string;
  game_version: string;
  track_course: string;
  car_type: string;
  best_lap: number;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  optimal_lap: number | null;
  vmax: number | null;
  is_pb: boolean;
  pb_at_point: number;
  gain: number | null;
  class_best: number | null;
}

export interface ProgressionStats {
  sessions_count: number;
  all_time_pb: number;
  total_gain: number | null;
  nb_pb: number;
  optimal: number | null;
  vmax: number | null;
  days_since_pb: number | null;
  total_driving_time: number;
}

export interface RecordProgression {
  points: ProgressionPoint[];
  stats: ProgressionStats;
}

/** Filtres de la progression d'un combo (clés snake_case côté backend). */
export interface ProgressionFilters {
  track: string;
  car: string;
  track_course?: string;
  car_class?: string;
  session_type?: string;
  setting?: string;
  version?: string;
  version_exact?: boolean;
}

// ─── Live timing — shared memory rF2/LMU (`live`) ───────────────────────────

export interface LiveWheel {
  temp: number; // carcasse °C
  temp3: [number, number, number]; // gauche/centre/droite °C
  inner_temp: number; // couche interne °C
  wear: number; // % gomme restante
  brake_temp: number; // °C (-1 = non significatif)
  pressure: number; // kPa
  camber: number; // degrés
  grip_fract: number;
  surface: number;
  flat: boolean;
  detached: boolean;
  /** Vitesse angulaire de la roue (rad/s, signée). ~0 avec vitesse sol = blocage. */
  rotation: number;
  /** Vitesse latérale du patch de contact (m/s). */
  lat_patch_vel: number;
  /** Vitesse longitudinale du patch (m/s) — écart vs vitesse sol = glissement. */
  long_patch_vel: number;
  /**
   * Glissement longitudinal (fraction, ±1) : `(patch − sol) / sol`.
   * `> 0` = patinage, `< 0` = blocage, `~0` = roulement propre. `0` à l'arrêt.
   */
  slip_ratio: number;
  /** Angle de dérive de la roue (degrés, ≥ 0 ; 0 sous 5 m/s). Absent des anciennes captures. */
  slip_angle?: number;
  /** Hauteur de caisse à la roue (m). Absent des anciennes captures. */
  ride_height?: number;
  /** Débattement de suspension (m). Absent des anciennes captures. */
  susp_deflection?: number;
  /** Charge verticale du pneu (N). Absent des anciennes captures. */
  load?: number;
  /** Température optimale du pneu monté (°C), donnée par le jeu ; absente sinon. */
  optimal_temp?: number | null;
  /** Type de gomme du pneu monté (0 tendre, 1 medium, 2 dur, 3 pluie), mémoire native ; absent sinon. */
  compound_type?: number | null;
}

export interface LiveTelemetry {
  gear: number;
  max_gears: number;
  rpm: number;
  max_rpm: number;
  speed_kmh: number;
  /** Distance parcourue sur le tour courant (m) — pour aligner deux tours. */
  lap_dist: number;
  /**
   * Distance estimée par dead-reckoning (m) : `lap_dist` (scoring ~5 Hz)
   * extrapolé via l'horodatage télémétrie. ~±1 m contre ~±17 m à 300 km/h.
   * À privilégier pour toute mesure par position (coach par virage).
   */
  lap_dist_est: number;
  throttle: number;
  brake: number;
  steering: number;
  clutch: number;
  fuel: number;
  fuel_capacity: number;
  fuel_consumption: number;
  fuel_laps_remaining: number;
  water_temp: number;
  oil_temp: number;
  engine_torque: number;
  turbo_boost: number;
  rear_brake_bias: number;
  speed_limiter: boolean;
  headlights: boolean;
  overheating: boolean;
  anti_stall: boolean;
  front_flap: boolean;
  rear_flap: boolean;
  front_compound: string;
  rear_compound: string;
  g_long: number;
  g_lat: number;
  g_vert: number;
  last_impact_magnitude: number;
  damage_total: number;
  damage_zones: number[];
  /** Élément de carrosserie détaché, hors roues. Absent des anciennes captures. */
  part_detached?: boolean;
  wheels: [LiveWheel, LiveWheel, LiveWheel, LiveWheel];
  /** Vitesse de lacet (rad/s, valeur absolue). Absent des anciennes captures. */
  yaw_rate?: number;
  /** Dérive de la caisse (degrés, valeur absolue ; 0 sous 5 m/s). */
  body_slip?: number;
  /** Hauteurs de caisse avant / arrière (m). */
  front_ride_height?: number;
  rear_ride_height?: number;
}

export interface LivePlayer {
  driver: string;
  vehicle: string;
  position: number;
  last_lap_time: number;
  best_lap_time: number;
  /** Temps écoulé sur le tour en cours (rF2 `mTimeIntoLap`). 0 si non en piste. */
  current_lap_time: number;
  last_sectors: [number, number, number];
  best_sectors: [number, number, number];
  lap_delta: number;
  total_laps: number;
  num_pitstops: number;
  num_penalties: number;
  pit_state: number;
  flag: number;
  finish_status: number;
  /**
   * rF2 `mCountLapFlag` : 2 = tour et chrono comptés ; en dessous, le tour en cours
   * est annulé (limites de piste, coupure). Optionnel (anciennes charges utiles).
   */
  count_lap_flag?: number;
  /** Emplacement du stand du joueur (m sur le tour, 0 inconnu). Optionnel. */
  pit_lap_dist?: number;
  /** Secteurs 1 et 2 déjà bouclés dans le tour en cours (s, 0 = pas encore). Optionnel. */
  cur_sectors?: [number, number];
}

export interface LiveStanding {
  position: number;
  class_position: number;
  driver: string;
  vehicle_name: string;
  vehicle_class: string;
  last_lap_time: number;
  best_lap_time: number;
  time_behind_leader: number;
  laps_behind_leader: number;
  time_behind_next: number;
  is_player: boolean;
  in_pits: boolean;
  /** Garée dans son box du garage (hors piste même si `in_pits` est faux). Optionnel. */
  in_garage?: boolean;
  current_sector: number;
  last_s1: number;
  last_s2: number;
  last_s3: number;
  is_class_best_lap: boolean;
  is_class_best_s1: boolean;
  is_class_best_s2: boolean;
  is_class_best_s3: boolean;
  total_laps: number;
  num_pitstops: number;
  num_penalties: number;
  pos_x: number;
  pos_z: number;
  finish_status: number;
  /** Distance parcourue sur le tour courant (m) — position physique sur la piste
   *  (trafic : qui est devant / derrière, retardataires compris). */
  lap_dist: number;
  /** Écart latéral à la trajectoire centrale du jeu (m) ; absent des anciennes versions. */
  path_lateral?: number;
  /** Bord de piste du même côté, depuis ce centre (m) : |path_lateral| > |track_edge| = hors piste. */
  track_edge?: number;
  /**
   * État de stand (`mPitState`) : 0 aucun, 1 demande, 2 entrée, 3 arrêt, 4 sortie.
   * L'état 1 n'est qu'une demande, pas toujours suivie d'effet. Optionnel
   * (anciennes charges utiles, objets de test).
   */
  pit_state?: number;
  /** Identifiant stable de la voiture (`mID`). */
  id?: number;
  /** Derniers temps des mini-secteurs (s, 0 = inconnu). */
  mini?: number[];
  /** Frein / gaz de la voiture (0–1), si le jeu les remplit pour elle. */
  brake?: number;
  throttle?: number;
  /** SteamID du pilote au volant (texte ; "" si inconnu) — change lors d'un relais. */
  steam_id?: string;
  /** Qui conduit : -1 personne, 0 joueur local, 1 IA locale, 2 distant (coéquipier), 3 replay. */
  control?: number;
  /** Gommes montées avant / arrière (nom du composé du jeu), absentes si inconnues. */
  front_compound?: string;
  rear_compound?: string;
  /** Modèle de la voiture selon le jeu, absent si inconnu (`vehicle_name` est un nom d'équipe). */
  vehicle_model?: string;
}

/** Sauvegarde de course LMU lue sur le disque (`commands/race_save.rs`). */
export interface RaceSave {
  file_name: string;
  age_s: number;
  decoded: boolean;
  vehicle_name: string | null;
  retired: boolean | null;
  session_finished: boolean | null;
}

export interface LiveSession {
  track: string;
  session: number;
  session_time: number;
  /** Fin de session (mEndET) : > 0 pour les courses au temps (endurance). */
  end_et: number;
  max_laps: number;
  num_vehicles: number;
  /** Longueur du tour (m) — 0 si inconnue. */
  track_length: number;
  /** Phase de jeu rF2 (3 = tour de formation, 5 = vert, 6 = FCY…). */
  game_phase: number;
  /** Mode de jeu rF2 (0 = hors ligne, 1 = serveur, 2 = client, 3 = serveur et client). */
  game_mode?: number;
  /** Arrêts à venir du joueur, posés par `enrichLive` (D-109) ; absent = durée des arrêts ignorée. */
  race_stops?: RaceStops | null;
}

/** De quoi compter le temps des arrêts à venir dans une course au temps. */
export interface RaceStops {
  /** Perte d'un arrêt type (s). */
  loss_s: number;
  /** Perte du prochain arrêt avec le menu actuel (s) ; absente = arrêt type. */
  next_loss_s?: number;
  /** Autonomie actuelle (tours). */
  range_laps: number;
  /** Relais à plein (tours). */
  stint_laps: number;
}

export interface LiveWeather {
  air_temp: number;
  track_temp: number;
  wind_speed: number;
  /** Cap du vent en degrés (0-360, repère monde). */
  wind_dir_deg: number;
  rain: number;
  /** Humidité moyenne de la trajectoire (0-1) — piste évolutive. */
  path_wetness_avg: number;
  /** Humidité max de la trajectoire (0-1). */
  path_wetness_max: number;
}

export interface LiveFlags {
  game_phase: number;
  yellow_flag_state: number;
  sector_flags: [number, number, number];
  /** Feux de départ : rouges allumés / total (`mStartLight` / `mNumRedLights`), 0 hors départ. */
  start_light?: number;
  num_red_lights?: number;
}

export interface LiveExtended {
  tc: number;
  abs: number;
  tc_max: number;
  abs_max: number;
  tc_slip: number;
  tc_slip_max: number;
  tc_cut: number;
  tc_cut_max: number;
  motor_map: number;
  virtual_energy: number;
  state_of_charge: number;
  regen: number;
  battery_charge: number;
  boost_state: number;
  lift_coast: number;
  track_limits: number;
  track_limits_per_penalty: number;
  /** Pas par point du jeu (points affichés = pas ÷ ce facteur) ; 0 = inconnu. */
  track_limits_per_point?: number;
  /** Écarts (s, positifs) à la voiture la plus proche **en piste**, toutes classes ; 0 = personne ou inconnu. */
  gap_ahead: number;
  gap_behind: number;
  /** Le jeu a annulé le tour en cours (`mLapInvalidated`). */
  lap_invalidated?: boolean;
  /** L'ABS / le TC intervient en ce moment (`mABSActive` / `mTCActive`). */
  abs_active?: boolean;
  tc_active?: boolean;
  /** Nombre de cartographies moteur ; 0 = inconnu. */
  motor_map_max?: number;
  /** Crans au volant (valeur / max ; 0/0 = non réglable ou illisible). */
  migration?: number;
  migration_max?: number;
  front_arb?: number;
  front_arb_max?: number;
  rear_arb?: number;
  rear_arb_max?: number;
  /** Écarts à la place devant / derrière au classement (s ; 0 = inconnu), ≠ voiture en piste. */
  gap_place_ahead?: number;
  gap_place_behind?: number;
  /** Modèle de la voiture du joueur selon le jeu. */
  vehicle_model?: string;
  /** Classe selon le jeu : Hypercar, LMP2_ELMS, LMP2, LMP3, GTE, GT3, Innovative, PaceCar. */
  vehicle_class?: string | null;
  /** Temps de séance restant selon le jeu (s) ; 0 = inconnu. */
  session_time_left?: number;
  /** Heure du jour en piste (`mTimeOfDay`, brute ; 0 = inconnue). */
  time_of_day?: number;
  /** Dossier des résultats des commissaires ; vide si inconnu. */
  steward_results_dir?: string;
  /** Setup imposé par le serveur (`mIsFixedSetup`), `null`/absent si inconnu. */
  fixed_setup?: boolean | null;
  /** Niveau de gomme de la piste (`mTrackGripLevel`) : 0 verte, 1 basse, 2 moyenne, 3 haute, 4 saturée ; absent si inconnu. */
  track_grip_level?: number | null;
  stability_control: number;
  auto_shift: number;
  auto_clutch: number;
  fuel_mult: number;
  tire_mult: number;
  pit_speed_limit: number;
  status_message: string;
  damage_max_impact: number;
  damage_accum_impact: number;
  /** Build du jeu (ex. "1.2.3.4") — critère de péremption des réfs coach. */
  game_version: string;
  /**
   * Dernier message du centre de messages du jeu (textes anglais du jeu :
   * « Stop/Go Penalty: Cut Track », « Wrong Way »…). Absent des anciennes trames.
   */
  history_message?: string;
  /** Horodatage de ce message : un même texte redit par le jeu change d'horodatage. */
  history_ticks?: number;
}

/** Voiture du règlement de piste (ordre figé), hors course normale (`live::LiveRulesParticipant`). */
export interface LiveRulesParticipant {
  id: number;
  place: number;
  relative_laps: number;
  /** Colonne LMU : 0 gauche, 1 milieu, 2 droite, 3 invalide, 4 libre, 5 en attente. */
  column: number;
  /** Place attribuée (0 = tête) dans la colonne ou la file unique. */
  position_assignment: number;
  pits_open: boolean;
}

/** Règlement de piste (zone « Rules » du plugin) : voiture de sécurité, ordre figé. */
export interface LiveRules {
  /** 0 formation (init), 1 formation, 2 course normale, 3 neutralisation (init), 4 neutralisation. */
  stage: number;
  pole_column: number;
  safety_car_exists: boolean;
  safety_car_active: boolean;
  safety_car_laps: number;
  /** Distance-tour de la voiture de sécurité (m). */
  safety_car_lap_dist: number;
  /** Vitesse de la voiture de sécurité (m/s). */
  safety_car_speed: number;
  pit_lane_start_dist: number;
  yellow_flag_state: number;
  yellow_flag_laps: number;
  message: string;
  player_message: string;
  participants: LiveRulesParticipant[];
}

/** État des sources de données (`live::LiveDiag`). */
export interface LiveDiag {
  /** Mémoire native LMU : ok / absent / size (version non prise en charge) / implausible (disposition changée). */
  lmu_data: "ok" | "absent" | "size" | "implausible" | "";
  rules: boolean;
  /** Source du direct : « plugin », « native » (repli sans plugin) ou vide (inconnue). */
  source?: "plugin" | "native" | "";
  replay: boolean;
  recording: boolean;
}

export interface TrackBounds {
  min_x: number;
  max_x: number;
  min_z: number;
  max_z: number;
}

export interface LiveData {
  connected: boolean;
  /** Session en cours mais figée (jeu en pause, ou session quittée). */
  paused: boolean;
  telemetry: LiveTelemetry | null;
  player: LivePlayer | null;
  session: LiveSession | null;
  standings: LiveStanding[];
  weather: LiveWeather | null;
  flags: LiveFlags | null;
  extended: LiveExtended | null;
  track_layout: TrackBounds | null;
  track_points: [number, number][];
  /** Distance-tour (m) du centre de chaque `track_points[i]` (buckets 20 m). */
  track_dists: number[];
  /**
   * Voitures à moins de 30 m du joueur, dans SON repère (spotter de proximité).
   * Hors joueur, hors voitures aux stands/garage (sauf si le joueur y est),
   * hors voitures à plus de 3 m de dénivelé (ponts). Triées par distance.
   * Optionnel : absent des anciennes charges utiles / des objets construits à la main.
   */
  nearby?: NearbyCar[];
  /**
   * Les signes des axes avant/droite du repère local ont été auto-calibrés en
   * roulant. Tant que `false`, `nearby` utilise des signes provisoires : ne pas
   * annoncer gauche/droite.
   */
  spotter_calibrated?: boolean;
  /**
   * Voitures plus rapides qui arrivent par derrière (jusqu'à 150 m), dans le repère
   * du joueur, avec leur `mID`. Optionnel (anciennes charges utiles).
   */
  approaching?: ApproachCar[];
  /**
   * Nouvelles lignes du flux d'événements du jeu (`LMU_Data`) : chaque ligne n'arrive
   * qu'une fois. Voir `engineer/gameEvents.ts`. Optionnel.
   */
  game_events?: string[];
  /** Voie des stands (x/z) fournie par le jeu, vide sinon. */
  pit_lane_points?: [number, number][];
  /** Emplacements de la zone des stands (jeu) : type + position. */
  pit_spots?: { kind: number; x: number; z: number }[];
  /** Longueur d'un mini-secteur (m), 0 si inconnue. */
  mini_zone_len?: number;
  /** Fins de S1 et S2 (distance-tour, m) mesurées ; 0 à 2 valeurs. */
  sector_dists?: number[];
  /** Le tracé a été complété / corrigé avec celui du jeu. */
  track_from_game?: boolean;
  /** Dernier instantané du pont REST du jeu (`lmu_rest.rs`) ; absent hors flux live. */
  rest?: LmuRestLive | null;
  /** Ajouté côté front par `enrichLive` : d'où viennent les chiffres corrigés. */
  rest_used?: RestUsed;
  /** Énergie attendue par tour, posée sur une copie pour répondre à une question (`engineer/expected.ts`). */
  expected_energy_per_lap?: number;
  /** Règlement de piste (voiture de sécurité, ordre figé), si le plugin le publie. */
  rules?: LiveRules | null;
  /** État des sources de données (absent des anciennes trames). */
  diag?: LiveDiag;
  /** Voiture du joueur dans son box de garage (`mInGarageStall`). */
  player_in_garage_stall?: boolean;
  /** Un replay du jeu est à l'écran : séance rejouée (trame marquée figée). */
  game_replay?: boolean;
  /** Écran du jeu lu en mémoire : 0 interface, 1 chargement, 2 moniteur, 3 en piste. */
  game_screen?: number | null;
}

// ─── Pont REST du jeu (`lmu_rest`, lecture seule) ───────────────────────────

/** Fraîcheur d'une valeur REST : seules les valeurs `fresh` sont exploitées. */
export type RestFreshness = "absent" | "empty" | "invalid" | "stale" | "fresh";

export interface RestField<T> {
  state: RestFreshness;
  /** Âge de la dernière lecture valide (ms), null si jamais reçue. */
  age_ms: number | null;
  data: T | null;
}

/** `getVehicleCondition` (roues FL, FR, RL, RR). */
export interface RestVehicle {
  fuel: number | null;
  fuel_capacity: number | null;
  /** État des plaquettes (1 = neuves). Absent de la mémoire partagée. */
  brake_condition: number[];
  tire_condition: number[];
  suspension_damage: number[];
  vehicle_damage: number | null;
}

export interface RestForecastNode {
  rain_chance: number;
  temperature: number;
  sky: number;
  humidity: number;
}

export interface RestTableEntry {
  value: number;
  unit: "percent" | "liters" | "gallons";
  laps: number;
}

/** `UIScreen/RepairAndRefuel`. */
export interface RestPitScreen {
  energy_table: RestTableEntry[];
  fuel_table: RestTableEntry[];
  /** Conso officielle d'énergie virtuelle (fraction/tour). */
  energy_per_lap: number | null;
  /** Conso officielle de carburant (L/tour). */
  fuel_per_lap: number | null;
  /** Durée prévue de l'arrêt avec le menu actuel (s). */
  pit_stop_length_s: number | null;
  current_fuel: number | null;
  max_fuel: number | null;
  energy_fraction: number | null;
  /** Prévision de la séance en cours (START, 25 %, 50 %, 75 %, FINISH). */
  forecast: RestForecastNode[];
  place_in_class: number | null;
  place_overall: number | null;
  gap_to_class_leader_s: number | null;
  gap_to_class_leader_laps: number | null;
  aero_damage: number | null;
  brake_wear: number[];
  suspension_wear: number[];
  tire_wear: number[];
  pit_menu: { name: string; text: string }[];
  /** Règles de durée d'arrêt de la voiture (`pitStopTimes`), si le jeu les donne. */
  pit_rules: RestPitRules | null;
}

/** Règles d'arrêt de la voiture appliquées par le jeu. */
export interface RestPitRules {
  four_tyres_s: number;
  two_tyres_s: number;
  tyres_concurrent: boolean;
  /** Débit de carburant (L/s) et temps fixe dès qu'on en met. */
  fuel_rate: number;
  fuel_insert_s: number;
  fuel_concurrent: boolean;
  /** Débit d'énergie virtuelle (fraction du plein par seconde). */
  energy_rate: number | null;
  energy_insert_s: number;
  energy_concurrent: boolean;
}

/** `watch/sessionInfo`. */
export interface RestSessionInfo {
  session: string;
  game_phase: number | null;
  current_event_time: number | null;
  start_event_time: number | null;
  end_event_time: number | null;
  max_time: number | null;
  maximum_laps: number | null;
  time_remaining_in_phase: number | null;
  race_completion: number | null;
  track_name: string;
}

/** `sessions/weather`. */
export interface RestWeekendWeather {
  practice: RestForecastNode[];
  qualify: RestForecastNode[];
  race: RestForecastNode[];
}

/** `sessions` : multiplicateurs de conso et d'usure, essais / qualif privés. */
export interface RestSessionSettings {
  fuel_mult: number | null;
  tire_mult: number | null;
  /** Qualif privée : chacun roule seul, les autres voitures sont des fantômes. */
  private_qual?: boolean | null;
  /** Essais privés, même conséquence. */
  private_prac?: boolean | null;
}

export interface LmuRestLive {
  /** Le jeu a répondu à la dernière tentative. */
  reachable: boolean;
  /** Recul en cours (s) quand le jeu ne répond pas. */
  backoff_s: number;
  vehicle: RestField<RestVehicle>;
  pit: RestField<RestPitScreen>;
  session: RestField<RestSessionInfo>;
  weather: RestField<RestWeekendWeather>;
  /** Multiplicateurs de la séance (`sessions`, x1 = normal), null si inconnus. */
  settings?: RestField<RestSessionSettings>;
  /** Setup chargé dans la voiture (`garage/summary`), lu en piste. */
  setup?: RestField<RestLoadedSetup>;
  /** État et conso des voitures selon le jeu (`watch/standings`, `strategy/usage`). */
  rivals?: RestField<RestRival[]>;
  /** Derniers messages du chat du jeu (`chat/`), les plus récents à la fin. */
  chat?: RestField<RestChatLine[]>;
  /** Dernier arrêt de chaque équipe (`strategy/overall`). */
  stops?: RestField<RestTeamStop[]>;
  /** Stock de pneus neufs du joueur (écran `TireManagement`). */
  tires?: RestField<RestTireStock>;
  /** Freins (`garage/brakeinfo`) : nombres bruts, épaisseur de disque (m) supposée, à confirmer. */
  brakes?: RestField<{ values: number[] }>;
  garage_state: RestFreshness;
  /** Pénalités en attente par voiture (flux « interface » du jeu, réglage
   *  désactivé par défaut) ; absent / null si coupé ou muet. */
  ui_penalties?: RestSlotPenalties[] | null;
  /** Écran du jeu (`navigation/state`), lu aussi aux menus (une minute après le lancement). */
  nav?: RestField<RestGameNav>;
  /** Phase de la séance selon le jeu (`sessions/GetGameState`), en séance seulement. */
  game_state?: RestField<RestGameState>;
}

/** Écran du jeu déduit de `navigation/state` (`lmu_rest::GameScreen`). */
export type RestGameScreen = "loading" | "main_menu" | "event" | "realtime" | "other_menu" | "unknown";

/** `navigation/state` (`lmu_rest::GameNav`). */
export interface RestGameNav {
  /** Écran brut (`NAV_MAIN_MENU`…), vide si absent. */
  navigation_state: string;
  /** Séance brute (`PRACTICE1`, `QUALIFY1`, `RACE1`…), vide si absente ; garde la dernière au menu. */
  game_session: string;
  /** État interne brut (`GSTATE_SETUP`…). */
  game_state: string;
  /** Build du jeu (`appBuild`, 15000 pour LMU 1.5). */
  app_build: number | null;
  loading: boolean | null;
  /** Avancement du chargement, 0–1. */
  loading_pct: number | null;
  /** Scène du circuit en cours de chargement. */
  scene: string | null;
  screen: RestGameScreen;
}

/** `sessions/GetGameState` (`lmu_rest::GameState`). */
export interface RestGameState {
  /** `GPHASE_*` brut, vide si absent. */
  game_phase: string;
  in_monitor: boolean | null;
  in_control: boolean | null;
  race_finished: boolean | null;
  /** `MultiStintState` brut, null hors relais multiples. */
  multi_stint: string | null;
}

/** Dernier arrêt d'une équipe (`lmu_rest::TeamStop`). */
export interface RestTeamStop {
  team: string;
  driver: string;
  /** Tour du début du relais en cours, -1 inconnu. */
  lap: number;
  /** Compteur qui monte à chaque arrêt (nombre d'arrêts, 0 = aucun). */
  stints: number;
  /** Dernier arrêt fait pour purger une pénalité. */
  penalty: boolean;
  /** Roues changées au dernier arrêt, et parmi elles roues neuves. */
  changed: number;
  fresh: number;
  compound: string;
}

/** Stock de pneus (`lmu_rest::TireStock`). */
export interface RestTireStock {
  new_tires: number;
  /** Dotation totale, -1 inconnue. */
  max_tires: number;
}

/** Un message du chat du jeu. */
export interface RestChatLine {
  /** Heure du message (ms depuis 1970, horloge du PC) ; 0 si inconnue. */
  at_ms: number;
  /** Texte tel que le jeu le donne (« Pilote: message »). */
  text: string;
}

/** Pénalités en attente d'une voiture selon l'interface du jeu (`slot_id` = `mID`). */
export interface RestSlotPenalties {
  slot_id: number;
  drive_through: number;
  stop_go: number;
  /** Pénalité en temps (valeur brute du jeu). */
  time: number;
}

/** État d'une voiture selon le jeu. Une valeur inconnue reste `null`, jamais 0. */
export interface RestRival {
  slot_id: number | null;
  driver: string;
  /** Équipe (`teamName`), clé de `strategy/overall`. */
  team?: string;
  /** Carburant restant (% du réservoir). */
  fuel_pct: number | null;
  /** Énergie virtuelle restante (%). */
  energy_pct: number | null;
  /** Phase aux stands telle que le jeu la donne. */
  pit_state: string | null;
  pitstops: number | null;
  penalties: number | null;
  /** Conso médiane d'énergie (% par tour), mesurée par le jeu. */
  energy_per_lap_pct: number | null;
  /** Tours qui fondent cette conso. */
  energy_laps: number | null;
}

/** `garage/summary` : setup chargé dans la voiture. */
export interface RestLoadedSetup {
  /** `activeSetup` tel que le jeu le donne. */
  name: string;
  /** Dossier du circuit sous `Settings` ; `null` = setup intégré au jeu. */
  folder: string | null;
  /** Nom du fichier, sans `.svm`. */
  file: string;
  /** Réglages non enregistrés dans le fichier (`null` : inconnu). */
  unsaved: boolean | null;
  track_folder: string | null;
  veh_file: string | null;
  car: string | null;
}

/** Un setup roulé pendant une session (reconnu en piste). */
export interface SessionSetupUse {
  folder: string | null;
  file: string;
  /** Setup en base (fichier toujours présent), sinon `null`. */
  setup_id: number | null;
  car: string | null;
  circuit: string | null;
  linked_session_id: number | null;
  /** Numéros des tours de la session roulés avec ce setup. */
  laps: number[];
  best_lap: number | null;
  unsaved: boolean;
}

/** Ce qu'un setup a roulé (tours reconnus dans les sessions importées). */
export interface SetupStats {
  setup_id: number;
  laps: number;
  /** Tours complets et propres (chrono, trois secteurs, non invalidés). */
  clean_laps: number;
  dry_laps: number;
  wet_laps: number;
  race_laps: number;
  quali_laps: number;
  practice_laps: number;
  unsaved_laps: number;
  sessions: number;
  best_lap: number | null;
  best_sectors: [number, number, number] | null;
  best_session_id: number | null;
  /** Dernier tour noté avec ce setup (epoch s). */
  last_driven: number | null;
  /** Version courante (1 = contenu d'origine du fichier) : les chiffres ci-dessus sont les siens. */
  version?: number;
  /** Versions connues (contenus successifs du fichier). */
  versions?: number;
  /** Depuis quand la version courante est en place (epoch s) : date du retour si l'on est revenu à une version antérieure. */
  version_since?: number | null;
  /** Toutes versions confondues (anciens noms compris). */
  all_laps?: number;
  all_best_lap?: number | null;
  /** Détail par version, seulement quand le setup en a plusieurs. */
  versions_detail?: SetupVersionStats[];
}

/** Ce qu'une version d'un setup a roulé. */
export interface SetupVersionStats {
  /** 1 = contenu d'origine. */
  version: number;
  /** Première apparition de la version (epoch s), même si l'on y est revenu depuis. */
  since: number;
  last_driven: number | null;
  /** Tours reconnus dans les sessions importées. */
  laps: number;
  dry_laps: number;
  wet_laps: number;
  best_lap: number | null;
  /** Version en place. */
  current: boolean;
}

/** Une session roulée avec un setup (reconnue en piste). */
export interface SetupSessionUse {
  session_id: number;
  session_type: string;
  track: string;
  timestamp: number;
  laps: number;
  best_lap: number | null;
  unsaved: boolean;
}

/** Bornes d'un réglage (`getPlayerGarageData`, figé au chargement de la voiture). */
export interface RestSettingBound {
  key: string;
  value: number;
  min: number;
  max: number;
  text: string;
}

/** Sources retenues par `enrichLive` (indicateur discret de la page Live). */
export interface RestUsed {
  fuel: "measured" | "game" | null;
  sessionEnd: "live" | "game" | null;
  /** Verdict sur la prévision du jeu (`forecastGuard.ts`) ; null sans prévision. */
  forecast?: "trusted" | "confirmed" | "possible" | "rejected" | null;
}

/** Voiture proche, exprimée dans le repère du joueur (`live::NearbyCar`). */
/**
 * Bouton de volant du push-to-talk (`wheel_capture` côté Rust). Deux lectures :
 * l'API joystick Windows (`winmm`, ≤ 32 boutons) ou le HID brut appris bit à bit
 * (volants dont les boutons échappent à winmm). `label` = texte affichable.
 */
export type WheelBinding =
  | { kind: "winmm"; joy: number; button: number; label: string }
  | {
      kind: "hid";
      path: string;
      vid: number;
      pid: number;
      product: string;
      reportId: number;
      byte: number;
      mask: number;
      pressedSet: boolean;
      label: string;
    };

/** Voiture qui arrive par derrière (`live::ApproachCar`). */
export interface ApproachCar {
  id: number;
  /** Décalage latéral (m) : + = à droite du joueur. */
  lat: number;
  /** Décalage longitudinal (m) : négatif = derrière. */
  lon: number;
  /** Écart de vitesse (m/s), + = plus rapide. */
  dv: number;
}

export interface NearbyCar {
  /** Décalage latéral (m) : + = à droite du joueur. */
  lat: number;
  /** Décalage longitudinal (m) : + = devant le joueur. */
  lon: number;
  /** Écart de vitesse (m/s) : + = plus rapide que le joueur. */
  dv: number;
  /** Identifiant de la voiture (classement) ; -1 ou absent dans les captures anciennes. */
  id?: number;
}

// ─── Télémétrie post-session (.duckdb) (`telemetry`) ────────────────────────

/** Résumé d'un fichier télémétrie (`telemetry::TelemetryFileInfo`). */
export interface TelemetryFileInfo {
  path: string;
  filename: string;
  track: string;
  track_layout: string;
  /** Nom brut LMU = équipe/livrée (ex. `Team WRT 2026 #32:WEC`). */
  car_name: string;
  /** Vrai modèle (ex. `BMW M4 LMGT3`) relié aux sessions indexées ; "" si inconnu. */
  car_model: string;
  car_class: string;
  session_type: string;
  driver: string;
  weather: string;
  recording_time: string;
  size_bytes: number;
  mtime: number;
  /** Meilleur temps au tour (s) ; `null` si aucun tour complet exploitable. */
  best_lap: number | null;
  /** Durée enregistrée (s) ; `null` si illisible. */
  duration_s: number | null;
  /** Chrono officiel de chaque tour bouclé, dans l'ordre (s ; 0 = annulé par le jeu). */
  lap_times: number[];
  /** Meilleur chrono officiel valide (s). */
  best_game_lap: number | null;
}

/** Description d'un canal (`telemetry::ChannelInfo`). */
export interface TelemetryChannelInfo {
  name: string;
  frequency: number;
  unit: string;
  /** 1 = scalaire, 4 = par roue (FL/FR/RL/RR). */
  dims: number;
  is_event: boolean;
}

/** Un tour segmenté (`telemetry::LapInfo`). */
export interface TelemetryLapInfo {
  lap: number;
  start_time: number;
  end_time: number;
  duration: number;
  /** Chrono officiel du jeu (= fichier de résultats) ; null : non bouclé ou annulé. */
  game_time: number | null;
  /** false : tour annulé par le jeu ; null : inconnu (dernier tour partiel). */
  valid: boolean | null;
  /** Secteurs officiels lus dans ce tour seulement (null plutôt qu'une valeur d'un autre tour). */
  s1: number | null;
  s2: number | null;
  s3: number | null;
}

/** Correspondance d'un tour : numéro dans les résultats ↔ numéro dans la télémétrie. */
export interface TelemetryLapPair {
  xml_lap: number;
  tele_lap: number;
}

/** Session de résultats d'un enregistrement (`telemetry_link::TelemetrySessionLink`). */
export interface TelemetrySessionLink {
  session_id: number;
  matched: number;
  laps: TelemetryLapPair[];
}

/** Enregistrement rattaché à une session (`telemetry_link::SessionTelemetryLink`). */
export interface SessionTelemetryLink {
  path: string;
  filename: string;
  matched: number;
  laps: TelemetryLapPair[];
}

/** Diagnostic du dossier de télémétrie (`telemetry_link::TelemetryFolderStatus`). */
export interface TelemetryFolderStatus {
  dir: string;
  overridden: boolean;
  lmu_path_set: boolean;
  exists: boolean;
  duckdb_count: number;
  wal_count: number;
}

/** Métadonnées complètes d'un fichier (`telemetry::TelemetryMeta`). */
export interface TelemetryMeta {
  info: TelemetryFileInfo;
  metadata: Record<string, string>;
  channels: TelemetryChannelInfo[];
  laps: TelemetryLapInfo[];
  t0: number;
  duration: number;
}

/** Une série rééchantillonnée (`telemetry::ChannelSeries`). */
export interface TelemetryChannelSeries {
  name: string;
  unit: string;
  dims: number;
  /** `dims` tableaux, chacun de longueur `time.length`. */
  values: number[][];
}

/** Données prêtes pour le tracé (`telemetry::ChannelData`). */
export interface TelemetryChannelData {
  time: number[];
  dist: number[];
  channels: TelemetryChannelSeries[];
}

/** Tracé connu d'un circuit (`live::TrackOutline`) : points tous les 20 m, bornes de secteurs. */
export interface TrackOutline {
  points: [number, number][];
  dists: number[];
  /** Altitude (m, repère du jeu) de chaque point, apprise en roulant ; null où elle manque. */
  alts?: (number | null)[];
  s1: number | null;
  s2: number | null;
}

export const tracks = {
  /** Tracé livré avec l'app ou appris en roulant ; null si inconnu. `track` = nom du tracé. */
  outline: (track: string) => invoke<TrackOutline | null>("track_outline", { track }),
};

/** Setup d’un enregistrement de télémétrie (clé `CarSetup` du `.duckdb`), ramené à la forme d’un `.svm`. */
export interface TelemetrySetup {
  svm: SvmFile;
  /** Forme lue : texte `.svm` du jeu ou JSON. */
  format: "svm" | "json";
  count: number;
}

/** Setups de deux enregistrements (A = principal, B = référence) et leurs écarts. */
export interface TelemetrySetupCompare {
  a: TelemetrySetup | null;
  b: TelemetrySetup | null;
  diffs: SetupDiffSection[];
}

export const telemetry = {
  /** Liste les enregistrements `.duckdb` du dossier UserData/Telemetry. */
  listFiles: () => invoke<TelemetryFileInfo[]>("list_telemetry_files"),
  /** Métadonnées + canaux + tours segmentés d'un fichier. */
  getMeta: (path: string) => invoke<TelemetryMeta>("get_telemetry_meta", { path }),
  /** Exporte la séance (ou le tour `lap`) en MoTeC `.ld` vers `outPath`, choisi par
   *  `queries.pickSavePath`. Renvoie le nombre de canaux écrits. */
  exportLd: (path: string, lap: number | null, outPath: string) =>
    invoke<number>("export_telemetry_ld", { path, lap, outPath }),
  /** Setup avec lequel l’enregistrement a été fait ; `null` si le fichier n’en porte pas. */
  getSetup: (path: string) => invoke<TelemetrySetup | null>("get_telemetry_setup", { path }),
  /** Setups de deux enregistrements et réglages qui diffèrent. */
  compareSetups: (pathA: string, pathB: string) =>
    invoke<TelemetrySetupCompare>("compare_telemetry_setups", { pathA, pathB }),
  /** Charge et rééchantillonne des canaux (optionnellement restreints à un tour). */
  getChannels: (
    path: string,
    channels: string[],
    lap: number | null = null,
    maxPoints: number | null = null,
    /** Vue large : garde le maximum de chaque case pour les pédales (pics de frein). */
    peakPedals = false,
  ) =>
    invoke<TelemetryChannelData>("get_telemetry_channels", {
      path,
      channels,
      lap,
      maxPoints,
      peakPedals,
    }),
  /** Session de résultats de l'enregistrement (empreinte des chronos), si une seule correspond. */
  linkForFile: (path: string) => invoke<TelemetrySessionLink | null>("telemetry_link_for_file", { path }),
  /** Enregistrements rattachés à une session. */
  linksForSession: (sessionId: number) =>
    invoke<SessionTelemetryLink[]>("telemetry_links_for_session", { sessionId }),
  /** État du dossier de télémétrie (diagnostic). */
  folderStatus: () => invoke<TelemetryFolderStatus>("telemetry_folder_status"),
  /** Atelier : zones ABS/TC, effet du dernier changement d'aide, plateforme par tour. */
  analyzeLab: (path: string) => invoke<LabTelemetryReport>("analyze_telemetry_lab", { path }),
};

/** Meilleure autre session du combo (`insights::BestSession`). */
export interface BestSession {
  session_id: number;
  timestamp: number;
  session_type: string;
  best_lap: number | null;
  median_lap: number | null;
}

/** Bilan de la semaine (`insights::WeeklyProgress`). */
export interface WeeklyProgress {
  races: number;
  podiums: number;
  laps: number;
}

export const insights = {
  /** Meilleure autre session : même circuit, tracé et voiture (meilleur tour). */
  bestSession: (sessionId: number) => invoke<BestSession | null>("best_session", { sessionId }),
  /** Courses, podiums et tours depuis `since` (epoch s). */
  weeklyProgress: (since: number) => invoke<WeeklyProgress>("weekly_progress", { since }),
};

/** Un tour vu par l'Atelier (`telemetry_lab.rs`). */
export interface LabLap {
  lap: number;
  start: number;
  duration: number;
  /** Bouclé et sans passage aux stands. */
  clean: boolean;
  in_pits: boolean;
  abs_s: number | null;
  tc_s: number | null;
  front_3rd_max: number | null;
  rear_3rd_max: number | null;
  ride_min: [number | null, number | null, number | null, number | null];
  brake_front_max: number | null;
  brake_rear_max: number | null;
  lat_g_max: number | null;
}

export interface AidZone {
  aid: "abs" | "tc";
  from_m: number;
  to_m: number;
  laps: number;
  seconds: number;
}

export interface AidEffect {
  laps: number;
  avg_lap: number | null;
  avg_active_s: number | null;
}

export interface LevelChange {
  aid: "abs" | "tc";
  at: number;
  lap: number;
  from: number;
  to: number;
  before: AidEffect;
  after: AidEffect;
}

export interface LabTelemetryReport {
  laps: LabLap[];
  zones: AidZone[];
  changes: LevelChange[];
  has_abs: boolean;
  has_tc: boolean;
}

// ─── AI Coach — proxy HTTP générique (`ai`) ─────────────────────────────────

/** Objectif de coaching épinglé par le pilote (combo circuit/voiture). */
export interface CoachNote {
  id: number;
  created_at: number;
  track: string;
  track_course: string;
  car: string;
  car_class: string;
  note: string;
}

export const ai = {
  /** Appel chat (POST JSON) relayé par le backend. Réponse brute du fournisseur. */
  chat: (url: string, headers: [string, string][], body: unknown) =>
    invoke<unknown>("ai_chat", { url, headers, body }),
  /** Liste des modèles (GET) relayée par le backend. Réponse brute du fournisseur. */
  listModels: (url: string, headers: [string, string][]) =>
    invoke<unknown>("ai_list_models", { url, headers }),
  /** Stocke la clé API chiffrée localement (vide = efface). */
  setKey: (value: string) => invoke<void>("ai_set_key", { value }),
  /** Lit la clé API déchiffrée ("" si absente / machine différente). */
  getKey: () => invoke<string>("ai_get_key"),
  /** Lit la clé API vocale déchiffrée ("" si absente). */
  getVoiceKey: () => invoke<string>("ai_get_voice_key"),
  /** Clé API chiffrée d'un fournisseur custom (vide = efface). */
  setProviderKey: (providerId: string, value: string) =>
    invoke<void>("ai_set_provider_key", { providerId, value }),
  /** Lit la clé API déchiffrée d'un fournisseur custom ("" si absente). */
  getProviderKey: (providerId: string) =>
    invoke<string>("ai_get_provider_key", { providerId }),
  /** Épingle un objectif de coaching pour un combo (5 max conservés). */
  addNote: (args: {
    track: string;
    trackCourse: string;
    car: string;
    carClass: string;
    note: string;
  }) => invoke<void>("coach_note_add", args),
  /** Objectifs épinglés d'un combo, le plus récent en premier. */
  notesForCombo: (track: string, car: string) =>
    invoke<CoachNote[]>("coach_notes_for_combo", { track, car }),
  /** Supprime un objectif épinglé. */
  deleteNote: (id: number) => invoke<void>("coach_note_delete", { id }),
};

/** Utilisation du Coach IA, un cumul par jour, service, modèle et usage (`lib/ai/usage.ts`). */
export interface AiUsageRow {
  /** Jour du PC, « 2026-12-30 ». */
  day: string;
  provider: string;
  model: string;
  kind: string;
  /** Réponses reçues. */
  calls: number;
  /** Demandes refusées ou sans réponse. */
  failed: number;
  tokens_in: number;
  tokens_out: number;
  /** Réponses dont les tokens sont estimés (le service ne les donne pas). */
  estimated: number;
  usd: number;
  /** Réponses sans prix connu, donc absentes de `usd`. */
  unpriced: number;
}

export const aiUsage = {
  /** S'ajoute au cumul du jour. */
  add: (row: AiUsageRow) => invoke<void>("ai_usage_add", { row }),
  /** Du plus récent au plus ancien. */
  list: () => invoke<AiUsageRow[]>("ai_usage_list"),
  /** `day` : jour ou début de date (« 2026-12 »). Sans filtre, tout l'historique. */
  clear: (only: { day?: string; provider?: string; model?: string } = {}) => invoke<void>("ai_usage_clear", only),
};

// ─── Coach par virage : références denses v2 (COACH-LIVE-SPEC.md §3) ────────

/** Fenêtre de virage d'une référence (bornes curvilignes + métriques cibles). */
export interface CoachCornerRow {
  /** Identité stable du virage (survit aux re-détections). */
  corner_uid: string;
  /** Ordre sur le tour (affichage). */
  n: number;
  entry_dist: number;
  brake_dist: number;
  apex_dist: number;
  exit_dist: number;
  vmin: number;
  ventry: number;
  vexit: number;
  full_throttle_dist: number;
}

/**
 * Référence dense : 8 canaux × n_points à plat, pas constant `step_m` (4 m).
 * Ordre des canaux : time, speed, brake, throttle, steer, gLat, gLong, gear.
 */
export interface CoachRef {
  id: number;
  track: string;
  car_model: string;
  car_class: string;
  /** 'best' | 'ghost' | 'stale' (périmée → deltas relatifs seulement). */
  kind: string;
  created_at: number;
  game_build: string;
  lap_time: number;
  step_m: number;
  n_points: number;
  meta_json: string;
  channels: number[];
  corners: CoachCornerRow[];
}

export type CoachRefSavePayload = Omit<CoachRef, "id" | "created_at">;

/** Un canal brut extrait d'un fichier MoTeC `.ld` (ghost secondaire, §2.2, P5.5). */
export interface LdChannel {
  name: string;
  unit: string;
  freq: number;
  data: number[];
}

/**
 * Résumé d'un virage sur une session (boucle d'apprentissage §11, P4.1).
 * `session_at` est fixé côté backend au débrief (epoch s, commun aux lignes d'une
 * même session) ; envoyé à 0 à l'écriture.
 */
export interface CornerHistoryRow {
  corner_uid: string;
  n: number;
  session_at: number;
  /** Passages propres mesurés (non muets). */
  passes: number;
  /** Pace : Δt médian vs réf (s). */
  median_dt: number;
  /** Constance : IQR des Δt (s). */
  iqr_dt: number;
  /** Taux de réussite : % passages sous seuil [0,1]. */
  success_rate: number;
  /** Meilleur (min) Δt de la session (s). */
  best_dt: number;
  /** Point de freinage médian (m) et vitesse médiane à la corde (km/h) ; null avant la 1.0.11. */
  brake_m?: number | null;
  vmin?: number | null;
}

export const coachRef = {
  /** Enregistre une réf (purge au-delà de 3 par combo). Renvoie son id. */
  save: (payload: CoachRefSavePayload) =>
    invoke<number>("coach_ref_save", { payload }),
  /** Meilleure réf utilisable du combo (best/ghost la plus rapide, sinon stale). */
  load: (track: string, carModel: string) =>
    invoke<CoachRef | null>("coach_ref_load", { track, carModel }),
  /** Rétrograde en 'stale' les réfs d'un autre build. Renvoie le nombre touché. */
  markStale: (track: string, carModel: string, currentBuild: string) =>
    invoke<number>("coach_ref_mark_stale", { track, carModel, currentBuild }),
  /** Écrit le résumé d'une session (§11, P4.1) ; purge au-delà de 30 sessions/combo. */
  historyUpsert: (track: string, carModel: string, rows: CornerHistoryRow[]) =>
    invoke<void>("coach_history_upsert", { track, carModel, rows }),
  /** Historique par virage d'un combo (trié `session_at` croissant). */
  historyLoad: (track: string, carModel: string) =>
    invoke<CornerHistoryRow[]>("coach_history_load", { track, carModel }),
  /** Parse un fichier MoTeC `.ld` en canaux bruts (ghost secondaire, §2.2, P5.5). */
  parseLd: (path: string) => invoke<LdChannel[]>("coach_parse_ld", { path }),
  /**
   * Écrit un corpus de trames JSONL dans `app_data_dir/corpus/` (§14.1) et
   * renvoie le chemin du fichier. Sert à rejouer une session **réelle** dans le
   * moteur pur, seul moyen de valider les seuils du coach ailleurs que sur des
   * trames de synthèse.
   */
  saveCorpus: (name: string, content: string) =>
    invoke<string>("coach_save_corpus", { name, content }),
};

// ─── Commandes système ──────────────────────────────────────────────────────

export const system = {
  getAppVersion: () => invoke<string>("get_app_version"),
  ping: (message: string) => invoke<string>("ping", { message }),
  /** Carte graphique du PC et sa mémoire dédiée (octets), `null` si illisible. */
  gpuMemory: () => invoke<{ name: string; bytes: number } | null>("gpu_memory"),
  /** Vérifie si rFactor2SharedMemoryMapPlugin64.dll est présent dans <lmuPath>/Plugins/. */
  checkPluginInstalled: (lmuPath: string) =>
    invoke<boolean>("check_plugin_installed", { lmuPath }),
  /** Activation du plugin (CustomPluginVariables.JSON) : true / false, null si inconnue. */
  checkPluginEnabled: (lmuPath: string) =>
    invoke<boolean | null>("check_plugin_enabled", { lmuPath }),
  /** Installe le plugin shared memory (copie le DLL bundlé) — après confirmation (T13 #161). */
  installPlugin: (lmuPath: string) =>
    invoke<void>("install_plugin", { lmuPath }),
  /** Active le plugin (« Enabled »: 1) — jeu fermé, avec sauvegarde du JSON. */
  enablePlugin: () => invoke<string>("enable_plugin"),
  /** Ouvre le dossier UserData/player dans l'Explorateur (lecture seule). */
  openPluginFolder: () => invoke<void>("open_plugin_folder"),
  /** Crée ou retire l'icône du system tray à chaud. */
  setTrayEnabled: (enabled: boolean) =>
    invoke<void>("set_tray_enabled", { enabled }),
};

// ─── Configuration + détection du jeu ───────────────────────────────────────

/**
 * Écriture d'un réglage refusée (base verrouillée, disque plein…) : on le DIT. Les
 * setters du store écrivent avant de changer l'état, donc l'interrupteur revient seul
 * à sa position ; sans ce message, le clic semblait simplement ne rien faire. L'erreur
 * est relancée (les appelants gardent leur comportement). Un message par 10 s au plus :
 * une base en panne ferait sinon défiler les notifications.
 */
let lastConfigWriteToast = 0;
function configWriteFailed(key: string, e: unknown): void {
  console.error(`[config.set] ${key}`, e);
  const now = Date.now();
  if (!isTauri() || now - lastConfigWriteToast < 10_000) return;
  lastConfigWriteToast = now;
  toastError(i18n.t("errorBoundary.saveFailed"));
}

export const config = {
  get: (key: string) => invoke<string | null>("get_config", { key }),
  set: (key: string, value: string) =>
    invoke<void>("set_config", { key, value }).catch((e: unknown) => {
      configWriteFailed(key, e);
      throw e;
    }),
  getAll: () => invoke<Record<string, string>>("get_all_config"),
  detectLmu: () => invoke<DetectResult>("detect_lmu"),
  /** Fichier de base abîmée mis de côté à ce démarrage, s'il y en a un. */
  dbQuarantineNotice: () => invoke<string | null>("db_quarantine_notice"),
  dbQuarantineIdentityKept: () => invoke<boolean>("db_quarantine_identity_kept"),
  inspectLmu: (lmuPath: string) =>
    invoke<DetectResult>("inspect_lmu", { lmuPath }),
  /** Profil pilote du jeu (`Settings.JSON`, lecture seule) comparé à `playerName`. */
  gameProfileStatus: (lmuPath: string, playerName: string) =>
    invoke<GameProfileStatus>("game_profile_status", { lmuPath, playerName }),
  /** Directeur de course et spotter du jeu (`Settings.JSON`, lecture seule). */
  gameVoiceStatus: (lmuPath: string) => invoke<GameVoiceStatus>("game_voice_status", { lmuPath }),
  /** Coupe le directeur de course et le spotter du jeu (valeurs d'origine mémorisées). `true` si relu. */
  muteGameVoices: () => invoke<boolean>("mute_game_voices"),
  /** Remet les voix du jeu à leurs valeurs d'origine. `true` si rien à faire ou relu. */
  restoreGameVoices: () => invoke<boolean>("restore_game_voices"),
  /** Valeurs d'origine en attente (voix coupées par l'app, ou arrêt brutal). */
  gameVoicesPending: () => invoke<boolean>("game_voices_pending"),
};

// ─── Indexation ─────────────────────────────────────────────────────────────

export const indexer = {
  /**
   * Configure chemin du jeu + joueur puis indexe tout. `resultsDir` et
   * `telemetryDir` sont des surcharges optionnelles : si vides, le backend les
   * dérive de `lmuPath` (`UserData/Log/Results`, `UserData/Telemetry`).
   */
  runSetup: (
    lmuPath: string,
    playerName: string,
    resultsDir?: string,
    telemetryDir?: string,
  ) =>
    invoke<IndexReport>("run_setup", {
      lmuPath,
      playerName,
      resultsDir: resultsDir?.trim() ? resultsDir.trim() : null,
      telemetryDir: telemetryDir?.trim() ? telemetryDir.trim() : null,
    }),
  /** Sync delta à partir du dossier déjà configuré. */
  syncIndex: () => invoke<IndexReport>("sync_index"),
  /** Réindexation complète. */
  reindexAll: () => invoke<IndexReport>("reindex_all"),
  /** Vide le cache d'indexation. */
  clearCache: () => invoke<void>("clear_index_cache"),
  /**
   * Purge les sessions sans aucun tour ; renvoie le bilan index / disque.
   * `purgeType = "global"` (défaut) : `has_any_laps = 0` ; `"player"` : aucun
   * tour du joueur (cf. V1 `_scan_empty_sessions`).
   */
  purgeEmptySessions: (purgeType: "global" | "player" = "global") =>
    invoke<PurgeReport>("purge_empty_sessions", { purgeType }),
  /** Compte les sessions sans aucun tour (selon le mode global / joueur). */
  countEmptySessions: (purgeType: "global" | "player" = "global") =>
    invoke<number>("count_empty_sessions", { purgeType }),
};

// ─── Requêtes Dashboard / Sessions ──────────────────────────────────────────

export const queries = {
  getDashboardStats: () => invoke<DashboardStats>("get_dashboard_stats"),
  getBestLaps: () => invoke<BestLapRow[]>("get_best_laps"),
  getFilterOptions: () => invoke<FilterOptions>("get_filter_options"),
  getGameVersions: () => invoke<string[]>("get_game_versions"),
  getSessionsList: (
    filters: SessionFilters,
    sortBy: string,
    sortDir: "asc" | "desc",
    page: number,
    perPage: number
  ) =>
    invoke<SessionsPage>("get_sessions_list", {
      filters,
      sortBy,
      sortDir,
      page,
      perPage,
    }),
  getSessionsOverview: () =>
    invoke<SessionsOverview>("get_sessions_overview"),
  getRaceActivity: () => invoke<RaceActivityRow[]>("get_race_activity"),
  /** Courses du joueur pour la section Saison du Profil (plus ancienne d'abord). */
  getCareerRaces: () => invoke<CareerRace[]>("get_career_races"),
  /**
   * Ouvre la boîte « Enregistrer sous » côté Rust et renvoie le chemin choisi (`null` si
   * annulé). Les commandes d'écriture n'acceptent qu'un chemin obtenu ainsi, une seule fois.
   */
  pickSavePath: (defaultName: string, filterName: string, extensions: string[]) =>
    invoke<string | null>("pick_save_path", { defaultName, filterName, extensions }),
  /** Enregistre une image (carte récap) au chemin choisi par l'utilisateur. */
  saveImage: (path: string, bytes: number[]) => invoke<void>("save_image_file", { path, bytes }),
  /** Enregistre un texte (`.jsonl` / `.json`) au chemin choisi par l'utilisateur. */
  saveText: (path: string, content: string) => invoke<void>("save_text_file", { path, content }),
  getSessionDetail: (sessionId: number) =>
    invoke<SessionDetail>("get_session_detail", { sessionId }),
  getLapChartData: (sessionId: number) =>
    invoke<LapChartData>("get_lap_chart_data", { sessionId }),
  getChartCompareSessions: (sessionId: number) =>
    invoke<ChartCompareSession[]>("get_chart_compare_sessions", { sessionId }),
  /** Séances du joueur sur ce tracé, avec ses tours et ses lignes de contact (carte cumulée). */
  getTrackContactSessions: (track: string, trackCourse: string) =>
    invoke<TrackContactSession[]>("get_track_contact_sessions", { track, trackCourse }),
  /** Contacts passés de ces pilotes dans les séances du joueur (base locale). */
  getDriverContactHistory: (names: string[]) =>
    invoke<DriverContactHistory[]>("get_driver_contact_history", { names }),
};

/** Séance du joueur sur un tracé (`session_detail::TrackContactSession`). */
export interface TrackContactSession {
  session_id: number;
  session_type: string;
  timestamp: number;
  player: string;
  track_length: number;
  finish_time: number | null;
  best_lap_s1: number | null;
  best_lap_s2: number | null;
  best_lap_s3: number | null;
  laps: { lap_num: number; et: number | null; lap_time: number | null; s1: number | null; s2: number | null }[];
  incidents: StreamEventRow[];
}

/** Passé d'un pilote dans les séances du joueur (`session_detail::DriverContactHistory`). */
export interface DriverContactHistory {
  name: string;
  sessions: number;
  hours: number;
  car_contacts: number;
  hard_contacts: number;
}

// ─── Records personnels ─────────────────────────────────────────────────────

export const records = {
  /** Vue d'ensemble : 1 ligne par combo circuit/voiture.
   *  `minVersion` : si fourni, seules les sessions avec `game_version >= minVersion` entrent dans le calcul.
   *  `versionExact` : filtre `=` au lieu de `>=` (case « cette version uniquement »).
   */
  getOverview: (minVersion?: string | null, versionExact?: boolean) =>
    invoke<RecordOverviewRow[]>("get_records_overview", {
      minVersion: minVersion ?? null,
      versionExact: versionExact ?? false,
    }),
  /** Progression détaillée d'un combo (historique des sessions). */
  getProgression: (filters: ProgressionFilters) =>
    invoke<RecordProgression>("get_record_progression", { filters }),
  /** Toutes les séances du joueur sur un circuit, résumées par voiture (SQL, sans limite). */
  getTrackCarSummary: (track: string, excludeSessionId?: number) =>
    invoke<TrackCarSummaryRow[]>("get_track_car_summary", { track, excludeSessionId: excludeSessionId ?? null }),
};

// ─── Garage — configurations de voiture (.svm) ──────────────────────────────

/** Base neutre gardée par l'app : setup « Balanced » du jeu capté au chargement (`setup_bases.rs`). */
export interface NeutralBase {
  /** Nom du setup du jeu (`GT3_M4_Balanced_Spa`). */
  name: string;
  /** Dossier du circuit (`Settings/<circuit>`). */
  circuit: string;
  car: string;
  car_class: string;
  captured_at: string;
  svm: SvmFile;
}

/** Bases neutres (setups « Balanced » du jeu) : base du setup complet du Coach IA. */
export const neutralSetups = {
  /** Le jeu dit qu'un setup intégré est chargé : copie `TempModFile.svm` si c'est un « Balanced ». */
  capture: (name: string, trackFolder: string, car: string | null) =>
    invoke<boolean>("capture_neutral_setup", { name, trackFolder, car }),
  list: () => invoke<NeutralBase[]>("list_neutral_setups"),
  /** Nouveau fichier du jeu depuis une base (jamais d'écrasement), source « app ». */
  createFrom: (lmuPath: string, baseCircuit: string, baseName: string, circuit: string, name: string, setupType?: string | null) =>
    invoke<SetupEntry>("create_setup_from_neutral", { lmuPath, baseCircuit, baseName, circuit, name, setupType: setupType ?? null }),
};

export const setups = {
  /** Scanne le dossier `Settings` du jeu et reconstruit la base des setups. */
  scan: (lmuPath: string) =>
    invoke<SetupGroup[]>("scan_setups", { lmuPath }),
  /** Dossiers de circuits du jeu (`Settings/<circuit>`), même vides ; « Showroom » exclu. */
  trackFolders: (lmuPath: string) =>
    invoke<string[]>("list_track_folders", { lmuPath }),
  /** Liste les setups déjà en base (groupés voiture → circuit). */
  list: () => invoke<SetupGroup[]>("list_setups"),
  get: (id: number) => invoke<SetupEntry>("get_setup", { id }),
  getContent: (id: number) =>
    invoke<SvmFile>("get_setup_content", { id }),
  update: (payload: UpdateSetupPayload) =>
    invoke<void>("update_setup", { payload }),
  /** Copie du setup ; `circuit` = autre dossier circuit du jeu (absent = le même). */
  duplicate: (id: number, newName: string, circuit?: string | null) =>
    invoke<SetupEntry>("duplicate_setup", { id, newName, circuit: circuit ?? null }),
  setType: (id: number, setupType: string) =>
    invoke<void>("set_setup_type", { id, setupType }),
  /** Met à jour les notes pilote (annotation utilisateur, tous setups). */
  setNotes: (id: number, notes: string) =>
    invoke<void>("set_setup_notes", { id, notes }),
  create: (
    lmuPath: string,
    circuit: string,
    name: string,
    vehicleClass: string,
    setupType?: string,
    notes?: string,
    linkedSessionId?: number | null
  ) =>
    invoke<SetupEntry>("create_setup", {
      lmuPath,
      circuit,
      name,
      vehicleClass,
      setupType: setupType ?? null,
      notes: notes ?? null,
      linkedSessionId: linkedSessionId ?? null,
    }),
  /** Cherche des sessions du joueur pour servir de meilleur tour lié au setup.
   *  `bestOnly` (défaut: true) : 1 seul meilleur tour par circuit unique.
   *  `bestOnly = false` : toutes les sessions (comparer tous les setups). */
  searchSessionsForSetup: (
    car: string,
    circuit?: string | null,
    bestOnly: boolean = true,
  ) =>
    invoke<SetupSessionMatch[]>("search_sessions_for_setup", {
      car,
      circuit: circuit ?? null,
      bestOnly,
    }),
  /** Lie/délie une session de référence à un setup (`null` = délier). */
  setLinkedSession: (setupId: number, sessionId: number | null) =>
    invoke<void>("set_setup_linked_session", { setupId, sessionId }),
  /** Retourne les setups liés à une session (vue inverse — page Race Details). */
  getForSession: (sessionId: number) =>
    invoke<SetupForSession[]>("get_setups_for_session", { sessionId }),
  /**
   * Setup téléchargé de la communauté enregistré comme NOUVEAU fichier du jeu
   * (`Settings/<circuit>/<nom>.svm`, jamais d'écrasement ; texte relu puis réécrit).
   */
  importContent: (
    lmuPath: string,
    circuit: string,
    name: string,
    content: string,
    setupType?: string | null,
    notes?: string | null,
    /** « file » : déposé depuis le disque ; sinon la communauté. */
    source?: "file" | null,
  ) =>
    invoke<SetupEntry>("import_setup_content", {
      lmuPath,
      circuit,
      name,
      content,
      setupType: setupType ?? null,
      notes: notes ?? null,
      source: source ?? null,
    }),
  /** « Importer un fichier… » : boîte ouverte par Rust (.svm / .zip), setups trouvés dedans. */
  pickFiles: () => invoke<SetupFileCandidate[]>("pick_setup_files"),
  /** Setups en base avec leur instantané, filtrés par voiture / circuit, les plus récents d'abord. */
  entries: (car?: string | null, circuit?: string | null) =>
    invoke<SetupEntry[]>("list_setup_entries", { car: car ?? null, circuit: circuit ?? null }),
  /** Résumé d'une session par ID (lookup direct, sans matching). Utilisé pour
   *  afficher les infos de la session liée dans la modale d'édition setup. */
  getSessionSummary: (sessionId: number) =>
    invoke<SetupSessionMatch | null>("get_session_summary", { sessionId }),
  remove: (id: number, deleteFile: boolean) =>
    invoke<void>("delete_setup", { id, deleteFile }),
  export: (id: number, destPath: string) =>
    invoke<void>("export_setup", { id, destPath }),
  compare: (idA: number, idB: number) =>
    invoke<SetupDiffSection[]>("compare_setups", { idA, idB }),
  /** Compare un setup local (A) à un contenu `.svm` (B, setup partagé en ligne), sans rien écrire. */
  compareWithContent: (idA: number, contentB: string) =>
    invoke<SetupDiffSection[]>("compare_setup_with_content", { idA, contentB }),
  /** Setups roulés pendant une session (setup chargé reconnu en piste). */
  usageForSession: (sessionId: number) =>
    invoke<SessionSetupUse[]>("get_session_setup_usage", { sessionId }),
  /** Sessions roulées avec un setup (setup chargé reconnu en piste). */
  sessionsUsage: (setupId: number) =>
    invoke<SetupSessionUse[]>("get_setup_session_usage", { setupId }),
  /** Ce que chaque setup a roulé (setup chargé reconnu en piste). */
  stats: () => invoke<SetupStats[]>("get_setups_stats"),
  /** Réglage « Reconnaître le setup chargé », appliqué à chaud côté Rust. */
  setTracking: (enabled: boolean) =>
    invoke<void>("set_loaded_setup_tracking", { enabled }),
};

// ─── Live timing ────────────────────────────────────────────────────────────

export const live = {
  /** Lit une fois les données de télémétrie/scoring. */
  getData: () => invoke<LiveData>("get_live_data").then(enrichLive),
  /** Vérifie si la mémoire partagée du simulateur est disponible. */
  isSimRunning: () => invoke<boolean>("is_sim_running"),
  /** Démarre le polling backend ; les données arrivent via l'événement `live-data`. */
  startPolling: () => invoke<void>("start_live_polling"),
  /** Arrête le polling backend. */
  stopPolling: () => invoke<void>("stop_live_polling"),
  /** S'abonne aux mises à jour `live-data` poussées par le backend. */
  onData: (cb: (data: LiveData) => void): Promise<UnlistenFn> =>
    listen<LiveData>("live-data", (e) => cb(enrichLive(e.payload))),
  /**
   * Bornes des réglages du setup lues dans le jeu (pont REST). `question` : le pilote
   * pose une question de réglage, seul cas qui autorise une lecture ponctuelle au
   * garage ; sinon, dernière valeur connue et aucune requête au jeu.
   */
  garageBounds: (question = false) => invoke<RestField<RestSettingBound[]>>("get_lmu_garage_bounds", { question }),
  /** Menu des stands du jeu (lecture directe, API locale). */
  pitMenu: () => invoke<PitMenuItem[]>("get_pit_menu"),
  /**
   * Règle un élément du menu des stands puis relit le menu (`true` = confirmé). `label` :
   * texte de l'option voulue, qui fait foi si le jeu a refait sa liste entre-temps.
   * Écriture dans le jeu : seulement si l'utilisateur l'a autorisée (Config).
   */
  setPitMenuItem: (name: string, index: number, label: string) => invoke<boolean>("set_pit_menu_item", { name, index, label }),
  /** Fait charger un setup par le jeu (« Dossier\Nom ») puis relit le setup actif. */
  loadSetupInGame: (name: string) => invoke<boolean>("load_setup_in_game", { name }),
  /** État de la voiture lu dans le jeu (pont REST) ; au garage, lecture ponctuelle. */
  vehicleCondition: () => invoke<RestField<RestVehicle>>("get_lmu_vehicle_condition"),
  /** Image d'une voiture servie par le jeu (data URL), en cache local ; `null` si introuvable. */
  gameCarImage: (carName: string) => invoke<string | null>("get_game_car_image", { carName }),
  /** Fichiers météo scénarisés `.wet` du dossier Settings (prévision). */
  weatherFiles: (lmuPath: string) =>
    invoke<WetFile[]>("list_weather_files", { lmuPath }),
  /** Sauvegarde de course LMU récente pour cette voiture (`UserData/Saves`), ou null :
   *  distingue une course sauvegardée (le jeu dit « abandon ») d'un vrai abandon. */
  recentRaceSave: (lmuPath: string, vehicle: string, maxAgeS?: number) =>
    invoke<RaceSave | null>("recent_race_save", { lmuPath, vehicle, maxAgeS: maxAgeS ?? null }),
  /** Capture brute de la mémoire partagée (10 min max) ; renvoie le chemin du fichier. */
  recordStart: () => invoke<string>("shm_record_start"),
  recordStop: () => invoke<void>("shm_record_stop"),
  /** Rejoue une capture à la place du jeu (page Live, overlays, ingénieur). */
  replayStart: (path: string) => invoke<void>("shm_replay_start", { path }),
  replayStop: () => invoke<void>("shm_replay_stop"),
  captureStatus: () => invoke<ShmStatus>("shm_status"),
};

/** État des captures brutes (`live::ShmStatus`). */
export interface ShmStatus {
  recording: string | null;
  recording_s: number;
  replaying: string | null;
  last_capture: string | null;
  error: string | null;
}

/** Son du jeu baissé pendant que l'ingénieur parle (`audio_duck.rs`). */
export interface DuckStatus {
  available: boolean;
  game_sessions: number;
  ducked: boolean;
}

export const gameAudio = {
  /** Baisse le son du jeu de `level` (0-0,95) ; idempotent. */
  duck: (level: number) => invoke<void>("duck_game_audio", { level }),
  /** Rend au jeu son volume d'origine. */
  unduck: () => invoke<void>("unduck_game_audio"),
  status: () => invoke<DuckStatus>("duck_status"),
  /** Crête de sortie des messageries vocales (Discord, TeamSpeak, Mumble), lecture seule. */
  voiceChatLevel: () => invoke<VoiceChatLevel>("voice_chat_level"),
};

/** Niveau de sortie des messageries vocales (`audio_duck.rs`). */
export interface VoiceChatLevel {
  available: boolean;
  /** Sessions audio de messagerie vocale trouvées. */
  sessions: number;
  /** Crête la plus forte (0-1). */
  peak: number;
}

/** Journal de l'application (`applog.rs`) et rapport de bug local. */
export const appLog = {
  write: (level: "info" | "warn" | "error", source: string, message: string) =>
    invoke<void>("log_write", { level, source, message }),
  /** Crée un zip (journaux, réglages sans clés, dernière capture si demandé) ; renvoie son chemin. */
  /** Garde l'extrait d'une annonce jugée fausse (dossier de l'app, les 20 derniers) ; renvoie son chemin. */
  saveExcerpt: (content: string) => invoke<string>("save_radio_excerpt", { content }),
  exportReport: (includeReplay: boolean) => invoke<string>("export_report", { includeReplay }),
};

/** Note vocale du pilote attachée à un virage (`voice_notes.rs`). */
export interface VoiceNoteInfo {
  corner: number;
  duration_s: number;
  modified: number;
}

export const voiceNotes = {
  /** Capture à l'appui (moteur arrêté) : devient la dernière prise de parole. */
  keepCapture: (pcmBase64: string) => invoke<void>("voice_note_keep_capture", { pcmBase64 }),
  /** Enregistre la dernière prise de parole (push-to-talk) comme note du virage. */
  saveLast: (track: string, car: string, corner: number) =>
    invoke<number>("voice_note_save_last", { track, car, corner }),
  list: (track: string, car: string) => invoke<VoiceNoteInfo[]>("voice_note_list", { track, car }),
  /** Fichier WAV de la note (pour `decodeAudioData`). */
  read: (track: string, car: string, corner: number) =>
    invoke<number[]>("voice_note_read", { track, car, corner }),
  remove: (track: string, car: string, corner: number) =>
    invoke<boolean>("voice_note_delete", { track, car, corner }),
  clear: (track: string, car: string) => invoke<number>("voice_note_clear", { track, car }),
};

/** Un fichier `.wet` lu sur le disque (`live::WetFile`). */
export interface WetFile {
  folder: string;
  file_name: string;
  /** Date de modification (secondes epoch). */
  mtime: number;
  /** JSON brut (vide si illisible). */
  content: string;
}

// ─── Overlays in-game (`overlay`) ───────────────────────────────────────────

/** Un écran actif (`overlay::OverlayScreen`). `number` = numéro Windows. */
export interface OverlayScreen {
  x: number;
  y: number;
  w: number;
  h: number;
  number: number | null;
}

export const overlay = {
  /** Ouvre (ou ré-affiche) la fenêtre overlay transparente always-on-top. */
  open: () => invoke<void>("open_overlay_window"),
  /** Ferme la fenêtre overlay. */
  close: () => invoke<void>("close_overlay_window"),
  /** Bascule le mode Édition (réactive la souris / click-through). */
  setEditMode: (editing: boolean) =>
    invoke<void>("set_overlay_edit_mode", { editing }),
  /** Force l'état click-through (rappelé au montage du webview overlay). */
  setClickThrough: (enable: boolean) =>
    invoke<void>("set_overlay_clickthrough", { enable }),
  /** Indique si la fenêtre overlay est ouverte. */
  isOpen: () => invoke<boolean>("is_overlay_open"),
  /** État courant du mode Édition (rattrapage au montage du webview overlay). */
  getEditMode: () => invoke<boolean>("get_overlay_edit_mode"),
  /**
   * Rectangle de l'écran principal dans la fenêtre overlay (px CSS). La fenêtre
   * couvre tous les écrans ; les positions des widgets restant relatives à
   * l'écran principal, le calque de widgets est décalé de `x`/`y`. `w`/`h`
   * servent à centrer sur cet écran (et non sur le bureau virtuel).
   */
  getOrigin: () =>
    invoke<{
      x: number;
      y: number;
      w: number;
      h: number;
      screens: OverlayScreen[];
    }>("get_overlay_origin"),
  /**
   * Écrans actifs, en px CSS **relatifs à l'écran principal** — même repère que
   * les positions enregistrées des widgets. Disponible même overlay fermé.
   */
  getScreens: () => invoke<OverlayScreen[]>("get_overlay_screens"),
  /** Recale la fenêtre overlay sur le bureau virtuel courant (écrans déplacés). */
  refreshBounds: () => invoke<void>("refresh_overlay_bounds"),
  /**
   * Emplacements des widgets activés (px CSS, relatifs à l'écran principal) : hors du mode
   * Édition, la fenêtre se limite à leurs écrans (D-134). `true` : elle a bougé, relire `getOrigin`.
   */
  setCover: (widgets: { x: number; y: number; w: number; h: number }[]) =>
    invoke<boolean>("set_overlay_cover", { widgets }),
};

// ─── Modèles vocaux téléchargeables (`assets`) ──────────────────────────────

/** Voix Piper / modèle Vosk téléchargeable (`assets::AssetInfo`). */
/** `tts` voix Piper, `stt` modèle Vosk d'une langue, `asr` dictée Parakeet (toutes langues). */
/** `voicepack` : paquet de voix préparée d'une langue (PLAN-VOIX-PREPAREE.md). */
/** `piperpack` : phrases Piper pré-générées d'une voix par défaut (id = id de la voix, D-50). */
export type AssetKind = "tts" | "stt" | "asr" | "piperpack";

export interface AssetInfo {
  kind: AssetKind;
  /** Voix : id de fichier (« fr », « fr_FR-siwis-medium ») ; STT : code langue. */
  id: string;
  lang: string;
  label: string;
  size_mb: number;
  installed: boolean;
  /** Vrai pour la voix par défaut de la langue. */
  is_default: boolean;
  /** Téléchargé dans le dossier de l'app : supprimable (faux pour une voix fournie avec l'app). */
  deletable: boolean;
  /** Paquet de voix installé en retard : version à télécharger (0 = à jour). */
  update_to?: number;
}

/** Progression d'un téléchargement (`assets::AssetProgress`). */
export interface AssetProgress {
  kind: string;
  id: string;
  downloaded: number;
  total: number;
}

export const assets = {
  /** Catalogue des modèles téléchargeables + état d'installation. */
  catalog: () => invoke<AssetInfo[]>("assets_catalog"),
  /** Télécharge un modèle ; résout à la fin (progression via `onProgress`). */
  download: (kind: AssetKind, id: string) =>
    invoke<void>("asset_download", { kind, id }),
  /** Supprime un modèle téléchargé (erreurs : `not_downloaded`, `in_use`, `unknown`). */
  remove: (kind: AssetKind, id: string) =>
    invoke<void>("asset_delete", { kind, id }),
  /** S'abonne à la progression des téléchargements (`asset-progress`). */
  onProgress: (cb: (p: AssetProgress) => void): Promise<UnlistenFn> =>
    listen<AssetProgress>("asset-progress", (e) => cb(e.payload)),
};

/** Dictée libre des questions à l'ingénieur : moteur choisi (Parakeet ou Vosk). */
export const dictation = {
  /** `parakeet` (s'il est installé, sinon Vosk) ou `vosk`. Précharge Parakeet. */
  setEngine: (engine: "parakeet" | "vosk") => invoke<void>("stt_set_free_engine", { engine }),
  status: () => invoke<{ installed: boolean; loaded: boolean; selected: boolean }>("stt_parakeet_status"),
};
// ── Partage communautaire (COMMUNITY-SPEC.md, lot 2) ────────────────────────
// Tous les échanges passent par le Rust (jeton chiffré, HTTPS, empreinte) : la
// WebView ne voit jamais le jeton.

export interface CommunityStatus {
  enabled: boolean;
  registered: boolean;
  tag: string | null;
  anonymous: boolean;
  history: boolean;
  /** Sessions confirmées par l'accusé du serveur. */
  sent: number;
  /** Sessions refusées définitivement par le serveur (jamais renvoyées). */
  rejected: number;
  /** Sessions en attente d'envoi ou de nouvelle tentative. */
  pending: number;
  /** Sessions déjà jouées envoyables (case « sessions passées »). */
  history_available: number;
  last_sent_at: number | null;
  last_error: string | null;
  server: string;
  /** Installation liée à un compte Steam (retrouvable sur un autre PC). */
  steam_linked: boolean;
  /** Avatar Steam voulu à côté du nom sur les classements (défaut : oui). */
  avatar: boolean;
  /** Avatar disponible côté serveur ; sinon une connexion Steam (un clic) le récupère. */
  avatar_ready: boolean;
  /** Pays du profil du jeu (« FR »), affiché avec le nom ; null si non renseigné. */
  nationality: string | null;
  /** Non inscrit ici, mais installation de ce PC gardée dans le coffre Windows (repère). */
  vault_tag: string | null;
}

export interface CommunitySyncReport {
  sent: number;
  duplicates: number;
  rejected: number;
  pending: number;
  error: string | null;
}

/**
 * Le partage de setups suit `community_enabled` (`FLAG_SETUP_SHARING`) : prévient les pages
 * déjà ouvertes (évènement `lmusv:config-flag` de `configFlag.ts`, non importé ici pour
 * éviter une dépendance circulaire).
 */
function notifyCommunityFlag(s: CommunityStatus): CommunityStatus {
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("lmusv:config-flag", { detail: { key: "community_enabled", on: !!s.enabled } }));
  return s;
}

export const community = {
  /** Questions non comprises, sans compte ni identifiant (D-132). Sur demande du pilote seulement. */
  sendPhrases: (phrases: { text: string; lang: string; why: string; n: number; topic?: string }[]) =>
    invoke<void>("community_send_phrases", { phrases }),
  status: () => invoke<CommunityStatus>("community_status"),
  /** JSON lisible de ce qui partirait pour la session la plus récente ("" si aucune). */
  preview: () => invoke<string>("community_preview"),
  enable: (history: boolean, anonymous: boolean) =>
    invoke<CommunityStatus>("community_enable", { history, anonymous }).then(notifyCommunityFlag),
  disable: () => invoke<CommunityStatus>("community_disable").then(notifyCommunityFlag),
  setAnonymous: (anonymous: boolean) =>
    invoke<CommunityStatus>("community_set_anonymous", { anonymous }),
  /** Efface toutes les données du joueur sur le serveur puis l'état local. */
  deleteData: () => invoke<CommunityStatus>("community_delete").then(notifyCommunityFlag),
  /** Envoie les sessions en attente (sans effet si le partage est désactivé). */
  sync: () => invoke<CommunitySyncReport>("community_sync"),
  /**
   * Connexion Steam (obligatoire pour partager) : `register` (activer : reprend l'installation
   * du compte Steam ou la crée), `link` (lier l'installation de ce PC), `recover` (retrouver
   * sans rien créer, pour effacer ses données depuis un autre PC), `avatar` (afficher son
   * avatar Steam : même compte que celui des tours).
   */
  steamStart: (mode: "register" | "link" | "recover" | "avatar") =>
    invoke<{ url: string; poll_id: string }>("community_steam_start", { mode }),
  steamPoll: (pollId: string) =>
    invoke<{ status: string; tag: string | null; anonymous: boolean | null; existing: boolean | null }>(
      "community_steam_poll",
      { pollId },
    ),
  /** Affiche (défaut) ou retire l'avatar Steam ; le retirer fait oublier le SteamID au serveur. */
  setAvatar: (on: boolean) => invoke<CommunityStatus>("community_set_avatar", { on }),
  /** Mes combos locaux (meilleur tour sur le sec par circuit × tracé × classe). */
  myCombos: (filters?: MyCombosFilter) => invoke<MyCombo[]>("community_my_combos", { filters: filters ?? null }),
  /** Lecture publique du service (agrégats). `null` si inconnu (404). */
  get: <T>(route: CommunityRoute, query: Record<string, string | number> = {}) =>
    invoke<T | null>("community_public", {
      route,
      query: Object.entries(query).map(([k, v]) => [k, String(v)]),
    }),
  /** Briefing : pilotes d'une séance partagés sous leur nom (jamais les anonymes). */
  briefing: (track: string, course: string, carClass: string | null, names: string[]) =>
    invoke<CommunityBriefing>("community_briefing", { track, course, carClass, names }),
  /** Rival de la semaine (`null` sans partage). */
  rival: () => invoke<CommunityRival | null>("community_rival"),
  /** Inscription au rival de la semaine (désactivée par défaut). */
  setRival: (on: boolean) => invoke<boolean>("community_set_rival", { on }),
  /**
   * Partage des setups (actif avec le partage de classement, D-91). Table de crans d'une voiture : `false` = rien envoyé.
   */
  notchesPush: (carKey: string, table: unknown) => invoke<boolean>("community_notches_push", { carKey, table }),
  /** Publie un setup (action du pilote) ; le contenu est relu en base côté Rust. */
  setupPublish: (setupId: number, meta: SharedSetupMeta) =>
    invoke<{ id: number; version: number }>("community_setup_publish", { setupId, meta }),
  setupsMine: () => invoke<{ setups: MySharedSetup[] }>("community_setups_mine"),
  /**
   * Un setup publié avec son contenu `.svm` (réservé à l'app : jeton communautaire ou de
   * lecture, D-70). `download` compte un téléchargement ; `null` si le setup n'existe plus.
   */
  setupItem: (id: number, download = false) =>
    invoke<CommunitySharedSetupItem | null>("community_setup_item", { id, download }),
  /** Retire une version publiée (`all` : toutes les versions de ce setup). */
  setupDelete: (id: number, all: boolean) => invoke<number>("community_setup_delete", { id, all }),
};

/** Ce que le pilote choisit en publiant un setup. */
export interface SharedSetupMeta {
  car_key: string;
  car_class: string;
  car_model: string;
  /** Dossier circuit du jeu (`Settings/<track>`). */
  track: string;
  name: string;
  setup_type: string;
  notes: string;
  best_lap: number | null;
  game_version: string | null;
  /** Ce que le setup a roulé chez l'auteur (setup chargé reconnu en piste), si connu. */
  laps?: number | null;
  clean_laps?: number | null;
  wet_laps?: number | null;
}

export interface MySharedSetup {
  id: number;
  car_key: string;
  track: string;
  name: string;
  version: number;
  setup_type: string;
  best_lap: number | null;
  downloads: number;
  /** Publiée par une app de développement ou une bêta : invisible du public. */
  test: boolean;
  created_at: string;
}

/** Setup publié tel que listé (dernière version de chaque setup). */
export interface CommunitySharedSetup {
  id: number;
  car_key: string;
  car_class: string;
  car_model: string;
  track: string;
  name: string;
  version: number;
  versions: number;
  setup_type: string;
  notes: string;
  best_lap: number | null;
  game_version: string | null;
  /** Tours roulés avec ce setup chez l'auteur (absents : publié par une app plus ancienne). */
  laps?: number | null;
  clean_laps?: number | null;
  wet_laps?: number | null;
  downloads: number;
  created_at: string;
  author: CommunityPublicDriver;
}

export interface CommunitySharedSetupItem extends Omit<CommunitySharedSetup, "versions"> {
  svm: string;
  versions: { id: number; version: number; best_lap: number | null; created_at: string }[];
}

/** Table de crans de consensus d'une voiture (`notches`). */
export interface CommunityNotchTable {
  car_key: string;
  reporters: number;
  table: Record<string, { displays: Record<string, string>; count?: number }>;
}

export type CommunityRoute =
  | "stats"
  | "combos"
  | "combos/detail"
  | "combos/leaderboard"
  | "combos/position"
  | "combos/compare"
  | "combos/race"
  | "tiers"
  | "cars"
  | "patch"
  | "drivers/profile"
  | "notches"
  | "setups"
  | "setups/facets";

/** Pilote tel qu'affiché publiquement (anonyme : repère seul). */
export interface CommunityPublicDriver {
  name: string | null;
  tag: string;
  homonym: boolean;
  country: string | null;
  avatar: string | null;
}

/** Référence de rythme d'un combo (moyenne des 5 meilleurs pilotes, version récente). */
export interface CommunityTierReference {
  track: string;
  track_course: string;
  car_class: string;
  version: string;
  reference: number;
  drivers: number;
  provisional: boolean;
}

export interface CommunityTiers {
  top_n: number;
  references: CommunityTierReference[];
}

/** Index des voitures d'une classe (100 % = la plus rapide du tracé). */
export interface CommunityCarIndex {
  car_class: string;
  /** Temps d'une voiture sur un tracé : médiane de tous ses pilotes (« median_all »). */
  method?: "median_all";
  layouts: { track: string; track_course: string }[];
  cars: {
    car_model: string;
    avg_pct: number;
    worst_pct: number;
    tracks: number;
    /** `best` : meilleur tour de la voiture sur le tracé (absent avant l'API du 2026-12-12). */
    cells: ({ time: number; pct: number; drivers: number; best?: number } | null)[];
  }[];
}

/** Effet d'un patch : écart médian par pilote entre deux versions. */
export interface CommunityPatchEffect {
  from: string | null;
  to: string | null;
  versions: string[];
  pairs: number;
  drivers: number;
  median_delta: number | null;
  median_pct: number | null;
  combos: { track: string; track_course: string; car_class: string; drivers: number; median_delta: number; median_pct: number }[];
}

export interface CommunityBriefing {
  reference: number | null;
  provisional?: boolean;
  drivers: number;
  found: {
    query: string;
    driver: CommunityPublicDriver;
    best: number | null;
    car_model: string | null;
    rank: number | null;
    top_pct: number | null;
    pct: number | null;
  }[];
}

export interface CommunityRivalDuel {
  combos: { track: string; track_course: string; car_class: string; mine: number; theirs: number }[];
  wins: number;
  losses: number;
  ties: number;
  points: number | null;
}

export interface CommunityRival {
  opted_in: boolean;
  week: string;
  week_end: string;
  rival: CommunityPublicDriver | null;
  current: (CommunityRivalDuel & { rival: CommunityPublicDriver | null }) | null;
  history: { week: string; rival: CommunityPublicDriver | null; wins: number; losses: number; ties: number; points: number | null }[];
  points: number;
}

/** Filtres de la page Classements (session/mode : mêmes règles que le serveur). */
export interface MyCombosFilter {
  session?: "race" | "qualify" | "practice";
  mode?: "online" | "offline";
  version?: string | null;
  version_exact?: boolean;
}

export interface MyCombo {
  track: string;
  track_course: string;
  car_class: string;
  car_model: string;
  best: number;
  last_played: number;
  /** Secteurs de ce meilleur tour (null s'ils manquent). */
  best_s1?: number | null;
  best_s2?: number | null;
  best_s3?: number | null;
  /** Session de ce meilleur tour. */
  best_session_id?: number | null;
}

export interface CommunityPosition {
  version: string;
  drivers: number;
  rank: number;
  top_pct: number;
  gap_best: number;
  gap_median: number;
}

export interface CommunityDetail {
  version: string;
  drivers: number;
  ranked: boolean;
  best: { time: number; car_model: string };
  percentiles: Record<string, number>;
  histogram: { start: number; width: number; counts: number[]; overflow: number };
  by_car: { car_model: string; drivers: number; best: number; median: number }[];
}

export interface CommunityLeaderboard {
  version: string;
  drivers: number;
  rows: {
    rank: number;
    /** `country` (profil du jeu) et `avatar` (Steam, sur demande) : absents si anonyme. */
    driver: { name: string | null; tag: string; homonym: boolean; country?: string | null; avatar?: string | null };
    car_model: string;
    time: number;
    car_class?: string;
    /** Secteurs du meilleur tour (null si le jeu ne les a pas écrits). */
    s1?: number | null;
    s2?: number | null;
    s3?: number | null;
    /** Version du jeu (« 1.4200 ») et jour de la session (AAAA-MM-JJ). */
    game_version?: string;
    played_on?: string;
  }[];
  /**
   * Meilleur de chaque secteur sur TOUS les pilotes classés (le demandeur compris), pas
   * seulement sur la page (audit X-8). Absent des serveurs antérieurs.
   */
  best_sectors?: { s1: number | null; s2: number | null; s3: number | null };
}

/**
 * Comparaison de pilotes sur un combo (`combos/compare`) : ligne du classement + détail
 * du meilleur tour et expérience du combo. Absent des serveurs antérieurs (→ `null`).
 */
export interface CommunityCompare {
  version: string;
  drivers: number;
  rows: (CommunityLeaderboard["rows"][number] & {
    /** Meilleurs secteurs de la session du meilleur tour (somme = tour idéal). */
    best_s1: number | null;
    best_s2: number | null;
    best_s3: number | null;
    top_speed: number | null;
    median_lap: number | null;
    /** Tours valides de la session du meilleur tour. */
    valid_laps: number;
    compound_f: string | null;
    compound_r: string | null;
    session_type: string;
    setting: string;
    /** Sessions et tours valides partagés sur ce combo (mêmes filtres). */
    combo_sessions: number;
    combo_laps: number;
  })[];
}

export interface CommunityStats {
  drivers: number;
  drivers_7d: number;
  sessions: number;
  sessions_7d: number;
  layouts: number;
}

//! Pont REST LMU — **lecture seule**.
//!
//! Le jeu sert une API HTTP locale (`127.0.0.1:6397`, celle de son interface
//! web) qui expose des données absentes de la mémoire partagée : prévision
//! météo de la séance, table « N % → M tours » du menu des stands, durée
//! prévue de l'arrêt, usure des plaquettes, durée de séance dès la formation,
//! bornes des réglages du setup.
//!
//! Règles :
//! - **GET uniquement**, boucle locale uniquement (`127.0.0.1`), redirections
//!   refusées, délai 1,2 s, corps ≤ 512 Ko, recul exponentiel jusqu'à 60 s
//!   quand le jeu ne répond pas.
//! - Un thread dédié interroge l'API ; la boucle live (`live.rs`) **ne fait
//!   jamais de réseau** : elle copie le dernier instantané (`live_view`).
//! - `sessionInfo` seul tant que le jeu n'a pas confirmé une séance ; les
//!   écrans du jeu (`garage/*`) seulement quand le joueur roule — jamais au
//!   garage, en pause ni aux menus ; le tracé (`watch/trackmap`, une lecture
//!   par circuit) aussi au garage (`route_allowed`). Au garage, bornes du setup
//!   et état de la voiture sont lus ponctuellement à la demande (`read_on_demand`).
//! - Setup chargé (`garage/summary` : `activeSetup`, `unsavedChanges`) lu au même
//!   régime que les bornes du garage (en piste seulement), désactivable
//!   (`set_setup_tracking`).
//! - État et conso des rivaux (`watch/standings`, `strategy/usage`) : en piste ou
//!   au garage, jamais en pause ni aux menus. `usage` grossit avec la course, d'où
//!   un plafond de corps à part ; son échec ne coupe jamais les autres routes.
//! - Écran du jeu (`navigation/state`) : en séance avec `sessionInfo` ; aux
//!   menus, **seule** route lue, toutes les 5 s, une minute après l'apparition
//!   du processus du jeu (jamais pendant son lancement). Tant que le jeu dit
//!   charger, rien d'autre que cet écran et `sessionInfo` (D-65).
//! - Phase de la séance (`sessions/GetGameState`) : en séance seulement.
//! - Chaque valeur porte un état de fraîcheur : absent / vide / invalide /
//!   périmé (> 8 s) / frais. Le front ne se sert que des valeurs fraîches et
//!   retombe sinon sur son comportement d'avant (mémoire partagée, `.wet`…).
//!
//! Les formes JSON viennent de la documentation publique des routes (schéma
//! Swagger du jeu, relevés communautaires). Le parsing est volontairement
//! tolérant (`serde_json::Value`) : un champ manquant donne `None`, jamais une
//! erreur de toute la route.

use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

use crate::error::AppError;

/// Port de l'API locale du jeu.
pub const LMU_REST_PORT: u16 = 6397;
/// Délai max d'une requête (connexion + réponse).
const REQUEST_TIMEOUT: Duration = Duration::from_millis(1200);
/// Taille max d'un corps de réponse (RepairAndRefuel, le plus gros, fait ~100 Ko).
pub const MAX_BODY_BYTES: usize = 512 * 1024;
/// Plafond de `strategy/usage` : une entrée par pilote et par tour (course de 24 h).
pub const MAX_USAGE_BODY_BYTES: usize = 4 * 1024 * 1024;
/// Au-delà, une valeur est « périmée ».
pub const STALE_AFTER: Duration = Duration::from_secs(8);
/// Recul initial puis plafond quand le jeu ne répond pas.
const BACKOFF_START: Duration = Duration::from_secs(2);
const BACKOFF_MAX: Duration = Duration::from_secs(60);

/// Cadences de lecture par route.
const EVERY_FAST: Duration = Duration::from_secs(2);
const EVERY_GARAGE: Duration = Duration::from_secs(5);
const EVERY_WEATHER: Duration = Duration::from_secs(60);
/// Tracé du circuit : une lecture réussie par circuit, nouvel essai sinon.
const EVERY_TRACKMAP: Duration = Duration::from_secs(30);
const EVERY_STANDINGS: Duration = Duration::from_secs(5);
const EVERY_USAGE: Duration = Duration::from_secs(10);
const EVERY_CHAT: Duration = Duration::from_secs(2);

pub const ROUTE_VEHICLE: &str = "/rest/garage/getVehicleCondition";
pub const ROUTE_PIT: &str = "/rest/garage/UIScreen/RepairAndRefuel";
pub const ROUTE_SESSION: &str = "/rest/watch/sessionInfo";
pub const ROUTE_WEATHER: &str = "/rest/sessions/weather";
pub const ROUTE_GARAGE: &str = "/rest/garage/getPlayerGarageData";
pub const ROUTE_TRACKMAP: &str = "/rest/watch/trackmap";
/// Résumé du garage : nom du setup chargé (`activeSetup`), modifications non
/// enregistrées (`unsavedChanges`), voiture. Écran du jeu : lu en piste seulement.
pub const ROUTE_SUMMARY: &str = "/rest/garage/summary";
/// État courant de chaque voiture : carburant, énergie, stands, arrêts, pénalités.
pub const ROUTE_STANDINGS: &str = "/rest/watch/standings";
/// Énergie virtuelle restante de chaque pilote, tour par tour.
pub const ROUTE_USAGE: &str = "/rest/strategy/usage";
/// Réglages de la séance (`SESSSET_*`, chacun `{currentValue, stringValue, …}`) :
/// on n'en garde que les multiplicateurs de conso et d'usure. Format déduit, pas
/// encore capturé ici : un réglage introuvable reste inconnu.
pub const ROUTE_SESSION_SETTINGS: &str = "/rest/sessions";
/// Chat texte du jeu : tableau `{message: "Pilote: texte", timestamp}` (relevé en
/// ligne le 2026-12-05 ; la barre finale fait partie de la route, sans elle 404).
/// La même route accepte un POST (envoi d'un message) : jamais utilisé ici.
pub const ROUTE_CHAT: &str = "/rest/chat/";
/// Relais et arrêts de toutes les équipes (`strategy/overall`) : par équipe, une
/// liste de relais `{lap, driver, penalty, driverSwap, tyres: {fl|fr|rl|rr: {changed,
/// new, compound}}}`. Forme relevée chez un autre outil, pas encore capturée ici :
/// l'analyse est tolérante (une équipe sans relais lisible est ignorée).
pub const ROUTE_STRATEGY: &str = "/rest/strategy/overall";
/// Écran de gestion des pneus (`tireInventory: {newTires, maxAvailableTires}`) :
/// stock de pneus neufs. Écran du jeu : lu en piste seulement.
pub const ROUTE_TIRES: &str = "/rest/garage/UIScreen/TireManagement";
/// Freins (`garage/brakeinfo`) : 4 nombres (AVG, AVD, ARG, ARD), épaisseur restante
/// en m : vérifié en jeu le 2026-12-13 (0,038 → 0,036 à l’avant en une séance, 0,032 à l’arrière). Lue en piste seulement (écran du garage), toutes
/// les minutes ; la première réponse brute va au journal pour en vérifier le sens.
pub const ROUTE_BRAKES: &str = "/rest/garage/brakeinfo";
/// État de l'interface du jeu (`{state: {navigationState, gameSession},
/// loadingStatus: {loading, percentage, track: {sceneDesc}}}`) : écran affiché
/// (`NAV_MAIN_MENU`, `NAV_EVENT`, `NAV_REALTIME`…) et chargement en cours. Route
/// que l'interface web du jeu interroge elle-même pour son écran de chargement :
/// seule route lue aux menus (cf. `menu_probe_due`). Forme capturée le 2026-12-13
/// au menu (LMU 1.5, ~5 Ko : `loadingData` est un JSON en texte, ignoré).
pub const ROUTE_NAV: &str = "/navigation/state";
/// Phase de la séance selon le jeu (`gamePhase` : `GPHASE_BEFORE`, `GPHASE_GREEN`,
/// `GPHASE_CHECKERED`…), moniteur affiché (`inMonitor`), pilote aux commandes
/// (`inControlOfVehicle`), course finie (`raceFinished`), relais multiples
/// (`MultiStintState`). Lue en séance seulement, comme `sessions/weather`.
pub const ROUTE_GAME_STATE: &str = "/rest/sessions/GetGameState";
/// Délai, après l'apparition du jeu (mémoire partagée), avant la première lecture
/// de `navigation/state` aux menus : le plantage relevé au lancement (2026-10-16)
/// survenait vers 15 s, pendant `Game::Setup`.
pub const MENU_PROBE_AFTER_LAUNCH: Duration = Duration::from_secs(60);
/// Cadence de `navigation/state` aux menus.
const EVERY_MENU_PROBE: Duration = Duration::from_secs(5);
/// Messages gardés (les plus récents) et longueur max d'un message.
pub const CHAT_KEEP: usize = 20;
pub const CHAT_MAX_CHARS: usize = 300;

// ═══════════════════════════════════════════════════════════════════════════
// Fraîcheur
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Freshness {
    /// Jamais reçu (jeu muet, route inconnue).
    Absent,
    /// Le jeu a répondu sans contenu exploitable (hors séance…).
    Empty,
    /// Réponse illisible : code HTTP ≠ 2xx, redirection, corps trop gros, JSON faux.
    Invalid,
    /// Dernière valeur valide plus vieille que `STALE_AFTER`.
    Stale,
    Fresh,
}

/// Valeur d'une route + horodatage de la dernière lecture valide.
struct Slot<T> {
    value: Option<T>,
    last_ok: Option<Instant>,
    /// Échec de contenu (vide / invalide) de la **dernière** tentative.
    last_error: Option<Freshness>,
}

impl<T> Default for Slot<T> {
    fn default() -> Self {
        Slot { value: None, last_ok: None, last_error: None }
    }
}

impl<T: Clone> Slot<T> {
    fn set_ok(&mut self, v: T, now: Instant) {
        self.value = Some(v);
        self.last_ok = Some(now);
        self.last_error = None;
    }

    fn set_error(&mut self, kind: Freshness) {
        self.last_error = Some(kind);
    }

    /// Plus fraîche du tout (hors séance) ; la dernière valeur reste lisible.
    fn forget(&mut self) {
        self.last_ok = None;
        self.last_error = Some(Freshness::Absent);
    }

    /// État à l'instant `now`. Une valeur récente reste « fraîche » même si
    /// une tentative isolée a échoué ; au-delà de 8 s, l'échec prend le pas.
    fn freshness(&self, now: Instant) -> Freshness {
        match self.last_ok {
            None => self.last_error.unwrap_or(Freshness::Absent),
            Some(t) if now.saturating_duration_since(t) <= STALE_AFTER => Freshness::Fresh,
            Some(_) => self.last_error.unwrap_or(Freshness::Stale),
        }
    }

    fn view(&self, now: Instant) -> RestField<T> {
        RestField {
            state: self.freshness(now),
            age_ms: self
                .last_ok
                .map(|t| now.saturating_duration_since(t).as_millis() as u64),
            data: self.value.clone(),
        }
    }
}

/// Une valeur exposée au front avec son état.
#[derive(Debug, Clone, Serialize)]
pub struct RestField<T> {
    pub state: Freshness,
    /// Âge de la dernière lecture valide (ms) ; `None` si jamais reçue.
    pub age_ms: Option<u64>,
    pub data: Option<T>,
}

// ═══════════════════════════════════════════════════════════════════════════
// Données exposées
// ═══════════════════════════════════════════════════════════════════════════

/// `getVehicleCondition` : état mécanique (ordre des roues FL, FR, RL, RR).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct VehicleCondition {
    pub fuel: Option<f64>,
    pub fuel_capacity: Option<f64>,
    /// État des plaquettes (1 = neuves, 0 = usées). Absent de la mémoire partagée.
    pub brake_condition: Vec<f64>,
    pub tire_condition: Vec<f64>,
    pub suspension_damage: Vec<f64>,
    pub vehicle_damage: Option<f64>,
}

/// Un nœud de prévision (START, 25 %, 50 %, 75 %, FINISH de la séance).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ForecastNode {
    /// Chance de pluie (%).
    pub rain_chance: f64,
    /// Température d'air (°C).
    pub temperature: f64,
    /// Ciel (indice 0 = clair … orage).
    pub sky: f64,
    /// Humidité (%).
    pub humidity: f64,
}

/// Unité d'une ligne de la table du menu des stands.
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TableUnit {
    Percent,
    Liters,
    Gallons,
}

/// Une ligne « N % → M tours » (ou « N L → M tours ») du menu des stands.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
pub struct TableEntry {
    pub value: f64,
    pub unit: TableUnit,
    pub laps: f64,
}

/// Réglage actuellement choisi dans le menu des stands (nom → texte affiché).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PitMenuChoice {
    pub name: String,
    pub text: String,
}

/// `UIScreen/RepairAndRefuel` : écran « réparations et ravitaillement ».
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PitScreen {
    /// Table du jeu pour l'énergie virtuelle (voitures concernées).
    pub energy_table: Vec<TableEntry>,
    /// Table du jeu pour le carburant (voitures sans énergie virtuelle).
    pub fuel_table: Vec<TableEntry>,
    /// Conso officielle d'énergie virtuelle (fraction du plein par tour, 0-1).
    pub energy_per_lap: Option<f64>,
    /// Conso officielle de carburant (L/tour).
    pub fuel_per_lap: Option<f64>,
    /// Durée prévue de l'arrêt avec le menu actuel (s).
    pub pit_stop_length_s: Option<f64>,
    pub current_fuel: Option<f64>,
    pub max_fuel: Option<f64>,
    /// Énergie virtuelle restante (fraction 0-1), si la voiture en a.
    pub energy_fraction: Option<f64>,
    /// Prévision météo de la séance en cours (5 nœuds).
    pub forecast: Vec<ForecastNode>,
    pub place_in_class: Option<i32>,
    pub place_overall: Option<i32>,
    pub gap_to_class_leader_s: Option<f64>,
    pub gap_to_class_leader_laps: Option<i32>,
    /// Dégâts aéro (0 = intact).
    pub aero_damage: Option<f64>,
    /// Freins vus par l'écran (FL, FR, RL, RR) : grandeur brute (≈ 0,038 sur
    /// des disques neufs, probablement une épaisseur en m), PAS une fraction.
    pub brake_wear: Vec<f64>,
    /// Suspension et pneus vus par l'écran (FL, FR, RL, RR ; pneus 1 = neufs).
    pub suspension_wear: Vec<f64>,
    pub tire_wear: Vec<f64>,
    /// Choix courants du menu des stands (sans la liste des options).
    pub pit_menu: Vec<PitMenuChoice>,
    /// Règles de durée d'arrêt de la voiture (`pitStopTimes.times`).
    pub pit_rules: Option<PitRules>,
}

/// Règles d'arrêt propres à la voiture, telles que le jeu les applique
/// (`pitStopTimes.times` de l'écran des stands). Relevé réel (2026-12-08,
/// Alpine LMH) : 4 pneus 12 s, 2 pneus 4,5 s, carburant 4 L/s + 1 s, énergie
/// virtuelle 0,025/s. Les opérations « concurrentes » se chevauchent entre
/// elles ; les autres s'ajoutent (vérifié : `pitstop-estimate` réparation 25 s +
/// max(carburant 2,15 s, énergie 1,10 s) = total 27,15 s).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PitRules {
    pub four_tyres_s: f64,
    pub two_tyres_s: f64,
    pub tyres_concurrent: bool,
    /// Débit de carburant (L/s) et temps fixe dès qu'on en met.
    pub fuel_rate: f64,
    pub fuel_insert_s: f64,
    pub fuel_concurrent: bool,
    /// Débit d'énergie virtuelle (fraction du plein par seconde), si la voiture en a.
    pub energy_rate: Option<f64>,
    pub energy_insert_s: f64,
    pub energy_concurrent: bool,
}

/// `pitStopTimes.times` → règles ; None si les valeurs clés manquent ou sont absurdes.
pub fn parse_pit_rules(v: &Value) -> Option<PitRules> {
    let t = v.pointer("/pitStopTimes/times")?;
    let pos = |k: &str| num(t, k).filter(|x| *x >= 0.0 && *x < 600.0);
    let flag = |k: &str| t.get(k).map_or(false, |x| x.as_bool().unwrap_or(false) || x.as_f64().map_or(false, |f| f > 0.5));
    let four = pos("FourTireChange")?;
    let fuel_rate = pos("FuelFillRate").filter(|x| *x > 0.0)?;
    Some(PitRules {
        four_tyres_s: four,
        two_tyres_s: pos("TwoTireChange").unwrap_or(four),
        tyres_concurrent: flag("TireTimeConcurrent"),
        fuel_rate,
        fuel_insert_s: pos("FuelInsert").unwrap_or(0.0),
        fuel_concurrent: flag("FuelTimeConcurrent"),
        energy_rate: pos("virtualEnergyFillRate").filter(|x| *x > 0.0),
        energy_insert_s: pos("virtualEnergyInsert").unwrap_or(0.0),
        energy_concurrent: flag("virtualEnergyTimeConcurrent"),
    })
}

/// `watch/sessionInfo` : méta de séance, renseignées dès la formation.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SessionInfo {
    pub session: String,
    pub game_phase: Option<i32>,
    pub current_event_time: Option<f64>,
    pub start_event_time: Option<f64>,
    pub end_event_time: Option<f64>,
    pub max_time: Option<f64>,
    pub maximum_laps: Option<f64>,
    pub time_remaining_in_phase: Option<f64>,
    /// Part de la course écoulée (0-1) selon le jeu.
    pub race_completion: Option<f64>,
    pub track_name: String,
}

/// `sessions/weather` : prévision des trois séances du week-end.
#[derive(Debug, Clone, Serialize, PartialEq, Default)]
pub struct WeekendWeather {
    pub practice: Vec<ForecastNode>,
    pub qualify: Vec<ForecastNode>,
    pub race: Vec<ForecastNode>,
}

/// `sessions` : multiplicateurs de la séance (×1 = normal). `None` = inconnu.
#[derive(Debug, Clone, Serialize, PartialEq, Default)]
pub struct SessionSettings {
    pub fuel_mult: Option<f64>,
    pub tire_mult: Option<f64>,
    /// Qualif privée (`SESSSET_private_qual`) : chacun roule seul, les autres voitures
    /// du classement sont des fantômes (positions publiées, aucune présence en piste).
    pub private_qual: Option<bool>,
    /// Essais privés (`SESSSET_private_prac`), même conséquence.
    pub private_prac: Option<bool>,
}

/// Une ligne de `getPlayerGarageData` : bornes d'un réglage.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SettingBound {
    pub key: String,
    pub value: f64,
    pub min: f64,
    pub max: f64,
    pub text: String,
}

/// Setup chargé dans la voiture (`garage/summary`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LoadedSetup {
    /// `activeSetup` tel que le jeu le donne (« Spa\Ma base V3 », ou le nom
    /// d'un setup intégré au jeu, sans dossier).
    pub name: String,
    /// Dossier du circuit sous `Settings` (`None` : setup intégré ou sauvé à la racine).
    pub folder: Option<String>,
    /// Nom du fichier, sans `.svm`.
    pub file: String,
    /// La voiture porte des réglages non enregistrés : le fichier n'est pas tout
    /// à fait ce qui roule. `None` si le jeu ne le dit pas.
    pub unsaved: Option<bool>,
    /// Dossier du circuit en cours (`currentTrackFolder`).
    pub track_folder: Option<String>,
    /// Fichier `.VEH` de la voiture (`car.vehFile`).
    pub veh_file: Option<String>,
    /// Dernier maillon de `car.fullPathTree` (« Lexus RCF LMGT3 »).
    pub car: Option<String>,
}

/// État d'une voiture selon le jeu (`watch/standings` + `strategy/usage`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RestRival {
    pub slot_id: Option<i32>,
    pub driver: String,
    /// Équipe (`teamName`) : clé de `strategy/overall` dans l'interface du jeu.
    pub team: String,
    /// Carburant restant (% du réservoir). `None` : inconnu (le jeu met 0).
    pub fuel_pct: Option<f64>,
    /// Énergie virtuelle restante (%). `None` : inconnue (le jeu met 0).
    pub energy_pct: Option<f64>,
    /// Phase aux stands telle que le jeu la donne (`none`, `entering`, `stopped`…).
    pub pit_state: Option<String>,
    pub pitstops: Option<i32>,
    pub penalties: Option<i32>,
    /// Conso médiane d'énergie (% par tour), mesurée par le jeu.
    pub energy_per_lap_pct: Option<f64>,
    /// Tours qui fondent cette conso.
    pub energy_laps: Option<u32>,
}

/// Dernier arrêt d'une équipe (`strategy/overall`) : pneus changés au dernier relais.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TeamStop {
    /// Nom de l'équipe ou du pilote tel que le jeu le donne.
    pub team: String,
    /// Pilote du relais, s'il est donné.
    pub driver: String,
    /// Tour du début du relais (après l'arrêt), -1 inconnu.
    pub lap: i64,
    /// Compteur qui monte à chaque arrêt (forme réelle : nombre d'arrêts, 0 = aucun).
    pub stints: u32,
    /// Dernier arrêt fait pour purger une pénalité (pas un vrai changement de pneus).
    pub penalty: bool,
    /// Roues changées à l'arrêt (0-4) et, parmi elles, roues neuves.
    pub changed: u8,
    pub fresh: u8,
    /// Gomme montée (première roue changée), "" inconnue.
    pub compound: String,
}

/// Stock de pneus (écran `TireManagement`).
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct TireStock {
    /// Pneus neufs restants (unités, pas trains).
    pub new_tires: i64,
    /// Dotation totale, -1 inconnue.
    pub max_tires: i64,
}

/// Freins selon `garage/brakeinfo` : nombres lus dans l'ordre de la réponse :
/// 4 valeurs, une par roue, épaisseur restante en mètres.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BrakeInfo {
    pub values: Vec<f64>,
}

/// Un message du chat du jeu.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct ChatLine {
    /// Heure du message (ms depuis 1970, horloge du PC).
    pub at_ms: u64,
    /// Texte tel que le jeu le donne (« Pilote: message »).
    pub text: String,
}

/// Conso d'énergie d'un pilote, tirée de `strategy/usage`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EnergyUse {
    pub pct_per_lap: f64,
    pub laps: u32,
}

/// Tracé du circuit fourni par le jeu (`watch/trackmap`), dans le même repère
/// monde que `mPos` de la mémoire partagée (vérifié à Road Atlanta : 2,4 m
/// d'écart médian avec le tracé appris en roulant, ligne de course vs axe).
#[derive(Debug, Clone, PartialEq)]
pub struct GameTrackMap {
    /// Nom du circuit (`sessionInfo.trackName`) au moment de la lecture.
    pub track: String,
    /// Boucle de course (points de type 0, dans l'ordre), x/z.
    pub racing: Vec<[f64; 2]>,
    /// Voie des stands (type 1), x/z.
    pub pit_lane: Vec<[f64; 2]>,
    /// Emplacements de la zone des stands (types ≥ 2, une paire de points
    /// chacun) : (type, milieu x/z). Relevé à Road Atlanta : deux séries
    /// (2..53 et 106..159) le long de la voie des stands, rôle exact à confirmer.
    pub spots: Vec<(i64, [f64; 2])>,
}

/// Écran du jeu, déduit de `navigation/state`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GameScreen {
    /// Chargement en cours (`loadingStatus.loading`), quel que soit l'écran.
    Loading,
    /// Menu principal (`NAV_MAIN_MENU`).
    MainMenu,
    /// Écrans d'une épreuve chargée hors pilotage : moniteur, garage, réglages
    /// (`NAV_EVENT*`, `NAV_GARAGE`, `NAV_TUNING`, `NAV_LIVERY_EDITOR`).
    Event,
    /// Vue de pilotage (`NAV_REALTIME`).
    Realtime,
    /// Autre écran `NAV_*` (menus secondaires).
    OtherMenu,
    /// Réponse sans écran lisible.
    Unknown,
}

/// `navigation/state`.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct GameNav {
    /// Écran brut (`NAV_MAIN_MENU`…), vide si absent.
    pub navigation_state: String,
    /// Séance brute selon l'interface (`PRACTICE1`, `QUALIFY1`, `RACE1`…), vide si absente.
    /// Relevé 2026-12-13 : garde la **dernière** séance une fois revenu au menu.
    pub game_session: String,
    /// État interne brut (`GSTATE_SETUP`…), vide si absent.
    pub game_state: String,
    /// Build du jeu (`appBuild`, 15000 pour LMU 1.5).
    pub app_build: Option<i64>,
    /// `None` si le champ manque.
    pub loading: Option<bool>,
    /// Avancement du chargement, 0–1.
    pub loading_pct: Option<f64>,
    /// Scène du circuit en cours de chargement (`loadingStatus.track.sceneDesc`).
    pub scene: Option<String>,
    pub screen: GameScreen,
    /// Mode brut (`SETTING_GRANDPRIX`, `SETTING_REPLAY_PLAYBACK`…), vide si absent.
    pub setting_mode: String,
    /// Un replay du jeu est à l'écran (`settingMode` = `SETTING_REPLAY_PLAYBACK`,
    /// relevé le 2026-12-13) : la mémoire partagée rejoue une ancienne séance.
    pub replay: bool,
}

/// Mode « lecture d'un replay » de l'écran du jeu.
pub const SETTING_REPLAY_PLAYBACK: &str = "SETTING_REPLAY_PLAYBACK";

/// Écran du jeu lu dans la mémoire native (`mOptionsLocation`), noté par la
/// boucle live : valeur + instant. Écran 1 = chargement.
static SHM_SCREEN: Mutex<Option<(u8, Instant)>> = Mutex::new(None);
const SHM_SCREEN_LOADING: u8 = 1;
/// Au-delà, la valeur notée est trop ancienne pour décider quoi que ce soit.
const SHM_SCREEN_FRESH: Duration = Duration::from_secs(3);

/// Note l'écran du jeu lu en mémoire (`None` : mémoire absente).
pub fn note_shm_screen(screen: Option<u8>) {
    if let Ok(mut g) = SHM_SCREEN.lock() {
        *g = screen.map(|s| (s, Instant::now()));
    }
}

/// Le jeu charge-t-il, d'après une valeur notée récente ?
pub fn shm_screen_loading(noted: Option<(u8, Instant)>, now: Instant) -> bool {
    noted.is_some_and(|(s, at)| s == SHM_SCREEN_LOADING && now.saturating_duration_since(at) <= SHM_SCREEN_FRESH)
}

fn shm_loading_now() -> bool {
    let noted = SHM_SCREEN.lock().ok().and_then(|g| *g);
    shm_screen_loading(noted, Instant::now())
}

/// Replay du jeu à l'écran, d'après le dernier `navigation/state` lu.
static REPLAY_PLAYBACK: AtomicBool = AtomicBool::new(false);

/// Un replay du jeu est-il en lecture ? (l'ingénieur, le spotter et les relevés
/// de séance se taisent : ce n'est pas une séance en cours).
pub fn replay_playback() -> bool {
    REPLAY_PLAYBACK.load(Ordering::Relaxed)
}

/// Le replay vient d'être quitté par l'app : ne pas attendre le prochain relevé.
pub fn replay_left() {
    REPLAY_PLAYBACK.store(false, Ordering::Relaxed);
}

/// `sessions/GetGameState`.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct GameState {
    /// `GPHASE_*` brut, vide si absent.
    pub game_phase: String,
    pub in_monitor: Option<bool>,
    pub in_control: Option<bool>,
    pub race_finished: Option<bool>,
    /// `MultiStintState` brut (`PAUSED_AI_IN_PIT`…), absent hors relais multiples.
    pub multi_stint: Option<String>,
}

/// Instantané envoyé avec chaque trame `live-data` (compact : pas de garage).
#[derive(Debug, Clone, Serialize)]
pub struct LmuRestLive {
    /// Le jeu a répondu (n'importe quel code HTTP) à la dernière tentative.
    pub reachable: bool,
    /// Recul en cours (s) quand le jeu ne répond pas, sinon 0.
    pub backoff_s: u64,
    pub vehicle: RestField<VehicleCondition>,
    pub pit: RestField<PitScreen>,
    pub session: RestField<SessionInfo>,
    pub weather: RestField<WeekendWeather>,
    /// Multiplicateurs de conso et d'usure de la séance (`sessions`).
    pub settings: RestField<SessionSettings>,
    /// Setup chargé dans la voiture (`garage/summary`).
    pub setup: RestField<LoadedSetup>,
    /// État et conso des voitures selon le jeu.
    pub rivals: RestField<Vec<RestRival>>,
    /// Derniers messages du chat du jeu (les plus récents à la fin).
    pub chat: RestField<Vec<ChatLine>>,
    /// Dernier arrêt de chaque équipe (`strategy/overall`).
    pub stops: RestField<Vec<TeamStop>>,
    /// Stock de pneus neufs du joueur (`TireManagement`).
    pub tires: RestField<TireStock>,
    /// Freins (`garage/brakeinfo`), épaisseur restante par roue, en m.
    pub brakes: RestField<BrakeInfo>,
    /// État seul des bornes de setup (données via `get_lmu_garage_bounds`).
    pub garage_state: Freshness,
    /// Pénalités en attente par voiture (flux « interface », `lmu_ui_socket.rs`) ;
    /// absent si le réglage est coupé ou le flux muet.
    pub ui_penalties: Option<Vec<crate::commands::lmu_ui_socket::SlotPenalties>>,
    /// Écran du jeu (`navigation/state`), lu aussi aux menus.
    pub nav: RestField<GameNav>,
    /// Phase de la séance selon le jeu (`GetGameState`), en séance seulement.
    pub game_state: RestField<GameState>,
}

// ═══════════════════════════════════════════════════════════════════════════
// Parsing (tolérant)
// ═══════════════════════════════════════════════════════════════════════════

fn num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|x| x.is_finite())
}

fn int(v: &Value, key: &str) -> Option<i32> {
    num(v, key).map(|x| x.round() as i32)
}

fn text(v: &Value, key: &str) -> String {
    v.get(key).and_then(Value::as_str).unwrap_or_default().to_string()
}

fn nums(v: &Value, key: &str) -> Vec<f64> {
    v.get(key)
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_f64).collect())
        .unwrap_or_default()
}

/// Résultat d'un parsing de route : données, ou réponse sans contenu.
#[derive(Debug, PartialEq)]
pub enum Parsed<T> {
    Data(T),
    Empty,
}

fn as_object(v: &Value) -> Option<&serde_json::Map<String, Value>> {
    v.as_object().filter(|o| !o.is_empty())
}

/// Fraction 0-1 du jeu en pourcentage ; 0 veut dire « inconnu », jamais « vide ».
fn fraction_pct(v: &Value, key: &str) -> Option<f64> {
    num(v, key).filter(|x| *x > 0.0 && *x <= 1.0001).map(|x| (x * 100.0).min(100.0))
}

/// `chat/` : tableau de messages, du plus ancien au plus récent. Un tableau vide
/// est une réponse valide (personne n'a écrit). `timestamp` est en pas de 100 ns
/// depuis 1970 (relevé : 17964813484956125 = 2026-12-05 14:35:48 UTC).
pub fn parse_chat(v: &Value) -> Result<Parsed<Vec<ChatLine>>, ()> {
    let rows = v.as_array().ok_or(())?;
    let mut list: Vec<ChatLine> = rows
        .iter()
        .filter_map(|r| {
            let msg = text(r, "message");
            let msg = msg.trim();
            if msg.is_empty() {
                return None;
            }
            let ticks = r
                .get("timestamp")
                .and_then(|t| t.as_u64().or_else(|| t.as_f64().filter(|x| *x >= 0.0).map(|x| x as u64)))
                .unwrap_or(0);
            Some(ChatLine { at_ms: ticks / 10_000, text: msg.chars().take(CHAT_MAX_CHARS).collect() })
        })
        .collect();
    if list.len() > CHAT_KEEP {
        list.drain(..list.len() - CHAT_KEEP);
    }
    Ok(Parsed::Data(list))
}

/// Relais d'une équipe : la valeur elle-même si c'est un tableau, sinon le premier
/// tableau d'objets trouvé dans l'objet (`stints`, `relais`…).
fn stint_list(v: &Value) -> Option<&Vec<Value>> {
    if let Some(a) = v.as_array() {
        return Some(a);
    }
    v.as_object()?.values().find_map(|x| x.as_array().filter(|a| a.iter().any(|e| e.is_object())))
}

fn team_name(key: Option<&str>, v: &Value) -> String {
    for k in ["name", "teamName", "vehicleName", "driverName", "driver"] {
        let t = text(v, k);
        if !t.trim().is_empty() {
            return t.trim().to_string();
        }
    }
    key.unwrap_or("").trim().to_string()
}

fn last_stop(team: String, list: &[Value]) -> Option<TeamStop> {
    let mut stints: Vec<&Value> = list.iter().filter(|e| e.is_object()).collect();
    if stints.is_empty() {
        return None;
    }
    stints.sort_by_key(|e| e.get("lap").and_then(|l| l.as_i64()).unwrap_or(-1));
    let last = *stints.last()?;
    let (mut changed, mut fresh, mut compound) = (0u8, 0u8, String::new());
    // Sans détail des pneus, l'équipe est ignorée : « 0 roue changée » serait une
    // annonce fausse (« il n'a pas changé de pneus »).
    let ty = last.get("tyres").or_else(|| last.get("tires")).and_then(|t| t.as_object())?;
    {
        for k in ["fl", "fr", "rl", "rr"] {
            let Some(w) = ty.get(k) else { continue };
            let is = |f: &str| w.get(f).map(|x| x.as_bool().unwrap_or_else(|| x.as_i64().unwrap_or(0) != 0)).unwrap_or(false);
            if is("changed") {
                changed += 1;
                if is("new") {
                    fresh += 1;
                }
                if compound.is_empty() {
                    compound = text(w, "compound").trim().to_string();
                }
            }
        }
    }
    Some(TeamStop {
        team,
        penalty: last.get("penalty").and_then(Value::as_bool).unwrap_or(false),
        driver: text(last, "driver").trim().to_string(),
        lap: last.get("lap").and_then(|l| l.as_i64()).unwrap_or(-1),
        stints: stints.len() as u32,
        changed,
        fresh,
        compound,
    })
}

/// `strategy/overall`. Forme réelle (schéma de l'interface du jeu, `UI.zip`) :
/// `[[nomÉquipe, [arrêt…]], …]`, arrêt = `{lap, driverSwap, driver, ve, penalty,
/// previousStintDuration, time, tyres: {fl, fr, rl, rr: {changed, new, usage?, compound}}}`.
/// Les anciennes formes objet restent tolérées ; rien de lisible → vide.
pub fn parse_strategy(v: &Value) -> Result<Parsed<Vec<TeamStop>>, ()> {
    let mut out = Vec::new();
    match v {
        Value::Object(m) => {
            for (k, x) in m {
                if let Some(list) = stint_list(x) {
                    if let Some(s) = last_stop(team_name(Some(k), x), list) {
                        out.push(s);
                    }
                }
            }
        }
        Value::Array(a) => {
            for x in a {
                // Forme réelle : tuple [nom, arrêts].
                if let Some([name, stops]) = x.as_array().map(Vec::as_slice) {
                    let (Some(name), Some(stops)) = (name.as_str(), stops.as_array()) else { continue };
                    let team = name.trim().to_string();
                    if stops.is_empty() {
                        out.push(TeamStop { team, driver: String::new(), lap: -1, stints: 0, penalty: false, changed: 0, fresh: 0, compound: String::new() });
                    } else if let Some(s) = last_stop(team, stops) {
                        out.push(s);
                    }
                    continue;
                }
                if let Some(list) = stint_list(x).filter(|_| x.is_object()) {
                    if let Some(s) = last_stop(team_name(None, x), list) {
                        out.push(s);
                    }
                }
            }
        }
        _ => return Err(()),
    }
    if out.is_empty() {
        Ok(Parsed::Empty)
    } else {
        Ok(Parsed::Data(out))
    }
}

/// `UIScreen/TireManagement` : `tireInventory.newTires` (et `maxAvailableTires`).
pub fn parse_tire_stock(v: &Value) -> Result<Parsed<TireStock>, ()> {
    let inv = v.get("tireInventory").and_then(|x| x.as_object()).ok_or(())?;
    let num = |k: &str| inv.get(k).and_then(|x| x.as_i64().or_else(|| x.as_f64().map(|f| f as i64)));
    let Some(new_tires) = num("newTires") else { return Ok(Parsed::Empty) };
    Ok(Parsed::Data(TireStock { new_tires, max_tires: num("maxAvailableTires").unwrap_or(-1) }))
}

/// `garage/brakeinfo` : tous les nombres finis de la réponse, dans l'ordre (tableau,
/// objet ou imbrication peu profonde). Rien → vide.
pub fn parse_brake_info(v: &Value) -> Result<Parsed<BrakeInfo>, ()> {
    fn walk(v: &Value, depth: u8, out: &mut Vec<f64>) {
        if depth > 3 || out.len() >= 16 {
            return;
        }
        match v {
            Value::Number(n) => {
                if let Some(f) = n.as_f64().filter(|f| f.is_finite()) {
                    out.push(f);
                }
            }
            Value::Array(a) => a.iter().for_each(|x| walk(x, depth + 1, out)),
            Value::Object(o) => o.values().for_each(|x| walk(x, depth + 1, out)),
            _ => {}
        }
    }
    if !(v.is_array() || v.is_object()) {
        return Err(());
    }
    let mut values = Vec::new();
    walk(v, 0, &mut values);
    Ok(if values.is_empty() { Parsed::Empty } else { Parsed::Data(BrakeInfo { values }) })
}

/// `watch/standings` : tableau d'une entrée par voiture, sans la conso.
pub fn parse_standings(v: &Value) -> Result<Parsed<Vec<RestRival>>, ()> {
    let rows = v.as_array().ok_or(())?;
    let list: Vec<RestRival> = rows
        .iter()
        .filter_map(|r| {
            let driver = text(r, "driverName");
            if driver.is_empty() {
                return None;
            }
            let pit_state = text(r, "pitState");
            Some(RestRival {
                slot_id: int(r, "slotID"),
                team: text(r, "teamName").trim().to_string(),
                driver,
                fuel_pct: fraction_pct(r, "fuelFraction"),
                energy_pct: fraction_pct(r, "veFraction"),
                pit_state: (!pit_state.is_empty()).then_some(pit_state),
                pitstops: int(r, "pitstops"),
                penalties: int(r, "penalties"),
                energy_per_lap_pct: None,
                energy_laps: None,
            })
        })
        .collect();
    Ok(if list.is_empty() { Parsed::Empty } else { Parsed::Data(list) })
}

/// Tours récents retenus pour la conso d'un pilote.
const USAGE_RECENT_LAPS: usize = 12;
/// Au-delà, la baisse sur un tour n'est pas de la conso (changement de pilote, réglage).
const USAGE_MAX_DROP: f64 = 0.5;

/// Conso médiane d'un pilote : baisse d'énergie entre deux tours consécutifs du
/// même relais, hors tours passés aux stands. Deux tours mesurés au moins.
fn energy_use(laps: &[Value]) -> Option<EnergyUse> {
    let in_pit = |e: &Value| match e.get("pit") {
        Some(Value::Bool(b)) => *b,
        Some(x) => x.as_f64().is_some_and(|n| n != 0.0),
        None => false,
    };
    let mut drops: Vec<f64> = laps
        .windows(2)
        .filter_map(|w| {
            let (a, b) = (&w[0], &w[1]);
            if in_pit(a) || in_pit(b) || a.get("stint") != b.get("stint") {
                return None;
            }
            if num(b, "lap")? - num(a, "lap")? != 1.0 {
                return None;
            }
            let drop = num(a, "ve")? - num(b, "ve")?;
            (drop > 0.0 && drop <= USAGE_MAX_DROP).then_some(drop)
        })
        .collect();
    if drops.len() < 2 {
        return None;
    }
    if drops.len() > USAGE_RECENT_LAPS {
        drops.drain(..drops.len() - USAGE_RECENT_LAPS);
    }
    let laps = drops.len() as u32;
    drops.sort_by(f64::total_cmp);
    let m = drops.len() / 2;
    let median = if drops.len() % 2 == 1 { drops[m] } else { (drops[m - 1] + drops[m]) / 2.0 };
    Some(EnergyUse { pct_per_lap: median * 100.0, laps })
}

/// `strategy/usage` : `{ pilote: [{ lap, pit, stint, ve, … }] }`.
pub fn parse_usage(v: &Value) -> Result<Parsed<HashMap<String, EnergyUse>>, ()> {
    let map = as_object(v).ok_or(())?;
    let out: HashMap<String, EnergyUse> = map
        .iter()
        .filter_map(|(name, laps)| Some((name.clone(), energy_use(laps.as_array()?)?)))
        .collect();
    Ok(if out.is_empty() { Parsed::Empty } else { Parsed::Data(out) })
}

/// Reporte la conso connue sur l'état des voitures.
fn merge_usage(rivals: &mut [RestRival], usage: &HashMap<String, EnergyUse>) {
    for r in rivals {
        let e = usage.get(&r.driver);
        r.energy_per_lap_pct = e.map(|x| x.pct_per_lap);
        r.energy_laps = e.map(|x| x.laps);
    }
}

pub fn parse_vehicle(v: &Value) -> Result<Parsed<VehicleCondition>, ()> {
    let Some(_) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let c = VehicleCondition {
        fuel: num(v, "fuel"),
        fuel_capacity: num(v, "fuelCapacity"),
        brake_condition: nums(v, "brakeCondition"),
        tire_condition: nums(v, "tireCondition"),
        suspension_damage: nums(v, "suspensionDamage"),
        vehicle_damage: num(v, "vehicleDamage"),
    };
    let useful = c.fuel.is_some() || !c.brake_condition.is_empty() || !c.tire_condition.is_empty();
    Ok(if useful { Parsed::Data(c) } else { Parsed::Empty })
}

/// Lit un nombre décimal (point ou virgule) au début de `s`.
fn leading_number(s: &str) -> Option<(f64, &str)> {
    let s = s.trim_start();
    let end = s
        .char_indices()
        .find(|&(i, c)| !(c.is_ascii_digit() || ((c == '.' || c == ',') && i > 0)))
        .map(|(i, _)| i)
        .unwrap_or(s.len());
    if end == 0 {
        return None;
    }
    let raw = s[..end].trim_end_matches(['.', ',']);
    let n: f64 = raw.replace(',', ".").parse().ok()?;
    Some((n, &s[raw.len()..]))
}

/// Une option du menu des stands. Relevé sur le jeu (oct. 2026) : « 99% 39 laps »,
/// « 3% 1 tour » (mot de la langue du jeu, tours **entiers**) ; d'autres écrans
/// affichent « 100% (39.8 laps) ». On ne lit que les nombres : valeur + unité,
/// puis le premier nombre qui suit (tours). Toute autre forme (« Aucun
/// changement », « 1.02 », « P3 (-15) »…) est ignorée.
pub fn parse_table_text(s: &str) -> Option<TableEntry> {
    let (value, rest) = leading_number(s)?;
    let rest_t = rest.trim_start();
    let lower = rest_t.to_ascii_lowercase();
    let (unit, after) = if let Some(r) = rest_t.strip_prefix('%') {
        (TableUnit::Percent, r)
    } else if lower.starts_with("gal") {
        (TableUnit::Gallons, &rest_t[3..])
    } else if lower.starts_with('l')
        && !lower[1..].starts_with(|c: char| c.is_ascii_alphabetic())
    {
        (TableUnit::Liters, &rest_t[1..])
    } else {
        return None;
    };
    // Les tours : premier nombre après l'unité (séparateurs « ( », « / », espaces).
    let start = after.find(|c: char| c.is_ascii_digit())?;
    let between = &after[..start];
    if !between.chars().all(|c| c.is_whitespace() || c == '(' || c == '/' || c == '~') {
        return None;
    }
    let (laps, _) = leading_number(&after[start..])?;
    let value_ok = match unit {
        TableUnit::Percent => (0.0..=110.0).contains(&value),
        TableUnit::Liters | TableUnit::Gallons => (0.0..=500.0).contains(&value),
    };
    if !value_ok || !(0.0..1000.0).contains(&laps) {
        return None;
    }
    Some(TableEntry { value, unit, laps })
}

/// Conso par tour déduite d'une table : pente (moindres carrés passant par
/// l'origine) de la quantité en fonction des tours. Le jeu affiche des tours
/// **tronqués** (« 100% 39 laps » pour 39,8) : quand toutes les lignes sont
/// entières, on compte un demi-tour de plus. Pour une table en %, résultat en
/// fraction du plein.
pub fn per_lap_from_table(table: &[TableEntry], unit: TableUnit, capacity: Option<f64>) -> Option<f64> {
    let rows: Vec<(f64, f64)> = table
        .iter()
        .filter(|e| e.laps >= 3.0)
        .filter_map(|e| {
            let q = match (e.unit, unit) {
                (a, b) if a == b => match a {
                    TableUnit::Percent => e.value / 100.0,
                    TableUnit::Liters => e.value,
                    TableUnit::Gallons => e.value * 3.785_411_784,
                },
                // Jeu réglé en impérial : table en gallons, l'app compte en litres.
                (TableUnit::Gallons, TableUnit::Liters) => e.value * 3.785_411_784,
                // Table en % d'un réservoir de carburant : convertie en litres.
                (TableUnit::Percent, TableUnit::Liters) => e.value / 100.0 * capacity.filter(|c| *c > 0.0)?,
                _ => return None,
            };
            Some((e.laps, q))
        })
        .collect();
    if rows.is_empty() {
        return None;
    }
    let truncated = rows.iter().all(|(l, _)| l.fract() == 0.0);
    let adj = if truncated { 0.5 } else { 0.0 };
    let (num, den) = rows.iter().fold((0.0, 0.0), |(n, d), (l, q)| {
        let l = l + adj;
        (n + l * q, d + l * l)
    });
    let per = num / den;
    (per.is_finite() && per > 0.0).then_some(per)
}

fn forecast_from_columns(nodes: &Value) -> Vec<ForecastNode> {
    let rain = nums(nodes, "RainChance");
    let temp = nums(nodes, "Temperature");
    let sky = nums(nodes, "Sky");
    let hum = nums(nodes, "Humidity");
    let n = rain.len().min(temp.len());
    (0..n)
        .map(|i| ForecastNode {
            rain_chance: rain[i],
            temperature: temp[i],
            sky: sky.get(i).copied().unwrap_or(0.0),
            humidity: hum.get(i).copied().unwrap_or(0.0),
        })
        .collect()
}

pub fn parse_pit_screen(v: &Value) -> Result<Parsed<PitScreen>, ()> {
    let Some(_) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let fuel_info = v.get("fuelInfo").cloned().unwrap_or(Value::Null);
    let max_fuel = num(&fuel_info, "maxFuel").filter(|x| *x > 0.0);
    let energy_fraction = match (
        num(&fuel_info, "currentVirtualEnergy"),
        num(&fuel_info, "maxVirtualEnergy"),
    ) {
        (Some(c), Some(m)) if m > 0.0 => Some((c / m).clamp(0.0, 1.0)),
        _ => None,
    };

    let mut energy_table = Vec::new();
    let mut fuel_table = Vec::new();
    let mut pit_menu = Vec::new();
    let items = v
        .pointer("/pitMenu/pitMenu")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for item in &items {
        let name = text(item, "name");
        let upper = name.to_ascii_uppercase();
        let options = item.get("settings").and_then(Value::as_array);
        let texts: Vec<String> = options
            .map(|a| a.iter().map(|o| text(o, "text")).collect())
            .unwrap_or_default();
        if let Some(cur) = num(item, "currentSetting") {
            if let Some(t) = texts.get(cur.max(0.0) as usize) {
                pit_menu.push(PitMenuChoice { name: name.trim().to_string(), text: t.trim().to_string() });
            }
        }
        let target = if upper.contains("ENERGY") {
            Some(&mut energy_table)
        } else if upper.contains("FUEL") && !upper.contains("RATIO") {
            Some(&mut fuel_table)
        } else {
            None
        };
        if let Some(table) = target {
            table.extend(texts.iter().filter_map(|t| parse_table_text(t)));
        }
    }
    // Garde-fou : bornée (un menu exotique ne gonfle pas chaque trame live).
    energy_table.truncate(128);
    fuel_table.truncate(128);

    let energy_per_lap = per_lap_from_table(&energy_table, TableUnit::Percent, None);
    let fuel_per_lap = per_lap_from_table(&fuel_table, TableUnit::Liters, max_fuel);
    let wear = v.get("wearables").cloned().unwrap_or(Value::Null);
    let pos = v.get("racePosition").cloned().unwrap_or(Value::Null);
    let forecast = v
        .pointer("/weatherForecast/nodes")
        .map(forecast_from_columns)
        .unwrap_or_default();

    let screen = PitScreen {
        energy_per_lap,
        fuel_per_lap,
        energy_table,
        fuel_table,
        pit_stop_length_s: v
            .pointer("/pitStopLength/timeInSeconds")
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite() && *x >= 0.0),
        current_fuel: num(&fuel_info, "currentFuel"),
        max_fuel,
        energy_fraction,
        forecast,
        place_in_class: int(&pos, "placeInClass").filter(|p| *p > 0),
        place_overall: int(&pos, "placeOverall").filter(|p| *p > 0),
        gap_to_class_leader_s: num(&pos, "gapToFirstInClassTime"),
        gap_to_class_leader_laps: int(&pos, "gapToFirstInClassLaps"),
        aero_damage: wear.pointer("/body/aero").and_then(Value::as_f64),
        brake_wear: nums(&wear, "brakes"),
        suspension_wear: nums(&wear, "suspension"),
        tire_wear: nums(&wear, "tires"),
        pit_menu,
        pit_rules: parse_pit_rules(v),
    };
    let useful = screen.max_fuel.is_some()
        || !screen.forecast.is_empty()
        || screen.pit_stop_length_s.is_some()
        || !screen.pit_menu.is_empty();
    Ok(if useful { Parsed::Data(screen) } else { Parsed::Empty })
}

pub fn parse_session(v: &Value) -> Result<Parsed<SessionInfo>, ()> {
    let Some(_) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let s = SessionInfo {
        session: text(v, "session"),
        game_phase: int(v, "gamePhase"),
        current_event_time: num(v, "currentEventTime"),
        start_event_time: num(v, "startEventTime"),
        end_event_time: num(v, "endEventTime"),
        max_time: num(v, "maxTime"),
        maximum_laps: num(v, "maximumLaps"),
        time_remaining_in_phase: num(v, "timeRemainingInGamePhase"),
        race_completion: v
            .pointer("/raceCompletion/timeCompletion")
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite()),
        track_name: text(v, "trackName"),
    };
    let useful = !s.session.is_empty() || s.current_event_time.is_some();
    Ok(if useful { Parsed::Data(s) } else { Parsed::Empty })
}

/// Séance de `sessions/weather` : nœuds START, NODE_25, NODE_50, NODE_75,
/// FINISH, chaque champ sous la forme `{currentValue, stringValue}`.
fn weekend_nodes(session: &Value) -> Vec<ForecastNode> {
    const ORDER: [&str; 5] = ["START", "NODE_25", "NODE_50", "NODE_75", "FINISH"];
    let field = |node: &Value, key: &str| node.pointer(&format!("/{key}/currentValue")).and_then(Value::as_f64);
    ORDER
        .iter()
        .filter_map(|k| session.get(*k))
        .filter_map(|node| {
            Some(ForecastNode {
                rain_chance: field(node, "WNV_RAIN_CHANCE")?,
                temperature: field(node, "WNV_TEMPERATURE")?,
                sky: field(node, "WNV_SKY").unwrap_or(0.0),
                humidity: field(node, "WNV_HUMIDITY").unwrap_or(0.0),
            })
        })
        .collect()
}

pub fn parse_weather(v: &Value) -> Result<Parsed<WeekendWeather>, ()> {
    let Some(_) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let pick = |k: &str| v.get(k).map(weekend_nodes).unwrap_or_default();
    let w = WeekendWeather { practice: pick("PRACTICE"), qualify: pick("QUALIFY"), race: pick("RACE") };
    let useful = !(w.practice.is_empty() && w.qualify.is_empty() && w.race.is_empty());
    Ok(if useful { Parsed::Data(w) } else { Parsed::Empty })
}

/// Multiplicateur lu dans un libellé : « Realistic » (réglage normal, relevé réel
/// du 21/11/2026 : `currentValue` 1 sur 0..3) = 1 ; « x2 », « X 3 », « 2x »,
/// « ×1.5 ». Sans marque « x », rien (un nombre nu peut être un rang de liste).
pub fn mult_label(s: &str) -> Option<f64> {
    let s = s.trim();
    if s.eq_ignore_ascii_case("realistic") || s.eq_ignore_ascii_case("normal") {
        return Some(1.0);
    }
    let marked = s.starts_with(['x', 'X', '×']) || s.ends_with(['x', 'X', '×']);
    if !marked {
        return None;
    }
    let core = s.trim_matches(|c: char| c == 'x' || c == 'X' || c == '×' || c.is_whitespace());
    let x: f64 = core.replace(',', ".").parse().ok()?;
    (x.is_finite() && x > 0.0 && x <= 10.0).then_some(x)
}

/// Réglage `name` : clé d'un objet (au plus 3 niveaux), ou élément d'un tableau
/// dont `settingID` / `name` / `key` vaut `name`.
fn find_setting<'a>(v: &'a Value, name: &str, depth: u8) -> Option<&'a Value> {
    match v {
        Value::Object(o) => {
            if let Some(x) = o.get(name) {
                return Some(x);
            }
            if depth == 0 {
                return None;
            }
            o.values().find_map(|x| find_setting(x, name, depth - 1))
        }
        Value::Array(a) => a
            .iter()
            .find(|e| ["settingID", "name", "key"].iter().any(|k| e.get(*k).and_then(Value::as_str) == Some(name)))
            .or_else(|| if depth == 0 { None } else { a.iter().find_map(|x| find_setting(x, name, depth - 1)) }),
        _ => None,
    }
}

fn setting_mult(v: &Value, name: &str) -> Option<f64> {
    let e = find_setting(v, name, 3)?;
    match e {
        Value::String(s) => mult_label(s),
        _ => e.get("stringValue").and_then(Value::as_str).and_then(mult_label),
    }
}

/// Interrupteur `name` (`currentValue` ≠ 0, ou `stringValue` « On »). `None` = absent.
fn setting_on(v: &Value, name: &str) -> Option<bool> {
    let e = find_setting(v, name, 3)?;
    if let Some(n) = e.get("currentValue").and_then(Value::as_f64) {
        return Some(n != 0.0);
    }
    let s = match e {
        Value::String(s) => s.as_str(),
        _ => e.get("stringValue").and_then(Value::as_str)?,
    };
    match s.trim().to_ascii_lowercase().as_str() {
        "on" | "true" | "1" => Some(true),
        "off" | "false" | "0" => Some(false),
        _ => None,
    }
}

pub fn parse_session_settings(v: &Value) -> Result<Parsed<SessionSettings>, ()> {
    if !(v.is_object() || v.is_array()) {
        return if v.is_null() { Ok(Parsed::Empty) } else { Err(()) };
    }
    let s = SessionSettings {
        fuel_mult: setting_mult(v, "SESSSET_Fuel_Usage"),
        tire_mult: setting_mult(v, "SESSSET_Tire_Wear"),
        private_qual: setting_on(v, "SESSSET_private_qual"),
        private_prac: setting_on(v, "SESSSET_private_prac"),
    };
    let any = s.fuel_mult.is_some() || s.tire_mult.is_some() || s.private_qual.is_some() || s.private_prac.is_some();
    Ok(if any { Parsed::Data(s) } else { Parsed::Empty })
}

/// Écran du jeu d'après `navigationState` et le drapeau de chargement.
pub fn classify_screen(navigation_state: &str, loading: Option<bool>) -> GameScreen {
    if loading == Some(true) {
        return GameScreen::Loading;
    }
    match navigation_state {
        "NAV_MAIN_MENU" => GameScreen::MainMenu,
        "NAV_REALTIME" => GameScreen::Realtime,
        "NAV_GARAGE" | "NAV_TUNING" | "NAV_LIVERY_EDITOR" => GameScreen::Event,
        s if s.starts_with("NAV_EVENT") => GameScreen::Event,
        s if s.starts_with("NAV_") => GameScreen::OtherMenu,
        _ => GameScreen::Unknown,
    }
}

/// `navigation/state` : `{state: {navigationState, gameSession}, loadingStatus:
/// {loading, percentage, track: {sceneDesc}}}`. Sans écran ni drapeau de
/// chargement lisible, la réponse est vide.
pub fn parse_navigation(v: &Value) -> Result<Parsed<GameNav>, ()> {
    as_object(v).ok_or(())?;
    let state = v.get("state").unwrap_or(&Value::Null);
    let status = v.get("loadingStatus").unwrap_or(&Value::Null);
    let navigation_state = text(state, "navigationState");
    let loading = status.get("loading").and_then(Value::as_bool);
    if navigation_state.is_empty() && loading.is_none() {
        return Ok(Parsed::Empty);
    }
    let loading_pct = num(status, "percentage").filter(|p| (0.0..=1.0).contains(p));
    let scene = status
        .get("track")
        .map(|t| text(t, "sceneDesc"))
        .filter(|s| !s.trim().is_empty());
    let screen = classify_screen(&navigation_state, loading);
    let setting_mode = text(state, "settingMode");
    Ok(Parsed::Data(GameNav {
        replay: setting_mode == SETTING_REPLAY_PLAYBACK,
        setting_mode,
        game_session: text(state, "gameSession"),
        game_state: text(state, "gameState"),
        app_build: state.get("appBuild").and_then(Value::as_i64),
        navigation_state,
        loading,
        loading_pct,
        scene,
        screen,
    }))
}

/// `sessions/GetGameState` : `{gamePhase, inMonitor, inControlOfVehicle,
/// raceFinished, MultiStintState}`. Sans phase ni drapeau lisible, vide.
pub fn parse_game_state(v: &Value) -> Result<Parsed<GameState>, ()> {
    as_object(v).ok_or(())?;
    let flag = |k: &str| v.get(k).and_then(Value::as_bool);
    let game_phase = text(v, "gamePhase");
    let in_monitor = flag("inMonitor");
    let in_control = flag("inControlOfVehicle");
    let race_finished = flag("raceFinished");
    if game_phase.is_empty() && in_monitor.is_none() && in_control.is_none() && race_finished.is_none() {
        return Ok(Parsed::Empty);
    }
    let multi_stint = Some(text(v, "MultiStintState")).filter(|s| !s.is_empty());
    Ok(Parsed::Data(GameState { game_phase, in_monitor, in_control, race_finished, multi_stint }))
}

/// `watch/trackmap` : tableau de points `{type, x, y, z}`. Relevé : type 0 =
/// boucle de course, 1 = voie des stands, au-delà = paires de points des box.
pub fn parse_trackmap(v: &Value) -> Result<Parsed<GameTrackMap>, ()> {
    let Some(arr) = v.as_array() else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let mut racing = Vec::new();
    let mut pit_lane = Vec::new();
    let mut spots: std::collections::BTreeMap<i64, ([f64; 2], u32)> = std::collections::BTreeMap::new();
    for p in arr {
        let (Some(t), Some(x), Some(z)) = (num(p, "type"), num(p, "x"), num(p, "z")) else {
            continue;
        };
        match t as i64 {
            0 => racing.push([x, z]),
            1 => pit_lane.push([x, z]),
            k if k >= 2 => {
                let e = spots.entry(k).or_insert(([0.0, 0.0], 0));
                e.0 = [e.0[0] + x, e.0[1] + z];
                e.1 += 1;
            }
            _ => {}
        }
    }
    if racing.len() < 50 {
        return Ok(Parsed::Empty);
    }
    let spots = spots
        .into_iter()
        .map(|(k, (s, n))| (k, [s[0] / n as f64, s[1] / n as f64]))
        .collect();
    Ok(Parsed::Data(GameTrackMap { track: String::new(), racing, pit_lane, spots }))
}

/// Sépare `activeSetup` en (dossier, fichier). Refuse tout ce qui n'est pas un
/// ou deux segments simples (jamais un chemin).
pub fn split_setup_name(name: &str) -> Option<(Option<String>, String)> {
    let parts: Vec<&str> = name.split(['\\', '/']).map(str::trim).filter(|p| !p.is_empty()).collect();
    if parts.is_empty() || parts.len() > 2 || parts.iter().any(|p| *p == "." || *p == ".." || p.contains(':')) {
        return None;
    }
    let file = parts[parts.len() - 1].trim_end_matches(".svm").to_string();
    let folder = (parts.len() == 2).then(|| parts[0].to_string());
    Some((folder, file))
}

pub fn parse_summary(v: &Value) -> Result<Parsed<LoadedSetup>, ()> {
    let Some(obj) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let name = obj.get("activeSetup").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if name.is_empty() {
        return Ok(Parsed::Empty);
    }
    let Some((folder, file)) = split_setup_name(&name) else { return Err(()) };
    let opt = |s: String| (!s.trim().is_empty()).then(|| s.trim().to_string());
    let car = v.get("car");
    Ok(Parsed::Data(LoadedSetup {
        name,
        folder,
        file,
        unsaved: obj.get("unsavedChanges").and_then(Value::as_bool),
        track_folder: opt(text(v, "currentTrackFolder")),
        veh_file: car.and_then(|c| opt(text(c, "vehFile"))),
        car: car
            .map(|c| text(c, "fullPathTree"))
            .and_then(|t| t.rsplit(',').next().map(|x| x.trim().to_string()))
            .filter(|x| !x.is_empty()),
    }))
}

pub fn parse_garage(v: &Value) -> Result<Parsed<Vec<SettingBound>>, ()> {
    let Some(obj) = as_object(v) else {
        return if v.is_null() || v.is_object() { Ok(Parsed::Empty) } else { Err(()) };
    };
    let mut out: Vec<SettingBound> = obj
        .iter()
        .filter(|(_, s)| s.get("available").and_then(Value::as_bool).unwrap_or(true))
        .filter_map(|(k, s)| {
            let min = num(s, "minValue")?;
            let max = num(s, "maxValue")?;
            (max >= min).then(|| SettingBound {
                key: k.clone(),
                value: num(s, "value").unwrap_or(min),
                min,
                max,
                text: text(s, "stringValue"),
            })
        })
        .collect();
    out.sort_by(|a, b| a.key.cmp(&b.key));
    out.truncate(400);
    Ok(if out.is_empty() { Parsed::Empty } else { Parsed::Data(out) })
}

// ═══════════════════════════════════════════════════════════════════════════
// Client HTTP (GET, boucle locale)
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, PartialEq)]
pub enum FetchError {
    /// Pas de réponse (connexion refusée, délai dépassé) : le jeu est muet.
    Unreachable,
    /// Le jeu a répondu sans contenu.
    Empty,
    /// Réponse inexploitable (code HTTP, redirection, taille, encodage).
    Invalid,
}

/// Base d'URL **forcée** sur la boucle locale : aucun hôte n'est paramétrable.
pub fn loopback_base(port: u16) -> String {
    format!("http://127.0.0.1:{port}")
}

pub fn build_client() -> Option<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .connect_timeout(REQUEST_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        // Un proxy système ne doit jamais voir passer la boucle locale.
        .no_proxy()
        .build()
        .ok()
}

/// Corps → texte. Le jeu répond en `text/plain` sans charset, et l'encodage
/// varie selon la route (relevé : `sessions/weather` en UTF-8, le menu des
/// stands en Windows-1252 — « Mouillé ») : UTF-8 strict, sinon Latin-1.
pub fn decode_body(body: &[u8]) -> String {
    match std::str::from_utf8(body) {
        Ok(s) => s.to_string(),
        Err(_) => body.iter().map(|&b| b as char).collect(),
    }
}

/// GET `base + path`, corps borné à `MAX_BODY_BYTES`, décodé puis lu en JSON.
pub fn fetch_json(client: &reqwest::blocking::Client, base: &str, path: &str) -> Result<Value, FetchError> {
    debug_assert!(base.starts_with("http://127.0.0.1:"));
    let resp = client
        .get(format!("{base}{path}"))
        .send()
        .map_err(|e| if e.is_timeout() || e.is_connect() { FetchError::Unreachable } else { FetchError::Invalid })?;
    if !resp.status().is_success() {
        // 3xx compris : les redirections sont refusées.
        return Err(FetchError::Invalid);
    }
    let max_body = if path == ROUTE_USAGE { MAX_USAGE_BODY_BYTES } else { MAX_BODY_BYTES };
    if resp.content_length().is_some_and(|n| n as usize > max_body) {
        return Err(FetchError::Invalid);
    }
    let mut body = Vec::new();
    resp.take(max_body as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|_| FetchError::Unreachable)?;
    if body.len() > max_body {
        return Err(FetchError::Invalid);
    }
    let txt = decode_body(&body);
    let txt = txt.trim();
    if txt.is_empty() {
        return Err(FetchError::Empty);
    }
    serde_json::from_str(txt).map_err(|_| FetchError::Invalid)
}

// ═══════════════════════════════════════════════════════════════════════════
// État partagé + interrogateur
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Default)]
struct Store {
    vehicle: Slot<VehicleCondition>,
    pit: Slot<PitScreen>,
    session: Slot<SessionInfo>,
    weather: Slot<WeekendWeather>,
    settings: Slot<SessionSettings>,
    garage: Slot<Vec<SettingBound>>,
    summary: Slot<LoadedSetup>,
    track_map: Slot<GameTrackMap>,
    rivals: Slot<Vec<RestRival>>,
    chat: Slot<Vec<ChatLine>>,
    stops: Slot<Vec<TeamStop>>,
    tires: Slot<TireStock>,
    brakes: Slot<BrakeInfo>,
    usage: Slot<HashMap<String, EnergyUse>>,
    nav: Slot<GameNav>,
    game_state: Slot<GameState>,
    reachable: bool,
    backoff: Duration,
}

impl Store {
    fn live(&self, now: Instant) -> LmuRestLive {
        LmuRestLive {
            reachable: self.reachable,
            backoff_s: self.backoff.as_secs(),
            vehicle: self.vehicle.view(now),
            pit: self.pit.view(now),
            session: self.session.view(now),
            weather: self.weather.view(now),
            settings: self.settings.view(now),
            setup: self.summary.view(now),
            rivals: self.rivals.view(now),
            chat: self.chat.view(now),
            stops: self.stops.view(now),
            tires: self.tires.view(now),
            brakes: self.brakes.view(now),
            garage_state: self.garage.freshness(now),
            ui_penalties: crate::commands::lmu_ui_socket::penalties_view(),
            nav: self.nav.view(now),
            game_state: self.game_state.view(now),
        }
    }
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);
static WORKER: AtomicBool = AtomicBool::new(false);
/// `garage/brakeinfo` déjà consigné une fois au journal (cf. `ROUTE_BRAKES`).
static BRAKES_LOGGED: AtomicBool = AtomicBool::new(false);
/// Une séance est **chargée** dans le jeu (pas seulement la mémoire partagée
/// présente) : rien n'est interrogé sinon. Cf. `set_sim_present`.
static SIM_PRESENT: AtomicBool = AtomicBool::new(false);
/// Incrémenté à chaque nouveau tracé de circuit lu (évite de copier le tracé à
/// chaque trame : la boucle live ne le relit que quand ce numéro change).
static TRACK_MAP_GEN: AtomicU64 = AtomicU64::new(0);
/// Où se trouve le joueur selon la mémoire partagée (cf. `set_player_spot`).
static PLAYER_SPOT: AtomicU8 = AtomicU8::new(PlayerSpot::Absent as u8);
/// Réglage « Interroger le jeu hors piste » : ancien comportement (garage,
/// pause et menus interrogés comme en piste). Défaut : non.
static POLL_OFF_TRACK: AtomicBool = AtomicBool::new(false);
/// Réglage « Reconnaître le setup chargé » : lecture de `garage/summary`. Défaut : oui.
static SETUP_TRACKING: AtomicBool = AtomicBool::new(true);
/// Dernière lecture ponctuelle de chaque route de `ON_DEMAND_ROUTES`.
static LAST_ON_DEMAND: Mutex<[Option<Instant>; 2]> = Mutex::new([None; 2]);
/// Processus du jeu vu en dernier (cf. `observe_game_process`), partagé par la
/// sonde des menus et les lectures ponctuelles hors pont (images de voitures).
static GAME_PROC: Mutex<Option<GameProcess>> = Mutex::new(None);
/// Dernier instantané des processus : au plus un toutes les `PROC_CHECK_EVERY`.
static GAME_PROC_CHECKED: Mutex<Option<Instant>> = Mutex::new(None);
const PROC_CHECK_EVERY: Duration = Duration::from_secs(5);

fn with_store<R>(f: impl FnOnce(&mut Store) -> R) -> Option<R> {
    let mut g = STORE.lock().ok()?;
    Some(f(g.get_or_insert_with(Store::default)))
}

/// Copie du dernier instantané (appelé par la boucle live : verrou bref, aucun réseau).
pub fn live_view() -> Option<LmuRestLive> {
    with_store(|s| s.live(Instant::now()))
}

/// Numéro du dernier tracé de circuit lu (0 = aucun).
pub fn track_map_generation() -> u64 {
    TRACK_MAP_GEN.load(Ordering::Relaxed)
}

/// Copie du dernier tracé de circuit lu dans le jeu.
pub fn track_map() -> Option<GameTrackMap> {
    with_store(|s| s.track_map.value.clone()).flatten()
}

/// Signalé par la boucle live à chaque trame : vrai seulement quand une séance
/// est chargée (horloge démarrée, voitures présentes ; une pause ne l'éteint pas).
///
/// ⚠️ Relevé réel (2026-10-16, deux plantages de suite) : LMU **plante au
/// lancement** si on interroge `garage/getVehicleCondition` juste après
/// l'ouverture de son serveur REST (13,7 s), pendant `Game::Setup` : `sessionInfo`
/// répond vide, la requête garage reste pendante, le jeu meurt 1,2 s plus tard.
/// La mémoire partagée existe dès 9,4 s : ce n'est donc pas un signal suffisant.
pub fn set_sim_present(present: bool) {
    SIM_PRESENT.store(present, Ordering::Relaxed);
}

/// Processus du jeu vu par le pont : PID et instant où on l'a vu apparaître.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GameProcess {
    pub pid: u32,
    pub seen_at: Instant,
}

/// Suit le processus du jeu : un nouveau PID (lancement, relancement) repart de
/// `now` ; plus de processus, plus rien.
pub fn track_game_process(prev: Option<GameProcess>, pid: Option<u32>, now: Instant) -> Option<GameProcess> {
    match (prev, pid) {
        (_, None) => None,
        (Some(p), Some(pid)) if p.pid == pid => Some(p),
        (_, Some(pid)) => Some(GameProcess { pid, seen_at: now }),
    }
}

/// Lecture de `navigation/state` aux menus (hors séance) : seulement quand le
/// processus du jeu tourne depuis `MENU_PROBE_AFTER_LAUNCH`, jamais pendant son
/// lancement. Un jeu déjà lancé quand l'app démarre attend aussi ce délai.
pub fn menu_probe_due(game: Option<GameProcess>, now: Instant) -> bool {
    game.is_some_and(|g| now.saturating_duration_since(g.seen_at) >= MENU_PROBE_AFTER_LAUNCH)
}

/// Processus du jeu à jour : instantané ToolHelp32 au plus toutes les 5 s, sinon
/// la dernière valeur connue. Un nouveau PID repart de `now` (`track_game_process`).
pub fn observe_game_process(now: Instant) -> Option<GameProcess> {
    let due = GAME_PROC_CHECKED
        .lock()
        .ok()
        .map(|mut last| {
            let due = last.is_none_or(|t| now.saturating_duration_since(t) >= PROC_CHECK_EVERY);
            if due {
                *last = Some(now);
            }
            due
        })
        .unwrap_or(true);
    let Ok(mut g) = GAME_PROC.lock() else { return None };
    if due {
        *g = track_game_process(*g, crate::commands::tools::lmu_process_id(), now);
    }
    *g
}

/// Une lecture **hors séance et hors pont** (catalogue, images) peut-elle viser
/// le jeu ? Jeu lancé depuis au moins `MENU_PROBE_AFTER_LAUNCH` et pas en
/// chargement selon `navigation/state` (`nav_loading`). En séance confirmée,
/// toujours (le pont lui-même y lit `sessionInfo`).
pub fn one_off_read_allowed(session_ready: bool, game: Option<GameProcess>, nav_loading: bool, now: Instant) -> bool {
    if nav_loading {
        return false;
    }
    session_ready || menu_probe_due(game, now)
}

/// `one_off_read_allowed` avec l'état courant. Pour les modules qui interrogent
/// le jeu sans passer par le pont (`lmu_car_images`).
pub fn one_off_read_allowed_now() -> bool {
    let now = Instant::now();
    one_off_read_allowed(session_ready(), observe_game_process(now), game_loading(), now)
}

/// Une page de l'app peut-elle interroger le jeu (liste des replays, réglages) ? Comme
/// `one_off_read_allowed`, et aussi pendant un replay à l'écran, que le pont a déjà lu
/// dans le jeu. Jamais pendant un chargement.
pub fn page_read_allowed(one_off: bool, replay_on_screen: bool, loading: bool) -> bool {
    !loading && (one_off || replay_on_screen)
}

/// `page_read_allowed` avec l'état courant.
pub fn page_read_allowed_now() -> bool {
    page_read_allowed(one_off_read_allowed_now(), replay_playback(), game_loading())
}

/// Le jeu dit qu'il charge (`navigation/state` frais, `loading` vrai) : seules
/// `navigation/state` et `sessionInfo` restent interrogées.
pub fn blocked_while_loading(route: &str, loading: bool) -> bool {
    loading && route != ROUTE_NAV && route != ROUTE_SESSION
}

fn game_loading() -> bool {
    // La mémoire native dit « chargement » sans rien demander au jeu.
    if shm_loading_now() {
        return true;
    }
    with_store(|s| {
        s.nav.freshness(Instant::now()) == Freshness::Fresh
            && s.nav.value.as_ref().is_some_and(|n| n.loading == Some(true))
    })
    .unwrap_or(false)
}

/// Position du joueur vue de la mémoire partagée (bloc Scoring).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum PlayerSpot {
    /// Pas de voiture joueur dans le scoring (retour aux menus, spectateur).
    Absent = 0,
    /// Liaison figée : horloge de séance arrêtée (pause, écran du jeu).
    Frozen = 1,
    /// Voiture dans son box de garage (`mInGarageStall`) : écrans setup/garage.
    GarageStall = 2,
    /// En piste ou dans la voie des stands.
    Driving = 3,
}

impl PlayerSpot {
    fn from_u8(v: u8) -> Self {
        match v {
            1 => PlayerSpot::Frozen,
            2 => PlayerSpot::GarageStall,
            3 => PlayerSpot::Driving,
            _ => PlayerSpot::Absent,
        }
    }
}

/// Signalé par la boucle live à chaque trame.
///
/// ⚠️ Veille du 2026-10-16 : LMU 1.4130 plante quand on l'interroge pendant ses
/// écrans d'interface (garage, réglages), jamais en piste. Les routes qui lisent
/// ces écrans attendent donc que le joueur roule (cf. `route_allowed`).
pub fn set_player_spot(spot: PlayerSpot) {
    PLAYER_SPOT.store(spot as u8, Ordering::Relaxed);
}

/// Le joueur roule (piste ou voie des stands) : un setup ne s'y charge pas.
pub fn player_driving() -> bool {
    player_spot() == PlayerSpot::Driving
}

fn player_spot() -> PlayerSpot {
    PlayerSpot::from_u8(PLAYER_SPOT.load(Ordering::Relaxed))
}

/// Clé de config du réglage « Interroger le jeu hors piste » (`"true"` / `"false"`).
pub const CONFIG_POLL_OFF_TRACK: &str = "rest_poll_off_track";

/// Appliqué au démarrage (config) et à chaque bascule du réglage (`set_config`).
pub fn set_poll_off_track(enabled: bool) {
    POLL_OFF_TRACK.store(enabled, Ordering::Relaxed);
}

/// Clé de config du réglage « Reconnaître le setup chargé » (`"0"` = désactivé).
pub const CONFIG_SETUP_TRACKING: &str = "loaded_setup_tracking";

/// Valeur du réglage telle que stockée : tout sauf `"0"` vaut « oui ».
pub fn setup_tracking_from_config(v: Option<&str>) -> bool {
    v != Some("0")
}

/// Appliqué au démarrage (config) et à chaque bascule du réglage.
pub fn set_setup_tracking(enabled: bool) {
    SETUP_TRACKING.store(enabled, Ordering::Relaxed);
    if !enabled {
        // Plus rien de lu : le dernier setup vu ne doit plus passer pour frais.
        with_store(|s| s.summary.forget());
    }
}

pub fn setup_tracking() -> bool {
    SETUP_TRACKING.load(Ordering::Relaxed)
}

/// Route qui lit les écrans du jeu (`garage/*`) : suspendue tant que le joueur
/// ne roule pas.
pub fn reads_game_screens(route: &str) -> bool {
    route.starts_with("/rest/garage/")
}

/// La route peut-elle être interrogée maintenant ? `sessionInfo` toujours ;
/// les autres après une séance confirmée ; celles des écrans du jeu seulement
/// en piste ; le tracé (famille `watch/*` comme `sessionInfo`, une lecture par
/// circuit) en piste ou au garage, jamais en pause ni aux menus. Le réglage
/// « hors piste » rétablit l'ancien comportement (tout, partout).
pub fn route_allowed(route: &str, session_ready: bool, spot: PlayerSpot, poll_off_track: bool) -> bool {
    if !needs_session(route) {
        return true;
    }
    if !session_ready {
        return false;
    }
    if poll_off_track {
        return true;
    }
    if reads_game_screens(route) {
        return spot == PlayerSpot::Driving;
    }
    if matches!(route, ROUTE_TRACKMAP | ROUTE_STANDINGS | ROUTE_USAGE | ROUTE_CHAT | ROUTE_STRATEGY) {
        return matches!(spot, PlayerSpot::Driving | PlayerSpot::GarageStall);
    }
    true
}

/// `route_allowed` avec l'état courant : même règle pour une lecture ou une
/// écriture directe hors polling (menu des stands).
pub fn route_allowed_now(route: &str) -> bool {
    route_allowed(route, session_ready(), player_spot(), POLL_OFF_TRACK.load(Ordering::Relaxed))
}

/// Intervalle minimal entre deux lectures ponctuelles d'une même route.
pub const ON_DEMAND_MIN_GAP: Duration = Duration::from_secs(30);

/// Routes lisibles ponctuellement au garage (polling suspendu) : bornes du
/// setup (coach, question de réglage) et état de la voiture (« plaquettes ? »).
pub const ON_DEMAND_ROUTES: [&str; 2] = [ROUTE_GARAGE, ROUTE_VEHICLE];

/// Lecture ponctuelle d'une route, faute de polling au garage : seulement si la
/// valeur n'est plus fraîche, la séance confirmée, le joueur dans son box (pas
/// en pause ni aux menus) et la dernière lecture ponctuelle assez ancienne.
pub fn on_demand_due(
    fresh: bool,
    session_ready: bool,
    spot: PlayerSpot,
    last: Option<Instant>,
    now: Instant,
) -> bool {
    !fresh
        && session_ready
        && spot == PlayerSpot::GarageStall
        && last.map_or(true, |t| now.saturating_duration_since(t) >= ON_DEMAND_MIN_GAP)
}

/// Prochaine échéance de chaque route.
struct Schedule {
    due: [Instant; ROUTES.len()],
}

/// `sessionInfo` d'abord : les autres routes en dépendent (`session_ready`).
const ROUTES: [(&str, Duration); 16] = [
    (ROUTE_SESSION, EVERY_FAST),
    (ROUTE_NAV, EVERY_FAST),
    (ROUTE_GAME_STATE, EVERY_FAST),
    (ROUTE_VEHICLE, EVERY_FAST),
    (ROUTE_PIT, EVERY_FAST),
    (ROUTE_WEATHER, EVERY_WEATHER),
    (ROUTE_SESSION_SETTINGS, EVERY_WEATHER),
    (ROUTE_GARAGE, EVERY_GARAGE),
    (ROUTE_SUMMARY, EVERY_GARAGE),
    (ROUTE_TRACKMAP, EVERY_TRACKMAP),
    (ROUTE_STANDINGS, EVERY_STANDINGS),
    (ROUTE_USAGE, EVERY_USAGE),
    (ROUTE_CHAT, EVERY_CHAT),
    (ROUTE_STRATEGY, EVERY_STANDINGS),
    (ROUTE_TIRES, EVERY_WEATHER),
    (ROUTE_BRAKES, EVERY_WEATHER),
];

/// Recul suivant : 2 s, 4 s, 8 s… plafonné à 60 s.
pub fn next_backoff(current: Duration) -> Duration {
    if current.is_zero() {
        BACKOFF_START
    } else {
        (current * 2).min(BACKOFF_MAX)
    }
}

/// Range un résultat dans le bon emplacement. Renvoie `false` si le jeu est muet.
fn record(store: &mut Store, route: &str, res: Result<Value, FetchError>, now: Instant) -> bool {
    fn apply<T: Clone>(
        slot: &mut Slot<T>,
        res: Result<Value, FetchError>,
        parse: fn(&Value) -> Result<Parsed<T>, ()>,
        now: Instant,
    ) -> bool {
        match res {
            Err(FetchError::Unreachable) => return false,
            Err(FetchError::Empty) => slot.set_error(Freshness::Empty),
            Err(FetchError::Invalid) => slot.set_error(Freshness::Invalid),
            Ok(v) => match parse(&v) {
                Ok(Parsed::Data(d)) => slot.set_ok(d, now),
                Ok(Parsed::Empty) => slot.set_error(Freshness::Empty),
                Err(()) => slot.set_error(Freshness::Invalid),
            },
        }
        true
    }
    match route {
        ROUTE_VEHICLE => apply(&mut store.vehicle, res, parse_vehicle, now),
        ROUTE_PIT => apply(&mut store.pit, res, parse_pit_screen, now),
        ROUTE_SESSION => apply(&mut store.session, res, parse_session, now),
        ROUTE_WEATHER => apply(&mut store.weather, res, parse_weather, now),
        ROUTE_SESSION_SETTINGS => apply(&mut store.settings, res, parse_session_settings, now),
        ROUTE_GARAGE => apply(&mut store.garage, res, parse_garage, now),
        ROUTE_SUMMARY => apply(&mut store.summary, res, parse_summary, now),
        ROUTE_CHAT => apply(&mut store.chat, res, parse_chat, now),
        ROUTE_STRATEGY => apply(&mut store.stops, res, parse_strategy, now),
        ROUTE_TIRES => apply(&mut store.tires, res, parse_tire_stock, now),
        ROUTE_NAV => {
            let ok = apply(&mut store.nav, res, parse_navigation, now);
            // Jeu muet ou écran illisible : plus de replay connu.
            let replay = ok && store.nav.last_error.is_none() && store.nav.value.as_ref().is_some_and(|n| n.replay);
            REPLAY_PLAYBACK.store(replay, Ordering::Relaxed);
            ok
        }
        ROUTE_GAME_STATE => apply(&mut store.game_state, res, parse_game_state, now),
        ROUTE_BRAKES => {
            if let Ok(v) = &res {
                // Sens des nombres à confirmer : première réponse brute au journal.
                if !BRAKES_LOGGED.swap(true, Ordering::Relaxed) {
                    let raw = v.to_string();
                    crate::app_info!("garage/brakeinfo (1re réponse) : {}", raw.chars().take(400).collect::<String>());
                }
            }
            apply(&mut store.brakes, res, parse_brake_info, now)
        }
        ROUTE_STANDINGS => {
            let ok = apply(&mut store.rivals, res, parse_standings, now);
            if let (Some(list), Some(usage)) = (store.rivals.value.as_mut(), store.usage.value.as_ref()) {
                merge_usage(list, usage);
            }
            ok
        }
        // Route lourde : un délai dépassé ne doit pas faire reculer toutes les autres.
        ROUTE_USAGE => {
            apply(&mut store.usage, res, parse_usage, now);
            if store.usage.last_error.is_some() {
                store.usage.value = None;
            }
            true
        }
        ROUTE_TRACKMAP => {
            let track = store.session.value.as_ref().map(|s| s.track_name.clone()).unwrap_or_default();
            let before = store.track_map.last_ok;
            let ok = apply(&mut store.track_map, res, parse_trackmap, now);
            if store.track_map.last_ok != before {
                if let Some(m) = store.track_map.value.as_mut() {
                    m.track = track;
                }
                TRACK_MAP_GEN.fetch_add(1, Ordering::Relaxed);
            }
            ok
        }
        _ => true,
    }
}

/// Le tracé n'est lu qu'une fois par circuit : quand la séance (fraîche) est
/// sur un autre circuit que le dernier tracé lu.
fn track_map_wanted() -> bool {
    with_store(|s| {
        let Some(session) = s.session.value.as_ref() else { return false };
        if s.session.freshness(Instant::now()) != Freshness::Fresh || session.track_name.is_empty() {
            return false;
        }
        s.track_map.value.as_ref().map(|m| m.track != session.track_name).unwrap_or(true)
    })
    .unwrap_or(false)
}

/// Délai après l'entrée en séance avant la première requête (le jeu finit de
/// charger le circuit ; son serveur ne répond de toute façon pas pendant le chargement).
pub const SETTLE_AFTER_SESSION: Duration = Duration::from_secs(5);

/// `sessionInfo` vient de décrire une vraie séance (fraîche, avec un circuit).
/// Condition pour toucher aux routes `garage/*` et `watch/trackmap`.
pub fn session_ready() -> bool {
    with_store(|s| {
        s.session.freshness(Instant::now()) == Freshness::Fresh
            && s.session.value.as_ref().is_some_and(|v| !v.track_name.is_empty())
    })
    .unwrap_or(false)
}

/// Route autorisée sans séance confirmée par le jeu (`sessionInfo` et l'écran
/// du jeu, `navigation/state`).
pub fn needs_session(route: &str) -> bool {
    route != ROUTE_SESSION && route != ROUTE_NAV
}

/// Un passage : interroge les routes échues. Le réseau se fait **hors verrou** ;
/// le verrou n'est pris que pour ranger chaque résultat.
fn poll_due(client: &reqwest::blocking::Client, base: &str, sched: &mut Schedule) {
    let now = Instant::now();
    for (i, (route, every)) in ROUTES.iter().enumerate() {
        if now < sched.due[i] {
            continue;
        }
        let poll_off_track = POLL_OFF_TRACK.load(Ordering::Relaxed);
        if !route_allowed(route, session_ready(), player_spot(), poll_off_track) {
            // Pas de séance confirmée, ou joueur hors piste (garage, pause,
            // menus) : on ne touche pas aux écrans du jeu (plantages relevés au
            // lancement et pendant les écrans d'interface), on réessaie bientôt.
            sched.due[i] = now + EVERY_FAST;
            continue;
        }
        if blocked_while_loading(route, game_loading()) {
            // Le jeu charge (circuit, séance suivante) : rien d'autre que son
            // écran et `sessionInfo` tant qu'il n'a pas fini.
            sched.due[i] = now + EVERY_FAST;
            continue;
        }
        if *route == ROUTE_SUMMARY && !setup_tracking() {
            sched.due[i] = now + *every;
            continue;
        }
        if *route == ROUTE_TRACKMAP && !track_map_wanted() {
            sched.due[i] = now + *every;
            continue;
        }
        let res = fetch_json(client, base, route);
        let done = Instant::now();
        let answered = with_store(|s| {
            let ok = record(s, route, res, done);
            s.reachable = ok;
            if ok {
                s.backoff = Duration::ZERO;
            } else {
                s.backoff = next_backoff(s.backoff);
            }
            (ok, s.backoff)
        });
        match answered {
            Some((true, _)) => sched.due[i] = done + *every,
            Some((false, backoff)) => {
                // Jeu muet : toutes les routes attendent la fin du recul.
                for d in sched.due.iter_mut() {
                    *d = (*d).max(done + backoff);
                }
                return;
            }
            None => return,
        }
    }
}

/// Hors séance : lit seulement `navigation/state`, toutes les 5 s, une fois le
/// processus du jeu lancé depuis `MENU_PROBE_AFTER_LAUNCH` (recul si le jeu est
/// muet). Jeu arrêté : l'écran connu est oublié.
fn probe_menu(client: &reqwest::blocking::Client, base: &str, next: &mut Instant) {
    let now = Instant::now();
    if now < *next {
        return;
    }
    let game = observe_game_process(now);
    if game.is_none() {
        with_store(|s| {
            s.nav.forget();
            s.nav.value = None;
        });
        REPLAY_PLAYBACK.store(false, Ordering::Relaxed);
    }
    // Écran de chargement lu en mémoire : aucune requête (plantages REST connus
    // aux écrans de transition).
    if !menu_probe_due(game, now) || shm_loading_now() {
        *next = now + EVERY_MENU_PROBE;
        return;
    }
    let res = fetch_json(client, base, ROUTE_NAV);
    let done = Instant::now();
    let backoff = with_store(|s| {
        let ok = record(s, ROUTE_NAV, res, done);
        s.reachable = ok;
        s.backoff = if ok { Duration::ZERO } else { next_backoff(s.backoff) };
        s.backoff
    })
    .unwrap_or(BACKOFF_MAX);
    *next = done + EVERY_MENU_PROBE.max(backoff);
}

/// Démarre le thread s'il ne tourne pas. Il s'arrête quand `keep_running`
/// renvoie faux (plus aucune fenêtre n'écoute le flux live).
pub fn ensure_worker(keep_running: fn() -> bool) {
    crate::commands::lmu_ui_socket::ensure_worker(keep_running);
    if WORKER.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let Some(client) = build_client() else {
            WORKER.store(false, Ordering::SeqCst);
            return;
        };
        let base = loopback_base(LMU_REST_PORT);
        let now = Instant::now();
        let mut sched = Schedule { due: [now; ROUTES.len()] };
        let mut was_present = false;
        let mut next_menu_probe = now;
        loop {
            if !keep_running() {
                WORKER.store(false, Ordering::SeqCst);
                // Course stop → start : si quelqu'un a relancé entre-temps sans
                // pouvoir démarrer de thread (drapeau encore levé), on reprend.
                if keep_running() && !WORKER.swap(true, Ordering::SeqCst) {
                    continue;
                }
                return;
            }
            let present = SIM_PRESENT.load(Ordering::Relaxed);
            if present && !was_present {
                // Séance tout juste chargée : on oublie le recul accumulé et on
                // laisse le jeu se poser avant la première requête.
                let start = Instant::now() + SETTLE_AFTER_SESSION;
                sched.due = [start; ROUTES.len()];
                with_store(|s| s.backoff = Duration::ZERO);
            }
            if !present {
                // Hors séance : on oublie aussi la dernière séance vue, pour que
                // les routes garage attendent une nouvelle confirmation du jeu.
                with_store(|s| {
                    s.reachable = false;
                    s.session.forget();
                    s.summary.forget();
                    // Conso et état d'une autre séance : jamais réutilisés.
                    s.rivals.forget();
                    s.usage.value = None;
                    // Le chat d'une autre séance ne doit pas réapparaître.
                    s.chat.forget();
                    s.chat.value = None;
                    s.stops.forget();
                    s.stops.value = None;
                    s.tires.forget();
                    s.tires.value = None;
                    s.game_state.forget();
                    s.game_state.value = None;
                });
            }
            was_present = present;
            if present {
                poll_due(&client, &base, &mut sched);
            } else {
                probe_menu(&client, &base, &mut next_menu_probe);
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
}

/// Lit une fois `route` (une de `ON_DEMAND_ROUTES`) si `on_demand_due`
/// l'autorise (joueur dans son box, polling suspendu). Réseau hors verrou,
/// comme `poll_due`.
fn read_on_demand(route: &str) {
    let Some(idx) = ON_DEMAND_ROUTES.iter().position(|r| *r == route) else { return };
    if !SIM_PRESENT.load(Ordering::Relaxed) {
        return;
    }
    let now = Instant::now();
    let fresh = with_store(|s| {
        let state = match route {
            ROUTE_GARAGE => s.garage.freshness(now),
            _ => s.vehicle.freshness(now),
        };
        state == Freshness::Fresh
    })
    .unwrap_or(true);
    {
        let Ok(mut last) = LAST_ON_DEMAND.lock() else { return };
        if !on_demand_due(fresh, session_ready(), player_spot(), last[idx], now) {
            return;
        }
        last[idx] = Some(now);
    }
    let Some(client) = build_client() else { return };
    let res = fetch_json(&client, &loopback_base(LMU_REST_PORT), route);
    with_store(|s| record(s, route, res, Instant::now()));
}

/// Bornes des réglages du setup (`getPlayerGarageData`, lu toutes les ~5 s en
/// piste). Valeurs figées par le jeu au chargement de la voiture : pas des
/// valeurs live. Au garage, le polling est suspendu : `question` = le pilote pose
/// une question de réglage, seul cas où une lecture ponctuelle (au plus une toutes
/// les 30 s) la remplace. Sans `question` (ouverture d'un panneau, bilan au box) :
/// dernière valeur connue, jamais de requête au jeu.
#[tauri::command(async)]
pub async fn get_lmu_garage_bounds(question: Option<bool>) -> Result<RestField<Vec<SettingBound>>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        if question == Some(true) {
            read_on_demand(ROUTE_GARAGE);
        }
        with_store(|s| s.garage.view(Instant::now()))
            .ok_or_else(|| AppError::Internal("lmu rest store lock".into()))
    })
    .await
    .map_err(|e| AppError::Internal(format!("get_lmu_garage_bounds: {e}")))?
}

/// État de la voiture (`getVehicleCondition` : plaquettes, carburant…), lu
/// toutes les 2 s en piste. Au garage, une lecture ponctuelle (au plus une
/// toutes les 30 s) quand le pilote pose la question (« plaquettes ? »).
#[tauri::command(async)]
pub async fn get_lmu_vehicle_condition() -> Result<RestField<VehicleCondition>, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        read_on_demand(ROUTE_VEHICLE);
        with_store(|s| s.vehicle.view(Instant::now()))
            .ok_or_else(|| AppError::Internal("lmu rest store lock".into()))
    })
    .await
    .map_err(|e| AppError::Internal(format!("get_lmu_vehicle_condition: {e}")))?
}

// ═══════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════

#[cfg(test)]
mod tests {
    #[test]
    fn shm_screen_loading_needs_fresh_value() {
        use super::*;
        let t0 = Instant::now();
        assert!(!shm_screen_loading(None, t0));
        assert!(shm_screen_loading(Some((1, t0)), t0 + Duration::from_secs(1)));
        assert!(!shm_screen_loading(Some((1, t0)), t0 + Duration::from_secs(10)));
        assert!(!shm_screen_loading(Some((0, t0)), t0));
        assert!(!shm_screen_loading(Some((3, t0)), t0));
    }

    #[test]
    fn brake_info_any_shape() {
        use super::*;
        use serde_json::json;
        let vals = |v: Value| match parse_brake_info(&v) {
            Ok(Parsed::Data(b)) => b.values,
            _ => vec![],
        };
        assert_eq!(vals(json!([0.035, 0.034, 0.032, 0.038])), vec![0.035, 0.034, 0.032, 0.038]);
        assert_eq!(vals(json!({"brakes": [{"thickness": 0.035}, {"thickness": 0.034}]})), vec![0.035, 0.034]);
        assert!(matches!(parse_brake_info(&json!([])), Ok(Parsed::Empty)));
        assert!(parse_brake_info(&json!("404")).is_err());
        // Écran du garage : lu en piste seulement, comme les autres.
        assert!(reads_game_screens(ROUTE_BRAKES));
        assert!(!route_allowed(ROUTE_BRAKES, true, PlayerSpot::GarageStall, false));
    }

    #[test]
    fn session_settings_multipliers() {
        use super::*;
        assert_eq!(mult_label("x2"), Some(2.0));
        assert_eq!(mult_label(" X 3 "), Some(3.0));
        assert_eq!(mult_label("1.5x"), Some(1.5));
        assert_eq!(mult_label("×1,5"), Some(1.5));
        assert_eq!(mult_label("2"), None, "nombre nu : rang possible, pas un facteur");
        assert_eq!(mult_label("Realistic"), Some(1.0), "réglage normal (relevé réel)");
        assert_eq!(mult_label("X2"), Some(2.0), "conso x2 (relevé réel, currentValue 2)");
        assert_eq!(mult_label("Off"), None);
        assert_eq!(mult_label("x0"), None);
        assert_eq!(mult_label("x99"), None);

        // Relevé réel (LMU, 21/11/2026, hors ligne, réglages par défaut).
        let real = serde_json::json!({
            "SESSSET_Damage_Multi": {"currentValue": 100, "numStepsTotal": 100, "settingID": 44, "stringValue": "100%", "uiSelectionType": "Arrow", "valueType": "LONG"},
            "SESSSET_Fuel_Usage": {"currentValue": 1, "numStepsTotal": 3, "settingID": 40, "stringValue": "Realistic", "uiSelectionType": "Arrow", "valueType": "LONG"},
            "SESSSET_Tire_Wear": {"currentValue": 1, "numStepsTotal": 3, "settingID": 41, "stringValue": "Realistic", "uiSelectionType": "Arrow", "valueType": "LONG"},
            "SESSSET_tire_warmers": {"currentValue": 1, "numStepsTotal": 1, "settingID": 54, "stringValue": "On", "uiSelectionType": "Switch", "valueType": "LONG"}
        });
        assert_eq!(
            parse_session_settings(&real),
            Ok(Parsed::Data(SessionSettings { fuel_mult: Some(1.0), tire_mult: Some(1.0), ..Default::default() }))
        );
        let obj = serde_json::json!({
            "SESSSET_Fuel_Usage": {"currentValue": 1, "stringValue": "x2", "settingID": 12},
            "SESSSET_Tire_Wear": {"currentValue": 3, "stringValue": "X4"},
            "SESSSET_Damage_Multi": {"currentValue": 50, "stringValue": "50%"}
        });
        assert_eq!(
            parse_session_settings(&obj),
            Ok(Parsed::Data(SessionSettings { fuel_mult: Some(2.0), tire_mult: Some(4.0), ..Default::default() }))
        );
        let arr = serde_json::json!([
            {"settingID": "SESSSET_Fuel_Usage", "stringValue": "x1"},
            {"settingID": "SESSSET_Tire_Wear", "stringValue": "Off"}
        ]);
        assert_eq!(
            parse_session_settings(&arr),
            Ok(Parsed::Data(SessionSettings { fuel_mult: Some(1.0), tire_mult: None, ..Default::default() }))
        );
        let nested = serde_json::json!({"sessionSettings": {"SESSSET_Tire_Wear": {"stringValue": "x3"}}});
        assert_eq!(
            parse_session_settings(&nested),
            Ok(Parsed::Data(SessionSettings { fuel_mult: None, tire_mult: Some(3.0), ..Default::default() }))
        );
        // Relevé réel (LMU, 13/12/2026, qualif privée activée) : les autres voitures sont des fantômes.
        let private = serde_json::json!({
            "SESSSET_private_qual": {"currentValue": 1, "numStepsTotal": 2, "settingID": 33, "stringValue": "On", "uiSelectionType": "Arrow", "valueType": "LONG"},
            "SESSSET_private_prac": {"currentValue": 0, "numStepsTotal": 1, "settingID": 34, "stringValue": "Off", "uiSelectionType": "Switch", "valueType": "LONG"}
        });
        assert_eq!(
            parse_session_settings(&private),
            Ok(Parsed::Data(SessionSettings { private_qual: Some(true), private_prac: Some(false), ..Default::default() }))
        );
        assert_eq!(parse_session_settings(&serde_json::json!({})), Ok(Parsed::Empty));
        assert_eq!(parse_session_settings(&serde_json::Value::Null), Ok(Parsed::Empty));
        assert_eq!(parse_session_settings(&serde_json::json!(3)), Err(()));
    }

    use super::*;
    use serde_json::json;
    use std::io::Write;
    use std::net::TcpListener;

    #[test]
    fn table_text_variants() {
        let e = parse_table_text("55% (12.3 laps)").unwrap();
        assert_eq!((e.value, e.unit, e.laps), (55.0, TableUnit::Percent, 12.3));
        let e = parse_table_text("100% (28.7 ラップ)").unwrap();
        assert_eq!((e.value, e.laps), (100.0, 28.7));
        let e = parse_table_text("45.0L (12,5 tours)").unwrap();
        assert_eq!((e.value, e.unit, e.laps), (45.0, TableUnit::Liters, 12.5));
        let e = parse_table_text("12 gal / 7.1 laps").unwrap();
        assert_eq!(e.unit, TableUnit::Gallons);
        // Formes relevées sur le jeu réel (oct. 2026).
        let e = parse_table_text("99% 39 laps").unwrap();
        assert_eq!((e.value, e.unit, e.laps), (99.0, TableUnit::Percent, 39.0));
        let e = parse_table_text("3% 1 tour").unwrap();
        assert_eq!((e.value, e.laps), (3.0, 1.0));
        assert!(parse_table_text("Aucun changement").is_none());
        assert!(parse_table_text("1.02").is_none());
        assert!(parse_table_text("P3 (-15)").is_none());
        assert!(parse_table_text("132 (+1)").is_none());
        assert!(parse_table_text("50% Medium 3").is_none());
        assert!(parse_table_text("No Change").is_none());
        assert!(parse_table_text("+2").is_none());
        assert!(parse_table_text("55%").is_none());
        assert!(parse_table_text("55 Laps (3)").is_none());
        assert!(parse_table_text("900% (2 laps)").is_none());
    }

    fn pct(v: f64, l: f64) -> TableEntry {
        TableEntry { value: v, unit: TableUnit::Percent, laps: l }
    }

    #[test]
    fn per_lap_slope_with_decimal_laps() {
        let t = vec![pct(0.0, 0.0), pct(2.0, 0.4), pct(50.0, 10.5), pct(60.0, 12.0), pct(70.0, 14.0)];
        let f = per_lap_from_table(&t, TableUnit::Percent, None).unwrap();
        assert!((f - 0.05).abs() < 0.001, "{f}");
        // Table en % d'un réservoir → litres via la capacité.
        let l = per_lap_from_table(&t, TableUnit::Liters, Some(100.0)).unwrap();
        assert!((l - 5.0).abs() < 0.1);
        assert!(per_lap_from_table(&t, TableUnit::Liters, None).is_none());
    }

    /// Jeu réglé en impérial : la table est en gallons, l'app compte en litres.
    #[test]
    fn per_lap_from_gallon_table() {
        let t: Vec<TableEntry> = [(0.0, 0.0), (10.0, 12.5), (12.0, 15.0), (14.0, 17.5)]
            .iter()
            .map(|&(value, laps)| TableEntry { value, unit: TableUnit::Gallons, laps })
            .collect();
        let l = per_lap_from_table(&t, TableUnit::Liters, None).unwrap();
        assert!((l - 0.8 * 3.785_411_784).abs() < 0.05, "{l}");
    }

    #[test]
    fn per_lap_from_truncated_game_table() {
        // Hypercar à Road Atlanta (relevé réel) : 100 % = 39,8 tours, le menu
        // affiche des tours tronqués (k % → floor(k × 0,398)).
        let t: Vec<TableEntry> = (0..=100).map(|k| pct(k as f64, (k as f64 * 0.398).floor())).collect();
        let f = per_lap_from_table(&t, TableUnit::Percent, None).unwrap();
        let truth = 1.0 / 39.8;
        assert!((f - truth).abs() / truth < 0.01, "{f} vs {truth}");
    }

    #[test]
    fn decode_body_falls_back_to_latin1() {
        assert_eq!(decode_body("Mouillé".as_bytes()), "Mouillé");
        assert_eq!(decode_body(&[b'M', b'o', b'u', b'i', b'l', b'l', 0xE9]), "Mouillé");
    }

    fn pit_fixture() -> Value {
        json!({
            "fuelInfo": {"currentFuel": 60.5, "maxFuel": 110.0,
                         "currentVirtualEnergy": 425500000.0, "maxVirtualEnergy": 851000000.0},
            "pitMenu": {"pitMenu": [
                {"name": "VIRTUAL ENERGY:", "currentSetting": 2,
                 "settings": [{"text": "No Change"}, {"text": "40% 8.1 laps"}, {"text": "50% 10.1 tours"}, {"text": "60% (12.1 laps)"}]},
                {"name": "FUEL RATIO:", "currentSetting": 0, "settings": [{"text": "1.02"}]},
                {"name": "TIRES:", "currentSetting": 1, "settings": [{"text": "No Change"}, {"text": "Medium"}]}
            ]},
            "pitStopLength": {"timeInSeconds": 31.4},
            "pitStopTimes": {"times": {"FourTireChange": 12.0, "TwoTireChange": 4.5, "TireTimeConcurrent": 0.0,
                             "FuelFillRate": 4.0, "FuelInsert": 1.0, "FuelTimeConcurrent": 1.0,
                             "virtualEnergyFillRate": 0.025, "virtualEnergyInsert": 0.0,
                             "virtualEnergyTimeConcurrent": 1.0, "OnTheFlyPressure": false}},
            "racePosition": {"placeInClass": 3, "placeOverall": 9, "gapToFirstInClassTime": 12.5, "gapToFirstInClassLaps": 0},
            "wearables": {"body": {"aero": 0.1}, "brakes": [0.9, 0.9, 0.95, 0.95], "suspension": [0,0,0,0], "tires": [0.8,0.8,0.85,0.85]},
            "weatherForecast": {"nodes": {"RainChance": [0, 10, 60, 80, 20], "Temperature": [18, 19, 17, 16, 18],
                                          "Sky": [1, 2, 5, 6, 3], "Humidity": [70, 72, 90, 95, 80]}}
        })
    }

    #[test]
    fn pit_screen_parses_tables_menu_and_forecast() {
        let Parsed::Data(p) = parse_pit_screen(&pit_fixture()).unwrap() else { panic!() };
        assert_eq!(p.energy_table.len(), 3);
        assert!((p.energy_per_lap.unwrap() - 0.0495).abs() < 0.001, "{:?}", p.energy_per_lap);
        assert_eq!(p.fuel_table.len(), 0, "FUEL RATIO n'est pas une table de carburant");
        assert_eq!(p.pit_stop_length_s, Some(31.4));
        assert_eq!(p.energy_fraction, Some(0.5));
        assert_eq!(p.forecast.len(), 5);
        assert_eq!(p.forecast[3].rain_chance, 80.0);
        assert_eq!(p.place_in_class, Some(3));
        assert_eq!(p.aero_damage, Some(0.1));
        assert_eq!(p.pit_menu[0], PitMenuChoice { name: "VIRTUAL ENERGY:".into(), text: "50% 10.1 tours".into() });
        assert_eq!(p.pit_menu.len(), 3);
        let r = p.pit_rules.expect("règles d'arrêt");
        assert_eq!((r.four_tyres_s, r.two_tyres_s, r.fuel_rate, r.fuel_insert_s), (12.0, 4.5, 4.0, 1.0));
        assert!(r.fuel_concurrent && r.energy_concurrent && !r.tyres_concurrent);
        assert_eq!(r.energy_rate, Some(0.025));
        assert_eq!(parse_pit_rules(&serde_json::json!({"pitStopTimes": {"times": {"FourTireChange": 12.0}}})), None, "sans débit : rien");
    }

    #[test]
    fn empty_and_invalid_shapes() {
        assert_eq!(parse_pit_screen(&json!({})).unwrap(), Parsed::Empty);
        assert_eq!(parse_vehicle(&Value::Null).unwrap(), Parsed::Empty);
        assert!(parse_session(&json!([1, 2])).is_err());
        assert!(parse_weather(&json!("x")).is_err());
        assert_eq!(parse_vehicle(&json!({"foo": 1})).unwrap(), Parsed::Empty);
    }

    #[test]
    fn session_and_weekend_weather() {
        let Parsed::Data(s) = parse_session(&json!({
            "session": "RACE1", "gamePhase": 3, "currentEventTime": 12.0, "endEventTime": 3600.0,
            "maxTime": 3600.0, "raceCompletion": {"timeCompletion": 0.0}, "trackName": "Spa"
        })).unwrap() else { panic!() };
        assert_eq!(s.game_phase, Some(3));
        assert_eq!(s.end_event_time, Some(3600.0));
        let node = |r: f64, t: f64| json!({"WNV_RAIN_CHANCE": {"currentValue": r, "stringValue": ""},
                                           "WNV_TEMPERATURE": {"currentValue": t}, "WNV_SKY": {"currentValue": 1}});
        let Parsed::Data(w) = parse_weather(&json!({
            "RACE": {"START": node(0.0, 20.0), "NODE_25": node(10.0, 21.0), "NODE_50": node(50.0, 19.0),
                     "NODE_75": node(70.0, 18.0), "FINISH": node(30.0, 18.0)}
        })).unwrap() else { panic!() };
        assert_eq!(w.race.len(), 5);
        assert_eq!(w.race[2].rain_chance, 50.0);
        assert!(w.practice.is_empty());
    }

    #[test]
    fn garage_bounds_keep_available_settings() {
        let Parsed::Data(g) = parse_garage(&json!({
            "VM_BRAKE_BALANCE": {"available": true, "minValue": 0, "maxValue": 40, "value": 22, "stringValue": "54.0:46.0"},
            "VM_FRONT_WING": {"available": false, "minValue": 0, "maxValue": 5, "value": 1},
            "VM_BROKEN": {"available": true, "minValue": 5, "maxValue": 1}
        })).unwrap() else { panic!() };
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].key, "VM_BRAKE_BALANCE");
        assert_eq!(g[0].max, 40.0);
    }

    #[test]
    fn trackmap_splits_racing_loop_and_pit_lane() {
        let mut pts: Vec<Value> = (0..60).map(|i| json!({"type": 0, "x": i as f64, "y": 0.0, "z": 0.0})).collect();
        pts.extend((0..5).map(|i| json!({"type": 1, "x": i as f64, "y": 0.0, "z": 5.0})));
        pts.push(json!({"type": 7, "x": 1.0, "y": 0.0, "z": 9.0}));
        let Parsed::Data(m) = parse_trackmap(&Value::Array(pts)).unwrap() else { panic!() };
        assert_eq!(m.racing.len(), 60);
        assert_eq!(m.pit_lane.len(), 5);
        assert_eq!(m.spots, vec![(7, [1.0, 9.0])]);
        assert_eq!(parse_trackmap(&json!([{"type": 0, "x": 1, "z": 2}])).unwrap(), Parsed::Empty);
        assert!(parse_trackmap(&json!(3)).is_err());
    }

    #[test]
    fn summary_gives_loaded_setup() {
        let v = json!({
            "activeSetup": r"Road Atlanta\Ma base V3",
            "unsavedChanges": true,
            "currentTrackFolder": "Road Atlanta",
            "car": {"vehFile": "LEXUS_RCF/1.21/LEXUS.VEH", "fullPathTree": "WEC 2026, GT3, Lexus RCF LMGT3"}
        });
        let Ok(Parsed::Data(s)) = parse_summary(&v) else { panic!("summary") };
        assert_eq!(s.folder.as_deref(), Some("Road Atlanta"));
        assert_eq!(s.file, "Ma base V3");
        assert_eq!(s.unsaved, Some(true));
        assert_eq!(s.car.as_deref(), Some("Lexus RCF LMGT3"));
        assert_eq!(s.veh_file.as_deref(), Some("LEXUS_RCF/1.21/LEXUS.VEH"));
        // Setup intégré au jeu : pas de dossier.
        let Ok(Parsed::Data(b)) = parse_summary(&json!({"activeSetup": "GT3_RCF_Balanced_Imola"})) else { panic!() };
        assert_eq!((b.folder, b.file.as_str(), b.unsaved), (None, "GT3_RCF_Balanced_Imola", None));
        assert!(matches!(parse_summary(&json!({"activeSetup": ""})), Ok(Parsed::Empty)));
        assert!(matches!(parse_summary(&json!({})), Ok(Parsed::Empty)));
        assert!(parse_summary(&json!({"activeSetup": r"..\..\x"})).is_err());
        assert!(parse_summary(&json!({"activeSetup": r"C:\x"})).is_err());
        assert!(parse_summary(&json!({"activeSetup": r"a\b\c"})).is_err());
        assert!(parse_summary(&json!([1])).is_err());
    }

    #[test]
    fn setup_tracking_defaults_on() {
        assert!(setup_tracking_from_config(None));
        assert!(setup_tracking_from_config(Some("1")));
        assert!(!setup_tracking_from_config(Some("0")));
    }

    #[test]
    fn navigation_state_shapes() {
        let main = json!({
            "state": {"navigationState": "NAV_MAIN_MENU", "gameSession": ""},
            "loadingStatus": {"loading": false, "percentage": 1.0}
        });
        let Parsed::Data(n) = parse_navigation(&main).unwrap() else { panic!() };
        assert_eq!(n.screen, GameScreen::MainMenu);
        assert_eq!(n.loading, Some(false));
        assert_eq!(n.loading_pct, Some(1.0));
        assert_eq!(n.scene, None);

        let loading = json!({
            "state": {"navigationState": "NAV_EVENT", "gameSession": "QUALIFY1"},
            "loadingStatus": {"loading": true, "percentage": 0.42, "track": {"sceneDesc": "PORTIMAOWEC"}}
        });
        let Parsed::Data(n) = parse_navigation(&loading).unwrap() else { panic!() };
        assert_eq!(n.screen, GameScreen::Loading, "le chargement prime sur l'écran");
        assert_eq!(n.game_session, "QUALIFY1");
        assert_eq!(n.scene.as_deref(), Some("PORTIMAOWEC"));

        // Pourcentage hors bornes ignoré, champs inconnus tolérés.
        let odd = json!({"state": {"navigationState": "NAV_REALTIME"}, "loadingStatus": {"percentage": 7}, "x": 1});
        let Parsed::Data(n) = parse_navigation(&odd).unwrap() else { panic!() };
        assert_eq!(n.screen, GameScreen::Realtime);
        assert_eq!((n.loading, n.loading_pct), (None, None));

        // Réponse réelle au menu (2026-12-13, LMU 1.5, après une qualif), abrégée.
        let real = json!({
            "loadingStatus": {
                "loading": false, "loadingData": "{\"selectedCar\":{},\"trackInfo\":{}}", "percentage": -1.0,
                "track": {"length": "4.657", "sceneDesc": "BARCELONAELMS", "track": "4 Hours of Barcelona",
                          "type": "Road Course", "venue": "Circuit de Barcelona 1.07"}
            },
            "state": {
                "appBuild": 15000, "gamePhase": "GREEN", "gameSession": "QUALIFY1", "gameState": "GSTATE_SETUP",
                "internalStateCode": "OP_RAN_REALTIME_PASS", "navigationState": "NAV_MAIN_MENU",
                "settingMode": "SETTING_GRANDPRIX", "user": {"admin": false, "userState": "DEFAULT"}
            }
        });
        let Parsed::Data(n) = parse_navigation(&real).unwrap() else { panic!() };
        assert_eq!(n.screen, GameScreen::MainMenu);
        assert_eq!(n.loading_pct, None, "−1 hors chargement");
        assert_eq!(n.game_session, "QUALIFY1", "dernière séance gardée au menu");
        assert_eq!(n.game_state, "GSTATE_SETUP");
        assert_eq!(n.app_build, Some(15000));
        assert_eq!(n.scene.as_deref(), Some("BARCELONAELMS"));

        assert_eq!(parse_navigation(&json!({"state": {}})).unwrap(), Parsed::Empty);
        assert!(parse_navigation(&json!([1, 2])).is_err());
    }

    #[test]
    fn screens_classified() {
        use GameScreen::*;
        for (nav, want) in [
            ("NAV_MAIN_MENU", MainMenu),
            ("NAV_EVENT", Event),
            ("NAV_EVENT_MONITOR_FULL", Event),
            ("NAV_EVENT_INPUT", Event),
            ("NAV_GARAGE", Event),
            ("NAV_TUNING", Event),
            ("NAV_LIVERY_EDITOR", Event),
            ("NAV_REALTIME", Realtime),
            ("NAV_SETTINGS", OtherMenu),
            ("", Unknown),
            ("whatever", Unknown),
        ] {
            assert_eq!(classify_screen(nav, Some(false)), want, "{nav}");
            assert_eq!(classify_screen(nav, None), want, "{nav} sans drapeau");
            assert_eq!(classify_screen(nav, Some(true)), Loading, "{nav} en chargement");
        }
    }

    #[test]
    fn game_state_shapes() {
        let v = json!({
            "gamePhase": "GPHASE_GREEN", "inMonitor": false, "inControlOfVehicle": true,
            "raceFinished": false, "MultiStintState": "PAUSED_AI_IN_PIT"
        });
        let Parsed::Data(g) = parse_game_state(&v).unwrap() else { panic!() };
        assert_eq!(g.game_phase, "GPHASE_GREEN");
        assert_eq!((g.in_monitor, g.in_control, g.race_finished), (Some(false), Some(true), Some(false)));
        assert_eq!(g.multi_stint.as_deref(), Some("PAUSED_AI_IN_PIT"));

        let Parsed::Data(g) = parse_game_state(&json!({"inMonitor": true, "MultiStintState": ""})).unwrap() else {
            panic!()
        };
        assert_eq!(g.game_phase, "");
        assert_eq!(g.multi_stint, None);

        assert_eq!(parse_game_state(&json!({"other": 1})).unwrap(), Parsed::Empty);
        // Réponse réelle hors séance (2026-12-13).
        let menu = json!({"status": "unavailable", "reason": "Game is not in an active session", "gameState": "Setup"});
        assert_eq!(parse_game_state(&menu).unwrap(), Parsed::Empty);
        assert!(parse_game_state(&json!("GPHASE_GREEN")).is_err());
    }

    #[test]
    fn menu_probe_waits_a_minute_after_each_launch() {
        let t0 = Instant::now();
        // Pas de jeu : jamais.
        assert_eq!(track_game_process(None, None, t0), None);
        assert!(!menu_probe_due(None, t0 + Duration::from_secs(3600)));

        // Jeu vu à t0 : rien pendant la première minute (plantage vers 15 s).
        let g = track_game_process(None, Some(42), t0);
        assert_eq!(g, Some(GameProcess { pid: 42, seen_at: t0 }));
        assert!(!menu_probe_due(g, t0 + Duration::from_secs(15)));
        assert!(!menu_probe_due(g, t0 + Duration::from_secs(59)));
        assert!(menu_probe_due(g, t0 + MENU_PROBE_AFTER_LAUNCH));

        // Même PID : le délai ne repart pas.
        let later = t0 + Duration::from_secs(120);
        let same = track_game_process(g, Some(42), later);
        assert_eq!(same, g);
        assert!(menu_probe_due(same, later));

        // Relancement (nouveau PID) : on repart de zéro.
        let relaunched = track_game_process(same, Some(43), later);
        assert_eq!(relaunched, Some(GameProcess { pid: 43, seen_at: later }));
        assert!(!menu_probe_due(relaunched, later + Duration::from_secs(30)));

        // Jeu arrêté : oublié.
        assert_eq!(track_game_process(relaunched, None, later), None);
    }

    #[test]
    fn one_off_reads_wait_for_launch_and_loading() {
        let t0 = Instant::now();
        let game = Some(GameProcess { pid: 7, seen_at: t0 });
        let settled = t0 + MENU_PROBE_AFTER_LAUNCH;
        // Jeu absent ou tout juste lancé : non (sauf séance confirmée par le jeu).
        assert!(!one_off_read_allowed(false, None, false, settled));
        assert!(!one_off_read_allowed(false, game, false, t0 + Duration::from_secs(15)));
        assert!(one_off_read_allowed(true, game, false, t0 + Duration::from_secs(15)));
        // Lancé depuis une minute : oui.
        assert!(one_off_read_allowed(false, game, false, settled));
        // Chargement annoncé par le jeu : jamais, même en séance.
        assert!(!one_off_read_allowed(false, game, true, settled));
        assert!(!one_off_read_allowed(true, game, true, settled));
    }

    #[test]
    fn page_reads_also_work_during_a_replay_but_never_while_loading() {
        assert!(page_read_allowed(true, false, false), "aux menus, une minute après le lancement");
        assert!(page_read_allowed(false, true, false), "replay à l'écran");
        assert!(!page_read_allowed(false, false, false), "jeu absent ou tout juste lancé");
        assert!(!page_read_allowed(true, true, true), "chargement : jamais");
    }

    #[test]
    fn navigation_is_read_without_session_and_blocks_others_while_loading() {
        use PlayerSpot::*;
        assert!(!needs_session(ROUTE_NAV));
        for spot in [Absent, Frozen, GarageStall, Driving] {
            assert!(route_allowed(ROUTE_NAV, false, spot, false), "{spot:?}");
        }
        // Phase de séance : famille `sessions/*`, après une séance confirmée.
        assert!(needs_session(ROUTE_GAME_STATE));
        assert!(!route_allowed(ROUTE_GAME_STATE, false, Driving, false));
        for spot in [Absent, Frozen, GarageStall, Driving] {
            assert!(route_allowed(ROUTE_GAME_STATE, true, spot, false), "{spot:?}");
        }
        // Chargement annoncé par le jeu : seuls l'écran et `sessionInfo`.
        for (route, _) in ROUTES {
            let keep = route == ROUTE_NAV || route == ROUTE_SESSION;
            assert_eq!(blocked_while_loading(route, true), !keep, "{route}");
            assert!(!blocked_while_loading(route, false), "{route}");
        }
        assert_eq!(ROUTES[1].0, ROUTE_NAV, "écran du jeu juste après sessionInfo");
    }

    #[test]
    fn summary_is_a_game_screen_read_while_driving_only() {
        use PlayerSpot::*;
        assert!(route_allowed(ROUTE_SUMMARY, true, Driving, false));
        for spot in [Absent, Frozen, GarageStall] {
            assert!(!route_allowed(ROUTE_SUMMARY, true, spot, false));
        }
        assert!(!route_allowed(ROUTE_SUMMARY, false, Driving, false));
    }

    #[test]
    fn freshness_states() {
        let t0 = Instant::now();
        let mut s: Slot<i32> = Slot::default();
        assert_eq!(s.freshness(t0), Freshness::Absent);
        s.set_error(Freshness::Invalid);
        assert_eq!(s.freshness(t0), Freshness::Invalid);
        s.set_ok(1, t0);
        assert_eq!(s.freshness(t0 + Duration::from_secs(3)), Freshness::Fresh);
        assert_eq!(s.freshness(t0 + Duration::from_secs(9)), Freshness::Stale);
        s.set_error(Freshness::Empty);
        // Récent : une tentative ratée ne gâche pas une valeur fraîche.
        assert_eq!(s.freshness(t0 + Duration::from_secs(3)), Freshness::Fresh);
        assert_eq!(s.freshness(t0 + Duration::from_secs(9)), Freshness::Empty);
        assert_eq!(s.view(t0 + Duration::from_secs(9)).data, Some(1));
    }

    #[test]
    fn game_screens_only_polled_while_driving() {
        // Veille 2026-10-16 : LMU plante quand on l'interroge sur ses écrans
        // d'interface (garage, pause, menus), jamais en piste.
        use PlayerSpot::*;
        for r in [ROUTE_VEHICLE, ROUTE_PIT, ROUTE_GARAGE] {
            assert!(reads_game_screens(r), "{r}");
            assert!(route_allowed(r, true, Driving, false), "{r} en piste");
            for spot in [GarageStall, Frozen, Absent] {
                assert!(!route_allowed(r, true, spot, false), "{r} {spot:?}");
                // Réglage « hors piste » : ancien comportement à l'identique.
                assert!(route_allowed(r, true, spot, true), "{r} {spot:?} réglage");
            }
            // Le réglage ne lève jamais la garde du lancement.
            assert!(!route_allowed(r, false, Driving, true), "{r} sans séance");
        }
        // sessionInfo reste libre ; la météo du week-end ne lit pas d'écran.
        assert!(!reads_game_screens(ROUTE_SESSION));
        assert!(!reads_game_screens(ROUTE_WEATHER));
        for spot in [Driving, GarageStall, Frozen, Absent] {
            assert!(route_allowed(ROUTE_SESSION, false, spot, false), "{spot:?}");
            assert!(route_allowed(ROUTE_WEATHER, true, spot, false), "{spot:?}");
            assert!(!route_allowed(ROUTE_WEATHER, false, spot, false), "{spot:?}");
        }
        for spot in [Absent, Frozen, GarageStall, Driving] {
            assert_eq!(PlayerSpot::from_u8(spot as u8), spot);
        }
        assert_eq!(PlayerSpot::from_u8(42), Absent);
    }

    #[test]
    fn track_map_read_in_the_box_but_not_paused_or_in_menus() {
        // `watch/trackmap` (une lecture par circuit) n'est pas un écran garage :
        // lu au box comme avant, mais jamais en pause ni aux menus.
        use PlayerSpot::*;
        assert!(!reads_game_screens(ROUTE_TRACKMAP));
        assert!(route_allowed(ROUTE_TRACKMAP, true, Driving, false));
        assert!(route_allowed(ROUTE_TRACKMAP, true, GarageStall, false));
        assert!(!route_allowed(ROUTE_TRACKMAP, true, Frozen, false));
        assert!(!route_allowed(ROUTE_TRACKMAP, true, Absent, false));
        assert!(route_allowed(ROUTE_TRACKMAP, true, Frozen, true), "réglage hors piste");
        assert!(!route_allowed(ROUTE_TRACKMAP, false, GarageStall, true), "sans séance");
    }

    #[test]
    fn on_demand_routes_are_the_garage_ones_needed_in_the_box() {
        // Bornes du setup (coach) et état de la voiture (« plaquettes ? »).
        assert_eq!(ON_DEMAND_ROUTES, [ROUTE_GARAGE, ROUTE_VEHICLE]);
        for r in ON_DEMAND_ROUTES {
            assert!(reads_game_screens(r), "{r} : polling suspendu au garage");
        }
        // Le menu des stands et le tracé ne sont pas lus à la demande.
        assert!(!ON_DEMAND_ROUTES.contains(&ROUTE_PIT));
        assert!(!ON_DEMAND_ROUTES.contains(&ROUTE_TRACKMAP));
    }

    #[test]
    fn garage_bounds_read_on_demand_in_the_box_only() {
        use PlayerSpot::*;
        let t0 = Instant::now();
        assert!(on_demand_due(false, true, GarageStall, None, t0));
        // Valeur encore fraîche, séance non confirmée, pause, menus, en piste
        // (le polling s'en charge) : pas de lecture ponctuelle.
        assert!(!on_demand_due(true, true, GarageStall, None, t0));
        assert!(!on_demand_due(false, false, GarageStall, None, t0));
        for spot in [Frozen, Absent, Driving] {
            assert!(!on_demand_due(false, true, spot, None, t0), "{spot:?}");
        }
        // Au plus une lecture toutes les 30 s.
        let later = t0 + ON_DEMAND_MIN_GAP;
        assert!(!on_demand_due(false, true, GarageStall, Some(t0), later - Duration::from_secs(1)));
        assert!(on_demand_due(false, true, GarageStall, Some(t0), later));
    }

    #[test]
    fn only_session_info_before_a_confirmed_session() {
        // Plantage relevé au lancement du jeu : aucune route garage/watch sans
        // séance confirmée par `sessionInfo`.
        assert!(!needs_session(ROUTE_SESSION));
        for r in [ROUTE_VEHICLE, ROUTE_PIT, ROUTE_WEATHER, ROUTE_GARAGE, ROUTE_TRACKMAP] {
            assert!(needs_session(r), "{r}");
        }
        assert_eq!(ROUTES[0].0, ROUTE_SESSION, "sessionInfo interrogé en premier");
        let t0 = Instant::now();
        let mut slot: Slot<u8> = Slot::default();
        slot.set_ok(1, t0);
        assert_eq!(slot.freshness(t0), Freshness::Fresh);
        slot.forget();
        assert_eq!(slot.freshness(t0), Freshness::Absent, "hors séance : plus fraîche");
        assert_eq!(slot.value, Some(1));
    }

    #[test]
    fn backoff_doubles_up_to_60s() {
        let mut d = Duration::ZERO;
        let mut seen = vec![];
        for _ in 0..8 {
            d = next_backoff(d);
            seen.push(d.as_secs());
        }
        assert_eq!(seen, vec![2, 4, 8, 16, 32, 60, 60, 60]);
    }

    #[test]
    fn base_is_always_loopback() {
        assert_eq!(loopback_base(6397), "http://127.0.0.1:6397");
    }

    /// Mini serveur HTTP : répond `responses[i]` à la i-ème connexion.
    fn serve(responses: Vec<Vec<u8>>) -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for r in responses {
                let Ok((mut s, _)) = l.accept() else { return };
                let mut buf = [0u8; 4096];
                let _ = std::io::Read::read(&mut s, &mut buf);
                let _ = s.write_all(&r);
            }
        });
        port
    }

    fn http(status: &str, extra: &str, body: &[u8]) -> Vec<u8> {
        let mut v = format!(
            "HTTP/1.1 {status}\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n{extra}\r\n",
            body.len()
        )
        .into_bytes();
        v.extend_from_slice(body);
        v
    }

    #[test]
    fn client_reads_json_refuses_redirects_and_big_bodies() {
        let big = vec![b' '; MAX_BODY_BYTES + 10];
        let port = serve(vec![
            http("200 OK", "", "{\"fuel\": 12.5, \"brakeCondition\": [0.9,0.9,0.9,0.9]}".as_bytes()),
            http("302 Found", "Location: http://example.com/\r\n", b""),
            http("200 OK", "", &big),
            http("200 OK", "", b""),
            http("200 OK", "", b"not json"),
            http("404 Not Found", "", b""),
        ]);
        let client = build_client().unwrap();
        let base = loopback_base(port);
        let v = fetch_json(&client, &base, ROUTE_VEHICLE).unwrap();
        assert_eq!(v["fuel"], 12.5);
        assert_eq!(fetch_json(&client, &base, ROUTE_VEHICLE), Err(FetchError::Invalid));
        assert_eq!(fetch_json(&client, &base, ROUTE_VEHICLE), Err(FetchError::Invalid));
        assert_eq!(fetch_json(&client, &base, ROUTE_VEHICLE), Err(FetchError::Empty));
        assert_eq!(fetch_json(&client, &base, ROUTE_VEHICLE), Err(FetchError::Invalid));
        assert_eq!(fetch_json(&client, &base, ROUTE_VEHICLE), Err(FetchError::Invalid));
    }

    #[test]
    fn client_times_out_when_game_hangs() {
        // Accepte la connexion mais ne répond jamais.
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let _keep = l.accept();
            std::thread::sleep(Duration::from_secs(5));
        });
        let client = build_client().unwrap();
        let t = Instant::now();
        let r = fetch_json(&client, &loopback_base(port), ROUTE_SESSION);
        assert_eq!(r, Err(FetchError::Unreachable));
        assert!(t.elapsed() < Duration::from_millis(2500), "{:?}", t.elapsed());
    }

    #[test]
    fn closed_port_is_unreachable() {
        // Le port libéré peut être repris aussitôt par un autre test qui tourne en
        // parallèle (mini serveurs) : on retente sur un autre port avant de conclure.
        let client = build_client().unwrap();
        let mut last = None;
        for _ in 0..5 {
            let port = {
                let l = TcpListener::bind("127.0.0.1:0").unwrap();
                l.local_addr().unwrap().port()
            };
            let r = fetch_json(&client, &loopback_base(port), ROUTE_SESSION);
            if r == Err(FetchError::Unreachable) {
                return;
            }
            last = Some(r);
        }
        panic!("port fermé jamais vu injoignable : {last:?}");
    }

    #[test]
    fn standings_read_the_game_fractions() {
        let v = json!([
            { "slotID": 3, "driverName": "A. Rival", "fuelFraction": 0.5, "veFraction": 0.25,
              "pitState": "none", "pitstops": 2, "penalties": 1 },
            { "slotID": 4, "driverName": "B. Rival", "fuelFraction": 0.0, "veFraction": 1.4 },
            { "slotID": 5, "driverName": "" }
        ]);
        let Ok(Parsed::Data(list)) = parse_standings(&v) else { panic!("attendu : des voitures") };
        assert_eq!(list.len(), 2, "pilote sans nom écarté");
        assert_eq!(list[0].slot_id, Some(3));
        assert_eq!(list[0].fuel_pct, Some(50.0));
        assert_eq!(list[0].energy_pct, Some(25.0));
        assert_eq!(list[0].pit_state.as_deref(), Some("none"));
        assert_eq!(list[0].pitstops, Some(2));
        assert_eq!(list[1].fuel_pct, None, "0 = inconnu");
        assert_eq!(list[1].energy_pct, None, "hors échelle = inconnu");
        assert!(matches!(parse_standings(&json!([])), Ok(Parsed::Empty)));
        assert!(parse_standings(&json!({ "x": 1 })).is_err());
    }

    #[test]
    fn strategy_and_tire_stock_are_read() {
        let v = json!({
            "Team A": [
                { "lap": 0, "driver": "A1" },
                { "lap": 24, "driver": "A2", "tyres": {
                    "fl": { "changed": true, "new": true, "compound": "Medium" },
                    "fr": { "changed": true, "new": true, "compound": "Medium" },
                    "rl": { "changed": false }, "rr": { "changed": false } } }
            ],
            "Team B": { "stints": [ { "lap": 0 } ] }
        });
        let Ok(Parsed::Data(list)) = parse_strategy(&v) else { panic!("attendu : une équipe") };
        let a = list.iter().find(|s| s.team == "Team A").unwrap();
        assert_eq!((a.lap, a.stints, a.changed, a.fresh, a.compound.as_str()), (24, 2, 2, 2, "Medium"));
        // Sans détail des pneus : équipe ignorée (pas de « 0 roue changée » inventé).
        assert!(list.iter().all(|s| s.team != "Team B"));
        // Forme `[[équipe, nombre]]` : rien de lisible.
        assert!(matches!(parse_strategy(&json!([["Team A", 2]])), Ok(Parsed::Empty)));
        // Forme réelle (schéma de l'interface du jeu) : tuples [équipe, arrêts].
        let tyre = |c: bool| json!({ "changed": c, "new": c, "compound": "Soft" });
        let real = json!([
            ["Team C", []],
            ["Team D", [
                { "lap": 12, "driverSwap": false, "driver": "D1", "ve": 0.9, "penalty": false, "previousStintDuration": 900.0, "time": 70.0,
                  "tyres": { "fl": tyre(true), "fr": tyre(true), "rl": tyre(true), "rr": tyre(true) } },
                { "lap": 25, "driverSwap": true, "driver": "D2", "ve": 0.8, "penalty": true, "previousStintDuration": 800.0, "time": 30.0,
                  "tyres": { "fl": tyre(false), "fr": tyre(false), "rl": tyre(false), "rr": tyre(false) } }
            ]]
        ]);
        let Ok(Parsed::Data(list)) = parse_strategy(&real) else { panic!("attendu : deux équipes") };
        let c = list.iter().find(|s| s.team == "Team C").unwrap();
        assert_eq!((c.stints, c.changed), (0, 0));
        let d = list.iter().find(|s| s.team == "Team D").unwrap();
        assert_eq!((d.stints, d.lap, d.driver.as_str(), d.penalty, d.changed), (2, 25, "D2", true, 0));
        assert!(parse_strategy(&json!(3)).is_err());
        let Ok(Parsed::Data(t)) = parse_tire_stock(&json!({ "tireInventory": { "newTires": 6, "maxAvailableTires": 16 } })) else { panic!() };
        assert_eq!((t.new_tires, t.max_tires), (6, 16));
        assert!(parse_tire_stock(&json!({})).is_err());
    }

    #[test]
    fn chat_messages_are_read_and_capped() {
        // Relevé réel (séance en ligne, 2026-12-05).
        let v = json!([{ "message": "C Tof: hi", "timestamp": 17964813484956125u64 }]);
        let Ok(Parsed::Data(list)) = parse_chat(&v) else { panic!("attendu : un message") };
        assert_eq!(list, vec![ChatLine { at_ms: 1_796_481_348_495, text: "C Tof: hi".into() }]);
        // Personne n'a écrit : réponse valide, liste vide.
        assert!(matches!(parse_chat(&json!([])), Ok(Parsed::Data(l)) if l.is_empty()));
        assert!(parse_chat(&json!({ "x": 1 })).is_err());
        // Horodatage absent toléré, seuls les derniers messages gardés.
        let many: Vec<Value> = (0..CHAT_KEEP + 5).map(|i| json!({ "message": format!("A: {i}") })).collect();
        let Ok(Parsed::Data(list)) = parse_chat(&json!(many)) else { panic!() };
        assert_eq!(list.len(), CHAT_KEEP);
        assert_eq!(list.last().unwrap().text, format!("A: {}", CHAT_KEEP + 4));
        assert_eq!(list[0].at_ms, 0);
        // Message vide ignoré, message trop long coupé.
        let Ok(Parsed::Data(list)) = parse_chat(&json!([{ "message": "  " }, { "message": "x".repeat(900) }])) else { panic!() };
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].text.chars().count(), CHAT_MAX_CHARS);
    }

    #[test]
    fn usage_measures_only_clean_laps_of_a_stint() {
        let lap = |lap: i32, stint: i32, pit: bool, ve: f64| json!({ "lap": lap, "stint": stint, "pit": pit, "ve": ve });
        let v = json!({
            "A": [lap(1, 1, false, 0.9), lap(2, 1, false, 0.86), lap(3, 1, false, 0.82), lap(4, 1, true, 0.5),
                  lap(5, 2, false, 1.0), lap(6, 2, false, 0.96)],
            "B": [lap(1, 1, false, 0.9), lap(2, 1, false, 0.85)],
            "C": [lap(1, 1, false, 0.9), lap(3, 1, false, 0.8), lap(5, 1, false, 0.7)]
        });
        let Ok(Parsed::Data(map)) = parse_usage(&v) else { panic!("attendu : une conso") };
        let a = map["A"];
        assert_eq!(a.laps, 3, "ni l'arrêt ni la recharge ne comptent");
        assert!((a.pct_per_lap - 4.0).abs() < 1e-6, "{}", a.pct_per_lap);
        assert!(!map.contains_key("B"), "un seul tour mesuré : pas de conso");
        assert!(!map.contains_key("C"), "tours non consécutifs : pas de conso");
        assert!(parse_usage(&json!([1])).is_err());
    }

    #[test]
    fn rivals_get_usage_and_a_slow_usage_never_backs_off() {
        let mut st = Store::default();
        let now = Instant::now();
        let lap = |lap: i32, ve: f64| json!({ "lap": lap, "stint": 1, "pit": false, "ve": ve });
        let usage = json!({ "A": [lap(1, 0.9), lap(2, 0.86), lap(3, 0.82)] });
        assert!(record(&mut st, ROUTE_USAGE, Ok(usage), now));
        assert!(record(&mut st, ROUTE_STANDINGS, Ok(json!([{ "driverName": "A", "veFraction": 0.5 }])), now));
        let live = st.live(now);
        assert_eq!(live.rivals.state, Freshness::Fresh);
        let rival = &live.rivals.data.as_ref().expect("voitures")[0];
        assert!((rival.energy_per_lap_pct.expect("conso") - 4.0).abs() < 1e-6);
        assert_eq!(rival.energy_laps, Some(2));
        assert!(record(&mut st, ROUTE_USAGE, Err(FetchError::Unreachable), now), "usage : jamais de recul global");
        assert!(!record(&mut st, ROUTE_STANDINGS, Err(FetchError::Unreachable), now));
        assert!(record(&mut st, ROUTE_USAGE, Err(FetchError::Empty), now));
        assert!(st.usage.value.is_none(), "route vide : ancienne conso oubliée");
    }

    #[test]
    fn rival_routes_stay_off_in_pause_and_menus() {
        use PlayerSpot::*;
        for r in [ROUTE_STANDINGS, ROUTE_USAGE] {
            assert!(!reads_game_screens(r), "{r}");
            assert!(route_allowed(r, true, Driving, false), "{r} en piste");
            assert!(route_allowed(r, true, GarageStall, false), "{r} au garage");
            for spot in [Frozen, Absent] {
                assert!(!route_allowed(r, true, spot, false), "{r} {spot:?}");
            }
            assert!(!route_allowed(r, false, Driving, false), "{r} sans séance");
        }
    }

    #[test]
    fn record_classifies_results() {
        let mut st = Store::default();
        let now = Instant::now();
        assert!(!record(&mut st, ROUTE_PIT, Err(FetchError::Unreachable), now));
        assert!(record(&mut st, ROUTE_PIT, Ok(json!({})), now));
        assert_eq!(st.pit.freshness(now), Freshness::Empty);
        assert!(record(&mut st, ROUTE_PIT, Ok(pit_fixture()), now));
        assert_eq!(st.pit.freshness(now), Freshness::Fresh);
        let live = st.live(now + Duration::from_secs(10));
        assert_eq!(live.pit.state, Freshness::Stale);
        assert!(live.pit.data.is_some());
        assert_eq!(live.garage_state, Freshness::Absent);
    }
}

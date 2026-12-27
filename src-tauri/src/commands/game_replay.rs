//! Replays du jeu (`.Vcr`) : inventaire du dossier, lien avec les séances, lecture
//! et régie (temps, voiture suivie, caméra, vitesse) via l'API locale du jeu.
//!
//! Relevés sur LMU 1.5 (2026-12-13, voir D-72) :
//! - `GET /rest/watch/replays` liste les replays (`id`, `replayName`, `size`,
//!   `timestamp` = **début** de l'enregistrement, `metadata.session`) ;
//! - `GET /rest/watch/play/{id}` charge le replay (réponse immédiate, replay prêt
//!   ~35 s plus tard : `replay/isActive` passe à `true`) ;
//! - `PUT /rest/watch/replaytime/{s}` saute au temps de séance `s` (le même `et`
//!   que les fichiers de résultats : contact à 26,2 s des deux côtés), borné à la
//!   fin du replay ; `PUT watch/focus/{slot}` suit une voiture (le `slot` est le
//!   numéro entre parenthèses des incidents du fichier de résultats) ;
//! - les `PUT` exigent un `Content-Length: 0` explicite ;
//! - `navigation/state.settingMode` vaut `SETTING_REPLAY_PLAYBACK` pendant la
//!   lecture (`lmu_rest::replay_playback`).
//! - le `.Vcr` est écrit à la **fin** de la séance : sa date est celle du fichier
//!   de résultats, à la seconde près.
//!
//! Garde-fous : boucle locale, jamais en roulant (une liste demandée en piste a
//! provoqué des gels chez d'autres), commandes de régie seulement quand un replay
//! est à l'écran, suppression = Corbeille et seulement dans le dossier des replays.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use super::lmu_car_images::{game_catalog, veh_stem};
use super::lmu_rest::{self, loopback_base, LMU_REST_PORT};
use super::vcr::{self, VcrInfo};
use crate::db::{self, DbState};
use crate::error::AppError;

const ROUTE_LIST: &str = "/rest/watch/replays";
const ROUTE_PLAY: &str = "/rest/watch/play/";
const ROUTE_ACTIVE: &str = "/rest/replay/isActive";
const ROUTE_TIME: &str = "/rest/watch/replaytime/";
const ROUTE_FOCUS: &str = "/rest/watch/focus";
const ROUTE_COMMAND: &str = "/rest/watch/replayCommand/";
const ROUTE_CAMERA_INFO: &str = "/rest/replay/CameraController/getCameraInfo";
const ROUTE_CAMERA_SET: &str = "/rest/replay/CameraController/setCamera";
const ROUTE_INCIDENTS: &str = "/rest/watch/getIncidentsList/2";
const ROUTE_STANDINGS: &str = "/rest/watch/standings";
const ROUTE_NAV: &str = "/navigation/state";
/// Quitte le replay. Dans une séance, cette commande l'abandonnerait : voir `game_replay_quit`.
const ROUTE_QUIT: &str = "/navigation/action/NAV_TO_MAIN_MENU";
const ROUTE_SESSION_INFO: &str = "/rest/watch/sessionInfo";

/// Commandes de lecture acceptées (liste fermée).
pub const COMMANDS: [&str; 9] = [
    "VCRCOMMAND_PLAY",
    "VCRCOMMAND_STOP",
    "VCRCOMMAND_SLOW",
    "VCRCOMMAND_FORWARDSCAN",
    "VCRCOMMAND_FORWARDSCANFAST",
    "VCRCOMMAND_REVERSESCAN",
    "VCRCOMMAND_REVERSESCANFAST",
    "VCRCOMMAND_PLAYBACKWARDS",
    "VCRCOMMAND_SLOWBACKWARDS",
];

/// Groupes de caméras du jeu (liste fermée).
pub const CAMERA_GROUPS: [&str; 3] = ["Driving", "Onboard", "Trackside"];

/// Écart maximal entre la date du `.Vcr` et celle du fichier de résultats.
pub const LINK_WINDOW_S: i64 = 120;

fn code(c: &str) -> AppError {
    AppError::Unsupported(format!("game_replay:{c}"))
}

fn client(timeout: Duration) -> Result<reqwest::blocking::Client, AppError> {
    reqwest::blocking::Client::builder()
        .timeout(timeout)
        .connect_timeout(Duration::from_secs(2))
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .build()
        .map_err(|_| AppError::Internal("client HTTP".to_string()))
}

fn base() -> String {
    loopback_base(LMU_REST_PORT)
}

fn get_text(path: &str, timeout: Duration) -> Result<String, AppError> {
    let resp = client(timeout)?
        .get(format!("{}{path}", base()))
        .send()
        .map_err(|_| code("no_response"))?;
    if !resp.status().is_success() {
        return Err(code("refused"));
    }
    resp.text().map_err(|_| code("bad_response"))
}

fn get_json(path: &str, timeout: Duration) -> Result<Value, AppError> {
    serde_json::from_str(&get_text(path, timeout)?).map_err(|_| code("bad_response"))
}

fn put(path: &str) -> Result<(), AppError> {
    let resp = client(Duration::from_secs(10))?
        .put(format!("{}{path}", base()))
        .header("Content-Length", "0")
        .send()
        .map_err(|_| code("no_response"))?;
    if resp.status().is_success() {
        Ok(())
    } else {
        Err(code("refused"))
    }
}

/// Jamais en roulant : seulement aux menus, au garage ou pendant un replay.
fn require_not_driving() -> Result<(), AppError> {
    if lmu_rest::player_driving() && !lmu_rest::replay_playback() {
        return Err(code("driving"));
    }
    Ok(())
}

/// Régie : seulement quand un replay est à l'écran.
fn require_replay() -> Result<(), AppError> {
    if !lmu_rest::replay_playback() {
        return Err(code("no_replay"));
    }
    Ok(())
}

/// Demander au jeu sa liste de replays : jamais en roulant, ni dans la minute qui suit son
/// lancement, ni pendant un chargement (`allowed` = `lmu_rest::page_read_allowed_now`).
/// La page redemande toute seule tant que le jeu n'a pas été interrogé.
fn may_ask_list(ask_game: bool, driving: bool, allowed: bool) -> bool {
    ask_game && !driving && allowed
}

/// Attente avant d'ouvrir un replay : après avoir quitté le précédent, le dernier écran lu
/// peut encore dire « chargement » quelques secondes.
const PLAY_READY_WAIT: Duration = Duration::from_secs(12);

/// Attend que `ready` devienne vrai, `max` au plus.
fn wait_until(ready: impl Fn() -> bool, max: Duration, step: Duration) -> bool {
    let end = Instant::now() + max;
    loop {
        if ready() {
            return true;
        }
        if Instant::now() >= end {
            return false;
        }
        std::thread::sleep(step);
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, AppError> + Send + 'static) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| AppError::Internal(format!("replay: {e}")))?
}

// ── Inventaire ─────────────────────────────────────────────────────────────

/// Type de séance d'un replay d'après la fin de son nom (« … R1 3 », « … Q1 1 »,
/// « … WU1 2 », « … P2 1 ») : `practice`, `qualify`, `warmup` ou `race`.
pub fn kind_from_name(name: &str) -> Option<&'static str> {
    let parts: Vec<&str> = name.split_whitespace().collect();
    if parts.len() < 3 || !parts[parts.len() - 1].chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let tag = parts[parts.len() - 2].to_ascii_uppercase();
    let (letters, digits): (String, String) = tag.chars().partition(|c| c.is_ascii_alphabetic());
    if digits.is_empty() || !tag.ends_with(|c: char| c.is_ascii_digit()) {
        return None;
    }
    match letters.as_str() {
        "R" => Some("race"),
        "Q" => Some("qualify"),
        "P" => Some("practice"),
        "WU" | "W" => Some("warmup"),
        _ => None,
    }
}

/// Nom lisible d'un replay : le jeu écrit les octets non ASCII « +~xx » dans le nom du
/// fichier (« Aut+~c3+~b3dromo » pour « Autódromo »). Un nom sans ce code ressort tel quel.
pub fn decode_name(raw: &str) -> String {
    let b = raw.as_bytes();
    let hex = |i: usize| b.get(i).and_then(|c| (*c as char).to_digit(16));
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i..].starts_with(b"+~") {
            if let (Some(h), Some(l)) = (hex(i + 2), hex(i + 3)) {
                out.push((h * 16 + l) as u8);
                i += 4;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    let text = String::from_utf8(out).unwrap_or_else(|_| raw.to_string());
    crate::xml_parser::fix_double_utf8(&text)
}

/// Circuit d'après le nom (tout ce qui précède l'étiquette de séance).
pub fn track_from_name(name: &str) -> String {
    let parts: Vec<&str> = name.split_whitespace().collect();
    if kind_from_name(name).is_some() {
        parts[..parts.len() - 2].join(" ")
    } else {
        name.to_string()
    }
}

/// Type de séance d'une ligne `sessions.session_type` (« Practice1 », « Race »…).
pub fn kind_from_session_type(t: &str) -> &'static str {
    let t = t.to_ascii_lowercase();
    if t.starts_with("race") {
        "race"
    } else if t.starts_with("qual") {
        "qualify"
    } else if t.starts_with("warm") {
        "warmup"
    } else {
        "practice"
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct GameReplay {
    /// Nom du fichier sans extension, accents remis (`decode_name`).
    pub name: String,
    pub file: String,
    pub size: u64,
    /// Fin de l'enregistrement (date du fichier, s depuis 1970).
    pub ended_at: i64,
    /// Début de l'enregistrement d'après le jeu, s'il a répondu.
    pub started_at: Option<i64>,
    pub track: String,
    pub kind: Option<&'static str>,
    /// Identifiant du jeu pour la lecture (`None` si le jeu n'a pas répondu).
    pub game_id: Option<i64>,
    /// Le jeu décrit ce replay (`metadata`). Relevé 2026-12-13 : sans description,
    /// `watch/play` répond 500 et ne charge rien.
    pub game_playable: bool,
    /// Séance de l'app enregistrée au même moment.
    pub session_id: Option<i64>,
    /// Résultat du joueur : séance liée, sinon ce que le replay lui-même contient.
    pub result: Option<ReplayResult>,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct ReplayResult {
    pub position: i64,
    pub class_position: i64,
    pub participants: i64,
    pub car_class: String,
    pub car: String,
    pub car_number: i64,
    pub finish_status: String,
    pub laps: i64,
    /// Lu dans le replay (pas de fichier de résultats) : ni place dans la classe, ni état d'arrivée.
    pub from_replay: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct TempFile {
    pub file: String,
    pub size: u64,
    pub modified_at: i64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct ReplaySettings {
    pub record: Option<bool>,
    pub save_all: Option<bool>,
    pub keep_per_track: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ReplayInventory {
    pub folder: Option<String>,
    pub replays: Vec<GameReplay>,
    /// Enregistrements jamais terminés (`_vcr*.tmp`, plantage ou fermeture forcée).
    pub temp_files: Vec<TempFile>,
    pub total_size: u64,
    pub settings: ReplaySettings,
    /// Le jeu a répondu : les replays peuvent être lus depuis l'app.
    pub game_online: bool,
    /// En piste : le jeu n'est pas interrogé.
    pub driving: bool,
}

fn lmu_root(db: &DbState) -> Option<PathBuf> {
    db::config_get(db, "lmu_path").ok().flatten().filter(|p| !p.trim().is_empty()).map(PathBuf::from)
}

pub(crate) fn settings_json(root: &Path) -> Option<Value> {
    let raw = std::fs::read_to_string(root.join("UserData").join("player").join("Settings.JSON")).ok()?;
    serde_json::from_str(&raw).ok()
}

/// Valeur d'une option de `Settings.JSON`, où qu'elle soit rangée.
fn find_key<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    match v {
        Value::Object(m) => m.get(key).or_else(|| m.values().find_map(|x| find_key(x, key))),
        _ => None,
    }
}

pub fn replay_settings(v: Option<&Value>) -> ReplaySettings {
    let Some(v) = v else { return ReplaySettings::default() };
    let flag = |k: &str| find_key(v, k).and_then(|x| x.as_bool().or_else(|| x.as_i64().map(|n| n != 0)));
    ReplaySettings {
        record: flag("Record Replays"),
        save_all: flag("Save All Replay Sessions"),
        keep_per_track: find_key(v, "Number Track Replays").and_then(Value::as_i64),
    }
}

/// Dossier des replays : réglage du jeu « Custom Replay Folder », sinon `UserData\Replays`.
pub fn replay_folder(root: &Path, settings: Option<&Value>) -> PathBuf {
    let custom = settings
        .and_then(|v| find_key(v, "Custom Replay Folder"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    match custom {
        Some(p) if p.is_dir() => p,
        _ => root.join("UserData").join("Replays"),
    }
}

fn mtime_s(m: &std::fs::Metadata) -> i64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn scan_folder(folder: &Path) -> (Vec<GameReplay>, Vec<TempFile>) {
    let mut replays = Vec::new();
    let mut temps = Vec::new();
    let Ok(rd) = std::fs::read_dir(folder) else { return (replays, temps) };
    for e in rd.flatten() {
        let Ok(meta) = e.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let file = e.file_name().to_string_lossy().to_string();
        let lower = file.to_lowercase();
        if lower.ends_with(".vcr") {
            let name = decode_name(&file[..file.len() - 4]);
            replays.push(GameReplay {
                kind: kind_from_name(&name),
                track: track_from_name(&name),
                name,
                file,
                size: meta.len(),
                ended_at: mtime_s(&meta),
                started_at: None,
                game_id: None,
            game_playable: false,
                session_id: None,
                result: None,
            });
        } else if lower.starts_with("_vcr") && lower.ends_with(".tmp") {
            temps.push(TempFile { file, size: meta.len(), modified_at: mtime_s(&meta) });
        }
    }
    replays.sort_by(|a, b| b.ended_at.cmp(&a.ended_at));
    temps.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    (replays, temps)
}

/// Complète avec la liste du jeu (identifiant de lecture, début) : par nom.
pub fn merge_game_list(replays: &mut [GameReplay], list: &Value) {
    let Some(arr) = list.as_array() else { return };
    for r in arr {
        let Some(name) = r.get("replayName").and_then(Value::as_str) else { continue };
        let name = decode_name(name.trim());
        if let Some(mine) = replays.iter_mut().find(|x| x.name.eq_ignore_ascii_case(&name)) {
            mine.game_id = r.get("id").and_then(Value::as_i64);
            mine.game_playable = r.get("metadata").is_some_and(|m| m.is_object());
            mine.started_at = r.get("timestamp").and_then(Value::as_i64);
        }
    }
}

/// Séance candidate : (id, type de séance, date du fichier de résultats).
pub struct SessionStamp {
    pub id: i64,
    pub kind: &'static str,
    pub xml_mtime: i64,
}

/// Lie chaque replay à la séance dont le fichier de résultats a été écrit au même
/// moment (± `LINK_WINDOW_S`), du même type ; la plus proche l'emporte.
pub fn link_sessions(replays: &mut [GameReplay], sessions: &[SessionStamp]) {
    for r in replays.iter_mut() {
        let best = sessions
            .iter()
            .filter(|s| r.kind.map_or(true, |k| k == s.kind))
            .map(|s| (s, (s.xml_mtime - r.ended_at).abs()))
            .filter(|(_, d)| *d <= LINK_WINDOW_S)
            .min_by_key(|(_, d)| *d);
        r.session_id = best.map(|(s, _)| s.id);
    }
}

/// Résultat du joueur de chaque séance liée.
fn attach_results(db: &DbState, replays: &mut [GameReplay]) -> Result<(), AppError> {
    let conn = db::get_conn(db)?;
    let mut stmt = conn
        .prepare(
            "SELECT r.position, r.class_position, s.participants, r.car_class,
                    CASE WHEN r.unique_car_name <> '' THEN r.unique_car_name ELSE r.car_type END,
                    r.car_number, r.finish_status, r.laps_count
             FROM results r JOIN sessions s ON s.id = r.session_id
             WHERE r.session_id = ?1 AND r.is_player = 1 LIMIT 1",
        )
        .map_err(|e| AppError::Database(format!("replays: {e}")))?;
    for r in replays.iter_mut() {
        let Some(id) = r.session_id else { continue };
        r.result = stmt
            .query_row([id], |row| {
                Ok(ReplayResult {
                    position: row.get(0)?,
                    class_position: row.get(1)?,
                    participants: row.get(2)?,
                    car_class: row.get(3)?,
                    car: row.get(4)?,
                    car_number: row.get(5)?,
                    finish_status: row.get(6)?,
                    laps: row.get(7)?,
                    from_replay: false,
                })
            })
            .ok();
    }
    Ok(())
}

/// Voiture d'un `.VEH` : (nom affiché, classe).
type CarInfo = (String, String);

/// Voitures connues par leur `.VEH` (nom sans extension, en majuscules).
#[derive(Default)]
struct KnownCars {
    exact: HashMap<String, CarInfo>,
    /// Même numéro, même saison, même équipe (« 83_25_AFCO ») : une autre livrée de la
    /// même voiture. `None` quand deux voitures différentes portent ce préfixe.
    family: HashMap<String, Option<CarInfo>>,
}

/// « 83_25_AFCODD58D0A5 » → « 83_25_AFCO » (les 8 derniers caractères identifient la livrée).
fn car_family(veh: &str) -> Option<&str> {
    let cut = veh.len().checked_sub(8)?;
    let (head, id) = (veh.get(..cut)?, veh.get(cut..)?);
    (head.len() >= 6 && head.contains('_') && id.chars().all(|c| c.is_ascii_hexdigit())).then_some(head)
}

impl KnownCars {
    fn add(&mut self, veh: &str, car: CarInfo) {
        let veh = veh.to_ascii_uppercase();
        if car.0.is_empty() || self.exact.contains_key(&veh) {
            return;
        }
        if let Some(f) = car_family(&veh) {
            self.family
                .entry(f.to_string())
                .and_modify(|c| {
                    if c.as_ref() != Some(&car) {
                        *c = None;
                    }
                })
                .or_insert_with(|| Some(car.clone()));
        }
        self.exact.insert(veh, car);
    }

    fn find(&self, veh: &str) -> Option<CarInfo> {
        let veh = veh.to_ascii_uppercase();
        self.exact.get(&veh).cloned().or_else(|| self.family.get(car_family(&veh)?)?.clone())
    }
}

/// Voitures du catalogue du jeu, gardées pour les lire aussi jeu fermé.
const CARS_FILE: &str = "replay-cars.json";

fn known_cars(db: &DbState, data_dir: Option<&Path>) -> Result<KnownCars, AppError> {
    let mut known = KnownCars::default();
    let conn = db::get_conn(db)?;
    let mut stmt = conn
        .prepare(
            "SELECT DISTINCT veh_file, CASE WHEN unique_car_name <> '' THEN unique_car_name ELSE car_type END, car_class
             FROM results WHERE veh_file <> '' ORDER BY id DESC",
        )
        .map_err(|e| AppError::Database(format!("replays: {e}")))?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))
        .map_err(|e| AppError::Database(format!("replays: {e}")))?;
    for (file, car, class) in rows.flatten() {
        if let Some(veh) = veh_stem(&file) {
            known.add(&veh, (car, class));
        }
    }
    let saved: HashMap<String, CarInfo> = data_dir
        .and_then(|d| std::fs::read_to_string(d.join(CARS_FILE)).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    for (veh, car) in saved {
        known.add(&veh, car);
    }
    Ok(known)
}

/// Demande au jeu ses voitures et les garde sur le disque.
fn learn_cars_from_game(known: &mut KnownCars, data_dir: Option<&Path>) {
    let Some(catalog) = game_catalog() else { return };
    let cars: HashMap<String, CarInfo> = catalog
        .into_iter()
        .filter(|c| !c.category.is_empty())
        .filter_map(|c| {
            let model = c.labels.first()?;
            Some((c.veh.to_ascii_uppercase(), (crate::models::compute_unique_car_name(model, &c.category), c.class)))
        })
        .collect();
    for (veh, car) in &cars {
        known.add(veh, car.clone());
    }
    if let (Some(dir), Ok(json)) = (data_dir, serde_json::to_string(&cars)) {
        // Simple confort hors ligne : un échec d'écriture n'empêche rien.
        let _ = std::fs::write(dir.join(CARS_FILE), json);
    }
}

/// Contenu déjà lu, par fichier (taille et date) : la page se relit toutes les 10 s.
type Contents = HashMap<PathBuf, (u64, i64, Option<VcrInfo>)>;
static CONTENTS: Mutex<Option<Contents>> = Mutex::new(None);

fn contents(path: &Path, size: u64, date: i64) -> Option<VcrInfo> {
    if let Some((s, d, info)) = CONTENTS.lock().ok().and_then(|g| g.as_ref()?.get(path).cloned()) {
        if (s, d) == (size, date) {
            return info;
        }
    }
    let info = vcr::read(path);
    if let Ok(mut g) = CONTENTS.lock() {
        g.get_or_insert_with(HashMap::new).insert(path.to_path_buf(), (size, date, info.clone()));
    }
    info
}

/// Résultat tiré du replay. La position n'est donnée qu'en course et en qualification :
/// en essais, les pilotes partis sortent du classement (relevé : 3 erreurs sur 5).
fn result_from_contents(info: &VcrInfo, player: &str, kind: Option<&str>, car: Option<CarInfo>) -> Option<ReplayResult> {
    let me = info.car_of(player)?;
    let ranked = matches!(kind, Some("race" | "qualify"));
    let position = if ranked { info.position_of(me.slot).unwrap_or(0) } else { 0 };
    let (car, car_class) = car.unwrap_or_default();
    Some(ReplayResult {
        position: position as i64,
        participants: if position > 0 { info.order.len() as i64 } else { 0 },
        car_class,
        car,
        car_number: me.number.parse().unwrap_or(0),
        from_replay: true,
        ..Default::default()
    })
}

/// Complète les replays sans séance avec ce que leur fichier contient.
fn attach_contents(db: &DbState, folder: &Path, data_dir: Option<&Path>, replays: &mut [GameReplay], game_online: bool) -> Result<(), AppError> {
    let player = db::config_get(db, "player_name")?.unwrap_or_default();
    if player.trim().is_empty() || replays.iter().all(|r| r.result.is_some()) {
        return Ok(());
    }
    let mut known = known_cars(db, data_dir)?;
    let found: Vec<(usize, VcrInfo)> = replays
        .iter()
        .enumerate()
        .filter(|(_, r)| r.result.is_none())
        .filter_map(|(i, r)| Some((i, contents(&folder.join(&r.file), r.size, r.ended_at)?)))
        .collect();
    let unknown = |k: &KnownCars| found.iter().any(|(_, v)| v.car_of(&player).is_some_and(|c| k.find(&c.veh).is_none()));
    if game_online && unknown(&known) {
        learn_cars_from_game(&mut known, data_dir);
    }
    for (i, info) in &found {
        let car = info.car_of(&player).and_then(|c| known.find(&c.veh));
        replays[*i].result = result_from_contents(info, &player, replays[*i].kind, car);
    }
    Ok(())
}

fn session_stamps(db: &DbState, from: i64, to: i64) -> Result<Vec<SessionStamp>, AppError> {
    let conn = db::get_conn(db)?;
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.session_type, x.mtime FROM sessions s JOIN xml_index x ON x.id = s.xml_id
             WHERE x.mtime BETWEEN ?1 AND ?2",
        )
        .map_err(|e| AppError::Database(format!("replays: {e}")))?;
    let rows = stmt
        .query_map([from - LINK_WINDOW_S, to + LINK_WINDOW_S], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?, row.get::<_, i64>(2)?))
        })
        .map_err(|e| AppError::Database(format!("replays: {e}")))?;
    Ok(rows
        .flatten()
        .map(|(id, t, m)| SessionStamp { id, kind: kind_from_session_type(&t), xml_mtime: m })
        .collect())
}

/// `data_dir` : lire aussi le contenu des replays sans séance (page des replays).
fn inventory(db: &DbState, ask_game: bool, data_dir: Option<&Path>) -> Result<ReplayInventory, AppError> {
    let root = lmu_root(db);
    let settings = root.as_deref().and_then(settings_json);
    let folder = root.as_deref().map(|r| replay_folder(r, settings.as_ref()));
    let (mut replays, temp_files) = folder.as_deref().map(scan_folder).unwrap_or_default();
    let mut game_online = false;
    let driving = require_not_driving().is_err();
    if may_ask_list(ask_game, driving, lmu_rest::page_read_allowed_now()) {
        if let Ok(list) = get_json(ROUTE_LIST, Duration::from_secs(8)) {
            merge_game_list(&mut replays, &list);
            game_online = true;
        }
    }
    if let (Some(min), Some(max)) = (replays.iter().map(|r| r.ended_at).min(), replays.iter().map(|r| r.ended_at).max()) {
        let stamps = session_stamps(db, min, max)?;
        link_sessions(&mut replays, &stamps);
        attach_results(db, &mut replays)?;
        // En piste, pas de lecture de fichiers : la page attend le retour au garage.
        if let (Some(f), Some(_), false) = (folder.as_deref(), data_dir, driving) {
            attach_contents(db, f, data_dir, &mut replays, game_online)?;
        }
    }
    let total_size = replays.iter().map(|r| r.size).sum::<u64>() + temp_files.iter().map(|t| t.size).sum::<u64>();
    Ok(ReplayInventory {
        folder: folder.map(|f| f.to_string_lossy().to_string()),
        replays,
        temp_files,
        total_size,
        settings: replay_settings(settings.as_ref()),
        game_online,
        driving,
    })
}

/// Inventaire des replays du jeu. `ask_game` : demander aussi au jeu ses
/// identifiants de lecture (jamais en roulant, ni juste après son lancement).
#[tauri::command]
pub async fn game_replays(ask_game: bool, app: AppHandle) -> Result<ReplayInventory, AppError> {
    let dir = app.path().app_data_dir().map_err(|e| AppError::Internal(format!("replays: {e}")))?;
    blocking(move || inventory(&app.state::<DbState>(), ask_game, Some(&dir))).await
}

/// Le replay d'une séance de l'app, s'il existe encore.
#[tauri::command]
pub async fn game_replay_for_session(session_id: i64, app: AppHandle) -> Result<Option<GameReplay>, AppError> {
    blocking(move || {
        let found = inventory(&app.state::<DbState>(), true, None)?.replays.into_iter().find(|r| r.session_id == Some(session_id));
        Ok(found)
    })
    .await
}

/// Envoie des replays (ou des enregistrements inachevés) à la Corbeille.
/// Seulement des `.Vcr` / `_vcr*.tmp` du dossier des replays, par nom de fichier.
#[tauri::command]
pub async fn game_replays_trash(files: Vec<String>, app: AppHandle) -> Result<u32, AppError> {
    blocking(move || {
        let root = lmu_root(&app.state::<DbState>()).ok_or_else(|| code("no_folder"))?;
        let settings = settings_json(&root);
        let folder = replay_folder(&root, settings.as_ref());
        let mut n = 0;
        for f in files {
            if !trashable_name(&f) {
                return Err(code("bad_name"));
            }
            let p = folder.join(&f);
            if p.is_file() {
                super::setups::move_to_trash(&p)?;
                n += 1;
            }
        }
        Ok(n)
    })
    .await
}

/// Nom de fichier simple, `.Vcr` ou `_vcr*.tmp`, sans chemin.
pub fn trashable_name(f: &str) -> bool {
    let l = f.to_lowercase();
    !f.is_empty()
        && !f.contains(['/', '\\', ':'])
        && !f.contains("..")
        && (l.ends_with(".vcr") || (l.starts_with("_vcr") && l.ends_with(".tmp")))
}

// ── Lecture et régie ───────────────────────────────────────────────────────

/// Charge un replay dans le jeu (réponse immédiate ; prêt ~35 s plus tard).
#[tauri::command]
pub async fn game_replay_play(game_id: i64) -> Result<(), AppError> {
    require_not_driving()?;
    // Relevé 2026-12-13 : un second `watch/play` pendant un replay est ignoré.
    if lmu_rest::replay_playback() {
        return Err(code("replay_open"));
    }
    if game_id < 0 {
        return Err(code("bad_id"));
    }
    blocking(move || {
        // Jeu lancé depuis moins d'une minute, ou en chargement : rien ne lui est envoyé.
        if !wait_until(lmu_rest::page_read_allowed_now, PLAY_READY_WAIT, Duration::from_millis(500)) {
            return Err(code("no_response"));
        }
        let resp = client(Duration::from_secs(60))?
            .get(format!("{}{ROUTE_PLAY}{game_id}", base()))
            .send()
            .map_err(|_| code("no_response"))?;
        match resp.status().as_u16() {
            200..=299 => Ok(()),
            // Relevé : un replay que le jeu ne décrit pas (`metadata` nul) → 500.
            500 => Err(code("unplayable")),
            _ => Err(code("refused")),
        }
    })
    .await
}

fn read_nav() -> Option<lmu_rest::GameNav> {
    match lmu_rest::parse_navigation(&get_json(ROUTE_NAV, Duration::from_secs(4)).ok()?) {
        Ok(lmu_rest::Parsed::Data(n)) => Some(n),
        _ => None,
    }
}

/// Retour au menu principal terminé : le replay suivant peut être demandé.
fn back_to_menu(n: &lmu_rest::GameNav) -> bool {
    !n.replay && n.loading != Some(true) && n.screen == lmu_rest::GameScreen::MainMenu
}

/// Quitte le replay à l'écran pour en ouvrir un autre (le jeu ignore un second
/// `watch/play`). Relevé 2026-12-16 : menu principal de retour en 6 s environ.
/// L'écran est relu juste avant : rien n'est envoyé si ce n'est pas un replay.
#[tauri::command]
pub async fn game_replay_quit() -> Result<(), AppError> {
    blocking(|| {
        let nav = read_nav().ok_or_else(|| code("no_response"))?;
        if !nav.replay {
            return require_not_driving();
        }
        // Pas de sortie pendant un chargement.
        if nav.loading == Some(true) {
            return Err(code("replay_open"));
        }
        let resp = client(Duration::from_secs(10))?
            .post(format!("{}{ROUTE_QUIT}", base()))
            .header("Content-Length", "0")
            .send()
            .map_err(|_| code("no_response"))?;
        if !resp.status().is_success() {
            return Err(code("replay_open"));
        }
        let end = std::time::Instant::now() + Duration::from_secs(45);
        let mut steady = 0;
        while std::time::Instant::now() < end {
            std::thread::sleep(Duration::from_millis(700));
            steady = if read_nav().is_some_and(|n| back_to_menu(&n)) { steady + 1 } else { 0 };
            if steady >= 2 {
                lmu_rest::replay_left();
                return Ok(());
            }
        }
        Err(code("replay_open"))
    })
    .await
}

/// Part des pilotes à l'écran présents dans un replay (0 à 1).
pub fn driver_share(on_screen: &[ReplayCar], info: &VcrInfo) -> f64 {
    if on_screen.is_empty() {
        return 0.0;
    }
    on_screen.iter().filter(|c| info.car_of(&c.driver).is_some()).count() as f64 / on_screen.len() as f64
}

/// Relevé 2026-12-16 : 94 % pour le bon replay, 6 % pour le suivant sur 190.
const SAME_DRIVERS: f64 = 0.8;

/// Ce replay est-il à l'écran du jeu, qui ne dit pas lequel il lit ? On compare les
/// pilotes. `yes`, `no`, `maybe` (un autre replay du même circuit et du même type a le
/// même plateau), `unknown` (fichier illisible).
#[tauri::command]
pub async fn game_replay_on_screen(file: String, app: AppHandle) -> Result<String, AppError> {
    require_replay()?;
    blocking(move || {
        let root = lmu_root(&app.state::<DbState>()).ok_or_else(|| code("no_folder"))?;
        let folder = replay_folder(&root, settings_json(&root).as_ref());
        let (replays, _) = scan_folder(&folder);
        let cars = parse_cars(&get_json(ROUTE_STANDINGS, Duration::from_secs(6))?);
        let share = |r: &GameReplay| contents(&folder.join(&r.file), r.size, r.ended_at).map(|i| driver_share(&cars, &i));
        let Some(wanted) = replays.iter().find(|r| r.file == file) else {
            return Ok("unknown".to_string());
        };
        let answer = match share(wanted) {
            _ if cars.is_empty() => "unknown",
            None => "unknown",
            Some(s) if s < SAME_DRIVERS => "no",
            Some(_) => {
                let twin = replays
                    .iter()
                    .filter(|r| r.file != file && r.track == wanted.track && r.kind == wanted.kind)
                    .any(|r| share(r).is_some_and(|s| s >= SAME_DRIVERS));
                if twin { "maybe" } else { "yes" }
            }
        };
        Ok(answer.to_string())
    })
    .await
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct ReplayStatus {
    /// Un replay est à l'écran du jeu.
    pub playing: bool,
    /// Le jeu le dit prêt (`replay/isActive`).
    pub active: bool,
    pub focus_slot: Option<i64>,
    pub camera_name: Option<String>,
    pub camera_group: Option<String>,
    /// Circuit et séance réellement chargés (`sessionInfo`), pour vérifier que le
    /// jeu a ouvert le bon replay (relevé : `play/{id}` en a ouvert un autre).
    pub track: Option<String>,
    pub session: Option<String>,
}

/// Le jeu a fini de charger : `isActive` peut répondre `true` alors que l'état
/// est encore `GSTATE_INIT` (relevé 2026-12-13).
pub fn ready_state(is_active: &str, game_state: &str) -> bool {
    is_active.trim() == "true" && !game_state.is_empty() && game_state != "GSTATE_INIT"
}

/// État de la régie (rien n'est demandé au jeu hors replay).
#[tauri::command]
pub async fn game_replay_status() -> Result<ReplayStatus, AppError> {
    if !lmu_rest::replay_playback() {
        return Ok(ReplayStatus::default());
    }
    blocking(|| {
        let t = Duration::from_secs(4);
        let is_active = get_text(ROUTE_ACTIVE, t).unwrap_or_default();
        let nav = get_json(ROUTE_NAV, t).ok();
        let game_state = nav
            .as_ref()
            .and_then(|n| n.pointer("/state/gameState"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let active = ready_state(&is_active, &game_state);
        let info = if active { get_json(ROUTE_SESSION_INFO, t).ok() } else { None };
        let info_text = |k: &str| info.as_ref().and_then(|i| i.get(k)).and_then(Value::as_str).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let focus_slot = get_text(ROUTE_FOCUS, t).ok().and_then(|s| s.trim().parse::<i64>().ok());
        let cam = get_json(ROUTE_CAMERA_INFO, t).ok();
        let text = |k: &str| cam.as_ref().and_then(|c| c.get(k)).and_then(Value::as_str).map(str::to_string);
        Ok(ReplayStatus {
            playing: true,
            active,
            focus_slot,
            camera_name: text("cameraName"),
            camera_group: text("currentCameraGroup"),
            track: info_text("trackName"),
            session: info_text("session"),
        })
    })
    .await
}

#[derive(Debug, Clone, Serialize)]
pub struct ReplayCar {
    pub slot: i64,
    pub driver: String,
    pub number: String,
    pub class: String,
    pub vehicle: String,
    pub position: i64,
}

pub fn parse_cars(v: &Value) -> Vec<ReplayCar> {
    let mut out: Vec<ReplayCar> = v
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let t = |k: &str| s.get(k).and_then(Value::as_str).unwrap_or("").trim().to_string();
                    Some(ReplayCar {
                        slot: s.get("slotID")?.as_i64()?,
                        driver: t("driverName"),
                        number: t("carNumber"),
                        class: t("carClass"),
                        vehicle: t("vehicleName"),
                        position: s.get("position").and_then(Value::as_i64).unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by_key(|c| if c.position > 0 { c.position } else { i64::MAX });
    out
}

/// Voitures du replay à l'écran (numéro de voiture du jeu pour la suivre).
#[tauri::command]
pub async fn game_replay_cars() -> Result<Vec<ReplayCar>, AppError> {
    require_replay()?;
    blocking(|| Ok(parse_cars(&get_json(ROUTE_STANDINGS, Duration::from_secs(6))?))).await
}

#[derive(Debug, Clone, Serialize)]
pub struct ReplayIncident {
    pub et: f64,
    pub driver: String,
    pub with: String,
}

pub fn parse_incidents(v: &Value) -> Vec<ReplayIncident> {
    v.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|i| {
                    Some(ReplayIncident {
                        et: i.get("et")?.as_f64()?,
                        driver: i.get("player").and_then(Value::as_str).unwrap_or("").to_string(),
                        with: i.get("contactWith").and_then(Value::as_str).unwrap_or("").to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Contacts relevés par le jeu dans le replay à l'écran.
#[tauri::command]
pub async fn game_replay_incidents() -> Result<Vec<ReplayIncident>, AppError> {
    require_replay()?;
    blocking(|| Ok(parse_incidents(&get_json(ROUTE_INCIDENTS, Duration::from_secs(8))?))).await
}

fn seek_path(seconds: f64) -> Result<String, AppError> {
    if !seconds.is_finite() || seconds < 0.0 || seconds > 200_000.0 {
        return Err(code("bad_time"));
    }
    Ok(format!("{ROUTE_TIME}{}", (seconds * 100.0).round() / 100.0))
}

/// Saute au temps de séance `seconds` (borné par le jeu à la fin du replay).
#[tauri::command]
pub async fn game_replay_seek(seconds: f64) -> Result<(), AppError> {
    require_replay()?;
    let path = seek_path(seconds)?;
    blocking(move || put(&path)).await
}

/// Suit la voiture `slot`.
#[tauri::command]
pub async fn game_replay_focus(slot: i64) -> Result<(), AppError> {
    require_replay()?;
    if !(0..=255).contains(&slot) {
        return Err(code("bad_slot"));
    }
    blocking(move || put(&format!("{ROUTE_FOCUS}/{slot}"))).await
}

/// Commande de lecture (liste fermée `COMMANDS`).
#[tauri::command]
pub async fn game_replay_command(command: String) -> Result<(), AppError> {
    require_replay()?;
    if !COMMANDS.contains(&command.as_str()) {
        return Err(code("bad_command"));
    }
    blocking(move || put(&format!("{ROUTE_COMMAND}{command}"))).await
}

/// Caméra suivante (`direction` 1) ou précédente (-1) d'un groupe.
#[tauri::command]
pub async fn game_replay_camera(group: String, direction: i64) -> Result<(), AppError> {
    require_replay()?;
    if !CAMERA_GROUPS.contains(&group.as_str()) || !(direction == 1 || direction == -1) {
        return Err(code("bad_camera"));
    }
    blocking(move || {
        // Relevé 2026-12-13 : `setCamera` demandé depuis la vue cockpit d'un replay qui
        // vient de s'ouvrir (`currentCameraGroup` = `Driving`, `cameraName` vide) a fait
        // planter le jeu (Fatal Error 11). Depuis les caméras TV, il marchait.
        let info = get_json(ROUTE_CAMERA_INFO, Duration::from_secs(4))?;
        if !camera_switch_safe(&info) {
            return Err(code("camera_unsafe"));
        }
        let resp = client(Duration::from_secs(10))?
            .post(format!("{}{ROUTE_CAMERA_SET}", base()))
            .json(&serde_json::json!({ "cameraGroup": group, "direction": direction }))
            .send()
            .map_err(|_| code("no_response"))?;
        if resp.status().is_success() {
            Ok(())
        } else {
            Err(code("refused"))
        }
    })
    .await
}

/// Changer de caméra sans risque : seulement depuis une caméra nommée (relevé du plantage).
pub fn camera_switch_safe(info: &Value) -> bool {
    info.get("cameraName").and_then(Value::as_str).is_some_and(|n| !n.trim().is_empty())
}

/// « Montre-moi ce moment » : saut, voiture suivie, puis lecture. Le saut vient
/// d'abord (il ramène la caméra), la voiture ensuite.
#[tauri::command]
pub async fn game_replay_show(seconds: f64, slot: Option<i64>) -> Result<(), AppError> {
    require_replay()?;
    let path = seek_path(seconds)?;
    if slot.is_some_and(|s| !(0..=255).contains(&s)) {
        return Err(code("bad_slot"));
    }
    blocking(move || {
        put(&path)?;
        if let Some(s) = slot {
            std::thread::sleep(Duration::from_millis(250));
            put(&format!("{ROUTE_FOCUS}/{s}"))?;
        }
        put(&format!("{ROUTE_COMMAND}VCRCOMMAND_PLAY"))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_game_list_waits_for_the_launch_delay() {
        assert!(may_ask_list(true, false, true), "menus ou replay à l'écran");
        assert!(!may_ask_list(true, false, false), "jeu tout juste lancé, ou en chargement");
        assert!(!may_ask_list(true, true, true), "jamais en roulant");
        assert!(!may_ask_list(false, false, true));
    }

    #[test]
    fn opening_a_replay_waits_then_gives_up() {
        let step = Duration::from_millis(1);
        let calls = std::cell::Cell::new(0);
        let third = || {
            calls.set(calls.get() + 1);
            calls.get() >= 3
        };
        assert!(wait_until(third, Duration::from_secs(5), step), "chargement qui se termine");
        assert!(!wait_until(|| false, Duration::from_millis(5), step), "jeu tout juste lancé");
    }

    #[test]
    fn kind_and_track_from_the_game_names() {
        assert_eq!(kind_from_name("Watkins Glen International R1 3"), Some("race"));
        assert_eq!(kind_from_name("Paul Ricard - ELMS Q1 2"), Some("qualify"));
        assert_eq!(kind_from_name("Spa WU1 1"), Some("warmup"));
        assert_eq!(kind_from_name("Monza P2 1"), Some("practice"));
        assert_eq!(kind_from_name("Mon replay"), None);
        assert_eq!(track_from_name("Paul Ricard - ELMS Q1 2"), "Paul Ricard - ELMS");
        assert_eq!(track_from_name("Mon replay"), "Mon replay");
        assert_eq!(kind_from_session_type("Practice1"), "practice");
        assert_eq!(kind_from_session_type("Qualify"), "qualify");
        assert_eq!(kind_from_session_type("Race"), "race");
    }

    fn replay(name: &str, ended_at: i64) -> GameReplay {
        GameReplay {
            kind: kind_from_name(name),
            track: track_from_name(name),
            name: name.into(),
            file: format!("{name}.Vcr"),
            size: 1,
            ended_at,
            started_at: None,
            game_id: None,
            game_playable: false,
            session_id: None,
            result: None,
        }
    }

    #[test]
    fn replays_link_to_the_results_file_written_at_the_same_time() {
        // Relevé du 2026-12-13 : `.Vcr` et `.xml` à la même seconde.
        let mut r = vec![replay("Watkins Glen International R1 3", 1_000_000), replay("Watkins Glen International Q1 1", 999_000)];
        let s = vec![
            SessionStamp { id: 1165, kind: "race", xml_mtime: 1_000_000 },
            SessionStamp { id: 1164, kind: "race", xml_mtime: 999_935 },
            SessionStamp { id: 1162, kind: "qualify", xml_mtime: 999_001 },
            SessionStamp { id: 9, kind: "race", xml_mtime: 999_000 },
        ];
        link_sessions(&mut r, &s);
        assert_eq!(r[0].session_id, Some(1165));
        assert_eq!(r[1].session_id, Some(1162), "même type de séance, pas la course à la même seconde");
        let mut far = vec![replay("X R1 1", 2_000_000)];
        link_sessions(&mut far, &s);
        assert_eq!(far[0].session_id, None);
    }

    #[test]
    fn game_list_gives_play_ids_by_name() {
        let mut r = vec![replay("Watkins Glen International R1 3", 1)];
        let list = serde_json::json!([{ "id": 0, "replayName": "Watkins Glen International R1 3", "timestamp": 1797183151, "metadata": null }]);
        merge_game_list(&mut r, &list);
        assert_eq!((r[0].game_id, r[0].started_at), (Some(0), Some(1797183151)));
        assert!(!r[0].game_playable, "sans description du jeu : non lisible (500)");
        let list = serde_json::json!([{ "id": 4, "replayName": "Watkins Glen International R1 3", "metadata": { "session": "RACE" } }]);
        merge_game_list(&mut r, &list);
        assert!(r[0].game_playable);
    }

    #[test]
    fn accents_written_as_bytes_in_the_file_name_are_restored() {
        // Relevé du 2026-12-15 (Interlagos).
        let name = decode_name("Aut+~c3+~b3dromo Jos+~c3+~a9 Carlos Pace Q1 2");
        assert_eq!(name, "Autódromo José Carlos Pace Q1 2");
        assert_eq!(track_from_name(&name), "Autódromo José Carlos Pace");
        for same in ["Paul Ricard - ELMS Q1 2", "Essai +~zz", "fin +~c", "+~ff seul"] {
            assert_eq!(decode_name(same), same);
        }
        for game in ["Aut+~c3+~b3dromo Jos+~c3+~a9 Carlos Pace Q1 2", "Autódromo José Carlos Pace Q1 2"] {
            let mut r = vec![replay(&name, 1)];
            merge_game_list(&mut r, &serde_json::json!([{ "id": 7, "replayName": game, "metadata": {} }]));
            assert_eq!(r[0].game_id, Some(7), "lisible quel que soit le nom donné par le jeu");
        }
    }

    #[test]
    fn a_replay_without_results_gives_car_and_position() {
        let car = |slot, driver: &str, veh: &str| vcr::VcrCar { slot, driver: driver.into(), veh: veh.into(), number: "83".into() };
        let info = VcrInfo { cars: vec![car(0, "Cris Tof", "83_25_AFCODD58D0A5"), car(5, "Autre", "8_26_TOYOT63257480")], order: vec![5, 0] };
        let mut known = KnownCars::default();
        known.add("83_25_AFCO11111111", ("Ferrari 499P".into(), "Hyper".into()));
        known.add("12_26_WRT_11111111", ("BMW M4 LMGT3".into(), "GT3".into()));
        known.add("12_26_WRT_22222222", ("BMW M Hybrid V8".into(), "Hyper".into()));
        assert_eq!(known.find("83_25_afcodd58d0a5").unwrap().0, "Ferrari 499P", "autre livrée de la même voiture");
        assert_eq!(known.find("12_26_WRT_11111111").unwrap().0, "BMW M4 LMGT3");
        assert!(known.find("12_26_WRT_33333333").is_none(), "deux voitures possibles : on ne devine pas");
        assert!(known.find("992S_PC").is_none());

        let get = |kind| result_from_contents(&info, "Cris Tof", Some(kind), known.find("83_25_AFCODD58D0A5")).unwrap();
        let r = get("race");
        assert_eq!((r.position, r.participants, r.car.as_str(), r.car_class.as_str(), r.car_number), (2, 2, "Ferrari 499P", "Hyper", 83));
        assert!(r.from_replay && r.class_position == 0 && r.finish_status.is_empty());
        assert_eq!(get("practice").position, 0, "essais : position non fiable");
        assert!(result_from_contents(&info, "Inconnu", Some("race"), None).is_none());
    }

    /// Contre les vrais fichiers : `LMU_REPLAYS=… cargo test --lib live_replay_contents -- --ignored --nocapture`.
    #[test]
    #[ignore = "nécessite des replays du jeu"]
    fn live_replay_contents() {
        let dir = PathBuf::from(std::env::var("LMU_REPLAYS").unwrap());
        let player = std::env::var("LMU_PLAYER").unwrap();
        let t = std::time::Instant::now();
        let (all, _) = scan_folder(&dir);
        for r in &all {
            let res = vcr::read(&dir.join(&r.file)).and_then(|i| result_from_contents(&i, &player, r.kind, None));
            println!("{}|{:?}", r.file, res.map(|x| (x.position, x.participants, x.car_number)));
        }
        println!("{} replays, {:?}", all.len(), t.elapsed());
    }

    #[test]
    fn the_replay_on_screen_is_known_by_its_drivers() {
        let on = |names: &[&str]| {
            let v: Vec<Value> = names.iter().enumerate().map(|(i, n)| serde_json::json!({ "slotID": i, "driverName": n })).collect();
            parse_cars(&Value::Array(v))
        };
        let car = |d: &str| vcr::VcrCar { slot: 0, driver: d.into(), veh: String::new(), number: String::new() };
        let info = VcrInfo { cars: ["A A", "B B", "C C", "D D", "E E"].map(car).to_vec(), order: vec![] };
        assert!(driver_share(&on(&["a a", "B B", "C C", "D D", "X X"]), &info) >= SAME_DRIVERS);
        assert!(driver_share(&on(&["A A", "X X", "Y Y"]), &info) < SAME_DRIVERS);
        assert_eq!(driver_share(&[], &info), 0.0);
    }

    #[test]
    fn the_next_replay_waits_for_the_main_menu() {
        let nav = |mode: &str, screen: &str, loading: bool| {
            let v = serde_json::json!({ "state": { "settingMode": mode, "navigationState": screen }, "loadingStatus": { "loading": loading } });
            match lmu_rest::parse_navigation(&v) {
                Ok(lmu_rest::Parsed::Data(n)) => n,
                _ => panic!(),
            }
        };
        assert!(back_to_menu(&nav("SETTING_GRANDPRIX", "NAV_MAIN_MENU", false)));
        assert!(!back_to_menu(&nav("SETTING_GRANDPRIX", "NAV_MAIN_MENU", true)));
        assert!(!back_to_menu(&nav("SETTING_REPLAY_PLAYBACK", "NAV_EVENT", false)));
        assert!(!back_to_menu(&nav("SETTING_GRANDPRIX", "NAV_EVENT", false)));
    }

    #[test]
    fn only_replay_files_can_be_trashed() {
        assert!(trashable_name("Watkins Glen International R1 3.Vcr"));
        assert!(trashable_name("_vcr2875524080.tmp"));
        assert!(!trashable_name("..\\Settings.JSON"));
        assert!(!trashable_name("a/b.Vcr"));
        assert!(!trashable_name("notes.txt"));
        assert!(!trashable_name("C:x.Vcr"));
    }

    #[test]
    fn replay_settings_and_folder_from_the_game_options() {
        let v = serde_json::json!({ "Game Options": { "Record Replays": true, "Save All Replay Sessions": true, "Number Track Replays": 5, "Custom Replay Folder": "" } });
        let s = replay_settings(Some(&v));
        assert_eq!((s.record, s.save_all, s.keep_per_track), (Some(true), Some(true), Some(5)));
        let root = Path::new("C:/LMU");
        assert_eq!(replay_folder(root, Some(&v)), root.join("UserData").join("Replays"));
    }

    #[test]
    fn no_camera_switch_from_an_unnamed_camera() {
        assert!(!camera_switch_safe(&serde_json::json!({ "cameraName": "", "currentCameraGroup": "Driving" })), "plantage relevé");
        assert!(!camera_switch_safe(&serde_json::json!({})));
        assert!(camera_switch_safe(&serde_json::json!({ "cameraName": "TRACKING003", "currentCameraGroup": "TracksideCycle" })));
    }

    #[test]
    fn ready_only_once_the_game_has_left_init() {
        assert!(!ready_state("true", "GSTATE_INIT"));
        assert!(!ready_state("Cannot check replay status when not in a session", "GSTATE_DYN"));
        assert!(!ready_state("true", ""));
        assert!(ready_state("true", "GSTATE_DYN"));
    }

    #[test]
    fn cars_incidents_and_seek_bounds() {
        let cars = parse_cars(&serde_json::json!([
            { "slotID": 3, "driverName": "Mike Conway", "carNumber": "7", "carClass": "Hypercar", "vehicleName": "Toyota", "position": 4 },
            { "slotID": 0, "driverName": "Cris Tof", "carNumber": "35", "carClass": "Hypercar", "vehicleName": "Alpine", "position": 1 }
        ]));
        assert_eq!((cars[0].slot, cars[1].slot), (0, 3), "rangées par position");
        let inc = parse_incidents(&serde_json::json!([{ "contactWith": "Immovable", "et": 26.2, "player": "Cris Tof" }]));
        assert_eq!((inc[0].et, inc[0].driver.as_str()), (26.2, "Cris Tof"));
        assert_eq!(seek_path(26.204).unwrap(), "/rest/watch/replaytime/26.2");
        assert!(seek_path(-1.0).is_err() && seek_path(f64::NAN).is_err());
    }
}

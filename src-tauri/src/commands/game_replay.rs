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

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};

use super::lmu_rest::{self, loopback_base, LMU_REST_PORT};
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
    /// Nom du fichier sans extension (= `replayName` du jeu).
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
    /// Résultat du joueur dans la séance liée (classement, classe, voiture).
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
            let name = file[..file.len() - 4].to_string();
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
        if let Some(mine) = replays.iter_mut().find(|x| x.name.eq_ignore_ascii_case(name.trim())) {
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
                })
            })
            .ok();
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

fn inventory(db: &DbState, ask_game: bool) -> Result<ReplayInventory, AppError> {
    let root = lmu_root(db);
    let settings = root.as_deref().and_then(settings_json);
    let folder = root.as_deref().map(|r| replay_folder(r, settings.as_ref()));
    let (mut replays, temp_files) = folder.as_deref().map(scan_folder).unwrap_or_default();
    let mut game_online = false;
    if ask_game && require_not_driving().is_ok() {
        if let Ok(list) = get_json(ROUTE_LIST, Duration::from_secs(8)) {
            merge_game_list(&mut replays, &list);
            game_online = true;
        }
    }
    if let (Some(min), Some(max)) = (replays.iter().map(|r| r.ended_at).min(), replays.iter().map(|r| r.ended_at).max()) {
        let stamps = session_stamps(db, min, max)?;
        link_sessions(&mut replays, &stamps);
        attach_results(db, &mut replays)?;
    }
    let total_size = replays.iter().map(|r| r.size).sum::<u64>() + temp_files.iter().map(|t| t.size).sum::<u64>();
    Ok(ReplayInventory {
        folder: folder.map(|f| f.to_string_lossy().to_string()),
        replays,
        temp_files,
        total_size,
        settings: replay_settings(settings.as_ref()),
        game_online,
    })
}

/// Inventaire des replays du jeu. `ask_game` : demander aussi au jeu ses
/// identifiants de lecture (jamais en roulant).
#[tauri::command]
pub async fn game_replays(ask_game: bool, app: AppHandle) -> Result<ReplayInventory, AppError> {
    blocking(move || inventory(&app.state::<DbState>(), ask_game)).await
}

/// Le replay d'une séance de l'app, s'il existe encore.
#[tauri::command]
pub async fn game_replay_for_session(session_id: i64, app: AppHandle) -> Result<Option<GameReplay>, AppError> {
    blocking(move || {
        let found = inventory(&app.state::<DbState>(), true)?.replays.into_iter().find(|r| r.session_id == Some(session_id));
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

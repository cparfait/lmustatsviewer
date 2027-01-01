//! Lecture de la télémétrie post-session LMU (fichiers `.duckdb`).
//!
//! Le jeu écrit nativement un fichier DuckDB par session dans
//! `<lmu_path>/UserData/Telemetry/` quand « Telemetry Recording » est activé
//! (Settings → Controls → Gameplay). Aucun parsing binaire `.bt` n'est requis :
//! la crate `duckdb` lit ces fichiers directement.
//!
//! Structure interne d'un fichier :
//! - table `metadata` (key/value) — pilote, circuit, voiture, type de session…
//! - table `channelsList` (channelName / frequency / unit) — canaux **continus**
//! - table `eventsList` (eventName / unit) — canaux **événementiels**
//! - 1 table par canal continu : colonne `value` (ou `value1..value4` par roue),
//!   échantillonnée à sa fréquence propre, horloge maître = `GPS Time` (100 Hz)
//! - 1 table par canal événementiel : `ts` (temps GPS, s) + `value` (sparse)
//!
//! Conventions d'alignement temporel retenues : pour un canal continu à `f` Hz,
//! l'échantillon `i` correspond au temps `t0 + i / f` (avec `t0` = première
//! valeur de `GPS Time`). Les canaux événementiels sont interpolés en escalier
//! (dernière valeur dont `ts <= t`).

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use duckdb::{AccessMode, Config, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::{self, DbState};
use crate::error::AppError;

// ===========================================================================
// Structures sérialisées vers le frontend
// ===========================================================================

/// Résumé d'un fichier télémétrie (vue liste). Rangé tel quel dans `telemetry_file_cache`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelemetryFileInfo {
    /// Chemin absolu (clé pour les commandes de détail).
    pub path: String,
    pub filename: String,
    pub track: String,
    pub track_layout: String,
    /// Nom brut écrit par LMU dans la télémétrie : en pratique l'**équipe/livrée**
    /// (ex. `Team WRT 2026 #32:WEC`), pas le modèle de voiture.
    pub car_name: String,
    /// Vrai modèle de voiture (ex. `BMW M4 LMGT3`), récupéré en reliant `car_name`
    /// au `veh_name` des sessions indexées. Vide si aucune correspondance.
    pub car_model: String,
    pub car_class: String,
    pub session_type: String,
    pub driver: String,
    pub weather: String,
    /// Date d'enregistrement telle que stockée (`RecordingTime`, ISO-ish).
    pub recording_time: String,
    pub size_bytes: u64,
    /// Date de modification du fichier (epoch secondes).
    pub mtime: i64,
    /// Meilleur temps au tour (s) calculé depuis les tours segmentés. `None` si
    /// le fichier ne contient aucun tour complet (un seul segment / session brute).
    pub best_lap: Option<f64>,
    /// Durée enregistrée (s), d'après les bornes GPS. `None` si illisible.
    /// Sert à reconnaître les fragments de quelques secondes (liste Télémétrie).
    pub duration_s: Option<f64>,
    /// Chrono officiel de chaque tour bouclé, dans l'ordre (s ; `0.0` = tour invalidé
    /// par le jeu). Empreinte qui relie l'enregistrement à son fichier de résultats.
    pub lap_times: Vec<f64>,
    /// Meilleur chrono officiel valide (s), `None` si aucun.
    pub best_game_lap: Option<f64>,
}

/// Description d'un canal continu.
#[derive(Debug, Clone, Serialize)]
pub struct ChannelInfo {
    pub name: String,
    pub frequency: i64,
    pub unit: String,
    /// Nombre de composantes (1 = scalaire, 4 = par roue FL/FR/RL/RR).
    pub dims: usize,
    /// `true` si le canal est événementiel (table `ts`/`value`), `false` si continu.
    pub is_event: bool,
}

/// Un tour segmenté à partir du compteur de tour du jeu.
#[derive(Debug, Clone, Default, Serialize)]
pub struct LapInfo {
    /// Numéro de tour rapporté par le jeu (peut démarrer à 0 = out-lap).
    pub lap: i64,
    /// Temps GPS de début (s).
    pub start_time: f64,
    /// Temps GPS de fin (s).
    pub end_time: f64,
    /// Durée du segment (s) = `end_time - start_time`.
    pub duration: f64,
    /// Chrono officiel du jeu (événement `Lap Time` au passage de la ligne), le même
    /// que celui du fichier de résultats. `None` : tour non bouclé ou invalidé.
    pub game_time: Option<f64>,
    /// `Some(false)` : le jeu a annulé le tour (chrono à 0, comme `--.----` dans le
    /// XML) ; `None` : inconnu (dernier tour partiel, pas d'événement).
    pub valid: Option<bool>,
    /// Secteurs officiels (s), lus seulement dans les événements de CE tour ;
    /// `None` plutôt qu'une valeur reprise du tour précédent ou reconstruite.
    pub s1: Option<f64>,
    pub s2: Option<f64>,
    pub s3: Option<f64>,
}

/// Métadonnées complètes d'un fichier (vue détail).
#[derive(Debug, Clone, Serialize)]
pub struct TelemetryMeta {
    pub info: TelemetryFileInfo,
    /// Toutes les paires clé/valeur de la table `metadata`.
    pub metadata: HashMap<String, String>,
    pub channels: Vec<ChannelInfo>,
    pub laps: Vec<LapInfo>,
    /// Première valeur de `GPS Time` (origine de l'horloge, s).
    pub t0: f64,
    /// Durée totale enregistrée (s).
    pub duration: f64,
}

/// Une série de canal rééchantillonnée sur la grille `x`.
#[derive(Debug, Clone, Serialize)]
pub struct ChannelSeries {
    pub name: String,
    pub unit: String,
    pub dims: usize,
    /// `dims` tableaux, chacun de longueur `time.len()`.
    pub values: Vec<Vec<f32>>,
}

/// Données prêtes pour le tracé : axe X commun + séries alignées.
#[derive(Debug, Clone, Serialize)]
pub struct ChannelData {
    /// Temps relatif au début de la plage (lap ou session), en secondes.
    pub time: Vec<f32>,
    /// Distance au tour (m) à chaque point — vide si `Lap Dist` indisponible.
    pub dist: Vec<f32>,
    pub channels: Vec<ChannelSeries>,
}

// ===========================================================================
// Ouverture / introspection DuckDB
// ===========================================================================

pub(super) fn open_ro(path: &str) -> Result<Connection, AppError> {
    let cfg = Config::default()
        .access_mode(AccessMode::ReadOnly)
        .map_err(|e| AppError::Database(format!("duckdb config: {e}")))?;
    Connection::open_with_flags(path, cfg)
        .map_err(|e| AppError::Database(format!("duckdb open {path}: {e}")))
}

/// Ensemble des noms de tables présentes dans le fichier.
pub(super) fn table_names(conn: &Connection) -> Result<HashSet<String>, AppError> {
    let mut stmt = conn
        .prepare("SELECT table_name FROM information_schema.tables")
        .map_err(|e| AppError::Database(format!("table_names prepare: {e}")))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| AppError::Database(format!("table_names query: {e}")))?;
    Ok(rows.flatten().collect())
}

/// Lit la table `metadata` (key/value) en dictionnaire.
pub(super) fn read_metadata(conn: &Connection) -> Result<HashMap<String, String>, AppError> {
    let mut map = HashMap::new();
    let mut stmt = conn
        .prepare("SELECT key, value FROM metadata")
        .map_err(|e| AppError::Database(format!("metadata prepare: {e}")))?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| AppError::Database(format!("metadata query: {e}")))?;
    for row in rows.flatten() {
        map.insert(row.0, row.1);
    }
    Ok(map)
}

/// Colonnes `value*` d'une table de canal (détecte aussi la colonne `ts`).
/// Renvoie `(is_event, value_columns)`.
fn channel_columns(conn: &Connection, table: &str) -> Result<(bool, Vec<String>), AppError> {
    let sql = format!("PRAGMA table_info(\"{}\")", escape_ident(table));
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| AppError::Database(format!("table_info prepare: {e}")))?;
    // PRAGMA table_info → (cid, name, type, notnull, dflt_value, pk)
    let cols: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1))
        .map_err(|e| AppError::Database(format!("table_info query: {e}")))?
        .flatten()
        .collect();
    let is_event = cols.iter().any(|c| c == "ts");
    let value_cols: Vec<String> = cols.into_iter().filter(|c| c.starts_with("value")).collect();
    Ok((is_event, value_cols))
}

/// Échappe les guillemets doubles d'un identifiant SQL (noms de table/colonne).
fn escape_ident(ident: &str) -> String {
    ident.replace('"', "\"\"")
}

// ===========================================================================
// Lecture brute d'un canal
// ===========================================================================

pub(super) struct ChannelRaw {
    pub(super) is_event: bool,
    pub(super) dims: usize,
    /// Pour les canaux événementiels uniquement : horodatages GPS.
    pub(super) ts: Vec<f64>,
    /// `dims` colonnes, chacune contenant tous les échantillons (DOUBLE).
    pub(super) data: Vec<Vec<f64>>,
}

/// Nature d'un canal (événementiel ou non) et nombre d'échantillons, sans le lire.
fn channel_len(conn: &Connection, table: &str) -> Result<(bool, usize), AppError> {
    let (is_event, value_cols) = channel_columns(conn, table)?;
    if value_cols.is_empty() {
        return Err(AppError::NotFound(format!("Canal sans colonne value : {table}")));
    }
    let n: i64 = conn
        .query_row(&format!("SELECT COUNT(*) FROM \"{}\"", escape_ident(table)), [], |r| r.get(0))
        .map_err(|e| AppError::Database(format!("channel_len {table}: {e}")))?;
    Ok((is_event, n.max(0) as usize))
}

/// Charge intégralement un canal en mémoire : 8 octets par échantillon et par composante,
/// soit près de 9 Mo pour trois heures à 100 Hz. Les lire un par un, pas tous ensemble.
pub(super) fn read_channel(conn: &Connection, table: &str) -> Result<ChannelRaw, AppError> {
    let (is_event, value_cols) = channel_columns(conn, table)?;
    if value_cols.is_empty() {
        return Err(AppError::NotFound(format!(
            "Canal sans colonne value : {table}"
        )));
    }
    let dims = value_cols.len();
    let esc = escape_ident(table);

    // On normalise tout en DOUBLE pour éviter les erreurs de type (FLOAT vs
    // DOUBLE vs entiers) à la lecture.
    let select: Vec<String> = value_cols
        .iter()
        .map(|c| format!("CAST(\"{}\" AS DOUBLE)", escape_ident(c)))
        .collect();

    let mut data: Vec<Vec<f64>> = vec![Vec::new(); dims];
    let mut ts: Vec<f64> = Vec::new();

    if is_event {
        let sql = format!(
            "SELECT CAST(ts AS DOUBLE), {} FROM \"{}\" ORDER BY ts",
            select.join(", "),
            esc
        );
        let mut stmt = conn
            .prepare(&sql)
            .map_err(|e| AppError::Database(format!("read_channel prepare {table}: {e}")))?;
        let mut rows = stmt
            .query([])
            .map_err(|e| AppError::Database(format!("read_channel query {table}: {e}")))?;
        while let Some(row) = rows
            .next()
            .map_err(|e| AppError::Database(format!("read_channel next {table}: {e}")))?
        {
            ts.push(row.get::<_, f64>(0).unwrap_or(0.0));
            for d in 0..dims {
                data[d].push(row.get::<_, f64>(d + 1).unwrap_or(f64::NAN));
            }
        }
    } else {
        let sql = format!("SELECT {} FROM \"{}\"", select.join(", "), esc);
        let mut stmt = conn
            .prepare(&sql)
            .map_err(|e| AppError::Database(format!("read_channel prepare {table}: {e}")))?;
        let mut rows = stmt
            .query([])
            .map_err(|e| AppError::Database(format!("read_channel query {table}: {e}")))?;
        while let Some(row) = rows
            .next()
            .map_err(|e| AppError::Database(format!("read_channel next {table}: {e}")))?
        {
            for d in 0..dims {
                data[d].push(row.get::<_, f64>(d).unwrap_or(f64::NAN));
            }
        }
    }

    Ok(ChannelRaw {
        is_event,
        dims,
        ts,
        data,
    })
}

// ===========================================================================
// Segmentation des tours + bornes temporelles
// ===========================================================================

/// Horloge réelle de l'enregistrement : valeurs du canal `GPS Time` (100 Hz, horloge
/// maître), si elles sont croissantes. `None` : repli sur `t0 + i · durée / n`.
pub(crate) fn load_gps_clock(conn: &Connection) -> Option<std::sync::Arc<[f64]>> {
    let raw = read_channel(conn, "GPS Time").ok()?;
    if raw.is_event {
        return None;
    }
    let col = raw.data.into_iter().next()?;
    if col.len() < 2 || !col.iter().all(|v| v.is_finite()) || !col.windows(2).all(|w| w[1] >= w[0]) {
        return None;
    }
    Some(col.into())
}

/// Index fractionnaire, dans un canal continu de `n` échantillons, de l'instant `t`.
/// Avec l'horloge GPS, l'échantillon suit la position de `t` dans `GPS Time` : un trou
/// de 0,5 s dans l'enregistrement ne décale plus tout le reste du fichier (jusqu'à 1 s
/// d'erreur, audit 2026-12-19 T-3). Sans elle : `(t − t0) · n / durée`.
pub(crate) fn sample_pos(gps: Option<&[f64]>, t: f64, t0: f64, duration: f64, n: usize) -> f64 {
    if let Some(g) = gps {
        let m = g.len();
        let p = if t <= g[0] {
            0.0
        } else if t >= g[m - 1] {
            (m - 1) as f64
        } else {
            let j = g.partition_point(|&x| x <= t);
            let (a, b) = (g[j - 1], g[j]);
            (j - 1) as f64 + if b > a { (t - a) / (b - a) } else { 0.0 }
        };
        return p * n as f64 / m as f64;
    }
    if duration > 0.0 {
        (t - t0) * n as f64 / duration
    } else {
        0.0
    }
}

/// Valeur interpolée linéairement à l'index fractionnaire `x`, sauf saut plus grand que
/// `max_step` (passage de la ligne pour la distance) : point le plus proche.
fn lerp_at(col: &[f64], x: f64, max_step: f64) -> f64 {
    let n = col.len();
    let x = x.clamp(0.0, (n - 1) as f64);
    let i = x.floor() as usize;
    let j = (i + 1).min(n - 1);
    let (a, b) = (col[i], col[j]);
    let f = x - i as f64;
    if !(a.is_finite() && b.is_finite()) || (b - a).abs() > max_step {
        return if f < 0.5 { a } else { b };
    }
    a + (b - a) * f
}

/// `t0` (première valeur GPS Time) et durée totale enregistrée.
pub(super) fn gps_time_bounds(conn: &Connection) -> Result<(f64, f64), AppError> {
    let (min, max): (f64, f64) = conn
        .query_row(
            "SELECT CAST(MIN(value) AS DOUBLE), CAST(MAX(value) AS DOUBLE) FROM \"GPS Time\"",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| AppError::Database(format!("gps_time_bounds: {e}")))?;
    Ok((min, max - min))
}

/// Segmente les tours à partir du compteur `Lap` du jeu (source autoritaire) :
/// chaque ligne `(ts, lap)` ouvre un tour qui court jusqu'au `ts` suivant.
/// En l'absence de table `Lap` exploitable, retourne un unique segment couvrant
/// toute la session.
pub(super) fn segment_laps(conn: &Connection, tables: &HashSet<String>, t0: f64, t_end: f64) -> Vec<LapInfo> {
    let mut laps: Vec<LapInfo> = Vec::new();

    if tables.contains("Lap") {
        if let Ok(raw) = read_channel(conn, "Lap") {
            if raw.is_event && !raw.ts.is_empty() {
                let n = raw.ts.len();
                for i in 0..n {
                    let start = raw.ts[i];
                    let end = if i + 1 < n { raw.ts[i + 1] } else { t_end };
                    laps.push(LapInfo {
                        lap: raw.data[0].get(i).copied().unwrap_or(0.0) as i64,
                        start_time: start,
                        end_time: end,
                        duration: (end - start).max(0.0),
                        ..Default::default()
                    });
                }
            }
        }
    }

    if laps.is_empty() {
        laps.push(LapInfo {
            lap: 0,
            start_time: t0,
            end_time: t_end,
            duration: (t_end - t0).max(0.0),
            ..Default::default()
        });
    } else {
        let ev = |name: &str| event_series(conn, tables, name);
        apply_official_lap_data(
            &mut laps,
            &ev("Lap Time"),
            &ev("Last Sector1"),
            &ev("Last Sector2"),
            &ev("Current Sector1"),
            &ev("Current Sector2"),
        );
    }
    laps
}

/// Événements `(ts, valeur)` d'un canal événementiel ; vide s'il manque ou s'il est illisible.
fn event_series(conn: &Connection, tables: &HashSet<String>, name: &str) -> Vec<(f64, f64)> {
    if !tables.contains(name) {
        return Vec::new();
    }
    match read_channel(conn, name) {
        Ok(raw) if raw.is_event && !raw.data.is_empty() => raw
            .ts
            .iter()
            .zip(raw.data[0].iter())
            .map(|(&t, &v)| (t, v))
            .collect(),
        _ => Vec::new(),
    }
}

/// Écart toléré entre l'horodatage d'un événement « fin de tour » et la ligne (s).
const LINE_TOL_S: f64 = 0.05;
/// Écart minimal entre deux secteurs distincts (s) : en dessous, valeur dupliquée.
const SECTOR_EPS_S: f64 = 0.002;

/// Valeur de l'événement posé au passage de la ligne `t` (à `LINE_TOL_S` près).
fn event_at(series: &[(f64, f64)], t: f64) -> Option<f64> {
    series
        .iter()
        .filter(|(ts, _)| (ts - t).abs() <= LINE_TOL_S)
        .min_by(|a, b| (a.0 - t).abs().partial_cmp(&(b.0 - t).abs()).unwrap_or(std::cmp::Ordering::Equal))
        .map(|&(_, v)| v)
}

/// Dernière valeur > 0 posée PENDANT le tour `]start, end]` (jamais celle d'un tour précédent).
fn event_within(series: &[(f64, f64)], start: f64, end: f64) -> Option<f64> {
    series
        .iter()
        .filter(|(ts, v)| *ts > start + LINE_TOL_S && *ts <= end + LINE_TOL_S && *v > 0.0)
        .last()
        .map(|&(_, v)| v)
}

/// Chrono officiel, validité et secteurs de chaque tour bouclé, lus dans les
/// événements du jeu (ceux qui alimentent aussi le fichier de résultats) :
/// - chrono = `Lap Time` posé au passage de la ligne ; 0 = tour annulé ;
/// - S1 = `Last Sector1` à la ligne, sinon `Current Sector1` posé pendant le tour ;
/// - S1+S2 (cumulé) = `Last Sector2` à la ligne s'il n'est pas resté sur la valeur
///   du tour précédent, sinon `Current Sector2` posé pendant le tour ;
/// - S3 = chrono − cumulé. Un secteur incohérent (nul, négatif, copie du S1) est
///   laissé vide : jamais de valeur reprise d'un autre tour ni de découpage inventé.
/// Le dernier segment (enregistrement arrêté avant la ligne) reste sans chrono.
pub(super) fn apply_official_lap_data(
    laps: &mut [LapInfo],
    lap_time: &[(f64, f64)],
    last_s1: &[(f64, f64)],
    last_s2: &[(f64, f64)],
    cur_s1: &[(f64, f64)],
    cur_s2: &[(f64, f64)],
) {
    let n = laps.len();
    let mut prev_last_s2: Option<f64> = None;
    for i in 0..n {
        if i + 1 == n {
            break;
        }
        let (start, end) = (laps[i].start_time, laps[i].end_time);
        let gt = event_at(lap_time, end);
        let (game_time, valid) = match gt {
            Some(v) if v > 0.0 => (Some(v), Some(true)),
            Some(_) => (None, Some(false)),
            None => (None, None),
        };
        let s1 = event_at(last_s1, end)
            .filter(|&v| v > 0.0)
            .or_else(|| event_within(cur_s1, start, end))
            .filter(|&v| game_time.map_or(true, |g| v < g));
        let ls2 = event_at(last_s2, end);
        let stale = matches!((ls2, prev_last_s2), (Some(a), Some(b)) if a > 0.0 && (a - b).abs() <= SECTOR_EPS_S / 2.0);
        prev_last_s2 = ls2;
        let cum2 = s1.and_then(|a| {
            ls2.filter(|&v| !stale && v > a + SECTOR_EPS_S)
                .or_else(|| event_within(cur_s2, start, end).filter(|&v| v > a + SECTOR_EPS_S))
        });
        let mut s2 = match (s1, cum2) {
            (Some(a), Some(c)) => Some(c - a),
            _ => None,
        };
        let mut s3 = match (game_time, cum2) {
            (Some(g), Some(c)) if g - c > SECTOR_EPS_S => Some(g - c),
            (Some(_), Some(_)) => {
                s2 = None;
                None
            }
            _ => None,
        };
        if let (Some(a), Some(b)) = (s1, s2) {
            if b <= SECTOR_EPS_S || (a - b).abs() <= SECTOR_EPS_S {
                s2 = None;
                s3 = None;
            }
        }
        let l = &mut laps[i];
        l.game_time = game_time;
        l.valid = valid;
        l.s1 = s1;
        l.s2 = s2;
        l.s3 = s3;
    }
}

/// Chronos officiels des tours bouclés, dans l'ordre (`0.0` = annulé), et le meilleur.
/// Meilleur = même règle que les résultats (§3) : tour valide dont les 3 secteurs sont
/// connus. Un tour chronométré sans secteurs (sortie des stands, S2 absent) n'est pas
/// un meilleur tour ; `None` si aucun tour complet.
pub(super) fn official_lap_times(laps: &[LapInfo]) -> (Vec<f64>, Option<f64>) {
    let times: Vec<f64> = laps
        .iter()
        .filter(|l| l.valid.is_some())
        .map(|l| l.game_time.unwrap_or(0.0))
        .collect();
    let best = laps
        .iter()
        .filter(|l| l.s1.is_some() && l.s2.is_some() && l.s3.is_some())
        .filter_map(|l| l.game_time)
        .fold(None, |acc: Option<f64>, t| Some(acc.map_or(t, |a| a.min(t))));
    (times, best)
}

// ===========================================================================
// Construction des fiches fichier
// ===========================================================================

fn meta_get<'a>(m: &'a HashMap<String, String>, key: &str) -> &'a str {
    m.get(key).map(|s| s.as_str()).unwrap_or("")
}

/// Taille (octets) et date de modification (epoch secondes) d'un fichier ; `(0, 0)` si illisible.
fn file_stamp(path: &PathBuf) -> (u64, i64) {
    std::fs::metadata(path)
        .map(|m| {
            let size = m.len();
            let mtime = m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            (size, mtime)
        })
        .unwrap_or((0, 0))
}

fn build_file_info(path: &PathBuf, meta: &HashMap<String, String>) -> TelemetryFileInfo {
    let (size_bytes, mtime) = file_stamp(path);

    TelemetryFileInfo {
        path: path.to_string_lossy().to_string(),
        filename: path
            .file_name()
            .map(|f| f.to_string_lossy().to_string())
            .unwrap_or_default(),
        track: meta_get(meta, "TrackName").to_string(),
        track_layout: meta_get(meta, "TrackLayout").to_string(),
        car_name: meta_get(meta, "CarName").to_string(),
        car_model: String::new(),
        car_class: meta_get(meta, "CarClass").to_string(),
        session_type: meta_get(meta, "SessionType").to_string(),
        driver: meta_get(meta, "DriverName").to_string(),
        weather: meta_get(meta, "WeatherConditions").to_string(),
        recording_time: meta_get(meta, "RecordingTime").to_string(),
        size_bytes,
        mtime,
        // Renseignés par l'appelant qui dispose de la connexion (segmentation des tours).
        best_lap: None,
        duration_s: None,
        lap_times: Vec::new(),
        best_game_lap: None,
    }
}

/// Meilleur temps au tour à partir des tours segmentés. Le chrono officiel du jeu
/// (`Lap Time`) fait foi quand il existe. Sinon, minimum des durées en excluant le
/// **premier** segment (l'enregistrement démarre en cours de tour : Sebring donnait
/// 118,26 s au lieu de 130,46, audit 2026-12-19 T-1) et le **dernier** (il s'arrête à
/// `t_end`). Un plancher écarte le bruit (double événement de tour). `None` s'il n'y a
/// pas de tour complet exploitable.
fn best_lap_time(laps: &[LapInfo]) -> Option<f64> {
    let official = laps
        .iter()
        .filter_map(|l| l.game_time)
        .filter(|&d| d > 20.0)
        .fold(None, |acc: Option<f64>, d| Some(acc.map_or(d, |a| a.min(d))));
    if official.is_some() {
        return official;
    }
    if laps.len() < 3 {
        return None;
    }
    laps[1..laps.len() - 1]
        .iter()
        .map(|l| l.duration)
        .filter(|&d| d > 20.0)
        .fold(None, |acc, d| Some(acc.map_or(d, |a: f64| a.min(d))))
}

/// Relie le `CarName` brut de la télémétrie (= équipe/livrée) au vrai modèle de
/// voiture des sessions indexées. LMU écrit le même `veh_name` dans les XML de
/// résultats et dans la métadonnée `CarName` → correspondance exacte, sans flou.
///
/// Carte `veh_name` → `unique_car_name`, construite en une requête (pour la liste).
fn car_model_map(db: &DbState) -> HashMap<String, String> {
    let conn = match db::get_conn(db) {
        Ok(c) => c,
        Err(_) => return HashMap::new(),
    };
    let mut stmt = match conn
        .prepare("SELECT DISTINCT veh_name, unique_car_name FROM results WHERE veh_name <> ''")
    {
        Ok(s) => s,
        Err(_) => return HashMap::new(),
    };
    let rows = match stmt.query_map([], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    }) {
        Ok(r) => r,
        Err(_) => return HashMap::new(),
    };
    let mut map = HashMap::new();
    for (veh, model) in rows.flatten() {
        if !model.is_empty() {
            map.insert(veh, model);
        }
    }
    map
}

/// Lookup d'un seul modèle (pour la vue détail).
fn lookup_car_model(db: &DbState, veh_name: &str) -> Option<String> {
    if veh_name.is_empty() {
        return None;
    }
    let conn = db::get_conn(db).ok()?;
    conn.query_row(
        "SELECT unique_car_name FROM results WHERE veh_name = ?1 AND unique_car_name <> '' LIMIT 1",
        [veh_name],
        |r| r.get::<_, String>(0),
    )
    .ok()
}

pub(super) fn telemetry_dir(db: &DbState) -> Result<PathBuf, AppError> {
    // Surcharge explicite (dossier relocalisé) prioritaire sur la dérivation.
    if let Some(dir) = db::config_get(db, "telemetry_dir")? {
        if !dir.trim().is_empty() {
            return Ok(PathBuf::from(dir));
        }
    }
    let lmu_path = db::config_get(db, "lmu_path")?
        .ok_or_else(|| AppError::Config("lmu_path non configuré".into()))?;
    Ok(PathBuf::from(lmu_path)
        .join("UserData")
        .join("Telemetry"))
}

// ===========================================================================
// Commandes Tauri
// ===========================================================================

/// Format du résumé rangé dans `telemetry_file_cache`. À augmenter quand le calcul du
/// résumé change (meilleur tour, chronos…) : les anciens résumés sont alors relus.
const LIST_CACHE_VERSION: i64 = 1;
/// Fichiers ouverts en même temps à la première lecture (DuckDB parallélise déjà chaque requête).
const LIST_MAX_WORKERS: usize = 4;

/// Résumé d'un fichier : métadonnées, durée et chronos. Ouvre le `.duckdb` (lent : il
/// parcourt `GPS Time`). `None` si le fichier est illisible (corrompu, en cours d'écriture).
fn read_file_summary(path: &PathBuf) -> Option<TelemetryFileInfo> {
    let conn = open_ro(&path.to_string_lossy()).ok()?;
    let meta = read_metadata(&conn).ok()?;
    let mut info = build_file_info(path, &meta);
    // Meilleur tour : segmentation légère (table `Lap` + bornes GPS). Silencieux
    // si indisponible → la liste reste affichée sans le temps.
    if let (Ok(tables), Ok((t0, dur))) = (table_names(&conn), gps_time_bounds(&conn)) {
        let laps = segment_laps(&conn, &tables, t0, t0 + dur);
        info.best_lap = best_lap_time(&laps);
        info.duration_s = Some(dur);
        (info.lap_times, info.best_game_lap) = official_lap_times(&laps);
    }
    Some(info)
}

/// Résumés de plusieurs fichiers, lus par quelques fils en parallèle, dans l'ordre donné.
fn read_file_summaries(paths: &[PathBuf]) -> Vec<Option<TelemetryFileInfo>> {
    use std::sync::atomic::{AtomicUsize, Ordering};
    if paths.is_empty() {
        return Vec::new();
    }
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(2)
        .clamp(1, LIST_MAX_WORKERS)
        .min(paths.len());
    let next = AtomicUsize::new(0);
    let mut out: Vec<Option<TelemetryFileInfo>> = vec![None; paths.len()];
    std::thread::scope(|scope| {
        let handles: Vec<_> = (0..workers)
            .map(|_| {
                scope.spawn(|| {
                    let mut done = Vec::new();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        if i >= paths.len() {
                            break;
                        }
                        done.push((i, read_file_summary(&paths[i])));
                    }
                    done
                })
            })
            .collect();
        for h in handles {
            // Un fil qui panique (fichier piégé) laisse ses fichiers sans résumé, pas la liste vide.
            if let Ok(done) = h.join() {
                for (i, info) in done {
                    out[i] = info;
                }
            }
        }
    });
    out
}

/// Résumés rangés, par chemin : `(taille, date, résumé)`. Vide si la table manque ou est illisible.
fn load_list_cache(conn: &rusqlite::Connection) -> HashMap<String, (u64, i64, TelemetryFileInfo)> {
    let mut map = HashMap::new();
    let Ok(mut stmt) = conn.prepare("SELECT path, size_bytes, mtime, info FROM telemetry_file_cache WHERE version = ?1") else {
        return map;
    };
    let Ok(rows) = stmt.query_map([LIST_CACHE_VERSION], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?))
    }) else {
        return map;
    };
    for (path, size, mtime, info) in rows.flatten() {
        if let Ok(info) = serde_json::from_str::<TelemetryFileInfo>(&info) {
            map.insert(path, (size.max(0) as u64, mtime, info));
        }
    }
    map
}

/// Range les résumés neufs et oublie les fichiers qui ne sont plus dans le dossier. Erreurs ignorées :
/// le cache ne sert qu'à aller vite.
fn save_list_cache(conn: &rusqlite::Connection, fresh: &[TelemetryFileInfo], present: &HashSet<String>) {
    let Ok(tx) = conn.unchecked_transaction() else { return };
    if let Ok(mut stmt) = tx.prepare("SELECT path FROM telemetry_file_cache") {
        let stale: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map(|rows| rows.flatten().filter(|p| !present.contains(p)).collect())
            .unwrap_or_default();
        drop(stmt);
        for p in stale {
            let _ = tx.execute("DELETE FROM telemetry_file_cache WHERE path = ?1", [p]);
        }
    }
    for info in fresh {
        if let Ok(json) = serde_json::to_string(info) {
            let _ = tx.execute(
                "INSERT OR REPLACE INTO telemetry_file_cache (path, size_bytes, mtime, version, info)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![info.path, info.size_bytes as i64, info.mtime, LIST_CACHE_VERSION, json],
            );
        }
    }
    let _ = tx.commit();
}

/// Sépare les fichiers du dossier en résumés déjà connus (même taille, même date) et fichiers à lire.
fn split_cached(
    files: Vec<(PathBuf, u64, i64)>,
    cache: &mut HashMap<String, (u64, i64, TelemetryFileInfo)>,
) -> (Vec<TelemetryFileInfo>, Vec<PathBuf>) {
    let mut known = Vec::new();
    let mut to_read = Vec::new();
    for (path, size, mtime) in files {
        let key = path.to_string_lossy().to_string();
        match cache.remove(&key) {
            Some((s, m, info)) if s == size && m == mtime => known.push(info),
            _ => to_read.push(path),
        }
    }
    (known, to_read)
}

/// Liste les fichiers de télémétrie (`*.duckdb`) du dossier `UserData/Telemetry`,
/// les plus récents en premier. Un fichier déjà lu, inchangé (taille et date), est repris
/// de `telemetry_file_cache` sans être rouvert ; les autres sont lus en parallèle.
#[tauri::command]
pub async fn list_telemetry_files(db: State<'_, DbState>) -> Result<Vec<TelemetryFileInfo>, AppError> {
    let dir = telemetry_dir(&db)?;
    if !dir.is_dir() {
        // Pas de dossier = l'utilisateur n'a jamais activé l'enregistrement.
        return Ok(Vec::new());
    }

    // Carte équipe/livrée → vrai modèle, construite une fois pour toute la liste.
    let model_map = car_model_map(&db);

    let mut files: Vec<(PathBuf, u64, i64)> = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(AppError::Io)?.flatten() {
        let path = entry.path();
        if !path.is_file()
            || !path
                .extension()
                .map(|x| x.eq_ignore_ascii_case("duckdb"))
                .unwrap_or(false)
        {
            continue;
        }
        let (size, mtime) = file_stamp(&path);
        files.push((path, size, mtime));
    }
    let present: HashSet<String> = files.iter().map(|(p, _, _)| p.to_string_lossy().to_string()).collect();

    // La base n'est verrouillée que le temps de lire le cache, pas pendant la lecture des fichiers.
    let mut cache = db::get_conn(&db).map(|c| load_list_cache(&c)).unwrap_or_default();
    let (mut out, to_read) = split_cached(files, &mut cache);

    // Un fichier corrompu / en cours d'écriture ne casse pas la liste ; il n'est pas rangé
    // et sera retenté à la prochaine ouverture.
    let fresh: Vec<TelemetryFileInfo> = tauri::async_runtime::spawn_blocking(move || read_file_summaries(&to_read))
        .await
        .map_err(|e| AppError::Config(format!("lecture télémétrie : {e}")))?
        .into_iter()
        .flatten()
        .collect();
    if let Ok(c) = db::get_conn(&db) {
        save_list_cache(&c, &fresh, &present);
    }
    out.extend(fresh);

    for info in out.iter_mut() {
        info.car_model = model_map.get(&info.car_name).cloned().unwrap_or_default();
    }
    out.sort_by(|a, b| b.mtime.cmp(&a.mtime));
    Ok(out)
}

/// Métadonnées complètes d'un fichier : infos, canaux, tours segmentés, bornes.
#[tauri::command]
pub async fn get_telemetry_meta(
    path: String,
    db: State<'_, DbState>,
) -> Result<TelemetryMeta, AppError> {
    let conn = open_ro(&path)?;
    let meta = read_metadata(&conn)?;
    let mut info = build_file_info(&PathBuf::from(&path), &meta);
    if let Some(model) = lookup_car_model(&db, &info.car_name) {
        info.car_model = model;
    }
    let tables = table_names(&conn)?;
    let (t0, duration) = gps_time_bounds(&conn)?;
    let t_end = t0 + duration;

    // Canaux continus (channelsList) + événementiels (eventsList).
    let mut channels: Vec<ChannelInfo> = Vec::new();

    if tables.contains("channelsList") {
        let mut stmt = conn
            .prepare("SELECT channelName, CAST(frequency AS BIGINT), unit FROM channelsList")
            .map_err(|e| AppError::Database(format!("channelsList prepare: {e}")))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| AppError::Database(format!("channelsList query: {e}")))?;
        for (name, freq, unit) in rows.flatten() {
            if !tables.contains(&name) {
                continue;
            }
            let (is_event, value_cols) = channel_columns(&conn, &name)?;
            channels.push(ChannelInfo {
                name,
                frequency: freq,
                unit,
                dims: value_cols.len().max(1),
                is_event,
            });
        }
    }

    if tables.contains("eventsList") {
        let mut stmt = conn
            .prepare("SELECT eventName, unit FROM eventsList")
            .map_err(|e| AppError::Database(format!("eventsList prepare: {e}")))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| AppError::Database(format!("eventsList query: {e}")))?;
        for (name, unit) in rows.flatten() {
            if !tables.contains(&name) {
                continue;
            }
            let (is_event, value_cols) = channel_columns(&conn, &name)?;
            channels.push(ChannelInfo {
                name,
                frequency: 0,
                unit,
                dims: value_cols.len().max(1),
                is_event,
            });
        }
    }

    let laps = segment_laps(&conn, &tables, t0, t_end);
    info.best_lap = best_lap_time(&laps);
    info.duration_s = Some(duration);
    (info.lap_times, info.best_game_lap) = official_lap_times(&laps);

    Ok(TelemetryMeta {
        info,
        metadata: meta,
        channels,
        laps,
        t0,
        duration,
    })
}

/// Rend la distance d'un tour croissante. Le découpage (table `Lap`) et
/// l'échantillonnage de `Lap Dist` ne tombent pas pile sur la ligne : les
/// premiers points peuvent encore appartenir au tour précédent (≈ longueur du
/// circuit, puis retour à 0) et les derniers au tour suivant (retour à 0). Un
/// tour de sortie des stands contient en plus la voie des stands AVANT la ligne
/// (saut en plein milieu), précédée de quelques points à 0 (position pas encore
/// connue, voiture arrêtée). Les graphes calant l'axe X sur le premier et le
/// dernier point, ces sauts réduisaient l'axe à quelques mètres (courbes plates).
///
/// - saut à la baisse dans les 10 % finaux → la fin est décalée d'une longueur
///   de circuit (légèrement au-delà de la ligne) ;
/// - tout autre saut à la baisse → ce qui précède est décalé vers le négatif
///   (bout du tour précédent, voie des stands) : le tour lui-même reste de 0 à
///   la longueur du circuit, aligné pour les virages et la comparaison ;
/// - points à 0 suivis d'un saut à la hausse dans les 10 % initiaux → calés sur
///   la première position connue (voiture arrêtée).
///
/// Aucun point n'est retiré : les autres canaux restent alignés.
fn unwrap_lap_distance(dist: &mut [f32]) {
    let n = dist.len();
    if n < 3 {
        return;
    }
    let max = dist.iter().copied().filter(|v| v.is_finite()).fold(0.0_f32, f32::max);
    if max < 100.0 {
        return;
    }
    let half = 0.5 * max;
    let edge = (n / 10).max(1);
    let tail = n.saturating_sub(edge).max(2);

    // Position inconnue au départ (0) puis première vraie position.
    if let Some(k) = (1..=edge.min(n - 1)).find(|&k| dist[k] - dist[k - 1] > half) {
        let first = dist[k];
        for v in &mut dist[..k] {
            *v = first;
        }
    }
    // Décalage = hauteur du saut + un pas voisin (pour ne pas créer de palier).
    if let Some(k) = (tail..n).find(|&k| dist[k - 1] - dist[k] > half) {
        let step = (dist[k - 1] - dist[k - 2]).max(0.0);
        let s = dist[k - 1] - dist[k] + step;
        for v in &mut dist[k..] {
            *v += s;
        }
    }
    // Du dernier saut au premier : chaque préfixe passe avant le tronçon suivant.
    for k in (1..tail.min(n)).rev() {
        if dist[k - 1] - dist[k] > half {
            let step = if k + 1 < n { (dist[k + 1] - dist[k]).max(0.0) } else { 0.0 };
            let s = dist[k - 1] - dist[k] + step;
            for v in &mut dist[..k] {
                *v -= s;
            }
        }
    }
}

/// Charge et rééchantillonne un ensemble de canaux sur une grille temporelle
/// commune. `lap` (optionnel) restreint à un tour (par numéro de tour du jeu) ;
/// sinon toute la session. `max_points` borne la résolution (défaut 4000).
#[tauri::command]
pub async fn get_telemetry_channels(
    path: String,
    channels: Vec<String>,
    lap: Option<i64>,
    max_points: Option<usize>,
    peak_pedals: Option<bool>,
) -> Result<ChannelData, AppError> {
    let peak_pedals = peak_pedals.unwrap_or(false);
    let conn = open_ro(&path)?;
    let tables = table_names(&conn)?;
    let (t0, duration) = gps_time_bounds(&conn)?;
    let t_end_all = t0 + duration;

    // Plage temporelle : tour sélectionné ou session entière.
    let (t_start, t_end) = if let Some(lap_num) = lap {
        // Tour absent : erreur, jamais la séance entière prise pour un tour (audit du 28/12, C-8).
        super::motec_export::lap_bounds(&segment_laps(&conn, &tables, t0, t_end_all), lap_num)?
    } else {
        (t0, t_end_all)
    };
    let span = (t_end - t_start).max(1e-6);

    // Canaux demandés (validés contre les tables réelles) : leur longueur suffit pour la
    // grille. Chacun est lu, rééchantillonné puis rendu à son tour ; tous gardés ensemble,
    // une longue séance prenait des centaines de Mo (D-134).
    let mut wanted: Vec<&String> = Vec::new();
    let mut max_freq: f64 = 1.0;
    for name in &channels {
        if !tables.contains(name) {
            continue;
        }
        let (is_event, n) = channel_len(&conn, name)?;
        let freq = if is_event {
            // Fréquence inconnue → on se cale sur la grille générale.
            0.0
        } else {
            // freq = nb d'échantillons / durée totale (robuste aux diviseurs non
            // entiers de 100 Hz, ex. 7 Hz).
            if duration > 0.0 {
                n as f64 / duration
            } else {
                0.0
            }
        };
        if freq > max_freq {
            max_freq = freq;
        }
        wanted.push(name);
    }

    // Nombre de points de la grille.
    let max_points = max_points.unwrap_or(4000).clamp(2, 20000);
    let native = (span * max_freq).round() as usize + 1;
    let npts = native.clamp(2, max_points);
    let dt = span / (npts as f64 - 1.0);

    // Axe X : temps relatif + distance au tour (si dispo).
    let mut time: Vec<f32> = Vec::with_capacity(npts);
    for k in 0..npts {
        time.push((dt * k as f64) as f32);
    }

    let gps = load_gps_clock(&conn);
    let gps = gps.as_deref();

    // Distance : on échantillonne le canal "Lap Dist" (continu) sur la grille, interpolée
    // entre deux échantillons à 10 Hz (paliers de 5 à 8 m au plus proche, audit T-4).
    let mut dist: Vec<f32> = if tables.contains("Lap Dist") {
        match read_channel(&conn, "Lap Dist") {
            // `!ld.data[0].is_empty()` est indispensable : un canal `Lap Dist`
            // déclaré mais VIDE (session avortée avant le 1ᵉʳ échantillon, ou
            // fichier en cours d'écriture par le jeu) donnait `n = 0`, donc
            // `clamp(0, -1)` → panique → `panic = "abort"` → fermeture de
            // l'application sans message. On retombe sur `Vec::new()`.
            Ok(ld) if !ld.is_event && !ld.data.is_empty() && !ld.data[0].is_empty() => {
                let col = &ld.data[0];
                let n = col.len();
                (0..npts)
                    .map(|k| {
                        let t = t_start + dt * k as f64;
                        lerp_at(col, sample_pos(gps, t, t0, duration, n), 200.0) as f32
                    })
                    .collect()
            }
            _ => Vec::new(),
        }
    } else {
        Vec::new()
    };
    if lap.is_some() {
        unwrap_lap_distance(&mut dist);
    }

    // Rééchantillonnage de chaque canal sur la grille.
    let mut out_channels: Vec<ChannelSeries> = Vec::with_capacity(wanted.len());
    for name in wanted {
        let raw = read_channel(&conn, name)?;
        let mut values: Vec<Vec<f32>> = Vec::with_capacity(raw.dims);
        for d in 0..raw.dims {
            let col = &raw.data[d];
            let n = col.len();
            let mut series: Vec<f32> = Vec::with_capacity(npts);
            if n == 0 {
                series.resize(npts, f32::NAN);
            } else if raw.is_event {
                // Interpolation en escalier : dernière valeur dont ts <= t.
                for k in 0..npts {
                    let t = t_start + dt * k as f64;
                    let idx = match raw.ts.binary_search_by(|probe| {
                        probe.partial_cmp(&t).unwrap_or(std::cmp::Ordering::Less)
                    }) {
                        Ok(i) => i,
                        Err(0) => 0,
                        Err(i) => i - 1,
                    };
                    series.push(col[idx.min(n - 1)] as f32);
                }
            } else {
                // Canal continu : index = (t - t0) * freq.
                let f = if duration > 0.0 { n as f64 / duration } else { 0.0 };
                // Grille plus lâche que le canal (vue « session entière ») : pour les
                // pédales, on garde le maximum de chaque case au lieu du point le plus
                // proche, sinon un coup de frein bref disparaît du graphe.
                let peak = peak_pedals && PEAK_CHANNELS.contains(&name.as_str()) && dt * f > 1.5;
                for k in 0..npts {
                    let t = t_start + dt * k as f64;
                    if peak {
                        series.push(bucket_max(col, sample_pos(gps, t - dt / 2.0, t0, duration, n), sample_pos(gps, t + dt / 2.0, t0, duration, n)) as f32);
                        continue;
                    }
                    let idx = (sample_pos(gps, t, t0, duration, n).round() as isize).clamp(0, n as isize - 1) as usize;
                    series.push(col[idx] as f32);
                }
            }
            values.push(series);
        }
        out_channels.push(ChannelSeries {
            name: name.clone(),
            unit: String::new(),
            dims: raw.dims,
            values,
        });
    }

    Ok(ChannelData {
        time,
        dist,
        channels: out_channels,
    })
}

/// Canaux dont les pics comptent plus que la valeur exacte (vue sous-échantillonnée).
const PEAK_CHANNELS: [&str; 3] = ["Brake Pos", "Throttle Pos", "Clutch Pos"];

/// Maximum des échantillons `[a, b]` (indices fractionnaires bornés au canal), NaN ignorés.
fn bucket_max(col: &[f64], a: f64, b: f64) -> f64 {
    let n = col.len() as isize;
    let lo = (a.ceil() as isize).clamp(0, n - 1) as usize;
    let hi = (b.floor() as isize).clamp(0, n - 1) as usize;
    let mut m = f64::NAN;
    for &v in &col[lo..=hi.max(lo)] {
        if v.is_finite() && !(v <= m) {
            m = v;
        }
    }
    if m.is_nan() { col[lo] } else { m }
}

#[cfg(test)]
mod tests {
    use super::{best_lap_time, unwrap_lap_distance, LapInfo};

    fn lap(start: f32, end_extra: &[f32]) -> Vec<f32> {
        // Tour de 5000 m échantillonné tous les 10 m, avec des bords parasites.
        let mut d: Vec<f32> = vec![start];
        d.extend((0..=500).map(|i| i as f32 * 10.0));
        d.extend_from_slice(end_extra);
        d
    }

    fn is_increasing(d: &[f32]) -> bool {
        d.windows(2).all(|w| w[1] >= w[0])
    }

    fn seg(duration: f64, game_time: Option<f64>) -> LapInfo {
        LapInfo { duration, game_time, ..Default::default() }
    }

    #[test]
    fn best_lap_skips_partial_first_segment() {
        // Audit 2026-12-19, T-1 : Sebring, enregistrement pris à mi-tour.
        let laps = [seg(118.26, None), seg(130.46, None), seg(131.2, None), seg(40.0, None)];
        assert_eq!(best_lap_time(&laps), Some(130.46));
        assert_eq!(best_lap_time(&[seg(118.26, None), seg(40.0, None)]), None);
        // Le chrono officiel du jeu fait foi quand il existe.
        let official = [seg(118.26, Some(130.468)), seg(131.0, Some(131.0)), seg(10.0, None)];
        assert_eq!(best_lap_time(&official), Some(130.468));
    }

    #[test]
    fn unwraps_previous_lap_at_start() {
        let mut d = lap(4995.0, &[]);
        unwrap_lap_distance(&mut d);
        assert!(is_increasing(&d));
        assert!(d[0] < 0.0 && d[0] > -20.0, "{}", d[0]);
    }

    #[test]
    fn unwraps_next_lap_at_end() {
        let mut d = lap(0.0, &[0.9, 3.2]);
        d.remove(0);
        unwrap_lap_distance(&mut d);
        assert!(is_increasing(&d));
        assert!(*d.last().unwrap() > 5000.0 && *d.last().unwrap() < 5030.0);
    }

    #[test]
    fn leaves_clean_lap_untouched() {
        let mut d = lap(0.0, &[]);
        let clean = d.clone();
        unwrap_lap_distance(&mut d);
        assert_eq!(d, clean);
    }

    #[test]
    fn out_lap_puts_pit_lane_before_the_line() {
        // 0 (position inconnue), voie des stands 4000 → 4800, ligne, tour complet, tour suivant.
        let mut d: Vec<f32> = vec![0.0; 5];
        d.extend((0..40).map(|i| 4000.0 + i as f32 * 20.0));
        d.extend((0..=500).map(|i| i as f32 * 10.0));
        d.push(1.0);
        unwrap_lap_distance(&mut d);
        assert!(is_increasing(&d));
        // Le tour reste de 0 à 5000 m ; la voie des stands passe en négatif.
        assert_eq!(d[45], 0.0);
        assert_eq!(d[545], 5000.0);
        assert!(d[0] < -100.0 && d[0] > -1100.0, "{}", d[0]);
        assert_eq!(d[0], d[5]);
    }

    // Événements réels d'une course à Spa (LMU, 2026-06-08) : tour 3 annulé, S2 absent
    // aux tours 1 et 5 ; le fichier de résultats donne exactement les mêmes valeurs.
    fn spa() -> Vec<super::LapInfo> {
        let starts = [2.2125, 248.98, 400.34, 567.86, 730.24, 879.12];
        let mut laps: Vec<super::LapInfo> = (0..6)
            .map(|i| super::LapInfo {
                lap: i as i64,
                start_time: starts[i],
                end_time: if i + 1 < 6 { starts[i + 1] } else { 900.0 },
                ..Default::default()
            })
            .collect();
        let lap_time = [(2.2125, 0.0), (248.98, 180.1586), (400.34, 151.3603), (567.86, 0.0), (730.24, 162.3766), (879.12, 148.8860)];
        let last_s1 = [(2.2125, 0.0), (248.98, 51.8277), (400.34, 40.4761), (567.86, 58.4755), (730.24, 39.9270), (879.12, 39.9576)];
        let last_s2 = [(2.2125, 0.0), (400.34, 107.2313), (567.86, 0.0), (730.24, 119.2223), (879.12, 0.0)];
        let cur_s1 = [(2.2125, 0.0), (120.64, 51.8277), (289.44, 40.4761), (458.8, 58.4755), (607.78, 39.9270), (770.2, 39.9576)];
        let cur_s2 = [(2.2125, 0.0), (356.2, 107.2313), (687.08, 119.2223)];
        super::apply_official_lap_data(&mut laps, &lap_time, &last_s1, &last_s2, &cur_s1, &cur_s2);
        laps
    }

    fn close(a: Option<f64>, b: f64) -> bool {
        a.map_or(false, |v| (v - b).abs() < 1e-3)
    }

    #[test]
    fn official_lap_data_matches_results_file() {
        let l = spa();
        assert!(close(l[0].game_time, 180.1586) && close(l[0].s1, 51.8277) && l[0].s2.is_none());
        assert!(close(l[1].game_time, 151.3603) && close(l[1].s2, 66.7552) && close(l[1].s3, 44.1291));
        assert_eq!(l[2].valid, Some(false));
        assert!(l[2].game_time.is_none() && close(l[2].s1, 58.4755) && l[2].s2.is_none());
        assert!(close(l[3].s2, 79.2953) && close(l[3].s3, 43.1543));
        // Tour 5 : pas de S2 dans ce tour → vide, pas celui du tour 4.
        assert!(close(l[4].game_time, 148.8860) && close(l[4].s1, 39.9576) && l[4].s2.is_none() && l[4].s3.is_none());
        // Dernier segment : enregistrement arrêté avant la ligne.
        assert!(l[5].game_time.is_none() && l[5].valid.is_none());
        let (times, best) = super::official_lap_times(&l);
        assert_eq!(times.len(), 5);
        assert_eq!(times[2], 0.0);
        // Meilleur = tour 2 (3 secteurs connus), comme le fichier de résultats ; le tour 5,
        // plus rapide mais sans S2, n'est pas retenu.
        assert!(close(best, 151.3603));
    }

    #[test]
    fn bucket_max_keeps_short_brake_spike() {
        let mut col = vec![0.0; 100];
        col[47] = 80.0;
        assert_eq!(super::bucket_max(&col, 40.0, 60.0), 80.0);
        assert_eq!(super::bucket_max(&col, 0.0, 10.0), 0.0);
    }
}

#[cfg(test)]
mod list_cache_tests {
    use super::{
        load_list_cache, read_file_summaries, save_list_cache, split_cached, TelemetryFileInfo, LIST_CACHE_VERSION,
    };
    use std::collections::{HashMap, HashSet};
    use std::path::PathBuf;

    fn info(path: &str, size: u64, mtime: i64) -> TelemetryFileInfo {
        TelemetryFileInfo {
            path: path.into(),
            filename: path.rsplit('/').next().unwrap_or(path).into(),
            track: "Fuji".into(),
            track_layout: String::new(),
            car_name: "Team #7".into(),
            car_model: String::new(),
            car_class: "Hyper".into(),
            session_type: "Practice".into(),
            driver: String::new(),
            weather: String::new(),
            recording_time: String::new(),
            size_bytes: size,
            mtime,
            best_lap: Some(91.5),
            duration_s: Some(600.0),
            lap_times: vec![92.0, 91.5],
            best_game_lap: Some(91.5),
        }
    }

    fn cache_db() -> rusqlite::Connection {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE telemetry_file_cache (path TEXT PRIMARY KEY, size_bytes INTEGER NOT NULL,
             mtime INTEGER NOT NULL, version INTEGER NOT NULL, info TEXT NOT NULL)",
        )
        .unwrap();
        c
    }

    /// Un fichier inchangé est repris du cache ; changé (taille ou date) ou inconnu, il est relu.
    #[test]
    fn unchanged_files_come_from_cache() {
        let mut cache: HashMap<String, (u64, i64, TelemetryFileInfo)> = HashMap::new();
        cache.insert("a.duckdb".into(), (10, 100, info("a.duckdb", 10, 100)));
        cache.insert("b.duckdb".into(), (20, 200, info("b.duckdb", 20, 200)));
        cache.insert("c.duckdb".into(), (30, 300, info("c.duckdb", 30, 300)));
        let files = vec![
            (PathBuf::from("a.duckdb"), 10, 100), // inchangé
            (PathBuf::from("b.duckdb"), 21, 200), // taille changée (enregistrement en cours)
            (PathBuf::from("c.duckdb"), 30, 301), // date changée
            (PathBuf::from("d.duckdb"), 40, 400), // nouveau
        ];
        let (known, to_read) = split_cached(files, &mut cache);
        assert_eq!(known.iter().map(|i| i.path.as_str()).collect::<Vec<_>>(), vec!["a.duckdb"]);
        assert_eq!(to_read, vec![PathBuf::from("b.duckdb"), PathBuf::from("c.duckdb"), PathBuf::from("d.duckdb")]);
    }

    /// Rangé puis relu à l'identique ; un fichier disparu du dossier est oublié ; un autre format est ignoré.
    #[test]
    fn cache_round_trip_and_cleanup() {
        let c = cache_db();
        let present: HashSet<String> = ["a.duckdb".to_string(), "b.duckdb".to_string()].into();
        save_list_cache(&c, &[info("a.duckdb", 10, 100), info("b.duckdb", 20, 200)], &present);
        let back = load_list_cache(&c);
        assert_eq!(back.len(), 2);
        let (size, mtime, a) = &back["a.duckdb"];
        assert_eq!((*size, *mtime), (10, 100));
        assert_eq!(a.lap_times, vec![92.0, 91.5]);
        assert_eq!(a.best_game_lap, Some(91.5));

        // b supprimé du dossier : oublié au rangement suivant.
        let only_a: HashSet<String> = ["a.duckdb".to_string()].into();
        save_list_cache(&c, &[], &only_a);
        assert_eq!(load_list_cache(&c).len(), 1);

        // Résumé d'un ancien format : relu, pas repris.
        c.execute("UPDATE telemetry_file_cache SET version = ?1", [LIST_CACHE_VERSION - 1]).unwrap();
        assert!(load_list_cache(&c).is_empty());
    }

    /// Lecture en parallèle : un résultat par fichier, dans l'ordre ; un fichier illisible donne `None`.
    #[test]
    fn parallel_read_keeps_order_and_skips_unreadable() {
        let dir = std::env::temp_dir().join(format!("lsv-telem-list-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let good = dir.join("good.duckdb");
        let _ = std::fs::remove_file(&good);
        {
            let c = duckdb::Connection::open(&good).unwrap();
            c.execute_batch(
                "CREATE TABLE metadata (key VARCHAR, value VARCHAR);
                 INSERT INTO metadata VALUES ('TrackName', 'Fuji Speedway'), ('CarName', 'Team #7');
                 CREATE TABLE \"GPS Time\" (value DOUBLE);
                 INSERT INTO \"GPS Time\" VALUES (100.0), (160.0), (700.0);",
            )
            .unwrap();
        }
        let bad = dir.join("bad.duckdb");
        std::fs::write(&bad, b"pas une base").unwrap();
        let paths = vec![bad.clone(), good.clone(), dir.join("absent.duckdb"), good.clone()];
        let out = read_file_summaries(&paths);
        assert_eq!(out.len(), 4);
        assert!(out[0].is_none());
        assert!(out[2].is_none());
        for i in [1, 3] {
            let info = out[i].as_ref().expect("fichier lisible");
            assert_eq!(info.duration_s, Some(600.0));
            assert!(info.path.ends_with("good.duckdb"));
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// Essai manuel sur un dossier réel : `LSV_TELEM_DIR=<dossier> cargo test --lib real_folder_timing -- --ignored --nocapture`.
#[cfg(test)]
mod real_folder_timing {
    #[test]
    #[ignore]
    fn real_folder_timing() {
        let dir = std::env::var("LSV_TELEM_DIR").expect("LSV_TELEM_DIR");
        let paths: Vec<std::path::PathBuf> = std::fs::read_dir(dir).unwrap().flatten().map(|e| e.path())
            .filter(|p| p.extension().map(|e| e == "duckdb").unwrap_or(false)).collect();
        let t = std::time::Instant::now();
        let out = super::read_file_summaries(&paths);
        let ok: Vec<_> = out.iter().flatten().collect();
        println!("{} fichiers, {} lus en {:.2} s", paths.len(), ok.len(), t.elapsed().as_secs_f64());
        for f in ok.iter().take(3) {
            println!("{} | {} | {} | durée {:?} | chronos {} | meilleur {:?}", f.track, f.car_name, f.session_type, f.duration_s, f.lap_times.len(), f.best_lap);
        }
    }
}

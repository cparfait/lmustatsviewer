//! Commande de détail d'une session (page Race Details).
//!
//! Renvoie toutes les données d'une session : infos, classement (tous les
//! pilotes), tours, événements de flux. Le frontend en dérive les 8 onglets V1
//! (`race_details.php`).

use rusqlite::{OptionalExtension, Row};
use serde::Serialize;
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;

#[derive(Debug, Serialize)]
pub struct SessionInfo {
    pub id: i64,
    pub event_id: i64,
    pub session_type: String,
    pub timestamp: i64,
    pub track: String,
    pub track_course: String,
    pub track_event: String,
    pub setting: String,
    pub game_version: String,
    pub participants: i64,
    pub session_laps: i64,
    pub session_minutes: i64,
    pub track_length: f64,
    pub race_time: f64,
    pub mech_fail_rate: i64,
    pub damage_mult: i64,
    pub fuel_mult: f64,
    pub tire_mult: f64,
    pub vehicles_allowed: String,
    pub filename: String,
    /// Serveur de la séance (vide hors ligne).
    pub server_name: String,
    /// 1 = serveur dédié, 0 = hébergé par un joueur, -1 = inconnu.
    pub dedicated: i32,
}

#[derive(Debug, Serialize)]
pub struct ResultRow {
    pub id: i64,
    pub driver_name: String,
    pub is_player: bool,
    pub veh_name: String,
    pub car_type: String,
    pub car_class: String,
    pub unique_car_name: String,
    pub car_number: i64,
    pub team_name: String,
    pub control_aids: String,
    pub position: i64,
    pub class_position: i64,
    pub grid_pos: i64,
    pub class_grid_pos: i64,
    pub laps_count: i64,
    pub laps_led: i64,
    pub finish_time: Option<f64>,
    pub finish_status: String,
    pub pitstops: i64,
    pub best_lap: Option<f64>,
    pub best_lap_s1: Option<f64>,
    pub best_lap_s2: Option<f64>,
    pub best_lap_s3: Option<f64>,
    pub abs_best_s1: Option<f64>,
    pub abs_best_s2: Option<f64>,
    pub abs_best_s3: Option<f64>,
    pub optimal_lap: Option<f64>,
    pub vmax: Option<f64>,
    pub progression: Option<i64>,
    pub total_laps_valid: i64,
    pub start_fuel: Option<f64>,
    pub finish_fuel: Option<f64>,
    pub median_lap: Option<f64>,
    pub std_dev: Option<f64>,
    pub avg_best_5: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct LapRow {
    pub driver_name: String,
    pub lap_num: i64,
    pub position: i64,
    pub lap_time: Option<f64>,
    pub s1: Option<f64>,
    pub s2: Option<f64>,
    pub s3: Option<f64>,
    pub top_speed: Option<f64>,
    pub fuel: Option<f64>,
    pub fuel_used: Option<f64>,
    pub twfl: Option<f64>,
    pub twfr: Option<f64>,
    pub twrl: Option<f64>,
    pub twrr: Option<f64>,
    pub fcompound: String,
    pub rcompound: String,
    pub is_pit: bool,
    pub is_valid: bool,
    /// Heure de session au début du tour (s) ; `None` si inconnue.
    pub et: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct StreamEventRow {
    pub event_type: String,
    pub et: f64,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct SiblingSession {
    pub id: i64,
    pub session_type: String,
}

#[derive(Debug, Serialize)]
pub struct SessionDetail {
    pub session: SessionInfo,
    /// Autres sessions du même événement (sélecteur Essais/Qualif/Course).
    pub siblings: Vec<SiblingSession>,
    pub results: Vec<ResultRow>,
    pub laps: Vec<LapRow>,
    pub stream: Vec<StreamEventRow>,
}

fn map_result(row: &Row) -> rusqlite::Result<ResultRow> {
    Ok(ResultRow {
        id: row.get("id")?,
        driver_name: row.get("driver_name")?,
        is_player: row.get::<_, i64>("is_player")? != 0,
        veh_name: row.get("veh_name")?,
        car_type: row.get("car_type")?,
        car_class: row.get("car_class")?,
        unique_car_name: row.get("unique_car_name")?,
        car_number: row.get("car_number")?,
        team_name: row.get("team_name")?,
        control_aids: row.get("control_aids")?,
        position: row.get("position")?,
        class_position: row.get("class_position")?,
        grid_pos: row.get("grid_pos")?,
        class_grid_pos: row.get("class_grid_pos")?,
        laps_count: row.get("laps_count")?,
        laps_led: row.get("laps_led")?,
        finish_time: row.get("finish_time")?,
        finish_status: row.get("finish_status")?,
        pitstops: row.get("pitstops")?,
        best_lap: row.get("best_lap")?,
        best_lap_s1: row.get("best_lap_s1")?,
        best_lap_s2: row.get("best_lap_s2")?,
        best_lap_s3: row.get("best_lap_s3")?,
        abs_best_s1: row.get("abs_best_s1")?,
        abs_best_s2: row.get("abs_best_s2")?,
        abs_best_s3: row.get("abs_best_s3")?,
        optimal_lap: row.get("optimal_lap")?,
        vmax: row.get("vmax")?,
        progression: row.get("progression")?,
        total_laps_valid: row.get("total_laps_valid")?,
        start_fuel: row.get("start_fuel")?,
        finish_fuel: row.get("finish_fuel")?,
        median_lap: row.get("median_lap")?,
        std_dev: row.get("std_dev")?,
        avg_best_5: row.get("avg_best_5")?,
    })
}

/// Complète l'heure de début des tours (`laps.et`) d'une session indexée avant l'ajout de
/// la colonne, en relisant son fichier XML (une seule fois : ensuite les valeurs sont là).
/// Sans fichier ou sans valeur dans le fichier : rien, sans erreur.
fn backfill_lap_starts(conn: &rusqlite::Connection, session_id: i64, session_type: &str, timestamp: i64) {
    let missing: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM laps WHERE session_id = ?1 AND et IS NULL",
            [session_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let known: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM laps WHERE session_id = ?1 AND et IS NOT NULL",
            [session_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if missing == 0 || known > 0 {
        return;
    }
    let path: Option<String> = conn
        .query_row(
            "SELECT x.file_path FROM sessions s JOIN xml_index x ON x.id = s.xml_id WHERE s.id = ?1",
            [session_id],
            |r| r.get(0),
        )
        .ok();
    let Some(path) = path else { return };
    let Ok(parsed) = crate::xml_parser::parse_xml_file(std::path::Path::new(&path)) else { return };
    let Some(ps) = parsed
        .sessions
        .iter()
        .find(|s| s.session_type == session_type && s.timestamp == timestamp)
        .or_else(|| parsed.sessions.iter().find(|s| s.session_type == session_type))
    else {
        return;
    };
    let Ok(tx) = conn.unchecked_transaction() else { return };
    for d in &ps.drivers {
        for lap in &d.laps {
            if let Some(et) = lap.et {
                let _ = tx.execute(
                    "UPDATE laps SET et = ?1 WHERE session_id = ?2 AND driver_name = ?3 AND lap_num = ?4",
                    rusqlite::params![et, session_id, d.name, lap.lap_num],
                );
            }
        }
    }
    let _ = tx.commit();
}

#[tauri::command(async)]
pub fn get_session_detail(
    session_id: i64,
    db: State<'_, DbState>,
) -> Result<SessionDetail, AppError> {
    session_detail_in(&*get_conn(&db)?, session_id)
}

fn session_detail_in(conn: &rusqlite::Connection, session_id: i64) -> Result<SessionDetail, AppError> {
    // --- Session + infos XML ---
    let session = conn
        .query_row(
            "SELECT s.id, s.event_id, s.session_type, s.timestamp, s.track,
                    s.track_course, s.setting, s.game_version, s.participants,
                    s.session_laps, s.session_minutes, x.track_event, x.track_length,
                    x.race_time, x.mech_fail_rate, x.damage_mult, x.fuel_mult,
                    x.tire_mult, x.vehicles_allowed, x.filename, x.server_name, x.dedicated
             FROM sessions s JOIN xml_index x ON x.id = s.xml_id
             WHERE s.id = ?1",
            [session_id],
            |row| {
                Ok(SessionInfo {
                    id: row.get(0)?,
                    event_id: row.get(1)?,
                    session_type: row.get(2)?,
                    timestamp: row.get(3)?,
                    track: row.get(4)?,
                    track_course: row.get(5)?,
                    setting: row.get(6)?,
                    game_version: row.get(7)?,
                    participants: row.get(8)?,
                    session_laps: row.get(9)?,
                    session_minutes: row.get(10)?,
                    track_event: row.get(11)?,
                    track_length: row.get(12)?,
                    race_time: row.get(13)?,
                    mech_fail_rate: row.get(14)?,
                    damage_mult: row.get(15)?,
                    fuel_mult: row.get(16)?,
                    tire_mult: row.get(17)?,
                    vehicles_allowed: row.get(18)?,
                    filename: row.get(19)?,
                    server_name: row.get(20)?,
                    dedicated: row.get(21)?,
                })
            },
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                AppError::NotFound(format!("session {session_id} introuvable"))
            }
            other => AppError::Database(format!("session detail: {other}")),
        })?;

    // --- Sessions sœurs du même événement ---
    // On filtre aussi sur le circuit : deux événements de circuits différents
    // partageant par accident le même timestamp (donc le même event_id, cf.
    // `recompute_event_ids`) ne doivent jamais mélanger leurs sessions.
    let mut stmt_sib = conn
        .prepare(
            "SELECT id, session_type FROM sessions WHERE event_id = ?1 AND track = ?2
             ORDER BY CASE session_type WHEN 'Race' THEN 0 WHEN 'Qualify' THEN 1
                      ELSE 2 END, timestamp",
        )
        .map_err(|e| AppError::Database(format!("siblings: {e}")))?;
    let siblings: Vec<SiblingSession> = stmt_sib
        .query_map(rusqlite::params![session.event_id, session.track], |row| {
            Ok(SiblingSession {
                id: row.get(0)?,
                session_type: row.get(1)?,
            })
        })
        .map_err(|e| AppError::Database(format!("siblings map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("siblings collect: {e}")))?;

    // --- Classement (tous les pilotes) ---
    let mut stmt_res = conn
        .prepare("SELECT * FROM results WHERE session_id = ?1 ORDER BY position ASC")
        .map_err(|e| AppError::Database(format!("results: {e}")))?;
    let mut results: Vec<ResultRow> = stmt_res
        .query_map([session_id], map_result)
        .map_err(|e| AppError::Database(format!("results map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("results collect: {e}")))?;

    // --- Tours (tous les pilotes) ---
    // Session indexée avant la colonne `et` : on la complète depuis le fichier.
    backfill_lap_starts(conn, session_id, &session.session_type, session.timestamp);
    let mut stmt_laps = conn
        .prepare(
            "SELECT driver_name, lap_num, position, lap_time, s1, s2, s3,
                    top_speed, fuel, fuel_used, twfl, twfr, twrl, twrr,
                    fcompound, rcompound, is_pit, is_valid, et
             FROM laps WHERE session_id = ?1 ORDER BY driver_name, lap_num",
        )
        .map_err(|e| AppError::Database(format!("laps: {e}")))?;
    let mut laps: Vec<LapRow> = stmt_laps
        .query_map([session_id], |row| {
            Ok(LapRow {
                driver_name: row.get(0)?,
                lap_num: row.get(1)?,
                position: row.get(2)?,
                lap_time: row.get(3)?,
                s1: row.get(4)?,
                s2: row.get(5)?,
                s3: row.get(6)?,
                top_speed: row.get(7)?,
                fuel: row.get(8)?,
                fuel_used: row.get(9)?,
                twfl: row.get(10)?,
                twfr: row.get(11)?,
                twrl: row.get(12)?,
                twrr: row.get(13)?,
                fcompound: row.get(14)?,
                rcompound: row.get(15)?,
                is_pit: row.get::<_, i64>(16)? != 0,
                is_valid: row.get::<_, i64>(17)? != 0,
                et: row.get(18)?,
            })
        })
        .map_err(|e| AppError::Database(format!("laps map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("laps collect: {e}")))?;

    // En ligne, le XML n'a ni carburant ni usure par tour : relevés en direct.
    super::live_record::fill_detail(conn, session_id, &mut results, &mut laps);

    // --- Événements de flux (chat, pénalités, incidents…) ---
    let mut stmt_stream = conn
        .prepare(
            "SELECT event_type, et, text FROM stream_events
             WHERE session_id = ?1 ORDER BY et",
        )
        .map_err(|e| AppError::Database(format!("stream: {e}")))?;
    let stream: Vec<StreamEventRow> = stmt_stream
        .query_map([session_id], |row| {
            Ok(StreamEventRow {
                event_type: row.get(0)?,
                et: row.get(1)?,
                text: row.get(2)?,
            })
        })
        .map_err(|e| AppError::Database(format!("stream map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("stream collect: {e}")))?;

    Ok(SessionDetail {
        session,
        siblings,
        results,
        laps,
        stream,
    })
}

// ── Graphe de tours ────────────────────────────────────────────────────────────

/// Tour allégé pour le graphe (frontend `LapChartModal`).
#[derive(Debug, Serialize)]
pub struct ChartLapRow {
    pub lap_num: i64,
    pub position: i64,
    pub lap_time: Option<f64>,
    pub s1: Option<f64>,
    pub s2: Option<f64>,
    pub s3: Option<f64>,
    pub fuel: Option<f64>,
    pub fuel_used: Option<f64>,
    pub fcompound: String,
    pub is_pit: bool,
    pub is_valid: bool,
}

/// Payload complet pour le graphe d'une session.
#[derive(Debug, Serialize)]
pub struct LapChartData {
    pub session_id: i64,
    pub track: String,
    pub track_course: String,
    pub session_type: String,
    pub timestamp: i64,
    pub car_type: String,
    pub unique_car_name: String,
    pub car_class: String,
    /// Tours du joueur, ordonnés par lap_num.
    pub laps: Vec<ChartLapRow>,
    /// Meilleur tour perso sur ce circuit + voiture (toutes sessions).
    pub personal_record: Option<f64>,
    /// Meilleur tour de la classe dans cette session.
    pub class_best: Option<f64>,
}

/// Session candidate pour la comparaison dans le graphe.
#[derive(Debug, Serialize)]
pub struct ChartCompareSession {
    pub session_id: i64,
    pub session_type: String,
    pub timestamp: i64,
    pub best_lap: Option<f64>,
    pub laps_count: i64,
}

/// Renvoie les données nécessaires au graphe de tours d'une session :
/// tours du joueur + record perso + meilleur de classe.
#[tauri::command]
pub fn get_lap_chart_data(
    session_id: i64,
    db: State<'_, DbState>,
) -> Result<LapChartData, AppError> {
    lap_chart_in(&*get_conn(&db)?, session_id)
}

fn lap_chart_in(conn: &rusqlite::Connection, session_id: i64) -> Result<LapChartData, AppError> {
    // Infos session + résultat joueur
    let (session_type, timestamp, track, track_course, car_type, unique_car_name, car_class, result_id) =
        conn.query_row(
            "SELECT s.session_type, s.timestamp, s.track, s.track_course,
                    r.car_type, r.unique_car_name, r.car_class, r.id
             FROM sessions s
             JOIN results r ON r.session_id = s.id AND r.is_player = 1
             WHERE s.id = ?1
             LIMIT 1",
            [session_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, i64>(7)?,
                ))
            },
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                AppError::NotFound(format!("session {session_id} : aucun résultat joueur"))
            }
            other => AppError::Database(format!("lap chart info: {other}")),
        })?;

    // Tours du joueur
    let mut stmt = conn
        .prepare(
            "SELECT lap_num, position, lap_time, s1, s2, s3, fuel, fuel_used,
                    fcompound, is_pit, is_valid
             FROM laps WHERE result_id = ?1 ORDER BY lap_num",
        )
        .map_err(|e| AppError::Database(format!("lap chart laps prepare: {e}")))?;

    let laps: Vec<ChartLapRow> = stmt
        .query_map([result_id], |row| {
            Ok(ChartLapRow {
                lap_num: row.get(0)?,
                position: row.get(1)?,
                lap_time: row.get(2)?,
                s1: row.get(3)?,
                s2: row.get(4)?,
                s3: row.get(5)?,
                fuel: row.get(6)?,
                fuel_used: row.get(7)?,
                fcompound: row.get(8)?,
                is_pit: row.get::<_, i64>(9)? != 0,
                is_valid: row.get::<_, i64>(10)? != 0,
            })
        })
        .map_err(|e| AppError::Database(format!("lap chart laps map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("lap chart laps collect: {e}")))?;

    // Record personnel toutes sessions (même circuit + voiture)
    let personal_record: Option<f64> = conn
        .query_row(
            "SELECT MIN(r.best_lap)
             FROM results r
             JOIN sessions s ON s.id = r.session_id
             WHERE r.is_player = 1
               AND s.track = ?1
               AND s.track_course = ?2
               AND r.unique_car_name = ?3
               AND r.best_lap > 0",
            rusqlite::params![track, track_course, unique_car_name],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| AppError::Database(format!("personal record: {e}")))?
        .flatten();

    // Meilleur tour de la classe dans cette session
    let class_best: Option<f64> = conn
        .query_row(
            "SELECT MIN(best_lap) FROM results
             WHERE session_id = ?1 AND car_class = ?2 AND best_lap > 0",
            rusqlite::params![session_id, car_class],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| AppError::Database(format!("class best: {e}")))?
        .flatten();

    Ok(LapChartData {
        session_id,
        track,
        track_course,
        session_type,
        timestamp,
        car_type,
        unique_car_name,
        car_class,
        laps,
        personal_record,
        class_best,
    })
}

/// Renvoie la liste des sessions du joueur sur le même circuit + voiture,
/// pour la fonctionnalité « Comparer avec une autre session ».
#[tauri::command]
pub fn get_chart_compare_sessions(
    session_id: i64,
    db: State<'_, DbState>,
) -> Result<Vec<ChartCompareSession>, AppError> {
    let conn = get_conn(&db)?;

    // Circuit + voiture de la session de référence
    let (track, track_course, unique_car_name): (String, String, String) = conn
        .query_row(
            "SELECT s.track, s.track_course, r.unique_car_name
             FROM sessions s
             JOIN results r ON r.session_id = s.id AND r.is_player = 1
             WHERE s.id = ?1 LIMIT 1",
            [session_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| AppError::Database(format!("compare sessions base: {e}")))?;

    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.session_type, s.timestamp, r.best_lap, r.total_laps_valid
             FROM sessions s
             JOIN results r ON r.session_id = s.id AND r.is_player = 1
             WHERE s.track = ?1
               AND s.track_course = ?2
               AND r.unique_car_name = ?3
               AND r.total_laps_valid > 0
               AND s.id != ?4
             ORDER BY r.best_lap ASC NULLS LAST
             LIMIT 30",
        )
        .map_err(|e| AppError::Database(format!("compare sessions prepare: {e}")))?;

    let sessions: Vec<ChartCompareSession> = stmt
        .query_map(
            rusqlite::params![track, track_course, unique_car_name, session_id],
            |row| {
                Ok(ChartCompareSession {
                    session_id: row.get(0)?,
                    session_type: row.get(1)?,
                    timestamp: row.get(2)?,
                    best_lap: row.get(3)?,
                    laps_count: row.get(4)?,
                })
            },
        )
        .map_err(|e| AppError::Database(format!("compare sessions map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("compare sessions collect: {e}")))?;

    Ok(sessions)
}

// ── Contacts : carte cumulée par tracé, historique des pilotes ───────────────────

/// Tour allégé du joueur pour situer un contact dans le tour.
#[derive(Debug, Serialize)]
pub struct ContactLapRow {
    pub lap_num: i64,
    pub et: Option<f64>,
    pub lap_time: Option<f64>,
    pub s1: Option<f64>,
    pub s2: Option<f64>,
}

/// Une séance du joueur sur un tracé : de quoi situer ses contacts (carte cumulée).
#[derive(Debug, Serialize)]
pub struct TrackContactSession {
    pub session_id: i64,
    pub session_type: String,
    pub timestamp: i64,
    pub player: String,
    pub track_length: f64,
    pub finish_time: Option<f64>,
    pub best_lap_s1: Option<f64>,
    pub best_lap_s2: Option<f64>,
    pub best_lap_s3: Option<f64>,
    pub laps: Vec<ContactLapRow>,
    /// Lignes `Incident` où le nom du joueur apparaît (filtrage fin côté TypeScript).
    pub incidents: Vec<StreamEventRow>,
}

/// Séances du joueur sur ce tracé (les 200 plus récentes), avec ses tours et les
/// lignes de contact qui le citent. Base locale seulement.
#[tauri::command(async)]
pub fn get_track_contact_sessions(
    track: String,
    track_course: String,
    db: State<'_, DbState>,
) -> Result<Vec<TrackContactSession>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.session_type, s.timestamp, r.driver_name, x.track_length,
                    r.finish_time, r.best_lap_s1, r.best_lap_s2, r.best_lap_s3
             FROM sessions s
             JOIN xml_index x ON x.id = s.xml_id
             JOIN results r ON r.session_id = s.id AND r.is_player = 1
             WHERE s.track = ?1 AND s.track_course = ?2
             ORDER BY s.timestamp DESC
             LIMIT 200",
        )
        .map_err(|e| AppError::Database(format!("track contacts: {e}")))?;
    let heads: Vec<TrackContactSession> = stmt
        .query_map(rusqlite::params![track, track_course], |row| {
            Ok(TrackContactSession {
                session_id: row.get(0)?,
                session_type: row.get(1)?,
                timestamp: row.get(2)?,
                player: row.get(3)?,
                track_length: row.get::<_, Option<f64>>(4)?.unwrap_or(0.0),
                finish_time: row.get(5)?,
                best_lap_s1: row.get(6)?,
                best_lap_s2: row.get(7)?,
                best_lap_s3: row.get(8)?,
                laps: Vec::new(),
                incidents: Vec::new(),
            })
        })
        .map_err(|e| AppError::Database(format!("track contacts map: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("track contacts collect: {e}")))?;

    let mut out = Vec::with_capacity(heads.len());
    for mut s in heads {
        let mut inc = conn
            .prepare_cached(
                "SELECT event_type, et, text FROM stream_events
                 WHERE session_id = ?1 AND event_type = 'Incident' AND instr(text, ?2) > 0
                 ORDER BY et",
            )
            .map_err(|e| AppError::Database(format!("track contacts stream: {e}")))?;
        s.incidents = inc
            .query_map(rusqlite::params![s.session_id, s.player], |row| {
                Ok(StreamEventRow { event_type: row.get(0)?, et: row.get(1)?, text: row.get(2)? })
            })
            .map_err(|e| AppError::Database(format!("track contacts stream map: {e}")))?
            .collect::<Result<_, _>>()
            .map_err(|e| AppError::Database(format!("track contacts stream collect: {e}")))?;
        if s.incidents.is_empty() {
            // Aucun contact : inutile de charger les tours.
            out.push(s);
            continue;
        }
        backfill_lap_starts(&conn, s.session_id, &s.session_type, s.timestamp);
        let mut laps = conn
            .prepare_cached(
                "SELECT lap_num, et, lap_time, s1, s2 FROM laps
                 WHERE session_id = ?1 AND driver_name = ?2 ORDER BY lap_num",
            )
            .map_err(|e| AppError::Database(format!("track contacts laps: {e}")))?;
        s.laps = laps
            .query_map(rusqlite::params![s.session_id, s.player], |row| {
                Ok(ContactLapRow {
                    lap_num: row.get(0)?,
                    et: row.get(1)?,
                    lap_time: row.get(2)?,
                    s1: row.get(3)?,
                    s2: row.get(4)?,
                })
            })
            .map_err(|e| AppError::Database(format!("track contacts laps map: {e}")))?
            .collect::<Result<_, _>>()
            .map_err(|e| AppError::Database(format!("track contacts laps collect: {e}")))?;
        out.push(s);
    }
    Ok(out)
}

/// Passé d'un pilote dans les séances du joueur (base locale).
#[derive(Debug, Serialize, PartialEq)]
pub struct DriverContactHistory {
    pub name: String,
    /// Séances où il apparaît au classement.
    pub sessions: i64,
    /// Heures de roulage connues (tours valides).
    pub hours: f64,
    /// Contacts voiture contre voiture qu'il a signalés (doublons exacts retirés).
    pub car_contacts: i64,
    /// Dont chocs forts (intensité ≥ 1000).
    pub hard_contacts: i64,
}

/// `Nom(12) reported contact (1769.18) with another vehicle X(3)` → (« Nom », voiture ?, intensité).
fn contact_reporter(text: &str) -> Option<(&str, bool, f64)> {
    let t = text.trim();
    let at = t.find(" reported contact (")?;
    let head = &t[..at];
    let name = match head.rfind('(') {
        Some(p) if head.ends_with(')') => head[..p].trim(),
        _ => head.trim(),
    };
    let rest = &t[at + " reported contact (".len()..];
    let close = rest.find(')')?;
    let force: f64 = rest[..close].trim().parse().ok()?;
    let car = rest[close..].contains("with another vehicle");
    Some((name, car, force))
}

/// Contacts de toutes les séances. Premier tour des courses exclu (contacts souvent subis
/// dans le peloton) : avant le début du tour 2 de la première voiture, calculé UNE fois par
/// séance — la même recherche refaite pour chaque contact tenait la base plus d'une seconde
/// en pleine course (160 séances).
const CONTACTS_SQL: &str = "WITH second_lap AS (
        SELECT session_id, MIN(et) AS et FROM laps WHERE lap_num = 2 GROUP BY session_id)
     SELECT DISTINCT e.session_id, e.et, e.text FROM stream_events e
     JOIN sessions s ON s.id = e.session_id
     LEFT JOIN second_lap l ON l.session_id = e.session_id
     WHERE e.event_type = 'Incident' AND instr(e.text, ' reported contact (') > 0
       AND NOT (s.session_type LIKE 'Race%' AND e.et < COALESCE(l.et, 0))";

/// Contacts passés des pilotes cités (tous les fichiers de résultats indexés).
#[tauri::command(async)]
pub fn get_driver_contact_history(
    names: Vec<String>,
    db: State<'_, DbState>,
) -> Result<Vec<DriverContactHistory>, AppError> {
    let conn = get_conn(&db)?;
    let wanted: std::collections::HashSet<String> =
        names.iter().map(|n| n.trim().to_string()).filter(|n| !n.is_empty()).collect();
    let mut by: std::collections::HashMap<String, DriverContactHistory> = wanted
        .iter()
        .map(|n| {
            (
                n.clone(),
                DriverContactHistory { name: n.clone(), sessions: 0, hours: 0.0, car_contacts: 0, hard_contacts: 0 },
            )
        })
        .collect();
    if by.is_empty() {
        return Ok(Vec::new());
    }
    {
        let mut stmt = conn
            .prepare("SELECT driver_name, COUNT(*), COALESCE(SUM(total_lap_time), 0) FROM results GROUP BY driver_name")
            .map_err(|e| AppError::Database(format!("driver history: {e}")))?;
        let rows = stmt
            .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?, row.get::<_, f64>(2)?)))
            .map_err(|e| AppError::Database(format!("driver history map: {e}")))?;
        for r in rows.flatten() {
            if let Some(h) = by.get_mut(r.0.trim()) {
                h.sessions += r.1;
                h.hours += r.2 / 3600.0;
            }
        }
    }
    {
        let mut stmt = conn
            .prepare(CONTACTS_SQL)
            .map_err(|e| AppError::Database(format!("driver contacts: {e}")))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(2))
            .map_err(|e| AppError::Database(format!("driver contacts map: {e}")))?;
        for text in rows.flatten() {
            let Some((name, car, force)) = contact_reporter(&text) else { continue };
            if !car {
                continue;
            }
            if let Some(h) = by.get_mut(name) {
                h.car_contacts += 1;
                if force >= 1000.0 {
                    h.hard_contacts += 1;
                }
            }
        }
    }
    let mut out: Vec<DriverContactHistory> = by.into_values().collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[cfg(test)]
mod contact_tests {
    use super::{contact_reporter, CONTACTS_SQL};

    #[test]
    fn first_race_lap_contacts_are_left_out() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime) VALUES (1, 'a', 'a', 0), (2, 'b', 'b', 0), (3, 'c', 'c', 0);
             INSERT INTO sessions (id, xml_id, session_type) VALUES (1, 1, 'Race'), (2, 2, 'Practice1'), (3, 3, 'Race');
             INSERT INTO results (id, session_id, driver_name) VALUES (1, 1, 'A'), (2, 1, 'B'), (3, 2, 'A'), (4, 3, 'A');
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, et) VALUES
               (1, 1, 'A', 1, 5.0), (1, 1, 'A', 2, 110.0), (2, 1, 'B', 2, 100.0), (3, 2, 'A', 2, 100.0), (4, 3, 'A', 2, NULL);
             INSERT INTO stream_events (session_id, event_type, et, text) VALUES
               (1, 'Incident', 50.0, 'A(1) reported contact (10.0) with another vehicle B(2)'),
               (1, 'Incident', 105.0, 'A(1) reported contact (11.0) with another vehicle B(2)'),
               (1, 'Incident', 105.0, 'A(1) reported contact (11.0) with another vehicle B(2)'),
               (1, 'Incident', 200.0, 'A(1) reports new aero damage'),
               (2, 'Incident', 50.0, 'A(1) reported contact (12.0) with another vehicle B(2)'),
               (3, 'Incident', 50.0, 'A(1) reported contact (13.0) with another vehicle B(2)');",
        )
        .unwrap();
        let mut stmt = conn.prepare(CONTACTS_SQL).unwrap();
        let mut got: Vec<(i64, f64)> =
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect();
        got.sort_by(|a, b| a.partial_cmp(b).unwrap());
        // Course 1 : le début du tour 2 est celui de la première voiture (100 s), doublon retiré.
        // Course 3 : début du tour 2 inconnu, rien n'est exclu.
        assert_eq!(got, vec![(1, 105.0), (2, 50.0), (3, 50.0)]);
    }

    #[test]
    fn reporter_of_a_contact_line() {
        assert_eq!(
            contact_reporter("Jean (Le) Pilote(7) reported contact (174.21) with another vehicle Paul(10)"),
            Some(("Jean (Le) Pilote", true, 174.21))
        );
        assert_eq!(contact_reporter("Paul(3) reported contact (23.40) with Immovable"), Some(("Paul", false, 23.4)));
        assert_eq!(contact_reporter("Paul(3) reports new aero damage"), None);
    }
}

#[cfg(test)]
mod detail_tests {
    use super::*;

    /// Course à Spa (3 pilotes), sa qualif, une course à Monza notée au même événement, et une
    /// séance plus ancienne à Spa sur un autre tracé.
    fn base() -> rusqlite::Connection {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime) VALUES
               (1, 'a', 'absent.xml', 0), (2, 'b', 'absent.xml', 0), (3, 'c', 'absent.xml', 0), (4, 'd', 'absent.xml', 0);
             INSERT INTO sessions (id, xml_id, event_id, session_type, track, track_course, timestamp) VALUES
               (1, 1, 7, 'Race', 'Spa', 'Spa', 300), (2, 2, 7, 'Qualify', 'Spa', 'Spa', 200),
               (3, 3, 7, 'Race', 'Monza', 'Monza', 300), (4, 4, 9, 'Race', 'Spa', 'Spa Court', 100);
             INSERT INTO results (id, session_id, driver_name, is_player, position, car_class, unique_car_name, best_lap) VALUES
               (1, 1, 'Moi', 1, 2, 'GT3', 'A', 141.0), (2, 1, 'Autre', 0, 1, 'GT3', 'A', 139.0),
               (3, 1, 'Zero', 0, 3, 'GT3', 'A', 0.0), (4, 1, 'Proto', 0, 4, 'Hyper', 'P', 120.0),
               (5, 2, 'Moi', 1, 1, 'GT3', 'A', 140.0), (6, 3, 'Moi', 1, 1, 'GT3', 'A', 110.0),
               (7, 4, 'Moi', 1, 1, 'GT3', 'A', 90.0);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, is_pit, is_valid, et) VALUES
               (1, 1, 'Moi', 2, 141.0, 1, 1, 150.0), (1, 1, 'Moi', 1, NULL, 0, 0, 0.0), (2, 1, 'Autre', 1, 139.0, 0, 1, 0.0);",
        )
        .unwrap();
        conn
    }

    #[test]
    fn detail_of_one_session_only() {
        let d = session_detail_in(&base(), 1).unwrap();
        assert_eq!(d.results.iter().map(|r| r.driver_name.as_str()).collect::<Vec<_>>(), ["Autre", "Moi", "Zero", "Proto"]);
        assert!(d.results[1].is_player);
        // Même numéro d'événement sur un autre circuit : pas une séance sœur.
        assert_eq!(d.siblings.iter().map(|s| s.id).collect::<Vec<_>>(), [1, 2], "course puis qualif");
        let mine: Vec<_> = d.laps.iter().filter(|l| l.driver_name == "Moi").collect();
        assert_eq!(mine.iter().map(|l| (l.lap_num, l.lap_time, l.is_pit, l.is_valid)).collect::<Vec<_>>(), [
            (1, None, false, false),
            (2, Some(141.0), true, true),
        ]);
        assert!(matches!(session_detail_in(&base(), 99), Err(AppError::NotFound(_))));
    }

    #[test]
    fn chart_record_is_mine_on_the_same_layout() {
        let c = lap_chart_in(&base(), 1).unwrap();
        assert_eq!(c.laps.iter().map(|l| l.lap_num).collect::<Vec<_>>(), [1, 2], "mes tours seulement");
        assert_eq!(c.personal_record, Some(140.0), "ni un autre pilote, ni un autre tracé");
        assert_eq!(c.class_best, Some(139.0), "ni 0, ni une autre classe");
        assert!(matches!(lap_chart_in(&base(), 99), Err(AppError::NotFound(_))));
    }
}

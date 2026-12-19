//! Commandes de requête pour le Dashboard et la liste des Sessions.
//!
//! Réécriture des règles de `includes/queries.php`, `index.php` et
//! `sessions.php` de la V1. « Sessions du joueur » = lignes `results` où
//! `is_player = 1`, jointes à `sessions`.

use rusqlite::{params_from_iter, types::Value, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;
use crate::models::{class_order, class_order_sql, BestSectors};

// ===========================================================================
// Dashboard — statistiques globales
// ===========================================================================

#[derive(Debug, Default, Serialize)]
pub struct DashboardStats {
    /// Tous les tours (valides + invalides) depuis la table `laps`.
    pub total_laps: i64,
    /// Tours valides (4 chronos, `models::is_lap_valid`).
    pub total_laps_valid: i64,
    /// Tours avec `is_valid = 0` (tours partiels, sorties des stands…).
    pub total_laps_invalid: i64,
    pub total_driving_hours: f64,
    /// Distance en km sur les tours valides (tours valides × longueur du circuit).
    pub total_distance_km: f64,
    /// Distance en km sur tous les tours (valides + invalides × longueur du circuit).
    pub total_distance_all_km: f64,
    pub total_sessions: i64,
    pub best_finish: Option<i64>,
    pub best_progression: Option<i64>,
    pub podiums: i64,
    pub wins: i64,
    pub top10: i64,
    /// Résultats sur les courses EN LIGNE (setting = Multiplayer) uniquement.
    pub online_wins: i64,
    pub online_podiums: i64,
    pub online_top5: i64,
    pub online_top10: i64,
    /// Bilan des courses en ligne : total, finies « normalement », abandons.
    pub online_races_total: i64,
    pub online_races_finished: i64,
    pub online_dnf: i64,
    /// Progression moyenne (places gagnées/perdues) sur les courses en ligne finies.
    pub online_avg_progression: Option<f64>,
    /// Résultats sur les courses HORS LIGNE (setting != Multiplayer) uniquement.
    pub offline_wins: i64,
    pub offline_podiums: i64,
    pub offline_top5: i64,
    pub offline_top10: i64,
    pub offline_races_total: i64,
    pub offline_races_finished: i64,
    pub offline_dnf: i64,
    pub offline_avg_progression: Option<f64>,
    pub offline_best_finish: Option<i64>,
    /// Meilleure progression en course, en ligne / hors ligne (week-end).
    pub online_best_progression: Option<i64>,
    pub offline_best_progression: Option<i64>,
    /// Nombre de courses (session_type = Race).
    pub races_total: i64,
    /// Courses terminées « Finished Normally ».
    pub races_finished: i64,
    /// Abandons (finish_status = DNF).
    pub dnf: i64,
    /// Courses où le joueur a signé le meilleur tour de SA classe.
    pub fastest_laps: i64,
    /// Moyenne de progression (places gagnées/perdues) sur les courses finies.
    pub avg_progression: Option<f64>,
    pub favorite_track: Option<String>,
    pub favorite_car: Option<String>,
    pub best_finish_track: Option<String>,
    pub best_finish_car: Option<String>,
    pub best_progression_track: Option<String>,
    pub best_progression_car: Option<String>,
}

#[tauri::command]
pub fn get_dashboard_stats(db: State<'_, DbState>) -> Result<DashboardStats, AppError> {
    let conn = get_conn(&db)?;
    dashboard_stats(&conn)
}

/// Corps de `get_dashboard_stats`, sur une connexion (testable sans état Tauri).
fn dashboard_stats(conn: &Connection) -> Result<DashboardStats, AppError> {
    let mut stats = DashboardStats::default();

    conn.query_row(
        "SELECT
            COUNT(*),
            MIN(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position >= 1 THEN r.class_position END),
            MAX(r.progression),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position = 1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 10 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'Finished Normally' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'DNF' THEN 1 ELSE 0 END), 0),
            AVG(CASE WHEN s.session_type = 'Race'
                      AND r.finish_status = 'Finished Normally'
                      THEN r.progression END),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position = 1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 5 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 10 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'DNF' THEN 1 ELSE 0 END), 0),
            AVG(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      THEN r.progression END),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position = 1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 5 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position BETWEEN 1 AND 10 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'DNF' THEN 1 ELSE 0 END), 0),
            AVG(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      THEN r.progression END),
            MIN(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      AND r.finish_status = 'Finished Normally'
                      AND r.class_position >= 1 THEN r.class_position END),
            MAX(CASE WHEN s.session_type = 'Race' AND s.setting = 'Multiplayer'
                      THEN r.progression END),
            MAX(CASE WHEN s.session_type = 'Race' AND s.setting <> 'Multiplayer'
                      THEN r.progression END)
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1",
        [],
        |row| {
            stats.total_sessions = row.get(0)?;
            stats.best_finish = row.get(1)?;
            stats.best_progression = row.get(2)?;
            stats.podiums = row.get(3)?;
            stats.wins = row.get(4)?;
            stats.top10 = row.get(5)?;
            stats.races_total = row.get(6)?;
            stats.races_finished = row.get(7)?;
            stats.dnf = row.get(8)?;
            stats.avg_progression = row.get(9)?;
            stats.online_wins = row.get(10)?;
            stats.online_podiums = row.get(11)?;
            stats.online_top5 = row.get(12)?;
            stats.online_top10 = row.get(13)?;
            stats.online_races_total = row.get(14)?;
            stats.online_races_finished = row.get(15)?;
            stats.online_dnf = row.get(16)?;
            stats.online_avg_progression = row.get(17)?;
            stats.offline_wins = row.get(18)?;
            stats.offline_podiums = row.get(19)?;
            stats.offline_top5 = row.get(20)?;
            stats.offline_top10 = row.get(21)?;
            stats.offline_races_total = row.get(22)?;
            stats.offline_races_finished = row.get(23)?;
            stats.offline_dnf = row.get(24)?;
            stats.offline_avg_progression = row.get(25)?;
            stats.offline_best_finish = row.get(26)?;
            stats.online_best_progression = row.get(27)?;
            stats.offline_best_progression = row.get(28)?;
            Ok(())
        },
    )
    .map_err(|e| AppError::Database(format!("dashboard stats: {e}")))?;

    // Meilleurs tours : nombre de courses où le joueur a signé le meilleur tour
    // de SA classe (comparaison intra-session, classe par classe).
    stats.fastest_laps = conn
        .query_row(
            "SELECT COUNT(*) FROM results r JOIN sessions s ON s.id = r.session_id
             WHERE r.is_player = 1 AND s.session_type = 'Race'
               AND r.best_lap IS NOT NULL AND r.best_lap > 0
               AND r.best_lap = (
                 SELECT MIN(r2.best_lap) FROM results r2
                 WHERE r2.session_id = r.session_id
                   AND r2.car_class = r.car_class
                   AND r2.best_lap > 0)",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    // Tours valides + temps + distance conformes à la règle §3.4 (source de vérité) :
    // `totalLaps = SUM(total_laps_valid)` et `totalDrivingTime = SUM(total_lap_time)`,
    // sur les tours 4-chronos (lap_time ET s1/s2/s3 > 0) déjà pré-agrégés dans `results`.
    // On lit ces agrégats — et non la table `laps` — pour rester cohérent avec les
    // favoris (basés sur SUM(r.total_laps_valid)). `laps.is_valid` porte la même
    // définition (`models::is_lap_valid`).
    // track_length en mètres → distance en km.
    let valid_stats: (i64, f64, f64) = conn
        .query_row(
            "SELECT
                COALESCE(SUM(r.total_laps_valid), 0),
                COALESCE(SUM(r.total_lap_time), 0.0),
                COALESCE(SUM(r.total_laps_valid * x.track_length), 0.0)
             FROM results r
             JOIN sessions s ON s.id = r.session_id
             JOIN xml_index x ON x.id = s.xml_id
             WHERE r.is_player = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap_or((0, 0.0, 0.0));

    // Tours « bruts » (tous les tours enregistrés, out-laps comprises) et distance
    // totale parcourue — enrichissement V3 affiché en plus du décompte valide.
    let all_laps: (i64, f64) = conn
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(x.track_length), 0.0)
             FROM laps l
             JOIN results r ON r.id = l.result_id
             JOIN sessions s ON s.id = r.session_id
             JOIN xml_index x ON x.id = s.xml_id
             WHERE r.is_player = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap_or((0, 0.0));

    stats.total_laps_valid    = valid_stats.0;
    stats.total_laps          = all_laps.0;
    stats.total_laps_invalid  = (all_laps.0 - valid_stats.0).max(0);
    stats.total_driving_hours = (valid_stats.1 / 3600.0 * 10.0).round() / 10.0;
    stats.total_distance_km   = (valid_stats.2 / 1000.0 * 10.0).round() / 10.0;
    stats.total_distance_all_km = (all_laps.1 / 1000.0 * 10.0).round() / 10.0;

    // Circuit / voiture favoris (max de tours valides cumulés). À égalité, l'ordre
    // alphabétique départage : le favori ne change pas d'un lancement à l'autre.
    // Meilleur résultat / meilleure progression : à égalité, la séance la plus récente.
    stats.favorite_track = conn
        .query_row(
            "SELECT s.track FROM results r JOIN sessions s ON s.id = r.session_id
             WHERE r.is_player = 1 GROUP BY s.track
             ORDER BY SUM(r.total_laps_valid) DESC, s.track ASC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .ok();
    stats.favorite_car = conn
        .query_row(
            "SELECT r.unique_car_name FROM results r WHERE r.is_player = 1
             GROUP BY r.unique_car_name
             ORDER BY SUM(r.total_laps_valid) DESC, r.unique_car_name ASC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .ok();

    // Session du meilleur résultat en ligne.
    if let Ok((t, c)) = conn.query_row(
        "SELECT s.track, r.unique_car_name
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1 AND s.session_type = 'Race' AND s.setting = 'Multiplayer'
           AND r.finish_status = 'Finished Normally' AND r.class_position >= 1
         ORDER BY r.class_position ASC, s.timestamp DESC, s.id DESC LIMIT 1",
        [],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
    ) {
        stats.best_finish_track = Some(t);
        stats.best_finish_car = Some(c);
    }

    // Session de la meilleure progression.
    if let Ok((t, c)) = conn.query_row(
        "SELECT s.track, r.unique_car_name
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1 AND s.session_type = 'Race' AND r.progression IS NOT NULL
         ORDER BY r.progression DESC, s.timestamp DESC, s.id DESC LIMIT 1",
        [],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
    ) {
        stats.best_progression_track = Some(t);
        stats.best_progression_car = Some(c);
    }

    Ok(stats)
}

// ===========================================================================
// Dashboard / Records — meilleurs tours groupés par circuit/voiture
// ===========================================================================

#[derive(Debug, Serialize)]
pub struct BestLapRow {
    pub session_id: i64, // id de la meilleure session (navigation vers le détail)
    pub track: String,
    pub track_course: String,
    pub car_class: String,
    pub car: String,    // unique_car_name
    pub livery: String, // veh_name
    pub session_type: String,
    pub setting: String,
    pub connection_type: String, // Online | Offline
    pub best_lap: f64,
    pub best_lap_s1: Option<f64>,
    pub best_lap_s2: Option<f64>,
    pub best_lap_s3: Option<f64>,
    pub abs_best_s1: Option<f64>,
    pub abs_best_s2: Option<f64>,
    pub abs_best_s3: Option<f64>,
    pub optimal_lap: Option<f64>,
    pub vmax: Option<f64>,
    pub class_position: i64,
    pub class_grid_pos: i64,
    pub progression: Option<i64>,
    pub finish_status: String,
    pub timestamp: i64,
    pub game_version: String,
}

/// Meilleurs tours du joueur, groupés par (circuit, tracé, classe, voiture).
/// Règle V1 `index.php` : meilleur tour de la meilleure session du groupe ;
/// secteurs absolus et vmax agrégés sur tout le groupe.
#[tauri::command]
pub fn get_best_laps(db: State<'_, DbState>) -> Result<Vec<BestLapRow>, AppError> {
    let conn = get_conn(&db)?;

    struct Raw {
        track: String,
        track_course: String,
        car_class: String,
        unique_car_name: String,
        veh_name: String,
        session_type: String,
        setting: String,
        best_lap: f64,
        best_lap_s1: Option<f64>,
        best_lap_s2: Option<f64>,
        best_lap_s3: Option<f64>,
        abs_best_s1: Option<f64>,
        abs_best_s2: Option<f64>,
        abs_best_s3: Option<f64>,
        vmax: Option<f64>,
        class_position: i64,
        class_grid_pos: i64,
        progression: Option<i64>,
        finish_status: String,
        timestamp: i64,
        game_version: String,
        id: i64,
    }

    let mut stmt = conn
        .prepare(
            "SELECT s.track, s.track_course, r.car_class, r.unique_car_name, r.veh_name,
                    s.session_type, s.setting, r.best_lap, r.best_lap_s1, r.best_lap_s2,
                    r.best_lap_s3, r.abs_best_s1, r.abs_best_s2, r.abs_best_s3, r.vmax,
                    r.class_position, r.class_grid_pos, r.progression, r.finish_status,
                    s.timestamp, s.game_version, s.id
             FROM results r JOIN sessions s ON s.id = r.session_id
             WHERE r.is_player = 1 AND r.best_lap IS NOT NULL
             ORDER BY s.track, s.track_course, r.car_class, r.unique_car_name, r.best_lap ASC",
        )
        .map_err(|e| AppError::Database(format!("best_laps prepare: {e}")))?;

    let raws: Vec<Raw> = stmt
        .query_map([], |row| {
            Ok(Raw {
                track: row.get(0)?,
                track_course: row.get(1)?,
                car_class: row.get(2)?,
                unique_car_name: row.get(3)?,
                veh_name: row.get(4)?,
                session_type: row.get(5)?,
                setting: row.get(6)?,
                best_lap: row.get(7)?,
                best_lap_s1: row.get(8)?,
                best_lap_s2: row.get(9)?,
                best_lap_s3: row.get(10)?,
                abs_best_s1: row.get(11)?,
                abs_best_s2: row.get(12)?,
                abs_best_s3: row.get(13)?,
                vmax: row.get(14)?,
                class_position: row.get(15)?,
                class_grid_pos: row.get(16)?,
                progression: row.get(17)?,
                finish_status: row.get(18)?,
                timestamp: row.get(19)?,
                game_version: row.get(20)?,
                id: row.get(21)?,
            })
        })
        .map_err(|e| AppError::Database(format!("best_laps query: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("best_laps collect: {e}")))?;

    // Groupage par clé (track|course|class|car).
    let mut out: Vec<BestLapRow> = Vec::new();
    let mut i = 0;
    while i < raws.len() {
        let key = (
            &raws[i].track,
            &raws[i].track_course,
            &raws[i].car_class,
            &raws[i].unique_car_name,
        );
        let mut j = i;
        // Les lignes sont triées : le 1er du groupe a le meilleur tour.
        let mut sectors = BestSectors::default();
        let mut max_vmax = raws[i].vmax;
        while j < raws.len()
            && (
                &raws[j].track,
                &raws[j].track_course,
                &raws[j].car_class,
                &raws[j].unique_car_name,
            ) == key
        {
            sectors.add(raws[j].abs_best_s1, raws[j].abs_best_s2, raws[j].abs_best_s3);
            max_vmax = max_opt(max_vmax, raws[j].vmax);
            j += 1;
        }
        let best = &raws[i]; // meilleur tour du groupe
        out.push(BestLapRow {
            session_id: best.id,
            track: best.track.clone(),
            track_course: best.track_course.clone(),
            car_class: best.car_class.clone(),
            car: best.unique_car_name.clone(),
            livery: best.veh_name.clone(),
            session_type: best.session_type.clone(),
            setting: best.setting.clone(),
            connection_type: if best.setting == "Multiplayer" {
                "Online".into()
            } else {
                "Offline".into()
            },
            best_lap: best.best_lap,
            best_lap_s1: best.best_lap_s1,
            best_lap_s2: best.best_lap_s2,
            best_lap_s3: best.best_lap_s3,
            abs_best_s1: sectors.s1,
            abs_best_s2: sectors.s2,
            abs_best_s3: sectors.s3,
            optimal_lap: sectors.optimal(),
            vmax: max_vmax,
            class_position: best.class_position,
            class_grid_pos: best.class_grid_pos,
            progression: best.progression,
            finish_status: best.finish_status.clone(),
            timestamp: best.timestamp,
            game_version: best.game_version.clone(),
        });
        i = j;
    }

    // Tri final : circuit → tracé → classe → meilleur tour (règle V1).
    out.sort_by(|a, b| {
        a.track
            .cmp(&b.track)
            .then(a.track_course.cmp(&b.track_course))
            .then(class_order(&a.car_class).cmp(&class_order(&b.car_class)))
            .then(
                a.best_lap
                    .partial_cmp(&b.best_lap)
                    .unwrap_or(std::cmp::Ordering::Equal),
            )
    });

    Ok(out)
}

fn max_opt(a: Option<f64>, b: Option<f64>) -> Option<f64> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.max(y)),
        (Some(x), None) => Some(x),
        (None, y) => y,
    }
}

// ===========================================================================
// Options de filtres
// ===========================================================================

#[derive(Debug, Default, Serialize)]
pub struct FilterOptions {
    pub tracks: Vec<String>,
    pub layouts: Vec<LayoutOption>,
    pub classes: Vec<String>,
    pub cars: Vec<CarOption>,
    pub session_types: Vec<String>,
    pub settings: Vec<String>,
    pub versions: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct LayoutOption {
    pub track: String,
    pub layout: String,
}

#[derive(Debug, Serialize)]
pub struct CarOption {
    pub car: String,
    pub car_class: String,
}

#[tauri::command]
pub fn get_filter_options(db: State<'_, DbState>) -> Result<FilterOptions, AppError> {
    let conn = get_conn(&db)?;
    let mut opts = FilterOptions::default();

    opts.tracks = collect_strings(
        &conn,
        "SELECT DISTINCT track FROM xml_index WHERE track != '' ORDER BY track",
    )?;

    {
        let mut stmt = conn
            .prepare(
                "SELECT DISTINCT track, track_course FROM xml_index
                 WHERE track_course != '' AND track_course != track
                 ORDER BY track, track_course",
            )
            .map_err(|e| AppError::Database(format!("layouts: {e}")))?;
        opts.layouts = stmt
            .query_map([], |r| {
                Ok(LayoutOption {
                    track: r.get(0)?,
                    layout: r.get(1)?,
                })
            })
            .map_err(|e| AppError::Database(format!("layouts map: {e}")))?
            .collect::<Result<_, _>>()
            .map_err(|e| AppError::Database(format!("layouts collect: {e}")))?;
    }

    // Filtres = uniquement ce que le JOUEUR a réellement piloté.
    // La table `results` contient TOUS les pilotes ; on restreint via `is_player = 1`.
    opts.classes = collect_strings(
        &conn,
        "SELECT DISTINCT car_class FROM results
         WHERE is_player = 1 AND car_class != ''
         ORDER BY car_class",
    )?;
    opts.classes
        .sort_by(|a, b| class_order(a).cmp(&class_order(b)));

    {
        let mut stmt = conn
            .prepare(
                "SELECT DISTINCT unique_car_name, car_class FROM results
                 WHERE is_player = 1
                   AND unique_car_name != '' AND car_class != ''
                 ORDER BY unique_car_name",
            )
            .map_err(|e| AppError::Database(format!("cars: {e}")))?;
        opts.cars = stmt
            .query_map([], |r| {
                Ok(CarOption {
                    car: r.get(0)?,
                    car_class: r.get(1)?,
                })
            })
            .map_err(|e| AppError::Database(format!("cars map: {e}")))?
            .collect::<Result<_, _>>()
            .map_err(|e| AppError::Database(format!("cars collect: {e}")))?;
    }

    opts.session_types = collect_strings(
        &conn,
        "SELECT DISTINCT session_type FROM sessions ORDER BY session_type",
    )?;
    opts.settings = collect_strings(
        &conn,
        "SELECT DISTINCT setting FROM xml_index WHERE setting != '' ORDER BY setting",
    )?;
    opts.versions = game_versions(&conn)?;

    Ok(opts)
}

#[tauri::command]
pub fn get_game_versions(db: State<'_, DbState>) -> Result<Vec<String>, AppError> {
    let conn = get_conn(&db)?;
    game_versions(&conn)
}

fn game_versions(conn: &Connection) -> Result<Vec<String>, AppError> {
    let mut versions = collect_strings(
        conn,
        "SELECT DISTINCT game_version FROM xml_index
         WHERE game_version NOT IN ('0.0','0.0000','') ORDER BY game_version",
    )?;
    versions.sort_by(|a, b| compare_versions(b, a)); // décroissant
    Ok(versions)
}

fn collect_strings(conn: &Connection, sql: &str) -> Result<Vec<String>, AppError> {
    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| AppError::Database(format!("collect prepare: {e}")))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| AppError::Database(format!("collect query: {e}")))?;
    rows.collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("collect: {e}")))
}

/// Compare deux versions de jeu segment par segment (`1.0110` > `0.9200`).
pub fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    let pa: Vec<i64> = a.split('.').map(|x| x.parse().unwrap_or(0)).collect();
    let pb: Vec<i64> = b.split('.').map(|x| x.parse().unwrap_or(0)).collect();
    for i in 0..pa.len().max(pb.len()) {
        let x = pa.get(i).copied().unwrap_or(0);
        let y = pb.get(i).copied().unwrap_or(0);
        match x.cmp(&y) {
            std::cmp::Ordering::Equal => continue,
            other => return other,
        }
    }
    std::cmp::Ordering::Equal
}

// ===========================================================================
// Liste des sessions (paginée + filtrée)
// ===========================================================================

#[derive(Debug, Default, Deserialize)]
pub struct SessionFilters {
    pub track: Option<String>,
    pub track_course: Option<String>,
    pub car_class: Option<String>,
    pub car: Option<String>,
    pub session_type: Option<String>,
    pub setting: Option<String>,
    pub version: Option<String>,
    #[serde(default)]
    pub version_exact: bool,
    /// Séances précises (`sessions.id`), ex. « les courses de ton meilleur résultat »
    /// ouvertes depuis l'accueil. Vide ou absent : pas de restriction.
    #[serde(default)]
    pub ids: Option<Vec<i64>>,
}

#[derive(Debug, Serialize)]
pub struct SessionListRow {
    pub session_id: i64, // s.id (pour navigation vers le détail)
    pub event_id: i64,
    pub session_type: String,
    pub timestamp: i64,
    pub track: String,
    pub track_course: String,
    pub car: String,
    pub livery: String,
    pub car_class: String,
    pub grid_pos: i64,
    pub class_position: i64,
    pub progression: Option<i64>,
    pub participants: i64,
    pub pitstops: i64,
    pub finish_status: String,
    pub best_lap: Option<f64>,
    pub setting: String,
    pub game_version: String,
    /// Place de départ dans la classe (cohérente avec `class_position`).
    pub class_grid_pos: i64,
    /// Nombre de voitures de la classe du joueur dans la séance.
    pub class_participants: i64,
}

#[derive(Debug, Serialize)]
pub struct SessionsPage {
    pub rows: Vec<SessionListRow>,
    pub total: i64,
    pub page: i64,
    pub per_page: i64,
    pub total_pages: i64,
}

/// Condition SQL « version du jeu ≥ `min` » sur `column`.
///
/// La comparaison se fait segment par segment (`compare_versions`), pas en texte :
/// en SQL, `'10.0000' >= '9.9'` est faux. Les versions présentes en base sont
/// triées ici et la condition devient une liste `IN (…)`.
pub fn versions_at_least_sql(conn: &Connection, column: &str, min: &str) -> Result<String, AppError> {
    let dbe = |e: rusqlite::Error| AppError::Database(format!("versions: {e}"));
    let mut stmt = conn.prepare("SELECT DISTINCT game_version FROM sessions").map_err(dbe)?;
    let all: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(dbe)?
        .collect::<Result<_, _>>()
        .map_err(dbe)?;
    let kept: Vec<String> = all
        .iter()
        .filter(|v| compare_versions(v, min) != std::cmp::Ordering::Less)
        .map(|v| format!("'{}'", v.replace('\'', "''")))
        .collect();
    Ok(if kept.is_empty() {
        "0".to_string()
    } else {
        format!("{column} IN ({})", kept.join(", "))
    })
}

#[tauri::command]
pub fn get_sessions_list(
    filters: SessionFilters,
    sort_by: Option<String>,
    sort_dir: Option<String>,
    page: Option<i64>,
    per_page: Option<i64>,
    db: State<'_, DbState>,
) -> Result<SessionsPage, AppError> {
    let conn = get_conn(&db)?;
    sessions_list(&conn, &filters, sort_by, sort_dir, page, per_page)
}

/// Corps de `get_sessions_list`, testable sans état Tauri.
pub(crate) fn sessions_list(
    conn: &Connection,
    filters: &SessionFilters,
    sort_by: Option<String>,
    sort_dir: Option<String>,
    page: Option<i64>,
    per_page: Option<i64>,
) -> Result<SessionsPage, AppError> {

    // --- WHERE dynamique ---
    let mut conditions: Vec<String> = vec!["r.is_player = 1".into()];
    let mut sql_params: Vec<Value> = Vec::new();

    let add = |col: &str, val: &Option<String>, conditions: &mut Vec<String>, p: &mut Vec<Value>| {
        if let Some(v) = val {
            if v != "all" && !v.is_empty() {
                p.push(Value::Text(v.clone()));
                conditions.push(format!("{col} = ?{}", p.len()));
            }
        }
    };
    add("s.track", &filters.track, &mut conditions, &mut sql_params);
    add("s.track_course", &filters.track_course, &mut conditions, &mut sql_params);
    add("r.car_class", &filters.car_class, &mut conditions, &mut sql_params);
    add("r.unique_car_name", &filters.car, &mut conditions, &mut sql_params);
    add("s.session_type", &filters.session_type, &mut conditions, &mut sql_params);
    add("s.setting", &filters.setting, &mut conditions, &mut sql_params);
    if let Some(v) = &filters.version {
        if v != "all" && !v.is_empty() {
            if filters.version_exact {
                sql_params.push(Value::Text(v.clone()));
                conditions.push(format!("s.game_version = ?{}", sql_params.len()));
            } else {
                conditions.push(versions_at_least_sql(conn, "s.game_version", v)?);
            }
        }
    }
    if let Some(ids) = filters.ids.as_ref().filter(|v| !v.is_empty()) {
        // Entiers seulement (aucun texte du client dans la requête).
        let list: Vec<String> = ids.iter().take(500).map(|i| i.to_string()).collect();
        conditions.push(format!("s.id IN ({})", list.join(",")));
    }
    let where_sql = format!("WHERE {}", conditions.join(" AND "));

    // --- ORDER BY ---
    let sort_by = sort_by.unwrap_or_else(|| "Date".into());
    let dir = if sort_dir.as_deref() == Some("asc") { "ASC" } else { "DESC" };
    // Colonnes triables — toutes celles de `sessions.php` V1 (columnMap).
    let order_sql = match sort_by.as_str() {
        "Date" => format!(
            "ORDER BY s.event_id {dir}, CASE s.session_type WHEN 'Race' THEN 0 \
             WHEN 'Qualify' THEN 1 ELSE 2 END ASC"
        ),
        "BestLap" => format!(
            "ORDER BY CASE WHEN r.best_lap IS NULL THEN 1 ELSE 0 END ASC, r.best_lap {dir}"
        ),
        "Track" => format!("ORDER BY s.track {dir}"),
        "TrackCourse" => format!("ORDER BY s.track_course {dir}"),
        "Setting" => format!("ORDER BY s.setting {dir}"),
        "SessionType" => format!("ORDER BY s.session_type {dir}"),
        "Car" => format!("ORDER BY r.unique_car_name {dir}"),
        "Livery" => format!("ORDER BY r.veh_name {dir}"),
        // Départ, arrivée et progression : tous mesurés dans la classe.
        "GridPos" => format!("ORDER BY r.class_grid_pos {dir}"),
        "Position" => format!("ORDER BY r.class_position {dir}"),
        "Progression" => format!(
            "ORDER BY CASE WHEN r.progression IS NULL THEN 1 ELSE 0 END ASC, \
             r.progression {dir}"
        ),
        "Pitstops" => format!("ORDER BY r.pitstops {dir}"),
        // Tri numérique, comme le filtre : « 1.10 » après « 1.9 » (audit S-14).
        "GameVersion" => format!("ORDER BY CAST(s.game_version AS REAL) {dir}, s.game_version {dir}"),
        "Class" => format!("ORDER BY {} {dir}", class_order_sql("r.car_class")),
        _ => format!("ORDER BY s.event_id {dir}"),
    };
    // Départage final unique : sans lui, deux lignes à égalité sur le tri peuvent
    // changer d'ordre d'une page à l'autre (doublon sur une page, absent de l'autre).
    let order_sql = format!("{order_sql}, s.id DESC, r.id DESC");

    let from = "FROM results r JOIN sessions s ON s.id = r.session_id";

    // --- Total ---
    let total: i64 = conn
        .query_row(
            &format!("SELECT COUNT(*) {from} {where_sql}"),
            params_from_iter(sql_params.iter()),
            |row| row.get(0),
        )
        .map_err(|e| AppError::Database(format!("sessions count: {e}")))?;

    // --- Pagination ---
    let per_page = per_page.filter(|p| (1..=500).contains(p)).unwrap_or(25);
    let total_pages = if per_page > 0 {
        ((total as f64) / (per_page as f64)).ceil() as i64
    } else {
        1
    }
    .max(1);
    let page = page.unwrap_or(1).clamp(1, total_pages);
    let offset = (page - 1) * per_page;

    let sql = format!(
        "SELECT s.id, s.event_id, s.session_type, s.timestamp, s.track, s.track_course,
                r.unique_car_name, r.veh_name, r.car_class, r.grid_pos, r.class_position,
                r.progression, s.participants, r.pitstops, r.finish_status, r.best_lap,
                s.setting, s.game_version, r.class_grid_pos,
                (SELECT COUNT(*) FROM results rc
                  WHERE rc.session_id = r.session_id AND rc.car_class = r.car_class)
         {from} {where_sql} {order_sql} LIMIT {per_page} OFFSET {offset}"
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| AppError::Database(format!("sessions prepare: {e}")))?;
    let rows: Vec<SessionListRow> = stmt
        .query_map(params_from_iter(sql_params.iter()), |row| {
            Ok(SessionListRow {
                session_id: row.get(0)?,
                event_id: row.get(1)?,
                session_type: row.get(2)?,
                timestamp: row.get(3)?,
                track: row.get(4)?,
                track_course: row.get(5)?,
                car: row.get(6)?,
                livery: row.get(7)?,
                car_class: row.get(8)?,
                grid_pos: row.get(9)?,
                class_position: row.get(10)?,
                progression: row.get(11)?,
                participants: row.get(12)?,
                pitstops: row.get(13)?,
                finish_status: row.get(14)?,
                best_lap: row.get(15)?,
                setting: row.get(16)?,
                game_version: row.get(17)?,
                class_grid_pos: row.get(18)?,
                class_participants: row.get(19)?,
            })
        })
        .map_err(|e| AppError::Database(format!("sessions query: {e}")))?
        .collect::<Result<_, _>>()
        .map_err(|e| AppError::Database(format!("sessions collect: {e}")))?;

    Ok(SessionsPage {
        rows,
        total,
        page,
        per_page,
        total_pages,
    })
}

/// Compteurs en-tête de la page Sessions (hero card V1 `sessions.php`).
#[derive(Debug, Default, Serialize)]
pub struct SessionsOverview {
    pub total: i64,
    pub races: i64,
    pub qualifs: i64,
    pub practices: i64,
    pub cars: i64,
    pub tracks: i64,
    pub layouts: i64,
}

#[tauri::command]
pub fn get_sessions_overview(db: State<'_, DbState>) -> Result<SessionsOverview, AppError> {
    let conn = get_conn(&db)?;
    let mut o = SessionsOverview::default();
    conn.query_row(
        "SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN s.session_type = 'Race' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type = 'Qualify' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN s.session_type LIKE 'Practice%' THEN 1 ELSE 0 END), 0),
            COUNT(DISTINCT r.unique_car_name),
            COUNT(DISTINCT s.track),
            COUNT(DISTINCT s.track || '|' || s.track_course)
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1",
        [],
        |row| {
            o.total = row.get(0)?;
            o.races = row.get(1)?;
            o.qualifs = row.get(2)?;
            o.practices = row.get(3)?;
            o.cars = row.get(4)?;
            o.tracks = row.get(5)?;
            o.layouts = row.get(6)?;
            Ok(())
        },
    )
    .map_err(|e| AppError::Database(format!("sessions overview: {e}")))?;
    Ok(o)
}

// ===========================================================================
// Activité — calendrier des courses (page Profil)
// ===========================================================================

/// Une course du joueur réduite à l'horodatage et au mode (en ligne / hors ligne).
/// Sert à construire la heatmap d'activité et les stats de régularité du Profil.
#[derive(Debug, Serialize)]
pub struct RaceActivityRow {
    pub timestamp: i64,
    pub online: bool,
}

/// Toutes les sessions jouées (Practice / Qualify / Race, une ligne par session),
/// triées par date. Le front en dérive la heatmap (sessions/jour) et les séries
/// de régularité (jours pendant lesquels le joueur a joué, quel que soit le type).
#[tauri::command]
pub fn get_race_activity(db: State<'_, DbState>) -> Result<Vec<RaceActivityRow>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT s.timestamp, s.setting
             FROM sessions s JOIN results r ON r.session_id = s.id
             WHERE r.is_player = 1 AND s.timestamp > 0
             ORDER BY s.timestamp ASC",
        )
        .map_err(|e| AppError::Database(format!("race_activity prepare: {e}")))?;
    let rows = stmt
        .query_map([], |row| {
            let setting: String = row.get(1)?;
            Ok(RaceActivityRow {
                timestamp: row.get(0)?,
                online: setting == "Multiplayer",
            })
        })
        .map_err(|e| AppError::Database(format!("race_activity query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("race_activity collect: {e}")))?;
    Ok(rows)
}

// ─── Carrière / saison ───────────────────────────────────────────────────────

/// Une course du joueur pour la section Saison du Profil (temps forts, championnats, carte récap).
#[derive(Debug, Serialize)]
pub struct CareerRace {
    pub session_id: i64,
    pub timestamp: i64,
    pub track: String,
    pub track_course: String,
    /// Course en ligne (`setting = Multiplayer`).
    pub online: bool,
    pub car: String,
    pub car_class: String,
    pub position: i64,
    pub class_position: i64,
    pub grid_pos: i64,
    pub class_grid_pos: i64,
    /// Voitures de la même classe dans la course.
    pub class_size: i64,
    pub finish_status: String,
    pub best_lap: Option<f64>,
    pub laps: i64,
    pub pitstops: i64,
    pub vmax: Option<f64>,
}

/// Toutes les courses du joueur, de la plus ancienne à la plus récente.
#[tauri::command(async)]
pub fn get_career_races(db: State<'_, DbState>) -> Result<Vec<CareerRace>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.timestamp, s.track, s.track_course, s.setting, r.unique_car_name, r.car_class,
                    r.position, r.class_position, r.grid_pos, r.class_grid_pos,
                    (SELECT COUNT(*) FROM results r2 WHERE r2.session_id = s.id AND r2.car_class = r.car_class),
                    r.finish_status, r.best_lap, r.laps_count, r.pitstops, r.vmax
             FROM sessions s JOIN results r ON r.session_id = s.id
             WHERE r.is_player = 1 AND s.session_type = 'Race' AND s.timestamp > 0
             ORDER BY s.timestamp ASC",
        )
        .map_err(|e| AppError::Database(format!("career prepare: {e}")))?;
    let rows = stmt
        .query_map([], |row| {
            let setting: String = row.get(4)?;
            Ok(CareerRace {
                session_id: row.get(0)?,
                timestamp: row.get(1)?,
                track: row.get(2)?,
                track_course: row.get(3)?,
                online: setting == "Multiplayer",
                car: row.get(5)?,
                car_class: row.get(6)?,
                position: row.get(7)?,
                class_position: row.get(8)?,
                grid_pos: row.get(9)?,
                class_grid_pos: row.get(10)?,
                class_size: row.get(11)?,
                finish_status: row.get(12)?,
                best_lap: row.get(13)?,
                laps: row.get(14)?,
                pitstops: row.get(15)?,
                vmax: row.get(16)?,
            })
        })
        .map_err(|e| AppError::Database(format!("career query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("career collect: {e}")))?;
    Ok(rows)
}

/// Résultat d'un pilote dans sa classe (classement de championnat).
#[derive(Debug, Serialize)]
pub struct ClassResult {
    pub session_id: i64,
    pub driver_name: String,
    pub class_position: i64,
    pub finish_status: String,
    pub is_player: bool,
}

/// Résultats de tous les pilotes d'une classe pour une liste de courses.
#[tauri::command]
pub fn get_class_results(
    session_ids: Vec<i64>,
    car_class: String,
    db: State<'_, DbState>,
) -> Result<Vec<ClassResult>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT session_id, driver_name, class_position, finish_status, is_player
             FROM results WHERE session_id = ?1 AND car_class = ?2 AND class_position > 0",
        )
        .map_err(|e| AppError::Database(format!("class results prepare: {e}")))?;
    let mut out = Vec::new();
    for id in session_ids.iter().take(200) {
        let rows = stmt
            .query_map(rusqlite::params![id, &car_class], |row| {
                Ok(ClassResult {
                    session_id: row.get(0)?,
                    driver_name: row.get(1)?,
                    class_position: row.get(2)?,
                    finish_status: row.get(3)?,
                    is_player: row.get::<_, i64>(4)? != 0,
                })
            })
            .map_err(|e| AppError::Database(format!("class results query: {e}")))?;
        for r in rows {
            out.push(r.map_err(|e| AppError::Database(format!("class results row: {e}")))?);
        }
    }
    Ok(out)
}

/// Enregistre une image choisie par l'utilisateur (carte récap PNG). Le chemin doit
/// sortir de la boîte « Enregistrer sous » (`pick_save_path`) ; seules les extensions
/// d'image passent.
#[tauri::command]
pub fn save_image_file(path: String, bytes: Vec<u8>) -> Result<(), AppError> {
    let lower = path.to_lowercase();
    if !(lower.ends_with(".png") || lower.ends_with(".jpg") || lower.ends_with(".jpeg")) {
        return Err(AppError::Unsupported("Extension d'image attendue (.png, .jpg).".to_string()));
    }
    if bytes.len() > 20 * 1024 * 1024 {
        return Err(AppError::Unsupported("Image trop lourde.".to_string()));
    }
    let path = super::save_paths::take(&path)?;
    std::fs::write(&path, bytes)?;
    Ok(())
}

/// Enregistre un fichier texte choisi par l'utilisateur (enregistrement de séance
/// pour le banc de rejeu). Extensions `.jsonl` / `.json` seulement, 200 Mo au plus.
#[tauri::command]
pub fn save_text_file(path: String, content: String) -> Result<(), AppError> {
    let lower = path.to_lowercase();
    if !(lower.ends_with(".jsonl") || lower.ends_with(".json")) {
        return Err(AppError::Unsupported("Extension attendue : .jsonl ou .json.".to_string()));
    }
    if content.len() > 200 * 1024 * 1024 {
        return Err(AppError::Unsupported("Fichier trop lourd.".to_string()));
    }
    let path = super::save_paths::take(&path)?;
    std::fs::write(&path, content)?;
    Ok(())
}

/// Règles verrouillées SUIVI.md §3.4 (stats du tableau de bord) et filtre de
/// version : ces tests figent le comportement actuel.
#[cfg(test)]
mod tests {
    use super::*;
    use std::cmp::Ordering;
    use std::time::UNIX_EPOCH;

    fn seed_sessions(conn: &Connection, versions: &[&str]) {
        conn.execute("INSERT INTO xml_index (id, filename, file_path, mtime) VALUES (1, 'a.xml', 'a.xml', 0)", [])
            .unwrap();
        for (i, v) in versions.iter().enumerate() {
            let id = i as i64 + 1;
            conn.execute(
                "INSERT INTO sessions (id, xml_id, session_type, timestamp, track, game_version) VALUES (?1, 1, 'Practice1', 1000, 'Spa', ?2)",
                rusqlite::params![id, v],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO results (id, session_id, driver_name, is_player) VALUES (?1, ?1, 'Moi', 1)",
                rusqlite::params![id],
            )
            .unwrap();
        }
    }

    /// « Version ≥ 9.9000 » garde la 10.0000 (une comparaison de texte l'écartait).
    #[test]
    fn version_filter_is_numeric() {
        let conn = crate::db::open_test_db();
        seed_sessions(&conn, &["9.8000", "9.9000", "10.0000", "it's"]);
        let filters = SessionFilters { version: Some("9.9000".into()), ..Default::default() };
        let page = sessions_list(&conn, &filters, None, None, None, None).unwrap();
        let mut got: Vec<String> = page.rows.iter().map(|r| r.game_version.clone()).collect();
        got.sort();
        assert_eq!(got, vec!["10.0000", "9.9000"]);
        // Aucune version retenue : condition fausse, pas d'erreur SQL.
        assert_eq!(versions_at_least_sql(&conn, "s.game_version", "99").unwrap(), "0");
        // « Cette version uniquement » reste une égalité.
        let exact = SessionFilters { version: Some("9.9000".into()), version_exact: true, ..Default::default() };
        assert_eq!(sessions_list(&conn, &exact, None, None, None, None).unwrap().total, 1);
    }

    /// Filtre `ids` : seules les séances demandées ; liste vide = pas de restriction.
    #[test]
    fn ids_filter_keeps_only_given_sessions() {
        let conn = crate::db::open_test_db();
        seed_sessions(&conn, &["1.0", "1.0", "1.0", "1.0"]);
        let all = sessions_list(&conn, &SessionFilters::default(), None, None, None, None).unwrap();
        // Taille demandée respectée : 500 retombait à 25, et la livrée favorite du profil ne
        // comptait que les 25 dernières séances.
        for (asked, got) in [(500, 500), (30, 30), (1, 1), (0, 25), (501, 25)] {
            let page = sessions_list(&conn, &SessionFilters::default(), None, None, None, Some(asked)).unwrap();
            assert_eq!(page.per_page, got, "taille {asked}");
        }
        let wanted: Vec<i64> = all.rows.iter().take(2).map(|r| r.session_id).collect();
        let f = SessionFilters { ids: Some(wanted.clone()), ..Default::default() };
        let mut got: Vec<i64> = sessions_list(&conn, &f, None, None, None, None).unwrap().rows.iter().map(|r| r.session_id).collect();
        got.sort();
        let mut want = wanted;
        want.sort();
        assert_eq!(got, want);
        let empty = SessionFilters { ids: Some(vec![]), ..Default::default() };
        assert_eq!(sessions_list(&conn, &empty, None, None, None, None).unwrap().total, all.total);
    }

    /// Séances à égalité sur le tri : chaque séance apparaît une fois sur l'ensemble des pages.
    #[test]
    fn pagination_has_a_unique_tie_break() {
        let conn = crate::db::open_test_db();
        seed_sessions(&conn, &["1.0"; 40]);
        let f = SessionFilters::default();
        let mut seen: Vec<i64> = Vec::new();
        for p in 1..=3 {
            let page = sessions_list(&conn, &f, Some("Track".into()), None, Some(p), Some(15)).unwrap();
            seen.extend(page.rows.iter().map(|r| r.session_id));
        }
        assert_eq!(seen, (1..=40).rev().collect::<Vec<i64>>(), "ordre stable, sans doublon ni manque");
    }

    #[test]
    fn versions_compare_segment_by_segment() {
        assert_eq!(compare_versions("1.0110", "0.9200"), Ordering::Greater);
        assert_eq!(compare_versions("0.9200", "1.0110"), Ordering::Less);
        assert_eq!(compare_versions("1.1200", "1.1200"), Ordering::Equal);
        // Comparaison numérique, pas textuelle.
        assert_eq!(compare_versions("1.10", "1.9"), Ordering::Greater);
        // Segment manquant ou illisible = 0.
        assert_eq!(compare_versions("1", "1.0000"), Ordering::Equal);
        assert_eq!(compare_versions("1.x", "1.0"), Ordering::Equal);
    }

    fn driver(name: &str, car: &str, pos: i32, grid: i32, status: &str, laps: &str) -> String {
        format!(
            "<Driver><Name>{name}</Name><CarClass>GT3</CarClass><CarType>{car}</CarType>\
             <ClassPosition>{pos}</ClassPosition><ClassGridPos>{grid}</ClassGridPos>\
             <FinishStatus>{status}</FinishStatus>{laps}</Driver>"
        )
    }

    fn lap(n: i32, t: f64) -> String {
        let s = t / 3.0;
        format!("<Lap num=\"{n}\" p=\"1\" s1=\"{s}\" s2=\"{s}\" s3=\"{s}\">{t}</Lap>")
    }

    fn write(dir: &std::path::Path, name: &str, ts: i64, setting: &str, track: &str, section: &str, drivers: &str) {
        let xml = format!(
            "<?xml version=\"1.0\"?><rFactorXML><RaceResults><Setting>{setting}</Setting>\
             <DateTime>{ts}</DateTime><TrackVenue>{track}</TrackVenue><TrackCourse>{track}</TrackCourse>\
             <{section}>{drivers}</{section}></RaceResults></rFactorXML>"
        );
        let path = dir.join(name);
        std::fs::write(&path, xml).unwrap();
        std::fs::File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(UNIX_EPOCH + std::time::Duration::from_secs(1_000_000))
            .unwrap();
    }

    fn approx(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-9, "{a} ≠ {b}");
    }

    /// §3.4 sur une base indexée depuis 5 séances : 3 courses en ligne (dont un
    /// abandon), 1 course hors ligne, 1 séance d'essais.
    #[test]
    fn dashboard_stats_follow_locked_rules() {
        let dir = std::env::temp_dir().join(format!("lmusv-dashboard-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        // 1. En ligne, Sebring : P2 depuis P5 ; un rival plus rapide dans la classe.
        let me1 = driver("Me", "Car A", 2, 5, "Finished Normally", &lap(1, 90.0));
        let rival = driver("Rival", "Car A", 1, 1, "Finished Normally", &lap(1, 89.0));
        write(&dir, "1.xml", 10_000, "Multiplayer", "Sebring", "Race", &format!("{me1}{rival}"));
        // 2. En ligne, Spa : victoire depuis la pole.
        let me2 = driver("Me", "Car B", 1, 1, "Finished Normally", &format!("{}{}", lap(1, 100.0), lap(2, 100.0)));
        write(&dir, "2.xml", 50_000, "Multiplayer", "Spa", "Race", &me2);
        // 3. Hors ligne, Monza : P3 depuis P8.
        let me3 = driver("Me", "Car A", 3, 8, "Finished Normally", &lap(1, 95.0));
        write(&dir, "3.xml", 90_000, "Race Weekend", "Monza", "Race", &me3);
        // 4. En ligne, Spa : abandon, un tour sans chrono.
        let me4 = driver("Me", "Car A", 10, 2, "DNF", "<Lap num=\"1\" p=\"1\">--.----</Lap>");
        write(&dir, "4.xml", 130_000, "Multiplayer", "Spa", "Race", &me4);
        // 5. Essais hors ligne, Spa : 3 tours valides.
        let me5 = driver("Me", "Car B", 1, 0, "None", &format!("{}{}{}", lap(1, 100.0), lap(2, 100.0), lap(3, 100.0)));
        write(&dir, "5.xml", 170_000, "Race Weekend", "Spa", "Practice1", &me5);

        let mut conn = crate::db::open_test_db();
        let report = crate::commands::indexer::sync_results(&mut conn, &dir, "Me").unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        let s = dashboard_stats(&conn).unwrap();

        assert_eq!(s.total_sessions, 5);
        // Meilleur résultat : en ligne + arrivée normale seulement.
        assert_eq!(s.best_finish, Some(1));
        assert_eq!(s.best_progression, Some(5));
        assert_eq!((s.podiums, s.wins, s.top10), (3, 1, 3));
        assert_eq!((s.races_total, s.races_finished, s.dnf), (4, 3, 1));
        approx(s.avg_progression.unwrap(), 8.0 / 3.0);

        assert_eq!((s.online_wins, s.online_podiums, s.online_top5, s.online_top10), (1, 2, 2, 2));
        assert_eq!((s.online_races_total, s.online_races_finished, s.online_dnf), (3, 2, 1));
        approx(s.online_avg_progression.unwrap(), 1.5);

        assert_eq!((s.offline_wins, s.offline_podiums, s.offline_top5, s.offline_top10), (0, 1, 1, 1));
        assert_eq!((s.offline_races_total, s.offline_races_finished, s.offline_dnf), (1, 1, 0));
        approx(s.offline_avg_progression.unwrap(), 5.0);
        assert_eq!(s.offline_best_finish, Some(3));
        assert_eq!((s.online_best_progression, s.offline_best_progression), (Some(3), Some(5)));

        // Meilleur tour de la classe : Sebring perdu face au rival, Spa et Monza gagnés.
        assert_eq!(s.fastest_laps, 2);

        // Tours 4-chronos (§3.4) : 1 + 2 + 1 + 0 + 3 ; temps 685 s → 0,2 h.
        assert_eq!(s.total_laps_valid, 7);
        assert_eq!(s.total_laps, 8);
        assert_eq!(s.total_laps_invalid, 1);
        approx(s.total_driving_hours, 0.2);

        // Favoris : max de tours valides cumulés.
        assert_eq!(s.favorite_track.as_deref(), Some("Spa"));
        assert_eq!(s.favorite_car.as_deref(), Some("Car B"));
        assert_eq!(s.best_finish_track.as_deref(), Some("Spa"));
        assert_eq!(s.best_finish_car.as_deref(), Some("Car B"));
        assert_eq!(s.best_progression_track.as_deref(), Some("Monza"));
        assert_eq!(s.best_progression_car.as_deref(), Some("Car A"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// À égalité, le départage est fixe : favoris par ordre alphabétique, meilleur
    /// résultat et meilleure progression sur la séance la plus récente.
    #[test]
    fn dashboard_ties_are_broken_the_same_way_every_time() {
        let dir = std::env::temp_dir().join(format!("lmusv-dashboard-ties-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // Deux victoires en ligne, même progression (+2), un tour valide chacune.
        let old = driver("Me", "Car Z", 1, 3, "Finished Normally", &lap(1, 90.0));
        write(&dir, "1.xml", 10_000, "Multiplayer", "Zolder", "Race", &old);
        let recent = driver("Me", "Car A", 1, 3, "Finished Normally", &lap(1, 90.0));
        write(&dir, "2.xml", 50_000, "Multiplayer", "Aragon", "Race", &recent);
        let last = driver("Me", "Car M", 1, 3, "Finished Normally", &lap(1, 90.0));
        write(&dir, "3.xml", 90_000, "Multiplayer", "Monza", "Race", &last);

        let mut conn = crate::db::open_test_db();
        crate::commands::indexer::sync_results(&mut conn, &dir, "Me").unwrap();
        let s = dashboard_stats(&conn).unwrap();
        assert_eq!(s.favorite_track.as_deref(), Some("Aragon"));
        assert_eq!(s.favorite_car.as_deref(), Some("Car A"));
        assert_eq!(s.best_finish_track.as_deref(), Some("Monza"));
        assert_eq!(s.best_finish_car.as_deref(), Some("Car M"));
        assert_eq!(s.best_progression_track.as_deref(), Some("Monza"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Base vide : aucun « N/A » inventé, compteurs à zéro.
    #[test]
    fn dashboard_stats_on_empty_db() {
        let conn = crate::db::open_test_db();
        let s = dashboard_stats(&conn).unwrap();
        assert_eq!(s.total_sessions, 0);
        assert_eq!(s.best_finish, None);
        assert_eq!(s.best_progression, None);
        assert_eq!((s.online_best_progression, s.offline_best_progression), (None, None));
        assert_eq!(s.podiums, 0);
        assert_eq!(s.total_laps_valid, 0);
        assert_eq!(s.favorite_track, None);
        assert_eq!(s.best_finish_track, None);
    }
}

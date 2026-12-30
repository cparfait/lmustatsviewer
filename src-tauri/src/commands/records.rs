//! Records personnels — vue d'ensemble + progression d'un couple circuit/voiture.
//!
//! Réinterprétation de `records.php` (V1) en deux niveaux :
//! - `get_records_overview` : tous les records (1 ligne par combo) ;
//! - `get_record_progression` : l'historique d'un combo (is_pb, gain, classe).

use rusqlite::{params_from_iter, types::Value};
use serde::Serialize;
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;
use crate::models::BestSectors;

// ─── Vue d'ensemble ──────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct RecordOverviewRow {
    pub track: String,
    pub track_course: String,
    pub car: String, // unique_car_name
    pub car_type: String,
    pub car_class: String,
    pub best_lap: f64,
    pub best_lap_s1: Option<f64>,
    pub best_lap_s2: Option<f64>,
    pub best_lap_s3: Option<f64>,
    pub optimal_lap: Option<f64>,
    pub vmax: Option<f64>,
    pub record_date: i64,
    pub game_version: String,
    pub sessions_count: i32,
    pub improvements: i32,
    pub record_session_id: i64,
}

/// Ligne brute (1 session-record du joueur) servie aux deux commandes.
struct Row {
    session_id: i64,
    track: String,
    track_course: String,
    timestamp: i64,
    session_type: String,
    setting: String,
    game_version: String,
    car_class: String,
    car: String,
    car_type: String,
    best_lap: f64,
    s1: Option<f64>,
    s2: Option<f64>,
    s3: Option<f64>,
    optimal_lap: Option<f64>,
    abs_s1: Option<f64>,
    abs_s2: Option<f64>,
    abs_s3: Option<f64>,
    vmax: Option<f64>,
    total_lap_time: f64,
}

fn fetch_player_rows(
    db: &DbState,
    where_extra: &str,
    extra_params: Vec<Value>,
) -> Result<Vec<Row>, AppError> {
    let conn = get_conn(db)?;
    let sql = format!(
        "SELECT s.id, s.track, s.track_course, s.timestamp, s.session_type, s.setting,
                s.game_version, r.car_class, r.unique_car_name, r.car_type,
                r.best_lap, r.best_lap_s1, r.best_lap_s2, r.best_lap_s3,
                r.optimal_lap, r.vmax, r.total_lap_time,
                r.abs_best_s1, r.abs_best_s2, r.abs_best_s3
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1 AND r.best_lap IS NOT NULL {where_extra}
         ORDER BY s.track, s.track_course, r.car_class, r.unique_car_name, s.timestamp ASC"
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| AppError::Database(format!("records prepare: {e}")))?;
    let rows = stmt
        .query_map(params_from_iter(extra_params), |r| {
            Ok(Row {
                session_id: r.get(0)?,
                track: r.get(1)?,
                track_course: r.get(2)?,
                timestamp: r.get(3)?,
                session_type: r.get(4)?,
                setting: r.get(5)?,
                game_version: r.get(6)?,
                car_class: r.get(7)?,
                car: r.get(8)?,
                car_type: r.get(9)?,
                best_lap: r.get(10)?,
                s1: r.get(11)?,
                s2: r.get(12)?,
                s3: r.get(13)?,
                optimal_lap: r.get(14)?,
                vmax: r.get(15)?,
                total_lap_time: r.get(16)?,
                abs_s1: r.get(17)?,
                abs_s2: r.get(18)?,
                abs_s3: r.get(19)?,
            })
        })
        .map_err(|e| AppError::Database(format!("records query: {e}")))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("records collect: {e}")))
}

#[tauri::command]
pub async fn get_records_overview(
    min_version: Option<String>,
    version_exact: Option<bool>,
    db: State<'_, DbState>,
) -> Result<Vec<RecordOverviewRow>, AppError> {
    // Filtre version : sessions dont game_version >= min_version, comparée segment
    // par segment (`versions_at_least_sql`), pas en texte ("10.0" < "9.9" en SQL).
    // Si `version_exact`, on filtre `=` au lieu de `>=` (case « cette version uniquement »).
    let (where_clause, params) = match min_version.as_deref().filter(|v| !v.is_empty()) {
        Some(v) if version_exact.unwrap_or(false) => {
            (" AND s.game_version = ?".to_string(), vec![Value::Text(v.to_string())])
        }
        Some(v) => {
            let cond = super::queries::versions_at_least_sql(&*get_conn(&db)?, "s.game_version", v)?;
            (format!(" AND {cond}"), Vec::new())
        }
        None => (String::new(), Vec::new()),
    };
    Ok(overview_of(&fetch_player_rows(&db, &where_clause, params)?))
}

/// Une ligne par combo (circuit, tracé, classe, voiture), depuis les séances triées par combo
/// puis par date.
fn overview_of(rows: &[Row]) -> Vec<RecordOverviewRow> {
    let mut out: Vec<RecordOverviewRow> = Vec::new();
    let mut i = 0;
    while i < rows.len() {
        let key = (
            &rows[i].track,
            &rows[i].track_course,
            &rows[i].car_class,
            &rows[i].car,
        );
        let mut j = i;
        // Sessions du combo, déjà triées ASC par timestamp.
        let mut record: &Row = &rows[i];
        let mut running_pb = f64::INFINITY;
        let mut improvements = 0;
        // Optimal du combo : somme des meilleurs secteurs de toutes ses séances
        // (même définition que les meilleurs temps du Dashboard).
        let mut sectors = BestSectors::default();
        let mut vmax: Option<f64> = None;
        let mut count = 0;
        while j < rows.len()
            && (&rows[j].track, &rows[j].track_course, &rows[j].car_class, &rows[j].car) == key
        {
            let r = &rows[j];
            count += 1;
            if r.best_lap < running_pb {
                // Ne compte pas la 1ʳᵉ session (rien à battre) : `improvements` =
                // nombre de fois où un meilleur tour ANTÉRIEUR a réellement été battu.
                if running_pb.is_finite() {
                    improvements += 1;
                }
                running_pb = r.best_lap;
            }
            // `<` (et non `<=`) : en cas d'égalité du meilleur tour, on conserve la
            // PREMIÈRE session qui l'a réalisé (les lignes sont triées par date ASC) —
            // la « date du record » correspond donc à sa première occurrence.
            if r.best_lap < record.best_lap {
                record = r;
            }
            sectors.add(r.abs_s1, r.abs_s2, r.abs_s3);
            if let Some(v) = r.vmax {
                vmax = Some(vmax.map_or(v, |m: f64| m.max(v)));
            }
            j += 1;
        }
        out.push(RecordOverviewRow {
            track: record.track.clone(),
            track_course: record.track_course.clone(),
            car: record.car.clone(),
            car_type: record.car_type.clone(),
            car_class: record.car_class.clone(),
            best_lap: record.best_lap,
            best_lap_s1: record.s1,
            best_lap_s2: record.s2,
            best_lap_s3: record.s3,
            optimal_lap: sectors.optimal(),
            vmax,
            record_date: record.timestamp,
            game_version: record.game_version.clone(),
            sessions_count: count,
            improvements,
            record_session_id: record.session_id,
        });
        i = j;
    }
    // Tri : circuit puis meilleur temps.
    out.sort_by(|a, b| {
        a.track
            .cmp(&b.track)
            .then(a.best_lap.partial_cmp(&b.best_lap).unwrap_or(std::cmp::Ordering::Equal))
    });
    out
}

// ─── Progression d'un combo ──────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct ProgressionPoint {
    pub session_id: i64,
    pub timestamp: i64,
    pub session_type: String,
    pub setting: String,
    pub game_version: String,
    pub track_course: String,
    pub car_type: String,
    pub best_lap: f64,
    pub s1: Option<f64>,
    pub s2: Option<f64>,
    pub s3: Option<f64>,
    pub optimal_lap: Option<f64>,
    pub vmax: Option<f64>,
    pub is_pb: bool,
    pub pb_at_point: f64,
    pub gain: Option<f64>,
    pub class_best: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct ProgressionStats {
    pub sessions_count: i32,
    pub all_time_pb: f64,
    pub total_gain: Option<f64>,
    pub nb_pb: i32,
    pub optimal: Option<f64>,
    pub vmax: Option<f64>,
    pub days_since_pb: Option<i64>,
    pub total_driving_time: f64,
}

#[derive(Debug, Serialize)]
pub struct RecordProgression {
    pub points: Vec<ProgressionPoint>,
    pub stats: ProgressionStats,
}

#[derive(Debug, serde::Deserialize)]
pub struct ProgressionFilters {
    pub track: String,
    pub car: String,
    pub track_course: Option<String>,
    pub car_class: Option<String>,
    pub session_type: Option<String>,
    pub setting: Option<String>,
    pub version: Option<String>,
    pub version_exact: Option<bool>,
}

#[tauri::command]
pub async fn get_record_progression(
    filters: ProgressionFilters,
    db: State<'_, DbState>,
) -> Result<RecordProgression, AppError> {
    // ── Sessions du combo ────────────────────────────────────────────────────
    let mut clauses = String::from(" AND s.track = ? AND r.unique_car_name = ?");
    let mut p: Vec<Value> = vec![
        Value::Text(filters.track.clone()),
        Value::Text(filters.car.clone()),
    ];
    if let Some(tc) = filters.track_course.as_ref().filter(|v| !v.is_empty()) {
        clauses.push_str(" AND s.track_course = ?");
        p.push(Value::Text(tc.clone()));
    }
    if let Some(c) = filters.car_class.as_ref().filter(|v| !v.is_empty()) {
        clauses.push_str(" AND r.car_class = ?");
        p.push(Value::Text(c.clone()));
    }
    if let Some(st) = filters.session_type.as_ref().filter(|v| !v.is_empty()) {
        clauses.push_str(" AND s.session_type = ?");
        p.push(Value::Text(st.clone()));
    }
    if let Some(set) = filters.setting.as_ref().filter(|v| !v.is_empty()) {
        clauses.push_str(" AND s.setting = ?");
        p.push(Value::Text(set.clone()));
    }
    if let Some(v) = filters.version.as_ref().filter(|v| !v.is_empty() && *v != "all") {
        if filters.version_exact.unwrap_or(false) {
            clauses.push_str(" AND s.game_version = ?");
            p.push(Value::Text(v.clone()));
        } else {
            let cond = super::queries::versions_at_least_sql(&*get_conn(&db)?, "s.game_version", v)?;
            clauses.push_str(&format!(" AND {cond}"));
        }
    }
    let rows = fetch_player_rows(&db, &clauses, p)?;

    // ── Meilleur temps de la classe (course min, alignée sur le circuit) ─────
    // Pour la courbe de référence « meilleur de la classe » du graphique.
    let class_rows: Vec<(i64, f64)> = {
        // On déduit la classe : celle fournie, sinon celle de la 1ʳᵉ ligne.
        let class = filters
            .car_class
            .clone()
            .filter(|v| !v.is_empty())
            .or_else(|| rows.first().map(|r| r.car_class.clone()));
        match class {
            None => Vec::new(),
            Some(class) => {
                let conn = get_conn(&db)?;
                let mut sql = String::from(
                    "SELECT s.timestamp, r.best_lap FROM results r
                     JOIN sessions s ON s.id = r.session_id
                     WHERE r.is_player = 1 AND r.best_lap IS NOT NULL
                       AND s.track = ? AND r.car_class = ?",
                );
                let mut cp: Vec<Value> = vec![
                    Value::Text(filters.track.clone()),
                    Value::Text(class),
                ];
                if let Some(tc) = filters.track_course.as_ref().filter(|v| !v.is_empty()) {
                    sql.push_str(" AND s.track_course = ?");
                    cp.push(Value::Text(tc.clone()));
                }
                sql.push_str(" ORDER BY s.timestamp ASC");
                let mut stmt = conn
                    .prepare(&sql)
                    .map_err(|e| AppError::Database(format!("class prepare: {e}")))?;
                let it = stmt
                    .query_map(params_from_iter(cp), |r| {
                        Ok((r.get::<_, i64>(0)?, r.get::<_, f64>(1)?))
                    })
                    .map_err(|e| AppError::Database(format!("class query: {e}")))?;
                it.collect::<Result<Vec<_>, _>>()
                    .map_err(|e| AppError::Database(format!("class collect: {e}")))?
            }
        }
    };

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    Ok(progression_of(&rows, &class_rows, now))
}

/// Points et bilan d'un combo, depuis ses séances triées par date. `class_rows` : meilleurs
/// tours (date, temps) du joueur dans la classe ; `now` : heure Unix (s).
fn progression_of(rows: &[Row], class_rows: &[(i64, f64)], now: i64) -> RecordProgression {
    let mut points: Vec<ProgressionPoint> = Vec::new();
    let mut running_pb = f64::INFINITY;
    let mut first_pb: Option<f64> = None;
    let mut nb_pb = 0;
    let mut sectors = BestSectors::default();
    let mut vmax: Option<f64> = None;
    let mut total_driving_time = 0.0;
    let mut last_pb_ts: Option<i64> = None;

    for r in rows {
        let prev_pb = running_pb;
        let is_pb = r.best_lap < running_pb;
        // Gain de cette session = temps grappillé sur le record précédent.
        let gain = if is_pb && prev_pb.is_finite() {
            Some(prev_pb - r.best_lap)
        } else {
            None
        };
        if is_pb {
            running_pb = r.best_lap;
            // `nb_pb` (stat « Records battus ») ne compte pas la 1ʳᵉ pose de temps :
            // il n'y avait aucun record antérieur à battre. Le marqueur `is_pb` du
            // point, lui, reste vrai (c'était bien le meilleur à cet instant).
            if prev_pb.is_finite() {
                nb_pb += 1;
            }
            if first_pb.is_none() {
                first_pb = Some(r.best_lap);
            }
            last_pb_ts = Some(r.timestamp);
        }
        // Meilleur de la classe à cet instant (running min jusqu'au timestamp).
        let class_best = class_rows
            .iter()
            .filter(|(ts, _)| *ts <= r.timestamp)
            .map(|(_, lap)| *lap)
            .fold(None, |acc: Option<f64>, lap| {
                Some(acc.map_or(lap, |m| m.min(lap)))
            });
        sectors.add(r.abs_s1, r.abs_s2, r.abs_s3);
        if let Some(v) = r.vmax {
            vmax = Some(vmax.map_or(v, |m: f64| m.max(v)));
        }
        total_driving_time += r.total_lap_time;

        points.push(ProgressionPoint {
            session_id: r.session_id,
            timestamp: r.timestamp,
            session_type: r.session_type.clone(),
            setting: r.setting.clone(),
            game_version: r.game_version.clone(),
            track_course: r.track_course.clone(),
            car_type: r.car_type.clone(),
            best_lap: r.best_lap,
            s1: r.s1,
            s2: r.s2,
            s3: r.s3,
            optimal_lap: r.optimal_lap,
            vmax: r.vmax,
            is_pb,
            pb_at_point: running_pb,
            gain,
            class_best,
        });
    }

    let all_time_pb = running_pb;
    let total_gain = first_pb.map(|f| f - all_time_pb).filter(|g| *g > 0.0001);
    let days_since_pb = last_pb_ts.map(|ts| (now - ts).max(0) / 86_400);

    RecordProgression {
        stats: ProgressionStats {
            sessions_count: points.len() as i32,
            all_time_pb: if all_time_pb.is_finite() { all_time_pb } else { 0.0 },
            total_gain,
            nb_pb,
            optimal: sectors.optimal(),
            vmax,
            days_since_pb,
            total_driving_time,
        },
        points,
    }
}

// ─── Bilan d'un circuit, par voiture ─────────────────────────────────────────

/// Toutes les séances du joueur sur un circuit, résumées par voiture (coach IA).
#[derive(Debug, Serialize)]
pub struct TrackCarSummaryRow {
    pub car: String, // unique_car_name
    pub car_class: String,
    pub sessions: i64,
    /// Courses classées (place en classe connue).
    pub races: i64,
    pub first_ts: i64,
    pub last_ts: i64,
    pub best_lap: Option<f64>,
    /// Séance du meilleur tour (lien cliquable dans la réponse du coach).
    pub best_session_id: Option<i64>,
    pub avg_class_pos: Option<f64>,
    pub best_class_pos: Option<i64>,
    pub podiums: i64,
    pub wins: i64,
}

/// Bilan par voiture de **toutes** les séances du joueur sur `track` (tous tracés),
/// calculé en SQL : aucune limite de nombre de séances, une ligne par voiture.
/// `exclude_session_id` : la séance analysée, à ne pas compter dans son propre passé.
#[tauri::command]
pub async fn get_track_car_summary(
    track: String,
    exclude_session_id: Option<i64>,
    db: State<'_, DbState>,
) -> Result<Vec<TrackCarSummaryRow>, AppError> {
    let conn = get_conn(&db)?;
    // Places en course : en ligne seulement (serveurs publics et privés = `Multiplayer`).
    // Une course hors ligne contre l'IA ne dit rien du niveau du pilote (P1 facile).
    // Une place ne compte que pour une arrivée normale (§3.2), comme la progression (audit S-9).
    let race = "s.session_type = 'Race' AND s.setting = 'Multiplayer' AND r.class_position > 0 \
                AND r.finish_status = 'Finished Normally'";
    // Meilleur tour : sur le tracé de la séance analysée seulement (Fuji et Fuji Classic ne se
    // comparent pas, audit S-9) ; tous tracés quand aucune séance n'est donnée.
    let same_course = "(NOT EXISTS (SELECT 1 FROM sessions sx WHERE sx.id = ?2) \
                        OR s.track_course = (SELECT sx.track_course FROM sessions sx WHERE sx.id = ?2))";
    let sql = format!(
        "SELECT r.unique_car_name, MAX(r.car_class), COUNT(*),
                SUM(CASE WHEN {race} THEN 1 ELSE 0 END),
                MIN(s.timestamp), MAX(s.timestamp),
                MIN(CASE WHEN r.best_lap > 0 AND {same_course} THEN r.best_lap END),
                AVG(CASE WHEN {race} THEN r.class_position END),
                MIN(CASE WHEN {race} THEN r.class_position END),
                SUM(CASE WHEN {race} AND r.class_position <= 3 THEN 1 ELSE 0 END),
                SUM(CASE WHEN {race} AND r.class_position = 1 THEN 1 ELSE 0 END),
                (SELECT s2.id FROM results r2 JOIN sessions s2 ON s2.id = r2.session_id
                  WHERE r2.is_player = 1 AND s2.track = ?1 AND s2.id <> ?2
                    AND r2.unique_car_name = r.unique_car_name AND r2.best_lap > 0
                    AND (NOT EXISTS (SELECT 1 FROM sessions sx WHERE sx.id = ?2)
                         OR s2.track_course = (SELECT sx.track_course FROM sessions sx WHERE sx.id = ?2))
                  ORDER BY r2.best_lap ASC, s2.timestamp ASC LIMIT 1)
         FROM results r JOIN sessions s ON s.id = r.session_id
         WHERE r.is_player = 1 AND s.track = ?1 AND s.id <> ?2
         GROUP BY r.unique_car_name
         ORDER BY COUNT(*) DESC, r.unique_car_name"
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| AppError::Database(format!("track summary prepare: {e}")))?;
    let rows = stmt
        .query_map(rusqlite::params![track, exclude_session_id.unwrap_or(-1)], |r| {
            Ok(TrackCarSummaryRow {
                car: r.get(0)?,
                car_class: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                sessions: r.get(2)?,
                races: r.get(3)?,
                first_ts: r.get(4)?,
                last_ts: r.get(5)?,
                best_lap: r.get(6)?,
                best_session_id: r.get(11)?,
                avg_class_pos: r.get(7)?,
                best_class_pos: r.get(8)?,
                podiums: r.get(9)?,
                wins: r.get(10)?,
            })
        })
        .map_err(|e| AppError::Database(format!("track summary query: {e}")))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("track summary collect: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(session_id: i64, car: &str, best_lap: f64, sectors: [f64; 3]) -> Row {
        Row {
            session_id,
            track: "Spa".into(),
            track_course: "Spa".into(),
            timestamp: session_id * 86_400,
            session_type: "Race".into(),
            setting: "Multiplayer".into(),
            game_version: "1.5000".into(),
            car_class: "GT3".into(),
            car: car.into(),
            car_type: car.into(),
            best_lap,
            s1: Some(sectors[0]),
            s2: Some(sectors[1]),
            s3: Some(sectors[2]),
            optimal_lap: None,
            abs_s1: Some(sectors[0]),
            abs_s2: Some(sectors[1]),
            abs_s3: Some(sectors[2]),
            vmax: Some(250.0 + session_id as f64),
            total_lap_time: 600.0,
        }
    }

    #[test]
    fn overview_keeps_the_first_session_of_a_tied_record() {
        let rows = [
            row(1, "A", 141.0, [40.0, 60.0, 41.0]),
            row(2, "A", 140.0, [40.5, 59.0, 40.5]),
            row(3, "A", 140.0, [39.5, 60.0, 40.5]),
            row(4, "B", 139.0, [39.0, 60.0, 40.0]),
        ];
        let out = overview_of(&rows);
        assert_eq!(out.iter().map(|r| r.car.as_str()).collect::<Vec<_>>(), ["B", "A"], "le plus rapide d'abord");
        let a = &out[1];
        assert_eq!((a.record_session_id, a.record_date), (2, 2 * 86_400), "égalité : la première séance garde le record");
        assert_eq!((a.sessions_count, a.improvements), (3, 1), "la première séance ne bat rien");
        // Tour optimal : meilleurs secteurs de toutes les séances du combo.
        assert_eq!(a.optimal_lap, Some(39.5 + 59.0 + 40.5));
        assert_eq!(a.vmax, Some(253.0));
        assert!(overview_of(&[]).is_empty());
    }

    #[test]
    fn progression_counts_beaten_records_only() {
        let rows = [
            row(1, "A", 141.0, [40.0, 60.0, 41.0]),
            row(2, "A", 142.0, [41.0, 60.0, 41.0]),
            row(3, "A", 140.5, [40.0, 60.0, 40.5]),
        ];
        // Une autre voiture de la classe a fait mieux le jour 2.
        let class = [(86_400, 141.0), (2 * 86_400, 139.0), (3 * 86_400, 140.5)];
        let p = progression_of(&rows, &class, 10 * 86_400);
        assert_eq!(p.points.iter().map(|x| x.is_pb).collect::<Vec<_>>(), [true, false, true]);
        assert_eq!(p.points.iter().map(|x| x.gain).collect::<Vec<_>>(), [None, None, Some(0.5)]);
        assert_eq!(p.points.iter().map(|x| x.pb_at_point).collect::<Vec<_>>(), [141.0, 141.0, 140.5]);
        assert_eq!(p.points.iter().map(|x| x.class_best).collect::<Vec<_>>(), [Some(141.0), Some(139.0), Some(139.0)]);
        assert_eq!((p.stats.nb_pb, p.stats.all_time_pb, p.stats.total_gain), (1, 140.5, Some(0.5)));
        assert_eq!(p.stats.days_since_pb, Some(7));
        assert_eq!(p.stats.total_driving_time, 1800.0);
        // Combo jamais roulé : zéro, pas l'infini.
        let empty = progression_of(&[], &[], 0);
        assert_eq!((empty.stats.sessions_count, empty.stats.all_time_pb, empty.stats.days_since_pb), (0, 0.0, None));
    }

    /// Un meilleur tour absent ou celui d'un autre pilote ne compte pas ; tri par combo puis date.
    #[test]
    fn only_timed_player_rows_are_read() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime) VALUES (1, 'a', 'a', 0), (2, 'b', 'b', 0);
             INSERT INTO sessions (id, xml_id, session_type, track, track_course, timestamp) VALUES
               (1, 1, 'Race', 'Spa', 'Spa', 200), (2, 2, 'Race', 'Spa', 'Spa', 100);
             INSERT INTO results (session_id, driver_name, is_player, car_class, unique_car_name, best_lap) VALUES
               (1, 'Moi', 1, 'GT3', 'A', 140.0), (1, 'Autre', 0, 'GT3', 'A', 130.0),
               (2, 'Moi', 1, 'GT3', 'A', 141.0), (2, 'Moi', 1, 'GT3', 'B', NULL);",
        )
        .unwrap();
        let rows = fetch_player_rows(&crate::db::state_from(conn), "", Vec::new()).unwrap();
        assert_eq!(rows.iter().map(|r| (r.session_id, r.best_lap)).collect::<Vec<_>>(), [(2, 141.0), (1, 140.0)]);
    }
}

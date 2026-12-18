//! Coach par virage — persistance des références denses v2 et des stats de
//! dispersion par virage (cf. COACH-LIVE-SPEC.md §3 et §7).
//!
//! Les canaux d'une référence transitent par l'IPC en `Vec<f32>` à plat
//! (8 canaux × n_points concaténés) et sont stockés en BLOB Float32
//! little-endian. Chargement une fois par changement de combo : le volume
//! (~110 Ko au Mans) est sans enjeu.

use crate::db::{self, DbState};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use tauri::State;

/// Nombre de canaux d'une référence (ordre fixe, documenté dans db.rs).
pub const REF_CHANNELS: usize = 8;
/// Nombre de références conservées par combo (les plus récentes).
const KEEP_REFS_PER_COMBO: i64 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoachCornerRow {
    pub corner_uid: String,
    pub n: i32,
    pub entry_dist: f64,
    pub brake_dist: f64,
    pub apex_dist: f64,
    pub exit_dist: f64,
    pub vmin: f64,
    pub ventry: f64,
    pub vexit: f64,
    pub full_throttle_dist: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoachRef {
    pub id: i64,
    pub track: String,
    pub car_model: String,
    pub car_class: String,
    pub kind: String,
    pub created_at: i64,
    pub game_build: String,
    pub lap_time: f64,
    pub step_m: f64,
    pub n_points: i64,
    /// Métadonnées JSON libres (températures, météo, compound, fuel, maps…).
    pub meta_json: String,
    /// 8 canaux × n_points, à plat (time,speed,brake,throttle,steer,gLat,gLong,gear).
    pub channels: Vec<f32>,
    pub corners: Vec<CoachCornerRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoachRefSavePayload {
    pub track: String,
    pub car_model: String,
    pub car_class: String,
    pub kind: String,
    pub game_build: String,
    pub lap_time: f64,
    pub step_m: f64,
    pub n_points: i64,
    pub meta_json: String,
    pub channels: Vec<f32>,
    pub corners: Vec<CoachCornerRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoachCornerStats {
    pub corner_uid: String,
    pub sigma_brake: f64,
    pub sigma_vmin: f64,
    pub sigma_dt: f64,
    pub n_samples: i64,
}

/// Résumé d'un virage sur une session (boucle d'apprentissage §11, P4.1).
/// Écrit au débrief ; `session_at` est renseigné côté backend (horloge mur), commun
/// à toutes les lignes d'un même appel `coach_history_upsert`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CornerHistoryRow {
    pub corner_uid: String,
    pub n: i32,
    #[serde(default)]
    pub session_at: i64,
    pub passes: i64,
    pub median_dt: f64,
    pub iqr_dt: f64,
    pub success_rate: f64,
    pub best_dt: f64,
    #[serde(default)]
    pub brake_m: Option<f64>,
    #[serde(default)]
    pub vmin: Option<f64>,
}

/// Nombre de sessions conservées par combo dans `corner_history` (tendance §11).
const KEEP_SESSIONS_PER_COMBO: i64 = 30;

/// Purge d'un combo : garde les KEEP_REFS_PER_COMBO plus récentes ET la plus rapide de
/// chaque type (?1 circuit, ?2 voiture, ?3 nombre gardé).
const PRUNE_REFS_SQL: &str = "DELETE FROM coach_ref
         WHERE track = ?1 AND car_model = ?2
           AND id NOT IN (SELECT id FROM coach_ref
                          WHERE track = ?1 AND car_model = ?2
                          ORDER BY created_at DESC, id DESC LIMIT ?3)
           AND id NOT IN (SELECT (SELECT r2.id FROM coach_ref r2
                                  WHERE r2.track = ?1 AND r2.car_model = ?2 AND r2.kind = r1.kind
                                  ORDER BY r2.lap_time ASC, r2.id DESC LIMIT 1)
                          FROM coach_ref r1
                          WHERE r1.track = ?1 AND r1.car_model = ?2
                          GROUP BY r1.kind)";

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn channels_to_blob(channels: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(channels.len() * 4);
    for v in channels {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

fn blob_to_channels(blob: &[u8]) -> Vec<f32> {
    blob.chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect()
}

/// Enregistre une référence dense pour un combo et purge au-delà de
/// `KEEP_REFS_PER_COMBO` (les plus anciennes ; cascade sur coach_corner).
/// Renvoie l'id de la référence créée.
#[tauri::command]
pub fn coach_ref_save(
    payload: CoachRefSavePayload,
    db: State<'_, DbState>,
) -> Result<i64, AppError> {
    if payload.channels.len() as i64 != payload.n_points * REF_CHANNELS as i64 {
        return Err(AppError::Internal(format!(
            "coach_ref_save: {} valeurs pour {} points × {} canaux",
            payload.channels.len(),
            payload.n_points,
            REF_CHANNELS
        )));
    }
    let mut conn = db::get_conn(&db)?;
    let tx = conn
        .transaction()
        .map_err(|e| AppError::Database(format!("coach_ref tx: {e}")))?;

    tx.execute(
        "INSERT INTO coach_ref (track, car_model, car_class, kind, created_at,
                                game_build, lap_time, step_m, n_points, meta_json, channels)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        rusqlite::params![
            payload.track,
            payload.car_model,
            payload.car_class,
            payload.kind,
            now_secs(),
            payload.game_build,
            payload.lap_time,
            payload.step_m,
            payload.n_points,
            payload.meta_json,
            channels_to_blob(&payload.channels),
        ],
    )
    .map_err(|e| AppError::Database(format!("coach_ref insert: {e}")))?;
    let ref_id = tx.last_insert_rowid();

    for c in &payload.corners {
        tx.execute(
            "INSERT INTO coach_corner (ref_id, corner_uid, n, entry_dist, brake_dist,
                                       apex_dist, exit_dist, vmin, ventry, vexit,
                                       full_throttle_dist)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            rusqlite::params![
                ref_id,
                c.corner_uid,
                c.n,
                c.entry_dist,
                c.brake_dist,
                c.apex_dist,
                c.exit_dist,
                c.vmin,
                c.ventry,
                c.vexit,
                c.full_throttle_dist,
            ],
        )
        .map_err(|e| AppError::Database(format!("coach_corner insert: {e}")))?;
    }

    // Purge : garde les KEEP_REFS_PER_COMBO plus récentes du combo ET la plus rapide de
    // chaque type. Une averse (3 tours mouillés plus lents, enregistrés car la réf sèche
    // n'était plus « fraîche ») effaçait sinon la bonne référence sèche, et un ghost importé.
    tx.execute(
        PRUNE_REFS_SQL,
        rusqlite::params![payload.track, payload.car_model, KEEP_REFS_PER_COMBO],
    )
    .map_err(|e| AppError::Database(format!("coach_ref prune: {e}")))?;

    tx.commit()
        .map_err(|e| AppError::Database(format!("coach_ref commit: {e}")))?;
    Ok(ref_id)
}

/// Charge la meilleure référence utilisable d'un combo. Hiérarchie de confiance
/// (§3.4) : `ghost` importé (P5.5) d'abord, puis `best` du joueur, puis `stale` ;
/// à rang égal, le tour le plus rapide. `None` si aucune.
#[tauri::command]
pub fn coach_ref_load(
    track: String,
    car_model: String,
    db: State<'_, DbState>,
) -> Result<Option<CoachRef>, AppError> {
    let conn = db::get_conn(&db)?;
    let row = conn
        .query_row(
            "SELECT id, track, car_model, car_class, kind, created_at, game_build,
                    lap_time, step_m, n_points, meta_json, channels
             FROM coach_ref
             WHERE track = ?1 AND car_model = ?2
             ORDER BY CASE kind WHEN 'ghost' THEN 0 WHEN 'stale' THEN 2 ELSE 1 END,
                      lap_time ASC
             LIMIT 1",
            rusqlite::params![track, car_model],
            |r| {
                Ok(CoachRef {
                    id: r.get(0)?,
                    track: r.get(1)?,
                    car_model: r.get(2)?,
                    car_class: r.get(3)?,
                    kind: r.get(4)?,
                    created_at: r.get(5)?,
                    game_build: r.get(6)?,
                    lap_time: r.get(7)?,
                    step_m: r.get(8)?,
                    n_points: r.get(9)?,
                    meta_json: r.get(10)?,
                    channels: blob_to_channels(&r.get::<_, Vec<u8>>(11)?),
                    corners: Vec::new(),
                })
            },
        )
        .map(Some)
        .or_else(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => Ok(None),
            other => Err(AppError::Database(format!("coach_ref load: {other}"))),
        })?;

    let Some(mut re) = row else { return Ok(None) };

    let mut stmt = conn
        .prepare(
            "SELECT corner_uid, n, entry_dist, brake_dist, apex_dist, exit_dist,
                    vmin, ventry, vexit, full_throttle_dist
             FROM coach_corner WHERE ref_id = ?1 ORDER BY n ASC",
        )
        .map_err(|e| AppError::Database(format!("coach_corner prepare: {e}")))?;
    let corners = stmt
        .query_map([re.id], |r| {
            Ok(CoachCornerRow {
                corner_uid: r.get(0)?,
                n: r.get(1)?,
                entry_dist: r.get(2)?,
                brake_dist: r.get(3)?,
                apex_dist: r.get(4)?,
                exit_dist: r.get(5)?,
                vmin: r.get(6)?,
                ventry: r.get(7)?,
                vexit: r.get(8)?,
                full_throttle_dist: r.get(9)?,
            })
        })
        .map_err(|e| AppError::Database(format!("coach_corner query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("coach_corner rows: {e}")))?;
    re.corners = corners;
    Ok(Some(re))
}

/// Marque périmées (`stale`) les références d'un combo dont le build diffère.
/// Renvoie le nombre de références rétrogradées.
#[tauri::command]
pub fn coach_ref_mark_stale(
    track: String,
    car_model: String,
    current_build: String,
    db: State<'_, DbState>,
) -> Result<usize, AppError> {
    let conn = db::get_conn(&db)?;
    conn.execute(
        "UPDATE coach_ref SET kind = 'stale'
         WHERE track = ?1 AND car_model = ?2
           AND kind != 'stale' AND game_build != '' AND game_build != ?3",
        rusqlite::params![track, car_model, current_build],
    )
    .map_err(|e| AppError::Database(format!("coach_ref stale: {e}")))
}

/// Stats de dispersion par virage d'un combo (seuils adaptatifs 2σ).
#[tauri::command]
pub fn coach_stats_for_combo(
    track: String,
    car_model: String,
    db: State<'_, DbState>,
) -> Result<Vec<CoachCornerStats>, AppError> {
    let conn = db::get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT corner_uid, sigma_brake, sigma_vmin, sigma_dt, n_samples
             FROM coach_stats WHERE track = ?1 AND car_model = ?2",
        )
        .map_err(|e| AppError::Database(format!("coach_stats prepare: {e}")))?;
    let rows = stmt
        .query_map(rusqlite::params![track, car_model], |r| {
            Ok(CoachCornerStats {
                corner_uid: r.get(0)?,
                sigma_brake: r.get(1)?,
                sigma_vmin: r.get(2)?,
                sigma_dt: r.get(3)?,
                n_samples: r.get(4)?,
            })
        })
        .map_err(|e| AppError::Database(format!("coach_stats query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("coach_stats rows: {e}")))?;
    Ok(rows)
}

/// Écrit le résumé d'une session (une ligne par virage travaillé) dans
/// `corner_history` (§11, P4.1) et purge au-delà de `KEEP_SESSIONS_PER_COMBO`
/// sessions du combo (les plus anciennes). Toutes les lignes du batch partagent le
/// même `session_at` (horloge mur, ici) → un débrief = une session.
#[tauri::command]
pub fn coach_history_upsert(
    track: String,
    car_model: String,
    rows: Vec<CornerHistoryRow>,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    if rows.is_empty() {
        return Ok(());
    }
    let mut conn = db::get_conn(&db)?;
    let tx = conn
        .transaction()
        .map_err(|e| AppError::Database(format!("corner_history tx: {e}")))?;
    let now = now_secs();
    for r in &rows {
        tx.execute(
            "INSERT INTO corner_history (track, car_model, corner_uid, n, session_at,
                                         passes, median_dt, iqr_dt, success_rate, best_dt,
                                         brake_m, vmin)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            rusqlite::params![
                track,
                car_model,
                r.corner_uid,
                r.n,
                now,
                r.passes,
                r.median_dt,
                r.iqr_dt,
                r.success_rate,
                r.best_dt,
                r.brake_m,
                r.vmin,
            ],
        )
        .map_err(|e| AppError::Database(format!("corner_history insert: {e}")))?;
    }

    // Purge : garde les KEEP_SESSIONS_PER_COMBO sessions (session_at distincts) les
    // plus récentes du combo.
    tx.execute(
        "DELETE FROM corner_history
         WHERE track = ?1 AND car_model = ?2
           AND session_at NOT IN (
             SELECT session_at FROM corner_history
             WHERE track = ?1 AND car_model = ?2
             GROUP BY session_at
             ORDER BY session_at DESC LIMIT ?3
           )",
        rusqlite::params![track, car_model, KEEP_SESSIONS_PER_COMBO],
    )
    .map_err(|e| AppError::Database(format!("corner_history prune: {e}")))?;

    tx.commit()
        .map_err(|e| AppError::Database(format!("corner_history commit: {e}")))?;
    Ok(())
}

/// Historique par virage d'un combo (§11, P4.1), trié chronologiquement
/// (`session_at` croissant) pour le calcul de tendance côté front.
#[tauri::command]
pub fn coach_history_load(
    track: String,
    car_model: String,
    db: State<'_, DbState>,
) -> Result<Vec<CornerHistoryRow>, AppError> {
    let conn = db::get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT corner_uid, n, session_at, passes, median_dt, iqr_dt,
                    success_rate, best_dt, brake_m, vmin
             FROM corner_history
             WHERE track = ?1 AND car_model = ?2
             ORDER BY session_at ASC, n ASC",
        )
        .map_err(|e| AppError::Database(format!("corner_history prepare: {e}")))?;
    let rows = stmt
        .query_map(rusqlite::params![track, car_model], |r| {
            Ok(CornerHistoryRow {
                corner_uid: r.get(0)?,
                n: r.get(1)?,
                session_at: r.get(2)?,
                passes: r.get(3)?,
                median_dt: r.get(4)?,
                iqr_dt: r.get(5)?,
                success_rate: r.get(6)?,
                best_dt: r.get(7)?,
                brake_m: r.get(8)?,
                vmin: r.get(9)?,
            })
        })
        .map_err(|e| AppError::Database(format!("corner_history query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("corner_history rows: {e}")))?;
    Ok(rows)
}

/// Upsert des stats de dispersion (le moteur envoie les σ mis à jour en EWMA).
#[tauri::command]
pub fn coach_stats_upsert(
    track: String,
    car_model: String,
    stats: Vec<CoachCornerStats>,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    let mut conn = db::get_conn(&db)?;
    let tx = conn
        .transaction()
        .map_err(|e| AppError::Database(format!("coach_stats tx: {e}")))?;
    let now = now_secs();
    for s in &stats {
        tx.execute(
            "INSERT INTO coach_stats (track, car_model, corner_uid, sigma_brake,
                                      sigma_vmin, sigma_dt, n_samples, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(track, car_model, corner_uid) DO UPDATE SET
               sigma_brake = excluded.sigma_brake,
               sigma_vmin  = excluded.sigma_vmin,
               sigma_dt    = excluded.sigma_dt,
               n_samples   = excluded.n_samples,
               updated_at  = excluded.updated_at",
            rusqlite::params![
                track,
                car_model,
                s.corner_uid,
                s.sigma_brake,
                s.sigma_vmin,
                s.sigma_dt,
                s.n_samples,
                now,
            ],
        )
        .map_err(|e| AppError::Database(format!("coach_stats upsert: {e}")))?;
    }
    tx.commit()
        .map_err(|e| AppError::Database(format!("coach_stats commit: {e}")))?;
    Ok(())
}

// ═══════════════════════════════════════════════════════════════════════════
// Corpus d'enregistrement (COACH-LIVE-SPEC.md §14.1)
// ═══════════════════════════════════════════════════════════════════════════

/// Écrit un corpus de trames JSONL dans `app_data_dir/corpus/` et renvoie le
/// chemin complet du fichier créé.
///
/// Le harnais de test sait rejouer un tel fichier dans le moteur pur : c'est le
/// seul moyen de valider les seuils du coach sur de **vraies** données, là où
/// les suites actuelles ne s'appuient que sur des trames de synthèse.
///
/// Le nom vient de l'interface : on n'en garde que la partie sûre et on impose
/// l'extension, pour qu'aucune saisie ne puisse écrire hors du dossier.
#[tauri::command]
pub fn coach_save_corpus(
    name: String,
    content: String,
    app: tauri::AppHandle,
) -> Result<String, AppError> {
    use tauri::Manager;

    let safe: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let safe = safe.trim_matches('-').to_string();
    let stem = if safe.is_empty() { "corpus".to_string() } else { safe };

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(format!("app_data_dir: {e}")))?
        .join("corpus");
    std::fs::create_dir_all(&dir)?;

    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let path = dir.join(format!("{stem}-{stamp}.jsonl"));
    std::fs::write(&path, content.as_bytes())?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
mod prune_tests {
    use super::PRUNE_REFS_SQL;

    #[test]
    fn rain_laps_do_not_evict_fastest_reference() {
        let c = rusqlite::Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE coach_ref (id INTEGER PRIMARY KEY AUTOINCREMENT, track TEXT, car_model TEXT,
             kind TEXT, created_at INTEGER, lap_time REAL);",
        )
        .unwrap();
        // Réf sèche 110 s, puis quatre tours mouillés plus lents, plus récents.
        for (t, at) in [(110.0, 1), (126.0, 2), (125.0, 3), (123.0, 4), (122.0, 5)] {
            c.execute(
                "INSERT INTO coach_ref (track, car_model, kind, created_at, lap_time) VALUES ('spa', 'car', 'best', ?1, ?2)",
                rusqlite::params![at, t],
            )
            .unwrap();
        }
        c.execute(PRUNE_REFS_SQL, rusqlite::params!["spa", "car", 3]).unwrap();
        let times: Vec<f64> = c
            .prepare("SELECT lap_time FROM coach_ref ORDER BY lap_time")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        // Les 3 plus récentes + la plus rapide (sèche) ; seul le plus vieux mouillé part.
        assert_eq!(times, vec![110.0, 122.0, 123.0, 125.0]);
    }
}

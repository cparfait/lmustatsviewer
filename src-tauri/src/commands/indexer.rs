//! Indexeur delta XML → SQLite.
//!
//! Réécriture des règles de `includes/indexer.php` (V1) :
//! - sync delta par `mtime` (seuls les fichiers nouveaux/modifiés sont parsés) ;
//! - changement de joueur → réindexation complète ;
//! - pré-calcul des agrégats par pilote (best lap, secteurs, optimal, vmax,
//!   progression, carburant, médiane/écart-type/moyenne 5) ;
//! - regroupement d'événements (`compute_event_groups`, seuil 7200 s).

use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection, OptionalExtension};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{self, get_conn, DbState};
use crate::error::AppError;
use crate::models::{
    compute_optimal_lap, compute_unique_car_name, format_game_version, is_lap_valid,
    normalize_car_class,
    IndexReport, PurgeReport,
};
use crate::xml_parser::{parse_xml_file, ParsedDriver};

// ===========================================================================
// Commandes Tauri
// ===========================================================================

/// Sync delta à partir du dossier Results enregistré en config.
///
/// ⚠️ `async` + `spawn_blocking` : une commande synchrone s'exécute sur le thread
/// principal (cf. `overlay.rs`) — une indexation longue y figeait la fenêtre.
#[tauri::command]
pub async fn sync_index(app: AppHandle) -> Result<IndexReport, AppError> {
    run_blocking(move || {
        let _guard = index_guard();
        if let Ok(dir) = quarantine_dir(&app) {
            clean_quarantine(&dir, now_secs());
        }
        sync_index_in(&app.state::<DbState>(), &mut progress_emitter(&app))
    })
    .await
}

/// Réindexation complète (vide la base puis réindexe tout).
#[tauri::command]
pub async fn reindex_all(app: AppHandle) -> Result<IndexReport, AppError> {
    run_blocking(move || {
        let _guard = index_guard();
        let db = app.state::<DbState>();
        db::reset_index(&db)?;
        sync_index_in(&db, &mut progress_emitter(&app))
    })
    .await
}

/// Exécute un travail long hors du thread principal et hors des threads de
/// l'exécuteur asynchrone (lecture disque, analyse XML, écritures SQLite).
pub(crate) async fn run_blocking<T, F>(work: F) -> Result<T, AppError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, AppError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| AppError::Internal(format!("tâche de fond : {e}")))?
}

/// Une seule indexation / purge à la fois. Le verrou SQLite n'étant plus tenu
/// d'un bout à l'autre, deux passages lancés ensemble (démarrage + bouton)
/// s'entrelaceraient ; ils se suivent.
static INDEX_GUARD: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn index_guard() -> std::sync::MutexGuard<'static, ()> {
    INDEX_GUARD.lock().unwrap_or_else(|e| e.into_inner())
}

/// Avancement de l'indexation, émis vers l'interface après chaque lot.
#[derive(Clone, serde::Serialize)]
struct IndexProgress {
    done: usize,
    total: usize,
}

fn progress_emitter(app: &AppHandle) -> impl FnMut(usize, usize) + '_ {
    move |done, total| {
        let _ = app.emit("index-progress", IndexProgress { done, total });
    }
}

/// Corps de `sync_index`, sur l'état partagé : le verrou SQLite n'est pris que
/// le temps de chaque écriture (voir `sync_results_with`).
fn sync_index_in(db: &DbState, progress: &mut dyn FnMut(usize, usize)) -> Result<IndexReport, AppError> {
    let results_dir = db::config_get(db, "results_dir")?
        .ok_or_else(|| AppError::Config("results_dir non configuré".into()))?;
    let player_name = db::config_get(db, "player_name")?.unwrap_or_default();
    let report = sync_results_with(db, Path::new(&results_dir), &player_name, progress)?;
    release_backup_after(db, &report);
    Ok(report)
}

/// Fichiers relus sans erreur après une réindexation complète : sa copie de sécurité est inutile.
fn release_backup_after(db: &DbState, report: &IndexReport) {
    if report.errors.is_empty() {
        db::release_pending_backup_if_safe(db);
    }
}

/// Vide le cache d'indexation (la prochaine sync relira tous les fichiers).
///
/// Hors du thread principal (la copie de sécurité y figeait la fenêtre) et jamais pendant
/// une indexation, dont les lots déjà écrits seraient effacés.
#[tauri::command]
pub async fn clear_index_cache(app: AppHandle) -> Result<(), AppError> {
    run_blocking(move || {
        let _guard = index_guard();
        db::reset_index(&app.state::<DbState>())
    })
    .await
}

/// Clause SQL identifiant les fichiers à purger selon le mode V1.
///
/// - `"global"` : fichiers dont aucun pilote n'a tourné (`has_any_laps = 0`).
/// - `"player"` : fichiers où le joueur n'a fait aucun tour (aucun `results`
///   avec `is_player = 1 AND laps_count > 0` rattaché). Reproduit la requête
///   PHP `_scan_empty_sessions` (V1, `functions.php:246`).
fn purge_filter_sql(purge_type: &str) -> &'static str {
    match purge_type {
        // Le joueur « a roulé » s'il a un tour CHRONOMÉTRÉ (un tour de sortie
        // seul, sans temps, ne compte pas), ou s'il a pris part à une course :
        // un abandon au 1er tour reste un résultat. Doit rester aligné sur
        // `player_has_run` (relecture du XML avant retrait).
        "player" => "id NOT IN (
            SELECT DISTINCT s.xml_id
            FROM sessions s
            JOIN results r ON r.session_id = s.id
            WHERE r.is_player = 1 AND (
                EXISTS (SELECT 1 FROM laps l WHERE l.result_id = r.id AND l.lap_time > 0)
                OR (s.session_type LIKE 'Race%' AND r.laps_count > 0)
            )
        )",
        // "global" + valeur inconnue → fallback global (comportement V1).
        _ => "has_any_laps = 0",
    }
}

/// Purge les sessions sans aucun tour.
///
/// `purge_type` = `"global"` (défaut) ou `"player"`. Supprime les lignes
/// `xml_index` concernées ; la cascade des clés étrangères nettoie
/// `sessions` / `results` / `laps` / `stream_events`. Les `event_id`
/// sont recalculés ensuite. Les XML partent en quarantaine (30 jours), ils ne
/// sont plus effacés sur-le-champ.
#[tauri::command]
pub async fn purge_empty_sessions(
    purge_type: Option<String>,
    app: AppHandle,
) -> Result<PurgeReport, AppError> {
    run_blocking(move || {
        let _guard = index_guard();
        let mode = purge_type.as_deref().unwrap_or("global");
        let quarantine = quarantine_dir(&app)?;
        let db = app.state::<DbState>();
        let mut conn = get_conn(&db)?;
        purge_empty_in(&mut conn, mode, &quarantine)
    })
    .await
}

/// Mtime d'un fichier à la précision du système de fichiers, `None` s'il est
/// illisible.
fn file_mtime(path: &Path) -> Option<std::time::SystemTime> {
    std::fs::metadata(path).ok()?.modified().ok()
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Sous-dossier des données de l'app où la purge range les XML retirés.
const QUARANTINE_DIR: &str = "purged";
/// Durée de garde d'un fichier en quarantaine.
const QUARANTINE_KEEP_SECS: i64 = 30 * 86_400;
/// Part des fichiers indexés au-delà de laquelle la purge est refusée d'un bloc :
/// une lecture fautive (nouveau format du jeu) ferait passer tout l'historique
/// pour vide.
const PURGE_MAX_SHARE_PCT: usize = 50;
/// En deçà de ce nombre de fichiers à retirer, le seuil ne s'applique pas : sur
/// une petite base, quelques séances vides pèsent vite plus de la moitié.
const PURGE_SHARE_FLOOR: usize = 10;

fn quarantine_dir(app: &AppHandle) -> Result<PathBuf, AppError> {
    app.path()
        .app_data_dir()
        .map(|d| d.join(QUARANTINE_DIR))
        .map_err(|e| AppError::Internal(format!("app_data_dir: {e}")))
}

/// Le fichier, relu maintenant, est-il toujours « vide » au sens du mode ?
/// Illisible → non (prudence : on ne retire pas ce qu'on ne sait pas lire).
fn still_empty(path: &Path, mode: &str, player_name: &str) -> bool {
    let Ok(parsed) = parse_xml_file(path) else {
        return false;
    };
    match mode {
        "player" => {
            !player_name.is_empty()
                && !parsed.sessions.iter().any(|s| {
                    s.drivers
                        .iter()
                        .any(|d| d.name == player_name && player_has_run(&s.session_type, d))
                })
        }
        _ => !parsed
            .sessions
            .iter()
            .flat_map(|s| s.drivers.iter())
            .any(|d| !d.laps.is_empty()),
    }
}

/// Le joueur a-t-il vraiment roulé dans cette séance ? Un tour chronométré,
/// ou une course prise (même abandonnée au 1er tour). Pendant de `purge_filter_sql`.
fn player_has_run(session_type: &str, d: &crate::xml_parser::ParsedDriver) -> bool {
    d.laps.iter().any(|l| l.lap_time > 0.0)
        || (session_type.starts_with("Race") && d.total_laps > 0)
}

/// Déplace un XML en quarantaine sous `{date de purge}__{nom}`. Autre volume
/// que le dossier de résultats : copie, puis suppression de l'original.
fn move_to_quarantine(path: &Path, dir: &Path, now: i64) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let dest = dir.join(format!("{now}__{name}"));
    if std::fs::rename(path, &dest).is_ok() {
        return Ok(());
    }
    std::fs::copy(path, &dest)?;
    if let Err(e) = std::fs::remove_file(path) {
        let _ = std::fs::remove_file(&dest);
        return Err(e);
    }
    Ok(())
}

/// Efface de la quarantaine les fichiers gardés depuis plus de 30 jours. Seuls
/// les fichiers au nom `{date}__{nom}` sont concernés. Renvoie le nombre effacé.
pub(crate) fn clean_quarantine(dir: &Path, now: i64) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(stamp) = name.split_once("__").and_then(|(s, _)| s.parse::<i64>().ok()) else {
            continue;
        };
        if now - stamp > QUARANTINE_KEEP_SECS && std::fs::remove_file(entry.path()).is_ok() {
            removed += 1;
        }
    }
    removed
}

/// Corps de la purge, sur une connexion déjà verrouillée. Ne JAMAIS appeler
/// `db::config_get` ici : il reprendrait le même verrou (`Mutex` non
/// réentrant) et figerait l'application.
///
/// Les XML retirés ne sont pas effacés : ils sont déplacés dans `quarantine`,
/// où ils restent 30 jours (`clean_quarantine`).
pub(crate) fn purge_empty_in(
    conn: &mut Connection,
    mode: &str,
    quarantine: &Path,
) -> Result<PurgeReport, AppError> {
    let filter = purge_filter_sql(mode);
    let player_name: String = conn
        .query_row("SELECT value FROM config WHERE key = 'player_name'", [], |r| r.get(0))
        .optional()
        .map_err(|e| AppError::Database(format!("purge player name: {e}")))?
        .unwrap_or_default();

    // ── GARDE-FOU (mode « player ») ────────────────────────────────────────
    // Le filtre « player » sélectionne tout fichier SANS session du joueur. Or
    // `is_player` exige une égalité STRICTE entre `player_name` et le `<Name>`
    // du XML : pseudo changé en jeu, espace parasite ou config vidée → plus
    // aucune ligne `is_player = 1` → le filtre retient 100 % des fichiers.
    // On refuse donc de purger tant qu'aucune session du joueur n'est indexée :
    // dans ce cas le problème est le nom du joueur, pas les fichiers.
    if mode == "player" {
        let player_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM results WHERE is_player = 1", [], |r| {
                r.get(0)
            })
            .map_err(|e| AppError::Database(format!("purge guard: {e}")))?;
        if player_rows == 0 {
            return Err(AppError::Unsupported(format!(
                "Purge annulée : aucune session n'est reconnue comme la tienne \
                 (nom de joueur « {} »). Vérifie le nom exact dans Config avant \
                 de purger — sinon TOUS les fichiers de résultats seraient retirés.",
                if player_name.trim().is_empty() {
                    "(non renseigné)"
                } else {
                    player_name.trim()
                }
            )));
        }
    }

    // 1. Récupérer la liste des (filename, file_path, mtime) à purger. On lit le
    //    `file_path` **stocké à l'indexation** plutôt que de le reconstruire
    //    depuis `results_dir` : si le dossier a changé en config depuis, on
    //    retirerait un homonyme du nouveau dossier.
    let list_sql =
        format!("SELECT id, filename, file_path, mtime FROM xml_index WHERE {filter}");
    let candidates: Vec<(i64, String, String, i64)> = {
        let mut stmt = conn
            .prepare(&list_sql)
            .map_err(|e| AppError::Database(format!("purge list prepare: {e}")))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                ))
            })
            .map_err(|e| AppError::Database(format!("purge list query: {e}")))?;
        rows.filter_map(|r| r.ok()).collect()
    };
    let indexed: usize = conn
        .query_row("SELECT COUNT(*) FROM xml_index", [], |r| r.get::<_, i64>(0))
        .map_err(|e| AppError::Database(format!("purge count: {e}")))? as usize;

    // 1bis. Revalidation juste avant d'agir : l'index décrit le fichier tel
    //   qu'il était au dernier scan. Chaque candidat encore présent est RELU :
    //   il n'est retiré que s'il est toujours vide. La date de modification,
    //   relevée à la précision du disque avant la lecture, est recontrôlée
    //   après (et encore au moment du déplacement) : une réécriture dans la
    //   même seconde ne passe plus pour « inchangé ». Un fichier illisible est
    //   écarté (prudence). Un fichier déjà absent du disque n'a rien à perdre :
    //   seule l'entrée d'index part.
    let mut report = PurgeReport::default();
    type Stamp = Option<std::time::SystemTime>;
    let mut to_purge: Vec<(i64, String, String, i64, Stamp)> = Vec::new();
    for (id, filename, file_path, mtime) in candidates {
        let path = Path::new(&file_path);
        if !path.exists() {
            to_purge.push((id, filename, file_path, mtime, None));
            continue;
        }
        let stamp = file_mtime(path);
        let same_second = stamp
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            == Some(mtime);
        if same_second && still_empty(path, mode, &player_name) && file_mtime(path) == stamp {
            to_purge.push((id, filename, file_path, mtime, stamp));
        } else {
            report.skipped_changed += 1;
        }
    }

    // 1ter. Seuil : une purge qui retirerait plus de la moitié des fichiers
    //   indexés est refusée d'un bloc, sans rien toucher.
    if to_purge.len() > PURGE_SHARE_FLOOR && to_purge.len() * 100 > indexed * PURGE_MAX_SHARE_PCT {
        return Err(AppError::Unsupported(format!(
            "Purge annulée : elle retirerait {} fichiers sur {}, soit plus de la \
             moitié de ton historique. Rien n'a été touché. Relance une \
             réindexation complète ; si le compte reste le même, signale-le.",
            to_purge.len(),
            indexed
        )));
    }

    let tx = conn
        .transaction()
        .map_err(|e| AppError::Database(format!("purge tx: {e}")))?;

    // 2. Mémoriser dans `purged_files` (filet de sécurité).
    let now = now_secs();
    {
        let mut stmt = tx
            .prepare(
                "INSERT INTO purged_files (filename, mtime, purged_at, file_path)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(filename) DO UPDATE SET
                    mtime     = excluded.mtime,
                    purged_at = excluded.purged_at,
                    file_path = excluded.file_path",
            )
            .map_err(|e| AppError::Database(format!("purge remember prepare: {e}")))?;
        for (_, filename, file_path, mtime, _) in &to_purge {
            stmt.execute(params![filename, mtime, now, file_path])
                .map_err(|e| AppError::Database(format!("purge remember: {e}")))?;
        }
    }

    // 3. Supprimer de `xml_index` (cascade vers sessions/results/laps/stream),
    //    uniquement les entrées revalidées.
    {
        let mut stmt = tx
            .prepare("DELETE FROM xml_index WHERE id = ?1")
            .map_err(|e| AppError::Database(format!("purge delete prepare: {e}")))?;
        for (id, _, _, _, _) in &to_purge {
            report.index_removed += stmt
                .execute(params![id])
                .map_err(|e| AppError::Database(format!("purge delete: {e}")))?
                as u32;
        }
    }
    recompute_event_ids(&tx)?;
    tx.commit()
        .map_err(|e| AppError::Database(format!("purge commit: {e}")))?;

    // 4. Sortir les XML du dossier de résultats, vers la quarantaine — APRÈS le
    //    commit : si la transaction échoue, les fichiers du joueur sont toujours
    //    là. En cas d'échec (permissions, fichier verrouillé), l'entrée reste
    //    dans `purged_files` comme filet contre la réindexation au prochain
    //    lancement. Un fichier réécrit depuis la relecture reste en place et
    //    sort de `purged_files` : la prochaine indexation le reprend.
    for (_, filename, file_path, _, stamp) in &to_purge {
        let path = PathBuf::from(file_path);
        if !path.is_file() {
            continue; // déjà absent : rien à déplacer
        }
        if file_mtime(&path) != *stamp {
            report.skipped_changed += 1;
            let _ = conn.execute("DELETE FROM purged_files WHERE filename = ?1", params![filename]);
            continue;
        }
        if move_to_quarantine(&path, quarantine, now).is_ok() {
            report.files_removed += 1;
        } else {
            report.files_failed += 1;
        }
    }
    clean_quarantine(quarantine, now);
    if report.files_failed > 0 || report.skipped_changed > 0 {
        crate::app_warn!(
            "[purge] index={} quarantaine={} échecs disque={} écartés (modifiés)={}",
            report.index_removed,
            report.files_removed,
            report.files_failed,
            report.skipped_changed
        );
    }

    Ok(report)
}

#[tauri::command]
pub fn count_empty_sessions(
    purge_type: Option<String>,
    db: State<'_, DbState>,
) -> Result<u32, AppError> {
    let mode = purge_type.as_deref().unwrap_or("global");
    let sql = format!("SELECT COUNT(*) FROM xml_index WHERE {}", purge_filter_sql(mode));
    let conn = get_conn(&db)?;
    let count: u32 = conn
        .query_row(&sql, [], |row| row.get(0))
        .map_err(|e| AppError::Database(format!("count empty: {e}")))?;
    Ok(count)
}

/// Configure le chemin du jeu + joueur, puis indexe.
///
/// `results_dir` et `telemetry_dir` sont des **surcharges optionnelles** : si
/// vides/absentes, elles sont dérivées de `lmu_path` (`UserData/Log/Results` et
/// `UserData/Telemetry`). Cela permet aux joueurs qui ont relocalisé ces
/// dossiers de les pointer explicitement.
#[tauri::command]
pub async fn run_setup(
    lmu_path: String,
    player_name: String,
    results_dir: Option<String>,
    telemetry_dir: Option<String>,
    app: AppHandle,
) -> Result<IndexReport, AppError> {
    run_blocking(move || {
        let _guard = index_guard();
        run_setup_in(&app.state::<DbState>(), lmu_path, player_name, results_dir, telemetry_dir, &mut progress_emitter(&app))
    })
    .await
}

fn run_setup_in(
    db: &DbState,
    lmu_path: String,
    player_name: String,
    results_dir: Option<String>,
    telemetry_dir: Option<String>,
    progress: &mut dyn FnMut(usize, usize),
) -> Result<IndexReport, AppError> {
    // Dossier des résultats : surcharge si fournie, sinon dérivé du chemin du jeu.
    let results_dir = results_dir
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(&lmu_path)
                .join("UserData")
                .join("Log")
                .join("Results")
        });
    if !results_dir.is_dir() {
        return Err(AppError::NotFound(format!(
            "Dossier Results introuvable : {}",
            results_dir.display()
        )));
    }

    // Dossier télémétrie : surcharge si fournie, sinon dérivé. Pas de validation
    // d'existence (l'enregistrement peut n'avoir jamais été activé).
    let telemetry_dir = telemetry_dir
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(&lmu_path).join("UserData").join("Telemetry"));

    db::config_set(db, "lmu_path", &lmu_path)?;
    db::config_set(db, "results_dir", &results_dir.to_string_lossy())?;
    db::config_set(db, "telemetry_dir", &telemetry_dir.to_string_lossy())?;
    db::config_set(db, "player_name", &player_name)?;

    let report = sync_results_with(db, &results_dir, &player_name, progress)?;
    release_backup_after(db, &report);
    Ok(report)
}

// ===========================================================================
// Moteur d'indexation
// ===========================================================================

/// Sync delta complet. Renvoie le bilan (ajouts / mises à jour / suppressions).
/// Sur une connexion déjà en main (tests).
#[cfg_attr(not(test), allow(dead_code))]
pub fn sync_results(
    conn: &mut Connection,
    results_dir: &Path,
    player_name: &str,
) -> Result<IndexReport, AppError> {
    sync_results_with(conn, results_dir, player_name, &mut |_, _| {})
}

/// Accès à la base pendant l'indexation : une connexion déjà en main (tests,
/// appel direct) ou l'état partagé, verrouillé le temps de CHAQUE étape
/// d'écriture seulement — jamais pendant le scan du dossier ni la lecture des XML.
pub trait ConnSource {
    fn with_conn<R>(
        &mut self,
        f: impl FnOnce(&mut Connection) -> Result<R, AppError>,
    ) -> Result<R, AppError>;
}

impl ConnSource for &mut Connection {
    fn with_conn<R>(
        &mut self,
        f: impl FnOnce(&mut Connection) -> Result<R, AppError>,
    ) -> Result<R, AppError> {
        f(&mut **self)
    }
}

impl ConnSource for &DbState {
    fn with_conn<R>(
        &mut self,
        f: impl FnOnce(&mut Connection) -> Result<R, AppError>,
    ) -> Result<R, AppError> {
        let mut conn = get_conn(*self)?;
        f(&mut *conn)
    }
}

/// Nombre de fichiers lus puis écrits d'un bloc. Entre deux lots la base est
/// libre (le suivi des setups en piste et les lectures de l'interface passent)
/// et l'avancement est signalé.
const SYNC_BATCH: usize = 25;

/// Motif des copies faites avant un retrait massif (gardées, voir `db::auto_backup`).
const REMOVAL_BACKUP: &str = "retrait";

/// Dossier de résultats vidé ou changé : quand plus de la moitié des séances indexées (au
/// moins 10) n'ont plus leur fichier, la base est copiée avant leur retrait. La règle ne
/// change pas (un fichier disparu quitte la base), mais l'historique reste récupérable.
fn backup_before_massive_removal(
    conn: &Connection,
    results_dir: &Path,
    fs_files: &[(String, PathBuf, i64)],
) -> Result<(), AppError> {
    let present: std::collections::HashSet<&str> = fs_files.iter().map(|(n, _, _)| n.as_str()).collect();
    let mut stmt = conn
        .prepare("SELECT filename FROM xml_index")
        .map_err(|e| AppError::Database(format!("read index names: {e}")))?;
    let indexed: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| AppError::Database(format!("read index names: {e}")))?
        .flatten()
        .collect();
    // `VACUUM INTO` veut une connexion sans lecture ouverte.
    drop(stmt);
    let gone = indexed.iter().filter(|n| !present.contains(n.as_str())).count();
    if !db::is_massive_loss(indexed.len(), gone) {
        return Ok(());
    }
    let copy = db::auto_backup(conn, REMOVAL_BACKUP)
        .map_or_else(|| "aucune (échec)".to_string(), |p| p.display().to_string());
    crate::app_warn!(
        "[index] {gone} séances sur {} n'ont plus leur fichier dans {} : retirées de la base ; copie gardée : {copy}",
        indexed.len(),
        results_dir.display()
    );
    Ok(())
}

/// Sync delta en trois temps :
/// 1. scan du dossier (hors base) ;
/// 2. plan + retrait des fichiers disparus (base, court) ;
/// 3. par lots : lecture des XML (hors base), puis écriture du lot (base).
/// Les `event_id` et les liens de setups sont recalculés à la fin, même si un
/// lot a échoué. `progress(faits, total)` est appelé après chaque lot, base libre.
pub fn sync_results_with<C: ConnSource>(
    mut src: C,
    results_dir: &Path,
    player_name: &str,
    progress: &mut dyn FnMut(usize, usize),
) -> Result<IndexReport, AppError> {
    let mut report = IndexReport::default();

    if !results_dir.is_dir() {
        return Err(AppError::NotFound(format!(
            "Dossier introuvable : {}",
            results_dir.display()
        )));
    }

    // --- 1. Scanner le filesystem ---
    let mut fs_files: Vec<(String, PathBuf, i64)> = Vec::new();
    // Une entrée de dossier illisible rend le scan incomplet : on ne peut plus
    // conclure qu'un fichier absent de la liste a disparu du disque.
    let mut scan_incomplete = false;
    for entry in std::fs::read_dir(results_dir).map_err(AppError::Io)? {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => {
                scan_incomplete = true;
                continue;
            }
        };
        let path = entry.path();
        if !path.is_file()
            || !path
                .extension()
                .map(|e| e.eq_ignore_ascii_case("xml"))
                .unwrap_or(false)
        {
            continue;
        }
        let filename = match path.file_name() {
            Some(name) => name.to_string_lossy().to_string(),
            None => continue,
        };
        let mtime = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        fs_files.push((filename, path, mtime));
    }
    report.files_scanned = fs_files.len();

    // --- 2 à 4. Plan et retraits, verrou tenu brièvement ---
    let (to_process, existed, removed, failed) = src.with_conn(|conn| {
        // Un scan incomplet ne retire rien : pas de copie non plus.
        if !scan_incomplete {
            backup_before_massive_removal(conn, results_dir, &fs_files)?;
        }

        // Avant toute suppression de séances : mémoriser la clé stable (fichier,
        // type, rang) des séances liées aux setups, pour les rattacher ensuite.
        db::remember_setup_links(conn)?;

        // --- Détection changement de joueur → réindexation complète ---
        let indexed_player: Option<String> = conn
            .query_row(
                "SELECT value FROM config WHERE key = 'indexed_player'",
                [],
                |r| r.get(0),
            )
            .ok();
        if let Some(prev) = &indexed_player {
            if prev != player_name {
                conn.execute_batch(
                    "DELETE FROM stream_events; DELETE FROM laps; DELETE FROM results;
                     DELETE FROM sessions; DELETE FROM xml_index; DELETE FROM purged_files;
                     DELETE FROM failed_files;",
                )
                .map_err(|e| AppError::Database(format!("reset on player change: {e}")))?;
            }
        }
        conn.execute(
            "INSERT INTO config (key, value) VALUES ('indexed_player', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![player_name],
        )
        .map_err(|e| AppError::Database(format!("set indexed_player: {e}")))?;

        // --- 2. Index DB existant ---
        // (mtime, chemin complet) par nom de fichier. Le chemin compte : après un
        // changement de dossier de résultats, un homonyme de même date dans le
        // nouveau dossier n'est PAS le même fichier — il est réindexé (et son
        // chemin mis à jour) au lieu de garder l'ancienne entrée.
        let mut indexed: std::collections::HashMap<String, (i64, String)> =
            std::collections::HashMap::new();
        {
            let mut stmt = conn
                .prepare("SELECT filename, mtime, file_path FROM xml_index")
                .map_err(|e| AppError::Database(format!("read index: {e}")))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?))
                })
                .map_err(|e| AppError::Database(format!("read index rows: {e}")))?;
            for row in rows.flatten() {
                indexed.insert(row.0, (row.1, row.2));
            }
        }

        // --- 2bis. Fichiers purgés volontairement (à ignorer tant que mtime inchangé) ---
        // (mtime, chemin) — chemin NULL pour une purge antérieure à sa mémorisation.
        let mut purged: std::collections::HashMap<String, (i64, Option<String>)> =
            std::collections::HashMap::new();
        {
            let mut stmt = conn
                .prepare("SELECT filename, mtime, file_path FROM purged_files")
                .map_err(|e| AppError::Database(format!("read purged: {e}")))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, Option<String>>(2)?))
                })
                .map_err(|e| AppError::Database(format!("read purged rows: {e}")))?;
            for row in rows.flatten() {
                purged.insert(row.0, (row.1, row.2));
            }
        }

        // --- 2ter. Fichiers illisibles déjà tentés (à ignorer tant qu'ils n'ont pas
        // changé et que l'app est la même version) ---
        let mut failed: std::collections::HashMap<String, (i64, String, String)> =
            std::collections::HashMap::new();
        {
            let mut stmt = conn
                .prepare("SELECT filename, mtime, file_path, app_version FROM failed_files")
                .map_err(|e| AppError::Database(format!("read failed: {e}")))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, i64>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                    ))
                })
                .map_err(|e| AppError::Database(format!("read failed rows: {e}")))?;
            for row in rows.flatten() {
                failed.insert(row.0, (row.1, row.2, row.3));
            }
        }

        // --- 3. Fichiers à traiter / supprimer ---
        // On saute les fichiers purgés dont le mtime n'a pas bougé depuis la purge.
        // Si le fichier a été modifié (rejoué) → on le réindexe et on retire l'entrée
        // de `purged_files`.
        let to_process: Vec<(String, PathBuf, i64)> = fs_files
            .iter()
            .filter(|(name, path, mtime)| {
                if let Some((pm, pp)) = purged.get(name) {
                    let same_file = pp.as_deref().map_or(true, |p| p == path.to_string_lossy());
                    if pm == mtime && same_file {
                        return false; // toujours purgé → on ignore
                    }
                }
                if let Some((fm, fp, fv)) = failed.get(name) {
                    if fm == mtime && fp.as_str() == path.to_string_lossy() && fv == APP_VERSION {
                        return false; // déjà tenté, inchangé → on ignore
                    }
                }
                indexed.get(name).map_or(true, |(m, p)| {
                    m != mtime || p.as_str() != path.to_string_lossy()
                })
            })
            .cloned()
            .collect();
        let fs_names: std::collections::HashSet<&String> =
            fs_files.iter().map(|(n, _, _)| n).collect();
        let to_remove: Vec<String> = if scan_incomplete {
            crate::app_warn!("[index] scan du dossier incomplet : aucune séance retirée ce passage");
            Vec::new()
        } else {
            indexed
                .keys()
                .filter(|n| !fs_names.contains(n))
                .cloned()
                .collect()
        };

        let tx = conn
            .transaction()
            .map_err(|e| AppError::Database(format!("begin tx: {e}")))?;

        // --- 4. Supprimer les fichiers disparus du disque (xml_index + purged_files) ---
        for filename in &to_remove {
            tx.execute("DELETE FROM xml_index WHERE filename = ?1", params![filename])
                .map_err(|e| AppError::Database(format!("delete removed: {e}")))?;
        }
        // Nettoyage : un fichier purgé qui a disparu du disque n'a plus à être mémorisé.
        let purged_names: Vec<String> = purged.keys().cloned().collect();
        for filename in &purged_names {
            if !scan_incomplete && !fs_names.contains(filename) {
                tx.execute("DELETE FROM purged_files WHERE filename = ?1", params![filename])
                    .map_err(|e| AppError::Database(format!("cleanup purged: {e}")))?;
            }
        }
        // Pour chaque fichier qui va être réindexé : retirer son entrée `purged_files`
        // (si présente) car il a été modifié depuis la purge.
        for (filename, _, _) in &to_process {
            if purged.contains_key(filename) {
                tx.execute("DELETE FROM purged_files WHERE filename = ?1", params![filename])
                    .map_err(|e| AppError::Database(format!("unpurge: {e}")))?;
            }
        }
        // Un fichier illisible qui a disparu du disque n'a plus à être mémorisé.
        if !scan_incomplete {
            for filename in failed.keys().filter(|n| !fs_names.contains(n)) {
                tx.execute("DELETE FROM failed_files WHERE filename = ?1", params![filename])
                    .map_err(|e| AppError::Database(format!("cleanup failed: {e}")))?;
            }
        }
        tx.commit()
            .map_err(|e| AppError::Database(format!("commit: {e}")))?;
        let existed: std::collections::HashSet<String> = indexed.into_keys().collect();
        let removed = to_remove.len();
        let failed: std::collections::HashSet<String> = failed.into_keys().collect();
        Ok((to_process, existed, removed, failed))
    })?;
    report.removed = removed;

    // --- 5. Indexer les fichiers nouveaux/modifiés, par lots ---
    // Chaque fichier est d'abord lu ENTIÈREMENT (hors base) : un XML illisible
    // ou incomplet ne touche pas à la séance déjà indexée. Le remplacement
    // (suppression de l'ancienne entrée + insertions) se fait ensuite dans un
    // point de sauvegarde : une erreur d'écriture annule ce seul fichier, sans
    // laisser d'état partiel. Un fichier illisible est noté dans `failed_files` :
    // il n'est retenté que s'il change (ou si l'app change de version). Une
    // erreur d'ouverture ou d'écriture en base, elle, peut être passagère : le
    // fichier est retenté au prochain passage.
    let total = to_process.len();
    let mut done = 0usize;
    let mut failure: Option<AppError> = None;
    for chunk in to_process.chunks(SYNC_BATCH) {
        let parsed: Vec<_> = chunk.iter().map(|(_, path, _)| read_xml(path)).collect();
        let report = &mut report;
        let existed = &existed;
        let failed = &failed;
        let written = src.with_conn(|conn| {
            // Les fichiers réécrits de ce lot suppriment leurs anciennes séances.
            db::remember_setup_links(conn)?;
            let tx = conn
                .transaction()
                .map_err(|e| AppError::Database(format!("begin tx: {e}")))?;
            for ((filename, path, mtime), parsed) in chunk.iter().zip(parsed) {
                let parsed = match parsed {
                    Ok(p) => p,
                    Err((e, lasting)) => {
                        if lasting {
                            tx.execute(
                                "INSERT INTO failed_files (filename, file_path, mtime, error, app_version, failed_at)
                                 VALUES (?1, ?2, ?3, ?4, ?5, strftime('%s','now'))
                                 ON CONFLICT(filename) DO UPDATE SET file_path = excluded.file_path,
                                    mtime = excluded.mtime, error = excluded.error,
                                    app_version = excluded.app_version, failed_at = excluded.failed_at",
                                params![filename, path.to_string_lossy(), mtime, e, APP_VERSION],
                            )
                            .map_err(|e| AppError::Database(format!("remember failed: {e}")))?;
                        }
                        report.errors.push(format!("{filename}: {}", AppError::Parse(e)));
                        continue;
                    }
                };
                tx.execute_batch("SAVEPOINT index_file")
                    .map_err(|e| AppError::Database(format!("savepoint: {e}")))?;
                match index_parsed_file(&tx, filename, path, *mtime, &parsed, player_name) {
                    Ok(sessions_created) => {
                        tx.execute_batch("RELEASE index_file")
                            .map_err(|e| AppError::Database(format!("release savepoint: {e}")))?;
                        if failed.contains(filename) {
                            tx.execute("DELETE FROM failed_files WHERE filename = ?1", params![filename])
                                .map_err(|e| AppError::Database(format!("forget failed: {e}")))?;
                        }
                        report.sessions_created += sessions_created;
                        if existed.contains(filename) {
                            report.updated += 1;
                        } else {
                            report.added += 1;
                        }
                    }
                    Err(e) => {
                        tx.execute_batch("ROLLBACK TO index_file; RELEASE index_file")
                            .map_err(|e| AppError::Database(format!("rollback savepoint: {e}")))?;
                        report.errors.push(format!("{filename}: {e}"));
                    }
                }
            }
            tx.commit()
                .map_err(|e| AppError::Database(format!("commit: {e}")))
        });
        if let Err(e) = written {
            failure = Some(e);
            break;
        }
        done += chunk.len();
        progress(done, total);
    }

    // --- 6 et 7. Recalculer les event_id, rattacher les setups à leurs séances
    // recréées. Toujours fait, même après un lot en échec : les lots déjà écrits
    // doivent rester cohérents.
    let finished = src.with_conn(|conn| {
        let tx = conn
            .transaction()
            .map_err(|e| AppError::Database(format!("begin tx: {e}")))?;
        recompute_event_ids(&tx)?;
        db::restore_setup_links(&tx)?;
        tx.commit()
            .map_err(|e| AppError::Database(format!("commit: {e}")))
    });
    if let Some(e) = failure {
        return Err(e);
    }
    finished?;

    Ok(report)
}

/// Version de l'app, notée avec chaque fichier illisible (voir `failed_files`).
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Lit un XML de résultats. En cas d'échec, le booléen dit s'il est durable
/// (contenu illisible : inutile de retenter tant que le fichier ne change pas)
/// ou passager (fichier qu'on n'arrive pas à ouvrir : verrouillé, en cours
/// d'écriture).
fn read_xml(path: &Path) -> Result<crate::xml_parser::ParsedFile, (String, bool)> {
    if let Err(e) = std::fs::File::open(path) {
        return Err((format!("Impossible d'ouvrir {path:?}: {e}"), false));
    }
    parse_xml_file(path).map_err(|e| (e, true))
}

/// Remplace l'entrée d'un fichier XML déjà lu : supprime l'ancienne (cascade)
/// puis insère xml_index + sessions + results + laps + stream. À appeler dans
/// un point de sauvegarde (voir `sync_results`). Renvoie le nombre de sessions
/// créées.
fn index_parsed_file(
    tx: &Connection,
    filename: &str,
    path: &Path,
    mtime: i64,
    parsed: &crate::xml_parser::ParsedFile,
    player_name: &str,
) -> Result<usize, AppError> {
    // Supprimer l'éventuelle ancienne entrée (cascade).
    tx.execute("DELETE FROM xml_index WHERE filename = ?1", params![filename])
        .map_err(|e| AppError::Database(format!("pre-delete: {e}")))?;

    let h = &parsed.header;
    let game_version = format_game_version(&h.game_version);

    // has_any_laps : au moins un pilote, toute session, a un tour.
    let has_any_laps = parsed
        .sessions
        .iter()
        .any(|s| s.drivers.iter().any(|d| !d.laps.is_empty()));

    let now = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    tx.execute(
        "INSERT INTO xml_index
            (filename, file_path, mtime, timestamp, time_string, track, track_course,
             track_event, setting, game_version, race_laps, race_time, track_length,
             mech_fail_rate, damage_mult, fuel_mult, tire_mult, vehicles_allowed,
             has_any_laps, event_id, indexed_at, server_name, dedicated)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)",
        params![
            filename,
            path.to_string_lossy(),
            mtime,
            h.timestamp,
            h.time_string,
            h.track_venue,
            h.track_course,
            h.track_event,
            h.setting,
            game_version,
            h.race_laps,
            h.race_time,
            h.track_length,
            h.mech_fail_rate,
            h.damage_mult,
            h.fuel_mult,
            h.tire_mult,
            h.vehicles_allowed,
            has_any_laps as i32,
            h.timestamp, // event_id provisoire = timestamp, recalculé ensuite
            now,
            h.server_name,
            h.dedicated,
        ],
    )
    .map_err(|e| AppError::Database(format!("insert xml_index: {e}")))?;
    let xml_id = tx.last_insert_rowid();

    let mut sessions_created = 0usize;
    for session in &parsed.sessions {
        tx.execute(
            "INSERT INTO sessions
                (xml_id, session_type, event_id, timestamp, track, track_course,
                 setting, game_version, participants, session_laps, session_minutes)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                xml_id,
                session.session_type,
                h.timestamp,
                session.timestamp,
                session.track,
                session.track_course,
                session.setting,
                game_version,
                session.drivers.len() as i32,
                session.session_laps,
                session.session_minutes,
            ],
        )
        .map_err(|e| AppError::Database(format!("insert session: {e}")))?;
        let session_id = tx.last_insert_rowid();
        sessions_created += 1;

        for driver in &session.drivers {
            insert_driver(tx, session_id, &session.session_type, driver, player_name)?;
        }

        for ev in &session.stream_events {
            tx.execute(
                "INSERT INTO stream_events (session_id, event_type, et, text)
                 VALUES (?1,?2,?3,?4)",
                params![session_id, ev.event_type, ev.et, ev.text],
            )
            .map_err(|e| AppError::Database(format!("insert stream: {e}")))?;
        }
    }

    Ok(sessions_created)
}

/// Calcule les agrégats d'un pilote et insère `results` + ses `laps`.
fn insert_driver(
    tx: &Connection,
    session_id: i64,
    session_type: &str,
    d: &ParsedDriver,
    player_name: &str,
) -> Result<(), AppError> {
    let agg = compute_aggregates(d, session_type);
    let car_class = normalize_car_class(&d.car_class, &d.category);
    let unique_car_name = compute_unique_car_name(&d.car_type, &d.category);
    // Le joueur est identifié STRICTEMENT par son nom (règle V1 `indexer.php` :
    // `Name === PLAYER_NAME`). Le flag XML `isPlayer` n'est PAS fiable (il marque
    // de nombreux pilotes en multijoueur) — on ne l'utilise jamais.
    let is_player = !player_name.is_empty() && d.name == player_name;

    tx.execute(
        "INSERT INTO results
            (session_id, driver_name, is_player, veh_file, veh_name, category,
             car_type, car_class, unique_car_name, car_number, team_name, control_aids,
             position, class_position, grid_pos, class_grid_pos, laps_count, laps_led,
             finish_time, finish_status, pitstops,
             best_lap, best_lap_s1, best_lap_s2, best_lap_s3,
             abs_best_s1, abs_best_s2, abs_best_s3, optimal_lap, vmax, progression,
             total_laps_valid, total_lap_time, start_fuel, finish_fuel,
             median_lap, std_dev, avg_best_5)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,
                 ?21,?22,?23,?24,?25,?26,?27,?28,?29,?30,?31,?32,?33,?34,?35,?36,?37,?38)",
        params![
            session_id,
            d.name,
            is_player as i32,
            d.veh_file,
            d.veh_name,
            d.category,
            d.car_type,
            car_class,
            unique_car_name,
            d.car_number,
            d.team_name,
            d.control_aids,
            d.position,
            d.class_position,
            d.grid_pos,
            d.class_grid_pos,
            d.total_laps,
            agg.laps_led,
            if d.finish_time > 0.0 { Some(d.finish_time) } else { None },
            d.finish_status,
            d.pitstops,
            agg.best_lap,
            agg.best_lap_s1,
            agg.best_lap_s2,
            agg.best_lap_s3,
            agg.abs_best_s1,
            agg.abs_best_s2,
            agg.abs_best_s3,
            agg.optimal_lap,
            agg.vmax,
            agg.progression,
            agg.total_laps_valid,
            agg.total_lap_time,
            agg.start_fuel,
            agg.finish_fuel,
            agg.median_lap,
            agg.std_dev,
            agg.avg_best_5,
        ],
    )
    .map_err(|e| AppError::Database(format!("insert result: {e}")))?;
    let result_id = tx.last_insert_rowid();

    for lap in &d.laps {
        tx.execute(
            "INSERT INTO laps
                (result_id, session_id, driver_name, lap_num, position, lap_time,
                 s1, s2, s3, top_speed, fuel, fuel_used, twfl, twfr, twrl, twrr,
                 fcompound, rcompound, is_pit, is_valid, et)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21)",
            params![
                result_id,
                session_id,
                d.name,
                lap.lap_num,
                lap.position,
                if lap.lap_time > 0.0 { Some(lap.lap_time) } else { None },
                lap.s1,
                lap.s2,
                lap.s3,
                if lap.top_speed > 0.0 { Some(lap.top_speed) } else { None },
                lap.fuel,
                lap.fuel_used,
                lap.twfl,
                lap.twfr,
                lap.twrl,
                lap.twrr,
                lap.fcompound,
                lap.rcompound,
                lap.is_pit as i32,
                lap.is_valid as i32,
                lap.et,
            ],
        )
        .map_err(|e| AppError::Database(format!("insert lap: {e}")))?;
    }

    Ok(())
}

/// Agrégats d'un pilote — règles V1 (`indexer.php` + `process_session_data`).
struct Aggregates {
    best_lap: Option<f64>,
    best_lap_s1: Option<f64>,
    best_lap_s2: Option<f64>,
    best_lap_s3: Option<f64>,
    abs_best_s1: Option<f64>,
    abs_best_s2: Option<f64>,
    abs_best_s3: Option<f64>,
    optimal_lap: Option<f64>,
    vmax: Option<f64>,
    progression: Option<i32>,
    total_laps_valid: i32,
    total_lap_time: f64,
    laps_led: i32,
    start_fuel: Option<f64>,
    finish_fuel: Option<f64>,
    median_lap: Option<f64>,
    std_dev: Option<f64>,
    avg_best_5: Option<f64>,
}

/// D-100 : départ fictif écrit par le jeu en ligne (`fuel + fuelUsed` = 0,500 au premier tour).
fn is_placeholder_start_fuel(pct: f64) -> bool {
    (pct - 50.0).abs() < 0.05
}

/// Carburant de départ (% du réservoir) : niveau au début du PREMIER tour du fichier,
/// chronométré ou non. Mesure manquante ou départ fictif (D-100) : inconnu, jamais lu sur un
/// autre tour. `laps` : (numéro, carburant en fin de tour, consommation), en fractions.
pub(crate) fn start_fuel_pct(laps: impl Iterator<Item = (i64, Option<f64>, Option<f64>)>) -> Option<f64> {
    let (_, fuel, used) = laps.min_by_key(|l| l.0)?;
    Some((fuel? + used?) * 100.0).filter(|pct| !is_placeholder_start_fuel(*pct))
}

fn compute_aggregates(d: &ParsedDriver, session_type: &str) -> Aggregates {
    let mut best_lap: Option<f64> = None;
    let (mut bl_s1, mut bl_s2, mut bl_s3) = (None, None, None);
    let (mut abs_s1, mut abs_s2, mut abs_s3): (Option<f64>, Option<f64>, Option<f64>) =
        (None, None, None);
    let mut vmax: Option<f64> = None;
    let mut total_laps_valid = 0i32;
    let mut total_lap_time = 0.0f64;
    let mut laps_led = 0i32;
    let start_fuel = start_fuel_pct(d.laps.iter().map(|l| (i64::from(l.lap_num), l.fuel, l.fuel_used)));
    let mut finish_fuel: Option<f64> = None;
    let mut valid_times: Vec<f64> = Vec::new();
    // Tours à 4 chronos (règle du meilleur tour, §3.2) : base de la moyenne des 5 meilleurs.
    let mut full_times: Vec<f64> = Vec::new();

    for lap in &d.laps {
        if lap.position == 1 {
            laps_led += 1;
        }

        // Meilleur tour : 4 chronos valides (temps + 3 secteurs > 0).
        if is_lap_valid(lap.lap_time, lap.s1, lap.s2, lap.s3) {
            total_laps_valid += 1;
            total_lap_time += lap.lap_time;
            full_times.push(lap.lap_time);
            if best_lap.map_or(true, |b| lap.lap_time < b) {
                best_lap = Some(lap.lap_time);
                bl_s1 = lap.s1;
                bl_s2 = lap.s2;
                bl_s3 = lap.s3;
            }
        }

        // Meilleurs secteurs absolus.
        if let Some(s) = lap.s1 {
            if abs_s1.map_or(true, |a| s < a) {
                abs_s1 = Some(s);
            }
        }
        if let Some(s) = lap.s2 {
            if abs_s2.map_or(true, |a| s < a) {
                abs_s2 = Some(s);
            }
        }
        if let Some(s) = lap.s3 {
            if abs_s3.map_or(true, |a| s < a) {
                abs_s3 = Some(s);
            }
        }

        if lap.top_speed > 0.0 && vmax.map_or(true, |v| lap.top_speed > v) {
            vmax = Some(lap.top_speed);
        }

        // Carburant à l'arrivée (V1 : bloc dans `if lapTime > 0`).
        if lap.lap_time > 0.0 {
            if let Some(f) = lap.fuel {
                finish_fuel = Some(f * 100.0);
            }
            valid_times.push(lap.lap_time);
        }
    }

    let optimal_lap = compute_optimal_lap(abs_s1, abs_s2, abs_s3);

    let progression = if session_type == "Race"
        && d.class_grid_pos > 0
        && d.finish_status == "Finished Normally"
    {
        Some(d.class_grid_pos - d.class_position)
    } else {
        None
    };

    // Statistiques comparateur (sur les tours avec temps > 0, triés croissant).
    // `median_lap` est donc la médiane de TOUS les tours chronométrés, passages aux
    // stands compris (libellé « tous tours »). La médiane des tours propres — sans
    // stands, sans tours invalides ni ralentis — est celle de `lib/regularity.ts`
    // (libellé « tours propres ») : deux chiffres, deux noms.
    valid_times.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let n = valid_times.len();
    let median_lap = if n > 0 {
        let mid = (n - 1) / 2;
        Some(if n % 2 == 1 {
            valid_times[mid]
        } else {
            (valid_times[mid] + valid_times[mid + 1]) / 2.0
        })
    } else {
        None
    };
    // Écart-type de régularité : variance de POPULATION (÷ n), volontaire — on
    // dispose de TOUS les tours de la session, pas d'un échantillon ; ce n'est donc
    // pas un estimateur sample (÷ n−1). Cohérent avec la V1 et stocké tel quel.
    let std_dev = if n > 1 {
        let mean = valid_times.iter().sum::<f64>() / n as f64;
        let variance =
            valid_times.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / n as f64;
        Some(variance.sqrt())
    } else {
        None
    };
    // Moyenne des 5 meilleurs sur les tours à 4 chronos, comme `best_lap` : un tour sans
    // secteurs (tronqué) la mettait sous le meilleur tour (124,709 contre 130,754, audit S-4).
    full_times.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let avg_best_5 = if !full_times.is_empty() {
        let k = full_times.len().min(5);
        Some(full_times[..k].iter().sum::<f64>() / k as f64)
    } else {
        None
    };

    Aggregates {
        best_lap,
        best_lap_s1: bl_s1,
        best_lap_s2: bl_s2,
        best_lap_s3: bl_s3,
        abs_best_s1: abs_s1,
        abs_best_s2: abs_s2,
        abs_best_s3: abs_s3,
        optimal_lap,
        vmax,
        progression,
        total_laps_valid,
        total_lap_time,
        laps_led,
        start_fuel,
        finish_fuel,
        median_lap,
        std_dev,
        avg_best_5,
    }
}

/// Recalcule les `event_id` (`compute_event_groups` V1, seuil 7200 s).
fn recompute_event_ids(tx: &Connection) -> Result<(), AppError> {
    let rows: Vec<(i64, i64, String, String, i64)> = {
        let mut stmt = tx
            .prepare(
                "SELECT id, timestamp, track, setting, event_id FROM xml_index ORDER BY timestamp ASC",
            )
            .map_err(|e| AppError::Database(format!("event groups read: {e}")))?;
        let mapped = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                ))
            })
            .map_err(|e| AppError::Database(format!("event groups map: {e}")))?;
        mapped.flatten().collect()
    };

    const THRESHOLD: i64 = 7200;
    let mut group_first_ts: i64 = 0;
    let mut group_track = String::new();
    let mut current_event_id: i64 = 0;

    // Le regroupement est recalculé en mémoire sur tous les fichiers (il dépend
    // de leur ordre), mais seules les lignes dont l'`event_id` change sont écrites.
    let mut update = tx
        .prepare("UPDATE xml_index SET event_id = ?1 WHERE id = ?2")
        .map_err(|e| AppError::Database(format!("update xml event_id prepare: {e}")))?;
    for (id, timestamp, track, setting, stored) in rows {
        let is_multiplayer = setting == "Multiplayer";
        let can_join = current_event_id != 0
            && track == group_track
            && ((is_multiplayer && (timestamp - group_first_ts).abs() < THRESHOLD)
                || timestamp == group_first_ts);

        let event_id = if can_join {
            current_event_id
        } else {
            current_event_id = timestamp;
            group_first_ts = timestamp;
            group_track = track.clone();
            timestamp
        };

        if event_id != stored {
            update
                .execute(params![event_id, id])
                .map_err(|e| AppError::Database(format!("update xml event_id: {e}")))?;
        }
    }

    // Séances : alignées sur leur fichier, en une requête, seulement si elles diffèrent
    // (séances neuves, fichiers dont le groupe vient de changer).
    tx.execute(
        "UPDATE sessions
         SET event_id = (SELECT x.event_id FROM xml_index x WHERE x.id = sessions.xml_id)
         WHERE event_id IS NOT (SELECT x.event_id FROM xml_index x WHERE x.id = sessions.xml_id)",
        [],
    )
    .map_err(|e| AppError::Database(format!("update session event_id: {e}")))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Smoke-test : indexe les vrais fichiers XML du jeu installé.
    /// `cargo test smoke_index_real_data -- --nocapture`
    #[test]
    fn smoke_index_real_data() {
        let dir = Path::new(
            r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\UserData\Log\Results",
        );
        if !dir.is_dir() {
            crate::app_warn!("[skip] dossier Results introuvable : {}", dir.display());
            return;
        }
        // Détermine le joueur = nom de pilote le plus fréquent (règle V1).
        let mut counts: std::collections::HashMap<String, usize> =
            std::collections::HashMap::new();
        for entry in std::fs::read_dir(dir).unwrap().flatten() {
            let p = entry.path();
            if p.extension().map(|e| e == "xml").unwrap_or(false) {
                if let Ok(parsed) = parse_xml_file(&p) {
                    for s in &parsed.sessions {
                        for d in &s.drivers {
                            if !d.name.is_empty() {
                                *counts.entry(d.name.clone()).or_insert(0) += 1;
                            }
                        }
                    }
                }
            }
        }
        let player = counts
            .into_iter()
            .max_by_key(|(_, c)| *c)
            .map(|(n, _)| n)
            .unwrap_or_default();
        println!("joueur détecté : {player:?}");

        let mut conn = crate::db::open_test_db();
        let report = sync_results(&mut conn, dir, &player).expect("sync_results");
        println!(
            "scannés={} ajoutés={} maj={} sessions={} erreurs={}",
            report.files_scanned,
            report.added,
            report.updated,
            report.sessions_created,
            report.errors.len()
        );
        for e in report.errors.iter().take(8) {
            println!("  ERREUR: {e}");
        }

        let n_sessions: i64 = conn
            .query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0))
            .unwrap();
        let n_results: i64 = conn
            .query_row("SELECT COUNT(*) FROM results", [], |r| r.get(0))
            .unwrap();
        let n_player: i64 = conn
            .query_row("SELECT COUNT(*) FROM results WHERE is_player=1", [], |r| r.get(0))
            .unwrap();
        let n_laps: i64 = conn
            .query_row("SELECT COUNT(*) FROM laps", [], |r| r.get(0))
            .unwrap();
        let n_best: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM results WHERE is_player=1 AND best_lap IS NOT NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        println!(
            "DB : sessions={n_sessions} results={n_results} player_results={n_player} \
             laps={n_laps} player_best_laps={n_best}"
        );

        // Quelques meilleurs tours du joueur.
        let mut stmt = conn
            .prepare(
                "SELECT s.track, r.car_class, r.unique_car_name, r.best_lap, r.optimal_lap, r.vmax
                 FROM results r JOIN sessions s ON s.id=r.session_id
                 WHERE r.is_player=1 AND r.best_lap IS NOT NULL
                 ORDER BY r.best_lap ASC LIMIT 8",
            )
            .unwrap();
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, f64>(3)?,
                    r.get::<_, Option<f64>>(4)?,
                    r.get::<_, Option<f64>>(5)?,
                ))
            })
            .unwrap();
        for row in rows.flatten() {
            println!(
                "  {} | {} | {} | best={:.3} optimal={:?} vmax={:?}",
                row.0, row.1, row.2, row.3, row.4, row.5
            );
        }

        assert!(report.files_scanned > 0, "aucun fichier scanné");
        assert!(report.errors.is_empty(), "des fichiers ont échoué au parsing");
        // Le joueur ne peut apparaître qu'une fois par session.
        assert!(n_player > 0, "aucune session joueur détectée");
        assert!(
            n_player <= n_sessions,
            "trop de lignes joueur ({n_player}) — l'identification par nom a échoué"
        );
    }

    fn lap(num: i32, time: f64, sectors: Option<(f64, f64, f64)>, pit: bool) -> crate::xml_parser::ParsedLap {
        crate::xml_parser::ParsedLap {
            lap_num: num,
            position: 1,
            et: None,
            lap_time: time,
            s1: sectors.map(|s| s.0),
            s2: sectors.map(|s| s.1),
            s3: sectors.map(|s| s.2),
            top_speed: 0.0,
            fuel: None,
            fuel_used: None,
            twfl: None,
            twfr: None,
            twrl: None,
            twrr: None,
            fcompound: String::new(),
            rcompound: String::new(),
            is_pit: pit,
            is_valid: is_lap_valid(time, sectors.map(|s| s.0), sectors.map(|s| s.1), sectors.map(|s| s.2)),
        }
    }

    /// Garde-fou de comptage : un tour incomplet (`--.----`), un tour chronométré
    /// sans ses trois secteurs (retour au garage, tour coupé) ne sont jamais le
    /// meilleur tour ni comptés comme tours valides.
    #[test]
    fn incomplete_or_garage_laps_never_record() {
        let d = crate::xml_parser::ParsedDriver {
            name: "P".into(),
            veh_file: String::new(),
            veh_name: String::new(),
            category: String::new(),
            car_type: String::new(),
            car_class: String::new(),
            car_number: 0,
            team_name: String::new(),
            is_player: true,
            position: 1,
            grid_pos: 1,
            class_position: 1,
            class_grid_pos: 1,
            best_lap_time: 0.0,
            total_laps: 4,
            finish_time: 0.0,
            finish_status: String::new(),
            dnf_reason: String::new(),
            pitstops: 0,
            control_aids: String::new(),
            laps: vec![
                lap(1, 0.0, None, false),                          // `--.----`
                lap(2, 95.0, None, false),                         // chrono sans secteurs (tour coupé)
                lap(3, 101.5, Some((33.0, 35.5, 33.0)), false),    // tour complet
                lap(4, 80.0, None, true),                          // retour au garage
            ],
        };
        let a = compute_aggregates(&d, "Practice");
        assert_eq!(a.best_lap, Some(101.5));
        assert_eq!(a.total_laps_valid, 1);

        // Purge « joueur » : un tour chronométré suffit à garder la séance…
        assert!(player_has_run("Practice1", &d));
        // …des tours de sortie sans temps, non — sauf en course (abandon au 1er tour).
        let mut out_only = d;
        out_only.laps = vec![lap(1, 0.0, None, false), lap(2, 0.0, None, true)];
        out_only.total_laps = 2;
        assert!(!player_has_run("Practice1", &out_only));
        assert!(!player_has_run("Qualify", &out_only));
        assert!(player_has_run("Race", &out_only));
    }

    // ── Intégrité : purge, remplacement d'un XML, liens setup → séance ──────

    /// Séance d'essais + course, le joueur « Me » boucle un tour en course.
    const XML_LAPS: &str = "<?xml version=\"1.0\"?><rFactorXML><RaceResults>\
        <TrackVenue>Sebring</TrackVenue>\
        <Qualify><Driver><Name>Me</Name></Driver></Qualify>\
        <Race><Driver><Name>Me</Name><Lap num=\"1\" p=\"1\" s1=\"30.0\" s2=\"30.0\" s3=\"30.0\">90.0</Lap></Driver></Race>\
        </RaceResults></rFactorXML>";
    /// Même structure, aucun tour.
    const XML_EMPTY: &str = "<?xml version=\"1.0\"?><rFactorXML><RaceResults>\
        <TrackVenue>Sebring</TrackVenue>\
        <Race><Driver><Name>Me</Name></Driver></Race>\
        </RaceResults></rFactorXML>";

    fn test_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("lmusv-integrity-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_xml(path: &Path, content: &str, mtime: u64) {
        std::fs::write(path, content).unwrap();
        std::fs::File::options()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(UNIX_EPOCH + std::time::Duration::from_secs(mtime))
            .unwrap();
    }

    fn race_session_id(conn: &Connection) -> i64 {
        conn.query_row("SELECT id FROM sessions WHERE session_type = 'Race'", [], |r| r.get(0))
            .unwrap()
    }

    /// Garde-fou « player » avec zéro séance reconnue : renvoie l'erreur prévue
    /// (avant : `config_get` reprenait le verrou déjà tenu → application figée).
    #[test]
    fn purge_guard_returns_error_instead_of_locking() {
        let state = crate::db::state_from(crate::db::open_test_db());
        crate::db::config_set(&state, "player_name", "Ghost").unwrap();
        let mut conn = get_conn(&state).unwrap();
        let err = purge_empty_in(&mut conn, "player", &test_dir("guard-q")).unwrap_err().to_string();
        assert!(err.contains("Ghost"), "{err}");
    }

    /// Indexation sur l'état partagé : la base est libre entre deux lots (le suivi
    /// des setups en piste et l'interface ne sont pas bloqués d'un bout à l'autre),
    /// l'avancement est signalé, et le résultat est celui d'un passage d'un bloc.
    #[test]
    fn sync_releases_the_database_between_batches() {
        let dir = test_dir("batches");
        let n = SYNC_BATCH * 2 + 3;
        for i in 0..n {
            write_xml(&dir.join(format!("{i:03}.xml")), XML_LAPS, 1_000_000 + i as u64);
        }
        let state = crate::db::state_from(crate::db::open_test_db());
        let mut steps: Vec<(usize, usize, bool)> = Vec::new();
        let report = sync_results_with(&state, &dir, "Me", &mut |done, total| {
            steps.push((done, total, crate::db::is_locked(&state)));
        })
        .unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        assert_eq!(report.added, n);
        assert_eq!(
            steps,
            vec![(SYNC_BATCH, n, false), (SYNC_BATCH * 2, n, false), (n, n, false)],
            "un signal par lot, base libre à chaque fois"
        );
        let conn = get_conn(&state).unwrap();
        let (files, sessions): (i64, i64) = conn
            .query_row("SELECT (SELECT COUNT(*) FROM xml_index), (SELECT COUNT(*) FROM sessions)", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!(files, n as i64);
        assert_eq!(sessions as usize, report.sessions_created, "toutes les séances des lots sont en base");
        assert!(sessions >= n as i64);
        drop(conn);
        // Second passage : rien à faire, aucun signal.
        let again = sync_results_with(&state, &dir, "Me", &mut |_, _| panic!("aucun lot attendu")).unwrap();
        assert_eq!((again.added, again.updated, again.removed), (0, 0, 0));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Un XML illisible n'est tenté qu'une fois : il est retenté quand il change,
    /// et oublié quand il redevient lisible.
    #[test]
    fn unreadable_file_is_tried_once() {
        let dir = test_dir("failed");
        let bad = dir.join("bad.xml");
        write_xml(&bad, "<?xml version=\"1.0\"?><rFactorXML><RaceResults></Oops>", 1_000_000);
        write_xml(&dir.join("good.xml"), XML_LAPS, 1_000_000);
        let mut conn = crate::db::open_test_db();
        let failed = |conn: &Connection| -> i64 {
            conn.query_row("SELECT COUNT(*) FROM failed_files", [], |r| r.get(0)).unwrap()
        };

        let first = sync_results(&mut conn, &dir, "Me").unwrap();
        assert_eq!((first.added, first.errors.len()), (1, 1), "{:?}", first.errors);
        assert_eq!(failed(&conn), 1);

        let second = sync_results(&mut conn, &dir, "Me").unwrap();
        assert!(second.errors.is_empty(), "pas de seconde tentative : {:?}", second.errors);

        // Le fichier change mais reste illisible : une nouvelle tentative, une seule.
        write_xml(&bad, "<?xml version=\"1.0\"?><rFactorXML></Oops>", 2_000_000);
        assert_eq!(sync_results(&mut conn, &dir, "Me").unwrap().errors.len(), 1);
        assert!(sync_results(&mut conn, &dir, "Me").unwrap().errors.is_empty());

        // Une autre version de l'app le retente.
        conn.execute("UPDATE failed_files SET app_version = '0.0.0'", []).unwrap();
        assert_eq!(sync_results(&mut conn, &dir, "Me").unwrap().errors.len(), 1);

        // Il redevient lisible : indexé, et oublié.
        write_xml(&bad, XML_LAPS, 3_000_000);
        let fixed = sync_results(&mut conn, &dir, "Me").unwrap();
        assert_eq!((fixed.added, fixed.errors.len()), (1, 0));
        assert_eq!(failed(&conn), 0);

        // Illisible puis supprimé du disque : la mémoire est nettoyée.
        write_xml(&bad, "<a></b>", 4_000_000);
        sync_results(&mut conn, &dir, "Me").unwrap();
        assert_eq!(failed(&conn), 1);
        std::fs::remove_file(&bad).unwrap();
        sync_results(&mut conn, &dir, "Me").unwrap();
        assert_eq!(failed(&conn), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Un XML modifié depuis le dernier scan (il a peut-être acquis des tours)
    /// n'est ni retiré de l'index ni supprimé du disque.
    #[test]
    fn purge_skips_file_changed_since_scan() {
        let dir = test_dir("purge");
        let (a, b) = (dir.join("a.xml"), dir.join("b.xml"));
        write_xml(&a, XML_EMPTY, 1_000_000);
        write_xml(&b, XML_EMPTY, 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();

        // b.xml rejoué après le scan : il contient désormais un tour.
        write_xml(&b, XML_LAPS, 2_000_000);
        let quarantine = test_dir("purge-q");
        let report = purge_empty_in(&mut conn, "global", &quarantine).unwrap();
        assert_eq!(report.index_removed, 1);
        assert_eq!(report.files_removed, 1);
        assert_eq!(report.skipped_changed, 1);
        assert_eq!(report.files_failed, 0);
        assert!(!a.exists(), "a.xml (vide, inchangé) aurait dû quitter le dossier");
        assert!(b.exists(), "b.xml (modifié) ne doit pas être retiré");
        let kept: Vec<String> = std::fs::read_dir(&quarantine)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(kept.len(), 1, "{kept:?}");
        assert!(kept[0].ends_with("__a.xml"), "a.xml est gardé en quarantaine : {kept:?}");
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&quarantine);
    }

    /// Un XML vide réécrit avec un tour DANS LA MÊME SECONDE garde la même date
    /// à la seconde : il est relu avant d'agir, et reste en place.
    #[test]
    fn purge_rereads_file_rewritten_in_the_same_second() {
        let dir = test_dir("purge-same-second");
        let a = dir.join("a.xml");
        write_xml(&a, XML_EMPTY, 1_000_000);
        write_xml(&dir.join("full.xml"), XML_LAPS, 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();

        write_xml(&a, XML_LAPS, 1_000_000);
        let quarantine = test_dir("purge-same-second-q");
        let report = purge_empty_in(&mut conn, "global", &quarantine).unwrap();
        assert_eq!((report.index_removed, report.files_removed), (0, 0));
        assert_eq!(report.skipped_changed, 1);
        assert!(a.exists(), "le fichier a désormais un tour : il reste");
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&quarantine);
    }

    /// Une purge qui retirerait plus de la moitié des fichiers indexés est
    /// refusée d'un bloc : ni l'index ni le disque ne bougent.
    #[test]
    fn purge_refuses_more_than_half_of_the_files() {
        let dir = test_dir("purge-share");
        for i in 0..12 {
            write_xml(&dir.join(format!("{i:02}.xml")), XML_EMPTY, 1_000_000);
        }
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let quarantine = test_dir("purge-share-q");
        let err = purge_empty_in(&mut conn, "global", &quarantine).unwrap_err().to_string();
        assert!(err.contains("12 fichiers sur 12"), "{err}");
        let indexed: i64 = conn.query_row("SELECT COUNT(*) FROM xml_index", [], |r| r.get(0)).unwrap();
        assert_eq!(indexed, 12);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 12);

        // Avec assez de séances pleines à côté, la même purge passe.
        for i in 0..12 {
            write_xml(&dir.join(format!("full{i:02}.xml")), XML_LAPS, 1_000_000);
        }
        sync_results(&mut conn, &dir, "Me").unwrap();
        let report = purge_empty_in(&mut conn, "global", &quarantine).unwrap();
        assert_eq!((report.index_removed, report.files_removed), (12, 12));
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&quarantine);
    }

    /// Un tour chronométré sans ses trois secteurs est invalide dès la lecture du
    /// XML, et une base indexée avant la règle est remise d'aplomb à l'ouverture.
    #[test]
    fn timed_lap_without_sectors_is_invalid_everywhere() {
        let dir = test_dir("valid-lap");
        let xml = "<?xml version=\"1.0\"?><rFactorXML><RaceResults>\n            <TrackVenue>Sebring</TrackVenue>\n            <Race><Driver><Name>Me</Name>\n            <Lap num=\"1\" p=\"1\">95.0</Lap>\n            <Lap num=\"2\" p=\"1\" s1=\"30.0\" s2=\"30.0\" s3=\"30.0\">90.0</Lap>\n            </Driver></Race></RaceResults></rFactorXML>";
        write_xml(&dir.join("a.xml"), xml, 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let flags = |conn: &Connection| -> Vec<(i64, i64)> {
            conn.prepare("SELECT lap_num, is_valid FROM laps ORDER BY lap_num")
                .unwrap()
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap()
                .flatten()
                .collect()
        };
        assert_eq!(flags(&conn), vec![(1, 0), (2, 1)]);

        // Base d'avant : tout tour chronométré était marqué valide.
        conn.execute("UPDATE laps SET is_valid = 1", []).unwrap();
        crate::db::fix_lap_validity(&conn);
        assert_eq!(flags(&conn), vec![(1, 0), (2, 1)]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Recalculer les événements sans rien de neuf n'écrit rien ; un fichier ajouté
    /// dans un groupe existant ne réécrit que lui.
    #[test]
    fn event_ids_are_only_written_when_they_change() {
        let dir = test_dir("event-writes");
        let online = |name: &str, ts: u64| {
            let xml = format!(
                "<?xml version=\"1.0\"?><rFactorXML><RaceResults><Setting>Multiplayer</Setting>\
                 <DateTime>{ts}</DateTime><TrackVenue>Sebring</TrackVenue>\
                 <Race><Driver><Name>Me</Name><Lap num=\"1\" p=\"1\" s1=\"30.0\" s2=\"30.0\" s3=\"30.0\">90.0</Lap></Driver></Race>\
                 </RaceResults></rFactorXML>"
            );
            write_xml(&dir.join(name), &xml, ts);
        };
        online("a.xml", 1_000_000);
        online("b.xml", 1_003_000);
        online("far.xml", 2_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let changes = |conn: &Connection| -> i64 { conn.query_row("SELECT total_changes()", [], |r| r.get(0)).unwrap() };
        let events = |conn: &Connection| -> Vec<(String, i64, i64)> {
            conn.prepare(
                "SELECT x.filename, x.event_id, s.event_id FROM xml_index x JOIN sessions s ON s.xml_id = x.id ORDER BY x.filename",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .flatten()
            .collect()
        };
        let grouped = events(&conn);
        assert_eq!(grouped[0].1, grouped[1].1, "a et b : même événement (moins de 2 h)");
        assert_ne!(grouped[0].1, grouped[2].1);
        assert!(grouped.iter().all(|(_, x, s)| x == s && *x != 0), "{grouped:?}");

        let before = changes(&conn);
        recompute_event_ids(&conn).unwrap();
        assert_eq!(changes(&conn), before, "rien de neuf : aucune écriture");

        // Un groupe déplacé à la main : seules ses deux lignes (fichier + séance) sont réécrites.
        conn.execute_batch("UPDATE xml_index SET event_id = 7 WHERE filename = 'far.xml'").unwrap();
        let before = changes(&conn);
        recompute_event_ids(&conn).unwrap();
        assert_eq!(changes(&conn) - before, 1, "le fichier seul : sa séance n'avait pas bougé");
        assert_eq!(events(&conn), grouped);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// La quarantaine s'efface au bout de 30 jours, pas avant, et ne touche
    /// qu'aux fichiers qu'elle a nommés.
    #[test]
    fn quarantine_is_emptied_after_thirty_days() {
        let dir = test_dir("quarantine");
        let now = 2_000_000_000;
        let old = dir.join(format!("{}__old.xml", now - QUARANTINE_KEEP_SECS - 1));
        let recent = dir.join(format!("{}__recent.xml", now - QUARANTINE_KEEP_SECS + 60));
        let foreign = dir.join("notes.txt");
        for p in [&old, &recent, &foreign] {
            std::fs::write(p, "x").unwrap();
        }
        assert_eq!(clean_quarantine(&dir, now), 1);
        assert!(!old.exists() && recent.exists() && foreign.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Un XML devenu illisible garde la dernière séance valide, puis se
    /// réimporte au passage suivant une fois corrigé.
    #[test]
    fn unreadable_xml_keeps_previous_session() {
        let dir = test_dir("unreadable");
        let a = dir.join("a.xml");
        write_xml(&a, XML_LAPS, 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let before = race_session_id(&conn);

        write_xml(&a, &XML_LAPS[..XML_LAPS.len() - 40], 2_000_000);
        let report = sync_results(&mut conn, &dir, "Me").unwrap();
        assert_eq!(report.errors.len(), 1, "{:?}", report.errors);
        assert_eq!(race_session_id(&conn), before, "la séance valide a disparu");
        let mtime: i64 = conn
            .query_row("SELECT mtime FROM xml_index WHERE filename = 'a.xml'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(mtime, 1_000_000, "l'ancien mtime doit rester pour retenter");

        write_xml(&a, XML_LAPS, 3_000_000);
        let report = sync_results(&mut conn, &dir, "Me").unwrap();
        assert!(report.errors.is_empty(), "{:?}", report.errors);
        assert_eq!(report.updated, 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Changement de dossier de résultats : un homonyme de même date dans le
    /// nouveau dossier est réindexé, avec son nouveau chemin (avant : l'ancienne
    /// entrée et son ancien chemin étaient gardés — la purge visait le mauvais
    /// fichier).
    #[test]
    fn homonym_in_new_folder_is_reindexed() {
        let (old_dir, new_dir) = (test_dir("homonym-old"), test_dir("homonym-new"));
        write_xml(&old_dir.join("a.xml"), XML_EMPTY, 1_000_000);
        write_xml(&new_dir.join("a.xml"), XML_LAPS, 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &old_dir, "Me").unwrap();

        let report = sync_results(&mut conn, &new_dir, "Me").unwrap();
        assert_eq!(report.updated, 1, "l'homonyme doit être réindexé");
        let (path, has_laps): (String, i64) = conn
            .query_row("SELECT file_path, has_any_laps FROM xml_index WHERE filename = 'a.xml'", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!(path, new_dir.join("a.xml").to_string_lossy());
        assert_eq!(has_laps, 1);
        let _ = std::fs::remove_dir_all(&old_dir);
        let _ = std::fs::remove_dir_all(&new_dir);
    }

    /// Le lien setup → séance suit la séance après une réindexation complète
    /// et après la modification du XML ; un lien vidé reste vide.
    #[test]
    fn setup_link_survives_reindex_and_xml_update() {
        let dir = test_dir("links");
        let a = dir.join("a.xml");
        write_xml(&a, XML_LAPS, 1_000_000);
        let state = crate::db::state_from(crate::db::open_test_db());
        {
            let mut conn = get_conn(&state).unwrap();
            sync_results(&mut conn, &dir, "Me").unwrap();
            let race = race_session_id(&conn);
            conn.execute(
                "INSERT INTO setups (car, circuit, name, svm_path, linked_session_id)
                 VALUES ('c', 't', 'linked', 'p1', ?1), ('c', 't', 'unlinked', 'p2', NULL)",
                params![race],
            )
            .unwrap();
        }
        let linked = |conn: &Connection, name: &str| -> Option<i64> {
            conn.query_row(
                "SELECT linked_session_id FROM setups WHERE name = ?1",
                params![name],
                |r| r.get(0),
            )
            .unwrap()
        };

        // 1. Réindexation complète (reset puis sync, comme `reindex_all`).
        crate::db::reset_index(&state).unwrap();
        {
            let mut conn = get_conn(&state).unwrap();
            let old = linked(&conn, "linked").unwrap();
            sync_results(&mut conn, &dir, "Me").unwrap();
            let race = race_session_id(&conn);
            assert_ne!(race, old, "la réindexation doit recréer la séance");
            assert_eq!(linked(&conn, "linked"), Some(race));
            assert_eq!(linked(&conn, "unlinked"), None);
        }

        // 2. Modification du XML (rejoué) : nouvel id de séance, lien suivi.
        write_xml(&a, XML_LAPS, 2_000_000);
        {
            let mut conn = get_conn(&state).unwrap();
            let old = linked(&conn, "linked").unwrap();
            sync_results(&mut conn, &dir, "Me").unwrap();
            let race = race_session_id(&conn);
            assert_ne!(race, old);
            assert_eq!(linked(&conn, "linked"), Some(race));
            assert_eq!(linked(&conn, "unlinked"), None);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    // ── Règles verrouillées SUIVI.md §3.2 / §3.3 : agrégats, relais, événements ──

    fn driver(laps: Vec<crate::xml_parser::ParsedLap>) -> crate::xml_parser::ParsedDriver {
        crate::xml_parser::ParsedDriver {
            name: "Me".into(),
            veh_file: String::new(),
            veh_name: String::new(),
            category: String::new(),
            car_type: String::new(),
            car_class: String::new(),
            car_number: 0,
            team_name: String::new(),
            is_player: true,
            position: 1,
            grid_pos: 5,
            class_position: 2,
            class_grid_pos: 5,
            best_lap_time: 0.0,
            total_laps: laps.len() as i32,
            finish_time: 0.0,
            finish_status: "Finished Normally".into(),
            dnf_reason: String::new(),
            pitstops: 0,
            control_aids: String::new(),
            laps,
        }
    }

    fn approx(a: Option<f64>, b: f64) {
        let v = a.expect("valeur attendue");
        assert!((v - b).abs() < 1e-9, "{v} ≠ {b}");
    }

    /// §3.2 : best_lap (4 chronos) et ses secteurs, abs_best par secteur (tous
    /// tours), optimal, tours valides et temps total, vmax, tours en tête,
    /// carburant départ / arrivée, médiane, écart-type de population, moyenne des 5.
    #[test]
    fn aggregates_follow_locked_rules() {
        let mut l1 = lap(1, 92.0, Some((31.0, 30.5, 30.5)), false);
        l1.position = 2;
        l1.top_speed = 280.0;
        l1.fuel = Some(0.8);
        l1.fuel_used = Some(0.05);
        let mut l2 = lap(2, 90.0, Some((30.0, 30.2, 29.8)), false);
        l2.top_speed = 290.0;
        l2.fuel = Some(0.75);
        l2.fuel_used = Some(0.05);
        let mut l3 = lap(3, 91.0, Some((29.5, 31.0, 30.5)), false);
        l3.top_speed = 285.0;
        l3.fuel = Some(0.70);
        // Tour chronométré sans s1/s3 : pas « valide », mais son s2 compte en absolu.
        let mut l4 = lap(4, 95.0, None, false);
        l4.s2 = Some(29.9);
        l4.fuel = Some(0.65);
        // Tour sans temps : ignoré partout sauf « tours en tête » (ici 3e).
        let mut l5 = lap(5, 0.0, None, false);
        l5.position = 3;
        l5.fuel = Some(0.1);

        let a = compute_aggregates(&driver(vec![l1, l2, l3, l4, l5]), "Race");
        assert_eq!(a.best_lap, Some(90.0));
        assert_eq!((a.best_lap_s1, a.best_lap_s2, a.best_lap_s3), (Some(30.0), Some(30.2), Some(29.8)));
        assert_eq!((a.abs_best_s1, a.abs_best_s2, a.abs_best_s3), (Some(29.5), Some(29.9), Some(29.8)));
        approx(a.optimal_lap, 29.5 + 29.9 + 29.8);
        assert_eq!(a.total_laps_valid, 3);
        approx(Some(a.total_lap_time), 273.0);
        assert_eq!(a.vmax, Some(290.0));
        assert_eq!(a.laps_led, 3);
        approx(a.start_fuel, 85.0);
        approx(a.finish_fuel, 65.0);
        // Temps > 0 : 90, 91, 92, 95.
        approx(a.median_lap, 91.5);
        approx(a.std_dev, 3.5f64.sqrt());
        // Audit 2026-12-19 (S-4) : moyenne des 5 meilleurs sur les tours à 4 chronos
        // (90, 91, 92), comme best_lap ; le tour de 95 s sans secteurs n'y entre plus (92 avant).
        approx(a.avg_best_5, 91.0);
        assert_eq!(a.progression, Some(3));
    }

    #[test]
    fn start_fuel_placeholder_is_unknown() {
        // D-100 : 0,945 + (−0,445) = 0,500, valeur relevée dans un vrai résultat en ligne.
        assert!(is_placeholder_start_fuel((0.945 - 0.445) * 100.0));
        assert!(is_placeholder_start_fuel((0.4 + 0.1) * 100.0));
        assert!(!is_placeholder_start_fuel(73.3));
        assert!(!is_placeholder_start_fuel(49.8));
    }

    /// Audit 2026-12-27 : le départ vient du premier tour ou de nulle part.
    #[test]
    fn start_fuel_only_comes_from_the_first_lap() {
        let fuel_lap = |num: i32, time: f64, fuel: f64, used: f64| {
            let mut l = lap(num, time, None, false);
            l.fuel = Some(fuel);
            l.fuel_used = Some(used);
            l
        };
        let start = |laps| compute_aggregates(&driver(laps), "Race").start_fuel;
        // Valeurs réelles : tour 1 fictif (0,584 − 0,084), tour 2 normal → inconnu (58,4 % avant).
        assert_eq!(start(vec![fuel_lap(1, 116.18, 0.584, -0.084), fuel_lap(2, 105.46, 0.537, 0.047)]), None);
        // Valeurs réelles : tour 1 sans chrono → son niveau (29,9 % avant, lu au tour 2).
        let laps = vec![fuel_lap(1, 0.0, 0.298, 0.494), fuel_lap(2, 112.62, 0.275, 0.024)];
        let a = compute_aggregates(&driver(laps), "Race");
        approx(a.start_fuel, 79.2);
        approx(a.finish_fuel, 27.5);
        // Consommation du tour 1 inconnue → départ inconnu.
        let mut l1 = lap(1, 100.0, None, false);
        l1.fuel = Some(0.9);
        assert_eq!(start(vec![l1, fuel_lap(2, 100.0, 0.85, 0.05)]), None);
        // L'ordre des lignes ne compte pas, le numéro oui.
        approx(start(vec![fuel_lap(2, 100.0, 0.85, 0.05), fuel_lap(1, 100.0, 0.9, 0.06)]), 96.0);
    }

    /// Dossier de résultats vidé : les séances partent (règle §3.2) mais une copie de la base
    /// reste. Un retrait ordinaire n'en fait pas.
    #[test]
    fn massive_removal_keeps_a_copy_of_the_database() {
        let (dir, home) = (test_dir("massive"), test_dir("massive-db"));
        for i in 0..24 {
            write_xml(&dir.join(format!("{i:02}.xml")), XML_LAPS, 1_000_000);
        }
        let mut conn = crate::db::open_test_db_at(&home.join("lmu_cache.db"));
        sync_results(&mut conn, &dir, "Me").unwrap();
        let copies = || -> Vec<PathBuf> {
            std::fs::read_dir(home.join(crate::db::AUTO_BACKUP_DIR))
                .map(|r| r.flatten().map(|e| e.path()).collect())
                .unwrap_or_default()
        };
        let count = |c: &Connection| -> i64 {
            c.query_row("SELECT COUNT(*) FROM sessions WHERE session_type = 'Race'", [], |r| r.get(0)).unwrap()
        };

        // 12 sur 24 : la moitié pile, pas de copie.
        for i in 0..12 {
            std::fs::remove_file(dir.join(format!("{i:02}.xml"))).unwrap();
        }
        assert_eq!(sync_results(&mut conn, &dir, "Me").unwrap().removed, 12);
        assert!(copies().is_empty());

        // Le reste disparaît, et le joueur change au même passage.
        let empty = test_dir("massive-empty");
        sync_results(&mut conn, &empty, "Other").unwrap();
        assert_eq!(count(&conn), 0, "la règle ne change pas");
        let kept = copies();
        assert_eq!(kept.len(), 1);
        assert!(kept[0].to_string_lossy().ends_with("-retrait.db"));
        let copy = Connection::open(&kept[0]).unwrap();
        assert_eq!(count(&copy), 12);

        // Passage suivant : rien de plus à retirer, pas de nouvelle copie.
        sync_results(&mut conn, &empty, "Other").unwrap();
        assert_eq!(copies().len(), 1);
        drop((conn, copy));
        for d in [&dir, &home, &empty] {
            let _ = std::fs::remove_dir_all(d);
        }
    }

    #[test]
    fn aggregates_without_laps_are_empty() {
        let a = compute_aggregates(&driver(vec![]), "Race");
        assert_eq!(a.best_lap, None);
        assert_eq!(a.optimal_lap, None);
        assert_eq!(a.vmax, None);
        assert_eq!(a.total_laps_valid, 0);
        assert_eq!(a.median_lap, None);
        assert_eq!(a.std_dev, None);
        assert_eq!(a.avg_best_5, None);
        assert_eq!(a.start_fuel, None);
    }

    /// Moyenne des 5 meilleurs (pas de tous) ; un seul tour → pas d'écart-type.
    #[test]
    fn average_of_five_best_and_single_lap() {
        let laps = (0..7).map(|i| lap(i + 1, 106.0 - i as f64, None, false)).collect();
        let a = compute_aggregates(&driver(laps), "Practice1");
        // Audit S-4 : sans tour à 4 chronos, pas de moyenne des 5 (102 avant, sous aucun best_lap).
        assert_eq!(a.avg_best_5, None);
        approx(a.median_lap, 103.0);
        assert_eq!(a.best_lap, None, "aucun tour à 4 chronos");
        let laps = (0..7).map(|i| lap(i + 1, 106.0 - i as f64, Some((30.0, 30.0, 46.0 - i as f64)), false)).collect();
        approx(compute_aggregates(&driver(laps), "Practice1").avg_best_5, 102.0);

        let a = compute_aggregates(&driver(vec![lap(1, 100.0, None, false)]), "Practice1");
        approx(a.median_lap, 100.0);
        assert_eq!(a.std_dev, None);
    }

    /// Optimal absent si un secteur n'a jamais été chronométré.
    #[test]
    fn optimal_lap_missing_sector_is_none() {
        let mut l = lap(1, 95.0, None, false);
        l.s1 = Some(30.0);
        l.s2 = Some(31.0);
        let a = compute_aggregates(&driver(vec![l]), "Practice1");
        assert_eq!(a.optimal_lap, None);
        assert_eq!(a.abs_best_s1, Some(30.0));
    }

    /// §3.2 : progression = classGridPos − classPosition, en course, arrivée
    /// normale et place de départ connue seulement.
    #[test]
    fn progression_only_for_finished_races_with_grid() {
        let laps = || vec![lap(1, 90.0, Some((30.0, 30.0, 30.0)), false)];
        assert_eq!(compute_aggregates(&driver(laps()), "Race").progression, Some(3));

        let mut back = driver(laps());
        back.class_grid_pos = 1;
        back.class_position = 4;
        assert_eq!(compute_aggregates(&back, "Race").progression, Some(-3));

        assert_eq!(compute_aggregates(&driver(laps()), "Qualify").progression, None);

        let mut dnf = driver(laps());
        dnf.finish_status = "DNF".into();
        assert_eq!(compute_aggregates(&dnf, "Race").progression, None);

        let mut no_grid = driver(laps());
        no_grid.class_grid_pos = 0;
        assert_eq!(compute_aggregates(&no_grid, "Race").progression, None);
    }

    fn results_xml(ts: i64, setting: &str, track: &str, section: &str, driver: &str) -> String {
        format!(
            "<?xml version=\"1.0\"?><rFactorXML><RaceResults>\
             <Setting>{setting}</Setting><DateTime>{ts}</DateTime>\
             <TrackVenue>{track}</TrackVenue><TrackCourse>{track}</TrackCourse>\
             <GameVersion>1.1.2</GameVersion>\
             <{section}>{driver}</{section}></RaceResults></rFactorXML>"
        )
    }

    fn me(class: &str, category: &str, car: &str, status: &str, laps: &str) -> String {
        format!(
            "<Driver><Name>Me</Name><CarClass>{class}</CarClass><Category>{category}</Category>\
             <CarType>{car}</CarType><ClassPosition>2</ClassPosition><ClassGridPos>5</ClassGridPos>\
             <FinishStatus>{status}</FinishStatus>{laps}</Driver>"
        )
    }

    const ONE_LAP: &str = "<Lap num=\"1\" p=\"1\" s1=\"30.0\" s2=\"30.0\" s3=\"30.0\">90.0</Lap>";

    fn player_status(dir: &Path, xml: &str) -> String {
        let f = dir.join("swap.xml");
        std::fs::write(&f, xml).unwrap();
        let parsed = crate::xml_parser::parse_xml_file(&f).unwrap();
        parsed.sessions[0].drivers[0].finish_status.clone()
    }

    /// §3.2 Driver Swap : course + DNF + dernier tour au stand ET chronométré,
    /// ET `DNFReason` vide (D-120). Un abandon avec cause mécanique reste un DNF.
    #[test]
    fn driver_swap_detection() {
        let dir = test_dir("swap");
        let pit_lap = format!("{ONE_LAP}<Lap num=\"2\" p=\"1\" pit=\"1\">95.0</Lap>");
        let pit_untimed = format!("{ONE_LAP}<Lap num=\"2\" p=\"1\" pit=\"1\">--.----</Lap>");
        let no_pit = format!("{ONE_LAP}<Lap num=\"2\" p=\"1\">95.0</Lap>");
        let race = |laps: &str, status: &str| {
            results_xml(1_000, "Race Weekend", "Sebring", "Race", &me("GT3", "", "Car", status, laps))
        };
        assert_eq!(player_status(&dir, &race(&pit_lap, "DNF")), "Driver Swap");
        assert_eq!(player_status(&dir, &race(&pit_untimed, "DNF")), "DNF");
        assert_eq!(player_status(&dir, &race(&no_pit, "DNF")), "DNF");
        assert_eq!(player_status(&dir, &race(&pit_lap, "Finished Normally")), "Finished Normally");
        // D-120 : DNF + dernier tour au stand MAIS cause mécanique → reste « DNF ».
        let with_reason = format!(
            "<Driver><Name>Me</Name><CarClass>GT3</CarClass><Category></Category>\
             <CarType>Car</CarType><ClassPosition>2</ClassPosition><ClassGridPos>5</ClassGridPos>\
             <FinishStatus>DNF</FinishStatus><DNFReason>Suspension</DNFReason>{pit_lap}</Driver>"
        );
        let race_reason = results_xml(1_000, "Race Weekend", "Sebring", "Race", &with_reason);
        assert_eq!(player_status(&dir, &race_reason), "DNF");
        let quali = results_xml(1_000, "Race Weekend", "Sebring", "Qualify", &me("GT3", "", "Car", "DNF", &pit_lap));
        assert_eq!(player_status(&dir, &quali), "DNF");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// §3.3 : en ligne, même circuit et moins de 7 200 s après la première
    /// séance du groupe → même événement ; hors ligne, seulement au même timestamp.
    #[test]
    fn event_groups_follow_locked_rule() {
        let dir = test_dir("events");
        let d = me("GT3", "", "Car", "Finished Normally", ONE_LAP);
        let files = [
            ("a.xml", 10_000, "Multiplayer", "Sebring"),
            ("b.xml", 10_000 + 7_199, "Multiplayer", "Sebring"), // rejoint a
            ("c.xml", 10_000 + 7_200, "Multiplayer", "Sebring"), // seuil atteint → nouveau
            ("d.xml", 17_300, "Multiplayer", "Spa"),             // autre circuit → nouveau
            ("e.xml", 18_000, "Race Weekend", "Spa"),            // hors ligne → nouveau
            ("f.xml", 18_000, "Race Weekend", "Spa"),            // même timestamp → rejoint e
            ("g.xml", 18_100, "Race Weekend", "Spa"),            // hors ligne, autre ts → nouveau
        ];
        for (name, ts, setting, track) in files {
            write_xml(&dir.join(name), &results_xml(ts, setting, track, "Race", &d), 1_000_000);
        }
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let ev = |name: &str| -> i64 {
            conn.query_row("SELECT event_id FROM xml_index WHERE filename = ?1", params![name], |r| r.get(0))
                .unwrap()
        };
        assert_eq!(ev("a.xml"), 10_000);
        assert_eq!(ev("b.xml"), 10_000);
        assert_eq!(ev("c.xml"), 17_200);
        assert_eq!(ev("d.xml"), 17_300);
        assert_eq!(ev("e.xml"), 18_000);
        assert_eq!(ev("f.xml"), 18_000);
        assert_eq!(ev("g.xml"), 18_100);
        // Les séances suivent l'événement de leur fichier.
        let mismatched: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sessions s JOIN xml_index x ON x.id = s.xml_id WHERE s.event_id <> x.event_id",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(mismatched, 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// §3.2 de bout en bout : classe normalisée, nom unique, version formatée et
    /// agrégats écrits en base pour le joueur.
    #[test]
    fn indexed_player_row_applies_normalization() {
        let dir = test_dir("normalize");
        let peugeot = me("Hyper", "WEC 2025", "Peugeot 9x8", "Finished Normally", ONE_LAP);
        let lmp2 = me("LMP2", "ELMS 2025", "Oreca 07", "Finished Normally", ONE_LAP);
        write_xml(&dir.join("p.xml"), &results_xml(1_000, "Multiplayer", "Sebring", "Race", &peugeot), 1_000_000);
        write_xml(&dir.join("o.xml"), &results_xml(9_000, "Multiplayer", "Spa", "Race", &lmp2), 1_000_000);
        let mut conn = crate::db::open_test_db();
        sync_results(&mut conn, &dir, "Me").unwrap();
        let row = |file: &str| -> (String, String, String, Option<f64>, Option<i64>) {
            conn.query_row(
                "SELECT r.car_class, r.unique_car_name, x.game_version, r.best_lap, r.progression
                 FROM results r JOIN sessions s ON s.id = r.session_id JOIN xml_index x ON x.id = s.xml_id
                 WHERE r.is_player = 1 AND x.filename = ?1",
                params![file],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .unwrap()
        };
        assert_eq!(
            row("p.xml"),
            ("Hyper".into(), "Peugeot 9x8 (2024/25)".into(), "1.1200".into(), Some(90.0), Some(3))
        );
        assert_eq!(row("o.xml").0, "LMP2 ELMS");
        assert_eq!(row("o.xml").1, "Oreca 07");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

//! Courses en ligne coupées en plusieurs fichiers de résultats (reconnexion).
//!
//! Quand le joueur perd la connexion puis revient sur le serveur, LMU écrit un
//! nouveau fichier XML pour la **même** course : même heure de départ serveur
//! (`<DateTime>`), même tracé, même plateau. On relie ces fichiers à la
//! **lecture** seulement : rien n'est fusionné ni supprimé en base, chaque
//! fichier reste une séance à part entière, et l'utilisateur peut masquer le
//! lien côté interface (réversible).
//!
//! Pourquoi pas une fusion des tours : sur les fichiers réels, le fichier
//! suivant reprend déjà les premiers tours des autres pilotes (heures de tour
//! légèrement décalées), une mise bout à bout compterait ces tours deux fois.
//! Et le critère « le second fichier démarre peu après la fin du premier » relie
//! à tort deux manches courtes enchaînées sur le même serveur (cas vu en base) :
//! seule l'heure de départ commune est retenue.

use std::collections::HashSet;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;

/// Écart toléré entre les heures de départ de deux fichiers d'une même course (s).
pub const SAME_START_TOLERANCE_S: i64 = 120;
/// Part minimale de pilotes communs (rapportée au plus petit plateau).
pub const MIN_DRIVER_OVERLAP: f64 = 0.5;
/// Au-delà de la durée prévue de la course + cette marge, deux fichiers ne sont pas reliés (s).
pub const MAX_WRITE_GAP_MARGIN_S: i64 = 2 * 3600;

/// Ce qu'il faut savoir d'une course pour la relier à une autre.
#[derive(Debug, Clone)]
pub struct LinkCandidate {
    pub session_id: i64,
    pub xml_id: i64,
    /// Date d'écriture du fichier (ordre des parties).
    pub mtime: i64,
    pub filename: String,
    pub session_type: String,
    /// Heure de départ de la séance côté serveur.
    pub timestamp: i64,
    pub track: String,
    pub track_course: String,
    pub setting: String,
    pub session_minutes: i64,
    pub has_player: bool,
    pub drivers: HashSet<String>,
}

fn is_race(t: &str) -> bool {
    t.starts_with("Race")
}

/// Deux fichiers sont-ils deux morceaux de la même course en ligne ?
pub fn same_race(a: &LinkCandidate, b: &LinkCandidate) -> bool {
    if a.session_id == b.session_id || a.xml_id == b.xml_id {
        return false;
    }
    if !is_race(&a.session_type) || a.session_type != b.session_type {
        return false;
    }
    // Hors ligne, une course ne se reconnecte pas : deux fichiers = deux courses.
    if a.setting != "Multiplayer" || b.setting != "Multiplayer" {
        return false;
    }
    if a.track != b.track || a.track_course != b.track_course {
        return false;
    }
    if (a.timestamp - b.timestamp).abs() > SAME_START_TOLERANCE_S {
        return false;
    }
    if !a.has_player || !b.has_player {
        return false;
    }
    // Fichiers écrits pendant la course (ou peu après), pas des mois plus tard.
    let planned = a.session_minutes.max(b.session_minutes).max(0) * 60;
    if (a.mtime - b.mtime).abs() > planned + MAX_WRITE_GAP_MARGIN_S {
        return false;
    }
    let small = a.drivers.len().min(b.drivers.len());
    if small == 0 {
        return false;
    }
    let common = a.drivers.intersection(&b.drivers).count();
    common as f64 / small as f64 >= MIN_DRIVER_OVERLAP
}

/// Parties de la course qui contient `target`, dans l'ordre d'écriture des
/// fichiers. Vide si la séance n'est reliée à aucune autre.
pub fn link_group(cands: &[LinkCandidate], target: i64) -> Vec<i64> {
    let Some(start) = cands.iter().position(|c| c.session_id == target) else {
        return Vec::new();
    };
    // Composante connexe (A–B et B–C relient A et C même si A–C échoue de peu).
    let mut seen = vec![false; cands.len()];
    let mut stack = vec![start];
    seen[start] = true;
    while let Some(i) = stack.pop() {
        for (j, c) in cands.iter().enumerate() {
            if !seen[j] && same_race(&cands[i], c) {
                seen[j] = true;
                stack.push(j);
            }
        }
    }
    let mut group: Vec<&LinkCandidate> = cands.iter().enumerate().filter(|(i, _)| seen[*i]).map(|(_, c)| c).collect();
    if group.len() < 2 {
        return Vec::new();
    }
    group.sort_by(|a, b| a.mtime.cmp(&b.mtime).then_with(|| a.filename.cmp(&b.filename)));
    group.iter().map(|c| c.session_id).collect()
}

/// Tour du joueur dans une partie.
#[derive(Debug, Clone, PartialEq)]
pub struct PartLap {
    pub lap_num: i64,
    pub et: Option<f64>,
    pub lap_time: Option<f64>,
    pub is_valid: bool,
}

/// Tours du joueur toutes parties confondues : un tour repris à l'identique
/// dans le fichier suivant (même numéro, même heure, même chrono) n'est
/// compté qu'une fois. Renvoie (tours, meilleur tour valide).
pub fn merged_player_laps(parts: &[Vec<PartLap>]) -> (i64, Option<f64>) {
    let mut kept: Vec<&PartLap> = Vec::new();
    for part in parts {
        for l in part {
            let dup = kept.iter().any(|k| {
                k.lap_num == l.lap_num
                    && match (k.et, l.et) {
                        (Some(a), Some(b)) => (a - b).abs() < 0.5,
                        (None, None) => true,
                        _ => false,
                    }
                    && match (k.lap_time, l.lap_time) {
                        (Some(a), Some(b)) => (a - b).abs() < 0.01,
                        (None, None) => true,
                        _ => false,
                    }
            });
            if !dup {
                kept.push(l);
            }
        }
    }
    let best = kept
        .iter()
        .filter(|l| l.is_valid)
        .filter_map(|l| l.lap_time)
        .filter(|t| *t > 0.0)
        .fold(None, |acc: Option<f64>, t| Some(acc.map_or(t, |a| a.min(t))));
    (kept.len() as i64, best)
}

/// Une partie (un fichier) de la course.
#[derive(Debug, Serialize, PartialEq)]
pub struct SessionPart {
    pub session_id: i64,
    pub filename: String,
    pub mtime: i64,
    pub position: i64,
    pub class_position: i64,
    pub laps: i64,
    pub best_lap: Option<f64>,
    pub finish_status: String,
}

/// Course reliée : ses parties et le bilan d'ensemble du joueur.
#[derive(Debug, Serialize, PartialEq)]
pub struct SessionLinks {
    pub parts: Vec<SessionPart>,
    /// Tours du joueur, doublons exacts retirés.
    pub total_laps: i64,
    /// Meilleur tour valide du joueur, toutes parties.
    pub best_lap: Option<f64>,
    /// Résultat final : celui de la dernière partie.
    pub final_position: i64,
    pub final_class_position: i64,
    pub final_status: String,
}

fn load_candidates(conn: &Connection, track: &str, track_course: &str) -> Result<Vec<LinkCandidate>, AppError> {
    let db = |e: rusqlite::Error| AppError::Database(format!("session links: {e}"));
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.xml_id, x.mtime, x.filename, s.session_type, s.timestamp, s.track,
                    s.track_course, s.setting, s.session_minutes,
                    EXISTS (SELECT 1 FROM results r WHERE r.session_id = s.id AND r.is_player = 1)
             FROM sessions s JOIN xml_index x ON x.id = s.xml_id
             WHERE s.track = ?1 AND s.track_course = ?2 AND s.session_type LIKE 'Race%'",
        )
        .map_err(db)?;
    let mut out: Vec<LinkCandidate> = stmt
        .query_map(rusqlite::params![track, track_course], |r| {
            Ok(LinkCandidate {
                session_id: r.get(0)?,
                xml_id: r.get(1)?,
                mtime: r.get(2)?,
                filename: r.get(3)?,
                session_type: r.get(4)?,
                timestamp: r.get(5)?,
                track: r.get(6)?,
                track_course: r.get(7)?,
                setting: r.get(8)?,
                session_minutes: r.get(9)?,
                has_player: r.get::<_, i64>(10)? != 0,
                drivers: HashSet::new(),
            })
        })
        .map_err(db)?
        .collect::<Result<_, _>>()
        .map_err(db)?;
    let mut drv = conn.prepare_cached("SELECT driver_name FROM results WHERE session_id = ?1").map_err(db)?;
    for c in out.iter_mut() {
        c.drivers = drv
            .query_map([c.session_id], |r| r.get::<_, String>(0))
            .map_err(db)?
            .filter_map(Result::ok)
            .map(|n| n.trim().to_string())
            .collect();
    }
    Ok(out)
}

/// Parties reliées de la séance `session_id`, ou `None` si elle est seule.
pub fn session_links(conn: &Connection, session_id: i64) -> Result<Option<SessionLinks>, AppError> {
    let db = |e: rusqlite::Error| AppError::Database(format!("session links: {e}"));
    let head: Option<(String, String, String)> = conn
        .query_row(
            "SELECT track, track_course, session_type FROM sessions WHERE id = ?1",
            [session_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .ok();
    let Some((track, course, kind)) = head else { return Ok(None) };
    if !is_race(&kind) {
        return Ok(None);
    }
    let cands = load_candidates(conn, &track, &course)?;
    let ids = link_group(&cands, session_id);
    if ids.is_empty() {
        return Ok(None);
    }
    let mut parts = Vec::with_capacity(ids.len());
    let mut laps_by_part = Vec::with_capacity(ids.len());
    for id in &ids {
        let c = cands.iter().find(|c| c.session_id == *id).expect("candidat du groupe");
        let (rid, position, class_position, laps, best_lap, finish_status): (i64, i64, i64, i64, Option<f64>, String) = conn
            .query_row(
                "SELECT id, position, class_position, laps_count, best_lap, finish_status
                 FROM results WHERE session_id = ?1 AND is_player = 1 ORDER BY id LIMIT 1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )
            .map_err(db)?;
        let mut stmt = conn
            .prepare_cached("SELECT lap_num, et, lap_time, is_valid FROM laps WHERE result_id = ?1 ORDER BY lap_num")
            .map_err(db)?;
        let laps_rows: Vec<PartLap> = stmt
            .query_map([rid], |r| {
                Ok(PartLap { lap_num: r.get(0)?, et: r.get(1)?, lap_time: r.get(2)?, is_valid: r.get::<_, i64>(3)? != 0 })
            })
            .map_err(db)?
            .collect::<Result<_, _>>()
            .map_err(db)?;
        laps_by_part.push(laps_rows);
        parts.push(SessionPart {
            session_id: *id,
            filename: c.filename.clone(),
            mtime: c.mtime,
            position,
            class_position,
            laps,
            best_lap,
            finish_status,
        });
    }
    let (total_laps, best_lap) = merged_player_laps(&laps_by_part);
    let last = parts.last().expect("au moins deux parties");
    Ok(Some(SessionLinks {
        total_laps,
        best_lap,
        final_position: last.position,
        final_class_position: last.class_position,
        final_status: last.finish_status.clone(),
        parts,
    }))
}

/// Autres fichiers de la même course en ligne (reconnexion), lecture seule.
#[tauri::command(async)]
pub fn get_session_links(session_id: i64, db: State<'_, DbState>) -> Result<Option<SessionLinks>, AppError> {
    let conn = get_conn(&db)?;
    session_links(&conn, session_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_test_db;

    fn cand(id: i64, ts: i64, mtime: i64, drivers: &[&str]) -> LinkCandidate {
        LinkCandidate {
            session_id: id,
            xml_id: id,
            mtime,
            filename: format!("f{id}.xml"),
            session_type: "Race".into(),
            timestamp: ts,
            track: "Spa".into(),
            track_course: "Spa GP".into(),
            setting: "Multiplayer".into(),
            session_minutes: 10,
            has_player: true,
            drivers: drivers.iter().map(|s| s.to_string()).collect(),
        }
    }

    const FIELD: [&str; 4] = ["Moi", "A", "B", "C"];

    #[test]
    fn same_start_same_field_is_linked_in_write_order() {
        let c = vec![cand(2, 1000, 1900, &FIELD), cand(1, 1000, 1300, &FIELD), cand(3, 5000, 6000, &FIELD)];
        assert_eq!(link_group(&c, 2), vec![1, 2]);
        assert_eq!(link_group(&c, 1), vec![1, 2]);
        assert!(link_group(&c, 3).is_empty());
    }

    #[test]
    fn back_to_back_heats_are_not_linked() {
        // Deux manches de 10 min enchaînées sur le même serveur : départs à 13 min d'écart.
        let c = vec![cand(1, 1000, 1600, &FIELD), cand(2, 1790, 2400, &FIELD)];
        assert!(link_group(&c, 1).is_empty());
    }

    #[test]
    fn offline_other_track_other_type_or_missing_player_are_not_linked() {
        let base = cand(1, 1000, 1300, &FIELD);
        let mut off = cand(2, 1000, 1900, &FIELD);
        off.setting = "Race Weekend".into();
        assert!(!same_race(&base, &off));
        let mut track = cand(2, 1000, 1900, &FIELD);
        track.track_course = "Spa Endurance".into();
        assert!(!same_race(&base, &track));
        let mut q = cand(2, 1000, 1900, &FIELD);
        q.session_type = "Qualify".into();
        assert!(!same_race(&base, &q));
        let mut gone = cand(2, 1000, 1900, &FIELD);
        gone.has_player = false;
        assert!(!same_race(&base, &gone));
        let mut same_file = cand(2, 1000, 1900, &FIELD);
        same_file.xml_id = 1;
        assert!(!same_race(&base, &same_file));
    }

    #[test]
    fn other_field_or_late_file_is_not_linked() {
        let base = cand(1, 1000, 1300, &FIELD);
        assert!(!same_race(&base, &cand(2, 1000, 1900, &["Moi", "X", "Y", "Z"])));
        // Même départ (ex. horloge serveur figée) mais fichier écrit des jours après.
        assert!(!same_race(&base, &cand(2, 1000, 1300 + 3 * 86_400, &FIELD)));
        // Tolérance de départ : 2 min.
        assert!(same_race(&base, &cand(2, 1000 + SAME_START_TOLERANCE_S, 1900, &FIELD)));
        assert!(!same_race(&base, &cand(2, 1001 + SAME_START_TOLERANCE_S, 1900, &FIELD)));
    }

    #[test]
    fn three_parts_chain() {
        let c = vec![cand(5, 1000, 1100, &FIELD), cand(6, 1000, 1200, &FIELD), cand(7, 1000, 1300, &FIELD)];
        assert_eq!(link_group(&c, 6), vec![5, 6, 7]);
    }

    fn lap(n: i64, et: f64, t: f64) -> PartLap {
        PartLap { lap_num: n, et: Some(et), lap_time: Some(t), is_valid: true }
    }

    #[test]
    fn merged_laps_drop_exact_repeats_only() {
        let p1 = vec![lap(1, 70.4, 162.06), lap(2, 232.5, 150.0)];
        // Le second fichier reprend le tour 1 à l'identique puis repart (nouvelle voiture).
        let p2 = vec![lap(1, 70.4, 162.06), lap(2, 248.9, 151.36), lap(3, 400.3, 149.5)];
        let (n, best) = merged_player_laps(&[p1, p2]);
        assert_eq!(n, 4);
        assert_eq!(best, Some(149.5));
        let mut invalid = lap(4, 600.0, 120.0);
        invalid.is_valid = false;
        assert_eq!(merged_player_laps(&[vec![invalid]]), (1, None));
    }

    /// Base de test : un fichier = une course, le joueur et le plateau donné.
    fn seed(conn: &Connection, xml: i64, file: &str, mtime: i64, ts: i64, pos: i64, status: &str, laps: &[(i64, f64, f64)]) {
        conn.execute(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp, track, track_course, setting)
             VALUES (?1, ?2, ?2, ?3, ?4, 'Spa', 'Spa GP', 'Multiplayer')",
            rusqlite::params![xml, file, mtime, ts],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO sessions (id, xml_id, session_type, timestamp, track, track_course, setting, session_minutes)
             VALUES (?1, ?1, 'Race', ?2, 'Spa', 'Spa GP', 'Multiplayer', 10)",
            rusqlite::params![xml, ts],
        )
        .unwrap();
        for (i, name) in FIELD.iter().enumerate() {
            let player = i64::from(i == 0);
            conn.execute(
                "INSERT INTO results (id, session_id, driver_name, is_player, position, class_position, laps_count, finish_status, best_lap)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7, ?8)",
                rusqlite::params![
                    xml * 100 + i as i64,
                    xml,
                    name,
                    player,
                    if player == 1 { pos } else { i as i64 },
                    laps.len() as i64,
                    status,
                    laps.iter().map(|l| l.2).fold(f64::INFINITY, f64::min)
                ],
            )
            .unwrap();
        }
        for (n, et, t) in laps {
            conn.execute(
                "INSERT INTO laps (result_id, session_id, driver_name, lap_num, et, lap_time) VALUES (?1, ?2, 'Moi', ?3, ?4, ?5)",
                rusqlite::params![xml * 100, xml, n, et, t],
            )
            .unwrap();
        }
    }

    #[test]
    fn session_links_from_db_reads_both_parts_without_changing_them() {
        let conn = open_test_db();
        seed(&conn, 1, "2026_06_08_22_29_42-92R1.xml", 1300, 1000, 26, "DNF", &[(1, 70.4, 162.06)]);
        seed(&conn, 2, "2026_06_08_22_45_21-06R1.xml", 1900, 1000, 3, "Finished Normally", &[(1, 68.8, 180.15), (2, 248.9, 151.36)]);
        seed(&conn, 3, "2026_06_09_20_00_00-11R1.xml", 90_000, 88_000, 1, "Finished Normally", &[(1, 70.0, 140.0)]);
        let before: i64 = conn.query_row("SELECT COUNT(*) FROM laps", [], |r| r.get(0)).unwrap();

        let l = session_links(&conn, 1).unwrap().expect("course reliée");
        assert_eq!(l.parts.iter().map(|p| p.session_id).collect::<Vec<_>>(), vec![1, 2]);
        assert_eq!(l.total_laps, 3);
        assert_eq!(l.best_lap, Some(151.36));
        assert_eq!((l.final_position, l.final_status.as_str()), (3, "Finished Normally"));
        assert_eq!(session_links(&conn, 2).unwrap().unwrap().parts.len(), 2);
        assert!(session_links(&conn, 3).unwrap().is_none());
        assert!(session_links(&conn, 999).unwrap().is_none());

        let after: i64 = conn.query_row("SELECT COUNT(*) FROM laps", [], |r| r.get(0)).unwrap();
        assert_eq!(before, after);
    }
}

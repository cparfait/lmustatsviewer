//! Anecdotes de carrière (section Saison du Profil) : petits chiffres tirés de
//! la base locale — course la plus régulière, plus longue série de tours sans
//! incident, plus belle remontée, circuit et voiture favoris, distance, jour le
//! plus chargé. Rien d'inventé : une anecdote sans données suffisantes n'est
//! pas renvoyée.

use std::collections::HashMap;

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;

/// Tours valides minimum pour juger la régularité d'une course.
pub const REGULAR_MIN_LAPS: usize = 5;
/// Série sans incident minimale pour être citée (tours).
pub const STREAK_MIN_LAPS: i64 = 10;
/// Remontée minimale pour être citée (places).
pub const COMEBACK_MIN_PLACES: i64 = 3;

/// Tour du joueur.
#[derive(Debug, Clone, Default)]
pub struct FactLap {
    pub lap_num: i64,
    /// Heure de session au début du tour.
    pub et: Option<f64>,
    pub lap_time: Option<f64>,
    pub position: i64,
    pub is_valid: bool,
    /// Tour passé par les stands.
    pub is_pit: bool,
}

/// Une séance du joueur, avec ses tours et l'heure de ses incidents.
#[derive(Debug, Clone, Default)]
pub struct FactSession {
    pub session_id: i64,
    pub timestamp: i64,
    pub session_type: String,
    pub track: String,
    pub track_length: f64,
    pub car: String,
    pub position: i64,
    pub finish_status: String,
    pub laps: Vec<FactLap>,
    /// Heures (ET) des lignes `Incident` qui citent le joueur.
    pub incidents: Vec<f64>,
}

/// Une anecdote. `kind` choisit la phrase côté interface ; les autres champs
/// en sont les paramètres (non utilisés = 0 / vide).
#[derive(Debug, Serialize, PartialEq, Clone)]
pub struct CareerFact {
    pub kind: String,
    pub session_id: Option<i64>,
    pub timestamp: i64,
    pub track: String,
    pub text: String,
    pub value: f64,
    pub value2: f64,
}

fn fact(kind: &str) -> CareerFact {
    CareerFact { kind: kind.into(), session_id: None, timestamp: 0, track: String::new(), text: String::new(), value: 0.0, value2: 0.0 }
}

fn is_race(s: &FactSession) -> bool {
    s.session_type.starts_with("Race")
}

fn timed(l: &FactLap) -> Option<f64> {
    l.lap_time.filter(|t| *t > 0.0)
}

/// Régularité (%) d'une liste de chronos : 100 − coefficient de variation,
/// même formule que la page de séance (`consistencyPct`).
pub fn consistency(times: &[f64]) -> Option<f64> {
    if times.len() < 2 {
        return None;
    }
    let n = times.len() as f64;
    let mean = times.iter().sum::<f64>() / n;
    if mean <= 0.0 {
        return None;
    }
    let var = times.iter().map(|t| (t - mean).powi(2)).sum::<f64>() / (n - 1.0);
    Some((100.0 - var.sqrt() / mean * 100.0).clamp(0.0, 100.0))
}

/// Chronos des **tours propres**, même définition que l'app (`cleanRegularityLaps`) :
/// valides, hors stands, hors tour 1, à 107 % du meilleur au plus. Les tours de stand
/// comptaient ici et pas sur la page de séance (audit 2026-12-19, S-3).
pub fn clean_times(laps: &[FactLap]) -> Vec<f64> {
    let ok: Vec<f64> = laps.iter().filter(|l| l.is_valid && !l.is_pit && l.lap_num > 1).filter_map(timed).collect();
    let Some(best) = ok.iter().copied().reduce(f64::min) else { return ok };
    ok.into_iter().filter(|t| *t <= best * 1.07).collect()
}

/// Un tour a-t-il connu un incident du joueur ? `None` si on ne peut pas le dire
/// (heure de début inconnue).
fn lap_had_incident(laps: &[FactLap], i: usize, incidents: &[f64]) -> Option<bool> {
    let l = &laps[i];
    let start = l.et?;
    let end = timed(l).map(|t| start + t).or_else(|| laps.get(i + 1).and_then(|n| n.et))?;
    Some(incidents.iter().any(|e| *e >= start && *e < end))
}

/// Construit les anecdotes à partir des séances (dans n'importe quel ordre).
pub fn build_facts(sessions: &[FactSession]) -> Vec<CareerFact> {
    let mut list: Vec<&FactSession> = sessions.iter().collect();
    list.sort_by_key(|s| (s.timestamp, s.session_id));
    let mut out = Vec::new();

    // ── Course la plus régulière (tours valides hors stand, tour 1 exclu) ──
    let mut regular: Option<(f64, usize, &FactSession)> = None;
    for s in list.iter().filter(|s| is_race(s)) {
        let times = clean_times(&s.laps);
        if times.len() < REGULAR_MIN_LAPS {
            continue;
        }
        if let Some(c) = consistency(&times) {
            if regular.as_ref().is_none_or(|(best, _, _)| c >= *best) {
                regular = Some((c, times.len(), s));
            }
        }
    }
    if let Some((c, n, s)) = regular {
        out.push(CareerFact {
            session_id: Some(s.session_id),
            timestamp: s.timestamp,
            track: s.track.clone(),
            value: c,
            value2: n as f64,
            ..fact("mostRegular")
        });
    }

    // ── Plus longue série de tours sans incident (toutes séances, dans l'ordre) ──
    // Un tour dont on ne connaît pas l'heure coupe la série : on ne peut pas
    // affirmer qu'il était propre.
    let (mut cur, mut cur_km) = (0i64, 0.0f64);
    let mut best: Option<(i64, f64, &FactSession)> = None;
    for s in &list {
        for i in 0..s.laps.len() {
            match lap_had_incident(&s.laps, i, &s.incidents) {
                Some(false) => {
                    cur += 1;
                    cur_km += s.track_length / 1000.0;
                    if best.as_ref().is_none_or(|(b, _, _)| cur > *b) {
                        best = Some((cur, cur_km, s));
                    }
                }
                _ => {
                    cur = 0;
                    cur_km = 0.0;
                }
            }
        }
    }
    if let Some((n, km, s)) = best.filter(|(n, _, _)| *n >= STREAK_MIN_LAPS) {
        out.push(CareerFact {
            session_id: Some(s.session_id),
            timestamp: s.timestamp,
            track: s.track.clone(),
            value: n as f64,
            value2: km,
            ..fact("cleanStreak")
        });
    }

    // ── Plus belle remontée : pire position en course → arrivée ──
    let mut comeback: Option<(i64, i64, &FactSession)> = None;
    for s in list.iter().filter(|s| is_race(s) && s.finish_status.to_lowercase().contains("finished") && s.position > 0) {
        let Some(worst) = s.laps.iter().map(|l| l.position).filter(|p| *p > 0).max() else { continue };
        let gained = worst - s.position;
        if gained >= COMEBACK_MIN_PLACES && comeback.as_ref().is_none_or(|(w, f, _)| gained >= w - f) {
            comeback = Some((worst, s.position, s));
        }
    }
    if let Some((worst, fin, s)) = comeback {
        out.push(CareerFact {
            session_id: Some(s.session_id),
            timestamp: s.timestamp,
            track: s.track.clone(),
            value: worst as f64,
            value2: fin as f64,
            ..fact("bestComeback")
        });
    }

    // ── Circuit favori et voiture favorite : le plus de tours valides (4 chronos), même
    // périmètre que le Dashboard (§3.4). Le circuit se classait au nombre de séances et
    // les tours sans secteurs comptaient (audit 2026-12-19, S-11).
    let mut tracks: HashMap<&str, (i64, i64)> = HashMap::new();
    let mut cars: HashMap<&str, (i64, i64)> = HashMap::new();
    for s in &list {
        let laps = s.laps.iter().filter(|l| l.is_valid && timed(l).is_some()).count() as i64;
        if !s.track.is_empty() {
            let t = tracks.entry(s.track.as_str()).or_default();
            t.0 += laps;
            t.1 += 1;
        }
        if !s.car.is_empty() {
            let c = cars.entry(s.car.as_str()).or_default();
            c.0 += laps;
            c.1 += 1;
        }
    }
    // Égalité : ordre alphabétique, pour un résultat stable.
    let top = |m: &HashMap<&str, (i64, i64)>| {
        m.iter().max_by(|a, b| a.1.cmp(b.1).then_with(|| b.0.cmp(a.0))).map(|(k, v)| (k.to_string(), *v))
    };
    if let Some((track, (laps, n))) = top(&tracks).filter(|(_, (_, n))| *n >= 2) {
        out.push(CareerFact { track, value: n as f64, value2: laps as f64, ..fact("favoriteTrack") });
    }
    if let Some((car, (laps, n))) = top(&cars).filter(|(_, (laps, _))| *laps > 0) {
        out.push(CareerFact { text: car, value: laps as f64, value2: n as f64, ..fact("favoriteCar") });
    }

    // ── Distance et temps au volant ──
    let (mut km, mut secs) = (0.0f64, 0.0f64);
    for s in &list {
        for t in s.laps.iter().filter_map(timed) {
            km += s.track_length / 1000.0;
            secs += t;
        }
    }
    if km >= 1.0 {
        out.push(CareerFact { value: km, value2: secs / 3600.0, ..fact("distance") });
    }

    // ── Jour le plus chargé (tours chronométrés, jour UTC de la séance) ──
    let mut days: HashMap<i64, i64> = HashMap::new();
    for s in list.iter().filter(|s| s.timestamp > 0) {
        *days.entry(s.timestamp.div_euclid(86_400)).or_default() += s.laps.iter().filter(|l| timed(l).is_some()).count() as i64;
    }
    if let Some((day, n)) = days.into_iter().filter(|(_, n)| *n > 0).max_by(|a, b| a.1.cmp(&b.1).then_with(|| b.0.cmp(&a.0))) {
        out.push(CareerFact { timestamp: day * 86_400 + 43_200, value: n as f64, ..fact("busiestDay") });
    }

    out
}

/// Filtres de la section Saison (mêmes que les courses).
#[derive(Debug, Default, Clone)]
pub struct FactFilter {
    pub from: Option<i64>,
    pub to: Option<i64>,
    /// `Some(true)` = en ligne seulement, `Some(false)` = hors ligne seulement.
    pub online: Option<bool>,
    /// Classe (vide = toutes).
    pub car_class: String,
}

/// Charge les séances du joueur (toutes, filtrées) pour les anecdotes.
pub fn load_fact_sessions(conn: &Connection, f: &FactFilter) -> Result<Vec<FactSession>, AppError> {
    let db = |e: rusqlite::Error| AppError::Database(format!("career facts: {e}"));
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.timestamp, s.session_type, CASE WHEN s.track_course <> '' THEN s.track_course ELSE s.track END,
                    x.track_length, r.unique_car_name, r.position, r.finish_status, r.id, r.driver_name
             FROM sessions s
             JOIN xml_index x ON x.id = s.xml_id
             JOIN results r ON r.session_id = s.id AND r.is_player = 1
             WHERE s.timestamp > 0
               AND (?1 IS NULL OR s.timestamp >= ?1)
               AND (?2 IS NULL OR s.timestamp <= ?2)
               AND (?3 IS NULL OR (s.setting = 'Multiplayer') = ?3)
               AND (?4 = '' OR r.car_class = ?4)
             ORDER BY s.timestamp",
        )
        .map_err(db)?;
    let heads: Vec<(FactSession, i64, String)> = stmt
        .query_map(rusqlite::params![f.from, f.to, f.online, f.car_class], |r| {
            Ok((
                FactSession {
                    session_id: r.get(0)?,
                    timestamp: r.get(1)?,
                    session_type: r.get(2)?,
                    track: r.get(3)?,
                    track_length: r.get::<_, Option<f64>>(4)?.unwrap_or(0.0),
                    car: r.get(5)?,
                    position: r.get(6)?,
                    finish_status: r.get(7)?,
                    laps: Vec::new(),
                    incidents: Vec::new(),
                },
                r.get(8)?,
                r.get(9)?,
            ))
        })
        .map_err(db)?
        .collect::<Result<_, _>>()
        .map_err(db)?;
    let mut laps_q = conn
        .prepare_cached("SELECT lap_num, et, lap_time, position, is_valid, is_pit FROM laps WHERE result_id = ?1 ORDER BY lap_num")
        .map_err(db)?;
    let mut inc_q = conn
        .prepare_cached(
            "SELECT et FROM stream_events WHERE session_id = ?1 AND event_type = 'Incident' AND instr(text, ?2) > 0",
        )
        .map_err(db)?;
    let mut out = Vec::with_capacity(heads.len());
    for (mut s, rid, name) in heads {
        s.laps = laps_q
            .query_map([rid], |r| {
                Ok(FactLap {
                    lap_num: r.get(0)?,
                    et: r.get(1)?,
                    lap_time: r.get(2)?,
                    position: r.get(3)?,
                    is_valid: r.get::<_, i64>(4)? != 0,
                    is_pit: r.get::<_, i64>(5)? != 0,
                })
            })
            .map_err(db)?
            .collect::<Result<_, _>>()
            .map_err(db)?;
        if !name.trim().is_empty() {
            s.incidents = inc_q
                .query_map(rusqlite::params![s.session_id, name.trim()], |r| r.get::<_, f64>(0))
                .map_err(db)?
                .collect::<Result<_, _>>()
                .map_err(db)?;
        }
        out.push(s);
    }
    Ok(out)
}

/// Anecdotes de carrière, sur la période et les filtres de la section Saison.
#[tauri::command(async)]
pub fn get_career_facts(
    from: Option<i64>,
    to: Option<i64>,
    online: Option<bool>,
    car_class: Option<String>,
    db: State<'_, DbState>,
) -> Result<Vec<CareerFact>, AppError> {
    let conn = get_conn(&db)?;
    let f = FactFilter { from, to, online, car_class: car_class.unwrap_or_default() };
    Ok(build_facts(&load_fact_sessions(&conn, &f)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_test_db;

    fn lap(n: i64, et: f64, t: f64, pos: i64) -> FactLap {
        FactLap { lap_num: n, et: Some(et), lap_time: Some(t), position: pos, is_valid: true, is_pit: false }
    }

    fn race(id: i64, ts: i64, track: &str, times: &[f64], positions: &[i64], fin: i64) -> FactSession {
        let mut et = 0.0;
        let laps = times
            .iter()
            .zip(positions)
            .enumerate()
            .map(|(i, (t, p))| {
                let l = lap(i as i64 + 1, et, *t, *p);
                et += t;
                l
            })
            .collect();
        FactSession {
            session_id: id,
            timestamp: ts,
            session_type: "Race".into(),
            track: track.into(),
            track_length: 5000.0,
            car: "Peugeot 9x8".into(),
            position: fin,
            finish_status: "Finished Normally".into(),
            laps,
            incidents: Vec::new(),
        }
    }

    fn get<'a>(f: &'a [CareerFact], kind: &str) -> Option<&'a CareerFact> {
        f.iter().find(|x| x.kind == kind)
    }

    #[test]
    fn consistency_matches_front_formula() {
        assert_eq!(consistency(&[100.0]), None);
        assert!((consistency(&[100.0, 100.0, 100.0]).unwrap() - 100.0).abs() < 1e-9);
        // écart-type 1 (échantillon) sur une moyenne de 100 → 99 %.
        assert!((consistency(&[99.0, 100.0, 101.0]).unwrap() - 99.0).abs() < 1e-9);
    }

    #[test]
    fn most_regular_needs_five_valid_laps_and_skips_lap_one() {
        let steady = race(1, 1000, "Spa", &[140.0, 120.0, 120.1, 120.0, 120.2, 120.1], &[5; 6], 5);
        let shaky = race(2, 2000, "Monza", &[100.0, 100.0, 104.0, 99.0, 103.0, 98.0], &[5; 6], 5);
        let short = race(3, 3000, "Fuji", &[90.0, 90.0, 90.0], &[5; 3], 5);
        let f = build_facts(&[shaky, steady, short]);
        let r = get(&f, "mostRegular").unwrap();
        assert_eq!(r.session_id, Some(1));
        assert_eq!(r.value2, 5.0);
        assert!(r.value > 99.8);
    }

    #[test]
    fn clean_streak_spans_sessions_and_breaks_on_incident_or_unknown() {
        let mut a = race(1, 1000, "Spa", &[100.0; 8], &[3; 8], 3);
        // Incident au tour 3 (ET 250 ∈ [200, 300)) : la série repart du tour 4.
        a.incidents = vec![250.0];
        let b = race(2, 2000, "Spa", &[100.0; 6], &[3; 6], 3);
        let f = build_facts(&[a.clone(), b.clone()]);
        let s = get(&f, "cleanStreak").unwrap();
        assert_eq!(s.value, 11.0); // 5 tours (4→8) + 6 tours
        assert_eq!(s.session_id, Some(2));
        assert!((s.value2 - 55.0).abs() < 1e-9);

        // Un tour sans heure connue coupe la série.
        let mut b2 = b.clone();
        b2.laps[0].et = None;
        b2.laps[0].lap_time = None;
        let f = build_facts(&[a.clone(), b2]);
        assert!(get(&f, "cleanStreak").is_none()); // 5 puis 5 : sous le seuil
    }

    #[test]
    fn best_comeback_uses_worst_lap_position_on_finished_races() {
        let a = race(1, 1000, "Spa", &[100.0; 4], &[8, 12, 9, 6], 6);
        let b = race(2, 2000, "Monza", &[100.0; 4], &[3, 4, 5, 4], 4);
        let mut dnf = race(3, 3000, "Fuji", &[100.0; 4], &[20, 20, 20, 1], 1);
        dnf.finish_status = "DNF".into();
        let f = build_facts(&[a, b, dnf]);
        let c = get(&f, "bestComeback").unwrap();
        assert_eq!((c.session_id, c.value, c.value2), (Some(1), 12.0, 6.0));
    }

    #[test]
    fn clean_times_skip_start_pit_and_slow_laps() {
        // Audit 2026-12-19 (S-3) : même définition que la page de séance.
        let mut laps = vec![lap(1, 0.0, 110.0, 1), lap(2, 110.0, 100.0, 1), lap(3, 210.0, 100.5, 1), lap(4, 310.0, 130.0, 1)];
        laps[3].is_pit = true;
        laps.push(lap(5, 440.0, 120.0, 1)); // > 107 % : écarté
        assert_eq!(clean_times(&laps), vec![100.0, 100.5]);
    }

    #[test]
    fn favourites_distance_and_busiest_day() {
        let a = race(1, 86_400 + 100, "Spa", &[100.0; 3], &[1; 3], 1);
        let mut b = race(2, 86_400 + 5000, "Spa", &[100.0; 2], &[1; 2], 1);
        b.car = "Ferrari 499P".into();
        let c = race(3, 3 * 86_400, "Monza", &[100.0; 4], &[1; 4], 1);
        let f = build_facts(&[a, b, c]);
        let t = get(&f, "favoriteTrack").unwrap();
        assert_eq!((t.track.as_str(), t.value, t.value2), ("Spa", 2.0, 5.0));
        let car = get(&f, "favoriteCar").unwrap();
        assert_eq!((car.text.as_str(), car.value, car.value2), ("Peugeot 9x8", 7.0, 2.0));
        let d = get(&f, "distance").unwrap();
        assert!((d.value - 45.0).abs() < 1e-9);
        assert!((d.value2 - 900.0 / 3600.0).abs() < 1e-9);
        let day = get(&f, "busiestDay").unwrap();
        assert_eq!(day.value, 5.0);
        assert_eq!(day.timestamp.div_euclid(86_400), 1);
    }

    #[test]
    fn empty_history_gives_no_fact() {
        assert!(build_facts(&[]).is_empty());
    }

    #[test]
    fn load_from_db_applies_filters_and_player_incidents() {
        let conn = open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, track_length) VALUES (1, 'a.xml', 'a.xml', 0, 5000), (2, 'b.xml', 'b.xml', 0, 4000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track, track_course, setting)
               VALUES (10, 1, 'Race', 1000, 'Spa', 'Spa GP', 'Multiplayer'), (20, 2, 'Race', 5000, 'Monza', '', 'Race Weekend');
             INSERT INTO results (id, session_id, driver_name, is_player, car_class, unique_car_name, position, finish_status)
               VALUES (100, 10, 'Moi', 1, 'Hyper', 'Peugeot 9x8', 2, 'Finished Normally'),
                      (101, 10, 'Autre', 0, 'Hyper', 'Ferrari 499P', 1, 'Finished Normally'),
                      (200, 20, 'Moi', 1, 'LMGT3', 'BMW M4', 1, 'Finished Normally');
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, et, lap_time, position)
               VALUES (100, 10, 'Moi', 1, 0, 100, 3), (100, 10, 'Moi', 2, 100, 100, 2),
                      (101, 10, 'Autre', 1, 0, 99, 1), (200, 20, 'Moi', 1, 0, 90, 1);
             INSERT INTO stream_events (session_id, event_type, et, text)
               VALUES (10, 'Incident', 150, 'Moi(3) reported contact (12.00) with Immovable'),
                      (10, 'Incident', 50, 'Autre(1) reported contact (12.00) with Immovable');",
        )
        .unwrap();
        let all = load_fact_sessions(&conn, &FactFilter::default()).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].track, "Spa GP");
        assert_eq!(all[1].track, "Monza");
        assert_eq!(all[0].laps.len(), 2);
        assert_eq!(all[0].incidents, vec![150.0]);
        assert!((all[0].track_length - 5000.0).abs() < 1e-9);

        let online = load_fact_sessions(&conn, &FactFilter { online: Some(true), ..Default::default() }).unwrap();
        assert_eq!(online.iter().map(|s| s.session_id).collect::<Vec<_>>(), vec![10]);
        let gt3 = load_fact_sessions(&conn, &FactFilter { car_class: "LMGT3".into(), ..Default::default() }).unwrap();
        assert_eq!(gt3.iter().map(|s| s.session_id).collect::<Vec<_>>(), vec![20]);
        let late = load_fact_sessions(&conn, &FactFilter { from: Some(2000), ..Default::default() }).unwrap();
        assert_eq!(late.iter().map(|s| s.session_id).collect::<Vec<_>>(), vec![20]);
    }
}

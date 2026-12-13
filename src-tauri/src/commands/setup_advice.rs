//! Suivi des conseils de setup : un conseil donné par l'app (assistant, audit IA,
//! Coach IA de setup, bilan au box) est-il suivi par le pilote, et a-t-il aidé ?
//!
//! Au moment du conseil, on note le réglage visé (`SECTION.Clé`, sens de l'index,
//! crans) et **l'empreinte** du setup conseillé (`setup_usage::print_of_file`).
//! Ensuite, sans rien demander au pilote :
//! 1. la première empreinte **nouvelle** roulée après le conseil (jamais vue avant,
//!    même dossier circuit, au moins la moitié des réglages communs : une version
//!    du même setup, fichier réécrit ou copie « V2 ») dit si le réglage a bougé dans
//!    le bon sens, dans le mauvais, ou pas du tout ;
//! 2. dès `MIN_LAPS` tours propres de chaque côté (même circuit, même famille sec /
//!    pluie), la médiane après moins la médiane avant donne le gain.
//!
//! Rien n'est dit à la radio : c'est une lecture d'après coup (fiche setup, Coach IA).
//! Les verdicts ne sont pas stockés : recalculés à chaque lecture, ils suivent les
//! sessions importées depuis.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use super::setup_usage::{self, clean_lap_times, key_of_path, print_of_file, setup_key, shared_part, Settings, SAME_SETUP_FROM, WET_FROM};
use crate::db::{get_conn, DbState};
use crate::error::AppError;

/// Tours propres de chaque côté avant de juger le rythme.
pub const MIN_LAPS: usize = 3;
/// Conseils relus au plus (les plus récents).
const MAX_ADVICE: i64 = 200;

/// Table créée à la demande (pas de migration : donnée annexe, captée par l'app).
fn ensure_table(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS setup_advice (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            given_at       INTEGER NOT NULL,              -- epoch s
            source         TEXT    NOT NULL,              -- assistant / audit / coach / box
            car            TEXT    NOT NULL DEFAULT '',
            circuit        TEXT    NOT NULL DEFAULT '',
            setup_key      TEXT    NOT NULL,              -- chemin sous Settings (setup_usage::setup_key)
            folder         TEXT,                          -- dossier circuit du setup conseillé
            target_folder  TEXT,                          -- dossier où la nouvelle version peut aller
            fingerprint    TEXT    NOT NULL,              -- empreinte du setup au moment du conseil
            param          TEXT    NOT NULL,              -- SECTION.Clé
            dir            INTEGER NOT NULL,              -- +1 / -1 (sens de l'index)
            steps          INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_setup_advice_print ON setup_advice(fingerprint, param);",
    )
    .map_err(|e| AppError::Database(format!("setup_advice table: {e}")))
}

// ─── Logique pure ────────────────────────────────────────────────────────────

/// Un conseil noté.
#[derive(Debug, Clone, PartialEq)]
pub struct Advice {
    pub id: i64,
    pub at: i64,
    pub source: String,
    pub car: String,
    pub circuit: String,
    pub key: String,
    pub folder: Option<String>,
    pub target_folder: Option<String>,
    pub print: String,
    pub param: String,
    pub dir: i64,
    pub steps: i64,
}

/// Un tour noté en piste (`setup_laps`).
#[derive(Debug, Clone, PartialEq)]
pub struct DrivenLap {
    pub id: i64,
    pub at: i64,
    pub key: String,
    pub folder: Option<String>,
    pub track: String,
    pub print: Option<String>,
    pub wet: Option<f64>,
}

/// Sort d'un conseil.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Follow {
    /// Pas encore de nouvelle version roulée.
    Pending,
    /// Le réglage a bougé dans le sens conseillé.
    Followed,
    /// Il a bougé dans l'autre sens.
    Opposite,
    /// Nouvelle version, réglage inchangé.
    Unchanged,
}

/// Le réglage conseillé a-t-il bougé, et dans quel sens ? `None` si le réglage
/// manque d'un côté (pas comparable). Rend aussi les index avant / après.
pub fn follow_of(before: &Settings, after: &Settings, param: &str, dir: i64) -> Option<(Follow, i64, i64)> {
    let b = *before.get(param)?;
    let a = *after.get(param)?;
    let d = a - b;
    let f = if d == 0 {
        Follow::Unchanged
    } else if d.signum() == dir.signum() {
        Follow::Followed
    } else {
        Follow::Opposite
    };
    Some((f, b, a))
}

/// Médiane (`None` si vide).
pub fn median(xs: &[f64]) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    let mut v = xs.to_vec();
    v.sort_by(|a, b| a.total_cmp(b));
    let n = v.len();
    Some(if n % 2 == 1 { v[n / 2] } else { (v[n / 2 - 1] + v[n / 2]) / 2.0 })
}

/// Rythme avant / après : (chrono, sur le mouillé) de chaque côté.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct PaceGain {
    /// Médiane après − médiane avant (s) ; négatif = plus rapide.
    pub gain: Option<f64>,
    pub laps_before: usize,
    pub laps_after: usize,
    pub wet: bool,
}

/// Compare sec avec sec, pluie avec pluie (le sec d'abord) ; `gain` dès
/// `MIN_LAPS` tours de chaque côté. Sinon, les comptes de la famille la plus
/// roulée après le conseil (pour dire combien il en manque).
pub fn pace_gain(before: &[(f64, bool)], after: &[(f64, bool)]) -> PaceGain {
    let pick = |xs: &[(f64, bool)], wet: bool| -> Vec<f64> { xs.iter().filter(|x| x.1 == wet).map(|x| x.0).collect() };
    for wet in [false, true] {
        let (b, a) = (pick(before, wet), pick(after, wet));
        if b.len() >= MIN_LAPS && a.len() >= MIN_LAPS {
            return PaceGain {
                gain: Some(median(&a).unwrap_or(0.0) - median(&b).unwrap_or(0.0)),
                laps_before: b.len(),
                laps_after: a.len(),
                wet,
            };
        }
    }
    let wet = pick(after, true).len() > pick(after, false).len();
    PaceGain { gain: None, laps_before: pick(before, wet).len(), laps_after: pick(after, wet).len(), wet }
}

/// Ce qu'est devenu un conseil.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct AdviceFollow {
    pub id: i64,
    pub given_at: i64,
    pub source: String,
    pub car: String,
    pub circuit: String,
    /// `SECTION.Clé`.
    pub param: String,
    pub dir: i64,
    pub steps: i64,
    pub follow: Follow,
    /// Index du réglage au moment du conseil et dans la nouvelle version.
    pub before: Option<i64>,
    pub after: Option<i64>,
    /// Premier tour de la nouvelle version (epoch s).
    pub changed_at: Option<i64>,
    pub gain: Option<f64>,
    pub laps_before: usize,
    pub laps_after: usize,
    pub wet: bool,
    /// Setups concernés (id courants : setup conseillé et nouvelle version).
    pub setup_ids: Vec<i64>,
    #[serde(skip)]
    pub setup_keys: Vec<String>,
}

fn same_folder(a: Option<&str>, b: Option<&str>) -> bool {
    a.unwrap_or("").trim().eq_ignore_ascii_case(b.unwrap_or("").trim())
}

/// Sort d'un conseil d'après les tours notés (`laps`), les réglages connus par
/// empreinte (`dicts`) et les chronos propres (`clean`, par `setup_laps.id`).
pub fn resolve(adv: &Advice, laps: &[DrivenLap], dicts: &HashMap<String, Settings>, clean: &HashMap<i64, f64>) -> AdviceFollow {
    let mut out = AdviceFollow {
        id: adv.id,
        given_at: adv.at,
        source: adv.source.clone(),
        car: adv.car.clone(),
        circuit: adv.circuit.clone(),
        param: adv.param.clone(),
        dir: adv.dir,
        steps: adv.steps,
        follow: Follow::Pending,
        before: None,
        after: None,
        changed_at: None,
        gain: None,
        laps_before: 0,
        laps_after: 0,
        wet: false,
        setup_ids: vec![],
        setup_keys: vec![adv.key.clone()],
    };
    let Some(base) = dicts.get(&adv.print) else { return out };
    out.before = base.get(&adv.param).copied();
    let in_folder = |l: &DrivenLap| {
        (adv.folder.is_none() && adv.target_folder.is_none())
            || same_folder(l.folder.as_deref(), adv.folder.as_deref())
            || (adv.target_folder.is_some() && same_folder(l.folder.as_deref(), adv.target_folder.as_deref()))
    };
    let mut order: Vec<&DrivenLap> = laps.iter().collect();
    order.sort_by_key(|l| (l.at, l.id));
    let mut first_seen: HashMap<&str, i64> = HashMap::new();
    for l in &order {
        if let Some(p) = &l.print {
            first_seen.entry(p.as_str()).or_insert(l.at);
        }
    }
    // Première version nouvelle de ce setup roulée après le conseil.
    let next = order.iter().find(|l| {
        let Some(p) = &l.print else { return false };
        l.at >= adv.at
            && *p != adv.print
            && first_seen.get(p.as_str()).is_some_and(|t| *t >= adv.at)
            && in_folder(l)
            && dicts.get(p).is_some_and(|s| s.contains_key(&adv.param) && shared_part(base, s) >= SAME_SETUP_FROM)
    });
    let Some(next) = next else { return out };
    let new_print = next.print.clone().unwrap_or_default();
    let Some((follow, b, a)) = follow_of(base, &dicts[&new_print], &adv.param, adv.dir) else { return out };
    out.follow = follow;
    out.before = Some(b);
    out.after = Some(a);
    out.changed_at = Some(next.at);
    let track = next.track.clone();
    let side = |print: &str, need_folder: bool| -> Vec<(f64, bool)> {
        order
            .iter()
            .filter(|l| l.print.as_deref() == Some(print) && l.track == track && (!need_folder || in_folder(l)))
            .filter_map(|l| clean.get(&l.id).map(|t| (*t, l.wet.is_some_and(|w| w >= WET_FROM))))
            .collect()
    };
    let pace = pace_gain(&side(&adv.print, true), &side(&new_print, false));
    out.gain = pace.gain;
    out.laps_before = pace.laps_before;
    out.laps_after = pace.laps_after;
    out.wet = pace.wet;
    let mut keys: Vec<String> = vec![adv.key.clone()];
    for l in &order {
        if l.print.as_deref() == Some(new_print.as_str()) && !keys.contains(&l.key) {
            keys.push(l.key.clone());
        }
    }
    out.setup_keys = keys;
    out
}

/// Un conseil tel que l'app le donne : réglage, sens de l'index, crans.
#[derive(Debug, Clone, Deserialize)]
pub struct AdviceItem {
    pub param: String,
    pub dir: i64,
    pub steps: Option<i64>,
}

/// Note des conseils sur un setup (`svm_path` : son fichier, lu tout de suite pour
/// figer son empreinte). Même setup, même contenu, même réglage : le conseil le plus
/// récent remplace l'ancien. Rend le nombre de conseils notés (0 : fichier illisible
/// ou hors du dossier `Settings`).
#[allow(clippy::too_many_arguments)]
pub fn record(
    conn: &Connection,
    svm_path: &str,
    car: &str,
    circuit: &str,
    target_folder: Option<&str>,
    source: &str,
    items: &[AdviceItem],
    at: i64,
) -> Result<usize, AppError> {
    ensure_table(conn)?;
    let Some(key) = key_of_path(svm_path) else { return Ok(0) };
    let Some((print, settings)) = print_of_file(Path::new(svm_path)) else { return Ok(0) };
    let json = serde_json::to_string(&settings).unwrap_or_else(|_| "{}".into());
    conn.execute(
        "INSERT OR IGNORE INTO setup_prints (fingerprint, settings, first_seen) VALUES (?1, ?2, ?3)",
        params![print, json, at],
    )
    .map_err(|e| AppError::Database(format!("setup_prints insert: {e}")))?;
    let folder = key.rsplit_once('\\').map(|(d, _)| d.to_string());
    let mut n = 0;
    for it in items {
        if it.dir == 0 || !settings.contains_key(&it.param) {
            continue;
        }
        let steps = it.steps.unwrap_or(1).abs().max(1);
        let dir = it.dir.signum();
        let updated = conn
            .execute(
                "UPDATE setup_advice SET given_at = ?1, source = ?2, dir = ?3, steps = ?4, target_folder = ?5
                 WHERE setup_key = ?6 AND fingerprint = ?7 AND param = ?8",
                params![at, source, dir, steps, target_folder, key, print, it.param],
            )
            .map_err(|e| AppError::Database(format!("setup_advice update: {e}")))?;
        if updated == 0 {
            conn.execute(
                "INSERT INTO setup_advice (given_at, source, car, circuit, setup_key, folder, target_folder, fingerprint, param, dir, steps)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![at, source, car, circuit, key, folder, target_folder, print, it.param, dir, steps],
            )
            .map_err(|e| AppError::Database(format!("setup_advice insert: {e}")))?;
        }
        n += 1;
    }
    Ok(n)
}

/// Sort des conseils notés, du plus récent au plus ancien.
pub fn follow_all(conn: &Connection) -> Result<Vec<AdviceFollow>, AppError> {
    ensure_table(conn)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, given_at, source, car, circuit, setup_key, folder, target_folder, fingerprint, param, dir, steps
             FROM setup_advice ORDER BY given_at DESC, id DESC LIMIT ?1",
        )
        .map_err(|e| AppError::Database(format!("setup_advice prepare: {e}")))?;
    let advice: Vec<Advice> = stmt
        .query_map(params![MAX_ADVICE], |r| {
            Ok(Advice {
                id: r.get(0)?,
                at: r.get(1)?,
                source: r.get(2)?,
                car: r.get(3)?,
                circuit: r.get(4)?,
                key: r.get(5)?,
                folder: r.get(6)?,
                target_folder: r.get(7)?,
                print: r.get(8)?,
                param: r.get(9)?,
                dir: r.get(10)?,
                steps: r.get(11)?,
            })
        })
        .map_err(|e| AppError::Database(format!("setup_advice: {e}")))?
        .flatten()
        .collect();
    if advice.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn
        .prepare("SELECT id, recorded_at, setup_folder, setup_file, track, fingerprint, wet FROM setup_laps WHERE fingerprint IS NOT NULL")
        .map_err(|e| AppError::Database(format!("advice laps prepare: {e}")))?;
    let laps: Vec<DrivenLap> = stmt
        .query_map([], |r| {
            let folder: Option<String> = r.get(2)?;
            let file: String = r.get(3)?;
            Ok(DrivenLap {
                id: r.get(0)?,
                at: r.get(1)?,
                key: setup_key(folder.as_deref(), &file),
                folder,
                track: r.get(4)?,
                print: r.get(5)?,
                wet: r.get(6)?,
            })
        })
        .map_err(|e| AppError::Database(format!("advice laps: {e}")))?
        .flatten()
        .collect();
    let mut stmt = conn
        .prepare("SELECT fingerprint, settings FROM setup_prints")
        .map_err(|e| AppError::Database(format!("advice prints prepare: {e}")))?;
    let dicts: HashMap<String, Settings> = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| AppError::Database(format!("advice prints: {e}")))?
        .flatten()
        .filter_map(|(fp, json)| Some((fp, serde_json::from_str(&json).ok()?)))
        .collect();
    let clean = if laps.is_empty() { HashMap::new() } else { clean_lap_times(conn)? };
    let mut stmt = conn
        .prepare("SELECT id, svm_path FROM setups")
        .map_err(|e| AppError::Database(format!("advice setups prepare: {e}")))?;
    let ids: HashMap<String, i64> = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| AppError::Database(format!("advice setups: {e}")))?
        .flatten()
        .filter_map(|(id, p)| Some((key_of_path(&p)?, id)))
        .collect();
    Ok(advice
        .iter()
        .map(|a| {
            let mut f = resolve(a, &laps, &dicts, &clean);
            let mut seen = HashSet::new();
            f.setup_ids = f.setup_keys.iter().filter_map(|k| ids.get(k).copied()).filter(|id| seen.insert(*id)).collect();
            f
        })
        .collect())
}

// ─── Commandes ───────────────────────────────────────────────────────────────

/// Note les conseils donnés sur un setup (fichier `svm_path`).
#[tauri::command]
pub async fn record_setup_advice(
    svm_path: String,
    car: String,
    circuit: String,
    target_folder: Option<String>,
    source: String,
    items: Vec<AdviceItem>,
    db: State<'_, DbState>,
) -> Result<usize, AppError> {
    let conn = get_conn(&db)?;
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    record(&conn, &svm_path, &car, &circuit, target_folder.as_deref(), &source, &items, at)
}

/// Sort des conseils de setup notés (suivi, sens, gain).
#[tauri::command]
pub async fn get_setup_advice_follow(db: State<'_, DbState>) -> Result<Vec<AdviceFollow>, AppError> {
    let conn = get_conn(&db)?;
    follow_all(&conn)
}

// ─── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use setup_usage::fingerprint;

    fn s(pairs: &[(&str, i64)]) -> Settings {
        pairs.iter().map(|(k, v)| (k.to_string(), *v)).collect()
    }

    #[test]
    fn direction_of_the_change() {
        let b = s(&[("REARWING.RWSetting", 7), ("FRONTLEFT.CamberSetting", 10)]);
        let up = s(&[("REARWING.RWSetting", 9), ("FRONTLEFT.CamberSetting", 10)]);
        let down = s(&[("REARWING.RWSetting", 5), ("FRONTLEFT.CamberSetting", 10)]);
        assert_eq!(follow_of(&b, &up, "REARWING.RWSetting", 1), Some((Follow::Followed, 7, 9)));
        assert_eq!(follow_of(&b, &down, "REARWING.RWSetting", 1), Some((Follow::Opposite, 7, 5)));
        assert_eq!(follow_of(&b, &down, "REARWING.RWSetting", -1), Some((Follow::Followed, 7, 5)));
        assert_eq!(follow_of(&b, &up, "FRONTLEFT.CamberSetting", -1), Some((Follow::Unchanged, 10, 10)));
        assert_eq!(follow_of(&b, &up, "REARWING.Absent", 1), None);
    }

    #[test]
    fn median_and_gain_dry_with_dry() {
        assert_eq!(median(&[3.0, 1.0, 2.0]), Some(2.0));
        assert_eq!(median(&[4.0, 1.0, 2.0, 3.0]), Some(2.5));
        assert_eq!(median(&[]), None);
        let before = [(101.0, false), (100.5, false), (102.0, false), (95.0, true)];
        let after = [(100.2, false), (100.0, false), (100.4, false), (100.3, false), (96.0, true)];
        let g = pace_gain(&before, &after);
        // 100,25 − 101,0
        assert!((g.gain.unwrap() + 0.75).abs() < 1e-9);
        assert_eq!((g.laps_before, g.laps_after, g.wet), (3, 4, false));
    }

    #[test]
    fn gain_needs_three_clean_laps_each_side() {
        let before = [(101.0, false), (100.5, false), (102.0, false)];
        let after = [(100.0, false), (100.4, false)];
        let g = pace_gain(&before, &after);
        assert_eq!(g.gain, None);
        assert_eq!((g.laps_before, g.laps_after), (3, 2));
        // Pluie de chaque côté : comparée entre elles quand le sec manque.
        let wb = [(110.0, true), (111.0, true), (112.0, true)];
        let wa = [(109.0, true), (109.5, true), (110.0, true), (99.0, false)];
        let g = pace_gain(&wb, &wa);
        assert!(g.wet);
        assert!((g.gain.unwrap() + 1.5).abs() < 1e-9);
    }

    fn lap(id: i64, at: i64, print: &str, folder: &str, file: &str) -> DrivenLap {
        DrivenLap { id, at, key: setup_key(Some(folder), file), folder: Some(folder.into()), track: "Spa".into(), print: Some(print.into()), wet: Some(0.0) }
    }

    fn adv(at: i64, param: &str, dir: i64) -> Advice {
        Advice {
            id: 1,
            at,
            source: "assistant".into(),
            car: "Lexus".into(),
            circuit: "Spa".into(),
            key: setup_key(Some("Spa"), "Base"),
            folder: Some("Spa".into()),
            target_folder: None,
            print: "A".into(),
            param: param.into(),
            dir,
            steps: 2,
        }
    }

    fn dicts() -> HashMap<String, Settings> {
        let common: Vec<(String, i64)> = (0..6).map(|i| (format!("X.K{i}"), i)).collect();
        let mk = |rw: i64, extra: i64| {
            let mut d: Settings = common.iter().cloned().collect();
            d.insert("REARWING.RWSetting".into(), rw);
            d.insert("X.Extra".into(), extra);
            d
        };
        HashMap::from([
            ("A".to_string(), mk(7, 0)),
            ("B".to_string(), mk(5, 0)),
            ("OLD".to_string(), mk(3, 9)),
            ("OTHER".to_string(), s(&[("REARWING.RWSetting", 1), ("Y.Z", 4)])),
        ])
    }

    #[test]
    fn new_version_after_advice_gives_the_verdict_and_the_gain() {
        let laps = vec![
            lap(1, 100, "OLD", "Spa", "Base"),
            lap(2, 500, "A", "Spa", "Base"),
            lap(3, 510, "A", "Spa", "Base"),
            lap(4, 520, "A", "Spa", "Base"),
            // Conseil à 1000. Une ancienne version reprise ne compte pas, un autre setup non plus.
            lap(5, 1100, "OLD", "Spa", "Base"),
            lap(6, 1150, "OTHER", "Spa", "Autre"),
            lap(7, 1200, "B", "Spa", "Base V2"),
            lap(8, 1210, "B", "Spa", "Base V2"),
            lap(9, 1220, "B", "Spa", "Base V2"),
        ];
        let clean: HashMap<i64, f64> =
            HashMap::from([(2, 101.0), (3, 100.8), (4, 101.2), (7, 100.6), (8, 100.5), (9, 100.4), (5, 90.0)]);
        let f = resolve(&adv(1000, "REARWING.RWSetting", -1), &laps, &dicts(), &clean);
        assert_eq!(f.follow, Follow::Followed);
        assert_eq!((f.before, f.after, f.changed_at), (Some(7), Some(5), Some(1200)));
        assert!((f.gain.unwrap() + 0.5).abs() < 1e-9);
        assert_eq!((f.laps_before, f.laps_after), (3, 3));
        assert_eq!(f.setup_keys, vec!["spa\\base".to_string(), "spa\\base v2".to_string()]);

        let f = resolve(&adv(1000, "REARWING.RWSetting", 1), &laps, &dicts(), &clean);
        assert_eq!(f.follow, Follow::Opposite);
        let f = resolve(&adv(1000, "X.Extra", 1), &laps, &dicts(), &clean);
        assert_eq!(f.follow, Follow::Unchanged);
    }

    #[test]
    fn no_new_version_yet_is_pending() {
        let laps = vec![lap(2, 500, "A", "Spa", "Base"), lap(3, 1500, "A", "Spa", "Base"), lap(4, 1600, "B", "Monza", "Base")];
        let f = resolve(&adv(1000, "REARWING.RWSetting", -1), &laps, &dicts(), &HashMap::new());
        assert_eq!(f.follow, Follow::Pending);
        assert_eq!(f.before, Some(7));
        assert_eq!(f.gain, None);
    }

    #[test]
    fn record_then_follow_from_db() {
        let dir = std::env::temp_dir().join(format!("lmu-advice-{}", std::process::id())).join("Settings").join("Spa");
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Base.svm");
        std::fs::write(&path, "[REARWING]\nRWSetting=7//P7\n[FRONTLEFT]\nCamberSetting=10//-2.0\nPressureSetting=4//140\n").unwrap();
        let conn = crate::db::open_test_db();
        let p = path.to_string_lossy().to_string();
        let items = vec![
            AdviceItem { param: "REARWING.RWSetting".into(), dir: -1, steps: Some(2) },
            AdviceItem { param: "NOPE.Absent".into(), dir: 1, steps: None },
        ];
        assert_eq!(record(&conn, &p, "Lexus", "Spa", None, "audit", &items, 1000).unwrap(), 1);
        // Même conseil redonné : remplacé, pas doublé.
        assert_eq!(record(&conn, &p, "Lexus", "Spa", None, "assistant", &items, 1100).unwrap(), 1);
        let n: i64 = conn.query_row("SELECT COUNT(*) FROM setup_advice", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);

        let (a, _) = print_of_file(&path).unwrap();
        let after = s(&[("REARWING.RWSetting", 5), ("FRONTLEFT.CamberSetting", 10), ("FRONTLEFT.PressureSetting", 4)]);
        let b = fingerprint(&after);
        conn.execute("INSERT INTO setup_prints (fingerprint, settings, first_seen) VALUES (?1, ?2, 0)", params![b, serde_json::to_string(&after).unwrap()])
            .unwrap();
        conn.execute(
            "INSERT INTO setup_laps (recorded_at, track, lap_num, lap_time, setup_name, setup_folder, setup_file, car, fingerprint) VALUES
             (900, 'Spa', 1, 100.0, 'x', 'Spa', 'Base', 'Lexus', ?1), (1200, 'Spa', 2, 99.0, 'x', 'Spa', 'Base', 'Lexus', ?2)",
            params![a, b],
        )
        .unwrap();
        conn.execute("INSERT INTO setups (id, car, circuit, name, svm_path) VALUES (3, 'Lexus', 'Spa', 'Base.svm', ?1)", params![p]).unwrap();
        let all = follow_all(&conn).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].follow, Follow::Followed);
        assert_eq!(all[0].source, "assistant");
        assert_eq!((all[0].before, all[0].after), (Some(7), Some(5)));
        assert_eq!(all[0].setup_ids, vec![3]);
        // Pas de session importée : rien ne dit que les tours sont propres.
        assert_eq!(all[0].gain, None);
        let _ = std::fs::remove_dir_all(dir.parent().unwrap().parent().unwrap());
    }
}

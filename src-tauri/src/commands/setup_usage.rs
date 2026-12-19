//! Setup réellement roulé — quel `.svm` était chargé dans la voiture à chaque tour.
//!
//! En piste, le pont REST lit `garage/summary` (`activeSetup`, `unsavedChanges`).
//! À chaque tour bouclé par le joueur, on note **le tour** (numéro, chrono) et **le
//! setup chargé** dans `setup_laps`. Les sessions arrivent plus tard (XML des
//! résultats) : leurs tours sont reconnus par **empreinte**, comme le lien
//! télémétrie — même chrono à 2 ms près, numéro de tour à ±1, dans la fenêtre de
//! temps de la session. Une session sans aucun chrono reconnu n'est jamais
//! rattachée « au plus proche ».
//!
//! Les ids de `setups` et de `sessions` changent à chaque rescan : rien n'est
//! clé sur eux. Un setup se reconnaît par son chemin (`<dossier>\<fichier>.svm`
//! sous `Settings`) **et son contenu**, une session par ses tours.
//!
//! Contenu : à chaque tour noté, le fichier chargé est relu (en cache tant que sa
//! date et sa taille ne bougent pas) et ses réglages ajustables donnent une
//! **empreinte** (`setup_laps.fingerprint`, réglages dans `setup_prints`). Même
//! chemin, autre empreinte : nouvelle **version** du même setup si au moins la
//! moitié des réglages sont communs, sinon autre setup (refonte). Autre chemin,
//! même empreinte (même voiture, même dossier) : le même setup renommé, son
//! historique suit. Un tour sans empreinte (noté avant, fichier introuvable,
//! setup intégré au jeu) reste rattaché à son chemin, comme avant.
//!
//! Le lien de référence `setups.linked_session_id` n'est **rempli que s'il est
//! vide** (meilleure session roulée avec ce setup) : un choix du pilote n'est
//! jamais remplacé, et un lien qu'il a retiré n'est pas reposé
//! (`setup_link_cleared`). Réglage coupé, le scan ne lie plus rien.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::live::{self, LiveData};
use super::lmu_rest::{self, Freshness, LoadedSetup};
use super::setups::{decode_svm_bytes, parse_svm, SvmFile};
use crate::db::{config_get, get_conn, DbState};
use crate::error::AppError;

/// Écart toléré entre deux chronos identiques (XML au 1/10 000 s, flottant 32 bits).
const SAME_TIME_S: f64 = 0.002;
/// Fenêtre autour du `timestamp` de la session (début de l'évènement).
const BEFORE_S: i64 = 10 * 60;
const AFTER_S: i64 = 8 * 3600;
/// Délai avant de lire le chrono d'un tour qui vient de se terminer (le jeu met à
/// jour le compteur de tours et le dernier chrono dans la même trame, en principe).
const LAP_SETTLE: Duration = Duration::from_millis(1200);
/// Âge max d'un setup lu dans le jeu pour l'attribuer à un tour (lu toutes les 5 s
/// en piste ; un setup ne change qu'au garage).
const MAX_SETUP_AGE_MS: u64 = 20_000;

/// Consommateur Rust du flux live : garde la lecture active quand aucune page
/// ne l'écoute (le setup est reconnu même page Live fermée).
pub const CONSUMER: &str = "setup-watch";
static HELD: AtomicBool = AtomicBool::new(false);

/// Applique le réglage « Reconnaître le setup chargé » (démarrage et bascule).
pub fn apply_tracking(app: &AppHandle, on: bool) {
    lmu_rest::set_setup_tracking(on);
    if on {
        if !HELD.swap(true, Ordering::SeqCst) && live::acquire(app, CONSUMER).is_err() {
            HELD.store(false, Ordering::SeqCst);
        }
    } else if HELD.swap(false, Ordering::SeqCst) {
        live::release_window(CONSUMER);
    }
}

// ─── Enregistrement (boucle live) ────────────────────────────────────────────

/// Tour en attente de son chrono.
struct PendingLap {
    lap_num: i32,
    at: Instant,
    setup: LoadedSetup,
}

/// Suit le compteur de tours du joueur dans la boucle live.
#[derive(Default)]
pub struct LapRecorder {
    session_key: String,
    last_laps: Option<i32>,
    pending: Option<PendingLap>,
}

/// Setup chargé, s'il vient d'être lu dans le jeu.
fn recent_setup(d: &LiveData) -> Option<LoadedSetup> {
    let f = &d.rest.as_ref()?.setup;
    let recent = matches!(f.state, Freshness::Fresh)
        || (matches!(f.state, Freshness::Stale) && f.age_ms.is_some_and(|a| a <= MAX_SETUP_AGE_MS));
    if recent {
        f.data.clone()
    } else {
        None
    }
}

impl LapRecorder {
    /// Appelé à chaque trame : note un tour quand le compteur du joueur avance.
    pub fn observe(&mut self, app: &AppHandle, d: &LiveData) {
        if !lmu_rest::setup_tracking() || d.diag.replay || d.paused {
            return;
        }
        let (Some(s), Some(p)) = (d.session.as_ref(), d.player.as_ref()) else {
            return;
        };
        let key = format!("{}|{}", s.track, s.session);
        if key != self.session_key {
            self.session_key = key;
            self.last_laps = None;
            self.pending = None;
        }
        if let Some(pl) = &self.pending {
            if pl.at.elapsed() >= LAP_SETTLE {
                let pl = self.pending.take().expect("pending");
                let time = (p.last_lap_time > 0.0).then_some(p.last_lap_time as f64);
                let wet = d.weather.as_ref().map(|w| w.path_wetness_avg as f64).filter(|w| w.is_finite());
                let _ = insert_lap(app, &s.track, s.session, pl.lap_num, time, wet, &pl.setup);
            }
        }
        let laps = p.total_laps;
        match self.last_laps {
            Some(prev) if laps > prev => {
                // Un tour vient de se terminer (le numéro du tour bouclé = compteur).
                if let Some(setup) = recent_setup(d) {
                    self.pending = Some(PendingLap { lap_num: laps, at: Instant::now(), setup });
                }
            }
            Some(prev) if laps < prev => self.pending = None, // nouvelle séance, retour garage
            _ => {}
        }
        self.last_laps = Some(laps);
    }
}

fn now_epoch() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn insert_lap(
    app: &AppHandle,
    track: &str,
    session: i32,
    lap_num: i32,
    lap_time: Option<f64>,
    wet: Option<f64>,
    setup: &LoadedSetup,
) -> Result<(), AppError> {
    let db = app.state::<DbState>();
    // Fichier relu ici, une fois par tour (et seulement s'il a changé depuis).
    let print = config_get(&db, "lmu_path")?
        .filter(|p| !p.trim().is_empty())
        .and_then(|lmu| loaded_svm_path(&lmu, setup.folder.as_deref(), &setup.file))
        .and_then(|p| print_of_file(&p));
    let at = now_epoch();
    let conn = get_conn(&db)?;
    if let Some((fp, settings)) = &print {
        let json = serde_json::to_string(settings).unwrap_or_else(|_| "{}".into());
        conn.execute(
            "INSERT OR IGNORE INTO setup_prints (fingerprint, settings, first_seen) VALUES (?1, ?2, ?3)",
            params![fp, json, at],
        )
        .map_err(|e| AppError::Database(format!("setup_prints insert: {e}")))?;
    }
    conn.execute(
        "INSERT INTO setup_laps (recorded_at, track, session_kind, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved, car, wet, fingerprint)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            at,
            track,
            session,
            lap_num,
            lap_time,
            setup.name,
            setup.folder,
            setup.file,
            setup.unsaved.map(i32::from),
            setup.car,
            wet,
            print.as_ref().map(|p| &p.0),
        ],
    )
    .map_err(|e| AppError::Database(format!("setup_laps insert: {e}")))?;
    Ok(())
}

// ─── Empreinte des réglages ──────────────────────────────────────────────────

/// Réglages ajustables d'un setup : `SECTION.Clé` → index du cran.
pub type Settings = BTreeMap<String, i64>;

/// Part commune à partir de laquelle un contenu changé reste le même setup (version).
pub const SAME_SETUP_FROM: f64 = 0.5;

/// Réglage figé sur cette voiture, dans toutes les langues du jeu (même liste que
/// `FIXED` de `src/lib/setupNotches.ts`).
fn is_fixed(comment: &str) -> bool {
    matches!(
        comment.trim().to_lowercase().as_str(),
        "n/a"
            | "non-adjustable"
            | "fixed"
            | "nicht einstellbar"
            | "non réglable"
            | "non reglable"
            | "no ajustable"
            | "non regolabile"
            | "nao ajustavel"
            | "não ajustável"
    )
}

/// Réglages de course et non de voiture : carburant, énergie virtuelle, arrêts, symétrie.
fn is_excluded(key: &str) -> bool {
    let k = key.trim().to_ascii_lowercase();
    matches!(k.as_str(), "fuelsetting" | "fuelcapacitysetting" | "virtualenergysetting" | "symmetric")
        || k.starts_with("numpitstops")
        || k.starts_with("pitstop")
}

/// Réglages ajustables d'un `.svm` (valeur entière, hors réglages figés et exclus).
pub fn settings_of(svm: &SvmFile) -> Settings {
    let mut out = Settings::new();
    for sec in &svm.sections {
        for p in &sec.params {
            if is_excluded(&p.key) || p.comment.as_deref().is_some_and(is_fixed) {
                continue;
            }
            if let Ok(v) = p.value.trim().parse::<i64>() {
                out.insert(format!("{}.{}", sec.name.trim(), p.key.trim()), v);
            }
        }
    }
    out
}

/// Empreinte stable des réglages (SHA-256 des lignes `clé=index` triées, 32 hex).
pub fn fingerprint(settings: &Settings) -> String {
    let mut text = String::new();
    for (k, v) in settings {
        text.push_str(k);
        text.push('=');
        text.push_str(&v.to_string());
        text.push('\n');
    }
    let d = ring::digest::digest(&ring::digest::SHA256, text.as_bytes());
    d.as_ref()[..16].iter().map(|b| format!("{b:02x}")).collect()
}

/// Réglages égaux ÷ réunion des clés (1 pour deux setups sans réglage).
pub fn shared_part(a: &Settings, b: &Settings) -> f64 {
    let keys: HashSet<&String> = a.keys().chain(b.keys()).collect();
    if keys.is_empty() {
        return 1.0;
    }
    let same = keys.iter().filter(|k| a.get(**k).is_some_and(|v| b.get(**k) == Some(v))).count();
    same as f64 / keys.len() as f64
}

/// Fichier du setup chargé sous `<LMU>\UserData\player\Settings`.
fn loaded_svm_path(lmu_path: &str, folder: Option<&str>, file: &str) -> Option<PathBuf> {
    let file = file.trim();
    if file.is_empty() {
        return None;
    }
    let mut p = PathBuf::from(lmu_path).join("UserData").join("player").join("Settings");
    if let Some(d) = folder.map(str::trim).filter(|d| !d.is_empty()) {
        p.push(d);
    }
    p.push(if file.to_ascii_lowercase().ends_with(".svm") { file.to_string() } else { format!("{file}.svm") });
    Some(p)
}

/// Empreinte lue, gardée tant que le fichier garde sa date et sa taille.
struct CachedPrint {
    modified: SystemTime,
    len: u64,
    print: Option<(String, Settings)>,
}

static PRINTS: Mutex<Option<HashMap<PathBuf, CachedPrint>>> = Mutex::new(None);

/// Empreinte et réglages d'un fichier `.svm` (`None` : absent, illisible ou sans réglage).
pub fn print_of_file(path: &Path) -> Option<(String, Settings)> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let len = meta.len();
    if let Ok(cache) = PRINTS.lock() {
        if let Some(c) = cache.as_ref().and_then(|m| m.get(path)) {
            if c.modified == modified && c.len == len {
                return c.print.clone();
            }
        }
    }
    // Illisible (écriture en cours, verrou du jeu) : rien en cache, relu au tour suivant.
    let bytes = std::fs::read(path).ok()?;
    let (text, _) = decode_svm_bytes(&bytes);
    let print = parse_svm(&text)
        .ok()
        .map(|svm| settings_of(&svm))
        .filter(|s| !s.is_empty())
        .map(|s| (fingerprint(&s), s));
    if let Ok(mut cache) = PRINTS.lock() {
        cache.get_or_insert_with(HashMap::new).insert(path.to_path_buf(), CachedPrint { modified, len, print: print.clone() });
    }
    print
}

// ─── Reconnaissance des tours (pur) ──────────────────────────────────────────

/// Un tour noté en piste.
#[derive(Debug, Clone, PartialEq)]
pub struct LapUse {
    /// `setup_laps.id`.
    pub id: i64,
    pub lap_num: i64,
    pub lap_time: Option<f64>,
    /// Clé du setup : `dossier\fichier` en minuscules (`fichier` seul sans dossier).
    pub key: String,
    pub folder: Option<String>,
    pub file: String,
    pub unsaved: Option<bool>,
    /// Humidité moyenne de la trajectoire à la fin du tour (0-1), si connue.
    pub wet: Option<f64>,
}

/// Clé normalisée d'un setup (dossier + fichier, sans `.svm`, minuscules).
pub fn setup_key(folder: Option<&str>, file: &str) -> String {
    let f = file.trim().trim_end_matches(".svm").trim_end_matches(".SVM").to_lowercase();
    match folder.map(str::trim).filter(|x| !x.is_empty()) {
        Some(d) => format!("{}\\{}", d.to_lowercase(), f),
        None => f,
    }
}

/// Clé d'un setup en base depuis son chemin : les deux derniers segments sous
/// `Settings` (`…\Settings\Spa\Base.svm` → `spa\base`), un seul s'il est à la racine.
pub fn key_of_path(svm_path: &str) -> Option<String> {
    let norm = svm_path.replace('/', "\\");
    let parts: Vec<&str> = norm.split('\\').filter(|p| !p.is_empty()).collect();
    let i = parts.iter().rposition(|p| p.eq_ignore_ascii_case("settings"))?;
    match &parts[i + 1..] {
        [file] => Some(setup_key(None, file)),
        [folder, file] => Some(setup_key(Some(folder), file)),
        _ => None,
    }
}

/// Tours du joueur (numéro XML, chrono ou `None` si annulé) → index du tour noté
/// qui lui correspond. Vide si aucun chrono n'est reconnu à l'identique : la session
/// n'est pas celle de ces tours.
pub fn match_laps(xml: &[(i64, Option<f64>)], uses: &[LapUse]) -> HashMap<i64, usize> {
    let mut out = HashMap::new();
    let mut taken = vec![false; uses.len()];
    let mut offsets: HashMap<i64, usize> = HashMap::new();
    // 1. Chronos identiques (numéro à ±1 : le premier tour n'est pas compté pareil partout).
    for (xi, (num, time)) in xml.iter().enumerate() {
        let Some(t) = time else { continue };
        let hit = uses.iter().enumerate().find(|(ui, u)| {
            !taken[*ui] && (u.lap_num - num).abs() <= 1 && u.lap_time.is_some_and(|ut| (ut - t).abs() <= SAME_TIME_S)
        });
        if let Some((ui, u)) = hit {
            taken[ui] = true;
            out.insert(xml[xi].0, ui);
            *offsets.entry(num - u.lap_num).or_insert(0) += 1;
        }
    }
    let Some((&offset, _)) = offsets.iter().max_by_key(|(o, n)| (**n, -(o.abs()))) else {
        return HashMap::new();
    };
    // 2. Tours sans chrono commun (annulés, chrono absent) : même numéro décalé.
    for (num, time) in xml {
        if out.contains_key(num) {
            continue;
        }
        let hit = uses.iter().enumerate().find(|(ui, u)| {
            !taken[*ui]
                && u.lap_num + offset == *num
                && match (time, u.lap_time) {
                    (Some(t), Some(ut)) => (ut - t).abs() <= SAME_TIME_S,
                    _ => true,
                }
        });
        if let Some((ui, _)) = hit {
            taken[ui] = true;
            out.insert(*num, ui);
        }
    }
    out
}

// ─── Versions et renommages (pur) ────────────────────────────────────────────

/// Un tour noté, pour retrouver son setup par chemin et contenu.
#[derive(Debug, Clone, PartialEq)]
pub struct PrintedLap {
    pub id: i64,
    pub at: i64,
    /// Clé du chemin (`setup_key`).
    pub key: String,
    pub folder: Option<String>,
    pub car: Option<String>,
    pub print: Option<String>,
}

/// Un setup suivi dans le temps : ses versions (empreinte, premier tour), la
/// dernière roulée étant la version courante.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Lineage {
    pub versions: Vec<(Option<String>, i64)>,
    pub current: usize,
    /// Premier tour de la version courante depuis qu'elle l'est redevenue (retour à
    /// une version antérieure : date du retour, pas de sa première apparition).
    pub current_since: i64,
}

/// Setups suivis : chaque tour → (setup, version) ; chaque chemin → son setup actuel.
#[derive(Debug, Default)]
pub struct Lineages {
    pub list: Vec<Lineage>,
    pub of_lap: HashMap<i64, (usize, usize)>,
    pub of_key: HashMap<String, usize>,
}

impl Lineages {
    fn create(&mut self, print: Option<String>, at: i64) -> (usize, usize) {
        self.list.push(Lineage { versions: vec![(print, at)], current: 0, current_since: at });
        (self.list.len() - 1, 0)
    }
}

/// Rattache chaque tour (dans l'ordre chronologique) à un setup et à une version :
/// - même chemin, même contenu (ou contenu encore inconnu) : même version ;
/// - contenu déjà vu pour cette voiture dans ce dossier : ce setup-là (fichier
///   renommé ou copié, retour à une version précédente) ;
/// - même chemin, contenu changé : nouvelle version si la part commune atteint
///   `SAME_SETUP_FROM` (ou si l'un des contenus est inconnu), sinon autre setup.
pub fn resolve_lineages(laps: &[PrintedLap], dicts: &HashMap<String, Settings>) -> Lineages {
    let mut out = Lineages::default();
    let mut by_print: HashMap<(String, String, String), (usize, usize)> = HashMap::new();
    let mut order: Vec<&PrintedLap> = laps.iter().collect();
    order.sort_by_key(|l| (l.at, l.id));
    for lap in order {
        let cur = out.of_key.get(&lap.key).copied();
        let Some(fp) = &lap.print else {
            // Pas de contenu connu : le chemin décide, comme avant.
            let place = match cur {
                Some(l) => (l, out.list[l].current),
                None => out.create(None, lap.at),
            };
            out.of_key.insert(lap.key.clone(), place.0);
            out.of_lap.insert(lap.id, place);
            continue;
        };
        let pk = (
            lap.car.clone().unwrap_or_default().to_lowercase(),
            lap.folder.clone().unwrap_or_default().trim().to_lowercase(),
            fp.clone(),
        );
        let same_path = cur.and_then(|l| {
            let v = out.list[l].current;
            match &out.list[l].versions[v].0 {
                None => {
                    out.list[l].versions[v].0 = Some(fp.clone());
                    Some((l, v))
                }
                Some(x) if x == fp => Some((l, v)),
                Some(_) => None,
            }
        });
        let place = if let Some(p) = same_path {
            p
        } else if let Some(&(l, v)) = by_print.get(&pk) {
            if out.list[l].current != v {
                out.list[l].current = v;
                out.list[l].current_since = lap.at;
            }
            (l, v)
        } else if let Some(l) = cur {
            let old = out.list[l].versions[out.list[l].current].0.clone().unwrap_or_default();
            let share = match (dicts.get(&old), dicts.get(fp)) {
                (Some(a), Some(b)) => shared_part(a, b),
                _ => 1.0,
            };
            if share >= SAME_SETUP_FROM {
                out.list[l].versions.push((Some(fp.clone()), lap.at));
                let v = out.list[l].versions.len() - 1;
                out.list[l].current = v;
                out.list[l].current_since = lap.at;
                (l, v)
            } else {
                out.create(Some(fp.clone()), lap.at)
            }
        } else {
            out.create(Some(fp.clone()), lap.at)
        };
        by_print.insert(pk, place);
        out.of_key.insert(lap.key.clone(), place.0);
        out.of_lap.insert(lap.id, place);
    }
    out
}

/// Tous les tours notés et les réglages connus, rattachés à leurs setups.
fn lineages(conn: &Connection) -> Result<Lineages, AppError> {
    let mut stmt = conn
        .prepare("SELECT id, recorded_at, setup_folder, setup_file, car, fingerprint FROM setup_laps")
        .map_err(|e| AppError::Database(format!("lineages prepare: {e}")))?;
    let laps: Vec<PrintedLap> = stmt
        .query_map([], |r| {
            let folder: Option<String> = r.get(2)?;
            let file: String = r.get(3)?;
            Ok(PrintedLap {
                id: r.get(0)?,
                at: r.get(1)?,
                key: setup_key(folder.as_deref(), &file),
                folder,
                car: r.get(4)?,
                print: r.get(5)?,
            })
        })
        .map_err(|e| AppError::Database(format!("lineages: {e}")))?
        .flatten()
        .collect();
    let mut stmt = conn
        .prepare("SELECT fingerprint, settings FROM setup_prints")
        .map_err(|e| AppError::Database(format!("setup_prints prepare: {e}")))?;
    let dicts: HashMap<String, Settings> = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| AppError::Database(format!("setup_prints: {e}")))?
        .flatten()
        .filter_map(|(fp, json)| Some((fp, serde_json::from_str(&json).ok()?)))
        .collect();
    Ok(resolve_lineages(&laps, &dicts))
}

// ─── Lecture en base ─────────────────────────────────────────────────────────

fn uses_between(conn: &Connection, from: i64, to: i64) -> Result<Vec<LapUse>, AppError> {
    let mut stmt = conn
        .prepare(
            "SELECT lap_num, lap_time, setup_folder, setup_file, unsaved, wet, id
             FROM setup_laps WHERE recorded_at BETWEEN ?1 AND ?2 ORDER BY recorded_at, id",
        )
        .map_err(|e| AppError::Database(format!("setup_laps prepare: {e}")))?;
    let rows = stmt
        .query_map(params![from, to], |r| {
            let folder: Option<String> = r.get(2)?;
            let file: String = r.get(3)?;
            Ok(LapUse {
                id: r.get(6)?,
                lap_num: r.get(0)?,
                lap_time: r.get(1)?,
                key: setup_key(folder.as_deref(), &file),
                folder,
                file,
                unsaved: r.get::<_, Option<i32>>(4)?.map(|v| v != 0),
                wet: r.get(5)?,
            })
        })
        .map_err(|e| AppError::Database(format!("setup_laps query: {e}")))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("setup_laps collect: {e}")))
}

/// Un tour du joueur dans le XML des résultats.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct XmlLap {
    pub num: i64,
    /// Chrono, `None` si annulé (`--.----`).
    pub time: Option<f64>,
    pub valid: bool,
    /// Durées des trois secteurs (0 si absentes).
    pub sectors: [f64; 3],
    /// Tour passé par les stands.
    pub pit: bool,
}

impl XmlLap {
    /// Tour complet et propre : chrono, trois secteurs, non invalidé par le jeu (règle du
    /// meilleur tour, §3.2).
    pub fn clean(&self) -> bool {
        self.valid && self.time.is_some() && self.sectors.iter().all(|s| *s > 0.0)
    }

    /// Tour qui dit le rythme : propre, hors stands et hors tour 1. Le tour de stand et le
    /// départ comptaient dans le rythme avant / après un conseil, et un gain réel de 0,2 s
    /// pouvait ressortir à +7,8 s (audit 2026-12-19, S-6 ; même règle que `community.rs`).
    pub fn pace(&self) -> bool {
        self.clean() && !self.pit && self.num > 1
    }
}

type XmlLaps = Vec<XmlLap>;
/// Setup en base : (id, nom, voiture, circuit, session liée).
type KnownSetup = (i64, String, String, String, Option<i64>);

/// Tours du joueur d'une session et son horodatage.
fn player_laps(conn: &Connection, session_id: i64) -> Result<(i64, XmlLaps), AppError> {
    let ts: i64 = conn
        .query_row("SELECT timestamp FROM sessions WHERE id = ?1", params![session_id], |r| r.get(0))
        .map_err(|e| AppError::Database(format!("setup usage session: {e}")))?;
    let mut stmt = conn
        .prepare(
            "SELECT l.lap_num, l.lap_time, l.is_valid, l.s1, l.s2, l.s3, l.is_pit FROM laps l JOIN results r ON r.id = l.result_id
             WHERE l.session_id = ?1 AND r.is_player = 1 ORDER BY l.lap_num",
        )
        .map_err(|e| AppError::Database(format!("setup usage laps prepare: {e}")))?;
    let laps = stmt
        .query_map(params![session_id], |r| {
            let t: Option<f64> = r.get(1)?;
            let sec = |i: usize| -> rusqlite::Result<f64> { Ok(r.get::<_, Option<f64>>(i)?.unwrap_or(0.0)) };
            Ok(XmlLap {
                num: r.get(0)?,
                time: t.filter(|x| *x > 0.0),
                valid: r.get::<_, i64>(2)? != 0,
                sectors: [sec(3)?, sec(4)?, sec(5)?],
                pit: r.get::<_, i64>(6)? != 0,
            })
        })
        .map_err(|e| AppError::Database(format!("setup usage laps: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("setup usage laps collect: {e}")))?;
    Ok((ts, laps))
}

/// Setups en base : clé → (id, nom, voiture, circuit, session liée).
fn setups_by_key(conn: &Connection) -> Result<HashMap<String, KnownSetup>, AppError> {
    let mut stmt = conn
        .prepare("SELECT id, svm_path, name, car, circuit, linked_session_id FROM setups")
        .map_err(|e| AppError::Database(format!("setups by key prepare: {e}")))?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, Option<i64>>(5)?,
            ))
        })
        .map_err(|e| AppError::Database(format!("setups by key: {e}")))?;
    let mut out = HashMap::new();
    for row in rows.flatten() {
        if let Some(k) = key_of_path(&row.1) {
            out.insert(k, (row.0, row.2, row.3, row.4, row.5));
        }
    }
    Ok(out)
}

/// Un setup roulé pendant une session.
#[derive(Debug, Clone, Serialize)]
pub struct SessionSetupUse {
    /// `activeSetup` du jeu : dossier du circuit (absent pour un setup intégré au jeu).
    pub folder: Option<String>,
    pub file: String,
    /// Setup en base correspondant (son fichier existe encore), sinon `None`.
    pub setup_id: Option<i64>,
    pub car: Option<String>,
    pub circuit: Option<String>,
    /// Ce setup est déjà la session de référence d'un autre lien (`linked_session_id`).
    pub linked_session_id: Option<i64>,
    /// Tours de la session (numéros XML) roulés avec ce setup.
    pub laps: Vec<i64>,
    pub best_lap: Option<f64>,
    /// Au moins un tour roulé avec des réglages non enregistrés dans le fichier.
    pub unsaved: bool,
}

/// Setups roulés pendant une session (tours reconnus), le plus utilisé d'abord.
pub fn usage_for_session(conn: &Connection, session_id: i64) -> Result<Vec<SessionSetupUse>, AppError> {
    let (ts, xml) = player_laps(conn, session_id)?;
    if xml.is_empty() {
        return Ok(vec![]);
    }
    let uses = uses_between(conn, ts - BEFORE_S, ts + AFTER_S)?;
    let pairs: Vec<(i64, Option<f64>)> = xml.iter().map(|l| (l.num, l.time)).collect();
    let matched = match_laps(&pairs, &uses);
    if matched.is_empty() {
        return Ok(vec![]);
    }
    // Meilleur tour : tours valides seulement (un tour coupé plus rapide n'est pas une référence).
    let times: HashMap<i64, Option<f64>> = xml.iter().map(|l| (l.num, l.time.filter(|_| l.valid))).collect();
    let known = setups_by_key(conn)?;
    let mut by_key: HashMap<String, SessionSetupUse> = HashMap::new();
    let mut nums: Vec<(&i64, &usize)> = matched.iter().collect();
    nums.sort();
    for (num, ui) in nums {
        let u = &uses[*ui];
        let e = by_key.entry(u.key.clone()).or_insert_with(|| {
            let s = known.get(&u.key);
            SessionSetupUse {
                folder: u.folder.clone(),
                file: u.file.clone(),
                setup_id: s.map(|x| x.0),
                car: s.map(|x| x.2.clone()),
                circuit: s.map(|x| x.3.clone()),
                linked_session_id: s.and_then(|x| x.4),
                laps: vec![],
                best_lap: None,
                unsaved: false,
            }
        });
        e.laps.push(*num);
        e.unsaved |= u.unsaved == Some(true);
        if let Some(Some(t)) = times.get(num) {
            e.best_lap = Some(e.best_lap.map_or(*t, |b: f64| b.min(*t)));
        }
    }
    let mut out: Vec<SessionSetupUse> = by_key.into_values().collect();
    out.sort_by(|a, b| b.laps.len().cmp(&a.laps.len()).then(a.file.cmp(&b.file)));
    Ok(out)
}

/// Une session roulée avec un setup.
#[derive(Debug, Clone, Serialize)]
pub struct SetupSessionUse {
    pub session_id: i64,
    pub session_type: String,
    pub track: String,
    pub timestamp: i64,
    /// Tours roulés avec ce setup dans la session.
    pub laps: usize,
    pub best_lap: Option<f64>,
    pub unsaved: bool,
}

/// Sessions où ce setup (clé) a roulé, la plus récente d'abord : toutes ses
/// versions, et ses anciens noms s'il a été renommé.
pub fn sessions_for_key(conn: &Connection, key: &str) -> Result<Vec<SetupSessionUse>, AppError> {
    let lin = lineages(conn)?;
    sessions_in(conn, &lin, key)
}

fn sessions_in(conn: &Connection, lin: &Lineages, key: &str) -> Result<Vec<SetupSessionUse>, AppError> {
    let Some(&target) = lin.of_key.get(key) else {
        return Ok(vec![]);
    };
    let ids: HashSet<i64> = lin.of_lap.iter().filter(|(_, (l, _))| *l == target).map(|(id, _)| *id).collect();
    let mut stmt = conn
        .prepare("SELECT id, recorded_at FROM setup_laps ORDER BY recorded_at")
        .map_err(|e| AppError::Database(format!("setup sessions prepare: {e}")))?;
    let stamps: Vec<i64> = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
        .map_err(|e| AppError::Database(format!("setup sessions: {e}")))?
        .flatten()
        .filter(|(id, _)| ids.contains(id))
        .map(|(_, t)| t)
        .collect();
    let (Some(first), Some(last)) = (stamps.first(), stamps.last()) else {
        return Ok(vec![]);
    };
    let mut stmt = conn
        .prepare(
            "SELECT id, session_type, track, timestamp FROM sessions
             WHERE timestamp BETWEEN ?1 AND ?2 ORDER BY timestamp DESC",
        )
        .map_err(|e| AppError::Database(format!("setup sessions list prepare: {e}")))?;
    let sessions: Vec<(i64, String, String, i64)> = stmt
        .query_map(params![first - AFTER_S, last + BEFORE_S], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .map_err(|e| AppError::Database(format!("setup sessions list: {e}")))?
        .flatten()
        .collect();
    let mut out = vec![];
    for (id, session_type, track, timestamp) in sessions {
        // Seulement les sessions où l'on a un tour noté dans la fenêtre.
        if !stamps.iter().any(|t| (timestamp - BEFORE_S..=timestamp + AFTER_S).contains(t)) {
            continue;
        }
        let (ts, xml) = player_laps(conn, id)?;
        if xml.is_empty() {
            continue;
        }
        let uses = uses_between(conn, ts - BEFORE_S, ts + AFTER_S)?;
        let pairs: Vec<(i64, Option<f64>)> = xml.iter().map(|l| (l.num, l.time)).collect();
        let matched = match_laps(&pairs, &uses);
        let (mut laps, mut best, mut unsaved) = (0usize, None::<f64>, false);
        for l in &xml {
            let Some(ui) = matched.get(&l.num) else { continue };
            let u = &uses[*ui];
            if !ids.contains(&u.id) {
                continue;
            }
            laps += 1;
            unsaved |= u.unsaved == Some(true);
            // Meilleur tour : tours valides seulement.
            if let Some(t) = l.time.filter(|_| l.valid) {
                best = Some(best.map_or(t, |b| b.min(t)));
            }
        }
        if laps > 0 {
            out.push(SetupSessionUse {
                session_id: id,
                session_type,
                track,
                timestamp,
                laps,
                best_lap: best,
                unsaved,
            });
        }
    }
    Ok(out)
}

/// Remplit le lien de référence des setups qui n'en ont pas : la session roulée
/// avec ce setup qui a son meilleur tour (sinon le plus de tours). Ne remplace
/// jamais un lien posé et ne repose pas un lien retiré par le pilote.
pub fn autolink(conn: &Connection) -> Result<usize, AppError> {
    // Chaque chemin roulé, avec l'historique de son setup (versions, anciens noms).
    let lin = lineages(conn)?;
    if lin.of_key.is_empty() {
        return Ok(0);
    }
    let known = setups_by_key(conn)?;
    let cleared: HashSet<String> = conn
        .prepare("SELECT setup_key FROM setup_link_cleared")
        .map_err(|e| AppError::Database(format!("autolink cleared prepare: {e}")))?
        .query_map([], |r| r.get(0))
        .map_err(|e| AppError::Database(format!("autolink cleared: {e}")))?
        .flatten()
        .collect();
    let mut keys: Vec<&String> = lin.of_key.keys().collect();
    keys.sort();
    let mut n = 0;
    for key in keys {
        if cleared.contains(key) {
            continue;
        }
        let Some((id, ..)) = known.get(key).filter(|s| s.4.is_none()) else { continue };
        let sessions = sessions_in(conn, &lin, key)?;
        let best = sessions.iter().min_by(|a, b| match (a.best_lap, b.best_lap) {
            (Some(x), Some(y)) => x.total_cmp(&y),
            (Some(_), None) => std::cmp::Ordering::Less,
            (None, Some(_)) => std::cmp::Ordering::Greater,
            (None, None) => b.laps.cmp(&a.laps),
        });
        if let Some(s) = best {
            conn.execute(
                "UPDATE setups SET linked_session_id = ?1 WHERE id = ?2 AND linked_session_id IS NULL",
                params![s.session_id, id],
            )
            .map_err(|e| AppError::Database(format!("autolink update: {e}")))?;
            n += 1;
        }
    }
    Ok(n)
}

/// Lien de référence choisi par le pilote. Un retrait (`None`) est retenu pour ce
/// fichier, un nouveau lien efface ce souvenir.
pub fn set_reference_session(conn: &Connection, setup_id: i64, session_id: Option<i64>) -> Result<(), AppError> {
    conn.execute(
        "UPDATE setups SET linked_session_id = ?1 WHERE id = ?2",
        params![session_id, setup_id],
    )
    .map_err(|e| AppError::Database(format!("set_setup_linked_session: {e}")))?;
    let path: Option<String> = conn
        .query_row("SELECT svm_path FROM setups WHERE id = ?1", params![setup_id], |r| r.get(0))
        .ok();
    let Some(key) = path.as_deref().and_then(key_of_path) else {
        return Ok(());
    };
    let sql = if session_id.is_none() {
        "INSERT OR IGNORE INTO setup_link_cleared (setup_key) VALUES (?1)"
    } else {
        "DELETE FROM setup_link_cleared WHERE setup_key = ?1"
    };
    conn.execute(sql, params![key])
        .map_err(|e| AppError::Database(format!("setup_link_cleared: {e}")))?;
    Ok(())
}

// ─── Chiffres par setup ──────────────────────────────────────────────────────

/// Humidité de trajectoire au-delà de laquelle un tour compte « sur le mouillé ».
pub const WET_FROM: f64 = 0.15;

/// Ce qu'un setup a roulé (tours reconnus dans les sessions importées).
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct SetupStats {
    pub setup_id: i64,
    /// Tours reconnus (tous).
    pub laps: usize,
    /// Tours complets et propres (chrono, trois secteurs, non invalidés par le jeu).
    pub clean_laps: usize,
    pub dry_laps: usize,
    pub wet_laps: usize,
    pub race_laps: usize,
    pub quali_laps: usize,
    pub practice_laps: usize,
    /// Tours roulés avec des réglages non enregistrés dans le fichier.
    pub unsaved_laps: usize,
    pub sessions: usize,
    /// Meilleur tour propre et ses secteurs.
    pub best_lap: Option<f64>,
    pub best_sectors: Option<[f64; 3]>,
    pub best_session_id: Option<i64>,
    /// Dernier tour noté avec ce setup (epoch s), session importée ou non.
    pub last_driven: Option<i64>,
    /// Version courante (1 = contenu d'origine) : les chiffres ci-dessus sont les siens.
    pub version: usize,
    /// Nombre de versions connues du setup (contenus successifs du fichier).
    pub versions: usize,
    /// Depuis quand la version courante est en place (epoch s) : son premier tour,
    /// ou le premier tour du retour si l'on est revenu à une version antérieure.
    pub version_since: Option<i64>,
    /// Toutes versions confondues (anciens noms compris).
    pub all_laps: usize,
    pub all_best_lap: Option<f64>,
    /// Détail par version, seulement quand le setup en a plusieurs (vide sinon).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub versions_detail: Vec<VersionStats>,
}

/// Ce qu'une version d'un setup a roulé.
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct VersionStats {
    /// Numéro (1 = contenu d'origine).
    pub version: usize,
    /// Première apparition de la version (epoch s), même si l'on y est revenu depuis.
    pub since: i64,
    /// Dernier tour noté avec cette version (epoch s).
    pub last_driven: Option<i64>,
    /// Tours reconnus dans les sessions importées.
    pub laps: usize,
    pub dry_laps: usize,
    pub wet_laps: usize,
    pub best_lap: Option<f64>,
    /// Version en place.
    pub current: bool,
}

/// Famille de session : `race`, `quali` ou `practice` (essais, warm-up…).
pub fn session_family(session_type: &str) -> &'static str {
    let s = session_type.to_ascii_lowercase();
    if s.starts_with("race") {
        "race"
    } else if s.starts_with("qual") {
        "quali"
    } else {
        "practice"
    }
}

/// Ajoute un tour reconnu aux chiffres d'un setup.
pub fn add_lap(st: &mut SetupStats, lap: &XmlLap, u: &LapUse, family: &str, session_id: i64) {
    st.laps += 1;
    match u.wet {
        Some(w) if w >= WET_FROM => st.wet_laps += 1,
        Some(_) => st.dry_laps += 1,
        None => {}
    }
    match family {
        "race" => st.race_laps += 1,
        "quali" => st.quali_laps += 1,
        _ => st.practice_laps += 1,
    }
    if u.unsaved == Some(true) {
        st.unsaved_laps += 1;
    }
    if lap.clean() {
        st.clean_laps += 1;
        let t = lap.time.unwrap_or(f64::MAX);
        if st.best_lap.is_none_or(|b| t < b) {
            st.best_lap = Some(t);
            st.best_sectors = Some(lap.sectors);
            st.best_session_id = Some(session_id);
        }
    }
}

/// Chiffres de tous les setups qui ont roulé : clé du setup → chiffres de sa
/// version courante (sans `setup_id`), avec le total toutes versions.
pub fn stats_by_key(conn: &Connection) -> Result<HashMap<String, SetupStats>, AppError> {
    let lin = lineages(conn)?;
    if lin.of_key.is_empty() {
        return Ok(HashMap::new());
    }
    let mut by_version: HashMap<(usize, usize), SetupStats> = HashMap::new();
    let mut by_setup: HashMap<usize, SetupStats> = HashMap::new();
    // Dernier passage, même sans session importée.
    let mut stmt = conn
        .prepare("SELECT id, recorded_at FROM setup_laps")
        .map_err(|e| AppError::Database(format!("stats last prepare: {e}")))?;
    let stamps: Vec<(i64, i64)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| AppError::Database(format!("stats last: {e}")))?
        .flatten()
        .collect();
    for (id, t) in stamps {
        let Some(&(l, v)) = lin.of_lap.get(&id) else { continue };
        for e in [by_version.entry((l, v)).or_default(), by_setup.entry(l).or_default()] {
            e.last_driven = Some(e.last_driven.map_or(t, |x| x.max(t)));
        }
    }
    // Sessions dont la fenêtre contient au moins un tour noté.
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.session_type FROM sessions s WHERE EXISTS (
               SELECT 1 FROM setup_laps l WHERE l.recorded_at BETWEEN s.timestamp - ?1 AND s.timestamp + ?2)",
        )
        .map_err(|e| AppError::Database(format!("stats sessions prepare: {e}")))?;
    let sessions: Vec<(i64, String)> = stmt
        .query_map(params![BEFORE_S, AFTER_S], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| AppError::Database(format!("stats sessions: {e}")))?
        .flatten()
        .collect();
    for (id, session_type) in sessions {
        let (ts, xml) = player_laps(conn, id)?;
        if xml.is_empty() {
            continue;
        }
        let uses = uses_between(conn, ts - BEFORE_S, ts + AFTER_S)?;
        let pairs: Vec<(i64, Option<f64>)> = xml.iter().map(|l| (l.num, l.time)).collect();
        let matched = match_laps(&pairs, &uses);
        let family = session_family(&session_type);
        let mut seen_versions: HashSet<(usize, usize)> = HashSet::new();
        let mut seen_setups: HashSet<usize> = HashSet::new();
        for lap in &xml {
            let Some(ui) = matched.get(&lap.num) else { continue };
            let u = &uses[*ui];
            let Some(&(l, v)) = lin.of_lap.get(&u.id) else { continue };
            let st = by_version.entry((l, v)).or_default();
            add_lap(st, lap, u, family, id);
            if seen_versions.insert((l, v)) {
                st.sessions += 1;
            }
            let all = by_setup.entry(l).or_default();
            add_lap(all, lap, u, family, id);
            if seen_setups.insert(l) {
                all.sessions += 1;
            }
        }
    }
    let mut out = HashMap::new();
    for (key, &l) in &lin.of_key {
        let setup = &lin.list[l];
        let v = setup.current;
        let mut st = by_version.get(&(l, v)).cloned().unwrap_or_default();
        st.version = v + 1;
        st.versions = setup.versions.len();
        st.version_since = Some(setup.current_since);
        if let Some(all) = by_setup.get(&l) {
            st.all_laps = all.laps;
            st.all_best_lap = all.best_lap;
        }
        if setup.versions.len() > 1 {
            st.versions_detail = setup
                .versions
                .iter()
                .enumerate()
                .map(|(i, (_, since))| {
                    let vs = by_version.get(&(l, i));
                    VersionStats {
                        version: i + 1,
                        since: *since,
                        last_driven: vs.and_then(|x| x.last_driven),
                        laps: vs.map_or(0, |x| x.laps),
                        dry_laps: vs.map_or(0, |x| x.dry_laps),
                        wet_laps: vs.map_or(0, |x| x.wet_laps),
                        best_lap: vs.and_then(|x| x.best_lap),
                        current: i == v,
                    }
                })
                .collect();
        }
        out.insert(key.clone(), st);
    }
    Ok(out)
}

/// Chiffres des setups en base qui ont roulé (`setup_id` = id courant).
pub fn stats_for_setups(conn: &Connection) -> Result<Vec<SetupStats>, AppError> {
    let by_key = stats_by_key(conn)?;
    if by_key.is_empty() {
        return Ok(vec![]);
    }
    let known = setups_by_key(conn)?;
    Ok(by_key
        .into_iter()
        .filter_map(|(k, mut st)| {
            st.setup_id = known.get(&k)?.0;
            Some(st)
        })
        .collect())
}

/// Chrono des tours notés reconnus **propres** dans les sessions importées
/// (`setup_laps.id` → chrono). Un tour noté sans session importée n'y est pas :
/// sans le XML, rien ne dit qu'il est propre (`setup_advice.rs`).
pub fn clean_lap_times(conn: &Connection) -> Result<HashMap<i64, f64>, AppError> {
    let mut out = HashMap::new();
    let mut stmt = conn
        .prepare(
            "SELECT s.id FROM sessions s WHERE EXISTS (
               SELECT 1 FROM setup_laps l WHERE l.recorded_at BETWEEN s.timestamp - ?1 AND s.timestamp + ?2)",
        )
        .map_err(|e| AppError::Database(format!("clean laps sessions prepare: {e}")))?;
    let sessions: Vec<i64> = stmt
        .query_map(params![BEFORE_S, AFTER_S], |r| r.get(0))
        .map_err(|e| AppError::Database(format!("clean laps sessions: {e}")))?
        .flatten()
        .collect();
    for id in sessions {
        let (ts, xml) = player_laps(conn, id)?;
        if xml.is_empty() {
            continue;
        }
        let uses = uses_between(conn, ts - BEFORE_S, ts + AFTER_S)?;
        let pairs: Vec<(i64, Option<f64>)> = xml.iter().map(|l| (l.num, l.time)).collect();
        let matched = match_laps(&pairs, &uses);
        for lap in &xml {
            let (Some(ui), Some(t)) = (matched.get(&lap.num), lap.time) else { continue };
            if lap.pace() {
                out.insert(uses[*ui].id, t);
            }
        }
    }
    Ok(out)
}

// ─── Commandes ───────────────────────────────────────────────────────────────

/// Ce que chaque setup a roulé (setup chargé reconnu en piste).
#[tauri::command]
pub async fn get_setups_stats(db: State<'_, DbState>) -> Result<Vec<SetupStats>, AppError> {
    let conn = get_conn(&db)?;
    stats_for_setups(&conn)
}

/// Setups roulés pendant une session (reconnus en piste), avec leurs tours.
#[tauri::command]
pub async fn get_session_setup_usage(session_id: i64, db: State<'_, DbState>) -> Result<Vec<SessionSetupUse>, AppError> {
    let conn = get_conn(&db)?;
    usage_for_session(&conn, session_id)
}

/// Sessions roulées avec un setup (reconnues en piste).
#[tauri::command]
pub async fn get_setup_session_usage(setup_id: i64, db: State<'_, DbState>) -> Result<Vec<SetupSessionUse>, AppError> {
    let conn = get_conn(&db)?;
    let path: Option<String> = conn
        .query_row("SELECT svm_path FROM setups WHERE id = ?1", params![setup_id], |r| r.get(0))
        .ok();
    let Some(key) = path.as_deref().and_then(key_of_path) else {
        return Ok(vec![]);
    };
    sessions_for_key(&conn, &key)
}

/// Réglage « Reconnaître le setup chargé » appliqué à chaud.
#[tauri::command]
pub fn set_loaded_setup_tracking(app: AppHandle, enabled: bool, db: State<'_, DbState>) -> Result<(), AppError> {
    crate::db::config_set(&db, lmu_rest::CONFIG_SETUP_TRACKING, if enabled { "1" } else { "0" })?;
    apply_tracking(&app, enabled);
    Ok(())
}

// ─── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn u(num: i64, time: Option<f64>, key: &str) -> LapUse {
        LapUse { id: num, lap_num: num, lap_time: time, key: key.into(), folder: None, file: key.into(), unsaved: None, wet: None }
    }

    #[test]
    fn keys_from_game_name_and_path() {
        assert_eq!(setup_key(Some("Spa"), "Ma Base V3"), "spa\\ma base v3");
        assert_eq!(setup_key(None, "GT3_Balanced.svm"), "gt3_balanced");
        assert_eq!(
            key_of_path(r"C:\Steam\steamapps\common\Le Mans Ultimate\UserData\player\Settings\Spa\Ma Base V3.svm").as_deref(),
            Some("spa\\ma base v3")
        );
        assert_eq!(key_of_path("D:/LMU/UserData/player/Settings/Racine.svm").as_deref(), Some("racine"));
        assert_eq!(key_of_path(r"C:\x\Base.svm"), None);
    }

    #[test]
    fn laps_matched_by_time_then_number() {
        let xml = vec![(1, Some(130.512)), (2, Some(101.250)), (3, None), (4, Some(100.900)), (5, Some(99.0))];
        let uses = vec![
            u(1, Some(130.5121), "a"),
            u(2, Some(101.2502), "a"),
            u(3, Some(140.0), "a"), // annulé dans le XML : reconnu par son numéro
            u(4, Some(100.9), "b"),
        ];
        let m = match_laps(&xml, &uses);
        assert_eq!(m.get(&1), Some(&0));
        assert_eq!(m.get(&2), Some(&1));
        assert_eq!(m.get(&3), Some(&2));
        assert_eq!(m.get(&4), Some(&3));
        assert_eq!(m.get(&5), None); // pas noté en piste (page fermée, réglage coupé…)
    }

    #[test]
    fn no_time_in_common_means_another_session() {
        let xml = vec![(1, Some(100.0)), (2, Some(101.0)), (3, None)];
        let uses = vec![u(1, Some(98.0), "a"), u(2, Some(99.5), "a"), u(3, None, "a")];
        assert!(match_laps(&xml, &uses).is_empty());
    }

    #[test]
    fn pace_laps_skip_start_and_pit() {
        // Audit 2026-12-19 (S-6) : ni tour 1 ni tour de stand dans le rythme avant / après.
        let l = |num, pit| XmlLap { num, time: Some(100.0), valid: true, sectors: [30.0, 30.0, 40.0], pit };
        assert!(l(2, false).pace());
        assert!(!l(1, false).pace() && l(1, false).clean(), "tour 1 : propre mais pas un rythme");
        assert!(!l(5, true).pace(), "tour de stand");
    }

    #[test]
    fn lap_numbers_shifted_by_one() {
        // Le jeu compte le tour de sortie différemment : décalage d'un tour partout.
        let xml = vec![(2, Some(105.0)), (3, None), (4, Some(103.0))];
        let uses = vec![u(1, Some(105.0), "a"), u(2, None, "a"), u(3, Some(103.0), "a")];
        let m = match_laps(&xml, &uses);
        assert_eq!((m.get(&2), m.get(&3), m.get(&4)), (Some(&0), Some(&1), Some(&2)));
    }

    #[test]
    fn stats_count_clean_laps_weather_and_session_kind() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000), (2, 'b.xml', 'b.xml', 0, 5000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Practice1', 1000, 'Spa'), (8, 2, 'Qualify', 5000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1), (2, 8, 'Moi', 1);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, is_valid, s1, s2, s3) VALUES
               (1, 7, 'Moi', 1, 140.0, 1, 50.0, 50.0, 40.0),
               (1, 7, 'Moi', 2, 136.0, 0, 48.0, 48.0, 40.0),
               (1, 7, 'Moi', 3, 138.0, 1, 49.0, 49.0, 40.0),
               (2, 8, 'Moi', 1, 137.0, 1, NULL, NULL, NULL),
               (2, 8, 'Moi', 2, 137.5, 1, 48.5, 49.0, 40.0);
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (3, 'Lexus', 'Spa', 'Base.svm', 'C:/LMU/UserData/player/Settings/Spa/Base.svm');
             INSERT INTO setup_laps (recorded_at, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved, wet) VALUES
               (1200, 1, 140.0, 'x', 'Spa', 'Base', 0, 0.02),
               (1340, 2, 136.0, 'x', 'Spa', 'Base', 1, 0.02),
               (1480, 3, 138.0, 'x', 'Spa', 'Base', 0, 0.30),
               (5200, 1, 137.0, 'x', 'Spa', 'Base', 0, NULL),
               (5340, 2, 137.5, 'x', 'Spa', 'Base', 0, 0.0);",
        )
        .unwrap();
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!(st.len(), 1);
        let s = &st[0];
        assert_eq!((s.setup_id, s.laps, s.clean_laps, s.sessions), (3, 5, 3, 2));
        assert_eq!((s.dry_laps, s.wet_laps), (3, 1)); // un tour sans humidité connue
        assert_eq!((s.practice_laps, s.quali_laps, s.race_laps, s.unsaved_laps), (3, 2, 0, 1));
        // 136.0 invalidé par le jeu, 137.0 sans secteurs : le meilleur propre est 137.5.
        assert_eq!((s.best_lap, s.best_session_id), (Some(137.5), Some(8)));
        assert_eq!(s.best_sectors, Some([48.5, 49.0, 40.0]));
        assert_eq!(s.last_driven, Some(5340));
        assert_eq!(session_family("Race"), "race");
        assert_eq!(session_family("Warmup"), "practice");
    }

    #[test]
    fn usage_and_autolink_from_db() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Practice1', 1000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1), (2, 7, 'IA', 0);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time) VALUES
               (1, 7, 'Moi', 1, 140.0), (1, 7, 'Moi', 2, 138.25), (1, 7, 'Moi', 3, 137.5), (2, 7, 'IA', 2, 138.25);
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (3, 'Lexus', 'Spa', 'Base.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Base.svm'),
               (4, 'Lexus', 'Spa', 'Pluie.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Pluie.svm');
             INSERT INTO setup_laps (recorded_at, track, session_kind, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved) VALUES
               (1200, 'Spa', 0, 1, 140.0, 'Spa\\Base', 'Spa', 'Base', 0),
               (1340, 'Spa', 0, 2, 138.25, 'Spa\\Base', 'Spa', 'Base', 1),
               (1600, 'Spa', 0, 3, 137.5, 'Spa\\Pluie', 'Spa', 'Pluie', 0);",
        )
        .unwrap();
        let u = usage_for_session(&conn, 7).unwrap();
        assert_eq!(u.len(), 2);
        assert_eq!((u[0].setup_id, u[0].laps.clone(), u[0].best_lap, u[0].unsaved), (Some(3), vec![1, 2], Some(138.25), true));
        assert_eq!((u[1].setup_id, u[1].laps.clone()), (Some(4), vec![3]));
        let s = sessions_for_key(&conn, "spa\\base").unwrap();
        assert_eq!((s.len(), s[0].session_id, s[0].laps), (1, 7, 2));
        // Un lien posé par le pilote n'est jamais remplacé.
        conn.execute("UPDATE setups SET linked_session_id = 99 WHERE id = 4", []).unwrap();
        assert_eq!(autolink(&conn).unwrap(), 1);
        let linked: Vec<Option<i64>> = conn
            .prepare("SELECT linked_session_id FROM setups ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .flatten()
            .collect();
        assert_eq!(linked, vec![Some(7), Some(99)]);
    }

    #[test]
    fn a_link_removed_by_hand_stays_removed() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Practice1', 1000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time) VALUES (1, 7, 'Moi', 1, 140.0);
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (3, 'Lexus', 'Spa', 'Base.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Base.svm');
             INSERT INTO setup_laps (recorded_at, track, session_kind, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved) VALUES
               (1200, 'Spa', 0, 1, 140.0, 'Spa\\Base', 'Spa', 'Base', 0);",
        )
        .unwrap();
        let linked = |c: &Connection| -> Option<i64> {
            c.query_row("SELECT linked_session_id FROM setups WHERE svm_path LIKE '%Base.svm'", [], |r| r.get(0)).unwrap()
        };
        assert_eq!(autolink(&conn).unwrap(), 1);
        assert_eq!(linked(&conn), Some(7));

        set_reference_session(&conn, 3, None).unwrap();
        assert_eq!(autolink(&conn).unwrap(), 0);
        assert_eq!(linked(&conn), None);

        // Le rescan recrée la ligne avec un autre id : le retrait tient par le chemin.
        conn.execute_batch(
            "DELETE FROM setups;
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (40, 'Lexus', 'Spa', 'Base.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Base.svm');",
        )
        .unwrap();
        assert_eq!(autolink(&conn).unwrap(), 0);
        assert_eq!(linked(&conn), None);

        // Un lien reposé à la main efface ce souvenir ; le retrait suivant compte à nouveau.
        set_reference_session(&conn, 40, Some(7)).unwrap();
        assert_eq!(linked(&conn), Some(7));
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM setup_link_cleared", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    // ─── Empreinte, versions, renommages ─────────────────────────────────────

    const SVM: &str = "VehicleClassSetting=\"Lexus RCF LMGT3\"\nUpgradeSetting=\n//VEH=C:\\LMU\\Installed\\Vehicles\\Lexus\\1.0\\lexus.veh\n\
[GENERAL]\nNotes=\"ma note\"\nSymmetric=1\nCGHeightSetting=0//Non-adjustable\nFuelSetting=60//60L\nFuelCapacitySetting=0//110L\n\
VirtualEnergySetting=80//80%\nNumPitstopsSetting=2//2\nPitstop1Setting=40//40L\nWedgeSetting=0//N/A\n\
[FRONTWING]\nFWSetting=3//4.0 deg\n[REARWING]\nRWSetting=7//8\n[SUSPENSION]\nFrontAntiSwaySetting=5//P5\nRearToeInSetting=10//non réglable\n\
[FRONTLEFT]\nCamberSetting=20//-2.5 deg\nPressureSetting=4//135 kPa\n";

    fn settings(text: &str) -> Settings {
        settings_of(&parse_svm(text).unwrap())
    }

    #[test]
    fn print_skips_fixed_and_race_settings_and_is_stable() {
        let s = settings(SVM);
        let keys: Vec<&str> = s.keys().map(String::as_str).collect();
        assert_eq!(
            keys,
            vec!["FRONTLEFT.CamberSetting", "FRONTLEFT.PressureSetting", "FRONTWING.FWSetting", "REARWING.RWSetting", "SUSPENSION.FrontAntiSwaySetting"]
        );
        assert_eq!(s["REARWING.RWSetting"], 7);
        // Même contenu, ordre et carburant différents : même empreinte.
        let other = SVM
            .replace("FuelSetting=60//60L", "FuelSetting=20//20L")
            .replace("NumPitstopsSetting=2//2", "NumPitstopsSetting=0//0")
            .replace("[FRONTLEFT]\nCamberSetting=20//-2.5 deg\nPressureSetting=4//135 kPa\n", "[FRONTLEFT]\nPressureSetting=4//135 kPa\nCamberSetting=20//-2.5 deg\n");
        assert_eq!(fingerprint(&settings(&other)), fingerprint(&s));
        assert_eq!(fingerprint(&s).len(), 32);
        // Deux crans d'aileron en moins : autre empreinte.
        let less = settings(&SVM.replace("RWSetting=7//8", "RWSetting=5//6"));
        assert_ne!(fingerprint(&less), fingerprint(&s));
        assert!((shared_part(&s, &less) - 0.8).abs() < 1e-9);
        assert!(is_fixed(" Non Réglable ") && is_fixed("nicht einstellbar") && !is_fixed("-2.5 deg"));
    }

    #[test]
    fn print_of_file_reads_once_per_change() {
        let dir = std::env::temp_dir().join(format!("lmu-print-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("UserData/player/Settings/Spa")).unwrap();
        let path = loaded_svm_path(dir.to_str().unwrap(), Some("Spa"), "Course").unwrap();
        assert!(path.ends_with("Settings/Spa/Course.svm"));
        assert_eq!(print_of_file(&path), None, "fichier absent");
        std::fs::write(&path, SVM).unwrap();
        let a = print_of_file(&path).unwrap();
        assert_eq!(print_of_file(&path).unwrap().0, a.0);
        std::fs::write(&path, SVM.replace("RWSetting=7//8", "RWSetting=5//6 ")).unwrap();
        assert_ne!(print_of_file(&path).unwrap().0, a.0, "taille changée : relu");
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn pl(id: i64, key: &str, print: Option<&str>) -> PrintedLap {
        PrintedLap { id, at: id * 100, key: key.into(), folder: Some("Spa".into()), car: Some("Lexus".into()), print: print.map(Into::into) }
    }

    fn dicts() -> HashMap<String, Settings> {
        let base = settings(SVM);
        let wing = settings(&SVM.replace("RWSetting=7//8", "RWSetting=5//6"));
        let redo = settings(
            &SVM.replace("RWSetting=7//8", "RWSetting=1//2")
                .replace("FWSetting=3", "FWSetting=0")
                .replace("CamberSetting=20", "CamberSetting=9")
                .replace("PressureSetting=4", "PressureSetting=0"),
        );
        HashMap::from([("A".to_string(), base), ("B".to_string(), wing), ("C".to_string(), redo)])
    }

    #[test]
    fn rewritten_file_becomes_a_version_and_a_redo_another_setup() {
        let laps = [
            pl(1, "spa\\course", None), // noté avant l'empreinte
            pl(2, "spa\\course", Some("A")),
            pl(3, "spa\\course", Some("B")), // réenregistré, deux crans d'aileron
            pl(4, "spa\\course", Some("B")),
            pl(5, "spa\\course", Some("C")), // refonte : 1 réglage sur 5 en commun
        ];
        let lin = resolve_lineages(&laps, &dicts());
        assert_eq!(lin.of_lap[&1], (0, 0), "l'ancien tour reste au chemin, version d'origine");
        assert_eq!(lin.of_lap[&2], (0, 0));
        assert_eq!(lin.of_lap[&3], (0, 1));
        assert_eq!(lin.of_lap[&4], (0, 1));
        assert_eq!(lin.list[0].versions, vec![(Some("A".into()), 100), (Some("B".into()), 300)]);
        assert_eq!(lin.of_lap[&5], (1, 0), "part commune < 0,5 : autre setup");
        assert_eq!(lin.of_key["spa\\course"], 1);
        assert!(shared_part(&dicts()["A"], &dicts()["C"]) < SAME_SETUP_FROM);
    }

    #[test]
    fn going_back_to_an_old_version_dates_the_return() {
        let laps = [pl(1, "spa\\course", Some("A")), pl(2, "spa\\course", Some("B")), pl(3, "spa\\course", Some("A"))];
        let lin = resolve_lineages(&laps, &dicts());
        assert_eq!(lin.of_lap[&3], (0, 0), "retour à la version d'origine, pas une troisième");
        assert_eq!(lin.list[0].versions, vec![(Some("A".into()), 100), (Some("B".into()), 200)]);
        assert_eq!((lin.list[0].current, lin.list[0].current_since), (0, 300));
        // Toujours le même contenu : la date du retour ne bouge plus.
        let lin = resolve_lineages(&[laps[0].clone(), laps[1].clone(), laps[2].clone(), pl(4, "spa\\course", Some("A"))], &dicts());
        assert_eq!(lin.list[0].current_since, 300);
    }

    #[test]
    fn renamed_file_keeps_its_history() {
        let laps = [pl(1, "spa\\course", Some("A")), pl(2, "spa\\course v2", Some("A")), pl(3, "spa\\course v2", Some("B"))];
        let lin = resolve_lineages(&laps, &dicts());
        assert_eq!((lin.of_lap[&1], lin.of_lap[&2], lin.of_lap[&3]), ((0, 0), (0, 0), (0, 1)));
        assert_eq!((lin.of_key["spa\\course"], lin.of_key["spa\\course v2"]), (0, 0));
        // Autre voiture, même contenu : pas le même setup.
        let mut other = pl(4, "spa\\autre", Some("A"));
        other.car = Some("Ferrari".into());
        let lin = resolve_lineages(&[pl(1, "spa\\course", Some("A")), other], &dicts());
        assert_eq!(lin.of_lap[&4], (1, 0));
    }

    fn version_db() -> Connection {
        let conn = crate::db::open_test_db();
        let d = dicts();
        for (fp, set) in [("A", &d["A"]), ("B", &d["B"])] {
            conn.execute(
                "INSERT INTO setup_prints (fingerprint, settings, first_seen) VALUES (?1, ?2, 0)",
                params![fp, serde_json::to_string(set).unwrap()],
            )
            .unwrap();
        }
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000), (2, 'b.xml', 'b.xml', 0, 50000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Practice1', 1000, 'Spa'), (8, 2, 'Race', 50000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1), (2, 8, 'Moi', 1);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, is_valid, s1, s2, s3) VALUES
               (1, 7, 'Moi', 1, 136.0, 1, 48.0, 48.0, 40.0),
               (1, 7, 'Moi', 2, 137.0, 1, 48.0, 49.0, 40.0),
               (2, 8, 'Moi', 1, 139.0, 1, 50.0, 49.0, 40.0),
               (2, 8, 'Moi', 2, 138.5, 1, 49.5, 49.0, 40.0);
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (3, 'Lexus', 'Spa', 'Course.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Course.svm');
             INSERT INTO setup_laps (recorded_at, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved, car, fingerprint) VALUES
               (1200, 1, 136.0, 'x', 'Spa', 'Course', 0, 'Lexus', 'A'),
               (1340, 2, 137.0, 'x', 'Spa', 'Course', 0, 'Lexus', 'A'),
               (50200, 1, 139.0, 'x', 'Spa', 'Course', 0, 'Lexus', 'B'),
               (50340, 2, 138.5, 'x', 'Spa', 'Course', 0, 'Lexus', 'B');",
        )
        .unwrap();
        conn
    }

    #[test]
    fn stats_follow_the_current_version() {
        let conn = version_db();
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!(st.len(), 1);
        let s = &st[0];
        // Les tours d'avant la réécriture ne comptent plus pour la version courante.
        assert_eq!((s.setup_id, s.version, s.versions, s.version_since), (3, 2, 2, Some(50200)));
        assert_eq!((s.laps, s.sessions, s.best_lap, s.race_laps), (2, 1, Some(138.5), 2));
        assert_eq!((s.all_laps, s.all_best_lap), (4, Some(136.0)));
        assert_eq!(s.last_driven, Some(50340));
        // Les sessions du setup gardent toutes ses versions.
        assert_eq!(sessions_for_key(&conn, "spa\\course").unwrap().len(), 2);
    }

    /// Troisième session (90000), roulée avec `file` au contenu `print`.
    fn third_session(conn: &Connection, file: &str, print: &str) {
        conn.execute_batch(&format!(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (3, 'c.xml', 'c.xml', 0, 90000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (9, 3, 'Race', 90000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (3, 9, 'Moi', 1);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, is_valid, s1, s2, s3) VALUES
               (3, 9, 'Moi', 1, 137.5, 1, 48.5, 49.0, 40.0),
               (3, 9, 'Moi', 2, 140.0, 1, 50.0, 50.0, 40.0);
             INSERT INTO setup_laps (recorded_at, lap_num, lap_time, setup_name, setup_folder, setup_file, unsaved, car, fingerprint, wet) VALUES
               (90200, 1, 137.5, 'x', 'Spa', '{file}', 0, 'Lexus', '{print}', 0.0),
               (90340, 2, 140.0, 'x', 'Spa', '{file}', 0, 'Lexus', '{print}', 0.5);"
        ))
        .unwrap();
    }

    fn vs(version: usize, since: i64, last: i64, laps: usize, dry_wet: (usize, usize), best: f64, current: bool) -> VersionStats {
        VersionStats {
            version,
            since,
            last_driven: Some(last),
            laps,
            dry_laps: dry_wet.0,
            wet_laps: dry_wet.1,
            best_lap: Some(best),
            current,
        }
    }

    #[test]
    fn versions_detail_after_a_rewrite() {
        let conn = version_db();
        let s = &stats_for_setups(&conn).unwrap()[0];
        assert_eq!(
            s.versions_detail,
            vec![vs(1, 1200, 1340, 2, (0, 0), 136.0, false), vs(2, 50200, 50340, 2, (0, 0), 138.5, true)]
        );
    }

    #[test]
    fn versions_detail_after_going_back() {
        let conn = version_db();
        third_session(&conn, "Course", "A");
        let s = &stats_for_setups(&conn).unwrap()[0];
        // v1 de nouveau en place, depuis le retour ; la liste garde sa 1re apparition.
        assert_eq!((s.version, s.versions, s.version_since), (1, 2, Some(90200)));
        assert_eq!((s.laps, s.best_lap), (4, Some(136.0)));
        assert_eq!(
            s.versions_detail,
            vec![vs(1, 1200, 90340, 4, (1, 1), 136.0, true), vs(2, 50200, 50340, 2, (0, 0), 138.5, false)]
        );
    }

    #[test]
    fn versions_detail_after_a_rename() {
        let conn = version_db();
        third_session(&conn, "Course v2", "B");
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!(st.len(), 1);
        let s = &st[0];
        // Copie de la v2 sous un autre nom : même setup, même version, toujours depuis la réécriture.
        assert_eq!((s.version, s.versions, s.version_since), (2, 2, Some(50200)));
        assert_eq!(
            s.versions_detail,
            vec![vs(1, 1200, 1340, 2, (0, 0), 136.0, false), vs(2, 50200, 90340, 4, (1, 1), 137.5, true)]
        );
    }

    #[test]
    fn stats_follow_a_renamed_file() {
        let conn = version_db();
        conn.execute_batch(
            "UPDATE setup_laps SET setup_file = 'Course v2', fingerprint = 'A' WHERE recorded_at > 50000;
             UPDATE setups SET name = 'Course v2.svm', svm_path = 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Course v2.svm';",
        )
        .unwrap();
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!(st.len(), 1);
        let s = &st[0];
        assert_eq!((s.setup_id, s.version, s.versions), (3, 1, 1));
        assert!(s.versions_detail.is_empty(), "une seule version : pas de détail");
        assert_eq!((s.laps, s.sessions, s.best_lap), (4, 2, Some(136.0)));
        let sessions = sessions_for_key(&conn, "spa\\course v2").unwrap();
        assert_eq!(sessions.iter().map(|x| x.session_id).collect::<Vec<_>>(), vec![8, 7]);
        assert_eq!(autolink(&conn).unwrap(), 1);
    }

    #[test]
    fn old_database_gets_the_column_and_keeps_its_laps() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "ALTER TABLE setup_laps DROP COLUMN fingerprint;
             DROP TABLE setup_prints;
             PRAGMA user_version = 3;
             INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Practice1', 1000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, is_valid, s1, s2, s3) VALUES
               (1, 7, 'Moi', 1, 140.0, 1, 50.0, 50.0, 40.0);
             INSERT INTO setups (id, car, circuit, name, svm_path) VALUES
               (3, 'Lexus', 'Spa', 'Base.svm', 'C:\\LMU\\UserData\\player\\Settings\\Spa\\Base.svm');
             INSERT INTO setup_laps (recorded_at, lap_num, lap_time, setup_name, setup_folder, setup_file) VALUES
               (1200, 1, 140.0, 'x', 'Spa', 'Base');",
        )
        .unwrap();
        assert!(conn.prepare("SELECT fingerprint FROM setup_laps").is_err());
        crate::db::migrate(&conn).unwrap();
        let fp: Option<String> = conn.query_row("SELECT fingerprint FROM setup_laps", [], |r| r.get(0)).unwrap();
        assert_eq!(fp, None);
        let n: i64 = conn.query_row("SELECT COUNT(*) FROM setup_prints", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!((st[0].setup_id, st[0].laps, st[0].version, st[0].versions, st[0].all_laps), (3, 1, 1, 1, 1));
        // Un tour noté ensuite avec son empreinte rejoint la même version.
        conn.execute_batch(
            "INSERT INTO setup_laps (recorded_at, lap_num, lap_time, setup_name, setup_folder, setup_file, fingerprint) VALUES
               (1340, 2, 141.0, 'x', 'Spa', 'Base', 'A');",
        )
        .unwrap();
        let st = stats_for_setups(&conn).unwrap();
        assert_eq!((st[0].version, st[0].versions), (1, 1));
    }
}

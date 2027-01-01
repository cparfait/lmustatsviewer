//! Partage communautaire des meilleurs tours (COMMUNITY-SPEC.md, lot 2).
//!
//! - Opt-in : RIEN ne part tant que `community_enabled` n'est pas activé par l'utilisateur.
//! - Seuls les tours du joueur (`results.is_player = 1`), jamais ceux des autres pilotes.
//! - Échanges sûrs (§4 bis) : HTTPS obligatoire, empreinte `Content-Digest` SHA-256 de
//!   chaque envoi, une session n'est `sent` que si l'accusé `received` du serveur la cite,
//!   renvoi idempotent par `session_key` en cas de coupure, reprise avec backoff.
//! - Jeton d'installation chiffré localement (AES-GCM, même mécanisme que les clés IA) ;
//!   les appels partent du Rust, le jeton ne transite jamais par la WebView.
//! - Copie du jeton dans le Gestionnaire d'identifications Windows (`community_vault`) :
//!   une réinstallation reprend la même installation au lieu d'en créer une nouvelle.
//! - Connexion Steam OBLIGATOIRE pour partager (« Se connecter avec Steam ») : un compte
//!   Steam = une installation — ni doublon, ni données impossibles à effacer ; un autre
//!   PC reprend les tours du compte, et « Supprimer » y marche aussi (via Steam).

use std::sync::atomic::{AtomicBool, Ordering};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use crate::commands::ai::{decrypt_key, encrypt_key};
use crate::commands::community_vault::{self as vault, VaultEntry};
use crate::db::{self, DbState};
use crate::error::AppError;

const DEFAULT_URL: &str = "https://lmu.cparfait.ovh";
const K_ENABLED: &str = "community_enabled";
const K_ENABLED_AT: &str = "community_enabled_at";
const K_HISTORY: &str = "community_history";
/// Mesures en direct gardées par l'app (`src/lib/liveMeasures.ts`), et heure des dernières envoyées.
const K_MEASURES: &str = "live_measures_map";
const K_MEASURES_SENT: &str = "community_measures_sent";
const K_INSTALL: &str = "community_install_id";
const K_TAG: &str = "community_tag";
const K_TOKEN: &str = "community_token_enc";
const K_ANON: &str = "community_anonymous";
const K_URL: &str = "community_url";
const K_LAST_SENT: &str = "community_last_sent_at";
const K_LAST_ERROR: &str = "community_last_error";
/// Anonymisation à confirmer côté serveur (désactivation hors connexion).
const K_ANON_PENDING: &str = "community_anon_pending";
/// Installation liée à un compte Steam (retrouvable sur un autre PC).
const K_STEAM: &str = "community_steam";
/// Avatar Steam retiré par le joueur (par défaut : affiché).
const K_AVATAR_OFF: &str = "community_avatar_off";
/// Avatar disponible côté serveur (SteamID repris à une connexion Steam).
const K_AVATAR_READY: &str = "community_avatar_ready";
/// État du profil (pays, avatar) déjà relu auprès du serveur au moins une fois.
const K_PROFILE_SYNCED: &str = "community_profile_synced";
/// Dernier pays du profil du jeu confirmé par le serveur ("" : aucun).
const K_NATION_SENT: &str = "community_nationality_sent";
/// Page de connexion Steam : la seule adresse que l'app accepte d'ouvrir pour Steam.
const STEAM_LOGIN: &str = "https://steamcommunity.com/openid/login?";

/// Lot maximal accepté par le serveur.
const BATCH: usize = 50;
/// Délai maximal entre deux tentatives d'une session en échec transitoire.
const MAX_BACKOFF_SECS: i64 = 6 * 3600;

/// Une seule synchronisation à la fois (déclencheurs multiples : indexation, minuterie).
static SYNCING: AtomicBool = AtomicBool::new(false);
/// Présence déjà annoncée au serveur depuis le lancement (`POST /hello`, une fois).
static HELLO_SENT: AtomicBool = AtomicBool::new(false);

// ── Utilitaires ──────────────────────────────────────────────────────────────

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn sha256(data: &[u8]) -> Vec<u8> {
    ring::digest::digest(&ring::digest::SHA256, data).as_ref().to_vec()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Base64 standard avec remplissage (RFC 4648), pour `Content-Digest`.
fn b64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        out.push(T[(n >> 18 & 63) as usize] as char);
        out.push(T[(n >> 12 & 63) as usize] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6 & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[(n & 63) as usize] as char } else { '=' });
    }
    out
}

/// En-tête `Content-Digest` (RFC 9530) du corps exact envoyé.
fn content_digest(body: &[u8]) -> String {
    format!("sha-256=:{}:", b64(&sha256(body)))
}

fn cfg(db: &DbState, key: &str) -> Result<Option<String>, AppError> {
    Ok(db::config_get(db, key)?.filter(|v| !v.is_empty()))
}

fn cfg_bool(db: &DbState, key: &str) -> Result<bool, AppError> {
    Ok(cfg(db, key)?.as_deref() == Some("1"))
}

/// URL de l'API. HTTPS obligatoire ; HTTP toléré uniquement vers la machine locale
/// (tests du service en développement, via la clé `community_url`).
fn api_base(db: &DbState) -> Result<String, AppError> {
    checked_base(&cfg(db, K_URL)?.unwrap_or_else(|| DEFAULT_URL.to_string()))
}

/// Contrôle l'adresse du serveur. L'hôte est comparé en entier, après analyse : un simple
/// début de texte laissait passer `http://localhost.exemple.com` ou `http://127.0.0.1@exemple.com`.
fn checked_base(url: &str) -> Result<String, AppError> {
    let url = url.trim().trim_end_matches('/');
    let bad = |why: &str| AppError::Config(format!("community_url : {why}"));
    let u = reqwest::Url::parse(url).map_err(|_| bad("adresse invalide"))?;
    let plain = u.username().is_empty() && u.password().is_none() && u.query().is_none() && u.fragment().is_none();
    if !plain {
        return Err(bad("adresse invalide"));
    }
    let local = u.host_str().is_some_and(|h| {
        h == "localhost"
            || h.trim_start_matches('[').trim_end_matches(']').parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback())
    });
    // Le texte est gardé tel quel (`client` y lit le schéma) : il doit commencer pareil.
    if url.starts_with("https://") || (local && url.starts_with("http://")) {
        Ok(format!("{url}/api/v1"))
    } else {
        Err(bad("HTTPS obligatoire"))
    }
}

fn client(base: &str) -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        // Certificat vérifié par rustls ; en HTTPS, aucune redirection vers HTTP.
        .https_only(base.starts_with("https://"))
        .user_agent(concat!("LMU-Stats-Viewer/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| AppError::Internal(format!("client HTTP : {e}")))
}

fn token(db: &DbState) -> Result<Option<String>, AppError> {
    match cfg(db, K_TOKEN)? {
        // Base copiée d'une autre machine : déchiffrement impossible → pas de jeton.
        Some(enc) => Ok(decrypt_key(&enc).ok().filter(|t| !t.is_empty())),
        None => Ok(None),
    }
}

fn net_err(e: reqwest::Error) -> AppError {
    AppError::Internal(format!("réseau : {e}"))
}

// ── Construction des résumés (données de la base locale) ─────────────────────

struct Candidate {
    timestamp: i64,
    session_type: String,
    setting: String,
    track: String,
    course: String,
    game_version: String,
    filename: String,
    result_id: i64,
    driver_name: String,
    car_class: String,
    car_model: String,
    aids: String,
    fuel_mult: f64,
    tire_mult: f64,
}

struct Lap {
    lap_num: i64,
    time: f64,
    s: [Option<f64>; 3],
    top_speed: Option<f64>,
    fuel: Option<f64>,
    compound_f: String,
    compound_r: String,
}

fn truncate(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect()
}

/// « 0,Soft » → « Soft ».
fn compound_name(raw: &str) -> Option<String> {
    let name = raw.split_once(',').map_or(raw, |(_, n)| n).trim();
    (!name.is_empty()).then(|| truncate(name, 40))
}

fn is_wet(compound: &str) -> bool {
    let c = compound.to_lowercase();
    c.contains("wet") || c.contains("rain")
}

/// `control_aids` du XML (ex. « PlayerControl,TC=2,Clutch,AutoBlip ») → aides structurées.
fn parse_aids(raw: &str) -> Value {
    let lower = raw.to_lowercase().replace(' ', "");
    let tc = lower.split(',').find_map(|p| p.strip_prefix("tc=").and_then(|v| v.parse::<i64>().ok()));
    json!({
        "raw": truncate(raw, 200),
        "tc": tc.filter(|v| (0..=20).contains(v)),
        "brake_help": lower.contains("brakinghelp") || lower.contains("brakehelp"),
        "steer_help": lower.contains("steeringhelp") || lower.contains("steerhelp"),
        "auto_shift": lower.contains("autoshift"),
    })
}

fn valid_game_version(v: &str) -> bool {
    match v.split_once('.') {
        Some((a, b)) => {
            (1..=2).contains(&a.len())
                && (1..=4).contains(&b.len())
                && a.chars().all(|c| c.is_ascii_digit())
                && b.chars().all(|c| c.is_ascii_digit())
        }
        None => false,
    }
}

fn r3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

fn median(sorted: &[f64]) -> f64 {
    let n = sorted.len();
    if n % 2 == 1 {
        sorted[n / 2]
    } else {
        (sorted[n / 2 - 1] + sorted[n / 2]) / 2.0
    }
}

/// Sessions du joueur depuis `since` (horodatage Unix), les plus anciennes d'abord.
fn candidates(conn: &Connection, since: i64) -> rusqlite::Result<Vec<Candidate>> {
    let mut stmt = conn.prepare(
        "SELECT s.timestamp, s.session_type, s.setting, s.track, s.track_course, s.game_version,
                x.filename, r.id, r.driver_name, r.car_class, r.unique_car_name, r.control_aids,
                x.fuel_mult, x.tire_mult
         FROM sessions s
         JOIN xml_index x ON x.id = s.xml_id
         JOIN results r ON r.session_id = s.id AND r.is_player = 1
         WHERE s.timestamp >= ?1
         ORDER BY s.timestamp, s.id",
    )?;
    let rows = stmt.query_map(params![since], |r| {
        Ok(Candidate {
            timestamp: r.get(0)?,
            session_type: r.get(1)?,
            setting: r.get(2)?,
            track: r.get(3)?,
            course: r.get(4)?,
            game_version: r.get(5)?,
            filename: r.get(6)?,
            result_id: r.get(7)?,
            driver_name: r.get(8)?,
            car_class: r.get(9)?,
            car_model: r.get(10)?,
            aids: r.get(11)?,
            fuel_mult: r.get(12)?,
            tire_mult: r.get(13)?,
        })
    })?;
    rows.collect()
}

fn valid_laps(conn: &Connection, result_id: i64) -> rusqlite::Result<Vec<Lap>> {
    let mut stmt = conn.prepare(
        "SELECT lap_num, lap_time, s1, s2, s3, top_speed, fuel, fcompound, rcompound
         FROM laps
         WHERE result_id = ?1 AND is_valid = 1 AND is_pit = 0 AND lap_time > 0
         ORDER BY lap_num",
    )?;
    let rows = stmt.query_map(params![result_id], |r| {
        Ok(Lap {
            lap_num: r.get(0)?,
            time: r.get(1)?,
            s: [r.get(2)?, r.get(3)?, r.get(4)?],
            top_speed: r.get(5)?,
            fuel: r.get(6)?,
            compound_f: r.get(7)?,
            compound_r: r.get(8)?,
        })
    })?;
    rows.collect()
}

// ── Données de course (D-93) ─────────────────────────────────────────────────
// Calculées ici, à partir du fichier de résultats du jeu ; seul le résumé part.

/// Tour du joueur, tel que le fichier de résultats le donne (tours d'arrêt compris).
struct RaceLap {
    lap_num: i64,
    time: Option<f64>,
    et: Option<f64>,
    is_pit: bool,
    is_valid: bool,
    fuel_used: Option<f64>,
    /// Gomme restante des 4 roues (fraction), à la fin du tour.
    wear: [Option<f64>; 4],
    compound: String,
}

fn race_laps(conn: &Connection, result_id: i64) -> rusqlite::Result<Vec<RaceLap>> {
    let mut stmt = conn.prepare(
        "SELECT lap_num, lap_time, et, is_pit, is_valid, fuel_used, twfl, twfr, twrl, twrr, fcompound
         FROM laps WHERE result_id = ?1 ORDER BY lap_num",
    )?;
    let rows = stmt.query_map(params![result_id], |r| {
        Ok(RaceLap {
            lap_num: r.get(0)?,
            time: r.get(1)?,
            et: r.get(2)?,
            is_pit: r.get::<_, i64>(3)? != 0,
            is_valid: r.get::<_, i64>(4)? != 0,
            fuel_used: r.get(5)?,
            wear: [r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?],
            compound: r.get(10)?,
        })
    })?;
    rows.collect()
}

/// Bande plausible d'une perte au stand (s), service compris (`PIT_LOSS_BAND` de l'app).
const STOP_BAND: (f64, f64) = (8.0, 120.0);
/// Tours propres minimum pour envoyer conso et usure sans arrêt.
const RACE_MIN_GREEN: usize = 5;

fn median_of(mut xs: Vec<f64>) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    xs.sort_by(f64::total_cmp);
    Some(median(&xs))
}

/// Tours propres : valides, hors arrêt, hors 1er tour, à 107 % du meilleur au plus.
fn clean_laps(laps: &[RaceLap]) -> Vec<&RaceLap> {
    let ok: Vec<&RaceLap> = laps
        .iter()
        .filter(|l| l.is_valid && !l.is_pit && l.lap_num > 1 && l.time.is_some_and(|t| t > 0.0))
        .collect();
    let Some(best) = ok.iter().filter_map(|l| l.time).min_by(f64::total_cmp) else {
        return Vec::new();
    };
    ok.into_iter().filter(|l| l.time.unwrap_or(f64::MAX) <= best * 1.07).collect()
}

/// Perte de chaque bloc d'arrêts (même calcul que `stopLosses` / `blockStopLosses` de
/// l'app) : tours touchés par l'arrêt, moins autant de tours propres. Arrêts dos à dos =
/// un bloc, une valeur. Bloc au 1er tour (départ des stands) ou tour sans durée : écarté.
fn block_stop_losses(laps: &[RaceLap]) -> Vec<f64> {
    let Some(reference) = median_of(clean_laps(laps).iter().filter_map(|l| l.time).collect()) else {
        return Vec::new();
    };
    let by_num: std::collections::HashMap<i64, &RaceLap> = laps.iter().map(|l| (l.lap_num, l)).collect();
    let duration = |n: i64| -> Option<f64> {
        let l = by_num.get(&n)?;
        if let Some(t) = l.time.filter(|t| *t > 0.0) {
            return Some(t);
        }
        let next = by_num.get(&(n + 1))?;
        Some(next.et? - l.et?).filter(|d| *d > 0.0)
    };
    let mut pits: Vec<i64> = laps.iter().filter(|l| l.is_pit).map(|l| l.lap_num).collect();
    pits.sort_unstable();
    let mut out = Vec::new();
    let mut i = 0;
    while i < pits.len() {
        let mut j = i;
        while j + 1 < pits.len() && pits[j + 1] == pits[j] + 1 {
            j += 1;
        }
        let (first, last, k) = (pits[i], pits[j], (j - i + 1) as f64);
        if first > 1 {
            let sum: Option<f64> = (first..=last + 1).map(duration).sum();
            if let Some(sum) = sum {
                let each = (sum - (k + 1.0) * reference) / k;
                if (STOP_BAND.0..=STOP_BAND.1).contains(&each) {
                    out.push(r3(each));
                }
            }
        }
        i = j + 1;
    }
    out
}

/// Moyenne sans les tours à part (au-delà de 2,5 fois la médiane : blocage, contact).
fn steady_mean(xs: &[f64]) -> Option<f64> {
    let m = median_of(xs.to_vec())?;
    let kept: Vec<f64> = xs.iter().copied().filter(|x| m <= 0.0 || *x <= m * 2.5).collect();
    Some(kept.iter().sum::<f64>() / kept.len() as f64)
}

/// Usure par tour de la roue la plus sollicitée, sans les tours à part ; 3 tours au moins.
fn worst_wheel(drops: &[[f64; 4]]) -> Option<f64> {
    let top = |d: &[f64; 4]| d.iter().copied().fold(0.0, f64::max);
    let m = median_of(drops.iter().map(top).collect())?;
    let kept: Vec<&[f64; 4]> = drops.iter().filter(|d| m <= 0.0 || top(d) <= m * 2.5).collect();
    if kept.len() < 3 {
        return None;
    }
    let mean = |w: usize| kept.iter().map(|d| d[w]).sum::<f64>() / kept.len() as f64;
    Some((0..4).map(mean).fold(0.0, f64::max)).filter(|v| *v > 0.0)
}

/// Données de course d'une séance (`RaceDataSchema` du serveur). `None` en qualification,
/// ou sans arrêt mesuré ni assez de tours propres.
fn race_summary(laps: &[RaceLap], session_type: &str, fuel_mult: f64, tire_mult: f64) -> Option<Value> {
    if session_type.to_lowercase().starts_with("qual") {
        return None;
    }
    let mut stops = block_stop_losses(laps);
    stops.truncate(12);
    let clean = clean_laps(laps);
    let mut counts: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for l in &clean {
        if let Some(c) = compound_name(&l.compound) {
            *counts.entry(c).or_default() += 1;
        }
    }
    let compound = counts.into_iter().max_by(|a, b| a.1.cmp(&b.1).then(b.0.cmp(&a.0))).map(|(c, _)| c);
    // Le jeu écrit conso et gomme sur 256 niveaux (pas de 0,4 %) : la médiane par tour tombe
    // sur un palier (jusqu'à 8 % d'erreur), la moyenne des tours propres retrouve la valeur.
    let fuel = steady_mean(&clean.iter().filter_map(|l| l.fuel_used).filter(|f| *f > 0.0 && *f < 0.5).collect::<Vec<_>>());
    // Usure (en %) : moyenne roue par roue sur la gomme principale, puis la roue la plus sollicitée.
    let by_num: std::collections::HashMap<i64, &RaceLap> = laps.iter().map(|l| (l.lap_num, l)).collect();
    let drops: Vec<[f64; 4]> = clean
        .iter()
        .filter(|l| compound_name(&l.compound) == compound)
        .filter_map(|l| {
            let prev = by_num.get(&(l.lap_num - 1))?;
            let mut d = [0.0; 4];
            for w in 0..4 {
                d[w] = (prev.wear[w]? - l.wear[w]?) * 100.0;
                if !(0.0..20.0).contains(&d[w]) {
                    return None;
                }
            }
            Some(d)
        })
        .collect();
    let wear = worst_wheel(&drops);
    let green = clean.len();
    if stops.is_empty() && (green < RACE_MIN_GREEN || (fuel.is_none() && wear.is_none())) {
        return None;
    }
    let mult = |m: f64| (m > 0.0 && m <= 10.0).then_some(m);
    Some(json!({
        "stops": stops,
        "fuel_per_lap": if green >= RACE_MIN_GREEN { fuel.map(|f| (f * 100000.0).round() / 100000.0) } else { None },
        "wear_per_lap": if green >= RACE_MIN_GREEN { wear.map(r3) } else { None },
        "fuel_mult": mult(fuel_mult),
        "tire_mult": mult(tire_mult),
        "green_laps": green.min(10000),
        "compound": compound,
    }))
}

/// Clé d'idempotence : stable pour une installation et un fichier de session, même
/// après réindexation ; non réversible (le nom du fichier ne part jamais en clair).
fn session_key(install_id: &str, filename: &str) -> String {
    hex(&sha256(format!("{install_id}|{filename}").as_bytes()))
}

/// Résumé d'une session au format du serveur (`community/shared/src/session.ts`).
/// `None` si la session n'a rien d'envoyable (aucun tour valide, données hors bornes).
fn build_summary(conn: &Connection, c: &Candidate, key: &str) -> rusqlite::Result<Option<Value>> {
    if !valid_game_version(&c.game_version)
        || c.car_class.trim().is_empty()
        || c.car_model.trim().is_empty()
        || c.driver_name.trim().is_empty()
        || c.track.trim().is_empty()
    {
        return Ok(None);
    }
    let laps: Vec<Lap> = valid_laps(conn, c.result_id)?
        .into_iter()
        .filter(|l| l.time > 20.0 && l.time < 1200.0)
        .collect();
    let Some(best) = laps.iter().min_by(|a, b| a.time.total_cmp(&b.time)) else {
        return Ok(None);
    };
    let mut times: Vec<f64> = laps.iter().map(|l| l.time).collect();
    times.sort_by(f64::total_cmp);

    // Secteurs du meilleur tour : envoyés seulement s'ils sont complets et cohérents.
    let sectors = match best.s {
        [Some(a), Some(b), Some(c3)] if a > 0.0 && b > 0.0 && c3 > 0.0 && (a + b + c3 - best.time).abs() <= 0.05 => {
            [Some(r3(a)), Some(r3(b)), Some(r3(c3))]
        }
        _ => [None, None, None],
    };
    let best_sector = |i: usize| {
        laps.iter()
            .filter_map(|l| l.s[i])
            .filter(|v| *v > 0.0 && *v < 900.0)
            .min_by(f64::total_cmp)
            .map(r3)
    };
    let played_on = chrono::DateTime::from_timestamp(c.timestamp, 0)
        .map(|d| d.date_naive().format("%Y-%m-%d").to_string())
        .unwrap_or_default();
    let compound_f = compound_name(&best.compound_f);
    let compound_r = compound_name(&best.compound_r);
    let wet = compound_f.as_deref().is_some_and(is_wet) || compound_r.as_deref().is_some_and(is_wet);
    let race = race_summary(&race_laps(conn, c.result_id)?, &c.session_type, c.fuel_mult, c.tire_mult);

    let mut out = json!({
        "schema": 1,
        "session_key": key,
        "app_version": env!("CARGO_PKG_VERSION"),
        "game_version": c.game_version,
        "played_on": played_on,
        "session_type": truncate(&c.session_type, 32),
        "setting": truncate(&c.setting, 32),
        "track": truncate(&c.track, 120),
        "track_course": truncate(if c.course.trim().is_empty() { &c.track } else { &c.course }, 120),
        "car_class": truncate(&c.car_class, 32),
        "car_model": truncate(&c.car_model, 120),
        "driver_name": truncate(&c.driver_name, 64),
        "aids": parse_aids(&c.aids),
        "best_lap": {
            "time": r3(best.time),
            "s1": sectors[0], "s2": sectors[1], "s3": sectors[2],
            "lap_num": best.lap_num.clamp(0, 10000),
            "top_speed": best.top_speed.filter(|v| (0.0..=500.0).contains(v)),
            "fuel": best.fuel.filter(|v| (0.0..=1000.0).contains(v)),
            "compound_f": compound_f,
            "compound_r": compound_r,
        },
        "best_sectors": { "s1": best_sector(0), "s2": best_sector(1), "s3": best_sector(2) },
        "valid_laps": laps.len().min(10000),
        "median_lap": r3(median(&times)),
        "wet": wet,
        "has_telemetry": false,
    });
    if let Some(r) = race {
        out["race"] = r;
    }
    Ok(Some(out))
}

/// Point de départ des sessions à partager : tout l'historique si demandé, sinon
/// seulement celles jouées après l'activation.
fn since(db: &DbState) -> Result<i64, AppError> {
    if cfg_bool(db, K_HISTORY)? {
        return Ok(0);
    }
    Ok(cfg(db, K_ENABLED_AT)?.and_then(|v| v.parse().ok()).unwrap_or(i64::MAX))
}

/// Version « majeure.mineure » au format du serveur (`gameMinor` de `community/shared`).
fn game_minor(version: &str) -> String {
    let (major, frac) = version.split_once('.').unwrap_or((version, ""));
    let frac: String = frac.chars().chain(std::iter::repeat('0')).take(2).collect();
    format!("{}.{frac}", major.parse::<u32>().unwrap_or(0))
}

/// Ordre d'envoi des résumés (`(horodatage, résumé)`). Le serveur n'accepte qu'un quota
/// de sessions par jour : on envoie d'abord, pour chaque combo × version du jeu ×
/// conditions × aides, la session qui porte le meilleur tour (celle qui compte au
/// classement), puis tout le reste ; les plus récentes d'abord dans chaque groupe. Un
/// gros historique ne retient ainsi plus les tours de la version actuelle derrière des
/// centaines de sessions anciennes.
fn send_order(items: &[(i64, Value)]) -> Vec<usize> {
    let group = |s: &Value| {
        let aids = &s["aids"];
        let clean = !aids["brake_help"].as_bool().unwrap_or(false) && !aids["steer_help"].as_bool().unwrap_or(false);
        (
            s["track"].as_str().unwrap_or_default().to_string(),
            s["track_course"].as_str().unwrap_or_default().to_string(),
            s["car_class"].as_str().unwrap_or_default().to_string(),
            game_minor(s["game_version"].as_str().unwrap_or_default()),
            s["wet"].as_bool().unwrap_or(false),
            clean,
        )
    };
    let time = |s: &Value| s["best_lap"]["time"].as_f64().unwrap_or(f64::MAX);
    // Meilleure session de chaque groupe (à temps égal, la plus récente).
    let mut best: std::collections::HashMap<_, usize> = std::collections::HashMap::new();
    for (i, (ts, s)) in items.iter().enumerate() {
        best.entry(group(s))
            .and_modify(|b| {
                let (bts, bs) = &items[*b];
                if time(s) < time(bs) || (time(s) == time(bs) && ts > bts) {
                    *b = i;
                }
            })
            .or_insert(i);
    }
    let firsts: std::collections::HashSet<usize> = best.into_values().collect();
    let mut order: Vec<usize> = (0..items.len()).collect();
    order.sort_by_key(|&i| (!firsts.contains(&i), std::cmp::Reverse(items[i].0)));
    order
}

/// Résumés à envoyer maintenant (dans l'ordre de `send_order`) : ni déjà confirmés, ni
/// refusés définitivement, et dont le délai de nouvelle tentative est écoulé.
fn pending_payloads(db: &DbState, install_id: &str, limit: usize) -> Result<(Vec<Value>, usize), AppError> {
    let from = since(db)?;
    let conn = db::get_conn(db)?;
    let t = now();
    let mut items: Vec<(i64, Value)> = Vec::new();
    let mut due: Vec<bool> = Vec::new();
    for c in candidates(&conn, from).map_err(|e| AppError::Database(e.to_string()))? {
        let key = session_key(install_id, &c.filename);
        let row: Option<(String, i64, Option<String>)> = conn
            .query_row(
                "SELECT state, next_try_at, reason FROM community_outbox WHERE session_key = ?1",
                params![key],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| AppError::Database(e.to_string()))?;
        // Envoyée avant les données de course (D-93) : renvoyée une fois si elle en a.
        let resend = match &row {
            Some((state, _, _)) if state == "rejected" => continue,
            Some((state, _, reason)) if state == "sent" => {
                if reason.as_deref() == Some(RACE_SENT) {
                    continue;
                }
                true
            }
            _ => false,
        };
        let Some(summary) = build_summary(&conn, &c, &key).map_err(|e| AppError::Database(e.to_string()))? else {
            continue;
        };
        if resend && summary.get("race").is_none() {
            conn.execute("UPDATE community_outbox SET reason = ?2 WHERE session_key = ?1", params![key, RACE_SENT])
                .map_err(|e| AppError::Database(e.to_string()))?;
            continue;
        }
        due.push(resend || row.map_or(true, |(_, next, _)| next <= t));
        items.push((c.timestamp, summary));
    }
    let total = items.len();
    let order: Vec<usize> = send_order(&items).into_iter().filter(|&i| due[i]).take(limit).collect();
    let mut slots: Vec<Option<Value>> = items.into_iter().map(|(_, s)| Some(s)).collect();
    let out = order.into_iter().filter_map(|i| slots[i].take()).collect();
    Ok((out, total))
}

fn mark(conn: &Connection, key: &str, state: &str, reason: Option<&str>, retry_in: Option<i64>) -> rusqlite::Result<()> {
    let t = now();
    conn.execute(
        "INSERT INTO community_outbox (session_key, state, reason, attempts, next_try_at, updated_at)
         VALUES (?1, ?2, ?3, CASE WHEN ?4 IS NULL THEN 0 ELSE 1 END, ?5, ?6)
         ON CONFLICT(session_key) DO UPDATE SET
           state = excluded.state, reason = excluded.reason, updated_at = excluded.updated_at,
           attempts = CASE WHEN ?4 IS NULL THEN community_outbox.attempts ELSE community_outbox.attempts + 1 END,
           next_try_at = CASE WHEN ?4 IS NULL THEN 0
                              ELSE ?6 + MIN(?7, ?4 * (1 << MIN(community_outbox.attempts, 12))) END",
        params![key, state, reason, retry_in, retry_in.map(|r| t + r).unwrap_or(0), t, MAX_BACKOFF_SECS],
    )?;
    Ok(())
}

// ── Statut ───────────────────────────────────────────────────────────────────

#[derive(Serialize)]
pub struct CommunityStatus {
    pub enabled: bool,
    pub registered: bool,
    pub tag: Option<String>,
    pub anonymous: bool,
    pub history: bool,
    pub sent: i64,
    pub rejected: i64,
    pub pending: usize,
    /// Sessions déjà jouées envoyables (case « envoyer aussi mes sessions passées »).
    pub history_available: usize,
    pub last_sent_at: Option<i64>,
    pub last_error: Option<String>,
    pub server: String,
    /// Installation liée à Steam.
    pub steam_linked: bool,
    /// Avatar Steam voulu à côté du nom sur les classements (défaut : oui).
    pub avatar: bool,
    /// Avatar effectivement disponible : sinon, une connexion Steam le récupère.
    pub avatar_ready: bool,
    /// Pays du profil du jeu (« FR »), affiché avec le nom.
    pub nationality: Option<String>,
    /// Non inscrit ici, mais une installation de ce PC est dans le coffre Windows :
    /// son repère (reprise à l'activation, ou suppression de ses données).
    pub vault_tag: Option<String>,
}

fn status(db: &DbState) -> Result<CommunityStatus, AppError> {
    let install = cfg(db, K_INSTALL)?;
    let enabled = cfg_bool(db, K_ENABLED)?;
    let (sent, rejected, history_available) = {
        let conn = db::get_conn(db)?;
        let count = |state: &str| -> Result<i64, AppError> {
            conn.query_row("SELECT COUNT(*) FROM community_outbox WHERE state = ?1", params![state], |r| r.get(0))
                .map_err(|e| AppError::Database(e.to_string()))
        };
        let mut available = 0usize;
        for c in candidates(&conn, 0).map_err(|e| AppError::Database(e.to_string()))? {
            if build_summary(&conn, &c, "").map_err(|e| AppError::Database(e.to_string()))?.is_some() {
                available += 1;
            }
        }
        (count("sent")?, count("rejected")?, available)
    };
    let pending = match (&install, enabled) {
        (Some(id), true) => pending_payloads(db, id, 0)?.1,
        _ => 0,
    };
    let registered = install.is_some() && token(db)?.is_some();
    let vault_tag = if registered { None } else { vault_for(db)?.map(|e| e.tag) };
    Ok(CommunityStatus {
        enabled,
        registered,
        tag: cfg(db, K_TAG)?,
        anonymous: cfg_bool(db, K_ANON)?,
        history: cfg_bool(db, K_HISTORY)?,
        sent,
        rejected,
        pending,
        history_available,
        last_sent_at: cfg(db, K_LAST_SENT)?.and_then(|v| v.parse().ok()),
        last_error: cfg(db, K_LAST_ERROR)?,
        server: cfg(db, K_URL)?.unwrap_or_else(|| DEFAULT_URL.to_string()),
        steam_linked: cfg_bool(db, K_STEAM)?,
        avatar: !cfg_bool(db, K_AVATAR_OFF)?,
        avatar_ready: cfg_bool(db, K_AVATAR_READY)?,
        nationality: game_nationality(db)?,
        vault_tag,
    })
}

// ── Identité : base locale + coffre Windows ──────────────────────────────────

/// Entrée du coffre valable pour le serveur courant.
fn vault_for(db: &DbState) -> Result<Option<VaultEntry>, AppError> {
    let base = api_base(db)?;
    Ok(vault::load().filter(|e| e.server == base))
}

/// Enregistre l'identité (base chiffrée + coffre Windows).
fn store_identity(db: &DbState, install_id: &str, tag: &str, token: &str) -> Result<(), AppError> {
    db::config_set(db, K_INSTALL, install_id)?;
    db::config_set(db, K_TAG, tag)?;
    db::config_set(db, K_TOKEN, &encrypt_key(token)?)?;
    vault::save(&VaultEntry {
        server: api_base(db)?,
        install_id: install_id.to_string(),
        tag: tag.to_string(),
        token: token.to_string(),
    });
    Ok(())
}

/// Base locale sans jeton (réinstallation, données effacées) : reprend l'identité du
/// coffre Windows. `true` si une identité a été reprise.
fn restore_from_vault(db: &DbState) -> Result<bool, AppError> {
    if token(db)?.is_some() {
        return Ok(false);
    }
    let Some(e) = vault_for(db)? else { return Ok(false) };
    db::config_set(db, K_INSTALL, &e.install_id)?;
    db::config_set(db, K_TAG, &e.tag)?;
    db::config_set(db, K_TOKEN, &encrypt_key(&e.token)?)?;
    Ok(true)
}

/// Erreur rendue quand le serveur ne reconnaît plus ce PC : rien n'a été fait là-bas.
const REFUSED: &str = "access_refused";

fn is_refused(e: &AppError) -> bool {
    matches!(e, AppError::Internal(m) if m == REFUSED)
}

/// Le serveur ne reconnaît plus ce PC (401) : données effacées depuis un autre PC, ou accès
/// remplacé. Il peut donc rester des tours là-bas : ne jamais annoncer un effacement (audit du
/// 01/01, P-1). Cet accès ne servira plus ; il est oublié, et l'app propose la connexion Steam,
/// qui retrouve le partage s'il existe encore.
fn refused(db: &DbState) -> Result<AppError, AppError> {
    reset_local(db)?;
    Ok(AppError::Internal(REFUSED.into()))
}

/// Oublie le partage sur ce PC : réglages, accusés d'envoi, identité.
fn reset_local(db: &DbState) -> Result<(), AppError> {
    for k in [K_ENABLED, K_ENABLED_AT, K_HISTORY, K_ANON, K_LAST_SENT, K_LAST_ERROR, K_ANON_PENDING] {
        db::config_set(db, k, "")?;
    }
    forget_identity(db)?;
    db::get_conn(db)?
        .execute("DELETE FROM community_outbox", [])
        .map_err(|e| AppError::Database(e.to_string()))?;
    Ok(())
}

/// Oublie l'identité (base + coffre).
fn forget_identity(db: &DbState) -> Result<(), AppError> {
    for k in [K_INSTALL, K_TAG, K_TOKEN, K_STEAM, K_AVATAR_OFF, K_AVATAR_READY, K_NATION_SENT, K_PROFILE_SYNCED, K_MEASURES_SENT] {
        db::config_set(db, k, "")?;
    }
    vault::clear();
    Ok(())
}

/// Inscription sans Steam : réservée aux tests contre une pile locale (`REQUIRE_STEAM=0`).
/// En usage réel, l'identité vient de la connexion Steam (`community_steam_start`).
#[cfg(test)]
async fn register_install(db: &DbState) -> Result<(), AppError> {
    let base = api_base(db)?;
    let resp = client(&base)?.post(format!("{base}/register")).send().await.map_err(net_err)?;
    if resp.status().as_u16() != 201 {
        return Err(AppError::Internal(format!("serveur : HTTP {}", resp.status().as_u16())));
    }
    let v: Value = resp.json().await.map_err(net_err)?;
    let (Some(id), Some(tok), Some(tag)) = (v["install_id"].as_str(), v["token"].as_str(), v["tag"].as_str()) else {
        return Err(AppError::Internal("serveur : réponse d'enregistrement invalide".into()));
    };
    store_identity(db, id, tag, tok)
}

#[tauri::command]
pub fn community_status(db: State<'_, DbState>) -> Result<CommunityStatus, AppError> {
    status(&db)
}

/// Aperçu lisible de ce qui partirait pour la session la plus récente (transparence :
/// consultable AVANT d'activer le partage).
#[tauri::command]
pub fn community_preview(db: State<'_, DbState>) -> Result<String, AppError> {
    let measures: Vec<Value> = load_pending_measures(&db)?.into_iter().map(|(_, _, m)| m).collect();
    let conn = db::get_conn(&db)?;
    let all = candidates(&conn, 0).map_err(|e| AppError::Database(e.to_string()))?;
    for c in all.iter().rev() {
        if let Some(v) = build_summary(&conn, c, "(empreinte calculée à l'envoi)").map_err(|e| AppError::Database(e.to_string()))? {
            let v = if measures.is_empty() { v } else { json!({ "sessions": [v], "measures": measures }) };
            return serde_json::to_string_pretty(&v).map_err(|e| AppError::Internal(e.to_string()));
        }
    }
    Ok(String::new())
}

// ── Activation, anonymat, suppression ────────────────────────────────────────

/// `rotate` : le joueur vient de passer en anonyme (voir `patch_anonymity`).
async fn patch_anonymous(db: &DbState, anonymous: bool, rotate: bool) -> Result<(), AppError> {
    match patch_anonymity(db, anonymous, rotate).await?.0 {
        c if (200..300).contains(&c) => Ok(()),
        401 => Err(refused(db)?),
        c => Err(AppError::Internal(format!("serveur : HTTP {c}"))),
    }
}

/// Corps du `PATCH /me` d'anonymat. `rotate_tag` : demander un nouveau repère, pour que
/// l'ancien, vu à côté du nom, ne relie plus les temps au joueur.
fn anonymity_body(anonymous: bool, rotate: bool) -> Value {
    if anonymous && rotate {
        json!({ "anonymous": true, "rotate_tag": true })
    } else {
        json!({ "anonymous": anonymous })
    }
}

/// Règle l'anonymat sur le serveur et reprend le nouveau repère s'il en renvoie un.
async fn patch_anonymity(db: &DbState, anonymous: bool, rotate: bool) -> Result<(u16, Value), AppError> {
    let body = anonymity_body(anonymous, rotate);
    let asked = body.get("rotate_tag").is_some();
    let mut out = patch_me(db, body).await?;
    // Serveur d'avant ce champ (schéma strict) : 400. L'anonymat passe quand même.
    if out.0 == 400 && asked {
        out = patch_me(db, anonymity_body(anonymous, false)).await?;
    }
    if (200..300).contains(&out.0) {
        apply_new_tag(db, &out.1)?;
    }
    Ok(out)
}

/// Le joueur passe-t-il en anonyme (il ne l'était pas), ou ce passage attend-il encore
/// d'arriver au serveur ? Déjà anonyme : son repère a déjà été changé.
fn becomes_anonymous(db: &DbState, anonymous: bool) -> Result<bool, AppError> {
    Ok(anonymous && (!cfg_bool(db, K_ANON)? || cfg_bool(db, K_ANON_PENDING)?))
}

/// Repère d'installation : `#` et quatre chiffres hexadécimaux minuscules.
fn valid_tag(t: &str) -> bool {
    t.strip_prefix('#').is_some_and(|h| h.len() == 4 && h.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')))
}

/// Remplace le repère local (base et coffre Windows) par celui du serveur. Absent ou mal
/// formé : l'ancien reste.
fn apply_new_tag(db: &DbState, me: &Value) -> Result<(), AppError> {
    let Some(tag) = me["tag"].as_str().filter(|t| valid_tag(t)) else { return Ok(()) };
    if cfg(db, K_TAG)?.as_deref() == Some(tag) {
        return Ok(());
    }
    db::config_set(db, K_TAG, tag)?;
    let id = cfg(db, K_INSTALL)?;
    if let Some(e) = vault_for(db)?.filter(|e| Some(&e.install_id) == id.as_ref()) {
        vault::save(&VaultEntry { tag: tag.to_string(), ..e });
    }
    Ok(())
}

/// `PATCH /me` : code HTTP et, en cas de succès, la réponse du serveur (état « lié à
/// Steam », avatar affiché). 204 sans jeton : rien à faire.
async fn patch_me(db: &DbState, body: Value) -> Result<(u16, Value), AppError> {
    let Some(tok) = token(db)? else { return Ok((204, Value::Null)) };
    let base = api_base(db)?;
    let resp = client(&base)?
        .patch(format!("{base}/me"))
        .bearer_auth(tok)
        .json(&body)
        .send()
        .await
        .map_err(net_err)?;
    let code = resp.status().as_u16();
    let v = if resp.status().is_success() { resp.json::<Value>().await.unwrap_or(Value::Null) } else { Value::Null };
    Ok((code, v))
}

/// Pays du profil du jeu (dossier LMU connu de l'app).
fn game_nationality(db: &DbState) -> Result<Option<String>, AppError> {
    Ok(db::config_get(db, "lmu_path")?
        .filter(|p| !p.is_empty())
        .and_then(|p| crate::commands::config::read_profile_nationality(std::path::Path::new(&p))))
}

/// Reprend l'état de l'avatar renvoyé par le serveur (`PATCH /me`, connexion Steam).
fn apply_avatar(db: &DbState, v: &Value) -> Result<(), AppError> {
    if let Some(on) = v["avatar"].as_bool() {
        db::config_set(db, K_AVATAR_OFF, if on { "" } else { "1" })?;
    }
    if let Some(ready) = v["avatar_ready"].as_bool() {
        db::config_set(db, K_AVATAR_READY, if ready { "1" } else { "" })?;
    }
    Ok(())
}

/// Envoie le pays du profil du jeu s'il a changé depuis le dernier envoi confirmé (et, une
/// première fois, relit l'état de l'avatar). Un échec (hors connexion, serveur pas encore
/// à jour) est retenté à la synchronisation suivante.
async fn push_profile(db: &DbState) -> Result<(), AppError> {
    let current = game_nationality(db)?;
    let same = cfg(db, K_NATION_SENT)?.unwrap_or_default() == current.clone().unwrap_or_default();
    if same && cfg_bool(db, K_PROFILE_SYNCED)? {
        return Ok(());
    }
    let (code, me) = patch_me(db, json!({ "nationality": current })).await?;
    if (200..300).contains(&code) {
        db::config_set(db, K_NATION_SENT, current.as_deref().unwrap_or(""))?;
        apply_avatar(db, &me)?;
        db::config_set(db, K_PROFILE_SYNCED, "1")?;
    }
    Ok(())
}

/// Active le partage de l'identité obtenue par la connexion Steam (ou reprise du coffre
/// Windows). Sans identité : erreur `steam_required`. `history` : envoyer aussi les
/// sessions déjà jouées ; sinon seulement celles jouées à partir de maintenant.
#[tauri::command]
pub async fn community_enable(
    history: bool,
    anonymous: bool,
    db: State<'_, DbState>,
) -> Result<CommunityStatus, AppError> {
    enable_inner(&db, history, anonymous).await
}

async fn enable_inner(db: &DbState, history: bool, anonymous: bool) -> Result<CommunityStatus, AppError> {
    // Même PC après réinstallation : on reprend l'installation du coffre Windows.
    restore_from_vault(db)?;
    let (Some(id), Some(tag), Some(tok)) = (cfg(db, K_INSTALL)?, cfg(db, K_TAG)?, token(db)?) else {
        return Err(AppError::Internal("steam_required".into()));
    };
    // Installation créée avant le coffre (ou coffre effacé) : on l'y range.
    if vault_for(db)?.map(|e| e.install_id) != Some(id.clone()) {
        store_identity(db, &id, &tag, &tok)?;
    }
    let (code, me) = patch_anonymity(db, anonymous, becomes_anonymous(db, anonymous)?).await?;
    if code == 401 {
        // Installation effacée côté serveur entre-temps : reconnexion Steam nécessaire.
        forget_identity(db)?;
        db::get_conn(db)?
            .execute("DELETE FROM community_outbox", [])
            .map_err(|e| AppError::Database(e.to_string()))?;
        return Err(AppError::Internal("steam_required".into()));
    }
    if !(200..300).contains(&code) {
        return Err(AppError::Internal(format!("serveur : HTTP {code}")));
    }
    db::config_set(db, K_ANON, if anonymous { "1" } else { "0" })?;
    // Le serveur vient de confirmer ce choix : une anonymisation en attente ne doit plus le défaire.
    db::config_set(db, K_ANON_PENDING, "")?;
    if let Some(linked) = me["steam_linked"].as_bool() {
        db::config_set(db, K_STEAM, if linked { "1" } else { "" })?;
    }
    apply_avatar(db, &me)?;
    let _ = push_profile(db).await;
    db::config_set(db, K_HISTORY, if history { "1" } else { "0" })?;
    db::config_set(db, K_ENABLED_AT, &now().to_string())?;
    db::config_set(db, K_ENABLED, "1")?;
    db::config_set(db, K_LAST_ERROR, "")?;
    status(db)
}

/// Arrête l'envoi. Les données déjà partagées restent sur le serveur (voir
/// `community_delete` pour les effacer).
#[tauri::command]
pub async fn community_disable(db: State<'_, DbState>) -> Result<CommunityStatus, AppError> {
    disable_inner(&db).await
}

/// Désactiver le partage : plus rien ne part, et les temps déjà partagés sont
/// ANONYMISÉS sur le serveur (ils restent dans les statistiques, sans nom). Hors
/// connexion, l'anonymisation est retentée par la synchronisation jusqu'à confirmation. PC que
/// le serveur ne reconnaît plus : erreur `access_refused`, les temps gardent leur nom là-bas.
async fn disable_inner(db: &DbState) -> Result<CommunityStatus, AppError> {
    let rotate = becomes_anonymous(db, true)?;
    db::config_set(db, K_ENABLED, "0")?;
    db::config_set(db, K_ANON, "1")?;
    if token(db)?.is_some() {
        let pending = match patch_anonymous(db, true, rotate).await {
            Ok(()) => "",
            Err(e) if is_refused(&e) => return Err(e),
            Err(_) => "1",
        };
        db::config_set(db, K_ANON_PENDING, pending)?;
    }
    status(db)
}

#[tauri::command]
pub async fn community_set_anonymous(anonymous: bool, db: State<'_, DbState>) -> Result<CommunityStatus, AppError> {
    set_anonymous_inner(&db, anonymous).await
}

async fn set_anonymous_inner(db: &DbState, anonymous: bool) -> Result<CommunityStatus, AppError> {
    patch_anonymous(db, anonymous, becomes_anonymous(db, anonymous)?).await?;
    db::config_set(db, K_ANON, if anonymous { "1" } else { "0" })?;
    db::config_set(db, K_ANON_PENDING, "")?;
    status(db)
}

/// Efface TOUTES les données de ce joueur sur le serveur, puis l'état local. En cas
/// d'échec réseau, rien n'est effacé localement : sinon le jeton serait perdu et les
/// données du serveur ne pourraient plus jamais être supprimées.
#[tauri::command]
pub async fn community_delete(db: State<'_, DbState>) -> Result<CommunityStatus, AppError> {
    delete_inner(&db).await
}

async fn delete_inner(db: &DbState) -> Result<CommunityStatus, AppError> {
    // Base locale sans jeton : celui du coffre Windows permet encore d'effacer le serveur.
    restore_from_vault(db)?;
    if let Some(tok) = token(db)? {
        let base = api_base(db)?;
        let resp = client(&base)?
            .delete(format!("{base}/me"))
            .bearer_auth(tok)
            .send()
            .await
            .map_err(net_err)?;
        match resp.status().as_u16() {
            204 => {}
            401 => return Err(refused(db)?),
            code => return Err(AppError::Internal(format!("serveur : HTTP {code}"))),
        }
    }
    reset_local(db)?;
    status(db)
}

/// Affiche (défaut) ou retire l'avatar Steam des classements. Le retirer fait oublier le
/// SteamID au serveur ; le rétablir le reprend à la prochaine connexion Steam.
#[tauri::command]
pub async fn community_set_avatar(on: bool, db: State<'_, DbState>) -> Result<CommunityStatus, AppError> {
    set_avatar_inner(&db, on).await
}

async fn set_avatar_inner(db: &DbState, on: bool) -> Result<CommunityStatus, AppError> {
    match patch_me(db, json!({ "avatar": on })).await? {
        (c, me) if (200..300).contains(&c) => {
            apply_avatar(db, &me)?;
            status(db)
        }
        (c, _) => Err(AppError::Internal(format!("serveur : HTTP {c}"))),
    }
}

// ── Se connecter avec Steam ──────────────────────────────────────────────────

#[derive(Serialize)]
pub struct SteamStart {
    /// Page de connexion officielle de Steam, à ouvrir dans le navigateur.
    pub url: String,
    /// Identifiant secret à interroger (`community_steam_poll`).
    pub poll_id: String,
}

/// Commence une connexion Steam.
/// - `register` : activer le partage — le serveur reprend l'installation liée à ce compte
///   Steam, ou la crée. Si ce PC a déjà une identité (base ou coffre), on la LIE plutôt.
/// - `link` : lier l'installation de ce PC (jeton requis) ;
/// - `recover` : retrouver sans rien créer (effacer ses données depuis un autre PC) ;
/// - `avatar` : afficher son avatar Steam (même compte que celui des tours, jeton requis).
#[tauri::command]
pub async fn community_steam_start(mode: String, db: State<'_, DbState>) -> Result<SteamStart, AppError> {
    let mut mode = mode;
    if !["link", "recover", "register", "avatar"].contains(&mode.as_str()) {
        return Err(AppError::Internal("mode Steam inconnu".into()));
    }
    if mode == "register" {
        restore_from_vault(&db)?;
        if token(&db)?.is_some() {
            mode = "link".into();
        }
    }
    let base = api_base(&db)?;
    let mut req = client(&base)?.post(format!("{base}/steam/start")).json(&json!({ "mode": mode }));
    if mode == "link" || mode == "avatar" {
        let Some(tok) = token(&db)? else {
            return Err(AppError::Internal("partage non activé".into()));
        };
        req = req.bearer_auth(tok);
    }
    let resp = req.send().await.map_err(net_err)?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("serveur : HTTP {}", resp.status().as_u16())));
    }
    let v: Value = resp.json().await.map_err(net_err)?;
    let (Some(url), Some(poll_id)) = (v["url"].as_str(), v["poll_id"].as_str()) else {
        return Err(AppError::Internal("serveur : réponse Steam invalide".into()));
    };
    // Jamais d'autre adresse que la page de connexion de Steam.
    if !url.starts_with(STEAM_LOGIN) {
        return Err(AppError::Internal("serveur : adresse Steam inattendue".into()));
    }
    Ok(SteamStart { url: url.to_string(), poll_id: poll_id.to_string() })
}

#[derive(Serialize, Default)]
pub struct SteamPoll {
    /// pending | ok | not_found | taken | invalid | expired | other_account
    pub status: String,
    /// Installation obtenue (modes `register` / `recover`).
    pub tag: Option<String>,
    pub anonymous: Option<bool>,
    /// Installation déjà existante (tours retrouvés) plutôt que créée à l'instant.
    pub existing: Option<bool>,
}

/// Interroge le serveur. `register` / `recover` réussis : l'identité obtenue remplace
/// celle de ce PC (les autres PC gardent leur accès) ; `link` : ce PC est lié.
#[tauri::command]
pub async fn community_steam_poll(poll_id: String, db: State<'_, DbState>) -> Result<SteamPoll, AppError> {
    let base = api_base(&db)?;
    let resp = client(&base)?
        .get(format!("{base}/steam/poll"))
        .query(&[("id", poll_id.as_str())])
        .send()
        .await
        .map_err(net_err)?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("serveur : HTTP {}", resp.status().as_u16())));
    }
    let v: Value = resp.json().await.map_err(net_err)?;
    let status = v["status"].as_str().unwrap_or("invalid").to_string();
    if status != "ok" {
        return Ok(SteamPoll { status, ..Default::default() });
    }
    if v["mode"].as_str() == Some("link") {
        db::config_set(&db, K_STEAM, "1")?;
        db::config_set(&db, K_LAST_ERROR, "")?;
        // Le serveur reprend le SteamID à la liaison, sauf avatar retiré.
        if !cfg_bool(&db, K_AVATAR_OFF)? {
            db::config_set(&db, K_AVATAR_READY, "1")?;
        }
        return Ok(SteamPoll { status, ..Default::default() });
    }
    if v["mode"].as_str() == Some("avatar") {
        db::config_set(&db, K_AVATAR_OFF, "")?;
        db::config_set(&db, K_AVATAR_READY, "1")?;
        return Ok(SteamPoll { status, ..Default::default() });
    }
    let (Some(id), Some(tag), Some(tok)) = (v["install_id"].as_str(), v["tag"].as_str(), v["token"].as_str()) else {
        return Err(AppError::Internal("serveur : réponse Steam invalide".into()));
    };
    let anonymous = v["anonymous"].as_bool().unwrap_or(false);
    // Nouvelle identité : les accusés locaux concernaient une autre installation.
    db::get_conn(&db)?
        .execute("DELETE FROM community_outbox", [])
        .map_err(|e| AppError::Database(e.to_string()))?;
    store_identity(&db, id, tag, tok)?;
    db::config_set(&db, K_STEAM, "1")?;
    apply_avatar(&db, &v)?;
    db::config_set(&db, K_NATION_SENT, "")?;
    db::config_set(&db, K_ANON, if anonymous { "1" } else { "0" })?;
    db::config_set(&db, K_LAST_ERROR, "")?;
    Ok(SteamPoll {
        status,
        tag: Some(tag.to_string()),
        anonymous: Some(anonymous),
        existing: v["existing"].as_bool(),
    })
}

// ── Synchronisation ──────────────────────────────────────────────────────────

#[derive(Serialize, Default)]
pub struct SyncReport {
    pub sent: usize,
    pub duplicates: usize,
    pub rejected: usize,
    pub pending: usize,
    pub error: Option<String>,
}

/// Marque d'une séance envoyée avec ses données de course (D-93) : jamais renvoyée.
const RACE_SENT: &str = "race1";

/// Refus définitifs (jamais renvoyés) vs transitoires (retentés plus tard). Un serveur
/// pas encore à jour refuse le champ `race` : on retentera, sans perdre la séance.
fn is_transient(reason: &str, detail: &str) -> bool {
    reason == "daily_quota" || (reason == "invalid" && detail.contains("race"))
}

/// Envoie les sessions en attente par lots. Sans effet si le partage est désactivé.
#[tauri::command]
pub async fn community_sync(db: State<'_, DbState>) -> Result<SyncReport, AppError> {
    sync(&db).await
}

async fn sync(db: &DbState) -> Result<SyncReport, AppError> {
    // Anonymisation en attente (partage désactivé hors connexion) : prioritaire.
    if cfg_bool(db, K_ANON_PENDING)? {
        match patch_anonymous(db, true, true).await {
            Ok(()) => db::config_set(db, K_ANON_PENDING, "")?,
            // Jamais fait, et plus possible depuis ce PC : la Configuration le dit.
            Err(e) if is_refused(&e) => db::config_set(db, K_LAST_ERROR, REFUSED)?,
            Err(_) => {}
        }
    }
    if !cfg_bool(db, K_ENABLED)? {
        return Ok(SyncReport::default());
    }
    if SYNCING.swap(true, Ordering::SeqCst) {
        return Ok(SyncReport::default());
    }
    let out = sync_inner(db).await;
    if out.as_ref().is_ok_and(|r| r.error.is_none()) {
        let _ = push_profile(db).await;
    }
    SYNCING.store(false, Ordering::SeqCst);
    let report = out?;
    db::config_set(db, K_LAST_ERROR, report.error.as_deref().unwrap_or(""))?;
    Ok(report)
}

/// Applique l'accusé du serveur à la file (synchrone : aucun verrou pendant un appel
/// réseau). Renvoie le nombre de sessions du lot tranchées (reçues ou refusées).
fn apply_ack(db: &DbState, keys: &[String], ack: &Value, report: &mut SyncReport) -> Result<usize, AppError> {
    let conn = db::get_conn(db)?;
    let dbe = |e: rusqlite::Error| AppError::Database(e.to_string());
    let mut settled = std::collections::HashSet::new();
    for k in ack["received"].as_array().into_iter().flatten().filter_map(Value::as_str) {
        if keys.iter().any(|x| x == k) {
            mark(&conn, k, "sent", Some(RACE_SENT), None).map_err(dbe)?;
            settled.insert(k.to_string());
        }
    }
    for rj in ack["rejected"].as_array().into_iter().flatten() {
        let (Some(k), Some(reason)) = (rj["session_key"].as_str(), rj["reason"].as_str()) else { continue };
        if !keys.iter().any(|x| x == k) || settled.contains(k) {
            continue;
        }
        if is_transient(reason, rj["detail"].as_str().unwrap_or_default()) {
            mark(&conn, k, "pending", Some(reason), Some(6 * 3600)).map_err(dbe)?;
            report.error = Some(reason.to_string());
        } else {
            mark(&conn, k, "rejected", Some(reason), None).map_err(dbe)?;
            report.rejected += 1;
        }
        settled.insert(k.to_string());
    }
    // Ni confirmée ni refusée (ne devrait pas arriver) : on retentera.
    for k in keys.iter().filter(|k| !settled.contains(*k)) {
        mark(&conn, k, "pending", Some("unacknowledged"), Some(60)).map_err(dbe)?;
    }
    report.sent += ack["accepted"].as_u64().unwrap_or(0) as usize;
    report.duplicates += ack["duplicates"].as_u64().unwrap_or(0) as usize;
    Ok(settled.len())
}

/// Livrée sans son suffixe de version (« Team WRT 2026 #32:LM » → « team wrt 2026 #32 »).
fn bare_livery(s: &str) -> String {
    let s = s.trim();
    let s = match s.rsplit_once(':') {
        Some((a, b)) if !b.is_empty() && b.chars().all(|c| c.is_ascii_alphanumeric()) => a,
        _ => s,
    };
    s.trim().to_lowercase()
}

/// Écart maximal entre une mesure et la séance qui donne sa version du jeu (s).
const MEASURE_LINK_S: i64 = 24 * 3600;

/// Zones de freinage d'un tour (D-96), relues avant l'envoi : mêmes bornes que le serveur, qui
/// refuserait sinon toute la mesure. `None` si quoi que ce soit cloche.
fn brake_lap(v: &Value) -> Option<Value> {
    let (lap_s, lap_m) = (v["lap_s"].as_f64()?, v["lap_m"].as_f64()?);
    let zones = v["zones"].as_array()?;
    let mark: Vec<f64> = v["mark"].as_array()?.iter().filter_map(Value::as_f64).collect();
    let [at, x, z] = mark[..] else { return None };
    if !(400.0..=700.0).contains(&at) || x.abs() > 50_000.0 || z.abs() > 50_000.0 {
        return None;
    }
    if !(20.0..=1800.0).contains(&lap_s) || !(1000.0..=30_000.0).contains(&lap_m) || !(1..=25).contains(&zones.len()) {
        return None;
    }
    let (mut out, mut prev) = (Vec::new(), 0.0);
    for z in zones {
        let n: Vec<f64> = z.as_array()?.iter().filter_map(Value::as_f64).collect();
        let [from, v_in, v_min, to] = n[..] else { return None };
        if from < prev || to < from || to > lap_m * 1.02 || !(20.0..=450.0).contains(&v_in) || v_min < 0.0 || v_min >= v_in {
            return None;
        }
        prev = to;
        out.push(json!([from, v_in, v_min, to]));
    }
    Some(json!({ "lap_s": lap_s, "lap_m": lap_m, "mark": mark, "zones": out }))
}

/// Mesures en direct pas encore envoyées : `(clé locale, heure, mesure)`. La version du jeu, le
/// tracé et le modèle viennent de la séance du joueur la plus proche, sur ce circuit et avec
/// cette livrée ; sans séance à moins d'un jour, la mesure attend (rien n'est deviné).
fn pending_measures(conn: &Connection, map: &Value, sent: &Value, since: i64) -> rusqlite::Result<Vec<(String, i64, Value)>> {
    let mut out = Vec::new();
    let Some(map) = map.as_object() else { return Ok(out) };
    let mut stmt = conn.prepare(
        "SELECT s.track, s.track_course, s.game_version, r.car_class, r.unique_car_name, r.veh_name
         FROM sessions s JOIN results r ON r.session_id = s.id AND r.is_player = 1
         WHERE s.timestamp BETWEEN ?1 - ?2 AND ?1 + ?2
         ORDER BY ABS(s.timestamp - ?1)",
    )?;
    for (key, m) in map {
        let (Some(at), Some(track), Some(vehicle)) = (m["at"].as_i64(), m["track"].as_str(), m["vehicle"].as_str()) else {
            continue;
        };
        if at < since || sent[key.as_str()].as_i64().is_some_and(|s| s >= at) {
            continue;
        }
        let (lt, livery) = (track.trim().to_lowercase(), bare_livery(vehicle));
        let rows = stmt.query_map(params![at, MEASURE_LINK_S], |r| {
            Ok([r.get::<_, String>(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?])
        })?;
        for row in rows {
            let [venue, course, version, class, model, veh] = row?;
            let course = if course.trim().is_empty() { venue } else { course };
            if course.trim().to_lowercase() != lt
                || bare_livery(&veh) != livery
                || !valid_game_version(&version)
                || class.trim().is_empty()
                || model.trim().is_empty()
            {
                continue;
            }
            let num = |k: &str, lo: f64, hi: f64| m[k].as_f64().filter(|v| (lo..=hi).contains(v));
            let (lane, warm, energy) = (num("lane", 3.0, 90.0), num("warm", 0.1, 60.0), num("energy", 0.0001, 0.9999));
            let brakes = brake_lap(&m["brakes"]);
            if lane.is_some() || warm.is_some() || energy.is_some() || brakes.is_some() {
                let day = chrono::DateTime::from_timestamp(at, 0)
                    .map(|d| d.date_naive().format("%Y-%m-%d").to_string())
                    .unwrap_or_default();
                out.push((
                    key.clone(),
                    at,
                    json!({
                        "game_version": version,
                        "measured_on": day,
                        "track_course": truncate(&course, 120),
                        "car_class": truncate(&class, 32),
                        "car_model": truncate(&model, 120),
                        "lane_s": lane,
                        "warmup_s": warm,
                        "energy_per_lap": energy,
                        "brakes": brakes,
                    }),
                ));
            }
            break;
        }
    }
    Ok(out)
}

fn cfg_json(db: &DbState, key: &str) -> Result<Value, AppError> {
    Ok(cfg(db, key)?.and_then(|v| serde_json::from_str(&v).ok()).unwrap_or(Value::Null))
}

fn load_pending_measures(db: &DbState) -> Result<Vec<(String, i64, Value)>, AppError> {
    let (map, sent, from) = (cfg_json(db, K_MEASURES)?, cfg_json(db, K_MEASURES_SENT)?, since(db)?);
    let conn = db::get_conn(db)?;
    pending_measures(&conn, &map, &sent, from).map_err(|e| AppError::Database(e.to_string()))
}

/// Envoie les mesures en direct (D-93). Accessoire : un échec (coupure, serveur pas encore à
/// jour) ne gêne pas l'envoi des séances, on retentera à la prochaine synchro.
async fn push_measures(db: &DbState, tok: &str) -> Result<(), AppError> {
    let all = load_pending_measures(db)?;
    for chunk in all.chunks(BATCH) {
        let body = json!({ "measures": chunk.iter().map(|(_, _, m)| m).collect::<Vec<_>>() });
        let (code, _) = post_signed(db, tok, "measures", &body).await?;
        if code != 200 {
            break;
        }
        let mut sent = cfg_json(db, K_MEASURES_SENT)?;
        if !sent.is_object() {
            sent = json!({});
        }
        for (key, at, _) in chunk {
            sent[key.as_str()] = json!(at);
        }
        db::config_set(db, K_MEASURES_SENT, &sent.to_string())?;
    }
    Ok(())
}

async fn sync_inner(db: &DbState) -> Result<SyncReport, AppError> {
    let mut report = SyncReport::default();
    let (Some(install), Some(tok)) = (cfg(db, K_INSTALL)?, token(db)?) else {
        report.error = Some("not_registered".into());
        return Ok(report);
    };
    let base = api_base(db)?;
    let http = client(&base)?;

    loop {
        let (batch, _) = pending_payloads(db, &install, BATCH)?;
        if batch.is_empty() {
            break;
        }
        let keys: Vec<String> = batch.iter().filter_map(|v| v["session_key"].as_str().map(String::from)).collect();
        let body = json!({ "sessions": batch }).to_string();
        let sent = http
            .post(format!("{base}/sessions"))
            .bearer_auth(&tok)
            .header("content-type", "application/json")
            .header("content-digest", content_digest(body.as_bytes()))
            .body(body)
            .send()
            .await;

        // Coupure, serveur injoignable, surcharge : tout le lot reste en attente.
        let fail = |report: &mut SyncReport, msg: String, retry: i64| -> Result<(), AppError> {
            let conn = db::get_conn(db)?;
            for k in &keys {
                mark(&conn, k, "pending", Some("transient"), Some(retry)).map_err(|e| AppError::Database(e.to_string()))?;
            }
            report.error = Some(msg);
            Ok(())
        };
        let resp = match sent {
            Ok(r) => r,
            Err(e) => {
                fail(&mut report, format!("network: {e}"), 60)?;
                break;
            }
        };
        let code = resp.status().as_u16();
        if code == 403 {
            let body: Value = resp.json().await.unwrap_or(Value::Null);
            if body["error"].as_str() == Some("steam_required") {
                // Installation d'avant la connexion obligatoire : à lier à Steam.
                db::config_set(db, K_STEAM, "")?;
                fail(&mut report, "steam_required".into(), 3600)?;
                break;
            }
            fail(&mut report, "http_403".into(), 3600)?;
            break;
        }
        if code != 200 {
            let retry = resp
                .headers()
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or(60);
            fail(&mut report, format!("http_{code}"), retry.max(60))?;
            break;
        }
        // Accusé illisible (réponse tronquée) : rien n'est considéré comme reçu, le lot
        // repartira ; le serveur le reconnaîtra (idempotence) sans doublon.
        let ack: Value = match resp.json().await {
            Ok(v) => v,
            Err(e) => {
                fail(&mut report, format!("bad_ack: {e}"), 60)?;
                break;
            }
        };
        let settled = apply_ack(db, &keys, &ack, &mut report)?;
        if settled > 0 && ack["received"].as_array().is_some_and(|a| !a.is_empty()) {
            db::config_set(db, K_LAST_SENT, &now().to_string())?;
        }
        // Un lot entièrement reporté (quota) : inutile d'insister maintenant.
        if settled == 0 || report.error.is_some() {
            break;
        }
    }
    if report.error.is_none() {
        let _ = push_measures(db, &tok).await;
    }
    // Une fois par lancement : le serveur note la visite et la version de l'app (User-Agent),
    // même quand il n'y a rien à envoyer. Accessoire : un échec sera retenté à la synchro suivante.
    if !HELLO_SENT.swap(true, Ordering::SeqCst) {
        let ok = http.post(format!("{base}/hello")).bearer_auth(&tok).send().await
            .is_ok_and(|r| r.status().is_success());
        if !ok {
            HELLO_SENT.store(false, Ordering::SeqCst);
        }
    }
    report.pending = pending_payloads(db, &install, 0)?.1;
    Ok(report)
}

// ── Lectures publiques (page « Classement », lot 4) ──────────────────────────

/// Routes publiques autorisées (agrégats seulement ; aucune donnée personnelle).
const PUBLIC_ROUTES: [&str; 14] = [
    "stats",
    "combos",
    // Données de course de la communauté (D-93) : perte au stand, conso, usure.
    "combos/race",
    "combos/detail",
    "combos/leaderboard",
    "combos/position",
    "combos/compare",
    // Vues dérivées : paliers calculés sur la base, index des voitures, effet d'un patch.
    "tiers",
    "cars",
    "patch",
    // Combos classés d'un pilote public (même contenu que sa page sur le site).
    "drivers/profile",
    // Partage des setups : table de crans d'une voiture, setups publiés. Un setup avec
    // son contenu passe par `community_setup_item` (jeton exigé, D-70).
    "notches",
    "setups",
    "setups/facets",
];

/// Lecture publique du service (sans jeton). `null` si le combo n'existe pas (404).
#[tauri::command]
pub async fn community_public(
    route: String,
    query: Vec<(String, String)>,
    db: State<'_, DbState>,
) -> Result<Value, AppError> {
    public_inner(&db, &route, &query).await
}

async fn public_inner(db: &DbState, route: &str, query: &[(String, String)]) -> Result<Value, AppError> {
    if !PUBLIC_ROUTES.contains(&route) {
        return Err(AppError::Unsupported(format!("route : {route}")));
    }
    let base = api_base(db)?;
    let resp = client(&base)?
        .get(format!("{base}/{route}"))
        .query(query)
        .send()
        .await
        .map_err(net_err)?;
    match resp.status().as_u16() {
        200 => resp.json().await.map_err(net_err),
        404 => Ok(Value::Null),
        code => Err(AppError::Internal(format!("serveur : HTTP {code}"))),
    }
}

// ── Partage des setups (actif avec le partage de classement, D-91) ──────────

/// Jeton si le partage des setups est permis : partage communautaire activé (installation
/// enregistrée). Plus d'interrupteur à part depuis le 2026-12-18 (D-91). Sinon rien ne part.
fn sharing_token(db: &DbState) -> Result<Option<String>, AppError> {
    if !cfg_bool(db, K_ENABLED)? {
        return Ok(None);
    }
    token(db)
}

/// Envoi authentifié avec empreinte `Content-Digest` (refus du serveur si le corps reçu diffère).
async fn post_signed(db: &DbState, tok: &str, route: &str, body: &Value) -> Result<(u16, Value), AppError> {
    let base = api_base(db)?;
    let raw = body.to_string();
    let resp = client(&base)?
        .post(format!("{base}/{route}"))
        .bearer_auth(tok)
        .header("content-type", "application/json")
        .header("content-digest", content_digest(raw.as_bytes()))
        .body(raw)
        .send()
        .await
        .map_err(net_err)?;
    let code = resp.status().as_u16();
    Ok((code, resp.json().await.unwrap_or(Value::Null)))
}

fn server_err(code: u16, v: &Value) -> AppError {
    let what = v["error"].as_str().unwrap_or("");
    AppError::Internal(format!("serveur : HTTP {code} {what}").trim().to_string())
}

/// Questions que l'ingénieur n'a pas comprises (D-132), envoyées quand le pilote le demande.
/// Volontairement sans jeton, ni celui du partage ni celui de lecture : le serveur ne peut pas
/// savoir de qui viennent les phrases.
#[tauri::command]
pub async fn community_send_phrases(phrases: Value, db: State<'_, DbState>) -> Result<(), AppError> {
    let base = api_base(&db)?;
    let raw = json!({ "app_version": env!("CARGO_PKG_VERSION"), "phrases": phrases }).to_string();
    let resp = client(&base)?
        .post(format!("{base}/phrases"))
        .header("content-type", "application/json")
        .header("content-digest", content_digest(raw.as_bytes()))
        .body(raw)
        .send()
        .await
        .map_err(net_err)?;
    match resp.status().as_u16() {
        204 => Ok(()),
        code => Err(server_err(code, &resp.json().await.unwrap_or(Value::Null))),
    }
}

/// Déclare la table de crans apprise pour une voiture (donnée du jeu : texte du garage par
/// index). `false` si le partage n'est pas permis (rien n'est envoyé).
#[tauri::command]
pub async fn community_notches_push(car_key: String, table: Value, db: State<'_, DbState>) -> Result<bool, AppError> {
    let Some(tok) = sharing_token(&db)? else { return Ok(false) };
    match post_signed(&db, &tok, "notches", &json!({ "car_key": car_key, "table": table })).await? {
        (200, _) => Ok(true),
        (c, v) => Err(server_err(c, &v)),
    }
}

/// Publie un setup du pilote (action explicite) : contenu relu en base, notes remplacées
/// par celles choisies, chemin local du véhicule retiré. Rend `{ id, version }`.
#[tauri::command]
pub async fn community_setup_publish(
    setup_id: i64,
    meta: Value,
    db: State<'_, DbState>,
) -> Result<Value, AppError> {
    let Some(tok) = sharing_token(&db)? else {
        return Err(AppError::Unsupported("sharing_off".into()));
    };
    let s = |k: &str| meta[k].as_str().unwrap_or("").to_string();
    let notes = s("notes");
    let (_, svm) = crate::commands::setups::shareable_svm(&db, setup_id, &notes)?;
    let mut body = json!({
        "car_key": s("car_key"),
        "car_class": s("car_class"),
        "car_model": s("car_model"),
        "track": s("track"),
        "name": s("name"),
        "setup_type": s("setup_type"),
        "notes": truncate(notes.trim(), 1000),
        "svm": svm,
        "best_lap": meta["best_lap"].as_f64(),
        "game_version": meta["game_version"].as_str(),
    });
    // Ce que le setup a roulé chez l'auteur (setup chargé reconnu en piste), s'il est connu.
    let laps = lap_counts(&meta);
    if let (Some(obj), Some(l)) = (body.as_object_mut(), laps.as_ref()) {
        obj.extend(l.clone());
    }
    match post_signed(&db, &tok, "setups", &body).await? {
        (201, v) => Ok(v),
        // Serveur d'avant ces champs (schéma strict) : on republie sans eux.
        (400, _) if laps.is_some() => {
            if let Some(obj) = body.as_object_mut() {
                for k in LAP_FIELDS {
                    obj.remove(k);
                }
            }
            match post_signed(&db, &tok, "setups", &body).await? {
                (201, v) => Ok(v),
                (c, v) => Err(server_err(c, &v)),
            }
        }
        (c, v) => Err(server_err(c, &v)),
    }
}

/// Nombres de tours publiés avec un setup (entiers ≥ 0, propres et pluie ≤ total).
const LAP_FIELDS: [&str; 3] = ["laps", "clean_laps", "wet_laps"];

/// Les nombres de tours de `meta`, s'ils sont tous présents et cohérents ; sinon rien.
pub fn lap_counts(meta: &Value) -> Option<serde_json::Map<String, Value>> {
    let n = |k: &str| meta[k].as_u64().filter(|x| *x <= 100_000);
    let (laps, clean, wet) = (n("laps")?, n("clean_laps")?, n("wet_laps")?);
    if laps == 0 || clean > laps || wet > laps {
        return None;
    }
    let mut m = serde_json::Map::new();
    m.insert("laps".into(), json!(laps));
    m.insert("clean_laps".into(), json!(clean));
    m.insert("wet_laps".into(), json!(wet));
    Some(m)
}

/// Jeton de lecture des setups partagés, pour une app sans partage communautaire :
/// installation anonyme créée à la première demande (`/register`), qui n'envoie rien
/// d'autre et ne sert qu'à lire le contenu d'un setup (D-70). Rangé à part de l'identité
/// Steam (`K_TOKEN`) pour ne rien changer au parcours « Partager ».
const K_READER_TOKEN: &str = "community_reader_token_enc";

fn reader_token(db: &DbState) -> Result<Option<String>, AppError> {
    match cfg(db, K_READER_TOKEN)? {
        Some(enc) => Ok(decrypt_key(&enc).ok().filter(|t| !t.is_empty())),
        None => Ok(None),
    }
}

async fn new_reader_token(db: &DbState) -> Result<String, AppError> {
    let base = api_base(db)?;
    let resp = client(&base)?.post(format!("{base}/register")).send().await.map_err(net_err)?;
    if resp.status().as_u16() != 201 {
        return Err(AppError::Internal(format!("serveur : HTTP {}", resp.status().as_u16())));
    }
    let v: Value = resp.json().await.map_err(net_err)?;
    let Some(tok) = v["token"].as_str() else {
        return Err(AppError::Internal("serveur : réponse d'enregistrement invalide".into()));
    };
    db::config_set(db, K_READER_TOKEN, &encrypt_key(tok)?)?;
    Ok(tok.to_string())
}

/// Un setup publié AVEC son contenu `.svm` : le serveur ne le donne qu'à une app identifiée
/// (le site renvoie vers l'app). Jeton du partage communautaire s'il existe, sinon jeton de
/// lecture (créé au besoin, recréé une fois s'il est refusé). `download` compte un
/// téléchargement. `null` si le setup n'existe plus.
#[tauri::command]
pub async fn community_setup_item(id: i64, download: bool, db: State<'_, DbState>) -> Result<Value, AppError> {
    setup_item_inner(&db, id, download).await
}

async fn setup_item_inner(db: &DbState, id: i64, download: bool) -> Result<Value, AppError> {
    let base = api_base(db)?;
    let own = token(db)?;
    let mut tok = match own.clone() {
        Some(t) => t,
        None => match reader_token(db)? {
            Some(t) => t,
            None => new_reader_token(db).await?,
        },
    };
    let query = [("id", id.to_string()), ("download", if download { "1" } else { "0" }.to_string())];
    for attempt in 0..2 {
        let resp = client(&base)?
            .get(format!("{base}/setups/item"))
            .query(&query)
            .bearer_auth(&tok)
            .send()
            .await
            .map_err(net_err)?;
        match resp.status().as_u16() {
            200 => return resp.json().await.map_err(net_err),
            404 => return Ok(Value::Null),
            // Jeton de lecture effacé côté serveur : on en reprend un, une fois. Le jeton
            // communautaire refusé passe aussi au jeton de lecture (le parcours « Partager »
            // gère sa propre reconnexion).
            401 if attempt == 0 => tok = new_reader_token(db).await?,
            code => return Err(AppError::Internal(format!("serveur : HTTP {code}"))),
        }
    }
    Err(AppError::Internal("serveur : HTTP 401".into()))
}

/// Mes setups publiés (toutes versions) ; liste vide si le partage n'est pas permis.
#[tauri::command]
pub async fn community_setups_mine(db: State<'_, DbState>) -> Result<Value, AppError> {
    let Some(tok) = sharing_token(&db)? else { return Ok(json!({ "setups": [] })) };
    let base = api_base(&db)?;
    let resp = client(&base)?.get(format!("{base}/setups/mine")).bearer_auth(tok).send().await.map_err(net_err)?;
    match resp.status().as_u16() {
        200 => resp.json().await.map_err(net_err),
        code => Err(AppError::Internal(format!("serveur : HTTP {code}"))),
    }
}

/// Retire une version publiée (ou toutes les versions de ce setup avec `all`).
#[tauri::command]
pub async fn community_setup_delete(id: i64, all: bool, db: State<'_, DbState>) -> Result<u32, AppError> {
    let Some(tok) = token(&db)? else { return Err(AppError::Unsupported("not_registered".into())) };
    let base = api_base(&db)?;
    let resp = client(&base)?
        .delete(format!("{base}/setups/item"))
        .query(&[("id", id.to_string()), ("all", if all { "1" } else { "0" }.to_string())])
        .bearer_auth(tok)
        .send()
        .await
        .map_err(net_err)?;
    let code = resp.status().as_u16();
    let v: Value = resp.json().await.unwrap_or(Value::Null);
    match code {
        200 => Ok(v["deleted"].as_u64().unwrap_or(0) as u32),
        404 => Ok(0),
        c => Err(server_err(c, &v)),
    }
}

/// Briefing des adversaires : noms vus dans la séance → pilotes partagés sous leur nom
/// (le serveur ne renvoie jamais un anonyme). Envoyés dans le corps, pas dans l'adresse.
#[tauri::command]
pub async fn community_briefing(
    track: String,
    course: String,
    car_class: Option<String>,
    names: Vec<String>,
    db: State<'_, DbState>,
) -> Result<Value, AppError> {
    let names: Vec<String> = names
        .into_iter()
        .map(|n| truncate(n.trim(), 64))
        .filter(|n| !n.is_empty())
        .take(64)
        .collect();
    if names.is_empty() {
        return Ok(json!({ "reference": null, "drivers": 0, "found": [] }));
    }
    let mut body = json!({ "track": track, "course": course, "names": names });
    if let Some(c) = car_class.filter(|c| !c.is_empty()) {
        body["class"] = json!(c);
    }
    let base = api_base(&db)?;
    let resp = client(&base)?.post(format!("{base}/briefing")).json(&body).send().await.map_err(net_err)?;
    match resp.status().as_u16() {
        200 => resp.json().await.map_err(net_err),
        code => Err(AppError::Internal(format!("serveur : HTTP {code}"))),
    }
}

/// Rival de la semaine : duel en cours et bilan (jeton requis). `null` sans partage.
#[tauri::command]
pub async fn community_rival(db: State<'_, DbState>) -> Result<Value, AppError> {
    let Some(tok) = token(&db)? else { return Ok(Value::Null) };
    let base = api_base(&db)?;
    let resp = client(&base)?.get(format!("{base}/rival")).bearer_auth(tok).send().await.map_err(net_err)?;
    match resp.status().as_u16() {
        200 => resp.json().await.map_err(net_err),
        code => Err(AppError::Internal(format!("serveur : HTTP {code}"))),
    }
}

/// Inscription au rival de la semaine (désactivée par défaut).
#[tauri::command]
pub async fn community_set_rival(on: bool, db: State<'_, DbState>) -> Result<bool, AppError> {
    match patch_me(&db, json!({ "rival": on })).await? {
        (c, v) if (200..300).contains(&c) => Ok(v["rival"].as_bool().unwrap_or(on)),
        (c, _) => Err(AppError::Internal(format!("serveur : HTTP {c}"))),
    }
}

#[derive(Serialize)]
pub struct MyCombo {
    pub track: String,
    pub track_course: String,
    pub car_class: String,
    pub car_model: String,
    pub best: f64,
    pub last_played: i64,
    /// Secteurs de ce meilleur tour (absents si le jeu ne les a pas écrits) :
    /// écarts par secteur face au record dans la page Classements.
    pub best_s1: Option<f64>,
    pub best_s2: Option<f64>,
    pub best_s3: Option<f64>,
    /// Session de ce meilleur tour : clic sur l'écart au 1er → la session.
    pub best_session_id: Option<i64>,
}

/// Filtres de la page Classements (mêmes règles que le serveur : `session`, `mode`) et
/// version « majeure.mineure » comme le serveur (`>=` ou `=` si `version_exact`).
#[derive(Debug, Default, Deserialize)]
pub struct MyCombosFilter {
    pub session: Option<String>,
    pub mode: Option<String>,
    pub version: Option<String>,
    pub version_exact: Option<bool>,
}

/// Meilleur tour du joueur par combo circuit × tracé × classe (base locale, tours
/// valides hors stands, sur le sec) : sert à le placer dans les classements.
#[tauri::command]
pub fn community_my_combos(
    db: State<'_, DbState>,
    filters: Option<MyCombosFilter>,
) -> Result<Vec<MyCombo>, AppError> {
    my_combos_inner(&db, &filters.unwrap_or_default())
}

fn my_combos_inner(db: &DbState, f: &MyCombosFilter) -> Result<Vec<MyCombo>, AppError> {
    let conn = db::get_conn(db)?;
    let dbe = |e: rusqlite::Error| AppError::Database(e.to_string());
    let mut extra = String::new();
    match f.session.as_deref() {
        Some("race") => extra.push_str(" AND s.session_type = 'Race'"),
        Some("qualify") => extra.push_str(" AND s.session_type LIKE 'Qual%'"),
        Some("practice") => extra.push_str(" AND (s.session_type LIKE 'Practice%' OR s.session_type LIKE 'Warmup%')"),
        _ => {}
    }
    match f.mode.as_deref() {
        Some("online") => extra.push_str(" AND s.setting = 'Multiplayer'"),
        Some("offline") => extra.push_str(" AND s.setting <> 'Multiplayer'"),
        _ => {}
    }
    let mut params: Vec<String> = Vec::new();
    if let Some(v) = f.version.as_deref().filter(|v| !v.is_empty() && *v != "all") {
        // Comparaison sur `game_minor` des deux côtés : le choix vaut « 1.42 », la base « 1.4200 ».
        let wanted = game_minor(v);
        let exact = f.version_exact.unwrap_or(false);
        let mut stmt = conn.prepare("SELECT DISTINCT game_version FROM sessions").map_err(dbe)?;
        let all = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(dbe)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(dbe)?;
        params = all
            .into_iter()
            .filter(|g| match crate::commands::queries::compare_versions(&game_minor(g), &wanted) {
                std::cmp::Ordering::Equal => true,
                std::cmp::Ordering::Greater => !exact,
                std::cmp::Ordering::Less => false,
            })
            .collect();
        // Aucune version retenue : `IN ()` est valide en SQLite et ne garde rien.
        let marks = vec!["?"; params.len()].join(", ");
        extra.push_str(&format!(" AND s.game_version IN ({marks})"));
    }
    let sql = format!(
        "SELECT s.track, CASE WHEN s.track_course = '' THEN s.track ELSE s.track_course END,
                r.car_class, r.unique_car_name, l.lap_time, s.timestamp, l.fcompound, l.rcompound,
                l.s1, l.s2, l.s3, s.id
         FROM laps l
         JOIN results r ON r.id = l.result_id AND r.is_player = 1
         JOIN sessions s ON s.id = l.session_id
         WHERE l.is_valid = 1 AND l.is_pit = 0 AND l.lap_time > 20 AND l.lap_time < 1200
           AND r.car_class <> '' AND r.unique_car_name <> ''{extra}"
    );
    let mut stmt = conn.prepare(&sql).map_err(dbe)?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(params.iter()), |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                [r.get::<_, Option<f64>>(8)?, r.get::<_, Option<f64>>(9)?, r.get::<_, Option<f64>>(10)?],
                r.get::<_, i64>(11)?,
            ))
        })
        .map_err(dbe)?;
    let mut map: std::collections::HashMap<(String, String, String), MyCombo> = std::collections::HashMap::new();
    for row in rows {
        let (track, course, class, car, time, ts, cf, cr, sec, sid) = row.map_err(dbe)?;
        if is_wet(&cf) || is_wet(&cr) {
            continue;
        }
        let e = map.entry((track.clone(), course.clone(), class.clone())).or_insert(MyCombo {
            track,
            track_course: course,
            car_class: class,
            car_model: car.clone(),
            best: f64::MAX,
            last_played: 0,
            best_s1: None,
            best_s2: None,
            best_s3: None,
            best_session_id: None,
        });
        if time < e.best {
            e.best = r3(time);
            e.car_model = car;
            e.best_session_id = Some(sid);
            // Secteurs gardés seulement s'ils sont tous trois connus et positifs.
            let ok = sec.iter().all(|v| v.is_some_and(|x| x > 0.0));
            e.best_s1 = if ok { sec[0].map(r3) } else { None };
            e.best_s2 = if ok { sec[1].map(r3) } else { None };
            e.best_s3 = if ok { sec[2].map(r3) } else { None };
        }
        e.last_played = e.last_played.max(ts);
    }
    let mut out: Vec<MyCombo> = map.into_values().collect();
    out.sort_by(|a, b| b.last_played.cmp(&a.last_played));
    Ok(out)
}

// ── Tests ────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_http_only_to_this_very_machine() {
        assert_eq!(checked_base("https://lmu.test/").unwrap(), "https://lmu.test/api/v1");
        assert_eq!(checked_base(DEFAULT_URL).unwrap(), format!("{DEFAULT_URL}/api/v1"));
        assert_eq!(checked_base(" http://localhost:8787 ").unwrap(), "http://localhost:8787/api/v1");
        assert!(checked_base("http://127.0.0.1:8787").is_ok() && checked_base("http://[::1]:8787").is_ok());
        for bad in [
            "http://localhost.evil.example", "http://127.0.0.1.evil.example", "http://127.0.0.1@evil.example",
            "http://localhost:80@evil.example", "https://user:pw@evil.example", "http://192.168.1.10", "http://lmu.test",
            "ftp://localhost", "https://lmu.test/?x=", "pas une adresse", "",
        ] {
            assert!(checked_base(bad).is_err(), "{bad:?} refusée");
        }
    }

    #[test]
    fn going_anonymous_asks_for_a_new_tag() {
        assert_eq!(anonymity_body(true, true), json!({"anonymous": true, "rotate_tag": true}));
        assert_eq!(anonymity_body(true, false), json!({"anonymous": true}), "déjà anonyme");
        assert_eq!(anonymity_body(false, true), json!({"anonymous": false}), "retour au nom : même repère");
        assert!(valid_tag("#0a9f"));
        for bad in ["0a9f", "#0A9F", "#0a9", "#0a9f1", "#0a9g", "#é12", "", "#"] {
            assert!(!valid_tag(bad), "{bad:?}");
        }
        let st = db::state_from(db::open_test_db());
        assert!(becomes_anonymous(&st, true).unwrap() && !becomes_anonymous(&st, false).unwrap());
        db::config_set(&st, K_ANON, "1").unwrap();
        assert!(!becomes_anonymous(&st, true).unwrap(), "déjà anonyme");
        db::config_set(&st, K_ANON_PENDING, "1").unwrap();
        assert!(becomes_anonymous(&st, true).unwrap(), "passage pas encore confirmé par le serveur");
        db::config_set(&st, K_TAG, "#d3c7").unwrap();
        let tag = || cfg(&st, K_TAG).unwrap().unwrap();
        // Ancien serveur (pas de `tag`), réponse illisible ou mal formée : rien ne change.
        for me in [json!({"anonymous": true}), Value::Null, json!({"tag": "#XYZ!"}), json!({"tag": 12})] {
            apply_new_tag(&st, &me).unwrap();
            assert_eq!(tag(), "#d3c7");
        }
        apply_new_tag(&st, &json!({"anonymous": true, "tag": "#0a9f"})).unwrap();
        assert_eq!(tag(), "#0a9f");
    }

    /// Faux serveur : répond `code` à chaque demande ; rend son adresse.
    fn server_answering(code: u16) -> String {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        std::thread::spawn(move || {
            for c in server.incoming() {
                let Ok(mut c) = c else { return };
                let _ = c.read(&mut [0u8; 4096]);
                let _ = c.write_all(format!("HTTP/1.1 {code} X\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes());
            }
        });
        url
    }

    /// Audit du 01/01, P-1 : second PC connecté avec le même compte Steam, le premier annonçait
    /// « Tes données ont été effacées du serveur » alors que tout y restait.
    #[test]
    fn a_refused_pc_never_claims_the_data_is_gone() {
        let _vault = vault::TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let pc = |code: u16| {
            let st = db::state_from(db::open_test_db());
            db::config_set(&st, K_URL, &server_answering(code)).unwrap();
            store_identity(&st, "8a9bfad8-c61c-4c59-9395-5fe91731f379", "#d3c7", "jeton-de-test").unwrap();
            for k in [K_ENABLED, K_STEAM] {
                db::config_set(&st, k, "1").unwrap();
            }
            st
        };
        tauri::async_runtime::block_on(async {
            // Refus : une erreur à chaque demande, et un PC qui peut se reconnecter avec Steam.
            let (a, b, c) = (pc(401), pc(401), pc(401));
            for (st, out) in [(&a, delete_inner(&a).await), (&b, disable_inner(&b).await), (&c, set_anonymous_inner(&c, true).await)] {
                assert!(out.is_err_and(|e| is_refused(&e)));
                let s = status(st).unwrap();
                assert!(!s.registered && !s.enabled && s.vault_tag.is_none());
            }
            // Partage coupé hors connexion, puis refusé : plus d'essai en boucle, et c'est dit.
            let d = pc(401);
            db::config_set(&d, K_ENABLED, "0").unwrap();
            db::config_set(&d, K_ANON_PENDING, "1").unwrap();
            sync(&d).await.unwrap();
            assert_eq!(status(&d).unwrap().last_error.as_deref(), Some(REFUSED));
            assert!(!cfg_bool(&d, K_ANON_PENDING).unwrap());

            // Effacé pour de bon : succès. Serveur en panne : erreur, rien n'est oublié ici.
            assert!(!delete_inner(&pc(204)).await.unwrap().registered);
            let e = pc(503);
            assert!(delete_inner(&e).await.is_err_and(|e| !is_refused(&e)));
            assert!(disable_inner(&e).await.unwrap().registered);
            assert!(cfg_bool(&e, K_ANON_PENDING).unwrap(), "anonymisation retentée plus tard");
        });
        vault::clear();
    }

    fn rl(n: i64, time: Option<f64>, et: f64, pit: bool, fuel: f64, wear: f64) -> RaceLap {
        RaceLap {
            lap_num: n,
            time,
            et: Some(et),
            is_pit: pit,
            is_valid: !pit,
            fuel_used: Some(fuel),
            wear: [Some(wear); 4],
            compound: "0,Medium".into(),
        }
    }

    /// Course de Spa du 2026-08 (fichier de résultats de Cris) : arrêt au tour 3, tour 4 sans temps.
    fn spa() -> Vec<RaceLap> {
        let mut v = vec![
            rl(1, None, 69.6425, false, 0.035, 0.992),
            rl(2, Some(151.1036), 236.3983, false, 0.031, 0.984),
            rl(3, Some(168.1108), 387.5018, true, 0.031, 0.969),
            rl(4, None, 555.6126, false, 0.031, 0.957),
            rl(5, Some(149.2262), 725.9468, false, 0.035, 0.945),
        ];
        v[0].is_valid = false;
        v[3].is_valid = false;
        v
    }

    #[test]
    fn stop_loss_matches_app() {
        // (168,11 + 170,34) − 2 × 150,16 (médiane des tours propres 151,10 et 149,23)
        let s = block_stop_losses(&spa());
        assert_eq!(s.len(), 1);
        assert!((s[0] - (168.1108 + (725.9468 - 555.6126) - (151.1036 + 149.2262))).abs() < 0.01, "{s:?}");
        // Arrêt au 1er tour (départ des stands) : écarté.
        let mut first = spa();
        first[0].is_pit = true;
        first[2].is_pit = false;
        first[2].is_valid = true;
        assert!(block_stop_losses(&first).is_empty());
    }

    #[test]
    fn race_summary_rules() {
        let r = race_summary(&spa(), "Race", 1.0, 2.0).expect("un arrêt mesuré");
        assert_eq!(r["stops"].as_array().unwrap().len(), 1);
        // 2 tours propres seulement : ni conso ni usure.
        assert!(r["fuel_per_lap"].is_null());
        assert_eq!(r["tire_mult"], 2.0);
        assert_eq!(r["compound"], "Medium");
        assert!(race_summary(&spa(), "Qualify1", 1.0, 1.0).is_none());
        // Essais sans arrêt, 6 tours propres : conso et usure (pneu le plus sollicité, en %).
        let mut laps: Vec<RaceLap> = (1..=7).map(|n| rl(n, Some(100.0 + n as f64 * 0.1), n as f64 * 100.0, false, 0.03, 1.0 - n as f64 * 0.008)).collect();
        laps[4].wear[2] = Some(laps[4].wear[2].unwrap() - 0.004);
        let p = race_summary(&laps, "Practice1", 0.0, 1.0).expect("6 tours propres");
        assert_eq!(p["fuel_per_lap"], 0.03);
        assert_eq!(p["wear_per_lap"], 0.8);
        // Le jeu arrondit à 1/255 : la moyenne retrouve la vraie conso, pas le palier ; un tour
        // avec un blocage de roue ne compte pas.
        let mut laps = laps;
        for (i, f) in [0.024, 0.024, 0.02, 0.024, 0.02, 0.024, 0.02].into_iter().enumerate() {
            laps[i].fuel_used = Some(f);
        }
        for l in laps.iter_mut().skip(5) {
            l.wear[0] = l.wear[0].map(|w| w - 0.05);
        }
        let q = race_summary(&laps, "Practice1", 1.0, 1.0).unwrap();
        assert_eq!(q["fuel_per_lap"], 0.022);
        assert!(q["wear_per_lap"].as_f64().unwrap() < 1.0, "{q}");
        assert!(p["fuel_mult"].is_null(), "multiplicateur inconnu (0) : non envoyé");
        assert_eq!(p["green_laps"], 6);
    }

    #[test]
    fn live_measures_take_version_from_the_session() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE sessions (id INTEGER, timestamp INTEGER, track TEXT, track_course TEXT, game_version TEXT);
             CREATE TABLE results (session_id INTEGER, is_player INTEGER, car_class TEXT, unique_car_name TEXT, veh_name TEXT);
             INSERT INTO sessions VALUES (1, 150000, 'Spa', 'Spa', '1.4200'), (2, 200000, 'Spa', 'Spa', '1.5000'), (3, 200300, 'Monza', 'Monza', '1.5000');
             INSERT INTO results VALUES (1,1,'GT3','BMW M4 LMGT3','Team WRT 2026 #32:LM'), (2,1,'GT3','BMW M4 LMGT3','Team WRT 2026 #32:LM'),
               (2,0,'GT3','Ferrari','Autre #1:LM'), (3,1,'GT3','BMW M4 LMGT3','Team WRT 2026 #32:LM');",
        )
        .unwrap();
        let m = json!({
            "a": { "track": "SPA", "vehicle": "Team WRT 2026 #32:ELMS", "at": 200300, "lane": 24.5, "energy": 0.05 },
            "autre livree": { "track": "Spa", "vehicle": "Autre #1:LM", "at": 200300, "lane": 24.5 },
            "trop loin": { "track": "Spa", "vehicle": "Team WRT 2026 #32:LM", "at": 900000, "lane": 24.5 },
            "hors bornes": { "track": "Spa", "vehicle": "Team WRT 2026 #32:LM", "at": 200300, "lane": 500.0 },
        });
        let got = pending_measures(&conn, &m, &Value::Null, 0).unwrap();
        assert_eq!(got.len(), 1, "{got:?}");
        assert_eq!(got[0].2["game_version"], "1.5000", "la séance la plus proche, sur ce circuit");
        assert_eq!(got[0].2["car_model"], "BMW M4 LMGT3");
        assert!(got[0].2["warmup_s"].is_null());
        assert!(pending_measures(&conn, &m, &json!({ "a": 200300 }), 0).unwrap().is_empty(), "déjà envoyée");
        assert!(pending_measures(&conn, &m, &Value::Null, 200301).unwrap().is_empty(), "avant l'activation du partage");
    }

    #[test]
    fn brake_lap_is_checked_before_sending() {
        let ok = json!({ "lap_s": 138.2, "lap_m": 6975, "mark": [505, -120, 340], "zones": [[310, 245, 72, 420], [2300, 280, 150, 2420]] });
        assert_eq!(brake_lap(&ok).unwrap()["zones"].as_array().unwrap().len(), 2);
        assert!(brake_lap(&Value::Null).is_none());
        for zones in [json!([]), json!([[310, 245, 72]]), json!([[310, 72, 245, 420]]), json!([[2300, 280, 150, 2420], [310, 245, 72, 420]]), json!([[6900, 245, 72, 9000]])] {
            assert!(brake_lap(&json!({ "lap_s": 138.2, "lap_m": 6975, "mark": [505, -120, 340], "zones": zones })).is_none(), "{zones}");
        }
        assert!(brake_lap(&json!({ "lap_s": 138.2, "lap_m": 6975, "zones": [[310, 245, 72, 420]] })).is_none(), "repère absent");
    }

    #[test]
    fn old_server_refusing_race_is_transient() {
        assert!(is_transient("invalid", "race: Unrecognized key(s) in object: 'race'"));
        assert!(!is_transient("invalid", "best_lap.time: Number must be greater than 20"));
        assert!(is_transient("daily_quota", ""));
    }

    #[test]
    fn base64_rfc4648_vectors() {
        for (i, o) in [("", ""), ("f", "Zg=="), ("fo", "Zm8="), ("foo", "Zm9v"), ("foob", "Zm9vYg=="), ("foobar", "Zm9vYmFy")] {
            assert_eq!(b64(i.as_bytes()), o);
        }
    }

    #[test]
    fn content_digest_matches_server_format() {
        // sha256("abc") en base64 — même calcul que `digestMatches` côté serveur.
        assert_eq!(content_digest(b"abc"), "sha-256=:ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=:");
    }

    #[test]
    fn aids_and_compounds() {
        let a = parse_aids("PlayerControl,TC=2,Clutch,AutoBlip");
        assert_eq!(a["tc"], 2);
        assert_eq!(a["brake_help"], false);
        let b = parse_aids("PlayerControl,BrakingHelp=2,SteeringHelp=1,AutoShift=3");
        assert_eq!(b["brake_help"], true);
        assert_eq!(b["steer_help"], true);
        assert_eq!(b["auto_shift"], true);
        assert_eq!(compound_name("0,Soft").as_deref(), Some("Soft"));
        assert_eq!(compound_name("").as_deref(), None);
        assert!(is_wet("Wet"));
        assert!(!is_wet("Medium"));
        assert!(lap_counts(&json!({"laps": 12, "clean_laps": 9, "wet_laps": 3})).is_some());
        assert!(lap_counts(&json!({"laps": 12, "clean_laps": 13, "wet_laps": 0})).is_none());
        assert!(lap_counts(&json!({"laps": 0, "clean_laps": 0, "wet_laps": 0})).is_none());
        assert!(lap_counts(&json!({"laps": 5})).is_none());
        assert!(lap_counts(&json!({})).is_none());
        assert!(valid_game_version("1.4200"));
        assert!(!valid_game_version(""));
        assert!(!valid_game_version("1.42.1"));
    }

    fn seed(conn: &Connection) -> i64 {
        conn.execute(
            "INSERT INTO xml_index (filename, file_path, mtime) VALUES ('2026_09_22_21_35_23-99R1.xml', 'x', 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO sessions (xml_id, session_type, timestamp, track, track_course, setting, game_version)
             VALUES (1, 'Race', 1790105416, 'Michelin Raceway Road Atlanta', 'Michelin Raceway Road Atlanta', 'Multiplayer', '1.4200')",
            [],
        )
        .unwrap();
        // Le joueur + un autre pilote (dont les tours ne doivent JAMAIS partir).
        conn.execute(
            "INSERT INTO results (session_id, driver_name, is_player, car_class, unique_car_name, control_aids)
             VALUES (1, 'Cris Tof', 1, 'GT3', 'Lamborghini Huracan LMGT3 Evo2', 'PlayerControl,TC=2'),
                    (1, 'Autre Pilote', 0, 'GT3', 'BMW M4 LMGT3', '')",
            [],
        )
        .unwrap();
        let lap = |rid: i64, n: i64, t: Option<f64>, s: [f64; 3], valid: i64, pit: i64| {
            conn.execute(
                "INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, s1, s2, s3, fcompound, rcompound, is_valid, is_pit)
                 VALUES (?1, 1, 'x', ?2, ?3, ?4, ?5, ?6, '0,Medium', '0,Medium', ?7, ?8)",
                params![rid, n, t, s[0], s[1], s[2], valid, pit],
            )
            .unwrap();
        };
        lap(1, 1, None, [0.0, 0.0, 0.0], 0, 0);
        lap(1, 2, Some(82.0), [26.0, 32.5, 23.5], 1, 0);
        lap(1, 3, Some(81.48), [25.788, 32.266, 23.426], 1, 0);
        lap(1, 4, Some(79.0), [25.0, 31.0, 23.0], 1, 1); // passage aux stands : exclu
        lap(1, 5, Some(83.0), [25.5, 34.0, 23.5], 1, 0);
        lap(2, 2, Some(70.0), [22.0, 26.0, 22.0], 1, 0); // autre pilote : exclu
        1
    }

    #[test]
    fn summary_uses_only_player_valid_non_pit_laps() {
        let conn = db::open_test_db();
        seed(&conn);
        let cands = candidates(&conn, 0).unwrap();
        assert_eq!(cands.len(), 1, "une seule ligne : le joueur");
        let key = session_key("install", &cands[0].filename);
        let s = build_summary(&conn, &cands[0], &key).unwrap().unwrap();
        assert_eq!(s["driver_name"], "Cris Tof");
        assert_eq!(s["best_lap"]["time"], 81.48);
        assert_eq!(s["best_lap"]["lap_num"], 3);
        assert_eq!(s["valid_laps"], 3);
        assert_eq!(s["median_lap"], 82.0);
        assert_eq!(s["best_sectors"]["s1"], 25.5);
        assert_eq!(s["best_lap"]["compound_f"], "Medium");
        assert_eq!(s["played_on"], "2026-09-22");
        assert_eq!(s["session_key"].as_str().unwrap().len(), 64);
        assert_eq!(s["aids"]["tc"], 2);
        assert_eq!(s["wet"], false);
    }

    #[test]
    fn my_combos_filters_match_server_rules() {
        let conn = db::open_test_db();
        seed(&conn);
        let st = db::state_from(conn);
        let count = |session: Option<&str>, mode: Option<&str>, version: Option<&str>, exact: bool| {
            let f = MyCombosFilter {
                session: session.map(String::from),
                mode: mode.map(String::from),
                version: version.map(String::from),
                version_exact: Some(exact),
            };
            my_combos_inner(&st, &f).unwrap().len()
        };
        assert_eq!(count(None, None, None, false), 1);
        assert_eq!(count(Some("race"), Some("online"), None, false), 1);
        assert_eq!(count(Some("practice"), None, None, false), 0);
        assert_eq!(count(None, Some("offline"), None, false), 0);
        assert_eq!(count(None, None, Some("1.4100"), false), 1); // ≥ 1.41
        assert_eq!(count(None, None, Some("1.4100"), true), 0); // = 1.41 uniquement
        assert_eq!(count(None, None, Some("1.5000"), false), 0);
        // Format court du serveur, celui que la page envoie.
        assert_eq!(count(None, None, Some("1.42"), true), 1);
        assert_eq!(count(None, None, Some("1.42"), false), 1);
        assert_eq!(count(None, None, Some("1.41"), true), 0);
        assert_eq!(count(None, None, Some("0.50"), false), 1);
        assert_eq!(count(None, None, Some("1.50"), false), 0);
        // Meilleur tour valide hors stands (79.0 aux stands est exclu).
        assert_eq!(my_combos_inner(&st, &MyCombosFilter::default()).unwrap()[0].best, 81.48);
    }

    #[test]
    fn inconsistent_sectors_are_dropped_not_sent() {
        let conn = db::open_test_db();
        seed(&conn);
        conn.execute("UPDATE laps SET s1 = 10.0 WHERE lap_num = 3 AND result_id = 1", []).unwrap();
        let c = &candidates(&conn, 0).unwrap()[0];
        let s = build_summary(&conn, c, "k").unwrap().unwrap();
        assert!(s["best_lap"]["s1"].is_null());
        assert_eq!(s["best_lap"]["time"], 81.48);
    }

    #[test]
    fn session_without_valid_lap_is_not_sent() {
        let conn = db::open_test_db();
        seed(&conn);
        conn.execute("UPDATE laps SET is_valid = 0 WHERE result_id = 1", []).unwrap();
        let c = &candidates(&conn, 0).unwrap()[0];
        assert!(build_summary(&conn, c, "k").unwrap().is_none());
    }

    #[test]
    fn game_minor_matches_server() {
        assert_eq!(game_minor("1.4200"), "1.42");
        assert_eq!(game_minor("1.4"), "1.40");
        assert_eq!(game_minor("01.0950"), "1.09");
    }

    #[test]
    fn best_lap_of_each_version_is_sent_first() {
        let s = |version: &str, time: f64| {
            json!({
                "track": "Spa", "track_course": "Spa", "car_class": "GT3", "game_version": version,
                "wet": false, "aids": { "brake_help": false, "steer_help": false },
                "best_lap": { "time": time },
            })
        };
        // Historique ancien (1.3, dont le meilleur tour absolu) puis sessions récentes en 1.4.
        let items = vec![
            (100, s("1.3000", 135.0)),
            (200, s("1.3000", 134.0)),
            (300, s("1.3000", 136.0)),
            (400, s("1.4000", 137.0)),
            (500, s("1.4000", 136.5)),
            (600, s("1.4000", 138.0)),
        ];
        // Meilleur tour de chaque version d'abord (la plus récente en tête), puis le reste du
        // plus récent au plus ancien.
        assert_eq!(send_order(&items), vec![4, 1, 5, 3, 2, 0]);
        // Un tour avec aide au freinage n'éclipse pas le meilleur tour « propre ».
        let mut helped = s("1.4000", 130.0);
        helped["aids"]["brake_help"] = json!(true);
        let items = vec![(100, s("1.4000", 136.0)), (200, s("1.4000", 137.0)), (300, helped)];
        assert_eq!(send_order(&items), vec![2, 0, 1]);
    }

    #[test]
    fn session_key_is_stable_and_install_specific() {
        assert_eq!(session_key("a", "f.xml"), session_key("a", "f.xml"));
        assert_ne!(session_key("a", "f.xml"), session_key("b", "f.xml"));
    }

    /// Outil de contrôle du contrat app ↔ serveur sur une base réelle (non lancé par
    /// défaut) : exporte les résumés de toutes les sessions d'une COPIE de lmu_cache.db,
    /// à valider ensuite avec le schéma du serveur (`community/shared`).
    ///   LMU_DB_COPY=<copie.db> LMU_OUT=<sortie.json> cargo test --lib export_real_summaries -- --ignored
    #[test]
    #[ignore = "outil manuel : nécessite LMU_DB_COPY et LMU_OUT"]
    fn export_real_summaries() {
        let conn = Connection::open(std::env::var("LMU_DB_COPY").unwrap()).unwrap();
        let mut all = Vec::new();
        for c in candidates(&conn, 0).unwrap() {
            if let Some(v) = build_summary(&conn, &c, &session_key("contract-test", &c.filename)).unwrap() {
                all.push(v);
            }
        }
        std::fs::write(std::env::var("LMU_OUT").unwrap(), serde_json::to_string(&all).unwrap()).unwrap();
    }

    /// Bout en bout contre un VRAI serveur (non lancé par défaut) : le code Rust de
    /// l'app (activation, envoi, coupure, renvoi, anonymat, suppression) sur une COPIE
    /// de base réelle.
    ///   LMU_DB_COPY=<copie.db> LMU_SERVER=http://127.0.0.1:3080 cargo test --lib community_e2e -- --ignored --nocapture
    #[test]
    #[ignore = "outil manuel : nécessite LMU_DB_COPY et un serveur (LMU_SERVER)"]
    fn community_e2e() {
        let conn = Connection::open(std::env::var("LMU_DB_COPY").unwrap()).unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS community_outbox (session_key TEXT PRIMARY KEY, state TEXT NOT NULL, reason TEXT,
             attempts INTEGER NOT NULL DEFAULT 0, next_try_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);",
        )
        .unwrap();
        let st = db::state_from(conn);
        db::config_set(&st, K_URL, &std::env::var("LMU_SERVER").unwrap()).unwrap();
        tauri::async_runtime::block_on(async {
            let s0 = status(&st).unwrap();
            println!("avant activation : envoyables={} enabled={}", s0.history_available, s0.enabled);
            assert!(!s0.enabled, "désactivé par défaut");
            assert_eq!(sync(&st).await.unwrap().sent, 0, "rien ne part sans activation");

            // Pile locale `REQUIRE_STEAM=0` : inscription directe (la connexion Steam
            // passe par le navigateur, hors de portée d'un test automatique).
            assert!(enable_inner(&st, true, false).await.is_err(), "sans identité : Steam requis");
            register_install(&st).await.unwrap();
            let s1 = enable_inner(&st, true, false).await.unwrap();
            println!("activé : tag={:?} en attente={}", s1.tag, s1.pending);
            assert!(s1.registered);

            let r = sync(&st).await.unwrap();
            println!("1er envoi : {:?} envoyées, {} refusées, {} en attente, erreur={:?}", r.sent, r.rejected, r.pending, r.error);
            let s2 = status(&st).unwrap();
            assert_eq!(s2.sent as usize, r.sent + r.duplicates);

            // Coupure simulée : l'accusé n'est pas arrivé → on oublie l'état « sent »
            // de 10 sessions ; le renvoi doit être confirmé SANS doublon côté serveur.
            db::get_conn(&st).unwrap().execute(
                "UPDATE community_outbox SET state='pending', next_try_at=0 WHERE session_key IN
                 (SELECT session_key FROM community_outbox WHERE state='sent' LIMIT 10)", []).unwrap();
            let r2 = sync(&st).await.unwrap();
            println!("renvoi après coupure : nouvelles={} déjà reçues={}", r2.sent, r2.duplicates);
            assert_eq!(r2.sent, 0);
            assert_eq!(r2.duplicates, 10);

            // Page « Classement » : mes combos locaux placés dans les classements.
            let mine = my_combos_inner(&st, &MyCombosFilter::default()).unwrap();
            let c = &mine[0];
            let q = vec![
                ("track".to_string(), c.track.clone()),
                ("course".to_string(), c.track_course.clone()),
                ("class".to_string(), c.car_class.clone()),
                ("version".to_string(), "all".to_string()),
                ("time".to_string(), c.best.to_string()),
            ];
            let pos = public_inner(&st, "combos/position", &q).await.unwrap();
            println!("classement : {} combos locaux ; {} {} → rang {} / {}", mine.len(), c.track, c.car_class, pos["rank"], pos["drivers"]);
            let (rank, n) = (pos["rank"].as_i64().unwrap(), pos["drivers"].as_i64().unwrap());
            assert!(rank >= 1 && rank <= n, "rang cohérent");
            let stats = public_inner(&st, "stats", &[]).await.unwrap();
            assert!(stats["drivers"].as_i64().unwrap() >= 1);
            assert!(public_inner(&st, "../me", &[]).await.is_err(), "route hors liste blanche refusée");

            // Désactiver le partage : les temps restent, le nom disparaît.
            let s3 = disable_inner(&st).await.unwrap();
            assert!(!s3.enabled && s3.anonymous);
            let mut lq = q[..4].to_vec();
            lq.push(("offset".to_string(), (rank - 1).to_string()));
            lq.push(("limit".to_string(), "10".to_string()));
            let lb = public_inner(&st, "combos/leaderboard", &lq).await.unwrap();
            let me_row = lb["rows"].as_array().unwrap().iter().find(|r| r["driver"]["tag"] == s3.tag.clone().unwrap().as_str()).cloned().unwrap();
            assert!(me_row["driver"]["name"].is_null(), "nom retiré, temps conservé");
            println!("désactivé : temps conservé ({}), nom anonymisé", me_row["time"]);

            // Réinstallation (dossier de l'app effacé) : le coffre Windows garde l'identité.
            let wipe = |st: &DbState| {
                for k in [K_INSTALL, K_TAG, K_TOKEN, K_ENABLED] {
                    db::config_set(st, k, "").unwrap();
                }
                db::get_conn(st).unwrap().execute("DELETE FROM community_outbox", []).unwrap();
            };
            wipe(&st);
            let s5 = status(&st).unwrap();
            assert!(!s5.registered);
            assert_eq!(s5.vault_tag, s3.tag, "installation retrouvée dans le coffre, nouveau repère compris");
            let s6 = enable_inner(&st, true, true).await.unwrap();
            assert_eq!(s6.tag, s3.tag, "même installation reprise, pas de nouvelle");
            let r3 = sync(&st).await.unwrap();
            println!("après réinstallation : nouvelles={} déjà reçues={}", r3.sent, r3.duplicates);
            assert_eq!(r3.sent, 0, "aucun doublon côté serveur");
            assert!(r3.duplicates > 0);

            // Nouvelle réinstallation puis « Supprimer mes données » : le jeton du coffre
            // atteint encore le serveur.
            wipe(&st);
            let s4 = delete_inner(&st).await.unwrap();
            assert!(!s4.registered && !s4.enabled && s4.sent == 0);
            assert_eq!(s4.vault_tag, None, "coffre vidé");
            let lb2 = public_inner(&st, "combos/leaderboard", &lq).await;
            let still = lb2.ok().map(|v| v["rows"].as_array().unwrap().iter().any(|r| r["driver"]["tag"] == s3.tag.clone().unwrap().as_str()));
            assert_ne!(still, Some(true), "données effacées du serveur");
            println!("supprimé (jeton du coffre) : OK");
        });
    }

    #[test]
    fn outbox_backoff_and_states() {
        let conn = db::open_test_db();
        mark(&conn, "k", "pending", Some("transient"), Some(60)).unwrap();
        mark(&conn, "k", "pending", Some("transient"), Some(60)).unwrap();
        let (attempts, next): (i64, i64) = conn
            .query_row("SELECT attempts, next_try_at FROM community_outbox WHERE session_key='k'", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert_eq!(attempts, 2);
        assert!(next > now() + 60, "le délai grandit à chaque échec");
        mark(&conn, "k", "sent", None, None).unwrap();
        let state: String = conn.query_row("SELECT state FROM community_outbox WHERE session_key='k'", [], |r| r.get(0)).unwrap();
        assert_eq!(state, "sent");
    }
}

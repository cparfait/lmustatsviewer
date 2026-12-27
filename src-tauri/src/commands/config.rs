//! Commandes de configuration applicative (mono-profil) et détection du jeu.
//!
//! Remplace l'ancien système multi-profils de la V2 : V3 ne gère qu'un seul
//! joueur, comme la V1.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use serde::Serialize;
use tauri::State;

use crate::db::{self, get_conn, DbState};
use crate::error::AppError;

// ===========================================================================
// Config clé/valeur
// ===========================================================================

#[tauri::command]
pub fn get_config(key: String, db: State<'_, DbState>) -> Result<Option<String>, AppError> {
    db::config_get(&db, &key)
}

/// Clés que seul le Rust écrit : identité et serveur du partage (`community_*`), clés
/// d'API chiffrées (`ai_api_key*`, `ai_key_enc_*`, `*_enc`), dossier des circuits modés
/// (choisi dans une boîte ouverte par Rust). La fenêtre ne doit pas pouvoir les changer :
/// un contenu injecté dans la page enverrait sinon le jeton du joueur à un autre serveur.
///
/// Restent écrites par la fenêtre, car elle porte leur réglage : `ai_custom_providers`
/// (adresses saisies par l'utilisateur) et `tools_launcher` (chemins vérifiés au lancement).
fn is_protected_key(key: &str) -> bool {
    key.starts_with("community_")
        || key.ends_with("_enc")
        || key.starts_with("ai_key_enc")
        || key.starts_with("ai_api_key")
        || key == "track_mods_dir"
}

#[tauri::command]
pub fn set_config(key: String, value: String, db: State<'_, DbState>) -> Result<(), AppError> {
    if is_protected_key(&key) {
        crate::app_warn!("Réglage refusé : « {key} » ne se change pas depuis la fenêtre");
        return Err(AppError::Unsupported(format!("config:protected:{key}")));
    }
    db::config_set(&db, &key, &value)?;
    // Réglage lu par le thread du pont REST : appliqué à chaud.
    if key == crate::commands::lmu_rest::CONFIG_POLL_OFF_TRACK {
        crate::commands::lmu_rest::set_poll_off_track(value == "true");
    }
    if key == crate::commands::lmu_ui_socket::CONFIG_UI_SOCKET {
        crate::commands::lmu_ui_socket::set_enabled(value == "true");
    }
    Ok(())
}

/// Renvoie toute la configuration sous forme de dictionnaire.
#[tauri::command]
pub fn get_all_config(db: State<'_, DbState>) -> Result<HashMap<String, String>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare("SELECT key, value FROM config")
        .map_err(|e| AppError::Database(format!("get_all_config prepare: {e}")))?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| AppError::Database(format!("get_all_config query: {e}")))?;
    let mut map = HashMap::new();
    for row in rows.flatten() {
        map.insert(row.0, row.1);
    }
    Ok(map)
}

// ===========================================================================
// Détection du jeu LMU
// ===========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct DetectResult {
    pub lmu_path: String,
    pub results_dir: String,
    pub telemetry_dir: String,
    pub player_name: String,
    /// Autres noms plausibles (le 1er = `player_name`) : liste de choix de l'assistant.
    pub player_candidates: Vec<String>,
    pub xml_count: usize,
}

/// Détecte automatiquement l'installation LMU + le nom du joueur.
///
/// Hors du thread principal : tous les fichiers de résultats sont parcourus.
#[tauri::command]
pub async fn detect_lmu() -> Result<DetectResult, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let lmu_path = internal_detect_lmu_path()
            .ok_or_else(|| AppError::NotFound("Installation LMU introuvable".into()))?;
        inspect_lmu_path(lmu_path)
    })
    .await
    .map_err(|e| AppError::Internal(format!("detect_lmu: {e}")))?
}

/// Dossier du jeu seul (avec son dossier Results), sans chercher les joueurs.
pub(crate) fn detect_lmu_folder() -> Option<String> {
    internal_detect_lmu_path()
        .filter(|p| PathBuf::from(p).join("UserData").join("Log").join("Results").is_dir())
}

/// Inspecte un chemin LMU fourni manuellement (dossier Results + joueur).
#[tauri::command]
pub async fn inspect_lmu(lmu_path: String) -> Result<DetectResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || inspect_lmu_path(lmu_path))
        .await
        .map_err(|e| AppError::Internal(format!("inspect_lmu: {e}")))?
}

fn inspect_lmu_path(lmu_path: String) -> Result<DetectResult, AppError> {
    let results_dir = PathBuf::from(&lmu_path)
        .join("UserData")
        .join("Log")
        .join("Results");
    if !results_dir.is_dir() {
        return Err(AppError::NotFound(format!(
            "Dossier Results introuvable : {}",
            results_dir.display()
        )));
    }

    // Dossier télémétrie dérivé (peut ne pas exister si l'enregistrement n'a
    // jamais été activé — on renvoie quand même le chemin attendu, modifiable).
    let telemetry_dir = PathBuf::from(&lmu_path)
        .join("UserData")
        .join("Telemetry");

    let mut xml_files: Vec<PathBuf> = std::fs::read_dir(&results_dir)
        .map_err(AppError::Io)?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.extension()
                    .map(|x| x.eq_ignore_ascii_case("xml"))
                    .unwrap_or(false)
        })
        .collect();
    let xml_count = xml_files.len();

    let profile = read_profile_name(&PathBuf::from(&lmu_path));
    let candidates = player_candidates(&mut xml_files, profile.as_deref());
    let player_name = candidates.first().cloned().unwrap_or_default();

    Ok(DetectResult {
        lmu_path,
        results_dir: results_dir.to_string_lossy().to_string(),
        telemetry_dir: telemetry_dir.to_string_lossy().to_string(),
        player_name,
        player_candidates: candidates,
        xml_count,
    })
}

/// Nombre de fichiers de résultats récents lus en entier pour deviner le joueur actuel.
/// Les plus anciens ne servent qu'à compléter la liste (`older_player_names`).
const PLAYER_SCAN_FILES: usize = 20;

/// Nom saisi dans le profil du jeu : `UserData/player/Settings.JSON`, clé
/// « Player Name » (repli « Player Nick »). Lecture tolérante (pas de parseur JSON :
/// le fichier du jeu n'est pas garanti strict).
fn read_profile_name(lmu_path: &std::path::Path) -> Option<String> {
    let path = lmu_path.join("UserData").join("player").join("Settings.JSON");
    let raw = std::fs::read(path).ok()?;
    let content = String::from_utf8_lossy(&raw);
    ["Player Name", "Player Nick"]
        .iter()
        .find_map(|k| json_string_field(&content, k))
        .filter(|n| !n.trim().is_empty())
}

/// Pays du profil du jeu (`Settings.JSON`, clé « Nationality », ex. « FR »), en
/// majuscules ; `None` si absent ou illisible.
pub(crate) fn read_profile_nationality(lmu_path: &std::path::Path) -> Option<String> {
    let path = lmu_path.join("UserData").join("player").join("Settings.JSON");
    let raw = std::fs::read(path).ok()?;
    let code = json_string_field(&String::from_utf8_lossy(&raw), "Nationality")?;
    let code = code.trim().to_ascii_uppercase();
    ((2..=3).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphabetic())).then_some(code)
}

/// État du profil pilote du jeu face au pilote suivi par l'app.
///
/// Le `<Name>` des résultats vient de « Player Name » du profil, et l'indexeur ne
/// rattache une séance au pilote que si ce nom est STRICTEMENT `player_name`. Un
/// profil vidé (constaté au passage à LMU 1.5 : `"Player Name": " "`) ou renommé
/// fait donc disparaître les nouvelles séances du pilote, sans erreur visible.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameProfileStatus {
    /// `ok`, `empty` (nom vide), `different` (autre nom que le pilote suivi),
    /// `unknown` (fichier ou clé introuvable : rien à signaler).
    pub status: &'static str,
    /// « Player Name » du jeu, tel quel (rogné).
    pub profile_name: String,
}

/// « Player Name » brut du profil (même vide) ; `None` si fichier ou clé absents.
fn read_profile_player_name(lmu_path: &std::path::Path) -> Option<String> {
    let path = lmu_path.join("UserData").join("player").join("Settings.JSON");
    let raw = std::fs::read(path).ok()?;
    json_string_field(&String::from_utf8_lossy(&raw), "Player Name")
}

/// Compare le nom du profil du jeu au pilote suivi (pur, testable).
pub(crate) fn profile_status(profile: Option<&str>, player: &str) -> GameProfileStatus {
    let Some(name) = profile.map(str::trim) else {
        return GameProfileStatus { status: "unknown", profile_name: String::new() };
    };
    let status = if name.is_empty() {
        "empty"
    } else if !player.trim().is_empty() && name != player.trim() {
        "different"
    } else {
        "ok"
    };
    GameProfileStatus { status, profile_name: name.to_string() }
}

/// État du profil pilote du jeu (`Settings.JSON`, lecture seule) face à `player_name`.
#[tauri::command]
pub fn game_profile_status(lmu_path: String, player_name: String) -> GameProfileStatus {
    if lmu_path.trim().is_empty() {
        return profile_status(None, &player_name);
    }
    profile_status(read_profile_player_name(&PathBuf::from(lmu_path)).as_deref(), &player_name)
}

/// Voix du jeu qui doublent l'ingénieur de l'app.
///
/// LMU 1.5 ajoute un directeur de course parlé (drapeaux, pénalités, départ,
/// voie des stands : `Race Director Audio`, 0 = muet) ; le spotter existait déjà
/// (`Spotter Detail`, 0 = coupé ; `Spotter Volume`, 0.0–1.0). `None` = réglage absent.
/// Lu en direct dans le jeu quand il tourne (`/rest/options/settings`), sinon dans
/// le profil `Settings.JSON` — que le jeu n'écrit qu'en différé (constaté : réglage
/// changé en jeu, fichier inchangé 45 min plus tard).
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameVoiceStatus {
    pub race_director_audio: Option<f64>,
    pub spotter_detail: Option<f64>,
    pub spotter_volume: Option<f64>,
    /// `Measurement Units` : 0 = métrique (pressions en kPa), 1 = impérial (psi).
    pub measurement_units: Option<f64>,
    /// `Speed Units` : vrai = km/h, faux = mph (réglage à part dans le jeu).
    pub speed_kph: Option<bool>,
}

/// Valeur numérique de `"clé" : nombre` (première occurrence).
fn json_number_field(content: &str, key: &str) -> Option<f64> {
    let at = content.find(&format!("\"{key}\""))?;
    let rest = content[at + key.len() + 2..].trim_start().strip_prefix(':')?.trim_start();
    let end = rest.find(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-' || c == 'e' || c == 'E')).unwrap_or(rest.len());
    rest[..end].parse().ok()
}

/// Valeur booléenne de `"clé" : true|false` (première occurrence) ; 0 / 1 acceptés.
fn json_bool_field(content: &str, key: &str) -> Option<bool> {
    let at = content.find(&format!("\"{key}\""))?;
    let rest = content[at + key.len() + 2..].trim_start().strip_prefix(':')?.trim_start();
    if rest.starts_with("true") {
        Some(true)
    } else if rest.starts_with("false") {
        Some(false)
    } else {
        json_number_field(content, key).map(|n| n != 0.0)
    }
}

pub(crate) fn voice_status_of(content: &str) -> GameVoiceStatus {
    GameVoiceStatus {
        race_director_audio: json_number_field(content, "Race Director Audio"),
        spotter_detail: json_number_field(content, "Spotter Detail"),
        spotter_volume: json_number_field(content, "Spotter Volume"),
        measurement_units: json_number_field(content, "Measurement Units"),
        speed_kph: json_bool_field(content, "Speed Units"),
    }
}

/// Réglages voix tels que le jeu les a en mémoire (`/rest/options/settings` :
/// `{"GAMEOPT_race_director_audio": {"currentValue": 2, …}, …}`). `None` si la
/// réponse ne les porte pas (version sans directeur de course, format changé).
pub(crate) fn voice_status_from_options(v: &serde_json::Value) -> Option<GameVoiceStatus> {
    let cur = |k: &str| v.get(k)?.get("currentValue")?.as_f64();
    let race_director_audio = cur("GAMEOPT_race_director_audio");
    race_director_audio?;
    Some(GameVoiceStatus {
        race_director_audio,
        spotter_detail: cur("GAMEOPT_spotter_detail"),
        spotter_volume: cur("SOUNDOPT_spotter_vol"),
        measurement_units: cur("GAMEOPT_units"),
        speed_kph: cur("GAMEOPT_kph").map(|n| n != 0.0),
    })
}

/// `may_ask` : interroger aussi le jeu. Faux quand il est absent, tout juste lancé ou en
/// chargement (`page_read_allowed_now`) : seul le fichier du profil est lu.
fn read_game_voice_status(lmu_path: &str, may_ask: bool) -> GameVoiceStatus {
    let path = PathBuf::from(lmu_path).join("UserData").join("player").join("Settings.JSON");
    let raw = std::fs::read(path).unwrap_or_default();
    let file = voice_status_of(&String::from_utf8_lossy(&raw));
    if !may_ask {
        return file;
    }
    // Jeu lancé : ses valeurs en mémoire font foi (le fichier peut avoir du retard).
    use crate::commands::lmu_rest::{build_client, fetch_json, loopback_base, LMU_REST_PORT};
    let live = build_client()
        .and_then(|c| fetch_json(&c, &loopback_base(LMU_REST_PORT), "/rest/options/settings").ok())
        .and_then(|v| voice_status_from_options(&v));
    match live {
        Some(l) => GameVoiceStatus {
            measurement_units: l.measurement_units.or(file.measurement_units),
            speed_kph: l.speed_kph.or(file.speed_kph),
            ..l
        },
        None => file,
    }
}

/// Réglages des voix du jeu (directeur de course, spotter), lecture seule.
/// Asynchrone : la requête au jeu ne doit pas bloquer la fenêtre.
#[tauri::command(async)]
pub async fn game_voice_status(lmu_path: String) -> GameVoiceStatus {
    tauri::async_runtime::spawn_blocking(move || {
        read_game_voice_status(&lmu_path, crate::commands::lmu_rest::page_read_allowed_now())
    })
        .await
        .unwrap_or_default()
}

/// Valeur texte de `"clé" : "valeur"` (première occurrence), sans échappements.
fn json_string_field(content: &str, key: &str) -> Option<String> {
    let at = content.find(&format!("\"{key}\""))?;
    let rest = &content[at + key.len() + 2..];
    let rest = rest.trim_start().strip_prefix(':')?.trim_start().strip_prefix('"')?;
    Some(rest[..rest.find('"')?].to_string())
}

/// Candidats au nom du joueur, le plus probable d'abord (cf. `rank_player_names`),
/// d'après les `PLAYER_SCAN_FILES` fichiers de résultats les plus récents. Suivent les
/// joueurs trouvés dans tous les autres fichiers (PC partagé, pilote absent depuis
/// longtemps) : ils s'ajoutent à la liste sans changer le nom proposé par défaut.
fn player_candidates(xml_files: &mut [PathBuf], profile: Option<&str>) -> Vec<String> {
    xml_files.sort_by_key(|p| {
        std::cmp::Reverse(std::fs::metadata(p).and_then(|m| m.modified()).ok())
    });
    let files: Vec<Vec<(String, bool)>> = xml_files
        .iter()
        .take(PLAYER_SCAN_FILES)
        .filter_map(|path| crate::xml_parser::parse_xml_file(path).ok())
        .map(|parsed| {
            parsed
                .sessions
                .iter()
                .flat_map(|s| s.drivers.iter().map(|d| (d.name.clone(), d.is_player)))
                .collect()
        })
        .collect();
    let older = older_player_names(xml_files.get(PLAYER_SCAN_FILES..).unwrap_or_default());
    merge_older_names(rank_player_names(&files, profile), &older)
}

/// Nombre maximal de noms proposés.
const MAX_CANDIDATES: usize = 8;

/// Ajoute les joueurs des anciens fichiers, les plus présents d'abord, sans doublon.
/// Ils passent avant les derniers noms « par défaut » si la liste est pleine.
fn merge_older_names(mut recent: Vec<String>, older: &HashMap<String, usize>) -> Vec<String> {
    let mut extra: Vec<(&String, &usize)> = older.iter().filter(|(n, _)| !recent.contains(*n)).collect();
    extra.sort_by(|a, b| b.1.cmp(a.1).then_with(|| a.0.cmp(b.0)));
    extra.truncate(MAX_CANDIDATES - 1);
    recent.truncate(MAX_CANDIDATES - extra.len());
    recent.extend(extra.into_iter().map(|(n, _)| n.clone()));
    recent
}

/// Joueur de chaque ancien fichier (nom → nombre de fichiers), lu en parallèle.
fn older_player_names(files: &[PathBuf]) -> HashMap<String, usize> {
    if files.is_empty() {
        return HashMap::new();
    }
    let threads = std::thread::available_parallelism().map_or(2, |n| n.get()).min(8);
    let chunk = files.len().div_ceil(threads);
    let mut out: HashMap<String, usize> = HashMap::new();
    std::thread::scope(|s| {
        let jobs: Vec<_> = files
            .chunks(chunk)
            .map(|part| {
                s.spawn(move || {
                    part.iter()
                        .filter_map(|p| std::fs::read(p).ok())
                        .filter_map(|raw| single_player(&String::from_utf8_lossy(&raw)))
                        .collect::<Vec<String>>()
                })
            })
            .collect();
        for name in jobs.into_iter().filter_map(|j| j.join().ok()).flatten() {
            *out.entry(name).or_insert(0) += 1;
        }
    });
    out
}

/// Nom du seul pilote marqué `isPlayer` d'un fichier de résultats, sans l'analyser en
/// entier ; `None` s'il n'y en a pas ou s'il y en a plusieurs (course en ligne).
fn single_player(xml: &str) -> Option<String> {
    let field = |block: &str, open: &str, close: &str| -> Option<String> {
        let rest = &block[block.find(open)? + open.len()..];
        Some(rest[..rest.find(close)?].trim().to_string())
    };
    let mut found: Option<String> = None;
    for block in xml.split("<Driver>").skip(1) {
        let block = block.split("</Driver>").next().unwrap_or(block);
        if field(block, "<isPlayer>", "</isPlayer>").as_deref() != Some("1") {
            continue;
        }
        let Some(raw) = field(block, "<Name>", "</Name>").filter(|n| !n.is_empty()) else {
            continue;
        };
        let name = quick_xml::escape::unescape(&raw).map(|n| n.trim().to_string()).unwrap_or(raw);
        match &found {
            Some(f) if *f != name => return None,
            _ => found = Some(name),
        }
    }
    found
}

/// Classe les noms de pilotes (un `Vec` par fichier de résultats) :
/// 1. noms marqués joueur (`isPlayer`) dans les fichiers — le nom tel que le jeu
///    l'écrit, celui qui sert à retrouver ses sessions. Les courses en ligne marquent
///    **tous** les pilotes : un fichier à plusieurs marqués ne désigne personne ;
/// 2. à défaut, le nom du profil du jeu ;
/// 3. en dernier recours, présence dans le plus de fichiers (le joueur est dans
///    tous les siens).
/// Égalités : nom du profil d'abord, puis ordre alphabétique — jamais de hasard
/// (l'ancienne règle prenait un nom au hasard parmi les IA présentes partout).
fn rank_player_names(files: &[Vec<(String, bool)>], profile: Option<&str>) -> Vec<String> {
    let mut flagged: HashMap<&str, usize> = HashMap::new();
    let mut present: HashMap<&str, usize> = HashMap::new();
    for file in files {
        let mut seen: HashSet<&str> = HashSet::new();
        let mut seen_flag: HashSet<&str> = HashSet::new();
        for (name, is_player) in file {
            let name = name.trim();
            if name.is_empty() {
                continue;
            }
            if seen.insert(name) {
                *present.entry(name).or_insert(0) += 1;
            }
            if *is_player {
                seen_flag.insert(name);
            }
        }
        if seen_flag.len() == 1 {
            for name in seen_flag {
                *flagged.entry(name).or_insert(0) += 1;
            }
        }
    }
    let profile = profile.map(str::trim).filter(|p| !p.is_empty());
    let rank = |counts: &HashMap<&str, usize>| -> Vec<String> {
        let mut v: Vec<(&str, usize)> = counts.iter().map(|(n, c)| (*n, *c)).collect();
        v.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then_with(|| (Some(b.0) == profile).cmp(&(Some(a.0) == profile)))
                .then_with(|| a.0.cmp(b.0))
        });
        v.into_iter().map(|(n, _)| n.to_string()).collect()
    };
    let mut out: Vec<String> = Vec::new();
    let push = |n: String, out: &mut Vec<String>| {
        if !out.contains(&n) {
            out.push(n);
        }
    };
    for n in rank(&flagged) {
        push(n, &mut out);
    }
    if let Some(p) = profile {
        push(p.to_string(), &mut out);
    }
    // Ni marque sûre, ni nom du profil vu dans les résultats : vrai doute → quelques noms parmi
    // les plus présents, proposés dans la liste de choix de l'assistant.
    if flagged.is_empty() && !profile.is_some_and(|p| present.contains_key(p)) {
        for n in rank(&present).into_iter().take(6) {
            push(n, &mut out);
        }
    }
    out.truncate(MAX_CANDIDATES);
    out
}

// ===========================================================================
// Détection du chemin Steam / LMU
// ===========================================================================

fn internal_detect_lmu_path() -> Option<String> {
    let lmu_relative = PathBuf::from("steamapps")
        .join("common")
        .join("Le Mans Ultimate");
    let results_relative = PathBuf::from("UserData").join("Log").join("Results");

    for steam_lib in collect_steam_library_dirs() {
        let lmu_dir = steam_lib.join(&lmu_relative);
        if lmu_dir.join(&results_relative).is_dir() {
            return Some(lmu_dir.to_string_lossy().to_string());
        }
    }
    // Repli : le jeu en cours d'exécution publie son dossier `UserData` dans sa
    // mémoire partagée (`paths.userData`) — couvre les installations hors des
    // bibliothèques Steam connues.
    if let Some(user) = crate::commands::live::lmu_user_data_dir() {
        let user = PathBuf::from(user);
        let lmu_dir = if user.file_name().is_some_and(|n| n.eq_ignore_ascii_case("UserData")) {
            user.parent().map(PathBuf::from)
        } else {
            None
        };
        if let Some(dir) = lmu_dir {
            if dir.join(&results_relative).is_dir() {
                return Some(dir.to_string_lossy().to_string());
            }
        }
    }
    None
}

fn collect_steam_library_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();

    if let Some(steam_install) = read_steam_install_path_from_registry() {
        dirs.push(steam_install.clone());
        let vdf = steam_install.join("steamapps").join("libraryfolders.vdf");
        if let Ok(content) = std::fs::read_to_string(&vdf) {
            for line in content.lines() {
                let trimmed = line.trim();
                if let Some(rest) = trimmed.strip_prefix("\"path\"") {
                    let path_str = rest
                        .trim()
                        .trim_matches('"')
                        .trim()
                        .trim_matches('"')
                        .replace("\\\\", "\\");
                    let p = PathBuf::from(&path_str);
                    if p.is_dir() && !dirs.contains(&p) {
                        dirs.push(p);
                    }
                }
            }
        }
    }

    let fallbacks = [
        r"C:\Program Files (x86)\Steam",
        r"D:\Steam",
        r"D:\SteamLibrary",
        r"E:\Steam",
        r"E:\SteamLibrary",
    ];
    for fb in fallbacks {
        let p = PathBuf::from(fb);
        if p.is_dir() && !dirs.contains(&p) {
            dirs.push(p);
        }
    }

    for letter in b'A'..=b'Z' {
        let drive = PathBuf::from(format!("{}:\\", letter as char));
        if !drive.is_dir() {
            continue;
        }
        for name in ["Steam", "SteamLibrary"] {
            let p = drive.join(name);
            if p.is_dir() && !dirs.contains(&p) {
                dirs.push(p);
            }
        }
    }

    dirs
}

#[cfg(target_os = "windows")]
fn read_steam_install_path_from_registry() -> Option<PathBuf> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    /// Évite la fenêtre console noire de `reg.exe` (vol de focus en jeu).
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let queries = [
        (r"HKLM\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
        (r"HKCU\SOFTWARE\Valve\Steam", "SteamPath"),
    ];
    for (key, value) in queries {
        if let Ok(output) = Command::new("reg")
            .args(["query", key, "/v", value])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                if let Some(idx) = line.find("REG_SZ") {
                    let path = line[idx + 6..].trim();
                    let p = PathBuf::from(path);
                    if p.is_dir() {
                        return Some(p);
                    }
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn read_steam_install_path_from_registry() -> Option<PathBuf> {
    None
}

#[cfg(test)]
mod player_name_tests {
    use std::collections::HashMap;

    use super::{
        game_profile_status, is_protected_key, json_string_field, merge_older_names, profile_status, rank_player_names,
        read_game_voice_status, read_profile_nationality, single_player, voice_status_from_options, voice_status_of,
    };

    #[test]
    fn cles_sensibles_refusees_a_la_fenetre() {
        for k in [
            "community_url", "community_token_enc", "community_reader_token_enc", "community_install_id", "community_tag",
            "community_enabled", "ai_api_key", "ai_api_key_enc", "ai_voice_api_key_enc", "ai_key_enc_groq", "track_mods_dir",
        ] {
            assert!(is_protected_key(k), "{k} : écrite par le Rust seulement");
        }
        for k in [
            "ai_custom_providers", "ai_provider_list", "ai_provider", "ai_model", "ai_ollama_port", "tools_launcher", "lmu_path",
            "results_dir", "live_measures_map", "pit_loss_community_map", "regie_known_devices", "widget_server_enabled",
            "review_mark_key", "spotter_key_talk", "corner_ref:Spa|GT3", "player_name", "lmu_ui_socket",
        ] {
            assert!(!is_protected_key(k), "{k} : réglage de l'interface");
        }
    }

    /// Jeu tout juste lancé (ou absent) : les réglages viennent du fichier, sans requête.
    #[test]
    fn voix_du_jeu_lues_dans_le_fichier_sans_interroger_le_jeu() {
        let root = std::env::temp_dir().join(format!("lmu_voix_{}", std::process::id()));
        let dir = root.join("UserData").join("player");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Settings.JSON"), "{\"Race Director Audio\": 1,\n \"Measurement Units\": 1,}").unwrap();
        let v = read_game_voice_status(&root.to_string_lossy(), false);
        assert_eq!((v.race_director_audio, v.measurement_units), (Some(1.0), Some(1.0)));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn voix_du_jeu_lues_dans_le_profil() {
        let s = "{\"Race Director Audio\": 2,
 \"Race Director Audio#\": \"How much\",
 \"Spotter Detail\": 0,
 \"Spotter Volume\": 0.699999988079071,}";
        let v = voice_status_of(s);
        assert_eq!(v.race_director_audio, Some(2.0));
        assert_eq!(v.spotter_detail, Some(0.0));
        assert!((v.spotter_volume.unwrap() - 0.7).abs() < 1e-6);
        assert_eq!(voice_status_of("{}").race_director_audio, None);
    }

    #[test]
    fn unites_du_jeu_lues_en_direct() {
        let v = serde_json::json!({
            "GAMEOPT_race_director_audio": {"currentValue": 2},
            "GAMEOPT_units": {"currentValue": 1, "stringValue": "imperial"},
            "GAMEOPT_kph": {"currentValue": 0, "stringValue": "mph"}
        });
        let s = voice_status_from_options(&v).unwrap();
        assert_eq!((s.measurement_units, s.speed_kph), (Some(1.0), Some(false)));
    }

    #[test]
    fn unites_du_jeu_lues_dans_le_profil() {
        // Forme réelle du fichier : vitesse en booléen, le reste en nombre, description sous `clé#`.
        let s = "{\"Measurement Units\": 1,\n \"Measurement Units#\": \"0 = metric\",\n \"Speed Units\": false,\n \"Speed Units#\": \"false=MPH, true=KPH\",}";
        let v = voice_status_of(s);
        assert_eq!((v.measurement_units, v.speed_kph), (Some(1.0), Some(false)));
        assert_eq!(voice_status_of("{\"Speed Units\": true}").speed_kph, Some(true));
        assert_eq!(voice_status_of("{}").speed_kph, None);
    }

    #[test]
    fn voix_du_jeu_lues_en_direct() {
        // Extrait réel de `/rest/options/settings` (LMU 1.5, directeur réactivé en jeu).
        let v: serde_json::Value = serde_json::from_str(
            r#"{"GAMEOPT_race_director_audio":{"currentValue":2,"maxValue":2,"minValue":0,"stringValue":"Full","valueType":"LONG"},
                "GAMEOPT_spotter_detail":{"currentValue":2,"maxValue":2,"minValue":0,"stringValue":"Full","valueType":"LONG"},
                "SOUNDOPT_spotter_vol":{"currentValue":0.699999988079071,"maxValue":1.0,"minValue":0.0,"valueType":"FLOAT"},
                "COPY_qualify_laps":null}"#,
        )
        .unwrap();
        let s = voice_status_from_options(&v).unwrap();
        assert_eq!(s.race_director_audio, Some(2.0));
        assert_eq!(s.spotter_detail, Some(2.0));
        assert!((s.spotter_volume.unwrap() - 0.7).abs() < 1e-6);
        // Pas de directeur de course dans la réponse : on se rabat sur le fichier.
        assert!(voice_status_from_options(&serde_json::json!({"CONTROL_track_ir": {"currentValue": 1}})).is_none());
    }

    fn file(names: &[(&str, bool)]) -> Vec<(String, bool)> {
        names.iter().map(|(n, p)| (n.to_string(), *p)).collect()
    }

    #[test]
    fn joueur_marque_malgre_les_ia_presentes_partout() {
        // Les mêmes IA dans chaque course : à égalité de présence avec le joueur.
        let f = file(&[("Zed AI", false), ("Alpha AI", false), ("Cris Tof", true)]);
        let files = vec![f.clone(), f.clone(), f];
        assert_eq!(rank_player_names(&files, None)[0], "Cris Tof");
    }

    #[test]
    fn sans_marqueur_le_profil_du_jeu_l_emporte() {
        let f = file(&[("Zed AI", false), ("Cris Tof", false), ("Alpha AI", false)]);
        let files = vec![f.clone(), f];
        assert_eq!(rank_player_names(&files, Some("Cris Tof"))[0], "Cris Tof");
    }

    #[test]
    fn egalite_sans_indice_ordre_stable() {
        let f = file(&[("Zed AI", false), ("Alpha AI", false)]);
        let files = vec![f.clone(), f];
        for _ in 0..20 {
            assert_eq!(rank_player_names(&files, None), vec!["Alpha AI", "Zed AI"]);
        }
    }

    #[test]
    fn joueur_identifie_pas_de_liste() {
        // Marqué joueur et nom du profil identiques : un seul candidat, pas de liste.
        let f = file(&[("Cris Tof", true), ("Alpha AI", false)]);
        assert_eq!(rank_player_names(&[f], Some("Cris Tof")), vec!["Cris Tof"]);
    }

    #[test]
    fn doute_liste_de_choix() {
        // Aucun marqueur, nom du profil jamais vu : le profil d'abord, puis les plus présents.
        let f = file(&[("Zed AI", false), ("Alpha AI", false)]);
        assert_eq!(rank_player_names(&[f], Some("Cris Tof")), vec!["Cris Tof", "Alpha AI", "Zed AI"]);
    }

    #[test]
    fn course_en_ligne_tous_marques_joueur() {
        let online = file(&[("Adrian G#4463", true), ("Cris Tof", true), ("Akos C", true)]);
        let solo = file(&[("Alpha AI", false), ("Cris Tof", true)]);
        // Le nom du profil suffit, même sans course contre l'IA.
        assert_eq!(rank_player_names(&[online.clone()], Some("Cris Tof")), vec!["Cris Tof"]);
        // Sans profil : les fichiers à un seul marqué tranchent.
        assert_eq!(rank_player_names(&[online.clone(), online.clone(), solo], None), vec!["Cris Tof"]);
        // Aucun indice : la liste de choix reste.
        assert_eq!(rank_player_names(&[online], None).len(), 3);
    }

    #[test]
    fn joueur_d_un_ancien_fichier() {
        let d = |n: &str, p: u8| format!("<Driver><Name>{n}</Name><isPlayer>{p}</isPlayer></Driver>");
        assert_eq!(single_player(&(d("Alpha AI", 0) + &d("Tom &amp; Léa", 1))).as_deref(), Some("Tom & Léa"));
        // Même joueur dans deux séances du fichier.
        assert_eq!(single_player(&(d("Léa", 1) + &d("Léa", 1))).as_deref(), Some("Léa"));
        // En ligne, tous marqués : ne désigne personne.
        assert_eq!(single_player(&(d("Léa", 1) + &d("Tom", 1))), None);
        assert_eq!(single_player(&d("Alpha AI", 0)), None);
        assert_eq!(single_player("<Driver><Name>tronqué"), None);
    }

    #[test]
    fn anciens_joueurs_ajoutes_sans_changer_le_premier() {
        let older: HashMap<String, usize> =
            [("Léa", 300), ("Cris Tof", 80), ("Tom", 2)].iter().map(|(n, c)| (n.to_string(), *c)).collect();
        assert_eq!(merge_older_names(vec!["Cris Tof".into()], &older), vec!["Cris Tof", "Léa", "Tom"]);
        assert_eq!(merge_older_names(vec!["Cris Tof".into()], &HashMap::new()), vec!["Cris Tof"]);
        let full: Vec<String> = (0..8).map(|i| format!("IA {i}")).collect();
        let merged = merge_older_names(full, &older);
        assert_eq!(merged.len(), 8);
        assert_eq!(merged[0], "IA 0");
        assert!(merged.contains(&"Léa".to_string()));
    }

    /// Mesure sur les vrais résultats : `LMU_PATH=… cargo test mesure_detection -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn mesure_detection() {
        let Ok(path) = std::env::var("LMU_PATH") else { return };
        let t = std::time::Instant::now();
        let r = super::inspect_lmu_path(path).unwrap();
        println!("{} fichiers, {:?}, {} ms", r.xml_count, r.player_candidates, t.elapsed().as_millis());
    }

    #[test]
    fn lecture_du_profil() {
        let json = "{\n  \"DRIVER\":{\n    \"Player Name\" : \"Cris Tof\",\n    \"Player Nick\":\"CT\"\n  }\n}";
        assert_eq!(json_string_field(json, "Player Name").as_deref(), Some("Cris Tof"));
        assert_eq!(json_string_field(json, "Player Nick").as_deref(), Some("CT"));
        assert_eq!(json_string_field(json, "Absent"), None);
    }

    #[test]
    fn pays_du_profil() {
        let dir = std::env::temp_dir().join(format!("lmu-nat-{}", std::process::id()));
        let player = dir.join("UserData").join("player");
        std::fs::create_dir_all(&player).unwrap();
        let write = |v: &str| std::fs::write(player.join("Settings.JSON"), format!("{{\"Nationality\": \"{v}\"}}")).unwrap();
        write("fr");
        assert_eq!(read_profile_nationality(&dir).as_deref(), Some("FR"));
        write("");
        assert_eq!(read_profile_nationality(&dir), None);
        write("France");
        assert_eq!(read_profile_nationality(&dir), None);
        std::fs::remove_dir_all(&dir).ok();
        assert_eq!(read_profile_nationality(&dir), None);
    }

    #[test]
    fn etat_du_profil_du_jeu() {
        assert_eq!(profile_status(Some("Cris Tof"), "Cris Tof").status, "ok");
        assert_eq!(profile_status(Some(" Cris Tof "), "Cris Tof").status, "ok");
        // Profil vidé par le jeu (LMU 1.5) : un espace seul.
        assert_eq!(profile_status(Some(" "), "Cris Tof").status, "empty");
        assert_eq!(profile_status(Some(""), "").status, "empty");
        let other = profile_status(Some("Chris T"), "Cris Tof");
        assert_eq!((other.status, other.profile_name.as_str()), ("different", "Chris T"));
        // Pilote pas encore choisi : rien à comparer.
        assert_eq!(profile_status(Some("Cris Tof"), "").status, "ok");
        assert_eq!(profile_status(None, "Cris Tof").status, "unknown");
    }

    #[test]
    fn etat_du_profil_lu_sur_disque() {
        let dir = std::env::temp_dir().join(format!("lmu-prof-{}", std::process::id()));
        let player = dir.join("UserData").join("player");
        std::fs::create_dir_all(&player).unwrap();
        let lmu = dir.to_string_lossy().to_string();
        std::fs::write(player.join("Settings.JSON"), "{\n  \"DRIVER\":{\n    \"Player Name\": \" \",\n    \"Player Nick\": \" \"\n  }\n}").unwrap();
        assert_eq!(game_profile_status(lmu.clone(), "Cris Tof".into()).status, "empty");
        std::fs::write(player.join("Settings.JSON"), "{\"Player Name\" : \"Cris Tof\"}").unwrap();
        assert_eq!(game_profile_status(lmu.clone(), "Cris Tof".into()).status, "ok");
        std::fs::remove_dir_all(&dir).ok();
        assert_eq!(game_profile_status(lmu, "Cris Tof".into()).status, "unknown");
        assert_eq!(game_profile_status(String::new(), "Cris Tof".into()).status, "unknown");
    }
}

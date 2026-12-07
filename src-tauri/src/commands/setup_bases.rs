//! Bases neutres des setups : le setup « Balanced » que le jeu fournit pour chaque
//! voiture et chaque circuit (`GT3_M4_Balanced_Spa`, `HY_BMW_LDF_Balanced_Monza`).
//!
//! Le jeu ne livre pas ces setups en fichiers lisibles (ils sont dans les paquets
//! chiffrés des voitures). Mais quand l'un d'eux est chargé, le jeu écrit tout le
//! setup de la voiture dans `UserData/player/TempModFile.svm`. L'app en garde une
//! copie, rangée par circuit, dans `<données de l'app>/setup_bases/` : ce sont les
//! bases à partir desquelles le Coach IA fabrique un setup complet (jamais une
//! configuration du pilote, déjà réglée pour un usage précis).
//!
//! Capture prudente : seulement si le jeu dit qu'un setup intégré « Balanced » est
//! chargé, sans réglage non enregistré, que `TempModFile.svm` est récent et que
//! sa voiture est bien celle du jeu (marque et modèle : le `//VEH=` de ce fichier
//! est le chemin des développeurs du jeu, pas celui de l'installation).

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rusqlite::params;
use serde::Serialize;
use tauri::{Manager, State};

use super::setups::{
    decode_svm_bytes, extract_car_class, extract_car_name, game_file_name, new_svm_path, parse_svm,
    public_veh_path, write_svm, write_svm_new, SetupEntry, SvmFile,
};
use crate::db::{config_get, get_conn, DbState};
use crate::error::AppError;

/// Au-delà, `TempModFile.svm` n'est plus celui du setup chargé à l'instant.
const MAX_TEMP_AGE: Duration = Duration::from_secs(6 * 3600);
const BASES_DIR: &str = "setup_bases";

/// Nom d'un setup neutre fourni par le jeu : `<CLASSE>_<VOITURE…>_Balanced_<Circuit>`,
/// sans suffixe ajouté par un pilote (`…_Balanced_Monza_v2`, `… copie`).
pub fn is_game_neutral_name(name: &str) -> bool {
    let n = name.trim().trim_end_matches(".svm");
    let parts: Vec<&str> = n.split('_').collect();
    // Avant-dernier mot : « Balanced » (GT3, GTE, Hypercar) ou le kit aéro seul
    // (« HDF », « LDF » : préréglages LMP2, ex. `LMP2_Oreca07ELMS_HDF_LongBeach`).
    if parts.len() < 4 {
        return false;
    }
    let tag = parts[parts.len() - 2];
    let aero = tag.len() == 3 && tag.ends_with("DF") && tag.as_bytes()[0].is_ascii_uppercase();
    let ok = |p: &&str| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric());
    (tag == "Balanced" || aero) && parts.iter().all(ok)
}

/// Mots d'un nom de voiture, en minuscules (« BMW M4 LMGT3 » → bmw, m4, lmgt3).
fn car_words(s: &str) -> Vec<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

/// La voiture du fichier (`VehicleClassSetting`) est celle que décrit le jeu : tous
/// les mots de son nom court (« BMW M4 ») se retrouvent dans le nom du jeu.
fn same_car(vehicle_class: &str, game_car: &str) -> bool {
    let game = car_words(game_car);
    let mine = car_words(&extract_car_name(vehicle_class));
    !mine.is_empty() && mine.iter().all(|w| game.contains(w))
}

/// Dossier des bases sous les données de l'app.
fn bases_root(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(format!("app_data_dir: {e}")))?
        .join(BASES_DIR);
    Ok(dir)
}

/// Segment de chemin simple (pas de séparateur, pas de `..`).
fn plain_segment(s: &str) -> Option<String> {
    let t = s.trim();
    let ok = !t.is_empty()
        && t.len() <= 80
        && t != "."
        && !t.contains("..")
        && t.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-' | '+' | '(' | ')' | '\''));
    ok.then(|| t.to_string())
}

/// Décide et écrit la copie d'une base. Testable sans état Tauri.
pub(crate) fn capture_into(
    root: &Path,
    temp_file: &Path,
    name: &str,
    track_folder: &str,
    game_car: Option<&str>,
    now: SystemTime,
) -> Result<bool, AppError> {
    if !is_game_neutral_name(name) {
        return Ok(false);
    }
    let Some(track) = plain_segment(track_folder) else { return Ok(false) };
    let Ok(meta) = fs::metadata(temp_file) else { return Ok(false) };
    let fresh = meta.modified().ok().and_then(|m| now.duration_since(m).ok()).is_some_and(|age| age <= MAX_TEMP_AGE);
    if !fresh {
        return Ok(false);
    }
    let (content, _) = decode_svm_bytes(&fs::read(temp_file)?);
    let svm = parse_svm(&content)?;
    if svm.sections.is_empty() || svm.header.vehicle_class.trim().is_empty() {
        return Ok(false);
    }
    // La voiture du fichier doit être celle que le jeu décrit.
    if let Some(car) = game_car.filter(|c| !c.trim().is_empty()) {
        if !same_car(&svm.header.vehicle_class, car) {
            return Ok(false);
        }
    }
    let dir = root.join(track);
    fs::create_dir_all(&dir)?;
    let target = dir.join(format!("{}.svm", name.trim().trim_end_matches(".svm")));
    let text = write_svm(&svm);
    if fs::read_to_string(&target).ok().as_deref() == Some(text.as_str()) {
        return Ok(false);
    }
    fs::write(&target, text)?;
    Ok(true)
}

/// Le jeu signale un setup intégré chargé : copie `TempModFile.svm` comme base
/// neutre de cette voiture sur ce circuit. Vrai si une base a été ajoutée ou mise à jour.
#[tauri::command]
pub fn capture_neutral_setup(
    name: String,
    track_folder: String,
    car: Option<String>,
    app: tauri::AppHandle,
    db: State<'_, DbState>,
) -> Result<bool, AppError> {
    let Some(lmu) = config_get(&db, "lmu_path")?.filter(|p| !p.trim().is_empty()) else { return Ok(false) };
    let temp = PathBuf::from(lmu).join("UserData").join("player").join("TempModFile.svm");
    capture_into(&bases_root(&app)?, &temp, &name, &track_folder, car.as_deref(), SystemTime::now())
}

/// Une base neutre gardée par l'app.
#[derive(Debug, Clone, Serialize)]
pub struct NeutralBase {
    /// Nom du setup du jeu (`GT3_M4_Balanced_Spa`).
    pub name: String,
    /// Dossier du circuit (`Settings/<circuit>`).
    pub circuit: String,
    pub car: String,
    pub car_class: String,
    pub captured_at: String,
    pub svm: SvmFile,
}

pub(crate) fn list_in(root: &Path) -> Vec<NeutralBase> {
    let mut out = Vec::new();
    let Ok(tracks) = fs::read_dir(root) else { return out };
    for t in tracks.flatten() {
        if !t.path().is_dir() {
            continue;
        }
        let circuit = t.file_name().to_string_lossy().to_string();
        let Ok(files) = fs::read_dir(t.path()) else { continue };
        for f in files.flatten() {
            let file = f.file_name().to_string_lossy().to_string();
            let Some(name) = file.strip_suffix(".svm") else { continue };
            let Ok(bytes) = fs::read(f.path()) else { continue };
            let Ok(svm) = parse_svm(&decode_svm_bytes(&bytes).0) else { continue };
            let captured_at = f
                .metadata()
                .and_then(|m| m.modified())
                .map(|m| chrono::DateTime::<chrono::Local>::from(m).format("%Y-%m-%d %H:%M:%S").to_string())
                .unwrap_or_default();
            out.push(NeutralBase {
                name: name.to_string(),
                circuit: circuit.clone(),
                car: extract_car_name(&svm.header.vehicle_class),
                car_class: extract_car_class(&svm.header.vehicle_class),
                captured_at,
                svm,
            });
        }
    }
    out.sort_by(|a, b| b.captured_at.cmp(&a.captured_at));
    out
}

/// Bases neutres gardées par l'app, les plus récentes d'abord.
#[tauri::command]
pub fn list_neutral_setups(app: tauri::AppHandle) -> Result<Vec<NeutralBase>, AppError> {
    Ok(list_in(&bases_root(&app)?))
}

/// Écrit une base neutre comme NOUVEAU setup du jeu (`Settings/<circuit>/<nom>.svm`,
/// jamais d'écrasement), noté créé par l'app. Les réglages sont ensuite appliqués
/// par `update_setup`, comme pour une copie.
#[tauri::command]
pub fn create_setup_from_neutral(
    lmu_path: String,
    base_circuit: String,
    base_name: String,
    circuit: String,
    name: String,
    setup_type: Option<String>,
    app: tauri::AppHandle,
    db: State<'_, DbState>,
) -> Result<SetupEntry, AppError> {
    let (Some(bc), true) = (plain_segment(&base_circuit), is_game_neutral_name(&base_name)) else {
        return Err(AppError::Unsupported("Base neutre inconnue.".to_string()));
    };
    let path = bases_root(&app)?.join(bc).join(format!("{}.svm", base_name.trim().trim_end_matches(".svm")));
    let (content, _) = decode_svm_bytes(&fs::read(&path).map_err(|_| AppError::NotFound("Base neutre introuvable.".to_string()))?);
    let mut svm = parse_svm(&content)?;
    svm.header.veh_path = svm.header.veh_path.as_deref().and_then(public_veh_path);
    let name = game_file_name(&db, &name);
    let (_, svm_path, file_name) = new_svm_path(&lmu_path, &circuit, &name)?;
    write_svm_new(&svm_path, &write_svm(&svm))?;

    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let car = extract_car_name(&svm.header.vehicle_class);
    let content_json = serde_json::to_string(&svm).map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;
    let setup_type = setup_type.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "Course".to_string());
    let conn = get_conn(&db)?;
    conn.execute(
        "INSERT INTO setups (car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, 'app')",
        params![&car, &circuit, &file_name, svm_path.to_string_lossy().to_string(), &content_json, &now, &setup_type],
    )
    .map_err(|e| AppError::Database(format!("create_setup_from_neutral insert: {e}")))?;
    Ok(SetupEntry {
        id: conn.last_insert_rowid(),
        car,
        circuit,
        name: file_name,
        svm_path: svm_path.to_string_lossy().to_string(),
        content_json: Some(content_json),
        updated_at: now,
        setup_type,
        linked_session_id: None,
        source: "app".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SVM: &str = "VehicleClassSetting=\"BMW_M4_LMGT3 GT3 WEC2025\"\nUpgradeSetting=(199779,0,0,0)\n//VEH=D:\\LMU\\Installed\\Vehicles\\BMW_M4_LMGT3_2023\\1.19\\31_25_WRT_B619D040.VEH\n\n[GENERAL]\nNotes=\"\"\n\n[REARWING]\nRWSetting=5//3.85 deg\n";

    fn tmp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lmusv-bases-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn neutral_names_are_the_game_ones() {
        assert!(is_game_neutral_name("GT3_M4_Balanced_Spa"));
        assert!(is_game_neutral_name("HY_BMW_LDF_Balanced_Monza.svm"));
        assert!(!is_game_neutral_name("HY_BMW_LDF_Balanced_Monza_v2"));
        assert!(!is_game_neutral_name("GT3_M4_Balanced_Spa copie"));
        assert!(!is_game_neutral_name("Balanced_Spa"));
        assert!(!is_game_neutral_name("genesis spa tricky"));
        // Noms relevés dans le jeu, une base par catégorie (Long Beach).
        assert!(is_game_neutral_name("GT3_Vantage_Balanced_LongBeach"));
        assert!(is_game_neutral_name("GTE_Vantage_HDF_Balanced_LongBeach"));
        assert!(is_game_neutral_name("HY_A424_HDF_Balanced_LongBeach"));
        assert!(is_game_neutral_name("LMP2_Oreca07WEC_HDF_LongBeach"));
        assert!(is_game_neutral_name("LMP2_Oreca07ELMS_HDF_LongBeach.svm"));
        assert!(is_game_neutral_name("LMP3_Adess_HDF_LongBeach"));
        assert!(!is_game_neutral_name("LMP2_Oreca07ELMS_HDF_LongBeach_v2"));
    }

    #[test]
    fn capture_checks_name_car_and_age() {
        let d = tmp("cap");
        let temp = d.join("TempModFile.svm");
        fs::write(&temp, SVM).unwrap();
        let root = d.join("bases");
        let now = SystemTime::now();
        // Pas un setup neutre du jeu : rien.
        assert!(!capture_into(&root, &temp, "Ma base", "Spa", None, now).unwrap());
        // Autre voiture que celle du fichier : rien.
        assert!(!capture_into(&root, &temp, "GT3_M4_Balanced_Spa", "Spa", Some("Ferrari 296 LMGT3"), now).unwrap());
        // Fichier trop vieux : rien.
        let later = now + Duration::from_secs(7 * 3600);
        assert!(!capture_into(&root, &temp, "GT3_M4_Balanced_Spa", "Spa", None, later).unwrap());
        // Dossier circuit suspect : rien.
        assert!(!capture_into(&root, &temp, "GT3_M4_Balanced_Spa", "..\\x", None, now).unwrap());
        // Cas valide, puis rien de neuf la deuxième fois.
        assert!(capture_into(&root, &temp, "GT3_M4_Balanced_Spa", "Spa", Some("BMW M4 LMGT3"), now).unwrap());
        assert!(!capture_into(&root, &temp, "GT3_M4_Balanced_Spa", "Spa", None, now).unwrap());
        let bases = list_in(&root);
        assert_eq!(bases.len(), 1);
        assert_eq!(bases[0].circuit, "Spa");
        assert_eq!(bases[0].name, "GT3_M4_Balanced_Spa");
        assert_eq!(bases[0].svm.sections.iter().find(|s| s.name == "REARWING").unwrap().params[0].value, "5");
        let _ = fs::remove_dir_all(&d);
    }
}

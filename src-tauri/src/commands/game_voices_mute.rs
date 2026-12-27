//! Couper les voix du jeu (directeur de course, spotter intégré) pendant que
//! l'ingénieur de l'app parle — **réglage opt-in, désactivé par défaut**.
//!
//! - Lecture : `GET /rest/options/settings` (déjà lue par `config.rs`, valeurs
//!   `{"GAMEOPT_race_director_audio": {"currentValue": 2, "valueType": "LONG", …}}`).
//! - Écriture : `POST /rest/options/long` avec `{"optionEntry": <clé>, "value": <n>}`
//!   (route listée dans le schéma de l'API du jeu, corps relevé hors jeu :
//!   **à vérifier en jeu**). Chaque écriture est suivie d'une relecture.
//! - Les valeurs d'origine sont écrites dans `game_voices_restore.json` (dossier
//!   des données de l'app) **avant** la coupure ; elles sont remises quand le
//!   réglage est coupé, à la fermeture de l'app, ou au lancement suivant si l'app
//!   s'est arrêtée avec les voix coupées. Le fichier n'est effacé qu'une fois la
//!   restauration relue par le jeu.
//!
//! Garde-fous : boucle locale (client du pont), jamais pendant le chargement du jeu
//! (`navigation/state` relu juste avant), coupure seulement en séance confirmée
//! (`route_allowed_now`), restauration jamais dans la minute qui suit le lancement du jeu
//! (`one_off_read_allowed_now`), une opération à la fois.

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use super::lmu_rest::{
    build_client, fetch_json, loopback_base, one_off_read_allowed_now, parse_navigation, route_allowed_now, session_ready,
    FetchError, Parsed, LMU_REST_PORT, ROUTE_NAV,
};
use crate::error::AppError;

const ROUTE_OPTIONS: &str = "/rest/options/settings";
/// Écriture d'une option entière (`valueType: "LONG"`). À vérifier en jeu.
const ROUTE_OPTION_LONG: &str = "/rest/options/long";
/// Options coupées (0 = muet) : directeur de course parlé (LMU 1.5), spotter du jeu.
pub const MUTED_OPTIONS: [&str; 2] = ["GAMEOPT_race_director_audio", "GAMEOPT_spotter_detail"];
const MARKER_FILE: &str = "game_voices_restore.json";

/// Une opération (coupure ou restauration) à la fois.
static BUSY: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Contenu de `game_voices_restore.json` : valeur d'origine de chaque option coupée.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Marker {
    pub values: BTreeMap<String, i64>,
}

/// Valeurs entières courantes des options voix (`currentValue`), absentes ignorées.
pub fn voice_values(v: &Value) -> BTreeMap<String, i64> {
    MUTED_OPTIONS
        .iter()
        .filter_map(|k| {
            let cur = v.get(*k)?.get("currentValue")?;
            let n = cur.as_i64().or_else(|| cur.as_f64().map(|f| f.round() as i64))?;
            Some((k.to_string(), n))
        })
        .collect()
}

/// Corps de l'écriture d'une option entière.
pub fn option_body(key: &str, value: i64) -> Value {
    json!({ "optionEntry": key, "value": value })
}

/// Options dont la valeur relue diffère de la cible (absentes comprises).
pub fn mismatches(target: &BTreeMap<String, i64>, now: &BTreeMap<String, i64>) -> Vec<String> {
    target.iter().filter(|(k, v)| now.get(*k) != Some(*v)).map(|(k, _)| k.clone()).collect()
}

/// Erreur stable pour l'interface (`game_voices:<code>`).
fn code(c: &str) -> AppError {
    AppError::Unsupported(format!("game_voices:{c}"))
}

fn marker_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(MARKER_FILE))
}

fn read_marker(app: &AppHandle) -> Option<Marker> {
    let text = std::fs::read_to_string(marker_path(app)?).ok()?;
    serde_json::from_str(&text).ok()
}

/// Le jeu répond et ne charge pas (relu juste avant d'écrire : le serveur du jeu
/// peut planter si on lui écrit pendant le chargement d'un circuit).
fn require_idle(client: &reqwest::blocking::Client, base: &str) -> Result<(), AppError> {
    let v = fetch_json(client, base, ROUTE_NAV).map_err(|e| match e {
        FetchError::Unreachable => code("no_game"),
        _ => code("bad_response"),
    })?;
    match parse_navigation(&v) {
        Ok(Parsed::Data(n)) if n.loading != Some(true) => Ok(()),
        Ok(Parsed::Data(_)) => Err(code("loading")),
        _ => Err(code("bad_response")),
    }
}

fn read_values(client: &reqwest::blocking::Client, base: &str) -> Result<BTreeMap<String, i64>, AppError> {
    let v = fetch_json(client, base, ROUTE_OPTIONS).map_err(|_| code("no_game"))?;
    Ok(voice_values(&v))
}

fn write_value(client: &reqwest::blocking::Client, base: &str, key: &str, value: i64) -> Result<(), AppError> {
    let resp = client
        .post(format!("{base}{ROUTE_OPTION_LONG}"))
        .json(&option_body(key, value))
        .send()
        .map_err(|_| code("no_game"))?;
    if !resp.status().is_success() {
        crate::app_warn!("Voix du jeu : écriture de {key} = {value} refusée (HTTP {})", resp.status().as_u16());
        return Err(code("refused"));
    }
    Ok(())
}

/// Écrit les cibles puis relit (le jeu peut appliquer un peu après la réponse).
fn apply(client: &reqwest::blocking::Client, base: &str, target: &BTreeMap<String, i64>) -> Result<bool, AppError> {
    let now = read_values(client, base)?;
    for key in mismatches(target, &now) {
        write_value(client, base, &key, target[&key])?;
    }
    for wait_ms in [0u64, 200, 400] {
        if wait_ms > 0 {
            std::thread::sleep(std::time::Duration::from_millis(wait_ms));
        }
        let left = mismatches(target, &read_values(client, base)?);
        if left.is_empty() {
            return Ok(true);
        }
        if wait_ms == 400 {
            crate::app_warn!("Voix du jeu : le jeu n'affiche pas la valeur écrite pour {left:?}");
        }
    }
    Ok(false)
}

fn mute_blocking(app: &AppHandle) -> Result<bool, AppError> {
    let _busy = BUSY.lock().unwrap_or_else(|e| e.into_inner());
    if !session_ready() || !route_allowed_now(ROUTE_OPTION_LONG) {
        return Err(code("no_session"));
    }
    let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
    let base = loopback_base(LMU_REST_PORT);
    require_idle(&client, &base)?;
    // Les originaux d'avant une coupure déjà faite (ou d'avant un arrêt brutal) font foi.
    if read_marker(app).is_none() {
        let originals = read_values(&client, &base)?;
        if originals.is_empty() {
            return Err(code("no_option"));
        }
        let path = marker_path(app).ok_or_else(|| AppError::Internal("app_data_dir".to_string()))?;
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let marker = Marker { values: originals };
        std::fs::write(&path, serde_json::to_string_pretty(&marker).unwrap_or_default())?;
        crate::app_info!("Voix du jeu : valeurs d'origine mémorisées {:?}", marker.values);
    }
    let target: BTreeMap<String, i64> = read_marker(app)
        .map(|m| m.values.keys().map(|k| (k.clone(), 0)).collect())
        .unwrap_or_default();
    let ok = apply(&client, &base, &target)?;
    crate::app_info!("Voix du jeu : coupure {}", if ok { "relue" } else { "non confirmée" });
    Ok(ok)
}

/// Remet les valeurs d'origine. `Ok(true)` : rien à faire ou restauration relue
/// (fichier effacé) ; `Ok(false)` : le jeu n'a pas relu, le fichier reste.
fn restore_blocking(app: &AppHandle) -> Result<bool, AppError> {
    let _busy = BUSY.lock().unwrap_or_else(|e| e.into_inner());
    let Some(marker) = read_marker(app) else {
        return Ok(true);
    };
    // Jeu absent, tout juste lancé ou en chargement : aucune requête, même de lecture. Le
    // fichier reste ; l'interface réessaie, puis le lancement suivant s'en charge.
    if !one_off_read_allowed_now() {
        return Err(code("not_ready"));
    }
    let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
    let base = loopback_base(LMU_REST_PORT);
    require_idle(&client, &base)?;
    let ok = apply(&client, &base, &marker.values)?;
    if ok {
        if let Some(p) = marker_path(app) {
            let _ = std::fs::remove_file(p);
        }
        crate::app_info!("Voix du jeu : valeurs d'origine remises {:?}", marker.values);
    }
    Ok(ok)
}

/// Coupe les voix du jeu (valeurs d'origine mémorisées d'abord). `true` si relu.
#[tauri::command(async)]
pub async fn mute_game_voices(app: AppHandle) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || mute_blocking(&app))
        .await
        .map_err(|e| AppError::Internal(format!("game voices: {e}")))?
}

/// Remet les voix du jeu à leurs valeurs d'origine. `true` si rien à faire ou relu.
#[tauri::command(async)]
pub async fn restore_game_voices(app: AppHandle) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || restore_blocking(&app))
        .await
        .map_err(|e| AppError::Internal(format!("game voices: {e}")))?
}

/// Des valeurs d'origine attendent d'être remises (voix coupées, ou arrêt brutal).
#[tauri::command]
pub fn game_voices_pending(app: AppHandle) -> bool {
    marker_path(&app).is_some_and(|p| p.exists())
}

/// Fermeture de l'app : remet les voix du jeu (délais courts du client). En cas
/// d'échec le fichier reste et le lancement suivant s'en charge.
pub fn restore_on_exit(app: &AppHandle) {
    if !game_voices_pending(app.clone()) {
        return;
    }
    if let Err(e) = restore_blocking(app) {
        crate::app_warn!("Voix du jeu : restauration à la fermeture impossible ({e}), reprise au prochain lancement");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valeurs_voix_lues_dans_les_options() {
        let v: Value = serde_json::from_str(
            r#"{"GAMEOPT_race_director_audio":{"currentValue":2,"maxValue":2,"minValue":0,"valueType":"LONG"},
                "GAMEOPT_spotter_detail":{"currentValue":1.0,"valueType":"LONG"},
                "SOUNDOPT_spotter_vol":{"currentValue":0.7,"valueType":"FLOAT"}}"#,
        )
        .unwrap();
        let m = voice_values(&v);
        assert_eq!(m.get("GAMEOPT_race_director_audio"), Some(&2));
        assert_eq!(m.get("GAMEOPT_spotter_detail"), Some(&1));
        assert_eq!(m.len(), 2, "le volume du spotter n'est pas touché");
        assert!(voice_values(&json!({"CONTROL_track_ir": {"currentValue": 1}})).is_empty());
    }

    #[test]
    fn corps_d_ecriture_et_ecarts() {
        assert_eq!(option_body("GAMEOPT_spotter_detail", 0), json!({"optionEntry": "GAMEOPT_spotter_detail", "value": 0}));
        let target: BTreeMap<String, i64> = [("A".to_string(), 0), ("B".to_string(), 0)].into();
        let now: BTreeMap<String, i64> = [("A".to_string(), 0), ("B".to_string(), 2)].into();
        assert_eq!(mismatches(&target, &now), vec!["B".to_string()]);
        assert_eq!(mismatches(&target, &BTreeMap::new()).len(), 2, "option absente : écart");
    }

    #[test]
    fn marqueur_aller_retour() {
        let m = Marker { values: [("GAMEOPT_race_director_audio".to_string(), 2)].into() };
        let back: Marker = serde_json::from_str(&serde_json::to_string(&m).unwrap()).unwrap();
        assert_eq!(back, m);
    }
}

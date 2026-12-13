//! Setup lu dans les enregistrements de télémétrie du jeu (`UserData/Telemetry/*.duckdb`).
//!
//! La table `metadata` d'un enregistrement porterait une clé `CarSetup` : le setup
//! avec lequel la voiture a roulé (analyse 2026-12-12, F-physique §1.2). Sa forme
//! exacte n'a pas encore été vue sur un vrai fichier : la lecture est donc défensive.
//!
//! - texte `.svm` (sections `[…]`, lignes `Clé=index//affichage`) → `parse_svm` ;
//! - JSON : chaîne contenant un `.svm`, objet par sections (`{"REARWING": {"RWSetting": "7//7.0 deg"}}`),
//!   objet « garage » du jeu (`{"VM_REAR_WING": {"value": 7, "stringValue": "7.0 deg"}}`,
//!   même forme que l'API REST du garage), ou tableau d'entrées `{name, value, stringValue}`.
//!
//! Tout est ramené à un `SvmFile` (index dans `value`, texte du garage dans `comment`) :
//! l'affichage et la comparaison réutilisent ainsi les outils des setups (`diff_svm`,
//! libellés du garage côté interface). La forme brute est journalisée une fois par
//! lancement, pour confirmer le format sur un vrai fichier.

use std::sync::atomic::{AtomicBool, Ordering};

use duckdb::Connection;
use serde::Serialize;
use serde_json::{Map, Value};

use super::setups::{diff_svm, parse_svm, SetupDiffSection, SvmFile, SvmHeader, SvmParam, SvmSection};
use super::telemetry::{open_ro, table_names};
use crate::error::AppError;

/// Setup d'un enregistrement, ramené à la forme d'un `.svm`.
#[derive(Debug, Clone, Serialize)]
pub struct TelemetrySetup {
    pub svm: SvmFile,
    /// Forme lue : `"svm"` (texte du jeu) ou `"json"`.
    pub format: String,
    /// Nombre de réglages lus.
    pub count: usize,
}

/// Comparaison des setups de deux enregistrements (A = principal, B = référence).
#[derive(Debug, Clone, Serialize)]
pub struct TelemetrySetupCompare {
    pub a: Option<TelemetrySetup>,
    pub b: Option<TelemetrySetup>,
    /// Vide si l'un des deux setups manque.
    pub diffs: Vec<SetupDiffSection>,
}

/// Taille au-delà de laquelle la valeur n'est pas un setup (garde-fou).
const MAX_RAW: usize = 2 * 1024 * 1024;
/// Profondeur maximale parcourue dans un JSON.
const MAX_DEPTH: usize = 5;

static SHAPE_LOGGED: AtomicBool = AtomicBool::new(false);

/// Nom de clé ou de table qui désigne le setup (`CarSetup`, `car_setup`, `Setup`…).
fn is_setup_key(k: &str) -> bool {
    let n: String = k.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_lowercase();
    matches!(n.as_str(), "carsetup" | "setup" | "vehiclesetup" | "garagesetup")
}

/// Valeur brute du setup : clé de `metadata`, sinon table du même nom.
fn read_raw_setup(conn: &Connection) -> Result<Option<String>, AppError> {
    let tables = table_names(conn)?;
    if tables.contains("metadata") {
        // CAST : la valeur pourrait ne pas être un VARCHAR (JSON, BLOB).
        let mut stmt = conn
            .prepare("SELECT key, CAST(value AS VARCHAR) FROM metadata")
            .map_err(|e| AppError::Database(format!("metadata prepare: {e}")))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)))
            .map_err(|e| AppError::Database(format!("metadata query: {e}")))?;
        for (k, v) in rows.flatten() {
            if is_setup_key(&k) {
                if let Some(v) = v.filter(|v| !v.trim().is_empty()) {
                    return Ok(Some(v));
                }
            }
        }
    }
    // Repli : une table dédiée (colonne `value`, une ligne par ligne de texte).
    for t in tables.iter().filter(|t| is_setup_key(t)) {
        let sql = format!(
            "SELECT string_agg(CAST(value AS VARCHAR), chr(10)) FROM \"{}\"",
            t.replace('"', "\"\"")
        );
        if let Ok(Some(v)) = conn.query_row(&sql, [], |r| r.get::<_, Option<String>>(0)) {
            if !v.trim().is_empty() {
                return Ok(Some(v));
            }
        }
    }
    Ok(None)
}

/// Journalise une fois la forme brute (début du texte, clés de premier niveau).
fn log_shape_once(raw: &str, parsed: Option<&TelemetrySetup>) {
    if SHAPE_LOGGED.swap(true, Ordering::Relaxed) {
        return;
    }
    let head: String = raw.chars().take(300).collect::<String>().replace(['\r', '\n'], "⏎");
    let keys = match serde_json::from_str::<Value>(raw.trim()) {
        Ok(Value::Object(m)) => m.keys().take(15).cloned().collect::<Vec<_>>().join(", "),
        Ok(Value::Array(a)) => format!("tableau de {}", a.len()),
        Ok(_) => "scalaire".into(),
        Err(_) => "pas du JSON".into(),
    };
    let res = parsed.map_or("non reconnu".to_string(), |s| format!("{} : {} réglages", s.format, s.count));
    crate::app_info!("CarSetup télémétrie ({} octets, {res}) ; clés : {keys} ; début : {head}", raw.len());
}

// ─── Décodage ────────────────────────────────────────────────────────────────

/// Décode la valeur `CarSetup`. `None` si la forme n'est pas reconnue ou ne contient aucun réglage.
pub(crate) fn parse_car_setup(raw: &str) -> Option<TelemetrySetup> {
    parse_inner(raw, 0)
}

fn parse_inner(raw: &str, depth: usize) -> Option<TelemetrySetup> {
    let text = raw.trim_start_matches('\u{feff}').trim();
    if text.is_empty() || text.len() > MAX_RAW || depth > 2 {
        return None;
    }
    if let Ok(v) = serde_json::from_str::<Value>(text) {
        if let Value::String(s) = &v {
            return parse_inner(s, depth + 1);
        }
        if v.is_object() || v.is_array() {
            let svm = json_to_svm(&v);
            return finish(svm, "json");
        }
        return None;
    }
    let svm = parse_svm(text).ok()?;
    finish(svm, "svm")
}

fn finish(mut svm: SvmFile, format: &str) -> Option<TelemetrySetup> {
    svm.sections.retain(|s| !s.params.is_empty());
    let count: usize = svm.sections.iter().map(|s| s.params.len()).sum();
    (count > 0).then(|| TelemetrySetup { svm, format: format.into(), count })
}

/// Section d'un `.svm` (créée au besoin, ordre d'apparition conservé).
fn section<'a>(out: &'a mut Vec<SvmSection>, name: &str) -> &'a mut SvmSection {
    let i = match out.iter().position(|s| s.name == name) {
        Some(i) => i,
        None => {
            out.push(SvmSection { name: name.to_string(), params: Vec::new() });
            out.len() - 1
        }
    };
    &mut out[i]
}

fn json_to_svm(v: &Value) -> SvmFile {
    let mut header = SvmHeader { vehicle_class: String::new(), upgrade_setting: String::new(), veh_path: None };
    let mut sections: Vec<SvmSection> = Vec::new();
    walk(v, "GENERAL", 0, &mut header, &mut sections);
    SvmFile { header, sections }
}

/// En-tête du `.svm` porté par une clé JSON. Vrai si la clé a été consommée.
fn take_header(k: &str, v: &Value, header: &mut SvmHeader) -> bool {
    let s = match v {
        Value::String(s) => s.trim_matches('"').to_string(),
        Value::Number(n) => n.to_string(),
        _ => return false,
    };
    match k.to_ascii_lowercase().as_str() {
        "vehicleclasssetting" | "vehicleclass" => header.vehicle_class = s,
        "upgradesetting" => header.upgrade_setting = s,
        "veh" | "vehpath" | "veh_path" | "vehiclefile" => header.veh_path = Some(s),
        _ => return false,
    }
    true
}

fn walk(v: &Value, sec: &str, depth: usize, header: &mut SvmHeader, out: &mut Vec<SvmSection>) {
    if depth > MAX_DEPTH {
        return;
    }
    match v {
        Value::Object(map) => {
            for (k, child) in map {
                if take_header(k, child, header) {
                    continue;
                }
                if let Some(leaf) = leaf_of(child) {
                    if let Some((value, comment)) = leaf {
                        let (s, key) = garage_target(k, sec);
                        push_param(out, &s, &key, value, comment);
                    }
                } else if child.is_object() || child.is_array() {
                    walk(child, &section_name(k, sec), depth + 1, header, out);
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                let Value::Object(m) = item else { continue };
                // Entrée nommée : {name, value, stringValue} → un réglage.
                if let Some(name) = entry_name(m) {
                    if let Some(Some((value, comment))) = leaf_of(item) {
                        let (s, key) = garage_target(&name, sec);
                        push_param(out, &s, &key, value, comment);
                        continue;
                    }
                    // Section nommée : {name, params|settings: […]}.
                    if let Some(inner) = m.get("params").or_else(|| m.get("settings")).or_else(|| m.get("values")) {
                        walk(inner, &section_name(&name, sec), depth + 1, header, out);
                        continue;
                    }
                }
                walk(item, sec, depth + 1, header, out);
            }
        }
        _ => {}
    }
}

fn push_param(out: &mut Vec<SvmSection>, sec: &str, key: &str, value: String, comment: Option<String>) {
    let s = section(out, sec);
    if s.params.iter().any(|p| p.key == key) {
        return;
    }
    s.params.push(SvmParam { key: key.to_string(), value, comment });
}

/// Nom d'une section : majuscules, comme dans un `.svm` (« rearWing » → « REARWING »).
fn section_name(k: &str, parent: &str) -> String {
    let n: String = k.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_uppercase();
    if n.is_empty() { parent.to_string() } else { n }
}

fn entry_name(m: &Map<String, Value>) -> Option<String> {
    ["name", "key", "settingID", "setting", "id"]
        .iter()
        .find_map(|k| m.get(*k).and_then(Value::as_str).map(str::to_string))
        .filter(|s| !s.trim().is_empty())
}

/// Nombre écrit sans `.0` superflu (index du garage).
fn num_text(n: &serde_json::Number) -> String {
    match n.as_f64() {
        Some(f) if f.fract() == 0.0 && f.abs() < 1e15 => format!("{}", f as i64),
        _ => n.to_string(),
    }
}

fn scalar_text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.trim().to_string()),
        Value::Number(n) => Some(num_text(n)),
        Value::Bool(b) => Some(if *b { "1" } else { "0" }.into()),
        _ => None,
    }
}

/// Un réglage lu dans une valeur JSON :
/// - `None` : ce n'est pas un réglage (conteneur à parcourir) ;
/// - `Some(None)` : réglage à ignorer (non réglable sur cette voiture, vide) ;
/// - `Some(Some((index, affichage)))`.
#[allow(clippy::option_option)]
fn leaf_of(v: &Value) -> Option<Option<(String, Option<String>)>> {
    match v {
        Value::Null => Some(None),
        Value::String(s) => {
            let s = s.trim();
            Some(match s.split_once("//") {
                Some((val, cmt)) => Some((val.trim().to_string(), Some(cmt.trim().to_string()).filter(|c| !c.is_empty()))),
                None => Some((s.to_string(), None)),
            })
        }
        Value::Number(_) | Value::Bool(_) => Some(scalar_text(v).map(|s| (s, None))),
        Value::Object(m) => {
            const VALUE: [&str; 4] = ["value", "currentValue", "index", "val"];
            const TEXT: [&str; 5] = ["stringValue", "display", "text", "displayValue", "valueString"];
            let value = VALUE.iter().find_map(|k| m.get(*k).and_then(scalar_text));
            let text = TEXT.iter().find_map(|k| m.get(*k).and_then(scalar_text)).filter(|s| !s.is_empty());
            if value.is_none() && text.is_none() {
                return None;
            }
            if m.get("available").and_then(Value::as_bool) == Some(false) {
                return Some(None);
            }
            let value = value.or_else(|| text.clone()).unwrap_or_default();
            Some(Some((value, text)))
        }
        Value::Array(_) => None,
    }
}

/// Clés « garage » du jeu (`VM_*`, `WM_*-W_FL`) → section et clé `.svm` ; autres clés inchangées.
fn garage_target(k: &str, sec: &str) -> (String, String) {
    let up = k.to_ascii_uppercase();
    if let Some(rest) = up.strip_prefix("WM_") {
        if let Some((what, wheel)) = rest.split_once('-') {
            let section = match wheel {
                "W_FL" => "FRONTLEFT",
                "W_FR" => "FRONTRIGHT",
                "W_RL" => "REARLEFT",
                "W_RR" => "REARRIGHT",
                _ => sec,
            };
            let key = match what {
                "SPRING" => "SpringSetting",
                "RIDEHEIGHT" => "RideHeightSetting",
                "CAMBER" => "CamberSetting",
                "PRESSURE" => "PressureSetting",
                "PACKERS" => "PackerSetting",
                "SLOWBUMP" => "SlowBumpSetting",
                "SLOWREBOUND" => "SlowReboundSetting",
                "FASTBUMP" => "FastBumpSetting",
                "FASTREBOUND" => "FastReboundSetting",
                "COMPOUND" => "CompoundSetting",
                _ => return (section.to_string(), k.to_string()),
            };
            return (section.to_string(), key.to_string());
        }
    }
    let mapped = match up.as_str() {
        "VM_FRONT_ANTISWAY" => Some(("SUSPENSION", "FrontAntiSwaySetting")),
        "VM_REAR_ANTISWAY" => Some(("SUSPENSION", "RearAntiSwaySetting")),
        "VM_FRONT_TOEIN" => Some(("SUSPENSION", "FrontToeInSetting")),
        "VM_REAR_TOEIN" => Some(("SUSPENSION", "RearToeInSetting")),
        "VM_FRONT_3RD_SPRING" => Some(("SUSPENSION", "Front3rdSpringSetting")),
        "VM_FRONT_3RD_PACKERS" => Some(("SUSPENSION", "Front3rdPackerSetting")),
        "VM_REAR_3RD_SPRING" => Some(("SUSPENSION", "Rear3rdSpringSetting")),
        "VM_REAR_3RD_PACKERS" => Some(("SUSPENSION", "Rear3rdPackerSetting")),
        "VM_FRONT_WING" => Some(("FRONTWING", "FWSetting")),
        "VM_REAR_WING" => Some(("REARWING", "RWSetting")),
        "VM_BRAKE_BALANCE" => Some(("CONTROLS", "RearBrakeSetting")),
        "VM_DIFF_POWER" => Some(("DRIVELINE", "DiffPowerSetting")),
        "VM_DIFF_COAST" => Some(("DRIVELINE", "DiffCoastSetting")),
        "VM_DIFF_PRELOAD" => Some(("DRIVELINE", "DiffPreloadSetting")),
        _ => None,
    };
    match mapped {
        Some((s, key)) => (s.to_string(), key.to_string()),
        // Clé inconnue du garage : rangée à part sous son nom brut.
        None if up.starts_with("VM_") => ("GARAGE".to_string(), k.to_string()),
        None => (sec.to_string(), k.to_string()),
    }
}

// ─── Lecture d'un fichier ────────────────────────────────────────────────────

fn setup_of_file(path: &str) -> Result<Option<TelemetrySetup>, AppError> {
    let conn = open_ro(path)?;
    let Some(raw) = read_raw_setup(&conn)? else { return Ok(None) };
    let parsed = parse_car_setup(&raw);
    log_shape_once(&raw, parsed.as_ref());
    Ok(parsed)
}

// ─── Commandes Tauri ─────────────────────────────────────────────────────────

/// Setup avec lequel l'enregistrement a été fait. `None` si le fichier n'en porte pas
/// (ou sous une forme non reconnue — journalisée).
#[tauri::command]
pub async fn get_telemetry_setup(path: String) -> Result<Option<TelemetrySetup>, AppError> {
    setup_of_file(&path)
}

/// Setups de deux enregistrements et leurs écarts (mêmes écarts que la comparaison des setups).
#[tauri::command]
pub async fn compare_telemetry_setups(path_a: String, path_b: String) -> Result<TelemetrySetupCompare, AppError> {
    let a = setup_of_file(&path_a)?;
    let b = if path_b == path_a { a.clone() } else { setup_of_file(&path_b)? };
    let diffs = match (&a, &b) {
        (Some(x), Some(y)) => diff_svm(&x.svm, &y.svm),
        _ => Vec::new(),
    };
    Ok(TelemetrySetupCompare { a, b, diffs })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn param<'a>(s: &'a TelemetrySetup, sec: &str, key: &str) -> &'a SvmParam {
        s.svm.sections.iter().find(|x| x.name == sec).and_then(|x| x.params.iter().find(|p| p.key == key)).unwrap()
    }

    #[test]
    fn reads_svm_text() {
        let s = parse_car_setup("VehicleClassSetting=\"GT3\"\n[REARWING]\nRWSetting=7//7.0 deg\n[CONTROLS]\nRearBrakeSetting=33//48.8:51.2\n").unwrap();
        assert_eq!(s.format, "svm");
        assert_eq!(s.count, 2);
        assert_eq!(s.svm.header.vehicle_class, "GT3");
        assert_eq!(param(&s, "REARWING", "RWSetting").comment.as_deref(), Some("7.0 deg"));
    }

    #[test]
    fn reads_svm_inside_json_string() {
        let raw = serde_json::to_string("[REARWING]\nRWSetting=8//7.5 deg\n").unwrap();
        let s = parse_car_setup(&raw).unwrap();
        assert_eq!(s.format, "svm");
        assert_eq!(param(&s, "REARWING", "RWSetting").value, "8");
    }

    #[test]
    fn reads_json_sections() {
        let raw = r#"{"VehicleClassSetting":"Hypercar","REARWING":{"RWSetting":"7//7.0 deg"},"FRONTLEFT":{"CamberSetting":{"value":20,"stringValue":"-1.0 deg"}}}"#;
        let s = parse_car_setup(raw).unwrap();
        assert_eq!(s.format, "json");
        assert_eq!(s.svm.header.vehicle_class, "Hypercar");
        assert_eq!(param(&s, "REARWING", "RWSetting").value, "7");
        let c = param(&s, "FRONTLEFT", "CamberSetting");
        assert_eq!((c.value.as_str(), c.comment.as_deref()), ("20", Some("-1.0 deg")));
    }

    #[test]
    fn reads_garage_shape_and_skips_unavailable() {
        let raw = r#"{"VM_BRAKE_BALANCE":{"available":true,"minValue":0,"maxValue":40,"value":22.0,"stringValue":"54.0:46.0"},
            "VM_FRONT_WING":{"available":false,"value":1,"stringValue":"N/A"},
            "WM_PRESSURE-W_RL":{"value":5,"stringValue":"138 kPa"},
            "VM_SOMETHING_NEW":{"value":3,"stringValue":"3"}}"#;
        let s = parse_car_setup(raw).unwrap();
        assert_eq!(s.count, 3);
        assert_eq!(param(&s, "CONTROLS", "RearBrakeSetting").value, "22");
        assert_eq!(param(&s, "REARLEFT", "PressureSetting").comment.as_deref(), Some("138 kPa"));
        assert_eq!(param(&s, "GARAGE", "VM_SOMETHING_NEW").value, "3");
        assert!(s.svm.sections.iter().all(|x| x.name != "FRONTWING"));
    }

    #[test]
    fn reads_array_of_entries() {
        let raw = r#"[{"name":"REARWING","settings":[{"name":"RWSetting","value":4,"display":"1.0 deg"}]},{"key":"VM_DIFF_PRELOAD","currentValue":12,"stringValue":"60 Nm"}]"#;
        let s = parse_car_setup(raw).unwrap();
        assert_eq!(param(&s, "REARWING", "RWSetting").comment.as_deref(), Some("1.0 deg"));
        assert_eq!(param(&s, "DRIVELINE", "DiffPreloadSetting").value, "12");
    }

    #[test]
    fn unknown_or_empty_is_none() {
        assert!(parse_car_setup("").is_none());
        assert!(parse_car_setup("{}").is_none());
        assert!(parse_car_setup("42").is_none());
        assert!(parse_car_setup("garbage without sections").is_none());
    }

    #[test]
    fn two_recordings_diff() {
        let a = parse_car_setup(r#"{"REARWING":{"RWSetting":"7//7.0 deg"},"CONTROLS":{"RearBrakeSetting":"33//48.8:51.2"}}"#).unwrap();
        let b = parse_car_setup("[REARWING]\nRWSetting=8//7.5 deg\n[CONTROLS]\nRearBrakeSetting=33//48.8:51.2\n").unwrap();
        let d = diff_svm(&a.svm, &b.svm);
        let changed: Vec<_> = d.iter().flat_map(|s| s.params.iter().filter(|p| p.is_diff).map(|p| p.key.as_str())).collect();
        assert_eq!(changed, vec!["RWSetting"]);
    }

    #[test]
    fn setup_key_names() {
        assert!(is_setup_key("CarSetup"));
        assert!(is_setup_key("car_setup"));
        assert!(!is_setup_key("CarName"));
    }

    /// Lecture réelle sur un fichier DuckDB construit en test (clé dans `metadata`).
    #[test]
    fn reads_from_duckdb_metadata() {
        let dir = std::env::temp_dir().join(format!("lmu_tsetup_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("rec.duckdb");
        let _ = std::fs::remove_file(&p);
        {
            let c = Connection::open(&p).unwrap();
            c.execute_batch("CREATE TABLE metadata(key VARCHAR, value VARCHAR); INSERT INTO metadata VALUES ('TrackName','Spa'), ('CarSetup','{\"REARWING\":{\"RWSetting\":\"7//7.0 deg\"}}');").unwrap();
        }
        let s = setup_of_file(p.to_str().unwrap()).unwrap().unwrap();
        assert_eq!(param(&s, "REARWING", "RWSetting").comment.as_deref(), Some("7.0 deg"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}

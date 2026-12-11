//! Paquet de voix préparée (PLAN-VOIX-PREPAREE.md, lot C) : phrases de l'ingénieur
//! générées d'avance avec une voix en ligne, lues sur le disque, **jamais le réseau**.
//!
//! Dossier : `<app_data>/voice_pack/<langue>/` = `manifest.json` + `<empreinte>.audio`
//! (empreinte calculée par le frontend, même formule que le cache de la voix en
//! ligne, cf. `cloudPhraseKey`). Produit par `scripts/voice-pack/build.mjs`.
//! Lecture seule : l'app n'écrit jamais dans ce dossier, hormis `pack.version` posé
//! à l'installation par `assets.rs` (version publiée du paquet téléchargé).

use std::path::PathBuf;
use tauri::Manager;

use crate::error::{AppError, AppResult};

/// Format de manifeste compris par cette version de l'app.
const PACK_FORMAT: u64 = 1;

/// Dossier d'un paquet : deux lettres minuscules, ou « pt-PT » (Tiago, D-53), à côté de « pt » (Felipe).
fn valid_lang(lang: &str) -> bool {
    (lang.len() == 2 && lang.chars().all(|c| c.is_ascii_lowercase())) || lang == "pt-PT"
}

/// Dossier des paquets (une sous-dossier par langue) ; partagé avec `assets.rs`.
pub(super) fn pack_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .join("voice_pack"))
}

/// Fichier posé à l'installation : version publiée du paquet (`VOICE_PACKS`).
pub(super) const VERSION_FILE: &str = "pack.version";

/// Version d'un paquet installé. Sans fichier (paquets installés avant ce suivi,
/// tous en version 1) ou illisible : 1.
pub(super) fn installed_version(dir: &std::path::Path) -> u32 {
    parse_version(std::fs::read_to_string(dir.join(VERSION_FILE)).ok().as_deref())
}

fn parse_version(text: Option<&str>) -> u32 {
    text.and_then(|t| t.trim().parse::<u32>().ok()).filter(|v| *v > 0).unwrap_or(1)
}

fn pack_dir(app: &tauri::AppHandle, lang: &str) -> AppResult<PathBuf> {
    if !valid_lang(lang) {
        return Err(AppError::Internal("langue invalide".into()));
    }
    Ok(pack_root(app)?.join(lang))
}

/// Identité du paquet installé pour `lang` (fournisseur, modèle, voix, vitesse,
/// nombre de phrases), sans la liste des empreintes ; `None` = pas de paquet
/// (ou manifeste illisible / format inconnu).
#[tauri::command]
pub fn voice_pack_manifest(app: tauri::AppHandle, lang: String) -> AppResult<Option<serde_json::Value>> {
    let path = pack_dir(&app, &lang)?.join("manifest.json");
    let Ok(text) = std::fs::read_to_string(&path) else { return Ok(None) };
    Ok(parse_manifest(&text))
}

fn parse_manifest(text: &str) -> Option<serde_json::Value> {
    let mut v: serde_json::Value = serde_json::from_str(text).ok()?;
    if v["format"].as_u64() != Some(PACK_FORMAT) {
        return None;
    }
    for field in ["provider", "model", "voice", "lang"] {
        v[field].as_str().filter(|s| !s.is_empty())?;
    }
    v["rate"].as_f64()?;
    if let Some(o) = v.as_object_mut() {
        o.remove("keys");
    }
    Some(v)
}

/// Empreintes absentes du paquet de `lang` (une empreinte invalide compte comme absente).
#[tauri::command]
pub fn voice_pack_missing(app: tauri::AppHandle, lang: String, keys: Vec<String>) -> AppResult<Vec<String>> {
    let dir = pack_dir(&app, &lang)?;
    Ok(keys
        .into_iter()
        .filter(|k| {
            !super::tts_cloud::valid_cache_key(k)
                || std::fs::metadata(dir.join(format!("{k}.audio"))).map_or(true, |m| m.len() == 0)
        })
        .collect())
}

/// Fichier audio d'une phrase du paquet, en base64.
#[tauri::command]
pub fn voice_pack_read(app: tauri::AppHandle, lang: String, key: String) -> AppResult<String> {
    if !super::tts_cloud::valid_cache_key(&key) {
        return Err(AppError::Internal("empreinte invalide".into()));
    }
    let bytes = std::fs::read(pack_dir(&app, &lang)?.join(format!("{key}.audio")))?;
    if bytes.is_empty() {
        return Err(AppError::NotFound("phrase absente du paquet".into()));
    }
    Ok(super::tts::base64_encode(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_needs_known_format_and_identity() {
        let ok = r#"{"format":1,"provider":"cartesia","model":"sonic-3.6","voice":"v","lang":"fr","rate":1.05,"keys":["ab"]}"#;
        let m = parse_manifest(ok).expect("manifeste valide");
        assert!(m.get("keys").is_none(), "liste des empreintes retirée");
        assert!(parse_manifest(&ok.replace("\"format\":1", "\"format\":2")).is_none());
        assert!(parse_manifest(&ok.replace("\"voice\":\"v\"", "\"voice\":\"\"")).is_none());
        assert!(parse_manifest("pas du json").is_none());
    }

    #[test]
    fn version_defaults_to_one() {
        assert_eq!(parse_version(None), 1, "paquet d'avant le suivi");
        assert_eq!(parse_version(Some("2
")), 2);
        assert_eq!(parse_version(Some("0")), 1);
        assert_eq!(parse_version(Some("abc")), 1);
    }

    #[test]
    fn lang_is_two_lowercase_letters() {
        assert!(valid_lang("fr"));
        assert!(valid_lang("pt-PT"), "portugais du Portugal");
        assert!(!valid_lang("pt-pt"));
        assert!(!valid_lang("../x"));
        assert!(!valid_lang("FR"));
        assert!(!valid_lang("fra"));
    }
}

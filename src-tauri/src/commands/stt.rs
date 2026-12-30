//! Reconnaissance vocale **hors-ligne** par commandes (grammaire fermée) via Vosk.
//!
//! Le frontend capture le micro pendant un push-to-talk, downsample en PCM 16 kHz
//! mono Int16, l'encode en base64 et appelle `stt_recognize` avec la **grammaire**
//! (liste fermée de phrases) de la langue courante. Vosk contraint la sortie à ce
//! vocabulaire → précision maximale, déterministe, sans réseau.
//!
//! La lib native `libvosk` est bundlée en ressources ; les modèles par langue sont
//! téléchargés à la demande (Config → Audio / Voix, cf. `assets.rs`). Si la lib ou
//! le modèle manque, les commandes renvoient une erreur / `false` et le frontend
//! bascule sur un repli (touche = Statut).

use crate::error::{AppError, AppResult};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tauri::Manager;
use vosk::{Model, Recognizer};

/// Dossiers `stt` candidats : modèles téléchargés à la demande (app data,
/// prioritaires), puis ressources bundlées (prod), puis dossier source (dev).
fn stt_bases(app: &tauri::AppHandle) -> Vec<std::path::PathBuf> {
    let mut v = Vec::new();
    if let Ok(data) = app.path().app_data_dir() {
        v.push(data.join("stt"));
    }
    if let Ok(res) = app.path().resource_dir() {
        v.push(res.join("stt"));
    }
    v.push(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("stt"),
    );
    v
}

/// Dossier du modèle Vosk pour une langue (`<base>/models/<code>`), repli 1er dispo.
fn model_dir(app: &tauri::AppHandle, lang: &str) -> Option<std::path::PathBuf> {
    let code = lang.get(0..2).unwrap_or("en").to_lowercase();
    for base in stt_bases(app) {
        let models = base.join("models");
        // 1) Modèle exact `<code>` (contient un fichier `mfcc.conf` / dossier `am`).
        let exact = models.join(&code);
        if exact.join("am").exists() || exact.join("conf").exists() {
            return Some(exact);
        }
    }
    // 2) Repli : premier modèle présent quel qu'il soit.
    for base in stt_bases(app) {
        if let Ok(rd) = std::fs::read_dir(base.join("models")) {
            for e in rd.flatten() {
                let p = e.path();
                if p.is_dir() && (p.join("am").exists() || p.join("conf").exists()) {
                    return Some(p);
                }
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
const LIB_NAME: &str = "libvosk.dll";
#[cfg(not(target_os = "windows"))]
const LIB_NAME: &str = "libvosk.so";

/// Dossier `resources/stt/lib` contenant `libvosk` (présent en dev / build folder).
fn lib_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    stt_bases(app)
        .into_iter()
        .map(|b| b.join("lib"))
        .find(|d| d.join(LIB_NAME).exists())
}

/// Vrai si la lib native est présente : soit dans `resources/stt/lib` (dev), soit
/// à côté de l'exécutable (prod — bundlée à la racine pour le chargement implicite).
fn lib_available(app: &tauri::AppHandle) -> bool {
    if lib_dir(app).is_some() {
        return true;
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|d| d.join(LIB_NAME).exists()))
        .unwrap_or(false)
}

/// Ajoute le dossier de `libvosk` au chemin de recherche des DLL (une seule fois).
/// Sans cela, le chargement paresseux de la lib native échoue en dev / portable.
#[cfg(target_os = "windows")]
fn ensure_dll_path(app: &tauri::AppHandle) {
    static DONE: OnceLock<()> = OnceLock::new();
    DONE.get_or_init(|| {
        if let Some(dir) = lib_dir(app) {
            use windows::core::PCWSTR;
            use windows::Win32::System::LibraryLoader::SetDllDirectoryW;
            let wide: Vec<u16> = dir
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            unsafe {
                let _ = SetDllDirectoryW(PCWSTR(wide.as_ptr()));
            }
        }
    });
}

#[cfg(target_os = "windows")]
use std::os::windows::ffi::OsStrExt;

#[cfg(not(target_os = "windows"))]
fn ensure_dll_path(_app: &tauri::AppHandle) {}

/// Cache des modèles chargés (clé = code langue) — un modèle pèse ~40 Mo, on évite
/// de le recharger à chaque push-to-talk.
fn model_cache() -> &'static Mutex<HashMap<String, &'static Model>> {
    static CACHE: OnceLock<Mutex<HashMap<String, &'static Model>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Charge (ou récupère du cache) le modèle Vosk de la langue. Le `Model` est
/// volontairement « fuité » (`Box::leak`) pour obtenir un `&'static` partageable
/// sans coût : il vit toute la durée de l'application, comme prévu pour un cache.
pub(crate) fn get_model(app: &tauri::AppHandle, lang: &str) -> AppResult<&'static Model> {
    let code = lang.get(0..2).unwrap_or("en").to_lowercase();
    let mut cache = model_cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(m) = cache.get(&code) {
        return Ok(*m);
    }
    ensure_dll_path(app);
    let dir = model_dir(app, &code)
        .ok_or_else(|| AppError::NotFound("Modèle Vosk introuvable".into()))?;
    let path = dir.to_string_lossy().to_string();
    let model = Model::new(&path)
        .ok_or_else(|| AppError::Internal("Échec du chargement du modèle Vosk".into()))?;
    let leaked: &'static Model = Box::leak(Box::new(model));
    cache.insert(code, leaked);
    Ok(leaked)
}

/// Vrai si la lib native et un modèle pour la langue sont présents (indicateur Config).
#[tauri::command]
pub fn stt_available(app: tauri::AppHandle, lang: String) -> bool {
    lib_available(&app) && model_dir(&app, &lang).is_some()
}

/// Reconnaît une commande dans `pcm_base64` (PCM 16 kHz mono Int16, little-endian)
/// en contraignant la sortie à `grammar` (liste fermée de phrases). Renvoie le texte
/// reconnu (vide si rien / hors grammaire).
#[tauri::command]
pub fn stt_recognize(
    app: tauri::AppHandle,
    pcm_base64: String,
    lang: String,
    grammar: Vec<String>,
) -> AppResult<String> {
    let bytes = base64_decode(&pcm_base64)
        .ok_or_else(|| AppError::Parse("PCM base64 invalide".into()))?;
    // Octets little-endian → échantillons i16.
    let samples: Vec<i16> = bytes
        .chunks_exact(2)
        .map(|c| i16::from_le_bytes([c[0], c[1]]))
        .collect();
    recognize_grammar_samples(&app, &lang, &samples, &grammar)
}

/// Reconnaissance **stricte** (grammaire fermée) sur des échantillons déjà décodés
/// (16 kHz mono) — partagée par `stt_recognize` et le moteur micro (`ptt_end_dual`).
pub(crate) fn recognize_grammar_samples(
    app: &tauri::AppHandle,
    lang: &str,
    samples: &[i16],
    grammar: &[String],
) -> AppResult<String> {
    if samples.is_empty() || grammar.is_empty() {
        return Ok(String::new());
    }
    let model = get_model(app, lang)?;
    // `[unk]` : un bruit ou une phrase hors liste sort « inconnu » au lieu d'être collé
    // sur le mot le plus proche (un toussotement lu « oui » validait un ordre du stand).
    let mut grammar_refs: Vec<&str> = grammar.iter().map(|s| s.as_str()).collect();
    if !grammar_refs.contains(&"[unk]") {
        grammar_refs.push("[unk]");
    }
    let mut rec = Recognizer::new_with_grammar(model, 16_000.0, &grammar_refs)
        .ok_or_else(|| AppError::Internal("Échec d'init du Recognizer Vosk".into()))?;
    rec.set_words(false);
    let _ = rec.accept_waveform(samples);
    let text = rec
        .final_result()
        .single()
        .map(|r| r.text.to_string())
        .unwrap_or_default();
    Ok(known_words(&text))
}

/// Mots hors liste retirés ; rien de sûr → vide (comme une prise sans parole).
fn known_words(text: &str) -> String {
    let kept: Vec<&str> = text.split_whitespace().filter(|w| *w != "[unk]").collect();
    if kept.len() < text.split_whitespace().count() && kept.len() <= 1 {
        return String::new();
    }
    kept.join(" ")
}

/// Dictée libre sur des échantillons déjà décodés (16 kHz mono) — partagée par la
/// commande `stt_recognize_free` et le moteur micro (`voice_input`).
pub(crate) fn recognize_free_samples(
    app: &tauri::AppHandle,
    lang: &str,
    samples: &[i16],
) -> AppResult<String> {
    recognize_free_samples_conf(app, lang, samples).map(|(text, _)| text)
}

/// Dictée libre + **confiance moyenne** des mots (0..1, Vosk), `None` sans mot reconnu.
/// Une confiance basse signale une phrase probablement mal entendue : l'ingénieur la
/// fait répéter au lieu de l'envoyer telle quelle au Coach IA.
pub(crate) fn recognize_free_samples_conf(
    app: &tauri::AppHandle,
    lang: &str,
    samples: &[i16],
) -> AppResult<(String, Option<f32>)> {
    if samples.is_empty() {
        return Ok((String::new(), None));
    }
    // Dictée Parakeet si elle est choisie et installée (pas de score de confiance) ;
    // en cas d'échec, la question n'est pas perdue : Vosk prend le relais.
    if super::stt_parakeet::active(app) {
        match super::stt_parakeet::recognize(app, samples) {
            Ok(text) => return Ok((text, None)),
            Err(e) => crate::app_warn!("Parakeet indisponible, dictée Vosk à la place : {e}"),
        }
    }
    let model = get_model(app, lang)?;
    let mut rec = Recognizer::new(model, 16_000.0)
        .ok_or_else(|| AppError::Internal("Échec d'init du Recognizer Vosk".into()))?;
    rec.set_words(true);
    let _ = rec.accept_waveform(samples);
    let result = rec.final_result();
    let Some(r) = result.single() else {
        return Ok((String::new(), None));
    };
    Ok((r.text.trim().to_string(), mean_conf(r.result.iter().map(|w| w.conf))))
}

/// Moyenne des confiances de mots, `None` si aucun mot.
fn mean_conf(confs: impl Iterator<Item = f32>) -> Option<f32> {
    let (sum, n) = confs.fold((0.0f32, 0u32), |(s, n), c| (s + c, n + 1));
    (n > 0).then(|| sum / n as f32)
}

/// Reconnaissance **libre** (dictée, sans grammaire) pour les questions au Coach IA.
/// Moins fiable que la grammaire fermée du spotter, mais permet de parler librement.
#[tauri::command]
pub fn stt_recognize_free(
    app: tauri::AppHandle,
    pcm_base64: String,
    lang: String,
) -> AppResult<String> {
    let samples = pcm_from_base64(&pcm_base64)?;
    // Capture à l'appui (moteur arrêté) : « note pour ce virage » doit la retrouver.
    super::voice_input::remember_utterance(&samples);
    // Même moteur que le push-to-talk natif (Parakeet si choisi, sinon Vosk).
    recognize_free_samples(&app, &lang, &samples)
}

/// PCM reçu du front (base64, octets little-endian) → échantillons i16.
pub(crate) fn pcm_from_base64(pcm_base64: &str) -> AppResult<Vec<i16>> {
    let bytes = base64_decode(pcm_base64).ok_or_else(|| AppError::Parse("PCM base64 invalide".into()))?;
    Ok(bytes.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]])).collect())
}

/// Décodage base64 standard (sans dépendance externe ; pendant de `tts::base64_encode`).
fn base64_decode(s: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u8> {
        match c {
            b'A'..=b'Z' => Some(c - b'A'),
            b'a'..=b'z' => Some(c - b'a' + 26),
            b'0'..=b'9' => Some(c - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let clean: Vec<u8> = s.bytes().filter(|&c| c != b'=' && !c.is_ascii_whitespace()).collect();
    let mut out = Vec::with_capacity(clean.len() / 4 * 3);
    for chunk in clean.chunks(4) {
        let mut n = 0u32;
        let mut bits = 0;
        for &c in chunk {
            n = (n << 6) | val(c)? as u32;
            bits += 6;
        }
        // Aligne sur les octets pleins disponibles.
        n <<= 24 - bits;
        let nbytes = bits / 8;
        for i in 0..nbytes {
            out.push((n >> (16 - i * 8)) as u8);
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_noise_never_becomes_an_answer() {
        assert_eq!(known_words("oui"), "oui");
        assert_eq!(known_words("[unk] oui"), "", "toussotement collé à « oui » : rien");
        assert_eq!(known_words("[unk]"), "");
        assert_eq!(known_words("[unk] écart devant"), "écart devant");
        assert_eq!(known_words(""), "");
    }

    #[test]
    fn mean_confidence() {
        assert_eq!(mean_conf([0.5f32, 1.0].into_iter()), Some(0.75));
        assert_eq!(mean_conf(std::iter::empty()), None);
    }

    #[test]
    fn pcm_round_trip() {
        // 1, -2, 256 en petit-boutiste.
        assert_eq!(pcm_from_base64("AQD+/wAB").unwrap(), [1, -2, 256]);
        assert_eq!(pcm_from_base64("AQD+\n/wAB").unwrap(), [1, -2, 256], "retours à la ligne ignorés");
        assert_eq!(pcm_from_base64("AQA=").unwrap(), [1], "complément « = »");
        assert_eq!(pcm_from_base64("AQD+").unwrap(), [1], "octet seul à la fin : écarté");
        assert!(pcm_from_base64("").unwrap().is_empty());
        assert!(pcm_from_base64("pas du base64 !").is_err());
    }
}

//! Téléchargement **à la demande** des modèles vocaux — voix TTS Piper et
//! modèles STT Vosk — sortis de l'installeur pour l'alléger (~550 Mo de voix
//! pour 5 langues alors qu'un utilisateur n'en emploie qu'une).
//!
//! Les fichiers sont écrits dans `app_data_dir/tts/voices` et
//! `app_data_dir/stt/models/<code>`, dossiers scannés en priorité par
//! `tts.rs`/`stt.rs`. Tant qu'une voix n'est pas téléchargée, le frontend
//! bascule sur la synthèse du navigateur (repli existant).
//!
//! Intégrité : les `.onnx` Piper, les paquets de phrases, les archives Vosk et les fichiers
//! Parakeet sont vérifiés par SHA-256. Seule la fiche `.onnx.json` d'une voix n'a pas
//! d'empreinte : taille plafonnée et contenu JSON contrôlé. Aucun délai total (une grosse
//! voix sur une ligne lente doit aboutir), mais une liaison muette est abandonnée.

use crate::error::{AppError, AppResult};
use std::collections::HashSet;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{Emitter, Manager};

/// Modèles Vosk « small » (archives zip avec un dossier racine à aplatir).
const VOSK_BASE: &str = "https://alphacephei.com/vosk/models";

/// Serveur du site : voix Derek et paquets de phrases Piper, servis sous `/packs/`
/// (`community/scripts/upload-packs.sh`). **Une ligne n'est ajoutée qu'une fois le fichier
/// en ligne** : sinon le bouton de téléchargement mènerait à une erreur.
const PACKS_BASE: &str = "https://lmu.cparfait.ovh/packs";

/// Voix Piper entraînée sur Derek (D-52, D-58) : une par langue, fichiers
/// `voice-<id>-v<version>.onnx` (+ `.onnx.json`) sur `PACKS_BASE`.
struct TtsVoice {
    /// Identifiant = nom de fichier local sans extension (contrat de `tts.rs`).
    id: &'static str,
    lang: &'static str,
    label: &'static str,
    /// Version publiée : une nouvelle version = un nouveau nom de fichier.
    version: u32,
    size: u64,
    sha256: &'static str,
}

/// La voix Piper de chaque langue (une seule, sans choix). Le portugais du Portugal
/// (`pt_PT-derek`, Tiago) est demandé explicitement par le frontend (`voice.ts`).
pub(crate) fn default_voice_id(lang: &str) -> &str {
    match lang {
        "fr" => "fr_FR-derek",
        "en" => "en_US-derek",
        "es" => "es_ES-derek",
        "de" => "de_DE-derek",
        "it" => "it_IT-derek",
        "pt" => "pt_BR-felipe",
        "ru" => "ru_RU-derek",
        "pl" => "pl_PL-derek",
        "nl" => "nl_NL-derek",
        _ => "",
    }
}

/// Seules voix de l'app (D-58) : affinées par nous depuis une voix Piper medium de la langue.
/// Licences des voix de départ : Siwis CC BY 4.0, Ryan et hfc_female CC BY-NC-SA 4.0 (dérivés
/// publiés sous la même licence), Thorsten, Kerstin, DaveFX, Paola, Faber et Tugão CC0 ;
/// russe, polonais et néerlandais (D-85) : Dmitri, Darkman, Denis, Gosia, Pim et Ronnie CC0.
const TTS_VOICES: &[TtsVoice] = &[
    TtsVoice { id: "fr_FR-derek", lang: "fr", label: "Derek", version: 2, size: 63_516_051, sha256: "c49bb9e87835d5e2593c8c49fcacb0efaeb74a4f7de6b081def5e78eb98adb02" },
    TtsVoice { id: "en_US-derek", lang: "en", label: "Derek", version: 2, size: 63_516_051, sha256: "af0b32dc545e403ad16da192d18fa01f1925a5d19944b401b1cdfb6f35dc14f4" },
    TtsVoice { id: "es_ES-derek", lang: "es", label: "Derek", version: 1, size: 63_516_051, sha256: "b01b2259c2bfeafd5adfb81d7f7dd512c143dc3bc3df1d3395ff32e75e217e25" },
    TtsVoice { id: "de_DE-derek", lang: "de", label: "Derek", version: 2, size: 63_516_051, sha256: "34a04d0d80139cdf3c16815fb14ba604ea6e2be130f0f1537aafc28c1e3bd5ce" },
    TtsVoice { id: "it_IT-derek", lang: "it", label: "Derek", version: 2, size: 63_516_051, sha256: "81fb6eda1ed2d1302e58b09ab595ce9228f66efd3cd317ead121a2d779dfb735" },
    TtsVoice { id: "pt_BR-felipe", lang: "pt", label: "Felipe", version: 1, size: 63_516_051, sha256: "9027e485f9c922185c84d360cda8a98e162c29904ec590c24b7f626d624d93dd" },
    TtsVoice { id: "pt_PT-derek", lang: "pt", label: "Tiago", version: 2, size: 63_516_051, sha256: "68aa87729f44b8471a887d5b87bc907ac8674ae91bbc5b0a9bc3e15a600b447f" },
    // Nina (D-60) : voix féminine, choisie à la place de Derek (une par langue, deux en portugais).
    TtsVoice { id: "fr_FR-nina", lang: "fr", label: "Nina", version: 2, size: 63_516_051, sha256: "bc1715b56047c8d00ee2694d61130595fd037ab0372910465bc0610f555d8c28" },
    TtsVoice { id: "en_US-nina", lang: "en", label: "Nina", version: 2, size: 63_516_051, sha256: "c80b7c28d3864c33777f0ff571fc7c4dd9e20ba5876353d30771b113aa022f19" },
    TtsVoice { id: "es_ES-nina", lang: "es", label: "Nina", version: 2, size: 63_516_051, sha256: "7a1eac0e7bd4b9111613f1f963654c7ea5da625c2b3a2589060f1ec2385d5ffc" },
    TtsVoice { id: "de_DE-nina", lang: "de", label: "Nina", version: 2, size: 63_516_051, sha256: "6e4c3f01848cb5837d9ee0dd7922381d7c74aed4fa369bd587f826f7f1994a48" },
    TtsVoice { id: "it_IT-nina", lang: "it", label: "Nina", version: 2, size: 63_516_051, sha256: "edacb182d6097d93141655a9ea28b29807db62a4b7fd1680a7670aca53cfe5a6" },
    TtsVoice { id: "pt_BR-nina", lang: "pt", label: "Nina", version: 2, size: 63_516_051, sha256: "9bd3b5ae265f58e020275459b9712eba7008aa6e5df6bd7eb50d81f3c4284bde" },
    TtsVoice { id: "pt_PT-nina", lang: "pt", label: "Nina", version: 2, size: 63_516_051, sha256: "a8830f5a0af695727fb65e0c24b69de508071a03c1b66137a731cf2fe76babc2" },
    // Russe, polonais et néerlandais (D-85), ouverts avec la 1.2 : exports à 850 époques du 17-18/12.
    TtsVoice { id: "ru_RU-derek", lang: "ru", label: "Derek", version: 1, size: 63_516_051, sha256: "d523ede665469ee777c2cce52447981a29134e9dd64ed22c9955f740b0c78052" },
    TtsVoice { id: "ru_RU-nina", lang: "ru", label: "Nina", version: 1, size: 63_516_051, sha256: "2de2d7ccf1521fa3b120f08d3d4b76c41fce506a02b61ddf0475cd5059315ecb" },
    TtsVoice { id: "pl_PL-derek", lang: "pl", label: "Derek", version: 1, size: 63_516_051, sha256: "5ab76952a18be36b6fab92879fe93d980f0dd2f138414e4a46c8ed0f4da3d208" },
    TtsVoice { id: "pl_PL-nina", lang: "pl", label: "Nina", version: 1, size: 63_516_051, sha256: "6c60562cc659b168acfac15eb35e5416f65e179f5487a53427dbfd1f6d441309" },
    TtsVoice { id: "nl_NL-derek", lang: "nl", label: "Derek", version: 1, size: 63_516_051, sha256: "c7ae8cb07076b84f7cefcecf4a5782a33b68ad3cd9940954fda6163a7d872bf4" },
    TtsVoice { id: "nl_NL-nina", lang: "nl", label: "Nina", version: 1, size: 63_516_051, sha256: "415a9e2bc964637e20b1c004105431dceb4e7b74d1333efac8039492c69f3cae" },
];

/// Voix entraînées mais pas encore en ligne (D-85) : `(id, langue, prénom)`. Lues si leur fichier
/// est sur le PC (`resources/tts/voices`, posé par `scripts/voice-train/brancher.mjs`), jamais
/// proposées au téléchargement. À la publication, la ligne passe dans `TTS_VOICES`.
/// Vide depuis l'ouverture du russe, du polonais et du néerlandais (1.2).
const UNPUBLISHED_VOICES: &[(&str, &str, &str)] = &[];

/// Vrai si `id` est une voix de l'app pour la langue `lang` (code à 2 lettres).
pub(crate) fn is_catalog_voice(id: &str, lang: &str) -> bool {
    TTS_VOICES.iter().any(|v| v.id == id && v.lang == lang)
        || UNPUBLISHED_VOICES.iter().any(|v| v.0 == id && v.1 == lang)
}

/// Vrai si `id` est une voix de l'app, en ligne ou pas encore.
fn is_known_voice(id: &str) -> bool {
    TTS_VOICES.iter().any(|v| v.id == id) || UNPUBLISHED_VOICES.iter().any(|v| v.0 == id)
}

fn voice_url(v: &TtsVoice, ext: &str) -> String {
    format!("{PACKS_BASE}/voice-{id}-v{n}.{ext}", id = v.id, n = v.version)
}

/// Paquets de phrases Piper pré-générées (D-50, `scripts/piper-pack/build.mjs --zip`) : une
/// archive par voix par défaut (`<voix>/manifest.json` + `<clé>.audio` en Opus), lue par
/// `tts.rs` avant de lancer Piper. Déposée comme les paquets de voix (`/packs/`), figée ici
/// par taille + SHA-256. **Une ligne n'est ajoutée qu'une fois l'archive en ligne.**
struct PiperPackAsset {
    /// Id de la voix Piper (`TTS_VOICES`).
    voice: &'static str,
    version: u32,
    size: u64,
    sha256: &'static str,
}

const PIPER_PACKS: &[PiperPackAsset] = &[];

fn piper_pack_url(p: &PiperPackAsset) -> String {
    format!("{PACKS_BASE}/piper-pack-{v}-v{n}.zip", v = p.voice, n = p.version)
}

/// Version à proposer quand le paquet installé (`have`) est plus ancien que le publié.
fn pack_update(have: Option<u32>, published: u32) -> u32 {
    match have {
        Some(v) if v < published => published,
        _ => 0,
    }
}

/// Fichier posé à l'installation d'un paquet de phrases Piper : sa version publiée.
const VERSION_FILE: &str = "pack.version";

/// Version d'un paquet installé. Sans fichier ou illisible : 1.
fn installed_version(dir: &Path) -> u32 {
    parse_version(std::fs::read_to_string(dir.join(VERSION_FILE)).ok().as_deref())
}

fn parse_version(text: Option<&str>) -> u32 {
    text.and_then(|t| t.trim().parse::<u32>().ok()).filter(|v| *v > 0).unwrap_or(1)
}

/// Version installée d'une voix du catalogue (`<id>.version` posé au téléchargement ;
/// absent = 1, première publication).
fn voice_version_path(dir: &Path, id: &str) -> std::path::PathBuf {
    dir.join(format!("{id}.version"))
}

/// Vrai pour un fichier de voix qui n'appartient plus au catalogue (voix Piper d'origine,
/// voix d'essai, téléchargement interrompu d'une ancienne voix).
fn is_legacy_voice_file(name: &str) -> bool {
    let stem = name
        .strip_suffix(".onnx.json")
        .or_else(|| name.strip_suffix(".onnx"))
        .or_else(|| name.strip_suffix(".version"))
        .or_else(|| name.strip_suffix(".json"))
        .or_else(|| name.strip_suffix(".part"));
    stem.is_some_and(|s| !is_known_voice(s))
}

/// Efface les sous-dossiers de `root` qui ne portent pas l'id d'une voix du catalogue :
/// phrases déjà générées (`<cache>/tts_piper/<voix>`) ou paquets de phrases
/// (`<données>/piper_pack/<voix>`) d'une voix retirée. Rend le nombre de dossiers effacés.
fn remove_legacy_voice_dirs(root: &Path) -> usize {
    let Ok(rd) = std::fs::read_dir(root) else { return 0 };
    rd.flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| !is_known_voice(&e.file_name().to_string_lossy()))
        .filter(|e| std::fs::remove_dir_all(e.path()).is_ok())
        .count()
}

/// D-58 : au démarrage, efface les voix Piper d'origine, l'ancien paquet de voix
/// Cartesia et les phrases déjà générées ou téléchargées de ces voix (versions
/// précédentes). Seuls les dossiers de l'app sont touchés ; un fichier ouvert est
/// simplement laissé pour la fois suivante.
pub(crate) fn remove_legacy_voices(app: &tauri::AppHandle) {
    let Ok(data) = app.path().app_data_dir() else { return };
    let mut files = 0;
    if let Ok(rd) = std::fs::read_dir(data.join("tts").join("voices")) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if is_legacy_voice_file(&name) && std::fs::remove_file(e.path()).is_ok() {
                files += 1;
            }
        }
    }
    let pack = std::fs::remove_dir_all(data.join("voice_pack")).is_ok();
    let mut dirs = remove_legacy_voice_dirs(&data.join("piper_pack"));
    if let Ok(cache) = app.path().app_cache_dir() {
        dirs += remove_legacy_voice_dirs(&cache.join("tts_piper"));
    }
    if files + dirs > 0 || pack {
        crate::app_info!("voix retirées effacées : {files} fichier(s), {dirs} dossier(s) de phrases, paquet Cartesia {pack}");
    }
}

struct SttModel {
    lang: &'static str,
    name: &'static str,
    size: u64,
    /// SHA-256 de l'archive zip (relevé le 2026-12-04 sur alphacephei.com).
    sha256: &'static str,
}

const STT_MODELS: &[SttModel] = &[
    SttModel { lang: "en", name: "vosk-model-small-en-us-0.15", size: 41_205_931, sha256: "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498" },
    SttModel { lang: "fr", name: "vosk-model-small-fr-0.22", size: 42_233_323, sha256: "cabf6180e177eb9b3a9a9d43a437bd5e549f3a7d09525e5d69a3fed787be12ad" },
    SttModel { lang: "es", name: "vosk-model-small-es-0.42", size: 39_817_833, sha256: "09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f" },
    SttModel { lang: "de", name: "vosk-model-small-de-0.15", size: 46_499_967, sha256: "b7e53c90b1f0a38456f4cd62b366ecd58803cd97cd42b06438e2c131713d5e43" },
    SttModel { lang: "it", name: "vosk-model-small-it-0.22", size: 49_665_141, sha256: "9ec65e75861d1c6c2e457cccd932705340dcdf233f5b239f00733b4de0bf3267" },
    // Portugais (Brésil), D-51 : SHA-256 relevé le 2026-12-11 sur alphacephei.com.
    SttModel { lang: "pt", name: "vosk-model-small-pt-0.3", size: 32_453_112, sha256: "6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7" },
    // Russe, polonais et néerlandais (D-85) : SHA-256 relevés le 2026-12-16 sur alphacephei.com (Apache 2.0).
    SttModel { lang: "ru", name: "vosk-model-small-ru-0.22", size: 46_236_750, sha256: "961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4" },
    SttModel { lang: "pl", name: "vosk-model-small-pl-0.22", size: 52_979_372, sha256: "c4cd16498ea544f446f9e9a55cbd602b71cfe5a2b6f2b0834d81e1b6fce15f0d" },
    SttModel { lang: "nl", name: "vosk-model-small-nl-0.22", size: 40_441_176, sha256: "039811c3b829de64e4f123a9f684a53784005b212a346ac0b899dc7efce2ed0a" },
];

/// Modèle de dictée Parakeet (sherpa-onnx), fichiers un par un sur HuggingFace, figés
/// sur un commit et vérifiés par SHA-256 (`tokens.txt` : relevé le 2026-12-27 sur trois
/// copies téléchargées séparément, identiques).
const PARAKEET_BASE: &str = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve";
const PARAKEET_COMMIT: &str = "2bda32ec70b097a55adaa07d9a7173915b43cc78";
/// Identifiant du modèle dans le catalogue (`kind = "asr"`).
const PARAKEET_ID: &str = "parakeet-v3";
/// (fichier, taille, SHA-256) — `encoder` d'abord : c'est lui qui pèse.
const PARAKEET_FILES: [(&str, u64, &str); 4] = [
    ("encoder.int8.onnx", 652_184_281, "acfc2b4456377e15d04f0243af540b7fe7c992f8d898d751cf134c3a55fd2247"),
    ("decoder.int8.onnx", 11_845_275, "179e50c43d1a9de79c8a24149a2f9bac6eb5981823f2a2ed88d655b24248db4e"),
    ("joiner.int8.onnx", 6_355_277, "3164c13fc2821009440d20fcb5fdc78bff28b4db2f8d0f0b329101719c0948b3"),
    ("tokens.txt", 93_939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"),
];

fn parakeet_size() -> u64 {
    PARAKEET_FILES.iter().map(|f| f.1).sum()
}

/// Élément du catalogue exposé au frontend (Config → Audio / Voix).
#[derive(serde::Serialize)]
pub struct AssetInfo {
    /// `"tts"` (voix Piper) ou `"stt"` (modèle Vosk).
    pub kind: String,
    /// Voix : id de fichier (« fr », « fr_FR-siwis-medium ») ; STT : code langue.
    pub id: String,
    pub lang: String,
    pub label: String,
    pub size_mb: u32,
    pub installed: bool,
    /// Vrai pour la voix par défaut de la langue (`<code>.onnx`).
    pub is_default: bool,
    /// Présent dans le dossier des téléchargements de l'app, donc supprimable (une voix
    /// lue ailleurs — ressources de l'app, dossier du projet en dev — ne l'est pas).
    pub deletable: bool,
    /// Paquet de voix installé dans une version plus ancienne que celle publiée :
    /// version à télécharger (0 = à jour, ou sans objet).
    pub update_to: u32,
}

/// Progression poussée au frontend pendant `asset_download`.
#[derive(serde::Serialize, Clone)]
struct AssetProgress {
    kind: String,
    id: String,
    downloaded: u64,
    total: u64,
}

/// Dossier des voix téléchargées (créé au besoin).
fn tts_download_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .join("tts")
        .join("voices");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Dossier des modèles STT téléchargés (créé au besoin).
fn stt_download_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .join("stt")
        .join("models");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Vrai si un modèle Vosk pour `code` existe dans une des bases connues
/// (même logique d'implantation que `stt.rs::model_dir`, sans le repli).
fn stt_model_installed(app: &tauri::AppHandle, code: &str) -> bool {
    let mut bases: Vec<PathBuf> = Vec::new();
    if let Ok(data) = app.path().app_data_dir() {
        bases.push(data.join("stt"));
    }
    if let Ok(res) = app.path().resource_dir() {
        bases.push(res.join("stt"));
    }
    bases.push(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("stt"),
    );
    bases.iter().any(|b| {
        let m = b.join("models").join(code);
        m.join("am").exists() || m.join("conf").exists()
    })
}

/// Catalogue des modèles téléchargeables + leur état d'installation.
#[tauri::command]
pub fn assets_catalog(app: tauri::AppHandle) -> Vec<AssetInfo> {
    let tts_dir = tts_download_dir(&app).ok();
    let stt_dir = stt_download_dir(&app).ok();
    let installed_voices: HashSet<String> = super::tts::voice_files(&app)
        .iter()
        .filter_map(|p| p.file_stem().map(|s| s.to_string_lossy().to_string()))
        .collect();
    let mut out: Vec<AssetInfo> = TTS_VOICES
        .iter()
        .map(|v| AssetInfo {
            kind: "tts".into(),
            id: v.id.into(),
            lang: v.lang.into(),
            label: v.label.into(),
            size_mb: (v.size / 1_048_576) as u32 + 1,
            installed: installed_voices.contains(v.id),
            is_default: v.id == default_voice_id(v.lang),
            deletable: tts_dir.as_ref().is_some_and(|d| d.join(format!("{}.onnx", v.id)).is_file()),
            // Voix réentraînée et republiée (D-58) : proposée, puis installée seule au démarrage.
            update_to: tts_dir
                .as_ref()
                .filter(|d| d.join(format!("{}.onnx", v.id)).is_file())
                .map_or(0, |d| {
                    let have = parse_version(std::fs::read_to_string(voice_version_path(d, v.id)).ok().as_deref());
                    pack_update(Some(have), v.version)
                }),
        })
        .collect();
    // Voix pas encore en ligne : montrées seulement si elles sont déjà sur ce PC.
    out.extend(UNPUBLISHED_VOICES.iter().filter(|v| installed_voices.contains(v.0)).map(|&(id, lang, label)| AssetInfo {
        kind: "tts".into(),
        id: id.into(),
        lang: lang.into(),
        label: label.into(),
        size_mb: 61,
        installed: true,
        is_default: id == default_voice_id(lang),
        deletable: false,
        update_to: 0,
    }));
    out.extend(STT_MODELS.iter().map(|m| AssetInfo {
        kind: "stt".into(),
        id: m.lang.into(),
        lang: m.lang.into(),
        label: m.name.into(),
        size_mb: (m.size / 1_048_576) as u32 + 1,
        installed: stt_model_installed(&app, m.lang),
        is_default: true,
        deletable: stt_dir.as_ref().is_some_and(|d| d.join(m.lang).is_dir()),
        update_to: 0,
    }));
    // Phrases Piper pré-générées, une archive par voix par défaut.
    out.extend(PIPER_PACKS.iter().filter_map(|p| {
        let v = TTS_VOICES.iter().find(|v| v.id == p.voice)?;
        let dir = super::tts::piper_pack_root(&app).map(|d| d.join(p.voice)).ok();
        let installed = dir.as_ref().is_some_and(|d| d.join("manifest.json").is_file());
        let have = dir.as_ref().filter(|_| installed).map(|d| installed_version(d));
        Some(AssetInfo {
            kind: "piperpack".into(),
            id: p.voice.into(),
            lang: v.lang.into(),
            label: v.label.into(),
            size_mb: (p.size / 1_048_576) as u32 + 1,
            installed,
            is_default: v.id == default_voice_id(v.lang),
            deletable: installed,
            update_to: pack_update(have, p.version),
        })
    }));
    // Dictée Parakeet : un seul modèle pour toutes les langues (`lang` vide).
    let parakeet = super::stt_parakeet::installed(&app);
    out.push(AssetInfo {
        kind: "asr".into(),
        id: PARAKEET_ID.into(),
        lang: String::new(),
        label: "Parakeet v3".into(),
        size_mb: (parakeet_size() / 1_048_576) as u32 + 1,
        installed: parakeet,
        is_default: true,
        deletable: super::stt_parakeet::model_path(&app).is_ok_and(|d| d.is_dir()),
        update_to: 0,
    });
    out
}

/// Ids de téléchargement en cours (anti double-clic, toutes fenêtres confondues).
fn inflight() -> &'static Mutex<HashSet<String>> {
    static SET: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    SET.get_or_init(|| Mutex::new(HashSet::new()))
}

/// Retire l'id du registre en fin de téléchargement (même en cas d'erreur).
struct InflightGuard(String);
impl Drop for InflightGuard {
    fn drop(&mut self) {
        inflight().lock().unwrap_or_else(|e| e.into_inner()).remove(&self.0);
    }
}

/// Délai de connexion à un serveur de téléchargement.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// Liaison muette aussi longtemps : téléchargement abandonné (remis à zéro à chaque morceau reçu).
const STALL_TIMEOUT: Duration = Duration::from_secs(90);
/// Fiche JSON d'une voix : quelques Ko en réalité.
const VOICE_JSON_MAX: u64 = 4 * 1024 * 1024;

/// Plafond d'un téléchargement dont la taille est connue : large, car la taille affichée peut
/// être un peu fausse ; l'empreinte tranche ensuite.
fn download_cap(size: u64) -> u64 {
    size.saturating_mul(2).saturating_add(16 * 1024 * 1024)
}

/// Télécharge `url` vers `dest` (via `<dest>.part` puis rename), en vérifiant
/// le SHA-256 attendu le cas échéant et en poussant la progression via
/// l'événement `asset-progress` (throttlée par pas de 512 Ko). `max` : taille maximale,
/// au-delà le fichier partiel est effacé.
async fn download_file(
    app: &tauri::AppHandle,
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    max: u64,
    expected_sha256: Option<&str>,
    progress: &AssetProgress,
) -> AppResult<()> {
    use futures_util::StreamExt;

    let too_big = || AppError::Internal(format!("téléchargement {url}: fichier bien plus gros que prévu"));
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("téléchargement {url}: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!(
            "téléchargement {url}: HTTP {}",
            resp.status().as_u16()
        )));
    }
    if resp.content_length().is_some_and(|n| n > max) {
        return Err(too_big());
    }

    let part = dest.with_extension("part");
    let mut file = std::fs::File::create(&part)?;
    let mut ctx = ring::digest::Context::new(&ring::digest::SHA256);
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_emit: u64 = 0;
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| {
            let _ = std::fs::remove_file(&part);
            AppError::Internal(format!("lecture flux {url}: {e}"))
        })?;
        if downloaded + bytes.len() as u64 > max {
            drop(file); // Windows n'efface pas un fichier ouvert
            let _ = std::fs::remove_file(&part);
            return Err(too_big());
        }
        if let Err(e) = file.write_all(&bytes) {
            let _ = std::fs::remove_file(&part);
            return Err(e.into());
        }
        ctx.update(&bytes);
        downloaded += bytes.len() as u64;
        if downloaded - last_emit >= 512 * 1024 {
            last_emit = downloaded;
            let _ = app.emit(
                "asset-progress",
                AssetProgress { downloaded: progress.downloaded + downloaded, ..progress.clone() },
            );
        }
    }
    drop(file);

    if let Some(expected) = expected_sha256 {
        let got: String = ctx
            .finish()
            .as_ref()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if got != expected {
            let _ = std::fs::remove_file(&part);
            return Err(AppError::Internal(format!(
                "checksum SHA-256 invalide pour {url} (obtenu {got})"
            )));
        }
    }
    let _ = std::fs::remove_file(dest); // rename n'écrase pas toujours sous Windows
    std::fs::rename(&part, dest)?;
    Ok(())
}

/// Retire de `phoneme_id_map` les entrées de plus d'un caractère.
///
/// Les voix entraînées avec Piper ≥ 1.5 (ex. Serena) y déclarent des diphtongues
/// (`"aɪ"`, `"oʊ"`…) que notre `piper.exe` (2023) refuse : il s'arrête sur
/// « is not a single codepoint » sans rien synthétiser. Ces diphtongues ne sortent
/// pas de la phonétisation espeak-ng de nos langues ; les retirer rend la voix
/// utilisable (vérifié à l'écoute et par transcription, cf. `voice-eval/`).
/// Sans effet sur les voix plus anciennes (aucune entrée concernée).
fn sanitize_voice_json(path: &Path) -> AppResult<()> {
    let txt = std::fs::read_to_string(path)?;
    if let Some(fixed) = strip_multi_codepoint_phonemes(&txt)? {
        std::fs::write(path, fixed)?;
    }
    Ok(())
}

/// `Some(json corrigé)` si des entrées ont été retirées, `None` sinon.
fn strip_multi_codepoint_phonemes(txt: &str) -> AppResult<Option<String>> {
    let mut v: serde_json::Value = serde_json::from_str(txt)
        .map_err(|e| AppError::Parse(format!("métadonnées de voix invalides: {e}")))?;
    let Some(map) = v.get_mut("phoneme_id_map").and_then(|m| m.as_object_mut()) else {
        return Ok(None);
    };
    let before = map.len();
    map.retain(|k, _| k.chars().count() == 1);
    if map.len() == before {
        return Ok(None);
    }
    Ok(Some(serde_json::to_string_pretty(&v).map_err(|e| AppError::Internal(e.to_string()))?))
}

/// Extrait une archive zip dans `dest` en **aplatissant le dossier racine**
/// (les archives Vosk contiennent un unique dossier `vosk-model-…/`).
/// `enclosed_name()` neutralise toute tentative de path traversal.
fn extract_zip_strip_root(zip_path: &Path, dest: &Path) -> AppResult<()> {
    let file = std::fs::File::open(zip_path)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::Internal(format!("archive zip invalide: {e}")))?;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| AppError::Internal(format!("entrée zip {i}: {e}")))?;
        let Some(name) = entry.enclosed_name() else { continue };
        let mut comps = name.components();
        comps.next(); // saute le dossier racine de l'archive
        let rel = comps.as_path();
        if rel.as_os_str().is_empty() {
            continue;
        }
        let out = dest.join(rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&out)?;
        } else {
            if let Some(parent) = out.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut f = std::fs::File::create(&out)?;
            std::io::copy(&mut entry, &mut f)?;
        }
    }
    Ok(())
}

/// Télécharge un modèle du catalogue (`kind` = « tts »/« stt », `id` = cf.
/// `assets_catalog`). Progression via l'événement `asset-progress` ; la fin
/// (succès ou échec) = résolution de la commande.
#[tauri::command]
pub async fn asset_download(
    app: tauri::AppHandle,
    kind: String,
    id: String,
) -> AppResult<()> {
    let key = format!("{kind}:{id}");
    if !inflight().lock().unwrap_or_else(|e| e.into_inner()).insert(key.clone()) {
        return Err(AppError::Internal("téléchargement déjà en cours".into()));
    }
    let _guard = InflightGuard(key);

    let client = reqwest::Client::builder()
        .user_agent(format!("lmustatsviewer/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(STALL_TIMEOUT)
        .build()
        .map_err(|e| AppError::Internal(e.to_string()))?;

    match kind.as_str() {
        "tts" => {
            let voice = TTS_VOICES
                .iter()
                .find(|v| v.id == id)
                .ok_or_else(|| AppError::NotFound(format!("voix inconnue: {id}")))?;
            let dir = tts_download_dir(&app)?;
            let progress = AssetProgress {
                kind,
                id: id.clone(),
                downloaded: 0,
                total: voice.size,
            };
            // Métadonnées d'abord (8 Ko) : le `.onnx` seul serait ignoré par
            // `tts.rs::read_meta` en cas d'interruption entre les deux fichiers.
            let json_url = voice_url(voice, "onnx.json");
            let json_path = dir.join(format!("{id}.onnx.json"));
            download_file(&app, &client, &json_url, &json_path, VOICE_JSON_MAX, None, &progress).await?;
            sanitize_voice_json(&json_path)?;
            // Mise à jour : le worker Piper garde le modèle ouvert, il est libéré avant
            // de le remplacer ; les phrases de l'ancienne voix ne servent plus.
            super::tts::release_worker(voice.id);
            let onnx_url = voice_url(voice, "onnx");
            download_file(&app, &client, &onnx_url, &dir.join(format!("{id}.onnx")), download_cap(voice.size), Some(voice.sha256), &progress).await?;
            super::tts::clear_voice_cache(&app, voice.id);
            std::fs::write(voice_version_path(&dir, voice.id), voice.version.to_string())?;
            let _ = app.emit("asset-progress", AssetProgress { downloaded: voice.size, ..progress });
        }
        "stt" => {
            let model = STT_MODELS
                .iter()
                .find(|m| m.lang == id)
                .ok_or_else(|| AppError::NotFound(format!("modèle STT inconnu: {id}")))?;
            let dir = stt_download_dir(&app)?;
            let progress = AssetProgress {
                kind,
                id: id.clone(),
                downloaded: 0,
                total: model.size,
            };
            let url = format!("{VOSK_BASE}/{}.zip", model.name);
            let zip_path = dir.join(format!("{}.zip", model.name));
            download_file(&app, &client, &url, &zip_path, download_cap(model.size), Some(model.sha256), &progress).await?;
            let dest = dir.join(&model.lang);
            if dest.exists() {
                std::fs::remove_dir_all(&dest)?;
            }
            let extracted = extract_zip_strip_root(&zip_path, &dest);
            let _ = std::fs::remove_file(&zip_path);
            extracted?;
            if !dest.join("am").exists() && !dest.join("conf").exists() {
                let _ = std::fs::remove_dir_all(&dest);
                return Err(AppError::Internal(
                    "archive Vosk inattendue (dossier am/conf absent)".into(),
                ));
            }
            let _ = app.emit("asset-progress", AssetProgress { downloaded: model.size, ..progress });
        }
        "piperpack" => {
            let pack = PIPER_PACKS
                .iter()
                .find(|p| p.voice == id)
                .ok_or_else(|| AppError::NotFound(format!("paquet de phrases Piper inconnu: {id}")))?;
            let root = super::tts::piper_pack_root(&app)?;
            std::fs::create_dir_all(&root)?;
            let progress = AssetProgress { kind, id: id.clone(), downloaded: 0, total: pack.size };
            let zip_path = root.join(format!("piper-pack-{}.zip", pack.voice));
            download_file(&app, &client, &piper_pack_url(pack), &zip_path, download_cap(pack.size), Some(pack.sha256), &progress).await?;
            // Extrait à côté puis remplace : un paquet à moitié écrit n'est jamais lu.
            let fresh = root.join(format!("{}.new", pack.voice));
            if fresh.exists() {
                std::fs::remove_dir_all(&fresh)?;
            }
            let extracted = extract_zip_strip_root(&zip_path, &fresh);
            let _ = std::fs::remove_file(&zip_path);
            extracted?;
            if !fresh.join("manifest.json").is_file() {
                let _ = std::fs::remove_dir_all(&fresh);
                return Err(AppError::Internal("paquet de phrases Piper inattendu (manifest.json absent)".into()));
            }
            std::fs::write(fresh.join(VERSION_FILE), pack.version.to_string())?;
            let dest = root.join(pack.voice);
            if dest.exists() {
                remove_path(&dest)?;
            }
            std::fs::rename(&fresh, &dest)?;
            let _ = app.emit("asset-progress", AssetProgress { downloaded: pack.size, ..progress });
        }
        "asr" => {
            if id != PARAKEET_ID {
                return Err(AppError::NotFound(format!("modèle de dictée inconnu: {id}")));
            }
            let dir = super::stt_parakeet::model_path(&app)?;
            std::fs::create_dir_all(&dir)?;
            let total = parakeet_size();
            let mut done: u64 = 0;
            for (file, size, sha) in PARAKEET_FILES {
                let progress = AssetProgress { kind: kind.clone(), id: id.clone(), downloaded: done, total };
                let url = format!("{PARAKEET_BASE}/{PARAKEET_COMMIT}/{file}");
                download_file(&app, &client, &url, &dir.join(file), download_cap(size), Some(sha), &progress).await?;
                done += size;
            }
            let _ = app.emit("asset-progress", AssetProgress { kind, id, downloaded: total, total });
        }
        other => {
            return Err(AppError::Internal(format!("type de modèle inconnu: {other}")));
        }
    }
    Ok(())
}

/// Efface un fichier ou un dossier téléchargé. `Ok(false)` s'il n'existe pas ;
/// `in_use` si Windows le garde ouvert (voix en cours d'utilisation).
fn remove_path(p: &Path) -> AppResult<bool> {
    if !p.exists() {
        return Ok(false);
    }
    let r = if p.is_dir() { std::fs::remove_dir_all(p) } else { std::fs::remove_file(p) };
    match r {
        Ok(()) => Ok(true),
        // 32 = ERROR_SHARING_VIOLATION (fichier ouvert par un autre processus).
        Err(e) if e.raw_os_error() == Some(32) || e.kind() == std::io::ErrorKind::PermissionDenied => {
            Err(AppError::Internal("in_use".into()))
        }
        Err(e) => Err(e.into()),
    }
}

/// Supprime un modèle **téléchargé** (voix Piper ou modèle Vosk) du dossier de données
/// de l'app. L'identifiant doit appartenir au catalogue (aucun chemin arbitraire) et les
/// fichiers fournis avec l'app (ressources) ne sont jamais touchés. Erreurs :
/// `not_downloaded` (rien dans le dossier des téléchargements), `in_use`, `unknown`.
/// Outil de développement (Config › Outils de développement, D-81) : remet la voix de `lang`
/// dans l'état d'une ancienne installation, pour rejouer la mise à jour au prochain lancement.
/// `mode` : `"none"` (aucune voix de l'app) ou `"v1010"` (version 1.0.10 : voix Piper
/// d'origine nommée par la langue, `fr.onnx`…, et paquet Cartesia « Derek » dans
/// `voice_pack/<lang>`). Les faux fichiers ne contiennent que du texte : le nettoyage du
/// démarrage (`remove_legacy_voices`) les efface comme les vrais. Refusé hors build de dev.
#[tauri::command]
pub fn dev_simulate_old_voice(app: tauri::AppHandle, lang: String, mode: String) -> AppResult<u32> {
    if !cfg!(debug_assertions) {
        return Err(AppError::Internal("outil de développement".into()));
    }
    let data = app.path().app_data_dir().map_err(|e| AppError::Internal(e.to_string()))?;
    let voices = tts_download_dir(&app)?;
    let mut removed = 0;
    for v in TTS_VOICES.iter().filter(|v| v.lang == lang) {
        for ext in ["onnx", "onnx.json", "version"] {
            if std::fs::remove_file(voices.join(format!("{}.{ext}", v.id))).is_ok() {
                removed += 1;
            }
        }
        if std::fs::remove_dir_all(data.join("piper_pack").join(v.id)).is_ok() {
            removed += 1;
        }
    }
    if mode == "v1010" && ["fr", "en", "es", "de", "it"].contains(&lang.as_str()) {
        for ext in ["onnx", "onnx.json"] {
            std::fs::write(voices.join(format!("{lang}.{ext}")), "voix Piper de la 1.0.10 (simulation)")?;
        }
        let pack = data.join("voice_pack").join(&lang);
        std::fs::create_dir_all(&pack)?;
        std::fs::write(pack.join(VERSION_FILE), "4")?;
        std::fs::write(pack.join("simulation.txt"), "paquet Cartesia Derek de la 1.0.10 (simulation)")?;
    }
    Ok(removed)
}

#[tauri::command]
pub fn asset_delete(app: tauri::AppHandle, kind: String, id: String) -> AppResult<()> {
    match kind.as_str() {
        "tts" => {
            let v = TTS_VOICES
                .iter()
                .find(|v| v.id == id)
                .ok_or_else(|| AppError::Internal("unknown".into()))?;
            let dir = tts_download_dir(&app)?;
            // Voix chargée par le worker Piper : on le libère d'abord (comme Parakeet).
            super::tts::release_worker(v.id);
            // Le modèle d'abord : s'il est ouvert, rien n'est effacé.
            let onnx = remove_path(&dir.join(format!("{}.onnx", v.id)))?;
            let json = remove_path(&dir.join(format!("{}.onnx.json", v.id)))?;
            let _ = remove_path(&voice_version_path(&dir, v.id));
            if !onnx && !json {
                return Err(AppError::Internal("not_downloaded".into()));
            }
            super::tts::clear_voice_cache(&app, v.id);
            Ok(())
        }
        "stt" => {
            let m = STT_MODELS
                .iter()
                .find(|m| m.lang == id)
                .ok_or_else(|| AppError::Internal("unknown".into()))?;
            if !remove_path(&stt_download_dir(&app)?.join(m.lang))? {
                return Err(AppError::Internal("not_downloaded".into()));
            }
            Ok(())
        }
        "piperpack" => {
            let p = PIPER_PACKS
                .iter()
                .find(|p| p.voice == id)
                .ok_or_else(|| AppError::Internal("unknown".into()))?;
            if !remove_path(&super::tts::piper_pack_root(&app)?.join(p.voice))? {
                return Err(AppError::Internal("not_downloaded".into()));
            }
            Ok(())
        }
        "asr" if id == PARAKEET_ID => {
            // Le modèle chargé garde ses fichiers ouverts : on le libère d'abord.
            super::stt_parakeet::unload();
            if !remove_path(&super::stt_parakeet::model_path(&app)?)? {
                return Err(AppError::Internal("not_downloaded".into()));
            }
            Ok(())
        }
        _ => Err(AppError::Internal("unknown".into())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Audit 6.5 : chaque archive téléchargée par l'app porte une somme SHA-256 complète.
    #[test]
    fn every_download_has_a_full_sha256() {
        let ok = |h: &str| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase());
        assert!(STT_MODELS.iter().all(|m| ok(m.sha256) && m.size > 0));
        assert!(TTS_VOICES.iter().all(|v| ok(v.sha256) && v.size > 0));
        assert!(PIPER_PACKS.iter().all(|p| ok(p.sha256) && p.size > 0 && p.version > 0));
        assert!(PARAKEET_FILES.iter().all(|f| ok(f.2) && f.1 > 0));
    }

    /// Le plafond n'arrête jamais un fichier du catalogue, même si sa taille affichée est fausse.
    #[test]
    fn download_caps_are_wide() {
        assert_eq!(download_cap(0), 16 * 1024 * 1024);
        assert!(download_cap(652_184_281) > 1_300_000_000);
        assert_eq!(download_cap(u64::MAX), u64::MAX);
        let mut sizes = TTS_VOICES.iter().map(|v| v.size).chain(PIPER_PACKS.iter().map(|p| p.size)).chain(STT_MODELS.iter().map(|m| m.size));
        assert!(sizes.all(|s| download_cap(s) >= 2 * s));
    }

    #[test]
    fn piper_packs_are_for_default_voices() {
        for p in PIPER_PACKS {
            let v = TTS_VOICES.iter().find(|v| v.id == p.voice).expect("voix du catalogue");
            assert_eq!(v.id, default_voice_id(v.lang), "{} : voix par défaut seulement", p.voice);
            assert!(piper_pack_url(p).ends_with(&format!("piper-pack-{}-v{}.zip", p.voice, p.version)));
        }
    }

    #[test]
    fn strips_only_multi_codepoint_phonemes() {
        let src = r#"{"phoneme_id_map":{"a":[14],"ɪ":[74],"aɪ":[161],"oʊ":[165]},"num_speakers":1}"#;
        let out = strip_multi_codepoint_phonemes(src).unwrap().expect("corrigé");
        let v: serde_json::Value = serde_json::from_str(&out).unwrap();
        let map = v["phoneme_id_map"].as_object().unwrap();
        assert_eq!(map.len(), 2);
        assert!(map.contains_key("a") && map.contains_key("ɪ"));
        assert_eq!(v["num_speakers"], 1);
    }

    #[test]
    fn leaves_classic_voices_untouched() {
        let src = r#"{"phoneme_id_map":{"a":[14],"ɪ":[74]}}"#;
        assert!(strip_multi_codepoint_phonemes(src).unwrap().is_none());
    }

    #[test]
    fn pack_update_only_when_older() {
        assert_eq!(pack_update(None, 2), 0, "pas installé : rien à mettre à jour");
        assert_eq!(pack_update(Some(1), 2), 2);
        assert_eq!(pack_update(Some(2), 2), 0);
        assert_eq!(pack_update(Some(3), 2), 0, "paquet plus récent que l'app");
    }

    #[test]
    fn version_defaults_to_one() {
        assert_eq!(parse_version(None), 1, "paquet d'avant le suivi");
        assert_eq!(parse_version(Some("2\n")), 2);
        assert_eq!(parse_version(Some("0")), 1);
        assert_eq!(parse_version(Some("abc")), 1);
    }

    #[test]
    fn only_catalog_voices_survive_cleanup() {
        assert!(!is_legacy_voice_file("fr_FR-derek.version"));
        assert!(is_legacy_voice_file("fr_FR-upmc-medium.version"));
        assert!(!is_legacy_voice_file("fr_FR-derek.onnx"));
        assert!(!is_legacy_voice_file("pt_PT-derek.onnx.json"));
        assert!(is_legacy_voice_file("fr_FR-upmc-medium.onnx"), "voix Piper d'origine");
        assert!(is_legacy_voice_file("fr.onnx.json"));
        assert!(is_legacy_voice_file("en_US-derek-essai.onnx"), "voix d'essai");
        assert!(is_legacy_voice_file("it_IT-riccardo-x_low.part"));
        assert!(!is_legacy_voice_file("notes.txt"), "autre fichier : laissé");
    }

    #[test]
    fn phrases_of_retired_voices_are_removed() {
        let root = std::env::temp_dir().join(format!("lmu-legacy-dirs-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for d in ["fr_FR-derek", "fr_FR-upmc-medium", "en_US-derek-essai"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
            std::fs::write(root.join(d).join("a.wav"), b"x").unwrap();
        }
        std::fs::write(root.join("notes.txt"), b"x").unwrap();
        assert_eq!(remove_legacy_voice_dirs(&root), 2);
        assert!(root.join("fr_FR-derek").join("a.wav").is_file(), "voix du catalogue gardée");
        assert!(!root.join("fr_FR-upmc-medium").exists());
        assert!(!root.join("en_US-derek-essai").exists());
        assert!(root.join("notes.txt").is_file(), "fichier à plat : laissé");
        assert_eq!(remove_legacy_voice_dirs(&root.join("absent")), 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn voices_are_published_on_the_site() {
        for v in TTS_VOICES {
            assert_ne!(v.sha256, "0".repeat(64), "{} : empreinte à relever", v.id);
            assert!(v.size > 0 && v.version > 0, "{}", v.id);
            assert!(voice_url(v, "onnx").starts_with("https://lmu.cparfait.ovh/packs/voice-"));
        }
    }

    #[test]
    fn catalog_has_one_default_per_language() {
        assert_eq!(default_voice_id("fr"), "fr_FR-derek");
        for lang in ["fr", "en", "es", "de", "it", "pt"] {
            assert_eq!(TTS_VOICES.iter().filter(|v| v.lang == lang && v.id == default_voice_id(lang)).count(), 1, "{lang}");
        }
        let ids: HashSet<_> = TTS_VOICES.iter().map(|v| v.id).collect();
        assert_eq!(ids.len(), TTS_VOICES.len(), "ids uniques");
    }

    /// D-85 : une voix pas encore en ligne parle, survit au nettoyage, et n'a pas de doublon publié.
    #[test]
    fn unpublished_voices_speak_but_are_not_offered() {
        for (id, lang, _) in UNPUBLISHED_VOICES {
            assert!(is_catalog_voice(id, lang), "{id}");
            assert!(!is_catalog_voice(id, "fr"), "{id} : autre langue");
            assert!(!is_legacy_voice_file(&format!("{id}.onnx")), "{id}");
            assert!(!TTS_VOICES.iter().any(|v| v.id == *id), "{id} : en ligne, à retirer d'ici");
        }
        for lang in ["ru", "pl", "nl"] {
            assert!(is_catalog_voice(default_voice_id(lang), lang), "{lang}");
        }
    }
}

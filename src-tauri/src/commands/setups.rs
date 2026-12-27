//! Garage — gestion des configurations de voiture (.svm).
//!
//! Repris de la V2 (exception à la règle « V1 = source de vérité » : la V2 est
//! plus aboutie pour le garage). Adapté au schéma V3 **mono-profil** : la table
//! `setups` n'a plus de colonne `profile_id`.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::{get_conn, DbState};
use crate::error::AppError;

// ─── Sûreté des écritures `.svm` ─────────────────────────────────────────────
//
// Un `.svm` est un fichier du JOUEUR, souvent le fruit de plusieurs heures de
// mise au point, et il vit dans le dossier du jeu. Trois règles s'appliquent
// donc à toute écriture :
//   1. jamais d'écriture en place (un plantage laisserait un fichier tronqué) ;
//   2. jamais de chemin construit à partir d'une saisie non validée ;
//   3. jamais d'écrasement silencieux d'un fichier existant à la création.

/// Caractères interdits dans un nom de fichier/dossier Windows.
const FORBIDDEN_NAME_CHARS: [char; 9] = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];

/// Noms de périphériques réservés par Windows (un fichier ainsi nommé est
/// ininscriptible et peut bloquer l'explorateur).
const RESERVED_NAMES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Clé de config « Noms de fichiers compatibles avec le jeu » (`"0"` = désactivé).
pub const CONFIG_ASCII_NAMES: &str = "setup_ascii_names";

/// Nom de fichier en ASCII : lettres accentuées sans accent (« é » → « e »,
/// « œ » → « oe »), point médian et tirets typographiques en « - », apostrophe
/// courbe en « ' », tout autre caractère non ASCII retiré. Relevé chez un outil
/// du marché (non vérifié chez nous) : LMU n'affiche pas dans la liste du garage
/// un `.svm` dont le nom contient un « · » ou des accents.
pub fn ascii_file_name(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for c in name.chars() {
        if c.is_ascii() {
            out.push(c);
            continue;
        }
        let r: &str = match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => "a",
            'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' | 'Ā' | 'Ă' | 'Ą' => "A",
            'ç' | 'ć' | 'č' => "c",
            'Ç' | 'Ć' | 'Č' => "C",
            'ď' | 'đ' => "d",
            'Ď' | 'Đ' => "D",
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' | 'ě' => "e",
            'È' | 'É' | 'Ê' | 'Ë' | 'Ē' | 'Ė' | 'Ę' | 'Ě' => "E",
            'ğ' => "g",
            'Ğ' => "G",
            'ì' | 'í' | 'î' | 'ï' | 'ī' | 'į' | 'ı' => "i",
            'Ì' | 'Í' | 'Î' | 'Ï' | 'Ī' | 'Į' | 'İ' => "I",
            'ł' | 'ľ' | 'ĺ' => "l",
            'Ł' | 'Ľ' | 'Ĺ' => "L",
            'ñ' | 'ń' | 'ň' => "n",
            'Ñ' | 'Ń' | 'Ň' => "N",
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => "o",
            'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' | 'Ø' | 'Ō' | 'Ő' => "O",
            'ŕ' | 'ř' => "r",
            'Ŕ' | 'Ř' => "R",
            'ś' | 'š' | 'ş' | 'ș' => "s",
            'Ś' | 'Š' | 'Ş' | 'Ș' => "S",
            'ť' | 'ţ' | 'ț' => "t",
            'Ť' | 'Ţ' | 'Ț' => "T",
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' | 'ų' => "u",
            'Ù' | 'Ú' | 'Û' | 'Ü' | 'Ū' | 'Ů' | 'Ű' | 'Ų' => "U",
            'ý' | 'ÿ' => "y",
            'Ý' | 'Ÿ' => "Y",
            'ź' | 'ż' | 'ž' => "z",
            'Ź' | 'Ż' | 'Ž' => "Z",
            'æ' => "ae",
            'Æ' => "AE",
            'œ' => "oe",
            'Œ' => "OE",
            'ß' => "ss",
            '·' | '–' | '—' | '‐' | '‑' | '−' => "-",
            '’' | '‘' | '´' | '`' => "'",
            _ => " ",
        };
        out.push_str(r);
    }
    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        "Setup".to_string()
    } else {
        collapsed
    }
}

/// Le nom de fichier à écrire : en ASCII si le réglage est actif (défaut).
pub(crate) fn game_file_name(db: &DbState, name: &str) -> String {
    let on = crate::db::config_get(db, CONFIG_ASCII_NAMES).ok().flatten().as_deref() != Some("0");
    if on {
        ascii_file_name(name)
    } else {
        name.to_string()
    }
}

/// Valide un **composant** de chemin saisi dans l'interface (nom de setup, nom
/// de circuit) avant de le joindre à un dossier.
///
/// Sans cette validation, `Path::join` acceptait `..\..\Bureau\x` (remontée hors
/// du dossier Settings) et même un chemin absolu — auquel cas `join` **remplace**
/// entièrement le chemin de base et le `.svm` était écrit n'importe où sur le
/// disque. Renvoie le nom nettoyé (espaces de bord retirés).
fn sanitize_component(raw: &str, what: &str) -> Result<String, AppError> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::Unsupported(format!("{what} : le nom est vide.")));
    }
    if name.len() > 120 {
        return Err(AppError::Unsupported(format!(
            "{what} : le nom est trop long (120 caractères maximum)."
        )));
    }
    if name == "." || name == ".." || name.contains("..") {
        return Err(AppError::Unsupported(format!(
            "{what} : « {name} » n'est pas un nom valide."
        )));
    }
    if name
        .chars()
        .any(|c| FORBIDDEN_NAME_CHARS.contains(&c) || c.is_control())
    {
        return Err(AppError::Unsupported(format!(
            "{what} : caractères interdits. Évite / \\ : * ? \" < > |"
        )));
    }
    // Windows refuse aussi les noms se terminant par un point ou une espace.
    if name.ends_with('.') || name.ends_with(' ') {
        return Err(AppError::Unsupported(format!(
            "{what} : le nom ne peut pas se terminer par un point ou une espace."
        )));
    }
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    if RESERVED_NAMES.contains(&stem.as_str()) {
        return Err(AppError::Unsupported(format!(
            "{what} : « {name} » est un nom réservé par Windows."
        )));
    }
    Ok(name.to_string())
}

/// Écrit un fichier de façon **atomique**, en conservant une sauvegarde.
///
/// Séquence : écriture d'un fichier temporaire voisin → `sync_all` (les octets
/// sont sur le disque, pas seulement dans le cache) → copie de l'original en
/// `.bak` → `rename` (opération atomique sur NTFS : le fichier cible est soit
/// l'ancien, soit le nouveau, jamais un mélange des deux).
///
/// Auparavant un simple `fs::write` écrasait le fichier en place : une coupure
/// de courant, un plantage ou un antivirus au mauvais moment laissait un `.svm`
/// tronqué que le jeu refusait de charger, sans aucune copie de secours.
///
/// `keep_backup` : vrai pour les setups du joueur (on garde un `.bak`), faux
/// pour un export vers un dossier choisi par l'utilisateur (où un `.bak`
/// surprise n'aurait rien à faire).
fn write_svm_atomic(path: &Path, content: &str, keep_backup: bool) -> Result<(), AppError> {
    use std::io::Write;

    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| AppError::Unsupported("Chemin de setup invalide.".to_string()))?;
    let tmp = path.with_file_name(format!(".{file_name}.tmp"));
    let bytes = svm_bytes_for(path, content);

    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(&bytes)?;
        f.sync_all()?;
    }

    // Sauvegarde de l'original : dernier filet si l'écriture était une erreur.
    if keep_backup && path.is_file() {
        let bak = path.with_file_name(format!("{file_name}.bak"));
        if let Err(e) = fs::copy(path, &bak) {
            crate::app_warn!("[setups] copie {} non faite : {e}", bak.display());
        }
    }

    if let Err(e) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(AppError::Io(e));
    }
    Ok(())
}

/// Crée un **nouveau** fichier `.svm` : échoue si le chemin existe déjà.
///
/// `create_new` est atomique au niveau du système : impossible d'écraser le
/// setup d'un homonyme entre le test d'existence et l'écriture. Auparavant une
/// duplication vers un nom déjà pris détruisait le setup existant sans un mot.
pub(crate) fn write_svm_new(path: &Path, content: &str) -> Result<(), AppError> {
    write_svm_new_like(path, content, None)
}

/// Comme `write_svm_new`, en reprenant l'encodage et les fins de ligne de `like`
/// (copie d'un setup du jeu : Windows-1252 et CRLF restent tels quels).
pub(crate) fn write_svm_new_like(path: &Path, content: &str, like: Option<&Path>) -> Result<(), AppError> {
    use std::io::Write;

    let bytes = match like {
        Some(src) => svm_bytes_for(src, content),
        None => content.as_bytes().to_vec(),
    };
    match fs::OpenOptions::new().write(true).create_new(true).open(path) {
        Ok(mut f) => {
            f.write_all(&bytes)?;
            f.sync_all()?;
            Ok(())
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            Err(AppError::Unsupported(format!(
                "Un setup nommé « {} » existe déjà à cet endroit. Choisis un autre nom.",
                path.file_name().and_then(|s| s.to_str()).unwrap_or("?")
            )))
        }
        Err(e) => Err(AppError::Io(e)),
    }
}

// ─── Encodage des `.svm` (UTF-8 ou Windows-1252) ─────────────────────────────

/// Caractères Windows-1252 des octets 0x80..=0x9F (les autres octets ≥ 0xA0
/// coïncident avec Latin-1). Les 5 positions non définies restent des
/// caractères de contrôle C1, ce qui garantit un aller-retour sans perte.
const CP1252_HIGH: [char; 32] = [
    '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8D}', 'Ž', '\u{8F}',
    '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9D}', 'ž', 'Ÿ',
];

/// Décode un `.svm` : UTF-8 s'il est valide, sinon Windows-1252. Avant, un
/// décodage UTF-8 « avec remplacement » transformait chaque accent Windows-1252
/// en `�`, définitivement à la réécriture suivante. Renvoie aussi vrai si le
/// fichier était en Windows-1252.
pub(crate) fn decode_svm_bytes(bytes: &[u8]) -> (String, bool) {
    match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_string(), false),
        Err(_) => (
            bytes
                .iter()
                .map(|&b| {
                    if (0x80..=0x9F).contains(&b) {
                        CP1252_HIGH[(b - 0x80) as usize]
                    } else {
                        b as char
                    }
                })
                .collect(),
            true,
        ),
    }
}

/// Encode en Windows-1252 (caractère non représentable → `?`).
fn encode_cp1252(s: &str) -> Vec<u8> {
    s.chars()
        .map(|c| {
            let u = c as u32;
            if u < 0x80 || (0xA0..=0xFF).contains(&u) {
                u as u8
            } else if let Some(i) = CP1252_HIGH.iter().position(|&h| h == c) {
                0x80 + i as u8
            } else {
                b'?'
            }
        })
        .collect()
}

/// Octets à écrire pour `path` : on conserve l'encodage du fichier existant
/// (Windows-1252 s'il n'est pas de l'UTF-8 valide), UTF-8 sinon.
fn svm_bytes_for(path: &Path, content: &str) -> Vec<u8> {
    let raw = fs::read(path).ok();
    let was_cp1252 = raw.as_deref().map(|b| decode_svm_bytes(b).1).unwrap_or(false);
    // Fins de ligne du fichier existant : le jeu écrit en CRLF, on ne le convertit pas.
    let crlf = raw.as_deref().map(|b| b.windows(2).any(|w| w == b"\r\n")).unwrap_or(false);
    let text = if crlf && !content.contains("\r\n") {
        std::borrow::Cow::Owned(content.replace('\n', "\r\n"))
    } else {
        std::borrow::Cow::Borrowed(content)
    };
    if was_cp1252 {
        encode_cp1252(&text)
    } else {
        text.as_bytes().to_vec()
    }
}

/// Relit le `.svm` **sur le disque** et le parse, avec repli sur l'instantané
/// stocké en base si le fichier a disparu.
///
/// `content_json` est une photo prise au dernier scan du dossier. Si le joueur a
/// modifié son setup **dans le jeu** depuis, repartir de cette photo pour
/// réécrire le fichier effaçait silencieusement tous les réglages faits en jeu
/// (il suffisait d'ajouter une note dans l'application pour les perdre). On
/// repart donc toujours de l'état réel du fichier.
///
/// Fichier présent mais illisible (verrouillé, droits) ou sans aucune section (vide, tronqué) :
/// erreur. Se rabattre sur la base ferait réécrire d'anciens réglages par-dessus le fichier.
fn load_svm_from_disk(svm_path: &str, fallback_json: Option<&str>) -> Result<SvmFile, AppError> {
    match fs::read(svm_path) {
        Ok(raw) => {
            let svm = parse_svm(&decode_svm_bytes(&raw).0)?;
            if svm.sections.is_empty() {
                return Err(AppError::Parse(format!(
                    "Fichier de setup vide ou abîmé, rien n'a été modifié : {svm_path}"
                )));
            }
            return Ok(svm);
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => {
            return Err(AppError::Unsupported(format!(
                "Fichier de setup illisible pour l'instant, rien n'a été modifié : {svm_path} ({e})"
            )));
        }
    }
    let json = fallback_json.ok_or_else(|| {
        AppError::NotFound(format!("Fichier de setup introuvable : {svm_path}"))
    })?;
    serde_json::from_str(json).map_err(|e| AppError::Parse(format!("deserialize svm: {e}")))
}

// ─── Types partagés ──────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SvmHeader {
    pub vehicle_class: String,
    pub upgrade_setting: String,
    pub veh_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SvmSection {
    pub name: String,
    pub params: Vec<SvmParam>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SvmParam {
    pub key: String,
    pub value: String,
    pub comment: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SvmFile {
    pub header: SvmHeader,
    pub sections: Vec<SvmSection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupEntry {
    pub id: i64,
    pub car: String,
    pub circuit: String,
    pub name: String,
    pub svm_path: String,
    pub updated_at: String,
    /// Type de setup (Course / Qualif / Autres). Métadonnée stockée en base.
    pub setup_type: String,
    /// `sessions.id` de la session de référence (best lap lié au setup, V1).
    /// `None` si aucune session liée.
    pub linked_session_id: Option<i64>,
    /// Origine : `"game"` (sur disque, lecture seule) ou `"app"` (créé via V3).
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_json: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupGroup {
    pub car: String,
    pub car_class: String,
    pub tracks: Vec<SetupTrack>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupTrack {
    pub name: String,
    pub setups: Vec<SetupSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupSummary {
    pub id: i64,
    pub name: String,
    pub svm_path: String,
    pub updated_at: String,
    pub setup_type: String,
    /// Origine : `"game"` ou `"app"` (cf. `SetupEntry.source`).
    pub source: String,
    /// `sessions.id` de la session liée (best lap de référence). `None` si aucune.
    pub linked_session_id: Option<i64>,
    /// `sessions.best_lap` de la session liée (en secondes). `None` si non lié.
    pub best_lap: Option<f64>,
}

// ─── Parser SVM ──────────────────────────────────────────────────────────────

pub fn parse_svm(content: &str) -> Result<SvmFile, AppError> {
    let mut header_vehicle_class = String::new();
    let mut header_upgrade = String::new();
    let mut header_veh: Option<String> = None;
    let mut sections: Vec<SvmSection> = Vec::new();
    let mut current_section: Option<SvmSection> = None;

    for line in content.lines() {
        let trimmed = line.trim();

        if trimmed.is_empty() {
            continue;
        }

        if trimmed.starts_with("VehicleClassSetting=") {
            header_vehicle_class = trimmed
                .strip_prefix("VehicleClassSetting=")
                .unwrap_or("")
                .trim_matches('"')
                .to_string();
            continue;
        }

        if trimmed.starts_with("UpgradeSetting=") {
            header_upgrade = trimmed
                .strip_prefix("UpgradeSetting=")
                .unwrap_or("")
                .to_string();
            continue;
        }

        if trimmed.starts_with("//VEH=") {
            header_veh = Some(
                trimmed
                    .strip_prefix("//VEH=")
                    .unwrap_or("")
                    .to_string(),
            );
            continue;
        }

        if trimmed.starts_with("//") {
            continue;
        }

        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if let Some(sec) = current_section.take() {
                sections.push(sec);
            }
            let name = trimmed
                .trim_start_matches('[')
                .trim_end_matches(']')
                .to_string();
            current_section = Some(SvmSection {
                name,
                params: Vec::new(),
            });
            continue;
        }

        if let Some(ref mut sec) = current_section {
            if let Some((key, rest)) = trimmed.split_once('=') {
                let (value, comment) = if let Some((val, cmt)) = rest.split_once("//") {
                    (val.to_string(), Some(cmt.to_string()))
                } else {
                    (rest.to_string(), None)
                };
                sec.params.push(SvmParam {
                    key: key.trim().to_string(),
                    value: value.trim().to_string(),
                    comment,
                });
            }
        }
    }

    if let Some(sec) = current_section.take() {
        sections.push(sec);
    }

    Ok(SvmFile {
        header: SvmHeader {
            vehicle_class: header_vehicle_class,
            upgrade_setting: header_upgrade,
            veh_path: header_veh,
        },
        sections,
    })
}

pub fn write_svm(file: &SvmFile) -> String {
    let mut out = String::new();

    out.push_str(&format!(
        "VehicleClassSetting=\"{}\"\n",
        file.header.vehicle_class
    ));
    out.push_str(&format!(
        "UpgradeSetting={}\n",
        file.header.upgrade_setting
    ));
    if let Some(ref veh) = file.header.veh_path {
        out.push_str(&format!("//VEH={}\n", veh));
    }
    out.push_str("//Note: settings commented out if using the default\n\n");

    for section in &file.sections {
        out.push_str(&format!("[{}]\n", section.name));
        for param in &section.params {
            if let Some(ref comment) = param.comment {
                out.push_str(&format!("{}={}//{}\n", param.key, param.value, comment));
            } else {
                out.push_str(&format!("{}={}\n", param.key, param.value));
            }
        }
        out.push('\n');
    }

    out
}

pub(crate) fn extract_car_class(vehicle_class: &str) -> String {
    if crate::models::is_innovative_class(vehicle_class) {
        return "Innovative".to_string();
    }
    let lower = vehicle_class.to_lowercase();
    if lower.contains("hypercar") || lower.contains("hybrid") {
        return "Hypercar".to_string();
    }
    if lower.contains("lmp3") {
        return "LMP3".to_string();
    }
    if lower.contains("gte") {
        return "GTE".to_string();
    }
    if lower.contains("gt3") || lower.contains("lmgt3") {
        return "GT3".to_string();
    }
    if lower.contains("lmp2") {
        if lower.contains("elms") {
            return "LMP2_ELMS".to_string();
        }
        return "LMP2_WEC".to_string();
    }
    "Unknown".to_string()
}

/// Indique si un jeton du `VehicleClassSetting` est du « bruit » : nom de
/// classe ou code de série/année (l'ordre des jetons varie selon les fichiers).
fn is_class_noise(token: &str) -> bool {
    let low = token.to_lowercase();
    if matches!(
        low.as_str(),
        "hypercar" | "lmh" | "lmdh" | "gt3" | "gte" | "lmgt3" | "lmp1"
            | "lmp2" | "lmp3" | "wec" | "elms" | "nascar" | "g56" | "innovative"
    ) {
        return true;
    }
    // Codes de série : « wec2025 », « elms2024 »…
    for prefix in ["wec", "elms"] {
        if let Some(rest) = low.strip_prefix(prefix) {
            if !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()) {
                return true;
            }
        }
    }
    false
}

/// Extrait le nom de la voiture depuis le `VehicleClassSetting`.
///
/// Ce champ mélange voiture, classe et code de série dans un ordre variable
/// (ex. `"ELMS2025 GT3 Mercedes_AMG_GT3"`, `"BMW_M4_LMGT3 GT3 WEC2024"`). On
/// retire les jetons « bruit » et on normalise les `_` pour ne garder que la
/// voiture — sinon le garage affiche des groupes erronés et bien trop nombreux.
pub(crate) fn extract_car_name(vehicle_class: &str) -> String {
    let normalized = vehicle_class.replace('_', " ");
    let kept: Vec<&str> = normalized
        .split_whitespace()
        .filter(|tok| !is_class_noise(tok))
        .collect();
    if kept.is_empty() {
        return "Unknown".to_string();
    }
    kept.join(" ")
}

// ─── Dossiers de circuits du jeu ─────────────────────────────────────────────

/// Dossiers de circuits du jeu (`Settings/<circuit>`), même sans setup dedans : le jeu en
/// crée un au premier passage sur un circuit (« Circuit De Barcelona », « Paulricard »…).
/// « Showroom » n'est pas un circuit ; un dossier vide non plus (le jeu y met au moins sa
/// sauvegarde auto : un vide vient d'un autre outil, ex. « COTA » au lieu de « Circuit Of The
/// Americas »). Dossier `Settings` absent = liste vide (jeu pas encore lancé, chemin à régler).
#[tauri::command]
pub fn list_track_folders(lmu_path: String) -> Vec<String> {
    let settings_dir = PathBuf::from(lmu_path).join("UserData").join("player").join("Settings");
    let mut out: Vec<String> = fs::read_dir(&settings_dir)
        .map(|it| {
            it.filter_map(|e| e.ok())
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .filter(|e| fs::read_dir(e.path()).map(|mut d| d.next().is_some()).unwrap_or(false))
                .filter_map(|e| e.file_name().to_str().map(str::to_string))
                .filter(|n| !n.eq_ignore_ascii_case("showroom"))
                .collect()
        })
        .unwrap_or_default();
    out.sort_by_key(|n| n.to_lowercase());
    out
}

// ─── Scan dossier Settings ───────────────────────────────────────────────────

/// Un setup `.svm` lu sur le disque, prêt à être inséré en base.
struct ScannedSetup {
    car: String,
    car_class: String,
    circuit: String,
    file_name: String,
    svm_path: String,
    content_json: String,
    updated_at: String,
}

#[tauri::command]
pub async fn scan_setups(lmu_path: String, app: tauri::AppHandle) -> Result<Vec<SetupGroup>, AppError> {
    // Hors du thread principal : le parcours de tous les `.svm` y figeait la fenêtre.
    super::indexer::run_blocking(move || {
        use tauri::Manager;
        scan_setups_in(&lmu_path, &app.state::<DbState>())
    })
    .await
}

/// Corps de `scan_setups`, testable sans état Tauri.
pub(crate) fn scan_setups_in(lmu_path: &str, db: &DbState) -> Result<Vec<SetupGroup>, AppError> {
    let settings_dir = PathBuf::from(lmu_path)
        .join("UserData")
        .join("player")
        .join("Settings");

    if !settings_dir.is_dir() {
        return Err(AppError::NotFound(format!(
            "Dossier Settings introuvable: {}",
            settings_dir.display()
        )));
    }

    // 1) Parcours du disque — aucun accès base ici.
    let mut scanned: Vec<ScannedSetup> = Vec::new();
    // Fichiers présents mais illisibles pendant ce passage (verrou du jeu, écriture
    // en cours, droits) : leur ligne en base est gardée telle quelle. Seul un
    // fichier ABSENT du disque fait retirer sa ligne.
    let mut unreadable: std::collections::HashSet<String> = std::collections::HashSet::new();

    for circuit_entry in fs::read_dir(&settings_dir).map_err(|e| AppError::Io(e))? {
        let circuit_entry = circuit_entry.map_err(|e| AppError::Io(e))?;
        if !circuit_entry.file_type().map_err(|e| AppError::Io(e))?.is_dir() {
            continue;
        }

        let circuit_name = circuit_entry.file_name().to_string_lossy().to_string();
        let circuit_path = circuit_entry.path();

        for svm_entry in fs::read_dir(&circuit_path).map_err(|e| AppError::Io(e))? {
            let svm_entry = svm_entry.map_err(|e| AppError::Io(e))?;
            let file_name = svm_entry.file_name();
            let file_name_str = file_name.to_string_lossy().to_string();

            if !file_name_str.to_lowercase().ends_with(".svm") {
                continue;
            }

            let svm_path = svm_entry.path();

            // Les `.svm` du jeu peuvent être encodés en Windows-1252 : décodés
            // comme tels (accents conservés) quand ce n'est pas de l'UTF-8.
            let mut skip = || {
                unreadable.insert(svm_path.to_string_lossy().to_string());
            };
            let bytes = match fs::read(&svm_path) {
                Ok(b) => b,
                Err(_) => {
                    skip();
                    continue;
                }
            };
            let (mut content, _) = decode_svm_bytes(&bytes);
            if let Some(clean) = clean_arrow_notes(&svm_path, &content) {
                content = clean;
            }
            // Sans aucune section (vide, écriture en cours) : illisible aussi, sinon la
            // dernière bonne lecture en base serait remplacée par du vide.
            let parsed = match parse_svm(&content) {
                Ok(p) if !p.sections.is_empty() => p,
                _ => {
                    skip();
                    continue;
                }
            };

            // Une date illisible sur UN fichier n'annule pas tout le scan.
            let modified = match fs::metadata(&svm_path).and_then(|m| m.modified()) {
                Ok(m) => m,
                Err(_) => {
                    skip();
                    continue;
                }
            };
            let datetime: chrono::DateTime<chrono::Local> = modified.into();

            scanned.push(ScannedSetup {
                car: extract_car_name(&parsed.header.vehicle_class),
                car_class: extract_car_class(&parsed.header.vehicle_class),
                circuit: circuit_name.clone(),
                file_name: file_name_str,
                svm_path: svm_path.to_string_lossy().to_string(),
                content_json: serde_json::to_string(&parsed)
                    .map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?,
                updated_at: datetime.format("%Y-%m-%d %H:%M:%S").to_string(),
            });
        }
    }

    // Lu avant de prendre le verrou : `config_get` le prend aussi.
    let tracking = super::lmu_rest::setup_tracking_from_config(
        crate::db::config_get(&db, super::lmu_rest::CONFIG_SETUP_TRACKING)
            .ok()
            .flatten()
            .as_deref(),
    );

    // 2) Écriture en base dans UNE transaction (atomique) — le verrou est tenu
    //    pendant toute l'opération : deux scans concurrents se sérialisent et
    //    `list_setups` ne voit jamais d'état partiel (DELETE sans les INSERT).
    let mut conn = get_conn(&db)?;

    // Setup reconnu en piste : un setup sans session de référence reçoit la
    // meilleure session roulée avec lui (jamais un lien déjà posé ni retiré par
    // le pilote), sauf réglage coupé. Avant la lecture des métadonnées
    // ci-dessous, qui le reportent au rescan.
    if tracking {
        let _ = super::setup_usage::autolink(&conn);
    }

    // Lignes existantes, par chemin `.svm` : le rescan les MET À JOUR en place
    // au lieu de vider la table. L'identifiant d'un setup reste donc stable
    // (URL de détail ouverte, édition en cours) et ses métadonnées propres à la
    // base (`setup_type`, `linked_session_id` et sa clé stable, `source`)
    // restent dans la ligne. En cas de doublon historique sur un même chemin,
    // la ligne la plus ancienne est gardée.
    type SavedMeta = (i64, String, Option<i64>, String); // (id, setup_type, linked, source)
    let mut existing_meta: std::collections::HashMap<String, SavedMeta> =
        std::collections::HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, svm_path, setup_type, linked_session_id, source
                 FROM setups ORDER BY id",
            )
            .map_err(|e| AppError::Database(format!("scan_setups meta: {e}")))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                    r.get::<_, String>(4)?,
                ))
            })
            .map_err(|e| AppError::Database(format!("scan_setups meta: {e}")))?;
        for row in rows {
            let (id, path, ty, linked, src) =
                row.map_err(|e| AppError::Database(format!("scan_setups meta: {e}")))?;
            existing_meta.entry(path).or_insert((id, ty, linked, src));
        }
    }

    let tx = conn
        .transaction()
        .map_err(|e| AppError::Database(format!("scan_setups tx: {e}")))?;

    // Retirer uniquement les setups disparus du disque (et les doublons).
    {
        let kept: std::collections::HashSet<i64> = scanned
            .iter()
            .map(|s| &s.svm_path)
            .chain(unreadable.iter())
            .filter_map(|path| existing_meta.get(path).map(|m| m.0))
            .collect();
        let all_ids: Vec<i64> = {
            let mut stmt = tx
                .prepare("SELECT id FROM setups")
                .map_err(|e| AppError::Database(format!("scan_setups ids: {e}")))?;
            let ids = stmt
                .query_map([], |r| r.get::<_, i64>(0))
                .map_err(|e| AppError::Database(format!("scan_setups ids: {e}")))?
                .filter_map(|r| r.ok())
                .collect();
            ids
        };
        for id in all_ids.into_iter().filter(|id| !kept.contains(id)) {
            tx.execute("DELETE FROM setups WHERE id = ?1", params![id])
                .map_err(|e| AppError::Database(format!("scan_setups delete gone: {e}")))?;
        }
    }

    // Clé (voiture, classe) : deux LMP2 (WEC et ELMS) portent le même nom de
    // voiture sans être la même voiture ; une clé par nom seul affichait la
    // classe du premier fichier scanné pour les deux.
    let mut groups: BTreeMap<(String, String), SetupGroup> = BTreeMap::new();

    for s in &scanned {
        // `.svm` déjà en base : mise à jour du contenu, métadonnées conservées.
        // Nouveau fichier découvert sur disque : source = "game" par défaut
        // (créé in-game ou importé).
        let (setup_id, setup_type, linked_session_id, source) =
            match existing_meta.get(&s.svm_path).cloned() {
                Some((id, ty, linked, src)) => {
                    tx.execute(
                        "UPDATE setups SET car = ?1, circuit = ?2, name = ?3, content_json = ?4,
                                updated_at = ?5 WHERE id = ?6",
                        params![&s.car, &s.circuit, &s.file_name, &s.content_json, &s.updated_at, id],
                    )
                    .map_err(|e| AppError::Database(format!("scan_setups update: {e}")))?;
                    (id, ty, linked, src)
                }
                None => {
                    tx.execute(
                        "INSERT INTO setups (car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Autres', NULL, 'game')",
                        params![&s.car, &s.circuit, &s.file_name, &s.svm_path, &s.content_json, &s.updated_at],
                    )
                    .map_err(|e| AppError::Database(format!("scan_setups insert: {e}")))?;
                    (tx.last_insert_rowid(), "Autres".to_string(), None, "game".to_string())
                }
            };

        // best_lap de la session liée (None si aucune session ou session purgée).
        // `best_lap` est dans `results` (par pilote) — on prend la ligne joueur.
        let best_lap: Option<f64> = match linked_session_id {
            Some(sid) => tx
                .query_row(
                    "SELECT best_lap FROM results
                     WHERE session_id = ?1 AND is_player = 1 LIMIT 1",
                    params![sid],
                    |row| row.get::<_, Option<f64>>(0),
                )
                .unwrap_or(None),
            None => None,
        };

        let group = groups
            .entry((s.car.clone(), s.car_class.clone()))
            .or_insert_with(|| SetupGroup {
            car: s.car.clone(),
            car_class: s.car_class.clone(),
            tracks: Vec::new(),
        });

        let summary = SetupSummary {
            id: setup_id,
            name: s.file_name.clone(),
            svm_path: s.svm_path.clone(),
            updated_at: s.updated_at.clone(),
            setup_type,
            source,
            linked_session_id,
            best_lap,
        };

        if let Some(track) = group.tracks.iter_mut().find(|t| t.name == s.circuit) {
            track.setups.push(summary);
        } else {
            group.tracks.push(SetupTrack {
                name: s.circuit.clone(),
                setups: vec![summary],
            });
        }
    }

    tx.commit()
        .map_err(|e| AppError::Database(format!("scan_setups commit: {e}")))?;

    Ok(groups.into_values().collect())
}

// ─── Lecture setup ───────────────────────────────────────────────────────────

#[tauri::command]
pub fn get_setup(id: i64, db: State<'_, DbState>) -> Result<SetupEntry, AppError> {
    load_setup(&db, id)
}

/// Entrée en base, sans passer par l'état Tauri (aussi pour le partage communautaire).
pub(crate) fn load_setup(db: &DbState, id: i64) -> Result<SetupEntry, AppError> {
    let conn = get_conn(db)?;
    let row = conn
        .query_row(
            "SELECT id, car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source FROM setups WHERE id = ?1",
            params![id],
            |row| {
                Ok(SetupEntry {
                    id: row.get("id")?,
                    car: row.get("car")?,
                    circuit: row.get("circuit")?,
                    name: row.get("name")?,
                    svm_path: row.get("svm_path")?,
                    content_json: row.get("content_json")?,
                    updated_at: row.get("updated_at")?,
                    setup_type: row.get("setup_type")?,
                    linked_session_id: row.get("linked_session_id")?,
                    source: row.get("source")?,
                })
            },
        )
        .optional()
        .map_err(|e| AppError::Database(format!("get_setup: {e}")))?;

    row.ok_or_else(|| AppError::NotFound(format!("Setup {} non trouvé", id)))
}

#[tauri::command(async)]
pub fn get_setup_content(id: i64, db: State<'_, DbState>) -> Result<SvmFile, AppError> {
    let entry = get_setup(id, db)?;
    // Le fichier fait foi, pas l'instantané en base : si le joueur a retouché ce
    // setup dans le jeu depuis le dernier scan, la fiche et les crans calculés
    // dessus doivent partir de la version réellement sur le disque (sinon un
    // « +1 cran » peut écrire un cran de moins). Repli sur la base si le fichier
    // a disparu.
    load_svm_from_disk(&entry.svm_path, entry.content_json.as_deref())
}

// ─── Mise à jour setup ──────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct UpdateSetupPayload {
    pub id: i64,
    pub sections: Vec<SvmSection>,
}

/// Applique les réglages reçus au `.svm` relu du disque. Le texte après `//` est
/// ce que le garage affiche pour UN index, il suit donc la valeur :
///  - `comment` fourni : écrit tel quel (setup mixte : le texte de B avec l'index de B) ;
///  - `comment` `null` ou absent : gardé si la valeur ne change pas (il reste juste),
///    retiré si elle change (il serait faux). La ligne devient `Clé=Valeur`.
///
/// Un texte vide ou sur plusieurs lignes (il casserait le fichier) vaut « non fourni ».
///
/// Une valeur contenant un caractère de contrôle (saut de ligne surtout : il
/// ajouterait des lignes au `.svm`) est refusée, et rien n'est modifié.
fn apply_section_updates(svm: &mut SvmFile, updates: &[SvmSection]) -> Result<(), AppError> {
    for p in updates.iter().flat_map(|s| &s.params) {
        if p.value.chars().any(char::is_control) {
            return Err(AppError::Parse(format!("valeur invalide pour le réglage {}", p.key)));
        }
    }
    for updated_section in updates {
        if let Some(sec) = svm.sections.iter_mut().find(|s| s.name == updated_section.name) {
            for updated_param in &updated_section.params {
                if let Some(param) = sec.params.iter_mut().find(|p| p.key == updated_param.key) {
                    let text = updated_param
                        .comment
                        .as_deref()
                        .filter(|c| !c.trim().is_empty() && !c.contains(['\r', '\n']));
                    if let Some(text) = text {
                        param.comment = Some(text.to_string());
                    } else if param.value.trim() != updated_param.value.trim() {
                        param.comment = None;
                    }
                    param.value = updated_param.value.clone();
                }
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn update_setup(payload: UpdateSetupPayload, db: State<'_, DbState>) -> Result<(), AppError> {
    update_setup_in(&db, payload)
}

/// Corps de `update_setup`, sans l'état Tauri (testé sur un vrai fichier).
fn update_setup_in(db: &DbState, payload: UpdateSetupPayload) -> Result<(), AppError> {
    let entry = load_setup(db, payload.id)?;

    // Protection : on refuse d'écraser un `.svm` venu du jeu (source = "game").
    // L'utilisateur doit d'abord dupliquer le setup s'il veut le modifier.
    // Évite les corruptions de fichiers du jeu pendant que V3 mûrit.
    if entry.source == "game" {
        return Err(AppError::Unsupported(
            "Ce setup vient du jeu : duplique-le d'abord pour l'éditer.".to_string(),
        ));
    }

    // On repart du fichier RÉEL, pas de l'instantané en base : si le joueur a
    // retouché ce setup dans le jeu depuis le dernier scan, écrire l'instantané
    // écraserait ses réglages sans prévenir.
    let mut svm = load_svm_from_disk(&entry.svm_path, entry.content_json.as_deref())?;

    apply_section_updates(&mut svm, &payload.sections)?;

    let new_content = write_svm(&svm);

    write_svm_atomic(Path::new(&entry.svm_path), &new_content, true)?;

    let new_json = serde_json::to_string(&svm)
        .map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;

    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let conn = get_conn(db)?;
    conn.execute(
        "UPDATE setups SET content_json = ?1, updated_at = ?2 WHERE id = ?3",
        params![&new_json, &now, payload.id],
    )
    .map_err(|e| AppError::Database(format!("update_setup: {e}")))?;

    Ok(())
}

// ─── Duplication ─────────────────────────────────────────────────────────────

#[tauri::command]
pub fn duplicate_setup(
    id: i64,
    new_name: String,
    // Dossier circuit cible (`Settings/<circuit>`) ; absent = celui de l'original.
    circuit: Option<String>,
    db: State<'_, DbState>,
) -> Result<SetupEntry, AppError> {
    let entry = get_setup(id, db.clone())?;

    // Duplication = photo fidèle du setup **tel qu'il est sur le disque**.
    let svm = load_svm_from_disk(&entry.svm_path, entry.content_json.as_deref())?;

    // Le nom vient d'une saisie libre : il ne doit pas pouvoir sortir du dossier.
    let safe_name = sanitize_component(&game_file_name(&db, &new_name), "Nom du setup")?;
    let new_file_name = if safe_name.to_lowercase().ends_with(".svm") {
        safe_name
    } else {
        format!("{}.svm", safe_name)
    };

    let src_dir = Path::new(&entry.svm_path)
        .parent()
        .ok_or_else(|| AppError::Internal("Pas de dossier parent".to_string()))?;
    // Autre circuit : dossier frère sous `Settings`, validé comme à la création.
    let target_circuit = match circuit.as_deref().map(str::trim) {
        Some(c) if !c.is_empty() && !c.eq_ignore_ascii_case(&entry.circuit) => Some(sanitize_component(c, "Circuit")?),
        _ => None,
    };
    let svm_dir: PathBuf = match &target_circuit {
        Some(c) => {
            let settings_dir = src_dir
                .parent()
                .ok_or_else(|| AppError::Internal("Pas de dossier Settings".to_string()))?;
            let dir = settings_dir.join(c);
            fs::create_dir_all(&dir).map_err(AppError::Io)?;
            if let (Ok(base), Ok(target)) = (settings_dir.canonicalize(), dir.canonicalize()) {
                if !target.starts_with(&base) {
                    return Err(AppError::Unsupported(
                        "Chemin de circuit invalide : il sort du dossier Settings du jeu.".to_string(),
                    ));
                }
            }
            dir
        }
        None => src_dir.to_path_buf(),
    };
    let new_svm_path = svm_dir.join(&new_file_name);
    let new_circuit = target_circuit.clone().unwrap_or_else(|| entry.circuit.clone());
    // La session de référence appartient au circuit d'origine : pas reprise ailleurs.
    let linked = if target_circuit.is_some() { None } else { entry.linked_session_id };

    let new_content = write_svm(&svm);
    // `create_new` : on refuse d'écraser un setup existant portant ce nom.
    write_svm_new_like(&new_svm_path, &new_content, Some(Path::new(&entry.svm_path)))?;

    // L'instantané en base doit refléter ce qu'on vient réellement d'écrire
    // (donc le contenu relu du disque), pas l'ancienne photo de la base.
    let content_json = serde_json::to_string(&svm)
        .map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;

    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let conn = get_conn(&db)?;
    conn.execute(
        "INSERT INTO setups (car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'app')",
        params![
            entry.car,
            &new_circuit,
            new_file_name,
            new_svm_path.to_string_lossy().to_string(),
            &content_json,
            &now,
            &entry.setup_type,
            // Duplication = on copie aussi la session de référence (même circuit).
            &linked,
        ],
    )
    .map_err(|e| AppError::Database(format!("duplicate_setup insert: {e}")))?;

    let new_id = conn.last_insert_rowid();

    Ok(SetupEntry {
        id: new_id,
        car: entry.car,
        circuit: new_circuit,
        name: new_file_name,
        svm_path: new_svm_path.to_string_lossy().to_string(),
        content_json: Some(content_json),
        updated_at: now,
        setup_type: entry.setup_type,
        linked_session_id: linked,
        // Duplication via V3 → l'enfant est un fichier géré par l'app
        // (modifiable même si l'original venait du jeu).
        source: "app".to_string(),
    })
}

/// Met à jour le type d'un setup (Course / Qualif / Autres).
#[tauri::command]
pub fn set_setup_type(
    id: i64,
    setup_type: String,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    let conn = get_conn(&db)?;
    conn.execute(
        "UPDATE setups SET setup_type = ?1 WHERE id = ?2",
        params![&setup_type, id],
    )
    .map_err(|e| AppError::Database(format!("set_setup_type: {e}")))?;
    Ok(())
}

/// Met à jour uniquement le paramètre `Notes` de la section `[GENERAL]` du
/// `.svm`. Délibérément découplé de `update_setup` : les notes sont une
/// annotation utilisateur légitime même sur un fichier importé du jeu —
/// on contourne donc le check `source = "game"`.
#[tauri::command]
pub fn set_setup_notes(
    id: i64,
    notes: String,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    let entry = get_setup(id, db.clone())?;

    // Cette commande écrit délibérément AUSSI dans les `.svm` du jeu (une note
    // est une annotation légitime). Raison de plus pour repartir du fichier réel :
    // sinon une simple note réécrivait le setup avec les valeurs du dernier scan
    // et effaçait les réglages faits en jeu entre-temps.
    let mut svm = load_svm_from_disk(&entry.svm_path, entry.content_json.as_deref())?;

    // Notes vides → on retire le param Notes au lieu de stocker une chaîne
    // vide (cohérent avec l'absence de notes côté affichage).
    let notes = one_line_notes(&notes);
    if notes.is_empty() {
        if let Some(sec) = svm
            .sections
            .iter_mut()
            .find(|s| s.name.eq_ignore_ascii_case("GENERAL"))
        {
            sec.params.retain(|p| !p.key.eq_ignore_ascii_case("Notes"));
        }
    } else {
        upsert_general_notes(&mut svm, &notes);
    }

    let new_content = write_svm(&svm);
    write_svm_atomic(Path::new(&entry.svm_path), &new_content, true)?;

    let new_json = serde_json::to_string(&svm)
        .map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;
    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let conn = get_conn(&db)?;
    conn.execute(
        "UPDATE setups SET content_json = ?1, updated_at = ?2 WHERE id = ?3",
        params![&new_json, &now, id],
    )
    .map_err(|e| AppError::Database(format!("set_setup_notes: {e}")))?;

    Ok(())
}

// ─── Suppression ─────────────────────────────────────────────────────────────

#[tauri::command]
pub fn delete_setup(id: i64, delete_file: bool, db: State<'_, DbState>) -> Result<(), AppError> {
    let entry = get_setup(id, db.clone())?;

    if delete_file {
        // Corbeille plutôt qu'effacement : une erreur se rattrape.
        let path = Path::new(&entry.svm_path);
        if path.exists() {
            move_to_trash(path)?;
        }
    }

    let conn = get_conn(&db)?;
    conn.execute("DELETE FROM setups WHERE id = ?1", params![id])
        .map_err(|e| AppError::Database(format!("delete_setup: {e}")))?;

    Ok(())
}

// ─── Export ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn export_setup(id: i64, dest_path: String, db: State<'_, DbState>) -> Result<(), AppError> {
    let entry = get_setup(id, db)?;
    // Le fichier réel d'abord, octet pour octet (encodage et fins de ligne du jeu
    // compris) : la photo en base pouvait dater d'avant un réenregistrement au garage.
    let disk = Path::new(&entry.svm_path);
    let raw = if disk.is_file() { fs::read(disk).ok() } else { None };
    let svm: Option<SvmFile> = if raw.is_some() {
        None
    } else {
        let content_json = entry.content_json.as_deref().ok_or_else(|| {
            AppError::NotFound(format!("Pas de contenu JSON pour le setup {}", id))
        })?;
        Some(serde_json::from_str(content_json).map_err(|e| AppError::Parse(format!("deserialize svm: {e}")))?)
    };

    // `dest_path` doit être un chemin COMPLET choisi par l'utilisateur via la
    // boîte de dialogue système. Un chemin relatif était écrit dans le dossier
    // courant du processus (souvent `C:\Program Files\...`) : l'export semblait
    // réussir mais le fichier restait introuvable, ou échouait faute de droits.
    if !dest_path.to_lowercase().ends_with(".svm") {
        return Err(AppError::Unsupported("Extension attendue : .svm.".to_string()));
    }
    // Et il doit sortir de la boîte « Enregistrer sous » (`pick_save_path`).
    let dest = super::save_paths::take(&dest_path)?;
    if !dest.is_absolute() {
        return Err(AppError::Unsupported(
            "Chemin d'export invalide : choisis un dossier de destination.".to_string(),
        ));
    }
    if let Some(parent) = dest.parent() {
        if !parent.is_dir() {
            return Err(AppError::NotFound(format!(
                "Dossier de destination introuvable : {}",
                parent.display()
            )));
        }
    }

    match (raw, svm) {
        (Some(bytes), _) => {
            let tmp = dest.with_extension("svm.tmp");
            fs::write(&tmp, &bytes)?;
            fs::rename(&tmp, &dest)?;
        }
        (None, Some(svm)) => write_svm_atomic(&dest, &write_svm(&svm), false)?,
        (None, None) => unreachable!(),
    }

    Ok(())
}

// ─── Comparaison ─────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupDiffSection {
    pub name: String,
    pub params: Vec<SetupDiffParam>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupDiffParam {
    pub key: String,
    pub value_a: String,
    pub value_b: String,
    pub comment_a: Option<String>,
    pub comment_b: Option<String>,
    pub is_diff: bool,
}

#[tauri::command]
pub fn compare_setups(
    id_a: i64,
    id_b: i64,
    db: State<'_, DbState>,
) -> Result<Vec<SetupDiffSection>, AppError> {
    let svm_a = get_setup_content(id_a, db.clone())?;
    let svm_b = get_setup_content(id_b, db)?;
    Ok(diff_svm(&svm_a, &svm_b))
}

/// Compare un setup local (A) à un contenu `.svm` reçu tel quel (B), sans rien
/// écrire : sert à « Comparer au mien » pour un setup partagé en ligne.
#[tauri::command]
pub fn compare_setup_with_content(
    id_a: i64,
    content_b: String,
    db: State<'_, DbState>,
) -> Result<Vec<SetupDiffSection>, AppError> {
    if content_b.len() > 512 * 1024 {
        return Err(AppError::Parse("setup trop gros".into()));
    }
    let svm_a = get_setup_content(id_a, db)?;
    let svm_b = parse_svm(&content_b)?;
    Ok(diff_svm(&svm_a, &svm_b))
}

/// Écarts section par section, clé par clé (union des deux fichiers, triée).
pub(crate) fn diff_svm(svm_a: &SvmFile, svm_b: &SvmFile) -> Vec<SetupDiffSection> {
    let mut result: Vec<SetupDiffSection> = Vec::new();

    let all_section_names: Vec<String> = svm_a
        .sections
        .iter()
        .chain(svm_b.sections.iter())
        .map(|s| s.name.clone())
        .collect::<std::collections::HashSet<_>>()
        .into_iter()
        .collect();

    let mut names_sorted = all_section_names;
    names_sorted.sort();

    for name in names_sorted {
        let sec_a = svm_a.sections.iter().find(|s| s.name == name);
        let sec_b = svm_b.sections.iter().find(|s| s.name == name);

        let mut all_keys: std::collections::HashSet<String> = std::collections::HashSet::new();
        if let Some(s) = sec_a {
            for p in &s.params {
                all_keys.insert(p.key.clone());
            }
        }
        if let Some(s) = sec_b {
            for p in &s.params {
                all_keys.insert(p.key.clone());
            }
        }

        let mut keys_sorted: Vec<String> = all_keys.into_iter().collect();
        keys_sorted.sort();

        let mut diff_params: Vec<SetupDiffParam> = Vec::new();
        for key in keys_sorted {
            let pa = sec_a.and_then(|s| s.params.iter().find(|p| p.key == key));
            let pb = sec_b.and_then(|s| s.params.iter().find(|p| p.key == key));

            let val_a = pa.map(|p| p.value.clone()).unwrap_or_default();
            let val_b = pb.map(|p| p.value.clone()).unwrap_or_default();
            let cmt_a = pa.and_then(|p| p.comment.clone());
            let cmt_b = pb.and_then(|p| p.comment.clone());

            diff_params.push(SetupDiffParam {
                key,
                value_a: val_a,
                value_b: val_b,
                comment_a: cmt_a,
                comment_b: cmt_b,
                is_diff: pa.map(|p| p.value.clone()) != pb.map(|p| p.value.clone()),
            });
        }

        result.push(SetupDiffSection {
            name,
            params: diff_params,
        });
    }

    result
}

// ─── Création d'un setup vierge ──────────────────────────────────────────────

#[tauri::command]
pub fn create_setup(
    lmu_path: String,
    circuit: String,
    name: String,
    vehicle_class: String,
    setup_type: Option<String>,
    notes: Option<String>,
    linked_session_id: Option<i64>,
    db: State<'_, DbState>,
) -> Result<SetupEntry, AppError> {
    // `circuit` et `name` sont saisis librement dans l'interface : sans
    // validation, `Path::join` acceptait une remontée `..\..\` ou un chemin
    // absolu (qui remplace entièrement le dossier de base) et le `.svm` partait
    // n'importe où sur le disque.
    let name = game_file_name(&db, &name);
    let (settings_dir, svm_path, file_name) = new_svm_path(&lmu_path, &circuit, &name)?;

    // Clone d'un `.svm` existant de la même voiture pour servir de template :
    // sinon le nouveau fichier serait vide et l'éditeur afficherait
    // « Aucun paramètre dans cette catégorie » dans tous les onglets.
    // Priorité aux templates du même dossier circuit, puis n'importe lequel.
    let target_car = extract_car_name(&vehicle_class);
    let mut svm = find_template_svm(&settings_dir, &target_car, &circuit)
        .unwrap_or_else(|| SvmFile {
            header: SvmHeader {
                vehicle_class: vehicle_class.clone(),
                upgrade_setting: String::new(),
                veh_path: None,
            },
            sections: Vec::new(),
        });

    // Toujours imposer le vehicle_class demandé par l'appelant (le template
    // pourrait venir d'une livrée différente).
    svm.header.vehicle_class = vehicle_class.clone();

    // V1 comportement : à la création, on garde la STRUCTURE des sections /
    // paramètres du template (pour que l'éditeur affiche les champs à remplir)
    // mais on VIDE les valeurs — l'utilisateur ne veut pas hériter des
    // réglages d'une autre voiture.
    for section in svm.sections.iter_mut() {
        // Exception : on préserve les champs « Notes » et identifiants de la
        // section [GENERAL] (sinon on perdrait les notes injectées juste après
        // pour un setup créé sans template).
        let is_general = section.name.eq_ignore_ascii_case("GENERAL");
        for param in section.params.iter_mut() {
            if is_general && param.key.eq_ignore_ascii_case("Notes") {
                continue; // sera mis à jour ci-dessous si `notes` fourni
            }
            param.value = String::new();
        }
    }

    // Notes pilote : insérées dans la section [GENERAL] du .svm.
    if let Some(notes_value) = notes.as_deref().map(one_line_notes).filter(|s| !s.is_empty()) {
        upsert_general_notes(&mut svm, &notes_value);
    }

    let content = write_svm(&svm);
    // `create_new` : créer un setup ne doit jamais écraser un fichier existant.
    write_svm_new(&svm_path, &content)?;

    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

    let car = extract_car_name(&vehicle_class);
    let content_json = serde_json::to_string(&svm)
        .map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;

    let final_type = setup_type
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("Autres")
        .to_string();

    let conn = get_conn(&db)?;
    conn.execute(
        "INSERT INTO setups (car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'app')",
        params![&car, &circuit, &file_name, svm_path.to_string_lossy().to_string(), &content_json, &now, &final_type, &linked_session_id],
    ).map_err(|e| AppError::Database(format!("create_setup insert: {e}")))?;

    let new_id = conn.last_insert_rowid();

    Ok(SetupEntry {
        id: new_id,
        car,
        circuit,
        name: file_name,
        svm_path: svm_path.to_string_lossy().to_string(),
        content_json: Some(content_json),
        updated_at: now,
        setup_type: final_type,
        linked_session_id,
        source: "app".to_string(),
    })
}

/// Dossier `Settings`, chemin et nom de fichier d'un nouveau `.svm` (`<circuit>/<nom>.svm`),
/// noms validés et dossier créé sous `Settings` (jamais ailleurs).
pub(crate) fn new_svm_path(lmu_path: &str, circuit: &str, name: &str) -> Result<(PathBuf, PathBuf, String), AppError> {
    let safe_circuit = sanitize_component(circuit, "Circuit")?;
    let safe_name = sanitize_component(name, "Nom du setup")?;

    let file_name = if safe_name.to_lowercase().ends_with(".svm") {
        safe_name
    } else {
        format!("{}.svm", safe_name)
    };

    let settings_dir = PathBuf::from(lmu_path)
        .join("UserData")
        .join("player")
        .join("Settings");
    let circuit_dir = settings_dir.join(&safe_circuit);

    fs::create_dir_all(&circuit_dir).map_err(|e| AppError::Io(e))?;

    // Défense en profondeur : après création, on vérifie que le dossier obtenu
    // est bien SOUS `Settings` (protège d'un lien symbolique ou d'une jonction).
    if let (Ok(base), Ok(target)) = (settings_dir.canonicalize(), circuit_dir.canonicalize()) {
        if !target.starts_with(&base) {
            return Err(AppError::Unsupported(
                "Chemin de circuit invalide : il sort du dossier Settings du jeu.".to_string(),
            ));
        }
    }

    let svm_path = circuit_dir.join(&file_name);
    Ok((settings_dir, svm_path, file_name))
}

// ─── Partage communautaire ──────────────────────────────────────────────────

/// Notes publiables : une seule ligne, sans `//` (le `.svm` le lirait comme un commentaire).
fn one_line_notes(notes: &str) -> String {
    notes
        .replace(['\r', '\n', '\t'], " ")
        .replace("//", "/")
        .chars()
        .filter(|c| !c.is_control())
        .take(1000)
        .collect::<String>()
        .trim()
        .to_string()
}

/// Texte d'une note sans flèche ni signe typographique hors Latin-1 (« ← #24 » → « (#24) »,
/// « − » → « - », « œ » → « oe ») : un tel caractère pourrait empêcher le jeu d'afficher le
/// setup (non vérifié). Une écriture sans équivalent simple (japonais, cyrillique…) est gardée.
fn plain_note_text(notes: &str) -> String {
    let mut out = String::with_capacity(notes.len());
    let mut rest = notes;
    while let Some(c) = rest.chars().next() {
        let after = &rest[c.len_utf8()..];
        if c == '←' {
            if let Some(num) = after.trim_start().strip_prefix('#') {
                let len = num.bytes().take_while(u8::is_ascii_digit).count();
                if len > 0 {
                    out.push_str(&format!("(#{})", &num[..len]));
                    rest = &num[len..];
                    continue;
                }
            }
        }
        match c {
            _ if (c as u32) <= 0xFF => out.push(c),
            '←' | '→' | '•' => out.push('-'),
            '…' => out.push_str("..."),
            '“' | '”' | '„' => out.push('\''),
            '\u{202F}' | '\u{2009}' => out.push(' '),
            _ => {
                // Même table que les noms de fichiers ; « Setup » = aucun équivalent.
                let plain = ascii_file_name(&c.to_string());
                if plain == "Setup" { out.push(c) } else { out.push_str(&plain) }
            }
        }
        rest = after;
    }
    out
}

/// Retire la flèche « ← » des notes écrites par une ancienne version de l'app. Seule la
/// ligne `Notes=` change ; la date du fichier est gardée (sinon le setup passerait pour
/// modifié depuis son dernier tour). Renvoie le nouveau texte s'il a été écrit.
fn clean_arrow_notes(path: &Path, content: &str) -> Option<String> {
    let clean: String = content
        .split_inclusive('\n')
        .map(|l| if l.trim_start().starts_with("Notes=") && l.contains('←') { plain_note_text(l) } else { l.to_string() })
        .collect();
    if clean == content {
        return None;
    }
    let modified = fs::metadata(path).and_then(|m| m.modified()).ok();
    write_svm_atomic(path, &clean, true).ok()?;
    if let Some(m) = modified {
        let _ = fs::File::options().write(true).open(path).and_then(|f| f.set_modified(m));
    }
    Some(clean)
}

/// `//VEH=` réduit à `\Vehicles\…` : le chemin d'installation du jeu peut contenir le
/// nom de la session Windows. `None` si le chemin ne passe pas par `Vehicles`.
pub(crate) fn public_veh_path(p: &str) -> Option<String> {
    let norm = p.replace('/', "\\");
    norm.to_lowercase().find(r"\vehicles\").map(|i| norm[i..].to_string())
}

/// Texte `.svm` d'un setup prêt à publier, lu sur le disque (la base peut dater du dernier
/// scan) : notes du pilote remplacées par `notes`, chemin local du véhicule réduit
/// (cf. `public_veh_path`).
pub(crate) fn shareable_svm(db: &DbState, id: i64, notes: &str) -> Result<(SetupEntry, String), AppError> {
    let entry = load_setup(db, id)?;
    let mut svm = load_svm_from_disk(&entry.svm_path, entry.content_json.as_deref())?;
    svm.header.veh_path = svm.header.veh_path.as_deref().and_then(public_veh_path);
    upsert_general_notes(&mut svm, &one_line_notes(notes));
    Ok((entry, write_svm(&svm)))
}

/// Enregistre un setup téléchargé de la communauté comme NOUVEAU fichier du jeu
/// (`Settings/<circuit>/<nom>.svm`, jamais d'écrasement). Le texte reçu est relu puis
/// réécrit par notre propre écrivain : seules les lignes `.svm` reconnues passent.
#[tauri::command]
pub fn import_setup_content(
    lmu_path: String,
    circuit: String,
    name: String,
    content: String,
    setup_type: Option<String>,
    notes: Option<String>,
    source: Option<String>,
    db: State<'_, DbState>,
) -> Result<SetupEntry, AppError> {
    // « file » : déposé depuis le disque (Importer un fichier) ; sinon la communauté.
    let source = if source.as_deref() == Some("file") { "file" } else { "community" };
    if content.len() > MAX_SETUP_BYTES {
        return Err(AppError::Unsupported("Setup trop volumineux.".to_string()));
    }
    let mut svm = parse_svm(&content)?;
    if svm.sections.is_empty() || svm.header.vehicle_class.trim().is_empty() {
        return Err(AppError::Unsupported("Ce n'est pas un setup lisible.".to_string()));
    }
    svm.header.veh_path = svm.header.veh_path.as_deref().and_then(public_veh_path);
    if let Some(n) = notes.as_deref() {
        upsert_general_notes(&mut svm, &one_line_notes(n));
    }
    let name = game_file_name(&db, &name);
    let (_, svm_path, file_name) = new_svm_path(&lmu_path, &circuit, &name)?;
    write_svm_new(&svm_path, &write_svm(&svm))?;

    let now = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let car = extract_car_name(&svm.header.vehicle_class);
    let content_json = serde_json::to_string(&svm).map_err(|e| AppError::Internal(format!("serialize svm: {e}")))?;
    let final_type = setup_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Autres")
        .to_string();
    let conn = get_conn(&db)?;
    conn.execute(
        "INSERT INTO setups (car, circuit, name, svm_path, content_json, updated_at, setup_type, linked_session_id, source) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8)",
        params![&car, &circuit, &file_name, svm_path.to_string_lossy().to_string(), &content_json, &now, &final_type, source],
    )
    .map_err(|e| AppError::Database(format!("import_setup_content insert: {e}")))?;
    Ok(SetupEntry {
        id: conn.last_insert_rowid(),
        car,
        circuit,
        name: file_name,
        svm_path: svm_path.to_string_lossy().to_string(),
        content_json: Some(content_json),
        updated_at: now,
        setup_type: final_type,
        linked_session_id: None,
        source: source.to_string(),
    })
}

/// Taille maximale d'un `.svm` accepté (un vrai setup fait quelques Ko).
const MAX_SETUP_BYTES: usize = 64 * 1024;
/// Nombre maximal de setups lus dans une même archive.
const MAX_SETUPS_PER_ZIP: usize = 200;

/// Un setup trouvé dans un fichier choisi par l'utilisateur, avant installation.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupFileCandidate {
    /// Nom du fichier choisi (`GO_Spa_LMH.zip`, `Q.svm`).
    pub source: String,
    /// Chemin dans l'archive (`Spa/Porsche/Q.svm`), ou le nom du `.svm` seul.
    pub entry: String,
    /// Nom proposé pour le fichier du jeu (sans `.svm`).
    pub name: String,
    pub content: String,
    /// Voiture lue dans le setup (vide si illisible).
    pub car: String,
    /// `false` : pas un setup lisible (ignoré à l'import).
    pub readable: bool,
}

fn candidate_of(source: &str, entry: &str, bytes: &[u8]) -> SetupFileCandidate {
    let (content, _) = decode_svm_bytes(bytes);
    let parsed = parse_svm(&content).ok().filter(|s| !s.sections.is_empty() && !s.header.vehicle_class.trim().is_empty());
    let name = Path::new(entry).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    SetupFileCandidate {
        source: source.to_string(),
        entry: entry.replace('\\', "/"),
        name,
        car: parsed.as_ref().map(|s| extract_car_name(&s.header.vehicle_class)).unwrap_or_default(),
        readable: parsed.is_some() && bytes.len() <= MAX_SETUP_BYTES,
        content: if bytes.len() <= MAX_SETUP_BYTES { content } else { String::new() },
    }
}

/// Setups d'un fichier `.svm` ou d'une archive `.zip` (seuls les `.svm` sont lus ; rien n'est
/// écrit sur le disque : l'installation passe ensuite par `import_setup_content`).
pub(crate) fn read_setup_file(path: &Path) -> Result<Vec<SetupFileCandidate>, AppError> {
    use std::io::Read;
    let source = path.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if ext == "svm" {
        let bytes = fs::read(path)?;
        return Ok(vec![candidate_of(&source, &source, &bytes)]);
    }
    if ext != "zip" {
        return Err(AppError::Unsupported("Fichier .svm ou .zip attendu.".into()));
    }
    let mut zip = zip::ZipArchive::new(fs::File::open(path)?)
        .map_err(|e| AppError::Unsupported(format!("Archive illisible : {e}")))?;
    let mut out = Vec::new();
    for i in 0..zip.len() {
        let Ok(mut f) = zip.by_index(i) else { continue };
        let Some(name) = f.enclosed_name() else { continue };
        if !f.is_file() || !name.extension().is_some_and(|e| e.eq_ignore_ascii_case("svm")) {
            continue;
        }
        let entry = name.to_string_lossy().into_owned();
        let mut bytes = Vec::new();
        // Lecture bornée : une entrée trop grosse est signalée, pas chargée.
        (&mut f).take(MAX_SETUP_BYTES as u64 + 1).read_to_end(&mut bytes)?;
        out.push(candidate_of(&source, &entry, &bytes));
        if out.len() >= MAX_SETUPS_PER_ZIP {
            break;
        }
    }
    Ok(out)
}

/// « Importer un fichier… » : boîte ouverte par Rust (`.svm` ou `.zip`, plusieurs à la fois),
/// puis lecture des setups qu'ils contiennent. Annulé → liste vide.
#[tauri::command(async)]
pub async fn pick_setup_files(app: tauri::AppHandle) -> Result<Vec<SetupFileCandidate>, AppError> {
    use tauri_plugin_dialog::DialogExt;
    let files = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().add_filter("Setup LMU (.svm, .zip)", &["svm", "zip"]).blocking_pick_files()
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?;
    let paths: Vec<PathBuf> = files.unwrap_or_default().into_iter().filter_map(|f| f.into_path().ok()).collect();
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        for p in paths {
            out.extend(read_setup_file(&p)?);
        }
        Ok(out)
    })
    .await
    .map_err(|e| AppError::Internal(e.to_string()))?
}

/// Envoie un fichier à la Corbeille de Windows (récupérable), au lieu de l'effacer.
#[cfg(windows)]
pub(crate) fn move_to_trash(path: &Path) -> Result<(), AppError> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW,
    };
    let full = fs::canonicalize(path)?;
    // Chemin sans préfixe `\\?\` (refusé par SHFileOperation), terminé par deux zéros.
    let text = full.to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let mut from: Vec<u16> = std::ffi::OsStr::new(&text).encode_wide().collect();
    from.extend([0, 0]);
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: windows::core::PCWSTR(from.as_ptr()),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT).0 as u16,
        ..Default::default()
    };
    let r = unsafe { SHFileOperationW(&mut op) };
    if r != 0 || op.fAnyOperationsAborted.as_bool() || path.exists() {
        return Err(AppError::Internal(format!("Corbeille : échec ({r})")));
    }
    Ok(())
}

#[cfg(not(windows))]
pub(crate) fn move_to_trash(path: &Path) -> Result<(), AppError> {
    fs::remove_file(path).map_err(AppError::Io)
}

/// Cherche un `.svm` existant dans `Settings/` à utiliser comme squelette
/// pour le nouveau setup. Priorité :
///   1. Même voiture + même circuit (cas idéal — vrais réglages pour le combo).
///   2. Même voiture, n'importe quel circuit.
///   3. Même **classe** (Hyper / LMP2 / GT3…), n'importe quel circuit
///      — fallback indispensable quand l'utilisateur crée son tout premier
///      setup pour une voiture donnée. Sans ça, l'éditeur s'ouvre vide
///      (« Aucun paramètre dans cette catégorie »).
fn find_template_svm(
    settings_dir: &std::path::Path,
    target_car: &str,
    preferred_circuit: &str,
) -> Option<SvmFile> {
    if !settings_dir.is_dir() {
        return None;
    }

    // Reconstitue la classe cible à partir du vehicle_class du futur setup.
    // On utilise la classe extraite côté appelant en ré-extrayant ici sur la
    // base du nom de voiture cible n'est PAS fiable : `extract_car_class`
    // a besoin du `vehicle_class` complet. On va donc déduire la classe à
    // partir du 1er match « même voiture » trouvé OU on accepte n'importe
    // quel .svm comme dernier recours.
    let mut same_car_any_circuit: Option<SvmFile> = None;
    let mut same_class: Option<SvmFile> = None;
    let mut any_template: Option<SvmFile> = None;

    let circuits = match fs::read_dir(settings_dir) {
        Ok(it) => it,
        Err(_) => return None,
    };

    // Première passe : collecte tous les .svm avec leur (car_name, car_class).
    // On itère deux fois pour pouvoir d'abord déterminer la classe cible
    // (depuis un .svm de la même voiture), puis chercher des same-class.
    let mut all_candidates: Vec<(SvmFile, String, String, bool)> = Vec::new();
    for circuit_entry in circuits.flatten() {
        if !circuit_entry.path().is_dir() {
            continue;
        }
        let circuit_name = circuit_entry.file_name().to_string_lossy().to_string();
        let in_preferred = circuit_name == preferred_circuit;

        let svms = match fs::read_dir(circuit_entry.path()) {
            Ok(it) => it,
            Err(_) => continue,
        };
        for svm_entry in svms.flatten() {
            let file_name = svm_entry.file_name().to_string_lossy().to_string();
            if !file_name.to_lowercase().ends_with(".svm") {
                continue;
            }
            let bytes = match fs::read(svm_entry.path()) {
                Ok(b) => b,
                Err(_) => continue,
            };
            let (content, _) = decode_svm_bytes(&bytes);
            let parsed = match parse_svm(&content) {
                Ok(p) if !p.sections.is_empty() => p,
                _ => continue, // vide ou abîmé : pas un modèle
            };
            let car_name = extract_car_name(&parsed.header.vehicle_class);
            let car_class = extract_car_class(&parsed.header.vehicle_class);
            all_candidates.push((parsed, car_name, car_class, in_preferred));
        }
    }

    // Détermine la classe cible : prend le 1er match « même voiture » si
    // disponible (le plus fiable), sinon "Unknown" (= pas de filtre classe).
    let target_class = all_candidates
        .iter()
        .find(|(_, car, _, _)| car == target_car)
        .map(|(_, _, class, _)| class.clone())
        .unwrap_or_else(|| "Unknown".to_string());

    // Deuxième passe : classement par priorité.
    for (svm, car_name, car_class, in_preferred) in all_candidates {
        if car_name == target_car {
            if in_preferred {
                return Some(svm); // priorité 1
            }
            if same_car_any_circuit.is_none() {
                same_car_any_circuit = Some(svm); // priorité 2
                continue;
            }
        } else if car_class == target_class && target_class != "Unknown" {
            if same_class.is_none() {
                same_class = Some(svm); // priorité 3
                continue;
            }
        } else if any_template.is_none() {
            any_template = Some(svm); // dernier recours
        }
    }

    same_car_any_circuit.or(same_class).or(any_template)
}

/// Ajoute (ou met à jour) le paramètre `Notes` de la section `[GENERAL]`.
/// La valeur est entourée de guillemets (convention `.svm`), sur une seule ligne
/// et sans `//` (`one_line_notes`) : un saut de ligne ou un `//` dans la note
/// abîmerait la ligne `Notes=` du fichier.
fn upsert_general_notes(svm: &mut SvmFile, notes: &str) {
    let quoted = format!("\"{}\"", plain_note_text(&one_line_notes(notes)).replace('"', "\\\""));
    let section = svm
        .sections
        .iter_mut()
        .find(|s| s.name.eq_ignore_ascii_case("GENERAL"));
    if let Some(sec) = section {
        if let Some(p) = sec
            .params
            .iter_mut()
            .find(|p| p.key.eq_ignore_ascii_case("Notes"))
        {
            p.value = quoted;
        } else {
            sec.params.push(SvmParam {
                key: "Notes".to_string(),
                value: quoted,
                comment: None,
            });
        }
    } else {
        // Insère [GENERAL] en tête pour que la section soit toujours présente.
        svm.sections.insert(
            0,
            SvmSection {
                name: "GENERAL".to_string(),
                params: vec![SvmParam {
                    key: "Notes".to_string(),
                    value: quoted,
                    comment: None,
                }],
            },
        );
    }
}

// ─── Liste setups depuis la DB ───────────────────────────────────────────────

#[tauri::command]
pub fn list_setups(db: State<'_, DbState>) -> Result<Vec<SetupGroup>, AppError> {
    let conn = get_conn(&db)?;

    // LEFT JOIN sur la session liée (`linked_session_id`) pour récupérer le
    // `best_lap` du setup quand celui-ci est rattaché à une session (matrice
    // Garage : on peut afficher le chrono à côté du nom du setup).
    //
    // Note : `best_lap` est dans `results` (par pilote), pas dans `sessions`.
    // On joint donc `results` filtrée sur le joueur (`is_player = 1`).
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.car, s.circuit, s.name, s.svm_path, s.content_json,
                    s.updated_at, s.setup_type, s.linked_session_id, s.source,
                    r.best_lap
             FROM setups s
             LEFT JOIN results r
                    ON r.session_id = s.linked_session_id
                   AND r.is_player = 1
             ORDER BY s.car, s.circuit, s.name",
        )
        .map_err(|e| AppError::Database(format!("list_setups prepare: {e}")))?;

    // Tuple : (entrée brute, best_lap éventuel de la session liée).
    let rows = stmt
        .query_map([], |row| {
            Ok((
                SetupEntry {
                    id: row.get("id")?,
                    car: row.get("car")?,
                    circuit: row.get("circuit")?,
                    name: row.get("name")?,
                    svm_path: row.get("svm_path")?,
                    content_json: row.get("content_json")?,
                    updated_at: row.get("updated_at")?,
                    setup_type: row.get("setup_type")?,
                    linked_session_id: row.get("linked_session_id")?,
                    source: row.get("source")?,
                },
                row.get::<_, Option<f64>>("best_lap")?,
            ))
        })
        .map_err(|e| AppError::Database(format!("list_setups query: {e}")))?;

    let entries: Vec<(SetupEntry, Option<f64>)> = rows
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("list_setups collect: {e}")))?;

    let mut groups_map: BTreeMap<(String, String), SetupGroup> = BTreeMap::new();

    for (entry, best_lap) in &entries {
        let car_class = entry
            .content_json
            .as_ref()
            .and_then(|json| serde_json::from_str::<SvmFile>(json).ok())
            .map(|svm| extract_car_class(&svm.header.vehicle_class))
            .unwrap_or_else(|| "Unknown".to_string());

        let group = groups_map
            .entry((entry.car.clone(), car_class.clone()))
            .or_insert_with(|| SetupGroup {
                car: entry.car.clone(),
                car_class: car_class.clone(),
                tracks: Vec::new(),
            });

        let summary = SetupSummary {
            id: entry.id,
            name: entry.name.clone(),
            svm_path: entry.svm_path.clone(),
            updated_at: entry.updated_at.clone(),
            setup_type: entry.setup_type.clone(),
            source: entry.source.clone(),
            linked_session_id: entry.linked_session_id,
            best_lap: *best_lap,
        };

        if let Some(track) = group.tracks.iter_mut().find(|t| t.name == entry.circuit) {
            track.setups.push(summary);
        } else {
            group.tracks.push(SetupTrack {
                name: entry.circuit.clone(),
                setups: vec![summary],
            });
        }
    }

    Ok(groups_map.into_values().collect())
}

// ─── Lien setup → session (best lap de référence, style V1) ─────────────────

/// Résumé d'une session candidate à servir de « meilleur tour lié » à un setup.
/// Renvoyé par `search_sessions_for_setup` pour alimenter le sélecteur côté UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupSessionMatch {
    pub session_id: i64,
    pub track: String,
    pub track_course: String,
    pub session_type: String,
    pub setting: String,
    pub car_class: String,
    pub unique_car_name: String,
    pub car_type: String,
    pub best_lap: Option<f64>,
    /// Secteurs du meilleur tour — pour afficher le détail dans la modale
    /// (« MEILLEUR TOUR LIÉ »).
    pub best_lap_s1: Option<f64>,
    pub best_lap_s2: Option<f64>,
    pub best_lap_s3: Option<f64>,
    pub timestamp: i64,
    pub game_version: String,
}

/// Cherche les sessions du joueur qui pourraient servir de référence pour le
/// setup en cours d'édition. Filtre approximatif sur la voiture (préfixe sur
/// `unique_car_name` ou `car_type`) ; l'utilisateur précise ensuite via la
/// liste qui affiche aussi circuit + date + best lap. Si `circuit` est fourni,
/// applique aussi le filtre exact `sessions.track = ?circuit`. Tri par best
/// lap ascendant, limite raisonnable.
/// `best_only` : si `true` (défaut), 1 seul meilleur tour par combo
/// (track, track_course). Si `false`, toutes les sessions (utile pour
/// comparer les temps réalisés avec différents setups sur un même circuit).
#[tauri::command]
pub fn search_sessions_for_setup(
    car: String,
    circuit: Option<String>,
    best_only: Option<bool>,
    db: State<'_, DbState>,
) -> Result<Vec<SetupSessionMatch>, AppError> {
    let best_only = best_only.unwrap_or(true);
    // Matching tolérant : on compare en lowercase ET sans espaces des deux
    // côtés. Le `car_type` du XML peut être avec ou sans espaces (« BMW M4 »,
    // « BMW_M4_LMGT3 », « Toyota GR010 Hybrid », …). On veut quand même
    // matcher quand l'utilisateur choisit « Toyota GR010 Hybrid » dans
    // l'inventaire LMU statique du front.
    let needle_loose = car.to_lowercase().replace([' ', '_', '-'], "");
    let contains_pat = format!("%{}%", needle_loose);

    // Matching circuit tolérant : `setup.circuit` est un NOM DE DOSSIER du jeu
    // (« Imola », « COTA », « Sebring »…) qui peut différer du `sessions.track`
    // (nom XML officiel, ex. « Autodromo Enzo e Dino Ferrari ») mais correspond
    // souvent au `sessions.track_course`. On normalise et on matche dans les
    // deux sens contre `track` ET `track_course`.
    let circuit_loose: Option<String> = circuit
        .as_deref()
        .map(|c| c.to_lowercase().replace([' ', '_', '-'], ""));
    let circuit_pat: Option<String> = circuit_loose.as_ref().map(|c| format!("%{c}%"));

    let conn = get_conn(&db)?;

    // SQL : matching « contient » dans les deux sens (sql contient needle OU
    // needle contient sql), après strippage des séparateurs côté SQL via
    // REPLACE imbriqués. Filtre circuit optionnel (?2/?4/?5 IS NULL ou match).
    //
    // GROUPAGE : on ne renvoie QUE LE MEILLEUR TOUR par combo
    // (track, track_course). Sinon l'utilisateur verrait 50 sessions Mercedes
    // sur Monza avec des chronos voisins — bruit pour choisir un « meilleur
    // tour lié ». Window function `ROW_NUMBER() OVER (PARTITION BY … ORDER BY
    // best_lap ASC)` puis filtre `rn = 1`.
    let sql = "
        WITH normalized AS (
            SELECT s.id AS session_id, x.track, x.track_course, s.session_type, x.setting,
                   r.car_class, r.unique_car_name, r.car_type, r.best_lap,
                   r.best_lap_s1, r.best_lap_s2, r.best_lap_s3,
                   x.timestamp, x.game_version,
                   LOWER(REPLACE(REPLACE(REPLACE(r.unique_car_name, ' ', ''), '_', ''), '-', '')) AS norm_unique,
                   LOWER(REPLACE(REPLACE(REPLACE(r.car_type, ' ', ''), '_', ''), '-', ''))        AS norm_type,
                   LOWER(REPLACE(REPLACE(REPLACE(x.track,        ' ', ''), '_', ''), '-', ''))    AS norm_track,
                   LOWER(REPLACE(REPLACE(REPLACE(x.track_course, ' ', ''), '_', ''), '-', ''))    AS norm_course
              FROM results r
              JOIN sessions s   ON s.id = r.session_id
              JOIN xml_index x  ON x.id = s.xml_id
             WHERE r.is_player = 1
               AND r.best_lap IS NOT NULL AND r.best_lap > 0
               AND (
                    ?2 IS NULL
                 OR norm_course LIKE ?4
                 OR norm_track  LIKE ?4
                 OR ?5 LIKE '%' || norm_course || '%'
                 OR ?5 LIKE '%' || norm_track  || '%'
               )
        ),
        filtered AS (
            SELECT session_id, track, track_course, session_type, setting,
                   car_class, unique_car_name, car_type, best_lap,
                   best_lap_s1, best_lap_s2, best_lap_s3,
                   timestamp, game_version,
                   ROW_NUMBER() OVER (
                       PARTITION BY track, track_course
                       ORDER BY best_lap ASC
                   ) AS rn
              FROM normalized
             WHERE norm_unique LIKE ?1
                OR norm_type   LIKE ?1
                -- Sens inverse : le car_type stocké peut être plus court que le
                -- libellé choisi (ex. DB = « Alpine A424 », front = « Alpine A424 EVO »).
                OR ?3 LIKE '%' || norm_unique || '%'
                OR ?3 LIKE '%' || norm_type   || '%'
        )
        SELECT session_id, track, track_course, session_type, setting,
               car_class, unique_car_name, car_type, best_lap,
               best_lap_s1, best_lap_s2, best_lap_s3,
               timestamp, game_version
          FROM filtered
         WHERE (?6 = 0 OR rn = 1)
         ORDER BY best_lap ASC
         LIMIT 100";

    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| AppError::Database(format!("search_sessions_for_setup prepare: {e}")))?;

    let circuit_param: Option<&str> = circuit.as_deref();
    let circuit_pat_param: Option<&str> = circuit_pat.as_deref();
    let circuit_loose_param: Option<&str> = circuit_loose.as_deref();
    let best_only_flag: i64 = if best_only { 1 } else { 0 };
    let rows = stmt
        .query_map(
            params![
                &contains_pat,
                circuit_param,
                &needle_loose,
                circuit_pat_param,
                circuit_loose_param,
                best_only_flag,
            ],
            |row| {
            Ok(SetupSessionMatch {
                session_id: row.get("session_id")?,
                track: row.get("track")?,
                track_course: row.get("track_course")?,
                session_type: row.get("session_type")?,
                setting: row.get("setting")?,
                car_class: row.get("car_class")?,
                unique_car_name: row.get("unique_car_name")?,
                car_type: row.get("car_type")?,
                best_lap: row.get("best_lap")?,
                best_lap_s1: row.get("best_lap_s1")?,
                best_lap_s2: row.get("best_lap_s2")?,
                best_lap_s3: row.get("best_lap_s3")?,
                timestamp: row.get("timestamp")?,
                game_version: row.get("game_version")?,
            })
        })
        .map_err(|e| AppError::Database(format!("search_sessions_for_setup query: {e}")))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("search_sessions_for_setup collect: {e}")))
}

/// Retourne le résumé d'une session par son ID (lookup direct, sans matching
/// heuristique). Utilisé pour afficher le détail de la session liée à un setup
/// dans la modale d'édition. Renvoie `None` si la session n'existe plus.
#[tauri::command]
pub fn get_session_summary(
    session_id: i64,
    db: State<'_, DbState>,
) -> Result<Option<SetupSessionMatch>, AppError> {
    let conn = get_conn(&db)?;
    let sql = "
        SELECT s.id AS session_id, x.track, x.track_course, s.session_type, x.setting,
               r.car_class, r.unique_car_name, r.car_type, r.best_lap,
               r.best_lap_s1, r.best_lap_s2, r.best_lap_s3,
               x.timestamp, x.game_version
          FROM sessions s
          JOIN xml_index x ON x.id = s.xml_id
          JOIN results r   ON r.session_id = s.id AND r.is_player = 1
         WHERE s.id = ?1
         LIMIT 1";
    let result = conn.query_row(sql, params![session_id], |row| {
        Ok(SetupSessionMatch {
            session_id: row.get("session_id")?,
            track: row.get("track")?,
            track_course: row.get("track_course")?,
            session_type: row.get("session_type")?,
            setting: row.get("setting")?,
            car_class: row.get("car_class")?,
            unique_car_name: row.get("unique_car_name")?,
            car_type: row.get("car_type")?,
            best_lap: row.get("best_lap")?,
            best_lap_s1: row.get("best_lap_s1")?,
            best_lap_s2: row.get("best_lap_s2")?,
            best_lap_s3: row.get("best_lap_s3")?,
            timestamp: row.get("timestamp")?,
            game_version: row.get("game_version")?,
        })
    });
    match result {
        Ok(s) => Ok(Some(s)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(AppError::Database(format!("get_session_summary: {e}"))),
    }
}

/// Met à jour (ou efface, si `session_id = None`) la session liée à un setup.
/// Un retrait est retenu : le lien automatique ne le repose pas au scan suivant.
#[tauri::command]
pub fn set_setup_linked_session(
    setup_id: i64,
    session_id: Option<i64>,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    let conn = get_conn(&db)?;
    super::setup_usage::set_reference_session(&conn, setup_id, session_id)
}

// ─── Setups liés à une session (vue inverse, page Race Details) ──────────────

/// Résumé d'un setup affiché dans la page Race Details pour indiquer quel(s)
/// setup(s) a/ont été utilisé(s) lors d'une session. Inclut voiture et circuit
/// pour permettre l'affichage hors contexte (sans `SetupGroup` parent).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SetupForSession {
    pub id: i64,
    pub name: String,
    pub car: String,
    pub circuit: String,
    pub setup_type: String,
    /// Origine : `"game"` ou `"app"`.
    pub source: String,
    pub updated_at: String,
}

/// Retourne tous les setups dont `linked_session_id = ?session_id`. Vide si
/// aucun setup n'est associé à la session (cas par défaut).
#[tauri::command]
pub async fn get_setups_for_session(
    session_id: i64,
    db: State<'_, DbState>,
) -> Result<Vec<SetupForSession>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, car, circuit, name, setup_type, source, updated_at
             FROM setups
             WHERE linked_session_id = ?1
             ORDER BY car, circuit, name",
        )
        .map_err(|e| AppError::Database(format!("get_setups_for_session prepare: {e}")))?;

    let rows = stmt
        .query_map(params![session_id], |row| {
            Ok(SetupForSession {
                id: row.get(0)?,
                car: row.get(1)?,
                circuit: row.get(2)?,
                name: row.get(3)?,
                setup_type: row.get(4)?,
                source: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| AppError::Database(format!("get_setups_for_session query: {e}")))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("get_setups_for_session collect: {e}")))
}

/// Setups en base avec leur instantané (`content_json`), filtrés par voiture
/// et/ou circuit (insensible à la casse), les plus récents d'abord. Sert à
/// apprendre la table des crans d'une voiture sur tous ses fichiers et à
/// retrouver le dernier setup roulé sur un combo.
#[tauri::command]
pub async fn list_setup_entries(
    car: Option<String>,
    circuit: Option<String>,
    db: State<'_, DbState>,
) -> Result<Vec<SetupEntry>, AppError> {
    let conn = get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, car, circuit, name, svm_path, content_json, updated_at,
                    setup_type, linked_session_id, source
             FROM setups
             WHERE (?1 IS NULL OR LOWER(car) = LOWER(?1))
               AND (?2 IS NULL OR LOWER(circuit) = LOWER(?2))
             ORDER BY updated_at DESC
             LIMIT 500",
        )
        .map_err(|e| AppError::Database(format!("list_setup_entries prepare: {e}")))?;
    let rows = stmt
        .query_map(params![car, circuit], |row| {
            Ok(SetupEntry {
                id: row.get(0)?,
                car: row.get(1)?,
                circuit: row.get(2)?,
                name: row.get(3)?,
                svm_path: row.get(4)?,
                content_json: row.get(5)?,
                updated_at: row.get(6)?,
                setup_type: row.get(7)?,
                linked_session_id: row.get(8)?,
                source: row.get(9)?,
            })
        })
        .map_err(|e| AppError::Database(format!("list_setup_entries query: {e}")))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("list_setup_entries collect: {e}")))
}

#[cfg(test)]
mod update_tests {
    use super::*;

    const SVM: &str = "VehicleClassSetting=\"GT3\"\nUpgradeSetting=0\n[REARWING]\nRWSetting=7//7.0 deg\n[FRONTLEFT]\nCamberSetting=5//-2.0 deg\nPressureSetting=//131 kPa\nSpringSetting=3//120 N/mm\n";

    fn param(key: &str, value: &str, comment: Option<&str>) -> SvmParam {
        SvmParam { key: key.into(), value: value.into(), comment: comment.map(str::to_string) }
    }

    fn line_of(text: &str, key: &str) -> String {
        text.lines().find(|l| l.starts_with(&format!("{key}="))).unwrap_or("").to_string()
    }

    /// Fichier réel + entrée en base : le chemin complet de `update_setup`.
    fn setup_file(name: &str, source: &str) -> (DbState, PathBuf) {
        let dir = std::env::temp_dir().join(format!("lmu_update_{}_{name}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Base.svm");
        fs::write(&path, SVM).unwrap();
        let conn = crate::db::open_test_db();
        conn.execute(
            "INSERT INTO setups (id, car, circuit, name, svm_path, source) VALUES (1, 'x', 'Spa', 'Base.svm', ?1, ?2)",
            params![path.to_string_lossy().to_string(), source],
        )
        .unwrap();
        (crate::db::state_from(conn), path)
    }

    #[test]
    fn text_follows_the_value_in_the_written_file() {
        let (db, path) = setup_file("written", "app");
        let sections = vec![
            // Assistant : nouvel index, texte retiré.
            SvmSection { name: "REARWING".into(), params: vec![param("RWSetting", "8", None)] },
            SvmSection {
                name: "FRONTLEFT".into(),
                params: vec![
                    // Setup mixte : l'index ET le texte de B.
                    param("CamberSetting", "10", Some("-1.0 deg")),
                    // Index au même cran (butée) sans texte fourni : le texte reste juste.
                    param("SpringSetting", "3", None),
                ],
            },
        ];
        update_setup_in(&db, UpdateSetupPayload { id: 1, sections }).unwrap();

        let text = fs::read_to_string(&path).unwrap();
        assert_eq!(line_of(&text, "RWSetting"), "RWSetting=8");
        assert_eq!(line_of(&text, "CamberSetting"), "CamberSetting=10//-1.0 deg");
        assert_eq!(line_of(&text, "SpringSetting"), "SpringSetting=3//120 N/mm");
        // Non visé : la ligne « par défaut » reste telle quelle.
        assert_eq!(line_of(&text, "PressureSetting"), "PressureSetting=//131 kPa");

        // Relu sans erreur : la ligne sans commentaire n'a pas de texte.
        let back = parse_svm(&text).unwrap();
        let rw = &back.sections[0].params[0];
        assert_eq!((rw.value.as_str(), rw.comment.as_deref()), ("8", None));

        // L'instantané en base dit la même chose que le fichier.
        let snap: SvmFile = serde_json::from_str(&load_setup(&db, 1).unwrap().content_json.unwrap()).unwrap();
        assert_eq!(snap.sections[1].params[0].comment.as_deref(), Some("-1.0 deg"));
        assert_eq!(snap.sections[0].params[0].comment, None);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn a_missing_comment_field_behaves_like_null() {
        // Un appelant qui n'envoie pas le champ : ni texte faux, ni texte juste perdu.
        let sec: SvmSection = serde_json::from_str(
            r#"{"name":"FRONTLEFT","params":[{"key":"CamberSetting","value":"6"},{"key":"SpringSetting","value":"3"}]}"#,
        )
        .unwrap();
        let mut svm = parse_svm(SVM).unwrap();
        apply_section_updates(&mut svm, &[sec]).unwrap();
        let text = write_svm(&svm);
        assert_eq!(line_of(&text, "CamberSetting"), "CamberSetting=6");
        assert_eq!(line_of(&text, "SpringSetting"), "SpringSetting=3//120 N/mm");
    }

    /// Une valeur avec saut de ligne ajouterait des lignes au fichier : refusée,
    /// et aucun réglage du lot n'est appliqué.
    #[test]
    fn a_value_with_a_control_character_is_refused() {
        for bad in ["6\nRWSetting=0", "6\r", "6\u{0}", "\t6"] {
            let mut svm = parse_svm(SVM).unwrap();
            let before = write_svm(&svm);
            let sec = SvmSection {
                name: "FRONTLEFT".into(),
                params: vec![param("SpringSetting", "4", None), param("CamberSetting", bad, None)],
            };
            assert!(apply_section_updates(&mut svm, &[sec]).is_err(), "{bad:?}");
            assert_eq!(write_svm(&svm), before, "{bad:?}");
        }
    }

    #[test]
    fn an_unusable_text_never_breaks_the_file() {
        let mut svm = parse_svm(SVM).unwrap();
        let sec = SvmSection {
            name: "FRONTLEFT".into(),
            params: vec![param("CamberSetting", "6", Some("  ")), param("SpringSetting", "4", Some("a\nb=c"))],
        };
        apply_section_updates(&mut svm, &[sec]).unwrap();
        let text = write_svm(&svm);
        assert_eq!(line_of(&text, "CamberSetting"), "CamberSetting=6");
        assert_eq!(line_of(&text, "SpringSetting"), "SpringSetting=4");
    }

    /// Fichier vidé ou illisible : erreur, le fichier et la base ne bougent pas. Fichier
    /// absent : repli sur la base.
    #[test]
    fn a_damaged_file_is_never_rewritten() {
        let (db, path) = setup_file("damaged", "app");
        let good = serde_json::to_string(&parse_svm(SVM).unwrap()).unwrap();
        get_conn(&db).unwrap().execute("UPDATE setups SET content_json = ?1", params![good]).unwrap();
        let edit = || UpdateSetupPayload {
            id: 1,
            sections: vec![SvmSection { name: "REARWING".into(), params: vec![param("RWSetting", "8", None)] }],
        };
        for damaged in ["", "VehicleClassSetting=\"GT3\"\nUpgra"] {
            fs::write(&path, damaged).unwrap();
            assert!(update_setup_in(&db, edit()).is_err(), "{damaged:?}");
            assert_eq!(fs::read_to_string(&path).unwrap(), damaged);
        }
        // Présent mais illisible (ici : un dossier du même nom).
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        assert!(load_svm_from_disk(&path.to_string_lossy(), Some(&good)).is_err());
        assert_eq!(load_setup(&db, 1).unwrap().content_json.as_deref(), Some(good.as_str()));

        fs::remove_dir(&path).unwrap();
        assert_eq!(load_svm_from_disk(&path.to_string_lossy(), Some(&good)).unwrap().sections.len(), 2);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    /// Setup retouché dans le jeu depuis le dernier scan : c'est le fichier qui est publié.
    #[test]
    fn publishing_reads_the_file_on_disk() {
        let (db, path) = setup_file("publish", "game");
        let old = serde_json::to_string(&parse_svm(SVM).unwrap()).unwrap();
        get_conn(&db).unwrap().execute("UPDATE setups SET content_json = ?1", params![old]).unwrap();
        fs::write(&path, SVM.replace("RWSetting=7//7.0 deg", "RWSetting=9//9.0 deg")).unwrap();
        let (_, text) = shareable_svm(&db, 1, "note").unwrap();
        assert_eq!(line_of(&text, "RWSetting"), "RWSetting=9//9.0 deg");
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn a_game_setup_stays_read_only() {
        let (db, path) = setup_file("game", "game");
        let sections = vec![SvmSection { name: "REARWING".into(), params: vec![param("RWSetting", "8", None)] }];
        assert!(update_setup_in(&db, UpdateSetupPayload { id: 1, sections }).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), SVM);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }
}

#[cfg(test)]
mod share_tests {
    use super::{ascii_file_name, one_line_notes, parse_svm, public_veh_path, write_svm};

    #[test]
    fn file_names_become_plain_ascii() {
        assert_eq!(ascii_file_name("Base sèche · Qualif"), "Base seche - Qualif");
        assert_eq!(ascii_file_name("Spa (Ève Cœur)"), "Spa (Eve Coeur)");
        assert_eq!(ascii_file_name("Straße – Pluie’s V2"), "Strasse - Pluie's V2");
        assert_eq!(ascii_file_name("Setup 🚀  rapide"), "Setup rapide");
        assert_eq!(ascii_file_name("日本"), "Setup");
        assert_eq!(ascii_file_name("Déjà ASCII ok"), "Deja ASCII ok");
    }

    #[test]
    fn veh_path_loses_the_local_install_path() {
        let p = r"C:\Users\chris\Steam\steamapps\common\Le Mans Ultimate\Installed\Vehicles\Mercedes_AMGGT3Evo_2025\1.11\car.veh";
        assert_eq!(public_veh_path(p).as_deref(), Some(r"\Vehicles\Mercedes_AMGGT3Evo_2025\1.11\car.veh"));
        assert_eq!(public_veh_path("D:/Games/LMU/Installed/vehicles/X/1.0/a.veh").as_deref(), Some(r"\vehicles\X\1.0\a.veh"));
        assert_eq!(public_veh_path(r"C:\Users\chris\car.veh"), None);
    }

    #[test]
    fn published_notes_stay_on_one_line_without_comment_marker() {
        assert_eq!(one_line_notes("stable\r\nen sortie // pas d'ABS\t"), "stable  en sortie / pas d'ABS");
    }

    /// Une note brute (saisie dans l'app) ne peut ni ajouter de ligne au fichier
    /// ni être coupée par un `//`.
    #[test]
    fn raw_notes_cannot_break_the_file() {
        let mut svm = parse_svm("VehicleClassSetting=\"GT3\"
[GENERAL]
Notes=\"\"
[REARWING]
RWSetting=7//7.0 deg
").unwrap();
        super::upsert_general_notes(&mut svm, "pluie
[REARWING]
RWSetting=0 // test");
        let text = write_svm(&svm);
        assert_eq!(text.lines().filter(|l| l.starts_with("RWSetting=")).count(), 1);
        let back = parse_svm(&text).unwrap();
        let notes = &back.sections[0].params[0];
        assert_eq!(notes.value, "\"pluie [REARWING] RWSetting=0 / test\"");
        assert!(notes.comment.is_none());
        assert_eq!(back.sections[1].params[0].value, "7");
    }

    #[test]
    fn notes_lose_arrows_and_typographic_signs() {
        use super::plain_note_text as p;
        assert_eq!(p("Base V2 ← #24 : Barre avant −1 · l’avant"), "Base V2 (#24) : Barre avant -1 · l'avant");
        assert_eq!(p("Coach ← Base neutre : cœur…"), "Coach - Base neutre : coeur...");
        assert_eq!(p("Réglage été"), "Réglage été");
        assert_eq!(p("雨 ← "), "雨 - ");
    }

    #[test]
    fn notes_survive_a_write_parse_round_trip() {
        let mut svm = parse_svm("VehicleClassSetting=\"GT3\"\n[GENERAL]\nNotes=\"\"\n[REARWING]\nRWSetting=7//7.0 deg\n").unwrap();
        super::upsert_general_notes(&mut svm, &one_line_notes("a // b\nc"));
        let back = parse_svm(&write_svm(&svm)).unwrap();
        let notes = &back.sections[0].params[0];
        assert_eq!(notes.value, "\"a / b c\"");
        assert!(notes.comment.is_none());
    }
}

#[cfg(test)]
mod rescan_tests {
    use super::*;

    const SVM: &str = "VehicleClassSetting=\"GT3\"\nUpgradeSetting=0\n[REARWING]\nRWSetting=7//7.0 deg\n";

    fn game_dir(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("lmu_rescan_{}_{tag}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("UserData").join("player").join("Settings").join("Spa")).unwrap();
        root
    }

    fn svm(root: &Path, name: &str) -> PathBuf {
        root.join("UserData").join("player").join("Settings").join("Spa").join(name)
    }

    fn id_of(db: &DbState, name: &str) -> i64 {
        get_conn(db)
            .unwrap()
            .query_row("SELECT id FROM setups WHERE name = ?1", params![name], |r| r.get(0))
            .unwrap()
    }

    /// Un `.svm` présent mais illisible (ici : un dossier du même nom) garde sa
    /// ligne et ses métadonnées ; il ne passe pas pour un fichier supprimé.
    #[test]
    fn rescan_keeps_unreadable_setup() {
        let root = game_dir("unreadable");
        fs::write(svm(&root, "A.svm"), SVM).unwrap();
        fs::write(svm(&root, "B.svm"), SVM).unwrap();
        let db = crate::db::state_from(crate::db::open_test_db());
        let lmu = root.to_string_lossy().to_string();

        scan_setups_in(&lmu, &db).unwrap();
        let a = id_of(&db, "A.svm");
        get_conn(&db)
            .unwrap()
            .execute("UPDATE setups SET source = 'app' WHERE id = ?1", params![a])
            .unwrap();

        fs::remove_file(svm(&root, "A.svm")).unwrap();
        fs::create_dir(svm(&root, "A.svm")).unwrap();
        scan_setups_in(&lmu, &db).unwrap();

        let source: String = get_conn(&db)
            .unwrap()
            .query_row("SELECT source FROM setups WHERE id = ?1", params![a], |r| r.get(0))
            .expect("la ligne de A.svm doit survivre");
        assert_eq!(source, "app");
        let _ = fs::remove_dir_all(&root);
    }

    /// Un `.svm` vidé (écriture coupée) garde en base sa dernière bonne lecture.
    #[test]
    fn rescan_keeps_the_last_good_content_of_an_empty_file() {
        let root = game_dir("empty");
        fs::write(svm(&root, "A.svm"), SVM).unwrap();
        let db = crate::db::state_from(crate::db::open_test_db());
        let lmu = root.to_string_lossy().to_string();
        scan_setups_in(&lmu, &db).unwrap();
        let id = id_of(&db, "A.svm");
        let before = load_setup(&db, id).unwrap();

        fs::write(svm(&root, "A.svm"), "").unwrap();
        scan_setups_in(&lmu, &db).unwrap();
        let after = load_setup(&db, id).expect("la ligne doit survivre");
        assert_eq!((after.content_json, after.car), (before.content_json, before.car));
        let _ = fs::remove_dir_all(&root);
    }

    /// Le rescan met à jour les lignes en place : identifiants et métadonnées
    /// propres à la base conservés ; seul un fichier disparu est retiré.
    #[test]
    fn rescan_keeps_ids_and_metadata() {
        let root = game_dir("ids");
        fs::write(svm(&root, "A.svm"), SVM).unwrap();
        fs::write(svm(&root, "B.svm"), SVM).unwrap();
        let db = crate::db::state_from(crate::db::open_test_db());
        let lmu = root.to_string_lossy().to_string();

        scan_setups_in(&lmu, &db).unwrap();
        let (a, b) = (id_of(&db, "A.svm"), id_of(&db, "B.svm"));
        get_conn(&db)
            .unwrap()
            .execute("UPDATE setups SET setup_type = 'Course', linked_session_id = 42 WHERE id = ?1", params![a])
            .unwrap();

        fs::remove_file(svm(&root, "B.svm")).unwrap();
        fs::write(svm(&root, "C.svm"), SVM).unwrap();
        scan_setups_in(&lmu, &db).unwrap();

        assert_eq!(id_of(&db, "A.svm"), a, "l'identifiant de A doit rester stable");
        let (ty, linked): (String, Option<i64>) = get_conn(&db)
            .unwrap()
            .query_row("SELECT setup_type, linked_session_id FROM setups WHERE id = ?1", params![a], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!((ty.as_str(), linked), ("Course", Some(42)));
        let gone: i64 = get_conn(&db)
            .unwrap()
            .query_row("SELECT COUNT(*) FROM setups WHERE id = ?1", params![b], |r| r.get(0))
            .unwrap();
        assert_eq!(gone, 0, "B.svm supprimé du disque doit quitter la base");
        assert!(id_of(&db, "C.svm") > b);
        let _ = fs::remove_dir_all(&root);
    }

    /// Une note « ← #id » d'une ancienne version est nettoyée au scan, sans toucher au
    /// reste du fichier ni à sa date.
    #[test]
    fn rescan_removes_arrows_from_notes() {
        let root = game_dir("arrows");
        let a = svm(&root, "A.svm");
        let text = "VehicleClassSetting=\"GT3\"\r\n[GENERAL]\r\nNotes=\"A ← #24 : TC −1\"\r\n[REARWING]\r\nRWSetting=7//7.0 deg\r\n";
        fs::write(&a, text).unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(86_400);
        fs::File::options().write(true).open(&a).unwrap().set_modified(old).unwrap();
        let before = fs::metadata(&a).unwrap().modified().unwrap();
        let db = crate::db::state_from(crate::db::open_test_db());
        scan_setups_in(&root.to_string_lossy(), &db).unwrap();
        assert_eq!(fs::read_to_string(&a).unwrap(), text.replace("← #24", "(#24)").replace('−', "-"));
        assert_eq!(fs::metadata(&a).unwrap().modified().unwrap(), before, "date gardée");
        let json: String = get_conn(&db)
            .unwrap()
            .query_row("SELECT content_json FROM setups", [], |r| r.get(0))
            .unwrap();
        assert!(json.contains("(#24)") && !json.contains('←'));
        let _ = fs::remove_dir_all(&root);
    }

    /// Un `.svm` Windows-1252 garde ses accents à la lecture et reste en
    /// Windows-1252 après réécriture ; un `.svm` UTF-8 reste en UTF-8.
    #[test]
    fn cp1252_setup_round_trips() {
        let root = game_dir("enc");
        let latin = svm(&root, "Latin.svm");
        let mut bytes = SVM.as_bytes().to_vec();
        bytes.extend_from_slice(b"Notes=\"R\xe9glage \x80 pluie\"\n");
        fs::write(&latin, &bytes).unwrap();

        let (text, cp1252) = decode_svm_bytes(&fs::read(&latin).unwrap());
        assert!(cp1252);
        assert!(text.contains("Réglage € pluie"), "{text}");

        write_svm_atomic(&latin, &text, false).unwrap();
        assert_eq!(fs::read(&latin).unwrap(), bytes, "encodage d'origine perdu");

        let utf8 = svm(&root, "Utf8.svm");
        fs::write(&utf8, "Notes=\"Réglage\"\n").unwrap();
        write_svm_atomic(&utf8, "Notes=\"Réglage sec\"\n", false).unwrap();
        assert_eq!(fs::read_to_string(&utf8).unwrap(), "Notes=\"Réglage sec\"\n");
        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod diff_tests {
    use super::{diff_svm, parse_svm};

    #[test]
    fn diff_marks_changed_and_missing_keys() {
        let a = parse_svm("VehicleClassSetting=\"GT3\"\n[REARWING]\nRWSetting=7//7.0 deg\n[CONTROLS]\nRearBrakeSetting=33//48.8:51.2\n").unwrap();
        let b = parse_svm("VehicleClassSetting=\"GT3\"\n[REARWING]\nRWSetting=8//7.5 deg\n[CONTROLS]\nRearBrakeSetting=33//48.8:51.2\nTractionControlMapSetting=6//6\n").unwrap();
        let d = diff_svm(&a, &b);
        let rw = d.iter().find(|s| s.name == "REARWING").unwrap();
        assert!(rw.params[0].is_diff, "aileron changé");
        let ctrl = d.iter().find(|s| s.name == "CONTROLS").unwrap();
        let bias = ctrl.params.iter().find(|p| p.key == "RearBrakeSetting").unwrap();
        assert!(!bias.is_diff, "répartition identique");
        let tc = ctrl.params.iter().find(|p| p.key == "TractionControlMapSetting").unwrap();
        assert!(tc.is_diff && tc.value_a.is_empty(), "clé absente d'un côté = écart");
    }
}

#[cfg(test)]
mod class_tests {
    use super::{extract_car_class, extract_car_name};

    #[test]
    fn innovative_setup_class_and_name() {
        // Nom du jeu (1.5) : classe « Innovative ».
        assert_eq!(extract_car_class("Innovative Chevrolet Camaro ZL1 WEC2023"), "Innovative");
        assert_eq!(extract_car_name("Innovative Chevrolet Camaro ZL1 WEC2023"), "Chevrolet Camaro ZL1");
        // Valeur réelle d'un .svm sauvé par LMU 1.5 (`INO_ChevG56_Balanced_WatkinsGlen.svm`).
        let real = "Chevrolet_Camaro_ZL1 Innovative WEC2023";
        assert_eq!(extract_car_class(real), "Innovative");
        assert_eq!(extract_car_name(real), "Chevrolet Camaro ZL1");
        // Les classes connues ne bougent pas.
        assert_eq!(extract_car_class("Hypercar Porsche 963 WEC2024"), "Hypercar");
        assert_eq!(extract_car_class("LMGT3 BMW M4"), "GT3");
        assert_eq!(extract_car_class("Inconnue"), "Unknown");
    }
}

#[cfg(test)]
mod file_import_tests {
    use super::*;
    use std::io::Write;

    const SVM: &str = "VehicleClassSetting=\"Porsche 963 Hypercar\"\nUpgradeSetting=0\n[REARWING]\nRWSetting=7//7.0 deg\n";

    #[test]
    fn a_zip_gives_only_its_setups_and_flags_unreadable_ones() {
        let base = std::env::temp_dir().join(format!("lmu_setupfile_{}", std::process::id()));
        fs::create_dir_all(&base).unwrap();
        let zp = base.join("GO_Spa_963.zip");
        {
            let mut w = zip::ZipWriter::new(fs::File::create(&zp).unwrap());
            let o = zip::write::SimpleFileOptions::default();
            for (n, c) in [
                ("Spa/Porsche/Q.svm", SVM),
                ("Spa/Porsche/R.SVM", SVM),
                ("lisez-moi.txt", "non"),
                ("vide.svm", "rien"),
                ("../evil.svm", SVM),
            ] {
                w.start_file(n, o).unwrap();
                w.write_all(c.as_bytes()).unwrap();
            }
            w.finish().unwrap();
        }
        let got = read_setup_file(&zp).unwrap();
        let names: Vec<_> = got.iter().map(|c| (c.entry.as_str(), c.readable)).collect();
        assert_eq!(names, vec![("Spa/Porsche/Q.svm", true), ("Spa/Porsche/R.SVM", true), ("vide.svm", false)]);
        assert_eq!(got[0].name, "Q");
        assert_eq!(got[0].source, "GO_Spa_963.zip");
        assert!(!got[0].car.is_empty());

        let one = base.join("Course.svm");
        fs::write(&one, SVM).unwrap();
        let got = read_setup_file(&one).unwrap();
        assert_eq!((got.len(), got[0].name.as_str(), got[0].readable), (1, "Course", true));
        assert!(read_setup_file(&base.join("x.txt")).is_err());
        let _ = fs::remove_dir_all(base);
    }

    /// Un fichier importé en Windows-1252 garde ses accents.
    #[test]
    fn an_imported_cp1252_setup_keeps_its_accents() {
        let mut bytes = SVM.as_bytes().to_vec();
        bytes.extend_from_slice(b"[GENERAL]\nNotes=\"R\xe9gl\xe9 \xe0 Spa\"\n");
        let c = candidate_of("a.svm", "a.svm", &bytes);
        assert!(c.readable);
        assert!(c.content.contains("Réglé à Spa"), "{}", c.content);
    }

    // Vraie Corbeille de l'utilisateur : lancé à la main (`cargo test -- --ignored`).
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn a_deleted_setup_goes_to_the_recycle_bin() {
        let base = std::env::temp_dir().join(format!("lmu_trash_{}", std::process::id()));
        fs::create_dir_all(&base).unwrap();
        let f = base.join("a supprimer.svm");
        fs::write(&f, SVM).unwrap();
        move_to_trash(&f).unwrap();
        assert!(!f.exists());
        let _ = fs::remove_dir_all(base);
    }
}

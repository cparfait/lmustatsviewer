//! Circuits non officiels (D-64) : installe un circuit modé dans le jeu, puis le retire.
//!
//! Un mod de circuit LMU ajoute un dossier sous `Installed\Locations` et remplace
//! `Core\Shared\BoP.mas` et `Core\Shared\Championship.mas`. L'app ne copie que ça :
//! tout autre fichier du mod (scripts `.bat`…) est ignoré et signalé, rien n'est lancé.
//!
//! - Chemins fixés ici : jeu = `lmu_path` de la config, mod = dossier choisi dans la
//!   boîte ouverte par Rust (`PICKED`). La page ne passe jamais de chemin.
//! - Un mod actif au plus ; jeu lancé → refus ; un dossier de circuit existant n'est
//!   jamais écrasé ; échec pendant la copie → tout est défait.
//! - Sauvegarde des `.mas` d'origine datée par le build Steam. Au retour, elle n'est
//!   remise que si les `.mas` du mod sont encore là et que le jeu n'a pas changé de build.
//!
//! Erreurs : codes courts (`game_running`, `mod_active`…), traduits par la page.

use crate::db::{self, DbState};
use crate::commands::tools::{lmu_running, LMU_STEAM_APPID};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

/// Fichiers du jeu qu'un mod de circuit remplace (`Core\Shared`).
const MAS_FILES: [&str; 2] = ["BoP.mas", "Championship.mas"];
/// Fichiers ignorés listés au plus (le reste est compté).
const MAX_IGNORED: usize = 12;

type R<T> = Result<T, String>;

/// Un `.mas` remplacé : empreintes de l'original (sauvegardé) et de celui du mod.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModFile {
    pub name: String,
    pub original: String,
    pub modded: String,
}

/// Mod installé par l'app (`track_mods/state.json`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveMod {
    pub id: String,
    pub name: String,
    pub version: String,
    /// Version du jeu visée par le mod (`1.4200`), vide si inconnue.
    pub target_game_version: String,
    /// Dossiers ajoutés sous `Installed\Locations`.
    pub locations: Vec<String>,
    pub files: Vec<ModFile>,
    /// Version du jeu et build Steam au moment de l'installation.
    pub game_version: String,
    pub build_id: String,
    pub installed_at: i64,
    /// Dossier d'attente d'où viennent les circuits (D-64 §12) : ils y retournent au retour
    /// au mode officiel. Absent (installation d'avant) : ils sont supprimés.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staged: Option<PathBuf>,
}

/// Informations lues dans la page (catalogue) : métadonnées seules, aucun chemin.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub target_game_version: String,
}

/// Dossier de mod choisi, analysé.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModCandidate {
    /// Nom du dossier choisi (affichage).
    pub folder: String,
    pub locations: Vec<String>,
    pub mas: Vec<String>,
    /// Fichiers du mod que l'app ne copie pas (chemins relatifs, `MAX_IGNORED` au plus).
    pub ignored: Vec<String>,
    pub ignored_count: usize,
    pub size_mb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackModsStatus {
    pub lmu_path_ok: bool,
    pub game_version: Option<String>,
    pub build_id: Option<String>,
    pub game_running: bool,
    pub active: Option<ActiveMod>,
    /// `official` | `mod` | `replaced` (mod actif mais `.mas` remplacés, mise à jour).
    pub files: &'static str,
    /// Build Steam différent de celui de l'installation.
    pub game_updated: bool,
    /// Le jeu vérifie ses fichiers au démarrage (1.5 et après) : activation refusée (D-64 §15).
    pub blocked: bool,
    /// Dernier mod installé, pour le remettre d'un clic (interrupteur de la vue d'ensemble).
    pub last: Option<LastModInfo>,
    /// Tous les mods déjà installés une fois (bibliothèque), pour changer de circuit d'un clic.
    pub library: Vec<LastModInfo>,
    /// Circuits non officiels présents dans `Installed\Locations` (scan du jeu).
    pub unofficial: Vec<InstalledTrack>,
    /// Sauvegardes laissées par les scripts des mods (`LMU_Mod_Backup\<circuit>`).
    pub mod_backups: Vec<String>,
}

/// Circuit trouvé dans `Installed\Locations`, lu dans sa fiche `.mft`.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledTrack {
    pub folder: String,
    pub name: String,
    pub author: String,
    /// Version du circuit (sous-dossier le plus récent / `Version=` du `.mft`).
    pub version: String,
    /// Installé par l'app (mod actif).
    pub by_app: bool,
}

/// Dernier mod installé (`track_mods/last.json`) : son dossier, choisi dans la boîte
/// ouverte par Rust, et sa fiche. Gardé après le retour au mode officiel.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct LastMod {
    root: PathBuf,
    meta_id: String,
    meta_name: String,
    meta_version: String,
    meta_target: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LastModInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub target_game_version: String,
    /// Son dossier est-il toujours là, complet ?
    pub available: bool,
}

/// Issue du retour au mode officiel.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RestoreOutcome {
    /// Sauvegarde remise (ou fichiers déjà d'origine).
    Restored,
    /// `.mas` déjà remplacés par une mise à jour : sauvegarde périmée, pas remise.
    Replaced,
    /// `.mas` du mod en place mais le jeu a changé de build : vérifier les fichiers dans Steam.
    VerifySteam,
    /// Aucun mod actif.
    None,
}

static PICKED: Mutex<Option<(PathBuf, ModCandidate)>> = Mutex::new(None);

fn picked() -> std::sync::MutexGuard<'static, Option<(PathBuf, ModCandidate)>> {
    PICKED.lock().unwrap_or_else(|e| e.into_inner())
}

// ─── Lecture du jeu ─────────────────────────────────────────────────────────

fn lmu_path(db: &DbState) -> R<PathBuf> {
    db::config_get(db, "lmu_path")
        .ok()
        .flatten()
        .map(|p| PathBuf::from(p.trim()))
        .filter(|p| p.join("Core").join("Shared").join("Championship.mas").is_file())
        .ok_or_else(|| "no_game_path".to_string())
}

/// LMU 1.5 et après contrôle ses fichiers d'installation au démarrage (`ContentInteg`) et se
/// ferme si `BoP.mas` ou `Championship.mas` a changé : un circuit modé ne peut plus tourner
/// (constaté le 13/12/2026, D-64 §15). `1.5000` → oui ; `1.4300` → non ; illisible → non.
pub fn checks_its_files(game_version: &str) -> bool {
    game_version.trim().parse::<f64>().is_ok_and(|v| v >= 1.5)
}

/// `Core\Version.txt`, première ligne (`1.5000`).
pub fn game_version(lmu: &Path) -> Option<String> {
    let s = fs::read_to_string(lmu.join("Core").join("Version.txt")).ok()?;
    s.lines().next().map(|l| l.trim().to_string()).filter(|l| !l.is_empty())
}

/// `buildid` du manifeste Steam (`steamapps\appmanifest_2399420.acf`).
pub fn build_id(lmu: &Path) -> Option<String> {
    let acf = lmu.parent()?.parent()?.join(format!("appmanifest_{LMU_STEAM_APPID}.acf"));
    parse_build_id(&fs::read_to_string(acf).ok()?)
}

fn parse_build_id(acf: &str) -> Option<String> {
    acf.lines().find_map(|l| {
        let mut parts = l.split('"').filter(|p| !p.trim().is_empty());
        if parts.next()?.eq_ignore_ascii_case("buildid") {
            parts.next().map(|v| v.to_string())
        } else {
            None
        }
    })
}

fn sha256_file(p: &Path) -> Option<String> {
    let bytes = fs::read(p).ok()?;
    let d = ring::digest::digest(&ring::digest::SHA256, &bytes);
    Some(d.as_ref().iter().map(|b| format!("{b:02x}")).collect())
}

fn shared(lmu: &Path, name: &str) -> PathBuf {
    lmu.join("Core").join("Shared").join(name)
}

fn locations_dir(lmu: &Path) -> PathBuf {
    lmu.join("Installed").join("Locations")
}

/// Nom de dossier simple (pas de chemin, pas de `..`).
fn valid_location(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.contains(['/', '\\', ':'])
        && name.trim() == name
}

// ─── Scan du jeu ────────────────────────────────────────────────────────────

/// `1.32` < `1.4` < `1.40`… : comparaison par nombres, segment par segment.
fn version_key(v: &str) -> Vec<u64> {
    v.split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

/// Champs `clé=valeur` d'une fiche `.mft` (texte lu sans exiger d'UTF-8).
fn mft_field(text: &str, key: &str) -> Option<String> {
    text.lines().find_map(|l| {
        let (k, v) = l.split_once('=')?;
        k.trim().eq_ignore_ascii_case(key).then(|| v.trim().to_string())
    })
}

/// Fiche d'un dossier de circuit : son sous-dossier de version le plus récent et son `.mft`.
/// `None` : officiel (Studio 397, `Origin=0`) ou illisible.
fn read_track(dir: &Path) -> Option<(InstalledTrack, bool)> {
    let folder = dir.file_name()?.to_string_lossy().to_string();
    let latest = fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .max_by(|a, b| version_key(a).cmp(&version_key(b)))?;
    let mft = fs::read_dir(dir.join(&latest))
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("mft")))?;
    let text = String::from_utf8_lossy(&fs::read(mft).ok()?).to_string();
    let author = mft_field(&text, "Author").unwrap_or_default();
    let official = mft_field(&text, "Origin").as_deref() == Some("0") && author.contains("Studio 397");
    let track = InstalledTrack {
        name: mft_field(&text, "Name").filter(|n| !n.is_empty()).unwrap_or_else(|| folder.clone()),
        version: mft_field(&text, "Version").filter(|v| !v.is_empty()).unwrap_or(latest),
        folder,
        author,
        by_app: false,
    };
    Some((track, official))
}

/// Circuits non officiels présents dans le jeu, triés par dossier.
pub fn scan_unofficial(lmu: &Path, by_app: &[String]) -> Vec<InstalledTrack> {
    let Ok(rd) = fs::read_dir(locations_dir(lmu)) else { return Vec::new() };
    let mut out: Vec<InstalledTrack> = rd
        .flatten()
        .filter(|e| e.path().is_dir())
        .filter_map(|e| read_track(&e.path()))
        .filter(|(_, official)| !official)
        .map(|(mut t, _)| {
            t.by_app = by_app.iter().any(|l| l.eq_ignore_ascii_case(&t.folder));
            t
        })
        .collect();
    out.sort_by(|a, b| a.folder.cmp(&b.folder));
    out
}

/// Dossiers `LMU_Mod_Backup\*` laissés par les `InstallMod.bat` des mods.
fn scan_mod_backups(lmu: &Path) -> Vec<String> {
    let Ok(rd) = fs::read_dir(lmu.join("LMU_Mod_Backup")) else { return Vec::new() };
    let mut v: Vec<String> =
        rd.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().to_string()).collect();
    v.sort();
    v
}

// ─── Analyse du dossier du mod ──────────────────────────────────────────────

/// Racine du mod : le dossier choisi, son sous-dossier `Le Mans Ultimate`, ou son
/// unique sous-dossier, s'il contient `Core\Shared\Championship.mas`.
fn find_mod_root(picked: &Path) -> Option<PathBuf> {
    let ok = |p: &Path| shared(p, "Championship.mas").is_file();
    if ok(picked) {
        return Some(picked.to_path_buf());
    }
    let lmu = picked.join("Le Mans Ultimate");
    if ok(&lmu) {
        return Some(lmu);
    }
    let subs: Vec<PathBuf> = fs::read_dir(picked)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    match subs.as_slice() {
        [one] if ok(one) => Some(one.clone()),
        [one] => find_mod_root(one).filter(|r| r.parent() == Some(one.as_path())),
        _ => None,
    }
}

fn walk(dir: &Path, out: &mut Vec<(PathBuf, u64)>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            walk(&p, out);
        } else if let Ok(m) = e.metadata() {
            out.push((p, m.len()));
        }
    }
}

/// Chemin d'une entrée du zip, relatif au dossier « Le Mans Ultimate » du mod, si c'est
/// un fichier à garder : `Installed/Locations/<circuit>/…` ou un des deux `.mas` de
/// `Core/Shared`. Tout le reste (scripts, notices) est laissé dans l'archive.
fn zip_keep(parts: &[String]) -> Option<Vec<String>> {
    let start = parts
        .iter()
        .position(|p| p.eq_ignore_ascii_case("Le Mans Ultimate"))
        .map(|i| i + 1)
        .unwrap_or(0);
    let rel = &parts[start..];
    let keep = match rel {
        [a, b, f] => {
            a.eq_ignore_ascii_case("Core")
                && b.eq_ignore_ascii_case("Shared")
                && MAS_FILES.iter().any(|m| m.eq_ignore_ascii_case(f))
        }
        [a, b, loc, _, ..] => {
            a.eq_ignore_ascii_case("Installed") && b.eq_ignore_ascii_case("Locations") && valid_location(loc)
        }
        _ => false,
    };
    keep.then(|| rel.to_vec())
}

/// Plafonds d'un `.zip` de mod, très au-dessus des plus gros circuits (quelques Go) : ils
/// arrêtent une archive piégée, minuscule mais qui remplirait le disque une fois ouverte.
const ZIP_MAX_BYTES: u64 = 40 * 1024 * 1024 * 1024;
const ZIP_MAX_ENTRIES: usize = 200_000;

/// Extrait d'un `.zip` de mod les seuls fichiers utiles, dans un dossier du même nom sous
/// `into`, le dossier d'attente (`Bathurst_LMU.zip` → `LMU_Mods\Bathurst_LMU`). Déjà extrait :
/// le dossier est repris tel quel. Les chemins passent par `enclosed_name` (pas de `..`,
/// pas de chemin absolu) puis par `zip_keep`.
fn extract_mod_zip(zip_path: &Path, into: &Path) -> R<PathBuf> {
    extract_mod_zip_capped(zip_path, into, ZIP_MAX_BYTES, ZIP_MAX_ENTRIES)
}

/// `max_bytes` compte les octets vraiment écrits : la taille annoncée par l'archive peut
/// mentir. Au-delà, `zip_too_big` et tout ce qui a été extrait est effacé.
fn extract_mod_zip_capped(zip_path: &Path, into: &Path, max_bytes: u64, max_entries: usize) -> R<PathBuf> {
    use std::io::Read;
    let stem = zip_path.file_stem().ok_or("not_a_mod")?;
    fs::create_dir_all(into).map_err(|e| format!("io:{e}"))?;
    let dest = into.join(stem);
    if find_mod_root(&dest).is_some() {
        return Ok(dest);
    }
    if dest.exists() {
        return Err(format!("zip_dest_exists:{}", dest.display()));
    }
    let file = fs::File::open(zip_path).map_err(|e| format!("io:{e}"))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| "bad_zip".to_string())?;
    if archive.len() > max_entries {
        return Err("zip_too_big".into());
    }
    let tmp = dest.with_file_name(format!("{}.extracting", stem.to_string_lossy()));
    let _ = fs::remove_dir_all(&tmp);
    let out = tmp.join("Le Mans Ultimate");
    let result = (|| -> R<usize> {
        let mut n = 0;
        let mut left = max_bytes;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|_| "bad_zip".to_string())?;
            if entry.is_dir() {
                continue;
            }
            let Some(name) = entry.enclosed_name() else { continue };
            let parts: Vec<String> = name
                .components()
                .filter_map(|c| match c {
                    std::path::Component::Normal(p) => Some(p.to_string_lossy().to_string()),
                    _ => None,
                })
                .collect();
            let Some(rel) = zip_keep(&parts) else { continue };
            let target = rel.iter().fold(out.clone(), |p, c| p.join(c));
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("io:{e}"))?;
            }
            let mut f = fs::File::create(&target).map_err(|e| format!("io:{e}"))?;
            let written = std::io::copy(&mut entry.by_ref().take(left.saturating_add(1)), &mut f).map_err(|e| format!("io:{e}"))?;
            if written > left {
                return Err("zip_too_big".into());
            }
            left -= written;
            n += 1;
        }
        Ok(n)
    })();
    match result {
        Ok(_) if find_mod_root(&tmp).is_some() => {
            fs::rename(&tmp, &dest).map_err(|e| format!("io:{e}"))?;
            Ok(dest)
        }
        Ok(_) => {
            let _ = fs::remove_dir_all(&tmp);
            Err("not_a_mod".into())
        }
        Err(e) => {
            let _ = fs::remove_dir_all(&tmp);
            Err(e)
        }
    }
}

fn analyze(picked: &Path) -> R<(PathBuf, ModCandidate)> {
    let root = find_mod_root(picked).ok_or("not_a_mod")?;
    let mut locations: Vec<String> = fs::read_dir(locations_dir(&root))
        .map_err(|_| "no_location")?
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| valid_location(n))
        .collect();
    locations.sort();
    if locations.is_empty() {
        return Err("no_location".into());
    }
    let mas: Vec<String> =
        MAS_FILES.iter().filter(|m| shared(&root, m).is_file()).map(|m| m.to_string()).collect();

    let mut files = Vec::new();
    walk(&root, &mut files);
    let loc_root = locations_dir(&root);
    let mut size = 0u64;
    let mut ignored = Vec::new();
    for (p, len) in files {
        let copied = p.starts_with(&loc_root) || mas.iter().any(|m| p == shared(&root, m));
        if copied {
            size += len;
        } else {
            ignored.push(p.strip_prefix(&root).unwrap_or(&p).to_string_lossy().to_string());
        }
    }
    ignored.sort();
    let ignored_count = ignored.len();
    ignored.truncate(MAX_IGNORED);
    let folder = picked.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    Ok((root, ModCandidate { folder, locations, mas, ignored, ignored_count, size_mb: size.div_ceil(1024 * 1024) }))
}

// ─── Installation / retour ──────────────────────────────────────────────────

/// Dossier d'attente des circuits (D-64 §12) : `LMU_Mods` à la racine de la bibliothèque Steam
/// du jeu (`D:\SteamLibrary\LMU_Mods`), donc sur le même disque : activer ou désactiver un
/// circuit n'est qu'un déplacement de dossier, instantané. Hors du dossier du jeu.
pub fn staging_dir(lmu: &Path) -> PathBuf {
    lmu.parent()
        .and_then(Path::parent)
        .and_then(Path::parent)
        .unwrap_or(lmu)
        .join("LMU_Mods")
}

const STAGING_KEY: &str = "track_mods_dir";

/// Dossier d'attente en vigueur : celui de la configuration, sinon celui proposé.
fn staging_of(db: &DbState, lmu: &Path) -> PathBuf {
    db::config_get(db, STAGING_KEY)
        .ok()
        .flatten()
        .map(|p| PathBuf::from(p.trim()))
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| staging_dir(lmu))
}

/// Mémorisé dès sa première utilisation (installation, import) : il apparaît alors avec les
/// autres chemins de la Configuration.
fn remember_staging(db: &DbState, staging: &Path) {
    if db::config_get(db, STAGING_KEY).ok().flatten().is_none() {
        let _ = db::config_set(db, STAGING_KEY, &staging.to_string_lossy());
    }
}

/// Même disque (même préfixe de volume) : l'activation est un simple déplacement.
fn same_drive(a: &Path, b: &Path) -> bool {
    let vol = |p: &Path| p.components().next().map(|c| c.as_os_str().to_string_lossy().to_lowercase());
    vol(a) == vol(b)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StagingInfo {
    pub path: String,
    /// Mémorisé dans la configuration (choisi ou déjà utilisé).
    pub saved: bool,
    /// Sur le disque du jeu : activation instantanée.
    pub same_drive: bool,
}

/// Déplace un dossier ; d'un disque à l'autre (renommage impossible), copie puis suppression.
fn move_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    copy_dir(src, dst)?;
    fs::remove_dir_all(src)
}

/// Range un mod dans le dossier d'attente (une seule fois) : copie des seuls circuits et
/// `.mas` depuis le dossier choisi, qui n'est pas modifié. Déjà rangé : rendu tel quel.
fn adopt(staging: &Path, root: &Path, cand: &ModCandidate, id: &str) -> R<PathBuf> {
    if root.starts_with(staging) {
        return Ok(root.to_path_buf());
    }
    let safe: String = id.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    let dir = staging.join(if safe.is_empty() { "mod".to_string() } else { safe });
    let tmp = dir.with_extension("copying");
    let _ = fs::remove_dir_all(&tmp);
    let out = tmp.join("Le Mans Ultimate");
    let r = (|| -> std::io::Result<()> {
        for l in &cand.locations {
            copy_dir(&locations_dir(root).join(l), &locations_dir(&out).join(l))?;
        }
        fs::create_dir_all(out.join("Core").join("Shared"))?;
        for m in &cand.mas {
            fs::copy(shared(root, m), shared(&out, m))?;
        }
        Ok(())
    })();
    if let Err(e) = r {
        let _ = fs::remove_dir_all(&tmp);
        return Err(format!("io:{e}"));
    }
    let _ = fs::remove_dir_all(&dir);
    fs::rename(&tmp, &dir).map_err(|e| format!("io:{e}"))?;
    Ok(dir.join("Le Mans Ultimate"))
}

fn copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for e in fs::read_dir(src)? {
        let e = e?;
        let to = dst.join(e.file_name());
        if e.file_type()?.is_dir() {
            copy_dir(&e.path(), &to)?;
        } else {
            fs::copy(e.path(), &to)?;
        }
    }
    Ok(())
}

fn state_path(data: &Path) -> PathBuf {
    data.join("state.json")
}

/// Bibliothèque des mods déjà installés (`track_mods/library.json`), le plus récent en tête :
/// leur dossier, choisi dans la boîte ouverte par Rust, et leur fiche. Gardée après le retour.
fn library_path(data: &Path) -> PathBuf {
    data.join("library.json")
}

fn read_library(data: &Path) -> Vec<LastMod> {
    if let Some(v) = fs::read_to_string(library_path(data)).ok().and_then(|t| serde_json::from_str(&t).ok()) {
        return v;
    }
    // Avant la bibliothèque : seul le dernier mod était retenu (`last.json`).
    fs::read_to_string(data.join("last.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<LastMod>(&t).ok())
        .into_iter()
        .collect()
}

fn read_last(data: &Path) -> Option<LastMod> {
    read_library(data).into_iter().next()
}

fn write_last(data: &Path, root: &Path, meta: &ModMeta) {
    let entry = LastMod {
        root: root.to_path_buf(),
        meta_id: meta.id.clone(),
        meta_name: meta.name.clone(),
        meta_version: meta.version.clone(),
        meta_target: meta.target_game_version.clone(),
    };
    let mut lib = read_library(data);
    lib.retain(|l| l.meta_id != entry.meta_id && l.root != entry.root);
    lib.insert(0, entry);
    if let Ok(json) = serde_json::to_string_pretty(&lib) {
        let _ = fs::write(library_path(data), json);
        let _ = fs::remove_file(data.join("last.json"));
    }
}

fn info_of(l: LastMod) -> LastModInfo {
    LastModInfo {
        available: find_mod_root(&l.root).is_some(),
        id: l.meta_id,
        name: l.meta_name,
        version: l.meta_version,
        target_game_version: l.meta_target,
    }
}

/// Remet le dernier mod installé, depuis son dossier s'il est toujours là.
fn reinstall_last(lmu: &Path, data: &Path, staging: &Path, now: i64) -> R<ActiveMod> {
    let id = read_last(data).ok_or("no_last")?.meta_id;
    switch_to(lmu, data, staging, &id, now)
}

/// Installe un mod de la bibliothèque ; si un autre est en place, revient d'abord au mode
/// officiel. Refusé (`switch_unsafe`) si ce retour ne remettrait pas les fichiers d'origine
/// (jeu mis à jour entre-temps) : l'utilisateur passe alors par « Revenir au mode officiel ».
fn switch_to(lmu: &Path, data: &Path, staging: &Path, id: &str, now: i64) -> R<ActiveMod> {
    let entry = read_library(data).into_iter().find(|l| l.meta_id == id).ok_or("no_last")?;
    // Refus avant de retirer le circuit en place : on ne change rien pour rien.
    if game_version(lmu).is_some_and(|v| checks_its_files(&v)) {
        return Err("game_checks_files".into());
    }
    if let Some(st) = read_state(data).filter(|st| st.id == id) {
        return Ok(st);
    }
    let (root, cand) = analyze(&entry.root).map_err(|_| "no_last".to_string())?;
    if let Some(st) = read_state(data) {
        let current: Vec<Option<String>> = st.files.iter().map(|f| sha256_file(&shared(lmu, &f.name))).collect();
        let same_build = build_id(lmu).unwrap_or_default() == st.build_id;
        if restore_decision(&current, &st.files, same_build) != RestoreOutcome::Restored {
            return Err("switch_unsafe".into());
        }
        restore_from(lmu, data)?;
    }
    let meta = ModMeta {
        id: entry.meta_id,
        name: entry.meta_name,
        version: entry.meta_version,
        target_game_version: entry.meta_target,
    };
    install_into(lmu, data, staging, &root, &cand, &meta, now)
}

fn backup_dir(data: &Path) -> PathBuf {
    data.join("backup")
}

pub fn read_state(data: &Path) -> Option<ActiveMod> {
    serde_json::from_str(&fs::read_to_string(state_path(data)).ok()?).ok()
}

/// Copie le mod dans le jeu. `data` : dossier de l'app réservé (`track_mods`).
fn install_into(lmu: &Path, data: &Path, staging: &Path, root: &Path, cand: &ModCandidate, meta: &ModMeta, now: i64) -> R<ActiveMod> {
    if read_state(data).is_some() {
        return Err("mod_active".into());
    }
    if game_version(lmu).is_some_and(|v| checks_its_files(&v)) {
        return Err("game_checks_files".into());
    }
    // Un circuit modé posé hors de l'app : ses `.mas` sont peut-être déjà en place, la
    // sauvegarde ne serait pas celle du jeu. On refuse tant qu'il est là.
    if let Some(t) = scan_unofficial(lmu, &[]).first() {
        return Err(format!("foreign_mod:{}", t.name));
    }
    let locs = locations_dir(lmu);
    if let Some(l) = cand.locations.iter().find(|l| !valid_location(l) || locs.join(l).exists()) {
        return Err(format!("location_exists:{l}"));
    }
    if cand.mas.is_empty() {
        return Err("not_a_mod".into());
    }
    // 0. Rangement dans le dossier d'attente (copie longue, avant de toucher au jeu).
    let root = &adopt(staging, root, cand, &meta.id)?;

    // 1. Sauvegarde des `.mas` d'origine.
    let backup = backup_dir(data);
    let _ = fs::remove_dir_all(&backup);
    fs::create_dir_all(&backup).map_err(|e| format!("io:{e}"))?;
    let mut files = Vec::new();
    for m in &cand.mas {
        let orig = shared(lmu, m);
        let original = sha256_file(&orig).ok_or_else(|| format!("io:{m}"))?;
        let modded = sha256_file(&shared(root, m)).ok_or_else(|| format!("io:{m}"))?;
        fs::copy(&orig, backup.join(m)).map_err(|e| format!("io:{e}"))?;
        files.push(ModFile { name: m.clone(), original, modded });
    }

    // 2. Circuits déplacés du dossier d'attente vers le jeu, `.mas` copiés ; au premier échec,
    //    tout est défait.
    let mut done: Vec<String> = Vec::new();
    let result = (|| -> std::io::Result<()> {
        fs::create_dir_all(&locs)?;
        for l in &cand.locations {
            move_dir(&locations_dir(root).join(l), &locs.join(l))?;
            done.push(l.clone());
        }
        for m in &cand.mas {
            fs::copy(shared(root, m), shared(lmu, m))?;
        }
        Ok(())
    })();
    if let Err(e) = result {
        for l in &done {
            let _ = move_dir(&locs.join(l), &locations_dir(root).join(l));
        }
        for m in &cand.mas {
            let _ = fs::copy(backup.join(m), shared(lmu, m));
        }
        let _ = fs::remove_dir_all(&backup);
        return Err(format!("io:{e}"));
    }

    let active = ActiveMod {
        id: meta.id.clone(),
        name: meta.name.clone(),
        version: meta.version.clone(),
        target_game_version: meta.target_game_version.clone(),
        locations: cand.locations.clone(),
        files,
        game_version: game_version(lmu).unwrap_or_default(),
        build_id: build_id(lmu).unwrap_or_default(),
        installed_at: now,
        staged: Some(root.to_path_buf()),
    };
    let json = serde_json::to_string_pretty(&active).map_err(|e| e.to_string())?;
    fs::write(state_path(data), json).map_err(|e| format!("io:{e}"))?;
    write_last(data, root, meta);
    Ok(active)
}

/// Que faire des `.mas` au retour : décision pure (D-64 §5).
fn restore_decision(current: &[Option<String>], files: &[ModFile], same_build: bool) -> RestoreOutcome {
    let all = |pick: fn(&ModFile) -> &String| {
        current.len() == files.len() && current.iter().zip(files).all(|(c, f)| c.as_ref() == Some(pick(f)))
    };
    if all(|f| &f.modded) {
        if same_build {
            RestoreOutcome::Restored
        } else {
            RestoreOutcome::VerifySteam
        }
    } else if all(|f| &f.original) {
        RestoreOutcome::Restored
    } else {
        RestoreOutcome::Replaced
    }
}

fn restore_from(lmu: &Path, data: &Path) -> R<RestoreOutcome> {
    let Some(st) = read_state(data) else { return Ok(RestoreOutcome::None) };
    let current: Vec<Option<String>> = st.files.iter().map(|f| sha256_file(&shared(lmu, &f.name))).collect();
    let same_build = build_id(lmu).unwrap_or_default() == st.build_id;
    let outcome = restore_decision(&current, &st.files, same_build);
    let backup = backup_dir(data);
    if outcome == RestoreOutcome::Restored {
        for (f, cur) in st.files.iter().zip(&current) {
            if cur.as_ref() != Some(&f.original) {
                fs::copy(backup.join(&f.name), shared(lmu, &f.name)).map_err(|e| format!("io:{e}"))?;
            }
        }
    }
    let locs = locations_dir(lmu);
    for l in st.locations.iter().filter(|l| valid_location(l)) {
        let p = locs.join(l);
        if !p.exists() {
            continue;
        }
        // Retour au dossier d'attente, pour la prochaine activation ; sinon suppression.
        match &st.staged {
            Some(s) if !locations_dir(s).join(l).exists() => {
                move_dir(&p, &locations_dir(s).join(l)).map_err(|e| format!("io:{e}"))?
            }
            _ => fs::remove_dir_all(&p).map_err(|e| format!("io:{e}"))?,
        }
    }
    let _ = fs::remove_dir_all(&backup);
    fs::remove_file(state_path(data)).map_err(|e| format!("io:{e}"))?;
    Ok(outcome)
}

fn status_of(lmu: Option<&Path>, data: &Path, running: bool) -> TrackModsStatus {
    let active = read_state(data);
    let (game_v, build) = match lmu {
        Some(l) => (game_version(l), build_id(l)),
        None => (None, None),
    };
    let (files, updated) = match (&active, lmu) {
        (Some(a), Some(l)) => {
            let current: Vec<Option<String>> = a.files.iter().map(|f| sha256_file(&shared(l, &f.name))).collect();
            let is_mod = current.iter().zip(&a.files).all(|(c, f)| c.as_ref() == Some(&f.modded));
            let updated = build.as_deref().is_some_and(|b| !a.build_id.is_empty() && b != a.build_id);
            (if is_mod { "mod" } else { "replaced" }, updated)
        }
        _ => ("official", false),
    };
    let unofficial = lmu
        .map(|l| scan_unofficial(l, active.as_ref().map(|a| a.locations.as_slice()).unwrap_or(&[])))
        .unwrap_or_default();
    TrackModsStatus {
        lmu_path_ok: lmu.is_some(),
        game_version: game_v,
        build_id: build,
        game_running: running,
        active,
        files,
        game_updated: updated,
        blocked: lmu.and_then(game_version).is_some_and(|v| checks_its_files(&v)),
        unofficial,
        mod_backups: lmu.map(scan_mod_backups).unwrap_or_default(),
        last: read_last(data).map(info_of),
        library: read_library(data).into_iter().map(info_of).collect(),
    }
}

fn data_dir(app: &AppHandle) -> R<PathBuf> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("track_mods");
    fs::create_dir_all(&d).map_err(|e| format!("io:{e}"))?;
    Ok(d)
}

/// Un mod de circuit est-il actif ? (bouton « Jouer » : lancer l'exe, pas Steam.)
pub fn is_active(app: &AppHandle) -> bool {
    data_dir(app).ok().is_some_and(|d| read_state(&d).is_some())
}

/// Dernier lancement du jeu par l'app (`launch_lmu`). Un démarrage du jeu sans lancement
/// récent de l'app vient d'ailleurs (Steam, raccourci) : avec un circuit modé actif, Steam
/// voit des fichiers modifiés et les répare (D-64 §14).
static APP_LAUNCH: Mutex<Option<std::time::Instant>> = Mutex::new(None);

pub fn mark_app_launch() {
    *APP_LAUNCH.lock().unwrap_or_else(|e| e.into_inner()) = Some(std::time::Instant::now());
}

fn launched_by_app_recently() -> bool {
    APP_LAUNCH
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some_and(|t| t.elapsed() < std::time::Duration::from_secs(180))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchWatch {
    pub running: bool,
    /// Nom du circuit modé actif.
    pub active: Option<String>,
    /// Jeu lancé par l'app il y a moins de 3 minutes.
    pub by_app: bool,
}

// ─── Commandes ──────────────────────────────────────────────────────────────

#[tauri::command(async)]
pub async fn track_mods_status(app: AppHandle, db: State<'_, DbState>) -> R<TrackModsStatus> {
    let lmu = lmu_path(&db).ok();
    let data = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || status_of(lmu.as_deref(), &data, lmu_running()))
        .await
        .map_err(|e| e.to_string())
}

/// Ouvre la boîte « Choisir un dossier » et analyse le mod (`None` si annulé).
#[tauri::command(async)]
pub async fn track_mods_pick(app: AppHandle) -> R<Option<ModCandidate>> {
    use tauri_plugin_dialog::DialogExt;
    let dir = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(dir) = dir.and_then(|d| d.into_path().ok()) else {
        *picked() = None;
        return Ok(None);
    };
    let (root, cand) = tauri::async_runtime::spawn_blocking(move || analyze(&dir))
        .await
        .map_err(|e| e.to_string())??;
    *picked() = Some((root, cand.clone()));
    Ok(Some(cand))
}

/// Importe un `.zip` de mod : boîte ouverte par Rust, extraction des fichiers utiles dans le
/// dossier d'attente, puis même analyse que `track_mods_pick`.
#[tauri::command(async)]
pub async fn track_mods_import_zip(app: AppHandle, db: State<'_, DbState>) -> R<Option<ModCandidate>> {
    use tauri_plugin_dialog::DialogExt;
    let staging = staging_of(&db, &lmu_path(&db)?);
    let kept = staging.clone();
    let file = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().add_filter("Mod (.zip)", &["zip"]).blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(zip) = file.and_then(|f| f.into_path().ok()) else {
        *picked() = None;
        return Ok(None);
    };
    let (root, cand) = tauri::async_runtime::spawn_blocking(move || analyze(&extract_mod_zip(&zip, &staging)?))
        .await
        .map_err(|e| e.to_string())??;
    *picked() = Some((root, cand.clone()));
    remember_staging(&db, &kept);
    Ok(Some(cand))
}

/// Installe le mod choisi par `track_mods_pick`. `meta` : fiche du catalogue.
#[tauri::command(async)]
pub async fn track_mods_install(meta: ModMeta, app: AppHandle, db: State<'_, DbState>) -> R<ActiveMod> {
    let lmu = lmu_path(&db)?;
    let staging = staging_of(&db, &lmu);
    let kept = staging.clone();
    let data = data_dir(&app)?;
    let (root, cand) = picked().clone().ok_or("no_folder")?;
    tauri::async_runtime::spawn_blocking(move || {
        if lmu_running() {
            return Err("game_running".to_string());
        }
        let r = install_into(&lmu, &data, &staging, &root, &cand, &meta, chrono::Utc::now().timestamp());
        if r.is_ok() {
            *picked() = None;
        }
        r
    })
    .await
    .map_err(|e| e.to_string())?
    .inspect(|_| remember_staging(&db, &kept))
}

/// Surveillance légère (toutes les quelques secondes) : jeu lancé, circuit actif, par qui.
#[tauri::command]
pub fn track_mods_watch(app: AppHandle) -> LaunchWatch {
    LaunchWatch {
        running: lmu_running(),
        active: data_dir(&app).ok().and_then(|d| read_state(&d)).map(|a| a.name),
        by_app: launched_by_app_recently(),
    }
}

/// Dossier d'attente : celui en vigueur, et s'il est déjà mémorisé.
#[tauri::command]
pub fn track_mods_staging(db: State<'_, DbState>) -> R<StagingInfo> {
    let lmu = lmu_path(&db)?;
    let saved = db::config_get(&db, STAGING_KEY).ok().flatten().is_some();
    let path = staging_of(&db, &lmu);
    Ok(StagingInfo { same_drive: same_drive(&path, &lmu), path: path.to_string_lossy().into(), saved })
}

/// Choix du dossier d'attente dans une boîte ouverte par Rust ; mémorisé aussitôt. Les mods
/// déjà rangés restent où ils sont (la bibliothèque garde leur chemin).
#[tauri::command(async)]
pub async fn track_mods_pick_staging(app: AppHandle, db: State<'_, DbState>) -> R<Option<StagingInfo>> {
    use tauri_plugin_dialog::DialogExt;
    let lmu = lmu_path(&db)?;
    let dir = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(dir) = dir.and_then(|d| d.into_path().ok()) else { return Ok(None) };
    // Jamais dans le dossier du jeu : Steam et l'anti-triche le surveillent.
    if dir.starts_with(&lmu) {
        return Err("staging_in_game".into());
    }
    db::config_set(&db, STAGING_KEY, &dir.to_string_lossy()).map_err(|e| e.to_string())?;
    Ok(Some(StagingInfo { same_drive: same_drive(&dir, &lmu), path: dir.to_string_lossy().into(), saved: true }))
}

/// Change de circuit : un mod de la bibliothèque, à la place de celui en place.
#[tauri::command(async)]
pub async fn track_mods_switch(id: String, app: AppHandle, db: State<'_, DbState>) -> R<ActiveMod> {
    let lmu = lmu_path(&db)?;
    let staging = staging_of(&db, &lmu);
    let kept = staging.clone();
    let data = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if lmu_running() {
            return Err("game_running".to_string());
        }
        switch_to(&lmu, &data, &staging, &id, chrono::Utc::now().timestamp())
    })
    .await
    .map_err(|e| e.to_string())?
    .inspect(|_| remember_staging(&db, &kept))
}

/// Remet le dernier mod installé (interrupteur rallumé).
#[tauri::command(async)]
pub async fn track_mods_reinstall(app: AppHandle, db: State<'_, DbState>) -> R<ActiveMod> {
    let lmu = lmu_path(&db)?;
    let staging = staging_of(&db, &lmu);
    let kept = staging.clone();
    let data = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if lmu_running() {
            return Err("game_running".to_string());
        }
        reinstall_last(&lmu, &data, &staging, chrono::Utc::now().timestamp())
    })
    .await
    .map_err(|e| e.to_string())?
    .inspect(|_| remember_staging(&db, &kept))
}

/// Suppression d'un circuit de la bibliothèque (D-67 §5) : refusée s'il est actif dans le jeu
/// (`mod_active` : revenir d'abord au mode officiel). Son dossier n'est effacé que s'il est
/// rangé dans le dossier des circuits modés (`staging`) : un dossier choisi ailleurs par
/// l'utilisateur est seulement oublié. Renvoie `"deleted"` ou `"forgotten"`.
fn delete_from_library(data: &Path, staging: &Path, id: &str) -> R<&'static str> {
    if read_state(data).is_some_and(|st| st.id == id) {
        return Err("mod_active".into());
    }
    let mut lib = read_library(data);
    let Some(pos) = lib.iter().position(|l| l.meta_id == id) else {
        return Ok("forgotten");
    };
    let entry = lib.remove(pos);
    // Dossier propre au mod sous `staging` : le premier niveau sous ce dossier, jamais `staging` lui-même.
    let own = entry
        .root
        .strip_prefix(staging)
        .ok()
        .and_then(|rel| rel.components().next())
        .map(|c| staging.join(c.as_os_str()));
    let mut outcome = "forgotten";
    if let Some(dir) = own.filter(|d| d != staging && d.is_dir()) {
        fs::remove_dir_all(&dir).map_err(|e| format!("io:{e}"))?;
        outcome = "deleted";
    }
    let json = serde_json::to_string_pretty(&lib).map_err(|e| format!("io:{e}"))?;
    fs::write(library_path(data), json).map_err(|e| format!("io:{e}"))?;
    let _ = fs::remove_file(data.join("last.json"));
    Ok(outcome)
}

/// Supprime un circuit rangé (bouton poubelle de la liste).
#[tauri::command(async)]
pub async fn track_mods_delete(id: String, app: AppHandle, db: State<'_, DbState>) -> R<String> {
    let lmu = lmu_path(&db)?;
    let staging = staging_of(&db, &lmu);
    let data = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || delete_from_library(&data, &staging, &id).map(String::from))
        .await
        .map_err(|e| e.to_string())?
}

/// Retour au mode officiel (D-64 §5).
#[tauri::command(async)]
pub async fn track_mods_restore(app: AppHandle, db: State<'_, DbState>) -> R<RestoreOutcome> {
    let lmu = lmu_path(&db)?;
    let data = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if lmu_running() {
            return Err("game_running".to_string());
        }
        restore_from(&lmu, &data)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delete_removes_only_staged_folder() {
        let base = tmp("delete");
        let data = base.join("data");
        let staging = base.join("LMU_Mods");
        let outside = base.join("Downloads").join("Bathurst");
        fs::create_dir_all(&data).unwrap();
        let staged_root = staging.join("bathurst").join("Le Mans Ultimate");
        fs::create_dir_all(&staged_root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        let meta = |id: &str| ModMeta { id: id.into(), name: id.into(), version: "0.1".into(), target_game_version: "1.4200".into() };
        write_last(&data, &outside, &meta("other"));
        write_last(&data, &staged_root, &meta("bathurst"));
        assert_eq!(delete_from_library(&data, &staging, "bathurst").unwrap(), "deleted");
        assert!(!staging.join("bathurst").exists());
        assert!(staging.exists());
        // Dossier choisi hors du dossier des circuits modés : oublié, jamais effacé.
        assert_eq!(delete_from_library(&data, &staging, "other").unwrap(), "forgotten");
        assert!(outside.exists());
        assert!(read_library(&data).is_empty());
        let _ = fs::remove_dir_all(&base);
    }

    fn tmp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lmu-trackmods-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn write(p: &Path, s: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, s).unwrap();
    }

    /// Faux jeu : `steamapps\common\Le Mans Ultimate`, build `build`.
    fn game(base: &Path, build: &str) -> PathBuf {
        let lmu = base.join("steamapps").join("common").join("Le Mans Ultimate");
        write(&shared(&lmu, "BoP.mas"), "bop-orig");
        write(&shared(&lmu, "Championship.mas"), "champ-orig");
        write(&lmu.join("Core").join("Version.txt"), "1.4300\n4300\n");
        write(&locations_dir(&lmu).join("Spa_2023").join("1.33").join("spa.mas"), "spa");
        write(&locations_dir(&lmu).join("Spa_2023").join("1.33").join("Spa_2023.mft"), "[Component]\nName=Spa_2023\nVersion=1.33\nAuthor=Studio 397\nOrigin=0\n");
        set_build(&lmu, build);
        lmu
    }

    fn set_build(lmu: &Path, build: &str) {
        let acf = lmu.parent().unwrap().parent().unwrap().join("appmanifest_2399420.acf");
        write(&acf, &format!("\"AppState\"\n{{\n\t\"appid\"\t\t\"2399420\"\n\t\"buildid\"\t\t\"{build}\"\n}}\n"));
    }

    /// Faux mod tel qu'extrait de l'archive : dossier `Le Mans Ultimate` + scripts.
    fn mod_archive(base: &Path) -> PathBuf {
        let dl = base.join("Bathurst_2024");
        let root = dl.join("Le Mans Ultimate");
        write(&shared(&root, "BoP.mas"), "bop-mod");
        write(&shared(&root, "Championship.mas"), "champ-mod");
        write(&locations_dir(&root).join("Bathurst_2024").join("0.9").join("track.mas"), "track");
        write(&locations_dir(&root).join("Bathurst_2024").join("1.10").join("Bathurst_2024.mft"), "[Component]\nName=Bathurst_2024\nVersion=1.10\nAuthor=Hellboy\nOrigin=1\n");
        write(&dl.join("InstallMod.bat"), "@echo off");
        dl
    }

    fn meta() -> ModMeta {
        ModMeta { id: "bathurst".into(), name: "Bathurst 2024".into(), version: "0.1".into(), target_game_version: "1.4200".into() }
    }

    #[test]
    fn reads_version_and_steam_build() {
        let base = tmp("ver");
        let lmu = game(&base, "27233001");
        assert_eq!(game_version(&lmu).as_deref(), Some("1.4300"));
        assert_eq!(build_id(&lmu).as_deref(), Some("27233001"));
        assert_eq!(parse_build_id("\"buildid\"   \"42\""), Some("42".into()));
        assert_eq!(parse_build_id("\"name\" \"x\""), None);
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn finds_the_mod_root_and_ignores_scripts() {
        let base = tmp("analyze");
        let dl = mod_archive(&base);
        let (root, c) = analyze(&dl).unwrap();
        assert_eq!(root, dl.join("Le Mans Ultimate"));
        assert_eq!(c.locations, vec!["Bathurst_2024"]);
        assert_eq!(c.mas, vec!["BoP.mas", "Championship.mas"]);
        assert_eq!(c.ignored_count, 0, "le .bat est hors de la racine du mod");
        // Racine choisie directement : rien d'autre à copier que le circuit et les .mas.
        write(&root.join("readme.txt"), "x");
        let (_, c) = analyze(&root).unwrap();
        assert_eq!(c.ignored, vec!["readme.txt"]);
        assert_eq!(analyze(&base.join("nothing")).unwrap_err(), "not_a_mod");
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn install_then_restore_puts_the_game_back() {
        let base = tmp("roundtrip");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        let (root, cand) = analyze(&mod_archive(&base)).unwrap();

        let a = install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap();
        assert_eq!(a.build_id, "100");
        assert_eq!(a.game_version, "1.4300");
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-mod");
        assert!(locations_dir(&lmu).join("Bathurst_2024").join("0.9").join("track.mas").is_file());
        let st = status_of(Some(&lmu), &data, false);
        assert_eq!(st.unofficial.len(), 1, "Spa (Studio 397) n'est pas listé");
        assert_eq!(st.unofficial[0].version, "1.10");
        assert_eq!(st.unofficial[0].author, "Hellboy");
        assert!(st.unofficial[0].by_app);
        assert_eq!(status_of(Some(&lmu), &data, false).files, "mod");
        // Un second mod est refusé tant que le premier est actif.
        assert_eq!(install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 2).unwrap_err(), "mod_active");

        assert_eq!(restore_from(&lmu, &data).unwrap(), RestoreOutcome::Restored);
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");
        assert_eq!(fs::read_to_string(shared(&lmu, "BoP.mas")).unwrap(), "bop-orig");
        assert!(!locations_dir(&lmu).join("Bathurst_2024").exists());
        assert!(locations_dir(&lmu).join("Spa_2023").exists(), "circuits du jeu intacts");
        assert!(read_state(&data).is_none());
        assert_eq!(restore_from(&lmu, &data).unwrap(), RestoreOutcome::None);
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn the_last_mod_comes_back_with_one_click() {
        let base = tmp("last");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        assert_eq!(reinstall_last(&lmu, &data, &staging_dir(&lmu), 1).unwrap_err(), "no_last");
        let dl = mod_archive(&base);
        let (root, cand) = analyze(&dl).unwrap();
        install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap();
        restore_from(&lmu, &data).unwrap();
        let last = status_of(Some(&lmu), &data, false).last.unwrap();
        assert!(last.available);
        assert_eq!(last.name, "Bathurst 2024");

        let a = reinstall_last(&lmu, &data, &staging_dir(&lmu), 2).unwrap();
        assert_eq!(a.id, "bathurst");
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-mod");
        restore_from(&lmu, &data).unwrap();

        // Le dossier choisi ne sert plus (copie rangée dans LMU_Mods) ; c'est la copie
        // rangée qui compte : supprimée, plus rien à remettre.
        fs::remove_dir_all(&dl).unwrap();
        assert!(status_of(Some(&lmu), &data, false).last.unwrap().available);
        fs::remove_dir_all(staging_dir(&lmu)).unwrap();
        assert!(!status_of(Some(&lmu), &data, false).last.unwrap().available);
        assert_eq!(reinstall_last(&lmu, &data, &staging_dir(&lmu), 3).unwrap_err(), "no_last");
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn switching_tracks_takes_one_click() {
        let base = tmp("switch");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        // Deux mods : Bathurst (archive de test) et un second, « Sepang ».
        let a = mod_archive(&base);
        let b = base.join("dl2").join("Le Mans Ultimate");
        write(&shared(&b, "Championship.mas"), "champ-sepang");
        write(&locations_dir(&b).join("Sepang_2026").join("1.0").join("t.mas"), "t");
        let sepang = ModMeta { id: "sepang".into(), name: "Sepang".into(), version: "1.01".into(), target_game_version: "100".into() };
        let (ra, ca) = analyze(&a).unwrap();
        install_into(&lmu, &data, &staging_dir(&lmu), &ra, &ca, &meta(), 1).unwrap();
        restore_from(&lmu, &data).unwrap();
        let (rb, cb) = analyze(&b).unwrap();
        install_into(&lmu, &data, &staging_dir(&lmu), &rb, &cb, &sepang, 2).unwrap();

        let lib = status_of(Some(&lmu), &data, false).library;
        assert_eq!(lib.iter().map(|l| l.id.as_str()).collect::<Vec<_>>(), ["sepang", "bathurst"]);

        // Sepang en place → Bathurst d'un clic : Sepang retiré, fichiers de Bathurst.
        assert_eq!(switch_to(&lmu, &data, &staging_dir(&lmu), "bathurst", 3).unwrap().id, "bathurst");
        assert!(!locations_dir(&lmu).join("Sepang_2026").exists());
        assert!(locations_dir(&lmu).join("Bathurst_2024").exists());
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-mod");
        // Retour : ce sont bien les fichiers d'origine, pas ceux de Sepang.
        restore_from(&lmu, &data).unwrap();
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");

        // Jeu mis à jour pendant qu'un mod est en place : pas de bascule automatique.
        switch_to(&lmu, &data, &staging_dir(&lmu), "sepang", 4).unwrap();
        let mut st = read_state(&data).unwrap();
        st.build_id = "old".into();
        fs::write(state_path(&data), serde_json::to_string(&st).unwrap()).unwrap();
        assert_eq!(switch_to(&lmu, &data, &staging_dir(&lmu), "bathurst", 5).unwrap_err(), "switch_unsafe");
        assert!(locations_dir(&lmu).join("Sepang_2026").exists());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn an_existing_track_folder_is_never_overwritten() {
        let base = tmp("exists");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        write(&locations_dir(&lmu).join("Bathurst_2024").join("track.mas"), "already");
        // Sans fiche .mft lisible, il n'est pas vu comme mod : c'est le dossier existant qui bloque.
        let (root, cand) = analyze(&mod_archive(&base)).unwrap();
        assert_eq!(install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap_err(), "location_exists:Bathurst_2024");
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");
        assert!(read_state(&data).is_none());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn after_a_game_update_the_stale_backup_is_not_restored() {
        // Mise à jour qui a remplacé les .mas : sauvegarde périmée, pas remise.
        let base = tmp("update");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        let (root, cand) = analyze(&mod_archive(&base)).unwrap();
        install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap();
        set_build(&lmu, "200");
        write(&shared(&lmu, "Championship.mas"), "champ-v2");
        write(&shared(&lmu, "BoP.mas"), "bop-v2");
        let st = status_of(Some(&lmu), &data, false);
        assert!(st.game_updated);
        assert_eq!(st.files, "replaced");
        assert_eq!(restore_from(&lmu, &data).unwrap(), RestoreOutcome::Replaced);
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-v2");
        assert!(!locations_dir(&lmu).join("Bathurst_2024").exists());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn a_track_installed_outside_the_app_is_seen_and_blocks_install() {
        let base = tmp("foreign");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        // Posé par InstallMod.bat : circuit + sauvegarde LMU_Mod_Backup.
        let loc = locations_dir(&lmu).join("LMU_Nordschleife3").join("0.95");
        write(&loc.join("LMU_Nordschleife3.mft"), "Name=LMU_Nordschleife3\r\nVersion=0.95\r\nAuthor=DJC\r\nOrigin=1\r\n");
        fs::create_dir_all(lmu.join("LMU_Mod_Backup").join("LMU_Nordschleife3")).unwrap();
        let st = status_of(Some(&lmu), &data, false);
        assert_eq!(st.unofficial.len(), 1);
        assert!(!st.unofficial[0].by_app);
        assert_eq!(st.unofficial[0].version, "0.95");
        assert_eq!(st.mod_backups, vec!["LMU_Nordschleife3"]);
        let (root, cand) = analyze(&mod_archive(&base)).unwrap();
        assert_eq!(install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap_err(), "foreign_mod:LMU_Nordschleife3");
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn same_drive_compares_volumes() {
        assert!(same_drive(Path::new("D:\\SteamLibrary\\LMU_Mods"), Path::new("d:\\SteamLibrary\\steamapps")));
        assert!(!same_drive(Path::new("C:\\Mods"), Path::new("D:\\SteamLibrary")));
    }

    #[test]
    fn from_1_5_the_game_refuses_mods_so_activation_is_blocked() {
        assert!(checks_its_files("1.5000") && checks_its_files("1.5100") && checks_its_files("2.0000"));
        assert!(!checks_its_files("1.4300") && !checks_its_files("") && !checks_its_files("abc"));
        let base = tmp("blocked");
        let lmu = game(&base, "100");
        write(&lmu.join("Core").join("Version.txt"), "1.5000\n5000\n");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        let (root, cand) = analyze(&mod_archive(&base)).unwrap();
        assert_eq!(
            install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap_err(),
            "game_checks_files"
        );
        assert!(status_of(Some(&lmu), &data, false).blocked);
        // Rien n'a bougé : fichiers du jeu intacts, rien rangé.
        assert_eq!(fs::read_to_string(shared(&lmu, "Championship.mas")).unwrap(), "champ-orig");
        assert!(!staging_dir(&lmu).exists());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn versions_compare_as_numbers() {
        assert!(version_key("1.10") > version_key("1.9"));
        assert!(version_key("0.86") > version_key("0.9"), "86 > 9 : les dossiers de version se comparent en nombres");
        assert_eq!(mft_field("Name=X\r\nversion = 2.0\r\n", "Version").as_deref(), Some("2.0"));
    }

    #[test]
    fn activation_moves_the_track_out_of_the_staging_folder_and_back() {
        let base = tmp("staging");
        let lmu = game(&base, "100");
        let data = base.join("data");
        fs::create_dir_all(&data).unwrap();
        let dl = mod_archive(&base);
        let (root, cand) = analyze(&dl).unwrap();
        let a = install_into(&lmu, &data, &staging_dir(&lmu), &root, &cand, &meta(), 1).unwrap();
        let staged = staging_dir(&lmu).join("bathurst").join("Le Mans Ultimate");
        assert_eq!(staging_dir(&lmu), base.join("LMU_Mods"));
        assert_eq!(a.staged.as_deref(), Some(staged.as_path()));
        // Dans le jeu, plus dans l'attente ; le dossier choisi est intact ; pas de script copié.
        assert!(locations_dir(&lmu).join("Bathurst_2024/0.9/track.mas").is_file());
        assert!(!locations_dir(&staged).join("Bathurst_2024").exists());
        assert!(locations_dir(&root).join("Bathurst_2024/0.9/track.mas").is_file());
        assert!(!staging_dir(&lmu).join("bathurst").join("InstallMod.bat").exists());
        // Retour : le circuit revient dans l'attente.
        restore_from(&lmu, &data).unwrap();
        assert!(!locations_dir(&lmu).join("Bathurst_2024").exists());
        assert!(locations_dir(&staged).join("Bathurst_2024/0.9/track.mas").is_file());
        assert_eq!(read_last(&data).unwrap().root, staged);
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn a_zip_gives_only_the_useful_files() {
        use std::io::Write;
        let base = tmp("zip");
        fs::create_dir_all(&base).unwrap();
        let zp = base.join("Bathurst_LMU.zip");
        {
            let mut w = zip::ZipWriter::new(fs::File::create(&zp).unwrap());
            let o = zip::write::SimpleFileOptions::default();
            for (n, c) in [
                ("IMPORTANT.txt", "lire"),
                ("InstallMod.bat", "@echo off"),
                ("Le Mans Ultimate/Core/Shared/BoP.mas", "bop-mod"),
                ("Le Mans Ultimate/Core/Shared/Championship.mas", "champ-mod"),
                ("Le Mans Ultimate/Core/Shared/Autre.mas", "non"),
                ("Le Mans Ultimate/Installed/Locations/LMU_Bathurst24/1.01/t.mas", "t"),
                ("Le Mans Ultimate/Installed/Locations/../../evil.mas", "non"),
                ("Le Mans Ultimate/Installed/Vehicles/X/car.mas", "non"),
            ] {
                w.start_file(n, o).unwrap();
                w.write_all(c.as_bytes()).unwrap();
            }
            w.finish().unwrap();
        }
        let into = base.join("LMU_Mods");
        let dest = extract_mod_zip(&zp, &into).unwrap();
        assert_eq!(dest, into.join("Bathurst_LMU"));
        let lmu = dest.join("Le Mans Ultimate");
        assert!(lmu.join("Installed/Locations/LMU_Bathurst24/1.01/t.mas").is_file());
        assert_eq!(fs::read_to_string(lmu.join("Core/Shared/BoP.mas")).unwrap(), "bop-mod");
        assert!(!lmu.join("Core/Shared/Autre.mas").exists());
        assert!(!dest.join("InstallMod.bat").exists());
        assert!(!lmu.join("Installed/Vehicles").exists());
        assert!(!base.join("evil.mas").exists() && !lmu.join("evil.mas").exists());
        let (_, cand) = analyze(&dest).unwrap();
        assert_eq!(cand.locations, vec!["LMU_Bathurst24"]);
        // Deuxième import : le dossier déjà extrait est repris.
        assert_eq!(extract_mod_zip(&zp, &into).unwrap(), dest);
        // Archive trop grosse une fois ouverte (ici 17 octets utiles) : refusée, rien ne reste.
        let small = base.join("Petit");
        assert_eq!(extract_mod_zip_capped(&zp, &small, 13, 100).unwrap_err(), "zip_too_big");
        assert_eq!(extract_mod_zip_capped(&zp, &small, 1000, 7).unwrap_err(), "zip_too_big", "trop de fichiers");
        assert_eq!(fs::read_dir(&small).unwrap().count(), 0);
        assert!(extract_mod_zip_capped(&zp, &small, 17, 8).is_ok(), "juste la limite : acceptée");
        // Un zip sans circuit : rien n'est laissé derrière.
        let bad = base.join("Vide.zip");
        {
            let mut w = zip::ZipWriter::new(fs::File::create(&bad).unwrap());
            w.start_file("lisez-moi.txt", zip::write::SimpleFileOptions::default()).unwrap();
            w.finish().unwrap();
        }
        assert_eq!(extract_mod_zip(&bad, &into).unwrap_err(), "not_a_mod");
        assert!(!into.join("Vide").exists() && !into.join("Vide.extracting").exists());
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn restore_decision_cases() {
        let f = vec![ModFile { name: "Championship.mas".into(), original: "o".into(), modded: "m".into() }];
        let c = |s: &str| vec![Some(s.to_string())];
        assert_eq!(restore_decision(&c("m"), &f, true), RestoreOutcome::Restored);
        assert_eq!(restore_decision(&c("m"), &f, false), RestoreOutcome::VerifySteam);
        assert_eq!(restore_decision(&c("o"), &f, false), RestoreOutcome::Restored);
        assert_eq!(restore_decision(&c("x"), &f, true), RestoreOutcome::Replaced);
        assert_eq!(restore_decision(&[None], &f, true), RestoreOutcome::Replaced);
    }

    #[test]
    fn location_names_stay_inside_the_game() {
        assert!(valid_location("LMU_Nordschleife3"));
        for bad in ["", "..", ".", "a\\b", "a/b", "C:", " x"] {
            assert!(!valid_location(bad), "{bad:?}");
        }
    }
}

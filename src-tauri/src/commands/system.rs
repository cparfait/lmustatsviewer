//! Commandes système basiques : version, plateforme, ping.
//!
//! Sert principalement à valider que le bridge IPC fonctionne, et à exposer
//! quelques infos statiques au frontend.

use crate::error::AppError;
use tauri::Manager;

#[tauri::command]
pub fn get_app_version() -> String {
    env!("APP_VERSION").to_string()
}

/// Langue de l'app pour un code de langue Windows enregistré par l'installateur (NSIS).
/// Mêmes codes que `nsis/hooks.nsi` ; une langue ajoutée à `tauri.conf.json` va aussi ici.
fn installer_lang_code(lcid: &str) -> Option<&'static str> {
    Some(match lcid.trim() {
        "1033" => "en",
        "1036" => "fr",
        "1031" => "de",
        "1034" => "es",
        "1040" => "it",
        "1046" => "pt",
        "2070" => "pt-PT",
        // Russe, polonais et néerlandais (D-85), ouverts avec la 1.2.
        "1049" => "ru",
        "1045" => "pl",
        "1043" => "nl",
        _ => return None,
    })
}

/// Langue choisie dans l'installateur, reprise par l'app au premier lancement seulement.
#[tauri::command]
pub fn installer_language() -> Option<String> {
    #[cfg(windows)]
    {
        use windows::core::w;
        use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
        let mut buf = [0u16; 16];
        let mut size = std::mem::size_of_val(&buf) as u32;
        let rc = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\cparfait\\LMU Stats Viewer"),
                w!("Installer Language"),
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr().cast()),
                Some(&mut size),
            )
        };
        if rc.is_err() {
            return None;
        }
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        installer_lang_code(&String::from_utf16_lossy(&buf[..end])).map(str::to_string)
    }
    #[cfg(not(windows))]
    None
}

/// Carte graphique du PC : nom et mémoire vidéo dédiée, en octets.
#[derive(Debug, Clone, serde::Serialize)]
pub struct GpuMemory {
    pub name: String,
    pub bytes: u64,
}

/// Carte graphique qui a le plus de mémoire dédiée, pour conseiller un modèle local du
/// Coach IA. DXGI ne liste que les cartes présentes (le registre garde les anciennes).
/// `None` si rien n'est lisible : l'app garde alors son conseil général.
#[tauri::command]
pub fn gpu_memory() -> Option<GpuMemory> {
    #[cfg(windows)]
    {
        use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
        let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.ok()?;
        let mut best: Option<GpuMemory> = None;
        for i in 0.. {
            let Ok(adapter) = (unsafe { factory.EnumAdapters1(i) }) else { break };
            let Ok(desc) = (unsafe { adapter.GetDesc1() }) else { continue };
            if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let bytes = desc.DedicatedVideoMemory as u64;
            if bytes > best.as_ref().map_or(0, |b| b.bytes) {
                let end = desc.Description.iter().position(|&c| c == 0).unwrap_or(desc.Description.len());
                let name = String::from_utf16_lossy(&desc.Description[..end]).trim().to_string();
                best = Some(GpuMemory { name, bytes });
            }
        }
        best
    }
    #[cfg(not(windows))]
    None
}

/// Echo simple pour tester le bridge IPC depuis le frontend.
#[tauri::command]
pub fn ping(message: String) -> String {
    format!("pong: {message}")
}

/// Active ou désactive l'icône du system tray à chaud.
///
/// `enabled = true`  → (re)construit l'icône et son menu.
/// `enabled = false` → retire l'icône du tray.
///
/// La persistance de la préférence (`system_tray`) est gérée côté frontend via
/// `set_config` ; cette commande ne touche qu'à l'icône elle-même.
#[tauri::command]
pub fn set_tray_enabled(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    if enabled {
        crate::build_tray(&app).map_err(|e| e.to_string())
    } else {
        app.remove_tray_by_id("main-tray");
        Ok(())
    }
}

/// Enregistre la taille et la position de la fenêtre avant une mise à jour : l'installeur
/// arrête l'app sans fermeture normale. Commande synchrone, donc sur le thread principal.
#[tauri::command]
pub fn save_main_window(app: tauri::AppHandle) {
    crate::save_main_window(&app);
}

/// Vérifie si le plugin shared memory rF2 est installé dans le dossier Plugins de LMU.
/// Retourne `false` si `lmu_path` est vide ou si le DLL est absent.
#[tauri::command]
pub fn check_plugin_installed(lmu_path: String) -> bool {
    if lmu_path.is_empty() {
        return false;
    }
    std::path::Path::new(&lmu_path)
        .join("Plugins")
        .join("rFactor2SharedMemoryMapPlugin64.dll")
        .exists()
}

/// Activation du plugin dans `UserData/player/CustomPluginVariables.JSON` :
/// `Some(true)` activé, `Some(false)` désactivé, `None` inconnu (fichier absent
/// ou entrée pas encore créée par le jeu).
#[tauri::command]
pub fn check_plugin_enabled(lmu_path: String) -> Option<bool> {
    use crate::commands::tools::{parse_plugin_enabled, PluginState};
    if lmu_path.is_empty() {
        return None;
    }
    let json = std::path::Path::new(&lmu_path)
        .join("UserData")
        .join("player")
        .join("CustomPluginVariables.JSON");
    let bytes = std::fs::read(json).ok()?;
    match parse_plugin_enabled(&String::from_utf8_lossy(&bytes), "rFactor2SharedMemoryMapPlugin64.dll") {
        PluginState::Enabled => Some(true),
        PluginState::Disabled => Some(false),
        PluginState::Missing => None,
    }
}

/// Installe le plugin shared memory : copie le DLL **fourni avec l'app** (ressource
/// bundlée) dans `<lmu>/Plugins/` (créé au besoin). N'est appelée qu'**après
/// confirmation explicite** de l'utilisateur (écriture dans le dossier du jeu, T13 #161).
#[tauri::command]
pub fn install_plugin(lmu_path: String, app: tauri::AppHandle) -> Result<(), AppError> {
    if lmu_path.is_empty() {
        return Err(AppError::NotFound("chemin LMU vide".into()));
    }
    let src = app
        .path()
        .resolve(
            "rFactor2SharedMemoryMapPlugin64.dll",
            tauri::path::BaseDirectory::Resource,
        )
        .map_err(|e| AppError::NotFound(format!("DLL du plugin introuvable (ressource) : {e}")))?;
    let plugins_dir = std::path::Path::new(&lmu_path).join("Plugins");
    std::fs::create_dir_all(&plugins_dir)?;
    let dst = plugins_dir.join("rFactor2SharedMemoryMapPlugin64.dll");
    std::fs::copy(&src, &dst)
        .map_err(|e| AppError::Internal(format!("copie du plugin échouée : {e}")))?;
    Ok(())
}

#[cfg(all(test, windows))]
mod gpu_memory_tests {
    /// Lecture réelle : ne plante pas, et une carte trouvée a un nom et une taille plausible.
    #[test]
    fn reads_the_graphics_card() {
        let gpu = super::gpu_memory();
        println!("{gpu:?}");
        if let Some(g) = gpu {
            assert!(!g.name.is_empty());
            assert!(g.bytes < 1 << 40);
        }
    }
}

#[cfg(test)]
mod installer_language_tests {
    use super::installer_lang_code;

    /// Chaque langue de l'installateur est reconnue par l'app, et ses messages la traduisent.
    #[test]
    fn every_installer_language_is_known() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let all: serde_json::Value = serde_json::from_str(include_str!("../../tauri.langs.conf.json")).unwrap();
        let published = conf["bundle"]["windows"]["nsis"]["languages"].as_array().unwrap();
        // La bêta de relecture reprend les langues publiées, dans le même ordre, puis les siennes.
        let langs = all["bundle"]["windows"]["nsis"]["languages"].as_array().unwrap();
        assert!(langs.starts_with(published));
        let hooks = include_str!("../../nsis/hooks.nsi");
        assert!(hooks.starts_with('\u{feff}'), "hooks.nsi doit garder son BOM (accents)");
        assert!(hooks.contains("!define MUI_LANGDLL_ALLLANGUAGES"), "langues cachées selon le Windows du joueur");
        assert_eq!(langs[0], "English", "repli des autres Windows : la première langue");
        for l in langs {
            let (lcid, app) = match l.as_str().unwrap() {
                "English" => ("1033", "en"),
                "French" => ("1036", "fr"),
                "German" => ("1031", "de"),
                "Spanish" => ("1034", "es"),
                "Italian" => ("1040", "it"),
                "PortugueseBR" => ("1046", "pt"),
                "Portuguese" => ("2070", "pt-PT"),
                "Russian" => ("1049", "ru"),
                "Polish" => ("1045", "pl"),
                "Dutch" => ("1043", "nl"),
                other => panic!("langue sans code : {other}"),
            };
            assert_eq!(installer_lang_code(lcid), Some(app));
            if app != "en" {
                // Cinq messages : ancienne version, plugin (trois), garder les données.
                assert_eq!(hooks.matches(&format!("$LANGUAGE = {lcid}")).count(), 5, "{app}");
            }
        }
        assert_eq!(installer_lang_code("1041"), None);
    }
}

//! Destinations d'enregistrement choisies par l'utilisateur (audit 6.3).
//!
//! Les commandes qui écrivent un fichier (`save_image_file`, `save_text_file`,
//! `export_setup`) recevaient leur chemin de la fenêtre : un contenu injecté dans la
//! page pouvait donc leur faire écrire n'importe où. La boîte « Enregistrer sous » est
//! maintenant ouverte ici, côté Rust ; le chemin choisi est retenu, et les commandes
//! d'écriture n'acceptent qu'un chemin retenu, une seule fois.

use crate::error::AppError;
use std::path::PathBuf;
use std::sync::Mutex;

/// Extensions qu'une boîte d'enregistrement de l'app peut proposer.
const EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "jsonl", "json", "svm", "ld"];

/// Chemins choisis et pas encore écrits (quelques entrées au plus).
static GRANTED: Mutex<Vec<String>> = Mutex::new(Vec::new());
const MAX_GRANTED: usize = 16;

/// Forme de comparaison : Windows ne distingue ni la casse ni le sens des barres.
fn key(path: &str) -> String {
    path.trim().replace('/', "\\").to_lowercase()
}

fn granted() -> std::sync::MutexGuard<'static, Vec<String>> {
    GRANTED.lock().unwrap_or_else(|e| e.into_inner())
}

pub(crate) fn grant(path: &str) {
    let mut g = granted();
    let k = key(path);
    g.retain(|p| *p != k);
    if g.len() >= MAX_GRANTED {
        g.remove(0);
    }
    g.push(k);
}

/// Consomme l'autorisation d'écrire à ce chemin. Erreur s'il ne sort pas de la boîte
/// d'enregistrement : rien n'est alors écrit.
pub(crate) fn take(path: &str) -> Result<PathBuf, AppError> {
    let mut g = granted();
    let k = key(path);
    match g.iter().position(|p| *p == k) {
        Some(i) => {
            g.remove(i);
            Ok(PathBuf::from(path.trim()))
        }
        None => Err(AppError::Unsupported(
            "Destination refusée : elle doit être choisie dans la boîte d'enregistrement.".to_string(),
        )),
    }
}

/// Ouvre la boîte « Enregistrer sous » et renvoie le chemin choisi (`None` si annulé).
/// `default_name` : nom proposé, sans dossier. `extensions` : parmi celles de l'app.
#[tauri::command(async)]
pub async fn pick_save_path(
    default_name: String,
    filter_name: String,
    extensions: Vec<String>,
    app: tauri::AppHandle,
) -> Result<Option<String>, AppError> {
    use tauri_plugin_dialog::DialogExt;

    let exts: Vec<String> = extensions.iter().map(|e| e.trim().trim_start_matches('.').to_lowercase()).collect();
    if exts.is_empty() || exts.iter().any(|e| !EXTENSIONS.contains(&e.as_str())) {
        return Err(AppError::Unsupported("Type de fichier non proposé par l'app.".to_string()));
    }
    // Nom seul : un dossier glissé dans le nom proposé ne doit pas orienter la boîte.
    let name = default_name.rsplit(['\\', '/']).next().unwrap_or("").trim().to_string();

    let picked = tauri::async_runtime::spawn_blocking(move || {
        let refs: Vec<&str> = exts.iter().map(String::as_str).collect();
        let mut dialog = app.dialog().file().add_filter(filter_name, &refs);
        if !name.is_empty() {
            dialog = dialog.set_file_name(name);
        }
        dialog.blocking_save_file()
    })
    .await
    .map_err(|e| AppError::Internal(format!("boîte d'enregistrement : {e}")))?;

    let Some(file) = picked else { return Ok(None) };
    let path = file
        .into_path()
        .map_err(|e| AppError::Internal(format!("chemin choisi illisible : {e}")))?;
    let path = path.to_string_lossy().to_string();
    grant(&path);
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Audit 6.3 : un chemin n'est accepté que s'il sort de la boîte, et une seule fois.
    #[test]
    fn a_path_is_writable_once_and_only_if_it_was_picked() {
        assert!(take(r"C:\Users\x\Desktop\jamais-choisi.png").is_err());
        grant(r"C:\Users\x\Desktop\Carte.png");
        // Même fichier, autre casse et autres barres.
        assert!(take("c:/users/x/desktop/carte.png").is_ok());
        assert!(take(r"C:\Users\x\Desktop\Carte.png").is_err(), "autorisation déjà consommée");
    }
}

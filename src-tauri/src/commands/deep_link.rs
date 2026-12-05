//! Liens `lmustats://` ouverts depuis le site communautaire (ex. « Ouvrir dans l'app »
//! sur la page des setups partagés : `lmustats://setup/<id>`).
//!
//! L'adresse est enregistrée par l'installeur (`plugins.deep-link` de `tauri.conf.json`).
//! Un lien peut arriver avant que la page soit prête (app lancée par le lien) : il est
//! mis en attente ici, l'événement `deep-link` ne sert qu'à prévenir la page, qui vient
//! chercher la file avec `deep_link_take`. Le traitement (et la confirmation demandée
//! au joueur) est côté page : rien n'est écrit sans son accord.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

/// Liens reçus et pas encore lus par la page.
#[derive(Default)]
pub struct PendingLinks(Mutex<Vec<String>>);

/// Garde les liens de notre schéma et prévient la page.
pub fn accept(app: &AppHandle, urls: impl IntoIterator<Item = String>) {
    let urls = keep_ours(urls);
    if urls.is_empty() {
        return;
    }
    crate::app_info!("lien ouvert : {}", urls.join(", "));
    if let Some(state) = app.try_state::<PendingLinks>() {
        state.0.lock().unwrap_or_else(|e| e.into_inner()).extend(urls);
    }
    let _ = app.emit("deep-link", ());
}

fn keep_ours(urls: impl IntoIterator<Item = String>) -> Vec<String> {
    urls.into_iter()
        .filter(|u| u.len() <= 512 && u.to_ascii_lowercase().starts_with("lmustats:"))
        .collect()
}

/// Liens en attente, vidés à la lecture.
#[tauri::command]
pub fn deep_link_take(state: tauri::State<'_, PendingLinks>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap_or_else(|e| e.into_inner()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_scheme_is_kept() {
        let got = keep_ours(
            ["lmustats://setup/12", "LMUSTATS://setup/3", "https://example.com", "file:///c:/x"]
                .map(String::from),
        );
        assert_eq!(got, vec!["lmustats://setup/12", "LMUSTATS://setup/3"]);
        assert!(keep_ours([format!("lmustats://{}", "a".repeat(600))]).is_empty());
    }
}

//! Moteurs vocaux rendus quand ils ne servent plus (D-134).
//!
//! Piper (~100 Mo) et la dictée Parakeet (~700 Mo) restaient chargés tant que l'app
//! tournait, même réduite près de l'horloge toute la journée. Jeu fermé et moteur inutilisé
//! depuis dix minutes : sa mémoire est rendue. Jeu ouvert (avec ou sans plugin) : rien n'est
//! rendu, et la dictée choisie est rechargée d'avance. Un moteur rendu se recharge seul à la
//! demande suivante.

use std::time::Duration;
use tauri::AppHandle;

/// Durée sans usage avant de rendre un moteur, jeu fermé.
const IDLE: Duration = Duration::from_secs(10 * 60);
const CHECK_EVERY: Duration = Duration::from_secs(60);

/// Lance la surveillance (une fois, au démarrage de l'app).
pub fn start(app: AppHandle) {
    let spawned = std::thread::Builder::new().name("voice-idle".into()).spawn(move || loop {
        std::thread::sleep(CHECK_EVERY);
        if super::live::is_sim_running().unwrap_or(true) {
            super::stt_parakeet::preload(&app);
            continue;
        }
        if super::tts::release_idle_worker(IDLE) {
            crate::app_info!("Piper au repos : mémoire rendue");
        }
        if super::stt_parakeet::release_idle(IDLE) {
            crate::app_info!("dictée Parakeet au repos : mémoire rendue");
        }
    });
    if let Err(e) = spawned {
        crate::app_warn!("surveillance des moteurs vocaux impossible : {e}");
    }
}

/// Un moteur utilisé pour la dernière fois il y a `since` peut-il être rendu ?
pub(crate) fn idle_enough(since: Option<Duration>, idle: Duration) -> bool {
    since.is_some_and(|d| d >= idle)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn released_only_after_the_delay() {
        assert!(!idle_enough(None, IDLE), "jamais servi : rien à rendre");
        assert!(!idle_enough(Some(Duration::from_secs(599)), IDLE));
        assert!(idle_enough(Some(IDLE), IDLE));
    }
}

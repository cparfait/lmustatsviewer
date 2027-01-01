//! Coffre Windows de l'identité communautaire (Gestionnaire d'identifications).
//!
//! Le jeton est aussi rangé ici, en plus de la base locale : il survit à la
//! désinstallation de l'app et à l'effacement de son dossier de données. Réactiver le
//! partage reprend alors la MÊME installation (même repère) au lieu d'en créer une
//! nouvelle, et « Supprimer mes données » peut encore atteindre le serveur.
//! Chiffré par Windows pour la session de l'utilisateur ; propre à ce PC.

use serde::{Deserialize, Serialize};

use super::secret_vault::{erase_entry, read_entry, write_entry};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct VaultEntry {
    /// Serveur de l'installation : une entrée n'est reprise que pour le même serveur.
    pub server: String,
    pub install_id: String,
    pub tag: String,
    pub token: String,
}

/// Nom de l'entrée dans le coffre (les tests ont un coffre en mémoire).
const TARGET: &str = "LMUStatsViewer/community";

pub fn save(entry: &VaultEntry) -> bool {
    serde_json::to_string(entry).is_ok_and(|v| write_entry(TARGET, &v))
}

pub fn load() -> Option<VaultEntry> {
    serde_json::from_str(&read_entry(TARGET)?).ok()
}

/// Absente = rien à faire.
pub fn clear() {
    erase_entry(TARGET)
}

/// Une seule entrée pour tous les tests : ceux qui s'en servent passent chacun leur tour.
#[cfg(test)]
pub static TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn aller_retour_puis_effacement() {
        let _lock = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let e = VaultEntry {
            server: "https://lmu.test".into(),
            install_id: "8a9bfad8-c61c-4c59-9395-5fe91731f379".into(),
            tag: "#d3c7".into(),
            token: "t".repeat(43),
        };
        clear();
        assert_eq!(load(), None);
        assert!(save(&e));
        assert_eq!(load(), Some(e));
        clear();
        assert_eq!(load(), None);
    }
}

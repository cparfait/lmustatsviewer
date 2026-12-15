//! Coffre Windows des secrets de l'app (Gestionnaire d'identifications) : clés API
//! de l'IA et de la voix (audit 6.4).
//!
//! Une entrée par secret, `LMUStatsViewer/secret/<nom>`. Chiffré par Windows pour la
//! session de l'utilisateur : une copie de la base locale n'emporte plus aucune clé.
//! Hors Windows, rien n'est rangé ici (les appelants gardent leur ancien stockage).

/// Taille maximale d'un secret rangé dans le coffre (limite de Windows : 2560 octets).
pub const MAX_SECRET_BYTES: usize = 2000;

/// Accès direct au Gestionnaire d'identifications, par nom complet d'entrée.
///
/// Quand plusieurs programmes y écrivent en même temps, Windows peut répondre « écrit »
/// puis rendre l'ancienne valeur ou rien, le temps de quelques centaines de millisecondes,
/// et parfois pour de bon (mesuré le 2026-12-15, sans aucun code d'erreur). Une écriture
/// ou un effacement n'est donc cru qu'après relecture, et refait sinon.
#[cfg(windows)]
mod win {
    use std::time::Duration;
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };

    /// Attente avant chaque essai (ms) ; le premier est immédiat.
    const TRIES_MS: [u64; 5] = [0, 60, 150, 300, 600];
    /// Écart entre les deux relectures qui confirment.
    const CONFIRM: Duration = Duration::from_millis(30);

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn write_once(target: &str, value: &str) -> bool {
        let mut blob = value.as_bytes().to_vec();
        let mut target = wide(target);
        let mut user = wide("LMU Stats Viewer");
        let cred = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: PWSTR(target.as_mut_ptr()),
            CredentialBlobSize: blob.len() as u32,
            CredentialBlob: blob.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            UserName: PWSTR(user.as_mut_ptr()),
            ..Default::default()
        };
        // SAFETY : tous les pointeurs restent valides pendant l'appel (tampons locaux).
        unsafe { CredWriteW(&cred, 0).is_ok() }
    }

    fn delete_once(target: &str) -> bool {
        let target = wide(target);
        // SAFETY : chaîne terminée par zéro, valide pendant l'appel.
        unsafe { CredDeleteW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, 0).is_ok() }
    }

    pub fn read(target: &str) -> Option<String> {
        let target = wide(target);
        let mut p: *mut CREDENTIALW = std::ptr::null_mut();
        // SAFETY : `p` est alloué par Windows et libéré par `CredFree` après copie du blob.
        unsafe {
            CredReadW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, 0, &mut p).ok()?;
            let c = &*p;
            let bytes = if c.CredentialBlob.is_null() {
                Vec::new()
            } else {
                std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize).to_vec()
            };
            CredFree(p as *const core::ffi::c_void);
            String::from_utf8(bytes).ok().filter(|s| !s.is_empty())
        }
    }

    /// Le coffre rend bien `want`, deux fois de suite.
    fn confirmed(target: &str, want: Option<&str>) -> bool {
        read(target).as_deref() == want && {
            std::thread::sleep(CONFIRM);
            read(target).as_deref() == want
        }
    }

    /// `false` si l'écriture est refusée ou jamais confirmée : l'appelant garde sa copie.
    pub fn write(target: &str, value: &str) -> bool {
        for ms in TRIES_MS {
            std::thread::sleep(Duration::from_millis(ms));
            if !write_once(target, value) {
                return false;
            }
            if confirmed(target, Some(value)) {
                return true;
            }
        }
        false
    }

    pub fn erase(target: &str) {
        for ms in TRIES_MS {
            std::thread::sleep(Duration::from_millis(ms));
            // Déjà absente : rien à confirmer, sauf si on vient de l'effacer.
            let deleted = delete_once(target);
            if (!deleted && ms == 0) || confirmed(target, None) {
                return;
            }
        }
    }
}

/// Coffre en mémoire des tests : ni les entrées réelles du joueur, ni les aléas du coffre
/// de Windows, commun à tout le PC. L'accès réel a son propre test plus bas.
#[cfg(all(windows, test))]
mod mem {
    use std::collections::HashMap;
    use std::sync::Mutex;
    static ENTRIES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

    pub fn write(target: &str, value: &str) -> bool {
        ENTRIES.lock().unwrap().get_or_insert_default().insert(target.into(), value.into());
        true
    }
    pub fn read(target: &str) -> Option<String> {
        ENTRIES.lock().unwrap().as_ref()?.get(target).cloned()
    }
    pub fn erase(target: &str) {
        if let Some(m) = ENTRIES.lock().unwrap().as_mut() {
            m.remove(target);
        }
    }
}

/// Hors Windows : pas de coffre.
#[cfg(not(windows))]
mod none {
    pub fn write(_target: &str, _value: &str) -> bool {
        false
    }
    pub fn read(_target: &str) -> Option<String> {
        None
    }
    pub fn erase(_target: &str) {}
}

#[cfg(all(windows, test))]
use mem as store;
#[cfg(not(windows))]
use none as store;
#[cfg(all(windows, not(test)))]
use win as store;

/// Range une valeur sous un nom complet d'entrée. `false` si le coffre n'est pas
/// disponible, refuse l'écriture ou ne la rend pas à la relecture.
pub(super) fn write_entry(target: &str, value: &str) -> bool {
    !value.is_empty() && value.len() <= MAX_SECRET_BYTES && store::write(target, value)
}
pub(super) fn read_entry(target: &str) -> Option<String> {
    store::read(target)
}
pub(super) fn erase_entry(target: &str) {
    store::erase(target)
}

fn entry(name: &str) -> String {
    format!("LMUStatsViewer/secret/{name}")
}

/// Range un secret. `false` : rien de sûr dans le coffre, l'appelant garde son stockage.
pub fn put(name: &str, value: &str) -> bool {
    write_entry(&entry(name), value)
}

/// Lit un secret ; `None` s'il est absent.
pub fn get(name: &str) -> Option<String> {
    read_entry(&entry(name))
}

/// Efface un secret (absent = rien à faire).
pub fn delete(name: &str) {
    erase_entry(&entry(name))
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn round_trip_then_delete() {
        let name = "vault-round-trip";
        assert_eq!(get(name), None);
        assert!(put(name, "sk-é-123"));
        assert_eq!(get(name).as_deref(), Some("sk-é-123"));
        assert!(!put(name, ""), "un secret vide n'est pas rangé");
        assert!(!put(name, &"x".repeat(MAX_SECRET_BYTES + 1)), "ni un secret trop long");
        delete(name);
        assert_eq!(get(name), None);
    }

    /// Le vrai coffre, sous un nom propre à ce processus. Un autre programme peut le
    /// perturber pendant l'essai : un seul aller-retour juste sur cinq suffit.
    #[test]
    fn windows_vault_round_trip() {
        let target = format!("LMUStatsViewer/secret-test/{}", std::process::id());
        let ok = (0..5).any(|i| {
            let v = format!("sk-é-{i}");
            let written = win::write(&target, &v) && win::read(&target) == Some(v);
            win::erase(&target);
            written && win::read(&target).is_none()
        });
        assert!(ok, "écrit, relu puis effacé");
    }
}

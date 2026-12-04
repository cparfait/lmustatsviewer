//! Coffre Windows des secrets de l'app (Gestionnaire d'identifications) : clés API
//! de l'IA et de la voix (audit 6.4).
//!
//! Une entrée par secret, `LMUStatsViewer/secret/<nom>`. Chiffré par Windows pour la
//! session de l'utilisateur : une copie de la base locale n'emporte plus aucune clé.
//! Hors Windows, rien n'est rangé ici (les appelants gardent leur ancien stockage).

/// Taille maximale d'un secret rangé dans le coffre (limite de Windows : 2560 octets).
pub const MAX_SECRET_BYTES: usize = 2000;

#[cfg(not(test))]
const PREFIX: &str = "LMUStatsViewer/secret/";
/// Les tests n'écrivent jamais dans les entrées réelles du joueur.
#[cfg(test)]
const PREFIX: &str = "LMUStatsViewer/secret-test/";

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Range un secret. `false` si le coffre n'est pas disponible ou refuse l'écriture.
#[cfg(windows)]
pub fn put(name: &str, value: &str) -> bool {
    use windows::core::PWSTR;
    use windows::Win32::Security::Credentials::{CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC};
    if value.is_empty() || value.len() > MAX_SECRET_BYTES {
        return false;
    }
    let mut blob = value.as_bytes().to_vec();
    let mut target = wide(&format!("{PREFIX}{name}"));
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

/// Lit un secret ; `None` s'il est absent.
#[cfg(windows)]
pub fn get(name: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::Security::Credentials::{CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC};
    let target = wide(&format!("{PREFIX}{name}"));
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

/// Efface un secret (absent = rien à faire).
#[cfg(windows)]
pub fn delete(name: &str) {
    use windows::core::PCWSTR;
    use windows::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};
    let target = wide(&format!("{PREFIX}{name}"));
    // SAFETY : chaîne terminée par zéro, valide pendant l'appel.
    unsafe {
        let _ = CredDeleteW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, 0);
    }
}

#[cfg(not(windows))]
pub fn put(_name: &str, _value: &str) -> bool {
    false
}
#[cfg(not(windows))]
pub fn get(_name: &str) -> Option<String> {
    None
}
#[cfg(not(windows))]
pub fn delete(_name: &str) {}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn round_trip_then_delete() {
        let name = "vault-round-trip";
        delete(name);
        assert_eq!(get(name), None);
        assert!(put(name, "sk-é-123"));
        assert_eq!(get(name).as_deref(), Some("sk-é-123"));
        assert!(!put(name, ""), "un secret vide n'est pas rangé");
        assert!(!put(name, &"x".repeat(MAX_SECRET_BYTES + 1)), "ni un secret trop long");
        delete(name);
        assert_eq!(get(name), None);
    }
}

//! Porte de trame de la mémoire **native** de LMU (`LMU_Data`).
//!
//! LMU publie chaque trame en deux temps : `LMU_Data_HoldEvent` (avant d'écrire)
//! puis `LMU_Data_DataEvent` (après). Attendre les deux, dans cet ordre, garantit
//! qu'on lit une trame complète plutôt qu'au milieu d'une écriture — c'est ce que
//! fait l'exemple officiel du header `Support\SharedMemoryInterface`.
//!
//! La porte ne remplace pas la cadence : `live.rs` garde son créneau de 50 ms et
//! s'en sert seulement pour **aligner** la lecture sur la dernière trame publiée.
//! Si LMU n'expose pas ces événements (jeu arrêté, version antérieure), `open()`
//! rend `None` et l'appelant retombe sur un simple `sleep`.

use std::time::Instant;

/// Marge (ms) réservée en fin de créneau pour attendre une trame.
pub const ALIGN_MARGIN_MS: u64 = 12;

/// Créneau restant à dormir avant d'attendre une trame (jamais négatif).
pub fn lead_sleep_ms(slot_ms: u64) -> u64 {
    slot_ms.saturating_sub(ALIGN_MARGIN_MS)
}

#[cfg(target_os = "windows")]
mod imp {
    use super::*;
    use std::ffi::c_void;

    type Handle = *mut c_void;

    const SYNCHRONIZE: u32 = 0x0010_0000;
    const WAIT_OBJECT_0: u32 = 0;

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenEventW(access: u32, inherit: i32, name: *const u16) -> Handle;
        fn WaitForSingleObject(handle: Handle, ms: u32) -> u32;
        fn CloseHandle(handle: Handle) -> i32;
    }

    fn open_event(name: &str) -> Option<Handle> {
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        let h = unsafe { OpenEventW(SYNCHRONIZE, 0, wide.as_ptr()) };
        (!h.is_null()).then_some(h)
    }

    /// Poignées des deux événements de trame de LMU.
    pub struct FrameGate {
        hold: Handle,
        data: Handle,
    }

    // Les poignées sont des handles noyau utilisables depuis n'importe quel thread.
    unsafe impl Send for FrameGate {}

    impl FrameGate {
        /// Ouvre les deux événements ; `None` si LMU ne les publie pas.
        pub fn open() -> Option<FrameGate> {
            let hold = open_event("LMU_Data_HoldEvent")?;
            match open_event("LMU_Data_DataEvent") {
                Some(data) => Some(FrameGate { hold, data }),
                None => {
                    unsafe {
                        let _ = CloseHandle(hold);
                    }
                    None
                }
            }
        }

        /// Attend la prochaine trame, au plus `timeout_ms`.
        ///
        /// `true` si Hold **puis** Data ont été signalés. `false` sur expiration :
        /// l'appelant lit quand même (mieux vaut une trame d'il y a 50 ms qu'aucune).
        pub fn wait(&self, timeout_ms: u32) -> bool {
            let start = Instant::now();
            if unsafe { WaitForSingleObject(self.hold, timeout_ms) } != WAIT_OBJECT_0 {
                return false;
            }
            let left = timeout_ms
                .saturating_sub(start.elapsed().as_millis() as u32)
                .max(1);
            unsafe { WaitForSingleObject(self.data, left) == WAIT_OBJECT_0 }
        }
    }

    impl Drop for FrameGate {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseHandle(self.hold);
                let _ = CloseHandle(self.data);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    /// Hors Windows, la mémoire partagée rF2/LMU n'existe pas.
    pub struct FrameGate;

    impl FrameGate {
        pub fn open() -> Option<FrameGate> {
            None
        }

        pub fn wait(&self, _timeout_ms: u32) -> bool {
            false
        }
    }
}

pub use imp::FrameGate;

/// Attend le prochain créneau en s'alignant, si possible, sur une trame publiée.
///
/// - jeu non connecté : simple `sleep`, et la porte est oubliée (LMU a fermé ses
///   événements) ;
/// - événements absents : `sleep` du créneau entier ;
/// - événements présents : dort `créneau − marge`, puis attend une trame pendant
///   la marge. La cadence ne change pas, seule la lecture est mieux placée.
pub fn wait_slot(gate: &mut Option<FrameGate>, misses: &mut u32, slot_ms: u64, connected: bool) {
    use std::thread::sleep;
    use std::time::Duration;

    if !connected {
        *gate = None;
        *misses = 0;
        sleep(Duration::from_millis(slot_ms));
        return;
    }
    if gate.is_none() {
        *gate = FrameGate::open();
    }

    let mut reopen = false;
    if let Some(g) = gate.as_ref() {
        sleep(Duration::from_millis(lead_sleep_ms(slot_ms)));
        if g.wait(ALIGN_MARGIN_MS as u32) {
            *misses = 0;
        } else {
            *misses = misses.saturating_add(1);
            // Environ 5 s sans trame : les événements ont sans doute été recréés
            // (redémarrage de LMU). On rouvrira au prochain créneau.
            reopen = *misses >= 100;
        }
    } else {
        sleep(Duration::from_millis(slot_ms));
    }
    if reopen {
        *gate = None;
        *misses = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lead_sleep_keeps_a_margin() {
        assert_eq!(lead_sleep_ms(50), 38);
        assert_eq!(lead_sleep_ms(600), 588);
        assert_eq!(lead_sleep_ms(5), 0, "un créneau court ne doit pas déborder");
    }

}

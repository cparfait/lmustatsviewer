//! Lecture du contenu d'un replay du jeu (`.Vcr`), pour les replays dont le fichier de
//! résultats n'existe plus : pilotes, voitures et dernier ordre des voitures. Voir D-72.
//!
//! Format relevé le 2026-12-15 sur 189 fichiers (en-tête `gMb1.002f`) :
//! - `IRSR`, puis à +8 la position (u32) du pied de fichier ;
//! - flux d'événements : en-tête u32 (octet 0 = voiture, bits 8-16 = taille, bits 17-22 =
//!   type), un octet, puis les données ;
//! - type 48 : classement courant. `n`, cinq `f32` (temps), puis `n` numéros de voiture
//!   dans l'ordre. Le dernier donne la position finale : 34 séances sur 34 identiques au
//!   fichier de résultats en course et en qualification ;
//! - en essais, les pilotes partis en sortent : la position n'y est pas fiable ;
//! - pied : une fiche par voiture (numéro, pilote, `.VEH`, équipe, numéro de course).
//!
//! Le dernier classement est à moins de 1 Mo de la fin (181 fichiers) : seule la fin est lue.

use std::collections::HashSet;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const HEAD: usize = 512;
const MAX_FOOTER: u64 = 4 * 1024 * 1024;
const CHUNK: u64 = 1024 * 1024;
/// Au-delà, on renonce (fichier sans classement) plutôt que de lire des centaines de Mo.
const MAX_TAIL: u64 = 16 * CHUNK;
/// Plus grand numéro de voiture du jeu (104 = voiture de sécurité).
const MAX_SLOT: u8 = 104;
const TYPE_STANDINGS: u32 = 48;

#[derive(Debug, Clone, PartialEq)]
pub struct VcrCar {
    pub slot: u8,
    pub driver: String,
    /// Nom du `.VEH` sans extension, comme dans le fichier de résultats.
    pub veh: String,
    pub number: String,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct VcrInfo {
    pub cars: Vec<VcrCar>,
    /// Numéros de voiture dans l'ordre du dernier classement (vide si absent).
    pub order: Vec<u8>,
}

impl VcrInfo {
    pub fn car_of(&self, driver: &str) -> Option<&VcrCar> {
        let want = driver.trim().to_lowercase();
        self.cars.iter().find(|c| !want.is_empty() && c.driver.trim().to_lowercase() == want)
    }

    pub fn position_of(&self, slot: u8) -> Option<usize> {
        self.order.iter().position(|s| *s == slot).map(|i| i + 1)
    }
}

/// Texte précédé de sa longueur (un octet) ; renvoie aussi la position suivante.
fn text(b: &[u8], at: usize, max: usize) -> Option<(&[u8], usize)> {
    let n = *b.get(at)? as usize;
    if n == 0 || n > max {
        return None;
    }
    Some((b.get(at + 1..at + 1 + n)?, at + 1 + n))
}

fn car_at(b: &[u8], at: usize) -> Option<(VcrCar, usize)> {
    let slot = *b.get(at)?;
    let (driver, p) = text(b, at + 1, 64)?;
    let (veh, p) = text(b, p, 64)?;
    let veh_ok = veh.len() >= 5 && veh.iter().all(|c| c.is_ascii_alphanumeric() || b"_-#. ".contains(c));
    if slot > MAX_SLOT || !veh_ok || *b.get(p)? != 0 {
        return None;
    }
    // Équipe : peut être vide.
    let team = *b.get(p + 1)? as usize;
    let (number, next) = text(b, p + 2 + team, 4)?;
    if !number.iter().all(u8::is_ascii_alphanumeric) {
        return None;
    }
    let s = |x: &[u8]| String::from_utf8_lossy(x).into_owned();
    Some((VcrCar { slot, driver: s(driver), veh: s(veh), number: s(number) }, next))
}

pub fn parse_footer(b: &[u8]) -> Vec<VcrCar> {
    let mut out = Vec::new();
    let mut p = 0;
    while p < b.len() {
        match car_at(b, p) {
            Some((car, next)) => {
                out.push(car);
                p = next;
            }
            None => p += 1,
        }
    }
    out
}

/// Dernier classement (type 48) d'un morceau du flux.
pub fn last_order(b: &[u8]) -> Option<Vec<u8>> {
    (0..b.len().saturating_sub(26)).rev().find_map(|i| {
        if b[i] != 0xFF {
            return None;
        }
        let h = u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]);
        let n = b[i + 5] as usize;
        if (h >> 17) & 0x3F != TYPE_STANDINGS || ((h >> 8) & 0x1FF) as usize != 21 + n || n == 0 {
            return None;
        }
        let order = b.get(i + 26..i + 26 + n)?;
        let distinct: HashSet<u8> = order.iter().copied().collect();
        (distinct.len() == n && order.iter().all(|s| *s <= MAX_SLOT)).then(|| order.to_vec())
    })
}

fn read_at(f: &mut File, from: u64, to: u64) -> Option<Vec<u8>> {
    let mut b = vec![0; usize::try_from(to.checked_sub(from)?).ok()?];
    f.seek(SeekFrom::Start(from)).ok()?;
    f.read_exact(&mut b).ok()?;
    Some(b)
}

/// `None` : format inconnu ou fichier illisible.
pub fn read(path: &Path) -> Option<VcrInfo> {
    let mut f = File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let head = read_at(&mut f, 0, len.min(HEAD as u64))?;
    let i = head.windows(4).position(|w| w == b"IRSR")?;
    let footer = u64::from(u32::from_le_bytes(head.get(i + 8..i + 12)?.try_into().ok()?));
    if footer <= i as u64 || footer >= len || len - footer > MAX_FOOTER {
        return None;
    }
    let cars = parse_footer(&read_at(&mut f, footer, len)?);
    if cars.is_empty() {
        return None;
    }
    let start = (i as u64 + 16).max(footer.saturating_sub(MAX_TAIL));
    let mut end = footer;
    let mut order = Vec::new();
    while end > start {
        let from = start.max(end.saturating_sub(CHUNK));
        // Chevauchement : un classement à cheval sur deux morceaux est lu en entier.
        if let Some(o) = last_order(&read_at(&mut f, from, footer.min(end + 256))?) {
            order = o;
            break;
        }
        end = from;
    }
    Some(VcrInfo { cars, order })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn entry(slot: u8, driver: &str, veh: &str, team: &str, number: &str) -> Vec<u8> {
        let mut b = vec![slot];
        for s in [driver, veh] {
            b.push(s.len() as u8);
            b.extend(s.as_bytes());
        }
        b.push(0);
        for s in [team, number] {
            b.push(s.len() as u8);
            b.extend(s.as_bytes());
        }
        b.extend([0x72, 0x0E, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xAE, 0xC5, 0x9D, 0xF4, 1, 7, 0]);
        b
    }

    fn standings(order: &[u8]) -> Vec<u8> {
        let h = 0xFFu32 | ((21 + order.len() as u32) << 8) | (TYPE_STANDINGS << 17) | (7 << 29);
        let mut b = h.to_le_bytes().to_vec();
        b.extend([0x32, order.len() as u8]);
        b.extend([0; 20]);
        b.extend(order);
        b
    }

    /// Petit replay complet, comme le jeu l'écrit.
    pub fn sample(orders: &[&[u8]], padding: usize) -> Vec<u8> {
        let mut b = b"//[[gMb1.002f (c)2016    ]] [[            ]]\nIRSR\x08\x00\x00\x80".to_vec();
        let at = b.len();
        b.extend([0; 8]);
        for o in orders {
            b.extend(standings(o));
        }
        b.extend(vec![0xFF; padding]);
        let footer = (b.len() as u32).to_le_bytes();
        b[at..at + 4].copy_from_slice(&footer);
        b.extend(b"\x04\x00\x00\x001.07");
        b.extend(entry(0, "Cris Tof", "15_26_WRT_34121376", "BMW M Team WRT", "15"));
        b.extend(entry(4, "Sébastien Buemi", "8_26_TOYOT63257480", "Toyota Racing", "8"));
        b.extend(entry(104, "Pedro Couceiro", "992S_PC", "", "00"));
        b
    }

    #[test]
    fn reads_the_drivers_and_the_last_standings() {
        let dir = std::env::temp_dir().join(format!("lmusv-vcr-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.Vcr");
        // Dernier classement à cheval sur deux morceaux lus.
        std::fs::write(&p, sample(&[&[0, 4], &[4, 0]], CHUNK as usize - 10)).unwrap();
        let v = read(&p).unwrap();
        assert_eq!(v.cars.len(), 3);
        let me = v.car_of("cris tof").unwrap();
        assert_eq!((me.slot, me.veh.as_str(), me.number.as_str()), (0, "15_26_WRT_34121376", "15"));
        assert_eq!(v.car_of("Sébastien Buemi").unwrap().slot, 4);
        assert_eq!((v.position_of(0), v.position_of(4), v.position_of(9)), (Some(2), Some(1), None));
        assert!(v.car_of("").is_none());

        std::fs::write(&p, sample(&[], 10)).unwrap();
        assert!(read(&p).unwrap().order.is_empty(), "sans classement : les pilotes quand même");
        for bad in [&b""[..], b"IRSR", b"IRSR\x08\x00\x00\x80\xff\xff\xff\x7f\x00\x00\x00\x00", b"n'importe quoi"] {
            std::fs::write(&p, bad).unwrap();
            assert!(read(&p).is_none());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn standings_need_distinct_cars() {
        assert_eq!(last_order(&standings(&[3, 1, 2])), Some(vec![3, 1, 2]));
        assert_eq!(last_order(&standings(&[3, 1, 3])), None);
        assert_eq!(last_order(&standings(&[3, 200])), None);
    }
}

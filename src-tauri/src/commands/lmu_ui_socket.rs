//! Flux « interface » du jeu (`ws://127.0.0.1:6398/websocket/ui`), en **lecture seule**.
//!
//! L'interface de LMU pousse le classement en direct sur ce WebSocket local. On
//! s'abonne au sujet `LiveStandings` et on n'en garde qu'une chose : les
//! **pénalités en attente** de chaque voiture (`penalties.DT` drive-through,
//! `penalties.SG` stop-and-go, `penalties.TIME` pénalité en temps), rangées par
//! `slotID` (= `mID` du scoring, comme pour `watch/standings`).
//!
//! Garde-fous (mêmes règles que le pont REST, cf. `lmu_rest.rs`) :
//! - réglage `lmu_ui_socket`, **désactivé par défaut** (nouveauté issue de la veille) ;
//! - jamais avant une séance confirmée par `sessionInfo` (`session_ready`) : LMU
//!   plante si on le sollicite pendant son chargement ;
//! - aucune écriture vers le jeu : seule la trame d'abonnement part ;
//! - client RFC 6455 minimal sans dépendance (pas de TLS : boucle locale seule).
//!
//! ⚠️ Format relevé par analyse statique d'un outil du marché, pas encore
//! capturé en jeu : la signification exacte de `TIME` (nombre ou secondes) reste
//! à confirmer (`VALIDATION-EN-JEU.md`). On n'expose donc que « > 0 ».

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{self, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const LMU_UI_PORT: u16 = 6398;
pub const CONFIG_UI_SOCKET: &str = "lmu_ui_socket";
const SUBSCRIBE: &str = r#"{"messageType":"SUB","topic":"LiveStandings"}"#;
/// Au-delà, les pénalités lues ne sont plus présentées (flux coupé).
const STALE_AFTER: Duration = Duration::from_secs(10);
/// Sans aucune trame pendant ce délai, on se reconnecte.
const READ_TIMEOUT: Duration = Duration::from_secs(15);
/// Plus grosse trame acceptée (classement complet ≈ quelques dizaines de Ko).
const MAX_MESSAGE: usize = 4 * 1024 * 1024;

/// Pénalités en attente d'une voiture selon l'interface du jeu.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct SlotPenalties {
    pub slot_id: i32,
    pub drive_through: i32,
    pub stop_go: i32,
    /// Pénalité en temps (valeur brute du jeu, sens exact à confirmer).
    pub time: i32,
}

struct Store {
    by_slot: HashMap<i32, SlotPenalties>,
    updated: Option<Instant>,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);
static ENABLED: AtomicBool = AtomicBool::new(false);
static WORKER: AtomicBool = AtomicBool::new(false);

pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::Relaxed);
    if !on {
        clear();
    }
}

pub fn enabled_from_config(v: Option<&str>) -> bool {
    v == Some("true")
}

fn clear() {
    if let Ok(mut g) = STORE.lock() {
        *g = None;
    }
}

/// Pénalités en attente (toutes voitures), `None` si le flux est coupé ou périmé.
pub fn penalties_view() -> Option<Vec<SlotPenalties>> {
    let g = STORE.lock().ok()?;
    let s = g.as_ref()?;
    if s.updated?.elapsed() > STALE_AFTER {
        return None;
    }
    let mut v: Vec<SlotPenalties> = s.by_slot.values().cloned().collect();
    v.sort_by_key(|p| p.slot_id);
    Some(v)
}

fn read_int(v: &Value, key: &str) -> i32 {
    v.get(key).and_then(Value::as_f64).map(|n| n.round() as i32).unwrap_or(0)
}

/// Lit une trame `LiveStandings`. `None` si ce n'est pas un classement (autre
/// sujet, accusé d'abonnement…) : on garde alors l'état précédent.
pub fn parse_message(text: &str) -> Option<HashMap<i32, SlotPenalties>> {
    let root: Value = serde_json::from_str(text).ok()?;
    let body = root.get("body")?.as_array()?;
    let mut out = HashMap::new();
    for car in body {
        let Some(slot) = car.get("slotID").and_then(Value::as_i64) else { continue };
        let slot = slot as i32;
        let Some(p) = car.get("penalties").filter(|p| p.is_object()) else { continue };
        let entry = SlotPenalties {
            slot_id: slot,
            drive_through: read_int(p, "DT"),
            stop_go: read_int(p, "SG"),
            time: read_int(p, "TIME"),
        };
        if entry.drive_through > 0 || entry.stop_go > 0 || entry.time > 0 {
            out.insert(slot, entry);
        }
    }
    Some(out)
}

// ── Client WebSocket minimal ────────────────────────────────────────────────

fn random_bytes<const N: usize>() -> [u8; N] {
    use ring::rand::SecureRandom;
    let mut b = [0u8; N];
    let _ = ring::rand::SystemRandom::new().fill(&mut b);
    b
}

/// Trame client → serveur (toujours masquée, RFC 6455 §5.3).
pub fn encode_client_frame(opcode: u8, payload: &[u8], mask: [u8; 4]) -> Vec<u8> {
    let len = payload.len();
    let mut f = Vec::with_capacity(len + 14);
    f.push(0x80 | opcode);
    if len < 126 {
        f.push(0x80 | len as u8);
    } else if len <= u16::MAX as usize {
        f.push(0x80 | 126);
        f.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        f.push(0x80 | 127);
        f.extend_from_slice(&(len as u64).to_be_bytes());
    }
    f.extend_from_slice(&mask);
    f.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
    f
}

/// Lit une trame serveur (non masquée). Renvoie (fin, opcode, données).
pub fn read_server_frame(r: &mut impl Read) -> io::Result<(bool, u8, Vec<u8>)> {
    let mut h = [0u8; 2];
    r.read_exact(&mut h)?;
    let fin = h[0] & 0x80 != 0;
    let opcode = h[0] & 0x0f;
    let masked = h[1] & 0x80 != 0;
    let len = match h[1] & 0x7f {
        126 => {
            let mut b = [0u8; 2];
            r.read_exact(&mut b)?;
            u64::from(u16::from_be_bytes(b))
        }
        127 => {
            let mut b = [0u8; 8];
            r.read_exact(&mut b)?;
            u64::from_be_bytes(b)
        }
        n => u64::from(n),
    };
    if len as usize > MAX_MESSAGE {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "frame too large"));
    }
    let mask = if masked {
        let mut m = [0u8; 4];
        r.read_exact(&mut m)?;
        Some(m)
    } else {
        None
    };
    let mut payload = vec![0u8; len as usize];
    r.read_exact(&mut payload)?;
    if let Some(m) = mask {
        for (i, b) in payload.iter_mut().enumerate() {
            *b ^= m[i % 4];
        }
    }
    Ok((fin, opcode, payload))
}

fn handshake(stream: &mut TcpStream, reader: &mut BufReader<TcpStream>) -> io::Result<()> {
    let key = crate::commands::widget_server::b64(&random_bytes::<16>());
    let req = format!(
        "GET /websocket/ui HTTP/1.1\r\nHost: 127.0.0.1:{LMU_UI_PORT}\r\nUpgrade: websocket\r\n\
         Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
    );
    stream.write_all(req.as_bytes())?;
    // En-têtes de réponse : lus octet par octet jusqu'à la ligne vide.
    let mut head = Vec::new();
    let mut b = [0u8; 1];
    while !head.ends_with(b"\r\n\r\n") {
        reader.read_exact(&mut b)?;
        head.push(b[0]);
        if head.len() > 8192 {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "handshake too long"));
        }
    }
    let status = String::from_utf8_lossy(&head);
    if !status.starts_with("HTTP/1.1 101") {
        return Err(io::Error::new(io::ErrorKind::ConnectionRefused, "upgrade refused"));
    }
    Ok(())
}

/// Une connexion : abonnement puis lecture jusqu'à erreur ou arrêt demandé.
fn run_once(keep_running: fn() -> bool) -> io::Result<()> {
    let addr = SocketAddr::from(([127, 0, 0, 1], LMU_UI_PORT));
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(2))?;
    stream.set_read_timeout(Some(READ_TIMEOUT))?;
    stream.set_nodelay(true)?;
    let mut reader = BufReader::new(stream.try_clone()?);
    handshake(&mut stream, &mut reader)?;
    stream.write_all(&encode_client_frame(0x1, SUBSCRIBE.as_bytes(), random_bytes::<4>()))?;
    let mut message: Vec<u8> = Vec::new();
    loop {
        if !keep_running() || !ENABLED.load(Ordering::Relaxed) || !crate::commands::lmu_rest::session_ready() {
            let _ = stream.write_all(&encode_client_frame(0x8, &[], random_bytes::<4>()));
            return Ok(());
        }
        let (fin, opcode, payload) = read_server_frame(&mut reader)?;
        match opcode {
            0x8 => return Ok(()),
            0x9 => {
                stream.write_all(&encode_client_frame(0xA, &payload, random_bytes::<4>()))?;
                continue;
            }
            0xA => continue,
            _ => {}
        }
        message.extend_from_slice(&payload);
        if message.len() > MAX_MESSAGE {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "message too large"));
        }
        if !fin {
            continue;
        }
        let text = String::from_utf8_lossy(&message).into_owned();
        message.clear();
        if let Some(by_slot) = parse_message(&text) {
            if let Ok(mut g) = STORE.lock() {
                *g = Some(Store { by_slot, updated: Some(Instant::now()) });
            }
        }
    }
}

/// Démarre le thread s'il ne tourne pas (appelé avec le pont REST).
pub fn ensure_worker(keep_running: fn() -> bool) {
    if WORKER.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let mut backoff = Duration::from_secs(5);
        loop {
            if !keep_running() {
                WORKER.store(false, Ordering::SeqCst);
                clear();
                return;
            }
            if !ENABLED.load(Ordering::Relaxed) || !crate::commands::lmu_rest::session_ready() {
                clear();
                std::thread::sleep(Duration::from_secs(1));
                continue;
            }
            match run_once(keep_running) {
                Ok(()) => backoff = Duration::from_secs(5),
                Err(_) => {
                    clear();
                    std::thread::sleep(backoff);
                    backoff = (backoff * 2).min(Duration::from_secs(60));
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pending_penalties_by_slot() {
        let msg = r#"{"messageType":"PUB","topic":"LiveStandings","body":[
            {"slotID":3,"penalties":{"DT":1,"SG":0,"TIME":0}},
            {"slotID":4,"penalties":{"DT":0,"SG":0,"TIME":0}},
            {"slotID":5},
            {"slotID":7,"penalties":{"SG":1,"TIME":5}}
        ]}"#;
        let m = parse_message(msg).unwrap();
        assert_eq!(m.len(), 2);
        assert_eq!(m[&3], SlotPenalties { slot_id: 3, drive_through: 1, stop_go: 0, time: 0 });
        assert_eq!(m[&7].stop_go, 1);
        assert_eq!(m[&7].time, 5);
    }

    #[test]
    fn ignores_messages_without_body() {
        assert!(parse_message(r#"{"messageType":"ACK"}"#).is_none());
        assert!(parse_message("not json").is_none());
        assert!(parse_message(r#"{"body":[]}"#).unwrap().is_empty());
    }

    #[test]
    fn client_frames_are_masked_and_round_trip() {
        let f = encode_client_frame(0x1, b"hello", [1, 2, 3, 4]);
        assert_eq!(f[0], 0x81);
        assert_eq!(f[1], 0x80 | 5);
        let (fin, op, payload) = read_server_frame(&mut &f[..]).unwrap();
        assert!(fin);
        assert_eq!(op, 0x1);
        assert_eq!(payload, b"hello");
    }

    #[test]
    fn reads_unmasked_extended_server_frame() {
        let body = vec![b'x'; 300];
        let mut f = vec![0x81, 126];
        f.extend_from_slice(&(300u16).to_be_bytes());
        f.extend_from_slice(&body);
        let (_, _, payload) = read_server_frame(&mut &f[..]).unwrap();
        assert_eq!(payload.len(), 300);
    }

    #[test]
    fn disabled_by_default() {
        assert!(!enabled_from_config(None));
        assert!(enabled_from_config(Some("true")));
        assert!(!enabled_from_config(Some("false")));
    }
}

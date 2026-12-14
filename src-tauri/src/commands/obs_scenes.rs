//! Changement de scène OBS automatique (streamers), **désactivé par défaut**.
//!
//! L'app se connecte à OBS par son protocole WebSocket v5 (`ws://127.0.0.1:4455`,
//! port réglable) et bascule la scène de programme selon le moment de la séance :
//! menus/chargement, garage/box, en piste, replay du jeu, après le damier (scène
//! gardée `CHECKERED_HOLD`), pause. Chaque moment peut aussi « ne rien faire ».
//!
//! - Moments : déduits de la dernière trame live (`live::last_frame`) — écran du
//!   jeu (`navigation/state` via le pont REST), replay du jeu, voiture au box,
//!   pause, drapeau à damier (`mFinishStatus`, fin de séance `mGamePhase` = 8).
//! - Main rendue au streamer : un changement de scène qu'on n'a pas demandé
//!   (`CurrentProgramSceneChanged`) suspend toute bascule jusqu'au prochain
//!   changement de moment (`Director::on_program_scene`).
//! - Reconnexion silencieuse avec recul (2 → 30 s) ; OBS fermé ne bloque rien
//!   (thread dédié, connexion locale avec délai court).
//! - Authentification SHA-256 challenge/salt (`auth_string`). Le mot de passe est
//!   rangé dans le coffre Windows (`secret_vault`) et n'est **jamais** journalisé
//!   ni renvoyé à l'interface.
//! - Client RFC 6455 minimal : trames de `lmu_ui_socket` (aucune crate ajoutée).

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::io::{self, BufReader, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State};

use super::lmu_rest::{Freshness, GameScreen};
use super::lmu_ui_socket::{encode_client_frame, read_server_frame};
use crate::db::{self, DbState};
use crate::error::AppError;

/// Clé de config (JSON `ObsConfig`).
pub const CONFIG_OBS_SCENES: &str = "obs_scenes";
/// Entrée du coffre Windows pour le mot de passe du serveur WebSocket d'OBS.
const VAULT_PASSWORD: &str = "obs_websocket_password";
pub const OBS_DEFAULT_PORT: u16 = 4455;
/// Consommateur de la boucle live tant que le réglage est actif.
const LIVE_CONSUMER: &str = "obs-scenes";
/// Scène « après le damier » gardée ce temps avant de revenir au moment courant.
pub const CHECKERED_HOLD: Duration = Duration::from_secs(20);
/// Un moment doit tenir ce temps avant de basculer (évite les clignotements).
pub const STABLE_FOR: Duration = Duration::from_millis(1000);
/// Cadence de la machine d'état.
const TICK: Duration = Duration::from_millis(400);
/// Abonnement aux événements de scènes (`EventSubscription::Scenes` = 1 << 2).
const EVENTS_SCENES: u32 = 1 << 2;
/// Code de fermeture d'OBS : authentification refusée.
const CLOSE_AUTH_FAILED: u16 = 4009;

// ═══════════════════════════════════════════════════════════════════════════
// Authentification (protocole obs-websocket v5)
// ═══════════════════════════════════════════════════════════════════════════

fn sha256_b64(data: &[u8]) -> String {
    let d = ring::digest::digest(&ring::digest::SHA256, data);
    super::widget_server::b64(d.as_ref())
}

/// `base64(sha256(base64(sha256(password + salt)) + challenge))`.
pub fn auth_string(password: &str, salt: &str, challenge: &str) -> String {
    let secret = sha256_b64(format!("{password}{salt}").as_bytes());
    sha256_b64(format!("{secret}{challenge}").as_bytes())
}

// ═══════════════════════════════════════════════════════════════════════════
// Machine d'état : moment de séance → scène
// ═══════════════════════════════════════════════════════════════════════════

/// Moment de la séance, chacun associable à une scène OBS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Moment {
    Menus,
    Garage,
    Track,
    Replay,
    Checkered,
    Pause,
}

impl Moment {
    pub const ALL: [Moment; 6] =
        [Moment::Menus, Moment::Garage, Moment::Track, Moment::Replay, Moment::Checkered, Moment::Pause];

    pub fn key(self) -> &'static str {
        match self {
            Moment::Menus => "menus",
            Moment::Garage => "garage",
            Moment::Track => "track",
            Moment::Replay => "replay",
            Moment::Checkered => "checkered",
            Moment::Pause => "pause",
        }
    }

    pub fn from_key(k: &str) -> Option<Moment> {
        Moment::ALL.into_iter().find(|m| m.key() == k)
    }
}

/// Ce que l'app sait de la séance à un instant (déduit d'une trame live).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Signals {
    /// Replay du jeu à l'écran.
    pub replay: bool,
    /// Le jeu charge ou montre un menu hors épreuve (ou ne tourne pas).
    pub menu: bool,
    /// Écran d'épreuve hors pilotage (moniteur, garage, réglages).
    pub event_screen: bool,
    /// Voiture du joueur présente dans le scoring.
    pub has_player: bool,
    /// Voiture dans son box.
    pub in_garage_stall: bool,
    /// Horloge de séance arrêtée.
    pub paused: bool,
    /// Le joueur a passé le damier (ou la séance est terminée).
    pub finished: bool,
}

/// Moment « brut » (sans le maintien du damier).
pub fn raw_moment(s: &Signals) -> Moment {
    if s.replay {
        Moment::Replay
    } else if s.menu {
        Moment::Menus
    } else if !s.has_player {
        if s.event_screen {
            Moment::Garage
        } else {
            Moment::Menus
        }
    } else if s.in_garage_stall {
        Moment::Garage
    } else if s.paused {
        Moment::Pause
    } else {
        Moment::Track
    }
}

/// Décide quand basculer et vers quelle scène. Logique pure : l'heure est
/// fournie par l'appelant, les échanges avec OBS passent par les `on_*`.
#[derive(Debug, Default)]
pub struct Director {
    scenes: HashMap<Moment, String>,
    /// Moment retenu (stable).
    moment: Option<Moment>,
    /// Moment observé et depuis quand (stabilisation).
    candidate: Option<(Moment, Instant)>,
    /// Damier déjà vu pour cette arrivée (pas de redéclenchement).
    finished_latched: bool,
    checkered_until: Option<Instant>,
    /// Scène à appliquer pour le moment retenu.
    pending: bool,
    /// Le streamer a repris la main : plus de bascule avant le prochain moment.
    manual: bool,
    /// Scène qu'on vient de demander (pour reconnaître notre propre événement).
    expected: Option<String>,
    /// Scène de programme courante selon OBS.
    current: Option<String>,
    /// Liste des scènes reçue : on connaît la scène courante.
    ready: bool,
}

impl Director {
    pub fn new(scenes: HashMap<Moment, String>) -> Self {
        Director { scenes, ..Default::default() }
    }

    pub fn moment(&self) -> Option<Moment> {
        self.moment
    }

    pub fn manual(&self) -> bool {
        self.manual
    }

    pub fn current(&self) -> Option<&str> {
        self.current.as_deref()
    }

    /// Nouvelle correspondance (réglage modifié) : appliquée tout de suite.
    pub fn set_scenes(&mut self, scenes: HashMap<Moment, String>) {
        self.scenes = scenes;
        self.manual = false;
        self.pending = true;
    }

    /// Connexion (ré)établie, scène courante connue.
    pub fn on_connected(&mut self, current: Option<String>) {
        self.current = current;
        self.expected = None;
        self.ready = true;
        self.pending = true;
    }

    pub fn on_disconnected(&mut self) {
        self.ready = false;
        self.expected = None;
    }

    /// `CurrentProgramSceneChanged` : la nôtre, ou le streamer reprend la main.
    pub fn on_program_scene(&mut self, name: &str) {
        self.current = Some(name.to_string());
        if self.expected.as_deref() == Some(name) {
            self.expected = None;
        } else {
            self.expected = None;
            self.manual = true;
        }
    }

    /// `SetCurrentProgramScene` refusé (scène supprimée, renommée…).
    pub fn on_request_failed(&mut self) {
        self.expected = None;
    }

    /// Un pas de la machine. Renvoie la scène à demander à OBS, s'il le faut.
    pub fn tick(&mut self, signals: Option<Signals>, now: Instant) -> Option<String> {
        if let Some(s) = signals {
            if s.finished && !self.finished_latched {
                self.finished_latched = true;
                self.checkered_until = Some(now + CHECKERED_HOLD);
            } else if !s.finished && s.has_player {
                self.finished_latched = false;
            }
            let holding = self.checkered_until.is_some_and(|t| now < t);
            if !holding {
                self.checkered_until = None;
            }
            let raw = if holding && !s.replay { Moment::Checkered } else { raw_moment(&s) };
            // Le damier bascule tout de suite ; le reste doit tenir `STABLE_FOR`.
            let stable = if raw == Moment::Checkered {
                self.candidate = Some((raw, now));
                Some(raw)
            } else {
                match self.candidate {
                    Some((m, since)) if m == raw => (now.duration_since(since) >= STABLE_FOR).then_some(raw),
                    _ => {
                        self.candidate = Some((raw, now));
                        None
                    }
                }
            };
            if let Some(m) = stable {
                if self.moment != Some(m) {
                    self.moment = Some(m);
                    self.manual = false;
                    self.pending = true;
                }
            }
        }
        self.apply()
    }

    fn apply(&mut self) -> Option<String> {
        if !self.ready || !self.pending || self.manual {
            return None;
        }
        let m = self.moment?;
        self.pending = false;
        let scene = self.scenes.get(&m).filter(|s| !s.is_empty())?.clone();
        if self.current.as_deref() == Some(scene.as_str()) {
            return None;
        }
        self.expected = Some(scene.clone());
        Some(scene)
    }
}

/// Signaux d'une trame live ; `None` sans trame récente (boucle live arrêtée).
fn signals_of(frame: Option<&super::live::LiveData>) -> Option<Signals> {
    let d = frame?;
    if !d.connected {
        return Some(Signals { menu: true, ..Default::default() });
    }
    let screen = d
        .rest
        .as_ref()
        .filter(|r| r.nav.state == Freshness::Fresh)
        .and_then(|r| r.nav.data.as_ref())
        .map(|n| n.screen);
    let phase_over = d.session.as_ref().is_some_and(|s| s.game_phase == 8);
    Some(Signals {
        replay: d.game_replay,
        menu: matches!(screen, Some(GameScreen::Loading | GameScreen::MainMenu | GameScreen::OtherMenu))
            || (d.session.is_none() && d.player.is_none()),
        event_screen: screen == Some(GameScreen::Event),
        has_player: d.player.is_some(),
        in_garage_stall: d.player_in_garage_stall,
        paused: d.paused && !d.game_replay,
        finished: d.player.as_ref().is_some_and(|p| p.finish_status == 1) || (phase_over && d.player.is_some()),
    })
}

// ═══════════════════════════════════════════════════════════════════════════
// Réglage et état
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ObsConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_port")]
    pub port: u16,
    /// Moment (`menus`, `garage`…) → nom de scène ; absent ou vide = ne rien faire.
    #[serde(default)]
    pub scenes: BTreeMap<String, String>,
}

fn default_port() -> u16 {
    OBS_DEFAULT_PORT
}

impl Default for ObsConfig {
    fn default() -> Self {
        ObsConfig { enabled: false, port: OBS_DEFAULT_PORT, scenes: BTreeMap::new() }
    }
}

impl ObsConfig {
    pub fn from_json(v: Option<&str>) -> ObsConfig {
        v.and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default()
    }

    fn scene_map(&self) -> HashMap<Moment, String> {
        self.scenes
            .iter()
            .filter(|(_, v)| !v.trim().is_empty())
            .filter_map(|(k, v)| Moment::from_key(k).map(|m| (m, v.clone())))
            .collect()
    }
}

/// État présenté à l'interface.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ObsStatus {
    /// `off`, `connecting`, `connected`, `not_found`, `auth_failed`,
    /// `password_missing`, `error`.
    pub state: &'static str,
    pub scenes: Vec<String>,
    pub current_scene: Option<String>,
    pub moment: Option<Moment>,
    /// Le streamer a repris la main jusqu'au prochain moment.
    pub manual: bool,
}

impl Default for ObsStatus {
    fn default() -> Self {
        ObsStatus { state: "off", scenes: Vec::new(), current_scene: None, moment: None, manual: false }
    }
}

/// Réglage renvoyé à l'interface (sans le mot de passe).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsSettingsView {
    #[serde(flatten)]
    pub config: ObsConfig,
    pub has_password: bool,
}

#[derive(Clone)]
struct Conn {
    config: ObsConfig,
    password: Option<String>,
}

static CONN: Mutex<Option<Conn>> = Mutex::new(None);
static STATUS: Mutex<Option<ObsStatus>> = Mutex::new(None);
/// Incrémenté à chaque modification du réglage (le thread se réaligne).
static GEN: AtomicU64 = AtomicU64::new(0);
static WORKER: AtomicBool = AtomicBool::new(false);
static LIVE_HELD: AtomicBool = AtomicBool::new(false);
static APP: OnceLock<AppHandle> = OnceLock::new();

fn conn() -> Option<Conn> {
    CONN.lock().ok().and_then(|g| g.clone())
}

fn set_status(f: impl FnOnce(&mut ObsStatus)) {
    if let Ok(mut g) = STATUS.lock() {
        f(g.get_or_insert_with(ObsStatus::default));
    }
}

fn set_state(state: &'static str) {
    set_status(|s| {
        s.state = state;
        if state != "connected" {
            s.current_scene = None;
            s.manual = false;
        }
    });
}

fn password_from_vault() -> Option<String> {
    super::secret_vault::get(VAULT_PASSWORD)
}

/// Applique un réglage : mémoire, boucle live, thread.
fn apply(config: ObsConfig, password: Option<String>) {
    let enabled = config.enabled;
    if let Ok(mut g) = CONN.lock() {
        *g = Some(Conn { config, password });
    }
    GEN.fetch_add(1, Ordering::SeqCst);
    if let Some(app) = APP.get() {
        if enabled {
            if !LIVE_HELD.swap(true, Ordering::SeqCst) && super::live::acquire(app, LIVE_CONSUMER).is_err() {
                LIVE_HELD.store(false, Ordering::SeqCst);
            }
        } else if LIVE_HELD.swap(false, Ordering::SeqCst) {
            super::live::release_window(LIVE_CONSUMER);
        }
    }
    if enabled {
        ensure_worker();
    } else {
        set_state("off");
    }
}

/// Démarrage de l'app (`lib.rs`) : réglage lu en base.
pub fn init(app: &AppHandle) {
    let _ = APP.set(app.clone());
    let raw = db::config_get(app.state::<DbState>().inner(), CONFIG_OBS_SCENES).ok().flatten();
    let config = ObsConfig::from_json(raw.as_deref());
    let password = if config.enabled { password_from_vault() } else { None };
    apply(config, password);
}

// ═══════════════════════════════════════════════════════════════════════════
// Client WebSocket
// ═══════════════════════════════════════════════════════════════════════════

enum Incoming {
    Text(String),
    Close(Option<u16>),
}

#[derive(Debug, PartialEq)]
enum SessionEnd {
    NotFound,
    AuthFailed,
    PasswordMissing,
    Protocol,
    /// Coupure après connexion : on retente vite.
    Dropped,
    /// Réglage modifié ou désactivé.
    Reconfigured,
}

fn mask() -> [u8; 4] {
    use ring::rand::SecureRandom;
    let mut b = [0u8; 4];
    let _ = ring::rand::SystemRandom::new().fill(&mut b);
    b
}

fn send_text(w: &Mutex<TcpStream>, v: &Value) -> io::Result<()> {
    let frame = encode_client_frame(0x1, v.to_string().as_bytes(), mask());
    w.lock().map_err(|_| io::Error::other("lock"))?.write_all(&frame)
}

/// Lit un message complet (fragments réassemblés, pings répondus).
fn read_message(r: &mut impl Read, w: &Mutex<TcpStream>) -> io::Result<Incoming> {
    let mut message = Vec::new();
    loop {
        let (fin, opcode, payload) = read_server_frame(r)?;
        match opcode {
            0x8 => {
                let code = (payload.len() >= 2).then(|| u16::from_be_bytes([payload[0], payload[1]]));
                return Ok(Incoming::Close(code));
            }
            0x9 => {
                let frame = encode_client_frame(0xA, &payload, mask());
                w.lock().map_err(|_| io::Error::other("lock"))?.write_all(&frame)?;
                continue;
            }
            0xA => continue,
            _ => {}
        }
        message.extend_from_slice(&payload);
        if fin {
            return Ok(Incoming::Text(String::from_utf8_lossy(&message).into_owned()));
        }
    }
}

fn handshake(stream: &mut TcpStream, reader: &mut BufReader<TcpStream>, port: u16) -> io::Result<()> {
    use ring::rand::SecureRandom;
    let mut key = [0u8; 16];
    let _ = ring::rand::SystemRandom::new().fill(&mut key);
    let key = super::widget_server::b64(&key);
    let req = format!(
        "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
         Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n"
    );
    stream.write_all(req.as_bytes())?;
    let mut head = Vec::new();
    let mut b = [0u8; 1];
    while !head.ends_with(b"\r\n\r\n") {
        reader.read_exact(&mut b)?;
        head.push(b[0]);
        if head.len() > 8192 {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "handshake too long"));
        }
    }
    if !String::from_utf8_lossy(&head).starts_with("HTTP/1.1 101") {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "upgrade refused"));
    }
    Ok(())
}

/// Message OBS `{op, d}`.
fn parse_op(text: &str) -> Option<(i64, Value)> {
    let v: Value = serde_json::from_str(text).ok()?;
    Some((v.get("op")?.as_i64()?, v.get("d").cloned().unwrap_or(Value::Null)))
}

/// Message `Identify` (op 1) en réponse au `Hello` (op 0).
pub fn identify_message(hello: &Value, password: Option<&str>) -> Result<Value, &'static str> {
    let mut d = json!({ "rpcVersion": 1, "eventSubscriptions": EVENTS_SCENES });
    if let Some(auth) = hello.get("authentication") {
        let pw = password.filter(|p| !p.is_empty()).ok_or("password_missing")?;
        let challenge = auth.get("challenge").and_then(Value::as_str).unwrap_or_default();
        let salt = auth.get("salt").and_then(Value::as_str).unwrap_or_default();
        d["authentication"] = Value::String(auth_string(pw, salt, challenge));
    }
    Ok(json!({ "op": 1, "d": d }))
}

fn request(w: &Mutex<TcpStream>, id: &mut u64, kind: &str, data: Value) -> io::Result<()> {
    *id += 1;
    send_text(w, &json!({ "op": 6, "d": { "requestType": kind, "requestId": id.to_string(), "requestData": data } }))
}

fn scene_names(data: &Value) -> Vec<String> {
    let mut list: Vec<(i64, String)> = data
        .get("scenes")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let name = s.get("sceneName")?.as_str()?.to_string();
                    Some((s.get("sceneIndex").and_then(Value::as_i64).unwrap_or(0), name))
                })
                .collect()
        })
        .unwrap_or_default();
    // OBS numérote du bas vers le haut : on rend l'ordre de sa liste.
    list.sort_by(|a, b| b.0.cmp(&a.0));
    list.into_iter().map(|(_, n)| n).collect()
}

/// Une connexion complète, jusqu'à coupure ou changement de réglage.
fn session(c: &Conn, gen: u64, director: &mut Director) -> (SessionEnd, u64) {
    let mut seen = gen;
    let end = session_inner(c, &mut seen, director);
    (end, seen)
}

fn session_inner(c: &Conn, seen: &mut u64, director: &mut Director) -> SessionEnd {
    let addr = SocketAddr::from(([127, 0, 0, 1], c.config.port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_secs(1)) else {
        return SessionEnd::NotFound;
    };
    let _ = stream.set_nodelay(true);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let Ok(clone) = stream.try_clone() else { return SessionEnd::NotFound };
    let mut reader = BufReader::new(clone);
    if handshake(&mut stream, &mut reader, c.config.port).is_err() {
        return SessionEnd::NotFound;
    }
    let Ok(wclone) = stream.try_clone() else { return SessionEnd::Protocol };
    let writer = Arc::new(Mutex::new(wclone));

    // Hello → Identify → Identified.
    let hello = match read_message(&mut reader, &writer) {
        Ok(Incoming::Text(t)) => match parse_op(&t) {
            Some((0, d)) => d,
            _ => return SessionEnd::Protocol,
        },
        _ => return SessionEnd::Protocol,
    };
    let identify = match identify_message(&hello, c.password.as_deref()) {
        Ok(v) => v,
        Err(_) => {
            let _ = stream.shutdown(Shutdown::Both);
            return SessionEnd::PasswordMissing;
        }
    };
    if send_text(&writer, &identify).is_err() {
        return SessionEnd::Protocol;
    }
    match read_message(&mut reader, &writer) {
        Ok(Incoming::Text(t)) if matches!(parse_op(&t), Some((2, _))) => {}
        Ok(Incoming::Close(Some(CLOSE_AUTH_FAILED))) => return SessionEnd::AuthFailed,
        _ => return SessionEnd::Protocol,
    }
    crate::app_info!("OBS connecté (port {})", c.config.port);

    // Lecture dans un thread à part ; la boucle ci-dessous fait tourner la machine.
    // Sous Windows, chaque copie du socket (`try_clone`) garde son propre délai : il faut
    // le lever sur celle qui lit, sinon 3 s de silence d'OBS coupent la session en boucle.
    let _ = stream.set_read_timeout(None);
    let _ = reader.get_ref().set_read_timeout(None);
    let (tx, rx) = mpsc::channel::<Incoming>();
    {
        let writer = writer.clone();
        std::thread::spawn(move || loop {
            match read_message(&mut reader, &writer) {
                Ok(msg) => {
                    let closed = matches!(msg, Incoming::Close(_));
                    if tx.send(msg).is_err() || closed {
                        return;
                    }
                }
                Err(_) => return,
            }
        });
    }

    let mut req_id = 0u64;
    let end = 'outer: {
        if request(&writer, &mut req_id, "GetSceneList", json!({})).is_err() {
            break 'outer SessionEnd::Dropped;
        }
        set_state("connected");
        loop {
            // Réglage modifié : reconnexion si l'accès change, sinon nouvelle correspondance.
            let g = GEN.load(Ordering::SeqCst);
            if g != *seen {
                match conn() {
                    Some(n) if n.config.enabled && n.config.port == c.config.port && n.password == c.password => {
                        director.set_scenes(n.config.scene_map());
                        *seen = g;
                    }
                    _ => break 'outer SessionEnd::Reconfigured,
                }
            }
            match rx.recv_timeout(TICK) {
                Ok(Incoming::Text(t)) => {
                    let Some((op, d)) = parse_op(&t) else { continue };
                    match op {
                        5 => {
                            let kind = d.get("eventType").and_then(Value::as_str).unwrap_or_default();
                            match kind {
                                "CurrentProgramSceneChanged" => {
                                    if let Some(name) = d.pointer("/eventData/sceneName").and_then(Value::as_str) {
                                        director.on_program_scene(name);
                                    }
                                }
                                "SceneListChanged" | "SceneCreated" | "SceneRemoved" | "SceneNameChanged" => {
                                    if request(&writer, &mut req_id, "GetSceneList", json!({})).is_err() {
                                        break 'outer SessionEnd::Dropped;
                                    }
                                }
                                _ => {}
                            }
                        }
                        7 => {
                            let ok = d.pointer("/requestStatus/result").and_then(Value::as_bool).unwrap_or(false);
                            match d.get("requestType").and_then(Value::as_str).unwrap_or_default() {
                                "GetSceneList" if ok => {
                                    let data = d.get("responseData").cloned().unwrap_or(Value::Null);
                                    let current =
                                        data.get("currentProgramSceneName").and_then(Value::as_str).map(str::to_string);
                                    let names = scene_names(&data);
                                    set_status(|s| s.scenes = names);
                                    if !director.ready {
                                        director.on_connected(current);
                                    }
                                }
                                "SetCurrentProgramScene" if !ok => director.on_request_failed(),
                                _ => {}
                            }
                        }
                        _ => {}
                    }
                }
                Ok(Incoming::Close(_)) | Err(mpsc::RecvTimeoutError::Disconnected) => break 'outer SessionEnd::Dropped,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
            let frame = super::live::last_frame();
            if let Some(scene) = director.tick(signals_of(frame.as_ref()), Instant::now()) {
                if request(&writer, &mut req_id, "SetCurrentProgramScene", json!({ "sceneName": scene })).is_err() {
                    break 'outer SessionEnd::Dropped;
                }
            }
            set_status(|s| {
                s.current_scene = director.current().map(str::to_string);
                s.moment = director.moment();
                s.manual = director.manual();
            });
        }
    };
    director.on_disconnected();
    if let Ok(mut w) = writer.lock() {
        let _ = w.write_all(&encode_client_frame(0x8, &1000u16.to_be_bytes(), mask()));
    }
    let _ = stream.shutdown(Shutdown::Both);
    end
}

fn ensure_worker() {
    if WORKER.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| {
        let mut director = Director::default();
        let mut backoff = Duration::from_secs(2);
        let mut last_gen = u64::MAX;
        loop {
            let gen = GEN.load(Ordering::SeqCst);
            let Some(c) = conn().filter(|c| c.config.enabled) else {
                WORKER.store(false, Ordering::SeqCst);
                set_state("off");
                return;
            };
            if gen != last_gen {
                director.set_scenes(c.config.scene_map());
                last_gen = gen;
                backoff = Duration::from_secs(2);
            }
            set_status(|s| {
                if s.state == "off" {
                    s.state = "connecting";
                }
            });
            // La session a pu adopter une génération plus récente (correspondance seule).
            let (end, gen_now) = session(&c, gen, &mut director);
            let wait = match end {
                SessionEnd::Reconfigured => Duration::ZERO,
                SessionEnd::Dropped => {
                    set_state("connecting");
                    backoff = Duration::from_secs(2);
                    backoff
                }
                SessionEnd::NotFound => {
                    set_state("not_found");
                    let w = backoff;
                    backoff = (backoff * 2).min(Duration::from_secs(30));
                    w
                }
                SessionEnd::AuthFailed => {
                    set_state("auth_failed");
                    Duration::from_secs(60)
                }
                SessionEnd::PasswordMissing => {
                    set_state("password_missing");
                    Duration::from_secs(60)
                }
                SessionEnd::Protocol => {
                    set_state("error");
                    let w = backoff;
                    backoff = (backoff * 2).min(Duration::from_secs(30));
                    w
                }
            };
            if end != SessionEnd::Reconfigured {
                // Une correspondance seule déjà appliquée ne force pas de reconnexion immédiate.
                last_gen = gen_now;
            }
            // Attente interruptible par un changement de réglage.
            let until = Instant::now() + wait;
            while Instant::now() < until && GEN.load(Ordering::SeqCst) == gen_now {
                std::thread::sleep(Duration::from_millis(250));
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// Commandes
// ═══════════════════════════════════════════════════════════════════════════

#[tauri::command]
pub fn obs_get_settings(db: State<'_, DbState>) -> Result<ObsSettingsView, AppError> {
    let raw = db::config_get(db.inner(), CONFIG_OBS_SCENES)?;
    let config = ObsConfig::from_json(raw.as_deref());
    let has_password = conn().and_then(|c| c.password).is_some() || password_from_vault().is_some();
    Ok(ObsSettingsView { config, has_password })
}

/// Enregistre le réglage. `password` : `None` garde l'actuel, `""` l'efface.
#[tauri::command]
pub fn obs_save_settings(
    settings: ObsConfig,
    password: Option<String>,
    db: State<'_, DbState>,
) -> Result<ObsStatus, AppError> {
    let mut settings = settings;
    if settings.port == 0 {
        settings.port = OBS_DEFAULT_PORT;
    }
    settings.scenes.retain(|k, v| Moment::from_key(k).is_some() && !v.trim().is_empty());
    let json = serde_json::to_string(&settings).map_err(|e| AppError::Parse(e.to_string()))?;
    db::config_set(db.inner(), CONFIG_OBS_SCENES, &json)?;
    let mut pw = conn().and_then(|c| c.password).or_else(password_from_vault);
    match password {
        Some(p) if p.is_empty() => {
            super::secret_vault::delete(VAULT_PASSWORD);
            pw = None;
        }
        Some(p) => {
            // Hors coffre (refus de Windows), gardé en mémoire pour la session.
            let _ = super::secret_vault::put(VAULT_PASSWORD, &p);
            pw = Some(p);
        }
        None => {}
    }
    apply(settings, pw);
    Ok(obs_status())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsImport {
    /// Fichier de configuration d'OBS trouvé et lu.
    pub found: bool,
    /// Un mot de passe y figure (et a été rangé).
    pub has_password: bool,
    pub port: Option<u16>,
}

/// Champs utiles de `plugin_config/obs-websocket/config.json`.
pub fn parse_obs_websocket_config(text: &str) -> Option<(Option<String>, Option<u16>, bool)> {
    let v: Value = serde_json::from_str(text).ok()?;
    let password = v.get("server_password").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    let port = v.get("server_port").and_then(Value::as_u64).and_then(|p| u16::try_from(p).ok()).filter(|p| *p > 0);
    let auth = v.get("auth_required").and_then(Value::as_bool).unwrap_or(password.is_some());
    Some((password, port, auth))
}

/// « Lire depuis OBS » : mot de passe (et port) du serveur WebSocket d'OBS.
#[tauri::command]
pub fn obs_import_password(db: State<'_, DbState>) -> Result<ObsImport, AppError> {
    let Some(appdata) = std::env::var_os("APPDATA") else {
        return Ok(ObsImport { found: false, has_password: false, port: None });
    };
    let path = std::path::Path::new(&appdata).join("obs-studio/plugin_config/obs-websocket/config.json");
    let Some((password, port, auth)) = std::fs::read_to_string(&path).ok().and_then(|t| parse_obs_websocket_config(&t))
    else {
        return Ok(ObsImport { found: false, has_password: false, port: None });
    };
    let raw = db::config_get(db.inner(), CONFIG_OBS_SCENES)?;
    let mut config = ObsConfig::from_json(raw.as_deref());
    if let Some(p) = port {
        config.port = p;
    }
    let has_password = auth && password.is_some();
    let pw_arg = if has_password { password } else { Some(String::new()) };
    obs_save_settings(config, pw_arg, db)?;
    Ok(ObsImport { found: true, has_password, port })
}

// ═══════════════════════════════════════════════════════════════════════════
// « Créer les scènes dans OBS » : connexion courte, requêtes une à une
// ═══════════════════════════════════════════════════════════════════════════

/// Connexion à part, le temps d'une série de requêtes (sans événements).
struct OneShot {
    stream: TcpStream,
    reader: BufReader<TcpStream>,
    writer: Mutex<TcpStream>,
    id: u64,
}

impl OneShot {
    fn open() -> Result<OneShot, &'static str> {
        let c = conn().filter(|c| c.config.enabled).ok_or("off")?;
        let addr = SocketAddr::from(([127, 0, 0, 1], c.config.port));
        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(1)).map_err(|_| "not_found")?;
        let _ = stream.set_nodelay(true);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut reader = BufReader::new(stream.try_clone().map_err(|_| "error")?);
        handshake(&mut stream, &mut reader, c.config.port).map_err(|_| "not_found")?;
        let writer = Mutex::new(stream.try_clone().map_err(|_| "error")?);
        let hello = match read_message(&mut reader, &writer) {
            Ok(Incoming::Text(t)) => match parse_op(&t) {
                Some((0, d)) => d,
                _ => return Err("error"),
            },
            _ => return Err("error"),
        };
        let mut identify = identify_message(&hello, c.password.as_deref())?;
        identify["d"]["eventSubscriptions"] = json!(0);
        send_text(&writer, &identify).map_err(|_| "error")?;
        match read_message(&mut reader, &writer) {
            Ok(Incoming::Text(t)) if matches!(parse_op(&t), Some((2, _))) => {}
            Ok(Incoming::Close(Some(CLOSE_AUTH_FAILED))) => return Err("auth_failed"),
            _ => return Err("error"),
        }
        Ok(OneShot { stream, reader, writer, id: 0 })
    }

    /// Envoie une requête et attend sa réponse : `Ok(responseData)` ou `Err(commentaire d'OBS)`.
    fn call(&mut self, kind: &str, data: Value) -> Result<Value, String> {
        request(&self.writer, &mut self.id, kind, data).map_err(|e| e.to_string())?;
        let want = self.id.to_string();
        loop {
            match read_message(&mut self.reader, &self.writer) {
                Ok(Incoming::Text(t)) => {
                    let Some((7, d)) = parse_op(&t) else { continue };
                    if d.get("requestId").and_then(Value::as_str) != Some(want.as_str()) {
                        continue;
                    }
                    if d.pointer("/requestStatus/result").and_then(Value::as_bool).unwrap_or(false) {
                        return Ok(d.get("responseData").cloned().unwrap_or(Value::Null));
                    }
                    let comment = d.pointer("/requestStatus/comment").and_then(Value::as_str).unwrap_or(kind);
                    return Err(format!("{kind}: {comment}"));
                }
                Ok(Incoming::Close(_)) => return Err("closed".into()),
                Err(e) => return Err(e.to_string()),
            }
        }
    }
}

impl Drop for OneShot {
    fn drop(&mut self) {
        if let Ok(mut w) = self.writer.lock() {
            let _ = w.write_all(&encode_client_frame(0x8, &1000u16.to_be_bytes(), mask()));
        }
        let _ = self.stream.shutdown(Shutdown::Both);
    }
}

/// Une source d'une scène à créer. Une source déjà présente dans OBS (même nom)
/// est réutilisée telle quelle : ses réglages ne sont pas modifiés.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsPlanItem {
    pub input_name: String,
    pub input_kind: String,
    #[serde(default)]
    pub settings: Value,
    pub x: Option<f64>,
    pub y: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsPlanScene {
    pub moment: String,
    pub name: String,
    pub items: Vec<ObsPlanItem>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObsCreateReport {
    /// Scènes créées.
    pub created: Vec<String>,
    /// Scènes déjà présentes, laissées telles quelles (mais reliées à leur moment).
    pub existing: Vec<String>,
    /// Première erreur d'OBS, s'il y en a eu une (la suite est abandonnée).
    pub error: Option<String>,
}

/// Taille du canevas d'OBS (résolution de base), pour placer les overlays.
#[tauri::command]
pub fn obs_canvas_size() -> Result<(u32, u32), AppError> {
    let mut c = OneShot::open().map_err(|e| AppError::Internal(format!("obs: {e}")))?;
    let v = c.call("GetVideoSettings", json!({})).map_err(AppError::Internal)?;
    let w = v.get("baseWidth").and_then(Value::as_u64).unwrap_or(1920) as u32;
    let h = v.get("baseHeight").and_then(Value::as_u64).unwrap_or(1080) as u32;
    Ok((w, h))
}

/// Crée les scènes prévues (sans toucher à celles qui existent), puis relie
/// chaque moment à sa scène dans le réglage.
#[tauri::command]
pub fn obs_create_scenes(plan: Vec<ObsPlanScene>, db: State<'_, DbState>) -> Result<ObsCreateReport, AppError> {
    let mut c = OneShot::open().map_err(|e| AppError::Internal(format!("obs: {e}")))?;
    let mut report = ObsCreateReport::default();
    let scenes: std::collections::HashSet<String> = c
        .call("GetSceneList", json!({}))
        .map(|v| scene_names(&v).into_iter().collect())
        .map_err(AppError::Internal)?;
    let mut inputs: std::collections::HashSet<String> = c
        .call("GetInputList", json!({}))
        .map_err(AppError::Internal)?
        .get("inputs")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|i| i.get("inputName")?.as_str().map(str::to_string)).collect())
        .unwrap_or_default();
    let mut linked: Vec<(String, String)> = Vec::new();
    'scenes: for sc in &plan {
        if Moment::from_key(&sc.moment).is_none() || sc.name.trim().is_empty() {
            continue;
        }
        if scenes.contains(&sc.name) {
            report.existing.push(sc.name.clone());
            linked.push((sc.moment.clone(), sc.name.clone()));
            continue;
        }
        if let Err(e) = c.call("CreateScene", json!({ "sceneName": sc.name })) {
            report.error = Some(e);
            break;
        }
        for it in &sc.items {
            let res = if inputs.contains(&it.input_name) {
                c.call("CreateSceneItem", json!({ "sceneName": sc.name, "sourceName": it.input_name }))
            } else {
                c.call(
                    "CreateInput",
                    json!({ "sceneName": sc.name, "inputName": it.input_name, "inputKind": it.input_kind,
                            "inputSettings": it.settings, "sceneItemEnabled": true }),
                )
            };
            let id = match res {
                Ok(v) => v.get("sceneItemId").and_then(Value::as_i64),
                Err(e) => {
                    report.error = Some(e);
                    break 'scenes;
                }
            };
            inputs.insert(it.input_name.clone());
            if let (Some(id), Some(x), Some(y)) = (id, it.x, it.y) {
                let _ = c.call(
                    "SetSceneItemTransform",
                    json!({ "sceneName": sc.name, "sceneItemId": id,
                            "sceneItemTransform": { "positionX": x, "positionY": y } }),
                );
            }
        }
        report.created.push(sc.name.clone());
        linked.push((sc.moment.clone(), sc.name.clone()));
    }
    drop(c);
    crate::app_info!(
        "OBS : {} scène(s) créée(s), {} déjà présente(s){}",
        report.created.len(),
        report.existing.len(),
        if report.error.is_some() { ", arrêt sur erreur" } else { "" }
    );
    if !linked.is_empty() {
        let raw = db::config_get(db.inner(), CONFIG_OBS_SCENES)?;
        let mut config = ObsConfig::from_json(raw.as_deref());
        for (m, n) in linked {
            config.scenes.insert(m, n);
        }
        obs_save_settings(config, None, db)?;
    }
    Ok(report)
}


#[tauri::command]
pub fn obs_status() -> ObsStatus {
    STATUS.lock().ok().and_then(|g| g.clone()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_matches_protocol_vector() {
        // Valeurs du `Hello` d'exemple de la documentation du protocole v5 ;
        // résultat recalculé indépendamment (crypto de Node).
        assert_eq!(
            auth_string(
                "supersecretpassword",
                "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=",
                "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=",
            ),
            "1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4="
        );
    }

    #[test]
    fn identify_adds_auth_only_when_asked() {
        let open = identify_message(&json!({ "rpcVersion": 1 }), None).unwrap();
        assert!(open["d"].get("authentication").is_none());
        assert_eq!(open["op"], 1);
        assert_eq!(open["d"]["eventSubscriptions"], 4);
        let hello = json!({ "authentication": { "challenge": "c", "salt": "s" } });
        assert_eq!(identify_message(&hello, None), Err("password_missing"));
        let with = identify_message(&hello, Some("pw")).unwrap();
        assert_eq!(with["d"]["authentication"], auth_string("pw", "s", "c"));
    }

    #[test]
    fn reads_obs_websocket_config() {
        let (pw, port, auth) =
            parse_obs_websocket_config(r#"{"auth_required":true,"server_password":"abc","server_port":4466}"#).unwrap();
        assert_eq!((pw.as_deref(), port, auth), (Some("abc"), Some(4466), true));
        let (pw, _, auth) = parse_obs_websocket_config(r#"{"auth_required":false,"server_password":""}"#).unwrap();
        assert_eq!((pw, auth), (None, false));
        assert!(parse_obs_websocket_config("pas du json").is_none());
    }

    #[test]
    fn scene_list_in_obs_order() {
        let d = json!({ "scenes": [
            { "sceneName": "Bas", "sceneIndex": 0 },
            { "sceneName": "Haut", "sceneIndex": 1 }
        ]});
        assert_eq!(scene_names(&d), vec!["Haut", "Bas"]);
    }

    fn map() -> HashMap<Moment, String> {
        [
            (Moment::Menus, "Attente"),
            (Moment::Garage, "Garage"),
            (Moment::Track, "Course"),
            (Moment::Replay, "Replay"),
            (Moment::Checkered, "Podium"),
        ]
        .into_iter()
        .map(|(m, s)| (m, s.to_string()))
        .collect()
    }

    fn track() -> Signals {
        Signals { has_player: true, ..Default::default() }
    }

    /// Fait tourner la machine `secs` secondes au pas de 0,5 s.
    fn run(d: &mut Director, s: Signals, t: &mut Instant, secs: f64) -> Vec<String> {
        let mut out = Vec::new();
        let steps = (secs / 0.5).round() as u32;
        for _ in 0..steps {
            *t += Duration::from_millis(500);
            if let Some(scene) = d.tick(Some(s), *t) {
                d.on_program_scene(&scene);
                out.push(scene);
            }
        }
        out
    }

    #[test]
    fn raw_moments() {
        assert_eq!(raw_moment(&Signals { menu: true, ..Default::default() }), Moment::Menus);
        assert_eq!(raw_moment(&Signals::default()), Moment::Menus);
        assert_eq!(raw_moment(&Signals { event_screen: true, ..Default::default() }), Moment::Garage);
        assert_eq!(raw_moment(&Signals { in_garage_stall: true, ..track() }), Moment::Garage);
        assert_eq!(raw_moment(&Signals { in_garage_stall: true, paused: true, ..track() }), Moment::Garage);
        assert_eq!(raw_moment(&Signals { paused: true, ..track() }), Moment::Pause);
        assert_eq!(raw_moment(&track()), Moment::Track);
        assert_eq!(raw_moment(&Signals { replay: true, menu: true, ..track() }), Moment::Replay);
    }

    #[test]
    fn switches_after_stable_moment_and_only_when_connected() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        // Pas encore de liste de scènes : rien n'est demandé.
        assert!(run(&mut d, track(), &mut t, 3.0).is_empty());
        d.on_connected(Some("Attente".into()));
        assert_eq!(run(&mut d, track(), &mut t, 1.0), vec!["Course"]);
        // Un clignotement de moins d'une seconde ne bascule pas.
        assert!(run(&mut d, Signals { in_garage_stall: true, ..track() }, &mut t, 0.5).is_empty());
        assert!(run(&mut d, track(), &mut t, 2.0).is_empty());
        assert_eq!(run(&mut d, Signals { in_garage_stall: true, ..track() }, &mut t, 2.0), vec!["Garage"]);
    }

    #[test]
    fn nothing_mapped_means_no_switch() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Course".into()));
        assert!(run(&mut d, track(), &mut t, 2.0).is_empty());
        // Pause sans scène associée : on reste où on est.
        assert!(run(&mut d, Signals { paused: true, ..track() }, &mut t, 3.0).is_empty());
        assert_eq!(d.moment(), Some(Moment::Pause));
    }

    #[test]
    fn checkered_holds_twenty_seconds_then_returns() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Course".into()));
        run(&mut d, track(), &mut t, 2.0);
        let fin = Signals { finished: true, ..track() };
        assert_eq!(run(&mut d, fin, &mut t, 0.5), vec!["Podium"]);
        assert!(run(&mut d, fin, &mut t, 19.0).is_empty());
        assert_eq!(d.moment(), Some(Moment::Checkered));
        // Fin du maintien : retour au moment réel (tour de décélération en piste).
        assert_eq!(run(&mut d, fin, &mut t, 3.0), vec!["Course"]);
        // Toujours « arrivé » : pas de second damier.
        assert!(run(&mut d, fin, &mut t, 30.0).is_empty());
        // Retour au box pendant le maintien d'une nouvelle arrivée : le damier passe d'abord.
        run(&mut d, track(), &mut t, 2.0);
        assert_eq!(run(&mut d, fin, &mut t, 0.5), vec!["Podium"]);
        let garage = Signals { in_garage_stall: true, ..fin };
        assert!(run(&mut d, garage, &mut t, 10.0).is_empty());
        assert_eq!(run(&mut d, garage, &mut t, 12.0), vec!["Garage"]);
    }

    #[test]
    fn replay_overrides_checkered_hold() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Course".into()));
        run(&mut d, track(), &mut t, 2.0);
        run(&mut d, Signals { finished: true, ..track() }, &mut t, 1.0);
        let replay = Signals { replay: true, finished: true, ..track() };
        assert_eq!(run(&mut d, replay, &mut t, 2.0), vec!["Replay"]);
    }

    #[test]
    fn streamer_takes_over_until_next_moment() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Attente".into()));
        assert_eq!(run(&mut d, track(), &mut t, 2.0), vec!["Course"]);
        // Le streamer passe sur sa caméra : on ne force plus.
        d.on_program_scene("Webcam");
        assert!(d.manual());
        assert!(run(&mut d, track(), &mut t, 10.0).is_empty());
        // Nouvelle connexion pendant la reprise en main : toujours rien.
        d.on_disconnected();
        d.on_connected(Some("Webcam".into()));
        assert!(run(&mut d, track(), &mut t, 3.0).is_empty());
        // Prochain moment : l'app reprend.
        assert_eq!(run(&mut d, Signals { in_garage_stall: true, ..track() }, &mut t, 2.0), vec!["Garage"]);
        assert!(!d.manual());
    }

    #[test]
    fn own_switch_is_not_a_takeover_and_failed_request_is_forgotten() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Attente".into()));
        t += Duration::from_millis(500);
        assert_eq!(d.tick(Some(track()), t), None);
        t += Duration::from_millis(1000);
        assert_eq!(d.tick(Some(track()), t), Some("Course".into()));
        d.on_request_failed();
        // Plus tard, un changement de scène quelconque est bien une reprise en main.
        d.on_program_scene("Course");
        assert!(d.manual());
    }

    #[test]
    fn new_mapping_applies_and_clears_takeover() {
        let mut d = Director::new(map());
        let mut t = Instant::now();
        d.on_connected(Some("Attente".into()));
        run(&mut d, track(), &mut t, 2.0);
        d.on_program_scene("Webcam");
        let mut m = map();
        m.insert(Moment::Track, "Course 2".into());
        d.set_scenes(m);
        assert_eq!(run(&mut d, track(), &mut t, 0.5), vec!["Course 2"]);
    }

    #[test]
    fn config_roundtrip_and_defaults() {
        let c = ObsConfig::from_json(None);
        assert!(!c.enabled);
        assert_eq!(c.port, 4455);
        let c = ObsConfig::from_json(Some(r#"{"enabled":true,"scenes":{"track":"Course","pause":"","bogus":"X"}}"#));
        assert_eq!(c.port, 4455);
        let m = c.scene_map();
        assert_eq!(m.len(), 1);
        assert_eq!(m.get(&Moment::Track).map(String::as_str), Some("Course"));
    }
}

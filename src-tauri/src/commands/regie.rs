//! Régie : le live consultable depuis une tablette du réseau local.
//!
//! **Désactivée par défaut**, démarrée uniquement à la demande (Config). Petit
//! serveur HTTP/1.1 sur un thread dédié, en **lecture seule** :
//! - `GET /` : page autonome (`data/regie.html`, sans dépendance, plusieurs
//!   gabarits au choix sur la tablette) ;
//! - `POST /api/login` : code à 6 chiffres → jeton d'appareil (gardé dans `regie_devices.json`) ;
//! - `GET /api/live` : dernière trame live allégée (sans tracé) ;
//! - `GET /api/track` : tracé, voie des stands, bornes de secteurs ;
//! - `GET /api/inputs` : pédales, volant, rapport, régime (écran Pédales, ~15 Hz) ;
//! - `GET /api/pit` : menu des stands du jeu (écran Stand) ;
//! - `POST /api/pit/set`, `POST /api/pit/answer` : réglage du menu ou réponse à
//!   un ordre vocal relu. **Seule exception** à la lecture seule, et seulement si
//!   « Autoriser l'écriture dans le jeu » est actif : la régie ne touche pas au jeu
//!   elle-même, elle transmet la demande à l'app (`regie-pit-set` / `regie-pit-answer`),
//!   qui écrit avec les mêmes garde-fous qu'à la voix (relecture par le jeu).
//!
//! Garde-fous : écoute sur l'adresse du réseau local (pas `0.0.0.0`), code
//! comparé en temps constant, 5 essais ratés par adresse → 60 s de blocage,
//! en-tête `Host` limité à une adresse IP ou `localhost` (anti DNS rebinding),
//! corps de requête ≤ 4 Ko, aucune autre route d'écriture (jamais de setup).
//! Le code change à chaque démarrage ; les jetons des appareils déjà connectés sont
//! gardés sans expiration (choix du 2026-12-09) jusqu'à « Oublier les appareils ».

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use super::live;
use crate::error::AppError;

const PAGE: &str = include_str!("../data/regie.html");
/// Icône d'écran d'accueil (180 px, celle de l'app iOS).
const ICON: &[u8] = include_bytes!("../../icons/ios/AppIcon-60x60@3x.png");
/// Manifeste « ajout à l'écran d'accueil » : ouverture en plein écran, sans barre.
const MANIFEST: &str = r##"{"name":"LMU Stats Viewer","short_name":"LMU SV","start_url":"/","scope":"/","display":"fullscreen","background_color":"#0a0e1a","theme_color":"#0a0e1a","icons":[{"src":"/icon.png","sizes":"180x180","type":"image/png","purpose":"any"}]}"##;
/// CSP de la page : `media-src data:` pour la vidéo muette qui garde l'écran
/// allumé quand l'API Wake Lock est absente (page servie en HTTP simple).
const PAGE_CSP: &str = "Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; media-src data:; manifest-src 'self'; font-src 'self'\r\n";
/// Police des chiffres de la tablette : Barlow Condensed (SIL OFL 1.1, licence
/// dans `data/fonts/OFL-BarlowCondensed.txt`), sous-ensemble latin en woff2.
const FONTS: [(&str, &[u8]); 3] = [
    ("/fonts/barlow-condensed-500.woff2", include_bytes!("../data/fonts/BarlowCondensed-500.woff2")),
    ("/fonts/barlow-condensed-600.woff2", include_bytes!("../data/fonts/BarlowCondensed-600.woff2")),
    ("/fonts/barlow-condensed-700.woff2", include_bytes!("../data/fonts/BarlowCondensed-700.woff2")),
];
pub const DEFAULT_PORT: u16 = 8790;
/// Libellé de consommateur du flux live (garde le thread de lecture actif).
const CONSUMER: &str = "regie";
const MAX_BODY: usize = 4096;
const MAX_FAILS: u32 = 5;
const LOCKOUT: Duration = Duration::from_secs(60);
/// Requêtes traitées en même temps, au plus. Une requête de la régie est courte (la
/// tablette interroge une fois par seconde) ; au-delà, la connexion reçoit un `503`
/// au lieu d'ouvrir un thread de plus. 16 : deux tablettes qui chargent la page en
/// même temps ouvrent chacune jusqu'à six connexions.
const MAX_ACTIVE: usize = 16;
/// Dont, au plus, pour une même adresse : un seul appareil ne peut pas prendre toutes les
/// places. Un navigateur ouvre jusqu'à six connexions vers un même serveur.
const MAX_PER_IP: usize = 10;
/// Délai entre deux morceaux d'une requête, et délai de la requête entière : sans le second,
/// un appareil qui envoie un octet de temps en temps gardait sa place sans fin.
const READ_STEP: Duration = Duration::from_secs(3);
const READ_TOTAL: Duration = Duration::from_secs(6);
/// Jetons **sans expiration** (choix de l'utilisateur, 2026-12-09) : gardés d'un lancement
/// à l'autre (`regie_devices.json`, empreintes seulement), un appareil déjà connecté n'a
/// jamais à retaper le code. Ils ne disparaissent que par « Se déconnecter » sur l'appareil
/// ou « Déconnecter tous les appareils » dans l'app (`regie_forget_devices`).
/// Fichier des appareils connectés (empreinte du jeton → dernière visite, ms).
static TOKENS_FILE: OnceLock<std::path::PathBuf> = OnceLock::new();
/// Une tablette compte comme connectée si elle a interrogé la régie depuis ce délai.
const CLIENT_WINDOW: Duration = Duration::from_secs(15);
/// Cadence du ménage des jetons, des échecs de code et des tablettes oubliées.
const SWEEP_EVERY: Duration = Duration::from_secs(60);
/// Champs lourds retirés de `/api/live` (servis une fois par `/api/track`).
const HEAVY: [&str; 4] = ["track_points", "track_dists", "pit_lane_points", "nearby"];

#[derive(Debug, Clone, Serialize)]
pub struct RegieStatus {
    pub running: bool,
    /// Adresse à ouvrir sur la tablette (ex. `http://192.168.1.20:8790`).
    pub url: String,
    pub code: String,
    /// QR code de l'adresse, en SVG.
    pub qr_svg: String,
    /// Tablettes connectées (jetons délivrés).
    pub clients: usize,
    /// Appareils vus (identifiant, nom, écran affiché), du plus récent au plus ancien.
    pub devices: Vec<RegieDevice>,
}

/// Une tablette connue : identifiant stable choisi par la tablette (gardé sur l'appareil),
/// nom donné sur la tablette ou depuis l'app, écran affiché, secondes depuis sa dernière trame.
#[derive(Debug, Clone, Serialize)]
pub struct RegieDevice {
    pub id: String,
    pub name: String,
    pub screen: String,
    pub ip: String,
    pub seen_s: u64,
    /// Écran coupé depuis l'app : la tablette reste connectée mais ne reçoit plus de données.
    pub paused: bool,
}

type Notify = Box<dyn Fn(&str, Value) + Send + Sync>;

struct Shared {
    /// Transmet une demande de la tablette à l'app (évènement Tauri). Absent dans les
    /// tests : un rappel plutôt que l'`AppHandle`, pour ne pas lier la fenêtre aux tests.
    app: Option<Notify>,
    code: String,
    /// Empreinte SHA-256 du jeton → dernière visite (ms depuis 1970).
    tokens: Mutex<HashMap<String, u64>>,
    fails: Mutex<HashMap<IpAddr, (u32, Instant)>>,
}

struct Running {
    stop: Arc<AtomicBool>,
    /// Thread d'écoute : attendu à l'arrêt, pour que le port soit libre aussitôt.
    accept: Option<std::thread::JoinHandle<()>>,
    shared: Arc<Shared>,
    url: String,
    qr_svg: String,
}

static SERVER: Mutex<Option<Running>> = Mutex::new(None);
/// Écrans de la tablette que l'app peut imposer (mêmes clés que `regie.html`).
pub const SCREENS: [&str; 11] = ["timing", "relative", "engineer", "flags", "inputs", "gear", "tyres", "map", "duel", "tv", "pit"];
/// Dernier écran imposé depuis l'app : (horodatage ms de l'envoi, écran). Chaque tablette
/// l'applique une fois par envoi (l'horodatage distingue les envois, même après redémarrage).
static PUSH: Mutex<Option<(u64, String)>> = Mutex::new(None);
/// Durée de validité d'un envoi d'écran : les tablettes connectées interrogent chaque seconde ;
/// une tablette qui arrive plus tard (ou se réveille) n'applique pas un vieil envoi.
const PUSH_TTL_MS: u64 = 20_000;

struct Dev {
    name: String,
    screen: String,
    ip: IpAddr,
    seen: Instant,
}

/// Ordres de l'app pour un appareil : écran à afficher, nouveau nom (horodatés).
#[derive(Default)]
struct DevCmd {
    screen: Option<(u64, String)>,
    name: Option<(u64, String)>,
}

/// Appareils vus et ordres en attente (peu d'appareils : listes simples).
static DEVICES: Mutex<Vec<(String, Dev)>> = Mutex::new(Vec::new());
static CMDS: Mutex<Vec<(String, DevCmd)>> = Mutex::new(Vec::new());
/// Tablettes coupées depuis l'app (identifiants), jusqu'à ce qu'on les rallume.
static PAUSED: Mutex<Vec<String>> = Mutex::new(Vec::new());
/// Un appareil muet depuis plus longtemps est oublié.
const DEVICE_TTL: Duration = Duration::from_secs(600);

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(1)
}

/// Identifiant d'appareil accepté : 8 à 64 caractères `[A-Za-z0-9-]`.
pub fn valid_device_id(id: &str) -> bool {
    (8..=64).contains(&id.len()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Nom d'appareil : sans caractères de contrôle, espaces de bord retirés, 40 caractères max.
pub fn clean_device_name(name: &str) -> String {
    name.chars().filter(|c| !c.is_control()).collect::<String>().trim().chars().take(40).collect()
}

/// Valeur d'un paramètre de requête (`?a=1&b=x%20y`), décodée (UTF-8, `+` = espace).
pub fn query_param(path: &str, key: &str) -> Option<String> {
    let q = path.split_once('?')?.1;
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        (k == key).then(|| {
            let b = v.as_bytes();
            let mut out = Vec::with_capacity(b.len());
            let mut i = 0;
            while i < b.len() {
                match b[i] {
                    b'+' => out.push(b' '),
                    b'%' if i + 2 < b.len() => {
                        match u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("zz"), 16) {
                            Ok(x) => {
                                out.push(x);
                                i += 2;
                            }
                            Err(_) => out.push(b'%'),
                        }
                    }
                    c => out.push(c),
                }
                i += 1;
            }
            String::from_utf8_lossy(&out).into_owned()
        })
    })
}

/// Note la trame d'un appareil. `name_ack` : dernier renommage appliqué par la tablette ;
/// tant qu'un renommage plus récent attend, c'est le nom donné dans l'app qui compte.
fn note_device(id: &str, name: &str, screen: &str, name_ack: u64, ip: IpAddr) {
    let pending = CMDS.lock().ok().and_then(|c| {
        c.iter().find(|(k, _)| k == id).and_then(|(_, d)| d.name.clone()).filter(|(rev, _)| *rev > name_ack)
    });
    let name = pending.map(|(_, n)| n).unwrap_or_else(|| clean_device_name(name));
    let screen = if SCREENS.contains(&screen) { screen.to_string() } else { String::new() };
    if let Ok(mut d) = DEVICES.lock() {
        d.retain(|(_, v)| v.seen.elapsed() < DEVICE_TTL);
        match d.iter_mut().find(|(k, _)| k == id) {
            Some((_, v)) => *v = Dev { name, screen, ip, seen: Instant::now() },
            None => d.push((id.to_string(), Dev { name, screen, ip, seen: Instant::now() })),
        }
    }
}

/// Écran à appliquer : le plus récent entre l'envoi « toutes les tablettes » et celui de l'appareil.
fn push_json(id: Option<&str>) -> Value {
    push_json_at(id, now_ms())
}

fn push_json_at(id: Option<&str>, now: u64) -> Value {
    let global = PUSH.lock().ok().and_then(|g| g.clone());
    let own = id.and_then(|id| CMDS.lock().ok().and_then(|c| c.iter().find(|(k, _)| k == id).and_then(|(_, d)| d.screen.clone())));
    match [global, own].into_iter().flatten().max_by_key(|(rev, _)| *rev) {
        Some((rev, tpl)) if now.saturating_sub(rev) <= PUSH_TTL_MS => serde_json::json!({ "rev": rev, "tpl": tpl }),
        _ => Value::Null,
    }
}

/// Oublie les envois d'écran et les ordres en attente (arrêt de la régie).
fn clear_pushes() {
    if let Ok(mut g) = PUSH.lock() {
        *g = None;
    }
    if let Ok(mut c) = CMDS.lock() {
        c.clear();
    }
}

/// Renommage en attente pour cet appareil (plus récent que celui qu'il a déjà appliqué).
fn name_json(id: &str, name_ack: u64) -> Value {
    CMDS.lock()
        .ok()
        .and_then(|c| c.iter().find(|(k, _)| k == id).and_then(|(_, d)| d.name.clone()))
        .filter(|(rev, _)| *rev > name_ack)
        .map(|(rev, name)| serde_json::json!({ "rev": rev, "name": name }))
        .unwrap_or(Value::Null)
}

fn with_cmd(id: &str, f: impl FnOnce(&mut DevCmd)) {
    if let Ok(mut c) = CMDS.lock() {
        match c.iter_mut().find(|(k, _)| k == id) {
            Some((_, d)) => f(d),
            None => {
                let mut d = DevCmd::default();
                f(&mut d);
                c.push((id.to_string(), d));
            }
        }
    }
}

/// Affiche cet écran sur une tablette (`device`) ou sur toutes (aucun `device`) ; elles
/// peuvent ensuite en changer.
#[tauri::command]
pub fn regie_push_screen(screen: String, device: Option<String>) -> Result<(), AppError> {
    if !SCREENS.contains(&screen.as_str()) {
        return Err(AppError::Internal(format!("unknown screen {screen}")));
    }
    let rev = now_ms();
    match device {
        Some(id) if valid_device_id(&id) => with_cmd(&id, |d| d.screen = Some((rev, screen))),
        Some(id) => return Err(AppError::Internal(format!("unknown device {id}"))),
        None => {
            if let Ok(mut g) = PUSH.lock() {
                *g = Some((rev, screen));
            }
        }
    }
    Ok(())
}

/// Renomme une tablette depuis l'app (elle garde ce nom sur l'appareil).
#[tauri::command]
pub fn regie_rename_device(device: String, name: String) -> Result<(), AppError> {
    if !valid_device_id(&device) {
        return Err(AppError::Internal(format!("unknown device {device}")));
    }
    let name = clean_device_name(&name);
    with_cmd(&device, |d| d.name = Some((now_ms(), name.clone())));
    if let Ok(mut d) = DEVICES.lock() {
        if let Some((_, v)) = d.iter_mut().find(|(k, _)| *k == device) {
            v.name = name;
        }
    }
    Ok(())
}

fn is_paused(id: &str) -> bool {
    PAUSED.lock().map(|p| p.iter().any(|k| k == id)).unwrap_or(false)
}

/// Coupe (`paused`) ou rallume l'écran d'une tablette : coupée, elle affiche « Écran coupé »
/// et ne reçoit plus de données, sans perdre sa connexion ni son code.
#[tauri::command]
pub fn regie_set_device_paused(device: String, paused: bool) -> Result<(), AppError> {
    if !valid_device_id(&device) {
        return Err(AppError::Internal(format!("unknown device {device}")));
    }
    if let Ok(mut p) = PAUSED.lock() {
        p.retain(|k| *k != device);
        if paused {
            p.push(device);
        }
    }
    Ok(())
}

fn devices_list() -> Vec<RegieDevice> {
    let mut out: Vec<RegieDevice> = DEVICES
        .lock()
        .map(|d| {
            d.iter()
                .filter(|(_, v)| v.seen.elapsed() < DEVICE_TTL)
                .map(|(id, v)| RegieDevice {
                    id: id.clone(),
                    name: v.name.clone(),
                    screen: v.screen.clone(),
                    ip: v.ip.to_string(),
                    seen_s: v.seen.elapsed().as_secs(),
                    paused: is_paused(id),
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by_key(|d| d.seen_s);
    out
}

/// Thème de l'app (clair par défaut, comme l'app) : la tablette prend le même.
static DARK: AtomicBool = AtomicBool::new(false);
/// Réglage « Cartes : nord en haut » de l'app, repris par la carte de la tablette.
static NORTH_UP: AtomicBool = AtomicBool::new(false);
/// Unités de l'app (D-97) : vitesses en mph, et tout le reste en impérial.
static UNIT_MPH: AtomicBool = AtomicBool::new(false);
static UNIT_IMPERIAL: AtomicBool = AtomicBool::new(false);
/// « Autoriser l'écriture dans le jeu » (Config) : la tablette peut régler le menu.
static PIT_WRITES: AtomicBool = AtomicBool::new(false);
/// Ordres du stand publiés par l'app, avec leur heure : l'ordre vocal relu qui attend
/// le « oui », et le dernier résultat (fait, refusé, annulé…). Deux cases : un réglage
/// fait depuis la tablette n'efface pas l'ordre vocal encore en attente.
#[derive(Default)]
struct PitOrders {
    pending: Option<(Value, u64)>,
    result: Option<(Value, u64)>,
}
static PIT_ORDER: Mutex<PitOrders> = Mutex::new(PitOrders { pending: None, result: None });
/// Au-delà, l'ordre n'est plus envoyé à la tablette (le bandeau dure moins).
const PIT_ORDER_KEEP_MS: u64 = 60_000;

/// Range un ordre publié : `pending` attend, tout autre état est un résultat. Le
/// résultat d'un ordre vocal (validé, annulé, périmé) clôt l'ordre en attente.
fn store_pit_order(o: &mut PitOrders, order: Value, now: u64) {
    if order.is_null() {
        *o = PitOrders::default();
        return;
    }
    let state = order.get("state").and_then(Value::as_str).unwrap_or("");
    if state == "pending" {
        o.pending = Some((order, now));
    } else {
        if order.get("source").and_then(Value::as_str) != Some("tablet") {
            o.pending = None;
        }
        o.result = Some((order, now));
    }
}

/// Ordres du stand à afficher (`{pending, result}`), avec leur âge (ms) calculé maintenant.
fn pit_order_json(now: u64) -> Value {
    let g = PIT_ORDER.lock().unwrap_or_else(|e| e.into_inner());
    let aged = |slot: &Option<(Value, u64)>| match slot {
        Some((v, at)) if now.saturating_sub(*at) < PIT_ORDER_KEEP_MS => {
            let mut v = v.clone();
            if let Some(o) = v.as_object_mut() {
                o.insert("age_ms".into(), Value::from(now.saturating_sub(*at)));
            }
            v
        }
        _ => Value::Null,
    };
    serde_json::json!({"pending": aged(&g.pending), "result": aged(&g.result)})
}

fn theme_name() -> &'static str {
    if DARK.load(Ordering::Relaxed) {
        "dark"
    } else {
        "light"
    }
}
static GENERATION: AtomicU64 = AtomicU64::new(0);

fn random_bytes<const N: usize>() -> [u8; N] {
    use ring::rand::SecureRandom;
    let mut b = [0u8; N];
    let _ = ring::rand::SystemRandom::new().fill(&mut b);
    b
}

/// Code à 6 chiffres, uniforme (rejet des valeurs biaisées).
pub fn new_code() -> String {
    loop {
        let v = u32::from_le_bytes(random_bytes::<4>());
        if v < 4_294_000_000 {
            return format!("{:06}", v % 1_000_000);
        }
    }
}

/// Empreinte d'un jeton : seule elle est gardée (en mémoire comme sur disque).
fn tok_key(tok: &str) -> String {
    ring::digest::digest(&ring::digest::SHA256, tok.as_bytes()).as_ref().iter().map(|b| format!("{b:02x}")).collect()
}

/// Appareils déjà connectés, relus au démarrage.
fn load_tokens() -> HashMap<String, u64> {
    let Some(path) = TOKENS_FILE.get() else { return HashMap::new() };
    let Ok(raw) = std::fs::read_to_string(path) else { return HashMap::new() };
    parse_tokens(&raw)
}

/// Contenu du fichier des appareils : empreintes SHA-256 valides seulement.
fn parse_tokens(raw: &str) -> HashMap<String, u64> {
    let map: HashMap<String, u64> = serde_json::from_str(raw).unwrap_or_default();
    map.into_iter().filter(|(k, _)| k.len() == 64 && k.bytes().all(|b| b.is_ascii_hexdigit())).collect()
}

/// Enregistre les appareils connectés (sans effet tant que le fichier n'est pas connu).
fn save_tokens(t: &HashMap<String, u64>) {
    let Some(path) = TOKENS_FILE.get() else { return };
    if let Ok(raw) = serde_json::to_string(t) {
        if let Err(e) = std::fs::write(path, raw) {
            crate::app_warn!("[regie] appareils connectés non enregistrés : {e}");
        }
    }
}

fn new_token() -> String {
    random_bytes::<24>().iter().map(|b| format!("{b:02x}")).collect()
}

/// Adresse IPv4 du réseau local (interface de la route par défaut). Aucun
/// paquet n'est envoyé : `connect` sur UDP ne fait que choisir l'interface.
pub fn lan_ipv4() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.0.2.1:9").ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => Some(ip),
        _ => None,
    }
}

/// `Host` accepté : une adresse IP littérale (avec port) ou `localhost`.
pub fn host_ok(host: &str) -> bool {
    let h = host.trim();
    let name = if let Some(rest) = h.strip_prefix('[') {
        rest.split(']').next().unwrap_or("")
    } else {
        h.rsplit_once(':').map(|(a, _)| a).unwrap_or(h)
    };
    name.eq_ignore_ascii_case("localhost") || name.parse::<IpAddr>().is_ok()
}

/// Adresse du QR code : le code d'accès est dans le fragment (`#code=…`), jamais envoyé au
/// serveur dans une requête ; la page l'utilise pour se connecter puis l'efface de l'adresse.
pub fn login_url(url: &str, code: &str) -> String {
    format!("{url}/#code={code}")
}

fn qr_svg(text: &str) -> String {
    use qrcode::render::svg;
    qrcode::QrCode::new(text.as_bytes())
        .map(|c| {
            c.render::<svg::Color>()
                .min_dimensions(180, 180)
                .dark_color(svg::Color("#000000"))
                .light_color(svg::Color("#ffffff"))
                .build()
        })
        .unwrap_or_default()
}

// ── HTTP minimal ────────────────────────────────────────────────────────────

pub struct Request {
    pub method: String,
    pub path: String,
    pub headers: HashMap<String, String>,
    pub body: Vec<u8>,
}

/// Lit une requête (ligne, en-têtes, corps borné). `None` si illisible.
pub fn read_request<R: Read>(stream: R) -> Option<Request> {
    let mut r = BufReader::new(stream.take(16 * 1024));
    let mut line = String::new();
    r.read_line(&mut line).ok()?;
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let path = parts.next()?.to_string();
    let mut headers = HashMap::new();
    loop {
        let mut h = String::new();
        if r.read_line(&mut h).ok()? == 0 {
            break;
        }
        let h = h.trim_end();
        if h.is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }
    let len: usize = headers.get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    if len > MAX_BODY {
        return None;
    }
    let mut body = vec![0u8; len];
    r.read_exact(&mut body).ok()?;
    Some(Request { method, path, headers, body })
}

pub(crate) fn respond(mut s: impl Write, status: &str, ctype: &str, body: &[u8], extra: &str) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n{extra}\r\n",
        body.len()
    );
    let _ = s.write_all(head.as_bytes());
    let _ = s.write_all(body);
}

/// Ferme une connexion dont la demande n'a pas été lue en entier. Fermer tout de suite
/// ferait couper la liaison par Windows à l'arrivée du reste, et la réponse déjà envoyée
/// serait perdue : on lit donc ce qui arrive encore, en temps et en taille limités.
pub(crate) fn close_unread(mut s: &TcpStream) {
    const LINGER: Duration = Duration::from_millis(500);
    let _ = s.shutdown(std::net::Shutdown::Write);
    let end = Instant::now() + LINGER;
    let mut buf = [0u8; 4096];
    for _ in 0..16 {
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() || s.set_read_timeout(Some(left)).is_err() {
            return;
        }
        match s.read(&mut buf) {
            Ok(n) if n > 0 => {}
            _ => return,
        }
    }
}

fn json(s: impl Write, status: &str, v: &Value) {
    respond(s, status, "application/json; charset=utf-8", v.to_string().as_bytes(), "");
}

/// Trame live allégée pour la tablette.
pub fn light_frame(v: Value) -> Value {
    let mut v = v;
    if let Some(o) = v.as_object_mut() {
        for k in HEAVY {
            o.remove(k);
        }
    }
    v
}

/// Trame minimale de l'écran Pédales : interrogée ~15 fois par seconde, elle ne
/// porte que la télémétrie de la voiture (sans les roues) et les aides.
pub fn inputs_frame(v: &Value) -> Value {
    let mut tel = v.get("telemetry").cloned().unwrap_or(Value::Null);
    if let Some(o) = tel.as_object_mut() {
        o.remove("wheels");
        o.remove("damage_zones");
    }
    let x = |k: &str| v.pointer(&format!("/extended/{k}")).cloned().unwrap_or(Value::Null);
    serde_json::json!({
        "connected": v.get("connected").cloned().unwrap_or(Value::Bool(false)),
        "telemetry": tel,
        "tc": x("tc"), "tc_max": x("tc_max"), "abs": x("abs"), "abs_max": x("abs_max"),
        "motor_map": x("motor_map"),
        "lap_delta": v.pointer("/player/lap_delta").cloned().unwrap_or(Value::Null),
    })
}

fn bearer(req: &Request) -> Option<&str> {
    req.headers.get("authorization").and_then(|v| v.strip_prefix("Bearer ")).map(str::trim)
}

fn authorized(sh: &Shared, req: &Request) -> bool {
    let Some(tok) = bearer(req) else { return false };
    let Ok(mut t) = sh.tokens.lock() else { return false };
    match t.get_mut(&tok_key(tok)) {
        Some(seen) => {
            *seen = now_ms();
            true
        }
        None => false,
    }
}

/// Tablettes connectées : jetons qui ont servi il y a moins de `CLIENT_WINDOW`
/// (et non le nombre de jetons délivrés depuis le démarrage).
fn active_clients(sh: &Shared) -> usize {
    sh.tokens
        .lock()
        .map(|t| {
            let now = now_ms();
            t.values().filter(|seen| now.saturating_sub(**seen) < CLIENT_WINDOW.as_millis() as u64).count()
        })
        .unwrap_or(0)
}

/// Ménage périodique : visites enregistrées, échecs de code anciens, tablettes oubliées.
fn sweep(sh: &Shared) {
    if let Ok(t) = sh.tokens.lock() {
        // Dernières visites gardées pour le prochain lancement (aucun jeton n'expire).
        if sh.app.is_some() {
            save_tokens(&t);
        }
    }
    if let Ok(mut f) = sh.fails.lock() {
        f.retain(|_, (_, at)| at.elapsed() < LOCKOUT);
    }
    if let Ok(mut d) = DEVICES.lock() {
        d.retain(|(_, v)| v.seen.elapsed() < DEVICE_TTL);
    }
}

/// Place prise par une requête en cours ; rendue quand elle se termine, même sur panique.
struct ActiveSlot(Arc<std::sync::atomic::AtomicUsize>);

impl ActiveSlot {
    /// `None` si `MAX_ACTIVE` requêtes sont déjà en cours.
    fn take(active: &Arc<std::sync::atomic::AtomicUsize>) -> Option<Self> {
        let mut n = active.load(Ordering::SeqCst);
        while n < MAX_ACTIVE {
            match active.compare_exchange(n, n + 1, Ordering::SeqCst, Ordering::SeqCst) {
                Ok(_) => return Some(ActiveSlot(active.clone())),
                Err(seen) => n = seen,
            }
        }
        None
    }
}

impl Drop for ActiveSlot {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Requêtes en cours, par adresse.
type PerIp = Arc<Mutex<HashMap<IpAddr, usize>>>;

/// Place prise par une adresse, rendue comme `ActiveSlot`.
struct IpSlot(PerIp, IpAddr);

impl IpSlot {
    /// `None` si cette adresse a déjà `MAX_PER_IP` requêtes en cours.
    fn take(per_ip: &PerIp, ip: IpAddr) -> Option<Self> {
        let mut m = per_ip.lock().unwrap_or_else(|e| e.into_inner());
        let n = m.entry(ip).or_insert(0);
        if *n >= MAX_PER_IP {
            return None;
        }
        *n += 1;
        Some(IpSlot(per_ip.clone(), ip))
    }
}

impl Drop for IpSlot {
    fn drop(&mut self) {
        let mut m = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(n) = m.get_mut(&self.1) {
            *n = n.saturating_sub(1);
            if *n == 0 {
                m.remove(&self.1);
            }
        }
    }
}

/// Lecture d'une connexion qui s'arrête à `end`, quel que soit le rythme des envois.
struct DeadlineReader {
    stream: TcpStream,
    end: Instant,
}

impl Read for DeadlineReader {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let left = self.end.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        self.stream.set_read_timeout(Some(left.min(READ_STEP)))?;
        self.stream.read(buf)
    }
}

/// Égalité en temps constant (la durée ne dépend pas de l'endroit du 1er écart).
fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Vérifie le code ; gère le blocage par adresse. `Err(())` = bloquée.
fn check_code(sh: &Shared, ip: IpAddr, code: &str) -> Result<bool, ()> {
    let mut fails = sh.fails.lock().map_err(|_| ())?;
    if let Some((n, since)) = fails.get(&ip) {
        if *n >= MAX_FAILS && since.elapsed() < LOCKOUT {
            return Err(());
        }
    }
    let ok = ct_eq(code.as_bytes(), sh.code.as_bytes());
    if ok {
        fails.remove(&ip);
    } else {
        let e = fails.entry(ip).or_insert((0, Instant::now()));
        if e.1.elapsed() >= LOCKOUT {
            *e = (0, Instant::now());
        }
        e.0 += 1;
        e.1 = Instant::now();
    }
    Ok(ok)
}

fn handle(stream: TcpStream, peer: IpAddr, sh: &Shared) {
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
    let Ok(reader) = stream.try_clone() else { return };
    let Some(req) = read_request(DeadlineReader { stream: reader, end: Instant::now() + READ_TOTAL }) else {
        respond(&stream, "400 Bad Request", "text/plain", b"bad request", "");
        close_unread(&stream);
        return;
    };
    if !req.headers.get("host").map(|h| host_ok(h)).unwrap_or(false) {
        respond(&stream, "421 Misdirected Request", "text/plain", b"bad host", "");
        return;
    }
    let path = req.path.split('?').next().unwrap_or("/");
    match (req.method.as_str(), path) {
        ("GET", "/") | ("GET", "/index.html") => {
            // Thème posé dès le premier affichage (écran de connexion compris).
            let page = PAGE.replacen("__THEME__", theme_name(), 1).replacen("__REV__", page_rev(), 1);
            respond(&stream, "200 OK", "text/html; charset=utf-8", page.as_bytes(), PAGE_CSP)
        }
        // Ressources publiques de l'écran d'accueil (aucune donnée live).
        ("GET", "/manifest.webmanifest") => {
            respond(&stream, "200 OK", "application/manifest+json", MANIFEST.as_bytes(), "")
        }
        ("GET", "/icon.png") => respond(&stream, "200 OK", "image/png", ICON, ""),
        ("GET", f) if FONTS.iter().any(|(p, _)| *p == f) => {
            let data = FONTS.iter().find(|(p, _)| *p == f).map(|(_, d)| *d).unwrap_or_default();
            respond(&stream, "200 OK", "font/woff2", data, "")
        }
        ("POST", "/api/login") => {
            let code: String = serde_json::from_slice::<Value>(&req.body)
                .ok()
                .and_then(|v| v.get("code").and_then(Value::as_str).map(str::to_string))
                .unwrap_or_default();
            match check_code(sh, peer, code.trim()) {
                Err(()) => json(&stream, "429 Too Many Requests", &serde_json::json!({"error": "locked"})),
                Ok(false) => json(&stream, "401 Unauthorized", &serde_json::json!({"error": "code"})),
                Ok(true) => {
                    let tok = new_token();
                    if let Ok(mut t) = sh.tokens.lock() {
                        t.insert(tok_key(&tok), now_ms());
                        if sh.app.is_some() {
                            save_tokens(&t);
                        }
                    }
                    json(&stream, "200 OK", &serde_json::json!({"token": tok}));
                }
            }
        }
        // « Se déconnecter » sur la tablette : son jeton est oublié tout de suite.
        ("POST", "/api/logout") => {
            if let (Some(tok), Ok(mut t)) = (bearer(&req), sh.tokens.lock()) {
                t.remove(&tok_key(tok));
                if sh.app.is_some() {
                    save_tokens(&t);
                }
            }
            json(&stream, "200 OK", &serde_json::json!({"ok": true}));
        }
        ("GET", "/api/live") | ("GET", "/api/track") | ("GET", "/api/inputs") => {
            if !authorized(sh, &req) {
                json(&stream, "401 Unauthorized", &serde_json::json!({"error": "auth"}));
                return;
            }
            // Trame principale : la tablette se signale (identifiant, nom, écran affiché).
            let dev = (path == "/api/live").then(|| query_param(&req.path, "dev")).flatten().filter(|d| valid_device_id(d));
            let name_ack: u64 = query_param(&req.path, "nrev").and_then(|v| v.parse().ok()).unwrap_or(0);
            if let Some(d) = dev.as_deref() {
                let name = query_param(&req.path, "name").unwrap_or_default();
                let scr = query_param(&req.path, "scr").unwrap_or_default();
                note_device(d, &name, &scr, name_ack, peer);
            }
            // Tablette coupée depuis l'app : aucune donnée, seulement les ordres (thème, écran, nom).
            if dev.as_deref().is_some_and(is_paused) {
                json(&stream, "200 OK", &serde_json::json!({"connected": false, "ui_paused": true, "ui_theme": theme_name(), "ui_rev": page_rev(), "ui_push": push_json(dev.as_deref()), "ui_name": dev.as_deref().map(|d| name_json(d, name_ack)).unwrap_or(Value::Null)}));
                return;
            }
            let frame = live::last_frame().and_then(|d| serde_json::to_value(d).ok());
            let Some(frame) = frame else {
                json(&stream, "200 OK", &serde_json::json!({"connected": false, "ui_theme": theme_name(), "ui_rev": page_rev(), "ui_push": push_json(dev.as_deref()), "ui_name": dev.as_deref().map(|d| name_json(d, name_ack)).unwrap_or(Value::Null)}));
                return;
            };
            let out = if path == "/api/live" {
                let mut v = light_frame(frame);
                if let Some(o) = v.as_object_mut() {
                    o.insert("ui_theme".into(), Value::from(theme_name()));
                    o.insert("ui_rev".into(), Value::from(page_rev()));
                    o.insert("ui_north_up".into(), Value::from(NORTH_UP.load(Ordering::Relaxed)));
                    o.insert("ui_mph".into(), Value::from(UNIT_MPH.load(Ordering::Relaxed)));
                    o.insert("ui_imperial".into(), Value::from(UNIT_IMPERIAL.load(Ordering::Relaxed)));
                    o.insert("ui_push".into(), push_json(dev.as_deref()));
                    o.insert("ui_name".into(), dev.as_deref().map(|d| name_json(d, name_ack)).unwrap_or(Value::Null));
                    o.insert("ui_pit".into(), pit_order_json(now_ms()));
                    o.insert("ui_pit_writes".into(), Value::from(PIT_WRITES.load(Ordering::Relaxed)));
                }
                v
            } else if path == "/api/inputs" {
                inputs_frame(&frame)
            } else {
                let pick = |k: &str| frame.get(k).cloned().unwrap_or(Value::Null);
                serde_json::json!({
                    "track": frame.pointer("/session/track").cloned().unwrap_or(Value::Null),
                    "track_points": pick("track_points"),
                    "track_dists": pick("track_dists"),
                    "pit_lane_points": pick("pit_lane_points"),
                    "sector_dists": pick("sector_dists"),
                })
            };
            json(&stream, "200 OK", &out);
        }
        ("GET", "/api/pit") => {
            if !authorized(sh, &req) {
                json(&stream, "401 Unauthorized", &serde_json::json!({"error": "auth"}));
                return;
            }
            let writes = PIT_WRITES.load(Ordering::Relaxed);
            let out = match super::lmu_rest_write::read_pit_menu_blocking() {
                Ok(menu) => serde_json::json!({"menu": menu, "writes": writes, "order": pit_order_json(now_ms())}),
                Err(e) => serde_json::json!({"menu": [], "writes": writes, "order": pit_order_json(now_ms()), "error": pit_error(&e)}),
            };
            json(&stream, "200 OK", &out);
        }
        ("POST", "/api/pit/set") | ("POST", "/api/pit/answer") => {
            if !authorized(sh, &req) {
                json(&stream, "401 Unauthorized", &serde_json::json!({"error": "auth"}));
                return;
            }
            if !PIT_WRITES.load(Ordering::Relaxed) {
                json(&stream, "403 Forbidden", &serde_json::json!({"error": "writes_off"}));
                return;
            }
            let body: Value = serde_json::from_slice(&req.body).unwrap_or(Value::Null);
            let event = if path == "/api/pit/set" {
                let name = body.get("name").and_then(Value::as_str).map(str::trim).unwrap_or("");
                let index = body.get("index").and_then(Value::as_i64).unwrap_or(-1);
                if name.is_empty() || name.len() > 80 || !(0..=500).contains(&index) {
                    json(&stream, "400 Bad Request", &serde_json::json!({"error": "bad"}));
                    return;
                }
                ("regie-pit-set", serde_json::json!({"name": name, "index": index}))
            } else {
                let Some(yes) = body.get("yes").and_then(Value::as_bool) else {
                    json(&stream, "400 Bad Request", &serde_json::json!({"error": "bad"}));
                    return;
                };
                ("regie-pit-answer", serde_json::json!({"yes": yes}))
            };
            if let Some(notify) = sh.app.as_ref() {
                notify(event.0, event.1);
            }
            json(&stream, "200 OK", &serde_json::json!({"ok": true}));
        }
        _ => respond(&stream, "404 Not Found", "text/plain", b"not found", ""),
    }
}

/// Code d'erreur court du menu des stands (`pit_menu:off_track` → `off_track`).
fn pit_error(e: &AppError) -> String {
    let s = e.to_string();
    s.rsplit("pit_menu:").next().filter(|_| s.contains("pit_menu:")).unwrap_or("unavailable").trim().to_string()
}

fn status_of(r: &Running) -> RegieStatus {
    RegieStatus {
        running: true,
        url: r.url.clone(),
        code: r.shared.code.clone(),
        qr_svg: r.qr_svg.clone(),
        clients: active_clients(&r.shared),
        devices: devices_list(),
    }
}

fn stopped() -> RegieStatus {
    RegieStatus { running: false, url: String::new(), code: String::new(), qr_svg: String::new(), clients: 0, devices: Vec::new() }
}

/// Thread d'écoute de la régie. Il possède le port : celui-ci n'est libéré qu'à
/// la fin du thread (voir `regie_stop`, qui l'attend).
fn spawn_accept(
    listener: TcpListener,
    stop: Arc<AtomicBool>,
    generation: u64,
    shared: Arc<Shared>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let active = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let refusing = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let per_ip = PerIp::default();
        let mut swept = Instant::now();
        while !stop.load(Ordering::SeqCst) && GENERATION.load(Ordering::SeqCst) == generation {
            if swept.elapsed() >= SWEEP_EVERY {
                sweep(&shared);
                swept = Instant::now();
            }
            match listener.accept() {
                Ok((s, peer)) => {
                    let _ = s.set_nonblocking(false);
                    // Une connexion = un thread court, dans la limite de `MAX_ACTIVE` et,
                    // par appareil, de `MAX_PER_IP`.
                    let slots = IpSlot::take(&per_ip, peer.ip()).and_then(|ip| Some((ip, ActiveSlot::take(&active)?)));
                    let Some(slots) = slots else {
                        // Refus à part, pour ne pas retarder les autres ; en nombre limité
                        // aussi : au-delà, la connexion est fermée sans réponse.
                        if let Some(slot) = ActiveSlot::take(&refusing) {
                            std::thread::spawn(move || {
                                let _slot = slot;
                                let _ = s.set_write_timeout(Some(Duration::from_millis(500)));
                                respond(&s, "503 Service Unavailable", "text/plain", b"busy", "Retry-After: 1\r\n");
                                close_unread(&s);
                            });
                        }
                        continue;
                    };
                    let sh = shared.clone();
                    std::thread::spawn(move || {
                        let _slots = slots;
                        handle(s, peer.ip(), &sh);
                    });
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(_) => std::thread::sleep(Duration::from_millis(200)),
            }
        }
    })
}

/// Démarre la régie (idempotent : renvoie l'état courant si elle tourne).
/// `async` : hors du thread principal (QR code, ouverture du port), l'app ne fige pas.
#[tauri::command(async)]
pub fn regie_start(app: AppHandle, port: Option<u16>) -> Result<RegieStatus, AppError> {
    let mut g = SERVER.lock().map_err(|e| AppError::Internal(format!("regie lock: {e}")))?;
    if let Some(r) = g.as_ref() {
        return Ok(status_of(r));
    }
    let ip = lan_ipv4().ok_or_else(|| AppError::Unsupported("no local network address".into()))?;
    let port = port.filter(|p| *p >= 1024).unwrap_or(DEFAULT_PORT);
    let listener = TcpListener::bind(SocketAddr::new(IpAddr::V4(ip), port)).map_err(AppError::Io)?;
    listener.set_nonblocking(true).map_err(AppError::Io)?;
    let url = format!("http://{ip}:{port}");
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let _ = TOKENS_FILE.set(dir.join("regie_devices.json"));
    }
    let shared = Arc::new(Shared {
        app: Some({
            let app = app.clone();
            Box::new(move |ev: &str, payload: Value| {
                let _ = app.emit(ev, payload);
            }) as Notify
        }),
        code: new_code(),
        tokens: Mutex::new(load_tokens()),
        fails: Mutex::new(HashMap::new()),
    });
    let stop = Arc::new(AtomicBool::new(false));
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    live::acquire(&app, CONSUMER)?;
    let accept = Some(spawn_accept(listener, stop.clone(), generation, shared.clone()));
    let running = Running { stop, accept, qr_svg: qr_svg(&login_url(&url, &shared.code)), shared, url };
    let st = status_of(&running);
    *g = Some(running);
    Ok(st)
}

#[tauri::command(async)]
pub fn regie_stop() -> Result<RegieStatus, AppError> {
    let mut g = SERVER.lock().map_err(|e| AppError::Internal(format!("regie lock: {e}")))?;
    if let Some(mut r) = g.take() {
        r.stop.store(true, Ordering::SeqCst);
        // Attendre la fin de l'écoute (≤ 200 ms) : sans cela, un redémarrage
        // immédiat trouvait le port encore pris.
        if let Some(t) = r.accept.take() {
            let _ = t.join();
        }
        live::release_window(CONSUMER);
    }
    clear_pushes();
    Ok(stopped())
}

/// Empreinte de la page servie (FNV-1a). Envoyée à chaque trame : une tablette restée
/// ouverte sur une ancienne page (app mise à jour, redémarrée) se recharge d'elle-même.
/// Sans cela, la reconnexion par code gardait l'ancien code de la page en mémoire.
pub fn page_rev() -> &'static str {
    static REV: OnceLock<String> = OnceLock::new();
    REV.get_or_init(|| {
        let mut h: u64 = 0xcbf2_9ce4_8422_2325;
        for b in PAGE.bytes() {
            h ^= u64::from(b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
        format!("{h:016x}")
    })
}

/// Thème courant de l'app (`dark` / `light`), suivi en direct par la tablette.
#[tauri::command]
pub fn regie_set_theme(theme: String) {
    DARK.store(theme == "dark", Ordering::Relaxed);
}

/// « Déconnecter tous les appareils » : chaque tablette devra retaper le code.
#[tauri::command]
pub fn regie_forget_devices() {
    if let Ok(g) = SERVER.lock() {
        if let Some(r) = g.as_ref() {
            if let Ok(mut t) = r.shared.tokens.lock() {
                t.clear();
            }
        }
    }
    if let Some(path) = TOKENS_FILE.get() {
        let _ = std::fs::remove_file(path);
    }
}

/// « Autoriser l'écriture dans le jeu » : la tablette peut-elle régler le menu des stands ?
#[tauri::command]
pub fn regie_set_pit_writes(on: bool) {
    PIT_WRITES.store(on, Ordering::Relaxed);
}

/// Ordre du stand publié par l'app (relu, validé, refusé, annulé) : affiché par la
/// tablette (bandeau quelques secondes, écran Stand). `null` efface.
#[tauri::command]
pub fn regie_set_pit_order(order: Value) {
    let mut g = PIT_ORDER.lock().unwrap_or_else(|e| e.into_inner());
    store_pit_order(&mut g, order, now_ms());
}

/// Réglage « Cartes : nord en haut » de l'app, suivi en direct par la tablette.
#[tauri::command]
pub fn regie_set_map_north_up(north_up: bool) {
    NORTH_UP.store(north_up, Ordering::Relaxed);
}

/// Réglage « Unités » de l'app, suivi en direct par la tablette.
#[tauri::command]
pub fn regie_set_units(mph: bool, imperial: bool) {
    UNIT_MPH.store(mph, Ordering::Relaxed);
    UNIT_IMPERIAL.store(imperial, Ordering::Relaxed);
}

#[tauri::command]
pub fn regie_status() -> Result<RegieStatus, AppError> {
    let g = SERVER.lock().map_err(|e| AppError::Internal(format!("regie lock: {e}")))?;
    Ok(g.as_ref().map(status_of).unwrap_or_else(stopped))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Arrêt puis redémarrage immédiat : le port est libre dès que l'arrêt rend la main.
    #[test]
    fn port_is_free_right_after_stop() {
        let sh = Arc::new(Shared { app: None, code: "1".into(), tokens: Mutex::new(HashMap::new()), fails: Mutex::new(HashMap::new()) });
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        listener.set_nonblocking(true).unwrap();
        let mut listener = Some(listener);
        for _ in 0..5 {
            let stop = Arc::new(AtomicBool::new(false));
            let l = listener.take().unwrap();
            let t = spawn_accept(l, stop.clone(), GENERATION.load(Ordering::SeqCst), sh.clone());
            stop.store(true, Ordering::SeqCst);
            t.join().unwrap();
            let again = TcpListener::bind(addr).expect("port libre après l'arrêt");
            again.set_nonblocking(true).unwrap();
            listener = Some(again);
        }
    }

    #[test]
    fn code_is_six_digits() {
        for _ in 0..50 {
            let c = new_code();
            assert_eq!(c.len(), 6);
            assert!(c.chars().all(|ch| ch.is_ascii_digit()));
        }
        assert_ne!(new_token(), new_token());
    }

    #[test]
    fn host_header_guard() {
        assert!(host_ok("192.168.1.20:8790"));
        assert!(host_ok("localhost:8790"));
        assert!(host_ok("[::1]:8790"));
        assert!(!host_ok("evil.example.com:8790"));
        assert!(!host_ok("attacker.test"));
    }

    #[test]
    fn parses_request_with_bounded_body() {
        let raw = b"POST /api/login HTTP/1.1\r\nHost: 10.0.0.2:8790\r\nContent-Length: 17\r\n\r\n{\"code\":\"123456\"}";
        let r = read_request(&raw[..]).unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str()), ("POST", "/api/login"));
        assert_eq!(r.headers["host"], "10.0.0.2:8790");
        assert_eq!(r.body.len(), 17);
        let big = format!("POST / HTTP/1.1\r\nContent-Length: {}\r\n\r\n", MAX_BODY + 1);
        assert!(read_request(big.as_bytes()).is_none());
    }

    #[test]
    fn lockout_after_five_wrong_codes() {
        let sh = Shared { app: None, code: "424242".into(), tokens: Mutex::new(HashMap::new()), fails: Mutex::new(HashMap::new()) };
        let ip: IpAddr = "10.0.0.9".parse().unwrap();
        for _ in 0..MAX_FAILS {
            assert_eq!(check_code(&sh, ip, "000000"), Ok(false));
        }
        assert_eq!(check_code(&sh, ip, "424242"), Err(()), "bloquée même avec le bon code");
        let other: IpAddr = "10.0.0.10".parse().unwrap();
        assert_eq!(check_code(&sh, other, "424242"), Ok(true), "une autre tablette n'est pas bloquée");
    }

    #[test]
    fn light_frame_drops_heavy_fields() {
        let v = serde_json::json!({"connected": true, "track_points": [[0,0]], "nearby": [], "standings": []});
        let l = light_frame(v);
        assert!(l.get("track_points").is_none() && l.get("nearby").is_none());
        assert!(l.get("standings").is_some());
    }

    #[test]
    fn one_device_cannot_take_every_slot() {
        let map = PerIp::default();
        let (a, b): (IpAddr, IpAddr) = ("10.0.0.9".parse().unwrap(), "10.0.0.10".parse().unwrap());
        let mut held: Vec<IpSlot> = (0..MAX_PER_IP).map(|_| IpSlot::take(&map, a).unwrap()).collect();
        assert!(IpSlot::take(&map, a).is_none(), "adresse au maximum");
        assert!(IpSlot::take(&map, b).is_some(), "les autres passent");
        held.pop();
        assert!(IpSlot::take(&map, a).is_some(), "une place rendue resert");
        held.clear();
        assert!(map.lock().unwrap().is_empty(), "rien ne s'accumule");
        const { assert!(MAX_PER_IP < MAX_ACTIVE) };
    }

    /// Un appareil qui envoie un octet de temps en temps ne garde pas sa place.
    #[test]
    fn a_drip_fed_request_is_dropped_at_the_deadline() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut slow = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (stream, _) = listener.accept().unwrap();
        std::thread::spawn(move || {
            while slow.write_all(b"G").is_ok() {
                std::thread::sleep(Duration::from_millis(50));
            }
        });
        let t = Instant::now();
        assert!(read_request(DeadlineReader { stream, end: t + Duration::from_millis(500) }).is_none());
        assert!(t.elapsed() < Duration::from_secs(3), "rythme inférieur au délai de lecture, coupé quand même");
    }

    /// Audit 6.6 : au-delà de `MAX_ACTIVE` requêtes en cours (ou de `MAX_PER_IP` pour un
    /// même appareil, comme ici), la suivante reçoit un 503 ;
    /// une place rendue resert.
    #[test]
    fn connections_over_the_cap_get_503() {
        let sh = Arc::new(Shared { app: None, code: "1".into(), tokens: Mutex::new(HashMap::new()), fails: Mutex::new(HashMap::new()) });
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        listener.set_nonblocking(true).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let t = spawn_accept(listener, stop.clone(), GENERATION.load(Ordering::SeqCst), sh);
        // Connexions muettes : chacune occupe une place jusqu'au délai de lecture (3 s).
        let held: Vec<TcpStream> = (0..MAX_ACTIVE).map(|_| TcpStream::connect(addr).unwrap()).collect();
        std::thread::sleep(Duration::from_millis(400));
        let ask = |late: u64| {
            let mut s = TcpStream::connect(addr).unwrap();
            std::thread::sleep(Duration::from_millis(late));
            s.write_all(format!("GET / HTTP/1.1\r\nHost: {addr}\r\n\r\n").as_bytes()).unwrap();
            let mut out = Vec::new();
            let _ = s.read_to_end(&mut out);
            String::from_utf8_lossy(&out).into_owned()
        };
        // La demande peut arriver après la réponse : elle doit quand même être reçue.
        for late in [0, 120, 0, 120] {
            let r = ask(late);
            assert!(r.starts_with("HTTP/1.1 503") && r.ends_with("busy"), "connexion de trop refusée (demande à +{late} ms) : {r:?}");
        }
        drop(held);
        let end = Instant::now() + Duration::from_secs(5);
        while !ask(0).starts_with("HTTP/1.1 200") {
            assert!(Instant::now() < end, "les places rendues resservent");
            std::thread::sleep(Duration::from_millis(50));
        }
        stop.store(true, Ordering::SeqCst);
        t.join().unwrap();
    }

    /// Audit 6.6 : `clients` = tablettes actives, pas les jetons délivrés. Un jeton ne
    /// périme jamais (appareil retenu) ; un jeton inconnu est refusé.
    #[test]
    fn clients_are_live_tokens_and_tokens_never_expire() {
        let sh = Shared { app: None, code: "1".into(), tokens: Mutex::new(HashMap::new()), fails: Mutex::new(HashMap::new()) };
        let now = now_ms();
        let long_ago = now.saturating_sub(400 * 24 * 3600 * 1000);
        let idle = now - CLIENT_WINDOW.as_millis() as u64 - 1000;
        {
            let mut t = sh.tokens.lock().unwrap();
            t.insert(tok_key("live"), now);
            t.insert(tok_key("idle"), idle);
            t.insert(tok_key("old"), long_ago);
        }
        assert_eq!(active_clients(&sh), 1);
        let req = |tok: &str| Request {
            method: "GET".into(),
            path: "/api/live".into(),
            headers: HashMap::from([("authorization".to_string(), format!("Bearer {tok}"))]),
            body: Vec::new(),
        };
        assert!(authorized(&sh, &req("old")), "appareil absent depuis plus d'un an : toujours reconnu");
        assert!(authorized(&sh, &req("idle")), "jeton encore valable");
        assert_eq!(active_clients(&sh), 3, "les tablettes qui reviennent comptent de nouveau");
        assert!(!authorized(&sh, &req("inconnu")), "jeton jamais délivré : refusé");
        sweep(&sh);
        assert_eq!(sh.tokens.lock().unwrap().len(), 3, "le ménage ne retire aucun appareil");
    }

    /// Bout en bout sur la boucle locale : page, refus sans jeton, connexion,
    /// API protégée, `Host` étranger refusé.
    #[test]
    fn end_to_end_on_loopback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let sh = Arc::new(Shared { app: None, code: "135790".into(), tokens: Mutex::new(HashMap::new()), fails: Mutex::new(HashMap::new()) });
        {
            let sh = sh.clone();
            std::thread::spawn(move || {
                for s in listener.incoming().take(8).flatten() {
                    let peer = s.peer_addr().unwrap().ip();
                    handle(s, peer, &sh);
                }
            });
        }
        let req = |raw: String| -> String {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            s.write_all(raw.as_bytes()).unwrap();
            // Octets bruts (l'icône n'est pas de l'UTF-8).
            let mut out = Vec::new();
            let _ = s.read_to_end(&mut out);
            String::from_utf8_lossy(&out).into_owned()
        };
        let host = format!("127.0.0.1:{port}");
        let page = req(format!("GET / HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(page.starts_with("HTTP/1.1 200") && page.contains("<html"));
        assert!(page.contains("media-src data:") && page.contains("manifest-src 'self'"));
        assert!(page.contains("data-theme=\"light\"") && !page.contains("__THEME__"));
        let manifest = req(format!("GET /manifest.webmanifest HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        let mbody = manifest.split("\r\n\r\n").nth(1).unwrap();
        let m: Value = serde_json::from_str(mbody).unwrap();
        assert_eq!(m["display"], "fullscreen");
        assert!(page.contains("font-src 'self'"));
        let font = req(format!("GET /fonts/barlow-condensed-700.woff2 HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(font.starts_with("HTTP/1.1 200") && font.contains("font/woff2") && font.contains("wOF2"));
        let icon = req(format!("GET /icon.png HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(icon.starts_with("HTTP/1.1 200") && icon.contains("image/png"));
        let denied = req(format!("GET /api/live HTTP/1.1\r\nHost: {host}\r\n\r\n"));
        assert!(denied.starts_with("HTTP/1.1 401"));
        let body = "{\"code\":\"135790\"}";
        let login = req(format!("POST /api/login HTTP/1.1\r\nHost: {host}\r\nContent-Length: {}\r\n\r\n{body}", body.len()));
        assert!(login.starts_with("HTTP/1.1 200"), "{login}");
        let tok = login.split("\"token\":\"").nth(1).unwrap().split('"').next().unwrap().to_string();
        let ok = req(format!("GET /api/live HTTP/1.1\r\nHost: {host}\r\nAuthorization: Bearer {tok}\r\n\r\n"));
        assert!(ok.starts_with("HTTP/1.1 200"), "{ok}");
        let rebound = req(format!("GET / HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n"));
        assert!(rebound.starts_with("HTTP/1.1 421"));
    }

    #[test]
    fn inputs_frame_is_minimal() {
        let v = serde_json::json!({"connected": true, "standings": [1, 2],
            "telemetry": {"throttle": 0.8, "brake": 0.1, "wheels": [1, 2, 3, 4], "damage_zones": [0]},
            "extended": {"tc": 3, "abs": 2, "status_message": "x"}});
        let i = inputs_frame(&v);
        assert_eq!(i["telemetry"]["throttle"], 0.8);
        assert!(i["telemetry"].get("wheels").is_none() && i.get("standings").is_none());
        assert_eq!((i["tc"].as_i64(), i["abs"].as_i64()), (Some(3), Some(2)));
    }

    #[test]
    fn constant_time_compare() {
        assert!(ct_eq(b"123456", b"123456"));
        assert!(!ct_eq(b"123456", b"123457"));
        assert!(!ct_eq(b"12345", b"123456"));
    }

    #[test]
    fn login_url_carries_code_in_fragment() {
        assert_eq!(login_url("http://192.168.1.20:8790", "042137"), "http://192.168.1.20:8790/#code=042137");
    }

    #[test]
    fn push_screen_validates_and_is_served() {
        let _g = PUSH_TESTS.lock().unwrap_or_else(|e| e.into_inner());
        assert!(regie_push_screen("nope".into(), None).is_err());
        regie_push_screen("gear".into(), None).unwrap();
        let p = push_json(None);
        assert_eq!(p["tpl"], "gear");
        assert!(p["rev"].as_u64().unwrap() > 0);
        let v = serde_json::json!({"player": {"lap_delta": -0.42}, "telemetry": {}});
        assert_eq!(inputs_frame(&v)["lap_delta"], -0.42);
    }

    /// Les tests qui touchent à l'envoi « toutes les tablettes » passent l'un après l'autre.
    static PUSH_TESTS: Mutex<()> = Mutex::new(());

    #[test]
    fn query_params_are_decoded() {
        let p = "/api/live?dev=abc123def&name=Tablette%20volant%C3%A9&scr=gear&nrev=12";
        assert_eq!(query_param(p, "dev").as_deref(), Some("abc123def"));
        assert_eq!(query_param(p, "name").as_deref(), Some("Tablette volanté"));
        assert_eq!(query_param(p, "nrev").as_deref(), Some("12"));
        assert_eq!(query_param(p, "absent"), None);
        assert_eq!(query_param("/api/live?name=a+b%2", "name").as_deref(), Some("a b%2"));
        assert!(valid_device_id("a1b2c3d4") && !valid_device_id("short") && !valid_device_id("bad id 123"));
        assert_eq!(clean_device_name("  Volant\u{0007}  "), "Volant");
        assert_eq!(clean_device_name(&"x".repeat(80)).chars().count(), 40);
    }

    /// Un écran envoyé à une tablette précise passe devant l'envoi général pour elle seule ;
    /// un renommage depuis l'app l'emporte sur le nom envoyé par la tablette tant qu'elle ne
    /// l'a pas appliqué.
    #[test]
    fn per_device_screen_and_rename() {
        let _g = PUSH_TESTS.lock().unwrap_or_else(|e| e.into_inner());
        let ip: IpAddr = "10.0.0.5".parse().unwrap();
        regie_push_screen("timing".into(), None).unwrap();
        std::thread::sleep(Duration::from_millis(3));
        regie_push_screen("tyres".into(), Some("devtabletA1".into())).unwrap();
        assert_eq!(push_json(Some("devtabletA1"))["tpl"], "tyres");
        assert_eq!(push_json(Some("devtabletB2"))["tpl"], "timing");
        assert!(regie_push_screen("tyres".into(), Some("bad id".into())).is_err());
        note_device("devtabletA1", "Ancien", "gear", 0, ip);
        regie_rename_device("devtabletA1".into(), "Volant".into()).unwrap();
        assert!(regie_set_device_paused("bad id".into(), true).is_err());
        regie_set_device_paused("devtabletA1".into(), true).unwrap();
        assert!(is_paused("devtabletA1") && !is_paused("devtabletB2"));
        regie_set_device_paused("devtabletA1".into(), false).unwrap();
        assert!(!is_paused("devtabletA1"));
        let n = name_json("devtabletA1", 0);
        assert_eq!(n["name"], "Volant");
        note_device("devtabletA1", "Ancien", "gear", 0, ip);
        let d = devices_list().into_iter().find(|d| d.id == "devtabletA1").unwrap();
        assert_eq!((d.name.as_str(), d.screen.as_str()), ("Volant", "gear"));
        let rev = n["rev"].as_u64().unwrap();
        assert_eq!(name_json("devtabletA1", rev), Value::Null);
        note_device("devtabletA1", "Volant 2", "map", rev, ip);
        let d = devices_list().into_iter().find(|d| d.id == "devtabletA1").unwrap();
        assert_eq!((d.name.as_str(), d.screen.as_str()), ("Volant 2", "map"));
    }

    /// Un vieil envoi n'est plus servi (tablette connectée plus tard), et l'arrêt oublie tout.
    #[test]
    fn stale_push_is_not_served_and_stop_clears() {
        let _g = PUSH_TESTS.lock().unwrap_or_else(|e| e.into_inner());
        regie_push_screen("gear".into(), None).unwrap();
        regie_push_screen("tyres".into(), Some("devtabletC3".into())).unwrap();
        let now = now_ms();
        assert_eq!(push_json_at(None, now)["tpl"], "gear");
        assert_eq!(push_json_at(Some("devtabletC3"), now)["tpl"], "tyres");
        assert_eq!(push_json_at(None, now + PUSH_TTL_MS + 5_000), Value::Null);
        assert_eq!(push_json_at(Some("devtabletC3"), now + PUSH_TTL_MS + 5_000), Value::Null);
        regie_rename_device("devtabletC3".into(), "Volant".into()).unwrap();
        regie_stop().unwrap();
        assert_eq!(push_json(None), Value::Null);
        assert_eq!(push_json(Some("devtabletC3")), Value::Null);
        assert_eq!(name_json("devtabletC3", 0), Value::Null);
    }

    #[test]
    fn pit_orders_keep_pending_apart_from_tablet_results() {
        let mut o = PitOrders::default();
        store_pit_order(&mut o, serde_json::json!({"state": "pending", "items": ["42 L"], "source": "voice"}), 1);
        store_pit_order(&mut o, serde_json::json!({"state": "done", "items": ["Aileron 6"], "source": "tablet"}), 2);
        assert!(o.pending.is_some(), "un réglage de la tablette garde l'ordre vocal en attente");
        assert_eq!(o.result.as_ref().unwrap().1, 2);
        store_pit_order(&mut o, serde_json::json!({"state": "done", "items": ["42 L"], "source": "voice"}), 3);
        assert!(o.pending.is_none(), "l'ordre vocal validé n'attend plus");
        store_pit_order(&mut o, Value::Null, 4);
        assert!(o.result.is_none());
    }

    #[test]
    fn page_rev_is_stable_and_page_has_its_slot() {
        assert_eq!(page_rev().len(), 16);
        assert_eq!(page_rev(), page_rev());
        assert_eq!(PAGE.matches("__REV__").count(), 1, "la page porte une seule fois son empreinte");
    }

    #[test]
    fn remembered_devices_survive_a_restart() {
        let now = now_ms();
        let map = HashMap::from([(tok_key("tablette"), now), (tok_key("vieux"), 0), ("abc".to_string(), now)]);
        let kept = parse_tokens(&serde_json::to_string(&map).unwrap());
        assert_eq!(kept.len(), 2, "les appareils restent connectés, même très anciens ; une entrée illisible est ignorée");
        assert!(kept.contains_key(&tok_key("vieux")));
        assert!(parse_tokens("pas du json").is_empty());
        assert_ne!(tok_key("tablette"), "tablette", "le jeton n'est jamais gardé en clair");
    }

    #[test]
    fn qr_is_svg() {
        assert!(qr_svg("http://192.168.1.20:8790").contains("<svg"));
    }
}

//! Fiabilité : témoin de séance et sonde de la page principale.
//!
//! **Témoin de séance.** Le crochet de panique (`applog`) ne voit pas les
//! plantages natifs (Vosk, sherpa, Piper, WebView2) ni un « fin de tâche » : le
//! processus disparaît sans rien écrire. On dépose donc au démarrage un fichier
//! `session.running` dans le dossier de données de l'app, rafraîchi toutes les
//! 30 s (dernier battement du backend, dernier signe de vie de la page), et
//! effacé à la fermeture normale (`RunEvent::Exit`). S'il existe encore au
//! lancement suivant, la séance précédente s'est terminée anormalement : on le
//! journalise avec l'heure du dernier battement connu, puis on cherche dans le
//! journal d'événements Windows un plantage de notre exe ou un arrêt de Windows
//! pour nommer la cause.
//!
//! Une mise à jour ferme l'app sans passer par `RunEvent::Exit` (l'installeur
//! remplace l'exe) : un témoin laissé par **une autre version** est donc
//! journalisé comme une simple information.
//!
//! **Sonde de la page.** La radio vit dans la page de la fenêtre principale : si
//! la WebView se fige ou que son processus de rendu tombe en pleine course, elle
//! se tait sans bruit. La page envoie un battement (`front_heartbeat`) toutes
//! les 2,5 s ; un fil de fond vérifie qu'il arrive. Plus de battement depuis
//! 10 s alors que la fenêtre est visible, non réduite, la page déclarée visible
//! et le système pas sorti de veille → on journalise, puis on recharge la page :
//! au plus 3 fois par séance, 120 s au moins entre deux. Une fenêtre cachée ou
//! réduite, une page masquée (WebView2 ralentit alors ses minuteries) ou un saut
//! d'horloge (veille) remettent le compteur à zéro au lieu de déclencher.
//! En version de développement, on journalise seulement (un point d'arrêt dans
//! les outils de développement figerait aussi la page), sauf si la variable
//! d'environnement `LMUSV_WATCHDOG_RELOAD` est définie.
//!
//! WebView2 signale aussi la chute de ses processus (`ProcessFailed`) : branché
//! sur la fenêtre principale, il journalise et demande un rechargement immédiat
//! (mêmes limites) quand c'est le processus de rendu qui est tombé.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime};

use tauri::{AppHandle, Manager};

/// Nom du témoin dans le dossier de données de l'app.
const MARKER_FILE: &str = "session.running";
/// Période du fil de fond.
const TICK: Duration = Duration::from_secs(1);
/// Rafraîchissement du témoin.
const MARKER_REFRESH: Duration = Duration::from_secs(30);
/// Silence de la page au-delà duquel on la juge figée.
const STALL_AFTER: Duration = Duration::from_secs(10);
/// Rechargements au plus par séance.
const MAX_RELOADS: u32 = 3;
/// Écart minimal entre deux rechargements.
const RELOAD_GAP: Duration = Duration::from_secs(120);
/// Un tour de boucle de 1 s qui en dure plus que ça → veille ou système bloqué.
const SUSPEND_GAP: Duration = Duration::from_secs(5);

// ── Plantages natifs ─────────────────────────────────────────────────────────

/// Laisse Windows consigner un plantage natif (événement, image mémoire). Lancée par
/// Node (`npm run tauri dev`), l'app hérite d'un mode d'erreur qui les masque : elle
/// disparaissait alors sans aucune trace. À appeler avant tout le reste.
#[cfg(windows)]
pub fn let_windows_report_crashes() {
    unsafe {
        SetErrorMode(GetErrorMode() & !SEM_NOGPFAULTERRORBOX);
    }
}

#[cfg(not(windows))]
pub fn let_windows_report_crashes() {}

/// Drapeau qui retire à Windows le signalement des plantages du processus.
#[cfg(windows)]
const SEM_NOGPFAULTERRORBOX: u32 = 0x0002;

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetErrorMode() -> u32;
    fn SetErrorMode(mode: u32) -> u32;
}

// ── Témoin de séance ─────────────────────────────────────────────────────────

/// Contenu du témoin (`clé=valeur`, une par ligne ; dates locales RFC 3339).
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Marker {
    pub pid: u32,
    pub version: String,
    pub started: String,
    /// Dernier battement du backend (fil de fond vivant).
    pub last_beat: String,
    /// Dernier battement reçu de la page principale (vide si aucun).
    pub last_page_beat: String,
}

impl Marker {
    fn to_text(&self) -> String {
        format!(
            "pid={}\nversion={}\nstarted={}\nlast_beat={}\nlast_page_beat={}\n",
            self.pid, self.version, self.started, self.last_beat, self.last_page_beat
        )
    }

    fn parse(text: &str) -> Marker {
        let mut m = Marker::default();
        for line in text.lines() {
            let Some((k, v)) = line.split_once('=') else { continue };
            let v = v.trim().to_string();
            match k.trim() {
                "pid" => m.pid = v.parse().unwrap_or(0),
                "version" => m.version = v,
                "started" => m.started = v,
                "last_beat" => m.last_beat = v,
                "last_page_beat" => m.last_page_beat = v,
                _ => {}
            }
        }
        m
    }
}

fn now_text() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%:z").to_string()
}

/// Écrit le témoin (fichier temporaire puis renommage : jamais à moitié écrit).
fn write_marker(path: &Path, m: &Marker) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, m.to_text())?;
    fs::rename(&tmp, path)
}

fn read_marker(path: &Path) -> Option<Marker> {
    fs::read_to_string(path).ok().map(|t| Marker::parse(&t))
}

/// Ce que le lancement en cours conclut du témoin laissé par le précédent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviousEnd {
    /// Pas de témoin : fermeture normale (ou premier lancement).
    Clean,
    /// Témoin d'une autre version : arrêt par la mise à jour.
    Updated(Marker),
    /// Témoin de la même version : fin anormale.
    Abnormal(Marker),
}

/// Lit le témoin précédent puis dépose celui de la séance qui commence.
fn begin_at(path: &Path, version: &str) -> PreviousEnd {
    let prev = match read_marker(path) {
        None => PreviousEnd::Clean,
        Some(m) if !m.version.is_empty() && m.version != version => PreviousEnd::Updated(m),
        Some(m) => PreviousEnd::Abnormal(m),
    };
    let now = now_text();
    let m = Marker {
        pid: std::process::id(),
        version: version.to_string(),
        started: now.clone(),
        last_beat: now,
        last_page_beat: String::new(),
    };
    if let Err(e) = write_marker(path, &m) {
        crate::app_warn!("témoin de séance non écrit ({}) : {e}", path.display());
    }
    prev
}

/// Phrase du journal pour une fin anormale.
fn abnormal_message(m: &Marker) -> String {
    let or_unknown = |s: &str| if s.is_empty() { "inconnu".to_string() } else { s.to_string() };
    format!(
        "la séance précédente s'est terminée anormalement (v{}, démarrée {}, dernier battement {}, \
         dernier signe de vie de la page {})",
        or_unknown(&m.version),
        or_unknown(&m.started),
        or_unknown(&m.last_beat),
        or_unknown(&m.last_page_beat)
    )
}

static MARKER_PATH: OnceLock<PathBuf> = OnceLock::new();

/// Au démarrage (après `applog::init`) : constate la fin de la séance précédente
/// et dépose le témoin de celle-ci.
pub fn begin_session(app_data_dir: &Path, version: &str) {
    let path = app_data_dir.join(MARKER_FILE);
    let _ = MARKER_PATH.set(path.clone());
    match begin_at(&path, version) {
        PreviousEnd::Clean => {}
        PreviousEnd::Updated(m) => {
            crate::app_info!("séance précédente (v{}) fermée par la mise à jour", m.version);
        }
        PreviousEnd::Abnormal(m) => {
            crate::app_warn!("{}", abnormal_message(&m));
            // Cause : lecture du journal d'événements Windows, hors du démarrage.
            let since = chrono::DateTime::parse_from_rfc3339(&m.last_beat).ok();
            std::thread::spawn(move || explain_from_event_log(since));
        }
    }
}

/// À la fermeture normale (`RunEvent::Exit`) : efface le témoin.
pub fn end_session() {
    if let Some(p) = MARKER_PATH.get() {
        let _ = fs::remove_file(p);
    }
}

/// Rafraîchit le témoin (dernier battement, dernière page vivante).
fn refresh_marker(page_beat: Option<SystemTime>) {
    let Some(path) = MARKER_PATH.get() else { return };
    let Some(mut m) = read_marker(path) else { return };
    m.last_beat = now_text();
    if let Some(t) = page_beat {
        m.last_page_beat =
            chrono::DateTime::<chrono::Local>::from(t).format("%Y-%m-%dT%H:%M:%S%:z").to_string();
    }
    let _ = write_marker(path, &m);
}

// ── Journal d'événements Windows ─────────────────────────────────────────────

/// Cherche, depuis le dernier battement connu, un plantage de notre exe
/// (« Application Error ») ou un arrêt de Windows, et journalise la cause.
#[cfg(windows)]
fn explain_from_event_log(since: Option<chrono::DateTime<chrono::FixedOffset>>) {
    // Fenêtre de recherche : depuis le dernier battement (marge 2 min), 7 jours au plus.
    let ms = since
        .map(|t| (chrono::Local::now().fixed_offset() - t).num_milliseconds() + 120_000)
        .unwrap_or(86_400_000)
        .clamp(60_000, 7 * 86_400_000);
    let exe = std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_lowercase()))
        .unwrap_or_default();

    let app_q = format!(
        "*[System[Provider[@Name='Application Error'] and TimeCreated[timediff(@SystemTime) <= {ms}]]]"
    );
    let crash = wevtutil("Application", &app_q, 20).and_then(|txt| {
        txt.split("Event[")
            .find(|ev| !exe.is_empty() && ev.to_lowercase().contains(&exe))
            .map(|ev| ev.lines().map(str::trim).filter(|l| !l.is_empty()).take(14).collect::<Vec<_>>().join(" | "))
    });
    if let Some(ev) = crash {
        let ev: String = ev.chars().take(900).collect();
        crate::app_warn!("cause probable : plantage de l'app consigné par Windows : {ev}");
        return;
    }

    // 1074 : arrêt/redémarrage demandé ; 6006 : arrêt propre du journal ;
    // 6008 : arrêt inattendu ; 41 (Kernel-Power) : coupure sans arrêt propre.
    let sys_q = format!(
        "*[System[(EventID=1074 or EventID=6006 or EventID=6008 or EventID=41) and TimeCreated[timediff(@SystemTime) <= {ms}]]]"
    );
    let ids: Vec<u32> = wevtutil("System", &sys_q, 10)
        .map(|txt| {
            txt.lines()
                .filter_map(|l| {
                    let (k, v) = l.split_once(':')?;
                    let k = k.trim().to_ascii_lowercase();
                    (k == "event id" || k == "id de l'événement" || k.ends_with(" id")).then(|| v.trim().parse().ok())?
                })
                .collect()
        })
        .unwrap_or_default();
    if ids.iter().any(|&i| i == 6008 || i == 41) {
        crate::app_warn!("cause probable : arrêt inattendu de Windows (coupure, écran bleu)");
    } else if ids.iter().any(|&i| i == 1074 || i == 6006) {
        crate::app_info!("cause probable : arrêt ou redémarrage de Windows pendant que l'app tournait");
    } else {
        crate::app_info!(
            "cause inconnue : aucun plantage ni arrêt de Windows consigné (fin de tâche, plantage natif non signalé ?)"
        );
    }
}

#[cfg(not(windows))]
fn explain_from_event_log(_since: Option<chrono::DateTime<chrono::FixedOffset>>) {}

/// `wevtutil qe <log> /q:<xpath> /c:<n> /rd:true /f:text`, sans fenêtre console.
#[cfg(windows)]
fn wevtutil(log: &str, query: &str, count: u32) -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = std::process::Command::new("wevtutil")
        .args(["qe", log, &format!("/q:{query}"), &format!("/c:{count}"), "/rd:true", "/f:text"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

// ── Sonde de la page principale ──────────────────────────────────────────────

/// État de la sonde (fenêtre principale seulement).
#[derive(Debug, Default)]
struct Probe {
    /// Dernier battement (ou début du délai de grâce) ; `None` tant que la page
    /// n'a jamais battu : rien à juger.
    last_beat: Option<Instant>,
    last_beat_wall: Option<SystemTime>,
    /// La page se déclare visible (`document.visibilityState`).
    page_visible: bool,
    reloads: u32,
    last_reload: Option<Instant>,
    /// Silence déjà journalisé (une ligne par épisode).
    stall_logged: bool,
    /// Processus de rendu tombé (signalé par WebView2) : rechargement demandé.
    render_crashed: bool,
}

/// Ce que la sonde doit faire à ce tour.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Verdict {
    /// Rien à faire.
    Ok,
    /// Pause légitime (fenêtre cachée, page masquée, veille) : délai remis à zéro.
    Grace,
    /// Page muette : journaliser seulement (limite atteinte, intervalle, développement).
    StallNoReload,
    /// Page muette ou rendu tombé : recharger.
    Reload,
}

/// Décision pure (testée) : `window_shown` = fenêtre visible et non réduite.
fn judge(p: &Probe, now: Instant, window_shown: bool, suspended: bool, reload_allowed: bool) -> Verdict {
    let can_reload = reload_allowed
        && p.reloads < MAX_RELOADS
        && p.last_reload.is_none_or(|t| now.duration_since(t) >= RELOAD_GAP);
    if p.render_crashed {
        return if can_reload { Verdict::Reload } else { Verdict::StallNoReload };
    }
    let Some(last) = p.last_beat else { return Verdict::Ok };
    if suspended || !window_shown || !p.page_visible {
        return Verdict::Grace;
    }
    if now.duration_since(last) < STALL_AFTER {
        return Verdict::Ok;
    }
    if can_reload {
        Verdict::Reload
    } else {
        Verdict::StallNoReload
    }
}

static PROBE: Mutex<Option<Probe>> = Mutex::new(None);

fn with_probe<R>(f: impl FnOnce(&mut Probe) -> R) -> R {
    let mut g = PROBE.lock().unwrap_or_else(|e| e.into_inner());
    f(g.get_or_insert_with(Probe::default))
}

/// Battement de la page (toutes les 2,5 s et à chaque changement de visibilité).
/// Seule la fenêtre principale compte.
#[tauri::command]
pub fn front_heartbeat(window: tauri::WebviewWindow, visible: bool) {
    if window.label() != "main" {
        return;
    }
    let silent_for = with_probe(|p| {
        let now = Instant::now();
        let silent = p.stall_logged.then(|| p.last_beat.map(|t| now.duration_since(t))).flatten();
        p.last_beat = Some(now);
        p.last_beat_wall = Some(SystemTime::now());
        p.page_visible = visible;
        p.stall_logged = false;
        p.render_crashed = false;
        silent
    });
    if let Some(d) = silent_for {
        crate::app_info!("page principale de nouveau vivante après {} s de silence", d.as_secs());
    }
}

fn reload_allowed() -> bool {
    !cfg!(debug_assertions) || std::env::var_os("LMUSV_WATCHDOG_RELOAD").is_some()
}

/// Lance le fil de fond (sonde + rafraîchissement du témoin).
pub fn start(app: &AppHandle) {
    let app = app.clone();
    let res = std::thread::Builder::new().name("watchdog".into()).spawn(move || {
        let mut prev_tick = Instant::now();
        let mut prev_wall = SystemTime::now();
        let mut last_refresh = Instant::now();
        loop {
            std::thread::sleep(TICK);
            let now = Instant::now();
            let wall = SystemTime::now();
            // Veille : le tour de 1 s a duré bien plus (horloge monotone ou murale).
            let wall_gap = wall.duration_since(prev_wall).unwrap_or_default();
            let suspended = now.duration_since(prev_tick) > SUSPEND_GAP || wall_gap > SUSPEND_GAP;
            if suspended {
                crate::app_info!("sonde : pause du système détectée ({} s), délai de la page remis à zéro", wall_gap.as_secs());
            }
            prev_tick = now;
            prev_wall = wall;

            let win = app.get_webview_window("main");
            let shown = win.as_ref().is_some_and(|w| {
                w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(true)
            });
            let (verdict, silent, crashed, reloads, page_beat) = with_probe(|p| {
                let v = judge(p, now, shown, suspended, reload_allowed());
                let silent = p.last_beat.map(|t| now.duration_since(t).as_secs()).unwrap_or(0);
                let crashed = p.render_crashed;
                match v {
                    Verdict::Grace => {
                        if p.last_beat.is_some() {
                            p.last_beat = Some(now);
                        }
                    }
                    Verdict::Reload => {
                        p.reloads += 1;
                        p.last_reload = Some(now);
                        p.last_beat = Some(now);
                        p.render_crashed = false;
                        p.stall_logged = true;
                    }
                    _ => {}
                }
                (v, silent, crashed, p.reloads, p.last_beat_wall)
            });
            match verdict {
                Verdict::Reload => {
                    let why = if crashed { "rendu tombé".to_string() } else { format!("muette depuis {silent} s") };
                    crate::app_error!("page principale {why} : rechargement {reloads}/{MAX_RELOADS}");
                    if let Some(w) = win.as_ref() {
                        if let Err(e) = w.reload() {
                            crate::app_error!("rechargement de la page impossible : {e}");
                        }
                    }
                }
                Verdict::StallNoReload => {
                    let first = with_probe(|p| !std::mem::replace(&mut p.stall_logged, true));
                    if first {
                        let why = if !reload_allowed() {
                            "version de développement"
                        } else if reloads >= MAX_RELOADS {
                            "limite de rechargements atteinte"
                        } else {
                            "rechargement trop récent"
                        };
                        crate::app_error!("page principale muette depuis {silent} s : pas de rechargement ({why})");
                    }
                }
                _ => {}
            }

            if now.duration_since(last_refresh) >= MARKER_REFRESH {
                last_refresh = now;
                refresh_marker(page_beat);
            }
        }
    });
    if let Err(e) = res {
        crate::app_warn!("sonde de la page non lancée : {e}");
    }
}

/// Branche `ProcessFailed` de WebView2 sur la fenêtre principale : journalise
/// toute chute de processus et demande un rechargement si c'est le rendu.
pub fn watch_process_failed(win: &tauri::WebviewWindow) {
    let res = win.with_webview(|wv| {
        #[cfg(windows)]
        unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE,
            };
            use webview2_com::ProcessFailedEventHandler;

            let core = match wv.controller().CoreWebView2() {
                Ok(c) => c,
                Err(e) => {
                    crate::app_warn!("sonde : WebView principale inaccessible : {e}");
                    return;
                }
            };
            let handler = ProcessFailedEventHandler::create(Box::new(|_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                args.ProcessFailedKind(&mut kind)?;
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                    crate::app_error!("WebView2 : processus de rendu de la page principale tombé");
                    with_probe(|p| p.render_crashed = true);
                } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE {
                    // La sonde tranche (battements) : on note seulement.
                    crate::app_warn!("WebView2 : page principale signalée sans réponse");
                } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                    crate::app_error!("WebView2 : processus navigateur tombé (page irrécupérable sans relancer l'app)");
                } else {
                    crate::app_warn!("WebView2 : processus annexe tombé (type {})", kind.0);
                }
                Ok(())
            }));
            let mut token = 0;
            if let Err(e) = core.add_ProcessFailed(&handler, &mut token) {
                crate::app_warn!("sonde : ProcessFailed non branché : {e}");
            }
        }
        #[cfg(not(windows))]
        let _ = wv;
    });
    if let Err(e) = res {
        crate::app_warn!("sonde : WebView principale : {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lmusv-watchdog-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn marker_round_trip() {
        let m = Marker {
            pid: 42,
            version: "3.1.0".into(),
            started: "2026-12-13T10:00:00+01:00".into(),
            last_beat: "2026-12-13T10:05:00+01:00".into(),
            last_page_beat: String::new(),
        };
        assert_eq!(Marker::parse(&m.to_text()), m);
        // Lignes inconnues ou abîmées : ignorées.
        let p = Marker::parse("pid=abc\nfoo=bar\nversion=3.2.0\nbruit");
        assert_eq!(p.pid, 0);
        assert_eq!(p.version, "3.2.0");
    }

    #[test]
    fn first_launch_is_clean_then_marker_written() {
        let d = tmp_dir("clean");
        let path = d.join(MARKER_FILE);
        assert_eq!(begin_at(&path, "3.1.0"), PreviousEnd::Clean);
        let m = read_marker(&path).expect("témoin déposé");
        assert_eq!(m.version, "3.1.0");
        assert_eq!(m.pid, std::process::id());
        assert!(!m.started.is_empty());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn leftover_marker_same_version_is_abnormal() {
        let d = tmp_dir("abnormal");
        let path = d.join(MARKER_FILE);
        let old = Marker { pid: 7, version: "3.1.0".into(), last_beat: "2026-12-13T09:59:30+01:00".into(), ..Default::default() };
        write_marker(&path, &old).unwrap();
        match begin_at(&path, "3.1.0") {
            PreviousEnd::Abnormal(m) => {
                assert_eq!(m.pid, 7);
                let msg = abnormal_message(&m);
                assert!(msg.contains("terminée anormalement"));
                assert!(msg.contains("2026-12-13T09:59:30+01:00"));
                assert!(msg.contains("page inconnu"));
            }
            other => panic!("attendu Abnormal, reçu {other:?}"),
        }
        // Le témoin de la nouvelle séance remplace l'ancien.
        assert_eq!(read_marker(&path).unwrap().pid, std::process::id());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn leftover_marker_other_version_is_update() {
        let d = tmp_dir("update");
        let path = d.join(MARKER_FILE);
        write_marker(&path, &Marker { version: "3.0.9".into(), ..Default::default() }).unwrap();
        assert!(matches!(begin_at(&path, "3.1.0"), PreviousEnd::Updated(m) if m.version == "3.0.9"));
        // Témoin sans version (abîmé) : considéré comme anormal, par prudence.
        write_marker(&path, &Marker::default()).unwrap();
        assert!(matches!(begin_at(&path, "3.1.0"), PreviousEnd::Abnormal(_)));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    #[cfg(windows)]
    fn windows_reports_crashes_even_when_the_parent_hid_them() {
        const SEM_FAILCRITICALERRORS: u32 = 0x0001;
        let before = unsafe { SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX) };
        let_windows_report_crashes();
        let after = unsafe { SetErrorMode(before) };
        assert_eq!(after, SEM_FAILCRITICALERRORS, "seul le masquage des plantages est retiré");
    }

    #[test]
    fn clean_exit_removes_marker() {
        let d = tmp_dir("exit");
        let path = d.join(MARKER_FILE);
        begin_at(&path, "3.1.0");
        assert!(path.exists());
        // `end_session` passe par le chemin global : on reproduit son effet.
        fs::remove_file(&path).unwrap();
        assert_eq!(begin_at(&path, "3.1.0"), PreviousEnd::Clean);
        let _ = fs::remove_dir_all(&d);
    }

    fn probe_beat(t: Instant) -> Probe {
        Probe { last_beat: Some(t), page_visible: true, ..Default::default() }
    }

    #[test]
    fn judge_waits_for_first_beat_and_stall_delay() {
        let t0 = Instant::now();
        assert_eq!(judge(&Probe::default(), t0 + Duration::from_secs(60), true, false, true), Verdict::Ok);
        let p = probe_beat(t0);
        assert_eq!(judge(&p, t0 + Duration::from_secs(9), true, false, true), Verdict::Ok);
        assert_eq!(judge(&p, t0 + Duration::from_secs(11), true, false, true), Verdict::Reload);
    }

    #[test]
    fn judge_never_reloads_during_legit_pause() {
        let t0 = Instant::now();
        let later = t0 + Duration::from_secs(60);
        let p = probe_beat(t0);
        assert_eq!(judge(&p, later, false, false, true), Verdict::Grace, "fenêtre cachée/réduite");
        assert_eq!(judge(&p, later, true, true, true), Verdict::Grace, "sortie de veille");
        let hidden = Probe { page_visible: false, ..probe_beat(t0) };
        assert_eq!(judge(&hidden, later, true, false, true), Verdict::Grace, "page masquée");
    }

    #[test]
    fn judge_limits_reloads() {
        let t0 = Instant::now();
        let now = t0 + Duration::from_secs(300);
        let mut p = probe_beat(t0);
        p.reloads = 1;
        p.last_reload = Some(now - Duration::from_secs(60));
        assert_eq!(judge(&p, now, true, false, true), Verdict::StallNoReload, "moins de 120 s");
        p.last_reload = Some(now - Duration::from_secs(121));
        assert_eq!(judge(&p, now, true, false, true), Verdict::Reload);
        p.reloads = MAX_RELOADS;
        assert_eq!(judge(&p, now, true, false, true), Verdict::StallNoReload, "3 au plus");
        assert_eq!(judge(&probe_beat(t0), now, true, false, false), Verdict::StallNoReload, "dev");
    }

    #[test]
    fn judge_render_crash_reloads_even_hidden() {
        let p = Probe { render_crashed: true, ..Default::default() };
        assert_eq!(judge(&p, Instant::now(), false, false, true), Verdict::Reload);
    }
}

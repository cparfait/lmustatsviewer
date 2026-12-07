//! Serveur de voix **local** (fournisseur « Local (ce PC) ») démarré **à la demande**.
//!
//! Le joueur saisit la commande de lancement (ex. `python.exe -I local_tts_server.py
//! --voices …`). L'app la lance sans fenêtre au premier « Tester » ou « Préparer la
//! voix », attend que le serveur réponde, puis l'arrête après 30 minutes sans
//! demande (il occupe plusieurs Go de mémoire vidéo) et à la fermeture de l'app.
//! Seul le processus lancé ici est arrêté ; un serveur lancé à la main n'est pas touché.

use crate::error::{AppError, AppResult};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};
use tauri::Manager;

/// Arrêt après ce délai sans synthèse.
const IDLE_STOP: Duration = Duration::from_secs(30 * 60);
/// Attente maximale du premier « prêt » (premier lancement : téléchargement du modèle).
const READY_TIMEOUT: Duration = Duration::from_secs(15 * 60);
const POLL_EVERY: Duration = Duration::from_millis(700);
const IDLE_CHECK_EVERY: Duration = Duration::from_secs(15);
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

/// Dossier d'installation par défaut du pack (même défaut que `install.ps1`).
fn install_dir() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("LMU Stats Viewer").join("voix-locale"))
}

/// Commande du serveur installé par le pack (vide s'il n'est pas installé) : utilisée quand
/// le joueur n'a pas saisi de commande.
fn installed_command() -> String {
    let Some(dir) = install_dir() else { return String::new() };
    let py = dir.join("venv").join("Scripts").join("python.exe");
    let srv = dir.join("local_tts_server.py");
    if !py.is_file() || !srv.is_file() {
        return String::new();
    }
    format!(r#""{}" -I "{}" --voices "{}""#, py.display(), srv.display(), dir.join("voices").display())
}

/// Installeur lancé depuis l'app (fenêtre PowerShell visible) et code de sortie du dernier.
#[derive(Default)]
struct Installer {
    child: Option<Child>,
    last_exit: Option<i32>,
}

fn installer() -> MutexGuard<'static, Installer> {
    static I: OnceLock<Mutex<Installer>> = OnceLock::new();
    I.get_or_init(|| Mutex::new(Installer::default())).lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Default)]
struct Server {
    child: Option<Child>,
    ready: bool,
    last_use: Option<Instant>,
    error: Option<String>,
    log: Option<PathBuf>,
    watcher: bool,
}

fn server() -> MutexGuard<'static, Server> {
    static S: OnceLock<Mutex<Server>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(Server::default())).lock().unwrap_or_else(|e| e.into_inner())
}

/// Un seul démarrage à la fois : les demandes simultanées (préparation en parallèle)
/// attendent le même serveur.
fn start_lock() -> MutexGuard<'static, ()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(())).lock().unwrap_or_else(|e| e.into_inner())
}

/// Vrai si le processus lancé par l'app tourne encore (sinon il est oublié).
fn alive(s: &mut Server) -> bool {
    match s.child.as_mut().map(|c| c.try_wait()) {
        Some(Ok(None)) => true,
        Some(_) => {
            s.child = None;
            s.ready = false;
            false
        }
        None => false,
    }
}

/// Note une utilisation (repousse l'arrêt pour inactivité).
pub fn touch() {
    let mut s = server();
    if s.child.is_some() {
        s.last_use = Some(Instant::now());
    }
}

/// Découpe une ligne de commande : espaces comme séparateurs, guillemets doubles pour
/// les chemins avec espaces. Pas d'échappement : chemins Windows tels quels.
pub(super) fn split_command(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    let mut any = false;
    for c in line.trim().chars() {
        match c {
            '"' => {
                quoted = !quoted;
                any = true;
            }
            c if c.is_whitespace() && !quoted => {
                if any {
                    out.push(std::mem::take(&mut cur));
                    any = false;
                }
            }
            c => {
                cur.push(c);
                any = true;
            }
        }
    }
    if any {
        out.push(cur);
    }
    out
}

/// Fin du journal du serveur (cause d'un arrêt au démarrage), sans dépasser 600 caractères.
fn log_tail(path: &Path) -> String {
    let Ok(mut f) = std::fs::File::open(path) else { return String::new() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = f.seek(SeekFrom::Start(len.saturating_sub(4000)));
    let mut buf = Vec::new();
    let _ = f.read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf);
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    let tail = lines[lines.len().saturating_sub(4)..].join(" · ");
    let n = tail.chars().count();
    if n > 600 {
        tail.chars().skip(n - 600).collect()
    } else {
        tail
    }
}

fn spawn(command: &str, log: &Path) -> AppResult<Child> {
    let parts = split_command(command);
    let Some((exe, args)) = parts.split_first() else {
        return Err(AppError::Internal("commande du serveur vide".into()));
    };
    let exe_path = Path::new(exe);
    if !exe_path.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) || !exe_path.is_file() {
        return Err(AppError::Internal(format!("programme introuvable : {exe}")));
    }
    let out = std::fs::File::create(log)?;
    let err = out.try_clone()?;
    let mut cmd = Command::new(exe_path);
    cmd.args(args).stdin(Stdio::null()).stdout(out).stderr(err);
    // Sortie lisible dans le journal (accents) quel que soit le code de page.
    cmd.env("PYTHONIOENCODING", "utf-8").env("PYTHONUNBUFFERED", "1");
    if let Some(dir) = exe_path.parent() {
        cmd.current_dir(dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn().map_err(|e| AppError::Internal(format!("lancement du serveur : {e}")))
}

/// Le serveur répond (liste des voix).
fn responds(client: &reqwest::blocking::Client, base: &str) -> bool {
    let url = format!("{}/v1/audio/voices", base.trim_end_matches('/'));
    client.get(url).send().is_ok_and(|r| r.status().is_success())
}

/// Arrête le serveur après `IDLE_STOP` sans demande.
fn idle_watch() {
    loop {
        std::thread::sleep(IDLE_CHECK_EVERY);
        let mut s = server();
        if !alive(&mut s) {
            s.watcher = false;
            return;
        }
        if s.ready && s.last_use.is_some_and(|t| t.elapsed() >= IDLE_STOP) {
            stop_locked(&mut s);
            s.watcher = false;
            return;
        }
    }
}

fn stop_locked(s: &mut Server) {
    if let Some(mut c) = s.child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    s.ready = false;
}

/// État renvoyé au frontend.
#[derive(serde::Serialize)]
pub struct LocalServerStatus {
    /// `off` (arrêté ou lancé hors de l'app), `starting`, `ready`, `error`.
    state: &'static str,
    error: Option<String>,
    /// Vrai si le serveur a été lancé par l'app (arrêt automatique).
    managed: bool,
}

fn status_locked(s: &mut Server) -> LocalServerStatus {
    let running = alive(s);
    let state = match (running, s.ready, &s.error) {
        (true, true, _) => "ready",
        (true, false, _) => "starting",
        (false, _, Some(_)) => "error",
        _ => "off",
    };
    LocalServerStatus { state, error: s.error.clone(), managed: running }
}

fn ensure_blocking(command: String, url: String, start: bool, log: PathBuf) -> AppResult<LocalServerStatus> {
    let _guard = start_lock();
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
        .map_err(|e| AppError::Internal(e.to_string()))?;
    {
        let mut s = server();
        if alive(&mut s) && s.ready {
            s.last_use = Some(Instant::now());
            return Ok(status_locked(&mut s));
        }
    }
    // Déjà lancé à la main (ou par une autre app) : rien à démarrer, rien à arrêter.
    if responds(&client, &url) {
        let mut s = server();
        if alive(&mut s) {
            s.ready = true;
            s.last_use = Some(Instant::now());
        }
        s.error = None;
        return Ok(LocalServerStatus { state: "ready", error: None, managed: s.child.is_some() });
    }
    let command = if command.trim().is_empty() { installed_command() } else { command };
    if !start || command.trim().is_empty() {
        return Ok(status_locked(&mut server()));
    }
    {
        let mut s = server();
        if !alive(&mut s) {
            match spawn(&command, &log) {
                Ok(child) => {
                    s.child = Some(child);
                    s.ready = false;
                    s.error = None;
                    s.log = Some(log.clone());
                    s.last_use = Some(Instant::now());
                }
                Err(e) => {
                    s.error = Some(e.to_string());
                    return Err(e);
                }
            }
            if !s.watcher {
                s.watcher = true;
                if std::thread::Builder::new().name("tts-local-idle".into()).spawn(idle_watch).is_err() {
                    s.watcher = false;
                }
            }
        }
    }
    let t0 = Instant::now();
    loop {
        if responds(&client, &url) {
            let mut s = server();
            s.ready = true;
            s.last_use = Some(Instant::now());
            return Ok(status_locked(&mut s));
        }
        {
            let mut s = server();
            if !alive(&mut s) {
                let tail = log_tail(&log);
                let msg = if tail.is_empty() {
                    "le serveur s'est arrêté au démarrage".to_string()
                } else {
                    format!("le serveur s'est arrêté au démarrage : {tail}")
                };
                s.error = Some(msg.clone());
                return Err(AppError::Internal(msg));
            }
            if t0.elapsed() >= READY_TIMEOUT {
                stop_locked(&mut s);
                let msg = "le serveur ne répond pas (délai dépassé)".to_string();
                s.error = Some(msg.clone());
                return Err(AppError::Internal(msg));
            }
        }
        std::thread::sleep(POLL_EVERY);
    }
}

/// S'assure que le serveur local répond. `start` : le lancer s'il ne tourne pas
/// (« Tester », « Préparer la voix », bouton « Démarrer ») ; sinon on regarde
/// seulement (annonces en course : jamais d'attente de démarrage).
#[tauri::command]
pub async fn tts_local_server_ensure(
    app: tauri::AppHandle,
    command: String,
    url: String,
    start: bool,
) -> AppResult<LocalServerStatus> {
    super::tts_cloud::check_local_url(&url)?;
    let dir = app.path().app_cache_dir().map_err(|e| AppError::Internal(e.to_string()))?;
    std::fs::create_dir_all(&dir)?;
    let log = dir.join("tts_local_server.log");
    tauri::async_runtime::spawn_blocking(move || ensure_blocking(command, url, start, log))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

#[tauri::command]
pub fn tts_local_server_status() -> LocalServerStatus {
    status_locked(&mut server())
}

/// Arrête le serveur lancé par l'app (bouton « Arrêter », fermeture de l'app).
#[tauri::command]
pub fn tts_local_server_stop() -> LocalServerStatus {
    let mut s = server();
    stop_locked(&mut s);
    s.error = None;
    status_locked(&mut s)
}

/// État de l'installation du pack voix locale.
#[derive(serde::Serialize)]
pub struct LocalInstallStatus {
    /// Serveur installé dans le dossier par défaut.
    installed: bool,
    /// Fenêtre d'installation ouverte.
    installing: bool,
    /// La dernière installation lancée d'ici a échoué.
    failed: bool,
}

#[tauri::command]
pub fn tts_local_install_status() -> LocalInstallStatus {
    let mut i = installer();
    if let Some(Ok(Some(code))) = i.child.as_mut().map(|c| c.try_wait()) {
        i.last_exit = Some(code.code().unwrap_or(1));
        i.child = None;
    }
    LocalInstallStatus {
        installed: !installed_command().is_empty(),
        installing: i.child.is_some(),
        failed: i.child.is_none() && i.last_exit.is_some_and(|c| c != 0),
    }
}

/// Script d'installation : ressources de l'app, sinon (développement) le dossier du dépôt.
fn install_script(app: &tauri::AppHandle) -> Option<PathBuf> {
    let bundled = app.path().resource_dir().ok().map(|r| r.join("local-voice").join("install.ps1"));
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("scripts").join("local-voice-pack").join("install.ps1");
    bundled.into_iter().chain(cfg!(debug_assertions).then_some(repo)).find(|p| p.is_file())
}

/// Ouvre la fenêtre d'installation du pack (Python, PyTorch, Chatterbox, modèle, voix).
/// Le serveur lancé par l'app est arrêté d'abord (ses fichiers sont remplacés).
#[tauri::command]
pub fn tts_local_install(app: tauri::AppHandle) -> AppResult<LocalInstallStatus> {
    let script = install_script(&app).ok_or_else(|| AppError::Internal("script d'installation introuvable".into()))?;
    {
        let mut i = installer();
        if i.child.as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None))) {
            drop(i);
            return Ok(tts_local_install_status());
        }
        stop_locked(&mut server());
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]).arg(&script).arg("-Pause");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NEW_CONSOLE);
        }
        let child = cmd.spawn().map_err(|e| AppError::Internal(format!("lancement de l'installation : {e}")))?;
        i.child = Some(child);
        i.last_exit = None;
    }
    Ok(tts_local_install_status())
}

/// Fermeture de l'app : la mémoire vidéo est rendue.
pub fn stop_on_exit() {
    stop_locked(&mut server());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_command_keeps_quoted_paths() {
        assert_eq!(
            split_command(r#""C:\a b\python.exe" -I "C:\x y\srv.py" --voices C:\v"#),
            vec![r"C:\a b\python.exe", "-I", r"C:\x y\srv.py", "--voices", r"C:\v"]
        );
        assert_eq!(split_command("  "), Vec::<String>::new());
        assert_eq!(split_command(r#"a.exe """#), vec!["a.exe", ""]);
    }

    #[test]
    fn spawn_refuses_non_exe() {
        let log = std::env::temp_dir().join("tts_local_test.log");
        assert!(spawn(r"C:\Windows\win.ini", &log).is_err());
        assert!(spawn("", &log).is_err());
        assert!(spawn(r"C:\nope\missing.exe", &log).is_err());
    }
}

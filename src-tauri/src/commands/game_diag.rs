//! Diagnostic des fichiers du jeu (complète `tools::run_diagnostic`).
//!
//! **Lecture seule** : aucun fichier du jeu n'est écrit, aucune route de l'API
//! du jeu n'est appelée. Trois sources :
//!
//! 1. `UserData/player/Settings.JSON` : le jeu enregistre-t-il les replays ?
//! 2. Le dernier journal du jeu `UserData/Log/trace_*.txt` (le plus récent) :
//!    plantage, carte graphique décrochée, mémoire saturée, fichiers abîmés,
//!    périphérique perdu, retour de force réduit par une physique lente,
//!    angle de rotation non lu. Lecture bornée (début + fin du fichier).
//! 3. `UserData/player/direct input.json` : conseils de retour de force pour le
//!    périphérique de direction (désactivé, inversé, force extrême).
//!
//! Les motifs ont été relevés dans de vrais journaux du jeu (build 1.5, déc.
//! 2026). Bruit **volontairement ignoré**, présent dans toutes les séances :
//! « Error opening MAS file layoutXxx.mas » (le jeu essaie un nom court avant le
//! chemin complet), textures absentes (« Cube error », « Failed to find … in
//! mas files »), « Resetting gamepad » (fermeture normale), « Gamepad
//! disconnected » (manette absente). Un périphérique sans axe de direction
//! (pédalier, levier, frein à main) a le FFB « activé » par défaut dans
//! `direct input.json` : le jeu ne lui envoie rien (« Steering not configured
//! on … »), ce n'est pas un problème.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde_json::Value;

use super::game_replay::{replay_settings, settings_json};
use super::tools::DiagItem;

/// Fin du journal lue (le plantage et les derniers événements y sont).
const TAIL_BYTES: u64 = 4 * 1024 * 1024;
/// Début du journal lu en plus si le fichier est long (contrôle d'intégrité au lancement).
const HEAD_BYTES: u64 = 256 * 1024;
/// En dessous, une réduction de FFB vient d'un chargement (physique à l'arrêt), pas du CPU.
const SLOW_PHYSICS_MIN_HZ: f64 = 30.0;
/// Réductions de FFB (hors chargements) à partir desquelles on avertit.
const SLOW_PHYSICS_WARN_COUNT: usize = 3;
/// Force du FFB dans `direct input.json` : 10000 = 100 %.
const FFB_FULL: f64 = 10000.0;

fn item(id: &'static str, status: &'static str, detail: impl Into<String>) -> DiagItem {
    DiagItem { id, status, detail: detail.into() }
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Enregistrement des replays (Settings.JSON)
// ═══════════════════════════════════════════════════════════════════════════

fn replay_item(settings: Option<&Value>) -> Option<DiagItem> {
    settings?;
    let s = replay_settings(settings);
    let record = s.record?;
    let flag = |b: Option<bool>| b.map(|v| u8::from(v).to_string()).unwrap_or_else(|| "?".into());
    let detail = format!(
        "Record Replays={} · Save All Replay Sessions={} · Number Track Replays={}",
        u8::from(record),
        flag(s.save_all),
        s.keep_per_track.map(|n| n.to_string()).unwrap_or_else(|| "?".into())
    );
    let status = match (record, s.save_all) {
        (false, _) => "info",
        (true, Some(false)) => "warn",
        _ => "ok",
    };
    Some(item("replay_record", status, detail))
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Dernier journal du jeu (trace_*.txt)
// ═══════════════════════════════════════════════════════════════════════════

/// Ce que le journal dit, réduit à l'essentiel.
#[derive(Debug, Default, PartialEq)]
pub struct TraceReport {
    /// Code de « Fatal Error N » / « onFatalError N ».
    pub fatal: Option<String>,
    /// Code de « Device removed. Reason: 0x… » (pilote graphique).
    pub gpu_removed: Option<String>,
    /// Taille de fichier d'échange conseillée par le jeu (« 32GB ») et nombre d'alertes.
    pub out_of_memory: Option<(String, usize)>,
    /// Fichiers du jeu absents ou modifiés (nom court).
    pub integrity: Vec<String>,
    /// Le jeu s'est fermé pour installation abîmée.
    pub damaged_install: bool,
    /// Réductions de FFB pour physique lente (hors chargements) : nombre, % le plus bas, Hz le plus bas.
    pub ffb_safety: Option<(usize, f64, f64)>,
    /// Périphériques perdus en route (nom, ou identifiant HID).
    pub devices_lost: Vec<String>,
    /// Périphériques sans direction : le jeu ne leur envoie pas de FFB.
    pub ffb_not_configured: Vec<String>,
    /// Angle supposé quand le jeu ne lit pas celui du pilote du volant.
    pub wheel_range_unread: Option<u32>,
}

/// Nom lisible d'un périphérique : sans le suffixe d'instance « -2551E35938BECCC4 ».
pub fn device_label(raw: &str) -> String {
    let t = raw.trim();
    match t.rsplit_once('-') {
        Some((name, suffix)) if suffix.len() == 16 && suffix.chars().all(|c| c.is_ascii_hexdigit()) => {
            name.trim().to_string()
        }
        _ => t.to_string(),
    }
}

fn push_unique(v: &mut Vec<String>, s: String) {
    if !s.is_empty() && !v.contains(&s) {
        v.push(s);
    }
}

/// Texte après `marker` (jusqu'à la fin de la ligne).
fn after<'a>(line: &'a str, marker: &str) -> Option<&'a str> {
    Some(line[line.find(marker)? + marker.len()..].trim())
}

/// Texte entre `marker` et `end` (les deux doivent être présents).
fn between<'a>(line: &'a str, marker: &str, end: &str) -> Option<&'a str> {
    let rest = &line[line.find(marker)? + marker.len()..];
    Some(rest[..rest.find(end)?].trim())
}

fn first_token(s: &str) -> &str {
    s.split_whitespace().next().unwrap_or("")
}

/// Premier nombre (entier ou décimal) en tête de `s`.
fn lead_number(s: &str) -> Option<f64> {
    let n: String = s.trim_start().chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
    n.parse().ok()
}

/// Analyse d'un journal du jeu (texte déjà lu). Fonction pure.
pub fn analyze_trace(text: &str) -> TraceReport {
    let mut r = TraceReport::default();
    let mut safety: Vec<(f64, f64)> = Vec::new();
    let mut oom = 0usize;
    let mut oom_size = String::new();
    for line in text.lines() {
        if let Some(code) = after(line, "[ELS] Fatal Error ").or_else(|| after(line, "onFatalError ")).map(first_token) {
            if r.fatal.is_none() && !code.is_empty() {
                r.fatal = Some(code.to_string());
            }
        } else if let Some(code) = after(line, "Device removed. Reason: ").map(first_token) {
            r.gpu_removed.get_or_insert_with(|| code.to_string());
        } else if line.contains("Out of memory - we recommend") {
            oom += 1;
            if let Some(size) = after(line, "set to at least ").map(first_token) {
                oom_size = size.trim_end_matches('.').to_string();
            }
        } else if let Some(path) = between(line, "Content integrity: ", " is missing or modified") {
            let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
            push_unique(&mut r.integrity, name.to_string());
        } else if line.contains("Closing for a damaged install") {
            r.damaged_install = true;
        } else if let Some(rest) = after(line, "safety reduction engaged at ") {
            let pct = lead_number(rest);
            let hz = between(rest, "physics ticks (", "Hz").and_then(lead_number);
            if let (Some(p), Some(h)) = (pct, hz) {
                if h >= SLOW_PHYSICS_MIN_HZ {
                    safety.push((p, h));
                }
            }
        } else if let Some(dev) = between(line, "Failed to reacquire controller device ", " with error") {
            push_unique(&mut r.devices_lost, device_label(dev));
        } else if let Some(dev) = between(line, "GetDeviceState() returned error", ", we will") {
            let name = dev.split_once(" on ").map_or(dev, |(_, n)| n);
            push_unique(&mut r.devices_lost, device_label(name));
        } else if line.contains("An input device went missing from the system") {
            // Identifiant HID seulement : on garde VID/PID, lisible et assez précis.
            let id = between(line, "HID#", "&MI_").or_else(|| between(line, "HID#", "#")).unwrap_or("HID");
            push_unique(&mut r.devices_lost, id.to_string());
        } else if let Some(dev) = between(line, "Steering not configured on ", ", not enabling force feedback") {
            push_unique(&mut r.ffb_not_configured, device_label(dev));
        } else if let Some(deg) = between(line, "Using configured maximum steering wheel angle of ", " degrees") {
            if line.contains("Failed to read steering wheel range") {
                r.wheel_range_unread = deg.parse().ok();
            }
        }
    }
    if oom > 0 {
        r.out_of_memory = Some((oom_size, oom));
    }
    if !safety.is_empty() {
        let min_pct = safety.iter().map(|x| x.0).fold(f64::INFINITY, f64::min);
        let min_hz = safety.iter().map(|x| x.1).fold(f64::INFINITY, f64::min);
        r.ffb_safety = Some((safety.len(), min_pct, min_hz));
    }
    r
}

/// Points du diagnostic tirés d'un journal analysé. `file` = nom du journal.
pub fn trace_items(r: &TraceReport, file: &str) -> Vec<DiagItem> {
    let mut out = Vec::new();
    if let Some(code) = &r.fatal {
        out.push(item("log_crash", "error", format!("Fatal Error {code} · {file}")));
    }
    if let Some(code) = &r.gpu_removed {
        out.push(item("log_gpu_removed", "error", code.clone()));
    }
    if let Some((size, n)) = &r.out_of_memory {
        out.push(item("log_out_of_memory", "error", format!("{size} · {n}×")));
    }
    if r.damaged_install || !r.integrity.is_empty() {
        out.push(item("log_integrity", "error", r.integrity.join(", ")));
    }
    if !r.devices_lost.is_empty() {
        out.push(item("log_device_lost", "warn", r.devices_lost.join(", ")));
    }
    if let Some((n, pct, hz)) = r.ffb_safety {
        let st = if n >= SLOW_PHYSICS_WARN_COUNT { "warn" } else { "info" };
        out.push(item("log_ffb_safety", st, format!("{n}× · {pct:.0}% · {hz:.0} Hz")));
    }
    if let Some(deg) = r.wheel_range_unread {
        out.push(item("log_wheel_range", "info", format!("{deg}°")));
    }
    if !r.ffb_not_configured.is_empty() {
        out.push(item("log_ffb_not_configured", "info", r.ffb_not_configured.join(", ")));
    }
    if out.is_empty() {
        out.push(item("game_log", "ok", file.to_string()));
    }
    out
}

/// Journal le plus récent : `trace_*.txt` par date de modification, sinon `trace.txt`.
fn newest_trace(log_dir: &Path) -> Option<PathBuf> {
    let mut best: Option<(std::time::SystemTime, PathBuf)> = None;
    for e in std::fs::read_dir(log_dir).ok()?.flatten() {
        let name = e.file_name().to_string_lossy().to_ascii_lowercase();
        if !(name.starts_with("trace_") && name.ends_with(".txt")) {
            continue;
        }
        let Ok(m) = e.metadata() else { continue };
        let Ok(t) = m.modified() else { continue };
        if best.as_ref().is_none_or(|(bt, _)| t > *bt) {
            best = Some((t, e.path()));
        }
    }
    best.map(|(_, p)| p).or_else(|| Some(log_dir.join("trace.txt")).filter(|p| p.is_file()))
}

/// Lecture bornée : tout si court, sinon le début (intégrité) + la fin (plantage).
fn read_bounded(path: &Path) -> std::io::Result<String> {
    let mut f = File::open(path)?;
    let len = f.metadata()?.len();
    if len <= TAIL_BYTES + HEAD_BYTES {
        let mut b = Vec::with_capacity(len as usize);
        f.read_to_end(&mut b)?;
        return Ok(String::from_utf8_lossy(&b).into_owned());
    }
    let mut head = vec![0u8; HEAD_BYTES as usize];
    f.read_exact(&mut head)?;
    f.seek(SeekFrom::Start(len - TAIL_BYTES))?;
    let mut tail = Vec::with_capacity(TAIL_BYTES as usize);
    f.read_to_end(&mut tail)?;
    // Lignes coupées aux bords : retirées.
    let head = String::from_utf8_lossy(&head);
    let head = head.rsplit_once('\n').map_or("", |(h, _)| h);
    let tail = String::from_utf8_lossy(&tail);
    let tail = tail.split_once('\n').map_or("", |(_, t)| t);
    Ok(format!("{head}\n{tail}"))
}

fn log_items(root: &Path) -> Vec<DiagItem> {
    let dir = root.join("UserData").join("Log");
    let Some(path) = newest_trace(&dir) else {
        return vec![item("game_log", "info", dir.to_string_lossy())];
    };
    let file = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    match read_bounded(&path) {
        Ok(text) => trace_items(&analyze_trace(&text), &file),
        Err(_) => vec![item("game_log", "info", path.to_string_lossy())],
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Retour de force par périphérique (direct input.json) — conseils seulement
// ═══════════════════════════════════════════════════════════════════════════

/// Conseils FFB tirés de `direct input.json` (texte déjà lu). Fonction pure.
pub fn ffb_items(json: &Value) -> Vec<DiagItem> {
    let mut out = Vec::new();
    let Some(devices) = json.get("Devices").and_then(Value::as_object) else { return out };
    // Périphérique de direction = celui des commandes « Steer Left / Right ».
    let mut steering: Vec<&str> = Vec::new();
    for k in ["Steer Left", "Steer Right"] {
        if let Some(d) = json.pointer(&format!("/Input/{k}/device")).and_then(Value::as_str) {
            if !d.trim().is_empty() && !steering.contains(&d) {
                steering.push(d);
            }
        }
    }
    if steering.is_empty() {
        out.push(item("ffb_no_steering", "warn", ""));
        return out;
    }
    for key in steering {
        let Some(dev) = devices.get(key) else { continue };
        let name = dev
            .get("instance name")
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| device_label(key));
        let ffb = dev.get("Force Feedback");
        let num = |k: &str| ffb.and_then(|f| f.get(k)).and_then(Value::as_f64);
        let flag = |k: &str| ffb.and_then(|f| f.get(k)).and_then(Value::as_bool);
        if flag("Enabled") == Some(false) {
            out.push(item("ffb_disabled", "error", name));
            continue;
        }
        let pct = num("Steering effects strength").map(|s| s / FFB_FULL * 100.0);
        let pct_txt = pct.map(|p| format!(" · {p:.0}%")).unwrap_or_default();
        let before = out.len();
        if flag("Invert Force Feedback") == Some(true) {
            out.push(item("ffb_inverted", "warn", name.clone()));
        }
        match pct {
            Some(p) if p < 20.0 => out.push(item("ffb_strength_low", "warn", format!("{name}{pct_txt}"))),
            Some(p) if p > 100.0 => out.push(item("ffb_strength_high", "info", format!("{name}{pct_txt}"))),
            _ => {}
        }
        if let Some(m) = num("Steering torque minimum").filter(|m| *m >= 0.15) {
            out.push(item("ffb_min_torque", "info", format!("{name} · {:.0}%", m * 100.0)));
        }
        if out.len() == before {
            out.push(item("ffb_device", "ok", format!("{name}{pct_txt}")));
        }
    }
    out
}

fn direct_input_items(root: &Path) -> Vec<DiagItem> {
    let path = root.join("UserData").join("player").join("direct input.json");
    let Ok(raw) = std::fs::read(&path) else { return Vec::new() };
    match serde_json::from_slice::<Value>(&raw) {
        Ok(v) => ffb_items(&v),
        Err(_) => Vec::new(),
    }
}

/// Points du diagnostic tirés des fichiers du jeu (lecture seule).
pub fn game_file_items(root: &Path) -> Vec<DiagItem> {
    let mut out = Vec::new();
    let settings = settings_json(root);
    out.extend(replay_item(settings.as_ref()));
    out.extend(log_items(root));
    out.extend(direct_input_items(root));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // Lignes recopiées de vrais journaux du jeu (chemins raccourcis).
    const CRASH_GPU: &str = "\
   3.31s ContentInteg  165: Content integrity: checked 392 install files, 0 failed, 70.5 ms
 306.86s OcclusionSys  176: [DX11 ERROR] Device removed. Reason: 0x887A0005
 306.86s OcclusionSys  176: FATAL!!!
 306.86s ELSLog.cpp    126: [ELS] Fatal Error 11
 307.31s main.cpp      426: onFatalError 11
 309.82s ELSLog.cpp    126: [ELS] Crash submitted to bugsplat";

    const FFB: &str = "\
  24.42s hwinput.cpp  2027: Failed to read steering wheel range from driver. Using configured maximum steering wheel angle of 900 degrees.
  24.42s hwinput.cpp  2586: Steering not configured on P2000 Haptic-2551E35938BECCC4, not enabling force feedback effects.
  26.17s hwinput.cpp  2586: Steering not configured on P2000 Haptic-2551E35938BECCC4, not enabling force feedback effects.
 119.03s hwinput.cpp  3236: Force feedback strength safety reduction engaged at 0.396434% due to slow physics ticks (1.585738Hz).
 409.79s hwinput.cpp  3236: Force feedback strength safety reduction engaged at 70.432457% due to slow physics ticks (281.729828Hz).
 410.00s hwinput.cpp  3242: Force feedback strength safety reduction disengaged.
 417.12s hwinput.cpp  3236: Force feedback strength safety reduction engaged at 74.521759% due to slow physics ticks (298.087036Hz).
 432.32s hwinput.cpp  3236: Force feedback strength safety reduction engaged at 68.359245% due to slow physics ticks (273.436981Hz). ";

    const DEVICES: &str = "\
 167.71s hwinput.cpp  2704: Failed to reacquire controller device Leoxz XGTU Dongle with error 0x80040209
 167.75s ELSLog.cpp    126: [ELS] An input device went missing from the system: \\\\?\\HID#VID_2AFD&PID_2A8E&MI_00#8&6d8e70c&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}
 170.00s hwinput.cpp  2700: Detected GetDeviceState() returned error 0x8007001e on SIMAGIC Alpha EVO Wheelbase, we will occasionally attempt to reacquire it ...
 528.25s hwinput.cpp  1591: Gamepad disconnected
  82.18s main.cpp      271: Out of memory - we recommend your Windows Page File is set to at least 32GB. You can also try decreasing opponent detail.
  84.18s main.cpp      271: Out of memory - we recommend your Windows Page File is set to at least 32GB. You can also try decreasing opponent detail.";

    const INTEGRITY: &str = "\
   3.31s ContentInteg  160: Content integrity: D:\\Games\\Le Mans Ultimate\\core/shared/bop.mas is missing or modified
   3.31s ContentInteg  160: Content integrity: D:\\Games\\Le Mans Ultimate\\core/shared/championship.mas is missing or modified
   3.37s ContentInteg  165: Content integrity: checked 392 install files, 2 failed, 70.5 ms
   3.37s ContentInteg  130: Closing for a damaged install (Steam will verify it on the next launch): Content file core/shared/bop.mas is missing, invalid or damaged.";

    // Bruit présent dans toutes les séances : ne doit rien signaler.
    const NOISE: &str = "\
   9.10s Masfile.cpp  612: Error opening MAS file layoutspaelms.mas
   9.20s Texture.cpp   88: Failed to find RAINDROPMAP / RAINDROPMAP in mas files.
   9.30s Cube.cpp      40: Cube error: Could not find actor VEHICLE
   9.40s hwinput.cpp  1527: Resetting gamepad
   9.50s hwinput.cpp  6977: Setting steering wheel range to 360 degrees.
   9.60s hwinput.cpp  3242: Force feedback strength safety reduction disengaged.";

    #[test]
    fn crash_and_gpu() {
        let r = analyze_trace(CRASH_GPU);
        assert_eq!(r.fatal.as_deref(), Some("11"));
        assert_eq!(r.gpu_removed.as_deref(), Some("0x887A0005"));
        assert!(r.integrity.is_empty() && !r.damaged_install);
        let ids: Vec<_> = trace_items(&r, "trace_x.txt").iter().map(|i| i.id).collect();
        assert_eq!(ids, ["log_crash", "log_gpu_removed"]);
    }

    #[test]
    fn ffb_safety_ignores_loading_and_counts_real_drops() {
        let r = analyze_trace(FFB);
        let (n, pct, hz) = r.ffb_safety.unwrap();
        assert_eq!(n, 3, "la réduction à 1.6 Hz (chargement) est ignorée");
        assert!((pct - 68.359).abs() < 0.01 && (hz - 273.43).abs() < 0.01);
        assert_eq!(r.ffb_not_configured, ["P2000 Haptic"]);
        assert_eq!(r.wheel_range_unread, Some(900));
        let items = trace_items(&r, "t");
        let safety = items.iter().find(|i| i.id == "log_ffb_safety").unwrap();
        assert_eq!(safety.status, "warn");
        assert_eq!(safety.detail, "3× · 68% · 273 Hz");
        assert_eq!(items.iter().find(|i| i.id == "log_ffb_not_configured").unwrap().status, "info");
    }

    #[test]
    fn lost_devices_and_memory() {
        let r = analyze_trace(DEVICES);
        assert_eq!(r.devices_lost, ["Leoxz XGTU Dongle", "VID_2AFD&PID_2A8E", "SIMAGIC Alpha EVO Wheelbase"]);
        assert_eq!(r.out_of_memory, Some(("32GB".to_string(), 2)));
        assert!(r.fatal.is_none(), "« Gamepad disconnected » n'est pas un problème");
    }

    #[test]
    fn integrity_and_damaged_install() {
        let r = analyze_trace(INTEGRITY);
        assert_eq!(r.integrity, ["bop.mas", "championship.mas"]);
        assert!(r.damaged_install);
        let it = trace_items(&r, "t");
        assert_eq!(it[0].id, "log_integrity");
        assert_eq!(it[0].detail, "bop.mas, championship.mas");
    }

    #[test]
    fn noise_gives_clean_log() {
        let r = analyze_trace(NOISE);
        assert_eq!(r, TraceReport::default());
        let it = trace_items(&r, "trace_2026.txt");
        assert_eq!((it[0].id, it[0].status, it[0].detail.as_str()), ("game_log", "ok", "trace_2026.txt"));
    }

    #[test]
    fn device_label_strips_instance_suffix() {
        assert_eq!(device_label("P2000 Haptic-2551E35938BECCC4"), "P2000 Haptic");
        assert_eq!(device_label("SRP-GT/GTI/F1-AF2BAF558C66CEF1"), "SRP-GT/GTI/F1");
        assert_eq!(device_label("PXN-CB1       -8A523598119BD351"), "PXN-CB1");
        assert_eq!(device_label("DS-8X Shifter"), "DS-8X Shifter");
    }

    #[test]
    fn bounded_read_keeps_head_and_tail() {
        let dir = std::env::temp_dir().join(format!("lmu_game_diag_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("trace_big.txt");
        let filler = "   1.00s Cube.cpp      40: Cube error: Could not find actor VEHICLE\n".repeat(90_000);
        let text = format!(
            "   1.00s ContentInteg  160: Content integrity: C:\\x/bop.mas is missing or modified\n{filler}   9.00s ELSLog.cpp    126: [ELS] Fatal Error 11\n"
        );
        std::fs::write(&p, &text).unwrap();
        assert!(text.len() as u64 > TAIL_BYTES + HEAD_BYTES);
        let r = analyze_trace(&read_bounded(&p).unwrap());
        assert_eq!(r.integrity, ["bop.mas"]);
        assert_eq!(r.fatal.as_deref(), Some("11"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn di(steer: &str, ffb: Value) -> Value {
        json!({
            "Devices": {
                "SIMAGIC Alpha EVO Wheelbase-A32AF14E81429629": { "instance name": "SIMAGIC Alpha EVO Wheelbase", "Force Feedback": ffb },
                "P2000 Haptic-2551E35938BECCC4": { "instance name": "P2000 Haptic", "Force Feedback": { "Enabled": true, "Steering effects strength": 10000.0 } }
            },
            "Input": {
                "Steer Left": { "device": steer, "id": 1 },
                "Steer Right": { "device": steer, "id": 0 },
                "Throttle": { "device": "P2000 Haptic-2551E35938BECCC4", "id": 4 }
            }
        })
    }

    const BASE: &str = "SIMAGIC Alpha EVO Wheelbase-A32AF14E81429629";

    #[test]
    fn ffb_ok_on_steering_device_only() {
        let it = ffb_items(&di(BASE, json!({ "Enabled": true, "Invert Force Feedback": false, "Steering effects strength": 7500.0, "Steering torque minimum": 0.0 })));
        assert_eq!(it.len(), 1, "le pédalier (FFB activé par défaut, sans direction) n'est pas signalé");
        assert_eq!((it[0].id, it[0].status, it[0].detail.as_str()), ("ffb_device", "ok", "SIMAGIC Alpha EVO Wheelbase · 75%"));
    }

    #[test]
    fn ffb_problems() {
        let off = ffb_items(&di(BASE, json!({ "Enabled": false, "Steering effects strength": 7500.0 })));
        assert_eq!((off[0].id, off[0].status), ("ffb_disabled", "error"));
        let weird = ffb_items(&di(BASE, json!({ "Enabled": true, "Invert Force Feedback": true, "Steering effects strength": 1000.0, "Steering torque minimum": 0.25 })));
        let ids: Vec<_> = weird.iter().map(|i| i.id).collect();
        assert_eq!(ids, ["ffb_inverted", "ffb_strength_low", "ffb_min_torque"]);
        assert_eq!(weird[1].detail, "SIMAGIC Alpha EVO Wheelbase · 10%");
        let none = ffb_items(&di("", json!({ "Enabled": true })));
        assert_eq!((none[0].id, none[0].status), ("ffb_no_steering", "warn"));
        assert!(ffb_items(&json!({})).is_empty(), "fichier sans périphériques : rien");
    }

    #[test]
    fn replay_setting_states() {
        let on = json!({ "Game Options": { "Record Replays": true, "Save All Replay Sessions": true, "Number Track Replays": 5 } });
        let it = replay_item(Some(&on)).unwrap();
        assert_eq!((it.status, it.detail.as_str()), ("ok", "Record Replays=1 · Save All Replay Sessions=1 · Number Track Replays=5"));
        let partial = json!({ "Game Options": { "Record Replays": true, "Save All Replay Sessions": false } });
        assert_eq!(replay_item(Some(&partial)).unwrap().status, "warn");
        let off = json!({ "Game Options": { "Record Replays": false } });
        assert_eq!(replay_item(Some(&off)).unwrap().status, "info");
        assert!(replay_item(None).is_none());
    }
}

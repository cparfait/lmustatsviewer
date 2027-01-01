//! Synthèse vocale neuronale **hors-ligne** via Piper (binaire + modèles `.onnx`
//! bundlés en ressources). Renvoie un WAV encodé base64 au frontend, qui le
//! décode dans Web Audio (ce qui permet aussi d'appliquer un vrai filtre radio).
//!
//! Aucune dépendance externe : lancement par `std::process::Command`, encodage
//! base64 maison. Si le binaire ou le modèle est absent, le frontend bascule sur
//! la synthèse vocale du navigateur (repli).
//!
//! **Worker persistant** : relancer `piper.exe` à chaque phrase recharge le modèle
//! ONNX (~0,5 s). On garde donc UN processus Piper vivant en mode `--json-input`
//! (une requête = une ligne JSON sur stdin, Piper répond par le chemin du WAV
//! écrit sur stdout), ce qui ramène une phrase à ~0,15-0,2 s. En cas de souci
//! (délai dépassé, tube cassé, processus mort), le worker est tué et la requête
//! repasse par le lancement ponctuel historique (`synthesize_one_shot`).
//!
//! **Cache disque** des phrases fixes, par voix (`<cache>/tts_piper/<voix>/<clé>.wav`) :
//! une phrase déjà générée est relue sans Piper, donc sans attendre le chargement du
//! modèle. La clé (locuteur, vitesse, langue, texte) est calculée par le frontend.

use crate::error::{AppError, AppResult};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::Manager;

#[cfg(target_os = "windows")]
const PIPER_EXE: &str = "piper.exe";
#[cfg(not(target_os = "windows"))]
const PIPER_EXE: &str = "piper";

/// `CREATE_NO_WINDOW` : Piper est une application **console**. Sans ce drapeau,
/// Windows ouvre une fenêtre noire à chaque synthèse — invisible sur le bureau,
/// mais désastreuse en jeu : elle prend le focus et fait saccader LMU en plein
/// écran. `BELOW_NORMAL_PRIORITY_CLASS` : priorité de départ, celle des phrases préparées
/// d'avance ; une phrase à dire passe devant (cf. `proc_ctl::raise`).
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;

/// Cœurs logiques laissés à Piper (au-delà de 4 cœurs sur la machine) : la
/// synthèse d'une phrase n'en a pas besoin de plus, et onnxruntime en prend
/// sinon autant qu'il y a de cœurs — en concurrence directe avec le jeu.
const PIPER_CORES: u32 = 2;

/// Masque d'affinité à donner à Piper : les `n` cœurs les plus hauts du masque
/// du processus (les jeux chargent d'abord les premiers). Petite machine
/// (≤ 2 × n cœurs) : masque inchangé.
fn capped_affinity(system: usize, n: u32) -> usize {
    if system.count_ones() <= 2 * n {
        return system;
    }
    let mut out = 0usize;
    let mut left = n;
    for bit in (0..usize::BITS).rev() {
        if left == 0 {
            break;
        }
        if system & (1usize << bit) != 0 {
            out |= 1usize << bit;
            left -= 1;
        }
    }
    out
}

/// Réglages du processus Piper (Windows) : cœurs bornés, priorité adaptée.
#[cfg(target_os = "windows")]
mod proc_ctl {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Threading::{
        GetCurrentProcess, GetProcessAffinityMask, SetPriorityClass, SetProcessAffinityMask,
        ABOVE_NORMAL_PRIORITY_CLASS, BELOW_NORMAL_PRIORITY_CLASS,
    };

    fn handle(child: &std::process::Child) -> HANDLE {
        HANDLE(child.as_raw_handle())
    }

    /// Phrase à dire maintenant : au-dessus des programmes ordinaires, le temps de la
    /// synthèse. PC à 100 %, la même phrase prenait 13 à 26 s en priorité basse (donc jamais
    /// dite : toute une course muette, séance du 2026-12-31), 3 à 5 s en normale et 1,3 s ici,
    /// chargement du modèle compris ; puis 0,1 à 0,2 s par phrase, sur `PIPER_CORES` cœurs.
    pub fn raise(child: &std::process::Child, on: bool) {
        let class = if on { ABOVE_NORMAL_PRIORITY_CLASS } else { BELOW_NORMAL_PRIORITY_CLASS };
        unsafe {
            let _ = SetPriorityClass(handle(child), class);
        }
    }

    pub fn cap_cores(child: &std::process::Child, n: u32) {
        unsafe {
            let (mut proc_mask, mut sys_mask) = (0usize, 0usize);
            if GetProcessAffinityMask(GetCurrentProcess(), &mut proc_mask, &mut sys_mask).is_ok() {
                let mask = super::capped_affinity(proc_mask, n);
                if mask != 0 && mask != proc_mask {
                    let _ = SetProcessAffinityMask(handle(child), mask);
                }
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod proc_ctl {
    pub fn raise(_child: &std::process::Child, _on: bool) {}
    pub fn cap_cores(_child: &std::process::Child, _n: u32) {}
}

/// Phrases à dire qui attendent Piper : une phrase préparée d'avance, en cours en priorité
/// basse, est alors accélérée pour leur laisser la place.
static TO_SAY: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Compte une phrase à dire tant qu'il existe.
struct ToSay;
impl ToSay {
    fn new() -> Self {
        TO_SAY.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        ToSay
    }
}
impl Drop for ToSay {
    fn drop(&mut self) {
        TO_SAY.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Au-delà, une phrase préparée d'avance quitte la priorité basse : PC saturé, elle n'aurait
/// jamais fini dans le délai, et son échec tuait le processus chargé.
const PREP_PATIENCE: Duration = Duration::from_secs(2);

/// Faut-il accélérer une phrase préparée d'avance qui tourne depuis `running` ?
fn hurry_prep(running: Duration, to_say: u32) -> bool {
    to_say > 0 || running >= PREP_PATIENCE
}

/// Voix Piper installée (exposée au frontend pour le sélecteur).
#[derive(serde::Serialize)]
pub struct PiperVoice {
    /// Identifiant = nom de fichier sans extension (ex. « fr », « fr_FR-siwis-medium »).
    pub id: String,
    /// Code langue 2 lettres (depuis les métadonnées `.onnx.json`).
    pub lang: String,
    /// Libellé lisible (dataset + qualité).
    pub label: String,
    /// Nombre de locuteurs du modèle (1 = mono ; > 1 = multi-locuteur, ex. UPMC).
    pub num_speakers: u32,
    /// Noms des locuteurs ordonnés par id (vide si mono ou si non nommés).
    pub speakers: Vec<String>,
}

/// Dossiers `tts` candidats : voix téléchargées à la demande (app data,
/// prioritaires), puis ressources bundlées (prod), puis dossier source (dev).
fn tts_bases(app: &tauri::AppHandle) -> Vec<std::path::PathBuf> {
    let mut v = Vec::new();
    if let Ok(data) = app.path().app_data_dir() {
        v.push(data.join("tts"));
    }
    if let Ok(res) = app.path().resource_dir() {
        v.push(res.join("tts"));
    }
    v.push(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("tts"),
    );
    v
}

/// Binaire Piper (premier dossier qui le contient).
fn piper_exe(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    tts_bases(app)
        .into_iter()
        .map(|b| b.join("piper").join(PIPER_EXE))
        .find(|p| p.exists())
}

fn stem(p: &std::path::Path) -> String {
    p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default()
}

/// Tous les modèles `.onnx` installés (dédupliqués par nom de fichier).
/// `pub(crate)` : réutilisé par `assets.rs` pour l'état « installée » du catalogue.
pub(crate) fn voice_files(app: &tauri::AppHandle) -> Vec<std::path::PathBuf> {
    let mut out: Vec<std::path::PathBuf> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for base in tts_bases(app) {
        if let Ok(rd) = std::fs::read_dir(base.join("voices")) {
            for e in rd.flatten() {
                let p = e.path();
                if p.extension().and_then(|x| x.to_str()) == Some("onnx") {
                    let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                    if seen.insert(name) {
                        out.push(p);
                    }
                }
            }
        }
    }
    out
}

/// (langue 2 lettres, libellé, nb de locuteurs, noms des locuteurs) depuis
/// `<model>.onnx.json` si lisible.
fn read_meta(onnx: &std::path::Path, id: &str) -> (String, String, u32, Vec<String>) {
    let json = std::path::PathBuf::from(format!("{}.json", onnx.to_string_lossy()));
    let fallback = id.get(0..2).unwrap_or("en").to_lowercase();
    if let Ok(txt) = std::fs::read_to_string(&json) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&txt) {
            let lang = v["language"]["code"]
                .as_str()
                .and_then(|c| c.get(0..2))
                .map(|c| c.to_lowercase())
                .unwrap_or_else(|| fallback.clone());
            // Libellé = nom du dataset seul (la qualité « medium/low » n'apporte rien
            // à l'utilisateur ; l'`id` distingue déjà les voix d'une même langue).
            let label = v["dataset"].as_str().unwrap_or(id).to_string();
            let num_speakers = v["num_speakers"].as_u64().unwrap_or(1).max(1) as u32;
            // `speaker_id_map` : { "jessica": 0, "pierre": 1 } → vec ordonné par id.
            let mut speakers = vec![String::new(); num_speakers as usize];
            if let Some(map) = v["speaker_id_map"].as_object() {
                for (name, id_val) in map {
                    if let Some(idx) = id_val.as_u64() {
                        if (idx as usize) < speakers.len() {
                            speakers[idx as usize] = name.clone();
                        }
                    }
                }
            }
            // Si aucun nom n'a été trouvé, on renvoie une liste vide (mono / non nommé).
            if speakers.iter().all(|s| s.is_empty()) {
                speakers.clear();
            }
            return (lang, label, num_speakers, speakers);
        }
    }
    (fallback, id.to_string(), 1, Vec::new())
}

/// Résout le modèle `.onnx` pour (langue, voix optionnelle). Seules les voix du catalogue
/// (`assets::TTS_VOICES`, D-58) sont lues : une voix Piper d'origine restée sur le disque
/// n'est jamais prise.
fn resolve_model(
    app: &tauri::AppHandle,
    lang: &str,
    voice_id: Option<&str>,
) -> Option<std::path::PathBuf> {
    let code = lang.get(0..2).unwrap_or("en").to_lowercase();
    pick_voice(&voice_files(app), &code, voice_id)
}

/// Voix demandée si elle est au catalogue pour cette langue et installée, sinon la voix de
/// la langue (Nina choisie mais pas encore téléchargée : Derek parle en attendant, D-60).
fn pick_voice(
    files: &[std::path::PathBuf],
    code: &str,
    voice_id: Option<&str>,
) -> Option<std::path::PathBuf> {
    let find = |id: &str| files.iter().find(|p| stem(p) == id).cloned();
    voice_id
        .filter(|id| super::assets::is_catalog_voice(id, code))
        .and_then(find)
        .or_else(|| find(super::assets::default_voice_id(code)))
}

/// Liste les voix Piper installées (pour le sélecteur de la Config).
#[tauri::command]
pub fn tts_list_voices(app: tauri::AppHandle) -> Vec<PiperVoice> {
    voice_files(&app)
        .iter()
        .map(|p| {
            let id = stem(p);
            let (lang, label, num_speakers, speakers) = read_meta(p, &id);
            PiperVoice { id, lang, label, num_speakers, speakers }
        })
        .collect()
}

/// Vrai si Piper + un modèle pour la langue sont disponibles (repli/UI).
#[tauri::command]
pub fn tts_available(app: tauri::AppHandle, lang: String) -> bool {
    piper_exe(&app).is_some() && resolve_model(&app, &lang, None).is_some()
}

/// Paramètres résolus d'une synthèse (communs au worker et au lancement ponctuel).
struct SynthParams {
    exe: PathBuf,
    model: PathBuf,
    /// `length_scale` déjà formaté (`{:.3}`) : sert d'argument ET de clé du worker.
    length_scale: String,
    /// Locuteur effectif — `Some` UNIQUEMENT pour un modèle multi-locuteur.
    speaker: Option<u32>,
    /// Dossier de travail de Piper (espeak-ng-data + onnxruntime.dll).
    work_dir: PathBuf,
    /// Cache applicatif (WAV temporaires).
    cache: PathBuf,
}

/// Résout binaire, modèle, vitesse et locuteur pour une requête du frontend.
fn prepare(
    app: &tauri::AppHandle,
    lang: &str,
    voice_id: Option<&str>,
    rate: Option<f32>,
    speaker_id: Option<u32>,
) -> AppResult<SynthParams> {
    let exe = piper_exe(app)
        .ok_or_else(|| AppError::NotFound("Binaire Piper introuvable".into()))?;
    let model = resolve_model(app, lang, voice_id)
        .ok_or_else(|| AppError::NotFound("Modèle de voix Piper introuvable".into()))?;

    let cache = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?;
    std::fs::create_dir_all(&cache)?;

    let length_scale = rate.filter(|r| *r > 0.0).map(|r| 1.0 / r).unwrap_or(1.0);
    let work_dir = exe.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| cache.clone());

    // Sélection du locuteur — UNIQUEMENT pour un modèle multi-locuteur (ex. MLS).
    // Sur un modèle mono-locuteur, passer un locuteur ferait échouer Piper (vérifié :
    // en mode JSON, le processus meurt sans répondre), donc on ignore tout réglage
    // résiduel (robuste si l'utilisateur change de voix).
    // Multi-locuteur : on envoie TOUJOURS un locuteur explicite (0 = défaut Piper) —
    // le frontend omet `speakerId` pour 0, et un worker persistant ne doit pas
    // conserver le locuteur de la requête précédente.
    let num_speakers = read_meta(&model, "").2;
    let speaker = if num_speakers > 1 {
        Some(speaker_id.unwrap_or(0).min(num_speakers - 1))
    } else {
        None
    };

    Ok(SynthParams {
        exe,
        model,
        length_scale: format!("{length_scale:.3}"),
        speaker,
        work_dir,
        cache,
    })
}

/// Commande Piper de base : modèle, vitesse, dossier de travail, pas de fenêtre
/// console + priorité basse (cf. constantes plus haut).
fn piper_command(p: &SynthParams) -> Command {
    let mut cmd = Command::new(&p.exe);
    cmd.arg("--model")
        .arg(&p.model)
        .arg("--length_scale")
        .arg(&p.length_scale)
        .current_dir(&p.work_dir) // pour trouver espeak-ng-data + onnxruntime.dll
        // piper1-gpl : autant de fils de calcul que de cœurs laissés par `cap_cores`
        // (plus de fils que de cœurs le ralentit nettement). Ignoré par l'ancien exe.
        .env("PIPER_INTRA_OP_THREADS", PIPER_CORES.to_string());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS);
    }
    cmd
}

/// Lancement **ponctuel** : un processus Piper par phrase (recharge le modèle à chaque
/// fois). Repli quand le worker persistant échoue. Le son est lu sur la sortie standard
/// (`--output_file -`, un WAV) et non dans un fichier : un antivirus qui empêche Piper
/// d'écrire hors de son dossier (vu sur le PC de dev le 2026-12-11) ne le coupe donc plus.
fn synthesize_one_shot(p: &SynthParams, text: &str, prep: bool) -> AppResult<Vec<u8>> {
    let mut cmd = piper_command(p);
    // L'ancien piper.exe (2023) abîme un WAV sur la sortie standard (mode texte de
    // Windows) : il garde `--output_raw`, que le moteur piper1-gpl n'a plus.
    let piper1 = is_piper1(&p.exe);
    if piper1 {
        cmd.arg("--output_file").arg("-");
    } else {
        cmd.arg("--output_raw");
    }
    if let Some(sid) = p.speaker {
        cmd.arg("--speaker").arg(sid.to_string());
    }

    let child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    proc_ctl::cap_cores(&child, PIPER_CORES);
    if !prep {
        proc_ctl::raise(&child, true);
    }

    let (ok, audio) = output_within(child, text.as_bytes().to_vec(), request_timeout(text) + ONE_SHOT_LOAD)?;
    if !ok || audio.is_empty() {
        return Err(AppError::Internal("échec de la synthèse Piper".into()));
    }
    if piper1 {
        wav_to_pcm16(&audio).ok_or_else(|| AppError::Internal("WAV Piper illisible".into()))
    } else {
        Ok(pcm16_to_wav(&audio, sample_rate(&p.model)))
    }
}

/// Temps laissé en plus à un lancement ponctuel : il recharge le modèle à chaque phrase,
/// sur un PC parfois très chargé par le jeu.
const ONE_SHOT_LOAD: Duration = Duration::from_secs(20);

/// Envoie `input` au processus, puis lit toute sa sortie standard, en `limit` au plus :
/// au-delà il est arrêté. Un Piper figé bloquait sinon l'appel, donc la voix, pour toujours.
/// Rend `true` si le processus s'est terminé sans erreur.
fn output_within(mut child: Child, input: Vec<u8>, limit: Duration) -> AppResult<(bool, Vec<u8>)> {
    use std::io::Read;
    let end = Instant::now() + limit;
    if let Some(mut stdin) = child.stdin.take() {
        // À part : un processus qui ne lit pas son entrée bloquerait l'écriture.
        std::thread::spawn(move || {
            let _ = stdin.write_all(&input);
        }); // fin du thread → ferme stdin → Piper démarre la synthèse
    }
    let (tx, rx) = mpsc::channel();
    if let Some(mut stdout) = child.stdout.take() {
        std::thread::spawn(move || {
            let mut out = Vec::new();
            let _ = tx.send(stdout.read_to_end(&mut out).map(|_| out));
        });
    } else {
        drop(tx);
    }
    let read = rx.recv_timeout(limit);
    // Sortie fermée : la fin du processus suit aussitôt.
    let end = end.max(Instant::now() + Duration::from_secs(1));
    if let Ok(out) = read {
        while Instant::now() < end {
            if let Some(status) = child.try_wait()? {
                return Ok((status.success(), out?));
            }
            std::thread::sleep(Duration::from_millis(5));
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    Err(AppError::Internal("synthèse Piper trop longue : processus arrêté".into()))
}

/// Moteur piper1-gpl (D-54), reconnu à sa bibliothèque `piper.dll` à côté de l'exe.
fn is_piper1(exe: &Path) -> bool {
    exe.parent().is_some_and(|d| d.join("piper.dll").is_file())
}

/// Fréquence d'échantillonnage du modèle (`audio.sample_rate` du `.onnx.json`, 22 050 Hz sinon).
fn sample_rate(onnx: &Path) -> u32 {
    let json = PathBuf::from(format!("{}.json", onnx.to_string_lossy()));
    std::fs::read_to_string(json)
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v["audio"]["sample_rate"].as_u64())
        .map(|r| r as u32)
        .unwrap_or(22_050)
}

/// WAV de Piper → WAV PCM 16 bits mono, le format qu'attend le reste de l'app (cache,
/// recollage, filtre radio). Le moteur piper1-gpl (D-54) écrit des flottants 32 bits,
/// et sur la sortie standard un en-tête « flux » sans tailles : la partie `data` court
/// alors jusqu'à la fin. Un WAV déjà en 16 bits est réécrit tel quel. `None` = illisible.
fn wav_to_pcm16(bytes: &[u8]) -> Option<Vec<u8>> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return None;
    }
    let u16_at = |i: usize| u16::from_le_bytes([bytes[i], bytes[i + 1]]);
    let u32_at = |i: usize| u32::from_le_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]);
    let (mut format, mut bits, mut rate) = (0u16, 0u16, 0u32);
    let mut i = 12;
    while i + 8 <= bytes.len() {
        let size = u32_at(i + 4) as usize;
        let body = i + 8;
        if &bytes[i..i + 4] == b"fmt " && body + 16 <= bytes.len() {
            format = u16_at(body);
            rate = u32_at(body + 4);
            bits = u16_at(body + 14);
        } else if &bytes[i..i + 4] == b"data" {
            let end = body.saturating_add(size).min(bytes.len());
            let data = &bytes[body..end];
            return match (format, bits) {
                (1, 16) => Some(pcm16_to_wav(data, rate)),
                (3, 32) => {
                    let pcm: Vec<u8> = data
                        .chunks_exact(4)
                        .flat_map(|c| {
                            let v = f32::from_le_bytes([c[0], c[1], c[2], c[3]]).clamp(-1.0, 1.0);
                            ((v * 32_767.0).round() as i16).to_le_bytes()
                        })
                        .collect();
                    Some(pcm16_to_wav(&pcm, rate))
                }
                _ => None,
            };
        }
        i = body.saturating_add(size + (size & 1));
    }
    None
}

/// En-tête WAV (PCM 16 bits mono) autour du son brut de Piper.
fn pcm16_to_wav(pcm: &[u8], rate: u32) -> Vec<u8> {
    let len = (pcm.len() & !1) as u32;
    let mut w = Vec::with_capacity(44 + len as usize);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + len).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes()); // PCM
    w.extend_from_slice(&1u16.to_le_bytes()); // mono
    w.extend_from_slice(&rate.to_le_bytes());
    w.extend_from_slice(&(rate * 2).to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&len.to_le_bytes());
    w.extend_from_slice(&pcm[..len as usize]);
    w
}

/// Où le worker écrit ses WAV. Sur le PC de dev (2026-12-09 → 11, cause non trouvée),
/// le `piper.exe` du projet annonce ses WAV sans pouvoir les écrire hors du dossier du
/// projet. Paliers, pour la séance :
/// - `OUT_CACHE` : `<app_cache_dir>/tts_worker` (normal) ;
/// - `OUT_EXE_DIR` : `<dossier de piper.exe>/tts_worker`, seul endroit où il écrit alors ;
/// - `OUT_NONE` : plus de worker, chaque phrase passe par `synthesize_one_shot`
///   (sortie standard, ~0,5 s de plus) — p. ex. installation dans Program Files.
static WORKER_OUT: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(OUT_CACHE);
const OUT_CACHE: u8 = 0;
const OUT_EXE_DIR: u8 = 1;
const OUT_NONE: u8 = 2;

fn worker_out() -> u8 {
    WORKER_OUT.load(std::sync::atomic::Ordering::Relaxed)
}

/// Dossier de sortie du worker pour le palier en cours (`None` = pas de worker).
fn worker_out_dir(p: &SynthParams) -> Option<PathBuf> {
    match worker_out() {
        OUT_CACHE => Some(p.cache.join("tts_worker")),
        OUT_EXE_DIR => p.exe.parent().map(|d| d.join("tts_worker")),
        _ => None,
    }
}
const NOT_WRITTEN: &str = "WAV annoncé mais jamais écrit";

// ── Worker Piper persistant ──────────────────────────────────────────────────

/// Processus Piper vivant en mode `--json-input`. Un seul à la fois (cf. `WORKER`) :
/// il est remplacé dès que la clé (binaire, modèle, vitesse) change. Le locuteur,
/// lui, passe dans chaque ligne JSON (`speaker_id`) → pas besoin de relancer.
struct PiperWorker {
    exe: PathBuf,
    model: PathBuf,
    length_scale: String,
    child: Child,
    stdin: ChildStdin,
    /// Lignes de stdout (chemins des WAV), relayées par le thread lecteur.
    /// Déconnecté = stdout fermé = processus mort.
    lines: Receiver<String>,
    /// `--output_dir` du worker (`<app_cache_dir>/tts_worker`).
    out_dir: PathBuf,
    /// Dernière phrase demandée (`release_idle_worker`).
    last_used: Instant,
}

impl PiperWorker {
    fn matches(&self, p: &SynthParams) -> bool {
        self.exe == p.exe && self.model == p.model && self.length_scale == p.length_scale
    }

    fn is_alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }
}

impl Drop for PiperWorker {
    fn drop(&mut self) {
        // Tuer explicitement : fermer stdin suffirait à terminer Piper proprement,
        // mais pas s'il est bloqué en pleine synthèse.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Worker unique, protégé par un `Mutex` qui sérialise aussi les requêtes (Piper
/// traite les lignes une par une ; deux appels simultanés mélangeraient les réponses).
/// Note : un `static` n'est jamais détruit à la fermeture de l'app, mais l'extrémité
/// écriture de stdin disparaît avec notre processus → Piper lit EOF et s'arrête seul.
static WORKER: OnceLock<Mutex<Option<PiperWorker>>> = OnceLock::new();

fn worker_slot() -> &'static Mutex<Option<PiperWorker>> {
    WORKER.get_or_init(|| Mutex::new(None))
}

/// Arrête le worker s'il a chargé cette voix (avant sa suppression : il ne doit ni
/// bloquer l'effacement du fichier, ni survivre à une voix effacée).
pub(crate) fn release_worker(voice_id: &str) {
    let mut slot = worker_slot().lock().unwrap_or_else(|e| e.into_inner());
    if slot.as_ref().is_some_and(|w| stem(&w.model) == voice_id) {
        *slot = None; // drop → kill
    }
}

/// Arrête le worker sans phrase depuis `idle` (D-134) ; la phrase suivante le relance. Vrai
/// s'il a été arrêté. Une synthèse en cours garde le verrou : on n'attend pas.
pub(crate) fn release_idle_worker(idle: Duration) -> bool {
    let Ok(mut slot) = worker_slot().try_lock() else { return false };
    let rest = slot.as_ref().map(|w| w.last_used.elapsed());
    if !super::voice_idle::idle_enough(rest, idle) {
        return false;
    }
    *slot = None; // drop → kill
    true
}

/// Démarre un worker Piper pour `p` (chargement du modèle en arrière-plan côté Piper).
fn spawn_worker(p: &SynthParams) -> std::io::Result<PiperWorker> {
    let out_dir = worker_out_dir(p).ok_or_else(|| std::io::Error::other("worker Piper désactivé"))?;
    std::fs::create_dir_all(&out_dir)?;
    // Nettoyage des WAV orphelins (worker tué en cours de route, suppression ratée…).
    if let Ok(rd) = std::fs::read_dir(&out_dir) {
        for e in rd.flatten() {
            if e.path().extension().and_then(|x| x.to_str()) == Some("wav") {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }

    let mut cmd = piper_command(p);
    cmd.arg("--json-input").arg("--output_dir").arg(&out_dir);
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    proc_ctl::cap_cores(&child, PIPER_CORES);

    let (stdin, stdout) = match (child.stdin.take(), child.stdout.take()) {
        (Some(i), Some(o)) => (i, o),
        _ => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(std::io::Error::other("tubes Piper indisponibles"));
        }
    };

    // Thread lecteur dédié : relaie chaque ligne de stdout dans le canal. Il se
    // termine tout seul quand Piper meurt (EOF) ou que le worker est abandonné.
    let (tx, rx) = mpsc::channel::<String>();
    std::thread::Builder::new()
        .name("piper-stdout".into())
        .spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut buf = Vec::new();
            loop {
                buf.clear();
                match reader.read_until(b'\n', &mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        // Lossy : sous Windows, Piper écrit le chemin dans la page de
                        // code ANSI (cf. `resolve_output` pour les chemins accentués).
                        let line = String::from_utf8_lossy(&buf).trim().to_string();
                        if !line.is_empty() && tx.send(line).is_err() {
                            break;
                        }
                    }
                }
            }
        })?;

    Ok(PiperWorker {
        exe: p.exe.clone(),
        model: p.model.clone(),
        length_scale: p.length_scale.clone(),
        child,
        stdin,
        lines: rx,
        out_dir,
        last_used: Instant::now(),
    })
}

/// Délai max d'une requête : max(8 s, min(30 s, 3 s + 0,08 s × caractères)).
fn request_timeout(text: &str) -> Duration {
    let secs = (3.0 + 0.08 * text.chars().count() as f64).clamp(8.0, 30.0);
    Duration::from_secs_f64(secs)
}

/// Chemin du WAV annoncé par Piper. Si la ligne est illisible (chemin non-ASCII
/// réencodé en ANSI par Piper), on retombe sur `out_dir` + nom de fichier
/// (horodatage numérique, donc toujours ASCII).
fn resolve_output(line: &str, out_dir: &Path) -> Option<PathBuf> {
    let p = PathBuf::from(line);
    if p.extension().and_then(|x| x.to_str()) != Some("wav") {
        return None;
    }
    if p.is_file() {
        return Some(p);
    }
    let alt = out_dir.join(p.file_name()?);
    alt.is_file().then_some(alt)
}

/// Vrai si `bytes` est un WAV complet : Piper écrit l'en-tête RIFF avec la taille
/// finale, et annonce le chemin juste avant de fermer le fichier — on vérifie donc
/// que tout le contenu est bien sur disque avant de le lire.
fn wav_complete(bytes: &[u8]) -> bool {
    if bytes.len() < 44 || &bytes[0..4] != b"RIFF" {
        return false;
    }
    let riff = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]) as usize;
    riff + 8 == bytes.len()
}

/// Lit le WAV (en attendant brièvement qu'il soit complet), puis le supprime.
fn read_and_remove_wav(path: &Path) -> Option<Vec<u8>> {
    let deadline = Instant::now() + Duration::from_millis(500);
    let bytes = loop {
        if let Ok(b) = std::fs::read(path) {
            if wav_complete(&b) {
                break b;
            }
        }
        if Instant::now() >= deadline {
            let _ = std::fs::remove_file(path);
            return None;
        }
        std::thread::sleep(Duration::from_millis(5));
    };
    // Sous Windows, la suppression peut échouer si Piper n'a pas encore fermé le
    // fichier : quelques essais, sinon le nettoyage au prochain démarrage s'en charge.
    for _ in 0..10 {
        if std::fs::remove_file(path).is_ok() {
            break;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    Some(bytes)
}

/// Envoie une requête au worker et attend le WAV. `Err` = worker à jeter.
fn worker_request(w: &mut PiperWorker, text: &str, speaker: Option<u32>, prep: bool) -> Result<Vec<u8>, String> {
    // Une requête = une ligne : les sauts de ligne deviennent des espaces.
    let one_line: String = text
        .chars()
        .map(|c| if c == '\n' || c == '\r' { ' ' } else { c })
        .collect();
    let mut req = serde_json::json!({ "text": one_line });
    if let Some(sid) = speaker {
        req["speaker_id"] = serde_json::json!(sid);
    }
    let mut line = serde_json::to_string(&req).map_err(|e| e.to_string())?;
    line.push('\n');
    w.stdin
        .write_all(line.as_bytes())
        .and_then(|_| w.stdin.flush())
        .map_err(|e| format!("écriture stdin : {e}"))?;

    let asked = Instant::now();
    let deadline = asked + request_timeout(text);
    let mut waiting_low = prep;
    loop {
        if waiting_low && hurry_prep(asked.elapsed(), TO_SAY.load(std::sync::atomic::Ordering::SeqCst)) {
            proc_ctl::raise(&w.child, true);
            waiting_low = false;
        }
        let left = deadline.saturating_duration_since(Instant::now());
        // En priorité basse, on revient voir souvent si une phrase à dire attend.
        let step = if waiting_low { left.min(Duration::from_millis(50)) } else { left };
        match w.lines.recv_timeout(step) {
            Err(RecvTimeoutError::Timeout) if step < left => continue,
            Ok(l) => {
                // Toute ligne qui n'est pas un chemin de WAV existant est ignorée.
                if let Some(path) = resolve_output(&l, &w.out_dir) {
                    return read_and_remove_wav(&path)
                        .and_then(|b| wav_to_pcm16(&b))
                        .ok_or_else(|| "WAV incomplet".to_string());
                }
                // Chemin de WAV annoncé mais absent : on lui laisse 500 ms, pas tout le délai.
                if l.to_ascii_lowercase().ends_with(".wav") {
                    let until = Instant::now() + Duration::from_millis(500);
                    while Instant::now() < until {
                        std::thread::sleep(Duration::from_millis(20));
                        if let Some(path) = resolve_output(&l, &w.out_dir) {
                            return read_and_remove_wav(&path)
                                .and_then(|b| wav_to_pcm16(&b))
                                .ok_or_else(|| "WAV incomplet".to_string());
                        }
                    }
                    return Err(NOT_WRITTEN.into());
                }
            }
            Err(RecvTimeoutError::Timeout) => return Err("délai dépassé".into()),
            Err(RecvTimeoutError::Disconnected) => return Err("processus Piper terminé".into()),
        }
    }
}

/// Synthèse via le worker persistant (démarré/remplacé si besoin). `None` = échec :
/// le worker a été tué et l'appelant doit repasser par `synthesize_one_shot`.
fn synthesize_with_worker(p: &SynthParams, text: &str, prep: bool) -> Option<Vec<u8>> {
    if worker_out() == OUT_NONE {
        return None;
    }
    let mut slot = worker_slot().lock().unwrap_or_else(|e| e.into_inner());
    // Requêtes en attente du verrou pendant que la panne était constatée.
    if worker_out() == OUT_NONE {
        return None;
    }
    if let Some(w) = slot.as_mut() {
        if !w.matches(p) || !w.is_alive() || worker_out_dir(p).as_ref() != Some(&w.out_dir) {
            *slot = None; // drop → kill
        }
    }
    if slot.is_none() {
        match spawn_worker(p) {
            Ok(w) => *slot = Some(w),
            Err(e) => {
                if worker_out() == OUT_EXE_DIR {
                    // Dossier de Piper non inscriptible (Program Files…) : synthèse directe.
                    WORKER_OUT.store(OUT_NONE, std::sync::atomic::Ordering::Relaxed);
                }
                crate::app_warn!("Piper : démarrage du processus impossible ({e})");
                return None;
            }
        }
    }
    let w = slot.as_mut()?;
    if !prep {
        proc_ctl::raise(&w.child, true);
    }
    let res = worker_request(w, text, p.speaker, prep);
    w.last_used = Instant::now();
    proc_ctl::raise(&w.child, false);
    match res {
        Ok(bytes) => Some(bytes),
        Err(e) => {
            // Trace : sans elle, un Piper qui échoue en course ne laissait que la voix Windows.
            *slot = None; // drop → kill
            if e == NOT_WRITTEN && worker_out() == OUT_CACHE {
                WORKER_OUT.store(OUT_EXE_DIR, std::sync::atomic::Ordering::Relaxed);
                crate::app_warn!("Piper : {e} — le processus écrit désormais dans son propre dossier pour la séance");
                drop(slot);
                return synthesize_with_worker(p, text, prep); // une seule reprise : palier suivant
            }
            if e == NOT_WRITTEN {
                WORKER_OUT.store(OUT_NONE, std::sync::atomic::Ordering::Relaxed);
                crate::app_warn!("Piper : {e}, même dans son dossier — synthèse directe par la sortie standard pour la séance");
            } else {
                crate::app_warn!("Piper : {e} ({} caractères) — processus relancé", text.chars().count());
            }
            None
        }
    }
}

/// Dossier du cache disque d'une voix.
fn voice_cache_dir(cache_root: &Path, voice: &str) -> PathBuf {
    cache_root.join("tts_piper").join(voice)
}

/// Fichier d'une phrase, `None` si la clé n'est pas une empreinte (jamais de chemin arbitraire).
fn cached_wav(dir: &Path, key: &str) -> Option<PathBuf> {
    super::tts_cloud::valid_cache_key(key).then(|| dir.join(format!("{key}.wav")))
}

/// Écrit dans un fichier temporaire puis renomme : jamais de WAV à moitié écrit relu ensuite.
/// Best-effort : un cache non écrit coûte juste une synthèse la prochaine fois.
fn write_cached_wav(path: &Path, bytes: &[u8]) {
    if bytes.is_empty() {
        return;
    }
    let tmp = path.with_extension("tmp");
    let done = path
        .parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|_| std::fs::write(&tmp, bytes))
        .and_then(|_| std::fs::rename(&tmp, path));
    if done.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
}

/// Clés sans fichier dans le cache de cette voix (une clé invalide compte comme absente).
fn missing_wavs(dir: &Path, keys: Vec<String>) -> Vec<String> {
    keys.into_iter()
        .filter(|k| cached_wav(dir, k).is_none_or(|p| std::fs::metadata(p).map_or(true, |m| m.len() == 0)))
        .collect()
}

/// Oublie les phrases d'une voix supprimée, paquet téléchargé compris. Best-effort.
pub(crate) fn clear_voice_cache(app: &tauri::AppHandle, voice_id: &str) {
    if let Ok(root) = app.path().app_cache_dir() {
        let _ = std::fs::remove_dir_all(voice_cache_dir(&root, voice_id));
    }
    if let Ok(root) = piper_pack_root(app) {
        let _ = std::fs::remove_dir_all(root.join(voice_id));
    }
}

/// Paquets de phrases Piper téléchargés (`<données>/piper_pack/<voix>/<clé>.audio` +
/// `manifest.json`), produits par `scripts/piper-pack/` (docs/decisions/D-50). Pas dans le
/// cache : « vider le cache » ne les efface pas. Même clé que le cache (locuteur, vitesse,
/// langue, texte prononcé) : une autre vitesse ou un autre locuteur n'y trouve rien.
pub(crate) fn piper_pack_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .join("piper_pack"))
}

/// Fichier d'une phrase dans le paquet de la voix, s'il y est.
fn packed_audio(pack_dir: &Path, key: &str) -> Option<PathBuf> {
    super::tts_cloud::valid_cache_key(key)
        .then(|| pack_dir.join(format!("{key}.audio")))
        .filter(|p| std::fs::metadata(p).is_ok_and(|m| m.len() > 0))
}

/// Phrases absentes du cache disque de la voix qui parlerait (préparation : devis et reprise).
#[tauri::command(async)]
pub fn tts_piper_cache_missing(
    app: tauri::AppHandle,
    lang: String,
    voice_id: Option<String>,
    keys: Vec<String>,
) -> AppResult<Vec<String>> {
    let Some(model) = resolve_model(&app, &lang, voice_id.as_deref()) else {
        return Ok(keys);
    };
    let root = app.path().app_cache_dir().map_err(|e| AppError::Internal(e.to_string()))?;
    let voice = stem(&model);
    let missing = missing_wavs(&voice_cache_dir(&root, &voice), keys);
    // Une phrase du paquet téléchargé n'est pas à préparer.
    let pack = piper_pack_root(&app).map(|r| r.join(&voice)).ok();
    Ok(missing
        .into_iter()
        .filter(|k| pack.as_deref().and_then(|d| packed_audio(d, k)).is_none())
        .collect())
}

/// Synthétise `text` dans `lang` (voix `voice_id` optionnelle) → WAV base64.
/// `rate` (> 0) ajuste la vitesse : Piper `length_scale = 1/rate`.
/// `cache_key` (phrases fixes) : relue sur disque si elle y est, écrite sinon.
/// `async` : exécutée hors du thread principal (la synthèse ne fige plus l'UI).
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn tts_synthesize(
    app: tauri::AppHandle,
    text: String,
    lang: String,
    voice_id: Option<String>,
    rate: Option<f32>,
    speaker_id: Option<u32>,
    prep: Option<bool>,
    cache_key: Option<String>,
) -> AppResult<String> {
    let p = prepare(&app, &lang, voice_id.as_deref(), rate, speaker_id)?;
    let cached = cache_key
        .as_deref()
        .and_then(|k| cached_wav(&voice_cache_dir(&p.cache, &stem(&p.model)), k));
    if let Some(path) = &cached {
        if let Ok(bytes) = std::fs::read(path) {
            if !bytes.is_empty() {
                return Ok(base64_encode(&bytes));
            }
        }
    }
    // Paquet téléchargé (Opus) : le front décode n'importe quel format audio.
    if let Some(path) = cache_key.as_deref().and_then(|k| {
        let dir = piper_pack_root(&app).ok()?.join(stem(&p.model));
        packed_audio(&dir, k)
    }) {
        if let Ok(bytes) = std::fs::read(&path) {
            return Ok(base64_encode(&bytes));
        }
    }
    // Phrase préparée d'avance : priorité basse, le jeu d'abord. Sinon elle est à dire.
    let prep = prep.unwrap_or(false);
    let _to_say = (!prep).then(ToSay::new);
    // Texte vide : comportement historique (pas de requête JSON vide au worker).
    let bytes = if text.trim().is_empty() {
        synthesize_one_shot(&p, &text, prep)?
    } else {
        match synthesize_with_worker(&p, &text, prep) {
            Some(b) => b,
            None => synthesize_one_shot(&p, &text, prep).inspect_err(|e| crate::app_warn!("Piper (repli sans processus) : {e}"))?,
        }
    };
    if let Some(path) = &cached {
        write_cached_wav(path, &bytes);
    }
    Ok(base64_encode(&bytes))
}

/// Pré-démarre le worker Piper pour cette voix (chargement du modèle + une
/// micro-synthèse jetée), afin que la première vraie phrase sorte sans délai.
/// Best-effort : un échec ici n'empêche pas `tts_synthesize` (qui a son repli).
#[tauri::command(async)]
pub fn tts_warmup(
    app: tauri::AppHandle,
    lang: String,
    voice_id: Option<String>,
    rate: Option<f32>,
    speaker_id: Option<u32>,
) -> AppResult<()> {
    let p = prepare(&app, &lang, voice_id.as_deref(), rate, speaker_id)?;
    if worker_out() == OUT_NONE {
        return Ok(()); // rien à préchauffer : chaque phrase lance son Piper
    }
    synthesize_with_worker(&p, "ok", true)
        .map(|_| ())
        .ok_or_else(|| AppError::Internal("démarrage du worker Piper impossible".into()))
}

/// Encodage base64 standard (sans dépendance externe).
pub(crate) fn base64_encode(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            T[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            T[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Une préparation reste discrète, sauf si une phrase attend ou si elle n'avance pas.
    #[test]
    fn a_prepared_phrase_gives_way() {
        assert!(!hurry_prep(Duration::from_millis(200), 0));
        assert!(hurry_prep(Duration::from_millis(200), 1));
        assert!(hurry_prep(PREP_PATIENCE, 0));
        assert!(PREP_PATIENCE * 2 < request_timeout("ok"), "il reste le temps de finir");
        let before = TO_SAY.load(std::sync::atomic::Ordering::SeqCst);
        drop(ToSay::new());
        assert_eq!(TO_SAY.load(std::sync::atomic::Ordering::SeqCst), before);
    }

    #[test]
    #[cfg(windows)]
    fn a_stuck_process_is_stopped() {
        let run = |exe: &str, args: &[&str]| {
            Command::new(exe).args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().unwrap()
        };
        let t = Instant::now();
        let stuck = run("ping", &["-n", "60", "127.0.0.1"]);
        assert!(output_within(stuck, b"bonjour".to_vec(), Duration::from_millis(300)).is_err());
        assert!(t.elapsed() < Duration::from_secs(30), "l'appel rend la main");
        let (ok, out) = output_within(run("cmd", &["/C", "echo voix"]), Vec::new(), Duration::from_secs(30)).unwrap();
        assert!(ok && String::from_utf8_lossy(&out).contains("voix"));
        let (ok, _) = output_within(run("cmd", &["/C", "exit 3"]), Vec::new(), Duration::from_secs(30)).unwrap();
        assert!(!ok, "code d'erreur signalé");
    }

    #[test]
    fn seules_les_voix_du_catalogue_sont_lues() {
        let f = |s: &str| std::path::PathBuf::from(format!("{s}.onnx"));
        let files = [f("fr_FR-upmc-medium"), f("fr_FR-derek"), f("pt_PT-derek"), f("pt_BR-felipe"), f("en_US-ryan-medium")];
        assert_eq!(pick_voice(&files, "fr", None), Some(f("fr_FR-derek")));
        assert_eq!(pick_voice(&files, "fr", Some("fr_FR-upmc-medium")), Some(f("fr_FR-derek")), "ancienne voix ignorée");
        assert_eq!(pick_voice(&files, "pt", None), Some(f("pt_BR-felipe")));
        assert_eq!(pick_voice(&files, "pt", Some("pt_PT-derek")), Some(f("pt_PT-derek")), "portugais du Portugal");
        assert_eq!(pick_voice(&files, "en", None), None, "Derek absent : pas de repli sur Ryan");
        assert_eq!(pick_voice(&files, "fr", Some("pt_PT-derek")), Some(f("fr_FR-derek")), "voix d'une autre langue ignorée");
        assert_eq!(pick_voice(&files, "fr", Some("fr_FR-nina")), Some(f("fr_FR-derek")), "Nina pas encore là : Derek");
        let with_nina = [f("fr_FR-derek"), f("fr_FR-nina")];
        assert_eq!(pick_voice(&with_nina, "fr", Some("fr_FR-nina")), Some(f("fr_FR-nina")));
    }

    #[test]
    fn raw_piper_audio_becomes_a_complete_wav() {
        let wav = pcm16_to_wav(&[1, 0, 2, 0, 3], 22_050);
        assert!(wav_complete(&wav), "taille RIFF cohérente");
        assert_eq!(wav.len(), 44 + 4, "octet impair ignoré");
        assert_eq!(&wav[24..28], &22_050u32.to_le_bytes());
    }

    #[test]
    fn float_wav_from_piper1_becomes_pcm16() {
        // En-tête « flux » de la sortie standard : tailles RIFF et data à 0xFFFFFFFF.
        let mut w = Vec::new();
        w.extend_from_slice(b"RIFF\xff\xff\xff\xffWAVEfmt ");
        w.extend_from_slice(&16u32.to_le_bytes());
        w.extend_from_slice(&3u16.to_le_bytes());
        w.extend_from_slice(&1u16.to_le_bytes());
        w.extend_from_slice(&22_050u32.to_le_bytes());
        w.extend_from_slice(&(22_050u32 * 4).to_le_bytes());
        w.extend_from_slice(&4u16.to_le_bytes());
        w.extend_from_slice(&32u16.to_le_bytes());
        w.extend_from_slice(b"data\xff\xff\xff\xff");
        for v in [0.0f32, 1.0, -1.0, 2.0] {
            w.extend_from_slice(&v.to_le_bytes());
        }
        let out = wav_to_pcm16(&w).expect("WAV flottant lu");
        assert!(wav_complete(&out));
        assert_eq!(&out[34..36], &16u16.to_le_bytes(), "16 bits");
        let s: Vec<i16> = out[44..].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]])).collect();
        assert_eq!(s, vec![0, 32_767, -32_767, 32_767], "écrêté à ±1");
        // Un WAV 16 bits passe tel quel.
        let pcm = pcm16_to_wav(&[1, 0, 2, 0], 16_000);
        assert_eq!(wav_to_pcm16(&pcm), Some(pcm));
        assert!(wav_to_pcm16(b"pas un wav").is_none());
    }

    #[test]
    fn piper_affinity_keeps_the_highest_cores() {
        assert_eq!(capped_affinity(0b1111, 2), 0b1111, "4 cœurs : inchangé");
        assert_eq!(capped_affinity(0xFFF, 2), 0xC00, "12 cœurs : les 2 plus hauts");
        assert_eq!(capped_affinity(0b1010_1010_1010, 2), 0b1010_0000_0000, "masque troué");
    }

    #[test]
    fn phrase_cache_round_trip_per_voice() {
        let root = std::env::temp_dir().join(format!("tts_piper_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let key = "a1".repeat(32);
        let other = "b2".repeat(32);
        let dir = voice_cache_dir(&root, "fr_FR-upmc-medium");
        assert_eq!(missing_wavs(&dir, vec![key.clone()]), vec![key.clone()], "rien au départ");

        let path = cached_wav(&dir, &key).unwrap();
        write_cached_wav(&path, b"RIFF");
        assert_eq!(std::fs::read(&path).unwrap(), b"RIFF");
        assert!(!path.with_extension("tmp").exists(), "pas de fichier temporaire restant");
        assert_eq!(missing_wavs(&dir, vec![key.clone(), other.clone()]), vec![other.clone()]);
        assert_eq!(
            missing_wavs(&voice_cache_dir(&root, "autre"), vec![key.clone()]),
            vec![key.clone()],
            "une autre voix a son propre cache"
        );

        write_cached_wav(&cached_wav(&dir, &other).unwrap(), b"");
        assert_eq!(missing_wavs(&dir, vec![other.clone()]), vec![other], "audio vide : pas gardé");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn phrase_cache_refuses_arbitrary_paths() {
        let dir = Path::new("cache");
        assert!(cached_wav(dir, "../../etc/passwd").is_none());
        assert!(cached_wav(dir, "abc").is_none());
        let bad = "../../x".to_string();
        assert_eq!(missing_wavs(dir, vec![bad.clone()]), vec![bad], "clé invalide : absente");
    }
}

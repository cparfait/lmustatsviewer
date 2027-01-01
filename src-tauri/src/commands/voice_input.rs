//! Moteur d'écoute de l'ingénieur : micro **prêt en permanence**, capturé en natif
//! (WASAPI via `cpal`), indépendant de la fenêtre (app réduite pendant la course).
//!
//! Trois usages, un seul flux micro :
//!  - **Push-to-talk** (touche ou bouton de volant) : la capture commence par les
//!    0,5 s qui précèdent l'appui (pré-enregistrement) → le premier mot n'est
//!    jamais coupé. En mode bascule, l'envoi part seul après 1,5 s de silence.
//!  - **Mot déclencheur** (option bêta) : une reconnaissance Vosk **restreinte au
//!    seul mot** (grammaire `[mot, "[unk]"]`) écoute en continu ; rien d'autre n'est
//!    transcrit. Mot entendu (2 lectures partielles consécutives) → événement
//!    `wake-word`, puis la phrase est captée jusqu'au silence et dictée en entier ;
//!    « Ingénieur » seul → `wake-listening` (l'ingénieur répond « je t'écoute »),
//!    puis on attend la question (6 s, recomptées après sa voix : `wake-resume`).
//!  - **Silence pendant que l'ingénieur parle** (`voice_input_set_muted`) : le mot
//!    n'est pas cherché dans sa propre voix.
//!
//! Rien n'est enregistré ni envoyé : hors appui et hors mot déclencheur, l'audio ne
//! fait que traverser un tampon circulaire de 1,5 s en mémoire.
//!
//! **Micro choisi** (clé `voice_input_device`, vide = micro par défaut de Windows) :
//! retrouvé par son nom à l'ouverture du flux. Absent (débranché) ou impossible à
//! ouvrir → repli sur le micro par défaut, signalé à l'appelant. Micro perdu en
//! cours de route (erreur du flux ou plus aucun son reçu) → réouverture à chaud
//! avec la même préférence, événement `voice-input-device`.

use crate::commands::stt::{get_model, recognize_free_samples, recognize_free_samples_conf, recognize_grammar_samples};
use crate::error::{AppError, AppResult};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use vosk::{DecodingState, Recognizer};

/// Fréquence de travail (Vosk).
pub(crate) const SR: usize = 16_000;
/// Tampon circulaire (s) : couvre le mot déclencheur entier quand il est reconnu.
const RING_S: f32 = 1.5;
/// Pré-enregistrement d'un push-to-talk (s).
const PREROLL_S: f32 = 0.5;
/// Capture maximale (s) : filet si la touche reste enfoncée ou si le bruit ne cesse pas.
const MAX_CAPTURE_S: f32 = 20.0;
/// Bascule : silence (s) après la parole qui déclenche l'envoi.
const AUTO_SEND_SILENCE_S: f32 = 1.5;
/// Bascule : aucun mot pendant ce délai (s) → envoi (rien) pour fermer le micro.
const AUTO_SEND_IDLE_S: f32 = 8.0;
/// Mot déclencheur : silence (s) qui termine la phrase.
const WAKE_END_SILENCE_S: f32 = 1.0;
/// Mot déclencheur : durée maximale de la phrase (s).
const WAKE_MAX_S: f32 = 8.0;
/// « Ingénieur » seul : délai (s) pour commencer la question.
const WAKE_AWAIT_S: f32 = 6.0;
/// Lectures partielles consécutives contenant le mot avant de déclencher.
const WAKE_CONFIRM: u32 = 2;
/// Guet du mot : phrase close d'office au-delà (s), même sans silence (bruit continu).
const WAKE_PHRASE_MAX_S: f32 = 30.0;
/// Phrase close après ce délai (s) : coupée en plein bruit (Vosk coupe de lui-même vers
/// 20 s), peut-être au milieu du mot ; les dernières secondes de son sont relues.
const WAKE_PHRASE_CUT_S: f32 = 15.0;
/// File audio **vide** depuis ce délai (s) → micro considéré comme perdu. Jugé à
/// l'attente d'un bloc, jamais au temps passé à traiter : une dictée (mot
/// déclencheur) peut prendre plus de 3 s pendant que le micro continue d'envoyer.
const STALL_S: u64 = 3;
/// Micro perdu et aucun disponible : nouvel essai d'ouverture toutes les… (s).
const REOPEN_RETRY_S: u64 = 2;
/// Modèle vocal absent pour le mot déclencheur : nouvelle recherche toutes les… (s),
/// pour que le mot marche dès la fin du téléchargement, sans relancer l'app.
const WAKE_MODEL_RETRY_S: u64 = 5;

// ── Briques pures (testées) ──────────────────────────────────────────────────

/// Rééchantillonneur mono vers 16 kHz : moyenne des échantillons d'entrée entre
/// deux points de sortie (filtre « boîte », suffisant pour la voix).
pub(crate) struct Resampler {
    ratio: f64,
    pos: f64,
    buf: Vec<f32>,
}

impl Resampler {
    pub(crate) fn new(in_rate: u32) -> Self {
        Self { ratio: in_rate.max(1) as f64 / SR as f64, pos: 0.0, buf: Vec::new() }
    }

    pub(crate) fn process(&mut self, input: &[f32], out: &mut Vec<i16>) {
        self.buf.extend_from_slice(input);
        while self.pos + self.ratio <= self.buf.len() as f64 {
            let a = self.pos.floor() as usize;
            let b = ((self.pos + self.ratio).floor() as usize).max(a + 1).min(self.buf.len());
            let m = self.buf[a..b].iter().sum::<f32>() / (b - a) as f32;
            out.push((m.clamp(-1.0, 1.0) * 32767.0) as i16);
            self.pos += self.ratio;
        }
        let used = (self.pos.floor() as usize).min(self.buf.len());
        self.buf.drain(..used);
        self.pos -= used as f64;
    }
}

/// Détecteur de parole par énergie, avec plancher de bruit adaptatif.
pub(crate) struct Vad {
    floor: f32,
    frame: Vec<i16>,
    total: usize,
    last_speech: Option<usize>,
}

/// Trame d'analyse : 20 ms.
const VAD_FRAME: usize = SR / 50;
/// Seuil absolu minimal (RMS en unités i16).
const VAD_MIN_RMS: f32 = 450.0;

impl Vad {
    pub(crate) fn new() -> Self {
        Self { floor: 300.0, frame: Vec::with_capacity(VAD_FRAME), total: 0, last_speech: None }
    }

    pub(crate) fn feed(&mut self, samples: &[i16]) {
        for &s in samples {
            self.frame.push(s);
            self.total += 1;
            if self.frame.len() == VAD_FRAME {
                let e = self.frame.iter().map(|&x| (x as f32) * (x as f32)).sum::<f32>() / VAD_FRAME as f32;
                let rms = e.sqrt();
                if rms > (self.floor * 3.0).max(VAD_MIN_RMS) {
                    self.last_speech = Some(self.total);
                    self.floor = 0.999 * self.floor + 0.001 * rms;
                } else if rms < self.floor {
                    self.floor = 0.9 * self.floor + 0.1 * rms;
                } else {
                    self.floor = 0.995 * self.floor + 0.005 * rms;
                }
                self.floor = self.floor.max(50.0);
                self.frame.clear();
            }
        }
    }

    pub(crate) fn heard_speech(&self) -> bool {
        self.last_speech.is_some()
    }

    /// Silence depuis la dernière parole (s) ; `None` si aucune parole vue.
    pub(crate) fn silence_s(&self) -> Option<f32> {
        self.last_speech.map(|at| (self.total - at) as f32 / SR as f32)
    }
}

/// Minuscules, sans accents ni ponctuation (comparaison du mot déclencheur).
pub(crate) fn norm_words(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.to_lowercase().chars() {
        let c = match c {
            'à' | 'â' | 'ä' | 'á' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' | 'í' => 'i',
            'ô' | 'ö' | 'ó' => 'o',
            'ù' | 'û' | 'ü' | 'ú' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            'ß' => 's',
            c if c.is_alphanumeric() => c,
            _ => ' ',
        };
        out.push(c);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Le texte contient-il le mot (ou la locution) déclencheur ?
pub(crate) fn has_wake(text: &str, word: &str) -> bool {
    let (t, w) = (norm_words(text), norm_words(word));
    !w.is_empty() && format!(" {t} ").contains(&format!(" {w} "))
}

/// Mot de la dictée libre égal au mot attendu, à une marque d'accord près
/// (« ingénieurs », « ingénieure » : même son, autre orthographe).
fn same_word(heard: &str, want: &str) -> bool {
    heard == want || ["s", "e", "es"].iter().any(|x| heard.strip_suffix(x) == Some(want))
}

/// Ce qui suit le mot déclencheur dans une dictée (« ingénieur juste l'essentiel »
/// → « juste l'essentiel »). `None` si la dictée libre ne contient pas le mot :
/// fausse détection. Le guet (grammaire fermée « mot | inconnu ») prend souvent
/// une autre voix pour le mot (radio, jeu, quelqu'un dans la pièce) ; sans cette
/// vérification, la phrase entendue partait à l'ingénieur comme une question.
pub(crate) fn after_wake(text: &str, word: &str) -> Option<String> {
    let w = norm_words(word);
    let want: Vec<&str> = w.split(' ').filter(|s| !s.is_empty()).collect();
    if want.is_empty() {
        return None;
    }
    let words: Vec<&str> = text.split_whitespace().collect();
    // Comparaison mot normalisé par mot normalisé, chacun avec le mot de la dictée
    // d'où il vient : « l'ingénieur » donne `l` + `ingenieur`, que le moteur l'écrive
    // d'un bloc ou en deux (« l' ingénieur »). Le reste de la phrase garde sa forme.
    let parts: Vec<(String, usize)> = words
        .iter()
        .enumerate()
        .flat_map(|(i, h)| norm_words(h).split(' ').map(|p| (p.to_string(), i)).collect::<Vec<_>>())
        .filter(|(p, _)| !p.is_empty())
        .collect();
    let n = want.len();
    for i in 0..parts.len() {
        if i + n <= parts.len() && parts[i..i + n].iter().zip(&want).all(|((h, _), w)| same_word(h, w)) {
            return Some(words[parts[i + n - 1].1 + 1..].join(" "));
        }
    }
    None
}

/// Index du micro voulu dans la liste des noms : nom exact d'abord, puis sans
/// tenir compte de la casse ni des espaces autour. `None` si absent (ou si
/// `wanted` est vide = micro par défaut).
pub(crate) fn pick_device(names: &[String], wanted: &str) -> Option<usize> {
    let w = wanted.trim();
    if w.is_empty() {
        return None;
    }
    names
        .iter()
        .position(|n| n == w)
        .or_else(|| names.iter().position(|n| n.trim().to_lowercase() == w.to_lowercase()))
}

/// Niveau crête (0..1) d'un bloc 16 bits, pour le vumètre de la Config.
pub(crate) fn peak_level(samples: &[i16]) -> f32 {
    samples.iter().map(|&s| (s as i32).unsigned_abs()).max().unwrap_or(0) as f32 / 32768.0
}

// ── Moteur ───────────────────────────────────────────────────────────────────

/// Capture push-to-talk en cours.
struct PttCapture {
    buf: Vec<i16>,
    auto_send: bool,
    vad: Vad,
    sent: bool,
    started_at: usize,
    /// Relâchée : la traîne de fin est en cours de lecture.
    ending: bool,
}

/// État partagé entre le fil audio et les commandes.
struct Control {
    ring: VecDeque<i16>,
    muted: bool,
    ptt: Option<PttCapture>,
    /// Capture en traîne mise de côté par un nouvel appui (relâcher puis rappuyer vite) :
    /// la traîne la récupère, le nouvel appui garde la sienne.
    ptt_done: Option<PttCapture>,
    /// Échantillons vus depuis le démarrage (horloge du moteur).
    clock: usize,
    /// Micro réellement ouvert (nom Windows) ; vide tant qu'aucun n'est ouvert.
    device: String,
    /// Le micro choisi est introuvable : c'est le micro par défaut qui écoute.
    fallback: bool,
    /// Niveau crête récent (0..1), décroissant, pour le vumètre.
    level: f32,
    /// Réponse attendue sans mot déclencheur (« oui » après un ordre relu), jusqu'à
    /// cette heure. Le micro écoute dès que l'ingénieur a fini de parler.
    answer_until: Option<Instant>,
    /// Bip d'écoute déjà demandé pour cette réponse.
    answer_signaled: bool,
    /// L'ingénieur a parlé (micro coupé puis rouvert) depuis la demande : l'écoute de
    /// la réponse ne commence qu'après sa voix (sinon elle coupait la radio avant la
    /// relecture, qui arrivait trop tard).
    answer_spoke: bool,
    /// Réponses attendues (« oui », « non »…) : seconde lecture de la phrase, restreinte
    /// à ces mots, bien plus sûre que la dictée libre pour un mot court.
    answer_grammar: Vec<String>,
}

impl Control {
    fn new() -> Self {
        Self {
            ring: VecDeque::new(),
            muted: false,
            ptt: None,
            ptt_done: None,
            clock: 0,
            device: String::new(),
            fallback: false,
            level: 0.0,
            answer_until: None,
            answer_signaled: false,
            answer_spoke: false,
            answer_grammar: Vec::new(),
        }
    }
}

struct Engine {
    stop: Arc<AtomicBool>,
    ctl: Arc<Mutex<Control>>,
    key: String,
    join: Option<JoinHandle<()>>,
}

impl Drop for Engine {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(j) = self.join.take() {
            let _ = j.join();
        }
    }
}

fn engine() -> &'static Mutex<Option<Engine>> {
    static E: OnceLock<Mutex<Option<Engine>>> = OnceLock::new();
    E.get_or_init(|| Mutex::new(None))
}

#[derive(Clone, Serialize)]
struct UtterancePayload {
    text: String,
    /// Réponse à un ordre relu : lecture restreinte aux réponses attendues ; `None`
    /// si rien de sûr (mot hors liste, `[unk]`).
    #[serde(skip_serializing_if = "Option::is_none")]
    strict: Option<String>,
}

/// Seconde lecture d'une réponse, restreinte aux réponses attendues (`[unk]` ajouté :
/// une phrase hors liste n'est jamais forcée en « oui »).
fn answer_strict(app: &AppHandle, lang: &str, buf: &[i16], mut grammar: Vec<String>) -> Option<String> {
    if grammar.is_empty() {
        return None;
    }
    grammar.push("[unk]".into());
    let r = super::stt::recognize_grammar_samples(app, lang, buf, &grammar).ok()?;
    clean_answer(&r)
}

/// Résultat de la lecture restreinte : gardé seulement s'il est net (ni vide ni `[unk]`).
pub(crate) fn clean_answer(r: &str) -> Option<String> {
    let r = r.trim();
    (!r.is_empty() && !r.contains("[unk]")).then(|| r.to_string())
}

#[derive(Clone, Serialize)]
struct ErrorPayload {
    message: String,
}

/// Micro réellement ouvert.
#[derive(Clone, Serialize)]
pub struct MicOpened {
    /// Nom Windows du micro qui écoute.
    name: String,
    /// Le micro choisi est introuvable (ou refuse de s'ouvrir) : repli sur le défaut.
    fallback: bool,
    /// `false` : le moteur tournait déjà avec ces réglages (rien n'a changé).
    restarted: bool,
}

/// Événement `voice-input-device` : le micro a changé en cours de route.
#[derive(Clone, Serialize)]
struct DevicePayload {
    /// `"fallback"` (micro choisi perdu → défaut), `"reconnected"` (autre micro
    /// ou retour du micro choisi), `"none"` (plus aucun micro, nouvel essai régulier).
    kind: &'static str,
    /// Micro qui écoute maintenant (vide pour `"none"`).
    name: String,
    /// Micro choisi dans la Config (vide = défaut de Windows).
    wanted: String,
}

/// Flux ouvert : à garder en vie (le relâcher ferme le micro).
struct Opened {
    _stream: cpal::Stream,
    rate: u32,
    name: String,
    fallback: bool,
}

/// Ouvre le micro choisi (`wanted`, nom Windows ; vide = défaut) ; s'il manque ou
/// refuse de s'ouvrir, le micro par défaut. `lost` passe à `true` si le flux
/// signale que le périphérique a disparu.
fn open_stream(tx: &mpsc::Sender<Vec<f32>>, wanted: &str, lost: &Arc<AtomicBool>) -> Result<Opened, String> {
    let host = cpal::default_host();
    if !wanted.trim().is_empty() {
        let devices: Vec<cpal::Device> = host.input_devices().map(|d| d.collect()).unwrap_or_default();
        let names: Vec<String> = devices.iter().map(|d| d.name().unwrap_or_default()).collect();
        if let Some(i) = pick_device(&names, wanted) {
            match open_device(&devices[i], tx.clone(), lost.clone()) {
                Ok((stream, rate)) => {
                    return Ok(Opened { _stream: stream, rate, name: names[i].clone(), fallback: false })
                }
                Err(e) => crate::app_warn!("[voice_input] micro « {wanted} » : {e} → micro par défaut"),
            }
        } else {
            crate::app_warn!("[voice_input] micro « {wanted} » introuvable → micro par défaut");
        }
    }
    let device = host.default_input_device().ok_or("aucun micro")?;
    let name = device.name().unwrap_or_default();
    let (stream, rate) = open_device(&device, tx.clone(), lost.clone())?;
    Ok(Opened { _stream: stream, rate, name, fallback: !wanted.trim().is_empty() })
}

/// Le micro choisi est-il branché (vu par Windows) ?
fn wanted_present(wanted: &str) -> bool {
    let names: Vec<String> = cpal::default_host()
        .input_devices()
        .map(|ds| ds.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default();
    pick_device(&names, wanted).is_some()
}

/// Liste les micros (entrées) vus par Windows.
fn list_devices() -> Vec<MicDevice> {
    let host = cpal::default_host();
    let default = host.default_input_device().and_then(|d| d.name().ok()).unwrap_or_default();
    let mut out: Vec<MicDevice> = Vec::new();
    if let Ok(devices) = host.input_devices() {
        for d in devices {
            let Ok(name) = d.name() else { continue };
            if name.is_empty() || out.iter().any(|m| m.name == name) {
                continue;
            }
            out.push(MicDevice { is_default: name == default, name });
        }
    }
    out
}

/// Ouvre un micro et pousse des blocs mono f32 dans `tx`.
fn open_device(
    device: &cpal::Device,
    tx: mpsc::Sender<Vec<f32>>,
    lost: Arc<AtomicBool>,
) -> Result<(cpal::Stream, u32), String> {
    let cfg = device.default_input_config().map_err(|e| e.to_string())?;
    let channels = cfg.channels().max(1) as usize;
    let rate = cfg.sample_rate().0;
    let format = cfg.sample_format();
    let sc: cpal::StreamConfig = cfg.into();
    let err = move |e: cpal::StreamError| {
        crate::app_warn!("[voice_input] flux micro : {e}");
        if matches!(e, cpal::StreamError::DeviceNotAvailable) {
            lost.store(true, Ordering::SeqCst);
        }
    };
    fn mono<T: Copy>(data: &[T], ch: usize, f: impl Fn(T) -> f32) -> Vec<f32> {
        data.chunks(ch).map(|c| c.iter().map(|&x| f(x)).sum::<f32>() / c.len() as f32).collect()
    }
    let stream = match format {
        cpal::SampleFormat::F32 => device.build_input_stream(
            &sc,
            move |d: &[f32], _: &cpal::InputCallbackInfo| {
                let _ = tx.send(mono(d, channels, |x| x));
            },
            err,
            None,
        ),
        cpal::SampleFormat::I16 => device.build_input_stream(
            &sc,
            move |d: &[i16], _: &cpal::InputCallbackInfo| {
                let _ = tx.send(mono(d, channels, |x| x as f32 / 32768.0));
            },
            err,
            None,
        ),
        cpal::SampleFormat::U16 => device.build_input_stream(
            &sc,
            move |d: &[u16], _: &cpal::InputCallbackInfo| {
                let _ = tx.send(mono(d, channels, |x| (x as f32 - 32768.0) / 32768.0));
            },
            err,
            None,
        ),
        f => return Err(format!("format micro non géré : {f:?}")),
    }
    .map_err(|e| e.to_string())?;
    stream.play().map_err(|e| e.to_string())?;
    Ok((stream, rate))
}

/// État du mot déclencheur (dans le fil audio).
/// Ce que le guet du mot demande au moteur (une fausse oreille le remplace dans les tests).
trait Ear {
    /// Lit un bloc ; vrai quand le moteur voit la fin d'une phrase (silence).
    fn hear(&mut self, samples: &[i16]) -> bool;
    /// Texte de la phrase en cours, que le moteur relit **en entier** à chaque appel.
    fn partial(&mut self) -> String;
    /// Clôt la phrase ; la suivante repart de zéro.
    fn close(&mut self);
}

impl Ear for Recognizer {
    fn hear(&mut self, samples: &[i16]) -> bool {
        matches!(self.accept_waveform(samples), Ok(DecodingState::Finalized))
    }
    fn partial(&mut self) -> String {
        self.partial_result().partial.to_string()
    }
    fn close(&mut self) {
        self.reset();
    }
}

/// Guet du mot déclencheur, phrase après phrase. Jamais close, la phrase s'allongeait sans
/// fin : 41 % d'un cœur après une minute sans parole, 100 % avant deux, puis un micro en
/// retard qui perdait les questions, bouton compris (audit du 01/01, J-1).
#[derive(Default)]
struct Watch {
    /// Lectures de suite contenant le mot.
    hits: u32,
    /// Longueur de la phrase en cours (échantillons).
    open: usize,
}

impl Watch {
    /// Un bloc de plus ; vrai quand le mot est entendu. `recent` : dernières secondes de
    /// son, ce bloc compris.
    fn step(
        &mut self,
        ear: &mut impl Ear,
        samples: &[i16],
        word: &str,
        recent: impl FnOnce() -> Vec<i16>,
    ) -> bool {
        let ended = ear.hear(samples);
        self.open += samples.len();
        // Sans mot déclencheur (reconnaisseur de réponse), rien ne doit être pris pour un
        // mot : la fenêtre de réponse a son propre chemin.
        let heard = !word.is_empty() && has_wake(&ear.partial(), word);
        self.hits = if heard { self.hits + 1 } else { 0 };
        if self.hits >= WAKE_CONFIRM {
            return true;
        }
        let open_s = self.open as f32 / SR as f32;
        if ended || open_s >= WAKE_PHRASE_MAX_S {
            ear.close();
            *self = Self::default();
            if open_s >= WAKE_PHRASE_CUT_S {
                let tail = recent();
                ear.hear(&tail);
                self.open = tail.len();
            }
        }
        false
    }
}

enum Wake {
    Idle(Watch),
    /// Mot entendu : la phrase continue jusqu'au silence.
    Armed { buf: Vec<i16>, vad: Vad },
    /// « Ingénieur » seul : on attend la question.
    Awaiting { since: usize, buf: Vec<i16>, vad: Vad },
}

impl Wake {
    /// Au repos, le guet repart de zéro.
    fn idle() -> Self {
        Wake::Idle(Watch::default())
    }
}

#[allow(clippy::too_many_arguments)]
fn run(
    app: AppHandle,
    lang: String,
    wake_word: Option<String>,
    wanted: String,
    stop: Arc<AtomicBool>,
    ctl: Arc<Mutex<Control>>,
    ready: mpsc::Sender<Result<(String, bool), String>>,
) {
    let (tx, rx) = mpsc::channel::<Vec<f32>>();
    let lost = Arc::new(AtomicBool::new(false));
    let mut opened = match open_stream(&tx, &wanted, &lost) {
        Ok(o) => {
            {
                let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                c.device = o.name.clone();
                c.fallback = o.fallback;
            }
            let _ = ready.send(Ok((o.name.clone(), o.fallback)));
            Some(o)
        }
        Err(e) => {
            crate::app_warn!("[voice_input] micro indisponible : {e}");
            let _ = ready.send(Err(e));
            return;
        }
    };
    let mut rs = Resampler::new(opened.as_ref().map_or(SR as u32, |o| o.rate));
    let mut last_block = Instant::now();
    let mut queue_stalled = false;
    // Micro perdu : prochain essai de réouverture ; « aucun micro » déjà signalé.
    let mut next_try = Instant::now();
    let mut none_signaled = false;
    // Repli sur le défaut : on guette le retour du micro choisi.
    let mut next_probe = Instant::now() + Duration::from_secs(REOPEN_RETRY_S);
    let mut wanted_absent = opened.as_ref().is_some_and(|o| o.fallback) && !wanted_present(&wanted);
    let ring_cap = (RING_S * SR as f32) as usize;
    let preroll = (PREROLL_S * SR as f32) as usize;
    let max_cap = (MAX_CAPTURE_S * SR as f32) as usize;

    // Reconnaissance restreinte au mot (rien d'autre n'est transcrit).
    let word = wake_word.map(|w| w.trim().to_lowercase()).filter(|w| !w.is_empty());
    let mut rec: Option<Recognizer> = None;
    // Prochaine recherche du modèle (`None` : plus rien à chercher) ; l'échec n'est
    // signalé qu'une fois, le micro étant déjà ouvert et le front à l'écoute.
    let mut next_model_try = word.as_ref().map(|_| Instant::now());
    // Vrai quand le reconnaisseur n'existe que pour la fenêtre de réponse (pas de
    // mot déclencheur) : il est alors libéré dès que la fenêtre se referme.
    let mut rec_for_answer = false;
    let mut model_error_sent = false;
    let mut wake = Wake::idle();
    let mut was_muted = false;
    // « Ingénieur » seul : l'ingénieur répond « je t'écoute » ; l'attente de la
    // question reprend (6 s pleines) quand sa voix se tait, au lieu d'être perdue.
    let mut question_pending = false;
    // Le pilote a commencé sa question avant l'accusé : déjà signalé à l'app.
    let mut question_started = false;
    let mut chunk: Vec<i16> = Vec::with_capacity(4096);

    while !stop.load(Ordering::SeqCst) {
        // Repli en cours : le micro choisi est-il revenu (rebranché) ? Seul le
        // passage absent → présent rouvre : un micro présent qui refuse de
        // s'ouvrir n'est pas retenté en boucle.
        if opened.as_ref().is_some_and(|o| o.fallback) && Instant::now() >= next_probe {
            next_probe = Instant::now() + Duration::from_secs(REOPEN_RETRY_S);
            let present = wanted_present(&wanted);
            if present && wanted_absent {
                lost.store(true, Ordering::SeqCst);
            }
            wanted_absent = !present;
        }
        // Micro perdu (débranché, pilote coupé, plus aucun son) : on referme et on
        // rouvre avec la même préférence ; repli sur le défaut si le choisi manque.
        let stalled = std::mem::take(&mut queue_stalled) && opened.is_some();
        if lost.swap(false, Ordering::SeqCst) || stalled {
            if let Some(o) = opened.take() {
                crate::app_warn!("[voice_input] micro « {} » perdu : réouverture", o.name);
            }
            // Un push-to-talk en cours garde ce qu'il a déjà capté.
            if let Some(r) = rec.as_mut() {
                r.reset();
            }
            wake = Wake::idle();
            question_pending = false;
            next_try = Instant::now();
        }
        if opened.is_none() {
            if Instant::now() < next_try {
                std::thread::sleep(Duration::from_millis(200));
                continue;
            }
            match open_stream(&tx, &wanted, &lost) {
                Ok(o) => {
                    let changed = {
                        let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                        let changed = none_signaled || c.device != o.name || c.fallback != o.fallback;
                        c.device = o.name.clone();
                        c.fallback = o.fallback;
                        changed
                    };
                    // Même micro rouvert après un simple hoquet : rien à signaler.
                    if changed {
                        let kind = if o.fallback { "fallback" } else { "reconnected" };
                        let _ = app.emit(
                            "voice-input-device",
                            DevicePayload { kind, name: o.name.clone(), wanted: wanted.clone() },
                        );
                    }
                    none_signaled = false;
                    wanted_absent = o.fallback && !wanted_present(&wanted);
                    rs = Resampler::new(o.rate);
                    last_block = Instant::now();
                    opened = Some(o);
                }
                Err(e) => {
                    next_try = Instant::now() + Duration::from_secs(REOPEN_RETRY_S);
                    // Signalé une seule fois par coupure ; nouvel essai régulier.
                    if !none_signaled {
                        none_signaled = true;
                        crate::app_warn!("[voice_input] aucun micro : {e}");
                        ctl.lock().unwrap_or_else(|e| e.into_inner()).device.clear();
                        let _ = app.emit(
                            "voice-input-device",
                            DevicePayload { kind: "none", name: String::new(), wanted: wanted.clone() },
                        );
                    }
                }
            }
            continue;
        }
        let Ok(block) = rx.recv_timeout(Duration::from_millis(200)) else {
            // File vide : plus rien n'arrive du micro depuis STALL_S → perdu. (Après
            // un long traitement, les blocs en attente arrivent tout de suite.)
            queue_stalled = last_block.elapsed() >= Duration::from_secs(STALL_S);
            continue;
        };
        last_block = Instant::now();
        chunk.clear();
        rs.process(&block, &mut chunk);
        if chunk.is_empty() {
            continue;
        }

        // Tampon circulaire + capture push-to-talk.
        let (muted, now, ptt_event) = {
            let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
            c.level = peak_level(&chunk).max(c.level * 0.94);
            c.clock += chunk.len();
            c.ring.extend(chunk.iter().copied());
            while c.ring.len() > ring_cap {
                c.ring.pop_front();
            }
            let clock = c.clock;
            let mut ev = false;
            if let Some(p) = c.ptt.as_mut() {
                if p.buf.len() < max_cap {
                    p.buf.extend_from_slice(&chunk);
                }
                p.vad.feed(&chunk);
                if p.auto_send && !p.sent {
                    let idle = (clock - p.started_at) as f32 / SR as f32;
                    let done = match p.vad.silence_s() {
                        Some(s) => s >= AUTO_SEND_SILENCE_S,
                        None => idle >= AUTO_SEND_IDLE_S,
                    };
                    if done || p.buf.len() >= max_cap {
                        p.sent = true;
                        ev = true;
                    }
                }
            }
            (c.muted, clock, ev)
        };
        if ptt_event {
            let _ = app.emit("ptt-silence", ());
        }

        // Sans mot déclencheur : un reconnaisseur dédié à la fenêtre de réponse, créé
        // quand elle s'ouvre et libéré quand elle se referme. Avant, « Dis oui pour
        // confirmer » n'écoutait rien dans la configuration par défaut (mot coupé).
        if word.is_none() {
            let (open, has_grammar) = {
                let c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                (c.answer_until.is_some(), !c.answer_grammar.is_empty())
            };
            if open && has_grammar {
                if rec.is_none() && next_model_try.is_none() {
                    next_model_try = Some(Instant::now());
                }
            } else if rec.is_some() && rec_for_answer && matches!(wake, Wake::Idle(_)) {
                // Fenêtre fermée : on relâche le modèle (sinon « oui » serait pris
                // pour un mot déclencheur et lancerait des commandes fantômes).
                rec = None;
                rec_for_answer = false;
                next_model_try = None;
            }
        }
        // Mot déclencheur, ou réponse attendue sans mot déclencheur.
        if next_model_try.is_some_and(|at| Instant::now() >= at) {
            let w = word.as_deref().unwrap_or("");
            let terms: Vec<String> = if !w.is_empty() {
                vec![w.to_string(), "[unk]".to_string()]
            } else {
                let mut g = ctl.lock().unwrap_or_else(|e| e.into_inner()).answer_grammar.clone();
                g.truncate(40);
                g.push("[unk]".to_string());
                g
            };
            let refs: Vec<&str> = terms.iter().map(|s| s.as_str()).collect();
            let loaded = get_model(&app, &lang).map(|m| Recognizer::new_with_grammar(m, SR as f32, &refs));
            // Seul un modèle absent peut changer (téléchargement) : un échec de
            // chargement n'est pas retenté en boucle.
            next_model_try = matches!(loaded, Err(AppError::NotFound(_)))
                .then(|| Instant::now() + Duration::from_secs(WAKE_MODEL_RETRY_S));
            let message = match loaded {
                Ok(Some(r)) => {
                    rec = Some(r);
                    rec_for_answer = w.is_empty();
                    None
                }
                Ok(None) => Some(if w.is_empty() {
                    "grammaire de réponse refusée".to_string()
                } else {
                    format!("grammaire refusée : {w}")
                }),
                Err(e) => Some(e.to_string()),
            };
            if let Some(message) = message.filter(|_| !model_error_sent) {
                model_error_sent = true;
                crate::app_warn!("[voice_input] mot déclencheur inactif : {message}");
                let _ = app.emit("voice-input-error", ErrorPayload { message });
            }
        }
        let Some(r) = rec.as_mut() else { continue };
        // Question déjà commencée par le pilote : une voix qui démarre (l'accusé, déjà
        // coupé côté app) ne doit pas jeter le début de sa phrase.
        if muted && !(question_pending && question_started) {
            if !was_muted {
                r.reset();
                wake = Wake::idle();
                // Le bip d'écoute suivra la fin de la voix de l'ingénieur.
                let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                c.answer_signaled = false;
                if c.answer_until.is_some() {
                    c.answer_spoke = true;
                }
            }
            was_muted = true;
            continue;
        }
        // Fin de l'accusé (« je t'écoute ») : la question a de nouveau 6 s pleines.
        if std::mem::take(&mut was_muted) && question_pending && matches!(wake, Wake::Idle(_)) {
            r.reset();
            question_started = false;
            wake = Wake::Awaiting { since: now, buf: Vec::new(), vad: Vad::new() };
            let _ = app.emit("wake-resume", ());
        }
        // Réponse attendue (« oui » / « non ») : on écoute la phrase suivante sans mot.
        if matches!(wake, Wake::Idle(_)) {
            let signal = {
                let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                match c.answer_until {
                    Some(t) if Instant::now() >= t => {
                        c.answer_until = None;
                        None
                    }
                    Some(_) if c.answer_spoke => {
                        let first = !c.answer_signaled;
                        c.answer_signaled = true;
                        Some(first)
                    }
                    _ => None,
                }
            };
            if let Some(first) = signal {
                if first {
                    let _ = app.emit("answer-listen", ());
                }
                r.reset();
                wake = Wake::Awaiting { since: now, buf: Vec::new(), vad: Vad::new() };
            }
        }
        let w = word.as_deref().unwrap_or("");
        // Copie du tampon circulaire, seulement quand on en a besoin.
        let ring_now = || ctl.lock().unwrap_or_else(|e| e.into_inner()).ring.iter().copied().collect::<Vec<i16>>();
        wake = match std::mem::replace(&mut wake, Wake::idle()) {
            Wake::Idle(mut watch) => {
                if watch.step(r, &chunk, w, ring_now) {
                    let _ = app.emit("wake-word", ());
                    r.reset();
                    let buf = ring_now();
                    let mut vad = Vad::new();
                    vad.feed(&buf);
                    Wake::Armed { buf, vad }
                } else {
                    Wake::Idle(watch)
                }
            }
            Wake::Armed { mut buf, mut vad } => {
                buf.extend_from_slice(&chunk);
                vad.feed(&chunk);
                let long = buf.len() as f32 / SR as f32 >= WAKE_MAX_S + RING_S;
                if vad.silence_s().is_some_and(|s| s >= WAKE_END_SILENCE_S) || long {
                    let text = recognize_free_samples(&app, &lang, &buf).unwrap_or_default();
                    match after_wake(&text, w) {
                        // Fausse détection : rien n'est envoyé, la radio reprend.
                        None => {
                            let _ = app.emit("wake-timeout", ());
                            Wake::idle()
                        }
                        Some(rest) if rest.is_empty() => {
                            // L'app fait répondre « je t'écoute » (phrase variée).
                            let _ = app.emit("wake-listening", ());
                            question_pending = true;
                            question_started = false;
                            Wake::Awaiting { since: now, buf: Vec::new(), vad: Vad::new() }
                        }
                        Some(rest) => {
                            let _ = app.emit("wake-utterance", UtterancePayload { text: rest, strict: None });
                            Wake::idle()
                        }
                    }
                } else {
                    Wake::Armed { buf, vad }
                }
            }
            Wake::Awaiting { since, mut buf, mut vad } => {
                vad.feed(&chunk);
                if vad.heard_speech() {
                    // Question commencée : l'accusé pas encore joué est abandonné.
                    if question_pending && !question_started {
                        question_started = true;
                        let _ = app.emit("wake-speaking", ());
                    }
                    if buf.is_empty() {
                        let ring = ring_now();
                        buf.extend_from_slice(&ring[ring.len().saturating_sub(preroll)..]);
                    } else {
                        buf.extend_from_slice(&chunk);
                    }
                    let long = buf.len() as f32 / SR as f32 >= WAKE_MAX_S;
                    if vad.silence_s().is_some_and(|s| s >= WAKE_END_SILENCE_S) || long {
                        let text = recognize_free_samples(&app, &lang, &buf).unwrap_or_default();
                        let (answer, grammar) = {
                            let mut c = ctl.lock().unwrap_or_else(|e| e.into_inner());
                            (c.answer_until.take().is_some(), std::mem::take(&mut c.answer_grammar))
                        };
                        if answer {
                            // « Ingénieur, oui » marche aussi : le mot est retiré.
                            let text = after_wake(&text, w).filter(|r| !r.is_empty()).unwrap_or(text);
                            let strict = answer_strict(&app, &lang, &buf, grammar);
                            let _ = app.emit("answer-utterance", UtterancePayload { text, strict });
                        } else {
                            let _ = app.emit("wake-utterance", UtterancePayload { text, strict: None });
                        }
                        question_pending = false;
                        Wake::idle()
                    } else {
                        Wake::Awaiting { since, buf, vad }
                    }
                } else if (now - since) as f32 / SR as f32 >= WAKE_AWAIT_S {
                    ctl.lock().unwrap_or_else(|e| e.into_inner()).answer_until = None;
                    let _ = app.emit("wake-timeout", ());
                    question_pending = false;
                    Wake::idle()
                } else {
                    Wake::Awaiting { since, buf, vad }
                }
            }
        };
    }
}

/// Micro proposé dans la Config.
#[derive(Clone, Serialize)]
pub struct MicDevice {
    /// Nom Windows (stable d'une session à l'autre) : c'est lui qui est enregistré.
    name: String,
    /// Micro par défaut de Windows en ce moment.
    is_default: bool,
}

/// Micros (entrées) disponibles, dans l'ordre de Windows.
#[tauri::command(async)]
pub fn voice_input_devices() -> Vec<MicDevice> {
    list_devices()
}

/// État du moteur pour la Config (micro qui écoute + vumètre).
#[derive(Serialize)]
pub struct MicStatus {
    /// Micro qui écoute ; vide s'il n'y en a plus (réouverture en cours).
    device: String,
    fallback: bool,
    /// Niveau crête récent (0..1).
    level: f32,
}

/// `None` si le moteur ne tourne pas (micro ouvert à l'appui seulement).
#[tauri::command]
pub fn voice_input_status() -> Option<MicStatus> {
    let slot = engine().lock().unwrap_or_else(|e| e.into_inner());
    let c = slot.as_ref()?.ctl.lock().unwrap_or_else(|e| e.into_inner());
    Some(MicStatus { device: c.device.clone(), fallback: c.fallback, level: c.level })
}

/// Démarre (ou reconfigure) le moteur. `wake_word` = `None` : push-to-talk seul.
/// `device` : nom Windows du micro (vide / `None` = micro par défaut de Windows).
#[tauri::command(async)]
pub fn voice_input_start(
    app: AppHandle,
    lang: String,
    wake_word: Option<String>,
    device: Option<String>,
) -> AppResult<MicOpened> {
    let device = device.unwrap_or_default().trim().to_string();
    let key = format!("{}|{}|{}", lang, wake_word.clone().unwrap_or_default(), device);
    let mut slot = engine().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(e) = slot.as_ref().filter(|e| e.key == key) {
        let c = e.ctl.lock().unwrap_or_else(|e| e.into_inner());
        return Ok(MicOpened { name: c.device.clone(), fallback: c.fallback, restarted: false });
    }
    *slot = None; // arrête l'ancien (Drop) : le micro est libéré avant d'ouvrir le nouveau
    let stop = Arc::new(AtomicBool::new(false));
    let ctl = Arc::new(Mutex::new(Control::new()));
    let (ready_tx, ready_rx) = mpsc::channel();
    let (s2, c2) = (stop.clone(), ctl.clone());
    let join = std::thread::Builder::new()
        .name("voice-input".into())
        .spawn(move || run(app, lang, wake_word, device, s2, c2, ready_tx))
        .map_err(|e| AppError::Internal(e.to_string()))?;
    match ready_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok((name, fallback))) => {
            *slot = Some(Engine { stop, ctl, key, join: Some(join) });
            Ok(MicOpened { name, fallback, restarted: true })
        }
        Ok(Err(e)) => Err(AppError::Internal(format!("micro indisponible : {e}"))),
        Err(_) => {
            stop.store(true, Ordering::SeqCst);
            Err(AppError::Internal("micro : délai d'ouverture dépassé".into()))
        }
    }
}

/// Arrête le moteur (micro fermé).
#[tauri::command]
pub fn voice_input_stop() {
    *engine().lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// L'ingénieur parle : le mot déclencheur n'est pas cherché dans sa voix.
#[tauri::command]
pub fn voice_input_set_muted(muted: bool) {
    if let Some(e) = engine().lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        e.ctl.lock().unwrap_or_else(|e| e.into_inner()).muted = muted;
    }
}

/// L'ingénieur attend une réponse (« oui » / « non ») : pendant `seconds`, la
/// phrase qui suit la fin de sa voix est écoutée sans mot déclencheur. Sans moteur
/// ou sans mot déclencheur (push-to-talk seul) : sans effet.
/// `grammar` : réponses attendues, relues à part (liste fermée).
#[tauri::command]
pub fn voice_input_expect_answer(seconds: f32, grammar: Option<Vec<String>>) {
    if let Some(e) = engine().lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        let mut c = e.ctl.lock().unwrap_or_else(|e| e.into_inner());
        let s = seconds.clamp(1.0, 60.0);
        c.answer_until = Some(Instant::now() + Duration::from_secs_f32(s));
        c.answer_signaled = false;
        // Ingénieur déjà en train de parler : sa voix compte.
        c.answer_spoke = c.muted;
        c.answer_grammar = grammar.unwrap_or_default().into_iter().map(|g| g.trim().to_lowercase()).filter(|g| !g.is_empty()).take(80).collect();
    }
}

/// Début de push-to-talk : capture amorcée avec les 0,5 s qui précèdent l'appui.
/// `auto_send` (mode bascule) : événement `ptt-silence` quand la phrase est finie.
/// Renvoie `false` si le moteur ne tourne pas (l'appelant capte alors lui-même).
#[tauri::command]
pub fn ptt_begin(app: AppHandle, auto_send: bool) -> bool {
    // Dictée rendue au repos : rechargée pendant que le pilote parle.
    super::stt_parakeet::preload(&app);
    let slot = engine().lock().unwrap_or_else(|e| e.into_inner());
    let Some(e) = slot.as_ref() else { return false };
    let mut c = e.ctl.lock().unwrap_or_else(|e| e.into_inner());
    let n = c.ring.len();
    let pre = (PREROLL_S * SR as f32) as usize;
    let buf: Vec<i16> = c.ring.iter().skip(n.saturating_sub(pre)).copied().collect();
    let started_at = c.clock;
    if c.ptt.as_ref().is_some_and(|p| p.ending) {
        c.ptt_done = c.ptt.take();
    }
    c.ptt = Some(PttCapture { buf, auto_send, vad: Vad::new(), sent: false, started_at, ending: false });
    true
}

/// PCM (16 kHz mono) de la dernière prise de parole push-to-talk, gardé pour les
/// notes vocales (`voice_notes.rs`) : la note se dit au push-to-talk, puis le front
/// demande de la conserver. Une seule prise, écrasée à chaque appui.
static LAST_UTTERANCE: Mutex<Option<Vec<i16>>> = Mutex::new(None);

/// Copie la capture (bornée à `MAX_CAPTURE_S`) avant la dictée. Sert aussi à la capture
/// à l'appui du navigateur (moteur arrêté, « Micro prêt » décoché).
pub(crate) fn remember_utterance(buf: &[i16]) {
    let n = buf.len().min((MAX_CAPTURE_S * SR as f32) as usize);
    if let Ok(mut g) = LAST_UTTERANCE.lock() {
        *g = Some(buf[..n].to_vec());
    }
}

/// Retire (et rend) la dernière prise de parole push-to-talk.
pub(crate) fn take_last_utterance() -> Option<Vec<i16>> {
    LAST_UTTERANCE.lock().ok()?.take()
}

/// Traîne minimale après le relâchement du bouton (s) : la dernière syllabe part souvent
/// avec le doigt. Prolongée tant que la voix porte, jusqu'à `PTT_TRAIL_MAX_S`.
const PTT_TRAIL_S: f32 = 0.25;
const PTT_TRAIL_MAX_S: f32 = 0.75;
/// Pas de vérification de la traîne prolongée (s).
const PTT_TRAIL_STEP_S: f32 = 0.05;

/// RMS de blocs de 20 ms.
fn block_rms(buf: &[i16]) -> Vec<f32> {
    buf.chunks(SR / 50)
        .map(|b| (b.iter().map(|&x| (x as f32) * (x as f32)).sum::<f32>() / b.len().max(1) as f32).sqrt())
        .collect()
}

/// La voix porte-t-elle encore en fin de capture ? Le dernier 50 ms doit atteindre
/// max(20 % du niveau de voix, 3 × le bruit de fond) de la capture (niveau de voix =
/// 9e décile des blocs de 20 ms, bruit = 1er décile).
pub(crate) fn trail_continues(buf: &[i16]) -> bool {
    let tail = SR / 20;
    if buf.len() < tail * 4 {
        return false;
    }
    let mut blocks = block_rms(&buf[..buf.len() - tail]);
    blocks.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let q = |f: f32| blocks[((blocks.len() - 1) as f32 * f).round() as usize];
    let (voice, ambient) = (q(0.9), q(0.1));
    if voice < 200.0 {
        return false; // capture muette : rien à prolonger
    }
    let last = block_rms(&buf[buf.len() - tail..]).into_iter().fold(0.0f32, f32::max);
    last >= (0.2 * voice).max(3.0 * ambient)
}

/// Termine la capture push-to-talk en gardant une courte traîne après le relâchement.
/// `None` si aucune capture en cours (ou annulée pendant la traîne). La bascule
/// (`auto_send`) attend déjà le silence : pas de traîne.
fn take_ptt_with_trail() -> Option<Vec<i16>> {
    /// La voix porte encore sur CETTE capture (`id` = début) ; false si un nouvel appui
    /// l'a mise de côté ou si elle n'existe plus.
    fn more(id: usize) -> bool {
        let slot = engine().lock().unwrap_or_else(|e| e.into_inner());
        let Some(e) = slot.as_ref() else { return false };
        let c = e.ctl.lock().unwrap_or_else(|e| e.into_inner());
        c.ptt.as_ref().is_some_and(|p| p.started_at == id && trail_continues(&p.buf))
    }
    let (auto, id) = {
        let slot = engine().lock().unwrap_or_else(|e| e.into_inner());
        let mut c = slot.as_ref()?.ctl.lock().unwrap_or_else(|e| e.into_inner());
        let p = c.ptt.as_mut()?;
        p.ending = true;
        (p.auto_send, p.started_at)
    };
    if !auto {
        std::thread::sleep(std::time::Duration::from_secs_f32(PTT_TRAIL_S));
        let mut waited = PTT_TRAIL_S;
        while waited < PTT_TRAIL_MAX_S && more(id) {
            std::thread::sleep(std::time::Duration::from_secs_f32(PTT_TRAIL_STEP_S));
            waited += PTT_TRAIL_STEP_S;
        }
    }
    let slot = engine().lock().unwrap_or_else(|e| e.into_inner());
    let mut c = slot.as_ref()?.ctl.lock().unwrap_or_else(|e| e.into_inner());
    if c.ptt.as_ref().is_some_and(|p| p.started_at == id) {
        return c.ptt.take().map(|p| p.buf);
    }
    if c.ptt_done.as_ref().is_some_and(|p| p.started_at == id) {
        return c.ptt_done.take().map(|p| p.buf);
    }
    None
}

/// Fin de push-to-talk : dictée de la capture. `None` si aucune capture en cours.
#[tauri::command(async)]
pub fn ptt_end(app: AppHandle, lang: String) -> AppResult<Option<String>> {
    let Some(buf) = take_ptt_with_trail() else { return Ok(None) };
    remember_utterance(&buf);
    recognize_free_samples(&app, &lang, &buf).map(Some)
}

/// Les deux lectures d'une même prise de parole.
#[derive(serde::Serialize)]
pub struct PttTexts {
    /// Dictée libre (questions, phrases naturelles).
    free: String,
    /// Reconnaissance stricte sur la liste des commandes (plus sûre dans le bruit) ;
    /// vide si aucune grammaire n'est fournie.
    strict: String,
    /// Confiance moyenne des mots de la dictée libre (0..1), `None` sans mot reconnu.
    confidence: Option<f32>,
    /// Pic absolu de la capture (0 = silence numérique : micro coupé ou mal choisi).
    peak: i32,
    /// Durée de la capture (s).
    seconds: f32,
}

/// Fin de push-to-talk, **double lecture** : la même capture passe à la dictée
/// libre et à la grammaire fermée des commandes (`grammar`). L'appelant choisit
/// (libre d'abord, stricte en secours). `None` si aucune capture en cours.
#[tauri::command(async)]
pub fn ptt_end_dual(app: AppHandle, lang: String, grammar: Vec<String>) -> AppResult<Option<PttTexts>> {
    let Some(buf) = take_ptt_with_trail() else { return Ok(None) };
    remember_utterance(&buf);
    // Les deux lectures portent sur le MÊME audio et sont indépendantes : en série,
    // elles doublaient la latence de chaque prise de parole. Une grammaire en échec
    // ne doit pas faire perdre la dictée libre (d'où le unwrap_or_default).
    let (free, strict) = std::thread::scope(|s| {
        let free = s.spawn(|| recognize_free_samples_conf(&app, &lang, &buf));
        let strict = s.spawn(|| recognize_grammar_samples(&app, &lang, &buf, &grammar).unwrap_or_default());
        let strict = strict.join().unwrap_or_default();
        let free = free
            .join()
            .unwrap_or_else(|_| Err(AppError::Internal("reconnaissance interrompue".to_string())));
        (free, strict)
    });
    let (free, confidence) = free?;
    let peak = buf.iter().map(|&x| (x as i32).abs()).max().unwrap_or(0);
    let seconds = buf.len() as f32 / SR as f32;
    Ok(Some(PttTexts { free, strict, confidence, peak, seconds }))
}

/// Abandonne la capture push-to-talk en cours (rien n'est dicté).
#[tauri::command]
pub fn ptt_cancel() {
    if let Some(e) = engine().lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        e.ctl.lock().unwrap_or_else(|e| e.into_inner()).ptt = None;
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn ptt_trail_follows_voice() {
        use super::{trail_continues, SR};
        let tone = |n: usize, amp: f32| -> Vec<i16> { (0..n).map(|i| ((i as f32 * 0.3).sin() * amp) as i16).collect() };
        // Bruit de fond, voix, puis fin de capture encore en voix : on prolonge.
        let mut v = tone(SR / 5, 50.0);
        v.extend(tone(SR, 6000.0));
        assert!(trail_continues(&v), "voix qui porte encore");
        // Même début, puis 100 ms de silence : la phrase est finie.
        v.extend(tone(SR / 10, 50.0));
        assert!(!trail_continues(&v), "silence en fin de capture");
        // Capture muette : jamais prolongée.
        assert!(!trail_continues(&vec![0i16; SR]), "micro muet");
        assert!(!trail_continues(&tone(SR / 50, 6000.0)), "capture trop courte");
    }

    use super::*;

    #[test]
    fn resampler_48k_to_16k() {
        let mut r = Resampler::new(48_000);
        let mut out = Vec::new();
        r.process(&vec![0.5; 4800], &mut out);
        assert_eq!(out.len(), 1600);
        assert!(out.iter().all(|&s| (s - 16383).abs() <= 1));
        // Blocs successifs : aucun échantillon perdu.
        let mut r = Resampler::new(44_100);
        let mut n = 0;
        for _ in 0..10 {
            let mut o = Vec::new();
            r.process(&vec![0.0; 441], &mut o);
            n += o.len();
        }
        assert!((1599..=1601).contains(&n), "{n}");
    }

    #[test]
    fn vad_detects_speech_then_silence() {
        let mut v = Vad::new();
        v.feed(&vec![10i16; SR]); // 1 s de bruit faible
        assert!(!v.heard_speech());
        let tone: Vec<i16> = (0..SR / 2).map(|i| if i % 2 == 0 { 6000 } else { -6000 }).collect();
        v.feed(&tone);
        assert!(v.heard_speech());
        v.feed(&vec![10i16; SR]);
        let s = v.silence_s().unwrap();
        assert!((0.95..=1.05).contains(&s), "{s}");
    }

    #[test]
    fn wake_word_matching() {
        assert!(has_wake("[unk] ingénieur", "Ingénieur"));
        assert!(has_wake("ingenieur", "ingénieur"));
        assert!(!has_wake("ingénieurs", "ingénieur"));
        assert!(!has_wake("", "ingénieur"));
        assert!(has_wake("radio check", "radio check"));
        assert_eq!(after_wake("ingénieur juste l'essentiel", "ingénieur").as_deref(), Some("juste l'essentiel"));
        assert_eq!(after_wake("euh ingénieur on se bat", "Ingénieur").as_deref(), Some("on se bat"));
        assert_eq!(after_wake("ingénieur", "ingénieur").as_deref(), Some(""));
        assert_eq!(after_wake("ingénieurs état des pneus", "ingénieur").as_deref(), Some("état des pneus"));
        assert_eq!(after_wake("radio check carburant", "Radio check").as_deref(), Some("carburant"));
        // Mot absent de la dictée libre : fausse détection, rien n'est envoyé.
        assert_eq!(after_wake("douze pour cent", "ingénieur"), None);
        assert_eq!(after_wake("", "ingénieur"), None);
        assert_eq!(after_wake("ingénieux", "ingénieur"), None);
    }

    #[test]
    fn strict_answer_is_kept_only_when_clean() {
        assert_eq!(clean_answer(" oui ").as_deref(), Some("oui"));
        assert_eq!(clean_answer("[unk]"), None);
        assert_eq!(clean_answer("oui [unk]"), None);
        assert_eq!(clean_answer(""), None);
    }

    #[test]
    fn answer_without_or_with_wake_word() {
        // Réponse à un ordre relu : « oui » seul ou « ingénieur, oui ».
        let pick = |text: &str| after_wake(text, "ingénieur").filter(|r| !r.is_empty()).unwrap_or(text.to_string());
        assert_eq!(pick("oui"), "oui");
        assert_eq!(pick("ingénieur oui"), "oui");
        assert_eq!(pick("ingénieur"), "ingénieur");
    }

    /// « l'ingénieur » : d'un bloc ou en deux, le mot est reconnu, avec ou sans élision.
    #[test]
    fn wake_word_after_elision() {
        for text in ["l'ingénieur juste l'essentiel", "l' ingénieur juste l'essentiel", "l ingénieur juste l'essentiel"] {
            assert_eq!(after_wake(text, "ingénieur").as_deref(), Some("juste l'essentiel"), "{text}");
            assert_eq!(after_wake(text, "l'ingénieur").as_deref(), Some("juste l'essentiel"), "{text}");
        }
        assert_eq!(after_wake("L'ingénieur", "ingénieur").as_deref(), Some(""));
        assert_eq!(after_wake("l’ingénieur carburant", "ingénieur").as_deref(), Some("carburant"));
        assert_eq!(after_wake("Dis à l'ingénieur, on se bat", "ingénieur").as_deref(), Some("on se bat"));
        assert_eq!(after_wake("l'ingegnere benzina", "ingegnere").as_deref(), Some("benzina"));
        // L'élision n'ouvre pas la porte à un autre mot.
        assert_eq!(after_wake("l'ingénieux carburant", "ingénieur"), None);
        assert_eq!(after_wake("l'essentiel", "ingénieur"), None);
    }

    /// Fausse oreille. Un bloc = 10 ms : 0 silence, 1 bruit, 2 le mot (0,5 s d'affilée).
    struct FakeEar {
        open: Vec<i16>,
        /// Plus longue phrase relue : c'est elle qui fait le coût du guet.
        longest: usize,
        /// Silence (blocs) et longueur (blocs) qui finissent une phrase.
        silence: usize,
        limit: usize,
    }

    impl FakeEar {
        fn new(silence: usize, limit: usize) -> Self {
            Self { open: Vec::new(), longest: 0, silence, limit }
        }
        fn text(&self) -> String {
            let word = self.open.split(|&b| b != 2).any(|run| run.len() >= 50);
            if word { "[unk] ingénieur" } else { "[unk]" }.to_string()
        }
    }

    impl Ear for FakeEar {
        fn hear(&mut self, samples: &[i16]) -> bool {
            self.open.extend(samples.iter().step_by(SR / 100));
            let quiet = self.open.iter().rev().take_while(|&&b| b == 0).count();
            quiet >= self.silence || self.open.len() >= self.limit
        }
        fn partial(&mut self) -> String {
            self.longest = self.longest.max(self.open.len());
            self.text()
        }
        fn close(&mut self) {
            self.open.clear();
        }
    }

    /// Passe des blocs de 10 ms au guet ; blocs où le mot est entendu (le guet repart alors
    /// de zéro, comme dans la boucle du micro).
    fn watch_all(ear: &mut FakeEar, blocks: &[i16], word: &str) -> Vec<usize> {
        let (mut watch, mut heard) = (Watch::default(), Vec::new());
        for (i, &b) in blocks.iter().enumerate() {
            let recent = || {
                let from = (i + 1).saturating_sub((RING_S * 100.0) as usize);
                blocks[from..=i].iter().flat_map(|&b| vec![b; SR / 100]).collect()
            };
            if watch.step(ear, &vec![b; SR / 100], word, recent) {
                heard.push(i);
                ear.open.clear();
                watch = Watch::default();
            }
        }
        heard
    }

    /// Trois minutes sans parole : la phrase relue à chaque bloc ne doit pas grossir, et le
    /// mot dit ensuite est entendu (audit du 01/01, J-1).
    #[test]
    fn wake_watch_never_grows() {
        let minutes = 3 * 60 * 100;
        for (bruit, silence, limit, longest) in [
            (0, 50, usize::MAX, 110), // silence : close à chaque fin de phrase (mot compris)
            (1, 50, 2000, 2000),     // bruit continu : le moteur coupe à 20 s
            (1, usize::MAX, usize::MAX, 3000), // moteur qui ne coupe jamais : 30 s
        ] {
            let mut ear = FakeEar::new(silence, limit);
            let mut blocks = vec![bruit; minutes];
            blocks.extend([2; 60]);
            blocks.extend([bruit; 100]);
            let heard = watch_all(&mut ear, &blocks, "ingénieur");
            assert_eq!(heard.len(), 1, "mot entendu une fois, et une seule");
            assert!((minutes..minutes + 60).contains(&heard[0]), "pendant qu'il est dit");
            assert!(ear.longest <= longest, "phrase de {} blocs relue", ear.longest);
        }
    }

    /// Phrase coupée d'office au milieu du mot : il est quand même entendu, une seule fois.
    #[test]
    fn wake_word_across_a_cut() {
        for limit in [2000, usize::MAX] {
            let cut = limit.min(3000);
            for start in (cut - 70..cut + 10).step_by(5) {
                let mut blocks = vec![1; start];
                blocks.extend([2; 60]);
                blocks.extend([1; 1000]);
                let heard = watch_all(&mut FakeEar::new(usize::MAX, limit), &blocks, "ingénieur");
                assert_eq!(heard.len(), 1, "coupure à {cut}, mot à {start}");
                assert!(heard[0] < start + 70, "sans attendre la phrase suivante");
            }
        }
        // Sans mot déclencheur (réponse « oui » attendue), le guet ne déclenche jamais.
        assert!(watch_all(&mut FakeEar::new(50, 2000), &[2; 300], "").is_empty());
    }

    /// Vrai moteur, son enregistré : coût du guet et mots entendus. `WAKE_WAV` = fichier brut
    /// 16 kHz mono 16 bits, `WAKE_LANG` et `WAKE_WORD` au besoin.
    #[test]
    #[ignore = "nécessite un modèle vocal (resources/stt) et WAKE_WAV"]
    fn wake_watch_with_the_real_engine() {
        let var = |k: &str, d: &str| std::env::var(k).unwrap_or(d.to_string());
        let (lang, word) = (var("WAKE_LANG", "fr"), var("WAKE_WORD", "ingénieur"));
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/stt/models").join(lang);
        let model = vosk::Model::new(dir.to_string_lossy()).expect("modèle vocal");
        let raw = std::fs::read(std::env::var("WAKE_WAV").expect("WAKE_WAV")).unwrap();
        let sound: Vec<i16> = raw.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect();
        let mut rec = Recognizer::new_with_grammar(&model, SR as f32, &[&word, "[unk]"]).unwrap();
        let (mut watch, mut heard, step) = (Watch::default(), Vec::new(), SR / 100);
        let mut slowest = 0f32;
        for (minute, part) in sound.chunks(SR * 60).enumerate() {
            let t = Instant::now();
            for (i, chunk) in part.chunks(step).enumerate() {
                let end = minute * SR * 60 + i * step + chunk.len();
                let recent = || sound[end.saturating_sub((RING_S * SR as f32) as usize)..end].to_vec();
                if watch.step(&mut rec, chunk, &word, recent) {
                    heard.push(end as f32 / SR as f32);
                    rec.reset();
                    watch = Watch::default();
                }
            }
            slowest = slowest.max(t.elapsed().as_secs_f32() / (part.len() as f32 / SR as f32));
        }
        println!("mot entendu à {heard:.1?} s ; minute la plus chère : {:.1} % d'un cœur", slowest * 100.0);
        assert!(slowest < 0.2, "le guet prend du retard");
    }

    #[test]
    fn device_picking() {
        let names: Vec<String> =
            ["Microphone (Realtek(R) Audio)", "Casque (HyperX Cloud)", "casque (hyperx cloud)"]
                .iter()
                .map(|s| s.to_string())
                .collect();
        assert_eq!(pick_device(&names, ""), None);
        assert_eq!(pick_device(&names, "   "), None);
        assert_eq!(pick_device(&names, "Casque (HyperX Cloud)"), Some(1));
        // Le nom exact l'emporte sur la casse.
        assert_eq!(pick_device(&names, "casque (hyperx cloud)"), Some(2));
        assert_eq!(pick_device(&names, " MICROPHONE (REALTEK(R) AUDIO) "), Some(0));
        assert_eq!(pick_device(&names, "Micro USB débranché"), None);
    }

    #[test]
    fn peak_level_range() {
        assert_eq!(peak_level(&[]), 0.0);
        assert_eq!(peak_level(&[0, 0]), 0.0);
        assert!((peak_level(&[100, -16384, 200]) - 0.5).abs() < 1e-6);
        assert!((peak_level(&[i16::MIN]) - 1.0).abs() < 1e-6);
    }
}

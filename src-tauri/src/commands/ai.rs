//! Proxy HTTP pour l'AI Coach.
//!
//! Tous les appels aux fournisseurs d'IA (Google, Ollama, etc.) passent par le
//! backend Rust plutôt que par `fetch` dans la WebView. Deux raisons :
//!   1. **CORS** : plusieurs fournisseurs refusent les requêtes navigateur
//!      (Anthropic notamment). Côté process Rust, pas de politique CORS.
//!   2. **Clé API** : elle ne transite jamais par les logs réseau de la WebView.
//!
//! Le backend ne connaît **pas** les fournisseurs : il relaie une requête
//! générique (URL + en-têtes + corps JSON) entièrement construite côté frontend
//! (`src/lib/ai/providers/*`). Ajouter un fournisseur = du TypeScript, jamais du
//! Rust.

use crate::db::{self, DbState};
use crate::error::AppError;
use tauri::State;

// ===========================================================================
// Clés API. Elles vivent dans le coffre Windows (`secret_vault`, audit 6.4).
// Le chiffrement ci-dessous (clé dérivée de la machine : une obfuscation, pas un
// coffre) ne sert plus qu'à relire les clés rangées dans la base par une version
// antérieure, et de repli là où le coffre n'existe pas.
// ===========================================================================

const KEY_ENC: &str = "ai_api_key_enc";
const KEY_LEGACY: &str = "ai_api_key"; // ancien stockage en clair (migration douce)
// Clé du coach VOCAL quand il utilise un fournisseur DIFFÉRENT de l'analyse.
const VOICE_KEY_ENC: &str = "ai_voice_api_key_enc";

fn machine_key() -> [u8; 32] {
    use ring::digest;
    let host = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_default();
    let user = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_default();
    let mut ctx = digest::Context::new(&digest::SHA256);
    ctx.update(b"lmu-stats-viewer-v3-ai-key-salt");
    ctx.update(host.as_bytes());
    ctx.update(user.as_bytes());
    let d = ctx.finish();
    let mut k = [0u8; 32];
    k.copy_from_slice(d.as_ref());
    k
}

fn to_hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        s.push_str(&format!("{b:02x}"));
    }
    s
}

fn from_hex(s: &str) -> Option<Vec<u8>> {
    // Chiffres hexadécimaux seulement : découper par octets une chaîne non ASCII
    // (valeur de configuration abîmée) tomberait au milieu d'un caractère → panique.
    if s.len() % 2 != 0 || !s.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok())
        .collect()
}

pub(crate) fn encrypt_key(plain: &str) -> Result<String, AppError> {
    use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM, NONCE_LEN};
    use ring::rand::{SecureRandom, SystemRandom};
    let unbound = UnboundKey::new(&AES_256_GCM, &machine_key())
        .map_err(|_| AppError::Internal("aead key".into()))?;
    let lk = LessSafeKey::new(unbound);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    SystemRandom::new()
        .fill(&mut nonce_bytes)
        .map_err(|_| AppError::Internal("rng".into()))?;
    let mut in_out = plain.as_bytes().to_vec();
    lk.seal_in_place_append_tag(
        Nonce::assume_unique_for_key(nonce_bytes),
        Aad::empty(),
        &mut in_out,
    )
    .map_err(|_| AppError::Internal("seal".into()))?;
    let mut out = nonce_bytes.to_vec();
    out.extend_from_slice(&in_out);
    Ok(to_hex(&out))
}

pub(crate) fn decrypt_key(hex: &str) -> Result<String, AppError> {
    use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM, NONCE_LEN};
    let bytes = from_hex(hex).ok_or_else(|| AppError::Internal("hex".into()))?;
    if bytes.len() <= NONCE_LEN {
        return Err(AppError::Internal("ciphertext trop court".into()));
    }
    let (nb, ct) = bytes.split_at(NONCE_LEN);
    let mut nonce_arr = [0u8; NONCE_LEN];
    nonce_arr.copy_from_slice(nb);
    let unbound = UnboundKey::new(&AES_256_GCM, &machine_key())
        .map_err(|_| AppError::Internal("aead key".into()))?;
    let lk = LessSafeKey::new(unbound);
    let mut buf = ct.to_vec();
    let plain = lk
        .open_in_place(Nonce::assume_unique_for_key(nonce_arr), Aad::empty(), &mut buf)
        .map_err(|_| AppError::Internal("decrypt".into()))?;
    Ok(String::from_utf8_lossy(plain).to_string())
}

/// Range un secret. Dans le coffre Windows quand il est disponible — la base n'en
/// garde alors aucune trace ; sinon (autre système, coffre refusé) dans la base,
/// chiffré comme avant. Vide = le secret est effacé partout.
fn store_secret(db: &DbState, cfg_key: &str, value: &str) -> Result<(), AppError> {
    use super::secret_vault as vault;
    if value.is_empty() {
        vault::delete(cfg_key);
        return db::config_set(db, cfg_key, "");
    }
    if vault::put(cfg_key, value) {
        return db::config_set(db, cfg_key, "");
    }
    vault::delete(cfg_key);
    db::config_set(db, cfg_key, &encrypt_key(value)?)
}

/// Lit un secret ("" s'il est absent). Un secret encore dans la base (version
/// antérieure) est déplacé dans le coffre à la première lecture, puis retiré de la base.
fn load_secret(db: &DbState, cfg_key: &str) -> Result<String, AppError> {
    use super::secret_vault as vault;
    if let Some(v) = vault::get(cfg_key) {
        return Ok(v);
    }
    let Some(enc) = db::config_get(db, cfg_key)?.filter(|e| !e.is_empty()) else {
        return Ok(String::new());
    };
    // Échec de déchiffrement (base copiée d'une autre machine) → clé vide.
    let plain = decrypt_key(&enc).unwrap_or_default();
    if !plain.is_empty() && vault::put(cfg_key, &plain) {
        db::config_set(db, cfg_key, "")?;
    }
    Ok(plain)
}

/// Très ancien stockage en clair de la clé principale : déplacé une fois vers le
/// stockage courant, puis effacé de la base. Sans effet s'il n'existe pas.
fn migrate_legacy_key(db: &DbState) -> Result<(), AppError> {
    let Some(old) = db::config_get(db, KEY_LEGACY)?.filter(|v| !v.is_empty()) else {
        return Ok(());
    };
    if load_secret(db, KEY_ENC)?.is_empty() {
        store_secret(db, KEY_ENC, &old)?;
    }
    db::config_set(db, KEY_LEGACY, "")
}

/// Stocke la clé API (vide = on efface l'entrée).
#[tauri::command]
pub fn ai_set_key(value: String, db: State<'_, DbState>) -> Result<(), AppError> {
    store_secret(&db, KEY_ENC, &value)
}

/// Lit la clé API.
#[tauri::command]
pub fn ai_get_key(db: State<'_, DbState>) -> Result<String, AppError> {
    migrate_legacy_key(&db)?;
    load_secret(&db, KEY_ENC)
}

/// Lit la clé API du coach vocal ("" si absente).
#[tauri::command]
pub fn ai_get_voice_key(db: State<'_, DbState>) -> Result<String, AppError> {
    load_secret(&db, VOICE_KEY_ENC)
}

/// Valide un id de fournisseur custom avant d'en dériver une clé de config
/// (`ai_key_enc_<id>`) : alphanumérique + tirets/underscores, borné.
fn provider_config_key(provider_id: &str) -> Result<String, AppError> {
    let ok = !provider_id.is_empty()
        && provider_id.len() <= 64
        && provider_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !ok {
        return Err(AppError::Internal(format!(
            "id de fournisseur invalide: {provider_id}"
        )));
    }
    Ok(format!("ai_key_enc_{provider_id}"))
}

/// Stocke la clé API d'un fournisseur (vide = efface).
#[tauri::command]
pub fn ai_set_provider_key(
    provider_id: String,
    value: String,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    store_secret(&db, &provider_config_key(&provider_id)?, &value)
}

/// Lit la clé API d'un fournisseur ("" si absente).
#[tauri::command]
pub fn ai_get_provider_key(
    provider_id: String,
    db: State<'_, DbState>,
) -> Result<String, AppError> {
    load_secret(&db, &provider_config_key(&provider_id)?)
}

fn build_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .redirect(same_host_redirects())
        .build()
        .map_err(|e| AppError::Internal(format!("client HTTP IA: {e}")))
}

/// Client dédié au **streaming**.
///
/// Un `timeout` global s'applique à la requête ET à la lecture du corps. Sur un
/// flux, cela veut dire « la réponse complète doit tenir en 60 s » : une analyse
/// détaillée sur un modèle de raisonnement était donc coupée en plein milieu,
/// et l'utilisateur voyait une erreur réseau après avoir lu 80 % du texte.
/// On borne ici ce qui doit l'être — l'établissement de la connexion et le
/// **silence** entre deux paquets — sans jamais limiter la durée totale.
fn build_stream_client() -> Result<reqwest::Client, AppError> {
    reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        // Délai d'inactivité : un flux vivant réarme ce compteur à chaque paquet.
        .read_timeout(std::time::Duration::from_secs(90))
        .redirect(same_host_redirects())
        .build()
        .map_err(|e| AppError::Internal(format!("client HTTP IA: {e}")))
}

/// Hôtes des fournisseurs d'IA proposés par l'app (`src/lib/ai/providers/`).
const AI_HOSTS: &[&str] = &[
    "api.anthropic.com",
    "generativelanguage.googleapis.com",
    "api.openai.com",
    "api.deepseek.com",
    "api.mistral.ai",
    "openrouter.ai",
    "api.groq.com",
    "integrate.api.nvidia.com",
    "router.huggingface.co",
    "api.z.ai",
    "api.cohere.ai",
    "ollama.com",
    "oai.endpoints.kepler.ai.cloud.ovh.net",
    "api.kilo.ai",
    "api.llm7.io",
];

/// Clé de config des fournisseurs personnalisés (JSON `[{ id, name, baseUrl }]`).
const CUSTOM_PROVIDERS_KEY: &str = "ai_custom_providers";

fn is_loopback(u: &reqwest::Url) -> bool {
    let Some(host) = u.host_str() else { return false };
    if host.eq_ignore_ascii_case("localhost") {
        return true;
    }
    // Une IPv6 est rendue entre crochets par `host_str`.
    host.trim_start_matches('[')
        .trim_end_matches(']')
        .parse::<std::net::IpAddr>()
        .is_ok_and(|ip| ip.is_loopback())
}

/// Adresses de base des fournisseurs personnalisés enregistrés par l'utilisateur.
fn custom_bases(json: Option<&str>) -> Vec<reqwest::Url> {
    let Some(json) = json else { return Vec::new() };
    let Ok(serde_json::Value::Array(defs)) = serde_json::from_str::<serde_json::Value>(json) else {
        return Vec::new();
    };
    defs.iter()
        .filter_map(|d| d.get("baseUrl")?.as_str())
        .filter_map(|s| reqwest::Url::parse(s.trim()).ok())
        .collect()
}

/// Valide l'adresse d'un appel IA **avant** toute requête : la commande reçoit son URL
/// de la fenêtre, et un contenu injecté dans la page ne doit pas pouvoir lui faire
/// joindre n'importe quelle machine (réseau local compris).
///
/// Acceptés : en `https`, les fournisseurs proposés (`AI_HOSTS`) ; en `http` ou `https`,
/// la boucle locale (Ollama, LM Studio) ; et, avec le même schéma, le même hôte et le
/// même port, les fournisseurs personnalisés que l'utilisateur a enregistrés.
fn check_ai_url(url: &str, custom_json: Option<&str>) -> Result<reqwest::Url, AppError> {
    let refused = |host: &str| AppError::Internal(format!("hôte IA non autorisé : {host}"));
    let u = reqwest::Url::parse(url).map_err(|_| AppError::Internal("URL IA invalide".into()))?;
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    if host.is_empty() || !u.username().is_empty() || u.password().is_some() {
        return Err(refused(&host));
    }
    let https = u.scheme() == "https";
    if !https && u.scheme() != "http" {
        return Err(refused(&host));
    }
    if is_loopback(&u) || (https && AI_HOSTS.contains(&host.as_str())) {
        return Ok(u);
    }
    let declared = custom_bases(custom_json).iter().any(|b| {
        b.scheme() == u.scheme()
            && b.host_str().is_some_and(|h| h.eq_ignore_ascii_case(&host))
            && b.port_or_known_default() == u.port_or_known_default()
    });
    if declared {
        Ok(u)
    } else {
        Err(refused(&host))
    }
}

/// Lit les fournisseurs personnalisés puis valide l'adresse (voir `check_ai_url`).
fn allowed_ai_url(db: &DbState, url: &str) -> Result<reqwest::Url, AppError> {
    let custom = db::config_get(db, CUSTOM_PROVIDERS_KEY)?;
    check_ai_url(url, custom.as_deref())
}

/// Une redirection n'est suivie que vers le même hôte : sinon un hôte autorisé
/// pourrait renvoyer la requête (et sa clé) ailleurs.
fn same_host_redirects() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        let same = attempt
            .previous()
            .last()
            .is_some_and(|prev| prev.host_str() == attempt.url().host_str() && prev.scheme() == attempt.url().scheme());
        if same && attempt.previous().len() < 5 {
            attempt.follow()
        } else {
            attempt.stop()
        }
    })
}

/// Message d'erreur réseau **sans l'URL**.
///
/// `reqwest` inclut l'URL complète dans l'affichage de ses erreurs. Comme la clé
/// d'API de Google voyage en paramètre d'URL, un simple `{e}` la recopiait dans
/// un message affiché à l'écran — donc dans la moindre capture d'écran envoyée
/// pour signaler un bug.
fn net_err(context: &str, e: reqwest::Error) -> AppError {
    // reqwest ne dit pas « délai dépassé » dans son texte : l'écran en a besoin pour
    // passer au modèle de secours (`withBusyRelay`).
    let late = if e.is_timeout() { " (timeout)" } else { "" };
    AppError::Internal(format!("{context}: {}{late}", e.without_url()))
}

/// Tronque un corps d'erreur : certains fournisseurs renvoient une page HTML
/// entière sur un 502, illisible dans une bulle d'erreur.
pub(crate) fn truncate_body(text: &str) -> String {
    const MAX: usize = 500;
    if text.chars().count() <= MAX {
        return text.to_string();
    }
    let cut: String = text.chars().take(MAX).collect();
    format!("{cut}…")
}

pub(crate) fn header_map(headers: Vec<(String, String)>) -> Result<reqwest::header::HeaderMap, AppError> {
    use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
    let mut map = HeaderMap::new();
    for (k, v) in headers {
        let name = HeaderName::from_bytes(k.as_bytes())
            .map_err(|e| AppError::Internal(format!("en-tête invalide '{k}': {e}")))?;
        // `Host` détournerait la requête sur un autre site du même serveur ; `Cookie`
        // n'a rien à faire dans un appel d'API.
        if name == reqwest::header::HOST || name == reqwest::header::COOKIE {
            return Err(AppError::Internal(format!("en-tête refusé : {k}")));
        }
        let value = HeaderValue::from_str(&v)
            .map_err(|e| AppError::Internal(format!("valeur d'en-tête invalide pour '{k}': {e}")))?;
        map.insert(name, value);
    }
    Ok(map)
}

/// Lit la réponse en distinguant les erreurs HTTP. En cas d'échec, le message
/// commence par `HTTP <code>:` pour que le frontend reconnaisse 401/402/429/5xx.
async fn read_json(resp: reqwest::Response) -> Result<serde_json::Value, AppError> {
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| net_err("lecture réponse IA", e))?;
    if !status.is_success() {
        return Err(AppError::Internal(format!(
            "HTTP {}: {}",
            status.as_u16(),
            truncate_body(&text)
        )));
    }
    serde_json::from_str(&text).map_err(|e| {
        AppError::Parse(format!(
            "JSON réponse IA invalide: {e} — corps: {}",
            truncate_body(&text)
        ))
    })
}

/// Appel chat (POST JSON) vers un fournisseur d'IA. Non-streaming (Phase 1) ;
/// le streaming SSE/NDJSON arrivera avec le mode Live (Phase 3).
#[tauri::command]
pub async fn ai_chat(
    url: String,
    headers: Vec<(String, String)>,
    body: serde_json::Value,
    db: State<'_, DbState>,
) -> Result<serde_json::Value, AppError> {
    let url = allowed_ai_url(&db, &url)?;
    let resp = build_client()?
        .post(url)
        .headers(header_map(headers)?)
        .json(&body)
        .send()
        .await
        .map_err(|e| net_err("requête chat IA", e))?;
    read_json(resp).await
}

/// Flux IA en cours, pour « Stop » : sa poignée d'arrêt, ou `None` si l'arrêt est arrivé
/// avant le départ du flux (les deux commandes sont asynchrones, leur ordre n'est pas garanti).
type Streams = std::collections::HashMap<String, Option<futures_util::future::AbortHandle>>;

fn streams() -> std::sync::MutexGuard<'static, Streams> {
    static MAP: std::sync::OnceLock<std::sync::Mutex<Streams>> = std::sync::OnceLock::new();
    MAP.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner())
}

/// Arrêts en avance gardés au plus : un arrêt arrivé après la fin de son flux ne sert à rien.
const EARLY_STOPS_MAX: usize = 16;

fn cancel_stream(id: &str) {
    let mut map = streams();
    if let Some(entry) = map.get(id) {
        if let Some(handle) = entry {
            handle.abort();
        }
        return;
    }
    if map.values().filter(|v| v.is_none()).count() >= EARLY_STOPS_MAX {
        map.retain(|_, v| v.is_some());
    }
    map.insert(id.to_string(), None);
}

/// Mène `job` au bout, ou l'abandonne dès que `cancel_stream(id)` est appelé : la réponse HTTP
/// est alors lâchée, la connexion fermée, et le fournisseur cesse de générer.
async fn run_cancellable<F>(id: &str, job: F) -> Result<(), AppError>
where
    F: std::future::Future<Output = Result<(), AppError>>,
{
    struct Forget<'a>(&'a str);
    impl Drop for Forget<'_> {
        fn drop(&mut self) {
            streams().remove(self.0);
        }
    }
    let (handle, registration) = futures_util::future::AbortHandle::new_pair();
    let stopped_early = matches!(streams().insert(id.to_string(), Some(handle)), Some(None));
    let _forget = Forget(id);
    if stopped_early {
        return Ok(());
    }
    futures_util::future::Abortable::new(job, registration).await.unwrap_or(Ok(()))
}

/// « Stop » dans le Coach IA : coupe la requête de ce flux (elle continuait, facturée).
#[tauri::command]
pub fn ai_chat_stream_cancel(stream_id: String) {
    cancel_stream(&stream_id);
}

/// Appel chat en **streaming** : relaie chaque ligne du flux (SSE ou NDJSON)
/// au frontend via l'événement `ai-stream-<streamId>`. Le frontend parse chaque
/// ligne selon le fournisseur (`provider.parseStreamChunk`). La résolution de la
/// commande = fin du flux ; une erreur HTTP est renvoyée comme `Err`.
#[tauri::command]
pub async fn ai_chat_stream(
    stream_id: String,
    url: String,
    headers: Vec<(String, String)>,
    body: serde_json::Value,
    app: tauri::AppHandle,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    use tauri::Emitter;

    let url = allowed_ai_url(&db, &url)?;
    let request = build_stream_client()?
        .post(url)
        .headers(header_map(headers)?)
        .json(&body);
    let event = format!("ai-stream-{stream_id}");
    let emit = |line: String| {
        app.emit(&event, line)
            .map_err(|e| AppError::Internal(format!("emit flux IA: {e}")))
    };
    run_cancellable(&stream_id, relay_stream(request, emit)).await
}

/// Envoie la requête et relaie chaque ligne reçue.
async fn relay_stream(
    request: reqwest::RequestBuilder,
    emit: impl Fn(String) -> Result<(), AppError>,
) -> Result<(), AppError> {
    use futures_util::StreamExt;

    let resp = request
        .send()
        .await
        .map_err(|e| net_err("requête stream IA", e))?;

    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(AppError::Internal(format!(
            "HTTP {}: {}",
            status.as_u16(),
            truncate_body(&text)
        )));
    }

    let mut stream = resp.bytes_stream();
    // Tampon d'**octets** et non de texte : un chunk réseau coupe régulièrement
    // un caractère multi-octets en deux (é, à, °, →, · sont sur 2 ou 3 octets).
    // Décoder chaque chunk isolément remplaçait alors le caractère par « � » au
    // milieu d'une réponse française. On ne décode donc qu'une **ligne
    // complète**, dont les frontières tombent forcément sur un caractère entier.
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        let bytes = match chunk {
            Ok(b) => b,
            Err(e) => {
                // Coupure en cours de flux : les lignes déjà émises restent
                // valides côté frontend, qui conserve la réponse partielle.
                return Err(net_err("lecture flux IA", e));
            }
        };
        buf.extend_from_slice(&bytes);
        // Émet ligne par ligne (SSE et NDJSON sont tous deux délimités par '\n').
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            let line = line.trim_end_matches(['\r', '\n']);
            if !line.is_empty() {
                emit(line.to_string())?;
            }
        }
    }
    // Reste éventuel sans '\n' final.
    let tail = String::from_utf8_lossy(&buf);
    let tail = tail.trim();
    if !tail.is_empty() {
        let _ = emit(tail.to_string());
    }
    Ok(())
}

// ===========================================================================
// Notes de coaching (mémoire longitudinale) : objectifs épinglés par le pilote
// après une analyse, par combo circuit/voiture. Réinjectés dans le contexte IA
// à la session suivante sur le même combo.
// ===========================================================================

/// Note épinglée (objectif de coaching) attachée à un combo circuit/voiture.
#[derive(serde::Serialize)]
pub struct CoachNote {
    pub id: i64,
    pub created_at: i64,
    pub track: String,
    pub track_course: String,
    pub car: String,
    pub car_class: String,
    pub note: String,
}

/// Notes conservées par combo (les plus récentes) — borne la taille du contexte IA.
const MAX_NOTES_PER_COMBO: i64 = 5;

/// Épingle une note pour un combo. Au-delà de `MAX_NOTES_PER_COMBO`, les plus
/// anciennes notes du combo sont supprimées.
#[tauri::command]
pub fn coach_note_add(
    track: String,
    track_course: String,
    car: String,
    car_class: String,
    note: String,
    db: State<'_, DbState>,
) -> Result<(), AppError> {
    if note.trim().is_empty() {
        return Ok(());
    }
    let conn = db::get_conn(&db)?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    conn.execute(
        "INSERT INTO coach_notes (created_at, track, track_course, car, car_class, note)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![now, track, track_course, car, car_class, note],
    )
    .map_err(|e| AppError::Database(format!("coach_note_add: {e}")))?;
    conn.execute(
        "DELETE FROM coach_notes WHERE track = ?1 AND car = ?2 AND id NOT IN (
             SELECT id FROM coach_notes WHERE track = ?1 AND car = ?2
             ORDER BY created_at DESC, id DESC LIMIT ?3)",
        rusqlite::params![track, car, MAX_NOTES_PER_COMBO],
    )
    .map_err(|e| AppError::Database(format!("coach_note_add prune: {e}")))?;
    Ok(())
}

/// Notes d'un combo, la plus récente en premier.
#[tauri::command]
pub fn coach_notes_for_combo(
    track: String,
    car: String,
    db: State<'_, DbState>,
) -> Result<Vec<CoachNote>, AppError> {
    let conn = db::get_conn(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, created_at, track, track_course, car, car_class, note
             FROM coach_notes WHERE track = ?1 AND car = ?2
             ORDER BY created_at DESC, id DESC",
        )
        .map_err(|e| AppError::Database(format!("coach_notes prepare: {e}")))?;
    let rows = stmt
        .query_map(rusqlite::params![track, car], |r| {
            Ok(CoachNote {
                id: r.get(0)?,
                created_at: r.get(1)?,
                track: r.get(2)?,
                track_course: r.get(3)?,
                car: r.get(4)?,
                car_class: r.get(5)?,
                note: r.get(6)?,
            })
        })
        .map_err(|e| AppError::Database(format!("coach_notes query: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Database(format!("coach_notes rows: {e}")))?;
    Ok(rows)
}

/// Supprime une note épinglée.
#[tauri::command]
pub fn coach_note_delete(id: i64, db: State<'_, DbState>) -> Result<(), AppError> {
    let conn = db::get_conn(&db)?;
    conn.execute("DELETE FROM coach_notes WHERE id = ?1", rusqlite::params![id])
        .map_err(|e| AppError::Database(format!("coach_note_delete: {e}")))?;
    Ok(())
}

/// Liste les modèles disponibles (GET) chez un fournisseur. Le frontend
/// normalise la réponse (`provider.parseModels`) en `ModelInfo[]`.
#[tauri::command]
pub async fn ai_list_models(
    url: String,
    headers: Vec<(String, String)>,
    db: State<'_, DbState>,
) -> Result<serde_json::Value, AppError> {
    let url = allowed_ai_url(&db, &url)?;
    let resp = build_client()?
        .get(url)
        .headers(header_map(headers)?)
        .send()
        .await
        .map_err(|e| net_err("requête list-models IA", e))?;
    read_json(resp).await
}

/// Modèles Ollama du Coach IA à retirer de la mémoire à la fermeture, avec le port. Rien si le
/// Coach est coupé : l'interface les a déjà libérés. Même règle que `ollamaModelsUsed` (TS).
fn ollama_models_to_release(get: impl Fn(&str) -> Option<String>) -> (u16, Vec<String>) {
    let val = |k: &str| get(k).map(|v| v.trim().to_string()).unwrap_or_default();
    let port = val("ai_ollama_port").parse().ok().filter(|p| *p > 0).unwrap_or(11434);
    let mut models: Vec<String> = Vec::new();
    if val("ai_coach_enabled") != "true" {
        return (port, models);
    }
    let main = val("ai_provider");
    let voice = Some(val("ai_voice_provider")).filter(|v| !v.is_empty()).unwrap_or_else(|| main.clone());
    for (provider, key) in [(main, "ai_model"), (voice, "ai_voice_model")] {
        let model = val(key);
        if provider == "ollama" && !model.is_empty() && !models.contains(&model) {
            models.push(model);
        }
    }
    (port, models)
}

/// Fermeture de l'app : le modèle Ollama rend la mémoire vidéo tout de suite, au lieu de la
/// garder jusqu'à deux heures (`keep_alive`). Requête courte, Ollama arrêté : sans effet.
pub fn release_ollama_on_exit(app: &tauri::AppHandle) {
    use tauri::Manager;
    let Some(db) = app.try_state::<DbState>() else { return };
    let (port, models) = ollama_models_to_release(|k| db::config_get(&db, k).ok().flatten());
    if models.is_empty() {
        return;
    }
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(std::time::Duration::from_millis(300))
        .timeout(std::time::Duration::from_secs(1))
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .build();
    let Ok(client) = client else { return };
    for model in models {
        let body = serde_json::json!({ "model": model, "keep_alive": 0 });
        if client.post(format!("http://127.0.0.1:{port}/api/generate")).json(&body).send().is_err() {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_coach_ollama_models_are_released() {
        let run = |cfg: &[(&str, &str)]| {
            ollama_models_to_release(|k| cfg.iter().find(|c| c.0 == k).map(|c| c.1.to_string()))
        };
        let on = ("ai_coach_enabled", "true");
        assert_eq!(run(&[on, ("ai_provider", "ollama"), ("ai_model", "a"), ("ai_voice_model", "b")]), (11434, vec!["a".into(), "b".into()]));
        assert_eq!(run(&[on, ("ai_provider", "ollama"), ("ai_model", "a"), ("ai_voice_model", "a"), ("ai_ollama_port", "5000")]), (5000, vec!["a".into()]));
        assert_eq!(run(&[on, ("ai_provider", "groq"), ("ai_model", "x"), ("ai_voice_provider", "ollama"), ("ai_voice_model", "b")]).1, vec!["b".to_string()]);
        assert!(run(&[on, ("ai_provider", "groq"), ("ai_model", "x")]).1.is_empty());
        assert!(run(&[("ai_coach_enabled", "false"), ("ai_provider", "ollama"), ("ai_model", "a")]).1.is_empty(), "coach coupé : déjà libéré");
        assert!(run(&[]).1.is_empty());
    }

    /// Audit du 28/12, A-15 : « Stop » ferme la connexion au fournisseur, en plein flux.
    #[test]
    fn stop_closes_the_connection_to_the_provider() {
        use std::io::{Read, Write};
        use std::time::Duration;
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let (closed_tx, closed) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let (mut c, _) = server.accept().unwrap();
            c.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
            let mut buf = [0u8; 4096];
            let _ = c.read(&mut buf);
            c.write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n6\r\nligne\n\r\n").unwrap();
            // Le flux reste ouvert : seule une fermeture par l'app termine cette lecture.
            let gone = loop {
                match c.read(&mut buf) {
                    Ok(0) => break true,
                    Ok(_) => continue,
                    Err(e) => break e.kind() == std::io::ErrorKind::ConnectionReset,
                }
            };
            let _ = closed_tx.send(gone);
        });
        let (line_tx, lines) = std::sync::mpsc::channel();
        let (end_tx, end) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let r = tauri::async_runtime::block_on(async {
                let req = reqwest::Client::builder().no_proxy().build().unwrap().post(format!("http://127.0.0.1:{port}/"));
                run_cancellable("test-stop", relay_stream(req, |l| line_tx.send(l).map_err(|e| AppError::Internal(e.to_string())))).await
            });
            let _ = end_tx.send(r.is_ok());
        });
        assert_eq!(lines.recv_timeout(Duration::from_secs(5)).unwrap(), "ligne");
        cancel_stream("test-stop");
        assert!(end.recv_timeout(Duration::from_secs(5)).unwrap(), "fin sans erreur");
        assert!(closed.recv_timeout(Duration::from_secs(5)).unwrap(), "connexion fermée");
        assert!(!streams().contains_key("test-stop"), "flux oublié");
    }

    /// Arrêt arrivé avant le départ du flux : la requête n'est jamais envoyée.
    #[test]
    fn a_stop_received_first_is_remembered_once() {
        let ran = std::cell::Cell::new(0);
        let go = || tauri::async_runtime::block_on(run_cancellable("test-early", async { ran.set(ran.get() + 1); Ok(()) }));
        cancel_stream("test-early");
        assert!(go().is_ok());
        assert_eq!(ran.get(), 0);
        assert!(go().is_ok());
        assert_eq!(ran.get(), 1, "le flux suivant n'est pas concerné");
        for i in 0..100 {
            cancel_stream(&format!("test-late-{i}"));
        }
        assert!(streams().values().filter(|v| v.is_none()).count() <= EARLY_STOPS_MAX);
    }

    /// Audit 6.4 : les clés vivent dans le coffre Windows, la base n'en garde rien ;
    /// une clé laissée dans la base par une version antérieure y est déplacée.
    #[cfg(windows)]
    #[test]
    fn keys_live_in_the_vault_and_old_ones_are_moved_there() {
        use crate::commands::secret_vault as vault;
        let db = db::state_from(db::open_test_db());
        let stored = |k: &str| db::config_get(&db, k).unwrap().unwrap_or_default();
        let (main, custom) = (KEY_ENC, "ai_key_enc_custom-test64");
        vault::delete(main);
        vault::delete(custom);

        // Nouvelle clé : coffre seulement.
        store_secret(&db, custom, "sk-new").unwrap();
        assert_eq!(stored(custom), "", "rien dans la base");
        assert_eq!(load_secret(&db, custom).unwrap(), "sk-new");

        // Clé chiffrée dans la base par une version antérieure : déplacée à la lecture.
        vault::delete(custom);
        db::config_set(&db, custom, &encrypt_key("sk-old").unwrap()).unwrap();
        assert_eq!(load_secret(&db, custom).unwrap(), "sk-old");
        assert_eq!(stored(custom), "", "retirée de la base");
        assert_eq!(vault::get(custom).as_deref(), Some("sk-old"));

        // Très ancienne clé en clair : déplacée puis purgée.
        db::config_set(&db, KEY_LEGACY, "sk-plain").unwrap();
        migrate_legacy_key(&db).unwrap();
        assert_eq!(stored(KEY_LEGACY), "", "plus de clé en clair");
        assert_eq!(load_secret(&db, main).unwrap(), "sk-plain");

        // Effacer : plus rien nulle part.
        store_secret(&db, main, "").unwrap();
        store_secret(&db, custom, "").unwrap();
        assert_eq!(load_secret(&db, main).unwrap(), "");
        assert_eq!(vault::get(custom), None);
    }

    /// Audit 6.1 : l'adresse d'un appel IA est contrôlée avant toute requête.
    #[test]
    fn ai_url_must_be_a_known_provider_loopback_or_declared_custom() {
        let ok = |u: &str, c: Option<&str>| check_ai_url(u, c).is_ok();
        // Fournisseurs proposés : https seulement.
        assert!(ok("https://api.openai.com/v1/chat/completions", None));
        assert!(ok("https://generativelanguage.googleapis.com/v1beta/models?key=x", None));
        assert!(!ok("http://api.openai.com/v1/chat/completions", None));
        // Boucle locale (Ollama, LM Studio).
        assert!(ok("http://localhost:11434/api/chat", None));
        assert!(ok("http://127.0.0.1:1234/v1/models", None));
        assert!(ok("http://[::1]:11434/api/tags", None));
        // Tout le reste est refusé sans requête.
        assert!(!ok("http://192.168.1.1/", None));
        assert!(!ok("https://192.168.1.1/", None));
        assert!(!ok("https://evil.example/v1/chat/completions", None));
        assert!(!ok("https://api.openai.com.evil.example/v1", None));
        assert!(!ok("https://user:pw@api.openai.com/v1", None));
        assert!(!ok("file:///C:/Windows/win.ini", None));
        assert!(!ok("pas une url", None));
        // Fournisseur personnalisé enregistré : même schéma, même hôte, même port.
        let custom = r#"[{"id":"custom-1","name":"LAN","baseUrl":"http://192.168.1.50:1234/v1"},
                         {"id":"custom-2","name":"xAI","baseUrl":" https://api.x.ai/v1/ "}]"#;
        assert!(ok("http://192.168.1.50:1234/v1/chat/completions", Some(custom)));
        assert!(ok("https://api.x.ai/v1/models", Some(custom)));
        assert!(!ok("http://192.168.1.50:8080/v1/models", Some(custom)));
        assert!(!ok("http://192.168.1.1/", Some(custom)));
        assert!(!ok("http://api.x.ai/v1/models", Some(custom)));
        // Config abîmée : aucun fournisseur personnalisé, pas de panique.
        assert!(!ok("https://api.x.ai/v1/models", Some("{pas du json")));
        // L'erreur ne recopie que l'hôte (jamais le chemin ni la clé en paramètre).
        let e = check_ai_url("https://evil.example/v1?key=SECRET", None).unwrap_err().to_string();
        assert!(e.contains("evil.example") && !e.contains("SECRET"), "{e}");
    }

    #[test]
    fn host_and_cookie_headers_are_refused() {
        assert!(header_map(vec![("Authorization".into(), "Bearer x".into())]).is_ok());
        assert!(header_map(vec![("Host".into(), "intranet".into())]).is_err());
        assert!(header_map(vec![("cookie".into(), "a=b".into())]).is_err());
    }

    /// Une valeur stockée abîmée (non ASCII, signe, longueur impaire) est refusée
    /// sans panique ; une clé chiffrée fait l'aller-retour.
    #[test]
    fn from_hex_rejects_anything_but_hex_digits() {
        assert_eq!(from_hex("0aff"), Some(vec![0x0a, 0xff]));
        assert_eq!(from_hex(""), Some(vec![]));
        for bad in ["é0", "aé", "0é0", "€€", "+f", "abc", "zz"] {
            assert_eq!(from_hex(bad), None, "{bad}");
        }
        assert!(decrypt_key("clé abîmée ééé").is_err());
        let enc = encrypt_key("sk-test").unwrap();
        assert_eq!(decrypt_key(&enc).unwrap(), "sk-test");
    }
}

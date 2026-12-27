//! Voix **en ligne** avec la clé de l'utilisateur (option, désactivée par défaut).
//!
//! Comme pour l'IA (`ai.rs`), le backend ne connaît pas les fournisseurs : le
//! frontend construit la requête (URL + en-têtes + corps JSON) et Rust la relaie,
//! puis renvoie l'audio brut (WAV ou MP3) encodé en base64, que Web Audio décode.
//!
//! Garde-fous propres à la voix :
//! - **Liste blanche d'hôtes** (HTTPS uniquement) : ce relais ne doit pas devenir
//!   un proxy vers n'importe quelle URL.
//! - **Délai court** borné (1 à 15 s) : au-delà, le frontend repasse sur Piper.
//! - **Cache disque** des phrases fixes (drapeaux, « box », conseils sans
//!   chiffre…) : une phrase déjà payée n'est plus jamais redemandée, d'une séance
//!   à l'autre. Le frontend fournit la clé (empreinte du fournisseur, du modèle,
//!   de la voix, de la vitesse et du texte) ; aucune clé API n'est écrite sur disque.

use crate::error::{AppError, AppResult};
use std::path::PathBuf;
use tauri::Manager;

/// Hôtes autorisés (API de synthèse vocale des fournisseurs proposés).
const ALLOWED_HOSTS: &[&str] = &[
    "api.openai.com",
    "api.elevenlabs.io",
    "api.cartesia.ai",
    "texttospeech.googleapis.com",
];

/// Plafond d'une réponse audio (une annonce radio fait quelques centaines de Ko).
const MAX_AUDIO_BYTES: usize = 8 * 1024 * 1024;

/// Plafond d'une liste de voix (JSON).
const MAX_JSON_BYTES: usize = 16 * 1024 * 1024;

/// Une redirection n'est suivie que vers la même machine (schéma, hôte et port) : un hôte
/// autorisé ne peut pas renvoyer la requête, et sa clé, ailleurs (réseau local compris).
fn same_origin_redirects() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        let same = attempt.previous().last().is_some_and(|prev| prev.origin() == attempt.url().origin());
        if same && attempt.previous().len() < 5 {
            attempt.follow()
        } else {
            attempt.stop()
        }
    })
}

/// Lit une réponse par morceaux, `max` octets au plus : au-delà, on arrête sans tout charger.
async fn read_capped(mut resp: reqwest::Response, max: usize) -> AppResult<Vec<u8>> {
    let too_big = || AppError::Internal("voix en ligne : réponse trop volumineuse".into());
    if resp.content_length().is_some_and(|n| n > max as u64) {
        return Err(too_big());
    }
    let mut out = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(net_error)? {
        if out.len() + chunk.len() > max {
            return Err(too_big());
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

/// Serveur de voix sur ce PC (fournisseur « Local ») : boucle locale seulement,
/// en HTTP ou HTTPS, n'importe quel port. Rien ne sort de la machine.
fn is_loopback(u: &reqwest::Url) -> bool {
    let Some(host) = u.host_str() else { return false };
    let host = host.trim_start_matches('[').trim_end_matches(']');
    host.eq_ignore_ascii_case("localhost") || host.parse::<std::net::IpAddr>().is_ok_and(|ip| ip.is_loopback())
}

fn check_url(url: &str) -> AppResult<()> {
    let u = reqwest::Url::parse(url).map_err(|e| AppError::Internal(format!("URL invalide: {e}")))?;
    if matches!(u.scheme(), "http" | "https") && is_loopback(&u) {
        return Ok(());
    }
    let host_ok = u.host_str().is_some_and(|h| ALLOWED_HOSTS.contains(&h));
    if u.scheme() != "https" || !host_ok {
        return Err(AppError::Internal("hôte de synthèse vocale non autorisé".into()));
    }
    Ok(())
}

/// Clé de cache : empreinte hexadécimale calculée par le frontend.
pub(super) fn valid_cache_key(key: &str) -> bool {
    (16..=128).contains(&key.len()) && key.chars().all(|c| c.is_ascii_hexdigit())
}

fn cache_dir(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| AppError::Internal(e.to_string()))?
        .join("tts_cloud");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Audio renvoyé au frontend.
#[derive(serde::Serialize)]
pub struct CloudAudio {
    /// Fichier audio (WAV ou MP3 selon le fournisseur), base64.
    audio: String,
    /// Vrai si servi par le cache disque (aucune requête, rien de facturé).
    cached: bool,
}

/// Message d'erreur réseau lisible, sans URL. reqwest signale un délai dépassé
/// **pendant la lecture du corps** par « error decoding response body » : on le
/// dit tel quel (fournisseur trop lent), sinon on ajoute la cause d'origine.
fn net_error(e: reqwest::Error) -> AppError {
    let e = e.without_url();
    if e.is_timeout() {
        return AppError::Internal("voix en ligne : délai dépassé (le fournisseur répond trop lentement)".into());
    }
    let mut msg = format!("voix en ligne: {e}");
    let mut src = std::error::Error::source(&e);
    while let Some(s) = src {
        msg.push_str(&format!(" ({s})"));
        src = s.source();
    }
    AppError::Internal(msg)
}

/// Délai total d'une requête de synthèse : 4 s par défaut, borné à 1-180 s (long
/// seulement hors course : « Préparer la voix », lecture d'une analyse par un
/// serveur local lent).
fn synth_timeout(timeout_ms: Option<u64>) -> std::time::Duration {
    std::time::Duration::from_millis(timeout_ms.unwrap_or(4000).clamp(1000, 180_000))
}

/// Synthèse en ligne. `cache_key` (facultatif) : lecture/écriture dans le cache
/// disque. `timeout_ms` : délai total de la requête (cf. `synth_timeout`).
#[tauri::command]
pub async fn tts_cloud_synthesize(
    app: tauri::AppHandle,
    url: String,
    headers: Vec<(String, String)>,
    body: serde_json::Value,
    cache_key: Option<String>,
    timeout_ms: Option<u64>,
) -> AppResult<CloudAudio> {
    let cached = match cache_key.as_deref().filter(|k| valid_cache_key(k)) {
        Some(k) => Some(cache_dir(&app)?.join(format!("{k}.audio"))),
        None => None,
    };
    if let Some(path) = &cached {
        if let Ok(bytes) = std::fs::read(path) {
            if !bytes.is_empty() {
                return Ok(CloudAudio { audio: super::tts::base64_encode(&bytes), cached: true });
            }
        }
    }

    check_url(&url)?;
    let client = reqwest::Client::builder()
        .timeout(synth_timeout(timeout_ms))
        .redirect(same_origin_redirects())
        .build()
        .map_err(|e| AppError::Internal(format!("client HTTP voix: {e}")))?;
    let resp = client
        .post(&url)
        .headers(super::ai::header_map(headers)?)
        .json(&body)
        .send()
        .await
        // Rien de la requête (URL, en-têtes) ne doit finir dans un message affiché.
        .map_err(net_error)?;
    let status = resp.status();
    let bytes = read_capped(resp, MAX_AUDIO_BYTES).await?;
    if !status.is_success() {
        let text = String::from_utf8_lossy(&bytes);
        return Err(AppError::Internal(format!(
            "HTTP {}: {}",
            status.as_u16(),
            super::ai::truncate_body(&text)
        )));
    }
    if bytes.is_empty() {
        return Err(AppError::Internal("réponse audio vide".into()));
    }
    if let Some(path) = &cached {
        // Best-effort : un cache non écrit coûte juste une requête la prochaine fois.
        let part = path.with_extension("part");
        if std::fs::write(&part, &bytes).is_ok() {
            let _ = std::fs::rename(&part, path);
        }
    }
    Ok(CloudAudio { audio: super::tts::base64_encode(&bytes), cached: false })
}

/// Lecture JSON (GET) chez un fournisseur de la liste blanche : sert à lister les
/// voix disponibles. Rien n'est mis en cache ; erreurs sans URL ni en-têtes.
#[tauri::command]
pub async fn tts_cloud_get_json(url: String, headers: Vec<(String, String)>) -> AppResult<serde_json::Value> {
    check_url(&url)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .redirect(same_origin_redirects())
        .build()
        .map_err(|e| AppError::Internal(format!("client HTTP voix: {e}")))?;
    let resp = client
        .get(&url)
        .headers(super::ai::header_map(headers)?)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("voix en ligne: {}", e.without_url())))?;
    let status = resp.status();
    let bytes = read_capped(resp, MAX_JSON_BYTES).await?;
    let text = String::from_utf8_lossy(&bytes);
    if !status.is_success() {
        return Err(AppError::Internal(format!(
            "HTTP {}: {}",
            status.as_u16(),
            super::ai::truncate_body(&text)
        )));
    }
    serde_json::from_str(&text).map_err(|e| AppError::Parse(format!("liste des voix illisible: {e}")))
}

/// Clés absentes du cache disque (« Préparer la voix » : devis avant tout envoi).
/// Une clé invalide est renvoyée comme absente (elle ne sera de toute façon
/// jamais mise en cache).
#[tauri::command]
pub fn tts_cloud_cache_missing(app: tauri::AppHandle, keys: Vec<String>) -> AppResult<Vec<String>> {
    let dir = cache_dir(&app)?;
    Ok(missing_keys(&dir, keys))
}

fn missing_keys(dir: &std::path::Path, keys: Vec<String>) -> Vec<String> {
    keys.into_iter()
        .filter(|k| {
            !valid_cache_key(k)
                || std::fs::metadata(dir.join(format!("{k}.audio"))).map_or(true, |m| m.len() == 0)
        })
        .collect()
}

/// Vide le cache disque de la voix en ligne (changement de voix, place disque).
/// Renvoie le nombre de fichiers supprimés.
#[tauri::command]
pub fn tts_cloud_cache_clear(app: tauri::AppHandle) -> AppResult<u32> {
    let mut n = 0;
    if let Ok(rd) = std::fs::read_dir(cache_dir(&app)?) {
        for e in rd.flatten() {
            if std::fs::remove_file(e.path()).is_ok() {
                n += 1;
            }
        }
    }
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Faux serveur : rend `answer(port)` à chaque demande ; compte les demandes reçues.
    fn fake_server(answer: impl Fn(u16) -> String + Send + 'static) -> (u16, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::io::{Read, Write};
        let srv = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = srv.local_addr().unwrap().port();
        let hits = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let seen = hits.clone();
        std::thread::spawn(move || {
            for mut c in srv.incoming().flatten() {
                let (mut got, mut buf) = (Vec::new(), [0u8; 2048]);
                while !got.windows(4).any(|w| w == b"\r\n\r\n") {
                    match c.read(&mut buf) {
                        Ok(n) if n > 0 => got.extend_from_slice(&buf[..n]),
                        _ => break,
                    }
                }
                seen.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                let _ = c.write_all(answer(port).as_bytes());
            }
        });
        (port, hits)
    }

    fn get(port: u16) -> reqwest::Response {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .redirect(same_origin_redirects())
            .no_proxy()
            .build()
            .unwrap();
        // Dans un bloc `async` : le délai de la requête a besoin du moteur dès sa création.
        tauri::async_runtime::block_on(async move { client.get(format!("http://127.0.0.1:{port}/a")).send().await }).unwrap()
    }

    #[test]
    fn a_redirect_to_another_host_is_not_followed() {
        let (port, hits) = fake_server(|p| {
            format!("HTTP/1.1 307 Temporary Redirect\r\nLocation: http://localhost:{p}/b\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        });
        assert_eq!(get(port).status().as_u16(), 307);
        assert_eq!(hits.load(std::sync::atomic::Ordering::SeqCst), 1, "rien n'est envoyé à l'autre hôte");
    }

    #[test]
    fn a_response_over_the_cap_is_dropped() {
        // Taille non annoncée : seule la lecture par morceaux l'arrête.
        let (port, _) = fake_server(|_| format!("HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{}", "a".repeat(5000)));
        assert!(tauri::async_runtime::block_on(read_capped(get(port), 4999)).is_err());
        assert_eq!(tauri::async_runtime::block_on(read_capped(get(port), 5000)).unwrap().len(), 5000);
        let (port, _) = fake_server(|_| "HTTP/1.1 200 OK\r\nContent-Length: 90000\r\nConnection: close\r\n\r\nabc".to_string());
        assert!(tauri::async_runtime::block_on(read_capped(get(port), 5000)).is_err(), "taille annoncée trop grande");
    }

    #[test]
    fn synth_timeout_bounds() {
        use std::time::Duration;
        assert_eq!(synth_timeout(None), Duration::from_secs(4));
        assert_eq!(synth_timeout(Some(10)), Duration::from_secs(1));
        assert_eq!(synth_timeout(Some(30_000)), Duration::from_secs(30));
        assert_eq!(synth_timeout(Some(600_000)), Duration::from_secs(180));
    }

    #[test]
    fn only_whitelisted_https_hosts() {
        assert!(check_url("https://api.openai.com/v1/audio/speech").is_ok());
        assert!(check_url("https://api.elevenlabs.io/v1/text-to-speech/abc?output_format=mp3_44100_128").is_ok());
        assert!(check_url("https://api.cartesia.ai/tts/bytes").is_ok());
        assert!(check_url("https://texttospeech.googleapis.com/v1/voices?languageCode=fr").is_ok());
        assert!(check_url("http://api.openai.com/v1/audio/speech").is_err());
        assert!(check_url("https://api.openai.com.evil.example/x").is_err());
        assert!(check_url("https://example.com/").is_err());
        assert!(check_url("not a url").is_err());
    }

    #[test]
    fn local_server_only_on_loopback() {
        assert!(check_url("http://127.0.0.1:8880/v1/audio/speech").is_ok());
        assert!(check_url("http://localhost:8004/v1/audio/voices").is_ok());
        assert!(check_url("http://[::1]:8880/v1/audio/speech").is_ok());
        assert!(check_url("http://192.168.1.10:8880/v1/audio/speech").is_err());
        assert!(check_url("http://localhost.evil.example/v1/audio/speech").is_err());
        assert!(check_url("http://127.0.0.1.nip.io/x").is_err());
        assert!(check_url("file:///C:/Windows/win.ini").is_err());
        assert!(check_url("ftp://127.0.0.1/x").is_err());
    }

    #[test]
    fn missing_keys_lists_absent_empty_and_invalid() {
        let dir = std::env::temp_dir().join(format!("tts_cloud_test_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (full, empty, absent) = ("a".repeat(64), "b".repeat(64), "c".repeat(64));
        std::fs::write(dir.join(format!("{full}.audio")), b"RIFF").unwrap();
        std::fs::write(dir.join(format!("{empty}.audio")), b"").unwrap();
        let keys = vec![full.clone(), empty.clone(), absent.clone(), "../x".to_string()];
        assert_eq!(missing_keys(&dir, keys), vec![empty, absent, "../x".to_string()]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cache_keys_are_plain_hex() {
        assert!(valid_cache_key(&"a1".repeat(32)));
        assert!(!valid_cache_key("../../etc/passwd"));
        assert!(!valid_cache_key("abc"));
        assert!(!valid_cache_key(&"z".repeat(64)));
    }
}

//! Images de voitures servies par le jeu — **complément** de `public/cars/`.
//!
//! L'interface du jeu affiche ses rendus depuis
//! `/start/images/cars/[FrontLarge/]<veh>_frontAngle.webp` : fichiers de
//! `Bin\UI.zip`, servis par le jeu sur `127.0.0.1:6397`. (`/rest/race/car/{id}/image`
//! existe mais répond 400/404 en 1.4200 ; cf. `docs/analyses/ANALYSE-JEU-LMU-2026-12-07.md`.)
//!
//! Quand l'app n'a pas de rendu livré pour une voiture (nouveau DLC…), le front
//! demande ici l'image du jeu :
//! - catalogue `GET /rest/race/car` (liste des livrées), lu une fois par lancement
//!   de l'app ; la voiture est retrouvée par son nom de modèle ;
//! - image téléchargée **une seule fois**, mise en cache dans
//!   `app_data_dir/car-images/`. Les rendus livrés dans `public/cars/` sont
//!   eux-mêmes des rendus du jeu depuis D-75 (choix de Cris, droits du studio et
//!   des constructeurs assumés) ;
//! - jeu fermé : seul le cache répond ; un échec est mémorisé deux minutes
//!   (pas de requête à chaque affichage) ;
//! - jeu lancé depuis moins d'une minute, ou en chargement : rien n'est demandé
//!   au jeu (`lmu_rest::one_off_read_allowed_now`, D-65).
//!
//! Mêmes règles que `lmu_rest` : GET seulement, boucle locale, pas de redirection.

use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::Value;
use tauri::Manager;

use crate::commands::lmu_rest::{decode_body, loopback_base, LMU_REST_PORT};
use crate::error::AppError;

const CACHE_DIR: &str = "car-images";
const CATALOG_ROUTE: &str = "/rest/race/car";
const MAX_CATALOG_BYTES: u64 = 16 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 8 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(4);
/// Délai avant de redemander au jeu une voiture introuvable (jeu peut-être lancé depuis).
const MISS_RETRY: Duration = Duration::from_secs(120);

/// Une livrée du catalogue du jeu : sa clé d'image et les libellés par
/// lesquels on peut la reconnaître.
#[derive(Debug, Clone, PartialEq)]
pub struct CatalogCar {
    /// Nom du `.veh` sans extension : clé des images de l'interface du jeu.
    pub veh: String,
    pub labels: Vec<String>,
    /// `fullPathTree` : « WEC 2026, Hypercar, BMW M Hybrid V8 » (= `Category` des résultats).
    pub category: String,
    /// Classe telle que l'écrivent les fichiers de résultats (« Hyper », « GT3 »…).
    pub class: String,
}

#[derive(Default)]
struct State {
    catalog: Option<Vec<CatalogCar>>,
    /// Noms cherchés sans succès, avec l'heure de l'échec.
    misses: HashMap<String, Instant>,
    /// Cache mémoire nom → data URL.
    hits: HashMap<String, String>,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

fn with_state<R>(f: impl FnOnce(&mut State) -> R) -> Option<R> {
    let mut g = STATE.lock().ok()?;
    Some(f(g.get_or_insert_with(State::default)))
}

/// Minuscules, lettres et chiffres seulement (« Porsche 911 GT3 R » → « porsche911gt3r »).
pub fn normalize(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

/// Nom de fichier sûr pour le cache.
pub fn cache_key(car_name: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in car_name.chars().flat_map(|c| c.to_lowercase()) {
        if c.is_ascii_alphanumeric() {
            out.push(c);
            dash = false;
        } else if !dash && !out.is_empty() {
            out.push('-');
            dash = true;
        }
    }
    out.trim_end_matches('-').chars().take(80).collect()
}

/// Nom du `.veh` sans extension (`…\6_PORSCHEL39447CBE.VEH` → `6_PORSCHEL39447CBE`).
pub fn veh_stem(veh_file: &str) -> Option<String> {
    let base = veh_file.rsplit(['\\', '/']).next()?;
    let stem = base.split('.').next()?;
    let ok = !stem.is_empty()
        && stem.len() <= 64
        && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    ok.then(|| stem.to_string())
}

/// Dossier de la voiture sous `Installed\Vehicles` (`Porsche_963_2023` → « Porsche 963 2023 »).
fn vehicle_folder(veh_file: &str) -> Option<String> {
    let parts: Vec<&str> = veh_file.split(['\\', '/']).collect();
    let i = parts.iter().position(|p| p.eq_ignore_ascii_case("vehicles"))?;
    parts.get(i + 1).map(|s| s.replace('_', " "))
}

/// Catalogue `GET /rest/race/car` (relevé jeu 1.4200) : **liste plate**, une
/// entrée par livrée (676), sans champ « modèle ». Le modèle est le dernier
/// segment de `fullPathTree` (« WEC 2023, Hypercar, Porsche 963 »).
pub fn parse_catalog(v: &Value) -> Vec<CatalogCar> {
    let Some(items) = v.as_array() else { return Vec::new() };
    items
        .iter()
        .filter_map(|it| {
            let veh_file = it.get("vehFile").and_then(Value::as_str)?;
            let veh = veh_stem(veh_file)?;
            let mut labels = Vec::new();
            if let Some(model) = it
                .get("fullPathTree")
                .and_then(Value::as_str)
                .and_then(|t| t.rsplit(',').next())
            {
                labels.push(model.trim().to_string());
            }
            if let Some(f) = vehicle_folder(veh_file) {
                labels.push(f);
            }
            let display = it
                .get("displayProperties")
                .and_then(|d| d.get("displayName"))
                .and_then(Value::as_str);
            let name = it.get("name").and_then(Value::as_str);
            labels.extend([display, name].into_iter().flatten().map(str::to_string));
            labels.retain(|l| !l.trim().is_empty());
            let category = it.get("fullPathTree").and_then(Value::as_str).unwrap_or("").to_string();
            let class = match category.split(',').nth(1).map(str::trim) {
                Some("Hypercar") => "Hyper".to_string(),
                _ => it.pointer("/classes/0").and_then(Value::as_str).unwrap_or("").to_string(),
            };
            Some(CatalogCar { veh, labels, category, class })
        })
        .collect()
}

/// Meilleure livrée du catalogue pour `car_name`. Score : libellé identique
/// (3), libellé contenu dans le nom ou l'inverse (2, le plus long l'emporte).
/// Les libellés de moins de 4 caractères et les libellés génériques (couvrant
/// moins de 60 % du nom cherché, ex. « LMGT3 ») sont ignorés. À égalité, la
/// première livrée du catalogue.
pub fn find_car<'a>(catalog: &'a [CatalogCar], car_name: &str) -> Option<&'a CatalogCar> {
    let target = normalize(car_name);
    if target.len() < 4 {
        return None;
    }
    let mut best: Option<(u8, usize, &CatalogCar)> = None;
    for car in catalog {
        for label in &car.labels {
            let l = normalize(label);
            if l.len() < 4 {
                continue;
            }
            let common = l.len().min(target.len());
            let score = if l == target {
                (3, l.len())
            } else if (target.contains(&l) || l.contains(&target)) && common * 10 >= target.len() * 6 {
                (2, common)
            } else {
                continue;
            };
            if best.is_none_or(|(s, n, _)| score > (s, n)) {
                best = Some((score.0, score.1, car));
            }
        }
    }
    best.map(|(_, _, c)| c)
}

/// Type d'image d'après ses premiers octets.
pub fn sniff_image(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some(("png", "image/png"))
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(("jpg", "image/jpeg"))
    } else if bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("webp", "image/webp"))
    } else {
        None
    }
}

pub fn base64(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

fn data_url(bytes: &[u8]) -> Option<String> {
    let (_, mime) = sniff_image(bytes)?;
    Some(format!("data:{mime};base64,{}", base64(bytes)))
}

fn read_cached(dir: &Path, key: &str) -> Option<String> {
    ["webp", "png", "jpg"].iter().find_map(|ext| {
        let bytes = std::fs::read(dir.join(format!("{key}.{ext}"))).ok()?;
        data_url(&bytes)
    })
}

fn client() -> Option<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .timeout(TIMEOUT)
        .connect_timeout(Duration::from_millis(800))
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .build()
        .ok()
}

fn get_bytes(client: &reqwest::blocking::Client, path: &str, max: u64) -> Option<Vec<u8>> {
    let resp = client.get(format!("{}{path}", loopback_base(LMU_REST_PORT))).send().ok()?;
    if !resp.status().is_success() || resp.content_length().is_some_and(|n| n > max) {
        return None;
    }
    let mut body = Vec::new();
    resp.take(max + 1).read_to_end(&mut body).ok()?;
    (body.len() as u64 <= max && !body.is_empty()).then_some(body)
}

fn load_catalog(client: &reqwest::blocking::Client) -> Option<Vec<CatalogCar>> {
    if let Some(c) = with_state(|s| s.catalog.clone()).flatten() {
        return Some(c);
    }
    let body = get_bytes(client, CATALOG_ROUTE, MAX_CATALOG_BYTES)?;
    let v: Value = serde_json::from_str(decode_body(&body).trim()).ok()?;
    let cars = parse_catalog(&v);
    if cars.is_empty() {
        return None;
    }
    with_state(|s| s.catalog = Some(cars.clone()));
    Some(cars)
}

/// Catalogue des voitures du jeu, s'il est lancé et prêt à répondre (lu une fois par lancement).
pub fn game_catalog() -> Option<Vec<CatalogCar>> {
    if !crate::commands::lmu_rest::one_off_read_allowed_now() {
        return with_state(|s| s.catalog.clone()).flatten();
    }
    load_catalog(&client()?)
}

fn fetch_from_game(dir: &Path, key: &str, car_name: &str) -> Option<String> {
    let client = client()?;
    let catalog = load_catalog(&client)?;
    let car = find_car(&catalog, car_name)?;
    let bytes = [
        format!("/start/images/cars/FrontLarge/{}_frontAngle.webp", car.veh),
        format!("/start/images/cars/{}_frontAngle.webp", car.veh),
    ]
    .iter()
    .find_map(|path| {
        let b = get_bytes(&client, path, MAX_IMAGE_BYTES)?;
        sniff_image(&b).is_some().then_some(b)
    })?;
    let (ext, _) = sniff_image(&bytes)?;
    if std::fs::create_dir_all(dir).is_ok() {
        let _ = std::fs::write(dir.join(format!("{key}.{ext}")), &bytes);
    }
    data_url(&bytes)
}

fn resolve(dir: PathBuf, car_name: &str) -> Option<String> {
    let key = cache_key(car_name);
    if key.is_empty() {
        return None;
    }
    if let Some(url) = with_state(|s| s.hits.get(&key).cloned()).flatten() {
        return Some(url);
    }
    if let Some(url) = read_cached(&dir, &key) {
        with_state(|s| s.hits.insert(key.clone(), url.clone()));
        return Some(url);
    }
    let recent_miss = with_state(|s| s.misses.get(&key).is_some_and(|t| t.elapsed() < MISS_RETRY));
    if recent_miss.unwrap_or(true) {
        return None;
    }
    // Jamais pendant le lancement du jeu ni un chargement (plantages relevés au
    // lancement, D-65) : compté comme un échec, donc réessayé deux minutes après.
    let allowed = crate::commands::lmu_rest::one_off_read_allowed_now();
    match allowed.then(|| fetch_from_game(&dir, &key, car_name)).flatten() {
        Some(url) => {
            with_state(|s| s.hits.insert(key, url.clone()));
            Some(url)
        }
        None => {
            with_state(|s| s.misses.insert(key, Instant::now()));
            None
        }
    }
}

/// Image d'une voiture fournie par le jeu (data URL), depuis le cache local ou,
/// jeu lancé, depuis son serveur. `None` si introuvable.
#[tauri::command(async)]
pub async fn get_game_car_image(app: tauri::AppHandle, car_name: String) -> Result<Option<String>, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(format!("app_data_dir: {e}")))?
        .join(CACHE_DIR);
    tauri::async_runtime::spawn_blocking(move || resolve(dir, &car_name))
        .await
        .map_err(|e| AppError::Internal(format!("get_game_car_image: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn catalog() -> Vec<CatalogCar> {
        parse_catalog(&json!([
            { "id": "aaa", "fullPathTree": "WEC 2023, Hypercar, Porsche 963",
              "name": "Porsche Penske Motorsport #6:LM 1.57",
              "vehFile": "D:\\Le Mans Ultimate\\Installed\\Vehicles\\Porsche_963_2023\\1.57\\6_PORSCHEL39447CBE.VEH" },
            { "id": "bbb", "fullPathTree": "WEC 2024, Hypercar, Peugeot 9x8",
              "vehFile": "D:\\x\\Installed\\Vehicles\\Peugeot_9x8_2024\\1.0\\94_PEUG1234.VEH" },
            { "id": "ccc", "fullPathTree": "ELMS 2025, GT3, Aston Martin Vantage AMR LMGT3",
              "vehFile": "..\\bad name.VEH" }
        ]))
    }

    #[test]
    fn catalog_reads_real_shape() {
        let c = catalog();
        assert_eq!(c.len(), 2, "vehFile invalide écarté");
        assert_eq!(c[0].veh, "6_PORSCHEL39447CBE");
        assert!(c[0].labels.iter().any(|l| l == "Porsche 963"), "modèle = dernier segment");
        assert!(c[0].labels.iter().any(|l| l == "Porsche 963 2023"), "dossier du véhicule");
        assert!(parse_catalog(&json!({ "cars": [] })).is_empty());
    }

    #[test]
    fn finds_by_model_or_full_name() {
        let c = catalog();
        assert_eq!(find_car(&c, "Porsche 963").map(|x| x.veh.as_str()), Some("6_PORSCHEL39447CBE"));
        assert_eq!(find_car(&c, "Peugeot 9X8 EVO").map(|x| x.veh.as_str()), Some("94_PEUG1234"));
        assert_eq!(find_car(&c, "Ferrari 499P"), None);
        assert_eq!(find_car(&c, "GT"), None, "nom trop court");
        let generic = parse_catalog(&json!([{ "fullPathTree": "LMGT3", "vehFile": "a\\X1.VEH" }]));
        assert_eq!(find_car(&generic, "BMW M4 LMGT3"), None, "libellé générique");
    }

    /// Bout en bout contre le jeu lancé : `cargo test --lib live_game_image -- --ignored`.
    #[test]
    #[ignore = "nécessite LMU lancé"]
    fn live_game_image() {
        let dir = std::env::temp_dir().join(format!("lmu-car-images-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let url = fetch_from_game(&dir, "porsche-963", "Porsche 963").expect("image du jeu");
        assert!(url.starts_with("data:image/webp;base64,"));
        assert!(dir.join("porsche-963.webp").exists(), "mise en cache");
        assert_eq!(read_cached(&dir, "porsche-963").as_deref(), Some(url.as_str()));
    }

    #[test]
    fn base64_matches_reference() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn sniffs_and_keys() {
        assert_eq!(sniff_image(&[0x89, b'P', b'N', b'G', 0]).map(|x| x.0), Some("png"));
        assert_eq!(sniff_image(b"RIFF\0\0\0\0WEBPVP8 ").map(|x| x.0), Some("webp"));
        assert_eq!(sniff_image(b"<html>"), None);
        assert_eq!(cache_key("McLaren 720S GT3 Challenge"), "mclaren-720s-gt3-challenge");
        assert_eq!(cache_key("../..\\x"), "x");
        assert_eq!(veh_stem("D:\\a\\b\\6_PORSCHEL39447CBE.VEH").as_deref(), Some("6_PORSCHEL39447CBE"));
    }
}

//! Écritures dans le jeu via son API locale — **opt-in, action explicite**.
//!
//! Le pont `lmu_rest.rs` reste en lecture seule. Ici, une seule écriture : un
//! élément du menu des stands (`PitMenu/loadPitMenu`), toujours précédée d'une
//! lecture du menu courant et suivie d'une **relecture** qui confirme que le jeu
//! a pris la valeur. Rien n'est écrit tout seul côté Rust : c'est le front qui
//! appelle, seulement si l'utilisateur a activé les écritures dans la Config.
//!
//! Mêmes garde-fous que la lecture : boucle locale, sans proxy ni redirection,
//! délai court, corps borné.

use serde::Serialize;
use serde_json::Value;

use super::lmu_rest::{
    build_client, fetch_json, loopback_base, parse_summary, route_allowed_now, session_ready, split_setup_name, FetchError, Parsed,
    LMU_REST_PORT, ROUTE_SUMMARY,
};
use crate::error::AppError;

const ROUTE_MENU_GET: &str = "/rest/garage/PitMenu/receivePitMenu";
const ROUTE_MENU_SET: &str = "/rest/garage/PitMenu/loadPitMenu";

/** Sérialise les écritures du menu des stands (lecture-modification-écriture). */
static MENU_WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Chargement d'un setup par le jeu : `PUT` du nom (« Dossier\\Nom » ou « Nom »,
/// texte brut), comme l'écran du garage. Relevé chez un autre outil, à confirmer.
const ROUTE_SETUP_LOAD: &str = "/rest/garage/setup";

/// Nom de setup acceptable pour le jeu : au plus « dossier\\fichier », sans `..`,
/// sans caractère interdit dans un nom de fichier Windows, 80 caractères par partie.
pub fn valid_setup_name(name: &str) -> bool {
    let n = name.trim();
    if n.is_empty() || n.contains("..") || n.chars().any(|c| c.is_control() || "/:*?\"<>|".contains(c)) {
        return false;
    }
    let parts: Vec<&str> = n.split('\\').collect();
    parts.len() <= 2 && parts.iter().all(|p| !p.trim().is_empty() && p.chars().count() <= 80)
}

/// Un élément du menu des stands, tel que le jeu le décrit.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PitMenuItem {
    pub name: String,
    /// Index de l'option choisie.
    pub current: i64,
    /// Libellés des options, dans l'ordre du jeu.
    pub options: Vec<String>,
    /// Catégorie de la ligne pour le jeu (« PMC Value » : 20 aileron arrière,
    /// 22 radiateur, 33/34 écopes de freins…), quand le jeu la donne.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pmc: Option<i64>,
}

/// Le menu peut arriver en tableau nu ou sous `pitMenu` (une ou deux fois).
fn menu_array(v: &Value) -> Option<&Vec<Value>> {
    v.as_array()
        .or_else(|| v.pointer("/pitMenu").and_then(Value::as_array))
        .or_else(|| v.pointer("/pitMenu/pitMenu").and_then(Value::as_array))
}

pub fn parse_menu(v: &Value) -> Vec<PitMenuItem> {
    menu_array(v)
        .map(|items| {
            items
                .iter()
                .filter_map(|it| {
                    let name = it.get("name")?.as_str()?.trim().to_string();
                    let current = it.get("currentSetting")?.as_i64()?;
                    let options = it
                        .get("settings")
                        .and_then(Value::as_array)
                        .map(|a| a.iter().map(|o| o.get("text").and_then(Value::as_str).unwrap_or("").trim().to_string()).collect())
                        .unwrap_or_default();
                    let pmc = it.get("PMC Value").and_then(Value::as_i64);
                    Some(PitMenuItem { name, current, options, pmc })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Copie du menu reçu avec `currentSetting` changé pour l'élément `name`.
/// `None` si l'élément est absent ou l'index hors des options.
pub fn with_setting(v: &Value, name: &str, index: i64) -> Option<Value> {
    let mut out = v.clone();
    let arr = if out.is_array() {
        out.as_array_mut()?
    } else if out.pointer("/pitMenu/pitMenu").is_some_and(Value::is_array) {
        out.pointer_mut("/pitMenu/pitMenu")?.as_array_mut()?
    } else {
        out.pointer_mut("/pitMenu")?.as_array_mut()?
    };
    let item = arr.iter_mut().find(|it| it.get("name").and_then(Value::as_str).map(str::trim) == Some(name.trim()))?;
    let n = item.get("settings").and_then(Value::as_array).map(Vec::len).unwrap_or(0) as i64;
    if index < 0 || index >= n {
        return None;
    }
    item["currentSetting"] = Value::from(index);
    Some(out)
}

/// Même garde que le pont (`route_allowed`) : jamais de requête `garage/*` sans
/// séance confirmée, ni hors piste (LMU peut planter si on l'interroge pendant son
/// initialisation, au garage ou sur ses écrans). Le réglage « Interroger le jeu
/// hors piste » lève la seconde condition.
fn require_allowed(route: &str) -> Result<(), AppError> {
    if !session_ready() {
        return Err(code("no_session"));
    }
    if !route_allowed_now(route) {
        return Err(code("off_track"));
    }
    Ok(())
}

/// Erreur renvoyée à l'interface : un code stable, traduit côté front
/// (`pitMenuErrorKey`, `lib/lmuRest.ts`), jamais une phrase dans une langue.
fn code(c: &str) -> AppError {
    AppError::Unsupported(format!("pit_menu:{c}"))
}

fn err(e: FetchError) -> AppError {
    match e {
        FetchError::Unreachable => code("no_response"),
        _ => code("bad_response"),
    }
}

/// Lecture du menu des stands hors commande Tauri (régie tablette, thread dédié).
pub fn read_pit_menu_blocking() -> Result<Vec<PitMenuItem>, AppError> {
    require_allowed(ROUTE_MENU_GET)?;
    let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
    let v = fetch_json(&client, &loopback_base(LMU_REST_PORT), ROUTE_MENU_GET).map_err(err)?;
    Ok(parse_menu(&v))
}

/// Lit le menu des stands du jeu.
#[tauri::command]
pub async fn get_pit_menu() -> Result<Vec<PitMenuItem>, AppError> {
    require_allowed(ROUTE_MENU_GET)?;
    tauri::async_runtime::spawn_blocking(|| {
        let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
        let v = fetch_json(&client, &loopback_base(LMU_REST_PORT), ROUTE_MENU_GET).map_err(err)?;
        Ok(parse_menu(&v))
    })
    .await
    .map_err(|e| AppError::Internal(format!("pit menu: {e}")))?
}

/// Mots d'un libellé d'option, pour comparer deux lectures du menu. Une valeur chiffrée
/// est suivie d'une autonomie qui change à chaque tour (« 40% 8.1 laps », « 40l/18 laps »)
/// ou d'un écart (« 137 (+1) ») : seuls son premier nombre et les mots comptent. Un libellé
/// en toutes lettres (« Neuf Medium ») compte en entier.
fn option_key(label: &str) -> Vec<String> {
    let low = label.trim().to_lowercase();
    let (sign, body) = match low.strip_prefix(['+', '-']) {
        Some(rest) => (&low[..1], rest.trim_start()),
        None => ("", low.as_str()),
    };
    let mut words: Vec<String> = body
        .split(|c: char| c.is_whitespace() || "/()".contains(c))
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect();
    let numeric = |w: &str| w.trim_start_matches(['+', '-']).starts_with(|c: char| c.is_ascii_digit());
    if words.first().is_some_and(|w| numeric(w)) {
        let mut first = true;
        words.retain(|w| std::mem::take(&mut first) || !numeric(w));
        words[0].insert_str(0, sign);
    }
    words
}

/// Index de l'option `label` dans la liste **actuelle** du jeu : celui demandé s'il porte
/// bien ce libellé, sinon le seul qui le porte (liste refaite entre-temps). `None` si
/// l'option a disparu ou si plusieurs la portent.
fn locate_option(options: &[String], index: i64, label: &str) -> Option<i64> {
    let want = option_key(label);
    let same = |o: &String| option_key(o) == want;
    if usize::try_from(index).ok().and_then(|i| options.get(i)).is_some_and(same) {
        return Some(index);
    }
    let mut hits = options.iter().enumerate().filter(|(_, o)| same(o)).map(|(i, _)| i as i64);
    let hit = hits.next()?;
    hits.next().is_none().then_some(hit)
}

/// Le jeu affiche-t-il l'option demandée ? Le libellé fait foi, pas l'index.
fn shows_option(it: &PitMenuItem, index: i64, label: &str) -> bool {
    locate_option(&it.options, index, label) == Some(it.current)
}

/// Règle un élément du menu des stands puis relit le menu : `true` si le jeu
/// affiche bien la nouvelle valeur. `label` : texte de l'option choisie (absent = celui
/// que porte `index` dans le menu lu juste avant l'écriture) ; si le jeu a refait sa liste,
/// l'option est retrouvée par ce texte, jamais remplacée par celle qui a pris son numéro.
#[tauri::command]
pub async fn set_pit_menu_item(name: String, index: i64, label: Option<String>) -> Result<bool, AppError> {
    require_allowed(ROUTE_MENU_SET)?;
    tauri::async_runtime::spawn_blocking(move || {
        // Le jeu reçoit le menu ENTIER à chaque écriture (lu, une ligne changée, renvoyé) :
        // deux écrivains croisés (ordre vocal + énergie automatique) se réécrasaient.
        // Une écriture à la fois, relecture comprise.
        let _guard = MENU_WRITE.lock().unwrap_or_else(|e| e.into_inner());
        let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
        set_item_at(&client, &loopback_base(LMU_REST_PORT), name.trim(), index, label.as_deref())
    })
    .await
    .map_err(|e| AppError::Internal(format!("pit menu: {e}")))?
}

/// Corps de `set_pit_menu_item`, testable avec un faux serveur.
fn set_item_at(client: &reqwest::blocking::Client, base: &str, name: &str, index: i64, label: Option<&str>) -> Result<bool, AppError> {
    let mut wanted = label.map(str::trim).filter(|l| !l.is_empty()).map(str::to_string);
    let mut index = index;
    let mut seen = None;
    // Deux essais : le second seulement si le jeu a refait sa liste pendant l'écriture.
    for _ in 0..2 {
        let current = fetch_json(client, base, ROUTE_MENU_GET).map_err(err)?;
        let item = parse_menu(&current).into_iter().find(|it| it.name == name);
        let options = item.map(|it| it.options).unwrap_or_default();
        let text = match &wanted {
            Some(l) => l.clone(),
            None => usize::try_from(index).ok().and_then(|i| options.get(i)).cloned().unwrap_or_default(),
        };
        let at = locate_option(&options, index, &text).ok_or_else(|| {
            crate::app_warn!("Menu des stands : « {name} », option « {text} » (index {index}) absente ; options : {options:?}");
            code("no_item")
        })?;
        if at != index {
            crate::app_warn!("Menu des stands : « {name} », « {text} » est passé de l'index {index} à {at}");
        }
        index = at;
        let body = with_setting(&current, name, index).ok_or_else(|| code("no_item"))?;
        let payload = menu_array(&body).map(|a| Value::Array(a.clone())).unwrap_or(body);
        let resp = client
            .post(format!("{base}{ROUTE_MENU_SET}"))
            .json(&payload)
            .send()
            .map_err(|_| err(FetchError::Unreachable))?;
        if !resp.status().is_success() {
            crate::app_warn!("Menu des stands : réglage refusé par le jeu (HTTP {})", resp.status().as_u16());
            return Err(code("refused"));
        }
        // Le jeu applique parfois le réglage un peu après la réponse (pneus surtout) :
        // relecture répétée jusqu'à ~1,2 s avant de conclure à un refus.
        for wait_ms in [0u64, 150, 300, 300, 450] {
            if wait_ms > 0 {
                std::thread::sleep(std::time::Duration::from_millis(wait_ms));
            }
            let after = fetch_json(client, base, ROUTE_MENU_GET).map_err(err)?;
            let it = parse_menu(&after).into_iter().find(|it| it.name == name);
            if it.as_ref().is_some_and(|it| shows_option(it, index, &text)) {
                return Ok(true);
            }
            seen = it;
        }
        let moved = seen.as_ref().is_some_and(|it: &PitMenuItem| it.current == index && locate_option(&it.options, index, &text).is_some());
        wanted = Some(text);
        if !moved {
            break;
        }
    }
    // Détail au journal : ce qui était demandé et ce que le jeu affiche.
    match seen {
        Some(it) => crate::app_warn!(
            "Menu des stands : « {name} » demandé sur « {} » (index {index}), le jeu affiche « {} » (index {}) ; options : {:?}",
            wanted.as_deref().unwrap_or("?"),
            it.options.get(it.current as usize).map(String::as_str).unwrap_or("?"),
            it.current,
            it.options
        ),
        None => crate::app_warn!("Menu des stands : « {name} » absent après réglage"),
    }
    Ok(false)
}

/// Fait charger un setup par le jeu, puis relit le setup actif (`garage/summary`) :
/// `true` si le jeu affiche bien ce setup. Mêmes garde-fous que le menu des stands.
#[tauri::command]
pub async fn load_setup_in_game(name: String) -> Result<bool, AppError> {
    let name = name.trim().trim_end_matches(".svm").to_string();
    if !valid_setup_name(&name) {
        return Err(code("bad_name"));
    }
    // L'interface du jeu ne charge un setup qu'au garage : en piste, refus net.
    if crate::commands::lmu_rest::player_driving() {
        return Err(code("on_track"));
    }
    require_allowed(ROUTE_SETUP_LOAD)?;
    tauri::async_runtime::spawn_blocking(move || {
        let client = build_client().ok_or_else(|| AppError::Internal("client HTTP".to_string()))?;
        let base = loopback_base(LMU_REST_PORT);
        let resp = client
            .put(format!("{base}{ROUTE_SETUP_LOAD}"))
            .header("Content-Type", "text/plain; charset=utf-8")
            .body(name.clone())
            .send()
            .map_err(|_| err(FetchError::Unreachable))?;
        if !resp.status().is_success() {
            crate::app_warn!("Chargement du setup « {name} » refusé par le jeu (HTTP {})", resp.status().as_u16());
            return Err(code("refused"));
        }
        // Le jeu applique le setup en différé : quelques relectures.
        // Dossier ET fichier : « Spa\Base » actif ne confirme pas « Monza\Base » demandé.
        let (want_folder, want) = split_setup_name(&name)
            .map(|(d, f)| (d.map(|x| x.to_lowercase()), f.to_lowercase()))
            .unwrap_or_default();
        for _ in 0..4 {
            std::thread::sleep(std::time::Duration::from_millis(400));
            if let Ok(v) = fetch_json(&client, &base, ROUTE_SUMMARY) {
                if let Ok(Parsed::Data(s)) = parse_summary(&v) {
                    let folder_ok = want_folder
                        .as_deref()
                        .map_or(true, |w| s.folder.as_deref().map(str::to_lowercase).as_deref() == Some(w));
                    if s.file.to_lowercase() == want && folder_ok {
                        return Ok(true);
                    }
                }
            }
        }
        Ok(false)
    })
    .await
    .map_err(|e| AppError::Internal(format!("setup load: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn setup_names_are_checked() {
        assert!(valid_setup_name("Spa\\Course v2"));
        assert!(valid_setup_name("Course"));
        assert!(!valid_setup_name("..\\x"));
        assert!(!valid_setup_name("a\\b\\c"));
        assert!(!valid_setup_name("C:x"));
        assert!(!valid_setup_name(" "));
    }

    fn menu() -> Value {
        json!([
            {"name": "VIRTUAL ENERGY:", "currentSetting": 2, "settings": [{"text": "No Change"}, {"text": "40% 8.1 laps"}, {"text": "50% 10.1 laps"}]},
            {"name": "TIRES:", "currentSetting": 0, "PMC Value": 8, "settings": [{"text": "No Change"}, {"text": "Medium"}]}
        ])
    }

    #[test]
    fn pit_menu_routes_follow_the_on_track_rule() {
        use super::super::lmu_rest::{route_allowed, PlayerSpot::*};
        for route in [ROUTE_MENU_GET, ROUTE_MENU_SET] {
            assert!(route_allowed(route, true, Driving, false), "{route} en piste");
            for spot in [GarageStall, Frozen, Absent] {
                assert!(!route_allowed(route, true, spot, false), "{route} {spot:?}");
                assert!(route_allowed(route, true, spot, true), "{route} {spot:?} réglage hors piste");
            }
            assert!(!route_allowed(route, false, Driving, true), "{route} sans séance");
        }
    }

    #[test]
    fn parses_bare_and_wrapped_menus() {
        let m = parse_menu(&menu());
        assert_eq!(m.len(), 2);
        assert_eq!(m[0], PitMenuItem { name: "VIRTUAL ENERGY:".into(), current: 2, options: vec!["No Change".into(), "40% 8.1 laps".into(), "50% 10.1 laps".into()], pmc: None });
        assert_eq!(m[1].pmc, Some(8), "catégorie du jeu lue");
        assert_eq!(parse_menu(&json!({"pitMenu": menu()})).len(), 2);
        assert_eq!(parse_menu(&json!({"pitMenu": {"pitMenu": menu()}})).len(), 2);
        assert!(parse_menu(&json!({"x": 1})).is_empty());
    }

    #[test]
    fn changes_only_the_named_item_within_bounds() {
        let v = with_setting(&menu(), "VIRTUAL ENERGY:", 1).unwrap();
        let m = parse_menu(&v);
        assert_eq!(m[0].current, 1);
        assert_eq!(m[1].current, 0, "les autres éléments ne bougent pas");
        assert!(with_setting(&menu(), "VIRTUAL ENERGY:", 3).is_none(), "index hors options");
        assert!(with_setting(&menu(), "FUEL:", 0).is_none(), "élément absent");
        let wrapped = with_setting(&json!({"pitMenu": {"pitMenu": menu()}}), "TIRES:", 1).unwrap();
        assert_eq!(parse_menu(&wrapped)[1].current, 1);
    }

    #[test]
    fn options_are_compared_by_label() {
        let same = |a: &str, b: &str| option_key(a) == option_key(b);
        assert!(same("40% 8.1 laps", "40% 7.9 laps"), "l'autonomie change à chaque tour");
        assert!(same("40l/18 laps", "40L/17 laps"));
        assert!(same("137 (+1)", "137 (0)"));
        assert!(same("+ 10.0L", "+10.0L"));
        assert!(!same("40% 8.1 laps", "50% 8.1 laps"));
        assert!(!same("Neuf Medium", "Neuf Dur"));
        assert!(!same("Medium 95%", "Medium 80%"));
        assert!(!same("+1", "-1"));
    }

    fn opts(l: &[&str]) -> Vec<String> {
        l.iter().map(|s| s.to_string()).collect()
    }

    /// Listes relevées en jeu les 9 et 10/12 : « Neuf Dur » ajouté, « Neuf Mouillé » décalé.
    #[test]
    fn a_rebuilt_list_never_swaps_the_tyre() {
        let before = opts(&["Aucun changement", "Neuf Medium", "Neuf Mouillé", "INVALID", "Pneus mixtes"]);
        let after = opts(&["Aucun changement", "Neuf Medium", "Neuf Dur", "Neuf Mouillé", "INVALID", "INVALID", "Pneus mixtes"]);
        assert_eq!(locate_option(&before, 2, "Neuf Mouillé"), Some(2));
        assert_eq!(locate_option(&after, 2, "Neuf Mouillé"), Some(3), "retrouvé à sa nouvelle place");
        assert_eq!(locate_option(&before, 2, "Neuf Dur"), None, "disparu : rien n'est écrit");
        assert_eq!(locate_option(&after, 1, "INVALID"), None, "deux fois le même texte : on ne devine pas");
        assert_eq!(locate_option(&after, -1, "Neuf Dur"), Some(2));
        let it = |current| PitMenuItem { name: "TIRES:".into(), current, options: after.clone(), pmc: None };
        assert!(!shows_option(&it(2), 2, "Neuf Mouillé"), "même index, autre gomme : pas confirmé");
        assert!(shows_option(&it(3), 2, "Neuf Mouillé"));
    }

    /// Client des tests au faux jeu : celui de l'app abandonne au bout de 1,2 s, trop court
    /// quand le PC compile ou que le jeu tourne à côté.
    fn patient_client() -> reqwest::blocking::Client {
        reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(20))
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .build()
            .unwrap()
    }

    /// Faux jeu : rend `menus` tour à tour (le dernier se répète), garde les corps reçus.
    fn fake_game(menus: Vec<Value>) -> (String, std::sync::Arc<std::sync::Mutex<Vec<Value>>>) {
        use std::io::{Read, Write};
        let srv = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", srv.local_addr().unwrap());
        let posts = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let log = posts.clone();
        std::thread::spawn(move || {
            let mut n = 0;
            for conn in srv.incoming() {
                let Ok(mut c) = conn else { continue };
                let mut buf = Vec::new();
                let mut chunk = [0u8; 4096];
                let (head, len) = loop {
                    let k = c.read(&mut chunk).unwrap_or(0);
                    buf.extend_from_slice(&chunk[..k]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let h = String::from_utf8_lossy(&buf[..i]).to_lowercase();
                        let len = h.lines().find_map(|l| l.strip_prefix("content-length:")?.trim().parse().ok()).unwrap_or(0usize);
                        break (i + 4, len);
                    }
                    if k == 0 {
                        break (buf.len(), 0);
                    }
                };
                while buf.len() < head + len {
                    let k = c.read(&mut chunk).unwrap_or(0);
                    if k == 0 {
                        break;
                    }
                    buf.extend_from_slice(&chunk[..k]);
                }
                let body = if buf.starts_with(b"POST") {
                    log.lock().unwrap().push(serde_json::from_slice(&buf[head..]).unwrap());
                    "true".to_string()
                } else {
                    let m = menus[n.min(menus.len() - 1)].to_string();
                    n += 1;
                    m
                };
                let _ = write!(
                    c,
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
            }
        });
        (base, posts)
    }

    fn tyres(current: i64, options: &[&str]) -> Value {
        let s: Vec<Value> = options.iter().map(|o| json!({"text": o})).collect();
        json!([{"name": "TIRES:", "currentSetting": current, "settings": s}])
    }

    const SHORT: [&str; 3] = ["Aucun changement", "Neuf Medium", "Neuf Mouillé"];
    const LONG: [&str; 4] = ["Aucun changement", "Neuf Medium", "Neuf Dur", "Neuf Mouillé"];

    #[test]
    fn the_tyre_is_found_again_before_writing() {
        let (base, posts) = fake_game(vec![tyres(0, &LONG), tyres(3, &LONG)]);
        let c = patient_client();
        assert!(set_item_at(&c, &base, "TIRES:", 2, Some("Neuf Mouillé")).unwrap());
        assert_eq!(posts.lock().unwrap()[0][0]["currentSetting"], 3);
    }

    #[test]
    fn a_missing_tyre_is_never_written() {
        let (base, posts) = fake_game(vec![tyres(0, &SHORT)]);
        let c = patient_client();
        assert!(set_item_at(&c, &base, "TIRES:", 2, Some("Neuf Dur")).is_err());
        assert!(posts.lock().unwrap().is_empty());
    }

    /// La liste change entre l'écriture et la relecture : l'index 2 désigne « Neuf Dur ».
    #[test]
    fn a_list_rebuilt_while_writing_is_corrected() {
        let mut menus = vec![tyres(0, &SHORT)];
        menus.extend(std::iter::repeat_n(tyres(2, &LONG), 6));
        menus.push(tyres(3, &LONG));
        let (base, posts) = fake_game(menus);
        let c = patient_client();
        assert!(set_item_at(&c, &base, "TIRES:", 2, None).unwrap());
        let p = posts.lock().unwrap();
        assert_eq!((p.len(), &p[1][0]["currentSetting"]), (2, &json!(3)));
    }
}

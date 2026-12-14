//! Contrôle de dérive de l'API REST locale du jeu (test de maintenance, sans réseau).
//!
//! Relève toutes les routes littérales `"/rest/…"` et `"/navigation/…"` du code Rust
//! (`src/`), puis vérifie que chacune existe dans le schéma swagger du jeu rangé dans
//! `docs/lmu-api/swagger-schema-<version>.json`. À chaque mise à jour du jeu : déposer le
//! nouveau schéma dans ce dossier (le plus récent est pris d'office), ou pointer
//! `LMU_SWAGGER_SCHEMA` vers un fichier, puis `cargo test --lib api_drift`.
//!
//! Règles de correspondance (format du schéma relevé en 1.42 et 1.50) :
//! - `{param}` : un segment quelconque non vide (`/rest/watch/play/{id}`) ;
//! - `(VM_.*)`, `(.*)` : motif libre, le préfixe littéral doit correspondre ;
//! - `/?` final : barre finale facultative (`/rest/sessions/?`) ;
//! - une route du code finissant par `/` est un préfixe complété à l'appel
//!   (`/rest/watch/play/` + id) : on l'accepte si une route du schéma la prolonge.

use std::path::{Path, PathBuf};

/// Routes relevées dans le code, avec le fichier source (pour le message d'échec).
fn collect_used_routes(dir: &Path, out: &mut Vec<(String, String)>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_used_routes(&path, out);
            continue;
        }
        if path.extension().and_then(|e| e.to_str()) != Some("rs") {
            continue;
        }
        if path.file_name().and_then(|n| n.to_str()) == Some("api_drift.rs") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else { continue };
        let file = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        for route in extract_route_literals(&text) {
            if !out.iter().any(|(r, _)| r == &route) {
                out.push((route, file.clone()));
            }
        }
    }
}

/// Littéraux `"/rest/…"` ou `"/navigation/…"` d'un source Rust (commentaires `//` exclus).
pub(crate) fn extract_route_literals(text: &str) -> Vec<String> {
    let mut found = Vec::new();
    for line in text.lines() {
        let code = line.trim_start();
        if code.starts_with("//") {
            continue;
        }
        let mut rest = line;
        while let Some(start) = rest.find('"') {
            let after = &rest[start + 1..];
            let Some(end) = after.find('"') else { break };
            let lit = &after[..end];
            if (lit.starts_with("/rest/") || lit.starts_with("/navigation/")) && !lit.contains(' ') {
                // Paramètres de requête éventuels : seul le chemin compte.
                let path = lit.split('?').next().unwrap_or(lit).to_string();
                if !found.contains(&path) {
                    found.push(path);
                }
            }
            rest = &after[end + 1..];
        }
    }
    found
}

/// Chemins déclarés par le schéma swagger (`paths`).
pub(crate) fn schema_paths(schema_json: &str) -> Vec<String> {
    let v: serde_json::Value = serde_json::from_str(schema_json).expect("schéma swagger illisible");
    v.get("paths")
        .and_then(|p| p.as_object())
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default()
}

/// `true` si `route` correspond au motif `pattern` du schéma.
pub(crate) fn path_matches(pattern: &str, route: &str) -> bool {
    if let Some(base) = pattern.strip_suffix("/?") {
        return path_matches(base, route) || path_matches(&format!("{base}/"), route);
    }
    glob(pattern.as_bytes(), route.as_bytes())
}

/// Correspondance récursive : `{…}` = un segment non vide, `(…)` = motif libre
/// (`.*` = n'importe quoi), le reste littéral.
fn glob(p: &[u8], s: &[u8]) -> bool {
    match p.first() {
        None => s.is_empty(),
        Some(b'{') => {
            let Some(close) = p.iter().position(|&c| c == b'}') else { return false };
            let tail = &p[close + 1..];
            let seg_len = s.iter().position(|&c| c == b'/').unwrap_or(s.len());
            seg_len > 0 && glob(tail, &s[seg_len..])
        }
        Some(b'(') => {
            let Some(close) = p.iter().position(|&c| c == b')') else { return false };
            // Groupe = préfixe littéral puis `.*` : on aplatit en « préfixe + joker ».
            let inner = &p[1..close];
            let lit = inner.strip_suffix(b".*").unwrap_or(inner);
            let tail = &p[close + 1..];
            if !s.starts_with(lit) {
                return false;
            }
            let s = &s[lit.len()..];
            (0..=s.len()).any(|i| glob(tail, &s[i..]))
        }
        Some(&c) => s.first() == Some(&c) && glob(&p[1..], &s[1..]),
    }
}

/// `true` si la route du code est couverte par le schéma.
pub(crate) fn route_known(route: &str, paths: &[String]) -> bool {
    if paths.iter().any(|p| path_matches(p, route)) {
        return true;
    }
    // Préfixe complété à l'appel : `/rest/watch/play/` + id.
    route.ends_with('/') && paths.iter().any(|p| path_matches(p, &format!("{route}x")))
}

/// Schéma à contrôler : `LMU_SWAGGER_SCHEMA`, sinon la version la plus haute du dossier.
fn schema_file() -> PathBuf {
    if let Ok(p) = std::env::var("LMU_SWAGGER_SCHEMA") {
        return PathBuf::from(p);
    }
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("docs").join("lmu-api");
    let mut best: Option<(f64, PathBuf)> = None;
    for entry in std::fs::read_dir(&dir).expect("docs/lmu-api introuvable").flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some(ver) = name.strip_prefix("swagger-schema-").and_then(|n| n.strip_suffix(".json")) else {
            continue;
        };
        let v: f64 = ver.parse().unwrap_or(0.0);
        if best.as_ref().map_or(true, |(b, _)| v > *b) {
            best = Some((v, entry.path()));
        }
    }
    best.expect("aucun swagger-schema-*.json dans docs/lmu-api").1
}

#[test]
fn glob_rules() {
    assert!(path_matches("/rest/watch/play/{id}", "/rest/watch/play/12"));
    assert!(!path_matches("/rest/watch/play/{id}", "/rest/watch/play/"));
    assert!(!path_matches("/rest/watch/play/{id}", "/rest/watch/play/1/2"));
    assert!(path_matches("/rest/garage/(VM_.*)", "/rest/garage/VM_FUEL"));
    assert!(!path_matches("/rest/garage/(VM_.*)", "/rest/garage/summary"));
    assert!(path_matches("/rest/sessions/?", "/rest/sessions"));
    assert!(path_matches("/rest/sessions/?", "/rest/sessions/"));
    assert!(path_matches("/rest/garage/(WM_.*)-(.*)", "/rest/garage/WM_A-B"));
    let paths = vec!["/rest/watch/replaytime/{time}".to_string()];
    assert!(route_known("/rest/watch/replaytime/", &paths));
    assert!(!route_known("/rest/watch/replays", &paths));
}

#[test]
fn extract_skips_comments_and_queries() {
    let src = "// \"/rest/old/route\"\nconst A: &str = \"/rest/a/b?x=1\"; let b = \"/navigation/state\";";
    assert_eq!(extract_route_literals(src), vec!["/rest/a/b", "/navigation/state"]);
}

/// Échoue si une route utilisée par l'app a disparu du schéma du jeu.
#[test]
fn used_routes_exist_in_game_schema() {
    let file = schema_file();
    let schema = std::fs::read_to_string(&file).expect("schéma swagger illisible");
    let paths = schema_paths(&schema);
    assert!(paths.len() > 50, "schéma {} : trop peu de routes ({})", file.display(), paths.len());

    let mut used = Vec::new();
    collect_used_routes(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut used);
    // Garde-fou : le relevé doit trouver les routes connues du code.
    for must in ["/rest/garage/getPlayerGarageData", "/navigation/state", "/rest/watch/replays"] {
        assert!(used.iter().any(|(r, _)| r == must), "relevé incomplet : {must} absent");
    }
    let missing: Vec<String> = used
        .iter()
        .filter(|(r, _)| !route_known(r, &paths))
        .map(|(r, f)| format!("{r} ({f})"))
        .collect();
    assert!(
        missing.is_empty(),
        "routes utilisées absentes du schéma {} :\n  {}",
        file.display(),
        missing.join("\n  ")
    );
}

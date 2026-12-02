//! Types partagés et règles de normalisation reprises de la V1.
//!
//! Source de vérité : `includes/functions.php` et `includes/indexer.php`
//! de LMU Stats Viewer v1.

use serde::Serialize;

/// Ordre canonique des classes (V3 = V1 + distinction LMP2 WEC / ELMS).
pub fn class_order(class: &str) -> i32 {
    match class {
        "Hyper" => 1,
        "LMP2 WEC" => 2,
        "LMP2 ELMS" => 3,
        // LMP2 non résolu (catégorie sans WEC/ELMS) : reste dans la famille LMP2,
        // avant LMP3 — jamais rejeté à 99 après GTE.
        "LMP2" => 3,
        "LMP3" => 4,
        "GT3" => 5,
        "GTE" => 6,
        _ => 99,
    }
}

/// Normalise le nom de classe d'une voiture.
///
/// Règle V1 (`_normalize_car_class`) étendue : la V1 fusionnait toutes les
/// LMP2 ; la V3 distingue **LMP2 WEC** et **LMP2 ELMS** via `<Category>`.
pub fn normalize_car_class(raw: &str, category: &str) -> String {
    let raw = raw.trim();
    if raw.eq_ignore_ascii_case("Hyper") {
        return "Hyper".to_string();
    }
    let spaced = raw.replace('_', " ");
    if spaced.eq_ignore_ascii_case("LMP2 ELMS") {
        return "LMP2 ELMS".to_string();
    }
    if spaced.eq_ignore_ascii_case("LMP2 WEC") {
        return "LMP2 WEC".to_string();
    }
    if spaced.eq_ignore_ascii_case("LMP2") {
        let cat = category.to_uppercase();
        if cat.contains("ELMS") {
            return "LMP2 ELMS".to_string();
        }
        if cat.contains("WEC") {
            return "LMP2 WEC".to_string();
        }
        return "LMP2".to_string();
    }
    raw.to_string()
}

/// Nom unique de voiture — distingue les millésimes (`_compute_unique_car_name` V1).
pub fn compute_unique_car_name(car_type: &str, category: &str) -> String {
    if car_type.contains("Peugeot 9x8") {
        if let Some(year) = extract_wec_year(category) {
            let display = if year == "2024" || year == "2025" {
                "2024/25".to_string()
            } else {
                year
            };
            return format!("{car_type} ({display})");
        }
    }
    car_type.to_string()
}

fn extract_wec_year(category: &str) -> Option<String> {
    let idx = category.find("WEC ")?;
    let rest = &category[idx + 4..];
    let year: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if year.len() == 4 {
        Some(year)
    } else {
        None
    }
}

/// Formate la version du jeu (`_format_game_version` V1) : `major.mmmm`.
pub fn format_game_version(raw: &str) -> String {
    let parts: Vec<&str> = raw.split('.').collect();
    if parts.len() > 1 {
        let major = parts[0];
        let joined: String = parts[1..].concat();
        let minor: String = joined.chars().take(4).collect();
        let minor = format!("{:0<4}", minor);
        format!("{major}.{minor}")
    } else {
        format!("{raw}.0000")
    }
}

/// Calcule le tour optimal (somme des meilleurs secteurs). `None` si incomplet.
pub fn compute_optimal_lap(s1: Option<f64>, s2: Option<f64>, s3: Option<f64>) -> Option<f64> {
    match (s1, s2, s3) {
        (Some(a), Some(b), Some(c)) => Some(a + b + c),
        _ => None,
    }
}

/// Bilan d'une opération d'indexation, renvoyé au frontend.
#[derive(Debug, Default, Clone, Serialize)]
pub struct IndexReport {
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub files_scanned: usize,
    pub sessions_created: usize,
    pub errors: Vec<String>,
}

/// Bilan d'une purge : l'index et le disque sont comptés séparément.
#[derive(Debug, Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurgeReport {
    /// Fichiers retirés de l'index (avec leurs sessions).
    pub index_removed: u32,
    /// Fichiers XML effectivement supprimés du disque.
    pub files_removed: u32,
    /// Fichiers retirés de l'index mais restés sur le disque (verrouillés, droits).
    pub files_failed: u32,
    /// Candidats écartés : le XML a changé depuis le dernier scan ou est illisible.
    pub skipped_changed: u32,
}

/// Règles verrouillées de SUIVI.md §3.2 et §3.6 : ces tests figent le
/// comportement actuel (aucune règle n'est modifiée ici).
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn class_order_follows_locked_ranking() {
        let ordered = ["Hyper", "LMP2 WEC", "LMP2 ELMS", "LMP3", "GT3", "GTE"];
        let ranks: Vec<i32> = ordered.iter().map(|c| class_order(c)).collect();
        assert_eq!(ranks, vec![1, 2, 3, 4, 5, 6]);
        // LMP2 non résolu : reste dans la famille LMP2, avant LMP3.
        assert_eq!(class_order("LMP2"), 3);
        assert_eq!(class_order("Inconnue"), 99);
        assert_eq!(class_order(""), 99);
    }

    #[test]
    fn hyper_is_kept_whatever_the_case() {
        assert_eq!(normalize_car_class("Hyper", ""), "Hyper");
        assert_eq!(normalize_car_class(" hyper ", "WEC 2024"), "Hyper");
    }

    #[test]
    fn lmp2_variants_are_normalized() {
        for raw in ["LMP2 ELMS", "LMP2_ELMS", "LMP2 Elms", "lmp2_elms"] {
            assert_eq!(normalize_car_class(raw, ""), "LMP2 ELMS", "{raw}");
        }
        assert_eq!(normalize_car_class("LMP2_WEC", ""), "LMP2 WEC");
        assert_eq!(normalize_car_class("LMP2 wec", ""), "LMP2 WEC");
    }

    #[test]
    fn bare_lmp2_is_resolved_by_category() {
        assert_eq!(normalize_car_class("LMP2", "ELMS 2025"), "LMP2 ELMS");
        assert_eq!(normalize_car_class("LMP2", "elms"), "LMP2 ELMS");
        assert_eq!(normalize_car_class("LMP2", "WEC 2024"), "LMP2 WEC");
        assert_eq!(normalize_car_class("LMP2", "Autre"), "LMP2");
        assert_eq!(normalize_car_class("lmp2", ""), "LMP2");
    }

    #[test]
    fn other_classes_are_only_trimmed() {
        assert_eq!(normalize_car_class("  GT3 ", "WEC 2024"), "GT3");
        assert_eq!(normalize_car_class("GTE", ""), "GTE");
        assert_eq!(normalize_car_class("LMP3", "ELMS"), "LMP3");
        assert_eq!(normalize_car_class("", ""), "");
    }

    #[test]
    fn unique_car_name_splits_peugeot_vintages() {
        assert_eq!(compute_unique_car_name("Peugeot 9x8", "WEC 2024"), "Peugeot 9x8 (2024/25)");
        assert_eq!(compute_unique_car_name("Peugeot 9x8", "WEC 2025"), "Peugeot 9x8 (2024/25)");
        assert_eq!(compute_unique_car_name("Peugeot 9x8", "WEC 2023"), "Peugeot 9x8 (2023)");
        assert_eq!(
            compute_unique_car_name("Peugeot 9x8", "Hypercar WEC 2026 Evo"),
            "Peugeot 9x8 (2026)"
        );
    }

    #[test]
    fn unique_car_name_is_car_type_otherwise() {
        // Pas de catégorie « WEC YYYY » exploitable.
        assert_eq!(compute_unique_car_name("Peugeot 9x8", ""), "Peugeot 9x8");
        assert_eq!(compute_unique_car_name("Peugeot 9x8", "WEC 24"), "Peugeot 9x8");
        assert_eq!(compute_unique_car_name("Peugeot 9x8", "ELMS 2024"), "Peugeot 9x8");
        // Autre voiture : jamais de millésime.
        assert_eq!(compute_unique_car_name("Ferrari 499P", "WEC 2024"), "Ferrari 499P");
    }

    #[test]
    fn game_version_is_major_plus_four_digit_minor() {
        assert_eq!(format_game_version("0.92"), "0.9200");
        assert_eq!(format_game_version("1.0110"), "1.0110");
        assert_eq!(format_game_version("1.1.2"), "1.1200");
        // Mineur tronqué à 4 chiffres après concaténation des segments.
        assert_eq!(format_game_version("1.12.345"), "1.1234");
        assert_eq!(format_game_version("1"), "1.0000");
        assert_eq!(format_game_version(""), ".0000");
    }

    #[test]
    fn optimal_lap_needs_three_sectors() {
        assert_eq!(compute_optimal_lap(Some(30.0), Some(31.5), Some(29.25)), Some(90.75));
        assert_eq!(compute_optimal_lap(Some(30.0), None, Some(29.0)), None);
        assert_eq!(compute_optimal_lap(None, None, None), None);
    }
}

//! Export MoTeC `.ld` d'un enregistrement de télémétrie du jeu (`.duckdb`), séance
//! entière ou un tour, pour l'ouvrir dans MoTeC i2.
//!
//! Écriture faite ici, d'après la description publique du format (la même que celle du
//! lecteur `motec.rs`), little-endian :
//!  - en-tête de fichier (0x6E2 octets) : marqueur 0x40, pointeurs vers la 1ʳᵉ
//!    description de canal (@0x08), vers les données (@0x0C) et vers l'événement
//!    (@0x24), constantes d'appareil, nombre de canaux (@0x56), date (@0x5E),
//!    heure (@0x7E), pilote (@0x9E), voiture (@0xDE), circuit (@0x15E), commentaire
//!    court (@0x624) ;
//!  - bloc événement (nom, séance, commentaire, pointeur de lieu à 0) ;
//!  - descriptions de canaux (0x7C octets chacune), liste doublement chaînée
//!    (précédent @0x00, suivant @0x04, 0 = fin) : pointeur et nombre d'échantillons,
//!    type (0x07 = flottant, 4 octets), fréquence (Hz), mise à l'échelle neutre
//!    (décalage 0, multiplicateur 1, échelle 1, décimales 0), nom[32], nom court[8],
//!    unité[12] ;
//!  - échantillons float32 de chaque canal, à la suite.
//!
//! Tous les canaux sont rééchantillonnés sur une même fréquence (50 Hz par défaut) :
//! les canaux continus au plus proche, les canaux événementiels en escalier (dernière
//! valeur connue). Les canaux par roue (4 colonnes) donnent 4 canaux suffixés
//! FL/FR/RL/RR. Le fichier est écrit à l'endroit choisi dans la boîte
//! « Enregistrer sous » (jamais dans le dossier du jeu sans le choix du pilote).

use crate::error::AppError;

const HEADER_LEN: usize = 0x6E2;
const EVENT_LEN: usize = 64 + 64 + 1024 + 2;
const CHAN_LEN: usize = 0x7C;
const WHEELS: [&str; 4] = ["FL", "FR", "RL", "RR"];

/// Un canal prêt à écrire (valeurs physiques).
#[derive(Debug, Clone)]
pub struct LdOutChannel {
    pub name: String,
    pub unit: String,
    pub freq: u16,
    pub data: Vec<f32>,
}

/// Informations d'en-tête.
#[derive(Debug, Clone, Default)]
pub struct LdOutMeta {
    pub driver: String,
    pub vehicle: String,
    pub venue: String,
    /// `jj/mm/aaaa`.
    pub date: String,
    /// `hh:mm:ss`.
    pub time: String,
    pub event: String,
    pub session: String,
    pub comment: String,
}

fn put_u16(b: &mut [u8], o: usize, v: u16) {
    b[o..o + 2].copy_from_slice(&v.to_le_bytes());
}
fn put_i16(b: &mut [u8], o: usize, v: i16) {
    b[o..o + 2].copy_from_slice(&v.to_le_bytes());
}
fn put_u32(b: &mut [u8], o: usize, v: u32) {
    b[o..o + 4].copy_from_slice(&v.to_le_bytes());
}
/// Chaîne ASCII bornée (complétée de zéros, toujours terminée par un zéro).
fn put_str(b: &mut [u8], o: usize, len: usize, s: &str) {
    let ascii: Vec<u8> = s.chars().map(|c| if c.is_ascii() && !c.is_ascii_control() { c as u8 } else { b'_' }).collect();
    let n = ascii.len().min(len.saturating_sub(1));
    b[o..o + n].copy_from_slice(&ascii[..n]);
}

/// Nom court (8 octets) : initiales des mots, sinon début du nom.
fn short_name(name: &str) -> String {
    let words: Vec<&str> = name.split_whitespace().collect();
    if words.len() > 1 {
        words.iter().filter_map(|w| w.chars().next()).take(7).collect()
    } else {
        name.chars().take(7).collect()
    }
}

/// Sérialise un fichier `.ld` complet.
pub fn write_ld(meta: &LdOutMeta, channels: &[LdOutChannel]) -> Vec<u8> {
    let n = channels.len();
    let event_ptr = HEADER_LEN;
    let meta_ptr = event_ptr + EVENT_LEN;
    let data_ptr = meta_ptr + n * CHAN_LEN;
    let total = data_ptr + channels.iter().map(|c| c.data.len() * 4).sum::<usize>();
    let mut b = vec![0u8; total];

    // En-tête de fichier.
    put_u32(&mut b, 0x00, 0x40);
    put_u32(&mut b, 0x08, if n > 0 { meta_ptr as u32 } else { 0 });
    put_u32(&mut b, 0x0C, data_ptr as u32);
    put_u32(&mut b, 0x24, event_ptr as u32);
    put_u16(&mut b, 0x40, 1);
    put_u16(&mut b, 0x42, 0x4240);
    put_u16(&mut b, 0x44, 0x0F);
    put_u32(&mut b, 0x46, 0x1F44);
    put_str(&mut b, 0x4A, 8, "ADL");
    put_u16(&mut b, 0x52, 420);
    put_u16(&mut b, 0x54, 0xADB0);
    put_u32(&mut b, 0x56, n as u32);
    put_str(&mut b, 0x5E, 16, &meta.date);
    put_str(&mut b, 0x7E, 16, &meta.time);
    put_str(&mut b, 0x9E, 64, &meta.driver);
    put_str(&mut b, 0xDE, 64, &meta.vehicle);
    put_str(&mut b, 0x15E, 64, &meta.venue);
    put_u32(&mut b, 0x5DE, 0x000C_81A4);
    put_str(&mut b, 0x624, 64, &meta.comment);

    // Événement (lieu non renseigné : pointeur 0).
    put_str(&mut b, event_ptr, 64, &meta.event);
    put_str(&mut b, event_ptr + 64, 64, &meta.session);
    put_str(&mut b, event_ptr + 128, 1024, &meta.comment);

    // Descriptions + données.
    let mut data_at = data_ptr;
    for (i, c) in channels.iter().enumerate() {
        let m = meta_ptr + i * CHAN_LEN;
        put_u32(&mut b, m, if i > 0 { (m - CHAN_LEN) as u32 } else { 0 });
        put_u32(&mut b, m + 0x04, if i + 1 < n { (m + CHAN_LEN) as u32 } else { 0 });
        put_u32(&mut b, m + 0x08, data_at as u32);
        put_u32(&mut b, m + 0x0C, c.data.len() as u32);
        put_u16(&mut b, m + 0x10, 0x2EE1u16.wrapping_add(i as u16));
        put_u16(&mut b, m + 0x12, 0x07);
        put_u16(&mut b, m + 0x14, 4);
        put_u16(&mut b, m + 0x16, c.freq.max(1));
        put_i16(&mut b, m + 0x18, 0);
        put_i16(&mut b, m + 0x1A, 1);
        put_i16(&mut b, m + 0x1C, 1);
        put_i16(&mut b, m + 0x1E, 0);
        put_str(&mut b, m + 0x20, 32, &c.name);
        put_str(&mut b, m + 0x40, 8, &short_name(&c.name));
        put_str(&mut b, m + 0x48, 12, &c.unit);
        for v in &c.data {
            b[data_at..data_at + 4].copy_from_slice(&v.to_le_bytes());
            data_at += 4;
        }
    }
    b
}

/// `RecordingTime` du jeu (« 2026-12-13 20:15:07 » ou ISO) → (`jj/mm/aaaa`, `hh:mm:ss`).
pub fn ld_date_time(recording: &str) -> (String, String) {
    let nums: Vec<u32> = recording
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse().ok())
        .collect();
    if nums.len() >= 3 && nums[0] > 1900 {
        let date = format!("{:02}/{:02}/{:04}", nums[2], nums[1], nums[0]);
        let time = if nums.len() >= 6 {
            format!("{:02}:{:02}:{:02}", nums[3], nums[4], nums[5])
        } else {
            String::new()
        };
        return (date, time);
    }
    (String::new(), String::new())
}

/// Rééchantillonne une colonne sur `npts` points de `t_start` à pas `dt`. NaN → dernière
/// valeur valide (0 au début) : MoTeC i2 trace mal les NaN.
fn resample(col: &[f64], ts: Option<&[f64]>, gps: Option<&[f64]>, t0: f64, duration: f64, t_start: f64, dt: f64, npts: usize) -> Vec<f32> {
    let n = col.len();
    let mut out = Vec::with_capacity(npts);
    let mut last = 0.0f32;
    for k in 0..npts {
        let t = t_start + dt * k as f64;
        let v = if n == 0 {
            f64::NAN
        } else if let Some(ts) = ts {
            let idx = match ts.binary_search_by(|p| p.partial_cmp(&t).unwrap_or(std::cmp::Ordering::Less)) {
                Ok(i) => i,
                Err(0) => 0,
                Err(i) => i - 1,
            };
            col[idx.min(n - 1)]
        } else {
            // Horloge GPS : un trou d'enregistrement ne décale plus la suite (audit T-3).
            col[(super::telemetry::sample_pos(gps, t, t0, duration, n).round() as isize).clamp(0, n as isize - 1) as usize]
        };
        if v.is_finite() {
            last = v as f32;
        }
        out.push(last);
    }
    out
}

/// Bornes GPS d'un tour. Tour absent : erreur, jamais la séance entière sous le nom « Lap n ».
pub(super) fn lap_bounds(laps: &[super::telemetry::LapInfo], lap: i64) -> Result<(f64, f64), AppError> {
    laps.iter()
        .find(|l| l.lap == lap)
        .map(|l| (l.start_time, l.end_time))
        .ok_or_else(|| AppError::NotFound(format!("Tour {lap} absent de cet enregistrement.")))
}

/// Exporte un enregistrement `.duckdb` (séance, ou tour `lap`) en `.ld` à `out_path`
/// (chemin rendu par la boîte « Enregistrer sous » de l'app). Renvoie le nombre de canaux.
#[tauri::command(async)]
pub async fn export_telemetry_ld(path: String, lap: Option<i64>, out_path: String, hz: Option<u16>) -> Result<usize, AppError> {
    use super::telemetry::{gps_time_bounds, load_gps_clock, open_ro, read_channel, read_metadata, segment_laps, table_names};

    if !out_path.to_lowercase().ends_with(".ld") {
        return Err(AppError::Unsupported("Extension attendue : .ld".to_string()));
    }
    let dest = super::save_paths::take(&out_path)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<usize, AppError> {
        let conn = open_ro(&path)?;
        let tables = table_names(&conn)?;
        let meta = read_metadata(&conn)?;
        let (t0, duration) = gps_time_bounds(&conn)?;
        let gps = load_gps_clock(&conn);
        let t_end_all = t0 + duration;
        let (t_start, t_end) = match lap {
            Some(n) => lap_bounds(&segment_laps(&conn, &tables, t0, t_end_all), n)?,
            None => (t0, t_end_all),
        };
        let hz = hz.unwrap_or(50).clamp(1, 100);
        let span = (t_end - t_start).max(0.0);
        let npts = ((span * hz as f64).floor() as usize + 1).min(20_000_000);
        let dt = 1.0 / hz as f64;

        // Canaux déclarés (continus puis événementiels), avec leur unité.
        let mut names: Vec<(String, String)> = Vec::new();
        for (list, sql) in [
            ("channelsList", "SELECT channelName, unit FROM channelsList"),
            ("eventsList", "SELECT eventName, unit FROM eventsList"),
        ] {
            if !tables.contains(list) {
                continue;
            }
            let mut stmt = conn
                .prepare(sql)
                .map_err(|e| AppError::Database(format!("{list} prepare: {e}")))?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1).unwrap_or_default())))
                .map_err(|e| AppError::Database(format!("{list} query: {e}")))?;
            for (name, unit) in rows.flatten() {
                if tables.contains(&name) && !names.iter().any(|(n, _)| n == &name) {
                    names.push((name, unit));
                }
            }
        }

        let mut out: Vec<LdOutChannel> = Vec::new();
        for (name, unit) in &names {
            let Ok(raw) = read_channel(&conn, name) else { continue };
            for d in 0..raw.dims {
                let col = &raw.data[d];
                if !col.iter().any(|v| v.is_finite()) {
                    continue;
                }
                let ts = raw.is_event.then_some(raw.ts.as_slice());
                let label = if raw.dims == 4 {
                    format!("{name} {}", WHEELS[d])
                } else if raw.dims > 1 {
                    format!("{name} {}", d + 1)
                } else {
                    name.clone()
                };
                out.push(LdOutChannel {
                    name: label,
                    unit: unit.clone(),
                    freq: hz,
                    data: resample(col, ts, gps.as_deref(), t0, duration, t_start, dt, npts),
                });
            }
        }
        if out.is_empty() {
            return Err(AppError::NotFound("Aucun canal exportable dans cet enregistrement.".to_string()));
        }

        let get = |k: &str| meta.get(k).cloned().unwrap_or_default();
        let (date, time) = ld_date_time(&get("RecordingTime"));
        let venue = [get("TrackName"), get("TrackLayout")]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let ld_meta = LdOutMeta {
            driver: get("DriverName"),
            vehicle: get("CarName"),
            venue: venue.clone(),
            date,
            time,
            event: venue,
            session: get("SessionType"),
            comment: lap.map(|n| format!("Lap {n}")).unwrap_or_default(),
        };
        let count = out.len();
        std::fs::write(&dest, write_ld(&ld_meta, &out))?;
        Ok(count)
    })
    .await
    .map_err(|e| AppError::Internal(format!("export_telemetry_ld: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::motec::parse_ld;

    fn u32_at(b: &[u8], o: usize) -> u32 {
        u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
    }
    fn str_at(b: &[u8], o: usize, len: usize) -> String {
        let s = &b[o..o + len];
        let end = s.iter().position(|&c| c == 0).unwrap_or(len);
        String::from_utf8_lossy(&s[..end]).to_string()
    }

    #[test]
    fn header_fields_round_trip() {
        let meta = LdOutMeta {
            driver: "Cris".into(),
            vehicle: "BMW M4 LMGT3".into(),
            venue: "Spa".into(),
            date: "13/12/2026".into(),
            time: "20:15:07".into(),
            event: "Spa".into(),
            session: "Practice1".into(),
            comment: "Lap 3".into(),
        };
        let chans = vec![
            LdOutChannel { name: "Ground Speed".into(), unit: "km/h".into(), freq: 50, data: vec![100.0, 101.5, 99.25] },
            LdOutChannel { name: "Brake Pos".into(), unit: "%".into(), freq: 50, data: vec![0.0, 50.0] },
        ];
        let b = write_ld(&meta, &chans);
        assert_eq!(u32_at(&b, 0), 0x40);
        assert_eq!(u32_at(&b, 0x08) as usize, HEADER_LEN + EVENT_LEN);
        assert_eq!(u32_at(&b, 0x24) as usize, HEADER_LEN);
        assert_eq!(u32_at(&b, 0x56), 2);
        assert_eq!(str_at(&b, 0x4A, 8), "ADL");
        assert_eq!(str_at(&b, 0x5E, 16), "13/12/2026");
        assert_eq!(str_at(&b, 0x7E, 16), "20:15:07");
        assert_eq!(str_at(&b, 0x9E, 64), "Cris");
        assert_eq!(str_at(&b, 0xDE, 64), "BMW M4 LMGT3");
        assert_eq!(str_at(&b, 0x15E, 64), "Spa");
        assert_eq!(str_at(&b, 0x624, 64), "Lap 3");
        assert_eq!(str_at(&b, HEADER_LEN + 64, 64), "Practice1");

        // Relu par le lecteur de l'app : noms, unités, fréquences, valeurs.
        let back = parse_ld(&b).expect("relecture");
        assert_eq!(back.len(), 2);
        assert_eq!(back[0].name, "Ground Speed");
        assert_eq!(back[0].unit, "km/h");
        assert_eq!(back[0].freq, 50);
        assert_eq!(back[0].data, vec![100.0, 101.5, 99.25]);
        assert_eq!(back[1].name, "Brake Pos");
        assert_eq!(back[1].data, vec![0.0, 50.0]);
        // Liste chaînée : le 2ᵉ pointe vers le 1ᵉʳ, le dernier se termine par 0.
        let m1 = HEADER_LEN + EVENT_LEN + CHAN_LEN;
        assert_eq!(u32_at(&b, m1) as usize, HEADER_LEN + EVENT_LEN);
        assert_eq!(u32_at(&b, m1 + 4), 0);
    }

    #[test]
    fn long_and_non_ascii_names_are_bounded() {
        let chans = vec![LdOutChannel { name: "x".repeat(80), unit: "°C".into(), freq: 10, data: vec![1.0] }];
        let b = write_ld(&LdOutMeta::default(), &chans);
        let m = HEADER_LEN + EVENT_LEN;
        assert_eq!(str_at(&b, m + 0x20, 32).len(), 31);
        assert_eq!(str_at(&b, m + 0x48, 12), "_C");
    }

    #[test]
    fn a_missing_lap_is_an_error() {
        use crate::commands::telemetry::LapInfo;
        let laps = [
            LapInfo { lap: 1, start_time: 10.0, end_time: 100.0, ..Default::default() },
            LapInfo { lap: 2, start_time: 100.0, end_time: 190.0, ..Default::default() },
        ];
        assert_eq!(lap_bounds(&laps, 2).unwrap(), (100.0, 190.0));
        assert!(matches!(lap_bounds(&laps, 7), Err(AppError::NotFound(_))));
    }

    #[test]
    fn date_time_from_recording() {
        assert_eq!(ld_date_time("2026-12-13 20:15:07"), ("13/12/2026".into(), "20:15:07".into()));
        assert_eq!(ld_date_time("2026-12-13T08:05:00Z"), ("13/12/2026".into(), "08:05:00".into()));
        assert_eq!(ld_date_time(""), (String::new(), String::new()));
    }

    #[test]
    fn resample_steps_events_and_fills_nan() {
        // Canal événementiel : escalier.
        let v = resample(&[1.0, 2.0], Some(&[0.0, 1.0]), None, 0.0, 2.0, 0.0, 0.5, 5);
        assert_eq!(v, vec![1.0, 1.0, 2.0, 2.0, 2.0]);
        // Canal continu à 2 Hz sur 2 s, NaN remplacé par la valeur précédente.
        let v = resample(&[0.0, f64::NAN, 2.0, 3.0], None, None, 0.0, 2.0, 0.0, 0.5, 4);
        assert_eq!(v, vec![0.0, 0.0, 2.0, 3.0]);
        // Audit T-3 : horloge GPS avec un trou de 1 s entre le 2e et le 3e échantillon.
        let gps = [0.0, 0.5, 1.5, 2.0];
        let v = resample(&[10.0, 11.0, 12.0, 13.0], None, Some(&gps), 0.0, 2.0, 1.5, 0.5, 2);
        assert_eq!(v, vec![12.0, 13.0]);
    }
}

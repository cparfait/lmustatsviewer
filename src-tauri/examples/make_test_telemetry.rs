//! Fabrique des fichiers de télémétrie `.duckdb` au format du jeu à partir de séances
//! exportées en JSON (`export-sessions.mjs`), pour essayer la liste Télémétrie sans rouler.
//! Usage : cargo run --example make_test_telemetry -- <dossier json> <dossier .duckdb>
//! Outil d'essai local : ne fait pas partie de l'app.

use std::fs;
use std::path::Path;

use duckdb::{params, Connection};
use serde::Deserialize;

#[derive(Deserialize)]
struct Session {
    file: String,
    track: String,
    car: String,
    started: String,
    t: Vec<f64>,
    lap: Vec<i64>,
    dist: Vec<f64>,
    speed: Vec<f64>,
    brake: Vec<f64>,
    throttle: Vec<f64>,
    steer: Vec<f64>,
    x: Vec<f64>,
    z: Vec<f64>,
}

fn continuous(conn: &Connection, name: &str, unit: &str, freq: i64, values: &[f64]) -> duckdb::Result<()> {
    conn.execute_batch(&format!("CREATE TABLE \"{name}\" (value DOUBLE)"))?;
    let mut app = conn.appender(name)?;
    for v in values {
        app.append_row(params![v])?;
    }
    drop(app);
    conn.execute("INSERT INTO channelsList VALUES (?, ?, ?)", params![name, freq, unit])?;
    Ok(())
}

fn event(conn: &Connection, name: &str, unit: &str, rows: &[(f64, f64)]) -> duckdb::Result<()> {
    conn.execute_batch(&format!("CREATE TABLE \"{name}\" (ts DOUBLE, value DOUBLE)"))?;
    let mut app = conn.appender(name)?;
    for (ts, v) in rows {
        app.append_row(params![ts, v])?;
    }
    drop(app);
    conn.execute("INSERT INTO eventsList VALUES (?, ?)", params![name, unit])?;
    Ok(())
}

fn write(s: &Session, out: &Path) -> duckdb::Result<()> {
    let _ = fs::remove_file(out);
    let conn = Connection::open(out)?;
    conn.execute_batch(
        "CREATE TABLE metadata (key VARCHAR, value VARCHAR);
         CREATE TABLE channelsList (channelName VARCHAR, frequency BIGINT, unit VARCHAR);
         CREATE TABLE eventsList (eventName VARCHAR, unit VARCHAR);",
    )?;
    let class = if s.car.contains("ELMS") || s.car.contains("LMP") { "LMP2" } else { "Hyper" };
    for (k, v) in [
        ("TrackName", s.track.as_str()),
        ("TrackLayout", s.track.as_str()),
        ("CarName", s.car.as_str()),
        ("CarClass", class),
        ("SessionType", "Practice"),
        ("DriverName", "Pilote d'essai"),
        ("RecordingTime", s.started.as_str()),
        ("WeatherConditions", "Clear"),
    ] {
        conn.execute("INSERT INTO metadata VALUES (?, ?)", params![k, v])?;
    }
    // Échantillonnage d'origine : ~50 Hz.
    let dur = (s.t.last().unwrap_or(&0.0) - s.t.first().unwrap_or(&0.0)).max(1.0);
    let freq = ((s.t.len() as f64) / dur).round() as i64;
    let lat: Vec<f64> = s.z.iter().map(|z| 45.0 + z / 111_200.0).collect();
    let lon: Vec<f64> = s.x.iter().map(|x| 5.0 + x / (111_320.0 * 45f64.to_radians().cos())).collect();
    continuous(&conn, "GPS Time", "s", freq, &s.t)?;
    continuous(&conn, "Ground Speed", "km/h", freq, &s.speed)?;
    continuous(&conn, "Brake Pos", "%", freq, &s.brake)?;
    continuous(&conn, "Throttle Pos", "%", freq, &s.throttle)?;
    continuous(&conn, "Steering Pos", "%", freq, &s.steer)?;
    continuous(&conn, "Lap Dist", "m", freq, &s.dist)?;
    continuous(&conn, "GPS Latitude", "deg", freq, &lat)?;
    continuous(&conn, "GPS Longitude", "deg", freq, &lon)?;
    // Pas de bords de piste dans ces séances : route approchée de 12 m centrée sur la
    // trajectoire (écart latéral nul, bord à 6 m), pour que la vue 3D ait une surface.
    continuous(&conn, "Path Lateral", "m", freq, &vec![0.0; s.t.len()])?;
    continuous(&conn, "Track Edge", "m", freq, &vec![6.0; s.t.len()])?;
    // Tours : un événement à chaque changement de numéro ; chrono posé à la ligne suivante.
    let mut laps: Vec<(f64, f64)> = Vec::new();
    let mut times: Vec<(f64, f64)> = Vec::new();
    for i in 0..s.lap.len() {
        if i == 0 || s.lap[i] != s.lap[i - 1] {
            if let Some(&(start, _)) = laps.last() {
                times.push((s.t[i], s.t[i] - start));
            }
            laps.push((s.t[i], s.lap[i] as f64));
        }
    }
    event(&conn, "Lap", "", &laps)?;
    // Le premier tour démarre en cours d'enregistrement : pas de chrono officiel pour lui.
    let official: Vec<(f64, f64)> = times.into_iter().skip(1).collect();
    event(&conn, "Lap Time", "s", &official)?;
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (src, dst) = (Path::new(&args[1]), Path::new(&args[2]));
    fs::create_dir_all(dst).unwrap();
    let mut n = 0;
    for entry in fs::read_dir(src).unwrap().flatten() {
        let p = entry.path();
        if p.extension().map(|e| e != "json").unwrap_or(true) {
            continue;
        }
        let s: Session = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        let out = dst.join(s.file.replace(".parquet", ".duckdb"));
        match write(&s, &out) {
            Ok(()) => n += 1,
            Err(e) => eprintln!("{} : {e}", s.file),
        }
    }
    println!("{n} fichiers .duckdb écrits dans {}", dst.display());
}

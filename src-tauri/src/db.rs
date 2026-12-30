//! Couche d'accès SQLite — connexion et schéma.
//!
//! Schéma calqué sur la V1 (PHP) mais mono-profil et étendu pour stocker
//! TOUS les pilotes de chaque session (la V1 ne stockait que le joueur et
//! re-parsait le XML pour les détails de course). Les agrégats par pilote
//! (best_lap, secteurs, optimal, vmax, progression…) sont pré-calculés à
//! l'indexation, exactement selon les règles de `indexer.php` de la V1.

use std::sync::{Mutex, MutexGuard};

use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use tauri::Manager;

use crate::error::AppError;

pub struct DbState {
    conn: Mutex<Connection>,
}

/// Schéma complet — base créée from scratch (V3 ne migre pas d'ancienne base).
const SCHEMA: &str = "
-- Configuration applicative (mono-profil) : player_name, lmu_path,
-- results_dir, language, theme, timezone, default_since_version,
-- ohne_speed_enabled, etc.
CREATE TABLE IF NOT EXISTS config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- Une ligne par fichier XML indexé (métadonnées d'événement).
CREATE TABLE IF NOT EXISTS xml_index (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    filename         TEXT    UNIQUE NOT NULL,
    file_path        TEXT    NOT NULL,
    mtime            INTEGER NOT NULL,
    timestamp        INTEGER NOT NULL DEFAULT 0,
    time_string      TEXT    NOT NULL DEFAULT '',
    track            TEXT    NOT NULL DEFAULT '',
    track_course     TEXT    NOT NULL DEFAULT '',
    track_event      TEXT    NOT NULL DEFAULT '',
    setting          TEXT    NOT NULL DEFAULT '',
    game_version     TEXT    NOT NULL DEFAULT '',
    race_laps        INTEGER NOT NULL DEFAULT 0,
    race_time        REAL    NOT NULL DEFAULT 0,
    track_length     REAL    NOT NULL DEFAULT 0,
    mech_fail_rate   INTEGER NOT NULL DEFAULT 0,
    damage_mult      INTEGER NOT NULL DEFAULT 0,
    fuel_mult        REAL    NOT NULL DEFAULT 0,
    tire_mult        REAL    NOT NULL DEFAULT 0,
    vehicles_allowed TEXT    NOT NULL DEFAULT '',
    has_any_laps     INTEGER NOT NULL DEFAULT 0,
    event_id         INTEGER NOT NULL DEFAULT 0,
    indexed_at       INTEGER NOT NULL DEFAULT 0,
    -- Serveur de la séance (`<ServerName>`, `<Dedicated>` : 1 dédié, 0 joueur, -1 inconnu).
    server_name      TEXT    NOT NULL DEFAULT '',
    dedicated        INTEGER NOT NULL DEFAULT -1
);

-- Une ligne par session (Practice1 / Qualify / Race) d'un fichier XML.
CREATE TABLE IF NOT EXISTS sessions (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    xml_id           INTEGER NOT NULL REFERENCES xml_index(id) ON DELETE CASCADE,
    session_type     TEXT    NOT NULL,             -- Practice1 | Qualify | Race
    event_id         INTEGER NOT NULL DEFAULT 0,
    timestamp        INTEGER NOT NULL DEFAULT 0,
    track            TEXT    NOT NULL DEFAULT '',
    track_course     TEXT    NOT NULL DEFAULT '',
    setting          TEXT    NOT NULL DEFAULT '',
    game_version     TEXT    NOT NULL DEFAULT '',
    participants     INTEGER NOT NULL DEFAULT 0,
    session_laps     INTEGER NOT NULL DEFAULT 0,   -- <Laps> de la session
    session_minutes  INTEGER NOT NULL DEFAULT 0    -- <Minutes> de la session
);

-- Une ligne par pilote par session (TOUS les pilotes, pas seulement le joueur).
-- Les agrégats sont pré-calculés à l'indexation (règles V1 indexer.php).
CREATE TABLE IF NOT EXISTS results (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id       INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    driver_name      TEXT    NOT NULL,
    driver_id        INTEGER NOT NULL DEFAULT 0,
    is_player        INTEGER NOT NULL DEFAULT 0,
    veh_file         TEXT    NOT NULL DEFAULT '',
    veh_name         TEXT    NOT NULL DEFAULT '',   -- livrée
    category         TEXT    NOT NULL DEFAULT '',
    car_type         TEXT    NOT NULL DEFAULT '',
    car_class        TEXT    NOT NULL DEFAULT '',   -- normalisée (Hyper, LMP2 ELMS…)
    unique_car_name  TEXT    NOT NULL DEFAULT '',   -- ex. 'Peugeot 9x8 (2024/25)'
    car_number       INTEGER NOT NULL DEFAULT 0,
    team_name        TEXT    NOT NULL DEFAULT '',
    control_aids     TEXT    NOT NULL DEFAULT '',
    position         INTEGER NOT NULL DEFAULT 0,
    class_position   INTEGER NOT NULL DEFAULT 0,
    grid_pos         INTEGER NOT NULL DEFAULT 0,
    class_grid_pos   INTEGER NOT NULL DEFAULT 0,
    laps_count       INTEGER NOT NULL DEFAULT 0,
    laps_led         INTEGER NOT NULL DEFAULT 0,
    finish_time      REAL,
    finish_status    TEXT    NOT NULL DEFAULT '',
    pitstops         INTEGER NOT NULL DEFAULT 0,
    -- Meilleur tour complet (s1+s2+s3 tous > 0)
    best_lap         REAL,
    best_lap_s1      REAL,
    best_lap_s2      REAL,
    best_lap_s3      REAL,
    -- Meilleurs secteurs absolus (tous tours confondus)
    abs_best_s1      REAL,
    abs_best_s2      REAL,
    abs_best_s3      REAL,
    optimal_lap      REAL,
    vmax             REAL,
    progression      INTEGER,
    total_laps_valid INTEGER NOT NULL DEFAULT 0,
    total_lap_time   REAL    NOT NULL DEFAULT 0,
    -- Stratégie carburant
    start_fuel       REAL,
    finish_fuel      REAL,
    -- Statistiques comparateur de pilotes
    median_lap       REAL,
    std_dev          REAL,
    avg_best_5       REAL
);

-- Une ligne par tour par pilote.
CREATE TABLE IF NOT EXISTS laps (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    result_id    INTEGER NOT NULL REFERENCES results(id) ON DELETE CASCADE,
    session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    driver_name  TEXT    NOT NULL,
    lap_num      INTEGER NOT NULL DEFAULT 0,
    position     INTEGER NOT NULL DEFAULT 0,   -- attribut 'p'
    lap_time     REAL,
    s1           REAL,
    s2           REAL,
    s3           REAL,
    top_speed    REAL,
    fuel         REAL,
    fuel_used    REAL,
    twfl         REAL,
    twfr         REAL,
    twrl         REAL,
    twrr         REAL,
    fcompound    TEXT    NOT NULL DEFAULT '',
    rcompound    TEXT    NOT NULL DEFAULT '',
    is_pit       INTEGER NOT NULL DEFAULT 0,
    is_valid     INTEGER NOT NULL DEFAULT 1,
    et           REAL                          -- heure de session au début du tour
);

-- Événements de flux par session : chat, pénalités, incidents (détails de course).
CREATE TABLE IF NOT EXISTS stream_events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    event_type   TEXT    NOT NULL,             -- ChatMessage | Penalty | Incident | Sector | Sent
    et           REAL    NOT NULL DEFAULT 0,
    text         TEXT    NOT NULL DEFAULT ''
);

-- Garage : configurations de voiture (.svm). Repris de la V2 (sans profile_id).
CREATE TABLE IF NOT EXISTS setups (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    car                 TEXT    NOT NULL,
    circuit             TEXT    NOT NULL,
    name                TEXT    NOT NULL,
    svm_path            TEXT    NOT NULL,
    content_json        TEXT,
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
    setup_type          TEXT    NOT NULL DEFAULT 'Autres',
    -- Session de référence liée au setup (V1 `best_lap_session_id`).
    -- NULL si aucun tour lié. Pas de FK : la réindexation recrée les sessions
    -- avec de nouveaux id. La clé stable ci-dessous (fichier XML, type de
    -- séance, rang dans le fichier) est mémorisée avant chaque indexation et
    -- sert à rattacher le lien à la séance recréée (`restore_setup_links`).
    linked_session_id   INTEGER,
    linked_xml_filename TEXT,
    linked_session_type TEXT,
    linked_session_ord  INTEGER,
    -- Origine du setup :
    --   'game' → trouvé sur disque (créé in-game ou importé manuellement).
    --           Lecture seule depuis V3 pour éviter de corrompre un fichier
    --           du jeu — l'utilisateur duplique d'abord s'il veut modifier.
    --   'app'  → créé via la modale « Nouveau setup » de V3. Éditable.
    source              TEXT    NOT NULL DEFAULT 'game'
);

-- Setup réellement roulé : un tour bouclé en piste + le setup chargé dans la
-- voiture à ce moment (`garage/summary` du jeu). Les sessions (XML) sont
-- reconnues plus tard par leurs chronos (`setup_usage.rs`) : aucune clé vers
-- `sessions` ni `setups`, dont les id changent au rescan. Pas vidé par une
-- réindexation : c'est une donnée captée en piste, impossible à reconstruire.
CREATE TABLE IF NOT EXISTS setup_laps (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    recorded_at   INTEGER NOT NULL,              -- epoch s
    track         TEXT    NOT NULL DEFAULT '',   -- mémoire partagée (mTrackName)
    session_kind  INTEGER NOT NULL DEFAULT -1,   -- mSession
    lap_num       INTEGER NOT NULL,              -- compteur de tours du joueur
    lap_time      REAL,                          -- NULL : chrono absent
    setup_name    TEXT    NOT NULL,              -- activeSetup tel quel
    setup_folder  TEXT,                          -- dossier sous Settings (NULL : setup intégré)
    setup_file    TEXT    NOT NULL,              -- fichier, sans .svm
    unsaved       INTEGER,                       -- 1 : réglages non enregistrés
    car           TEXT,
    wet           REAL,                          -- humidité moyenne de la trajectoire (0-1)
    fingerprint   TEXT                           -- empreinte des réglages du fichier (NULL : inconnue)
);
CREATE INDEX IF NOT EXISTS idx_setup_laps_time ON setup_laps(recorded_at);

-- Réglages derrière chaque empreinte de `setup_laps.fingerprint` (`section.clé → index`,
-- JSON) : part commune entre deux contenus d'un même fichier (version ou autre setup).
CREATE TABLE IF NOT EXISTS setup_prints (
    fingerprint  TEXT    PRIMARY KEY,
    settings     TEXT    NOT NULL,
    first_seen   INTEGER NOT NULL DEFAULT 0     -- epoch s
);

-- Setups dont le pilote a retiré le lien de référence : le lien automatique ne le
-- repose pas. Clé = chemin sous `Settings` (`setup_usage::key_of_path`), car les
-- id de `setups` changent au rescan. Comme `setup_laps`, survit à une réindexation.
CREATE TABLE IF NOT EXISTS setup_link_cleared (
    setup_key  TEXT PRIMARY KEY
);

-- Relevés en direct (`live_record.rs`) : complètent les résultats des courses en
-- ligne, dont le XML n'a ni carburant ni usure par tour. `run_id` = un passage en
-- séance vu par l'app ; la séance du XML est reconnue par les chronos du joueur
-- (comme `setup_laps`). Pas vidés par une réindexation : données captées en piste.
CREATE TABLE IF NOT EXISTS live_laps (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id        INTEGER NOT NULL,
    recorded_at   INTEGER NOT NULL,              -- epoch s
    track         TEXT    NOT NULL DEFAULT '',
    session_kind  INTEGER NOT NULL DEFAULT -1,
    lap_num       INTEGER NOT NULL,              -- compteur de tours du joueur
    lap_time      REAL,
    complete      INTEGER NOT NULL DEFAULT 0,    -- 1 : tour suivi de bout en bout
    fuel          REAL,                          -- fraction du réservoir à la ligne
    fuel_used     REAL,                          -- fraction consommée (tour complet seulement)
    fuel_added    REAL,                          -- fraction ajoutée (plein) pendant le tour
    ve            REAL,                          -- énergie virtuelle (fraction) à la ligne
    ve_used       REAL,
    twfl REAL, twfr REAL, twrl REAL, twrr REAL,  -- gomme restante (fraction)
    pit           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_live_laps_time ON live_laps(recorded_at);

CREATE TABLE IF NOT EXISTS live_pit_stops (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id        INTEGER NOT NULL,
    recorded_at   INTEGER NOT NULL,
    track         TEXT    NOT NULL DEFAULT '',
    session_kind  INTEGER NOT NULL DEFAULT -1,
    car_id        INTEGER NOT NULL,              -- mID de la voiture
    driver        TEXT    NOT NULL DEFAULT '',   -- pilote à l'entrée
    driver_out    TEXT    NOT NULL DEFAULT '',   -- pilote à la sortie (relais)
    vehicle       TEXT    NOT NULL DEFAULT '',
    car_class     TEXT    NOT NULL DEFAULT '',
    is_player     INTEGER NOT NULL DEFAULT 0,
    lap           INTEGER NOT NULL,              -- tour en cours à l'entrée
    entry_et      REAL    NOT NULL,              -- heure de séance (s)
    exit_et       REAL    NOT NULL,
    lane_s        REAL    NOT NULL,              -- temps dans la voie des stands
    stop_s        REAL,                          -- temps à l'arrêt (NULL : inconnu)
    fuel_added    REAL,                          -- % du réservoir (NULL : inconnu)
    energy_added  REAL,                          -- % d'énergie virtuelle (NULL : inconnu)
    tyres_changed INTEGER,                       -- roues changées 0-4 (NULL : inconnu)
    tyres_fresh   INTEGER,
    compound      TEXT,
    penalty       INTEGER                        -- 1 : arrêt pour purger une pénalité
);
CREATE INDEX IF NOT EXISTS idx_live_pit_stops_time ON live_pit_stops(recorded_at);

-- Résumé des fichiers de télémétrie déjà lus (liste Télémétrie). Un fichier dont le chemin,
-- la taille et la date n'ont pas changé n'est pas rouvert : la liste s'affiche sans relire
-- chaque .duckdb (156 s avec beaucoup d'enregistrements). `version` = format du résumé :
-- une autre valeur est ignorée et le fichier relu. Simple cache : peut être vidé sans perte.
CREATE TABLE IF NOT EXISTS telemetry_file_cache (
    path        TEXT PRIMARY KEY,
    size_bytes  INTEGER NOT NULL,
    mtime       INTEGER NOT NULL,
    version     INTEGER NOT NULL,
    info        TEXT NOT NULL
);

-- Fichiers XML purgés volontairement par l'utilisateur (« purger sessions vides »).
-- La sync delta saute ces fichiers tant que leur `mtime` est inchangé : sans cela,
-- le scan filesystem les détecterait comme « nouveaux » et les réindexerait à
-- chaque démarrage. Si le fichier est modifié (mtime > purged.mtime), on le
-- réindexe quand même (le joueur a peut-être rejoué la session).
CREATE TABLE IF NOT EXISTS purged_files (
    filename   TEXT PRIMARY KEY,
    mtime      INTEGER NOT NULL,
    purged_at  INTEGER NOT NULL DEFAULT 0,
    -- Chemin du fichier purgé : un homonyme d'un autre dossier n'est pas lui.
    -- NULL pour une purge antérieure (on retombe alors sur nom + date).
    file_path  TEXT
);

-- Fichiers XML que l'app n'a pas su lire. La sync delta ne les retente que si
-- le fichier change (date, chemin) ou si l'app change de version (un lecteur
-- corrigé doit pouvoir les reprendre) : sans cela, chaque démarrage relisait et
-- journalisait les mêmes fichiers illisibles.
CREATE TABLE IF NOT EXISTS failed_files (
    filename    TEXT PRIMARY KEY,
    file_path   TEXT NOT NULL,
    mtime       INTEGER NOT NULL,
    error       TEXT NOT NULL DEFAULT '',
    app_version TEXT NOT NULL DEFAULT '',
    failed_at   INTEGER NOT NULL DEFAULT 0
);

-- Objectifs de coaching épinglés par le pilote (mémoire longitudinale du
-- Coach IA). Une note = un conseil/objectif retenu après une analyse, attaché
-- à un combo circuit/voiture. Réinjectée dans le contexte IA à la prochaine
-- session sur le même combo pour fermer la boucle conseil → pratique → vérif.
CREATE TABLE IF NOT EXISTS coach_notes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at   INTEGER NOT NULL DEFAULT 0,
    track        TEXT    NOT NULL,
    track_course TEXT    NOT NULL DEFAULT '',
    car          TEXT    NOT NULL DEFAULT '',   -- unique_car_name (clé combo)
    car_class    TEXT    NOT NULL DEFAULT '',
    note         TEXT    NOT NULL
);

-- Cache des temps de référence communautaires ohne_speed.
CREATE TABLE IF NOT EXISTS ohne_speed_cache (
    track      TEXT NOT NULL,
    layout     TEXT NOT NULL,
    class      TEXT NOT NULL,
    tier       TEXT NOT NULL,
    lap_time   REAL NOT NULL,
    fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (track, layout, class, tier)
);

-- ── Coach par virage : références denses v2 (cf. COACH-LIVE-SPEC.md §3) ─────
-- Un tour de référence par combo circuit × voiture (clé par VOITURE, pas par
-- classe : une 499P et une 963 n'ont pas les mêmes freinages). Canaux
-- rééchantillonnés à pas constant (step_m, 4 m par défaut) et sérialisés en
-- BLOB Float32 little-endian : 8 canaux concaténés dans l'ordre
-- time,speed,brake,throttle,steer,g_lat,g_long,gear (n_points chacun).
-- kind : 'best' (tour du joueur), 'ghost' (importé), 'stale' (périmé —
-- lisible mais deltas relatifs uniquement).
CREATE TABLE IF NOT EXISTS coach_ref (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    track       TEXT    NOT NULL,
    car_model   TEXT    NOT NULL,
    car_class   TEXT    NOT NULL DEFAULT '',
    kind        TEXT    NOT NULL DEFAULT 'best',
    created_at  INTEGER NOT NULL DEFAULT 0,
    game_build  TEXT    NOT NULL DEFAULT '',
    lap_time    REAL    NOT NULL,
    step_m      REAL    NOT NULL DEFAULT 4.0,
    n_points    INTEGER NOT NULL,
    meta_json   TEXT    NOT NULL DEFAULT '{}',
    channels    BLOB    NOT NULL
);

-- Fenêtres de virage de la réf (bornes curvilignes + métriques cibles).
-- corner_uid = identité STABLE du virage, conservée entre re-détections par
-- appariement d'apex_dist (< 40 m) — la mémoire longitudinale s'indexe dessus.
CREATE TABLE IF NOT EXISTS coach_corner (
    ref_id             INTEGER NOT NULL REFERENCES coach_ref(id) ON DELETE CASCADE,
    corner_uid         TEXT    NOT NULL,
    n                  INTEGER NOT NULL,
    entry_dist         REAL    NOT NULL,
    brake_dist         REAL    NOT NULL,
    apex_dist          REAL    NOT NULL,
    exit_dist          REAL    NOT NULL,
    vmin               REAL    NOT NULL,
    ventry             REAL    NOT NULL,
    vexit              REAL    NOT NULL,
    full_throttle_dist REAL    NOT NULL,
    PRIMARY KEY (ref_id, corner_uid)
);

-- Progression par virage inter-sessions (boucle d'apprentissage §11, P4.1). Une
-- ligne = résumé d'UN virage sur UNE session de roulage, écrit au débrief (retour
-- stand / fin de session). Sert la tendance (pente sur les N dernières sessions),
-- le taux de réussite et le rappel du chantier au prochain roulage sur le combo.
-- corner_uid = identité stable (comme coach_corner). session_at = horodatage
-- commun à toutes les lignes d'un même débrief (regroupe la session).
CREATE TABLE IF NOT EXISTS corner_history (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    track        TEXT    NOT NULL,
    car_model    TEXT    NOT NULL,
    corner_uid   TEXT    NOT NULL,
    n            INTEGER NOT NULL,
    session_at   INTEGER NOT NULL,          -- epoch s, commun aux lignes d'un débrief
    passes       INTEGER NOT NULL DEFAULT 0,-- passages propres mesurés (non muets)
    median_dt    REAL    NOT NULL DEFAULT 0,-- pace : Δt médian vs réf (s)
    iqr_dt       REAL    NOT NULL DEFAULT 0,-- constance : IQR des Δt (s)
    success_rate REAL    NOT NULL DEFAULT 0,-- % passages sous seuil [0,1]
    best_dt      REAL    NOT NULL DEFAULT 0,-- meilleur (min) Δt de la session (s)
    brake_m      REAL,                      -- point de freinage médian (m), NULL si non mesuré
    vmin         REAL                       -- vitesse médiane à la corde (km/h), NULL si non mesurée
);

-- (Plus utilisée depuis 2026-12-10, D-49 : phrases du coach écrites à la main ;
-- table gardée pour les bases existantes.)
-- Banque de phrases LLM à slots (COACH-LIVE-SPEC.md §10, P4.3). Un seul appel
-- batch par combo × langue génère des variantes de formulation par (virage,
-- diagnostic) ; les chiffres (delta, vmin…) restent des slots remplis EN CODE au
-- moment du virage → zéro appel LLM sur le chemin critique, fonctionne hors-ligne
-- après génération. `ref_key` invalide la banque quand la réf du combo change ;
-- `variants` = JSON PhraseEntry[] (voir src/lib/coach/phrasebank.ts).
CREATE TABLE IF NOT EXISTS coach_phrasebank (
    track       TEXT    NOT NULL,
    car_model   TEXT    NOT NULL,
    lang        TEXT    NOT NULL,          -- code 2 lettres (fr/en/es/de)
    class_id    TEXT    NOT NULL DEFAULT '',
    ref_key     TEXT    NOT NULL DEFAULT '',
    variants    TEXT    NOT NULL DEFAULT '[]',
    created_at  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (track, car_model, lang)
);

-- File d'envoi du partage communautaire (COMMUNITY-SPEC.md §4 bis, §9). Indexée par
-- la clé d'idempotence (sha256(install_id|fichier XML)) et NON par sessions.id : une
-- réindexation complète ne perd rien et ne renvoie rien en double. Une session n'est
-- `sent` que si l'accusé du serveur (`received`) la cite ; `rejected` = refus définitif
-- (jamais renvoyée) ; `pending` = à retenter après `next_try_at`.
CREATE TABLE IF NOT EXISTS community_outbox (
    session_key  TEXT    PRIMARY KEY,
    state        TEXT    NOT NULL,
    reason       TEXT,
    attempts     INTEGER NOT NULL DEFAULT 0,
    next_try_at  INTEGER NOT NULL DEFAULT 0,
    updated_at   INTEGER NOT NULL DEFAULT 0
);

-- Utilisation du Coach IA (D-132) : un cumul par jour, service, modèle et usage. Reste sur ce
-- PC. `estimated` : réponses dont le service n'a pas donné le décompte ; `unpriced` : réponses
-- sans prix connu (absentes de `usd`).
CREATE TABLE IF NOT EXISTS ai_usage (
    day         TEXT    NOT NULL,
    provider    TEXT    NOT NULL,
    model       TEXT    NOT NULL,
    kind        TEXT    NOT NULL,
    calls       INTEGER NOT NULL DEFAULT 0,
    failed      INTEGER NOT NULL DEFAULT 0,
    tokens_in   INTEGER NOT NULL DEFAULT 0,
    tokens_out  INTEGER NOT NULL DEFAULT 0,
    estimated   INTEGER NOT NULL DEFAULT 0,
    usd         REAL    NOT NULL DEFAULT 0,
    unpriced    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, provider, model, kind)
);

CREATE INDEX IF NOT EXISTS idx_xi_filename    ON xml_index(filename);
CREATE INDEX IF NOT EXISTS idx_xi_event       ON xml_index(event_id);
CREATE INDEX IF NOT EXISTS idx_sessions_xml   ON sessions(xml_id);
CREATE INDEX IF NOT EXISTS idx_sessions_ts    ON sessions(timestamp);
CREATE INDEX IF NOT EXISTS idx_sessions_type  ON sessions(session_type);
CREATE INDEX IF NOT EXISTS idx_results_sess   ON results(session_id);
CREATE INDEX IF NOT EXISTS idx_results_player ON results(is_player);
CREATE INDEX IF NOT EXISTS idx_results_track  ON results(car_class, unique_car_name);
CREATE INDEX IF NOT EXISTS idx_laps_result    ON laps(result_id);
CREATE INDEX IF NOT EXISTS idx_laps_session   ON laps(session_id);
CREATE INDEX IF NOT EXISTS idx_stream_session ON stream_events(session_id);
CREATE INDEX IF NOT EXISTS idx_coach_notes_combo ON coach_notes(track, car);
CREATE INDEX IF NOT EXISTS idx_coach_ref_combo   ON coach_ref(track, car_model);
CREATE INDEX IF NOT EXISTS idx_corner_hist_combo ON corner_history(track, car_model);
CREATE INDEX IF NOT EXISTS idx_phrasebank_combo   ON coach_phrasebank(track, car_model);
";

/// Échec d'ouverture de la base. La base contient aussi des données qu'une réindexation ne
/// rend pas (`config`, `coach_notes`) : seule une vraie corruption autorise la mise de côté.
#[derive(Debug)]
pub enum DbOpenError {
    /// Fichier abîmé (`SQLITE_CORRUPT`, `SQLITE_NOTADB`, `quick_check` en échec).
    Corrupt(String),
    /// Tout le reste (droits, disque plein, fichier verrouillé…) : le fichier n'est pas en cause.
    Other(AppError),
}

impl std::fmt::Display for DbOpenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DbOpenError::Corrupt(e) => write!(f, "{e}"),
            DbOpenError::Other(e) => write!(f, "{e}"),
        }
    }
}

/// Classe une erreur SQLite : corruption du fichier, ou autre cause.
fn classify_db_error(step: &str, e: rusqlite::Error) -> DbOpenError {
    let corrupt = matches!(
        &e,
        rusqlite::Error::SqliteFailure(f, _)
            if matches!(f.code, rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase)
    );
    if corrupt {
        DbOpenError::Corrupt(format!("{step}: {e}"))
    } else {
        DbOpenError::Other(AppError::Database(format!("{step}: {e}")))
    }
}

/// Résultat de `quick_check` : `ok`, ou des lignes de problèmes. Une contrainte non respectée
/// (NULL, CHECK, type STRICT) est une incohérence des données, pas un fichier abîmé.
fn quick_check_damage(rows: &[String]) -> Option<String> {
    let logical = |r: &str| r.starts_with("NULL value in") || r.starts_with("CHECK constraint failed") || r.contains(" value in ");
    rows.iter().find(|r| r.as_str() != "ok" && !logical(r)).cloned()
}

/// Contrôle du fichier à l'ouverture. Parcourt toute la base sans comparer les index aux tables
/// (seul l'`integrity_check` le fait, bien plus lent). Mesuré à 0,53 s pour 76 Mo sans
/// optimisation (`quick_check_cost` dans les tests), soit ~0,15 s pour une base réelle de ~20 Mo.
fn check_file(conn: &Connection) -> Result<(), DbOpenError> {
    let rows = conn
        .prepare("PRAGMA quick_check")
        .and_then(|mut st| st.query_map([], |r| r.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>())
        .map_err(|e| classify_db_error("quick_check", e))?;
    if let Some(damage) = quick_check_damage(&rows) {
        return Err(DbOpenError::Corrupt(format!("quick_check: {damage}")));
    }
    if rows.iter().any(|r| r != "ok") {
        crate::app_warn!("base locale : données incohérentes signalées par quick_check : {}", rows[0]);
    }
    Ok(())
}

/// Fichier mis de côté à ce démarrage (l'app le signale à l'utilisateur).
static QUARANTINED: Mutex<Option<String>> = Mutex::new(None);

/// Met de côté une base abîmée (`lmu_cache.db` → `lmu_cache.db.corrupt-<date>`,
/// avec ses fichiers WAL/SHM) pour que `init_db` reparte d'une base neuve. Rien
/// n'est effacé : le fichier reste disponible pour un rapport de bug.
pub fn quarantine_db(app_handle: &tauri::AppHandle) {
    let Ok(dir) = app_handle.path().app_data_dir() else {
        return;
    };
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let kept = quarantine_in(&dir, &stamp.to_string());
    if let (Some(kept), Ok(mut q)) = (kept, QUARANTINED.lock()) {
        *q = Some(kept);
    }
}

/// Renomme les fichiers de la base dans `dir` ; renvoie le nouveau nom du fichier principal.
fn quarantine_in(dir: &std::path::Path, stamp: &str) -> Option<String> {
    let kept = format!("lmu_cache.db.corrupt-{stamp}");
    // Fichier principal d'abord : s'il ne bouge pas, son journal doit rester avec lui.
    std::fs::rename(dir.join("lmu_cache.db"), dir.join(&kept)).ok()?;
    for name in ["lmu_cache.db-wal", "lmu_cache.db-shm"] {
        let from = dir.join(name);
        if from.exists() {
            let _ = std::fs::rename(&from, dir.join(format!("{name}.corrupt-{stamp}")));
        }
    }
    Some(kept)
}

/// Identité communautaire : sans ces trois clés, rien n'est repris.
const IDENTITY_REQUIRED: [&str; 3] = ["community_install_id", "community_tag", "community_token_enc"];
/// Choix du joueur liés à cette identité. Le mode anonyme surtout : le perdre publierait
/// son nom. `community_enabled` n'en fait pas partie : pas d'envoi sans nouveau clic.
const IDENTITY_OPTIONAL: [&str; 4] = [
    "community_anonymous",
    "community_steam",
    "community_avatar_off",
    "community_avatar_ready",
];

/// Identité reprise du fichier mis de côté à ce démarrage (écran d'accueil).
static IDENTITY_KEPT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Lit l'identité dans le fichier abîmé (en lecture seule) et la recopie dans la base
/// neuve. Tout ou rien : un fichier illisible ou une clé obligatoire absente ne laisse
/// aucune trace, et le joueur se reconnecte avec Steam comme avant.
fn copy_identity(from: &std::path::Path, to: &Connection) -> bool {
    let read = || -> Option<Vec<(&str, String)>> {
        let src = Connection::open_with_flags(from, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
        let get = |key: &str| -> Option<String> {
            src.query_row("SELECT value FROM config WHERE key = ?1", params![key], |r| r.get::<_, String>(0))
                .ok()
                .filter(|v| !v.is_empty())
        };
        let mut out = Vec::new();
        for key in IDENTITY_REQUIRED {
            out.push((key, get(key)?));
        }
        for key in IDENTITY_OPTIONAL {
            if let Some(v) = get(key) {
                out.push((key, v));
            }
        }
        Some(out)
    };
    let Some(rows) = read() else { return false };
    let write = || -> rusqlite::Result<()> {
        let tx = to.unchecked_transaction()?;
        for (key, value) in &rows {
            tx.execute(
                "INSERT INTO config (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )?;
        }
        tx.commit()
    };
    write().is_ok()
}

/// Après une mise de côté : tente de reprendre l'identité communautaire dans la base neuve.
pub fn recover_identity(app_handle: &tauri::AppHandle, db: &DbState) {
    let name = QUARANTINED.lock().ok().and_then(|q| q.clone());
    let (Some(name), Ok(dir), Ok(conn)) = (name, app_handle.path().app_data_dir(), get_conn(db)) else {
        return;
    };
    let kept = copy_identity(&dir.join(name), &conn);
    IDENTITY_KEPT.store(kept, std::sync::atomic::Ordering::Relaxed);
    crate::app_info!("base mise de côté : identité communautaire reprise = {kept}");
}

/// L'identité communautaire a-t-elle été reprise du fichier mis de côté ?
#[tauri::command]
pub fn db_quarantine_identity_kept() -> bool {
    IDENTITY_KEPT.load(std::sync::atomic::Ordering::Relaxed)
}

/// Sauvegardes automatiques gardées par motif : les plus récentes, les autres sont effacées.
const AUTO_BACKUPS_KEPT: usize = 3;
/// Dossier des sauvegardes automatiques, à côté de la base.
pub const AUTO_BACKUP_DIR: &str = "backups";

/// Base remplie (au moins un réglage) dont le rang est derrière les migrations de l'app.
fn needs_migration(conn: &Connection) -> bool {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap_or(0);
    if version >= MIGRATIONS.len() as i64 {
        return false;
    }
    conn.query_row("SELECT EXISTS (SELECT 1 FROM config)", [], |r| r.get::<_, bool>(0)).unwrap_or(false)
}

/// Copie cohérente de la base (`VACUUM INTO`) dans `backups/`, avant une opération qui
/// réécrit ou efface beaucoup de lignes (migration, réindexation complète). Incident du
/// 2026-12-19 : une base abîmée sans aucune copie, réglages et historique des setups perdus.
/// La copie est effacée quand l'opération réussit ; seules restent celles d'une opération
/// échouée ou interrompue, et celles faites avant un retrait massif de séances (3 au plus
/// par motif : une réindexation ne pousse pas dehors une copie gardée pour une autre raison).
/// Un échec de copie est journalisé et n'empêche pas l'opération. Renvoie le chemin de la copie.
pub(crate) fn auto_backup(conn: &Connection, reason: &str) -> Option<std::path::PathBuf> {
    let dir = backup_dir(conn)?;
    if let Err(e) = std::fs::create_dir_all(&dir) {
        crate::app_warn!("sauvegarde de la base impossible ({reason}) : {e}");
        return None;
    }
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S%3f");
    let target = dir.join(format!("lmu_cache-{stamp}-{reason}.db"));
    // Fichier provisoire puis renommage : une copie coupée en route ne passe pas pour une bonne.
    let partial = dir.join(format!("lmu_cache-{stamp}-{reason}.db.tmp"));
    let copied = conn
        .execute("VACUUM INTO ?1", [partial.to_string_lossy().as_ref()])
        .map_err(|e| e.to_string())
        .and_then(|_| std::fs::rename(&partial, &target).map_err(|e| e.to_string()));
    if let Err(e) = copied {
        crate::app_warn!("sauvegarde de la base impossible ({reason}) : {e}");
        let _ = std::fs::remove_file(&partial);
        return None;
    }
    crate::app_info!("base sauvegardée ({reason}) : {}", target.display());
    prune_auto_backups(&dir, reason);
    Some(target)
}

/// Motif de la copie régulière (D-106, D-115 : trois copies gardées par motif).
const WEEKLY_BACKUP: &str = "hebdo";
const WEEKLY_DAYS: i64 = 7;

/// Date d'une copie d'après son nom (`lmu_cache-20261228-…-hebdo.db`).
fn backup_date(name: &str, reason: &str) -> Option<chrono::NaiveDate> {
    let rest = name.strip_prefix("lmu_cache-")?.strip_suffix(&format!("-{reason}.db"))?;
    chrono::NaiveDate::parse_from_str(rest.get(..8)?, "%Y%m%d").ok()
}

/// Copie régulière de la base, si la dernière a plus d'une semaine (audit du 28/12, B-1).
/// Lue par une connexion à part, en lecture seule : l'app continue pendant la copie. Une base
/// sans aucune séance n'est pas copiée, elle finirait par chasser les bonnes copies.
fn weekly_backup(db_path: &std::path::Path, today: chrono::NaiveDate) -> Option<std::path::PathBuf> {
    let dir = db_path.parent()?.join(AUTO_BACKUP_DIR);
    let recent = std::fs::read_dir(&dir).into_iter().flatten().flatten().any(|e| {
        backup_date(&e.file_name().to_string_lossy(), WEEKLY_BACKUP)
            // Une date future (horloge du PC corrigée depuis) ne compte pas.
            .is_some_and(|d| (0..WEEKLY_DAYS).contains(&(today - d).num_days()))
    });
    if recent {
        return None;
    }
    let conn = open_backup(db_path)?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    if indexed_files(&conn) == 0 {
        return None;
    }
    auto_backup(&conn, WEEKLY_BACKUP)
}

/// Vide le journal (`-wal`) dans le fichier principal : copier `lmu_cache.db` seul suffit alors.
/// Renvoie faux si un lecteur l'a empêché (rien n'est perdu, le journal reste).
fn flush_wal(conn: &Connection) -> rusqlite::Result<bool> {
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| Ok(r.get::<_, i64>(0)? == 0))
}

/// Fermeture de l'app : journal vidé. Jamais bloquant : base occupée plus d'une seconde ou
/// erreur, on ferme quand même (SQLite reprend le journal au lancement suivant).
pub fn flush_on_exit(db: &DbState) {
    let mut guard = None;
    for _ in 0..20 {
        if let Ok(g) = db.conn.try_lock() {
            guard = Some(g);
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let Some(conn) = guard else {
        crate::app_warn!("fermeture : base occupée, journal laissé en place");
        return;
    };
    let _ = conn.busy_timeout(std::time::Duration::from_millis(500));
    match flush_wal(&conn) {
        Ok(true) => {}
        Ok(false) => crate::app_warn!("fermeture : journal de la base non vidé (base occupée)"),
        Err(e) => crate::app_warn!("fermeture : journal de la base non vidé : {e}"),
    }
}

/// Entretien en arrière-plan, une minute après le lancement puis chaque jour : journal vidé
/// (le PC éteint avec l'app ouverte ne passe pas par `flush_on_exit`) et copie de la semaine.
pub fn start_maintenance(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(60));
        loop {
            if let Ok(conn) = get_conn(app.state::<DbState>().inner()) {
                if let Err(e) = flush_wal(&conn) {
                    crate::app_warn!("journal de la base non vidé : {e}");
                }
            }
            if let Ok(dir) = app.path().app_data_dir() {
                weekly_backup(&dir.join("lmu_cache.db"), chrono::Local::now().date_naive());
            }
            std::thread::sleep(std::time::Duration::from_secs(24 * 3600));
        }
    });
}

/// Dossier des copies d'une base sur disque (`None` : base en mémoire).
fn backup_dir(conn: &Connection) -> Option<std::path::PathBuf> {
    let db_path = conn.path().filter(|p| !p.is_empty())?;
    Some(std::path::Path::new(db_path).parent()?.join(AUTO_BACKUP_DIR))
}

/// Copie faite avant une réindexation complète, en attente de la relecture des fichiers.
/// Son nom est aussi gardé dans `config` (`PENDING_BACKUP_KEY`) : l'app fermée avant la
/// relecture la retrouve au lancement suivant (`init_db`).
static PENDING_BACKUP: Mutex<Option<std::path::PathBuf>> = Mutex::new(None);
const PENDING_BACKUP_KEY: &str = "pending_reindex_backup";
const REINDEX_BACKUP: &str = "reindex";

/// Copie en attente notée dans la base, si le fichier est toujours là. Seul un nom de copie
/// de réindexation est accepté : la valeur sert ensuite à effacer un fichier.
fn stored_pending_backup(conn: &Connection) -> Option<std::path::PathBuf> {
    let name: String = conn
        .query_row("SELECT value FROM config WHERE key = ?1", params![PENDING_BACKUP_KEY], |r| r.get(0))
        .ok()?;
    let ours = name.starts_with("lmu_cache-")
        && name.ends_with(&format!("-{REINDEX_BACKUP}.db"))
        && !name.contains(['/', '\\', ':']);
    let path = backup_dir(conn)?.join(name);
    (ours && path.is_file()).then_some(path)
}

/// Nombre de fichiers de résultats indexés (0 si la table ne se lit pas).
fn indexed_files(conn: &Connection) -> usize {
    conn.query_row("SELECT COUNT(*) FROM xml_index", [], |r| r.get::<_, i64>(0)).unwrap_or(0).max(0) as usize
}

/// Ouvre une copie de sécurité en lecture seule.
fn open_backup(path: &std::path::Path) -> Option<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()
}

/// Perte massive : plus de la moitié des fichiers indexés, et au moins 10.
pub(crate) fn is_massive_loss(total: usize, gone: usize) -> bool {
    gone >= 10 && gone * 2 > total
}

/// La copie contient-elle des séances que la relecture n'a pas rendues ? Un fichier de
/// résultats devenu illisible, ou un dossier de résultats vidé ou changé entre-temps.
fn backup_holds_lost_sessions(conn: &Connection, backup: &std::path::Path) -> bool {
    let Some(copy) = open_backup(backup) else { return false };
    let before = indexed_files(&copy);
    if is_massive_loss(before, before.saturating_sub(indexed_files(conn))) {
        return true;
    }
    let Ok(mut stmt) = conn.prepare("SELECT filename FROM failed_files") else { return false };
    let failed: Vec<String> = match stmt.query_map([], |r| r.get::<_, String>(0)) {
        Ok(rows) => rows.flatten().collect(),
        Err(_) => return false,
    };
    failed.iter().any(|name| {
        copy.query_row("SELECT EXISTS (SELECT 1 FROM xml_index WHERE filename = ?1)", params![name], |r| {
            r.get::<_, bool>(0)
        })
        .unwrap_or(false)
    })
}

/// Après une indexation sans erreur : efface la copie en attente, sauf si elle est la seule
/// à contenir encore des séances perdues. Sans effet s'il n'y en a pas.
pub fn release_pending_backup_if_safe(db: &DbState) {
    let pending = PENDING_BACKUP.lock().ok().and_then(|p| p.clone());
    let Some(path) = pending else { return };
    let lost = match get_conn(db) {
        Ok(conn) => backup_holds_lost_sessions(&conn, &path),
        Err(_) => true,
    };
    if !lost {
        release_pending_backup();
    }
}

/// Indexation réussie après une réindexation complète : la copie n'est plus utile.
pub fn release_pending_backup() {
    if let Some(b) = PENDING_BACKUP.lock().ok().and_then(|mut p| p.take()) {
        drop_backup(&b);
    }
}

/// Efface une copie devenue inutile (l'opération s'est bien passée).
fn drop_backup(path: &std::path::Path) {
    match std::fs::remove_file(path) {
        Ok(()) => crate::app_info!("sauvegarde de la base effacée, tout s'est bien passé : {}", path.display()),
        Err(e) => crate::app_warn!("sauvegarde de la base non effacée ({}) : {e}", path.display()),
    }
}

/// Garde les `AUTO_BACKUPS_KEPT` copies les plus récentes d'un motif (le nom commence par la date).
fn prune_auto_backups(dir: &std::path::Path, reason: &str) {
    let suffix = format!("-{reason}.db");
    // Copies coupées en route d'un lancement précédent.
    let partial = format!("{suffix}.tmp");
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy().ends_with(&partial) {
            let _ = std::fs::remove_file(e.path());
        }
    }
    let Ok(read) = std::fs::read_dir(dir) else { return };
    let mut names: Vec<std::path::PathBuf> = read
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with("lmu_cache-") && n.ends_with(&suffix))
        })
        .collect();
    names.sort();
    let extra = names.len().saturating_sub(AUTO_BACKUPS_KEPT);
    for old in names.into_iter().take(extra) {
        let _ = std::fs::remove_file(old);
    }
}

/// Nom du fichier mis de côté à ce démarrage (écran d'accueil : réglages à refaire).
#[tauri::command]
pub fn db_quarantine_notice() -> Option<String> {
    QUARANTINED.lock().ok().and_then(|q| q.clone())
}

pub fn init_db(app_handle: &tauri::AppHandle) -> Result<DbState, DbOpenError> {
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| DbOpenError::Other(AppError::Internal(format!("app data dir: {e}"))))?;

    std::fs::create_dir_all(&app_data_dir).map_err(|e| DbOpenError::Other(AppError::Io(e)))?;

    let conn = open_db_file(&app_data_dir.join("lmu_cache.db"))?;
    // App fermée entre une réindexation et la relecture : la copie en attente est reprise.
    *PENDING_BACKUP.lock().unwrap_or_else(|e| e.into_inner()) = stored_pending_backup(&conn);
    Ok(DbState {
        conn: Mutex::new(conn),
    })
}

/// Ouvre la base, vérifie le fichier et met le schéma à jour.
fn open_db_file(db_path: &std::path::Path) -> Result<Connection, DbOpenError> {
    let conn = Connection::open(db_path).map_err(|e| classify_db_error(&format!("open {}", db_path.display()), e))?;

    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;
         PRAGMA cache_size=-8000;
         PRAGMA busy_timeout=5000;",
    )
    .map_err(|e| classify_db_error("pragmas", e))?;

    check_file(&conn)?;

    // Base existante qui va changer de version : copie de sécurité d'abord, effacée une
    // fois la migration réussie (gardée si elle échoue).
    let backup = if needs_migration(&conn) { auto_backup(&conn, "migration") } else { None };

    conn.execute_batch(SCHEMA).map_err(|e| classify_db_error("schema", e))?;

    run_migrations(&conn, MIGRATIONS).map_err(DbOpenError::Other)?;
    if let Some(b) = backup {
        drop_backup(&b);
    }

    Ok(conn)
}

/// Remise à niveau de `laps.is_valid` : tour valide = 4 chronos
/// (`models::is_lap_valid`). Une base indexée avant cette règle gardait
/// `is_valid = 1` pour un tour chronométré sans ses trois secteurs.
const FIX_LAP_VALIDITY: &str = "UPDATE laps SET is_valid = 0
     WHERE is_valid = 1
       AND NOT (COALESCE(lap_time, 0) > 0 AND COALESCE(s1, 0) > 0
                AND COALESCE(s2, 0) > 0 AND COALESCE(s3, 0) > 0)";

/// Migrations numérotées, appliquées dans l'ordre après `SCHEMA`. Le rang de la
/// dernière migration appliquée est gardé dans `PRAGMA user_version` : chacune
/// ne passe qu'une fois. **Ne jamais modifier ni réordonner une migration
/// publiée : en ajouter une à la fin.**
///
/// `SCHEMA` crée les tables d'une base neuve avec toutes leurs colonnes ; les
/// migrations amènent une base plus ancienne au même état. Un `ADD COLUMN` sur
/// une colonne déjà là (« duplicate column name ») est le cas normal d'une
/// base neuve : c'est la seule erreur ignorée.
const MIGRATIONS: &[&[&str]] = &[
    // 1 — tout ce qui a été ajouté avant la numérotation.
    &[
        "ALTER TABLE setups ADD COLUMN setup_type TEXT NOT NULL DEFAULT 'Autres'",
        "ALTER TABLE setups ADD COLUMN linked_session_id INTEGER",
        "ALTER TABLE setups ADD COLUMN source TEXT NOT NULL DEFAULT 'game'",
        // Clé stable de la séance liée (survit à la réindexation).
        "ALTER TABLE setups ADD COLUMN linked_xml_filename TEXT",
        "ALTER TABLE setups ADD COLUMN linked_session_type TEXT",
        "ALTER TABLE setups ADD COLUMN linked_session_ord INTEGER",
        // Serveur de la séance (`<ServerName>`, `<Dedicated>`) : tours « comparables ».
        // -1 = inconnu (fichier indexé avant l'ajout : une réindexation le complète).
        "ALTER TABLE xml_index ADD COLUMN server_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE xml_index ADD COLUMN dedicated INTEGER NOT NULL DEFAULT -1",
        // Heure de session au début de chaque tour : situe un événement (limite de
        // piste) dans le tour. NULL pour une base existante : complété à la lecture.
        "ALTER TABLE laps ADD COLUMN et REAL",
        // Humidité de la trajectoire à la fin du tour (setup roulé sur le sec ou la pluie).
        "ALTER TABLE setup_laps ADD COLUMN wet REAL",
        "CREATE TABLE IF NOT EXISTS purged_files (
            filename   TEXT PRIMARY KEY,
            mtime      INTEGER NOT NULL,
            purged_at  INTEGER NOT NULL DEFAULT 0
        )",
        "ALTER TABLE purged_files ADD COLUMN file_path TEXT",
        "CREATE TABLE IF NOT EXISTS failed_files (
            filename    TEXT PRIMARY KEY,
            file_path   TEXT NOT NULL,
            mtime       INTEGER NOT NULL,
            error       TEXT NOT NULL DEFAULT '',
            app_version TEXT NOT NULL DEFAULT '',
            failed_at   INTEGER NOT NULL DEFAULT 0
        )",
    ],
    // 2 — tour valide = 4 chronos.
    &[FIX_LAP_VALIDITY],
    // 3 — LMU 1.5 : la Camaro Garage 56 garde la classe du jeu, « Innovative ».
    // Une version de développement l'a un temps rangée sous « NASCAR » : on rétablit
    // le nom du jeu (sans effet sur une base qui n'a jamais eu « NASCAR »).
    &[
        "UPDATE OR IGNORE results SET car_class = 'Innovative' WHERE car_class = 'NASCAR'",
        "UPDATE OR IGNORE coach_notes SET car_class = 'Innovative' WHERE car_class = 'NASCAR'",
        "UPDATE OR IGNORE coach_ref SET car_class = 'Innovative' WHERE car_class = 'NASCAR'",
    ],
    // 4 — setups suivis par leur contenu : empreinte des réglages à chaque tour
    // (NULL pour les tours déjà notés : ils gardent le suivi par chemin).
    &[
        "ALTER TABLE setup_laps ADD COLUMN fingerprint TEXT",
        "CREATE TABLE IF NOT EXISTS setup_prints (
            fingerprint  TEXT    PRIMARY KEY,
            settings     TEXT    NOT NULL,
            first_seen   INTEGER NOT NULL DEFAULT 0
        )",
    ],
    // 5 — Interlagos lu en double UTF-8 dans d'anciens fichiers (`fix_double_utf8` répare la
    // lecture) : les séances déjà indexées rejoignent le vrai circuit.
    &[
        "UPDATE xml_index SET track = replace(replace(track, 'Ã³', 'ó'), 'Ã©', 'é'),
            track_course = replace(replace(track_course, 'Ã³', 'ó'), 'Ã©', 'é'),
            track_event = replace(replace(track_event, 'Ã³', 'ó'), 'Ã©', 'é')
         WHERE track LIKE '%Ã%' OR track_course LIKE '%Ã%' OR track_event LIKE '%Ã%'",
        "UPDATE sessions SET track = replace(replace(track, 'Ã³', 'ó'), 'Ã©', 'é'),
            track_course = replace(replace(track_course, 'Ã³', 'ó'), 'Ã©', 'é')
         WHERE track LIKE '%Ã%' OR track_course LIKE '%Ã%'",
    ],
    // 6 — virage par virage contre la dernière fois : freinage et vitesse à la corde
    // (NULL pour les séances déjà notées : elles ne se comparent pas sur ces deux mesures).
    &[
        "ALTER TABLE corner_history ADD COLUMN brake_m REAL",
        "ALTER TABLE corner_history ADD COLUMN vmin REAL",
    ],
    // 7 — 1.2.1, audit des calculs : deux agrégats enregistrés recalculés depuis la base,
    // sans relire les fichiers (un fichier supprimé depuis garde sa séance).
    // - Moyenne des 5 meilleurs sur les tours à 4 chronos seulement, comme le meilleur
    //   tour (audit S-4) : un tour sans secteurs la mettait sous le meilleur tour.
    // - Carburant de départ à 50 % pile : valeur fictive écrite par le jeu en ligne,
    //   inconnue (D-100, `is_placeholder_start_fuel`).
    &[
        "UPDATE results SET avg_best_5 = (
            SELECT AVG(t) FROM (
                SELECT l.lap_time AS t FROM laps l
                 WHERE l.result_id = results.id AND l.lap_time > 0
                   AND COALESCE(l.s1, 0) > 0 AND COALESCE(l.s2, 0) > 0 AND COALESCE(l.s3, 0) > 0
                 ORDER BY l.lap_time LIMIT 5))",
        "UPDATE results SET start_fuel = NULL WHERE start_fuel IS NOT NULL AND ABS(start_fuel - 50.0) < 0.05",
    ],
    // 8 — liste Télémétrie : résumé des fichiers déjà lus, pour ne pas rouvrir chaque .duckdb.
    &["CREATE TABLE IF NOT EXISTS telemetry_file_cache (
            path        TEXT PRIMARY KEY,
            size_bytes  INTEGER NOT NULL,
            mtime       INTEGER NOT NULL,
            version     INTEGER NOT NULL,
            info        TEXT NOT NULL
        )"],
];

/// Applique les migrations au-delà de `user_version`, chacune dans sa
/// transaction avec la mise à jour du rang : une migration échouée ne laisse
/// rien d'à moitié fait et sera retentée. Toute erreur autre que « duplicate
/// column name » remonte (avant : dix `let _ =` l'avalaient).
fn run_migrations(conn: &Connection, migrations: &[&[&str]]) -> Result<(), AppError> {
    let done: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| AppError::Database(format!("user_version: {e}")))?;
    for (i, steps) in migrations.iter().enumerate().skip(done.max(0) as usize) {
        let rank = i + 1;
        let fail = |e: rusqlite::Error| AppError::Database(format!("migration {rank}: {e}"));
        let tx = conn.unchecked_transaction().map_err(fail)?;
        for sql in steps.iter() {
            match tx.execute_batch(sql) {
                Ok(()) => {}
                Err(e) if e.to_string().contains("duplicate column name") => {}
                Err(e) => return Err(fail(e)),
            }
        }
        tx.execute_batch(&format!("PRAGMA user_version = {rank}")).map_err(fail)?;
        tx.commit().map_err(fail)?;
    }
    Ok(())
}

/// Migrations au-delà du rang de la base (tests : base d'une version précédente).
#[cfg(test)]
pub(crate) fn migrate(conn: &Connection) -> Result<(), AppError> {
    run_migrations(conn, MIGRATIONS)
}

/// Voir `FIX_LAP_VALIDITY` (tests : remise à niveau d'une base déjà indexée).
#[cfg(test)]
pub(crate) fn fix_lap_validity(conn: &Connection) {
    conn.execute(FIX_LAP_VALIDITY, []).unwrap();
}

/// État de base autour d'une connexion donnée (tests uniquement).
#[cfg(test)]
pub fn state_from(conn: Connection) -> DbState {
    DbState { conn: Mutex::new(conn) }
}

/// La connexion est-elle verrouillée par quelqu'un ? (tests uniquement)
#[cfg(test)]
pub fn is_locked(db: &DbState) -> bool {
    db.conn.try_lock().is_err()
}

pub fn get_conn(db: &DbState) -> Result<MutexGuard<'_, Connection>, AppError> {
    db.conn
        .lock()
        .map_err(|e| AppError::Database(format!("lock: {e}")))
}

pub fn config_get(db: &DbState, key: &str) -> Result<Option<String>, AppError> {
    let conn = get_conn(db)?;
    let mut stmt = conn
        .prepare("SELECT value FROM config WHERE key = ?1")
        .map_err(|e| AppError::Database(format!("config_get prepare: {e}")))?;
    let result = stmt
        .query_row(params![key], |row| row.get(0))
        .optional()
        .map_err(|e| AppError::Database(format!("config_get query: {e}")))?;
    Ok(result)
}

pub fn config_set(db: &DbState, key: &str, value: &str) -> Result<(), AppError> {
    let conn = get_conn(db)?;
    conn.execute(
        "INSERT INTO config (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| AppError::Database(format!("config_set: {e}")))?;
    Ok(())
}

/// Connexion SQLite en mémoire avec le schéma — pour les tests uniquement.
#[cfg(test)]
pub fn open_test_db() -> Connection {
    let conn = Connection::open_in_memory().expect("in-memory db");
    conn.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    conn.execute_batch(SCHEMA).expect("schema");
    conn
}

/// Même base sur disque — pour les tests des copies de sécurité (impossibles en mémoire).
#[cfg(test)]
pub fn open_test_db_at(path: &std::path::Path) -> Connection {
    let conn = Connection::open(path).expect("disk db");
    conn.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    conn.execute_batch(SCHEMA).expect("schema");
    conn
}

/// Vide entièrement les données indexées (mais conserve la config).
///
/// La table `purged_files` est également vidée : une réindexation complète part
/// d'une feuille blanche, l'utilisateur peut re-purger ce qu'il veut ensuite.
/// Mémorise, pour chaque setup lié à une séance encore présente, la clé stable
/// de cette séance : nom du fichier XML, type de séance et rang parmi les
/// séances de même type du fichier. Un lien déjà orphelin garde sa clé
/// précédente (rien n'est écrasé par du vide).
pub fn remember_setup_links(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        "UPDATE setups SET
            linked_xml_filename = (
                SELECT x.filename FROM sessions s JOIN xml_index x ON x.id = s.xml_id
                WHERE s.id = setups.linked_session_id),
            linked_session_type = (
                SELECT s.session_type FROM sessions s WHERE s.id = setups.linked_session_id),
            linked_session_ord = (
                SELECT COUNT(*) FROM sessions s
                JOIN sessions o ON o.xml_id = s.xml_id
                               AND o.session_type = s.session_type
                               AND o.id < s.id
                WHERE s.id = setups.linked_session_id)
         WHERE linked_session_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM sessions s WHERE s.id = setups.linked_session_id);",
    )
    .map_err(|e| AppError::Database(format!("remember setup links: {e}")))
}

/// Rattache les liens devenus orphelins (séance supprimée puis recréée sous un
/// nouvel id) à la séance de même clé stable. Un lien volontairement vidé
/// (`NULL`) n'est jamais restauré ; un lien dont le fichier a disparu reste
/// orphelin (masqué côté front, comme avant).
pub fn restore_setup_links(conn: &Connection) -> Result<(), AppError> {
    let orphans: Vec<(i64, String, String, i64)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, linked_xml_filename, linked_session_type, COALESCE(linked_session_ord, 0)
                 FROM setups
                 WHERE linked_session_id IS NOT NULL
                   AND linked_xml_filename IS NOT NULL
                   AND linked_session_type IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = setups.linked_session_id)",
            )
            .map_err(|e| AppError::Database(format!("restore setup links prepare: {e}")))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|e| AppError::Database(format!("restore setup links query: {e}")))?;
        rows.filter_map(|r| r.ok()).collect()
    };
    for (setup_id, filename, session_type, ord) in orphans {
        let session_id: Option<i64> = conn
            .query_row(
                "SELECT s.id FROM sessions s JOIN xml_index x ON x.id = s.xml_id
                 WHERE x.filename = ?1 AND s.session_type = ?2
                 ORDER BY s.id LIMIT 1 OFFSET ?3",
                params![filename, session_type, ord],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| AppError::Database(format!("restore setup link lookup: {e}")))?;
        if let Some(sid) = session_id {
            conn.execute(
                "UPDATE setups SET linked_session_id = ?1 WHERE id = ?2",
                params![sid, setup_id],
            )
            .map_err(|e| AppError::Database(format!("restore setup link: {e}")))?;
        }
    }
    Ok(())
}

pub fn reset_index(db: &DbState) -> Result<(), AppError> {
    let conn = get_conn(db)?;
    let mut pending = PENDING_BACKUP.lock().unwrap_or_else(|e| e.into_inner());
    reset_index_in(&conn, &mut pending)
}

/// Corps de `reset_index` ; `pending` : copie d'une réindexation pas encore relue.
fn reset_index_in(conn: &Connection, pending: &mut Option<std::path::PathBuf>) -> Result<(), AppError> {
    // Tout est effacé puis relu : une séance dont le fichier a disparu ne reviendrait pas.
    // La copie est effacée par la prochaine indexation réussie (`release_pending_backup_if_safe`).
    let indexed = indexed_files(conn);
    let previous = pending.clone().filter(|p| p.is_file());
    // Index déjà vidé et pas encore relu : la copie d'avant est la bonne, celle d'une base
    // vide la remplacerait pour rien.
    let fresh = if indexed == 0 && previous.is_some() { None } else { auto_backup(conn, REINDEX_BACKUP) };
    // Tout ou rien : un vidage interrompu (erreur, arrêt de l'app) laisserait des
    // fichiers encore listés dans `xml_index` sans leurs tours, et la synchronisation
    // suivante les sauterait (date de modification inchangée).
    let tx = conn
        .unchecked_transaction()
        .map_err(|e| AppError::Database(format!("reset_index: {e}")))?;
    // Mémoriser les liens setup → séance avant d'effacer les séances.
    remember_setup_links(&tx)?;
    tx.execute_batch(
        "DELETE FROM stream_events;
         DELETE FROM laps;
         DELETE FROM results;
         DELETE FROM sessions;
         DELETE FROM xml_index;
         DELETE FROM purged_files;
         DELETE FROM failed_files;",
    )
    .map_err(|e| AppError::Database(format!("reset_index: {e}")))?;
    if let Some(name) = fresh.as_ref().and_then(|b| b.file_name()).and_then(|n| n.to_str()) {
        tx.execute(
            "INSERT INTO config (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![PENDING_BACKUP_KEY, name],
        )
        .map_err(|e| AppError::Database(format!("reset_index: {e}")))?;
    }
    tx.commit()
        .map_err(|e| AppError::Database(format!("reset_index: {e}")))?;
    if let Some(b) = fresh {
        // La copie précédente ne s'efface que si la nouvelle contient au moins autant de séances.
        if let Some(old) = previous {
            let kept = open_backup(&old).map_or(0, |c| indexed_files(&c));
            if kept <= indexed {
                drop_backup(&old);
            }
        }
        *pending = Some(b);
    }
    Ok(())
}

#[cfg(test)]
mod open_tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lmu_db_{name}_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// Incident du 2026-12-19 : copie avant migration et avant réindexation, effacée quand
    /// tout s'est bien passé, gardée sinon (3 au plus).
    #[test]
    fn database_is_backed_up_and_copy_dropped_on_success() {
        let dir = temp_dir("autobackup");
        let path = dir.join("lmu_cache.db");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(SCHEMA).unwrap();
            run_migrations(&conn, &MIGRATIONS[..MIGRATIONS.len() - 1]).unwrap();
            conn.execute("INSERT INTO config (key, value) VALUES ('player_name', 'Moi')", []).unwrap();
        }
        let bdir = dir.join(AUTO_BACKUP_DIR);
        let backups = || -> Vec<String> {
            let mut v: Vec<String> = std::fs::read_dir(&bdir)
                .map(|r| r.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect())
                .unwrap_or_default();
            v.sort();
            v
        };
        // Migration réussie : la copie a été faite (le dossier existe) puis effacée.
        let conn = open_db_file(&path).unwrap();
        assert!(bdir.is_dir(), "copie faite avant la migration");
        assert!(backups().is_empty(), "migration réussie : copie effacée");

        // Copie lisible, avec les réglages.
        let b = auto_backup(&conn, "test").unwrap();
        let copy = Connection::open(&b).unwrap();
        let v: String = copy.query_row("SELECT value FROM config WHERE key = 'player_name'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, "Moi");
        drop(copy);
        std::fs::remove_file(&b).unwrap();

        // Réindexation : copie gardée jusqu'à l'indexation réussie, puis effacée.
        let db = state_from(conn);
        reset_index(&db).unwrap();
        assert_eq!(backups().len(), 1, "copie gardée tant que les fichiers ne sont pas relus");
        assert!(backups()[0].ends_with("-reindex.db"));
        release_pending_backup();
        assert!(backups().is_empty(), "indexation réussie : copie effacée");

        // Copies d'opérations interrompues : 3 au plus.
        let conn = get_conn(&db).unwrap();
        for _ in 0..5 {
            auto_backup(&conn, "kept");
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        assert_eq!(backups().len(), AUTO_BACKUPS_KEPT);
        drop(conn);
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Audit du 28/12, B-1 : journal vidé à la fermeture, le fichier principal se suffit.
    #[test]
    fn wal_is_flushed_on_exit() {
        let dir = temp_dir("wal");
        let path = dir.join("lmu_cache.db");
        let wal = dir.join("lmu_cache.db-wal");
        let copied = |to: &str| -> usize {
            let alone = dir.join(to);
            std::fs::copy(&path, &alone).unwrap();
            indexed_files(&Connection::open(&alone).unwrap())
        };
        let db = state_from(open_db_file(&path).unwrap());
        flush_on_exit(&db);
        add_indexed(&get_conn(&db).unwrap(), &["a.xml", "b.xml"]);
        assert!(std::fs::metadata(&wal).unwrap().len() > 0);
        assert_eq!(copied("avant.db"), 0, "avant : la copie du seul fichier principal perd les séances");
        flush_on_exit(&db);
        assert_eq!(std::fs::metadata(&wal).unwrap().len(), 0);
        assert_eq!(copied("apres.db"), 2);
        // Base occupée : la fermeture continue, sans rien perdre.
        let held = db.conn.lock().unwrap();
        let t = std::time::Instant::now();
        flush_on_exit(&db);
        assert!(t.elapsed() < std::time::Duration::from_secs(3));
        drop(held);
        drop(db);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Une copie par semaine, trois gardées, celles d'un autre motif intactes.
    #[test]
    fn weekly_backup_once_a_week_three_kept() {
        let dir = temp_dir("weekly");
        let path = dir.join("lmu_cache.db");
        let conn = open_db_file(&path).unwrap();
        let today = chrono::Local::now().date_naive();
        assert!(weekly_backup(&path, today).is_none(), "base sans séance : pas de copie");
        add_indexed(&conn, &["a.xml"]);
        let bdir = dir.join(AUTO_BACKUP_DIR);
        std::fs::create_dir_all(&bdir).unwrap();
        for old in ["20250101-000000000-hebdo.db", "20250108-000000000-hebdo.db", "20250115-000000000-hebdo.db", "20250101-000000000-retrait.db", "20250115-000000000-hebdo.db.tmp"] {
            std::fs::write(bdir.join(format!("lmu_cache-{old}")), b"x").unwrap();
        }
        // Copie faite app ouverte, avec ce qui n'est encore que dans le journal.
        let copy = weekly_backup(&path, today).expect("la dernière est ancienne");
        assert_eq!(indexed_files(&open_backup(&copy).unwrap()), 1);
        let mut names: Vec<String> =
            std::fs::read_dir(&bdir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names.len(), 4, "{names:?}");
        assert_eq!(names[0], "lmu_cache-20250101-000000000-retrait.db");
        assert_eq!(names[1], "lmu_cache-20250108-000000000-hebdo.db", "la plus ancienne est partie, le fichier provisoire aussi");
        assert!(weekly_backup(&path, today + chrono::Duration::days(6)).is_none(), "moins d'une semaine");
        assert!(weekly_backup(&path, today + chrono::Duration::days(7)).is_some(), "une semaine après");
        // Horloge du PC reculée : les copies « du futur » n'empêchent pas la suivante.
        assert!(weekly_backup(&path, today - chrono::Duration::days(30)).is_some());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn add_indexed(conn: &Connection, names: &[&str]) {
        for n in names {
            conn.execute("INSERT INTO xml_index (filename, file_path, mtime) VALUES (?1, ?1, 0)", params![n]).unwrap();
        }
    }

    /// Audit 2026-12-27 : l'app fermée avant la relecture retrouve la copie en attente, et une
    /// seconde remise à zéro ne remplace pas la bonne copie par celle d'une base vide.
    #[test]
    fn pending_backup_survives_a_restart() {
        let dir = temp_dir("pending");
        let conn = open_test_db_at(&dir.join("lmu_cache.db"));
        add_indexed(&conn, &["a.xml", "b.xml"]);
        assert_eq!(stored_pending_backup(&conn), None);

        let mut pending = None;
        reset_index_in(&conn, &mut pending).unwrap();
        let copy = pending.clone().expect("copie faite");
        assert_eq!(indexed_files(&conn), 0);
        assert_eq!(stored_pending_backup(&conn), Some(copy.clone()), "retrouvée après un redémarrage");

        reset_index_in(&conn, &mut pending).unwrap();
        assert_eq!(pending, Some(copy.clone()));
        assert_eq!(indexed_files(&open_backup(&copy).unwrap()), 2);

        // Fichiers relus puis nouvelle réindexation : une copie à jour prend la place.
        add_indexed(&conn, &["a.xml", "b.xml", "c.xml"]);
        reset_index_in(&conn, &mut pending).unwrap();
        assert!(!copy.exists(), "ancienne copie, moins complète : effacée");
        assert!(pending.as_ref().is_some_and(|p| p.is_file()));

        // La valeur vient de la base : elle ne peut désigner que nos copies de réindexation.
        for bad in ["../lmu_cache.db", "lmu_cache-1-retrait.db", "lmu_cache-..\\x-reindex.db"] {
            conn.execute("UPDATE config SET value = ?1 WHERE key = ?2", params![bad, PENDING_BACKUP_KEY]).unwrap();
            assert_eq!(stored_pending_backup(&conn), None, "{bad}");
        }
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// La copie reste tant qu'elle est la seule à contenir des séances perdues.
    #[test]
    fn backup_with_lost_sessions_is_not_released() {
        let dir = temp_dir("lost");
        let conn = open_test_db_at(&dir.join("lmu_cache.db"));
        let names: Vec<String> = (0..12).map(|i| format!("{i}.xml")).collect();
        let names: Vec<&str> = names.iter().map(|s| s.as_str()).collect();
        add_indexed(&conn, &names);
        let copy = auto_backup(&conn, "test").unwrap();
        assert!(!backup_holds_lost_sessions(&conn, &copy), "rien de perdu");

        // Un fichier jamais indexé et illisible ne retient pas la copie ; un fichier perdu, si.
        conn.execute("INSERT INTO failed_files (filename, file_path, mtime, error, app_version, failed_at) VALUES ('x.xml', 'x', 0, 'e', 'v', 0)", []).unwrap();
        assert!(!backup_holds_lost_sessions(&conn, &copy));
        conn.execute("UPDATE failed_files SET filename = '3.xml'", []).unwrap();
        assert!(backup_holds_lost_sessions(&conn, &copy));

        // Dossier de résultats vidé : presque rien n'est revenu.
        conn.execute_batch("DELETE FROM failed_files; DELETE FROM xml_index WHERE filename <> '1.xml';").unwrap();
        assert!(backup_holds_lost_sessions(&conn, &copy));
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Les copies d'un motif ne chassent pas celles d'un autre.
    #[test]
    fn backups_are_pruned_per_reason() {
        let dir = temp_dir("reasons");
        let conn = open_test_db_at(&dir.join("lmu_cache.db"));
        let kept = auto_backup(&conn, "retrait").unwrap();
        for _ in 0..5 {
            auto_backup(&conn, "autre");
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        assert!(kept.is_file());
        assert_eq!(std::fs::read_dir(dir.join(AUTO_BACKUP_DIR)).unwrap().count(), 1 + AUTO_BACKUPS_KEPT);
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn identity_is_copied_all_or_nothing() {
        let dir = temp_dir("identity");
        let from = dir.join("old.db");
        let to = open_db_file(&dir.join("new.db")).unwrap();
        let count = |c: &Connection, like: &str| -> i64 {
            c.query_row("SELECT COUNT(*) FROM config WHERE key LIKE ?1", params![like], |r| r.get(0)).unwrap()
        };
        let set = |c: &Connection, k: &str, v: &str| {
            c.execute("INSERT INTO config (key, value) VALUES (?1, ?2)", params![k, v]).unwrap();
        };
        {
            let src = open_db_file(&from).unwrap();
            set(&src, "community_install_id", "i");
            set(&src, "community_tag", "t");
            set(&src, "lmu_path", "D:/jeu");
            set(&src, "community_enabled", "true");
        }
        assert!(!copy_identity(&from, &to), "jeton absent : rien");
        assert_eq!(count(&to, "community_%"), 0, "tout ou rien");
        {
            let src = Connection::open(&from).unwrap();
            set(&src, "community_token_enc", "x");
            set(&src, "community_anonymous", "true");
        }
        assert!(copy_identity(&from, &to));
        let value = |k: &str| -> Option<String> {
            to.query_row("SELECT value FROM config WHERE key = ?1", params![k], |r| r.get(0)).optional().unwrap()
        };
        assert_eq!(value("community_token_enc").as_deref(), Some("x"));
        assert_eq!(value("community_anonymous").as_deref(), Some("true"), "le mode anonyme suit");
        assert_eq!(value("community_enabled"), None, "le partage reste à réactiver");
        assert_eq!(value("lmu_path"), None, "seule l'identité est reprise");

        let junk = dir.join("junk.db");
        std::fs::write(&junk, b"pas une base").unwrap();
        assert!(!copy_identity(&junk, &to), "fichier illisible : rien, sans plantage");
        assert!(!copy_identity(&dir.join("absent.db"), &to), "fichier absent : rien");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Un vidage de l'index qui échoue en route ne doit rien avoir effacé.
    #[test]
    fn reset_index_is_all_or_nothing() {
        let conn = open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime) VALUES (1, 'a.xml', 'a.xml', 0);
             DROP TABLE purged_files;",
        )
        .unwrap();
        let db = state_from(conn);
        assert!(reset_index(&db).is_err(), "le dernier DELETE échoue");
        let n: i64 = get_conn(&db).unwrap().query_row("SELECT COUNT(*) FROM xml_index", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1, "rien n'est effacé si le vidage échoue");
    }

    /// Deux connexions sur le même fichier : la seconde attend la fin de l'écriture
    /// de la première au lieu d'échouer aussitôt (SQLITE_BUSY).
    #[test]
    fn busy_writer_is_waited_for() {
        let dir = temp_dir("busy");
        let path = dir.join("lmu_cache.db");
        let a = open_db_file(&path).unwrap();
        let b = open_db_file(&path).unwrap();
        a.execute_batch("BEGIN IMMEDIATE; INSERT INTO config (key, value) VALUES ('a', '1');").unwrap();
        let t = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            a.execute_batch("COMMIT;").unwrap();
        });
        b.execute("INSERT INTO config (key, value) VALUES ('b', '2')", []).expect("attend le verrou");
        t.join().unwrap();
        drop(b);
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn user_version(conn: &Connection) -> i64 {
        conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap()
    }

    fn has_column(conn: &Connection, table: &str, column: &str) -> bool {
        conn.prepare(&format!("SELECT {column} FROM {table} LIMIT 0")).is_ok()
    }

    /// Séances d'Interlagos indexées sous un nom en double UTF-8 : rendues au vrai circuit.
    #[test]
    fn migration_repairs_double_encoded_interlagos() {
        let conn = open_test_db();
        run_migrations(&conn, &MIGRATIONS[..4]).unwrap();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, track, track_course) VALUES (1, 'a', 'a', 0, 'AutÃ³dromo JosÃ© Carlos Pace', 'Fuji');
             INSERT INTO sessions (xml_id, session_type, track, track_course) VALUES (1, 'Race', 'AutÃ³dromo JosÃ© Carlos Pace', 'AutÃ³dromo JosÃ© Carlos Pace');",
        )
        .unwrap();
        run_migrations(&conn, MIGRATIONS).unwrap();
        let good = "Autódromo José Carlos Pace";
        let one = |sql: &str| conn.query_row(sql, [], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).unwrap();
        assert_eq!(one("SELECT track, track_course FROM xml_index"), (good.into(), "Fuji".into()));
        assert_eq!(one("SELECT track, track_course FROM sessions"), (good.into(), good.into()));
    }

    /// Base ancienne (colonnes manquantes, rang 0) : amenée à l'état courant, rang
    /// à jour ; un second passage ne fait rien.
    #[test]
    fn migrations_bring_an_old_database_up_to_date_once() {
        let conn = open_test_db();
        conn.execute_batch(
            "ALTER TABLE setups DROP COLUMN linked_session_ord;
             ALTER TABLE laps DROP COLUMN et;
             DROP TABLE failed_files;",
        )
        .unwrap();
        assert_eq!(user_version(&conn), 0);

        run_migrations(&conn, MIGRATIONS).unwrap();
        assert_eq!(user_version(&conn), MIGRATIONS.len() as i64);
        assert!(has_column(&conn, "setups", "linked_session_ord"));
        assert!(has_column(&conn, "laps", "et"));
        assert!(has_column(&conn, "failed_files", "app_version"));

        let before: i64 = conn.query_row("SELECT total_changes()", [], |r| r.get(0)).unwrap();
        run_migrations(&conn, MIGRATIONS).unwrap();
        let after: i64 = conn.query_row("SELECT total_changes()", [], |r| r.get(0)).unwrap();
        assert_eq!(before, after, "déjà à jour : rien n'est rejoué");
    }

    /// Migration 7 (1.2.1) : moyenne des 5 sur les tours à 4 chronos, départ à 50 % pile effacé.
    #[test]
    fn migration_recomputes_best_five_and_placeholder_start_fuel() {
        let conn = open_test_db();
        run_migrations(&conn, &MIGRATIONS[..6]).unwrap();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 0);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (1, 1, 'Race', 0, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player, avg_best_5, start_fuel) VALUES
               (1, 1, 'A', 1, 124.709, 50.0), (2, 1, 'B', 0, 99.0, 87.3), (3, 1, 'C', 0, 100.0, NULL);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time, s1, s2, s3) VALUES
               (1, 1, 'A', 1, 118.0, NULL, NULL, NULL),
               (1, 1, 'A', 2, 130.754, 40.0, 45.0, 45.754),
               (1, 1, 'A', 3, 131.0, 40.0, 45.0, 46.0),
               (2, 1, 'B', 1, 99.0, 30.0, 30.0, 39.0),
               (3, 1, 'C', 1, 100.0, 30.0, NULL, 40.0);",
        )
        .unwrap();
        run_migrations(&conn, MIGRATIONS).unwrap();
        let row = |id: i64| -> (Option<f64>, Option<f64>) {
            conn.query_row("SELECT avg_best_5, start_fuel FROM results WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap()
        };
        let (avg, fuel) = row(1);
        assert!((avg.unwrap() - (130.754 + 131.0) / 2.0).abs() < 1e-9, "le tour sans secteurs n'y entre plus");
        assert_eq!(fuel, None, "50 % pile : inconnu");
        assert_eq!(row(2), (Some(99.0), Some(87.3)), "valeurs justes inchangées");
        assert_eq!(row(3).0, None, "aucun tour à 4 chronos : pas de moyenne");
    }

    /// Une erreur de migration remonte, sans rien laisser d'à moitié fait : le
    /// rang ne bouge pas et le début de la migration est annulé.
    #[test]
    fn a_failing_migration_is_reported_and_rolled_back() {
        let conn = open_test_db();
        let bad: &[&[&str]] = &[&["ALTER TABLE laps ADD COLUMN probe INTEGER", "ALTER TABLE nope ADD COLUMN x INTEGER"]];
        let err = run_migrations(&conn, bad).unwrap_err().to_string();
        assert!(err.contains("migration 1"), "{err}");
        assert_eq!(user_version(&conn), 0);
        assert!(!has_column(&conn, "laps", "probe"));
    }

    fn is_corrupt(r: Result<Connection, DbOpenError>) -> bool {
        matches!(r, Err(DbOpenError::Corrupt(_)))
    }

    #[test]
    fn healthy_file_opens_and_keeps_its_data() {
        let dir = temp_dir("healthy");
        let path = dir.join("lmu_cache.db");
        {
            let c = open_db_file(&path).unwrap();
            c.execute("INSERT INTO config (key, value) VALUES ('lmu_path', 'C:/LMU')", []).unwrap();
        }
        let c = open_db_file(&path).unwrap();
        let v: String = c.query_row("SELECT value FROM config WHERE key = 'lmu_path'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, "C:/LMU");
        drop(c);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn garbage_file_is_corruption() {
        let dir = temp_dir("garbage");
        let path = dir.join("lmu_cache.db");
        std::fs::write(&path, vec![0x5Au8; 8192]).unwrap();
        assert!(is_corrupt(open_db_file(&path)), "SQLITE_NOTADB");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Base abîmée au milieu du fichier : en-tête et schéma se lisent, `init_db` passait sans
    /// voir le problème ; `quick_check` le trouve.
    #[test]
    fn damaged_page_is_found_by_quick_check() {
        let dir = temp_dir("page");
        let path = dir.join("lmu_cache.db");
        {
            let c = open_db_file(&path).unwrap();
            c.execute_batch("PRAGMA journal_mode=DELETE; BEGIN;").unwrap();
            for i in 0..4000 {
                c.execute("INSERT INTO config (key, value) VALUES (?1, ?2)", params![format!("k{i}"), "x".repeat(200)]).unwrap();
            }
            c.execute_batch("COMMIT; PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
        }
        let mut bytes = std::fs::read(&path).unwrap();
        assert!(bytes.len() > 200_000, "base assez grande pour l'essai");
        // Quelques pages en plein milieu, hors de l'en-tête et du schéma.
        let mid = bytes.len() / 2;
        bytes[mid..mid + 16384].fill(0xA5);
        std::fs::write(&path, &bytes).unwrap();
        assert!(is_corrupt(open_db_file(&path)));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Une erreur qui n'est pas une corruption ne doit jamais faire mettre la base de côté.
    #[test]
    fn other_errors_are_not_corruption() {
        let dir = temp_dir("other");
        // Le chemin est un dossier : SQLITE_CANTOPEN.
        assert!(matches!(open_db_file(&dir), Err(DbOpenError::Other(_))));
        let _ = std::fs::remove_dir_all(&dir);
        let code = |c| rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(c), None);
        for c in [rusqlite::ffi::SQLITE_BUSY, rusqlite::ffi::SQLITE_FULL, rusqlite::ffi::SQLITE_READONLY, rusqlite::ffi::SQLITE_IOERR, rusqlite::ffi::SQLITE_CANTOPEN] {
            assert!(matches!(classify_db_error("t", code(c)), DbOpenError::Other(_)), "code {c}");
        }
        for c in [rusqlite::ffi::SQLITE_CORRUPT, rusqlite::ffi::SQLITE_NOTADB] {
            assert!(matches!(classify_db_error("t", code(c)), DbOpenError::Corrupt(_)), "code {c}");
        }
    }

    #[test]
    fn quick_check_lines_are_sorted_out() {
        let rows = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(quick_check_damage(&rows(&["ok"])), None);
        assert_eq!(quick_check_damage(&rows(&["NULL value in laps.time"])), None, "contrainte, pas fichier");
        assert_eq!(quick_check_damage(&rows(&["CHECK constraint failed in laps"])), None);
        let bad = "*** in database main ***\nPage 12: btreeInitPage() returns error code 11";
        assert_eq!(quick_check_damage(&rows(&["NULL value in laps.time", bad])).as_deref(), Some(bad));
    }

    #[test]
    fn quarantine_moves_the_files_and_stops_if_the_main_one_stays() {
        let dir = temp_dir("quarantine");
        assert_eq!(quarantine_in(&dir, "s"), None, "pas de fichier : rien à signaler");
        std::fs::write(dir.join("lmu_cache.db-wal"), b"w").unwrap();
        assert_eq!(quarantine_in(&dir, "s"), None);
        assert!(dir.join("lmu_cache.db-wal").exists(), "le journal reste avec son fichier");
        std::fs::write(dir.join("lmu_cache.db"), b"d").unwrap();
        assert_eq!(quarantine_in(&dir, "s").as_deref(), Some("lmu_cache.db.corrupt-s"));
        assert!(!dir.join("lmu_cache.db").exists() && !dir.join("lmu_cache.db-wal").exists());
        assert!(dir.join("lmu_cache.db.corrupt-s").exists() && dir.join("lmu_cache.db-wal.corrupt-s").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Mesure du coût de `quick_check` sur une grosse base (à lancer à la main, en release) :
    /// `cargo test --release --lib quick_check_cost -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn quick_check_cost() {
        let dir = temp_dir("cost");
        let path = dir.join("lmu_cache.db");
        let c = open_db_file(&path).unwrap();
        c.execute_batch("CREATE TABLE big (id INTEGER PRIMARY KEY, a TEXT, b REAL, c INTEGER); CREATE INDEX big_a ON big(a); BEGIN;").unwrap();
        for i in 0..1_500_000i64 {
            c.execute("INSERT INTO big (a, b, c) VALUES (?1, ?2, ?3)", params![format!("value-{}", i * 7919 % 100_000), i as f64 / 3.0, i]).unwrap();
        }
        c.execute_batch("COMMIT; PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
        drop(c);
        let mb = std::fs::metadata(&path).unwrap().len() as f64 / 1_048_576.0;
        for _ in 0..3 {
            let c = Connection::open(&path).unwrap();
            c.execute_batch("PRAGMA cache_size=-8000;").unwrap();
            let t = std::time::Instant::now();
            check_file(&c).unwrap();
            println!("quick_check : {mb:.0} Mo en {:.0} ms", t.elapsed().as_secs_f64() * 1000.0);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}

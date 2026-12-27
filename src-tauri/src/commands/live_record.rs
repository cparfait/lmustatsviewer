//! Relevés en direct qui complètent les résultats de séance.
//!
//! **A. Tours du joueur** (`live_laps`). En ligne, le XML des résultats n'a ni
//! carburant (`fuel=`) ni usure (`twfl=`…) par tour. À chaque passage de ligne du
//! joueur, l'app note le carburant (fraction du réservoir, comme le XML), l'énergie
//! virtuelle si la voiture en a, la gomme restante des 4 pneus, et ce qui a été
//! consommé / ajouté pendant le tour. La consommation ne compte que les baisses du
//! réservoir : le plein fait au stand (tour d'entrée ou de sortie, selon l'endroit
//! du stand par rapport à la ligne) est compté à part (`fuel_added`) et ne fausse
//! pas la conso du tour. Un tour vu en partie (app lancée en route, reconnexion,
//! trou dans les trames) garde ses valeurs à la ligne mais pas sa conso.
//!
//! **B. Arrêts du plateau** (`live_pit_stops`). Pour chaque voiture : entrée et
//! sortie de la voie des stands (`in_pits`), temps passé à l'arrêt (`pit_state` 3),
//! d'où le temps dans la voie et le temps à l'arrêt. Carburant / énergie ajoutés :
//! ce que le jeu donne déjà dans le flux (réservoir du joueur ; % des autres voitures
//! quand le jeu le publie). Roues changées : relais du jeu déjà reçus
//! (`strategy/overall`), sinon, pour le joueur, saut de la gomme restante. Rien
//! n'est demandé au jeu en plus : on relit la trame déjà reçue.
//!
//! **Lien avec le XML** : chaque passage en séance a un `run_id`. Une séance du XML
//! est reconnue par les chronos du joueur (même chrono à 2 ms, numéro à ±1, fenêtre
//! de temps autour de la séance), comme pour les setups roulés. Les arrêts suivent
//! les passages reconnus. Les valeurs relevées ne remplacent jamais celles du XML :
//! elles comblent les trous, à la lecture (`fill_detail`).

use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use super::live::LiveData;
use super::lmu_rest::{Freshness, RestRival, TeamStop};
use super::session_detail::{LapRow, ResultRow};
use crate::db::{get_conn, DbState};
use crate::error::AppError;

/// Écart toléré entre deux chronos identiques (XML au 1/10 000 s, flottant 32 bits).
const SAME_TIME_S: f64 = 0.002;
/// Fenêtre autour du `timestamp` de la séance (début de l'évènement).
const BEFORE_S: i64 = 10 * 60;
const AFTER_S: i64 = 8 * 3600;
/// Trou dans les trames (s d'heure de séance) au-delà duquel le suivi est rompu.
const GAP_S: f64 = 5.0;
/// Délai avant de lire le chrono du tour qui vient de se terminer (s de séance).
const LAP_SETTLE_S: f64 = 1.2;
/// Hausse du réservoir comptée comme un plein (fraction) : en dessous, du bruit.
const REFUEL_MIN: f64 = 0.002;
/// Carburant / énergie ajoutés à l'arrêt, en % : en dessous, rien d'ajouté.
const ADDED_MIN_PCT: f64 = 0.5;
/// Gomme regagnée sur une roue (fraction) qui signe un pneu changé.
const TYRE_SWAP_MIN: f64 = 0.03;
/// Un relais du jeu se rattache à un arrêt fini depuis moins longtemps (s).
const TEAM_STOP_WINDOW_S: f64 = 180.0;

fn now_epoch() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

// ═══════════════════════════════════════════════════════════════════════════
// A. Tours du joueur (pur)
// ═══════════════════════════════════════════════════════════════════════════

/// Ce qu'il faut d'une trame pour suivre les tours du joueur.
#[derive(Debug, Clone, Copy, Default)]
pub struct PlayerFrame {
    /// Heure de séance (s).
    pub et: f64,
    pub laps: i32,
    pub last_lap_time: f64,
    /// Carburant (fraction du réservoir), `None` si inconnu.
    pub fuel: Option<f64>,
    /// Énergie virtuelle (fraction), `None` si la voiture n'en a pas.
    pub ve: Option<f64>,
    /// Gomme restante FL, FR, RL, RR (fraction).
    pub wear: Option<[f64; 4]>,
    pub in_pits: bool,
}

/// Un tour relevé.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct LapSample {
    pub lap_num: i32,
    pub lap_time: Option<f64>,
    pub complete: bool,
    pub fuel: Option<f64>,
    pub fuel_used: Option<f64>,
    pub fuel_added: Option<f64>,
    pub ve: Option<f64>,
    pub ve_used: Option<f64>,
    pub wear: Option<[f64; 4]>,
    pub pit: bool,
}

/// Baisses et hausses d'une grandeur pendant le tour.
#[derive(Debug, Clone, Copy, Default)]
struct Flow {
    last: Option<f64>,
    drop: f64,
    rise: f64,
}

impl Flow {
    fn push(&mut self, v: Option<f64>) -> bool {
        let Some(v) = v.filter(|x| x.is_finite()) else { return false };
        if let Some(prev) = self.last {
            let d = v - prev;
            if d < 0.0 {
                self.drop -= d;
            } else if d >= REFUEL_MIN {
                self.rise += d;
            } else {
                // Bruit vers le haut : ignoré, sans déplacer la référence.
                return true;
            }
        }
        self.last = Some(v);
        true
    }
    fn restart(&mut self) {
        self.drop = 0.0;
        self.rise = 0.0;
    }
}

#[derive(Debug, Clone, Default)]
struct LapAcc {
    complete: bool,
    fuel: Flow,
    ve: Flow,
    pit: bool,
}

/// Suit les passages de ligne du joueur.
#[derive(Debug, Default)]
pub struct LapTracker {
    last_laps: Option<i32>,
    last_et: Option<f64>,
    acc: LapAcc,
    /// Tour bouclé en attente de son chrono (heure de séance du passage).
    pending: Option<(f64, LapSample)>,
}

impl LapTracker {
    /// Nouvelle séance : tout repart de zéro.
    pub fn reset(&mut self) {
        *self = LapTracker::default();
    }

    /// Une trame ; renvoie le tour bouclé quand son chrono est connu.
    pub fn push(&mut self, f: &PlayerFrame) -> Option<LapSample> {
        let mut out = None;
        // Trou dans les trames (reconnexion, app en arrière-plan) : tour incomplet.
        if let Some(prev) = self.last_et {
            if f.et + 1.0 < prev {
                // Heure de séance revenue en arrière : autre séance.
                self.reset();
            } else if f.et - prev > GAP_S {
                self.acc.complete = false;
            }
        }
        self.last_et = Some(f.et);

        if let Some((at, s)) = &self.pending {
            if f.et - *at >= LAP_SETTLE_S {
                let mut s = s.clone();
                s.lap_time = (f.last_lap_time > 0.0).then_some(f.last_lap_time);
                self.pending = None;
                out = Some(s);
            }
        }

        let fuel_ok = self.acc.fuel.push(f.fuel);
        self.acc.ve.push(f.ve);
        if !fuel_ok {
            self.acc.complete = false;
        }
        if f.in_pits {
            self.acc.pit = true;
        }

        match self.last_laps {
            None => {
                // Premier regard : un tour déjà entamé n'est pas mesurable, sauf
                // avant le premier passage (grille, sortie du garage).
                self.acc.complete = f.laps == 0;
            }
            Some(prev) if f.laps > prev => {
                let complete = self.acc.complete && f.laps == prev + 1;
                let s = LapSample {
                    lap_num: f.laps,
                    lap_time: None,
                    complete,
                    fuel: f.fuel,
                    fuel_used: complete.then_some(self.acc.fuel.drop),
                    fuel_added: (self.acc.fuel.rise > 0.0).then_some(self.acc.fuel.rise),
                    ve: f.ve,
                    ve_used: (complete && self.acc.ve.last.is_some()).then_some(self.acc.ve.drop),
                    wear: f.wear,
                    pit: self.acc.pit || f.in_pits,
                };
                // Un chrono encore en attente part tel quel (tours très rapprochés).
                if let Some((_, p)) = self.pending.take() {
                    out = Some(p);
                }
                self.pending = Some((f.et, s));
                self.acc.fuel.restart();
                self.acc.ve.restart();
                self.acc.pit = f.in_pits;
                self.acc.complete = fuel_ok;
            }
            Some(prev) if f.laps < prev => {
                // Retour au garage / nouvelle séance : rien à noter.
                let et = f.et;
                self.reset();
                self.last_et = Some(et);
                self.acc.fuel.push(f.fuel);
                self.acc.ve.push(f.ve);
                self.acc.complete = f.laps == 0;
            }
            _ => {}
        }
        self.last_laps = Some(f.laps);
        out
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// B. Arrêts du plateau (pur)
// ═══════════════════════════════════════════════════════════════════════════

/// Ce qu'il faut d'une voiture dans une trame.
#[derive(Debug, Clone, Default)]
pub struct CarFrame {
    pub id: i32,
    pub driver: String,
    pub vehicle: String,
    pub class: String,
    pub is_player: bool,
    pub laps: i32,
    pub in_pits: bool,
    pub in_garage: bool,
    pub pit_state: u8,
    /// Carburant / énergie restants (%), si le jeu les donne pour cette voiture.
    pub fuel_pct: Option<f64>,
    pub energy_pct: Option<f64>,
    /// Gomme restante (fraction), joueur seulement.
    pub wear: Option<[f64; 4]>,
}

/// Un arrêt relevé.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
pub struct PitStop {
    pub car_id: i32,
    pub driver: String,
    pub driver_out: String,
    pub vehicle: String,
    pub car_class: String,
    pub is_player: bool,
    /// Tour en cours à l'entrée dans la voie.
    pub lap: i32,
    pub entry_et: f64,
    pub exit_et: f64,
    pub lane_s: f64,
    /// Temps à l'arrêt ; `None` si le jeu n'a pas donné l'état de stand.
    pub stop_s: Option<f64>,
    pub fuel_added: Option<f64>,
    pub energy_added: Option<f64>,
    pub tyres_changed: Option<u8>,
    pub tyres_fresh: Option<u8>,
    pub compound: Option<String>,
    pub penalty: Option<bool>,
}

/// Pneus d'un arrêt, venus des relais du jeu après coup.
#[derive(Debug, Clone, PartialEq)]
pub struct TyresUpdate {
    pub car_id: i32,
    pub entry_et: f64,
    pub changed: u8,
    pub fresh: u8,
    pub compound: Option<String>,
    pub penalty: bool,
}

#[derive(Debug, PartialEq)]
pub enum PitEvent {
    Stop(PitStop),
    Tyres(TyresUpdate),
}

#[derive(Debug, Clone, Default)]
struct Visit {
    entry_et: f64,
    lap: i32,
    driver: String,
    stop_since: Option<f64>,
    stopped: f64,
    saw_state: bool,
    garage: bool,
    fuel_before: Option<f64>,
    energy_before: Option<f64>,
    fuel_max: Option<f64>,
    energy_max: Option<f64>,
    wear_before: Option<[f64; 4]>,
    team: Option<(u8, u8, Option<String>, bool)>,
}

#[derive(Debug, Clone, Default)]
struct CarState {
    in_pits: bool,
    visit: Option<Visit>,
    last_fuel: Option<f64>,
    last_energy: Option<f64>,
    last_wear: Option<[f64; 4]>,
    /// Dernier arrêt fini (heure d'entrée, heure de sortie, tour, pneus connus).
    last_stop: Option<(f64, f64, i32, bool)>,
}

fn max_opt(a: Option<f64>, b: Option<f64>) -> Option<f64> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.max(y)),
        (x, None) => x,
        (None, y) => y,
    }
}

fn added(before: Option<f64>, max: Option<f64>) -> Option<f64> {
    let (b, m) = (before?, max?);
    Some(if m - b >= ADDED_MIN_PCT { m - b } else { 0.0 })
}

/// Suit les passages aux stands de toutes les voitures.
#[derive(Debug, Default)]
pub struct PitTracker {
    cars: HashMap<i32, CarState>,
    last_et: Option<f64>,
    /// Compteur de relais par équipe (`strategy/overall`), pour voir les nouveaux.
    team_stints: HashMap<String, u32>,
}

impl PitTracker {
    pub fn reset(&mut self) {
        *self = PitTracker::default();
    }

    /// Une trame : arrêts terminés et pneus rattachés.
    pub fn push(&mut self, et: f64, cars: &[CarFrame]) -> Vec<PitEvent> {
        let mut out = Vec::new();
        if let Some(prev) = self.last_et {
            if et + 1.0 < prev {
                self.reset();
            } else if et - prev > GAP_S {
                // Trou (reconnexion) : les passages en cours ne sont plus mesurables.
                for c in self.cars.values_mut() {
                    c.visit = None;
                }
            }
        }
        self.last_et = Some(et);

        // Voiture partie (déconnexion) : son passage en cours est abandonné.
        self.cars.retain(|id, _| cars.iter().any(|c| c.id == *id));

        for c in cars {
            let first = !self.cars.contains_key(&c.id);
            let st = self.cars.entry(c.id).or_default();
            if first {
                st.in_pits = c.in_pits;
                if !c.in_pits {
                    st.last_fuel = c.fuel_pct;
                    st.last_energy = c.energy_pct;
                    st.last_wear = c.wear;
                }
                continue;
            }
            if c.in_pits && !st.in_pits {
                st.visit = Some(Visit {
                    entry_et: et,
                    lap: c.laps + 1,
                    driver: c.driver.clone(),
                    fuel_before: st.last_fuel,
                    energy_before: st.last_energy,
                    wear_before: st.last_wear,
                    ..Visit::default()
                });
            }
            if let Some(v) = st.visit.as_mut() {
                if c.in_garage {
                    v.garage = true;
                }
                if matches!(c.pit_state, 2..=4) {
                    v.saw_state = true;
                }
                match (c.pit_state == 3, v.stop_since) {
                    (true, None) => v.stop_since = Some(et),
                    (false, Some(s)) => {
                        v.stopped += et - s;
                        v.stop_since = None;
                    }
                    _ => {}
                }
                v.fuel_max = max_opt(v.fuel_max, c.fuel_pct);
                v.energy_max = max_opt(v.energy_max, c.energy_pct);
            }
            if !c.in_pits && st.in_pits {
                if let Some(mut v) = st.visit.take() {
                    if let Some(s) = v.stop_since.take() {
                        v.stopped += et - s;
                    }
                    if !v.garage {
                        let fuel_after = max_opt(v.fuel_max, c.fuel_pct);
                        let energy_after = max_opt(v.energy_max, c.energy_pct);
                        let tyres_by_wear = match (v.wear_before, c.wear) {
                            (Some(b), Some(a)) => {
                                Some((0..4).filter(|i| a[*i] - b[*i] >= TYRE_SWAP_MIN).count() as u8)
                            }
                            _ => None,
                        };
                        let (changed, fresh, compound, penalty) = match &v.team {
                            Some((ch, fr, co, pe)) => (Some(*ch), Some(*fr), co.clone(), Some(*pe)),
                            None => (tyres_by_wear, None, None, None),
                        };
                        st.last_stop = Some((v.entry_et, et, v.lap, v.team.is_some()));
                        out.push(PitEvent::Stop(PitStop {
                            car_id: c.id,
                            driver: v.driver.clone(),
                            driver_out: c.driver.clone(),
                            vehicle: c.vehicle.clone(),
                            car_class: c.class.clone(),
                            is_player: c.is_player,
                            lap: v.lap,
                            entry_et: v.entry_et,
                            exit_et: et,
                            lane_s: et - v.entry_et,
                            stop_s: v.saw_state.then_some(v.stopped),
                            fuel_added: added(v.fuel_before, fuel_after),
                            energy_added: added(v.energy_before, energy_after),
                            tyres_changed: changed,
                            tyres_fresh: fresh,
                            compound,
                            penalty,
                        }));
                    }
                }
            }
            st.in_pits = c.in_pits;
            if !c.in_pits {
                st.last_fuel = c.fuel_pct.or(st.last_fuel);
                st.last_energy = c.energy_pct.or(st.last_energy);
                st.last_wear = c.wear.or(st.last_wear);
            }
        }
        out
    }

    /// Relais du jeu déjà reçus (`strategy/overall`) : un compteur qui monte = un
    /// arrêt fait ; ses pneus vont à la voiture correspondante (arrêt en cours, ou
    /// fini depuis peu). `car_of` dit quelle voiture porte cette équipe.
    pub fn team_stops(&mut self, et: f64, stops: &[TeamStop], car_of: impl Fn(&TeamStop) -> Option<i32>) -> Vec<PitEvent> {
        let mut out = Vec::new();
        for s in stops {
            let prev = self.team_stints.insert(s.team.clone(), s.stints);
            let Some(prev) = prev else { continue }; // première vue : arrêt ancien
            if s.stints <= prev || s.stints == 0 {
                continue;
            }
            let Some(id) = car_of(s) else { continue };
            let Some(st) = self.cars.get_mut(&id) else { continue };
            let compound = (!s.compound.is_empty()).then(|| s.compound.clone());
            let near = |lap: i32| s.lap < 0 || (s.lap - lap as i64).abs() <= 2;
            if let Some(v) = st.visit.as_mut() {
                if near(v.lap) {
                    v.team = Some((s.changed, s.fresh, compound, s.penalty));
                }
                continue;
            }
            if let Some((entry, exit, lap, known)) = st.last_stop {
                if !known && et - exit <= TEAM_STOP_WINDOW_S && near(lap) {
                    st.last_stop = Some((entry, exit, lap, true));
                    out.push(PitEvent::Tyres(TyresUpdate {
                        car_id: id,
                        entry_et: entry,
                        changed: s.changed,
                        fresh: s.fresh,
                        compound,
                        penalty: s.penalty,
                    }));
                }
            }
        }
        out
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// Boucle live
// ═══════════════════════════════════════════════════════════════════════════

fn fresh<T>(f: &super::lmu_rest::RestField<T>) -> Option<&T> {
    matches!(f.state, Freshness::Fresh).then_some(f.data.as_ref()).flatten()
}

/// Équipe de `strategy/overall` → voiture (`mID`), comme l'interface du jeu :
/// équipe → emplacement, sinon pilote du dernier relais, sinon nom.
fn car_of_team(s: &TeamStop, rivals: &[RestRival], cars: &[CarFrame]) -> Option<i32> {
    let norm = |x: &str| x.trim().to_lowercase();
    let team = norm(&s.team);
    if let Some(slot) = rivals.iter().find(|r| !r.team.is_empty() && norm(&r.team) == team).and_then(|r| r.slot_id) {
        if cars.iter().any(|c| c.id == slot) {
            return Some(slot);
        }
    }
    let driver = norm(&s.driver);
    cars.iter()
        .find(|c| !driver.is_empty() && norm(&c.driver) == driver)
        .or_else(|| cars.iter().find(|c| norm(&c.driver) == team || norm(&c.vehicle) == team))
        .map(|c| c.id)
}

/// Passage en séance vu par l'app.
#[derive(Default)]
pub struct LiveRecorder {
    key: String,
    run_id: i64,
    laps: LapTracker,
    pits: PitTracker,
}

impl LiveRecorder {
    /// Appelé à chaque trame de la boucle live.
    pub fn observe(&mut self, app: &AppHandle, d: &LiveData) {
        if d.diag.replay || d.paused || !d.connected {
            return;
        }
        let Some(s) = d.session.as_ref() else { return };
        let key = format!("{}|{}", s.track, s.session);
        if key != self.key {
            self.key = key;
            self.run_id = now_ms();
            self.laps.reset();
            self.pits.reset();
        }
        let et = s.session_time;
        if !et.is_finite() {
            return;
        }
        let tel = d.telemetry.as_ref();
        let wear = tel.map(|t| {
            [0usize, 1, 2, 3].map(|i| (t.wheels[i].wear as f64 / 100.0).clamp(0.0, 1.0))
        });
        let fuel = tel
            .filter(|t| t.fuel_capacity > 0.0 && t.fuel >= 0.0)
            .map(|t| (t.fuel as f64 / t.fuel_capacity as f64).clamp(0.0, 1.5));
        let ve = d.extended.as_ref().map(|e| e.virtual_energy as f64).filter(|v| *v > 0.0 && v.is_finite());
        let me = d.standings.iter().find(|c| c.is_player);
        let rest = d.rest.as_ref();
        let rivals: &[RestRival] = rest.and_then(|r| fresh(&r.rivals)).map(Vec::as_slice).unwrap_or(&[]);

        let mut events_laps = None;
        if let (Some(p), Some(me)) = (d.player.as_ref(), me) {
            events_laps = self.laps.push(&PlayerFrame {
                et,
                laps: p.total_laps,
                last_lap_time: p.last_lap_time as f64,
                fuel,
                ve,
                wear,
                in_pits: me.in_pits,
            });
        }

        let cars: Vec<CarFrame> = d
            .standings
            .iter()
            .map(|c| {
                let r = rivals.iter().find(|r| r.slot_id == Some(c.id));
                CarFrame {
                    id: c.id,
                    driver: c.driver.clone(),
                    vehicle: c.vehicle_name.clone(),
                    class: c.vehicle_class.clone(),
                    is_player: c.is_player,
                    laps: c.total_laps,
                    in_pits: c.in_pits,
                    in_garage: c.in_garage,
                    pit_state: c.pit_state,
                    fuel_pct: if c.is_player { fuel.map(|f| f * 100.0) } else { r.and_then(|r| r.fuel_pct) },
                    energy_pct: if c.is_player { ve.map(|v| v * 100.0) } else { r.and_then(|r| r.energy_pct) },
                    wear: if c.is_player { wear } else { None },
                }
            })
            .collect();
        let mut events = self.pits.push(et, &cars);
        if let Some(stops) = rest.and_then(|r| fresh(&r.stops)) {
            events.extend(self.pits.team_stops(et, stops, |t| car_of_team(t, rivals, &cars)));
        }

        if events_laps.is_none() && events.is_empty() {
            return;
        }
        let db = app.state::<DbState>();
        let Ok(conn) = get_conn(&db) else { return };
        let ctx = RunCtx { run_id: self.run_id, track: &s.track, session_kind: s.session };
        if let Some(lap) = events_laps {
            let _ = insert_lap(&conn, &ctx, &lap);
        }
        for e in &events {
            let _ = match e {
                PitEvent::Stop(p) => insert_stop(&conn, &ctx, p),
                PitEvent::Tyres(t) => update_tyres(&conn, self.run_id, t),
            };
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// Base
// ═══════════════════════════════════════════════════════════════════════════

pub struct RunCtx<'a> {
    pub run_id: i64,
    pub track: &'a str,
    pub session_kind: i32,
}

fn db_err(what: &str) -> impl Fn(rusqlite::Error) -> AppError + '_ {
    move |e| AppError::Database(format!("{what}: {e}"))
}

pub fn insert_lap(conn: &Connection, ctx: &RunCtx, l: &LapSample) -> Result<(), AppError> {
    let w = l.wear.map(|w| w.map(Some)).unwrap_or([None; 4]);
    conn.execute(
        "INSERT INTO live_laps (run_id, recorded_at, track, session_kind, lap_num, lap_time, complete,
             fuel, fuel_used, fuel_added, ve, ve_used, twfl, twfr, twrl, twrr, pit)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            ctx.run_id,
            now_epoch(),
            ctx.track,
            ctx.session_kind,
            l.lap_num,
            l.lap_time,
            l.complete as i32,
            l.fuel,
            l.fuel_used,
            l.fuel_added,
            l.ve,
            l.ve_used,
            w[0],
            w[1],
            w[2],
            w[3],
            l.pit as i32
        ],
    )
    .map_err(db_err("live_laps insert"))?;
    Ok(())
}

pub fn insert_stop(conn: &Connection, ctx: &RunCtx, p: &PitStop) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO live_pit_stops (run_id, recorded_at, track, session_kind, car_id, driver, driver_out,
             vehicle, car_class, is_player, lap, entry_et, exit_et, lane_s, stop_s, fuel_added,
             energy_added, tyres_changed, tyres_fresh, compound, penalty)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)",
        params![
            ctx.run_id,
            now_epoch(),
            ctx.track,
            ctx.session_kind,
            p.car_id,
            p.driver,
            p.driver_out,
            p.vehicle,
            p.car_class,
            p.is_player as i32,
            p.lap,
            p.entry_et,
            p.exit_et,
            p.lane_s,
            p.stop_s,
            p.fuel_added,
            p.energy_added,
            p.tyres_changed,
            p.tyres_fresh,
            p.compound,
            p.penalty.map(i32::from)
        ],
    )
    .map_err(db_err("live_pit_stops insert"))?;
    Ok(())
}

fn update_tyres(conn: &Connection, run_id: i64, t: &TyresUpdate) -> Result<(), AppError> {
    conn.execute(
        "UPDATE live_pit_stops SET tyres_changed = ?1, tyres_fresh = ?2, compound = ?3, penalty = ?4
         WHERE run_id = ?5 AND car_id = ?6 AND ABS(entry_et - ?7) < 0.001",
        params![t.changed, t.fresh, t.compound, t.penalty as i32, run_id, t.car_id, t.entry_et],
    )
    .map_err(db_err("live_pit_stops tyres"))?;
    Ok(())
}

// ─── Lien avec la séance du XML ─────────────────────────────────────────────

/// Un tour relevé, lu en base.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct StoredLap {
    pub run_id: i64,
    pub sample: LapSample,
}

/// Tours du joueur (numéro XML, chrono) → index du tour relevé correspondant,
/// pour un passage. Vide si aucun chrono n'est commun : autre séance.
pub fn match_run(xml: &[(i64, Option<f64>)], laps: &[&LapSample]) -> HashMap<i64, usize> {
    let mut out = HashMap::new();
    let mut taken = vec![false; laps.len()];
    let mut offsets: HashMap<i64, usize> = HashMap::new();
    for (num, time) in xml {
        let Some(t) = time else { continue };
        let hit = laps.iter().enumerate().find(|(i, l)| {
            !taken[*i] && (l.lap_num as i64 - num).abs() <= 1 && l.lap_time.is_some_and(|lt| (lt - t).abs() <= SAME_TIME_S)
        });
        if let Some((i, l)) = hit {
            taken[i] = true;
            out.insert(*num, i);
            *offsets.entry(num - l.lap_num as i64).or_insert(0) += 1;
        }
    }
    let Some((&offset, _)) = offsets.iter().max_by_key(|(o, n)| (**n, -(o.abs()))) else {
        return HashMap::new();
    };
    // Tours sans chrono commun (premier tour, tour annulé) : même numéro décalé.
    for (num, time) in xml {
        if out.contains_key(num) {
            continue;
        }
        let hit = laps.iter().enumerate().find(|(i, l)| {
            !taken[*i]
                && l.lap_num as i64 + offset == *num
                && match (time, l.lap_time) {
                    (Some(t), Some(lt)) => (lt - t).abs() <= SAME_TIME_S,
                    _ => true,
                }
        });
        if let Some((i, _)) = hit {
            taken[i] = true;
            out.insert(*num, i);
        }
    }
    out
}

fn stored_laps_between(conn: &Connection, from: i64, to: i64) -> Result<Vec<StoredLap>, AppError> {
    let mut stmt = conn
        .prepare(
            "SELECT run_id, lap_num, lap_time, complete, fuel, fuel_used, fuel_added, ve, ve_used,
                    twfl, twfr, twrl, twrr, pit
             FROM live_laps WHERE recorded_at BETWEEN ?1 AND ?2 ORDER BY run_id, id",
        )
        .map_err(db_err("live_laps prepare"))?;
    let rows = stmt
        .query_map(params![from, to], |r| {
            let w: [Option<f64>; 4] = [r.get(9)?, r.get(10)?, r.get(11)?, r.get(12)?];
            let wear = match w {
                [Some(a), Some(b), Some(c), Some(d)] => Some([a, b, c, d]),
                _ => None,
            };
            Ok(StoredLap {
                run_id: r.get(0)?,
                sample: LapSample {
                    lap_num: r.get(1)?,
                    lap_time: r.get(2)?,
                    complete: r.get::<_, i64>(3)? != 0,
                    fuel: r.get(4)?,
                    fuel_used: r.get(5)?,
                    fuel_added: r.get(6)?,
                    ve: r.get(7)?,
                    ve_used: r.get(8)?,
                    wear,
                    pit: r.get::<_, i64>(13)? != 0,
                },
            })
        })
        .map_err(db_err("live_laps query"))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(db_err("live_laps collect"))
}

/// Passages reconnus pour une séance, et pour chaque tour XML du joueur le tour
/// relevé. Plusieurs passages possibles (app relancée en pleine course).
pub fn matched_runs(
    xml: &[(i64, Option<f64>)],
    stored: &[StoredLap],
) -> (Vec<i64>, HashMap<i64, LapSample>) {
    let mut runs: Vec<i64> = stored.iter().map(|s| s.run_id).collect();
    runs.dedup();
    let mut by_lap: HashMap<i64, LapSample> = HashMap::new();
    let mut hit_runs = Vec::new();
    for run in runs {
        let laps: Vec<&LapSample> = stored.iter().filter(|s| s.run_id == run).map(|s| &s.sample).collect();
        let m = match_run(xml, &laps);
        if m.is_empty() {
            continue;
        }
        hit_runs.push(run);
        for (num, i) in m {
            by_lap.entry(num).or_insert_with(|| laps[i].clone());
        }
    }
    (hit_runs, by_lap)
}

fn session_ts(conn: &Connection, session_id: i64) -> Result<i64, AppError> {
    conn.query_row("SELECT timestamp FROM sessions WHERE id = ?1", params![session_id], |r| r.get(0))
        .map_err(db_err("live session"))
}

fn player_xml_laps(laps: &[LapRow], player: &str) -> Vec<(i64, Option<f64>)> {
    laps.iter()
        .filter(|l| l.driver_name == player)
        .map(|l| (l.lap_num, l.lap_time.filter(|t| *t > 0.0)))
        .collect()
}

/// Comble les trous du XML (carburant, conso, usure) pour le joueur avec les tours
/// relevés en direct. Les valeurs du XML restent prioritaires. Aucun relevé
/// reconnu : rien ne change.
pub fn fill_detail(conn: &Connection, session_id: i64, results: &mut [ResultRow], laps: &mut [LapRow]) {
    let Some(player) = results.iter().find(|r| r.is_player).map(|r| r.driver_name.clone()) else { return };
    let missing = laps
        .iter()
        .any(|l| l.driver_name == player && (l.fuel.is_none() || l.twfl.is_none()));
    if !missing {
        return;
    }
    let Ok(ts) = session_ts(conn, session_id) else { return };
    let Ok(stored) = stored_laps_between(conn, ts - BEFORE_S, ts + AFTER_S) else { return };
    let xml = player_xml_laps(laps, &player);
    let (_, by_lap) = matched_runs(&xml, &stored);
    if by_lap.is_empty() {
        return;
    }
    apply_fill(&player, results, laps, &by_lap);
}

/// Partie pure de `fill_detail`.
pub fn apply_fill(player: &str, results: &mut [ResultRow], laps: &mut [LapRow], by_lap: &HashMap<i64, LapSample>) {
    for l in laps.iter_mut().filter(|l| l.driver_name == player) {
        let Some(s) = by_lap.get(&l.lap_num) else { continue };
        if l.fuel.is_none() {
            l.fuel = s.fuel;
        }
        if l.fuel_used.is_none() {
            l.fuel_used = s.fuel_used;
        }
        if let (None, Some(w)) = (l.twfl, s.wear) {
            l.twfl = Some(w[0]);
            l.twfr = l.twfr.or(Some(w[1]));
            l.twrl = l.twrl.or(Some(w[2]));
            l.twrr = l.twrr.or(Some(w[3]));
        }
    }
    // Carburant départ (même fonction que l'indexation) / arrivée (dernier tour chronométré).
    let Some(r) = results.iter_mut().find(|r| r.is_player && r.driver_name == player) else { return };
    if r.start_fuel.is_some() && r.finish_fuel.is_some() {
        return;
    }
    let mut mine: Vec<&LapRow> = laps.iter().filter(|l| l.driver_name == player).collect();
    mine.sort_by_key(|l| l.lap_num);
    let start = super::indexer::start_fuel_pct(mine.iter().map(|l| (l.lap_num, l.fuel, l.fuel_used)));
    let mut finish = None;
    for l in mine.iter().filter(|l| l.lap_time.is_some_and(|t| t > 0.0)) {
        if let Some(f) = l.fuel {
            finish = Some(f * 100.0);
        }
    }
    r.start_fuel = r.start_fuel.or(start);
    r.finish_fuel = r.finish_fuel.or(finish);
}

// ─── Arrêts d'une séance ────────────────────────────────────────────────────

/// Arrêt relevé d'une séance (envoyé à la fiche de séance).
#[derive(Debug, Clone, Serialize)]
pub struct SessionPitStop {
    pub car_id: i32,
    pub driver: String,
    pub driver_out: String,
    pub vehicle: String,
    pub car_class: String,
    pub is_player: bool,
    pub lap: i32,
    pub entry_et: f64,
    pub lane_s: f64,
    pub stop_s: Option<f64>,
    pub fuel_added: Option<f64>,
    pub energy_added: Option<f64>,
    pub tyres_changed: Option<u8>,
    pub tyres_fresh: Option<u8>,
    pub compound: Option<String>,
    pub penalty: Option<bool>,
}

/// Réponse : `recorded` = l'app a reconnu un passage pour cette séance.
#[derive(Debug, Clone, Serialize)]
pub struct SessionPitStops {
    pub recorded: bool,
    pub stops: Vec<SessionPitStop>,
}

pub fn pit_stops_for_session(conn: &Connection, session_id: i64) -> Result<SessionPitStops, AppError> {
    let ts = session_ts(conn, session_id)?;
    let player: Option<String> = conn
        .query_row(
            "SELECT driver_name FROM results WHERE session_id = ?1 AND is_player = 1 LIMIT 1",
            params![session_id],
            |r| r.get(0),
        )
        .ok();
    let Some(player) = player else {
        return Ok(SessionPitStops { recorded: false, stops: vec![] });
    };
    let xml: Vec<(i64, Option<f64>)> = {
        let mut stmt = conn
            .prepare(
                "SELECT l.lap_num, l.lap_time FROM laps l JOIN results r ON r.id = l.result_id
                 WHERE l.session_id = ?1 AND r.is_player = 1 AND r.driver_name = ?2 ORDER BY l.lap_num",
            )
            .map_err(db_err("live xml laps"))?;
        let rows = stmt
            .query_map(params![session_id, player], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, Option<f64>>(1)?.filter(|t| *t > 0.0)))
            })
            .map_err(db_err("live xml laps"))?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err("live xml laps"))?
    };
    let stored = stored_laps_between(conn, ts - BEFORE_S, ts + AFTER_S)?;
    let (runs, _) = matched_runs(&xml, &stored);
    if runs.is_empty() {
        return Ok(SessionPitStops { recorded: false, stops: vec![] });
    }
    let mut stops: Vec<SessionPitStop> = Vec::new();
    for run in &runs {
        let mut stmt = conn
            .prepare(
                "SELECT car_id, driver, driver_out, vehicle, car_class, is_player, lap, entry_et, lane_s,
                        stop_s, fuel_added, energy_added, tyres_changed, tyres_fresh, compound, penalty
                 FROM live_pit_stops WHERE run_id = ?1 ORDER BY entry_et, id",
            )
            .map_err(db_err("live_pit_stops prepare"))?;
        let rows = stmt
            .query_map(params![run], |r| {
                Ok(SessionPitStop {
                    car_id: r.get(0)?,
                    driver: r.get(1)?,
                    driver_out: r.get(2)?,
                    vehicle: r.get(3)?,
                    car_class: r.get(4)?,
                    is_player: r.get::<_, i64>(5)? != 0,
                    lap: r.get(6)?,
                    entry_et: r.get(7)?,
                    lane_s: r.get(8)?,
                    stop_s: r.get(9)?,
                    fuel_added: r.get(10)?,
                    energy_added: r.get(11)?,
                    tyres_changed: r.get(12)?,
                    tyres_fresh: r.get(13)?,
                    compound: r.get(14)?,
                    penalty: r.get::<_, Option<i64>>(15)?.map(|v| v != 0),
                })
            })
            .map_err(db_err("live_pit_stops query"))?;
        for s in rows.flatten() {
            // Même arrêt relevé deux fois (passages qui se chevauchent) : un seul.
            if !stops.iter().any(|o| o.car_id == s.car_id && (o.entry_et - s.entry_et).abs() < 1.0) {
                stops.push(s);
            }
        }
    }
    stops.sort_by(|a, b| a.entry_et.partial_cmp(&b.entry_et).unwrap_or(std::cmp::Ordering::Equal));
    Ok(SessionPitStops { recorded: true, stops })
}

#[tauri::command(async)]
pub fn get_session_pit_stops(session_id: i64, db: State<'_, DbState>) -> Result<SessionPitStops, AppError> {
    let conn = get_conn(&db)?;
    pit_stops_for_session(&conn, session_id)
}

// ═══════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════

#[cfg(test)]
mod tests {
    use super::*;

    fn pf(et: f64, laps: i32, fuel: f64) -> PlayerFrame {
        PlayerFrame { et, laps, last_lap_time: 100.0 + laps as f64, fuel: Some(fuel), ve: None, wear: Some([0.9; 4]), in_pits: false }
    }

    /// Fait rouler `n` tours de 100 s, 1 % de carburant par seconde… divisé par 100.
    fn drive(t: &mut LapTracker, from_et: f64, from_lap: i32, fuel0: f64, secs: usize) -> (Vec<LapSample>, f64) {
        let mut out = Vec::new();
        let mut fuel = fuel0;
        for i in 0..secs {
            let et = from_et + i as f64;
            let lap = from_lap + (i / 100) as i32;
            fuel -= 0.0005;
            out.extend(t.push(&pf(et, lap, fuel)));
        }
        (out, fuel)
    }

    #[test]
    fn laps_from_the_grid_are_complete_with_consumption() {
        let mut t = LapTracker::default();
        let (laps, _) = drive(&mut t, 0.0, 0, 0.8, 302);
        assert_eq!(laps.len(), 2, "{laps:?}");
        assert_eq!(laps[0].lap_num, 1);
        assert!(laps[0].complete);
        assert_eq!(laps[0].lap_time, Some(101.0));
        let used = laps[0].fuel_used.unwrap();
        assert!((used - 0.05).abs() < 0.002, "{used}");
        assert_eq!(laps[0].wear, Some([0.9; 4]));
        assert_eq!(laps[0].fuel_added, None);
    }

    #[test]
    fn joining_mid_lap_gives_values_but_no_consumption() {
        let mut t = LapTracker::default();
        let (laps, _) = drive(&mut t, 500.0, 5, 0.5, 203);
        assert_eq!(laps[0].lap_num, 6);
        assert!(!laps[0].complete);
        assert_eq!(laps[0].fuel_used, None);
        assert!(laps[0].fuel.is_some());
        assert!(laps[1].complete);
    }

    #[test]
    fn refuel_is_counted_apart_from_consumption() {
        let mut t = LapTracker::default();
        let mut out = Vec::new();
        out.extend(t.push(&pf(0.0, 0, 0.30)));
        out.extend(t.push(&pf(1.0, 0, 0.28)));
        // Au stand : plein à 0,90 dans le tour de sortie.
        let mut f = PlayerFrame { in_pits: true, ..pf(2.0, 0, 0.28) };
        out.extend(t.push(&f));
        f.et = 3.0;
        f.fuel = Some(0.90);
        out.extend(t.push(&f));
        out.extend(t.push(&pf(4.0, 0, 0.88)));
        out.extend(t.push(&pf(5.0, 1, 0.87)));
        out.extend(t.push(&pf(7.0, 1, 0.86)));
        let l = &out[0];
        assert!(l.pit && l.complete);
        assert!((l.fuel_used.unwrap() - 0.05).abs() < 1e-9, "{l:?}");
        assert!((l.fuel_added.unwrap() - 0.62).abs() < 1e-9);
        assert_eq!(l.fuel, Some(0.87));
    }

    #[test]
    fn a_gap_in_frames_breaks_the_lap() {
        let mut t = LapTracker::default();
        let mut out = Vec::new();
        out.extend(t.push(&pf(0.0, 0, 0.5)));
        out.extend(t.push(&pf(30.0, 0, 0.45))); // reconnexion
        out.extend(t.push(&pf(31.0, 1, 0.44)));
        out.extend(t.push(&pf(33.0, 1, 0.43)));
        assert!(!out[0].complete);
        assert_eq!(out[0].fuel_used, None);
    }

    fn car(id: i32, laps: i32, in_pits: bool, pit_state: u8) -> CarFrame {
        CarFrame { id, driver: format!("D{id}"), vehicle: format!("Car {id}"), class: "GT3".into(), laps, in_pits, pit_state, ..CarFrame::default() }
    }

    fn stops(ev: Vec<PitEvent>) -> Vec<PitStop> {
        ev.into_iter()
            .filter_map(|e| match e {
                PitEvent::Stop(s) => Some(s),
                _ => None,
            })
            .collect()
    }

    /// Rejoue des trames toutes les secondes entre deux instants (comme la boucle live).
    #[derive(Default)]
    struct Sim {
        t: PitTracker,
        last: Option<(f64, Vec<CarFrame>)>,
    }

    impl Sim {
        fn at(&mut self, et: f64, cars: &[CarFrame]) -> Vec<PitEvent> {
            let mut out = Vec::new();
            if let Some((from, prev)) = self.last.clone() {
                let mut x = from + 1.0;
                while x < et {
                    out.extend(self.t.push(x, &prev));
                    x += 1.0;
                }
            }
            out.extend(self.raw(et, cars));
            out
        }
        fn raw(&mut self, et: f64, cars: &[CarFrame]) -> Vec<PitEvent> {
            self.last = Some((et, cars.to_vec()));
            self.t.push(et, cars)
        }
        fn team_stops(&mut self, et: f64, stops: &[TeamStop], f: impl Fn(&TeamStop) -> Option<i32>) -> Vec<PitEvent> {
            self.t.team_stops(et, stops, f)
        }
    }

    #[test]
    fn pit_visit_gives_lane_and_stop_times() {
        let mut t = Sim::default();
        let mut got = Vec::new();
        let mut c = car(7, 10, false, 0);
        c.fuel_pct = Some(12.0);
        got.extend(stops(t.at(100.0, &[c.clone()])));
        c.in_pits = true;
        c.pit_state = 2;
        got.extend(stops(t.at(101.0, &[c.clone()])));
        c.pit_state = 3;
        got.extend(stops(t.at(110.0, &[c.clone()])));
        c.fuel_pct = Some(95.0);
        got.extend(stops(t.at(130.0, &[c.clone()])));
        c.pit_state = 4;
        got.extend(stops(t.at(135.0, &[c.clone()])));
        c.in_pits = false;
        c.pit_state = 0;
        got.extend(stops(t.at(150.0, &[c.clone()])));
        assert_eq!(got.len(), 1);
        let s = &got[0];
        assert_eq!((s.lap, s.lane_s, s.stop_s), (11, 49.0, Some(25.0)));
        assert_eq!(s.fuel_added, Some(83.0));
        assert_eq!(s.tyres_changed, None);
    }

    #[test]
    fn drive_through_has_zero_stop_and_unknown_state_none() {
        let mut t = Sim::default();
        let mut got = Vec::new();
        got.extend(stops(t.at(0.0, &[car(1, 3, false, 0), car(2, 3, false, 0)])));
        got.extend(stops(t.at(1.0, &[car(1, 3, true, 2), car(2, 3, true, 0)])));
        got.extend(stops(t.at(20.0, &[car(1, 3, false, 0), car(2, 3, false, 0)])));
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].stop_s, Some(0.0));
        assert_eq!(got[1].stop_s, None);
    }

    #[test]
    fn cars_seen_in_pits_first_or_after_a_gap_are_not_measured() {
        let mut t = Sim::default();
        let mut got = Vec::new();
        got.extend(stops(t.at(0.0, &[car(1, 0, true, 3)])));
        got.extend(stops(t.at(1.0, &[car(1, 0, false, 0)])));
        got.extend(stops(t.at(2.0, &[car(1, 0, true, 2)])));
        got.extend(stops(t.raw(60.0, &[car(1, 0, true, 3)]))); // trou
        got.extend(stops(t.at(61.0, &[car(1, 0, false, 0)])));
        assert!(got.is_empty(), "{got:?}");
        // Garage : pas un arrêt.
        got.extend(stops(t.at(62.0, &[car(1, 0, true, 2)])));
        let mut g = car(1, 0, true, 0);
        g.in_garage = true;
        got.extend(stops(t.at(63.0, &[g])));
        got.extend(stops(t.at(64.0, &[car(1, 0, false, 0)])));
        assert!(got.is_empty());
    }

    #[test]
    fn player_tyres_from_wear_and_others_from_team_stops() {
        let mut t = Sim::default();
        let mut me = car(1, 5, false, 0);
        me.is_player = true;
        me.wear = Some([0.6, 0.6, 0.7, 0.7]);
        let other = car(2, 5, false, 0);
        t.at(0.0, &[me.clone(), other.clone()]);
        let team = |stints: u32| TeamStop {
            team: "Team Two".into(),
            driver: "D2".into(),
            lap: 6,
            stints,
            penalty: false,
            changed: 4,
            fresh: 4,
            compound: "Medium".into(),
        };
        let of = |s: &TeamStop| (s.driver == "D2").then_some(2);
        assert!(t.team_stops(0.0, &[team(0)], of).is_empty());
        let (mut me2, mut o2) = (me.clone(), other.clone());
        me2.in_pits = true;
        o2.in_pits = true;
        me2.pit_state = 3;
        o2.pit_state = 3;
        t.at(1.0, &[me2.clone(), o2.clone()]);
        me2.wear = Some([1.0, 1.0, 0.7, 0.7]);
        t.at(10.0, &[me2.clone(), o2.clone()]);
        let (mut me3, mut o3) = (me2.clone(), o2.clone());
        me3.in_pits = false;
        o3.in_pits = false;
        me3.pit_state = 0;
        o3.pit_state = 0;
        let got = stops(t.at(20.0, &[me3, o3]));
        assert_eq!(got[0].tyres_changed, Some(2));
        assert_eq!(got[1].tyres_changed, None);
        // Le relais du jeu arrive après la sortie : pneus rattachés à l'arrêt.
        let ev = t.team_stops(25.0, &[team(1)], of);
        assert_eq!(
            ev,
            vec![PitEvent::Tyres(TyresUpdate { car_id: 2, entry_et: 1.0, changed: 4, fresh: 4, compound: Some("Medium".into()), penalty: false })]
        );
        assert!(t.team_stops(26.0, &[team(1)], of).is_empty());
    }

    fn sample(lap_num: i32, time: Option<f64>, fuel: f64) -> LapSample {
        LapSample { lap_num, lap_time: time, complete: true, fuel: Some(fuel), fuel_used: Some(0.04), wear: Some([0.95, 0.96, 0.97, 0.98]), ..LapSample::default() }
    }

    #[test]
    fn runs_are_matched_by_lap_times() {
        let stored = vec![
            StoredLap { run_id: 1, sample: sample(1, Some(150.0), 0.9) }, // autre séance
            StoredLap { run_id: 2, sample: sample(1, None, 0.8) },
            StoredLap { run_id: 2, sample: sample(2, Some(101.2345), 0.76) },
            StoredLap { run_id: 2, sample: sample(3, Some(100.5), 0.72) },
        ];
        let xml = vec![(1, None), (2, Some(101.2346)), (3, Some(100.5))];
        let (runs, by_lap) = matched_runs(&xml, &stored);
        assert_eq!(runs, vec![2]);
        assert_eq!(by_lap.len(), 3);
        assert_eq!(by_lap[&1].fuel, Some(0.8));
        let (runs, _) = matched_runs(&[(1, Some(99.0))], &stored);
        assert!(runs.is_empty());
    }

    fn lr(driver: &str, lap_num: i64, time: f64) -> LapRow {
        LapRow {
            driver_name: driver.into(),
            lap_num,
            position: 1,
            lap_time: Some(time),
            s1: None,
            s2: None,
            s3: None,
            top_speed: None,
            fuel: None,
            fuel_used: None,
            twfl: None,
            twfr: None,
            twrl: None,
            twrr: None,
            fcompound: String::new(),
            rcompound: String::new(),
            is_pit: false,
            is_valid: true,
            et: None,
        }
    }

    fn rr(id: i64, driver: &str, is_player: bool) -> ResultRow {
        ResultRow {
            id,
            driver_name: driver.into(),
            is_player,
            veh_name: String::new(),
            car_type: String::new(),
            car_class: String::new(),
            unique_car_name: String::new(),
            car_number: 0,
            team_name: String::new(),
            control_aids: String::new(),
            position: id,
            class_position: id,
            grid_pos: 0,
            class_grid_pos: 0,
            laps_count: 0,
            laps_led: 0,
            finish_time: None,
            finish_status: String::new(),
            pitstops: 0,
            best_lap: None,
            best_lap_s1: None,
            best_lap_s2: None,
            best_lap_s3: None,
            abs_best_s1: None,
            abs_best_s2: None,
            abs_best_s3: None,
            optimal_lap: None,
            vmax: None,
            progression: None,
            total_laps_valid: 0,
            start_fuel: None,
            finish_fuel: None,
            median_lap: None,
            std_dev: None,
            avg_best_5: None,
        }
    }

    #[test]
    fn xml_values_win_over_recorded_ones() {
        let mut results = vec![rr(1, "Moi", true)];
        let mut l = lr("Moi", 1, 100.0);
        l.fuel = Some(0.5);
        l.fuel_used = Some(0.03);
        let mut laps = vec![l];
        let by_lap: HashMap<i64, LapSample> = [(1, sample(1, Some(100.0), 0.9))].into_iter().collect();
        apply_fill("Moi", &mut results, &mut laps, &by_lap);
        assert_eq!(laps[0].fuel, Some(0.5));
        assert_eq!(laps[0].twfl, Some(0.95));
        assert!((results[0].start_fuel.unwrap() - 53.0).abs() < 1e-9);
    }

    /// Audit 2026-12-27 : app lancée en cours de course, ou départ fictif du jeu → inconnu,
    /// jamais le niveau d'un autre tour.
    #[test]
    fn start_fuel_is_never_taken_from_a_later_lap() {
        let by_lap: HashMap<i64, LapSample> = [(2, sample(2, Some(100.0), 0.8))].into_iter().collect();
        // Tour 1 pas relevé.
        let mut results = vec![rr(1, "Moi", true)];
        let mut laps = vec![lr("Moi", 1, 101.0), lr("Moi", 2, 100.0)];
        apply_fill("Moi", &mut results, &mut laps, &by_lap);
        assert_eq!(laps[1].fuel, Some(0.8));
        assert_eq!(results[0].start_fuel, None);
        assert!((results[0].finish_fuel.unwrap() - 80.0).abs() < 1e-9);
        // Tour 1 fictif (50 % pile) dans le fichier de résultats.
        let mut results = vec![rr(1, "Moi", true)];
        let mut first = lr("Moi", 1, 101.0);
        first.fuel = Some(0.584);
        first.fuel_used = Some(-0.084);
        let mut laps = vec![first, lr("Moi", 2, 100.0)];
        apply_fill("Moi", &mut results, &mut laps, &by_lap);
        assert_eq!(results[0].start_fuel, None);
    }

    #[test]
    fn detail_holes_are_filled_and_xml_values_kept() {
        let conn = crate::db::open_test_db();
        conn.execute_batch(
            "INSERT INTO xml_index (id, filename, file_path, mtime, timestamp) VALUES (1, 'a.xml', 'a.xml', 0, 1000);
             INSERT INTO sessions (id, xml_id, session_type, timestamp, track) VALUES (7, 1, 'Race', 1000, 'Spa');
             INSERT INTO results (id, session_id, driver_name, is_player) VALUES (1, 7, 'Moi', 1), (2, 7, 'Autre', 0);
             INSERT INTO laps (result_id, session_id, driver_name, lap_num, lap_time) VALUES
               (1, 7, 'Moi', 1, 140.0), (1, 7, 'Moi', 2, 138.25), (2, 7, 'Autre', 2, 138.25);",
        )
        .unwrap();
        let ctx = RunCtx { run_id: 5, track: "Spa", session_kind: 10 };
        // recorded_at = maintenant : on recale la fenêtre via le timestamp de la séance.
        insert_lap(&conn, &ctx, &sample(1, Some(140.0), 0.9)).unwrap();
        insert_lap(&conn, &ctx, &sample(2, Some(138.25), 0.86)).unwrap();
        let now = now_epoch();
        conn.execute("UPDATE sessions SET timestamp = ?1", params![now]).unwrap();
        insert_stop(
            &conn,
            &ctx,
            &PitStop { car_id: 3, driver: "Autre".into(), lap: 2, entry_et: 300.0, exit_et: 330.0, lane_s: 30.0, stop_s: Some(20.0), ..PitStop::default() },
        )
        .unwrap();

        let mut detail = (
            vec![rr(1, "Moi", true), rr(2, "Autre", false)],
            vec![lr("Moi", 1, 140.0), lr("Moi", 2, 138.25), lr("Autre", 2, 138.25)],
        );
        fill_detail(&conn, 7, &mut detail.0, &mut detail.1);
        let mine: Vec<&LapRow> = detail.1.iter().filter(|l| l.driver_name == "Moi").collect();
        assert_eq!(mine[0].fuel, Some(0.9));
        assert_eq!(mine[1].twrr, Some(0.98));
        let other = detail.1.iter().find(|l| l.driver_name == "Autre").unwrap();
        assert_eq!(other.fuel, None);
        let me = detail.0.iter().find(|r| r.is_player).unwrap();
        assert!((me.start_fuel.unwrap() - 94.0).abs() < 1e-9);
        assert!((me.finish_fuel.unwrap() - 86.0).abs() < 1e-9);

        let p = pit_stops_for_session(&conn, 7).unwrap();
        assert!(p.recorded);
        assert_eq!(p.stops.len(), 1);
        assert_eq!((p.stops[0].lane_s, p.stops[0].stop_s), (30.0, Some(20.0)));
    }
}

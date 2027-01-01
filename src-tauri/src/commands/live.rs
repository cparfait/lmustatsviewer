//! Live timing — lecture de la mémoire partagée rFactor2 / Le Mans Ultimate.
//!
//! Les structures sont transcrites **fidèlement** depuis `rF2data.py` (la
//! référence de la V1), en `#[repr(C, packed(4))]`. On lit chaque structure
//! avec `read_unaligned` → aucun offset calculé à la main (source de bugs).

use std::collections::{HashMap, VecDeque};
use std::fs;
use std::mem::{offset_of, size_of};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use super::lmu_rest;
use super::minisectors::MiniSectors;
use super::shm;
use super::track_align::{self, Polyline};
use crate::error::AppError;

const TELEMETRY_MAP: &str = "$rFactor2SMMP_Telemetry$";
const SCORING_MAP: &str = "$rFactor2SMMP_Scoring$";
const EXTENDED_MAP: &str = "$rFactor2SMMP_Extended$";
const RULES_MAP: &str = "$rFactor2SMMP_Rules$";
const MAX_VEH: usize = 128;

// ── Mémoire partagée NATIVE LMU (« LMU_Data ») ───────────────────────────────
// Distincte du plugin rF2 standard : c'est l'interface intégrée de LMU (header
// S397 `Support\SharedMemoryInterface`). Seule source des **maps électroniques
// embarquées** (ABS/TC réels réglés au volant), absentes du bloc rF2.
// Offsets calculés depuis le mapping officiel (cf. pyLMUSharedMemory) ; vérifiés
// par `ctypes.sizeof(LMUObjectOut) == 324820`. Lecture par offsets bruts pour
// éviter de transcrire les ~324 Ko de structures.
const LMU_DATA_MAP: &str = "LMU_Data";
const LMU_DATA_SIZE: usize = 324820; // sizeof(LMUObjectOut)
const LMU_TELEM_BASE: usize = 128464; // offset du bloc `telemetry` (LMUTelemetryData)
const LMU_PLAYER_IDX_OFF: usize = LMU_TELEM_BASE + 1; // playerVehicleIdx : u8
const LMU_PLAYER_HAS_OFF: usize = LMU_TELEM_BASE + 2; // playerHasVehicle : bool
const LMU_TELEMINFO_OFF: usize = LMU_TELEM_BASE + 4; // début de l'array telemInfo
const LMU_VEH_STRIDE: usize = 1888; // sizeof(LMUVehicleTelemetry)
// Bloc `scoring` (LMUScoringData) : ScoringInfoV01 (548 o, pack 4) à 1632, puis
// `scoringStreamSize` (8 o) et l'array `vehScoringInfo[104]` à 1632 + 560.
// Recoupé : 1632 + 348 = 1980 (`mIsFixedSetup`, ci-dessous) et
// 1632 + 560 + 104 × 584 + 65536 (flux) = 128464 (`LMU_TELEM_BASE`).
const LMU_SCORING_BASE: usize = 1632;
const LMU_NUM_VEHICLES_OFF: usize = LMU_SCORING_BASE + 104; // mNumVehicles : i32
const LMU_VEH_SCORING_OFF: usize = LMU_SCORING_BASE + 560;
const LMU_VEH_SCORING_STRIDE: usize = 584; // sizeof(VehicleScoringInfoV01)
const LMU_VS_DRIVER_OFF: usize = 4; // mDriverName : [u8; 32]
const LMU_VS_STEAM_OFF: usize = 536; // mSteamID : u64
const LMU_VEH_SCORING_MAX: usize = 104; // taille de l'array vehScoringInfo
// Offsets dans une LMUVehicleTelemetry (u8 sauf indication).
const LMU_OFF_TC: usize = 750;
const LMU_OFF_TC_MAX: usize = 751;
const LMU_OFF_TC_SLIP: usize = 752;
const LMU_OFF_TC_SLIP_MAX: usize = 753;
const LMU_OFF_TC_CUT: usize = 754;
const LMU_OFF_TC_CUT_MAX: usize = 755;
const LMU_OFF_ABS: usize = 756;
const LMU_OFF_ABS_MAX: usize = 757;
const LMU_OFF_MOTOR_MAP: usize = 758;
// Énergie / hybride (système WEC) :
const LMU_OFF_BATTERY: usize = 704; // mBatteryChargeFraction : f64 (0..1)
const LMU_OFF_BOOST_STATE: usize = 744; // mElectricBoostMotorState : u8 (0=off,1=inactif,2=propulsion,3=régén)
const LMU_OFF_REGEN: usize = 768; // mRegen : f32 (kW)
const LMU_OFF_SOC: usize = 772; // mStateOfCharge : f32 (%)
const LMU_OFF_VIRTUAL_ENERGY: usize = 776; // mVirtualEnergy : f32 (fraction 0..1)
// Quick-wins (mêmes struct joueur) :
const LMU_OFF_DELTA_BEST: usize = 696; // mDeltaBest : f64 (s, delta roulant au PB)
const LMU_OFF_LIFT_COAST: usize = 766; // mLiftAndCoastProgress : u8
const LMU_OFF_TRACK_LIMITS: usize = 767; // mTrackLimitsSteps : u8 (points normalisés)
const LMU_OFF_GAP_AHEAD: usize = 780; // mTimeGapCarAhead : f32 (s)
const LMU_OFF_GAP_BEHIND: usize = 784; // mTimeGapCarBehind : f32 (s)
// Champs LMU vérifiés par `offsetof` sur le header du jeu (2026-12-09) :
const LMU_OFF_LAP_INVALIDATED: usize = 745; // mLapInvalidated : bool (tour en cours annulé)
const LMU_OFF_ABS_ACTIVE: usize = 746; // mABSActive : bool (l'ABS intervient)
const LMU_OFF_TC_ACTIVE: usize = 747; // mTCActive : bool (le TC intervient)
const LMU_OFF_MOTOR_MAP_MAX: usize = 759; // mMotorMapMax : u8
const LMU_OFF_MIGRATION: usize = 760; // mMigration : u8 (migration de freinage, cran)
const LMU_OFF_MIGRATION_MAX: usize = 761; // mMigrationMax : u8
const LMU_OFF_FRONT_ARB: usize = 762; // mFrontAntiSway : u8 (barre avant, cran)
const LMU_OFF_FRONT_ARB_MAX: usize = 763; // mFrontAntiSwayMax : u8
const LMU_OFF_REAR_ARB: usize = 764; // mRearAntiSway : u8
const LMU_OFF_REAR_ARB_MAX: usize = 765; // mRearAntiSwayMax : u8
const LMU_OFF_GAP_PLACE_AHEAD: usize = 788; // mTimeGapPlaceAhead : f32 (s, place devant au classement)
const LMU_OFF_GAP_PLACE_BEHIND: usize = 792; // mTimeGapPlaceBehind : f32 (s)
const LMU_OFF_VEHICLE_MODEL: usize = 796; // mVehicleModel : [u8; 30]
const LMU_OFF_VEHICLE_CLASS: usize = 826; // mVehicleClass : IP_VehicleClass (u8)
// Seuils limites de piste : offsets ABSOLUS dans LMU_Data (bloc ScoringInfo, fixe).
// Ordre du header officiel (`Support\SharedMemoryInterface\InternalsPlugin.hpp`,
// `ScoringInfoV01`) : mIsFixedSetup, mTrackGripLevel, mCloudCoverage,
// mTrackLimitsStepsPerPenalty, mTrackLimitsStepsPerPoint — cinq octets contigus
// (vérifié par `offsetof` sur le header du jeu, 2026-12-09).
const LMU_OFF_SESSION_LEFT: usize = 1972; // mSessionTimeRemaining : f32 (s)
const LMU_OFF_TIME_OF_DAY: usize = 1976; // mTimeOfDay : f32
const LMU_OFF_FIXED_SETUP: usize = 1980; // mIsFixedSetup : bool (setup imposé par le serveur)
const LMU_OFF_TRACK_GRIP: usize = 1981; // mTrackGripLevel : u8 (0 vert, 1 bas, 2 moyen, 3 haut, 4 saturé)
const LMU_OFF_TL_PER_PENALTY: usize = 1983; // mTrackLimitsStepsPerPenalty : u8
// Pas par point : `mTrackLimitsSteps` = points du jeu × ce facteur. Sans lui, on
// annonçait des pas bruts (« 13 sur 24 ») au lieu des points affichés (0,25).
const LMU_OFF_TL_PER_POINT: usize = 1984; // mTrackLimitsStepsPerPoint : u8
// Bloc `paths` (SharedMemoryPathData, 5 × MAX_PATH) : dossiers réels du jeu.
const LMU_PATH_LEN: usize = 260;
const LMU_OFF_PATH_USER_DATA: usize = 332; // paths.userData
const LMU_OFF_PATH_STEWARD: usize = 852; // paths.stewardResults
// Bloc `generic` : events[16] (u32) + gameVersion + FFBTorque = 72 o, puis
// `appInfo` (ApplicationStateV01, pack 4) : HWND 8 o + 4 × u32 = 24 o.
// Recoupé : 72 + sizeof(ApplicationStateV01) = 72 + 260 = 332 (`paths.userData`).
const LMU_OFF_OPTIONS_LOCATION: usize = 96; // mOptionsLocation : u8 (0 interface, 1 chargement, 2 moniteur, 3 en piste)
// Roues d'une LMUVehicleTelemetry : `mWheel[4]` (TelemWheelV01, 260 o) en fin de
// structure, après `mExpansion[20]` à 828 → 848 + 4 × 260 = 1888 (`LMU_VEH_STRIDE`).
const LMU_OFF_WHEELS: usize = 848;
const LMU_WHEEL_STRIDE: usize = 260;
const LMU_WHEEL_OPTIMAL_TEMP: usize = 236; // mOptimalTemp : f32
const LMU_WHEEL_COMPOUND_TYPE: usize = 241; // mCompoundType : u8 (0 tendre, 1 medium, 2 dur, 3 pluie)

/// Classe de la voiture du joueur (`IP_VehicleClass`) : libellé stable, `None`
/// si inconnue (0xFF) ou hors énumération.
fn lmu_class_label(v: u8) -> Option<&'static str> {
    Some(match v {
        0x00 => "Hypercar",
        0x02 => "LMP2_ELMS",
        0x03 => "LMP2",
        0x04 => "LMP3",
        0x05 => "GTE",
        0x06 => "GT3",
        0x07 => "Innovative",
        0x08 => "PaceCar",
        _ => return None,
    })
}

/// Chaîne C bornée d'un tampon d'octets (jusqu'au premier NUL), espaces rognés.
fn c_bytes(b: &[u8]) -> String {
    let end = b.iter().position(|&c| c == 0).unwrap_or(b.len());
    String::from_utf8_lossy(&b[..end]).trim().to_string()
}

/// Cran « valeur / max » d'un réglage au volant : (0, 0) si le max est hors
/// bornes ou la valeur au-delà (octets voisins lus après une mise à jour du jeu).
fn lmu_step(v: u8, max: u8) -> (u8, u8) {
    if max == 0 || max > 60 || v > max {
        (0, 0)
    } else {
        (v, max)
    }
}

/// Dossiers du jeu lus dans `LMU_Data` (`paths.userData`), mémorisés pour que la
/// détection du dossier LMU marche aussi hors des bibliothèques Steam connues.
static LMU_USER_DATA_DIR: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

/// Dernier `paths.userData` vu dans la mémoire du jeu (vide si jamais lu).
pub fn lmu_user_data_dir() -> Option<String> {
    LMU_USER_DATA_DIR.lock().ok().and_then(|g| g.clone())
}

/// Maps électroniques embarquées du joueur lues dans « LMU_Data ».
struct LmuElectronics {
    tc: u8,
    tc_max: u8,
    tc_slip: u8,
    tc_slip_max: u8,
    tc_cut: u8,
    tc_cut_max: u8,
    abs: u8,
    abs_max: u8,
    motor_map: u8,
    // Énergie / hybride
    virtual_energy: f32,
    state_of_charge: f32,
    regen: f32,
    battery_charge: f32,
    boost_state: u8,
    // Quick-wins
    delta_best: f32,
    lift_coast: u8,
    track_limits: u8,
    track_limits_per_penalty: u8,
    track_limits_per_point: u8,
    gap_ahead: f32,
    gap_behind: f32,
    lap_invalidated: u8,
    abs_active: u8,
    tc_active: u8,
    motor_map_max: u8,
    migration: u8,
    migration_max: u8,
    front_arb: u8,
    front_arb_max: u8,
    rear_arb: u8,
    rear_arb_max: u8,
    gap_place_ahead: f32,
    gap_place_behind: f32,
    vehicle_model: String,
    vehicle_class: u8,
    session_left: f32,
    time_of_day: f32,
    /// `mIsFixedSetup` brut : 0 = libre, 1 = imposé, autre = inconnu.
    fixed_setup: u8,
    /// `mTrackGripLevel` brut : 0 (vert) à 4 (saturé), autre = inconnu.
    track_grip: u8,
    /// `mOptimalTemp` brut de chaque pneu (AVG, AVD, ARG, ARD).
    optimal_temp: [f32; 4],
    /// `mCompoundType` brut de chaque pneu (0 tendre, 1 medium, 2 dur, 3 pluie).
    compound_type: [u8; 4],
}

/// État de la mémoire native LMU pour le diagnostic (`LiveDiag.lmu_data`).
#[derive(Debug, Clone, Copy, PartialEq)]
enum LmuDataState {
    Absent,
    Ok,
    /// Région plus petite que la structure attendue : version non prise en charge.
    Size,
    /// Valeurs hors bornes : disposition déplacée par une mise à jour du jeu.
    Implausible,
}

impl LmuDataState {
    fn label(self) -> &'static str {
        match self {
            LmuDataState::Absent => "absent",
            LmuDataState::Ok => "ok",
            LmuDataState::Size => "size",
            LmuDataState::Implausible => "implausible",
        }
    }
}

/// Les valeurs lues ont-elles un sens ? Les offsets bruts de `LMU_Data` cassent
/// quand une mise à jour du jeu insère un champ : on lit alors des octets
/// voisins (TC à 200, énergie à 3 000 %…). Mieux vaut ne rien afficher.
fn lmu_plausible(e: &LmuElectronics) -> bool {
    let small = |v: u8| v <= 30;
    small(e.tc_max)
        && e.tc <= e.tc_max.max(1)
        && small(e.abs_max)
        && e.abs <= e.abs_max.max(1)
        && small(e.motor_map)
        && e.boost_state <= 3
        && (-0.01..=1.5).contains(&e.virtual_energy)
        && (-1.0..=105.0).contains(&e.state_of_charge)
        && (-0.01..=1.01).contains(&e.battery_charge)
        && e.delta_best.is_finite()
        && e.delta_best.abs() < 600.0
        && (e.track_limits_per_penalty as u32) <= 100
        && (e.track_limits_per_point as u32) <= 100
}

/// Lit les maps ABS/TC réelles du joueur depuis la mémoire native LMU (seulement
/// les octets utiles : en-tête du bloc télémétrie + bloc du joueur).
fn read_lmu_electronics(shm: &mut shm::ShmReader) -> (Option<LmuElectronics>, LmuDataState) {
    let Some(len) = shm.region_len(LMU_DATA_MAP) else {
        return (None, LmuDataState::Absent);
    };
    if len < LMU_DATA_SIZE {
        return (None, LmuDataState::Size);
    }
    let decode = |shm: &mut shm::ShmReader| -> Option<LmuElectronics> {
        let head = shm.read_range(LMU_DATA_MAP, LMU_TELEM_BASE, 4)?;
        let has = head[LMU_PLAYER_HAS_OFF - LMU_TELEM_BASE];
        if has == 0 {
            return None;
        }
        let idx = head[LMU_PLAYER_IDX_OFF - LMU_TELEM_BASE] as usize;
        if idx >= MAX_VEH {
            return None;
        }
        let veh_off = LMU_TELEMINFO_OFF + idx * LMU_VEH_STRIDE;
        let v = shm.read_range(LMU_DATA_MAP, veh_off, LMU_VEH_STRIDE)?;
        let scoring = shm.read_range(LMU_DATA_MAP, LMU_OFF_SESSION_LEFT, LMU_OFF_TL_PER_POINT + 1 - LMU_OFF_SESSION_LEFT)?;
        let at = |off: usize| scoring[off - LMU_OFF_SESSION_LEFT];
        let tl_pen: u8 = at(LMU_OFF_TL_PER_PENALTY);
        let tl_point: u8 = at(LMU_OFF_TL_PER_POINT);
        let fixed_setup: u8 = at(LMU_OFF_FIXED_SETUP);
        let track_grip: u8 = at(LMU_OFF_TRACK_GRIP);
        let session_left: f32 = unsafe { read_at(&scoring, LMU_OFF_SESSION_LEFT - LMU_OFF_SESSION_LEFT)? };
        let time_of_day: f32 = unsafe { read_at(&scoring, LMU_OFF_TIME_OF_DAY - LMU_OFF_SESSION_LEFT)? };
        Some(LmuElectronics {
            tc: unsafe { read_at(&v, LMU_OFF_TC)? },
            tc_max: unsafe { read_at(&v, LMU_OFF_TC_MAX)? },
            tc_slip: unsafe { read_at(&v, LMU_OFF_TC_SLIP)? },
            tc_slip_max: unsafe { read_at(&v, LMU_OFF_TC_SLIP_MAX)? },
            tc_cut: unsafe { read_at(&v, LMU_OFF_TC_CUT)? },
            tc_cut_max: unsafe { read_at(&v, LMU_OFF_TC_CUT_MAX)? },
            abs: unsafe { read_at(&v, LMU_OFF_ABS)? },
            abs_max: unsafe { read_at(&v, LMU_OFF_ABS_MAX)? },
            motor_map: unsafe { read_at(&v, LMU_OFF_MOTOR_MAP)? },
            virtual_energy: unsafe { read_at(&v, LMU_OFF_VIRTUAL_ENERGY)? },
            state_of_charge: unsafe { read_at(&v, LMU_OFF_SOC)? },
            regen: unsafe { read_at(&v, LMU_OFF_REGEN)? },
            battery_charge: unsafe { read_at::<f64>(&v, LMU_OFF_BATTERY)? as f32 },
            boost_state: unsafe { read_at(&v, LMU_OFF_BOOST_STATE)? },
            delta_best: unsafe { read_at::<f64>(&v, LMU_OFF_DELTA_BEST)? as f32 },
            lift_coast: unsafe { read_at(&v, LMU_OFF_LIFT_COAST)? },
            track_limits: unsafe { read_at(&v, LMU_OFF_TRACK_LIMITS)? },
            track_limits_per_penalty: tl_pen,
            track_limits_per_point: tl_point,
            gap_ahead: unsafe { read_at(&v, LMU_OFF_GAP_AHEAD)? },
            gap_behind: unsafe { read_at(&v, LMU_OFF_GAP_BEHIND)? },
            lap_invalidated: v[LMU_OFF_LAP_INVALIDATED],
            abs_active: v[LMU_OFF_ABS_ACTIVE],
            tc_active: v[LMU_OFF_TC_ACTIVE],
            motor_map_max: v[LMU_OFF_MOTOR_MAP_MAX],
            migration: v[LMU_OFF_MIGRATION],
            migration_max: v[LMU_OFF_MIGRATION_MAX],
            front_arb: v[LMU_OFF_FRONT_ARB],
            front_arb_max: v[LMU_OFF_FRONT_ARB_MAX],
            rear_arb: v[LMU_OFF_REAR_ARB],
            rear_arb_max: v[LMU_OFF_REAR_ARB_MAX],
            gap_place_ahead: unsafe { read_at(&v, LMU_OFF_GAP_PLACE_AHEAD)? },
            gap_place_behind: unsafe { read_at(&v, LMU_OFF_GAP_PLACE_BEHIND)? },
            vehicle_model: c_bytes(&v[LMU_OFF_VEHICLE_MODEL..LMU_OFF_VEHICLE_MODEL + 30]),
            vehicle_class: v[LMU_OFF_VEHICLE_CLASS],
            session_left,
            time_of_day,
            fixed_setup,
            track_grip,
            optimal_temp: std::array::from_fn(|i| {
                let off = LMU_OFF_WHEELS + i * LMU_WHEEL_STRIDE + LMU_WHEEL_OPTIMAL_TEMP;
                unsafe { read_at::<f32>(&v, off) }.unwrap_or(0.0)
            }),
            compound_type: std::array::from_fn(|i| {
                v.get(LMU_OFF_WHEELS + i * LMU_WHEEL_STRIDE + LMU_WHEEL_COMPOUND_TYPE).copied().unwrap_or(u8::MAX)
            }),
        })
    };
    match decode(shm) {
        Some(e) if lmu_plausible(&e) => (Some(e), LmuDataState::Ok),
        Some(_) => (None, LmuDataState::Implausible),
        None => (None, LmuDataState::Ok),
    }
}

/// Température optimale d'un pneu (°C) depuis `mOptimalTemp`. L'en-tête ne
/// donne pas d'unité : les autres températures de pneu y sont en kelvins, donc
/// une valeur au-dessus de 200 est convertie. Hors 30–200 °C : inconnue.
fn optimal_temp_c(raw: f32) -> Option<f32> {
    if !raw.is_finite() || raw <= 0.0 {
        return None;
    }
    let c = if raw > 200.0 { raw - 273.15 } else { raw };
    (30.0..=200.0).contains(&c).then_some(c)
}

/// Type de gomme d'un pneu (`mCompoundType`) : 0 tendre, 1 medium, 2 dur,
/// 3 pluie ; toute autre valeur est inconnue. Ne dépend pas de la langue du jeu,
/// contrairement au nom de la gomme.
fn compound_kind(raw: u8) -> Option<u8> {
    (raw <= 3).then_some(raw)
}

/// Écran du jeu lu dans `generic.appInfo.mOptionsLocation` : 0 interface,
/// 1 chargement, 2 moniteur, 3 en piste. Aucune requête au jeu.
fn read_lmu_screen(shm: &mut shm::ShmReader) -> Option<u8> {
    if shm.region_len(LMU_DATA_MAP).is_none_or(|l| l < LMU_DATA_SIZE) {
        return None;
    }
    let b = shm.read_range(LMU_DATA_MAP, LMU_OFF_OPTIONS_LOCATION, 1)?;
    (b[0] <= 3).then_some(b[0])
}

/// Écart lu en mémoire : fini et dans une plage plausible (s), sinon 0 (inconnu).
fn sane_gap(g: f32) -> f32 {
    if g.is_finite() && (0.0..36_000.0).contains(&g) { g } else { 0.0 }
}

/// Dossiers du jeu (`paths.userData`, `paths.stewardResults`) ; chaînes vides si
/// la mémoire est absente. Mémorise `userData` pour la détection du dossier LMU.
fn read_lmu_paths(shm: &mut shm::ShmReader) -> (String, String) {
    if shm.region_len(LMU_DATA_MAP).is_none_or(|l| l < LMU_DATA_SIZE) {
        return (String::new(), String::new());
    }
    let len = LMU_OFF_PATH_STEWARD + LMU_PATH_LEN - LMU_OFF_PATH_USER_DATA;
    let Some(b) = shm.read_range(LMU_DATA_MAP, LMU_OFF_PATH_USER_DATA, len) else {
        return (String::new(), String::new());
    };
    let user = c_bytes(&b[..LMU_PATH_LEN]);
    let off = LMU_OFF_PATH_STEWARD - LMU_OFF_PATH_USER_DATA;
    let steward = c_bytes(&b[off..off + LMU_PATH_LEN]);
    if !user.is_empty() {
        if let Ok(mut g) = LMU_USER_DATA_DIR.lock() {
            if g.as_deref() != Some(user.as_str()) {
                *g = Some(user.clone());
            }
        }
    }
    (user, steward)
}

/// Identifiant Steam de chaque voiture (`mID` → (SteamID, nom du pilote)) lu dans
/// `vehScoringInfo` de la mémoire native LMU. Sert à reconnaître un **relais** :
/// le jeu garde parfois le même `mDriverName` après un changement de pilote.
/// Le nom est rendu pour recouper avec le bloc rF2 (une entrée dont le nom ne
/// correspond pas est ignorée : offsets faux ⇒ aucune valeur, jamais une fausse).
fn read_lmu_steam_ids(shm: &mut shm::ShmReader) -> HashMap<i32, (u64, String)> {
    let mut out = HashMap::new();
    if shm.region_len(LMU_DATA_MAP).is_none_or(|l| l < LMU_DATA_SIZE) {
        return out;
    }
    let Some(nb) = shm.read_range(LMU_DATA_MAP, LMU_NUM_VEHICLES_OFF, 4) else { return out };
    let n = i32::from_le_bytes([nb[0], nb[1], nb[2], nb[3]]).clamp(0, LMU_VEH_SCORING_MAX as i32) as usize;
    if n == 0 {
        return out;
    }
    let Some(block) = shm.read_range(LMU_DATA_MAP, LMU_VEH_SCORING_OFF, n * LMU_VEH_SCORING_STRIDE) else {
        return out;
    };
    for chunk in block.chunks_exact(LMU_VEH_SCORING_STRIDE) {
        let id = i32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        let name = c_str(&chunk[LMU_VS_DRIVER_OFF..LMU_VS_DRIVER_OFF + 32]);
        let mut s = [0u8; 8];
        s.copy_from_slice(&chunk[LMU_VS_STEAM_OFF..LMU_VS_STEAM_OFF + 8]);
        let steam = u64::from_le_bytes(s);
        if steam != 0 {
            out.insert(id, (steam, name));
        }
    }
    out
}

/// Modèle de chaque voiture (`mID` → `mVehicleModel`) depuis le bloc télémétrie de la
/// mémoire native LMU (`LMUVehicleTelemetry`, une entrée par voiture). Un texte vide ou
/// sans aucune lettre (offset déplacé par une mise à jour du jeu) est ignoré.
fn vehicle_models_from(vehicles: &[u8]) -> HashMap<i32, String> {
    vehicles
        .chunks_exact(LMU_VEH_STRIDE)
        .filter_map(|v| {
            let id = i32::from_le_bytes([v[0], v[1], v[2], v[3]]);
            let model = c_bytes(&v[LMU_OFF_VEHICLE_MODEL..LMU_OFF_VEHICLE_MODEL + 30]);
            let readable = model.chars().all(|c| !c.is_control() && c != char::REPLACEMENT_CHARACTER)
                && model.chars().any(|c| c.is_alphabetic());
            readable.then_some((id, model))
        })
        .collect()
}

/// Le modèle ne change pas en roulant : relu toutes les 5 s seulement (jusqu'à 196 Ko).
const MODELS_REFRESH: Duration = Duration::from_secs(5);

#[derive(Default)]
struct VehicleModels {
    by_id: HashMap<i32, String>,
    read_at: Option<Instant>,
}

impl VehicleModels {
    fn refresh(&mut self, shm: &mut shm::ShmReader) {
        if self.read_at.is_some_and(|t| t.elapsed() < MODELS_REFRESH) {
            return;
        }
        self.read_at = Some(Instant::now());
        if shm.region_len(LMU_DATA_MAP).is_none_or(|l| l < LMU_DATA_SIZE) {
            self.by_id.clear();
            return;
        }
        let Some(head) = shm.read_range(LMU_DATA_MAP, LMU_TELEM_BASE, LMU_TELEMINFO_OFF - LMU_TELEM_BASE) else { return };
        let n = (head[0] as usize).min(LMU_VEH_SCORING_MAX);
        if n == 0 {
            self.by_id.clear();
            return;
        }
        if let Some(block) = shm.read_range(LMU_DATA_MAP, LMU_TELEMINFO_OFF, n * LMU_VEH_STRIDE) {
            self.by_id = vehicle_models_from(&block);
        }
    }
}

/// Taille du flux d'événements (`scoringStreamSize`, u64) : juste avant `vehScoringInfo`.
const LMU_STREAM_SIZE_OFF: usize = LMU_SCORING_BASE + 552;
/// Flux texte (64 Ko) : juste après `vehScoringInfo[104]`.
const LMU_STREAM_OFF: usize = LMU_VEH_SCORING_OFF + LMU_VEH_SCORING_MAX * LMU_VEH_SCORING_STRIDE;
const LMU_STREAM_MAX: usize = 65536;
/// Lignes gardées en mémoire pour ne rendre chaque événement qu'une fois.
const STREAM_SEEN_MAX: usize = 2048;
/// Lignes rendues au plus par trame (premier passage : seulement les dernières).
const STREAM_EMIT_MAX: usize = 64;

#[derive(Default)]
struct StreamState {
    last: Vec<u8>,
    seen: std::collections::VecDeque<String>,
    seen_set: std::collections::HashSet<String>,
    primed: bool,
}

/// Découpe le flux en lignes et rend celles jamais vues. Au premier passage, le
/// contenu déjà présent est seulement mémorisé (rien n'est annoncé du passé).
fn stream_new_lines(st: &mut StreamState, bytes: &[u8]) -> Vec<String> {
    if bytes == st.last.as_slice() {
        return Vec::new();
    }
    st.last = bytes.to_vec();
    let text = String::from_utf8_lossy(bytes);
    let mut out = Vec::new();
    for raw in text.split(|c: char| c == '\n' || c == '\r') {
        let line = raw.trim_matches(|c: char| c.is_whitespace() || c == '\0');
        if line.is_empty() || st.seen_set.contains(line) {
            continue;
        }
        st.seen_set.insert(line.to_string());
        st.seen.push_back(line.to_string());
        if st.seen.len() > STREAM_SEEN_MAX {
            if let Some(old) = st.seen.pop_front() {
                st.seen_set.remove(&old);
            }
        }
        if st.primed {
            out.push(line.to_string());
        }
    }
    st.primed = true;
    if out.len() > STREAM_EMIT_MAX {
        out.drain(..out.len() - STREAM_EMIT_MAX);
    }
    out
}

/// Nouvelles lignes du flux d'événements de `LMU_Data` (vide si la mémoire est absente).
fn read_lmu_stream(shm: &mut shm::ShmReader, st: &mut StreamState) -> Vec<String> {
    if shm.region_len(LMU_DATA_MAP).is_none_or(|l| l < LMU_DATA_SIZE) {
        return Vec::new();
    }
    let Some(sz) = shm.read_range(LMU_DATA_MAP, LMU_STREAM_SIZE_OFF, 8) else { return Vec::new() };
    let mut b = [0u8; 8];
    b.copy_from_slice(&sz[..8]);
    let n = u64::from_le_bytes(b) as usize;
    if n == 0 {
        // Flux vide : rien d'ancien à taire, la prochaine ligne sera annoncée.
        st.primed = true;
        return Vec::new();
    }
    if n > LMU_STREAM_MAX {
        return Vec::new();
    }
    let Some(bytes) = shm.read_range(LMU_DATA_MAP, LMU_STREAM_OFF, n) else { return Vec::new() };
    stream_new_lines(st, &bytes)
}

// ── Repli sur la mémoire native quand le plugin est absent ───────────────────
//
// Les structures de LMU sont **identiques** à celles du plugin pour tout ce que
// l'extraction lit : `ScoringInfoV01` (548 o) et `VehicleScoringInfoV01` (584 o)
// ont été recoupés voiture par voiture ; `TelemInfoV01` fait 1 888 o et ses
// champs propres à LMU tombent dans les 152 octets d'expansion de
// `VehicleTelemetry`. On reconstruit donc des tampons au format attendu par le
// reste du fichier, plutôt que de réécrire l'extraction.

/// Tampon « map Scoring » à partir du bloc natif : en-tête 12 o, info, voitures.
fn scoring_buffer_from(head: &[u8], vehicles: &[u8], n: usize) -> Option<Vec<u8>> {
    let info_len = size_of::<ScoringInfo>();
    let veh_len = size_of::<VehicleScoring>();
    if head.len() < info_len || n == 0 || vehicles.len() < n * veh_len {
        return None;
    }
    let mut buf = Vec::with_capacity(12 + info_len + n * veh_len);
    // begin == end != 0 : le tampon est « cohérent » pour `version_ok`.
    buf.extend_from_slice(&1i32.to_le_bytes());
    buf.extend_from_slice(&1i32.to_le_bytes());
    buf.extend_from_slice(&0i32.to_le_bytes());
    buf.extend_from_slice(&head[..info_len]);
    buf.extend_from_slice(&vehicles[..n * veh_len]);
    Some(buf)
}

/// Tampon « map Telemetry » à partir du bloc natif : en-tête 16 o puis voitures.
fn telemetry_buffer_from(vehicles: &[u8], n: usize) -> Option<Vec<u8>> {
    let veh_len = size_of::<VehicleTelemetry>();
    if n == 0 || vehicles.len() < n * veh_len {
        return None;
    }
    let mut buf = vec![0u8; 16];
    buf[0..4].copy_from_slice(&1i32.to_le_bytes());
    buf[4..8].copy_from_slice(&1i32.to_le_bytes());
    buf[12..16].copy_from_slice(&(n as i32).to_le_bytes());
    buf.extend_from_slice(&vehicles[..n * veh_len]);
    Some(buf)
}

fn native_scoring_buffer(shm: &mut shm::ShmReader) -> Option<Vec<u8>> {
    if shm.region_len(LMU_DATA_MAP)? < LMU_DATA_SIZE {
        return None;
    }
    let head = shm.read_range(LMU_DATA_MAP, LMU_SCORING_BASE, size_of::<ScoringInfo>())?;
    let n = i32::from_le_bytes(
        shm.read_range(LMU_DATA_MAP, LMU_NUM_VEHICLES_OFF, 4)?
            .try_into()
            .ok()?,
    )
    .clamp(0, LMU_VEH_SCORING_MAX as i32) as usize;
    if n == 0 {
        return None;
    }
    let vehicles = shm.read_range(LMU_DATA_MAP, LMU_VEH_SCORING_OFF, n * LMU_VEH_SCORING_STRIDE)?;
    scoring_buffer_from(&head, &vehicles, n)
}

fn native_telemetry_buffer(shm: &mut shm::ShmReader) -> Option<Vec<u8>> {
    if shm.region_len(LMU_DATA_MAP)? < LMU_DATA_SIZE {
        return None;
    }
    let head = shm.read_range(LMU_DATA_MAP, LMU_TELEM_BASE, LMU_TELEMINFO_OFF - LMU_TELEM_BASE)?;
    let n = (head[0] as usize).min(LMU_VEH_SCORING_MAX);
    if n == 0 {
        return None;
    }
    let vehicles = shm.read_range(LMU_DATA_MAP, LMU_TELEMINFO_OFF, n * LMU_VEH_STRIDE)?;
    telemetry_buffer_from(&vehicles, n)
}

/// Source forcée à la mémoire native (`LMU_LIVE_SOURCE=native`), pour essayer
/// le repli sans désinstaller le plugin.
fn wants_native_source(raw: Option<&str>) -> bool {
    matches!(raw, Some(v) if v.eq_ignore_ascii_case("native"))
}

static NATIVE_SOURCE_NOTED: AtomicBool = AtomicBool::new(false);

fn note_native_source() {
    if !NATIVE_SOURCE_NOTED.swap(true, Ordering::Relaxed) {
        crate::app_info!("[live] source: mémoire native LMU");
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// Structures de la mémoire partagée (transcription de rF2data.py, _pack_ = 4)
// ═══════════════════════════════════════════════════════════════════════════

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct Vec3 {
    x: f64,
    y: f64,
    z: f64,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct Wheel {
    m_suspension_deflection: f64,
    m_ride_height: f64,
    m_susp_force: f64,
    m_brake_temp: f64,
    m_brake_pressure: f64,
    m_rotation: f64,
    m_lateral_patch_vel: f64,
    m_longitudinal_patch_vel: f64,
    m_lateral_ground_vel: f64,
    m_longitudinal_ground_vel: f64,
    m_camber: f64,
    m_lateral_force: f64,
    m_longitudinal_force: f64,
    m_tire_load: f64,
    m_grip_fract: f64,
    m_pressure: f64,
    m_temperature: [f64; 3],
    m_wear: f64,
    m_terrain_name: [u8; 16],
    m_surface_type: u8,
    m_flat: u8,
    m_detached: u8,
    m_static_undeflected_radius: u8,
    m_vertical_tire_deflection: f64,
    m_wheel_y_location: f64,
    m_toe: f64,
    m_tire_carcass_temperature: f64,
    m_tire_inner_layer_temperature: [f64; 3],
    m_expansion: [u8; 24],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct VehicleTelemetry {
    m_id: i32,
    m_delta_time: f64,
    m_elapsed_time: f64,
    m_lap_number: i32,
    m_lap_start_et: f64,
    m_vehicle_name: [u8; 64],
    m_track_name: [u8; 64],
    m_pos: Vec3,
    m_local_vel: Vec3,
    m_local_accel: Vec3,
    m_ori: [Vec3; 3],
    m_local_rot: Vec3,
    m_local_rot_accel: Vec3,
    m_gear: i32,
    m_engine_rpm: f64,
    m_engine_water_temp: f64,
    m_engine_oil_temp: f64,
    m_clutch_rpm: f64,
    m_unfiltered_throttle: f64,
    m_unfiltered_brake: f64,
    m_unfiltered_steering: f64,
    m_unfiltered_clutch: f64,
    m_filtered_throttle: f64,
    m_filtered_brake: f64,
    m_filtered_steering: f64,
    m_filtered_clutch: f64,
    m_steering_shaft_torque: f64,
    m_front_3rd_deflection: f64,
    m_rear_3rd_deflection: f64,
    m_front_wing_height: f64,
    m_front_ride_height: f64,
    m_rear_ride_height: f64,
    m_drag: f64,
    m_front_downforce: f64,
    m_rear_downforce: f64,
    m_fuel: f64,
    m_engine_max_rpm: f64,
    m_scheduled_stops: u8,
    m_overheating: u8,
    m_detached: u8,
    m_headlights: u8,
    m_dent_severity: [u8; 8],
    m_last_impact_et: f64,
    m_last_impact_magnitude: f64,
    m_last_impact_pos: Vec3,
    m_engine_torque: f64,
    m_current_sector: i32,
    m_speed_limiter: u8,
    m_max_gears: u8,
    m_front_tire_compound_index: u8,
    m_rear_tire_compound_index: u8,
    m_fuel_capacity: f64,
    m_front_flap_activated: u8,
    m_rear_flap_activated: u8,
    m_rear_flap_legal_status: u8,
    m_ignition_starter: u8,
    m_front_tire_compound_name: [u8; 18],
    m_rear_tire_compound_name: [u8; 18],
    m_speed_limiter_available: u8,
    m_anti_stall_activated: u8,
    m_unused: [u8; 2],
    m_visual_steering_wheel_range: f32,
    m_rear_brake_bias: f64,
    m_turbo_boost_pressure: f64,
    m_physics_to_graphics_offset: [f32; 3],
    m_physical_steering_wheel_range: f32,
    m_expansion: [u8; 152],
    m_wheels: [Wheel; 4],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct ScoringInfo {
    m_track_name: [u8; 64],
    m_session: i32,
    m_current_et: f64,
    m_end_et: f64,
    m_max_laps: i32,
    m_lap_dist: f64,
    pointer1: [u8; 8],
    m_num_vehicles: i32,
    m_game_phase: u8,
    m_yellow_flag_state: u8,
    m_sector_flag: [u8; 3],
    m_start_light: u8,
    m_num_red_lights: u8,
    m_in_realtime: u8,
    m_player_name: [u8; 32],
    m_plr_file_name: [u8; 64],
    m_dark_cloud: f64,
    m_raining: f64,
    m_ambient_temp: f64,
    m_track_temp: f64,
    m_wind: Vec3,
    m_min_path_wetness: f64,
    m_max_path_wetness: f64,
    m_game_mode: u8,
    m_is_password_protected: u8,
    m_server_port: i16,
    m_server_public_ip: i32,
    m_max_players: i32,
    m_server_name: [u8; 32],
    m_start_et: f32,
    m_avg_path_wetness: f64,
    m_expansion: [u8; 200],
    pointer2: [u8; 8],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct VehicleScoring {
    m_id: i32,
    m_driver_name: [u8; 32],
    m_vehicle_name: [u8; 64],
    m_total_laps: i16,
    m_sector: u8,
    m_finish_status: u8,
    m_lap_dist: f64,
    m_path_lateral: f64,
    m_track_edge: f64,
    m_best_sector1: f64,
    m_best_sector2: f64,
    m_best_lap_time: f64,
    m_last_sector1: f64,
    m_last_sector2: f64,
    m_last_lap_time: f64,
    m_cur_sector1: f64,
    m_cur_sector2: f64,
    m_num_pitstops: i16,
    m_num_penalties: i16,
    m_is_player: u8,
    m_control: u8,
    m_in_pits: u8,
    m_place: u8,
    m_vehicle_class: [u8; 32],
    m_time_behind_next: f64,
    m_laps_behind_next: i32,
    m_time_behind_leader: f64,
    m_laps_behind_leader: i32,
    m_lap_start_et: f64,
    m_pos: Vec3,
    m_local_vel: Vec3,
    m_local_accel: Vec3,
    m_ori: [Vec3; 3],
    m_local_rot: Vec3,
    m_local_rot_accel: Vec3,
    m_headlights: u8,
    m_pit_state: u8,
    m_server_scored: u8,
    m_individual_phase: u8,
    m_qualification: i32,
    m_time_into_lap: f64,
    m_estimated_lap_time: f64,
    m_pit_group: [u8; 24],
    m_flag: u8,
    m_under_yellow: u8,
    m_count_lap_flag: u8,
    m_in_garage_stall: u8,
    m_upgrade_pack: [u8; 16],
    m_pit_lap_dist: f32,
    m_best_lap_sector1: f32,
    m_best_lap_sector2: f32,
    m_expansion: [u8; 48],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct PhysicsOptions {
    m_traction_control: u8,
    m_anti_lock_brakes: u8,
    m_stability_control: u8,
    m_auto_shift: u8,
    m_auto_clutch: u8,
    m_invulnerable: u8,
    m_opposite_lock: u8,
    m_steering_help: u8,
    m_braking_help: u8,
    m_spin_recovery: u8,
    m_auto_pit: u8,
    m_auto_lift: u8,
    m_auto_blip: u8,
    m_fuel_mult: u8,
    m_tire_mult: u8,
    m_mech_fail: u8,
    m_allow_pitcrew_push: u8,
    m_repeat_shifts: u8,
    m_hold_clutch: u8,
    m_auto_reverse: u8,
    m_alternate_neutral: u8,
    m_ai_control: u8,
    m_unused1: u8,
    m_unused2: u8,
    m_manual_shift_override_time: f32,
    m_auto_shift_override_time: f32,
    m_speed_sensitive_steering: f32,
    m_steer_ratio_speed: f32,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct TrackedDamage {
    m_max_impact_magnitude: f64,
    m_accumulated_impact_magnitude: f64,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct VehScoringCapture {
    m_id: i32,
    m_place: u8,
    m_is_player: u8,
    m_finish_status: u8,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct SessionTransitionCapture {
    m_game_phase: u8,
    m_session: i32,
    m_num_scoring_vehicles: i32,
    m_scoring_vehicles: [VehScoringCapture; MAX_VEH],
}

/// rF2Extended — défini jusqu'à `m_current_pit_speed_limit` (le reste inutile).
#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct Extended {
    m_version_update_begin: i32,
    m_version_update_end: i32,
    m_version: [u8; 12],
    is_64bit: u8,
    m_physics: PhysicsOptions,
    m_tracked_damages: [TrackedDamage; 512],
    m_in_realtime_fc: u8,
    m_multimedia_thread_started: u8,
    m_simulation_thread_started: u8,
    m_session_started: u8,
    m_ticks_session_started: f64,
    m_ticks_session_ended: f64,
    m_session_transition_capture: SessionTransitionCapture,
    m_displayed_message_update_capture: [u8; 128],
    m_direct_memory_access_enabled: u8,
    m_ticks_status_message_updated: f64,
    m_status_message: [u8; 128],
    m_ticks_last_history_message_updated: f64,
    m_last_history_message: [u8; 128],
    m_current_pit_speed_limit: f32,
}

// ── Règles de piste (zone « Rules » du plugin, format public rF2 3.8) ─────────
// Voiture de sécurité, tour de formation, ordre figé sous neutralisation : qui
// suivre, dans quelle colonne. Taille vérifiée par un test (45 272 octets).

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct TrackRulesAction {
    m_command: i32,
    m_id: i32,
    m_et: f64,
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct TrackRulesParticipant {
    m_id: i32,
    m_frozen_order: i16,
    m_place: i16,
    m_yellow_severity: f32,
    m_current_relative_distance: f64,
    m_relative_laps: i32,
    m_column_assignment: i32,
    m_position_assignment: i32,
    m_pits_open: u8,
    m_up_to_speed: u8,
    m_unused: [u8; 2],
    m_goal_relative_distance: f64,
    m_message: [u8; 96],
    m_expansion: [u8; 192],
}

#[repr(C, packed(4))]
#[derive(Clone, Copy)]
struct TrackRules {
    m_current_et: f64,
    m_stage: i32,
    m_pole_column: i32,
    m_num_actions: i32,
    pointer1: [u8; 8],
    m_num_participants: i32,
    m_yellow_flag_detected: u8,
    m_yellow_flag_laps_was_overridden: u8,
    m_safety_car_exists: u8,
    m_safety_car_active: u8,
    m_safety_car_laps: i32,
    m_safety_car_threshold: f32,
    m_safety_car_lap_dist: f64,
    m_safety_car_lap_dist_at_start: f32,
    m_pit_lane_start_dist: f32,
    m_teleport_lap_dist: f32,
    m_input_expansion: [u8; 256],
    m_yellow_flag_state: i8,
    m_yellow_flag_laps: i16,
    m_safety_car_instruction: i32,
    m_safety_car_speed: f32,
    m_safety_car_minimum_spacing: f32,
    m_safety_car_maximum_spacing: f32,
    m_minimum_column_spacing: f32,
    m_maximum_column_spacing: f32,
    m_minimum_speed: f32,
    m_maximum_speed: f32,
    m_message: [u8; 96],
    pointer2: [u8; 8],
    m_input_output_expansion: [u8; 256],
}

#[repr(C, packed(4))]
struct Rules {
    _begin: i32,
    _end: i32,
    _hint: i32,
    m_track_rules: TrackRules,
    m_actions: [TrackRulesAction; MAX_VEH],
    m_participants: [TrackRulesParticipant; MAX_VEH],
}

// Conteneurs (jamais instanciés — uniquement pour `offset_of!`).
#[repr(C, packed(4))]
struct Telemetry {
    _begin: i32,
    _end: i32,
    _hint: i32,
    _num: i32,
    m_vehicles: [VehicleTelemetry; MAX_VEH],
}
#[repr(C, packed(4))]
struct Scoring {
    _begin: i32,
    _end: i32,
    _hint: i32,
    m_scoring_info: ScoringInfo,
    m_vehicles: [VehicleScoring; MAX_VEH],
}

// ═══════════════════════════════════════════════════════════════════════════
// Types sérialisés vers le frontend
// ═══════════════════════════════════════════════════════════════════════════

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveWheel {
    pub temp: f32,        // carcasse °C
    pub temp3: [f32; 3],  // gauche / centre / droite °C
    pub inner_temp: f32,  // couche interne °C (moyenne)
    pub wear: f32,        // % gomme restante
    pub brake_temp: f32,  // °C (-1 si non significatif à l'arrêt)
    pub pressure: f32,    // kPa
    pub camber: f32,      // degrés
    pub grip_fract: f32,
    pub surface: u8,      // 0 sec … 6 spécial
    pub flat: bool,
    pub detached: bool,
    /// Vitesse angulaire de la roue (rad/s, signée — négatif en marche avant
    /// selon la convention rF2). ~0 avec de la vitesse sol = blocage.
    pub rotation: f32,
    /// Vitesse latérale du patch de contact (m/s) — dérive/glisse latérale.
    pub lat_patch_vel: f32,
    /// Vitesse longitudinale du patch de contact (m/s). L'écart avec la
    /// vitesse sol donne le glissement long. (blocage/patinage réels — les
    /// champs `tc_*`/`abs` d'Extended ne sont que des réglages de map).
    pub long_patch_vel: f32,
    /// **Glissement longitudinal** (fraction, borné ±1) : `(patch − sol) / sol`.
    ///
    /// `> 0` = la roue tourne plus vite que le sol (**patinage**) ;
    /// `< 0` = elle tourne moins vite (**blocage**) ; `~0` = roulement propre.
    /// Diviser par la vitesse sol **signée** rend le résultat indépendant de la
    /// convention de signe de rF2. `0` sous 1 m/s (à l'arrêt, le rapport n'a pas
    /// de sens). C'est la mesure que le coach utilise pour ses verdicts
    /// blocage/patinage, à la place des anciens proxys basés sur l'accélération
    /// longitudinale, qui confondaient un virage rapide avec du patinage.
    pub slip_ratio: f32,
    /// **Angle de dérive** de la roue (degrés, valeur absolue) :
    /// `atan(|vitesse latérale sol| / |vitesse longitudinale sol|)`. Comparé
    /// entre l'avant et l'arrière, il dit l'équilibre réel de la voiture
    /// (avant qui glisse plus = sous-virage). `0` sous 5 m/s.
    #[serde(default)]
    pub slip_angle: f32,
    /// Hauteur de caisse à la roue (m). Sert au talonnage (mesures châssis).
    #[serde(default)]
    pub ride_height: f32,
    /// Débattement de suspension (m). Sert aux coups sur vibreurs et bosses.
    #[serde(default)]
    pub susp_deflection: f32,
    /// Charge verticale du pneu (N). Sert au transfert de charge du bilan au box.
    #[serde(default)]
    pub load: f32,
    /// Température optimale du pneu monté (°C), donnée par le jeu (mémoire
    /// native) ; `None` si absente ou implausible.
    #[serde(default)]
    pub optimal_temp: Option<f32>,
    /// Type de gomme du pneu monté (0 tendre, 1 medium, 2 dur, 3 pluie), lu
    /// dans la mémoire native ; `None` si absente ou inconnue.
    #[serde(default)]
    pub compound_type: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveTelemetry {
    pub gear: i32,
    pub max_gears: i32,
    pub rpm: f32,
    pub max_rpm: f32,
    pub speed_kmh: f32,
    /// Distance parcourue sur le tour courant (m) — `mLapDist` du scoring joueur.
    /// Sert à aligner deux tours par position (delta live par virage).
    pub lap_dist: f32,
    /// Distance estimée par dead-reckoning (m) : `lap_dist` extrapolé entre deux
    /// rafraîchissements du scoring (~5 Hz) via l'horodatage télémétrie. Précision
    /// ~±1 m contre ~±17 m à 300 km/h pour `lap_dist` brut. À privilégier pour
    /// toute mesure par position (coach par virage).
    pub lap_dist_est: f32,
    pub throttle: f32,
    pub brake: f32,
    pub steering: f32,
    pub clutch: f32,
    pub fuel: f32,
    pub fuel_capacity: f32,
    pub fuel_consumption: f32,
    pub fuel_laps_remaining: f32,
    pub water_temp: f32,
    pub oil_temp: f32,
    pub engine_torque: f32,
    pub turbo_boost: f32,
    pub rear_brake_bias: f32,
    pub speed_limiter: bool,
    pub headlights: bool,
    pub overheating: bool,
    pub anti_stall: bool,
    pub front_flap: bool,
    pub rear_flap: bool,
    pub front_compound: String,
    pub rear_compound: String,
    pub g_long: f32,
    pub g_lat: f32,
    pub g_vert: f32,
    pub last_impact_magnitude: f32,
    pub damage_total: f32,
    pub damage_zones: [u8; 8],
    /// Élément de carrosserie détaché, hors roues (`mDetached`).
    pub part_detached: bool,
    pub wheels: [LiveWheel; 4],
    /// Vitesse de lacet (rad/s, valeur absolue) : rotation de la voiture sur
    /// elle-même. Comparée au braquage, elle dit l'équilibre (mesures châssis).
    #[serde(default)]
    pub yaw_rate: f32,
    /// Dérive de la caisse (degrés, valeur absolue) : angle entre le cap et la
    /// trajectoire. `0` sous 5 m/s.
    #[serde(default)]
    pub body_slip: f32,
    /// Hauteur de caisse avant / arrière (m).
    #[serde(default)]
    pub front_ride_height: f32,
    #[serde(default)]
    pub rear_ride_height: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LivePlayer {
    pub driver: String,
    pub vehicle: String,
    pub position: u8,
    pub last_lap_time: f32,
    pub best_lap_time: f32,
    /// Temps écoulé sur le tour en cours (rF2 `mTimeIntoLap`). 0 si non en piste.
    pub current_lap_time: f32,
    pub last_sectors: [f32; 3],
    pub best_sectors: [f32; 3],
    pub lap_delta: f32,
    pub total_laps: i32,
    pub num_pitstops: i32,
    pub num_penalties: i32,
    pub pit_state: u8,
    pub flag: u8,
    pub finish_status: u8,
    /// rF2 `mCountLapFlag` : 0 tour ni chrono comptés, 1 tour compté sans chrono,
    /// 2 tour et chrono comptés. Passe sous 2 quand le tour en cours est annulé.
    #[serde(default)]
    pub count_lap_flag: u8,
    /// rF2 `mPitLapDist` : emplacement du stand du joueur (m sur le tour, 0 inconnu).
    #[serde(default)]
    pub pit_lap_dist: f32,
    /// Secteurs 1 et 2 déjà bouclés dans le tour en cours (s) ; 0 = pas encore.
    #[serde(default)]
    pub cur_sectors: [f32; 2],
}

/// Secteurs 1 et 2 du tour en cours d'après rF2 : `mCurSector2` cumule le secteur 1, et
/// `mSector` vaut 1, 2 puis 0 (secteur 3). Une valeur restée du tour d'avant est ignorée.
fn current_sectors(sector: u8, cur1: f64, cur2: f64) -> [f32; 2] {
    let s1 = if sector != 1 && cur1 > 0.0 { cur1 } else { 0.0 };
    let s2 = if sector == 0 && s1 > 0.0 && cur2 > s1 { cur2 - s1 } else { 0.0 };
    [s1 as f32, s2 as f32]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveStanding {
    pub position: u8,
    pub class_position: u8,
    pub driver: String,
    pub vehicle_name: String,
    pub vehicle_class: String,
    pub last_lap_time: f32,
    pub best_lap_time: f32,
    pub time_behind_leader: f32,
    pub laps_behind_leader: i32,
    pub time_behind_next: f32,
    pub is_player: bool,
    pub in_pits: bool,
    /// Voiture garée dans son box du garage (`mInGarageStall`) : hors piste, même si
    /// `in_pits` (voie des stands) est faux. Les alertes de trafic doivent l'ignorer.
    pub in_garage: bool,
    pub current_sector: u8,
    pub last_s1: f32,
    pub last_s2: f32,
    pub last_s3: f32,
    pub is_class_best_lap: bool,
    pub is_class_best_s1: bool,
    pub is_class_best_s2: bool,
    pub is_class_best_s3: bool,
    pub total_laps: i32,
    pub num_pitstops: i32,
    pub num_penalties: i32,
    pub pos_x: f64,
    pub pos_z: f64,
    pub finish_status: u8,
    /// Distance parcourue sur le tour courant (m, `mLapDist`) — position sur la
    /// piste, indépendante de l'ordre de course : sert au trafic (qui est
    /// physiquement devant / derrière le joueur, retardataires compris).
    pub lap_dist: f32,
    /// Écart latéral à la trajectoire « centre » approximative du jeu (m, `mPathLateral`).
    pub path_lateral: f32,
    /// Bord de piste du même côté que la voiture, mesuré depuis ce centre (m,
    /// `mTrackEdge`). |path_lateral| > |track_edge| : la voiture est hors de la piste.
    pub track_edge: f32,
    /// État de stand (`mPitState`) : 0 aucun, 1 demande, 2 entrée, 3 arrêt,
    /// 4 sortie. L'état 1 n'est qu'une demande, pas toujours suivie d'effet.
    #[serde(default)]
    pub pit_state: u8,
    /// Identifiant stable de la voiture (`mID`) : sélection sur la carte.
    #[serde(default)]
    pub id: i32,
    /// Derniers temps des mini-secteurs (s, 0 = inconnu), cf. `minisectors.rs`.
    #[serde(default)]
    pub mini: Vec<f32>,
    /// Frein / gaz de la voiture (télémétrie du jeu, 0–1), absents si le jeu ne les
    /// remplit pas pour cette voiture (adversaires en ligne selon le serveur).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brake: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub throttle: Option<f32>,
    /// SteamID du pilote au volant (mémoire native LMU, en texte : u64 hors de
    /// portée des nombres JS) ; "" si inconnu. Change lors d'un relais.
    #[serde(default)]
    pub steam_id: String,
    /// Qui conduit (rF2 `mControl`) : -1 personne, 0 joueur local, 1 IA locale,
    /// 2 distant (coéquipier en relais), 3 replay.
    #[serde(default)]
    pub control: i8,
    /// Gommes avant / arrière montées (télémétrie du jeu, nom du composé) ; ""
    /// si le jeu ne les donne pas pour cette voiture.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub front_compound: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub rear_compound: String,
    /// Modèle de la voiture (`mVehicleModel` de la mémoire native) ; "" si le jeu ne le
    /// donne pas. `vehicle_name` est un nom d'équipe : il ne dit pas la marque.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub vehicle_model: String,
}

/// Emplacement de la zone des stands lu dans le jeu (type `watch/trackmap`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PitSpot {
    pub kind: i64,
    pub x: f64,
    pub z: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LiveSession {
    pub track: String,
    pub session: i32,
    pub session_time: f64,
    /// Fin de session (mEndET) : > 0 pour les courses au temps (endurance). */
    pub end_et: f64,
    pub max_laps: i32,
    pub num_vehicles: i32,
    /// Longueur du tour (m, `ScoringInfo.mLapDist`) — 0 si inconnue.
    pub track_length: f64,
    /// Phase de jeu (`mGamePhase` : 3 = tour de formation, 5 = vert…).
    pub game_phase: u8,
    /// Mode de jeu (`mGameMode` rF2 : 0 = hors ligne, 1 = serveur, 2 = client,
    /// 3 = serveur et client). Sert au profil d'annonces « Auto » (partie en ligne).
    #[serde(default)]
    pub game_mode: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveWeather {
    pub air_temp: f32,
    pub track_temp: f32,
    pub wind_speed: f32,
    /// Cap du vent en degrés (0-360, repère monde `atan2(x, z)`). Permet de
    /// distinguer vent de face/dos selon l'orientation d'un virage (coach).
    pub wind_dir_deg: f32,
    pub rain: f32,
    /// Humidité moyenne de la trajectoire (0-1, `mAvgPathWetness`). Piste
    /// évolutive : sert d'inhibiteur de diagnostic et de critère de péremption
    /// de référence.
    pub path_wetness_avg: f32,
    /// Humidité max de la trajectoire (0-1, `mMaxPathWetness`).
    pub path_wetness_max: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveFlags {
    pub game_phase: u8,
    pub yellow_flag_state: u8,
    pub sector_flags: [u8; 3],
    /// Feux de départ (`mStartLight`) : nombre de feux rouges allumés pendant la
    /// procédure de départ, et total (`mNumRedLights`). 0 / 0 hors départ.
    #[serde(default)]
    pub start_light: u8,
    #[serde(default)]
    pub num_red_lights: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveExtended {
    pub tc: u8,
    pub abs: u8,
    pub tc_max: u8,
    pub abs_max: u8,
    pub tc_slip: u8,
    pub tc_slip_max: u8,
    pub tc_cut: u8,
    pub tc_cut_max: u8,
    pub motor_map: u8,
    pub virtual_energy: f32,
    pub state_of_charge: f32,
    pub regen: f32,
    pub battery_charge: f32,
    pub boost_state: u8,
    pub lift_coast: u8,
    pub track_limits: u8,
    pub track_limits_per_penalty: u8,
    /// Pas par point du jeu (`mTrackLimitsStepsPerPoint`) : points = pas ÷ ce
    /// facteur. 0 = inconnu (on retombe alors sur les pas bruts).
    #[serde(default)]
    pub track_limits_per_point: u8,
    /// Écarts (s, positifs) à la voiture la plus proche **en piste**, toutes classes ;
    /// 0 = personne ou inconnu.
    pub gap_ahead: f32,
    pub gap_behind: f32,
    /// Le jeu a annulé le tour en cours (`mLapInvalidated`).
    #[serde(default)]
    pub lap_invalidated: bool,
    /// L'ABS / le TC intervient en ce moment (`mABSActive` / `mTCActive`).
    #[serde(default)]
    pub abs_active: bool,
    #[serde(default)]
    pub tc_active: bool,
    /// Nombre de cartographies moteur (`mMotorMapMax`) ; 0 = inconnu.
    #[serde(default)]
    pub motor_map_max: u8,
    /// Crans réglés au volant : migration de freinage et barres antiroulis
    /// (valeur / max ; 0/0 = non réglable sur cette voiture ou illisible).
    #[serde(default)]
    pub migration: u8,
    #[serde(default)]
    pub migration_max: u8,
    #[serde(default)]
    pub front_arb: u8,
    #[serde(default)]
    pub front_arb_max: u8,
    #[serde(default)]
    pub rear_arb: u8,
    #[serde(default)]
    pub rear_arb_max: u8,
    /// Écarts à la place devant / derrière **au classement** (`mTimeGapPlace*`),
    /// à distinguer de `gap_ahead`/`gap_behind` (voiture devant/derrière en piste).
    #[serde(default)]
    pub gap_place_ahead: f32,
    #[serde(default)]
    pub gap_place_behind: f32,
    /// Modèle de la voiture du joueur (`mVehicleModel`, ex. « Porsche 963 »).
    #[serde(default)]
    pub vehicle_model: String,
    /// Classe donnée par le jeu (`mVehicleClass`) : Hypercar, LMP2_ELMS, LMP2,
    /// LMP3, GTE, GT3, Innovative, PaceCar ; `None` si inconnue.
    #[serde(default)]
    pub vehicle_class: Option<String>,
    /// Temps de séance restant selon le jeu (`mSessionTimeRemaining`, s) ; 0 = inconnu.
    #[serde(default)]
    pub session_time_left: f32,
    /// Heure du jour en piste (`mTimeOfDay`, brute).
    #[serde(default)]
    pub time_of_day: f32,
    /// Dossier des résultats des commissaires (`paths.stewardResults`) ; vide si inconnu.
    #[serde(default)]
    pub steward_results_dir: String,
    /// Setup imposé par le serveur (`mIsFixedSetup`) : `None` si l'octet est
    /// illisible ou hors de 0/1 (jamais deviné).
    #[serde(default)]
    pub fixed_setup: Option<bool>,
    /// Niveau de gomme de la piste (`mTrackGripLevel`) : 0 vert, 1 bas, 2 moyen,
    /// 3 haut, 4 saturé ; `None` si illisible ou hors bornes (jamais deviné).
    #[serde(default)]
    pub track_grip_level: Option<u8>,
    pub stability_control: u8,
    pub auto_shift: u8,
    pub auto_clutch: u8,
    pub fuel_mult: u8,
    pub tire_mult: u8,
    pub pit_speed_limit: f32,
    pub status_message: String,
    pub damage_max_impact: f32,
    pub damage_accum_impact: f32,
    /// Build du jeu (`Extended.mVersion`, ex. "1.2.3.4"). Sert de critère de
    /// péremption des références du coach (un patch change la physique).
    pub game_version: String,
    /// Dernier message du centre de messages du jeu (`mLastHistoryMessage`) :
    /// type et cause des pénalités, « Wrong Way », phares obligatoires,
    /// avertissement drapeau bleu… Textes anglais du jeu, lus côté front.
    #[serde(default)]
    pub history_message: String,
    /// Horodatage (ticks) de sa dernière mise à jour : un même texte répété par
    /// le jeu change d'horodatage, c'est donc un nouvel évènement.
    #[serde(default)]
    pub history_ticks: f64,
}

/// Voiture du règlement de piste (ordre figé) — seulement hors course normale.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRulesParticipant {
    /// Identifiant de la voiture (`mID`, comme `LiveStanding.id`).
    pub id: i32,
    pub place: i16,
    /// Tours d'écart avec la voiture de sécurité.
    pub relative_laps: i32,
    /// Colonne attribuée (numérotation LMU : 0 gauche, 1 milieu, 2 droite,
    /// 3 invalide, 4 libre, 5 en attente).
    pub column: i32,
    /// Place attribuée (0 = tête) dans la colonne, ou dans la file unique.
    pub position_assignment: i32,
    pub pits_open: bool,
}

/// Règlement de piste en cours (zone « Rules » du plugin).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRules {
    /// 0 formation (init), 1 formation, 2 course normale, 3 neutralisation
    /// (init), 4 neutralisation.
    pub stage: i32,
    pub pole_column: i32,
    pub safety_car_exists: bool,
    pub safety_car_active: bool,
    pub safety_car_laps: i32,
    /// Distance-tour de la voiture de sécurité (m).
    pub safety_car_lap_dist: f64,
    /// Vitesse de la voiture de sécurité (m/s).
    pub safety_car_speed: f32,
    pub pit_lane_start_dist: f32,
    pub yellow_flag_state: i8,
    pub yellow_flag_laps: i16,
    /// Message global du règlement (texte du jeu).
    pub message: String,
    /// Message du règlement adressé au joueur.
    pub player_message: String,
    /// Ordre figé : toutes les voitures, vide en course normale.
    pub participants: Vec<LiveRulesParticipant>,
}

/// État des sources de données (diagnostic affiché sur la page Live).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LiveDiag {
    /// Mémoire native LMU : « ok », « absent », « size » (taille inattendue :
    /// version du jeu non prise en charge) ou « implausible » (valeurs hors
    /// bornes : disposition changée par une mise à jour).
    pub lmu_data: String,
    /// Zone « Rules » du plugin lue (voiture de sécurité, ordre figé).
    pub rules: bool,
    /// Source réellement utilisée : « plugin » ou « native » (repli sans plugin).
    #[serde(default)]
    pub source: String,
    /// Données venant d'une capture rejouée, pas du jeu.
    pub replay: bool,
    /// Capture brute en cours d'enregistrement.
    pub recording: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackBounds {
    pub min_x: f64,
    pub max_x: f64,
    pub min_z: f64,
    pub max_z: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveData {
    pub connected: bool,
    /// Session en cours mais figée (jeu en pause, ou session quittée). */
    pub paused: bool,
    pub telemetry: Option<LiveTelemetry>,
    pub player: Option<LivePlayer>,
    pub session: Option<LiveSession>,
    pub standings: Vec<LiveStanding>,
    pub weather: Option<LiveWeather>,
    pub flags: Option<LiveFlags>,
    pub extended: Option<LiveExtended>,
    pub track_layout: Option<TrackBounds>,
    pub track_points: Vec<[f64; 2]>,
    /// Distance-tour (m) du centre de chaque `track_points[i]` (buckets 20 m).
    /// Permet d'associer une position de virage (lap_dist) à un point (x,z) —
    /// heatmap des pertes par virage sur le tracé.
    pub track_dists: Vec<f64>,
    /// Spotter de proximité : voitures à moins de 30 m, dans le repère du
    /// joueur (cf. `compute_nearby`). Triées par distance croissante.
    #[serde(default)]
    pub nearby: Vec<NearbyCar>,
    /// Signes des axes avant/droite auto-calibrés (cf. `SpotterCalib`). Tant que
    /// `false`, `nearby` repose sur des signes provisoires : ne pas annoncer
    /// gauche/droite côté frontend.
    #[serde(default)]
    pub spotter_calibrated: bool,
    /// Voitures qui arrivent par derrière (jusqu'à `APPROACH_RANGE_M`), plus rapides
    /// que le joueur, dans son repère : côté et délai du dépassement (cf.
    /// `compute_approaching`). Triées de la plus proche à la plus lointaine.
    #[serde(default)]
    pub approaching: Vec<ApproachCar>,
    /// Nouvelles lignes du flux d'événements du jeu (`LMU_Data`, scoring stream) :
    /// `<Incident …>`, `<Penalty …>`, `<DriverChange …>`, `<TrackLimits …>`,
    /// `<Sector …>`… Chaque ligne n'est rendue qu'une fois ; analysées côté interface.
    #[serde(default)]
    pub game_events: Vec<String>,
    /// Voie des stands (x/z) fournie par le jeu (`watch/trackmap`), vide sinon.
    pub pit_lane_points: Vec<[f64; 2]>,
    /// Emplacements de la zone des stands (jeu), vide sinon.
    #[serde(default)]
    pub pit_spots: Vec<PitSpot>,
    /// Longueur d'un mini-secteur (m), 0 si inconnue.
    #[serde(default)]
    pub mini_zone_len: f64,
    /// Fins de S1 et de S2 (distance-tour, m), mesurées aux changements de
    /// secteur des voitures et conservées par circuit. 0, 1 ou 2 valeurs.
    pub sector_dists: Vec<f64>,
    /// Le tracé a été complété / corrigé avec celui du jeu.
    pub track_from_game: bool,
    /// Dernier instantané du pont REST du jeu (`lmu_rest.rs`), copié sans
    /// attendre le réseau. `None` hors flux live.
    #[serde(default, skip_deserializing)]
    pub rest: Option<lmu_rest::LmuRestLive>,
    /// Règlement de piste (voiture de sécurité, ordre figé), si le plugin le publie.
    #[serde(default)]
    pub rules: Option<LiveRules>,
    /// État des sources de données.
    #[serde(default)]
    pub diag: LiveDiag,
    /// Voiture du joueur dans son box de garage (`mInGarageStall`). Sert à
    /// suspendre le pont REST hors piste (`set_player_spot`) et au masquage
    /// automatique des overlays (« Masquer hors piste »).
    #[serde(default)]
    pub player_in_garage_stall: bool,
    /// Un replay du jeu est à l'écran : la séance montrée est **rejouée**. Les
    /// données restent émises (régie de replay) mais sont marquées figées
    /// (`paused`) : ingénieur, spotter et relevés de séance se taisent.
    #[serde(default)]
    pub game_replay: bool,
    /// Écran du jeu lu en mémoire native (0 interface, 1 chargement, 2 moniteur,
    /// 3 en piste) ; `None` si la mémoire native est absente.
    #[serde(default)]
    pub game_screen: Option<u8>,
}

impl Default for LiveData {
    fn default() -> Self {
        LiveData {
            connected: false,
            paused: false,
            telemetry: None,
            player: None,
            session: None,
            standings: Vec::new(),
            weather: None,
            flags: None,
            extended: None,
            track_layout: None,
            track_points: Vec::new(),
            track_dists: Vec::new(),
            nearby: Vec::new(),
            spotter_calibrated: false,
            approaching: Vec::new(),
            game_events: Vec::new(),
            pit_lane_points: Vec::new(),
            pit_spots: Vec::new(),
            mini_zone_len: 0.0,
            sector_dists: Vec::new(),
            track_from_game: false,
            rest: None,
            rules: None,
            diag: LiveDiag::default(),
            player_in_garage_stall: false,
            game_replay: false,
            game_screen: None,
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// Spotter de proximité (voiture à gauche / à droite / trois de front)
// ═══════════════════════════════════════════════════════════════════════════
//
// Toutes les voitures sont dans `Telemetry.m_vehicles` (rafraîchi à chaque
// frame, contrairement au scoring ~5 Hz). On exprime la position de chacune
// dans le repère local du joueur via sa matrice d'orientation `m_ori`.
//
// Doc rF2 : `m_ori[i]` = i-ème LIGNE de la matrice ; composante monde i d'un
// vecteur local = dot(m_ori[i], local). Le passage monde → local est donc la
// transposée : local_j = Σ_i m_ori[i][j] · monde_i.
//
// Les SENS des axes locaux (x = gauche ou droite ? z = avant ou arrière ?) sont
// incertains selon les sources : plutôt que de les coder en dur, on les
// auto-calibre en roulant (cf. `SpotterCalib`).

/// Voiture proche, exprimée dans le repère du joueur.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NearbyCar {
    /// Décalage latéral (m) : + = à droite du joueur.
    pub lat: f32,
    /// Décalage longitudinal (m) : + = devant le joueur.
    pub lon: f32,
    /// Écart de vitesse (m/s) : `|v_autre| − |v_joueur|`, + = plus rapide.
    pub dv: f32,
    /// Identifiant de la voiture (`mID`), pour retrouver sa classe (longueur) dans le
    /// classement. Absent des captures anciennes : -1.
    #[serde(default = "no_id")]
    pub id: i32,
}

fn no_id() -> i32 {
    -1
}

/// Voiture qui arrive par derrière, dans le repère du joueur, avec son identifiant
/// (`mID`) pour retrouver sa classe dans le classement.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApproachCar {
    pub id: i32,
    /// Décalage latéral (m) : + = à droite du joueur.
    pub lat: f32,
    /// Décalage longitudinal (m) : négatif = derrière.
    pub lon: f32,
    /// Écart de vitesse (m/s), + = plus rapide que le joueur.
    pub dv: f32,
}

/// Portée du regard en arrière pour les voitures qui arrivent (m).
const APPROACH_RANGE_M: f64 = 150.0;
/// Écart de vitesse minimal pour qu'une voiture « arrive » (m/s).
const APPROACH_MIN_DV: f64 = 2.0;

/// Voitures derrière le joueur (jusqu'à `APPROACH_RANGE_M`) qui vont plus vite que
/// lui, dans son repère. Même filtrage vertical que le spotter.
/// Pas entre deux points de la trajectoire du joueur (m).
const TRAIL_STEP_M: f64 = 2.0;
/// Points gardés : `APPROACH_RANGE_M` couvert avec de la marge.
const TRAIL_MAX: usize = 120;
/// Saut au-delà duquel la trajectoire repart de zéro (téléportation, retour au stand).
const TRAIL_JUMP_M: f64 = 50.0;
/// Distance maximale entre une voiture et le point de trajectoire qui sert de repère (m).
const TRAIL_MATCH_M: f64 = 15.0;
/// Sans repère de trajectoire, le côté n'est pris dans l'axe actuel du joueur
/// qu'à cette distance (m) : plus loin, la courbure du virage le fausse.
const SIDE_DIRECT_M: f64 = 25.0;

fn dist2(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
}

/// Ajoute la position du joueur à sa trajectoire, tous les `TRAIL_STEP_M`.
fn push_trail(trail: &mut VecDeque<CarSample>, me: CarSample) {
    match trail.back() {
        Some(last) if dist2(last.pos, me.pos) > TRAIL_JUMP_M * TRAIL_JUMP_M => {
            trail.clear();
            trail.push_back(me);
        }
        Some(last) if dist2(last.pos, me.pos) < TRAIL_STEP_M * TRAIL_STEP_M => {}
        _ => trail.push_back(me),
    }
    while trail.len() > TRAIL_MAX {
        trail.pop_front();
    }
}

/// Décalage latéral (m, + = droite) d'une voiture qui arrive par rapport à la ligne
/// suivie par le joueur à l'endroit où elle se trouve : dans un virage, l'axe
/// actuel du joueur décale à tort de plusieurs mètres une voiture qui roule dans
/// ses traces (faux « par la droite »). Sans point de trajectoire proche, l'axe
/// actuel ne sert que de près ; sinon 0 (côté inconnu).
fn approach_lat(player: &CarSample, car: [f64; 3], trail: &VecDeque<CarSample>, right_sign: f64, lon: f64) -> f64 {
    let best = trail
        .iter()
        .map(|p| (dist2(p.pos, car), p))
        .min_by(|a, b| a.0.total_cmp(&b.0));
    if let Some((d2, p)) = best {
        if d2 <= TRAIL_MATCH_M * TRAIL_MATCH_M {
            let d = [car[0] - p.pos[0], car[1] - p.pos[1], car[2] - p.pos[2]];
            return to_local(&p.ori, d).0 * right_sign;
        }
    }
    let d = [car[0] - player.pos[0], car[1] - player.pos[1], car[2] - player.pos[2]];
    let raw = to_local(&player.ori, d).0 * right_sign;
    // De près, l'axe actuel suffit ; loin de l'axe, la voiture est sur une autre portion
    // du circuit (gardée telle quelle pour que le filtre côté app l'écarte).
    if lon.abs() <= SIDE_DIRECT_M || raw.abs() > 10.0 {
        raw
    } else {
        0.0
    }
}

fn compute_approaching(
    player: &CarSample,
    others: &[(i32, CarSample)],
    trail: &VecDeque<CarSample>,
    forward_sign: f64,
    right_sign: f64,
) -> Vec<ApproachCar> {
    let mut out: Vec<ApproachCar> = Vec::new();
    for (id, o) in others {
        let d = [
            o.pos[0] - player.pos[0],
            o.pos[1] - player.pos[1],
            o.pos[2] - player.pos[2],
        ];
        if d[1].abs() > SPOTTER_MAX_DY_M {
            continue;
        }
        let (_, z) = to_local(&player.ori, d);
        let lon = z * forward_sign;
        let dv = o.speed - player.speed;
        if !lon.is_finite() || lon >= 0.0 || lon < -APPROACH_RANGE_M || dv < APPROACH_MIN_DV {
            continue;
        }
        let lat = approach_lat(player, o.pos, trail, right_sign, lon);
        out.push(ApproachCar { id: *id, lat: lat as f32, lon: lon as f32, dv: dv as f32 });
    }
    out.sort_by(|a, b| b.lon.total_cmp(&a.lon));
    out
}

/// Rayon de détection du spotter (m, distance dans le plan local x/z).
const SPOTTER_RANGE_M: f64 = 30.0;
/// Dénivelé monde au-delà duquel une voiture est ignorée (pont, passage dessous).
const SPOTTER_MAX_DY_M: f64 = 3.0;
/// Votes majoritaires minimum pour considérer un axe calibré.
const SPOTTER_VOTE_MIN: u32 = 40;
/// Plafond de votes : au-delà, les compteurs sont divisés par deux (mémoire
/// décroissante — un changement de convention finirait par être réappris).
const SPOTTER_VOTE_CAP: u32 = 400;

/// Compteur de votes pour le signe d'un axe.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
struct AxisVote {
    pos: u32,
    neg: u32,
}

impl AxisVote {
    fn vote(&mut self, positive: bool) {
        if positive {
            self.pos += 1;
        } else {
            self.neg += 1;
        }
        if self.pos + self.neg > SPOTTER_VOTE_CAP {
            self.pos /= 2;
            self.neg /= 2;
        }
    }

    /// Signe calibré : ≥ `SPOTTER_VOTE_MIN` votes majoritaires ET ≥ 80 %
    /// d'accord. `None` tant que ce n'est pas le cas.
    fn sign(&self) -> Option<f64> {
        let total = self.pos + self.neg;
        let major = self.pos.max(self.neg);
        if major >= SPOTTER_VOTE_MIN && major * 5 >= total * 4 {
            Some(if self.pos >= self.neg { 1.0 } else { -1.0 })
        } else {
            None
        }
    }

    /// Signe calibré, sinon tendance actuelle, sinon `default` (provisoire).
    fn sign_or(&self, default: f64) -> f64 {
        self.sign().unwrap_or(if self.pos > self.neg {
            1.0
        } else if self.neg > self.pos {
            -1.0
        } else {
            default
        })
    }
}

/// Angle de dérive d'une roue (degrés, ≥ 0) depuis ses vitesses au sol. Sous
/// 5 m/s (stands, arrêt) l'angle n'a pas de sens : 0.
fn slip_angle_deg(lat_ground: f64, long_ground: f64) -> f32 {
    if long_ground.abs() < 5.0 || !lat_ground.is_finite() || !long_ground.is_finite() {
        return 0.0;
    }
    (lat_ground.abs() / long_ground.abs()).atan().to_degrees() as f32
}

/// Auto-calibration des sens des axes locaux du joueur.
///
/// - **Avant** : en roulant (> 5 m/s, vitesse essentiellement longitudinale),
///   le signe de `m_local_vel.z` indique le sens « avant » de l'axe z.
/// - **Droite** : en virage (|braquage| > 0,15, > 15 m/s, |accel lat| > 1 m/s²),
///   l'accélération centripète pointe vers l'intérieur du virage. Braquage rF2
///   −1 = gauche, +1 = droite → `signe(braquage) × signe(accel.x)` donne le
///   sens « droite » de l'axe x. Le contre-braquage (survirage) vote faux,
///   d'où le seuil d'accord de 80 %.
#[derive(Debug, Clone, Copy, Default)]
struct SpotterCalib {
    forward: AxisVote,
    right: AxisVote,
}

impl SpotterCalib {
    fn observe(&mut self, local_vel: [f64; 3], local_accel_x: f64, steering: f64) {
        let speed = norm3(local_vel);
        if speed > 5.0 && local_vel[2].abs() > 0.8 * speed {
            self.forward.vote(local_vel[2] > 0.0);
        }
        if speed > 15.0 && steering.abs() > 0.15 && local_accel_x.abs() > 1.0 {
            self.right.vote((steering > 0.0) == (local_accel_x > 0.0));
        }
    }

    fn calibrated(&self) -> bool {
        self.forward.sign().is_some() && self.right.sign().is_some()
    }

    /// (signe avant de z, signe droite de x). Valeurs provisoires par défaut
    /// (z = arrière, x = gauche, relevés sur une capture LMU, audit L-7)
    /// tant que la calibration n'a pas conclu.
    fn signs(&self) -> (f64, f64) {
        (self.forward.sign_or(-1.0), self.right.sign_or(-1.0))
    }
}

/// Instantané minimal d'une voiture pour le spotter (tableaux alignés, plus
/// simples à manipuler et à tester que les structures `packed`).
#[derive(Debug, Clone, Copy)]
struct CarSample {
    pos: [f64; 3],
    ori: [[f64; 3]; 3],
    speed: f64,
}

fn vec3_arr(v: Vec3) -> [f64; 3] {
    [v.x, v.y, v.z]
}

fn norm3(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

impl CarSample {
    fn from_tele(t: &VehicleTelemetry) -> Self {
        let ori = t.m_ori;
        CarSample {
            pos: vec3_arr(t.m_pos),
            ori: [vec3_arr(ori[0]), vec3_arr(ori[1]), vec3_arr(ori[2])],
            speed: norm3(vec3_arr(t.m_local_vel)),
        }
    }
}

/// Vecteur monde `d` → composantes locales (x, z) du repère décrit par `ori`
/// (lignes de la matrice local → monde) : local_j = Σ_i ori[i][j] · d_i.
fn to_local(ori: &[[f64; 3]; 3], d: [f64; 3]) -> (f64, f64) {
    let x = ori[0][0] * d[0] + ori[1][0] * d[1] + ori[2][0] * d[2];
    let z = ori[0][2] * d[0] + ori[1][2] * d[1] + ori[2][2] * d[2];
    (x, z)
}

/// Voitures à portée du joueur, dans son repère (lat + = droite, lon + = avant),
/// triées par distance. `others` doit déjà exclure le joueur et les voitures
/// non pertinentes (stands).
fn compute_nearby(
    player: &CarSample,
    others: impl IntoIterator<Item = (i32, CarSample)>,
    forward_sign: f64,
    right_sign: f64,
) -> Vec<NearbyCar> {
    let mut out: Vec<(f64, NearbyCar)> = Vec::new();
    for (id, o) in others {
        let d = [
            o.pos[0] - player.pos[0],
            o.pos[1] - player.pos[1],
            o.pos[2] - player.pos[2],
        ];
        if d[1].abs() > SPOTTER_MAX_DY_M {
            continue;
        }
        let (x, z) = to_local(&player.ori, d);
        let dist = (x * x + z * z).sqrt();
        if !dist.is_finite() || dist > SPOTTER_RANGE_M {
            continue;
        }
        out.push((
            dist,
            NearbyCar {
                lat: (x * right_sign) as f32,
                lon: (z * forward_sign) as f32,
                dv: (o.speed - player.speed) as f32,
                id,
            },
        ));
    }
    out.sort_by(|a, b| a.0.total_cmp(&b.0));
    out.into_iter().map(|(_, c)| c).collect()
}

// ═══════════════════════════════════════════════════════════════════════════
// Lecture de la mémoire partagée
// ═══════════════════════════════════════════════════════════════════════════

#[cfg(target_os = "windows")]
fn read_shm(name: &str, size: usize) -> Option<Vec<u8>> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Memory::*;

    let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let handle =
            OpenFileMappingW(FILE_MAP_READ.0, false, PCWSTR(wide.as_ptr())).ok()?;
        let view = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, size);
        if view.Value.is_null() {
            let _ = windows::Win32::Foundation::CloseHandle(handle);
            return None;
        }
        let mut buf = vec![0u8; size];
        std::ptr::copy_nonoverlapping(view.Value as *const u8, buf.as_mut_ptr(), size);
        let _ = UnmapViewOfFile(view);
        let _ = windows::Win32::Foundation::CloseHandle(handle);
        Some(buf)
    }
}

#[cfg(not(target_os = "windows"))]
fn read_shm(_name: &str, _size: usize) -> Option<Vec<u8>> {
    None
}

/// Lit une structure `T` à l'offset donné dans le buffer (lecture non alignée).
unsafe fn read_at<T: Copy>(buf: &[u8], off: usize) -> Option<T> {
    if off + size_of::<T>() > buf.len() {
        return None;
    }
    Some(std::ptr::read_unaligned(buf.as_ptr().add(off) as *const T))
}

/// Le bloc de version est cohérent (écriture terminée) ?
fn version_ok(buf: &[u8]) -> bool {
    if buf.len() < 8 {
        return false;
    }
    let begin = i32::from_le_bytes(buf[0..4].try_into().unwrap());
    let end = i32::from_le_bytes(buf[4..8].try_into().unwrap());
    begin != 0 && begin == end
}

fn c_str(bytes: &[u8]) -> String {
    let end = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
    String::from_utf8_lossy(&bytes[..end]).trim().to_string()
}

// ═══════════════════════════════════════════════════════════════════════════
// État de polling (consommation carburant, meilleurs secteurs, tracé)
// ═══════════════════════════════════════════════════════════════════════════

/// Un secteur plus court n'existe pas : valeur parasite, qui fausserait toute la séance.
const MIN_SECTOR_S: f32 = 1.0;

/// Meilleurs secteurs de chaque classe sur la séance (le jeu ne donne, par voiture, que les
/// derniers secteurs et des temps cumulés, pas de meilleur S3).
#[derive(Default)]
struct ClassBestSectors {
    by_class: HashMap<String, [f32; 3]>,
    last_et: f64,
}

impl ClassBestSectors {
    fn clear(&mut self) {
        self.by_class.clear();
        self.last_et = 0.0;
    }

    /// Chrono de séance qui recule : séance relancée, on repart de zéro.
    fn note_time(&mut self, et: f64) {
        if et + 5.0 < self.last_et {
            self.by_class.clear();
        }
        self.last_et = et;
    }

    /// Prend en compte les derniers secteurs d'une voiture.
    fn note(&mut self, class: &str, last: [f32; 3]) {
        let best = self.by_class.entry(class.to_string()).or_insert([f32::INFINITY; 3]);
        for (b, v) in best.iter_mut().zip(last) {
            if v > MIN_SECTOR_S && v < *b {
                *b = v;
            }
        }
    }

    /// Chaque dernier secteur de cette voiture est-il le meilleur de sa classe sur la séance ?
    fn flags(&self, class: &str, last: [f32; 3]) -> [bool; 3] {
        let best = self.by_class.get(class).copied().unwrap_or([f32::INFINITY; 3]);
        [0, 1, 2].map(|i| last[i] > MIN_SECTOR_S && last[i] == best[i])
    }
}

/// Médiane (0 si vide).
fn median_f64(v: &[f64]) -> f64 {
    if v.is_empty() {
        return 0.0;
    }
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let m = s.len() / 2;
    if s.len() % 2 == 1 { s[m] } else { (s[m - 1] + s[m]) / 2.0 }
}

/// Neutralisation en cours (phase rF2 6 : FCY ou voiture de sécurité). Un tour touché ne
/// mesure pas la consommation : il brûle bien moins qu'un tour au vert.
fn is_neutralised(game_phase: u8) -> bool {
    game_phase == 6
}

/// Tour de consommation crédible : dès 3 mesures, entre la moitié et le double de la médiane.
fn fuel_lap_plausible(history: &[f64], used: f64) -> bool {
    if history.len() < 3 {
        return true;
    }
    let med = median_f64(history);
    used >= med / 2.0 && used <= med * 2.0
}

struct PollState {
    game: GameWatch,
    last_lap_num: i32,
    fuel_at_lap_start: f64,
    lap_fuel_history: Vec<f64>,
    /// Le tour en cours est passé par les stands (limiteur, ravitaillement) : non mesuré.
    lap_touched_pits: bool,
    /// Le tour en cours a vu une neutralisation : non mesuré, la conso au vert d'avant reste.
    lap_neutralised: bool,
    /// La trame précédente avait la télémétrie du joueur : un changement de tour est alors
    /// un vrai passage de ligne, pas une reprise en route (lancement de l'app, retour au garage).
    lap_seen: bool,
    /// La référence carburant a été posée sur la ligne : le prochain passage livre un tour entier.
    fuel_from_line: bool,
    best_s1: f64,
    best_s2: f64,
    best_s3: f64,
    track_key: String,
    /// Bucket lapDist (20 m) → (position moyenne, nombre de passages).
    track_buckets: HashMap<i64, ([f64; 2], u32)>,
    /// Bucket lapDist (20 m) → (altitude moyenne `mPos.y`, nombre de passages).
    /// À part du tracé : les buckets du tracé se figent à 2 passages (et ceux
    /// comblés par le jeu n'ont pas d'altitude), l'altitude s'affine plus loin.
    track_alts: HashMap<i64, (f64, u32)>,
    /// Buckets d'altitude complets au dernier enregistrement.
    alts_saved: usize,
    /// Une altitude a changé depuis le dernier enregistrement.
    alts_dirty: bool,
    /// Dossier de persistance des tracés (`{appdata}/tracks/`).
    tracks_dir: Option<PathBuf>,
    track_slug: String,
    frames: u32,
    last_saved: usize,
    // ── Détection pause/gel (hystérésis anti-clignotement) ──
    /// Dernière valeur de mCurrentET observée.
    last_et: f64,
    /// Lectures consécutives sans rien qui bouge (horloge ni voiture du joueur).
    frozen_frames: u32,
    /// Registre à décalage des 32 dernières frames (bit = quelque chose a bougé).
    move_history: u32,
    /// État pause « collant » (sticky) pour éviter les oscillations.
    paused: bool,
    /// Dernière position connue de la voiture du joueur (elle bouge = le jeu tourne).
    pause_pos: Option<[f64; 3]>,
    // ── Dead-reckoning de lap_dist ────────────────────────────────────────
    // mLapDist vient du bloc scoring, rafraîchi par rafales (~5 Hz) : à
    // 300 km/h il peut rester figé ~17 m. On extrapole entre deux updates
    // scoring avec l'horodatage télémétrie (mElapsedTime, frais à chaque
    // frame) : d̂ = ancre + v_moyenne × Δt.
    /// Valeur mLapDist scoring au moment de l'ancrage.
    dr_anchor_dist: f64,
    /// mElapsedTime (télémétrie) au moment de l'ancrage.
    dr_anchor_et: f64,
    /// Vitesse (m/s) au moment de l'ancrage (extrapolation trapézoïdale).
    dr_anchor_speed: f64,
    /// Auto-calibration des sens des axes locaux (spotter de proximité).
    spotter: SpotterCalib,
    /// Trajectoire récente du joueur (repère du côté des voitures qui arrivent).
    trail: VecDeque<CarSample>,
    // ── Tracé du jeu (pont REST `watch/trackmap`) ─────────────────────────
    /// Numéro du dernier tracé du jeu examiné (`lmu_rest::track_map_generation`).
    game_map_gen: u64,
    /// Boucle du jeu pour le circuit courant, en attente de recalage.
    game_poly: Option<Polyline>,
    /// Échantillons (position, lap_dist) de voitures en piste pour le recalage.
    align_samples: Vec<([f64; 2], f64)>,
    /// Le tracé du jeu a été versé dans les buckets de ce circuit.
    game_filled: bool,
    /// Voie des stands du jeu (allégée), pour le circuit courant.
    pit_lane: Vec<[f64; 2]>,
    /// Emplacements de la zone des stands (jeu).
    pit_spots: Vec<PitSpot>,
    /// Mini-secteurs de tout le plateau (créés quand la longueur du tour est connue).
    mini: Option<MiniSectors>,
    /// Meilleurs secteurs par classe sur la séance (secteurs violets).
    class_best: ClassBestSectors,
    // ── Bornes de secteurs ───────────────────────────────────────────────
    /// Dernier secteur vu par voiture (`mID` → (`mSector`, lap_dist)).
    last_sector: HashMap<i32, (u8, f64)>,
    /// Fins de S1 / S2 : (moyenne lap_dist, nombre de mesures).
    sector_bounds: [(f64, u32); 2],
    /// Mesures rejetées mais concordantes entre elles (moyenne, nombre) : une
    /// borne fausse (déjà sauvegardée) est remplacée quand elles s'accumulent.
    sector_challengers: [(f64, u32); 2],
    /// Mesures de secteurs déjà écrites sur disque.
    sectors_saved: u32,
    /// Accès à la mémoire partagée (vues ouvertes, capture, rejeu).
    shm: shm::ShmReader,
    /// Flux d'événements de `LMU_Data` : dernier contenu lu et lignes déjà rendues.
    stream: StreamState,
    /// Modèle de chaque voiture (logo de marque des overlays).
    models: VehicleModels,
}

impl PollState {
    /// Pause / gel du jeu, avec hystérésis anti-clignotement.
    ///
    /// `mInRealtime` ne bascule pas à 0 lors de la pause LMU (Échap) : inutilisable. On suit
    /// donc l'horloge de séance (mCurrentET), que le jeu rafraîchit par rafales et qui peut
    /// « tiquer » isolément même en pause :
    ///   - ENTRÉE : 2 s (40 lectures) sans que rien ne bouge ;
    ///   - SORTIE : activité soutenue (≥ 3 mouvements sur les 16 dernières lectures).
    ///
    /// L'horloge seule ne suffit pas : PC saturé, le jeu l'a laissée figée plus de 2 s en pleine
    /// course, 13 fois en 7 minutes (séance du 2026-12-31), et la page passait en pause. La
    /// voiture du joueur, elle, avançait à chaque lecture : tant qu'elle bouge, le jeu tourne.
    fn update_pause(&mut self, current_et: f64, player_pos: Option<[f64; 3]>) -> bool {
        const ENTER_STALE: u32 = 40; // 40 × 50 ms = 2 s
        const MIN_MOVE_M: f64 = 0.01;
        let ticked = (current_et - self.last_et).abs() > 1e-6;
        if ticked {
            self.last_et = current_et;
        }
        let moved = match (player_pos, self.pause_pos) {
            (Some(p), Some(q)) => {
                p.iter().zip(&q).map(|(a, b)| (a - b).powi(2)).sum::<f64>().sqrt() >= MIN_MOVE_M
            }
            _ => false,
        };
        if moved || self.pause_pos.is_none() {
            self.pause_pos = player_pos;
        }
        let alive = ticked || moved;
        self.frozen_frames = if alive { 0 } else { self.frozen_frames.saturating_add(1) };
        self.move_history = (self.move_history << 1) | (alive as u32);
        let recent_moves = (self.move_history & 0xFFFF).count_ones();
        if self.paused {
            if recent_moves >= 3 {
                self.paused = false;
            }
        } else if self.frozen_frames >= ENTER_STALE {
            self.paused = true;
        }
        self.paused
    }

    fn new() -> Self {
        PollState {
            game: GameWatch::default(),
            last_lap_num: 0,
            fuel_at_lap_start: 0.0,
            lap_fuel_history: Vec::new(),
            lap_touched_pits: false,
            lap_neutralised: false,
            lap_seen: false,
            fuel_from_line: false,
            best_s1: 0.0,
            best_s2: 0.0,
            best_s3: 0.0,
            track_key: String::new(),
            track_buckets: HashMap::new(),
            track_alts: HashMap::new(),
            alts_saved: 0,
            alts_dirty: false,
            tracks_dir: None,
            track_slug: String::new(),
            frames: 0,
            last_saved: 0,
            last_et: -1.0,
            frozen_frames: 0,
            move_history: 0,
            paused: false,
            pause_pos: None,
            dr_anchor_dist: 0.0,
            dr_anchor_et: 0.0,
            dr_anchor_speed: 0.0,
            spotter: SpotterCalib::default(),
            trail: VecDeque::new(),
            game_map_gen: 0,
            game_poly: None,
            align_samples: Vec::new(),
            game_filled: false,
            pit_lane: Vec::new(),
            pit_spots: Vec::new(),
            mini: None,
            class_best: ClassBestSectors::default(),
            last_sector: HashMap::new(),
            sector_bounds: [(0.0, 0); 2],
            sector_challengers: [(0.0, 0); 2],
            sectors_saved: 0,
            shm: shm::ShmReader::new(),
            stream: StreamState::default(),
            models: VehicleModels::default(),
        }
    }

    /// Bornes de secteurs exploitables (≥ 2 mesures) : [fin S1] ou [fin S1,
    /// fin S2]. La fin de S2 seule n'est pas renvoyée (elle serait lue comme S1).
    fn sector_dists(&self) -> Vec<f64> {
        let [(s1, n1), (s2, n2)] = self.sector_bounds;
        match (n1 >= 2, n2 >= 2) {
            (true, true) if s2 > s1 => vec![s1, s2],
            (true, _) => vec![s1],
            _ => Vec::new(),
        }
    }

    /// Une voiture change de secteur à `lap_dist` (mSector : 1 = S1, 2 = S2,
    /// 0 = S3). 1→2 = fin de S1, 2→0 = fin de S2. Moyenne glissante bornée,
    /// mesures aberrantes (> 100 m de la moyenne) écartées.
    ///
    /// Relevé réel (2026-10-16, course à Road Atlanta) : sur la grille, les
    /// voitures passent de 2 à 0 sans bouger, vers 3 999 m (≈ 50 fausses fins
    /// de S2). On ne compte donc qu'en piste (`green` : phases 5/6) et que si
    /// la voiture a réellement avancé depuis la trame précédente.
    fn record_sector(&mut self, id: i32, sector: u8, lap_dist: f64, green: bool) {
        let prev = self.last_sector.insert(id, (sector, lap_dist));
        if !green {
            return;
        }
        let slot = match prev {
            Some((1, d)) if sector == 2 && moved_forward(d, lap_dist) => 0,
            Some((2, d)) if sector == 0 && moved_forward(d, lap_dist) => 1,
            _ => return,
        };
        let (mean, n) = &mut self.sector_bounds[slot];
        if *n >= 3 && (lap_dist - *mean).abs() > 100.0 {
            // Borne contestée : si 5 mesures rejetées concordent, elles la
            // remplacent (borne fausse héritée d'une ancienne version).
            let (cm, cn) = &mut self.sector_challengers[slot];
            if *cn == 0 || (lap_dist - *cm).abs() > 100.0 {
                *cm = lap_dist;
                *cn = 1;
            } else {
                *cm = (*cm * *cn as f64 + lap_dist) / (*cn as f64 + 1.0);
                *cn += 1;
            }
            if *cn >= 5 {
                self.sector_bounds[slot] = (*cm, *cn);
                self.sector_challengers[slot] = (0.0, 0);
            }
            return;
        }
        self.sector_challengers[slot] = (0.0, 0);
        let k = (*n).min(19) as f64;
        *mean = (*mean * k + lap_dist) / (k + 1.0);
        *n = (*n + 1).min(1000);
    }
}

/// La voiture a avancé normalement entre deux trames (ni arrêt, ni saut,
/// ni téléportation au garage).
fn moved_forward(prev: f64, now: f64) -> bool {
    let d = now - prev;
    d > 0.5 && d < 150.0
}

/// Écart (m) au-delà duquel un bucket appris est jugé aberrant face au tracé du
/// jeu (sortie de piste, voiture IA hors trajectoire) et remplacé.
const GAME_MAP_REPLACE_M: f64 = 15.0;

/// Verse le tracé du jeu dans les buckets : comble les trous et remplace les
/// points aberrants. Les buckets appris cohérents restent prioritaires.
fn fill_from_game(
    buckets: &mut HashMap<i64, ([f64; 2], u32)>,
    poly: &Polyline,
    align: &track_align::Alignment,
    lap_len: f64,
) {
    let n = (lap_len / 20.0).ceil() as i64;
    for k in 0..n {
        let d = (k as f64 * 20.0 + 10.0).min(lap_len);
        let p = poly.at(align.abscissa(d));
        match buckets.get(&k) {
            Some((q, _)) if poly.project(*q).1 <= GAME_MAP_REPLACE_M => {}
            _ => {
                buckets.insert(k, (p, 2));
            }
        }
    }
    // Buckets au-delà de la longueur du tour (autre variante) : retirés.
    buckets.retain(|k, _| *k < n);
}

/// Allège une polyligne (un point tous les `step` mètres environ).
fn thin(pts: &[[f64; 2]], step: f64) -> Vec<[f64; 2]> {
    let mut out: Vec<[f64; 2]> = Vec::new();
    for p in pts {
        let keep = out
            .last()
            .map(|q| ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2)).sqrt() >= step)
            .unwrap_or(true);
        if keep {
            out.push(*p);
        }
    }
    if let (Some(last), Some(end)) = (out.last().copied(), pts.last()) {
        if last != *end {
            out.push(*end);
        }
    }
    out
}

/// Identifiant de fichier pour un circuit (nom normalisé).
fn track_slug(name: &str) -> String {
    let s: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    s.split('_').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("_")
}

/// Tracés livrés avec l'application.
///
/// Le tracé d'un circuit s'apprend en roulant : avant ce jeu de données, un
/// utilisateur n'avait aucune carte tant qu'il n'avait pas bouclé un tour
/// complet. Ceux-ci sont capturés de la meme facon, puis embarqués tels quels.
/// Le fichier de l'utilisateur reste prioritaire, bucket par bucket : ces
/// tracés ne servent qu'à combler ce qu'il n'a pas encore parcouru.
const BUNDLED_TRACKS: &[(&str, &str)] = &[
    (
        "grand_prix_of_long_beach",
        include_str!("../data/tracks/grand_prix_of_long_beach.json"),
    ),
    (
        "michelin_raceway_road_atlanta",
        include_str!("../data/tracks/michelin_raceway_road_atlanta.json"),
    ),
    (
        "aut_dromo_jos_carlos_pace",
        include_str!("../data/tracks/aut_dromo_jos_carlos_pace.json"),
    ),
    (
        "circuit_de_la_sarthe",
        include_str!("../data/tracks/circuit_de_la_sarthe.json"),
    ),
    (
        "circuit_de_spa_francorchamps_endurance",
        include_str!("../data/tracks/circuit_de_spa_francorchamps_endurance.json"),
    ),
    (
        "weathertech_raceway_laguna_seca",
        include_str!("../data/tracks/weathertech_raceway_laguna_seca.json"),
    ),
];

/// Ajoute les points d'un tracé JSON dans la carte de buckets (écrase les
/// buckets déjà présents — l'appelant contrôle donc la priorité par son ordre).
fn merge_track_json(map: &mut HashMap<i64, ([f64; 2], u32)>, txt: &str) {
    if let Ok(v) = serde_json::from_str::<HashMap<String, [f64; 2]>>(txt) {
        for (k, p) in v {
            if let Ok(b) = k.parse::<i64>() {
                map.insert(b, (p, 2u32)); // marqué « complet »
            }
        }
    }
}

/// Charge le tracé d'un circuit : celui livré avec l'app comme base, recouvert
/// par celui accumulé par l'utilisateur lors de ses sessions précédentes.
fn load_track(dir: &Path, slug: &str) -> HashMap<i64, ([f64; 2], u32)> {
    let mut map = HashMap::new();
    if let Some((_, txt)) = BUNDLED_TRACKS.iter().find(|(s, _)| *s == slug) {
        merge_track_json(&mut map, txt);
    }
    if let Ok(txt) = fs::read_to_string(dir.join(format!("{slug}.json"))) {
        merge_track_json(&mut map, &txt);
    }
    map
}

/// Bornes de secteurs conservées dans le fichier de tracé de l'utilisateur
/// (clés « s1 » / « s2 » → [distance, nombre de mesures] ; ignorées par
/// `merge_track_json`, dont les clés sont des numéros de bucket).
fn load_sectors(dir: &Path, slug: &str) -> [(f64, u32); 2] {
    let mut out = [(0.0, 0); 2];
    if let Ok(txt) = fs::read_to_string(dir.join(format!("{slug}.json"))) {
        if let Ok(v) = serde_json::from_str::<HashMap<String, [f64; 2]>>(&txt) {
            for (i, key) in ["s1", "s2"].iter().enumerate() {
                if let Some([d, n]) = v.get(*key) {
                    out[i] = (*d, *n as u32);
                }
            }
        }
    }
    out
}

/// Passages au-delà desquels l'altitude d'un bucket n'est plus moyennée.
const ALT_MAX_PASSES: u32 = 8;
/// Passages minimum pour qu'une altitude soit enregistrée et exposée.
const ALT_MIN_PASSES: u32 = 2;

/// Nombre de buckets dont l'altitude est assez mesurée pour être gardée.
fn complete_alts(alts: &HashMap<i64, (f64, u32)>) -> usize {
    alts.values().filter(|(_, n)| *n >= ALT_MIN_PASSES).count()
}

/// Altitudes apprises en roulant (`{slug}.alt.json` : bucket → [altitude, passages]).
/// Fichier à part du tracé : son format (`[x, z]`) reste lisible par les versions
/// précédentes et les tracés livrés avec l'app n'ont pas d'altitude.
fn load_alts(dir: &Path, slug: &str) -> HashMap<i64, (f64, u32)> {
    let mut out = HashMap::new();
    if let Ok(txt) = fs::read_to_string(dir.join(format!("{slug}.alt.json"))) {
        if let Ok(v) = serde_json::from_str::<HashMap<String, [f64; 2]>>(&txt) {
            for (k, [alt, n]) in v {
                if let Ok(b) = k.parse::<i64>() {
                    if alt.is_finite() {
                        out.insert(b, (alt, (n.max(0.0) as u32).min(ALT_MAX_PASSES)));
                    }
                }
            }
        }
    }
    out
}

/// Enregistre les altitudes assez mesurées (écriture atomique).
fn save_alts(dir: &Path, slug: &str, alts: &HashMap<i64, (f64, u32)>) {
    let m: HashMap<String, [f64; 2]> = alts
        .iter()
        .filter(|(_, (_, n))| *n >= ALT_MIN_PASSES)
        .map(|(k, (a, n))| (k.to_string(), [(a * 100.0).round() / 100.0, *n as f64]))
        .collect();
    if m.len() < 30 {
        return;
    }
    if let Ok(txt) = serde_json::to_string(&m) {
        let tmp = dir.join(format!("{slug}.alt.json.tmp"));
        if fs::write(&tmp, txt).is_ok() {
            let _ = fs::rename(&tmp, dir.join(format!("{slug}.alt.json")));
        }
    }
}

/// Tracé d'un circuit hors live (page Détail de session) : points tous les 20 m dans
/// l'ordre du tour, distance de chaque point, bornes de secteurs apprises en roulant.
#[derive(Debug, Serialize)]
pub struct TrackOutline {
    pub points: Vec<[f64; 2]>,
    pub dists: Vec<f64>,
    /// Altitude (`mPos.y`, m) de chaque point, apprise en roulant ; `None` où
    /// elle manque (points livrés avec l'app ou comblés par le tracé du jeu).
    pub alts: Vec<Option<f64>>,
    pub s1: Option<f64>,
    pub s2: Option<f64>,
}

/// Tracé connu d'un circuit (livré avec l'app, recouvert par celui de l'utilisateur) ;
/// `None` tant qu'il n'a pas assez de points. `track` = nom du tracé (`track_course`).
#[tauri::command]
pub async fn track_outline(app: AppHandle, track: String) -> Result<Option<TrackOutline>, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(format!("dossier de l'app : {e}")))?
        .join("tracks");
    let slug = track_slug(&track);
    let buckets = load_track(&dir, &slug);
    if buckets.len() < 30 {
        return Ok(None);
    }
    let mut keys: Vec<i64> = buckets.keys().copied().collect();
    keys.sort_unstable();
    let points = keys.iter().map(|k| buckets[k].0).collect();
    let dists = keys.iter().map(|k| *k as f64 * 20.0 + 10.0).collect();
    let alt_map = load_alts(&dir, &slug);
    let alts = keys
        .iter()
        .map(|k| alt_map.get(k).filter(|(_, n)| *n >= ALT_MIN_PASSES).map(|(a, _)| *a))
        .collect();
    let sectors = load_sectors(&dir, &slug);
    let bound = |i: usize| (sectors[i].1 > 0 && sectors[i].0 > 0.0).then_some(sectors[i].0);
    Ok(Some(TrackOutline { points, dists, alts, s1: bound(0), s2: bound(1) }))
}

/// Sauvegarde le tracé accumulé (écriture atomique).
fn save_track(
    dir: &Path,
    slug: &str,
    buckets: &HashMap<i64, ([f64; 2], u32)>,
    sectors: &[(f64, u32); 2],
) {
    if buckets.len() < 30 {
        return;
    }
    let mut m: HashMap<String, [f64; 2]> =
        buckets.iter().map(|(k, (p, _))| (k.to_string(), *p)).collect();
    for (i, key) in ["s1", "s2"].iter().enumerate() {
        if sectors[i].1 >= 2 {
            m.insert(key.to_string(), [sectors[i].0, sectors[i].1 as f64]);
        }
    }
    if let Ok(txt) = serde_json::to_string(&m) {
        let tmp = dir.join(format!("{slug}.json.tmp"));
        let final_path = dir.join(format!("{slug}.json"));
        if fs::write(&tmp, txt).is_ok() {
            let _ = fs::rename(&tmp, &final_path);
        }
    }
}

/// Lissage d'une boucle de points (moyenne glissante circulaire).
fn smooth_loop(pts: &[[f64; 2]], win: usize) -> Vec<[f64; 2]> {
    let n = pts.len();
    if n < 8 {
        return pts.to_vec();
    }
    (0..n)
        .map(|i| {
            let (mut sx, mut sz) = (0.0, 0.0);
            let count = 2 * win + 1;
            for w in 0..count {
                let j = (i + n + w - win) % n;
                sx += pts[j][0];
                sz += pts[j][1];
            }
            [sx / count as f64, sz / count as f64]
        })
        .collect()
}

// ═══════════════════════════════════════════════════════════════════════════
// Extraction d'un instantané complet
// ═══════════════════════════════════════════════════════════════════════════

fn extract(state: &mut PollState) -> LiveData {
    let mut data = extract_frame(state);
    // Lu à chaque trame, même aux menus (avant tout retour anticipé du reste) :
    // sert aussi à ne pas interroger le jeu pendant un chargement.
    data.game_screen = read_lmu_screen(&mut state.shm);
    lmu_rest::note_shm_screen(data.game_screen);
    data.diag.replay = state.shm.replaying();
    data.diag.recording = state.shm.recording().is_some();
    state.shm.end_frame();
    data
}

fn extract_frame(state: &mut PollState) -> LiveData {
    // Rejeu : trame suivante de la capture ; fin de capture → retour au jeu.
    if !state.shm.begin_frame() {
        state.shm.stop_replay();
        set_shm_status(&state.shm);
        state.shm.begin_frame();
    }
    // Scoring : en-tête + voitures présentes (compteur `mNumVehicles`).
    let scor_buf_raw = state.shm.read_counted(
        SCORING_MAP,
        offset_of!(Scoring, m_vehicles),
        offset_of!(Scoring, m_scoring_info) + offset_of!(ScoringInfo, m_num_vehicles),
        size_of::<VehicleScoring>(),
        MAX_VEH,
    );

    // La map n'existe pas → jeu non lancé (ou plugin absent du dossier Plugins/).
    // Sans plugin, on reconstruit le même tampon depuis la mémoire native de LMU.
    // Défaut : le plugin d'abord (messages du jeu et règles de piste en plus).
    // La mémoire native ne sert que de repli, ou de source forcée pour un essai.
    let force_native =
        wants_native_source(std::env::var("LMU_LIVE_SOURCE").ok().as_deref());
    let plugin_scor = scor_buf_raw;
    let (scor_buf_raw, native_used) = if force_native {
        match native_scoring_buffer(&mut state.shm) {
            Some(b) => (Some(b), true),
            None => (plugin_scor, false),
        }
    } else {
        match plugin_scor {
            Some(b) => (Some(b), false),
            None => (native_scoring_buffer(&mut state.shm), true),
        }
    };
    if native_used && scor_buf_raw.is_some() {
        note_native_source();
    }
    let Some(scor_buf_raw) = scor_buf_raw else {
        return LiveData::default(); // connected: false
    };

    // La map existe → le jeu tourne (plugin chargé).
    // On distingue trois états selon les champs de version (begin/end, bytes 0-7) :
    //
    //   begin == 0           → Menus (pas de session active, données périmées ou nulles)
    //   begin != 0, begin == end → Données cohérentes (lecture pendant fenêtre stable)
    //   begin != 0, begin != end → Écriture en cours (race condition transitoire)
    //                              → on lit quand même : au pire données d'il y a 50 ms.
    //
    // NB : dans l'ancien code, begin != end déclenchait LiveData::default() (connected:false),
    //      masquant la session en cours. On supprime ce comportement.
    {
        let begin = i32::from_le_bytes(scor_buf_raw[0..4].try_into().unwrap_or([0; 4]));
        if begin == 0 {
            // Menus : session non démarrée.
            return LiveData { connected: true, ..Default::default() };
        }
        // begin != 0 → session active ou transitoire : on lit les données.
    }

    let scor_buf = scor_buf_raw;
    // Télémétrie : en-tête + voitures présentes (compteur `mNumVehicles` du bloc).
    let tele_plugin = state
        .shm
        .read_counted(
            TELEMETRY_MAP,
            offset_of!(Telemetry, m_vehicles),
            offset_of!(Telemetry, _num),
            size_of::<VehicleTelemetry>(),
            MAX_VEH,
        )
        .filter(|b| version_ok(b));
    let tele_buf = if force_native {
        match native_telemetry_buffer(&mut state.shm) {
            Some(b) => Some(b),
            None => tele_plugin,
        }
    } else {
        match tele_plugin {
            Some(b) => Some(b),
            None => native_telemetry_buffer(&mut state.shm),
        }
    };

    // Lecture brute de la map Extended (sans filtre de version) : sert à détecter
    // la FIN de session. Quand on quitte une session pour revenir aux menus, LMU
    // FIGE le buffer Scoring avec les dernières valeurs (mCurrentET reste > 0, les
    // véhicules restent présents) → les gardes n/current_et ne suffisent pas. Le
    // plugin, lui, met `m_session_started` à 0 dans son callback EndSession.
    let ext_raw = state.shm.read_full(EXTENDED_MAP, size_of::<Extended>());
    let session_started: Option<u8> = ext_raw
        .as_ref()
        .and_then(|b| unsafe { read_at(b, offset_of!(Extended, m_session_started)) });
    // Version cohérente requise seulement pour la lecture fine (physics, dégâts…).
    let ext_buf = ext_raw.filter(|b| version_ok(b));

    // Règlement de piste (voiture de sécurité, ordre figé) : en-tête + voitures.
    let rules_buf = state
        .shm
        .read_counted(
            RULES_MAP,
            offset_of!(Rules, m_participants),
            offset_of!(Rules, m_track_rules) + offset_of!(TrackRules, m_num_participants),
            size_of::<TrackRulesParticipant>(),
            MAX_VEH,
        )
        .filter(|b| version_ok(b));

    // Maps électroniques embarquées (ABS/TC réels) depuis la mémoire native LMU :
    // le bloc rF2 ci-dessus ne les contient pas (seules les aides de difficulté).
    let (lmu_elec, lmu_state) = read_lmu_electronics(&mut state.shm);
    let lmu_paths = read_lmu_paths(&mut state.shm);
    let steam_ids = read_lmu_steam_ids(&mut state.shm);
    // Disposition non reconnue par la lecture ci-dessus : aucun modèle plutôt qu'un faux.
    if matches!(lmu_state, LmuDataState::Ok) {
        state.models.refresh(&mut state.shm);
    } else {
        state.models.by_id.clear();
    }
    let game_events = read_lmu_stream(&mut state.shm, &mut state.stream);

    let scor_info: ScoringInfo =
        match unsafe { read_at(&scor_buf, offset_of!(Scoring, m_scoring_info)) } {
            Some(s) => s,
            None => return LiveData { connected: true, ..Default::default() },
        };
    let n = (scor_info.m_num_vehicles as usize).min(MAX_VEH);
    let current_et = scor_info.m_current_et;
    // Session terminée si :
    //   - le plugin l'indique explicitement (m_session_started == 0), OU
    //   - plus aucun véhicule (n == 0), OU
    //   - horloge de session non démarrée (mCurrentET <= 0, règle V1).
    // → on masque le dashboard et on affiche « Aucune session en cours ».
    if session_started == Some(0) || n == 0 || current_et <= 0.0 {
        state.last_et = -1.0;
        state.frozen_frames = 0;
        state.move_history = 0;
        state.paused = false;
        state.pause_pos = None;
        return LiveData {
            connected: true,
            ..Default::default()
        };
    }

    let veh_scor_base = offset_of!(Scoring, m_vehicles);
    let veh_scor = |i: usize| -> Option<VehicleScoring> {
        unsafe { read_at(&scor_buf, veh_scor_base + i * size_of::<VehicleScoring>()) }
    };

    // ── Joueur (scoring) ─────────────────────────────────────────────────────
    let mut player_id: i32 = -1;
    let mut player_scor: Option<VehicleScoring> = None;
    for i in 0..n {
        if let Some(v) = veh_scor(i) {
            if v.m_is_player != 0 {
                player_id = v.m_id;
                player_scor = Some(v);
                break;
            }
        }
    }

    // ── Télémétrie du joueur ─────────────────────────────────────────────────
    let mut player_tele: Option<VehicleTelemetry> = None;
    if let (Some(buf), true) = (tele_buf.as_ref(), player_id >= 0) {
        let base = offset_of!(Telemetry, m_vehicles);
        for i in 0..MAX_VEH {
            let t: Option<VehicleTelemetry> =
                unsafe { read_at(buf, base + i * size_of::<VehicleTelemetry>()) };
            match t {
                Some(t) if t.m_id == player_id => {
                    player_tele = Some(t);
                    break;
                }
                Some(_) => {}
                None => break,
            }
        }
    }

    let player_pos = player_tele.map(|t| [t.m_pos.x, t.m_pos.y, t.m_pos.z]);
    if state.update_pause(current_et, player_pos) {
        return LiveData {
            connected: true,
            paused: true,
            ..Default::default()
        };
    }

    let track_temp = scor_info.m_track_temp;

    // ── Bloc télémétrie ──────────────────────────────────────────────────────
    let telemetry = player_tele.map(|t| {
        // Norme de la vitesse, pas sa seule composante avant : en glisse, |v_z| sous-estime
        // (144 km/h au lieu de 161, audit L-8). L'estimation de distance garde v_z (le long du tour).
        let v = &t.m_local_vel;
        let speed_kmh = ((v.x * v.x + v.y * v.y + v.z * v.z).sqrt() * 3.6) as f32;

        // Consommation carburant : médiane des 5 derniers tours mesurés. La
        // référence `fuel_at_lap_start` n'est posée qu'au franchissement de ligne :
        // le 1er passage arme la mesure, chaque passage suivant livre un tour complet.
        // Tour passé par les stands, même un instant, ignoré (limiteur et
        // ravitaillement faussent la mesure : le tour de sortie consomme peu). Dès 3
        // mesures, un tour à plus du double ou moins de la moitié de la médiane
        // (sortie de piste, erreur) est écarté. Tour sous neutralisation : jamais compté, même
        // à 60 % de la conso normale, que ce garde-fou laissait passer (audit 2026-12-22, C-02).
        let lap = t.m_lap_number;
        let fuel = t.m_fuel;
        let in_pits = player_scor.map(|p| p.m_in_pits != 0).unwrap_or(false);
        if in_pits {
            state.lap_touched_pits = true;
        }
        let neutralised = is_neutralised(scor_info.m_game_phase);
        if neutralised {
            state.lap_neutralised = true;
        }
        if lap > state.last_lap_num {
            // Un tour pris en route (app lancée à mi-tour, télémétrie revenue) n'est pas
            // un tour complet : il arme seulement la mesure (audit 2026-12-19, L-2).
            if state.fuel_from_line
                && state.fuel_at_lap_start > 0.0
                && !state.lap_touched_pits
                && !state.lap_neutralised
            {
                let used = state.fuel_at_lap_start - fuel;
                // Borne haute large : multiplicateur de carburant ×2 ou plus sur un long circuit
                // (audit L-9) ; la médiane écarte déjà les tours aberrants.
                if used > 0.5 && used < 40.0 && fuel_lap_plausible(&state.lap_fuel_history, used) {
                    state.lap_fuel_history.push(used);
                    if state.lap_fuel_history.len() > 5 {
                        state.lap_fuel_history.remove(0);
                    }
                }
            }
            state.fuel_at_lap_start = fuel;
            state.fuel_from_line = state.lap_seen;
            state.lap_touched_pits = in_pits;
            state.lap_neutralised = neutralised;
        }
        state.lap_seen = true;
        let avg_conso = median_f64(&state.lap_fuel_history);
        let laps_left = if avg_conso > 0.0 { fuel / avg_conso } else { 0.0 };

        let wheels: [LiveWheel; 4] = std::array::from_fn(|i| {
            let w = t.m_wheels[i];
            // `mBrakeTemp` est en KELVIN dans LMU (comme les pneus), malgré le
            // commentaire « Celsius » de l'en-tête rF2 : freins froids ≈ 290 K.
            // Faute de conversion, l'app affichait +273 °C et l'alerte « 750 °C »
            // partait vers 477 °C réels. Vérifié : l'API REST LMU (`brakeTemp`)
            // renvoie ≈ 291 K à froid (sources détaillées dans SUIVI.md, 06/10/2026).
            // L'ancien filtre « à l'arrêt, > piste + 50 → masqué » ne servait qu'à
            // cacher ces ~290 « °C » à froid : il n'a plus lieu d'être.
            let bt_c = (w.m_brake_temp - 273.15) as f32;
            // 0 K (garage, voiture non simulée) ou valeur aberrante → non significatif.
            let bt = if bt_c > -50.0 && bt_c < 1500.0 { bt_c } else { -1.0 };
            let temp3 = w.m_temperature;
            let inner = w.m_tire_inner_layer_temperature;
            LiveWheel {
                temp: (w.m_tire_carcass_temperature - 273.15) as f32,
                temp3: [
                    (temp3[0] - 273.15) as f32,
                    (temp3[1] - 273.15) as f32,
                    (temp3[2] - 273.15) as f32,
                ],
                inner_temp: ((inner[0] + inner[1] + inner[2]) / 3.0 - 273.15) as f32,
                // `m_wear` = fraction de gomme RESTANTE (1.0 = neuf) → on garde le
                // % restant tel quel. (Avant : `1 - m_wear`, inversé → pneus neufs
                // affichés à 0 % et le coach disait de les changer au départ.)
                wear: (w.m_wear * 100.0) as f32,
                brake_temp: bt,
                pressure: w.m_pressure as f32,
                camber: w.m_camber.to_degrees() as f32,
                grip_fract: w.m_grip_fract as f32,
                surface: w.m_surface_type,
                flat: w.m_flat != 0,
                detached: w.m_detached != 0,
                rotation: w.m_rotation as f32,
                lat_patch_vel: w.m_lateral_patch_vel as f32,
                long_patch_vel: w.m_longitudinal_patch_vel as f32,
                slip_ratio: {
                    let ground = w.m_longitudinal_ground_vel;
                    let patch = w.m_longitudinal_patch_vel;
                    // Sous 1 m/s le rapport explose et n'a aucun sens physique.
                    if ground.abs() > 1.0 {
                        (((patch - ground) / ground) as f32).clamp(-1.0, 1.0)
                    } else {
                        0.0
                    }
                },
                slip_angle: slip_angle_deg(w.m_lateral_ground_vel, w.m_longitudinal_ground_vel),
                ride_height: w.m_ride_height as f32,
                susp_deflection: w.m_suspension_deflection as f32,
                load: w.m_tire_load as f32,
                optimal_temp: lmu_elec.as_ref().and_then(|e| optimal_temp_c(e.optimal_temp[i])),
                compound_type: lmu_elec.as_ref().and_then(|e| compound_kind(e.compound_type[i])),
            }
        });

        let dent = t.m_dent_severity;
        let damage_total =
            dent.iter().map(|&d| d as f32).sum::<f32>() / 16.0 * 100.0;

        // ── Dead-reckoning de lap_dist (cf. champs dr_* de PollState) ──────
        // Ré-ancrage dès que le scoring publie une nouvelle valeur, au wrap de
        // tour (valeur qui recule) ou à un retour en arrière du temps (restart).
        let lap_dist_raw = player_scor.map(|p| p.m_lap_dist).unwrap_or(0.0);
        let et = t.m_elapsed_time;
        let v_ms = t.m_local_vel.z.abs();
        if lap_dist_raw != state.dr_anchor_dist
            || lap_dist_raw <= 0.0
            || et < state.dr_anchor_et
        {
            state.dr_anchor_dist = lap_dist_raw;
            state.dr_anchor_et = et;
            state.dr_anchor_speed = v_ms;
        }
        let lap_dist_est = if lap_dist_raw > 0.0 && et > state.dr_anchor_et {
            // Extrapolation trapézoïdale, bornée à 0,5 s sans update scoring
            // (pause/gel : l'estimation se fige au lieu de dériver).
            let dt = (et - state.dr_anchor_et).min(0.5);
            lap_dist_raw + (state.dr_anchor_speed + v_ms) * 0.5 * dt
        } else {
            lap_dist_raw
        };

        LiveTelemetry {
            gear: t.m_gear,
            max_gears: t.m_max_gears as i32,
            rpm: t.m_engine_rpm as f32,
            max_rpm: t.m_engine_max_rpm as f32,
            speed_kmh,
            lap_dist: player_scor.map(|p| p.m_lap_dist as f32).unwrap_or(0.0),
            lap_dist_est: lap_dist_est as f32,
            throttle: t.m_unfiltered_throttle as f32,
            brake: t.m_unfiltered_brake as f32,
            steering: t.m_unfiltered_steering as f32,
            clutch: t.m_unfiltered_clutch as f32,
            fuel: fuel as f32,
            fuel_capacity: t.m_fuel_capacity as f32,
            fuel_consumption: avg_conso as f32,
            fuel_laps_remaining: laps_left as f32,
            water_temp: t.m_engine_water_temp as f32,
            oil_temp: t.m_engine_oil_temp as f32,
            engine_torque: t.m_engine_torque as f32,
            turbo_boost: t.m_turbo_boost_pressure as f32,
            rear_brake_bias: t.m_rear_brake_bias as f32,
            speed_limiter: t.m_speed_limiter != 0,
            headlights: t.m_headlights != 0,
            overheating: t.m_overheating != 0,
            anti_stall: t.m_anti_stall_activated != 0,
            front_flap: t.m_front_flap_activated != 0,
            rear_flap: t.m_rear_flap_activated != 0,
            front_compound: c_str(&t.m_front_tire_compound_name),
            rear_compound: c_str(&t.m_rear_tire_compound_name),
            // m_local_accel est en m/s² dans le repère local rF2/LMU
            // (x = GAUCHE, y = haut, z = ARRIÈRE). On convertit en g (÷ 9.80665)
            // et on inverse les deux axes : accélération positive (freinage négatif),
            // latéral positif vers la droite. Vérifié sur une capture LMU du
            // 2026-12-19 : braquage à droite → accel.x < 0 sur 244 mesures sur 245
            // (audit L-7 ; avant, la force G latérale était en miroir).
            g_long: (-t.m_local_accel.z / 9.80665) as f32,
            g_lat: (-t.m_local_accel.x / 9.80665) as f32,
            g_vert: (t.m_local_accel.y / 9.80665) as f32,
            last_impact_magnitude: t.m_last_impact_magnitude as f32,
            damage_total,
            damage_zones: dent,
            part_detached: t.m_detached != 0,
            wheels,
            yaw_rate: t.m_local_rot.y.abs() as f32,
            body_slip: slip_angle_deg(t.m_local_vel.x, t.m_local_vel.z),
            front_ride_height: t.m_front_ride_height as f32,
            rear_ride_height: t.m_rear_ride_height as f32,
        }
    });
    state.last_lap_num = player_tele.map(|t| t.m_lap_number).unwrap_or(0);
    if player_tele.is_none() {
        state.lap_seen = false;
    }

    // Chrono du tour à la cadence de la télémétrie (≈ 20 Hz), apparié à la distance du
    // même bloc ; celui du scoring (≈ 5 Hz) décalait le delta jusqu'à 0,2 s (audit L-1).
    let tele_lap_time = player_tele
        .map(|t| if t.m_lap_start_et > 0.0 && t.m_elapsed_time > t.m_lap_start_et { t.m_elapsed_time - t.m_lap_start_et } else { 0.0 })
        .unwrap_or(0.0);

    // ── Joueur (bloc scoring) ────────────────────────────────────────────────
    let player = player_scor.map(|p| {
        let s1 = p.m_last_sector1;
        let s2 = if p.m_last_sector2 > 0.0 && p.m_last_sector1 > 0.0 {
            p.m_last_sector2 - p.m_last_sector1
        } else {
            0.0
        };
        let s3 = if p.m_last_lap_time > 0.0 && p.m_last_sector2 > 0.0 {
            p.m_last_lap_time - p.m_last_sector2
        } else {
            0.0
        };
        if p.m_best_lap_time <= 0.0 {
            state.best_s1 = 0.0;
            state.best_s2 = 0.0;
            state.best_s3 = 0.0;
        } else {
            if s1 > 0.0 && (state.best_s1 == 0.0 || s1 < state.best_s1) {
                state.best_s1 = s1;
            }
            if s2 > 0.0 && (state.best_s2 == 0.0 || s2 < state.best_s2) {
                state.best_s2 = s2;
            }
            if s3 > 0.0 && (state.best_s3 == 0.0 || s3 < state.best_s3) {
                state.best_s3 = s3;
            }
        }
        // Delta au meilleur tour : on privilégie `mDeltaBest` natif LMU (delta
        // roulant, comme le HUD en jeu) quand dispo ; sinon estimation rF2
        // (`m_estimated_lap_time − m_best_lap_time`, plus grossière).
        let est = p.m_estimated_lap_time;
        let best = p.m_best_lap_time;
        let delta = match lmu_elec.as_ref() {
            Some(e) if p.m_in_pits == 0 => e.delta_best as f64,
            _ if est > 0.0 && best > 0.0 && p.m_in_pits == 0 => est - best,
            _ => 0.0,
        };
        LivePlayer {
            driver: c_str(&p.m_driver_name),
            vehicle: c_str(&p.m_vehicle_name),
            position: p.m_place,
            last_lap_time: p.m_last_lap_time as f32,
            best_lap_time: p.m_best_lap_time as f32,
            // Temps écoulé sur le tour en cours = ET courant − ET de début de tour.
            // (mTimeIntoLap de rF2 est peu fiable pour le joueur et garde une valeur
            // résiduelle au départ ; m_lap_start_et donne le vrai chrono du tour.)
            current_lap_time: if tele_lap_time > 0.0 {
                tele_lap_time as f32
            } else if p.m_lap_start_et > 0.0 && current_et > p.m_lap_start_et {
                (current_et - p.m_lap_start_et) as f32
            } else {
                0.0
            },
            last_sectors: [s1 as f32, s2 as f32, s3 as f32],
            best_sectors: [
                state.best_s1 as f32,
                state.best_s2 as f32,
                state.best_s3 as f32,
            ],
            lap_delta: delta as f32,
            total_laps: p.m_total_laps as i32,
            num_pitstops: p.m_num_pitstops as i32,
            num_penalties: p.m_num_penalties as i32,
            pit_state: p.m_pit_state,
            flag: p.m_flag,
            finish_status: p.m_finish_status,
            count_lap_flag: p.m_count_lap_flag,
            pit_lap_dist: p.m_pit_lap_dist,
            cur_sectors: current_sectors(p.m_sector, p.m_cur_sector1, p.m_cur_sector2),
        }
    });

    // ── Classement complet + tracé ───────────────────────────────────────────
    // Réinitialise l'accumulation du tracé si le circuit/la session change.
    let track_name = c_str(&scor_info.m_track_name);
    let session_key = format!("{}_{}", track_name, scor_info.m_session);
    if session_key != state.track_key {
        state.track_key = session_key;
        state.track_slug = track_slug(&track_name);
        // Recharge le tracé persistant du circuit (conservé entre sessions).
        state.track_buckets = match &state.tracks_dir {
            Some(dir) => load_track(dir, &state.track_slug),
            None => HashMap::new(),
        };
        state.last_saved = state.track_buckets.len();
        state.track_alts = match &state.tracks_dir {
            Some(dir) => load_alts(dir, &state.track_slug),
            None => HashMap::new(),
        };
        state.alts_saved = complete_alts(&state.track_alts);
        state.alts_dirty = false;
        state.sector_bounds = match &state.tracks_dir {
            Some(dir) => load_sectors(dir, &state.track_slug),
            None => [(0.0, 0); 2],
        };
        state.last_sector.clear();
        state.sector_challengers = [(0.0, 0); 2];
        state.sectors_saved = state.sector_bounds[0].1 + state.sector_bounds[1].1;
        // Tracé du jeu : réexaminé pour ce circuit.
        state.game_map_gen = 0;
        state.game_poly = None;
        state.align_samples.clear();
        state.game_filled = false;
        state.pit_lane.clear();
        state.pit_spots.clear();
        state.mini = None;
        state.class_best.clear();
        // Nouvelle session → la mesure de consommation repart de zéro (une
        // référence carburant de l'ancienne session fausserait le 1er tour).
        state.fuel_at_lap_start = 0.0;
        state.lap_fuel_history.clear();
        state.lap_touched_pits = false;
        state.lap_neutralised = false;
        state.fuel_from_line = false;
        // Nouvelle session → on recalibre le spotter (autre voiture possible).
        state.spotter = SpotterCalib::default();
        state.trail.clear();
    }

    // ── Spotter de proximité (toutes les voitures de la télémétrie) ──────────
    let (nearby, spotter_calibrated, approaching) = match (player_tele.as_ref(), tele_buf.as_ref()) {
        (Some(pt), Some(buf)) => {
            state.spotter.observe(
                vec3_arr(pt.m_local_vel),
                pt.m_local_accel.x,
                pt.m_unfiltered_steering,
            );
            // Stands/garage par id (scoring). Une voiture absente du scoring
            // (slot télémétrie périmé) est ignorée.
            let mut in_pits_by_id: HashMap<i32, bool> = HashMap::new();
            for i in 0..n {
                if let Some(v) = veh_scor(i) {
                    in_pits_by_id.insert(v.m_id, v.m_in_pits != 0 || v.m_in_garage_stall != 0);
                }
            }
            let player_in_pits = in_pits_by_id.get(&player_id).copied().unwrap_or(false);
            let tele_n: i32 =
                unsafe { read_at(buf, offset_of!(Telemetry, _num)) }.unwrap_or(0);
            let tele_n = (tele_n.max(0) as usize).min(MAX_VEH);
            let base = offset_of!(Telemetry, m_vehicles);
            let others = (0..tele_n)
                .filter_map(|i| unsafe {
                    read_at::<VehicleTelemetry>(buf, base + i * size_of::<VehicleTelemetry>())
                })
                .filter(|t| t.m_id != player_id)
                .filter(|t| match in_pits_by_id.get(&t.m_id) {
                    Some(&in_pits) => player_in_pits || !in_pits,
                    None => false,
                })
                .map(|t| (t.m_id, CarSample::from_tele(&t)))
                .collect::<Vec<_>>();
            let (fwd, right) = state.spotter.signs();
            let me = CarSample::from_tele(pt);
            push_trail(&mut state.trail, me);
            (
                compute_nearby(&me, others.iter().copied(), fwd, right),
                state.spotter.calibrated(),
                compute_approaching(&me, &others, &state.trail, fwd, right),
            )
        }
        _ => (Vec::new(), state.spotter.calibrated(), Vec::new()),
    };
    // Tracé du jeu (pont REST) : relu seulement quand un nouveau tracé arrive.
    let lap_len = scor_info.m_lap_dist;
    let map_gen = lmu_rest::track_map_generation();
    if map_gen != state.game_map_gen && !state.game_filled {
        state.game_map_gen = map_gen;
        if let Some(map) = lmu_rest::track_map() {
            let same_name = track_slug(&map.track) == state.track_slug;
            if let Some(poly) = Polyline::closed(map.racing) {
                let same_len = lap_len > 0.0 && ((poly.length() - lap_len) / lap_len).abs() < 0.15;
                if same_name || (map.track.is_empty() && same_len) {
                    state.pit_lane = thin(&map.pit_lane, 15.0);
                    state.pit_spots = map
                        .spots
                        .iter()
                        .map(|(k, p)| PitSpot { kind: *k, x: p[0], z: p[1] })
                        .collect();
                    state.game_poly = Some(poly);
                    state.align_samples.clear();
                }
            }
        }
    }

    // Pédales et gommes de chaque voiture (télémétrie) : freinages comparés au
    // plateau, gomme affichée dans le relatif et le classement.
    let pedals_by_id: HashMap<i32, (f32, f32, String, String)> = match tele_buf.as_ref() {
        Some(buf) => {
            let tele_n: i32 = unsafe { read_at(buf, offset_of!(Telemetry, _num)) }.unwrap_or(0);
            let tele_n = (tele_n.max(0) as usize).min(MAX_VEH);
            let base = offset_of!(Telemetry, m_vehicles);
            (0..tele_n)
                .filter_map(|i| unsafe {
                    read_at::<VehicleTelemetry>(buf, base + i * size_of::<VehicleTelemetry>())
                })
                .map(|t| {
                    (
                        t.m_id,
                        (
                            t.m_unfiltered_brake as f32,
                            t.m_unfiltered_throttle as f32,
                            c_str(&t.m_front_tire_compound_name),
                            c_str(&t.m_rear_tire_compound_name),
                        ),
                    )
                })
                .collect()
        }
        None => HashMap::new(),
    };

    let mut standings: Vec<LiveStanding> = Vec::new();
    let (mut min_x, mut max_x, mut min_z, mut max_z) =
        (f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY);
    // Bornes de secteurs : seulement drapeau vert / FCY (pas grille ni formation).
    let green = matches!(scor_info.m_game_phase, 5 | 6);
    if state.mini.as_ref().map(|m| (m.lap_len() - lap_len).abs() > 1.0).unwrap_or(true) {
        state.mini = MiniSectors::new(lap_len);
    }

    for i in 0..n {
        let v = match veh_scor(i) {
            Some(v) if v.m_place > 0 => v,
            _ => continue,
        };
        let s1 = v.m_last_sector1;
        let s2 = if v.m_last_sector2 > 0.0 {
            v.m_last_sector2 - v.m_last_sector1
        } else {
            0.0
        };
        let s3 = if v.m_last_lap_time > 0.0 && v.m_last_sector2 > 0.0 {
            v.m_last_lap_time - v.m_last_sector2
        } else {
            0.0
        };
        let pos = v.m_pos;
        min_x = min_x.min(pos.x);
        max_x = max_x.max(pos.x);
        min_z = min_z.min(pos.z);
        max_z = max_z.max(pos.z);

        // Accumulation du tracé (résolution 20 m, hors stands, moyenne 2 passages).
        let lap_dist = v.m_lap_dist;
        if let Some(m) = state.mini.as_mut() {
            m.push(v.m_id, lap_dist, scor_info.m_current_et, green && v.m_in_pits == 0 && lap_dist > 0.0);
        }
        if lap_dist > 0.0 && v.m_in_pits == 0 {
            state.record_sector(v.m_id, v.m_sector, lap_dist, green);
            // Échantillons de recalage du tracé du jeu (espacés d'au moins 50 m).
            if state.game_poly.is_some()
                && state.align_samples.len() < 40
                && state.align_samples.iter().all(|(_, d)| (d - lap_dist).abs() >= 50.0)
            {
                state.align_samples.push(([pos.x, pos.z], lap_dist));
            }
            let bucket = (lap_dist / 20.0) as i64;
            let entry = state.track_buckets.entry(bucket).or_insert(([pos.x, pos.z], 0));
            if entry.1 < 2 {
                let c = entry.1 as f64;
                entry.0 = [
                    (entry.0[0] * c + pos.x) / (c + 1.0),
                    (entry.0[1] * c + pos.z) / (c + 1.0),
                ];
                entry.1 += 1;
            }
            let alt = state.track_alts.entry(bucket).or_insert((pos.y, 0));
            if alt.1 < ALT_MAX_PASSES {
                let c = alt.1 as f64;
                alt.0 = (alt.0 * c + pos.y) / (c + 1.0);
                alt.1 += 1;
                state.alts_dirty = true;
            }
        }

        standings.push(LiveStanding {
            position: v.m_place,
            class_position: 0,
            driver: c_str(&v.m_driver_name),
            vehicle_name: c_str(&v.m_vehicle_name),
            vehicle_class: c_str(&v.m_vehicle_class),
            last_lap_time: v.m_last_lap_time as f32,
            best_lap_time: v.m_best_lap_time as f32,
            time_behind_leader: v.m_time_behind_leader as f32,
            laps_behind_leader: v.m_laps_behind_leader,
            time_behind_next: v.m_time_behind_next as f32,
            is_player: v.m_is_player != 0,
            control: v.m_control as i8,
            in_pits: v.m_in_pits != 0,
            in_garage: v.m_in_garage_stall != 0,
            current_sector: v.m_sector,
            last_s1: s1 as f32,
            last_s2: s2 as f32,
            last_s3: s3 as f32,
            is_class_best_lap: false,
            is_class_best_s1: false,
            is_class_best_s2: false,
            is_class_best_s3: false,
            total_laps: v.m_total_laps as i32,
            num_pitstops: v.m_num_pitstops as i32,
            num_penalties: v.m_num_penalties as i32,
            pos_x: pos.x,
            pos_z: pos.z,
            finish_status: v.m_finish_status,
            lap_dist: lap_dist as f32,
            path_lateral: { v.m_path_lateral } as f32,
            track_edge: { v.m_track_edge } as f32,
            pit_state: v.m_pit_state,
            id: v.m_id,
            mini: state.mini.as_ref().map(|m| m.times(v.m_id)).unwrap_or_default(),
            brake: pedals_by_id.get(&v.m_id).map(|p| p.0).filter(|x| x.is_finite() && (0.0..=1.0).contains(x)),
            throttle: pedals_by_id.get(&v.m_id).map(|p| p.1).filter(|x| x.is_finite() && (0.0..=1.0).contains(x)),
            steam_id: steam_ids
                .get(&v.m_id)
                .filter(|(_, n)| *n == c_str(&v.m_driver_name))
                .map(|(s, _)| s.to_string())
                .unwrap_or_default(),
            front_compound: pedals_by_id.get(&v.m_id).map(|p| p.2.clone()).unwrap_or_default(),
            rear_compound: pedals_by_id.get(&v.m_id).map(|p| p.3.clone()).unwrap_or_default(),
            vehicle_model: state.models.by_id.get(&{ v.m_id }).cloned().unwrap_or_default(),
        });
    }

    // Positions par classe + records de classe.
    state.class_best.note_time(scor_info.m_current_et);
    let classes: Vec<String> =
        standings.iter().map(|s| s.vehicle_class.clone()).collect();
    for class in classes.iter().collect::<std::collections::HashSet<_>>() {
        let mut idxs: Vec<usize> = (0..standings.len())
            .filter(|&i| &standings[i].vehicle_class == class)
            .collect();
        idxs.sort_by_key(|&i| standings[i].position);
        let best = |sel: &dyn Fn(&LiveStanding) -> f32| -> f32 {
            idxs.iter()
                .map(|&i| sel(&standings[i]))
                .filter(|&v| v > 0.0)
                .fold(f32::INFINITY, f32::min)
        };
        let bl = best(&|s| s.best_lap_time);
        for &i in &idxs {
            let s = &standings[i];
            state.class_best.note(class, [s.last_s1, s.last_s2, s.last_s3]);
        }
        for (rank, &i) in idxs.iter().enumerate() {
            let s = &mut standings[i];
            s.class_position = (rank + 1) as u8;
            s.is_class_best_lap = s.best_lap_time > 0.0 && s.best_lap_time == bl;
            // Violet : ce dernier secteur est le meilleur de la classe sur la séance.
            [s.is_class_best_s1, s.is_class_best_s2, s.is_class_best_s3] =
                state.class_best.flags(class, [s.last_s1, s.last_s2, s.last_s3]);
        }
    }
    standings.sort_by_key(|s| s.position);

    let track_layout = if min_x.is_finite() {
        Some(TrackBounds {
            min_x,
            max_x,
            min_z,
            max_z,
        })
    } else {
        None
    };
    if !state.game_filled && state.align_samples.len() >= 4 {
        if let Some(poly) = state.game_poly.take() {
            match track_align::align(&poly, &state.align_samples, lap_len) {
                Some(a) => {
                    fill_from_game(&mut state.track_buckets, &poly, &a, lap_len);
                    let n = (lap_len / 20.0).ceil() as i64;
                    state.track_alts.retain(|k, _| *k < n);
                    state.game_filled = true;
                    state.align_samples.clear();
                }
                None => {
                    // Pas encore d'accord : on garde le tracé et on réessaie
                    // avec d'autres échantillons (fenêtre glissante).
                    if state.align_samples.len() >= 40 {
                        state.align_samples.drain(..20);
                    }
                    state.game_poly = Some(poly);
                }
            }
        }
    }

    let mut sorted: Vec<(i64, [f64; 2])> = state
        .track_buckets
        .iter()
        .map(|(&k, &(p, _))| (k, p))
        .collect();
    sorted.sort_by_key(|(k, _)| *k);
    // Distance-tour du centre de chaque bucket (clé = lapDist/20) — alignée
    // 1:1 avec track_points (smooth_loop préserve la longueur).
    let track_dists: Vec<f64> = sorted.iter().map(|(k, _)| *k as f64 * 20.0 + 10.0).collect();
    let raw_points: Vec<[f64; 2]> = sorted.into_iter().map(|(_, p)| p).collect();
    let track_points = smooth_loop(&raw_points, 1);

    // Persistance périodique du tracé (toutes les ~3 s, si enrichi).
    state.frames = state.frames.wrapping_add(1);
    if let Some(dir) = &state.tracks_dir {
        let sectors_n = state.sector_bounds[0].1 + state.sector_bounds[1].1;
        let grown = state.track_buckets.len() > state.last_saved + 10;
        // Bornes de secteurs : réécrites au plus toutes les ~60 s si affinées.
        let sectors_new = state.frames % 1200 == 0 && sectors_n > state.sectors_saved;
        if (state.frames % 60 == 0 && grown) || sectors_new {
            save_track(dir, &state.track_slug, &state.track_buckets, &state.sector_bounds);
            state.last_saved = state.track_buckets.len();
            state.sectors_saved = sectors_n;
        }
        // Altitudes : dès que 10 buckets de plus sont complets (~3 s), sinon
        // au plus toutes les ~60 s si les moyennes se sont affinées.
        let alts_tick = state.frames % 60 == 30;
        if state.alts_dirty && (alts_tick || state.frames % 1200 == 600) {
            let alts_n = complete_alts(&state.track_alts);
            if alts_n > state.alts_saved + 10 || state.frames % 1200 == 600 {
                save_alts(dir, &state.track_slug, &state.track_alts);
                state.alts_saved = alts_n;
                state.alts_dirty = false;
            }
        }
    }

    // ── Extended ─────────────────────────────────────────────────────────────
    let extended = ext_buf.as_ref().and_then(|buf| {
        let physics: PhysicsOptions =
            unsafe { read_at(buf, offset_of!(Extended, m_physics))? };
        let pit_speed: f32 =
            unsafe { read_at(buf, offset_of!(Extended, m_current_pit_speed_limit))? };
        let status: [u8; 128] =
            unsafe { read_at(buf, offset_of!(Extended, m_status_message))? };
        let history: [u8; 128] =
            unsafe { read_at(buf, offset_of!(Extended, m_last_history_message))? };
        let history_ticks: f64 = unsafe {
            read_at(buf, offset_of!(Extended, m_ticks_last_history_message_updated))
        }
        .unwrap_or(0.0);
        let version: [u8; 12] =
            unsafe { read_at(buf, offset_of!(Extended, m_version))? };
        let (dmg_max, dmg_accum) = if player_id >= 0 && (player_id as usize) < 512 {
            let off = offset_of!(Extended, m_tracked_damages)
                + (player_id as usize) * size_of::<TrackedDamage>();
            unsafe {
                read_at::<TrackedDamage>(buf, off)
                    .map(|d| {
                        (
                            d.m_max_impact_magnitude as f32,
                            d.m_accumulated_impact_magnitude as f32,
                        )
                    })
                    .unwrap_or((0.0, 0.0))
            }
        } else {
            (0.0, 0.0)
        };
        Some(LiveExtended {
            // ABS/TC = vraies maps embarquées (LMU_Data) quand dispo, sinon 0.
            // On n'utilise PLUS `physics.m_*` (aides de difficulté rF2, ≠ maps voiture).
            tc: lmu_elec.as_ref().map(|e| e.tc).unwrap_or(0),
            abs: lmu_elec.as_ref().map(|e| e.abs).unwrap_or(0),
            tc_max: lmu_elec.as_ref().map(|e| e.tc_max).unwrap_or(0),
            abs_max: lmu_elec.as_ref().map(|e| e.abs_max).unwrap_or(0),
            tc_slip: lmu_elec.as_ref().map(|e| e.tc_slip).unwrap_or(0),
            tc_slip_max: lmu_elec.as_ref().map(|e| e.tc_slip_max).unwrap_or(0),
            tc_cut: lmu_elec.as_ref().map(|e| e.tc_cut).unwrap_or(0),
            tc_cut_max: lmu_elec.as_ref().map(|e| e.tc_cut_max).unwrap_or(0),
            motor_map: lmu_elec.as_ref().map(|e| e.motor_map).unwrap_or(0),
            virtual_energy: lmu_elec.as_ref().map(|e| e.virtual_energy).unwrap_or(0.0),
            state_of_charge: lmu_elec.as_ref().map(|e| e.state_of_charge).unwrap_or(0.0),
            regen: lmu_elec.as_ref().map(|e| e.regen).unwrap_or(0.0),
            battery_charge: lmu_elec.as_ref().map(|e| e.battery_charge).unwrap_or(0.0),
            boost_state: lmu_elec.as_ref().map(|e| e.boost_state).unwrap_or(0),
            lift_coast: lmu_elec.as_ref().map(|e| e.lift_coast).unwrap_or(0),
            track_limits: lmu_elec.as_ref().map(|e| e.track_limits).unwrap_or(0),
            track_limits_per_penalty: lmu_elec
                .as_ref()
                .map(|e| e.track_limits_per_penalty)
                .unwrap_or(0),
            track_limits_per_point: lmu_elec.as_ref().map(|e| e.track_limits_per_point).unwrap_or(0),
            // Le jeu donne un écart négatif pour la voiture de devant : le signe est retiré ici,
            // une fois pour tous les lecteurs (audit 2027-01-01, K-2).
            gap_ahead: lmu_elec.as_ref().map(|e| sane_gap(e.gap_ahead.abs())).unwrap_or(0.0),
            gap_behind: lmu_elec.as_ref().map(|e| sane_gap(e.gap_behind.abs())).unwrap_or(0.0),
            lap_invalidated: lmu_elec.as_ref().is_some_and(|e| e.lap_invalidated == 1),
            abs_active: lmu_elec.as_ref().is_some_and(|e| e.abs_active == 1),
            tc_active: lmu_elec.as_ref().is_some_and(|e| e.tc_active == 1),
            motor_map_max: lmu_elec
                .as_ref()
                .map(|e| if e.motor_map_max <= 60 && e.motor_map <= e.motor_map_max { e.motor_map_max } else { 0 })
                .unwrap_or(0),
            migration: lmu_elec.as_ref().map(|e| lmu_step(e.migration, e.migration_max).0).unwrap_or(0),
            migration_max: lmu_elec.as_ref().map(|e| lmu_step(e.migration, e.migration_max).1).unwrap_or(0),
            front_arb: lmu_elec.as_ref().map(|e| lmu_step(e.front_arb, e.front_arb_max).0).unwrap_or(0),
            front_arb_max: lmu_elec.as_ref().map(|e| lmu_step(e.front_arb, e.front_arb_max).1).unwrap_or(0),
            rear_arb: lmu_elec.as_ref().map(|e| lmu_step(e.rear_arb, e.rear_arb_max).0).unwrap_or(0),
            rear_arb_max: lmu_elec.as_ref().map(|e| lmu_step(e.rear_arb, e.rear_arb_max).1).unwrap_or(0),
            gap_place_ahead: lmu_elec.as_ref().map(|e| sane_gap(e.gap_place_ahead)).unwrap_or(0.0),
            gap_place_behind: lmu_elec.as_ref().map(|e| sane_gap(e.gap_place_behind)).unwrap_or(0.0),
            vehicle_model: lmu_elec.as_ref().map(|e| e.vehicle_model.clone()).unwrap_or_default(),
            vehicle_class: lmu_elec
                .as_ref()
                .and_then(|e| lmu_class_label(e.vehicle_class))
                .map(str::to_string),
            session_time_left: lmu_elec
                .as_ref()
                .map(|e| if e.session_left.is_finite() && e.session_left > 0.0 { e.session_left } else { 0.0 })
                .unwrap_or(0.0),
            time_of_day: lmu_elec.as_ref().map(|e| if e.time_of_day.is_finite() { e.time_of_day } else { 0.0 }).unwrap_or(0.0),
            steward_results_dir: lmu_paths.1.clone(),
            fixed_setup: lmu_elec.as_ref().and_then(|e| match e.fixed_setup {
                0 => Some(false),
                1 => Some(true),
                _ => None,
            }),
            track_grip_level: lmu_elec.as_ref().map(|e| e.track_grip).filter(|g| *g <= 4),
            stability_control: physics.m_stability_control,
            auto_shift: physics.m_auto_shift,
            auto_clutch: physics.m_auto_clutch,
            fuel_mult: physics.m_fuel_mult,
            tire_mult: physics.m_tire_mult,
            pit_speed_limit: pit_speed,
            status_message: c_str(&status),
            damage_max_impact: dmg_max,
            damage_accum_impact: dmg_accum,
            game_version: c_str(&version),
            history_message: c_str(&history),
            history_ticks,
        })
    });

    // ── Règlement de piste ───────────────────────────────────────────────────
    let rules = rules_buf.as_ref().and_then(|buf| extract_rules(buf, player_id));

    let wind = scor_info.m_wind;
    LiveData {
        connected: true,
        paused: false,
        telemetry,
        player,
        session: Some(LiveSession {
            track: track_name,
            session: scor_info.m_session,
            session_time: current_et,
            end_et: scor_info.m_end_et,
            max_laps: scor_info.m_max_laps,
            num_vehicles: n as i32,
            track_length: scor_info.m_lap_dist,
            game_phase: scor_info.m_game_phase,
            game_mode: scor_info.m_game_mode,
        }),
        standings,
        weather: Some(LiveWeather {
            air_temp: scor_info.m_ambient_temp as f32,
            track_temp: track_temp as f32,
            wind_speed: ((wind.x * wind.x + wind.y * wind.y + wind.z * wind.z).sqrt()
                * 3.6) as f32,
            wind_dir_deg: ((wind.x.atan2(wind.z).to_degrees() + 360.0) % 360.0) as f32,
            rain: scor_info.m_raining as f32,
            path_wetness_avg: scor_info.m_avg_path_wetness as f32,
            path_wetness_max: scor_info.m_max_path_wetness as f32,
        }),
        flags: Some(LiveFlags {
            game_phase: scor_info.m_game_phase,
            yellow_flag_state: scor_info.m_yellow_flag_state,
            sector_flags: scor_info.m_sector_flag,
            start_light: scor_info.m_start_light,
            num_red_lights: scor_info.m_num_red_lights,
        }),
        extended,
        track_layout,
        track_points,
        track_dists,
        nearby,
        spotter_calibrated,
        approaching,
        game_events,
        pit_lane_points: state.pit_lane.clone(),
        pit_spots: state.pit_spots.clone(),
        mini_zone_len: state.mini.as_ref().map(|m| m.zone_len()).unwrap_or(0.0),
        sector_dists: state.sector_dists(),
        track_from_game: state.game_filled,
        rest: None,
        diag: LiveDiag {
            lmu_data: lmu_state.label().to_string(),
            rules: rules.is_some(),
            source: if native_used { "native" } else { "plugin" }.to_string(),
            ..Default::default()
        },
        rules,
        player_in_garage_stall: player_scor.is_some_and(|p| p.m_in_garage_stall != 0),
        game_replay: false,
        game_screen: None,
    }
}

/// Règlement de piste lu dans la zone « Rules ». Les participants (ordre figé)
/// ne sont transmis que hors course normale (`stage` ≠ 2) : inutiles en course,
/// ils alourdiraient chaque trame.
fn extract_rules(buf: &[u8], player_id: i32) -> Option<LiveRules> {
    let tr: TrackRules = unsafe { read_at(buf, offset_of!(Rules, m_track_rules))? };
    let n = (tr.m_num_participants.max(0) as usize).min(MAX_VEH);
    let base = offset_of!(Rules, m_participants);
    let stride = size_of::<TrackRulesParticipant>();
    let mut participants = Vec::new();
    let mut player_message = String::new();
    for i in 0..n {
        let Some(p) = (unsafe { read_at::<TrackRulesParticipant>(buf, base + i * stride) }) else {
            break;
        };
        if p.m_id == player_id {
            player_message = c_str(&p.m_message);
        }
        if tr.m_stage != 2 {
            participants.push(LiveRulesParticipant {
                id: p.m_id,
                place: p.m_place,
                relative_laps: p.m_relative_laps,
                column: p.m_column_assignment,
                position_assignment: p.m_position_assignment,
                pits_open: p.m_pits_open != 0,
            });
        }
    }
    Some(LiveRules {
        stage: tr.m_stage,
        pole_column: tr.m_pole_column,
        safety_car_exists: tr.m_safety_car_exists != 0,
        safety_car_active: tr.m_safety_car_active != 0,
        safety_car_laps: tr.m_safety_car_laps,
        safety_car_lap_dist: tr.m_safety_car_lap_dist,
        safety_car_speed: tr.m_safety_car_speed,
        pit_lane_start_dist: tr.m_pit_lane_start_dist,
        yellow_flag_state: tr.m_yellow_flag_state,
        yellow_flag_laps: tr.m_yellow_flag_laps,
        message: c_str(&tr.m_message),
        player_message,
        participants,
    })
}

// ═══════════════════════════════════════════════════════════════════════════
// Captures brutes : enregistrement et rejeu (cf. `shm.rs`)
// ═══════════════════════════════════════════════════════════════════════════

/// Ordre transmis au thread de lecture (il possède le lecteur).
enum ShmCmd {
    Record(PathBuf),
    StopRecord,
    Replay(PathBuf),
    StopReplay,
}

static SHM_CMDS: Mutex<Vec<ShmCmd>> = Mutex::new(Vec::new());

/// État des captures, publié par le thread de lecture (`shm_status`).
#[derive(Debug, Clone, Default, Serialize)]
pub struct ShmStatus {
    pub recording: Option<String>,
    pub recording_s: f32,
    pub replaying: Option<String>,
    /// Dernière capture terminée.
    pub last_capture: Option<String>,
    pub error: Option<String>,
}

static SHM_STATUS: Mutex<Option<ShmStatus>> = Mutex::new(None);

fn set_shm_status(shm: &shm::ShmReader) {
    if let Ok(mut g) = SHM_STATUS.lock() {
        let st = g.get_or_insert_with(ShmStatus::default);
        st.recording = shm.recording().map(|(p, _)| p.display().to_string());
        st.recording_s = shm.recording().map(|(_, d)| d.as_secs_f32()).unwrap_or(0.0);
        st.replaying = shm.replay_path().map(|p| p.display().to_string());
    }
}

fn note_shm_result(last: Option<PathBuf>, error: Option<String>) {
    if let Ok(mut g) = SHM_STATUS.lock() {
        let st = g.get_or_insert_with(ShmStatus::default);
        if last.is_some() {
            st.last_capture = last.map(|p| p.display().to_string());
        }
        st.error = error;
    }
}

/// Applique les ordres en attente (appelé par le thread de lecture à chaque trame).
fn apply_shm_cmds(shm: &mut shm::ShmReader) {
    let cmds: Vec<ShmCmd> = match SHM_CMDS.try_lock() {
        Ok(mut g) if !g.is_empty() => std::mem::take(&mut *g),
        _ => {
            if shm.recording().is_some() {
                set_shm_status(shm);
            }
            return;
        }
    };
    for cmd in cmds {
        match cmd {
            ShmCmd::Record(path) => match shm::Recorder::create(&path) {
                Ok(r) => {
                    let _ = shm.stop_recording();
                    shm.start_recording(r);
                    note_shm_result(None, None);
                }
                Err(e) => note_shm_result(None, Some(format!("capture : {e}"))),
            },
            ShmCmd::StopRecord => {
                let done = shm.stop_recording();
                note_shm_result(done, None);
            }
            ShmCmd::Replay(path) => match shm::Replay::open(&path) {
                Ok(r) => {
                    shm.start_replay(r);
                    note_shm_result(None, None);
                }
                Err(e) => note_shm_result(None, Some(format!("rejeu : {e}"))),
            },
            ShmCmd::StopReplay => shm.stop_replay(),
        }
    }
    set_shm_status(shm);
}

fn push_shm_cmd(cmd: ShmCmd) -> Result<(), AppError> {
    SHM_CMDS
        .lock()
        .map_err(|e| AppError::Internal(format!("shm cmds: {e}")))?
        .push(cmd);
    Ok(())
}

/// Démarre une capture brute (10 min max) dans `<app_data>/replays/`. Elle ne
/// tourne que pendant que le flux live est actif (page Live, overlays, régie).
#[tauri::command]
pub fn shm_record_start(app: AppHandle) -> Result<String, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Internal(format!("app data: {e}")))?
        .join("replays");
    let path = shm::new_capture_path(&dir);
    push_shm_cmd(ShmCmd::Record(path.clone()))?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn shm_record_stop() -> Result<(), AppError> {
    push_shm_cmd(ShmCmd::StopRecord)
}

/// Rejoue une capture à la place du jeu (le pont REST reste coupé pendant le rejeu).
#[tauri::command]
pub fn shm_replay_start(path: String) -> Result<(), AppError> {
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err(AppError::NotFound(format!("capture introuvable : {path}")));
    }
    push_shm_cmd(ShmCmd::Replay(p))
}

#[tauri::command]
pub fn shm_replay_stop() -> Result<(), AppError> {
    push_shm_cmd(ShmCmd::StopReplay)
}

#[tauri::command]
pub fn shm_status() -> ShmStatus {
    SHM_STATUS.lock().ok().and_then(|g| g.clone()).unwrap_or_default()
}

// ═══════════════════════════════════════════════════════════════════════════
// Commandes Tauri
// ═══════════════════════════════════════════════════════════════════════════

static LIVE_POLLING: AtomicBool = AtomicBool::new(false);
// Consommateurs du flux `live-data`, comptés **par fenêtre** (`main` pour la page
// Live, `overlay` pour la fenêtre transparente). Le thread de polling est un
// singleton partagé : il ne doit s'arrêter que lorsque PLUS AUCUNE fenêtre ne
// l'utilise (sinon l'overlay in-game se figeait dès qu'on quittait la page Live).
//
// Pourquoi une map par fenêtre et non un simple compteur : la fenêtre overlay est
// **détruite** sans que le nettoyage React ait lieu, donc son `stop_live_polling`
// n'arrivait jamais — le thread continuait d'émettre à 20 Hz vers toutes les
// fenêtres pour le reste de la session (CPU + sérialisation inutiles pendant la
// course), et chaque réouverture ajoutait un consommateur fantôme de plus.
// `release_window(label)`, appelé sur `WindowEvent::Destroyed`, purge d'un coup
// toutes les souscriptions de la fenêtre morte, quoi qu'ait fait le frontend.
static LIVE_CONSUMERS: Mutex<Option<HashMap<String, usize>>> = Mutex::new(None);
static POLL_STATE: Mutex<Option<PollState>> = Mutex::new(None);

/// Dernière trame émise par le flux live, avec son heure. `get_live_data`
/// (questions à la demande : spotter, coach vocal, Coach IA) la renvoie quand le
/// flux tourne, pour voir **les mêmes** données que la page Live : son propre
/// `PollState` ne relit pas le tracé sauvegardé (carte du jeu, bornes de
/// secteurs) et ré-apprenait tout de zéro (relevé 2026-10-16 : borne S2 à
/// 2 590 m au lieu de 2 540, carte de 3 points après un redémarrage).
static LAST_FRAME: Mutex<Option<(Instant, LiveData)>> = Mutex::new(None);
/// Âge maximal de la dernière trame pour la réutiliser.
const LAST_FRAME_MAX_AGE: Duration = Duration::from_millis(1500);

/// Génération du thread de polling. Incrémentée à chaque démarrage : un thread
/// d'une génération périmée s'arrête de lui-même. Évite la course
/// `stop` → `start` rapide, où l'ancien thread (encore dans son `sleep`)
/// écrasait le drapeau du nouveau, laissant l'app sans aucun thread actif.
static LIVE_GEN: AtomicUsize = AtomicUsize::new(0);

/// Nombre total de consommateurs, toutes fenêtres confondues.
fn live_consumers_total(map: &HashMap<String, usize>) -> usize {
    map.values().sum()
}

/// Retire **toutes** les souscriptions d'une fenêtre et arrête le thread s'il
/// ne reste plus personne. Appelé à la destruction d'une fenêtre (`lib.rs`).
pub fn release_window(label: &str) {
    let Ok(mut guard) = LIVE_CONSUMERS.lock() else {
        return;
    };
    let map = guard.get_or_insert_with(HashMap::new);
    if map.remove(label).is_none() {
        return;
    }
    if live_consumers_total(map) == 0 {
        LIVE_POLLING.store(false, Ordering::SeqCst);
    }
}

/// Un fichier météo scénarisé `.wet` du dossier `Settings/<Circuit>/`.
#[derive(Debug, Clone, Serialize)]
pub struct WetFile {
    /// Nom du dossier de circuit (ex. « Spa »).
    pub folder: String,
    pub file_name: String,
    /// Date de modification (secondes epoch).
    pub mtime: i64,
    /// Contenu JSON brut (vide si illisible ou trop gros).
    pub content: String,
}

/// Taille max d'un `.wet` lu (les vrais font ~2 Ko).
const WET_MAX_BYTES: u64 = 256 * 1024;

/// Liste les fichiers météo `.wet` de `UserData/player/Settings/*/` (prévision
/// scénarisée : ~5 nœuds par séance, répartis sur la durée). Le choix du fichier
/// de la session courante et l'interpolation se font côté frontend (module pur,
/// testable) ; ici on ne fait que lire le disque. Dossier absent → liste vide.
#[tauri::command]
pub fn list_weather_files(lmu_path: String) -> Result<Vec<WetFile>, AppError> {
    let settings = PathBuf::from(&lmu_path)
        .join("UserData")
        .join("player")
        .join("Settings");
    let mut out = Vec::new();
    let Ok(dirs) = fs::read_dir(&settings) else {
        return Ok(out);
    };
    for dir in dirs.flatten() {
        if !dir.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let folder = dir.file_name().to_string_lossy().to_string();
        let Ok(files) = fs::read_dir(dir.path()) else {
            continue;
        };
        for f in files.flatten() {
            let path = f.path();
            let is_wet = path
                .extension()
                .map(|e| e.eq_ignore_ascii_case("wet"))
                .unwrap_or(false);
            if !is_wet {
                continue;
            }
            let meta = match f.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let content = if meta.len() <= WET_MAX_BYTES {
                fs::read_to_string(&path).unwrap_or_default()
            } else {
                String::new()
            };
            out.push(WetFile {
                folder: folder.clone(),
                file_name: f.file_name().to_string_lossy().to_string(),
                mtime,
                content,
            });
        }
    }
    Ok(out)
}

/// `async` : hors du thread principal. Sans trame récente du flux, la lecture
/// complète de la mémoire partagée se fait ici — sur le thread principal, elle
/// figeait la fenêtre le temps de l'extraction.
#[tauri::command(async)]
pub fn get_live_data() -> Result<LiveData, AppError> {
    if let Ok(g) = LAST_FRAME.lock() {
        if let Some((at, d)) = g.as_ref() {
            if at.elapsed() <= LAST_FRAME_MAX_AGE {
                return Ok(d.clone());
            }
        }
    }
    let mut guard = POLL_STATE
        .lock()
        .map_err(|e| AppError::Internal(format!("live state lock: {e}")))?;
    let state = guard.get_or_insert_with(PollState::new);
    let mut data = read_frame(state);
    data.rest = lmu_rest::live_view();
    Ok(data)
}

/// Le programme du jeu tourne-t-il ? `None` : liste des programmes illisible.
fn game_process() -> Option<bool> {
    super::tools::process_names()
        .map(|names| super::tools::is_process_running(&names, super::tools::LMU_PROCESS))
}

/// Séance en cours, horloge qui avance : le jeu la fait vivre, quel que soit son nom.
fn is_moving(d: &LiveData) -> bool {
    d.connected && d.session.is_some() && !d.paused
}

/// Le jeu est-il ouvert ? Son programme fait foi : la mémoire partagée manque sans plugin, et
/// un autre outil peut la garder ouverte jeu fermé (audit du 01/01, J-3). Elle ne décide que
/// si la liste des programmes est illisible.
fn game_open(process: Option<bool>, shared_memory: bool, moving: bool) -> bool {
    moving || process.unwrap_or(shared_memory)
}

/// Le jeu est-il ouvert, même aux menus ? `async` : parcourt la liste des programmes.
#[tauri::command(async)]
pub fn is_sim_running() -> Result<bool, AppError> {
    let moving = last_frame().is_some_and(|d| is_moving(&d));
    Ok(game_open(game_process(), read_shm(SCORING_MAP, 8).is_some(), moving))
}

/// Au plus une recherche du programme du jeu par… (menus et pause seulement).
const GAME_CHECK: Duration = Duration::from_secs(2);

/// Repère un jeu fermé dont la mémoire partagée est encore là.
#[derive(Default)]
struct GameWatch {
    read_at: Option<Instant>,
    open: bool,
}

impl GameWatch {
    /// Données à écarter ? Cherche le programme seulement si elles n'avancent pas.
    fn gone(&mut self, d: &LiveData, process: impl FnOnce() -> Option<bool>) -> bool {
        if !d.connected || d.diag.replay || is_moving(d) {
            self.read_at = None;
            return false;
        }
        if self.read_at.is_none_or(|t| t.elapsed() >= GAME_CHECK) {
            self.read_at = Some(Instant::now());
            self.open = game_open(process(), true, false);
        }
        !self.open
    }
}

/// Trame du jeu, ou « pas connecté » si le jeu est fermé : sans cela le Live affichait « Le
/// jeu tourne », sans bouton pour le lancer, et la boucle lisait 20 fois par seconde.
fn read_frame(state: &mut PollState) -> LiveData {
    let data = extract(state);
    if state.game.gone(&data, game_process) {
        return LiveData::default();
    }
    data
}

/// Dernière trame du flux live si elle est récente (régie tablette).
pub fn last_frame() -> Option<LiveData> {
    let g = LAST_FRAME.lock().ok()?;
    let (at, d) = g.as_ref()?;
    (at.elapsed() <= LAST_FRAME_MAX_AGE).then(|| d.clone())
}

/// Comme `last_frame`, avec l'heure de la trame (serveur de widgets : ne
/// rediffuser qu'une trame nouvelle).
pub fn last_frame_stamped() -> Option<(Instant, LiveData)> {
    let g = LAST_FRAME.lock().ok()?;
    let (at, d) = g.as_ref()?;
    (at.elapsed() <= LAST_FRAME_MAX_AGE).then(|| (*at, d.clone()))
}

#[tauri::command]
pub fn start_live_polling(app: AppHandle, window: tauri::Window) -> Result<(), AppError> {
    acquire(&app, window.label())
}

/// Un consommateur de plus pour `label` (fenêtre, ou « regie » côté Rust) ;
/// démarre le thread de lecture s'il ne tournait pas. Libéré par
/// `release_window(label)` ou `stop_live_polling`.
pub fn acquire(app: &AppHandle, label: &str) -> Result<(), AppError> {
    {
        let mut guard = LIVE_CONSUMERS
            .lock()
            .map_err(|e| AppError::Internal(format!("live consumers lock: {e}")))?;
        let map = guard.get_or_insert_with(HashMap::new);
        *map.entry(label.to_string()).or_insert(0) += 1;
    }
    let app = app.clone();
    if LIVE_POLLING.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let generation = LIVE_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    // Dossier de persistance des tracés de circuit.
    let tracks_dir = app
        .path()
        .app_data_dir()
        .ok()
        .map(|d| d.join("tracks"));
    if let Some(d) = &tracks_dir {
        let _ = fs::create_dir_all(d);
    }
    lmu_rest::ensure_worker(|| LIVE_POLLING.load(Ordering::SeqCst));
    std::thread::spawn(move || {
        let mut state = PollState::new();
        state.tracks_dir = tracks_dir;
        let mut in_session = false;
        // Setup réellement roulé : un tour bouclé = une ligne `setup_laps`.
        let mut laps_rec = super::setup_usage::LapRecorder::default();
        // Carburant / usure du joueur à chaque tour, arrêts de tout le plateau.
        let mut live_rec = super::live_record::LiveRecorder::default();
        // Porte de trame native : aligne la lecture sur une trame publiée par LMU
        // (absente si le jeu ne l'expose pas → simple `sleep`).
        let mut gate: Option<super::frame_gate::FrameGate> = None;
        let mut gate_misses: u32 = 0;
        // Le thread s'arrête si on lui demande (`LIVE_POLLING`) **ou** si une
        // génération plus récente a pris le relais (redémarrage rapide).
        while LIVE_POLLING.load(Ordering::SeqCst)
            && LIVE_GEN.load(Ordering::SeqCst) == generation
        {
            apply_shm_cmds(&mut state.shm);
            let mut data = read_frame(&mut state);
            // Replay du jeu à l'écran (écran lu par le pont REST) : séance rejouée,
            // pas vécue. Figée pour l'app (ingénieur, spotter, pont REST au repos),
            // et rien n'est relevé (tours, arrêts, setups roulés).
            let game_replay = data.connected && lmu_rest::replay_playback();
            if game_replay {
                data.game_replay = true;
                data.paused = true;
            }
            // Pont REST : le thread dédié lit le jeu ; ici on copie seulement.
            // Il n'interroge qu'une séance chargée (une pause ne l'interrompt
            // pas) — jamais le lancement du jeu (plantage relevé) ; aux menus,
            // seulement l'écran du jeu (`navigation/state`, cf. `probe_menu`).
            // Rejeu d'une capture : les données ne viennent pas du jeu, il se tait.
            in_session = data.session.is_some() || (data.paused && in_session);
            lmu_rest::set_sim_present(data.connected && in_session && !data.diag.replay);            // Écrans du jeu (garage/*, tracé) interrogés seulement en piste :
            // LMU plante quand on le sollicite au garage, en pause ou aux menus.
            lmu_rest::set_player_spot(if data.paused {
                lmu_rest::PlayerSpot::Frozen
            } else if data.player.is_none() {
                lmu_rest::PlayerSpot::Absent
            } else if data.player_in_garage_stall {
                lmu_rest::PlayerSpot::GarageStall
            } else {
                lmu_rest::PlayerSpot::Driving
            });
            data.rest = lmu_rest::live_view();
            if !game_replay {
                laps_rec.observe(&app, &data);
                live_rec.observe(&app, &data);
            }
            if let Ok(mut g) = LAST_FRAME.lock() {
                *g = Some((Instant::now(), data.clone()));
            }
            if app.emit("live-data", &data).is_err() {
                // Plus personne à qui émettre : on ne coupe le drapeau que si
                // aucune génération plus récente n'a démarré entre-temps.
                if LIVE_GEN.load(Ordering::SeqCst) == generation {
                    LIVE_POLLING.store(false, Ordering::SeqCst);
                }
                break;
            }
            let slot: u64 = if data.connected { 50 } else { 600 };
            super::frame_gate::wait_slot(&mut gate, &mut gate_misses, slot, data.connected);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn stop_live_polling(window: tauri::Window) -> Result<(), AppError> {
    // Un consommateur de moins pour cette fenêtre. On n'arrête réellement le
    // thread que quand plus AUCUNE fenêtre n'écoute `live-data`.
    let mut guard = LIVE_CONSUMERS
        .lock()
        .map_err(|e| AppError::Internal(format!("live consumers lock: {e}")))?;
    let map = guard.get_or_insert_with(HashMap::new);
    if let Some(n) = map.get_mut(window.label()) {
        *n = n.saturating_sub(1);
        if *n == 0 {
            map.remove(window.label());
        }
    }
    if live_consumers_total(map) == 0 {
        LIVE_POLLING.store(false, Ordering::SeqCst);
    }
    Ok(())
}

#[cfg(test)]
mod spotter_tests {
    use super::*;

    /// Matrice local → monde (lignes) d'une rotation de lacet `yaw` autour de y.
    /// Local (0,0,1) → monde (sin, 0, cos) ; local (1,0,0) → monde (cos, 0, −sin).
    fn yaw_ori(yaw: f64) -> [[f64; 3]; 3] {
        let (s, c) = yaw.sin_cos();
        [[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]]
    }

    /// Applique la matrice (lignes) à un vecteur local → monde.
    fn to_world(ori: &[[f64; 3]; 3], l: [f64; 3]) -> [f64; 3] {
        std::array::from_fn(|i| ori[i][0] * l[0] + ori[i][1] * l[1] + ori[i][2] * l[2])
    }

    fn car(pos: [f64; 3], ori: [[f64; 3]; 3], speed: f64) -> CarSample {
        CarSample { pos, ori, speed }
    }

    #[test]
    fn to_local_identity() {
        let id = yaw_ori(0.0);
        let (x, z) = to_local(&id, [2.0, 5.0, -7.0]);
        assert!((x - 2.0).abs() < 1e-9 && (z + 7.0).abs() < 1e-9);
    }

    #[test]
    fn to_local_inverts_rotated_frame() {
        for yaw in [0.3_f64, std::f64::consts::FRAC_PI_2, 2.5, -1.2] {
            let ori = yaw_ori(yaw);
            let local = [3.0, 0.0, -11.0];
            let (x, z) = to_local(&ori, to_world(&ori, local));
            assert!((x - 3.0).abs() < 1e-9, "yaw {yaw}: x = {x}");
            assert!((z + 11.0).abs() < 1e-9, "yaw {yaw}: z = {z}");
        }
        // Lacet de 90° : l'avant local (z) pointe vers +x monde.
        let ori = yaw_ori(std::f64::consts::FRAC_PI_2);
        let (x, z) = to_local(&ori, [10.0, 0.0, 0.0]);
        assert!(x.abs() < 1e-9 && (z - 10.0).abs() < 1e-9);
    }

    #[test]
    fn compute_nearby_rotated_player_with_signs() {
        let ori = yaw_ori(0.7);
        let p = car([100.0, 5.0, -40.0], ori, 50.0);
        let at = |l: [f64; 3]| {
            let w = to_world(&ori, l);
            [p.pos[0] + w[0], p.pos[1] + w[1], p.pos[2] + w[2]]
        };
        let others = vec![
            car(at([2.0, 0.0, 1.0]), ori, 52.0),   // proche, côté +x
            car(at([-3.0, 0.0, -8.0]), ori, 45.0), // côté −x, z négatif
            car(at([0.0, 0.0, 40.0]), ori, 50.0),  // hors portée (40 m)
            car(at([1.0, 4.0, 0.0]), ori, 50.0),   // pont : |dy| > 3 m
        ];
        // Convention supposée « x = gauche, z = arrière » → signes (−1, −1).
        let out = compute_nearby(&p, others.into_iter().enumerate().map(|(i, c)| (i as i32, c)), -1.0, -1.0);
        assert_eq!(out.len(), 2);
        assert!((out[0].lat + 2.0).abs() < 1e-4 && (out[0].lon + 1.0).abs() < 1e-4);
        assert!((out[0].dv - 2.0).abs() < 1e-4);
        assert!((out[1].lat - 3.0).abs() < 1e-4 && (out[1].lon - 8.0).abs() < 1e-4);
        assert!((out[1].dv + 5.0).abs() < 1e-4);
        assert_eq!((out[0].id, out[1].id), (0, 1), "identifiant gardé");
    }

    /// Violet = meilleur de la classe sur la séance, pas « meilleur des derniers secteurs ».
    #[test]
    fn class_best_sectors_remember_the_session() {
        let mut m = ClassBestSectors::default();
        // Seul dans sa classe : 1er tour, tout est le meilleur.
        m.note("GT3", [30.0, 40.0, 25.0]);
        assert_eq!(m.flags("GT3", [30.0, 40.0, 25.0]), [true, true, true]);
        // Tour suivant : seul S2 progresse. Le reste n'est plus violet, même seul en classe.
        m.note("GT3", [30.5, 39.5, 25.2]);
        assert_eq!(m.flags("GT3", [30.5, 39.5, 25.2]), [false, true, false]);
        // Une voiture partie ne fait pas oublier son record : le dernier passage de l'autre
        // n'est pas violet parce que la plus rapide n'a plus de dernier secteur.
        m.note("GT3", [31.0, 41.0, 26.0]);
        assert_eq!(m.flags("GT3", [31.0, 41.0, 26.0]), [false, false, false]);
        // Autre classe : indépendante. Secteur absent ou parasite : jamais retenu.
        m.note("Hyper", [25.0, 0.0, 0.2]);
        assert_eq!(m.flags("Hyper", [25.0, 0.0, 0.2]), [true, false, false]);
        assert_eq!(m.flags("LMP2", [25.0, 30.0, 20.0]), [false, false, false]);
        // Chrono qui recule : séance relancée, mémoire vidée.
        m.note_time(1000.0);
        m.note_time(1001.0);
        assert_eq!(m.flags("GT3", [30.5, 39.5, 25.2]), [false, true, false]);
        m.note_time(3.0);
        m.note("GT3", [33.0, 44.0, 28.0]);
        assert_eq!(m.flags("GT3", [33.0, 44.0, 28.0]), [true, true, true]);
    }

    #[test]
    fn axis_vote_threshold_and_agreement() {
        let mut v = AxisVote::default();
        for _ in 0..39 {
            v.vote(false);
        }
        assert_eq!(v.sign(), None, "39 votes : pas encore calibré");
        v.vote(false);
        assert_eq!(v.sign(), Some(-1.0));
        // 40 contre 11 → 78 % < 80 % : plus calibré.
        for _ in 0..11 {
            v.vote(true);
        }
        assert_eq!(v.sign(), None);
        assert_eq!(v.sign_or(1.0), -1.0, "tendance conservée en provisoire");
        assert_eq!(AxisVote::default().sign_or(1.0), 1.0);
    }

    #[test]
    fn axis_vote_decays_and_keeps_sign() {
        let mut v = AxisVote::default();
        for _ in 0..10_000 {
            v.vote(true);
        }
        assert!(v.pos + v.neg <= SPOTTER_VOTE_CAP);
        assert_eq!(v.sign(), Some(1.0));
    }

    /// Point d'un virage de rayon `r` (cap = angle `phi`), repère x = côté du centre.
    fn arc_sample(r: f64, phi: f64, side: f64) -> CarSample {
        let (sn, cs) = phi.sin_cos();
        // Axe local x (monde) = (cos, 0, -sin), axe z (avant) = (sin, 0, cos).
        let pos = [r * (1.0 - cs) + side * cs, 0.0, r * sn - side * sn];
        CarSample { pos, ori: [[cs, 0.0, sn], [0.0, 1.0, 0.0], [-sn, 0.0, cs]], speed: 40.0 }
    }

    #[test]
    fn approach_side_follows_the_trail_in_a_corner() {
        let r = 150.0;
        let mut trail = VecDeque::new();
        let end = 0.6;
        let mut phi = 0.0;
        while phi <= end {
            push_trail(&mut trail, arc_sample(r, phi, 0.0));
            phi += 1.0 / r;
        }
        let me = arc_sample(r, end, 0.0);
        let back = end - 50.0 / r;
        // Dans les traces du joueur, 50 m derrière en courbe : l'axe actuel la décale
        // de plusieurs mètres, la trajectoire la remet au centre.
        let in_line = arc_sample(r, back, 0.0);
        let cars = vec![(7, CarSample { speed: 50.0, ..in_line })];
        let raw = to_local(&me.ori, [in_line.pos[0] - me.pos[0], 0.0, in_line.pos[2] - me.pos[2]]).0;
        assert!(raw.abs() > 5.0, "biais de courbure attendu : {raw}");
        let a = compute_approaching(&me, &cars, &trail, 1.0, 1.0);
        assert_eq!(a.len(), 1);
        assert!(a[0].lat.abs() < 0.5, "dans les traces : {}", a[0].lat);
        // Décalée de 3 m vers l'extérieur : côté juste.
        let out = arc_sample(r, back, -3.0);
        let a = compute_approaching(&me, &[(8, CarSample { speed: 50.0, ..out })], &trail, 1.0, 1.0);
        assert!((a[0].lat + 3.0).abs() < 0.5, "extérieur : {}", a[0].lat);
        // Sans trajectoire et de loin : côté inconnu plutôt que faux.
        let a = compute_approaching(&me, &cars, &VecDeque::new(), 1.0, 1.0);
        assert_eq!(a[0].lat, 0.0);
    }

    #[test]
    fn calib_learns_forward_and_right() {
        // Voiture dont z local = arrière (vitesse z négative en marche avant) et
        // x local = gauche : en braquant à droite (+), l'accélération centripète
        // (vers la droite) a un x négatif.
        let mut c = SpotterCalib::default();
        for i in 0..60 {
            let steer = if i % 2 == 0 { 0.4 } else { -0.4 };
            let accel_x = if steer > 0.0 { -8.0 } else { 8.0 };
            c.observe([0.5, 0.0, -40.0], accel_x, steer);
        }
        assert!(c.calibrated());
        assert_eq!(c.signs(), (-1.0, -1.0));
    }

    #[test]
    fn calib_ignores_slow_or_straight_samples() {
        let mut c = SpotterCalib::default();
        for _ in 0..200 {
            c.observe([0.0, 0.0, 3.0], 5.0, 0.5); // trop lent
            c.observe([0.0, 0.0, 40.0], 0.2, 0.5); // accel lat négligeable
            c.observe([0.0, 0.0, 40.0], 5.0, 0.05); // ligne droite
        }
        assert_eq!(c.forward.sign(), Some(1.0));
        assert_eq!(c.right, AxisVote::default());
        assert!(!c.calibrated());
    }

    #[test]
    fn calib_default_matches_lmu_capture() {
        // Audit L-7 : capture LMU du 2026-12-19, braquage à droite → accel.x < 0
        // (244 mesures sur 245) : x = gauche, z = arrière, avant toute calibration.
        assert_eq!(SpotterCalib::default().signs(), (-1.0, -1.0));
    }
}

#[cfg(test)]
mod shm_tests {
    use super::*;

    #[test]
    fn rules_layout_matches_plugin() {
        // Tailles du format public du plugin 3.8 (rF2State.h).
        assert_eq!(size_of::<TrackRulesAction>(), 16);
        assert_eq!(size_of::<TrackRulesParticipant>(), 332);
        assert_eq!(size_of::<TrackRules>(), 716);
        assert_eq!(size_of::<Rules>(), 45272);
    }

    unsafe fn put<T: Copy>(buf: &mut [u8], off: usize, v: T) {
        assert!(off + size_of::<T>() <= buf.len());
        std::ptr::write_unaligned(buf.as_mut_ptr().add(off) as *mut T, v);
    }

    fn name<const N: usize>(s: &str) -> [u8; N] {
        let mut out = [0u8; N];
        out[..s.len()].copy_from_slice(s.as_bytes());
        out
    }

    /// Zone Scoring synthétique : une voiture (le joueur), session de course.
    fn scoring_buf(et: f64) -> Vec<u8> {
        let info = offset_of!(Scoring, m_scoring_info);
        let veh = offset_of!(Scoring, m_vehicles);
        let mut b = vec![0u8; veh + size_of::<VehicleScoring>()];
        unsafe {
            put(&mut b, 0, 7i32);
            put(&mut b, 4, 7i32);
            put(&mut b, info + offset_of!(ScoringInfo, m_track_name), name::<64>("Sebring"));
            put(&mut b, info + offset_of!(ScoringInfo, m_session), 10i32);
            put(&mut b, info + offset_of!(ScoringInfo, m_current_et), et);
            put(&mut b, info + offset_of!(ScoringInfo, m_lap_dist), 6000.0f64);
            put(&mut b, info + offset_of!(ScoringInfo, m_num_vehicles), 1i32);
            put(&mut b, info + offset_of!(ScoringInfo, m_game_phase), 5u8);
            put(&mut b, veh + offset_of!(VehicleScoring, m_id), 3i32);
            put(&mut b, veh + offset_of!(VehicleScoring, m_driver_name), name::<32>("Test Pilote"));
            put(&mut b, veh + offset_of!(VehicleScoring, m_vehicle_class), name::<32>("GT3"));
            put(&mut b, veh + offset_of!(VehicleScoring, m_is_player), 1u8);
            put(&mut b, veh + offset_of!(VehicleScoring, m_place), 1u8);
            put(&mut b, veh + offset_of!(VehicleScoring, m_lap_dist), 1200.0f64);
        }
        b
    }

    /// Zone Rules synthétique : voiture de sécurité en piste, ordre figé.
    fn rules_buf() -> Vec<u8> {
        let tr = offset_of!(Rules, m_track_rules);
        let parts = offset_of!(Rules, m_participants);
        let stride = size_of::<TrackRulesParticipant>();
        let mut b = vec![0u8; parts + 2 * stride];
        unsafe {
            put(&mut b, 0, 2i32);
            put(&mut b, 4, 2i32);
            put(&mut b, tr + offset_of!(TrackRules, m_stage), 4i32);
            put(&mut b, tr + offset_of!(TrackRules, m_num_participants), 2i32);
            put(&mut b, tr + offset_of!(TrackRules, m_safety_car_exists), 1u8);
            put(&mut b, tr + offset_of!(TrackRules, m_safety_car_active), 1u8);
            put(&mut b, tr + offset_of!(TrackRules, m_safety_car_speed), 33.0f32);
            put(&mut b, parts + offset_of!(TrackRulesParticipant, m_id), 3i32);
            put(&mut b, parts + offset_of!(TrackRulesParticipant, m_position_assignment), 1i32);
            put(&mut b, parts + offset_of!(TrackRulesParticipant, m_message), name::<96>("Follow car #7"));
            put(&mut b, parts + stride + offset_of!(TrackRulesParticipant, m_id), 9i32);
        }
        b
    }

    #[test]
    fn altitudes_round_trip_and_skip_thin_buckets() {
        let dir = std::env::temp_dir().join(format!("lmusv-live-tests-alts-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mut alts: HashMap<i64, (f64, u32)> = (0..40).map(|k| (k, (100.0 + k as f64 * 0.123, 3))).collect();
        alts.insert(40, (999.0, 1)); // une seule mesure : pas enregistrée
        assert_eq!(complete_alts(&alts), 40);
        save_alts(&dir, "test_track", &alts);
        let back = load_alts(&dir, "test_track");
        assert_eq!(back.len(), 40);
        assert!(!back.contains_key(&40));
        assert_eq!(back[&5], (100.62, 3)); // arrondi au centimètre
        // Le fichier du tracé reste au format [x, z] : altitude dans un fichier à part.
        assert!(dir.join("test_track.alt.json").exists());
        // Trop peu de points : rien n'est écrit (comme pour le tracé).
        let few: HashMap<i64, (f64, u32)> = (0..10).map(|k| (k, (1.0, 2))).collect();
        save_alts(&dir, "few", &few);
        assert!(load_alts(&dir, "few").is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn extract_from_a_replayed_capture() {
        let dir = std::env::temp_dir().join(format!("lmusv-live-tests-{}", std::process::id()));
        let path = dir.join("synthetic.lmurec");
        let mut rec = shm::Recorder::create(&path).unwrap();
        for i in 0..3 {
            rec.push_frame(&vec![
                (SCORING_MAP.to_string(), scoring_buf(100.0 + i as f64 * 0.05)),
                (RULES_MAP.to_string(), rules_buf()),
            ])
            .unwrap();
        }
        rec.finish().unwrap();

        let mut st = PollState::new();
        st.shm = shm::ShmReader::from_replay(shm::Replay::open(&path).unwrap());
        let d = extract(&mut st);
        assert!(d.connected && d.diag.replay);
        assert_eq!(d.standings.len(), 1);
        assert_eq!(d.standings[0].driver, "Test Pilote");
        assert_eq!(d.player.as_ref().map(|p| p.position), Some(1));
        assert_eq!(d.session.as_ref().map(|s| s.track.as_str()), Some("Sebring"));
        assert_eq!(d.diag.lmu_data, "absent", "LMU_Data absente de la capture");
        let r = d.rules.expect("règlement lu");
        assert!(r.safety_car_active);
        assert_eq!(r.stage, 4);
        assert_eq!(r.participants.len(), 2);
        assert_eq!(r.player_message, "Follow car #7");
        assert!((r.safety_car_speed - 33.0).abs() < 1e-6);
        // Trames suivantes, puis fin de capture → retour au jeu (lancé ou non
        // sur la machine de test : seul le mode compte).
        assert!(extract(&mut st).diag.replay);
        assert!(extract(&mut st).diag.replay);
        assert!(!extract(&mut st).diag.replay);
    }

    #[test]
    fn the_program_says_if_the_game_is_open() {
        assert!(!game_open(Some(false), true, false), "mémoire gardée par un autre outil, jeu fermé");
        assert!(game_open(Some(true), false, false), "jeu ouvert sans plugin");
        assert!(game_open(None, true, false) && !game_open(None, false, false), "liste illisible : la mémoire décide");
        assert!(game_open(Some(false), true, true), "séance qui avance : ouvert, quel que soit son programme");
    }

    #[test]
    fn a_closed_game_is_not_connected() {
        let menus = LiveData { connected: true, ..Default::default() };
        let paused = LiveData { paused: true, ..menus.clone() };
        for d in [&menus, &paused] {
            assert!(GameWatch::default().gone(d, || Some(false)), "jeu fermé, mémoire encore là");
            assert!(!GameWatch::default().gone(d, || Some(true)), "menus ou pause, jeu ouvert");
            assert!(!GameWatch::default().gone(d, || None), "liste illisible : on garde les données");
        }
        let mut w = GameWatch::default();
        assert!(w.gone(&menus, || Some(false)));
        assert!(w.gone(&menus, || panic!("pas deux recherches en 2 s")));
        // Séance qui avance, capture rejouée, mémoire absente : rien à chercher.
        let moving = LiveData { session: Some(LiveSession::default()), ..menus.clone() };
        let mut replayed = menus.clone();
        replayed.diag.replay = true;
        for d in [&moving, &replayed, &LiveData::default()] {
            assert!(!w.gone(d, || panic!("recherche inutile")));
        }
        assert!(w.gone(&paused, || Some(false)), "arrêté ensuite : cherché tout de suite");
    }

    #[test]
    fn slip_angle_from_ground_velocities() {
        assert_eq!(slip_angle_deg(1.0, 2.0), 0.0, "sous 5 m/s : pas d'angle");
        assert!((slip_angle_deg(5.0, -50.0) - 5.710_593).abs() < 1e-3);
        assert!((slip_angle_deg(-5.0, 50.0) - 5.710_593).abs() < 1e-3, "signes rF2 ignorés");
        assert_eq!(slip_angle_deg(f64::NAN, 50.0), 0.0);
    }

    #[test]
    fn lmu_plausibility_rejects_shifted_layout() {
        let ok = LmuElectronics {
            tc: 3, tc_max: 11, tc_slip: 0, tc_slip_max: 0, tc_cut: 0, tc_cut_max: 0,
            abs: 2, abs_max: 9, motor_map: 1, virtual_energy: 0.62, state_of_charge: 48.0,
            regen: 0.0, battery_charge: 0.5, boost_state: 2, delta_best: -0.3, lift_coast: 0,
            track_limits: 2, track_limits_per_penalty: 4, track_limits_per_point: 4, gap_ahead: 1.2, gap_behind: 0.8,
            lap_invalidated: 0, abs_active: 0, tc_active: 0, motor_map_max: 5, migration: 2, migration_max: 6,
            front_arb: 3, front_arb_max: 8, rear_arb: 2, rear_arb_max: 8, gap_place_ahead: 1.2, gap_place_behind: 0.8,
            vehicle_model: String::new(), vehicle_class: 0, session_left: 0.0, time_of_day: 0.0,
            fixed_setup: 0, track_grip: 2, optimal_temp: [0.0; 4], compound_type: [1; 4],
        };
        assert!(lmu_plausible(&ok));
        assert!(!lmu_plausible(&LmuElectronics { tc: 200, tc_max: 211, vehicle_model: String::new(), ..ok }));
        assert!(!lmu_plausible(&LmuElectronics { virtual_energy: 31.0, vehicle_model: String::new(), ..ok }));
        assert!(!lmu_plausible(&LmuElectronics { delta_best: f32::NAN, ..ok }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// PC saturé : horloge de séance figée plus de 2 s, voiture en mouvement → pas de pause.
    #[test]
    fn a_moving_car_is_never_paused() {
        let mut st = PollState::new();
        for i in 0..400u32 {
            let et = 100.0 + f64::from(i / 80) * 4.0; // horloge rafraîchie toutes les 4 s
            let x = f64::from(i) * 2.0; // 144 km/h
            assert!(!st.update_pause(et, Some([x, 0.0, 0.0])), "lecture {i}");
        }
    }

    /// Vraie pause (Échap) : tout est figé, malgré des tics isolés de l'horloge.
    #[test]
    fn a_frozen_game_is_paused_until_it_really_resumes() {
        let mut st = PollState::new();
        let pos = Some([10.0, 0.0, 5.0]);
        for i in 0..10 {
            assert!(!st.update_pause(100.0 + f64::from(i) * 0.05, Some([f64::from(i), 0.0, 5.0])));
        }
        let after = (0..60).position(|_| st.update_pause(100.45, pos)).expect("pause vue");
        assert!((39..=41).contains(&after), "pause après 2 s, pas {after}");
        assert!(st.update_pause(100.5, pos), "un tic isolé ne sort pas de la pause");
        for _ in 0..20 {
            assert!(st.update_pause(100.5, pos));
        }
        let back = (0..10).position(|i| !st.update_pause(100.5, Some([11.0 + f64::from(i), 0.0, 5.0])));
        assert!(back.is_some_and(|n| n <= 3), "reprise vue aussitôt : {back:?}");
    }

    /// Sans télémétrie du joueur (spectateur), l'horloge seule décide, comme avant.
    #[test]
    fn without_player_data_the_clock_decides() {
        let mut st = PollState::new();
        assert!(!st.update_pause(50.0, None));
        assert!((0..45).any(|_| st.update_pause(50.0, None)));
    }

    #[test]
    fn native_offsets_line_up() {
        // Écran : juste après HWND + 4 × u32 du bloc appInfo ; appInfo finit à paths.
        assert_eq!(LMU_OFF_OPTIONS_LOCATION, 72 + 8 + 16);
        assert_eq!(72 + 260, LMU_OFF_PATH_USER_DATA);
        // Roues : en fin de structure véhicule.
        assert_eq!(LMU_OFF_WHEELS + 4 * LMU_WHEEL_STRIDE, LMU_VEH_STRIDE);
        assert_eq!(LMU_OFF_WHEELS, LMU_OFF_VEHICLE_CLASS + 2 + 20);
        assert!(LMU_WHEEL_COMPOUND_TYPE < LMU_WHEEL_STRIDE);
    }

    #[test]
    fn current_lap_sectors() {
        assert_eq!(current_sectors(1, 30.0, 70.0), [0.0, 0.0], "secteur 1 : reste du tour d'avant ignoré");
        assert_eq!(current_sectors(2, 30.0, 70.0), [30.0, 0.0]);
        assert_eq!(current_sectors(0, 30.0, 70.5), [30.0, 40.5]);
        assert_eq!(current_sectors(0, -1.0, -1.0), [0.0, 0.0], "non chronométré");
    }

    #[test]
    fn vehicle_models_are_read_per_car() {
        let car = |id: i32, model: &[u8]| {
            let mut v = vec![0u8; LMU_VEH_STRIDE];
            v[0..4].copy_from_slice(&id.to_le_bytes());
            v[LMU_OFF_VEHICLE_MODEL..LMU_OFF_VEHICLE_MODEL + model.len()].copy_from_slice(model);
            v
        };
        let block = [car(7, b"Porsche 963"), car(12, b""), car(3, b"\x01\x02\xff"), car(9, b"42")].concat();
        let m = vehicle_models_from(&block);
        assert_eq!(m.get(&7).map(String::as_str), Some("Porsche 963"));
        assert_eq!(m.len(), 1, "vide ou illisible = inconnu : {m:?}");
    }

    #[test]
    fn optimal_temp_units() {
        assert_eq!(optimal_temp_c(0.0), None);
        assert_eq!(optimal_temp_c(f32::NAN), None);
        assert_eq!(optimal_temp_c(85.0), Some(85.0));
        let k = optimal_temp_c(358.15).unwrap();
        assert!((k - 85.0).abs() < 0.01);
        assert_eq!(optimal_temp_c(12.0), None);
        assert_eq!(optimal_temp_c(900.0), None);
        assert_eq!(compound_kind(0), Some(0));
        assert_eq!(compound_kind(3), Some(3));
        assert_eq!(compound_kind(4), None);
        assert_eq!(compound_kind(u8::MAX), None);
    }

    #[test]
    fn only_full_course_neutralisation_skips_the_lap() {
        assert!(is_neutralised(6));
        assert!(!is_neutralised(5));
        assert!(!is_neutralised(7));
    }

    #[test]
    fn fuel_median_and_outliers() {
        assert_eq!(median_f64(&[]), 0.0);
        assert_eq!(median_f64(&[3.0, 1.0, 2.0]), 2.0);
        assert_eq!(median_f64(&[4.0, 1.0, 3.0, 2.0]), 2.5);
        // Moins de 3 mesures : tout passe.
        assert!(fuel_lap_plausible(&[3.0, 3.1], 1.0));
        // Dès 3 : un tour sous drapeau jaune (moitié de la conso) ou aberrant est écarté.
        let h = [3.0, 3.1, 2.9];
        assert!(fuel_lap_plausible(&h, 3.2));
        assert!(!fuel_lap_plausible(&h, 1.2));
        assert!(!fuel_lap_plausible(&h, 6.5));
    }

    /// Une voiture qui roule de `from` à `to` (pas de 10 m), en changeant de
    /// secteur à `at`.
    fn drive(st: &mut PollState, id: i32, from: f64, to: f64, at: f64, s_before: u8, s_after: u8) {
        let mut d = from;
        while d <= to {
            st.record_sector(id, if d < at { s_before } else { s_after }, d, true);
            d += 10.0;
        }
    }

    #[test]
    fn grid_flip_is_not_a_sector_bound() {
        // Relevé réel (Road Atlanta, 2026-10-16) : sur la grille, 2 → 0 sur
        // place vers 3 999 m, puis en formation (phase 3).
        let mut st = PollState::new();
        for id in 0..50 {
            st.record_sector(id, 2, 3999.0, false);
            st.record_sector(id, 0, 3999.0, false);
            st.record_sector(id, 2, 3999.0, true);
            st.record_sector(id, 0, 3999.0, true); // même vert : pas bougé
        }
        assert_eq!(st.sector_bounds[1].1, 0);
        for id in 0..3 {
            drive(&mut st, id, 2400.0, 2700.0, 2535.0, 2, 0);
        }
        let s2 = st.sector_bounds[1];
        assert_eq!(s2.1, 3);
        assert!((s2.0 - 2535.0).abs() < 10.0, "{s2:?}");
    }

    #[test]
    fn wrong_saved_bound_heals() {
        let mut st = PollState::new();
        st.sector_bounds = [(589.0, 51), (3999.0, 84)]; // borne fausse sauvegardée
        for id in 0..4 {
            drive(&mut st, id, 2400.0, 2700.0, 2535.0, 2, 0);
        }
        assert!((st.sector_bounds[1].0 - 3999.0).abs() < 1.0, "4 mesures : pas encore");
        drive(&mut st, 9, 2400.0, 2700.0, 2535.0, 2, 0);
        let s2 = st.sector_bounds[1];
        assert!((s2.0 - 2535.0).abs() < 10.0, "{s2:?}");
        assert_eq!(st.sector_dists().len(), 2);
    }
}

#[cfg(test)]
mod stream_tests {
    use super::*;

    #[test]
    fn stream_lines_are_emitted_once_after_priming() {
        let mut st = StreamState::default();
        // Premier passage : le passé est mémorisé, rien n'est rendu.
        assert!(stream_new_lines(&mut st, b"<Score et=\"1\">a</Score>\n").is_empty());
        let out = stream_new_lines(&mut st, b"<Score et=\"1\">a</Score>\n<Incident et=\"2\">X(3) reported contact (0.5) with another vehicle Y(4)</Incident>\n");
        assert_eq!(out.len(), 1);
        assert!(out[0].starts_with("<Incident"));
        // Même contenu : rien de neuf.
        assert!(stream_new_lines(&mut st, b"<Incident et=\"2\">X(3) reported contact (0.5) with another vehicle Y(4)</Incident>\n").is_empty());
    }
}

#[cfg(test)]
mod native_buffer_tests {
    use super::*;

    fn put<T: Copy>(buf: &mut [u8], off: usize, v: T) {
        assert!(off + size_of::<T>() <= buf.len());
        unsafe { std::ptr::write_unaligned(buf.as_mut_ptr().add(off) as *mut T, v) };
    }

    #[test]
    fn scoring_buffer_keeps_session_and_cars() {
        let mut head = vec![0u8; size_of::<ScoringInfo>()];
        put(&mut head, offset_of!(ScoringInfo, m_current_et), 42.5f64);
        put(&mut head, offset_of!(ScoringInfo, m_num_vehicles), 2i32);
        put(&mut head, offset_of!(ScoringInfo, m_session), 10i32);
        let mut veh = vec![0u8; 2 * size_of::<VehicleScoring>()];
        put(&mut veh, offset_of!(VehicleScoring, m_lap_dist), 1234.5f64);
        put(
            &mut veh,
            size_of::<VehicleScoring>() + offset_of!(VehicleScoring, m_lap_dist),
            99.0f64,
        );

        let buf = scoring_buffer_from(&head, &veh, 2).expect("tampon scoring");
        let info: ScoringInfo = unsafe { read_at(&buf, 12) }.expect("info");
        assert!((info.m_current_et - 42.5).abs() < 1e-9);
        assert_eq!(info.m_num_vehicles, 2);
        assert_eq!(info.m_session, 10);
        let v0: VehicleScoring =
            unsafe { read_at(&buf, 12 + size_of::<ScoringInfo>()) }.expect("voiture 0");
        assert!((v0.m_lap_dist - 1234.5).abs() < 1e-9);
    }

    #[test]
    fn telemetry_buffer_keeps_player_fields() {
        let mut veh = vec![0u8; size_of::<VehicleTelemetry>()];
        put(&mut veh, offset_of!(VehicleTelemetry, m_gear), 3i32);
        put(&mut veh, offset_of!(VehicleTelemetry, m_engine_rpm), 7200.0f64);
        put(&mut veh, offset_of!(VehicleTelemetry, m_fuel), 61.5f64);
        put(
            &mut veh,
            offset_of!(VehicleTelemetry, m_local_vel) + offset_of!(Vec3, x),
            55.0f64,
        );

        let buf = telemetry_buffer_from(&veh, 1).expect("tampon télémétrie");
        assert_eq!(i32::from_le_bytes(buf[12..16].try_into().unwrap()), 1);
        let t: VehicleTelemetry = unsafe { read_at(&buf, 16) }.expect("télémétrie");
        assert_eq!(t.m_gear, 3);
        assert!((t.m_engine_rpm - 7200.0).abs() < 1e-9);
        assert!((t.m_fuel - 61.5).abs() < 1e-9);
        assert!((t.m_local_vel.x - 55.0).abs() < 1e-9);
    }

    #[test]
    fn buffers_reject_incomplete_input() {
        assert!(scoring_buffer_from(&[0u8; 10], &[], 1).is_none());
        assert!(telemetry_buffer_from(&[], 1).is_none());
        assert!(telemetry_buffer_from(&[0u8; 10], 1).is_none());
    }

    #[test]
    fn native_source_flag_is_strict() {
        assert!(wants_native_source(Some("native")));
        assert!(wants_native_source(Some("NATIVE")));
        assert!(!wants_native_source(Some("plugin")));
        assert!(!wants_native_source(Some("")));
        assert!(!wants_native_source(None));
    }
}

# Phrases du spotter et moments — extrait de `Core/RaceDirector/RaceDirector.mas` (LMU v1.5)

Extraction vérifiée le 2026-12-08 depuis la copie locale du jeu. 149 fichiers extraits (WAV réels), plus `Commentary.json` qui décrit les moments.

## 1. Phrases du spotter/ingénieur (`engineer_*`)

40 clips, tous extraits en WAV.

| Fichier | Durée (s) | Sens |
|---|---|---|
| `engineer_car_inside.wav` | 0.70 | « Voiture à l'intérieur » |
| `engineer_car_outside.wav` | 0.92 | « Voiture à l'extérieur » |
| `engineer_cars_3_wide_in.wav` | 1.08 | « Trois de front » (côté intérieur) |
| `engineer_cars_3_wide_mid.wav` | 0.86 | « Trois de front » (au milieu) |
| `engineer_cars_3_wide_out.wav` | 1.41 | « Trois de front » (côté extérieur) |
| `engineer_clear.wav` | 0.52 | « Libre » (personne autour) |
| `engineer_clear_inside.wav` | 0.82 | « Libre à l'intérieur » |
| `engineer_clear_outside.wav` | 0.77 | « Libre à l'extérieur » |
| `engineer_lap_time.wav` | 0.43 | Annonce de chrono (variante A) |
| `engineer_lap_time_2a.wav` | 0.95 | Annonce de chrono (variante B) |
| `engineer_lap_time_2b.wav` | 0.33 | Annonce de chrono (variante C) |
| `engineer_numbers_0.wav` | 0.51 | chiffre (décomposition du nombre) |
| `engineer_numbers_1.wav` | 0.31 | chiffre (décomposition du nombre) |
| `engineer_numbers_10.wav` | 0.44 | chiffre (décomposition du nombre) |
| `engineer_numbers_11.wav` | 0.44 | chiffre (décomposition du nombre) |
| `engineer_numbers_12.wav` | 0.40 | chiffre (décomposition du nombre) |
| `engineer_numbers_13.wav` | 0.57 | chiffre (décomposition du nombre) |
| `engineer_numbers_14.wav` | 0.61 | chiffre (décomposition du nombre) |
| `engineer_numbers_15.wav` | 0.57 | chiffre (décomposition du nombre) |
| `engineer_numbers_16.wav` | 0.53 | chiffre (décomposition du nombre) |
| `engineer_numbers_17.wav` | 0.58 | chiffre (décomposition du nombre) |
| `engineer_numbers_18.wav` | 0.49 | chiffre (décomposition du nombre) |
| `engineer_numbers_19.wav` | 0.56 | chiffre (décomposition du nombre) |
| `engineer_numbers_2.wav` | 0.35 | chiffre (décomposition du nombre) |
| `engineer_numbers_20.wav` | 0.48 | chiffre (décomposition du nombre) |
| `engineer_numbers_3.wav` | 0.31 | chiffre (décomposition du nombre) |
| `engineer_numbers_30.wav` | 0.46 | chiffre (décomposition du nombre) |
| `engineer_numbers_4.wav` | 0.30 | chiffre (décomposition du nombre) |
| `engineer_numbers_40.wav` | 0.45 | chiffre (décomposition du nombre) |
| `engineer_numbers_5.wav` | 0.39 | chiffre (décomposition du nombre) |
| `engineer_numbers_50.wav` | 0.42 | chiffre (décomposition du nombre) |
| `engineer_numbers_6.wav` | 0.41 | chiffre (décomposition du nombre) |
| `engineer_numbers_60.wav` | 0.50 | chiffre (décomposition du nombre) |
| `engineer_numbers_7.wav` | 0.43 | chiffre (décomposition du nombre) |
| `engineer_numbers_70.wav` | 0.43 | chiffre (décomposition du nombre) |
| `engineer_numbers_8.wav` | 0.36 | chiffre (décomposition du nombre) |
| `engineer_numbers_80.wav` | 0.37 | chiffre (décomposition du nombre) |
| `engineer_numbers_9.wav` | 0.37 | chiffre (décomposition du nombre) |
| `engineer_numbers_90.wav` | 0.53 | chiffre (décomposition du nombre) |
| `engineer_point.wav` | 0.33 | « virgule » (pour les chronos) |

## 2. Autres briques vocales

- **Chiffres** (`numbers_*.WAV`, `engineer_numbers_*.wav`) : 75 clips (0-19, dizaines, centaines, « and »).
- **Classes de voiture** (`0_*.WAV`) : 8 clips — 0_GTE.WAV, 0_LMGT3.WAV, 0_LMP2.WAV, 0_LMP3.WAV, 0_car.WAV, 0_garage56.WAV, 0_hypercar.WAV, 0_innovative_car.WAV.
- **Raisons de pénalité** (`Reason_*.WAV`) : 12 clips.

## 3. Moments (événements → fichiers joués), d'après `Commentary.json`

| Événement du jeu | Type | Fichiers joués | Texte de notification |
|---|---|---|---|
| `CarAheadOffTrack` |  | — |  |
| `CheckeredFlagPlayer` | raceDirector | `32_checkered_flag.WAV` | Chequered flag - race over |
| `ClosingGapAhead` |  | — |  |
| `CriticalVirtEnergy` |  | — |  |
| `DeltaOnLeader` |  | — |  |
| `DriverAheadSpun` |  | — |  |
| `FallingBehind` |  | — |  |
| `FastestLapOfRace` |  | — |  |
| `FormationLeftLane` |  | — |  |
| `FormationRightLane` |  | — |  |
| `HalfTimeWarning` |  | — |  |
| `HourUpdate` |  | — |  |
| `LowFuel` |  | — |  |
| `LowVirtEnergy` |  | — |  |
| `PlayerDamageCar` |  | — |  |
| `PlayerPos1` |  | — |  |
| `PracEndedGarage` |  | — |  |
| `PracEndedOnTrack` |  | — |  |
| `PracLeavePits` |  | — |  |
| `QualifyHasStarted` |  | — |  |
| `QualLeavePits` |  | — |  |
| `RaceEndPodium` |  | — |  |
| `RaceEndWin` |  | — |  |
| `RaceStartUpcoming` |  | — |  |
| `RequestPit` |  | — |  |
| `TireWearWarning` |  | — |  |
| `TiresTooColdWarning` |  | — |  |
| `TiresTooHotWarning` |  | — |  |
| `WrongWeatherTyres` |  | — |  |
| `RaceTimeRemaining` | raceDirector | — | Time Remaining: {}:{}:{} |
| `Caution` | raceDirector | `leader_yellow.wav` |  |
| `CautionClosed` | raceDirector | `leader_yellow_closed.wav` |  |
| `CautionEnd` | raceDirector | `38_remove_fcy.WAV` |  |
| `CautionEndDouble` | raceDirector | `caution_end_double.wav` |  |
| `FormationStart` | raceDirector | `11_start_formationlap.WAV` |  |
| `GreenFlag` | raceDirector | `<SayVehClass>`, `13_green_flag.WAV` |  |
| `LaptimeHundredth` | raceEngineer | `<switch>`, `<switch>`, `engineer_point.wav`, `<switch>`, `<switch>` |  |
| `LaptimeTenth` | raceEngineer | `<switch>`, `<switch>`, `engineer_point.wav`, `<switch>` |  |
| `SayNumberTensOnes` | raceDirector | — |  |
| `SayNumber` | raceDirector | — |  |
| `SayVehClass` | raceDirector | — |  |
| `SayPenaltyReason` | raceDirector | — |  |
| `Pending` | raceDirector | `lmu_flag_yellow_2.wav` |  |
| `PendingClosed` | raceDirector | `lmu_flag_yellow_2.wav` |  |
| `PendingFrozen` | raceDirector | `lmu_flag_yellow.wav` |  |
| `PendingFrozenClosed` | raceDirector | `lmu_flag_yellow.wav` |  |
| `PenaltyMassApplied` | raceDirector | — | Car {} has {}{} penalty mass applied |
| `PitsOpenRace` | raceDirector | `5_pitlane_open.WAV` |  |
| `PlayerLaptime` | raceEngineer | `<switch>` |  |
| `RaceStartGreen` | raceDirector | `13_green_flag.WAV` |  |
| `TurnSpeedLimiterOffReminder` | raceEngineer | — | Turn off speed limiter: {} |
| `TurnSpeedLimiterOffReminderNoBind` | raceEngineer | — | Your speed limiter is on but you haven't assigned a control to turn it off |
| `PitlaneClosedDuringFormation` | raceDirector | `0_car.WAV`, `<SayNumber>`, `36_pitlane_closed_formation_lap.WAV` | Pit lane closed during formation lap. You must drive through the pit lane |
| `PenaltyRemovedByLiveSteward` | raceDirector | — | Car {} has {} penalty removed by live steward |
| `WrongWay` | raceDirector | `0_car.WAV`, `<SayNumber>`, `33_wrong_way.WAV` | Wrong Way |
| `WrongWayUndo` |  | — |  |
| `DrivingInDarkWithoutHeadlights` | raceDirector | — | Driving In Dark Without Headlights |
| `TurnOnHeadlightsNow` | raceDirector | `0_car.WAV`, `<SayNumber>`, `35_headlights_now.WAV` | TURN ON YOUR HEADLIGHTS NOW: {} |
| `TurnOnHeadlights` | raceDirector | `0_car.WAV`, `<SayNumber>`, `34_headlights.WAV` | Turn on your headlights: {} |
| `OneLapAlsoDeducted` | raceDirector | — | Car {}. 1 Lap Also Deducted |
| `LapsAlsoDeducted` | raceDirector | — | Car {}. {} Laps Also Deducted |
| `DrivingTooSlowMovedToEndOfLine` | raceDirector | — | Driving Too Slow: Moved To End Of Line |
| `MustDriveThroughPitlane` | raceDirector | `0_car.WAV`, `<SayNumber>`, `37_pitlane_exit.WAV` | You must drive through the pit lane and wait for the green light at the pit exit. |
| `SkippingFormationLap` | raceDirector | — | Skipping Formation Lap ... |
| `Minimum Drive Time Achieved` | raceDirector | — | Minimum Drive Time Achieved |
| `PressToSkipFormation` | raceDirector | — | Press {} To Skip Formation Lap |
| `TrackSurfaceIsSlippery` | raceDirector | `2_track_slippery.WAV` | Caution - slippery conditions |
| `HeadlightsNowRequired` | raceDirector | `3_headlights_on.WAV` | Turn on headlights |
| `FlashLightsWarning` | raceDirector | `0_car.WAV`, `<SayNumber>`, `4_excessive_flashing.WAV` | Excessive flashing of headlights is not permitted |
| `PitlaneOpenPrac` | raceDirector | `5_pitlane_open.WAV` | Pitlane open |
| `PitlaneOpenQual` | raceDirector | `<SayVehClass>`, `6_qualifying_started.WAV` | Pitlane open |
| `RaceCountdownBegin` | raceDirector | `8_grid_racestart.WAV` |  |
| `30secToRaceStart` | raceDirector | `9_start_30s.WAV` |  |
| `10secToRaceStart` | raceDirector | `10_start_10s.WAV` |  |
| `FormationLapInstruction` | raceDirector | `12_follow_car.WAV` |  |
| `TrackLimits` | raceDirector | `0_car.WAV`, `<SayNumber>`, `14_track_limits.WAV` |  |
| `YellowFlagSector` | raceDirector | `15_yellow_flag_sector.WAV`, `<SayNumber>` |  |
| `YellowFlagSectorClear` | raceDirector | `16_clear_in_sector.WAV`, `<SayNumber>` |  |
| `PlayerReceiveDQ` | raceDirector | `22_blackflag_car.WAV`, `<SayNumber>`, `23_return_pits_for.WAV`, `<SayPenaltyReason>` | Disqualified - {} |
| `TimePenalty` | raceDirector | `0_car.WAV`, `<SayNumber>`, `<pause>`, `<SayNumber>`, `24_second_time_penalty.WAV` | {} second time penalty for {} |
| `DriveThroughIssued` | raceDirector | `0_car.WAV`, `<SayNumber>`, `27_dt_for.WAV`, `<SayPenaltyReason>` | Drive-through penalty for {} |
| `LaptimeDeleted` | raceDirector | `0_car.WAV`, `<SayNumber>`, `28_lap_deleted_track_limits.WAV` | Track Limits - lap deleted |
| `BlueFlag` | raceDirector | `0_car.WAV`, `<SayNumber>`, `29_blue_flagged.WAV` | Blue flag - stay predictable |
| `CarStoppedOnTrack` | raceDirector | `0_car.WAV`, `<SayNumber>`, `30_rejoin.WAV` | Be careful when rejoining the circuit |
| `LeaderOnLastLap` | raceDirector | `31_last_lap.WAV` | Leader has entered the last lap |
| `ChequeredFlag` |  | — |  |
| `TrackStartToBeWet` | raceDirector | `1_track_wet_2.WAV` | Track is now wet |
| `StopGoPenalty` | raceDirector | `0_car.WAV`, `<SayNumber>`, `<pause>`, `<SayNumber>`, `25_stopgo_penalty_fort.WAV`, `<SayPenaltyReason>`, `26_return_to_pit.WAV` | {}s stop/go penalty for {} - stop in your pitbox to serve |

## 4. Clips « moments » (directeur de course)

- `10_start_10s.WAV` — 3.06s
- `11_start_formationlap.WAV` — 2.90s
- `12_follow_car.WAV` — 5.25s
- `13_green_flag.WAV` — 0.91s
- `14_track_limits.WAV` — 2.63s
- `15_yellow_flag_sector.WAV` — 1.66s
- `16_clear_in_sector.WAV` — 1.14s
- `17_yellow_flag_turn.WAV` — 1.44s
- `18_prepare_fcy.WAV` — 1.85s
- `19_fcy_countdown.WAV` — 14.31s
- `1_track_wet.WAV` — 6.26s
- `1_track_wet_1.WAV` — 3.89s
- `1_track_wet_2.WAV` — 1.90s
- `20_sc_deployed.WAV` — 7.95s
- `21_sc_removing.WAV` — 3.04s
- `22_blackflag_car.WAV` — 1.60s
- `23_return_pits_for.WAV` — 2.33s
- `24_second_time_penalty.WAV` — 4.76s
- `25_stopgo_penalty_fort.WAV` — 1.70s
- `26_return_to_pit.WAV` — 3.12s
- `27_dt_for.WAV` — 1.52s
- `28_lap_deleted_track_limits.WAV` — 3.21s
- `29_blue_flagged.WAV` — 4.66s
- `2_track_slippery.WAV` — 5.34s
- `30_rejoin.WAV` — 3.04s
- `31_last_lap.WAV` — 1.96s
- `32_checkered_flag.WAV` — 4.60s
- `33_wrong_way.WAV` — 3.46s
- `34_headlights.WAV` — 1.34s
- `35_headlights_now.WAV` — 2.20s
- `36_pitlane_closed_formation_lap.WAV` — 2.78s
- `37_pitlane_exit.WAV` — 4.38s
- `38_remove_fcy.WAV`
- `39_thank_you.WAV` — 0.49s
- `3_headlights_on.WAV` — 2.10s
- `4_excessive_flashing.WAV` — 3.41s
- `5_pitlane_open.WAV` — 1.66s
- `6_qualifying_started.WAV` — 1.65s
- `7_hyperpole_started.WAV` — 1.67s
- `8_grid_racestart.WAV` — 4.28s
- `9_start_30s.WAV` — 3.30s
## 5. Pack legacy « Commentary English (USA) » — `Installed\Commentary\Commentary\1.0\CommentaryEnglish-USA.mas`

Archive au format rFactor 2 ancien (`GMOTOR_MAS_2.90`, **sans chiffrement par fichier**) :
**113 WAV + `CommentaryEnglish-USA.ini`** (21 Ko, 114 entrées, 159 s de voix au total,
0,3–5 s par clip ; mélange 11 025 Hz mono et 44 100 Hz stéréo). C'est le **banc de voix
du système « commentary » rFactor 2** dont le spotter/ingénieur ancien dépend
(ancêtre du spotter de LMU ; les options `Spotter *` du jeu le pilotent).

L'INI décrit les **événements** (Detail/Spacing/Priority/Probability/TTL/Break/Volume,
`Variable=Random|Session|Input1…`, chaînage `PlayEvent`) :

- **Spotter** : `Clear` (`.`/`still`), `Clear Inside`, `Clear Outside`, `Car/Cars Inside`,
  `Car/Cars Outside`, `Cars Both Sides` (`car_inside`, `car_outside`, `car_3_wide_in/mid/out`, `clear*`, `still`).
- **Chronos** : `PlayerLaptime`, `LaptimeTenth`, `LaptimeHundredth` (`lap_time*`, `point`, `num_*`).
- **Positions** : `position_1..10`, `top5`, `lead`, `leader behind`, `long line`, `lucky dog`, `get behind`.
- **Drapeaux / FCY** : Checkered, Green, White, Black, Yellow ; `Pending*`, `Caution*`,
  `CautionEnd(Double)`, `PitsOpen(Lead)`, `leader_yellow*`, `flag_*`.
- **Stand** : `PITS_*` (countdown, fill up, gas/low gas, four tires, LS/RS tires, slow, go, can't fix…).
- **Incidents (commentaire)** : `WHOA_*`, `WRECK_*`, `CAR_SPIN/WALL/WRECK/OFFTRACK/LAP_DOWN`, `CHECK_GUAGES`.
- **Divers** : `START.wav`, `321.wav`, `DOING_GREAT.wav`.

Sorties : `tools/out/toolcheck/CommentaryEnglish/` (114 fichiers + `entries.txt`).

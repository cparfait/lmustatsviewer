# RaceDirector.mas — contenu complet (LMU v1.5)

Extrait de `Core\RaceDirector\RaceDirector.mas` (composant Studio 397 v1.0, 19 241 959 octets, format rF2 sans chiffrement par fichier → **149/149 entrées extraites**). 149 entrées : **148 WAV** (8 kHz mono 16 bits pour la plupart, voix) + **`Commentary.json`** (les événements). Total voix : **237.9 s**.

Fichiers : WAV extraits dans `tools/out/toolcheck/RaceDirector/`, JSON source dans `tools/out/RaceDirector/Commentary.json`.

**Chiffrement** : l'**en-tête est chiffré** (comme tout MAS LMU/rF2 : magie `6D 31 1F 21 5F 1F 3F 45`, clés en 0x10/0x14, table des fichiers chiffrée à partir de 0x7C, taille d'en-tête en 0x78 → ici 38 156 o, données à 0x7C + 38 156 = 38 280) ; les **fichiers, non** : le digest de la table (0x38/0x3C) est égal à `sign(clé32, clé64)`, donc le moteur stocke de simples flux zlib. Vérifié : les 149 entrées se décompressent directement depuis l'archive (magie `78 DA`, tailles exactes) — contrairement à `Default.mas` (`sans-chiffrement-fichier=False`, octets `0E CE 89 F7…`, inflate impossible) et au pack legacy (`CommentaryEnglish-USA.mas`, chiffrement par fichier mais algorithme rF2 2008 résolu).

## 1. Inventaire (nom · rôle · durée · texte prononcé)

| fichier | durée | taille | texte prononcé |
|---|---|---|---|
| `0_GTE.WAV` | 0.94 s | 85902 o | G T E |
| `0_LMGT3.WAV` | 1.12 s | 101542 o | LM GT3 |
| `0_LMP2.WAV` | 0.94 s | 85666 o | LMP two |
| `0_LMP3.WAV` | 0.98 s | 89194 o | LMP three |
| `0_car.WAV` | 0.34 s | 32898 o | car |
| `0_garage56.WAV` | 1.57 s | 141700 o | garage fifty six |
| `0_hypercar.WAV` | 0.81 s | 73720 o | hyper car |
| `0_innovative_car.WAV` | 1.15 s | 103952 o | innovative car |
| `10_start_10s.WAV` | 3.06 s | 272628 o | formation lapped start in ten seconds |
| `11_start_formationlap.WAV` | 2.90 s | 258538 o | green flag start of the formation of up |
| `12_follow_car.WAV` | 5.25 s | 465822 o | follow the car in front no excessive weaving or erratic breaking |
| `13_green_flag.WAV` | 0.91 s | 82690 o | green flag |
| `14_track_limits.WAV` | 2.63 s | 234938 o | warning for track limits violation |
| `15_yellow_flag_sector.WAV` | 1.66 s | 149164 o | the yellow flag in factor |
| `16_clear_in_sector.WAV` | 1.14 s | 103272 o | clear in sector |
| `17_yellow_flag_turn.WAV` | 1.44 s | 130128 o | yellow flag and turn |
| `18_prepare_fcy.WAV` | 1.85 s | 165928 o | prepare for full course yellow |
| `19_fcy_countdown.WAV` | 14.31 s | 1265316 o | we will go full course yellow and ten nine eight seven six five four three two one whole course yellow we are under full course hello |
| `1_track_wet.WAV` | 6.26 s | 554594 o | the track is declared wet wet buyers are permitted the track is declared when |
| `1_track_wet_1.WAV` | 3.89 s | 345850 o | the track is declared wet wet tyres are permitted |
| `1_track_wet_2.WAV` | 1.90 s | 170338 o | the track is now wet |
| `20_sc_deployed.WAV` | 7.95 s | 703716 o | safety car lip lloyd safety car deployed leader please reduce your speed know overtaking safety gonna has been deployed |
| `21_sc_removing.WAV` | 3.04 s | 270912 o | we are removing the safety car at the end of this lab |
| `22_blackflag_car.WAV` | 1.60 s | 144302 o | black flag on car |
| `23_return_pits_for.WAV` | 2.33 s | 208626 o | return to the pits immediately |
| `24_second_time_penalty.WAV` | 4.76 s | 422444 o | second time penalty to react to your next pit stop or the race results |
| `25_stopgo_penalty_fort.WAV` | 1.70 s | 153056 o | second stop and go penalty |
| `26_return_to_pit.WAV` | 3.12 s | 277594 o | return to the pit lane and stop in your bed bugs |
| `27_dt_for.WAV` | 1.52 s | 136834 o | as a drive through penalty |
| `28_lap_deleted_track_limits.WAV` | 3.21 s | 286032 o | the lab deleted due to track limit violation |
| `29_blue_flagged.WAV` | 4.66 s | 413672 o | your main blue flag stay on the racing line along the other car to pass you |
| `2_track_slippery.WAV` | 5.34 s | 473592 o | the track surface is slippery all drivers advised to proceed with extreme caution |
| `30_rejoin.WAV` | 3.04 s | 270994 o | when we grinding the track please do it safely |
| `31_last_lap.WAV` | 1.97 s | 176052 o | leader has entered the last lap |
| `32_checkered_flag.WAV` | 4.60 s | 408476 o | checkered flag, the race has now been completed, return safely to the pit lane |
| `33_wrong_way.WAV` | 3.46 s | 307686 o | you are driving the wrong way please turn around immediately |
| `34_headlights.WAV` | 1.34 s | 120552 o | turn on your headlights |
| `35_headlights_now.WAV` | 2.20 s | 196798 o | please turn on your headlights immediately |
| `36_pitlane_closed_formation_lap.WAV` | 2.78 s | 248204 o | the pit lane is closed during the formation lap |
| `37_pitlane_exit.WAV` | 4.38 s | 388904 o | you must drive through the pit lane and wait for the green light a bit exit |
| `38_remove_fcy.WAV` | 14.58 s | 5669426 o | i'm going for course halo in ten nine eight seven six five four three two one four course shallow has been removed |
| `39_thank_you.WAV` | 0.49 s | 45974 o | thank you |
| `3_headlights_on.WAV` | 2.10 s | 187978 o | headlights are to be switched on |
| `4_excessive_flashing.WAV` | 3.41 s | 303708 o | excessive flashing of headlights which is not permitted |
| `5_pitlane_open.WAV` | 1.66 s | 149154 o | the pitlane news now open |
| `6_qualifying_started.WAV` | 1.65 s | 147858 o | qualifying have started |
| `7_hyperpole_started.WAV` | 1.67 s | 149906 o | hyper ball has started |
| `8_grid_racestart.WAV` | 4.28 s | 380444 o | all cars to your grid positions for the race start, please |
| `9_start_30s.WAV` | 3.30 s | 293818 o | started of formation live in thirty seconds |
| `Reason_10_safety_car.WAV` | 2.78 s | 247710 o | for this respect of the safety car procedure |
| `Reason_11_driving.WAV` | 1.68 s | 150648 o | for driving and safely |
| `Reason_12_unsafe_release.WAV` | 2.10 s | 187978 o | for an unsafe release |
| `Reason_1_track_limits.WAV` | 1.84 s | 164872 o | for excessive track limits |
| `Reason_2_start_procedure.WAV` | 2.40 s | 214438 o | for not respecting start procedures |
| `Reason_3_speeding.WAV` | 6.97 s | 617994 o | for speeding and a bit lame the maximum speed is sixty kilometers per hour or thirty seven mph |
| `Reason_4_track_limits.WAV` | 2.31 s | 206380 o | photo overtaking taking beyond the track limits |
| `Reason_5_contact.WAV` | 1.76 s | 157940 o | a contact with another car |
| `Reason_6_rejoyn.WAV` | 2.63 s | 234876 o | for rejoining the track in an unsafe way |
| `Reason_7_virtual_energy.WAV` | 2.20 s | 196798 o | for exceeding your virtual energy |
| `Reason_8_yellow_flags.WAV` | 2.31 s | 206198 o | for this respect of yellow flags |
| `Reason_9_blue_flags.WAV` | 2.36 s | 210608 o | for disrespect of blue flags |
| `engineer_car_inside.wav` | 0.70 s | 22738 o | car inside |
| `engineer_car_outside.wav` | 0.92 s | 29642 o | car outside |
| `engineer_cars_3_wide_in.wav` | 1.08 s | 34812 o | three wide inside |
| `engineer_cars_3_wide_mid.wav` | 0.86 s | 27738 o | three wide middle |
| `engineer_cars_3_wide_out.wav` | 1.41 s | 45550 o | three wide outside |
| `engineer_clear.wav` | 0.52 s | 16954 o | clear |
| `engineer_clear_inside.wav` | 0.82 s | 26458 o | clear inside |
| `engineer_clear_outside.wav` | 0.77 s | 24926 o | clear outside |
| `engineer_lap_time.wav` | 0.43 s | 14074 o | time |
| `engineer_lap_time_2a.wav` | 0.95 s | 30746 o | time |
| `engineer_lap_time_2b.wav` | 0.33 s | 10822 o | lap |
| `engineer_numbers_0.wav` | 0.51 s | 16474 o | right |
| `engineer_numbers_1.wav` | 0.31 s | 10310 o | one |
| `engineer_numbers_10.wav` | 0.43 s | 14246 o | then |
| `engineer_numbers_11.wav` | 0.44 s | 14482 o | eleven |
| `engineer_numbers_12.wav` | 0.40 s | 13042 o | well |
| `engineer_numbers_13.wav` | 0.57 s | 18482 o | the team |
| `engineer_numbers_14.wav` | 0.61 s | 19858 o | okay |
| `engineer_numbers_15.wav` | 0.57 s | 18598 o | — |
| `engineer_numbers_16.wav` | 0.53 s | 17234 o | sixteen |
| `engineer_numbers_17.wav` | 0.58 s | 18786 o | seventeen |
| `engineer_numbers_18.wav` | 0.49 s | 16002 o | he |
| `engineer_numbers_19.wav` | 0.56 s | 18314 o | nineteen |
| `engineer_numbers_2.wav` | 0.35 s | 11522 o | — |
| `engineer_numbers_20.wav` | 0.47 s | 15526 o | twenty |
| `engineer_numbers_3.wav` | 0.32 s | 10386 o | — |
| `engineer_numbers_30.wav` | 0.46 s | 15058 o | the |
| `engineer_numbers_4.wav` | 0.30 s | 9774 o | — |
| `engineer_numbers_40.wav` | 0.45 s | 14610 o | — |
| `engineer_numbers_5.wav` | 0.39 s | 12762 o | hi |
| `engineer_numbers_50.wav` | 0.41 s | 13602 o | the |
| `engineer_numbers_6.wav` | 0.41 s | 13306 o | the |
| `engineer_numbers_60.wav` | 0.50 s | 16290 o | think the |
| `engineer_numbers_7.wav` | 0.43 s | 14006 o | they haven't |
| `engineer_numbers_70.wav` | 0.43 s | 14106 o | seventy |
| `engineer_numbers_8.wav` | 0.36 s | 11870 o | — |
| `engineer_numbers_80.wav` | 0.37 s | 12222 o | — |
| `engineer_numbers_9.wav` | 0.37 s | 12242 o | time |
| `engineer_numbers_90.wav` | 0.53 s | 17322 o | ninety |
| `engineer_point.wav` | 0.33 s | 10766 o | point |
| `numbers_0.WAV` | 0.61 s | 56364 o | zero |
| `numbers_1.WAV` | 0.46 s | 43438 o | one |
| `numbers_10.WAV` | 0.37 s | 35576 o | then |
| `numbers_100.WAV` | 0.67 s | 61782 o | one hundred |
| `numbers_1000.WAV` | 0.73 s | 67240 o | thousand |
| `numbers_100_and.WAV` | 1.12 s | 101892 o | one hundred and |
| `numbers_11.WAV` | 0.55 s | 51576 o | eleven |
| `numbers_12.WAV` | 0.49 s | 46358 o | well |
| `numbers_13.WAV` | 0.68 s | 62732 o | thirteen |
| `numbers_14.WAV` | 0.69 s | 63546 o | fourteen |
| `numbers_15.WAV` | 0.67 s | 61404 o | fifteen |
| `numbers_16.WAV` | 0.76 s | 69790 o | sixteen |
| `numbers_17.WAV` | 0.88 s | 80374 o | seventeen |
| `numbers_18.WAV` | 0.61 s | 56962 o | eighteen |
| `numbers_19.WAV` | 0.72 s | 66262 o | nineteen |
| `numbers_2.WAV` | 0.37 s | 35604 o | though |
| `numbers_20.WAV` | 0.47 s | 44464 o | twenty |
| `numbers_200.WAV` | 0.62 s | 57608 o | two hundred |
| `numbers_200_and.WAV` | 1.00 s | 90668 o | the hundred and |
| `numbers_3.WAV` | 0.46 s | 43330 o | three |
| `numbers_30.WAV` | 0.55 s | 51266 o | thirty |
| `numbers_300.WAV` | 0.72 s | 66056 o | three hundred |
| `numbers_300_and.WAV` | 1.18 s | 106904 o | three hundred and |
| `numbers_4.WAV` | 0.49 s | 45678 o | for |
| `numbers_40.WAV` | 0.57 s | 52818 o | forty |
| `numbers_400.WAV` | 0.63 s | 58320 o | four and |
| `numbers_400_and.WAV` | 1.17 s | 106320 o | four hundred and |
| `numbers_5.WAV` | 0.53 s | 49232 o | five |
| `numbers_50.WAV` | 0.56 s | 52560 o | fifty |
| `numbers_500.WAV` | 0.75 s | 69236 o | five hundred |
| `numbers_500_and.WAV` | 1.17 s | 105492 o | five hundred and |
| `numbers_6.WAV` | 0.58 s | 53712 o | six |
| `numbers_60.WAV` | 0.66 s | 60796 o | sixty |
| `numbers_600.WAV` | 0.78 s | 71850 o | six hundred |
| `numbers_600_and.WAV` | 1.24 s | 112126 o | six hundred and |
| `numbers_7.WAV` | 0.51 s | 47354 o | seven |
| `numbers_70.WAV` | 0.68 s | 62732 o | seventy |
| `numbers_700.WAV` | 0.86 s | 78280 o | seven hundred |
| `numbers_700_and.WAV` | 1.18 s | 107174 o | seven hundred and |
| `numbers_8.WAV` | 0.46 s | 42942 o | it |
| `numbers_80.WAV` | 0.55 s | 50996 o | eighteen |
| `numbers_800.WAV` | 0.71 s | 65432 o | eight hundred |
| `numbers_800_and.WAV` | 1.17 s | 106196 o | eight hundred and |
| `numbers_9.WAV` | 0.46 s | 43514 o | mine |
| `numbers_90.WAV` | 0.63 s | 58530 o | ninety |
| `numbers_900.WAV` | 0.71 s | 65530 o | nine hundred |
| `numbers_900_and.WAV` | 1.23 s | 111248 o | nine hundred and |

## 2. Les événements de `Commentary.json`

`notificationType` : **raceDirector** (directeur) ou **raceEngineer** (l'app « engineer » du jeu). `notification` = texte affiché ; la séquence liste ce qui est **prononcé** (fichiers) et les variables (`<event>`, `<pause>`, `switch`).

| événement | type | propriétés | séquence / dit |
|---|---|---|---|
| `CarAheadOffTrack` | — | — | — |
| `CheckeredFlagPlayer` | raceDirector | notificationType=raceDirector; notification=Chequered flag - race over; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={full:[Player,Teammate]} | 32_checkered_flag.WAV |
| `ClosingGapAhead` | — | — | — |
| `CriticalVirtEnergy` | — | — | — |
| `DeltaOnLeader` | — | — | — |
| `DriverAheadSpun` | — | — | — |
| `FallingBehind` | — | — | — |
| `FastestLapOfRace` | — | — | — |
| `FormationLeftLane` | — | — | — |
| `FormationRightLane` | — | — | — |
| `HalfTimeWarning` | — | — | — |
| `HourUpdate` | — | — | — |
| `LowFuel` | — | — | — |
| `LowVirtEnergy` | — | — | — |
| `PlayerDamageCar` | — | — | — |
| `PlayerPos1` | — | — | — |
| `PracEndedGarage` | — | — | — |
| `PracEndedOnTrack` | — | — | — |
| `PracLeavePits` | — | — | — |
| `QualifyHasStarted` | — | — | — |
| `QualLeavePits` | — | — | — |
| `RaceEndPodium` | — | — | — |
| `RaceEndWin` | — | — | — |
| `RaceStartUpcoming` | — | — | — |
| `RequestPit` | — | — | — |
| `TireWearWarning` | — | — | — |
| `TiresTooColdWarning` | — | — | — |
| `TiresTooHotWarning` | — | — | — |
| `WrongWeatherTyres` | — | — | — |
| `RaceTimeRemaining` | raceDirector | notificationType=raceDirector; notification=Time Remaining: {}:{}:{}; notificationVerbosity={limited:[Player]} | — |
| `Caution` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | leader_yellow.wav |
| `CautionClosed` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | leader_yellow_closed.wav |
| `CautionEnd` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | 38_remove_fcy.WAV |
| `CautionEndDouble` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | caution_end_double.wav |
| `FormationStart` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | 11_start_formationlap.WAV |
| `GreenFlag` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | <SayVehClass> 13_green_flag.WAV |
| `LaptimeHundredth` | raceEngineer | notificationType=raceEngineer; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.25 | switch(Input1RoundFunc,100,60000,10){0⇒, 1⇒, {'min': 2, 'max': 9}→[switch(Input1RoundFunc,100,60000,10){2→engineer_numbers_20.wav, 3→engineer_numbers_30.wav, 4→engineer_numbers_40.wav, 5→engineer_numbers_50.wav… |
| `LaptimeTenth` | raceEngineer | notificationType=raceEngineer; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | switch(Input1RoundFunc,10,6000,10){0⇒, 1⇒, {'min': 2, 'max': 9}→[switch(Input1RoundFunc,10,6000,10){2→engineer_numbers_20.wav, 3→engineer_numbers_30.wav, 4→engineer_numbers_40.wav, 5→engineer_numbers_50.wav… |
| `SayNumberTensOnes` | raceDirector | notificationType=raceDirector; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.0 | switch(Input1IntFunc,1,1,100){1→numbers_1.WAV, 2→numbers_2.WAV, 3→numbers_3.WAV, 4→numbers_4.WAV, 5→numbers_5.WAV, 6→numbers_6.WAV, 7→numbers_7.WAV, 8→numbers_8.WAV, 9→numbers_9.WAV, 10→numbers_10.WAV… |
| `SayNumber` | raceDirector | notificationType=raceDirector; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.0 | switch(Input1IntFunc,1,1,1000){0→numbers_0.WAV, {'min': 1, 'max': 99}→<SayNumberTensOnes>, {'min': 100, 'max': 999}⇒} |
| `SayVehClass` | raceDirector | notificationType=raceDirector; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.0 | switch(Input1IntFunc,1,1,0){0→0_hypercar.WAV, 1→todo.wav, 2→0_LMP2.WAV, 3→0_LMP2.WAV, 4→0_LMP3.WAV, 5→0_GTE.WAV, 6→0_LMGT3.WAV, 7→0_innovative_car.WAV} |
| `SayPenaltyReason` | raceDirector | notificationType=raceDirector | switch(Input1IntFunc,1,1,0){1→Reason_1_track_limits.WAV, 2→Reason_2_start_procedure.WAV, 3→Reason_3_speeding.WAV, 4→Reason_4_track_limits.WAV, 5→Reason_5_contact.WAV, 6→Reason_6_rejoyn.WAV… |
| `Pending` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | lmu_flag_yellow_2.wav |
| `PendingClosed` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | lmu_flag_yellow_2.wav |
| `PendingFrozen` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | lmu_flag_yellow.wav |
| `PendingFrozenClosed` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | lmu_flag_yellow.wav |
| `PenaltyMassApplied` | raceDirector | notificationType=raceDirector; notification=Car {} has {}{} penalty mass applied; notificationVerbosity={limited:[Global]} | — |
| `PitsOpenRace` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=0.8; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={full:[Global]}; notificationVerbosity={full:[Global]} | 5_pitlane_open.WAV |
| `PlayerLaptime` | raceEngineer | notificationType=raceEngineer; spacing=0.0; priority=0.5; probability=1.0; timeout=10.0; break=0.25; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | {...} switch(Input1RoundFunc,100,600000,0){0→<LaptimeHundredth>} |
| `RaceStartGreen` | raceDirector | notificationType=raceDirector; spacing=5.0; priority=1.0; probability=1.0; timeout=10.0; break=2.0; audioVerbosity={limited:[Global]}; notificationVerbosity={limited:[Global]} | 13_green_flag.WAV |
| `TurnSpeedLimiterOffReminder` | raceEngineer | notificationType=raceEngineer; notification=Turn off speed limiter: {}; notificationVerbosity={limited:[Player]} | — |
| `TurnSpeedLimiterOffReminderNoBind` | raceEngineer | notificationType=raceEngineer; notification=Your speed limiter is on but you haven't assigned a control to turn it off; notificationVerbosity={limited:[Player]} | — |
| `PitlaneClosedDuringFormation` | raceDirector | notificationType=raceDirector; notification=Pit lane closed during formation lap. You must drive through the pit lane; audioVerbosity={limited:[Player,Teammate]}… | 0_car.WAV <SayNumber> 36_pitlane_closed_formation_lap.WAV |
| `PenaltyRemovedByLiveSteward` | raceDirector | notificationType=raceDirector; notification=Car {} has {} penalty removed by live steward; notificationVerbosity={limited:[Global]} | — |
| `WrongWay` | raceDirector | notificationType=raceDirector; notification=Wrong Way; spacing=30; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> 33_wrong_way.WAV |
| `WrongWayUndo` | — | — | — |
| `DrivingInDarkWithoutHeadlights` | raceDirector | notificationType=raceDirector; notification=Driving In Dark Without Headlights; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | — |
| `TurnOnHeadlightsNow` | raceDirector | notificationType=raceDirector; notification=TURN ON YOUR HEADLIGHTS NOW: {}; spacing=30; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> 35_headlights_now.WAV |
| `TurnOnHeadlights` | raceDirector | notificationType=raceDirector; notification=Turn on your headlights: {}; spacing=30; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> 34_headlights.WAV |
| `OneLapAlsoDeducted` | raceDirector | notificationType=raceDirector; notification=Car {}. 1 Lap Also Deducted; notificationVerbosity={limited:[Global]} | — |
| `LapsAlsoDeducted` | raceDirector | notificationType=raceDirector; notification=Car {}. {} Laps Also Deducted; notificationVerbosity={limited:[Global]} | — |
| `DrivingTooSlowMovedToEndOfLine` | raceDirector | notificationType=raceDirector; notification=Driving Too Slow: Moved To End Of Line; audioVerbosity={limited:[Player]}; notificationVerbosity={limited:[Player]} | — |
| `MustDriveThroughPitlane` | raceDirector | notificationType=raceDirector; notification=You must drive through the pit lane and wait for the green light at the pit exit.; audioVerbosity={limited:[Player,Teammate]}… | 0_car.WAV <SayNumber> 37_pitlane_exit.WAV |
| `SkippingFormationLap` | raceDirector | notificationType=raceDirector; notification=Skipping Formation Lap ...; notificationVerbosity={limited:[Global]} | — |
| `Minimum Drive Time Achieved` | raceDirector | notificationType=raceDirector; notification=Minimum Drive Time Achieved; notificationVerbosity={limited:[Player]} | — |
| `PressToSkipFormation` | raceDirector | notificationType=raceDirector; notification=Press {} To Skip Formation Lap; spacing=0.0; notificationVerbosity={limited:[Global]} | — |
| `TrackSurfaceIsSlippery` | raceDirector | notificationType=raceDirector; notification=Caution - slippery conditions; audioVerbosity={full:[Global]}; notificationVerbosity={limited:[Global]} | 2_track_slippery.WAV |
| `HeadlightsNowRequired` | raceDirector | notificationType=raceDirector; notification=Turn on headlights; spacing=60.0; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 3_headlights_on.WAV |
| `FlashLightsWarning` | raceDirector | notificationType=raceDirector; notification=Excessive flashing of headlights is not permitted; spacing=120.0; audioVerbosity={full:[Teammate], limited:[Player]}… | 0_car.WAV <SayNumber> 4_excessive_flashing.WAV |
| `PitlaneOpenPrac` | raceDirector | notificationType=raceDirector; notification=Pitlane open; audioVerbosity={full:[Global]}; notificationVerbosity={full:[Global]} | 5_pitlane_open.WAV |
| `PitlaneOpenQual` | raceDirector | notificationType=raceDirector; notification=Pitlane open; audioVerbosity={full:[Global]}; notificationVerbosity={full:[Global]} | <SayVehClass> 6_qualifying_started.WAV |
| `RaceCountdownBegin` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | 8_grid_racestart.WAV |
| `30secToRaceStart` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | 9_start_30s.WAV |
| `10secToRaceStart` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | 10_start_10s.WAV |
| `FormationLapInstruction` | raceDirector | notificationType=raceDirector; audioVerbosity={full:[Global]} | 12_follow_car.WAV |
| `TrackLimits` | raceDirector | notificationType=raceDirector; spacing=30; audioVerbosity={full:[Player,Teammate]} | 0_car.WAV <SayNumber> 14_track_limits.WAV |
| `YellowFlagSector` | raceDirector | notificationType=raceDirector; audioVerbosity={limited:[Global]} | 15_yellow_flag_sector.WAV <SayNumber> |
| `YellowFlagSectorClear` | raceDirector | notificationType=raceDirector; audioVerbosity={full:[Global]} | 16_clear_in_sector.WAV <SayNumber> |
| `PlayerReceiveDQ` | raceDirector | notificationType=raceDirector; notification=Disqualified - {}; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 22_blackflag_car.WAV <SayNumber> 23_return_pits_for.WAV <SayPenaltyReason> |
| `TimePenalty` | raceDirector | notificationType=raceDirector; notification={} second time penalty for {}; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> <pause 0.4> <SayNumber> 24_second_time_penalty.WAV |
| `DriveThroughIssued` | raceDirector | notificationType=raceDirector; notification=Drive-through penalty for {}; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> 27_dt_for.WAV <SayPenaltyReason> |
| `LaptimeDeleted` | raceDirector | notificationType=raceDirector; notification=Track Limits - lap deleted; audioVerbosity={limited:[Player,Teammate]}; notificationVerbosity={limited:[Player,Teammate]} | 0_car.WAV <SayNumber> 28_lap_deleted_track_limits.WAV |
| `BlueFlag` | raceDirector | notificationType=raceDirector; notification=Blue flag - stay predictable; spacing=120; audioVerbosity={full:[Player,Teammate]}; notificationVerbosity={full:[Player,Teammate]} | 0_car.WAV <SayNumber> 29_blue_flagged.WAV |
| `CarStoppedOnTrack` | raceDirector | notificationType=raceDirector; notification=Be careful when rejoining the circuit; spacing=120; audioVerbosity={full:[Player,Teammate]}; notificationVerbosity={full:[Player,Teammate]} | 0_car.WAV <SayNumber> 30_rejoin.WAV |
| `LeaderOnLastLap` | raceDirector | notificationType=raceDirector; notification=Leader has entered the last lap; audioVerbosity={limited:[Global]}; notificationVerbosity={limited:[Global]} | 31_last_lap.WAV |
| `ChequeredFlag` | — | — | — |
| `TrackStartToBeWet` | raceDirector | notificationType=raceDirector; notification=Track is now wet; audioVerbosity={full:[Global]}; notificationVerbosity={full:[Global]} | 1_track_wet_2.WAV |
| `StopGoPenalty` | raceDirector | notificationType=raceDirector; notification={}s stop/go penalty for {} - stop in your pitbox to serve; audioVerbosity={limited:[Player,Teammate]}… | 0_car.WAV <SayNumber> <pause 0.4> <SayNumber> 25_stopgo_penalty_fort.WAV <SayPenaltyReason> 26_return_to_pit.WAV |

## 3. Composition d'une annonce (mécanique)
- **« Car N »** = `0_car.WAV` (« car ») + `numbers_*.WAV` (via `SayNumber`) + message ; `SayNumber` gère 0-999 : 0-19, dizaines (`numbers_20…90`), centaines (`numbers_100…900` + `_and`), `thousand`.
- **Classe** = `SayVehClass` (valeur de classe → fichier) : 0→`0_hypercar`, **1→`todo.wav` (placeholder manquant)**, 2 et 3→`0_LMP2`, 4→`0_LMP3`, 5→`0_GTE`, 6→`0_LMGT3`, 7→`0_innovative_car`. `0_garage56.WAV` existe mais n'est mappé par aucun `switch`.
- **Chronos** = `PlayerLaptime` → intro (`lap_time*`) + `LaptimeTenth`/`LaptimeHundredth` (minute/dizaine seconde + `point` + dixièmes/centièmes via `engineer_numbers_*`).
- **Raisons de pénalité** = `SayPenaltyReason` → `Reason_1…12` (limites, procédure de départ, vitesse, contact, rejonction, énergie virtuelle, jaune, bleu, safety car, conduite dangereuse, unsafe release).
- **Départ** : positions de grille (`8_grid_racestart`) → 30 s (`9`) → 10 s (`10`) → tour de formation (`11`,`12`) → vert (`13`).

## 4. Événements sans fichier (texte HUD/serveur, pas de voix dans cette archive)

`CarAheadOffTrack`, `ClosingGapAhead`, `CriticalVirtEnergy`, `DeltaOnLeader`, `DriverAheadSpun`, `FallingBehind`, `FastestLapOfRace`, `FormationLeftLane`, `FormationRightLane`, `HalfTimeWarning`, `HourUpdate`, `LowFuel`, `LowVirtEnergy`, `PlayerDamageCar`, `PlayerPos1`, `PracEndedGarage`, `PracEndedOnTrack`, `PracLeavePits`, `QualifyHasStarted`, `QualLeavePits`, `RaceEndPodium`, `RaceEndWin`, `RaceStartUpcoming`, `RequestPit`, `TireWearWarning`, `TiresTooColdWarning`, `TiresTooHotWarning`, `WrongWeatherTyres`, `WrongWayUndo`, `ChequeredFlag`

## 5. Références de fichiers absentes de cette archive

Le JSON cite des fichiers que l'archive ne contient pas — le moteur les cherche dans les autres archives (notamment le pack légacy) ou les ignore. Utile à connaître :

- `caution_end_double.wav`
- `leader_yellow.wav`
- `leader_yellow_closed.wav`
- `lmu_flag_yellow.wav`
- `lmu_flag_yellow_2.wav`
- `todo.wav`

## 6. Fichiers présents mais jamais cités par `Commentary.json`

19 WAV sont dans l'archive sans être référencés par le JSON : soit joués par du code natif du moteur, soit variantes/réserves. À vérifier au runtime (le JSON seul ne suffit pas à tout expliquer).

- `0_garage56.WAV`
- `17_yellow_flag_turn.WAV`
- `18_prepare_fcy.WAV`
- `19_fcy_countdown.WAV`
- `1_track_wet.WAV`
- `1_track_wet_1.WAV`
- `20_sc_deployed.WAV`
- `21_sc_removing.WAV`
- `39_thank_you.WAV`
- `7_hyperpole_started.WAV`
- `engineer_car_inside.wav`
- `engineer_car_outside.wav`
- `engineer_cars_3_wide_in.wav`
- `engineer_cars_3_wide_mid.wav`
- `engineer_cars_3_wide_out.wav`
- `engineer_clear.wav`
- `engineer_clear_inside.wav`
- `engineer_clear_outside.wav`
- `numbers_1000.WAV`

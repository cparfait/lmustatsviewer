# `Default.mas` — ce que contient la banque de sons par défaut (LMU v1.5)

`Core\Sounds\Default.mas` — composant Studio 397 « Default Sounds » v15, **157 886 135 o** (150,6 Mo). En-tête MAS lisible, **269 entrées** : **268 WAV** + `SampleEvents.json`. Décompressé : **176,9 Mo** ; données stockées à partir de 0x7C + 68 876 = **69 000**.

> **Chiffrement** : `sans-chiffrement-fichier=False` — contrairement à `RaceDirector.mas`, le contenu audio est **chiffré par fichier** (variante LMU 2.9x, non publique). On connaît donc les **noms, tailles et offsets** (ci-dessous) mais **pas** l'audio : aucune donnée extraite, pas de durée ni de transcription possible. Ce n'est pas une archive de voix : ce sont les **sons de véhicule, d'environnement et d'interface** partagés par le jeu.

## 1. Répartition par famille

| famille | entrées | part | rôle |
|---|---|---|---|
| GT3 (banque GT3) | 106 | 39 % | sons de la classe GT3 : roulement, freins, ABS, dérapages, chocs, limiteur |
| LMP (LMP2/LMP3) | 101 | 38 % | mêmes familles pour les prototypes LMP |
| LMHd (hypercar, transmission électrique) | 11 | 4 % | transmission/boîte hybride |
| LMDh | 3 | 1 % | châssis + pompe/shift |
| LMH (hypercar) | 2 | 1 % | châssis, allumage |
| h_* (jeu générique/ancien) | 21 | 8 % | set rF2 d'origine : châssis, moteur, chocs, vibreurs, TC… |
| UI (interface) | 4 | 1 % | clicks, hover, ambiances de menu |
| dummy | 2 | 1 % | sons muets de remplacement |
| génériques | 19 | 7 % | événements communs : chocs, vibreurs, dérapages, pluie, turbo, siège, départ |

## 2. Contenu par famille

### GT3 (banque GT3) — 106 fichiers (54 Mo)

Sous-familles : EXT_CRASH (5 intensités x 4 cibles) x20 · HIT (5 intensités x 4 cibles) x20 · ROADROLL_IN (+ par roue) x5 · ABS_IN x1 · BRAKE_EX x1 · BRAKE_EXT x1

`GT3_ABS_in.WAV`, `GT3_BRAKE_EX.wav`, `GT3_brake_ext.wav`, `GT3_BRAKE_IN.WAV`, `GT3_BROWNNOISE.WAV`, `GT3_CHASSIS_NOISE_EXT.WAV`, `GT3_CHASSIS_NOISE_IN.WAV`, `GT3_EXT_CRASH_1_car.WAV`, `GT3_EXT_CRASH_1_object.WAV`, `GT3_EXT_CRASH_1_special.WAV`, `GT3_EXT_CRASH_1_wall.WAV`, `GT3_EXT_CRASH_2_car.WAV`, `GT3_EXT_CRASH_2_object.WAV`, `GT3_EXT_CRASH_2_special.WAV`, `GT3_EXT_CRASH_2_wall.WAV`, `GT3_EXT_CRASH_3_car.WAV`, `GT3_EXT_CRASH_3_object.WAV`, `GT3_EXT_CRASH_3_special.WAV`, `GT3_EXT_CRASH_3_wall.WAV`, `GT3_EXT_CRASH_4_car.WAV`, `GT3_EXT_CRASH_4_object.WAV`, `GT3_EXT_CRASH_4_special.WAV`, `GT3_EXT_CRASH_4_wall.WAV`, `GT3_EXT_CRASH_5_car.WAV`, `GT3_EXT_CRASH_5_object.WAV`, `GT3_EXT_CRASH_5_special.WAV`, `GT3_EXT_CRASH_5_wall.WAV`, `GT3_EXT_SKID_HARD.WAV`, `GT3_EXT_SKID_SOFT.WAV`, `GT3_GRASSROLL_EXT.WAV`, `GT3_GRASSROLL_IN.WAV`, `GT3_grassskid_in.wav`, `GT3_GRAVELROLL_EXT.WAV`, `GT3_GRAVELROLL_IN.WAV`, `GT3_gravelskid_in.wav`, `GT3_HIT1_car.wav`, `GT3_HIT1_object.WAV`, `GT3_HIT1_special.wav`, `GT3_HIT1_wall.WAV`, `GT3_HIT2_car.wav`, `GT3_HIT2_object.WAV`, `GT3_HIT2_special.wav`, `GT3_HIT2_wall.WAV`, `GT3_HIT3_car.wav`, `GT3_HIT3_object.WAV`, `GT3_HIT3_special.wav`, `GT3_HIT3_wall.WAV`, `GT3_HIT4_car.wav`, `GT3_HIT4_object.WAV`, `GT3_HIT4_special.wav`, `GT3_HIT4_wall.WAV`, `GT3_HIT5_car.wav`, `GT3_HIT5_object.WAV`, `GT3_HIT5_special.wav`, `GT3_HIT5_wall.WAV`, `GT3_IGNITION_IN.WAV`, `GT3_LIMITER_EXT.WAV`, `GT3_LIMITER_IN.WAV`, `GT3_marbles_high_ext.wav`, `GT3_MARBLES_HIGH_IN.WAV`, `GT3_marbles_low_ext.wav`, `GT3_MARBLES_LOW_IN.WAV`, `GT3_ROADROLL_IN.WAV`, `GT3_ROADROLL_IN_FL.WAV`, `GT3_ROADROLL_IN_FR.WAV`, `GT3_ROADROLL_IN_RL.WAV`, `GT3_ROADROLL_IN_RR.WAV`, `GT3_RUMBLEFLAT_EXT.WAV`, `GT3_RUMBLEFLAT_EXT4_S19974.WAV`, `GT3_RUMBLEFLAT_IN.WAV`, `GT3_RUMBLENOISE_EXT3.WAV`, `GT3_RUMBLENOISE_L_EXT2.WAV`, `GT3_RUMBLENOISE_L_IN.WAV`, `GT3_RUMBLENOISE_R_EXT2.WAV`, `GT3_RUMBLENOISE_R_IN.WAV`, `GT3_RUMBLE_EXT.WAV`, `GT3_RUMBLE_EXT4_S19974.WAV`, `GT3_RUMBLE_IN.WAV`, `GT3_SCRAPE_BARRIER_IN.WAV`, `GT3_SCRAPE_EX.wav`, `GT3_SCRAPE_EX2.wav`, `GT3_SCRAPE_IN.WAV`, `GT3_SCRUB_IN.WAV`, `GT3_SCRUB_WET_IN.WAV`, `GT3_ShiftProtect.wav`, `GT3_SHIFT_EXT.WAV`, `GT3_SKID_IN.WAV`, `GT3_SKID_WET_IN.WAV`, `GT3_TC_ext.wav`, `GT3_TC_in.wav`, `GT3_WET_BROWNNOISE.WAV`, `GT3_WET_ROADROLL_IN_FL.WAV`, `GT3_WET_ROADROLL_IN_FR.WAV`, `GT3_WET_ROADROLL_IN_RL.WAV`, `GT3_WET_ROADROLL_IN_RR.WAV`, `GT3_WET_RUMBLEFLAT_EXT.WAV`, `GT3_WET_RUMBLEFLAT_EXT4_S19974.wav`, `GT3_WET_RUMBLEFLAT_IN.WAV`, `GT3_WET_RUMBLE_EXT.WAV`, `GT3_WET_RUMBLE_EXT4_S19974.wav`, `GT3_WET_RUMBLE_IN.WAV`, `GT3_WIND_EXT.WAV`, `GT3_wind_L_in.wav`, `GT3_wind_R_in.wav`, `GT3_WIPER_FAST_IN.WAV`, `GT3_WIPER_SLOW_IN.WAV`

### LMP (LMP2/LMP3) — 101 fichiers (52,4 Mo)

Sous-familles : EXT_CRASH (5 intensités x 4 cibles) x20 · HIT (5 intensités x 4 cibles) x20 · ROADROLL_IN (+ par roue) x5 · BRAKE_EX x1 · BRAKE_EXT x1 · BRAKE_IN x1

`LMP_BRAKE_EX.wav`, `LMP_brake_ext.wav`, `LMP_BRAKE_IN.WAV`, `LMP_BROWNNOISE.WAV`, `LMP_CHASSIS_NOISE_EXT.WAV`, `LMP_EXT_CRASH_1_car.WAV`, `LMP_EXT_CRASH_1_object.WAV`, `LMP_EXT_CRASH_1_special.WAV`, `LMP_EXT_CRASH_1_wall.WAV`, `LMP_EXT_CRASH_2_car.WAV`, `LMP_EXT_CRASH_2_object.WAV`, `LMP_EXT_CRASH_2_special.WAV`, `LMP_EXT_CRASH_2_wall.WAV`, `LMP_EXT_CRASH_3_car.WAV`, `LMP_EXT_CRASH_3_object.WAV`, `LMP_EXT_CRASH_3_special.WAV`, `LMP_EXT_CRASH_3_wall.WAV`, `LMP_EXT_CRASH_4_car.WAV`, `LMP_EXT_CRASH_4_object.WAV`, `LMP_EXT_CRASH_4_special.WAV`, `LMP_EXT_CRASH_4_wall.WAV`, `LMP_EXT_CRASH_5_car.WAV`, `LMP_EXT_CRASH_5_object.WAV`, `LMP_EXT_CRASH_5_special.WAV`, `LMP_EXT_CRASH_5_wall.WAV`, `LMP_EXT_SKID_HARD.WAV`, `LMP_EXT_SKID_SOFT.WAV`, `LMP_GRASSROLL_EXT.WAV`, `LMP_GRASSROLL_IN.WAV`, `LMP_grassskid_in.wav`, `LMP_GRAVELROLL_EXT.WAV`, `LMP_GRAVELROLL_IN.WAV`, `LMP_gravelskid_in.wav`, `LMP_HIT1_car.wav`, `LMP_HIT1_object.WAV`, `LMP_HIT1_special.wav`, `LMP_HIT1_wall.WAV`, `LMP_HIT2_car.wav`, `LMP_HIT2_object.WAV`, `LMP_HIT2_special.wav`, `LMP_HIT2_wall.WAV`, `LMP_HIT3_car.wav`, `LMP_HIT3_object.WAV`, `LMP_HIT3_special.wav`, `LMP_HIT3_wall.WAV`, `LMP_HIT4_car.wav`, `LMP_HIT4_object.WAV`, `LMP_HIT4_special.wav`, `LMP_HIT4_wall.WAV`, `LMP_HIT5_car.wav`, `LMP_HIT5_object.WAV`, `LMP_HIT5_special.wav`, `LMP_HIT5_wall.WAV`, `LMP_IGNITION_IN.WAV`, `LMP_LIMITER_EXT.WAV`, `LMP_LIMITER_IN.WAV`, `LMP_marbles_high_ext.wav`, `LMP_MARBLES_HIGH_IN.WAV`, `LMP_marbles_low_ext.wav`, `LMP_MARBLES_LOW_IN.WAV`, `LMP_ROADROLL_IN.WAV`, `LMP_ROADROLL_IN_FL.WAV`, `LMP_ROADROLL_IN_FR.WAV`, `LMP_ROADROLL_IN_RL.WAV`, `LMP_ROADROLL_IN_RR.WAV`, `LMP_RUMBLEFLAT_EXT.WAV`, `LMP_RUMBLEFLAT_EXT4_S19974.WAV`, `LMP_RUMBLEFLAT_IN.WAV`, `LMP_RUMBLENOISE_EXT3.WAV`, `LMP_RUMBLENOISE_L_EXT2.WAV`, `LMP_RUMBLENOISE_R_EXT2.WAV`, `LMP_RUMBLE_EXT.WAV`, `LMP_RUMBLE_EXT4_S19974.WAV`, `LMP_RUMBLE_IN.WAV`, `LMP_SCRAPE_BARRIER_IN.WAV`, `LMP_SCRAPE_EX2.wav`, `LMP_SCRAPE_IN.WAV`, `LMP_SCRUB_IN.WAV`, `LMP_SCRUB_WET_IN.WAV`, `LMP_ShiftProtect.wav`, `LMP_SHIFT_EXT.WAV`, `LMP_SKID_IN.WAV`, `LMP_SKID_WET_IN.WAV`, `LMP_TC_ext.wav`, `LMP_TC_in.wav`, `LMP_WET_BROWNNOISE.WAV`, `LMP_WET_ROADROLL_IN_FL.WAV`, `LMP_WET_ROADROLL_IN_FR.WAV`, `LMP_WET_ROADROLL_IN_RL.WAV`, `LMP_WET_ROADROLL_IN_RR.WAV`, `LMP_WET_RUMBLEFLAT_EXT.WAV`, `LMP_WET_RUMBLEFLAT_EXT4_S19974.wav`, `LMP_WET_RUMBLEFLAT_IN.WAV`, `LMP_WET_RUMBLE_EXT.WAV`, `LMP_WET_RUMBLE_EXT4_S19974.wav`, `LMP_WET_RUMBLE_IN.WAV`, `LMP_WIND_EXT.WAV`, `LMP_wind_L_in.wav`, `LMP_wind_R_in.wav`, `LMP_WIPER_FAST_IN.WAV`, `LMP_WIPER_SLOW_IN.WAV`

### LMHd (hypercar, transmission électrique) — 11 fichiers (4,4 Mo)

`LMHd_transE2_low_ext.wav`, `LMHd_transE_low_ext.wav`, `LMHd_trans_120_on.wav`, `LMHd_trans_162_on.wav`, `LMHd_trans_50_off.wav`, `LMHd_trans_50_on.wav`, `LMHd_trans_60_on.wav`, `LMHd_trans_70_on.wav`, `LMHd_trans_high_ext.wav`, `LMHd_trans_low_ext.wav`, `LMHd_trans_noise.wav`

### LMDh — 3 fichiers (0,7 Mo)

`LMDh_CHASSIS_NOISE_IN.WAV`, `LMDh_in_pump_1.wav`, `LMDh_in_shift.wav`

### LMH (hypercar) — 2 fichiers (0,9 Mo)

`LMH_CHASSIS_NOISE_IN.WAV`, `LMH_IGNITION_IN.WAV`

### h_* (jeu générique/ancien) — 21 fichiers (0,9 Mo)

`h_chassis.wav`, `h_engine.wav`, `h_grassroll.wav`, `h_grassskid.wav`, `h_gravelroll.wav`, `h_gravelskid.wav`, `h_hit_car.wav`, `h_hit_object.wav`, `h_hit_special.wav`, `h_hit_wall.wav`, `h_limiter.wav`, `h_marbles_high.wav`, `h_marbles_low.wav`, `h_pitlimiter.wav`, `h_rumble.wav`, `h_rumbleflat.wav`, `h_scrape.wav`, `h_scrub.wav`, `h_shift.wav`, `h_skid.wav`, `h_tc.wav`

### UI (interface) — 4 fichiers (59,3 Mo)

`UI_AMBIENCE_SHOWROOM.WAV`, `UI_AMBIENCE_START_SCREEN.WAV`, `UI_CLICK.WAV`, `UI_HOVER.WAV`

### dummy — 2 fichiers (0,8 Mo)

`Dummy_Starter_ext.wav`, `Dummy_Starter_int.wav`

### génériques — 19 fichiers (3,5 Mo)

`COAST.WAV`, `CONEHIT.WAV`, `CRASH.WAV`, `GRAVEL.WAV`, `HEAVY_RAIN_INSIDE.WAV`, `IDLE.WAV`, `LIGHT_RAIN_INSIDE.WAV`, `POWER.WAV`, `RUMBLE.WAV`, `SampleEvents.json`, `SCRUB.WAV`, `seat.wav`, `SKID.WAV`, `STARTER.WAV`, `TURBO_DUMP_HIGH_7.WAV`, `TURBO_DUMP_LOW_7.WAV`, `TURBO_DUMP_MED_7.WAV`, `TURBO_HISS_2.WAV`, `TURBO_WHINE_2.WAV`

## 3. Inventaire complet (269 entrées, ordre du fichier)

| # | nom | taille | compressé | offset |
|---|---|---|---|---|
| 1 | `COAST.WAV` | 6460 o | 4967 o | 0 |
| 2 | `CONEHIT.WAV` | 15724 o | 13781 o | 4967 |
| 3 | `CRASH.WAV` | 61098 o | 56874 o | 18748 |
| 4 | `Dummy_Starter_ext.wav` | 430348 o | 98774 o | 75622 |
| 5 | `Dummy_Starter_int.wav` | 429454 o | 98720 o | 174396 |
| 6 | `GRAVEL.WAV` | 39248 o | 38311 o | 273116 |
| 7 | `GT3_ABS_in.WAV` | 154942 o | 147930 o | 311427 |
| 8 | `GT3_BRAKE_EX.wav` | 503814 o | 462306 o | 459357 |
| 9 | `GT3_brake_ext.wav` | 256158 o | 229608 o | 921663 |
| 10 | `GT3_BRAKE_IN.WAV` | 188420 o | 166607 o | 1151271 |
| 11 | `GT3_BROWNNOISE.WAV` | 960046 o | 912031 o | 1317878 |
| 12 | `GT3_CHASSIS_NOISE_EXT.WAV` | 342886 o | 332321 o | 2229909 |
| 13 | `GT3_CHASSIS_NOISE_IN.WAV` | 397596 o | 390775 o | 2562230 |
| 14 | `GT3_EXT_CRASH_1_car.WAV` | 135886 o | 115806 o | 2953005 |
| 15 | `GT3_EXT_CRASH_1_object.WAV` | 24444 o | 18422 o | 3068811 |
| 16 | `GT3_EXT_CRASH_1_special.WAV` | 135886 o | 115806 o | 3087233 |
| 17 | `GT3_EXT_CRASH_1_wall.WAV` | 101430 o | 89626 o | 3203039 |
| 18 | `GT3_EXT_CRASH_2_car.WAV` | 93274 o | 82101 o | 3292665 |
| 19 | `GT3_EXT_CRASH_2_object.WAV` | 24446 o | 18628 o | 3374766 |
| 20 | `GT3_EXT_CRASH_2_special.WAV` | 93274 o | 82101 o | 3393394 |
| 21 | `GT3_EXT_CRASH_2_wall.WAV` | 68686 o | 63238 o | 3475495 |
| 22 | `GT3_EXT_CRASH_3_car.WAV` | 113290 o | 99788 o | 3538733 |
| 23 | `GT3_EXT_CRASH_3_object.WAV` | 24446 o | 18800 o | 3638521 |
| 24 | `GT3_EXT_CRASH_3_special.WAV` | 113290 o | 99788 o | 3657321 |
| 25 | `GT3_EXT_CRASH_3_wall.WAV` | 135886 o | 116521 o | 3757109 |
| 26 | `GT3_EXT_CRASH_4_car.WAV` | 107664 o | 92234 o | 3873630 |
| 27 | `GT3_EXT_CRASH_4_object.WAV` | 24444 o | 19000 o | 3965864 |
| 28 | `GT3_EXT_CRASH_4_special.WAV` | 107664 o | 92234 o | 3984864 |
| 29 | `GT3_EXT_CRASH_4_wall.WAV` | 93274 o | 80149 o | 4077098 |
| 30 | `GT3_EXT_CRASH_5_car.WAV` | 108834 o | 96518 o | 4157247 |
| 31 | `GT3_EXT_CRASH_5_object.WAV` | 24446 o | 18985 o | 4253765 |
| 32 | `GT3_EXT_CRASH_5_special.WAV` | 108834 o | 96518 o | 4272750 |
| 33 | `GT3_EXT_CRASH_5_wall.WAV` | 109368 o | 101070 o | 4369268 |
| 34 | `GT3_EXT_SKID_HARD.WAV` | 362666 o | 345646 o | 4470338 |
| 35 | `GT3_EXT_SKID_SOFT.WAV` | 165980 o | 153245 o | 4815984 |
| 36 | `GT3_GRASSROLL_EXT.WAV` | 289630 o | 276713 o | 4969229 |
| 37 | `GT3_GRASSROLL_IN.WAV` | 289630 o | 276714 o | 5245942 |
| 38 | `GT3_grassskid_in.wav` | 194636 o | 194691 o | 5522656 |
| 39 | `GT3_GRAVELROLL_EXT.WAV` | 326478 o | 316313 o | 5717347 |
| 40 | `GT3_GRAVELROLL_IN.WAV` | 324618 o | 314472 o | 6033660 |
| 41 | `GT3_gravelskid_in.wav` | 323814 o | 315624 o | 6348132 |
| 42 | `GT3_HIT1_car.wav` | 33456 o | 28702 o | 6663756 |
| 43 | `GT3_HIT1_object.WAV` | 24444 o | 18422 o | 6692458 |
| 44 | `GT3_HIT1_special.wav` | 33456 o | 28694 o | 6710880 |
| 45 | `GT3_HIT1_wall.WAV` | 37166 o | 30607 o | 6739574 |
| 46 | `GT3_HIT2_car.wav` | 33758 o | 31474 o | 6770181 |
| 47 | `GT3_HIT2_object.WAV` | 24446 o | 18628 o | 6801655 |
| 48 | `GT3_HIT2_special.wav` | 33758 o | 31468 o | 6820283 |
| 49 | `GT3_HIT2_wall.WAV` | 23746 o | 21130 o | 6851751 |
| 50 | `GT3_HIT3_car.wav` | 40582 o | 36280 o | 6872881 |
| 51 | `GT3_HIT3_object.WAV` | 24446 o | 18800 o | 6909161 |
| 52 | `GT3_HIT3_special.wav` | 40582 o | 36282 o | 6927961 |
| 53 | `GT3_HIT3_wall.WAV` | 47218 o | 43974 o | 6964243 |
| 54 | `GT3_HIT4_car.wav` | 72854 o | 64778 o | 7008217 |
| 55 | `GT3_HIT4_object.WAV` | 24444 o | 19000 o | 7072995 |
| 56 | `GT3_HIT4_special.wav` | 72854 o | 64785 o | 7091995 |
| 57 | `GT3_HIT4_wall.WAV` | 76058 o | 71893 o | 7156780 |
| 58 | `GT3_HIT5_car.wav` | 106740 o | 100642 o | 7228673 |
| 59 | `GT3_HIT5_object.WAV` | 24446 o | 18985 o | 7329315 |
| 60 | `GT3_HIT5_special.wav` | 106740 o | 100641 o | 7348300 |
| 61 | `GT3_HIT5_wall.WAV` | 104202 o | 99556 o | 7448941 |
| 62 | `GT3_IGNITION_IN.WAV` | 565144 o | 422669 o | 7548497 |
| 63 | `GT3_LIMITER_EXT.WAV` | 29482 o | 26436 o | 7971166 |
| 64 | `GT3_LIMITER_IN.WAV` | 10040 o | 5733 o | 7997602 |
| 65 | `GT3_marbles_high_ext.wav` | 555144 o | 492863 o | 8003335 |
| 66 | `GT3_MARBLES_HIGH_IN.WAV` | 743906 o | 678011 o | 8496198 |
| 67 | `GT3_marbles_low_ext.wav` | 551020 o | 348906 o | 9174209 |
| 68 | `GT3_MARBLES_LOW_IN.WAV` | 508976 o | 367743 o | 9523115 |
| 69 | `GT3_ROADROLL_IN.WAV` | 330608 o | 249248 o | 9890858 |
| 70 | `GT3_ROADROLL_IN_FL.WAV` | 4434496 o | 3029255 o | 10140106 |
| 71 | `GT3_ROADROLL_IN_FR.WAV` | 4434496 o | 3026735 o | 13169361 |
| 72 | `GT3_ROADROLL_IN_RL.WAV` | 4434496 o | 3029886 o | 16196096 |
| 73 | `GT3_ROADROLL_IN_RR.WAV` | 4434496 o | 3026995 o | 19225982 |
| 74 | `GT3_RUMBLEFLAT_EXT.WAV` | 558956 o | 550741 o | 22252977 |
| 75 | `GT3_RUMBLEFLAT_EXT4_S19974.WAV` | 157628 o | 151775 o | 22803718 |
| 76 | `GT3_RUMBLEFLAT_IN.WAV` | 231950 o | 222071 o | 22955493 |
| 77 | `GT3_RUMBLENOISE_EXT3.WAV` | 141138 o | 128339 o | 23177564 |
| 78 | `GT3_RUMBLENOISE_L_EXT2.WAV` | 98820 o | 93875 o | 23305903 |
| 79 | `GT3_RUMBLENOISE_L_IN.WAV` | 200294 o | 189816 o | 23399778 |
| 80 | `GT3_RUMBLENOISE_R_EXT2.WAV` | 98820 o | 94556 o | 23589594 |
| 81 | `GT3_RUMBLENOISE_R_IN.WAV` | 200294 o | 190870 o | 23684150 |
| 82 | `GT3_RUMBLE_EXT.WAV` | 556232 o | 553566 o | 23875020 |
| 83 | `GT3_RUMBLE_EXT4_S19974.WAV` | 157628 o | 152495 o | 24428586 |
| 84 | `GT3_RUMBLE_IN.WAV` | 231950 o | 225877 o | 24581081 |
| 85 | `GT3_SCRAPE_BARRIER_IN.WAV` | 59076 o | 53029 o | 24806958 |
| 86 | `GT3_SCRAPE_EX.wav` | 723376 o | 672691 o | 24859987 |
| 87 | `GT3_SCRAPE_EX2.wav` | 356574 o | 340030 o | 25532678 |
| 88 | `GT3_SCRAPE_IN.WAV` | 192892 o | 187452 o | 25872708 |
| 89 | `GT3_SCRUB_IN.WAV` | 232446 o | 214361 o | 26060160 |
| 90 | `GT3_SCRUB_WET_IN.WAV` | 317720 o | 299321 o | 26274521 |
| 91 | `GT3_ShiftProtect.wav` | 27386 o | 19708 o | 26573842 |
| 92 | `GT3_SHIFT_EXT.WAV` | 55580 o | 46850 o | 26593550 |
| 93 | `GT3_SKID_IN.WAV` | 383624 o | 350155 o | 26640400 |
| 94 | `GT3_SKID_WET_IN.WAV` | 383624 o | 344302 o | 26990555 |
| 95 | `GT3_TC_ext.wav` | 206412 o | 197518 o | 27334857 |
| 96 | `GT3_TC_in.wav` | 285720 o | 270873 o | 27532375 |
| 97 | `GT3_WET_BROWNNOISE.WAV` | 443756 o | 408927 o | 27803248 |
| 98 | `GT3_WET_ROADROLL_IN_FL.WAV` | 4324572 o | 3743861 o | 28212175 |
| 99 | `GT3_WET_ROADROLL_IN_FR.WAV` | 4311682 o | 3732856 o | 31956036 |
| 100 | `GT3_WET_ROADROLL_IN_RL.WAV` | 4364976 o | 3778873 o | 35688892 |
| 101 | `GT3_WET_ROADROLL_IN_RR.WAV` | 4309706 o | 3730727 o | 39467765 |
| 102 | `GT3_WET_RUMBLEFLAT_EXT.WAV` | 558956 o | 538977 o | 43198492 |
| 103 | `GT3_WET_RUMBLEFLAT_EXT4_S19974.wav` | 169650 o | 154909 o | 43737469 |
| 104 | `GT3_WET_RUMBLEFLAT_IN.WAV` | 231950 o | 223113 o | 43892378 |
| 105 | `GT3_WET_RUMBLE_EXT.WAV` | 558956 o | 554465 o | 44115491 |
| 106 | `GT3_WET_RUMBLE_EXT4_S19974.wav` | 169650 o | 155409 o | 44669956 |
| 107 | `GT3_WET_RUMBLE_IN.WAV` | 231950 o | 226800 o | 44825365 |
| 108 | `GT3_WIND_EXT.WAV` | 599884 o | 580753 o | 45052165 |
| 109 | `GT3_wind_L_in.wav` | 665364 o | 643454 o | 45632918 |
| 110 | `GT3_wind_R_in.wav` | 665376 o | 656633 o | 46276372 |
| 111 | `GT3_WIPER_FAST_IN.WAV` | 99516 o | 76166 o | 46933005 |
| 112 | `GT3_WIPER_SLOW_IN.WAV` | 200386 o | 138160 o | 47009171 |
| 113 | `HEAVY_RAIN_INSIDE.WAV` | 898014 o | 831338 o | 47147331 |
| 114 | `h_chassis.wav` | 75102 o | 70838 o | 47978669 |
| 115 | `h_engine.wav` | 40690 o | 34484 o | 48049507 |
| 116 | `h_grassroll.wav` | 53178 o | 47147 o | 48083991 |
| 117 | `h_grassskid.wav` | 36020 o | 33075 o | 48131138 |
| 118 | `h_gravelroll.wav` | 59526 o | 53576 o | 48164213 |
| 119 | `h_gravelskid.wav` | 59424 o | 54661 o | 48217789 |
| 120 | `h_hit_car.wav` | 8676 o | 7574 o | 48272450 |
| 121 | `h_hit_object.wav` | 4626 o | 3676 o | 48280024 |
| 122 | `h_hit_special.wav` | 8676 o | 7774 o | 48283700 |
| 123 | `h_hit_wall.wav` | 8676 o | 7574 o | 48291474 |
| 124 | `h_limiter.wav` | 32690 o | 25242 o | 48299048 |
| 125 | `h_marbles_high.wav` | 135136 o | 107394 o | 48324290 |
| 126 | `h_marbles_low.wav` | 92530 o | 73000 o | 48431684 |
| 127 | `h_pitlimiter.wav` | 16690 o | 1811 o | 48504684 |
| 128 | `h_rumble.wav` | 29166 o | 25651 o | 48506495 |
| 129 | `h_rumbleflat.wav` | 31952 o | 28204 o | 48532146 |
| 130 | `h_scrape.wav` | 69546 o | 63672 o | 48560350 |
| 131 | `h_scrub.wav` | 48690 o | 44516 o | 48624022 |
| 132 | `h_shift.wav` | 1438 o | 882 o | 48668538 |
| 133 | `h_skid.wav` | 32690 o | 29338 o | 48669420 |
| 134 | `h_tc.wav` | 54558 o | 50013 o | 48698758 |
| 135 | `IDLE.WAV` | 54030 o | 53859 o | 48748771 |
| 136 | `LIGHT_RAIN_INSIDE.WAV` | 1089428 o | 901336 o | 48802630 |
| 137 | `LMDh_CHASSIS_NOISE_IN.WAV` | 397596 o | 390775 o | 49703966 |
| 138 | `LMDh_in_pump_1.wav` | 267924 o | 117810 o | 50094741 |
| 139 | `LMDh_in_shift.wav` | 27238 o | 24145 o | 50212551 |
| 140 | `LMHd_transE2_low_ext.wav` | 429896 o | 410711 o | 50236696 |
| 141 | `LMHd_transE_low_ext.wav` | 325914 o | 307590 o | 50647407 |
| 142 | `LMHd_trans_120_on.wav` | 481112 o | 431709 o | 50954997 |
| 143 | `LMHd_trans_162_on.wav` | 452590 o | 399150 o | 51386706 |
| 144 | `LMHd_trans_50_off.wav` | 607770 o | 550647 o | 51785856 |
| 145 | `LMHd_trans_50_on.wav` | 1026034 o | 934376 o | 52336503 |
| 146 | `LMHd_trans_60_on.wav` | 287522 o | 255490 o | 53270879 |
| 147 | `LMHd_trans_70_on.wav` | 289108 o | 257364 o | 53526369 |
| 148 | `LMHd_trans_high_ext.wav` | 310132 o | 293506 o | 53783733 |
| 149 | `LMHd_trans_low_ext.wav` | 208652 o | 193067 o | 54077239 |
| 150 | `LMHd_trans_noise.wav` | 216440 o | 69448 o | 54270306 |
| 151 | `LMH_CHASSIS_NOISE_IN.WAV` | 397596 o | 390775 o | 54339754 |
| 152 | `LMH_IGNITION_IN.WAV` | 586048 o | 425560 o | 54730529 |
| 153 | `LMP_BRAKE_EX.wav` | 503814 o | 462306 o | 55156089 |
| 154 | `LMP_brake_ext.wav` | 256158 o | 229608 o | 55618395 |
| 155 | `LMP_BRAKE_IN.WAV` | 188420 o | 166607 o | 55848003 |
| 156 | `LMP_BROWNNOISE.WAV` | 960046 o | 912031 o | 56014610 |
| 157 | `LMP_CHASSIS_NOISE_EXT.WAV` | 342886 o | 332321 o | 56926641 |
| 158 | `LMP_EXT_CRASH_1_car.WAV` | 135886 o | 115806 o | 57258962 |
| 159 | `LMP_EXT_CRASH_1_object.WAV` | 24444 o | 18422 o | 57374768 |
| 160 | `LMP_EXT_CRASH_1_special.WAV` | 135886 o | 115806 o | 57393190 |
| 161 | `LMP_EXT_CRASH_1_wall.WAV` | 101430 o | 89626 o | 57508996 |
| 162 | `LMP_EXT_CRASH_2_car.WAV` | 93274 o | 82101 o | 57598622 |
| 163 | `LMP_EXT_CRASH_2_object.WAV` | 24446 o | 18628 o | 57680723 |
| 164 | `LMP_EXT_CRASH_2_special.WAV` | 93274 o | 82101 o | 57699351 |
| 165 | `LMP_EXT_CRASH_2_wall.WAV` | 68686 o | 63238 o | 57781452 |
| 166 | `LMP_EXT_CRASH_3_car.WAV` | 113290 o | 99788 o | 57844690 |
| 167 | `LMP_EXT_CRASH_3_object.WAV` | 24446 o | 18800 o | 57944478 |
| 168 | `LMP_EXT_CRASH_3_special.WAV` | 113290 o | 99788 o | 57963278 |
| 169 | `LMP_EXT_CRASH_3_wall.WAV` | 135886 o | 116521 o | 58063066 |
| 170 | `LMP_EXT_CRASH_4_car.WAV` | 107664 o | 92234 o | 58179587 |
| 171 | `LMP_EXT_CRASH_4_object.WAV` | 24444 o | 19000 o | 58271821 |
| 172 | `LMP_EXT_CRASH_4_special.WAV` | 107664 o | 92234 o | 58290821 |
| 173 | `LMP_EXT_CRASH_4_wall.WAV` | 93274 o | 80149 o | 58383055 |
| 174 | `LMP_EXT_CRASH_5_car.WAV` | 108834 o | 96518 o | 58463204 |
| 175 | `LMP_EXT_CRASH_5_object.WAV` | 24446 o | 18985 o | 58559722 |
| 176 | `LMP_EXT_CRASH_5_special.WAV` | 108834 o | 96518 o | 58578707 |
| 177 | `LMP_EXT_CRASH_5_wall.WAV` | 109368 o | 101070 o | 58675225 |
| 178 | `LMP_EXT_SKID_HARD.WAV` | 362666 o | 345646 o | 58776295 |
| 179 | `LMP_EXT_SKID_SOFT.WAV` | 165980 o | 153245 o | 59121941 |
| 180 | `LMP_GRASSROLL_EXT.WAV` | 289630 o | 276713 o | 59275186 |
| 181 | `LMP_GRASSROLL_IN.WAV` | 289630 o | 276714 o | 59551899 |
| 182 | `LMP_grassskid_in.wav` | 194636 o | 194691 o | 59828613 |
| 183 | `LMP_GRAVELROLL_EXT.WAV` | 326478 o | 316313 o | 60023304 |
| 184 | `LMP_GRAVELROLL_IN.WAV` | 324618 o | 314472 o | 60339617 |
| 185 | `LMP_gravelskid_in.wav` | 323814 o | 315624 o | 60654089 |
| 186 | `LMP_HIT1_car.wav` | 33456 o | 28702 o | 60969713 |
| 187 | `LMP_HIT1_object.WAV` | 24444 o | 18422 o | 60998415 |
| 188 | `LMP_HIT1_special.wav` | 33456 o | 28694 o | 61016837 |
| 189 | `LMP_HIT1_wall.WAV` | 37166 o | 30607 o | 61045531 |
| 190 | `LMP_HIT2_car.wav` | 33758 o | 31474 o | 61076138 |
| 191 | `LMP_HIT2_object.WAV` | 24446 o | 18628 o | 61107612 |
| 192 | `LMP_HIT2_special.wav` | 33758 o | 31468 o | 61126240 |
| 193 | `LMP_HIT2_wall.WAV` | 23746 o | 21130 o | 61157708 |
| 194 | `LMP_HIT3_car.wav` | 40582 o | 36280 o | 61178838 |
| 195 | `LMP_HIT3_object.WAV` | 24446 o | 18800 o | 61215118 |
| 196 | `LMP_HIT3_special.wav` | 40582 o | 36282 o | 61233918 |
| 197 | `LMP_HIT3_wall.WAV` | 47218 o | 43974 o | 61270200 |
| 198 | `LMP_HIT4_car.wav` | 72854 o | 64778 o | 61314174 |
| 199 | `LMP_HIT4_object.WAV` | 24444 o | 19000 o | 61378952 |
| 200 | `LMP_HIT4_special.wav` | 72854 o | 64785 o | 61397952 |
| 201 | `LMP_HIT4_wall.WAV` | 76058 o | 71893 o | 61462737 |
| 202 | `LMP_HIT5_car.wav` | 106740 o | 100642 o | 61534630 |
| 203 | `LMP_HIT5_object.WAV` | 24446 o | 18985 o | 61635272 |
| 204 | `LMP_HIT5_special.wav` | 106740 o | 100641 o | 61654257 |
| 205 | `LMP_HIT5_wall.WAV` | 104202 o | 99556 o | 61754898 |
| 206 | `LMP_IGNITION_IN.WAV` | 565144 o | 422669 o | 61854454 |
| 207 | `LMP_LIMITER_EXT.WAV` | 29482 o | 26436 o | 62277123 |
| 208 | `LMP_LIMITER_IN.WAV` | 10040 o | 5733 o | 62303559 |
| 209 | `LMP_marbles_high_ext.wav` | 555144 o | 492863 o | 62309292 |
| 210 | `LMP_MARBLES_HIGH_IN.WAV` | 743906 o | 678011 o | 62802155 |
| 211 | `LMP_marbles_low_ext.wav` | 551020 o | 348906 o | 63480166 |
| 212 | `LMP_MARBLES_LOW_IN.WAV` | 508976 o | 367743 o | 63829072 |
| 213 | `LMP_ROADROLL_IN.WAV` | 330608 o | 249248 o | 64196815 |
| 214 | `LMP_ROADROLL_IN_FL.WAV` | 4434496 o | 3029255 o | 64446063 |
| 215 | `LMP_ROADROLL_IN_FR.WAV` | 4434496 o | 3026735 o | 67475318 |
| 216 | `LMP_ROADROLL_IN_RL.WAV` | 4434496 o | 3029886 o | 70502053 |
| 217 | `LMP_ROADROLL_IN_RR.WAV` | 4434496 o | 3026995 o | 73531939 |
| 218 | `LMP_RUMBLEFLAT_EXT.WAV` | 558956 o | 550741 o | 76558934 |
| 219 | `LMP_RUMBLEFLAT_EXT4_S19974.WAV` | 157628 o | 151775 o | 77109675 |
| 220 | `LMP_RUMBLEFLAT_IN.WAV` | 231952 o | 225984 o | 77261450 |
| 221 | `LMP_RUMBLENOISE_EXT3.WAV` | 141138 o | 128339 o | 77487434 |
| 222 | `LMP_RUMBLENOISE_L_EXT2.WAV` | 98820 o | 93875 o | 77615773 |
| 223 | `LMP_RUMBLENOISE_R_EXT2.WAV` | 98820 o | 94556 o | 77709648 |
| 224 | `LMP_RUMBLE_EXT.WAV` | 556232 o | 553566 o | 77804204 |
| 225 | `LMP_RUMBLE_EXT4_S19974.WAV` | 157628 o | 152495 o | 78357770 |
| 226 | `LMP_RUMBLE_IN.WAV` | 231950 o | 225877 o | 78510265 |
| 227 | `LMP_SCRAPE_BARRIER_IN.WAV` | 59076 o | 53029 o | 78736142 |
| 228 | `LMP_SCRAPE_EX2.wav` | 356574 o | 340030 o | 78789171 |
| 229 | `LMP_SCRAPE_IN.WAV` | 192892 o | 187452 o | 79129201 |
| 230 | `LMP_SCRUB_IN.WAV` | 232446 o | 214361 o | 79316653 |
| 231 | `LMP_SCRUB_WET_IN.WAV` | 317720 o | 299321 o | 79531014 |
| 232 | `LMP_ShiftProtect.wav` | 27386 o | 19708 o | 79830335 |
| 233 | `LMP_SHIFT_EXT.WAV` | 55580 o | 46850 o | 79850043 |
| 234 | `LMP_SKID_IN.WAV` | 383624 o | 350155 o | 79896893 |
| 235 | `LMP_SKID_WET_IN.WAV` | 383624 o | 344302 o | 80247048 |
| 236 | `LMP_TC_ext.wav` | 206412 o | 197518 o | 80591350 |
| 237 | `LMP_TC_in.wav` | 285720 o | 270873 o | 80788868 |
| 238 | `LMP_WET_BROWNNOISE.WAV` | 443756 o | 408927 o | 81059741 |
| 239 | `LMP_WET_ROADROLL_IN_FL.WAV` | 4324572 o | 3743861 o | 81468668 |
| 240 | `LMP_WET_ROADROLL_IN_FR.WAV` | 4311682 o | 3732856 o | 85212529 |
| 241 | `LMP_WET_ROADROLL_IN_RL.WAV` | 4364976 o | 3778873 o | 88945385 |
| 242 | `LMP_WET_ROADROLL_IN_RR.WAV` | 4309706 o | 3730727 o | 92724258 |
| 243 | `LMP_WET_RUMBLEFLAT_EXT.WAV` | 558956 o | 538977 o | 96454985 |
| 244 | `LMP_WET_RUMBLEFLAT_EXT4_S19974.wav` | 169650 o | 154909 o | 96993962 |
| 245 | `LMP_WET_RUMBLEFLAT_IN.WAV` | 231952 o | 227191 o | 97148871 |
| 246 | `LMP_WET_RUMBLE_EXT.WAV` | 558956 o | 554465 o | 97376062 |
| 247 | `LMP_WET_RUMBLE_EXT4_S19974.wav` | 169650 o | 155409 o | 97930527 |
| 248 | `LMP_WET_RUMBLE_IN.WAV` | 231950 o | 226800 o | 98085936 |
| 249 | `LMP_WIND_EXT.WAV` | 599884 o | 580753 o | 98312736 |
| 250 | `LMP_wind_L_in.wav` | 665364 o | 643454 o | 98893489 |
| 251 | `LMP_wind_R_in.wav` | 665376 o | 656633 o | 99536943 |
| 252 | `LMP_WIPER_FAST_IN.WAV` | 99516 o | 76166 o | 100193576 |
| 253 | `LMP_WIPER_SLOW_IN.WAV` | 200386 o | 138160 o | 100269742 |
| 254 | `POWER.WAV` | 87894 o | 87028 o | 100407902 |
| 255 | `RUMBLE.WAV` | 2278 o | 2273 o | 100494930 |
| 256 | `SampleEvents.json` | 49934 o | 7020 o | 100497203 |
| 257 | `SCRUB.WAV` | 174826 o | 173419 o | 100504223 |
| 258 | `seat.wav` | 426374 o | 324526 o | 100677642 |
| 259 | `SKID.WAV` | 92276 o | 90256 o | 101002168 |
| 260 | `STARTER.WAV` | 13614 o | 7227 o | 101092424 |
| 261 | `TURBO_DUMP_HIGH_7.WAV` | 74370 o | 68829 o | 101099651 |
| 262 | `TURBO_DUMP_LOW_7.WAV` | 71248 o | 60545 o | 101168480 |
| 263 | `TURBO_DUMP_MED_7.WAV` | 90034 o | 79336 o | 101229025 |
| 264 | `TURBO_HISS_2.WAV` | 139012 o | 136405 o | 101308361 |
| 265 | `TURBO_WHINE_2.WAV` | 274216 o | 272385 o | 101444766 |
| 266 | `UI_AMBIENCE_SHOWROOM.WAV` | 44172392 o | 39605138 o | 101717151 |
| 267 | `UI_AMBIENCE_START_SCREEN.WAV` | 17992878 o | 16481493 o | 141322289 |
| 268 | `UI_CLICK.WAV` | 23144 o | 8297 o | 157803782 |
| 269 | `UI_HOVER.WAV` | 18536 o | 5056 o | 157812079 |

## 4. Ce qu'il faut en retenir
- C'est la **banque de sons par défaut** du moteur : les noms sont rangés par classe, et une voiture qui n'a pas son propre son dans son archive `car.mas` retombe sur ces entrées (`GT3_*`, `LMP_*`, `LMH*`) — déduction du nommage, les `.sfx` des voitures n'étant pas lisibles (archives chiffrées).
- Les fichiers les plus lourds sont des **boucles d'ambiance UI** : `UI_AMBIENCE_SHOWROOM.WAV` (44,2 Mo) et `UI_AMBIENCE_START_SCREEN.WAV` (18,0 Mo) — à eux deux, 40 % de l'archive décompressée.
- `SampleEvents.json` (comme `Commentary.json` de `RaceDirector.mas`) décrit le branchement événement → fichiers, mais il est **dans la partie chiffrée** : illisible.
- **Aucune voix** ici : les phrases du spotter/directeur sont dans `RaceDirector.mas` (non chiffré par fichier, déjà extrait) → voir `RACEDIRECTOR.md`.

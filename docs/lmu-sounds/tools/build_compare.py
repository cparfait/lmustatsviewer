import json, os

OUT = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
DOC = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds"

rd = {r["file"]: r["text"] for r in json.load(open(os.path.join(OUT, "transcripts-RaceDirector.json"), encoding="utf-8"))}
lg = {r["file"]: r["text"] for r in json.load(open(os.path.join(OUT, "transcripts-legacy.json"), encoding="utf-8"))}

def g(k):
    return rd.get(k, "").strip() or "—"

# ---- TRANSCRIPTIONS.md ----
lines = []
lines.append("# Transcriptions des voix LMU 1.5 (Vosk en-US small, hors ligne)\n")
lines.append("Généré le 2026-12-08 depuis les WAV extraits. La reconnaissance est fiable sur les "
             "phrases complètes ; sur les clips courts l'orthographe peut varier — la grammaire "
             "restreinte a été utilisée pour les 40 clips `engineer_*`.\n")
lines.append("## 1. Spotter / ingénieur (`RaceDirector.mas`, clips `engineer_*`)\n")
lines.append("| clip | texte prononcé |\n|---|---|")
eng_order = ["engineer_car_inside.wav","engineer_car_outside.wav","engineer_cars_3_wide_in.wav",
             "engineer_cars_3_wide_mid.wav","engineer_cars_3_wide_out.wav","engineer_clear.wav",
             "engineer_clear_inside.wav","engineer_clear_outside.wav","engineer_lap_time.wav",
             "engineer_lap_time_2a.wav","engineer_lap_time_2b.wav","engineer_point.wav",
             "engineer_numbers_0.wav","engineer_numbers_1.wav","engineer_numbers_2.wav","engineer_numbers_3.wav",
             "engineer_numbers_4.wav","engineer_numbers_5.wav","engineer_numbers_6.wav","engineer_numbers_7.wav",
             "engineer_numbers_8.wav","engineer_numbers_9.wav","engineer_numbers_10.wav","engineer_numbers_11.wav",
             "engineer_numbers_12.wav","engineer_numbers_13.wav","engineer_numbers_14.wav","engineer_numbers_15.wav",
             "engineer_numbers_16.wav","engineer_numbers_17.wav","engineer_numbers_18.wav","engineer_numbers_19.wav",
             "engineer_numbers_20.wav","engineer_numbers_30.wav","engineer_numbers_40.wav","engineer_numbers_50.wav",
             "engineer_numbers_60.wav","engineer_numbers_70.wav","engineer_numbers_80.wav","engineer_numbers_90.wav"]
for f in eng_order:
    lines.append(f"| `{f}` | {g(f)} |")
lines.append("")
lines.append("## 2. Directeur de course : phrases modèles (`RaceDirector.mas`)\n")
lines.append("| clip | texte prononcé |\n|---|---|")
moments = [f for f in rd if not f.startswith("engineer_") and not f.startswith("numbers_")]
for f in sorted(moments):
    lines.append(f"| `{f}` | {g(f)} |")
lines.append("")
lines.append("## 3. Pack legacy `CommentaryEnglish-USA.mas` (échantillon)\n")
lines.append("| clip | texte prononcé |\n|---|---|")
sample = ["321.wav","CAR_3_WIDE_IN.WAV","CAR_3_WIDE_MID.WAV","CAR_3_WIDE_OUT.WAV","CAR_INSIDE.WAV","CAR_OUTSIDE.WAV",
          "CLEAR.WAV","CLEAR INSIDE.WAV","CLEAR OUTSIDE.WAV","CAR_GOHI.WAV","CAR_GOLO.WAV","CAR_OFFTRACK.WAV",
          "CAR_SPIN.WAV","CAR_WALL.WAV","FLAG_GREEN.WAV","FLAG_GREEN2.WAV","FLAG_CHECKERED.WAV",
          "FLAG_CHECKERED2.WAV","FLAG_CROSSED.WAV","FLAG_BLACK.WAV","CHECK_GUAGES.WAV","PITS_COUNTDOWN.WAV",
          "PITS_FILL_UP.WAV","PITS_GO.WAV","PITS_LOWGAS.WAV","POSITION_1.WAV","POSITION_LUCKYDOG.WAV",
          "START.wav","DOING_GREAT.WAV","LAP_TIME.WAV","FLAG_YELLOW.WAV","FLAG_MV_OVER2.WAV"]
for f in sample:
    if f in lg:
        lines.append(f"| `{f}` | {lg[f] or '—'} |")
lines.append("")
open(os.path.join(DOC, "TRANSCRIPTIONS.md"), "w", encoding="utf-8").write("\n".join(lines))
print("wrote TRANSCRIPTIONS.md")

# ---- COMPARAISON ----
lines = []
lines.append("# LMU 1.5 (spotter + Race Director) vs catalogue de l'app\n")
lines.append("Source LMU : `Core/RaceDirector/RaceDirector.mas` (149 clips, transcriptions jointes) et "
             "`CommentaryEnglish-USA.mas` (pack legacy). Source app : clés `live.*` de `src/i18n/fr.ts`.\n")
lines.append("## 1. Moments du directeur de course\n")
lines.append("| Moment LMU (événement → clip) | Dit (extrait transcription) | App : clés `live.*` | État |\n|---|---|---|---|")
rows = [
 ("Décompte départ 30 s", "9_start_30s", "vFlagGreen (départ) / vFormation", "partiel (pas de 30 s)"),
 ("Décompte départ 10 s", "10_start_10s", "vFlagGreen", "partiel"),
 ("Grille : bouclez les harnais", "8_grid_racestart", "vFormation (briefing grille)", "partiel"),
 ("Tour de formation (suivre la voiture)", "12_follow_car", "vFormation", "couvert (sémantique)"),
 ("Drapeau vert", "13_green_flag", "vFlagGreen", "couvert"),
 ("Drapeau jaune secteur", "15_yellow_flag_sector", "vFlagYellow", "couvert"),
 ("Secteur 2 dégagé", "16_clear_in_sector", "vFlagYellow (fin)", "partiel"),
 ("Jaune tour/virage", "17_yellow_flag_turn", "vFlagYellow", "partiel"),
 ("FCY prépare / compte à rebours", "18/19_fcy", "vFlagFcy", "couvert"),
 ("Fin de FCY / retrait", "21/38", "vFlagGreen", "partiel"),
 ("Drapeau bleu", "29_blue_flagged", "vBlueFlag / vBlueWarning", "couvert"),
 ("Limites de piste (coupure) / tour annulé", "14/28", "vTrackLimits / vTrackLimitsLast / vTrackLimitsPace", "couvert"),
 ("Stand fermé (formation)", "36_pitlane_closed_formation_lap", "vPitsClosed", "couvert"),
 ("Voie des stands ouverte", "5_pitlane_open", "vPitsOpen", "couvert"),
 ("Sortie stand (attendre le feu vert)", "37_pitlane_exit", "vPitExitLimiter / vPitGo", "couvert"),
 ("Qualification / hyperpole commencée", "6/7", "—", "absent"),
 ("Contresens", "33_wrong_way", "vWrongWay", "couvert"),
 ("Phares", "3/34/35", "vHeadlights", "couvert"),
 ("Piste humide / pneus pluie autorisés", "1_track_wet*", "vRainStart / vRainStop / vRainHeavier", "partiel (pas « pneus pluie »)"),
 ("Piste glissante", "2_track_slippery", "—", "absent"),
 ("Flashing phares interdit", "4_excessive_flashing", "—", "absent"),
 ("Dernier tour du leader", "31_last_lap", "vFinalLap", "couvert"),
 ("Damier / course terminée", "32_checkered_flag", "— (vFinalLap seul)", "absent"),
 ("Merci (fin de séance)", "39_thank_you", "—", "absent"),
 ("Pénalité : DQ", "22/23", "vDisqualified", "couvert"),
 ("Pénalité : stop & go / DT / temps + raison", "24/25/26/27", "vPen_stopGo / vPen_driveThrough / vPen_time (cause)", "couvert (supérieur)"),
 ("Raisons (unsafe release, vitesse, blue…)", "Reason_*", "penCause.* (vPen_*: {{cause}})", "couvert"),
 ("Voiture N : message du directeur", "0_car + SayNumber + message", "— (aucun « voiture N »)", "absent"),
 ("Classes (SayVehClass)", "0_LMP2/0_LMP3/0_GTE/0_LMGT3/0_hypercar/0_garage56/0_innovative_car", "—", "absent"),
 ("Numéros 0-999 (numbers_*)", "numbers_*", "dits par segments chiffrés (annonces chiffrées)", "couvert autrement"),
]
for title, clip, app, state in rows:
    said = ""
    for f, t in rd.items():
        if clip.split(" ")[0].split("/")[0] in f or f.startswith(clip.split("/")[0]):
            said = t
            break
    if not said:
        said = "—"
    lines.append(f"| {title} | `{said[:70]}` | {app} | {state} |")
lines.append("")
lines.append("## 2. Spotter côte à côte\n")
lines.append("| LMU (`engineer_*`) | Dit (transcription) | App : clé | État |\n|---|---|---|---|")
for f, k in [
 ("engineer_car_inside", "vSpotLeft"), ("engineer_car_outside", "vSpotRight"),
 ("engineer_cars_3_wide_in", "vSpotThree (milieu)"), ("engineer_cars_3_wide_mid", "vSpotThree"),
 ("engineer_cars_3_wide_out", "vSpotThree"), ("engineer_clear", "vSpotClear"),
 ("engineer_clear_inside", "vSpotClearLeft"), ("engineer_clear_outside", "vSpotClearRight")]:
    txt = rd.get(f + ".wav", "")
    lines.append(f"| `{f}` | {txt or '—'} | {k} | couvert |")
lines.append("")
lines.append("## 3. Ce que l'app a et que le directeur LMU n'a pas (avantage app)\n")
lines.append("- Causes de pénalité détaillées et purge guidée (`vPenOneLap`, `vPenEnterPits`, `vPenMenuSet`, `vPenaltyServed`).")
lines.append("- Pneus : usure, surchauffe, pressions, stock, crevaison par roue ; carburant fenêtre/justesse ; trafic ; records.")
lines.append("- Formation : briefing grille détaillé (carburant, setup non enregistré, pneus).")
lines.append("")
lines.append("## 4. Manques à combler (si alignement voulu)\n")
lines.append("1. **« Voiture {{n}} » + message** (multi-classes) — LMU identifie la voiture concernée (numéro + classe) ; l'app ne le dit pas.")
lines.append("2. **Décompte de départ 30 s / 10 s / tour de formation puis vert** — l'app n'a que `vFlagGreen`.")
lines.append("3. **Qualif/Hyperpole commencées, stands ouverts de qualif** — absent.")
lines.append("4. **Damier « course terminée, rentrez lentement » + « merci »** — absent (seul `vFinalLap`).")
lines.append("5. **Piste glissante / phares qui flashent** — absent (mineurs).")
lines.append("")
lines.append("## 5. Recommandation\n")
lines.append("- Aucune régression à prévoir : l'app couvre déjà l'essentiel du directeur LMU, souvent avec plus de contexte.")
lines.append("- Si l'alignement est souhaité, ajouter en priorité les **annonces « voiture N »** (numéro + classe) et le "
             "**décompte de départ** ; le reste est marginal.")
open(os.path.join(DOC, "COMPARAISON-LMU-VS-APP.md"), "w", encoding="utf-8").write("\n".join(lines))
print("wrote COMPARAISON-LMU-VS-APP.md")

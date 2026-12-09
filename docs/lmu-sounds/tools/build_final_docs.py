import json, os

OUT = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
DOC = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds"

rj = os.path.join(OUT, "transcripts-RaceDirector.json")
rows = json.load(open(rj, encoding="utf-8"))

# corrections issues de la passe grammaire (files non ambigus)
fix = {
 "0_car.WAV": "car",
 "0_GTE.WAV": "G T E",
 "0_LMGT3.WAV": "LM GT3",
 "0_LMP2.WAV": "LMP two",
 "0_LMP3.WAV": "LMP three",
 "8_grid_racestart.WAV": "all cars to your grid positions for the race start, please",
 "34_headlights.WAV": "turn on your headlights",
 "1_track_wet_2.WAV": "the track is now wet",
 "31_last_lap.WAV": "leader has entered the last lap",
 "32_checkered_flag.WAV": "checkered flag, the race has now been completed, return safely to the pit lane",
 "36_pitlane_closed_formation_lap.WAV": "the pit lane is closed during the formation lap",
}
for r in rows:
    if r["file"] in fix:
        r["text"] = fix[r["file"]]
json.dump(rows, open(rj, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# régénère le md des transcriptions RD
with open(os.path.join(OUT, "transcripts-RaceDirector.md"), "w", encoding="utf-8") as fh:
    fh.write("| clip | texte prononcé (transcription Vosk hors ligne, grammaire ciblée pour les clips courts) |\n|---|---|\n")
    for r in sorted(rows, key=lambda x: x["file"]):
        fh.write("| `%s` | %s |\n" % (r["file"], r["text"] or "—"))
print("RD transcripts patched")

# rebuild TRANSCRIPTIONS.md complet
rd = {r["file"]: r["text"] for r in rows}
lg = {r["file"]: r["text"] for r in json.load(open(os.path.join(OUT, "transcripts-legacy.json"), encoding="utf-8"))}

def said(f):
    return rd.get(f, "").strip() or "—"

lines = ["# Transcriptions des voix LMU 1.5 (Vosk en-US small, hors ligne)", ""]
lines.append("Généré le 2026-12-08 depuis les WAV extraits (`RaceDirector.mas` + pack legacy "
             "`CommentaryEnglish-USA.mas`). Phrases complètes fiables ; clips courts : grammaire "
             "restreinte appliquée, orthographe pouvant varier.")

lines += ["", "## 1. Spotter / ingénieur (`engineer_*` du RaceDirector)", "", "| clip | texte prononcé |", "|---|---|"]
order = ["engineer_car_inside.wav","engineer_car_outside.wav","engineer_cars_3_wide_in.wav",
         "engineer_cars_3_wide_mid.wav","engineer_cars_3_wide_out.wav","engineer_clear.wav",
         "engineer_clear_inside.wav","engineer_clear_outside.wav","engineer_lap_time.wav",
         "engineer_lap_time_2a.wav","engineer_lap_time_2b.wav","engineer_point.wav"]
for f in order:
    lines.append(f"| `{f}` | {said(f)} |")
lines.append("| (chiffres) `engineer_numbers_*` | 0, 1, 2 … 19, 20, 30, 40, 50, 60, 70, 80, 90 (composés avec `engineer_point` pour les chronos) |")

lines += ["", "## 2. Directeur de course — phrases modèles", "", "| clip | texte prononcé |", "|---|---|"]
for f in sorted(rd):
    if f.startswith("engineer_") or f.startswith("numbers_"):
        continue
    lines.append(f"| `{f}` | {said(f)} |")

lines += ["", "## 3. Pack legacy `CommentaryEnglish-USA.mas` (échantillon)", "", "| clip | texte prononcé |", "|---|---|"]
sample = ["321.wav","CAR_3_WIDE_IN.WAV","CAR_3_WIDE_MID.WAV","CAR_3_WIDE_OUT.WAV","CAR_INSIDE.WAV",
          "CAR_OUTSIDE.WAV","CLEAR.WAV","CLEAR INSIDE.WAV","CLEAR OUTSIDE.WAV","CAR_GOHI.WAV","CAR_GOLO.WAV",
          "CAR_OFFTRACK.WAV","CAR_SPIN.WAV","FLAG_GREEN.WAV","FLAG_CHECKERED2.WAV","FLAG_CROSSED.WAV",
          "FLAG_BLACK.WAV","CHECK_GUAGES.WAV","PITS_COUNTDOWN.WAV","PITS_GO.WAV","POSITION_1.WAV",
          "START.wav","DOING_GREAT.WAV"]
for f in sample:
    if f in lg:
        lines.append(f"| `{f}` | {lg[f] or '—'} |")
open(os.path.join(DOC, "TRANSCRIPTIONS.md"), "w", encoding="utf-8").write("\n".join(lines))
print("TRANSCRIPTIONS.md rebuilt")

# ---- comparaison avec appariement explicite ----
C = []
C.append("# LMU 1.5 (spotter + Race Director) vs catalogue de l'app\n")
C.append("Sources : `RaceDirector.mas` (transcriptions ci-jointes) + réglages du jeu ; clés `live.*` de "
         "`src/i18n/fr.ts`. *« dit » = transcription automatique (Vosk) ou texte du JSON.*\n")
C.append("## 1. Moments du directeur de course\n")
C.append("| Moment LMU | dit (extrait) | App (`live.*`) | État |")
C.append("|---|---|---|---|")
R = [
 ("Décompte 30 s avant départ", "9_start_30s", "started of formation live in thirty seconds", "vFlagGreen / vFormation", "partiel"),
 ("Décompte 10 s", "10_start_10s", "formation lapped start in ten seconds", "vFlagGreen", "partiel"),
 ("Positions de grille", "8_grid_racestart", "all cars to your grid positions for the race start, please", "vFormation", "partiel"),
 ("Tour de formation", "12_follow_car", "follow the car in front, no excessive weaving or erratic braking", "vFormation", "couvert"),
 ("Drapeau vert", "13_green_flag", "green flag", "vFlagGreen", "couvert"),
 ("Jaune secteur / virage", "15/17", "the yellow flag in sector / yellow flag at turn", "vFlagYellow", "couvert"),
 ("Secteur dégagé", "16_clear_in_sector", "clear in sector", "vFlagYellow (fin)", "partiel"),
 ("FCY (préparation, compte à rebours, retrait)", "18/19/21/38", "prepare for full course yellow / countdown / removing the safety car", "vFlagFcy", "couvert"),
 ("Drapeau bleu", "29_blue_flagged", "blue flag, stay on the racing line, allow the other car to pass you", "vBlueFlag / vBlueWarning", "couvert"),
 ("Limites de piste (coupure, tour annulé)", "14/28", "warning for track limits violation / the lap deleted due to track limit violation", "vTrackLimits / vTrackLimitsLast / vTrackLimitsPace", "couvert"),
 ("Stand fermé (formation)", "36", "the pit lane is closed during the formation lap", "vPitsClosed", "couvert"),
 ("Voie des stands ouverte", "5_pitlane_open", "the pit lane is now open", "vPitsOpen", "couvert"),
 ("Sortie des stands (feu vert)", "37", "you must drive through the pit lane and wait for the green light at the pit exit", "vPitExitLimiter / vPitGo", "couvert"),
 ("Qualif / Hyperpole commencée", "6/7", "qualifying has started / hyperpole has started", "—", "absent"),
 ("Contresens", "33_wrong_way", "you are driving the wrong way, please turn around immediately", "vWrongWay", "couvert"),
 ("Phares", "3/34/35", "headlights are to be switched on / turn on your headlights / please turn on your headlights immediately", "vHeadlights", "couvert"),
 ("Piste humide / pneus pluie", "1_track_wet*", "the track is declared wet, wet tyres are permitted", "vRainStart / vRainStop / vRainHeavier", "partiel (pas « pneus pluie »)"),
 ("Piste glissante", "2_track_slippery", "the track surface is slippery, all drivers advised to proceed with extreme caution", "—", "absent"),
 ("Appels de phares excessifs", "4_excessive_flashing", "excessive flashing of headlights, which is not permitted", "—", "absent"),
 ("Dernier tour du leader", "31_last_lap", "leader has entered the last lap", "vFinalLap", "couvert"),
 ("Damier / course terminée", "32_checkered_flag", "checkered flag, the race has now been completed, return safely to the pit lane", "—", "absent"),
 ("Merci de fin de séance", "39_thank_you", "thank you", "—", "absent"),
 ("DQ (drapeau noir)", "22/23", "black flag on car N / return to the pits immediately", "vDisqualified", "couvert"),
 ("Stop & go / DT / temps + raison", "24/25/26/27", "second time penalty added to your next pit stop or the race results…", "vPen_stopGo / vPen_driveThrough / vPen_time", "couvert (supérieur)"),
 ("Raisons de pénalité", "Reason_*", "for excessive track limits / for speeding in the pit lane / for an unsafe release…", "penCause.*", "couvert"),
 ("Voiture N + message", "0_car + SayNumber + msg", "car [N], [message]", "— (aucun « voiture N »)", "absent"),
 ("Classes annoncées", "0_*", "LMP two / LMP three / LM GT3 / GTE / hypercar / garage fifty six / innovative car", "—", "absent"),
 ("Chiffres 0-999", "numbers_*", "zero…nine / ten…nineteen / twenty…ninety / one hundred (and) … nine hundred (and) / thousand", "annonces chiffrées par segments", "couvert autrement"),
]
for title, clip, txt, app, st in R:
    C.append(f"| {title} | `{txt[:90]}` | {app} | {st} |")
C.append("")
C.append("## 2. Spotter côte à côte (transcriptions)\n")
C.append("| LMU `engineer_*` | dit | App (`live.*`) | État |")
C.append("|---|---|---|---|")
for f, k in [("engineer_car_inside","vSpotLeft"),("engineer_car_outside","vSpotRight"),
             ("engineer_cars_3_wide_in","vSpotThree"),("engineer_cars_3_wide_mid","vSpotThree"),
             ("engineer_cars_3_wide_out","vSpotThree"),("engineer_clear","vSpotClear"),
             ("engineer_clear_inside","vSpotClearLeft"),("engineer_clear_outside","vSpotClearRight")]:
    C.append(f"| `{f}` | {said(f + '.wav')} | {k} | couvert |")
C.append("")
C.append("## 3. App ≥ LMU (avantage app)\n")
C.append("- Causes de pénalité détaillées + purge guidée (`vPenOneLap`, `vPenEnterPits`, `vPenMenuSet`, `vPenaltyServed`).")
C.append("- Pneus (usure/surchauffe/pressions/stock/crevaison par roue), carburant, trafic, records, débrief de relais.")
C.append("- Briefing de grille détaillé (`vFormation` avec carburant + conseils pneus).")
C.append("")
C.append("## 4. Manques (si alignement LMU souhaité)\n")
C.append("1. **« Voiture {{n}} » + message** : LMU identifie la voiture (numéro + classe) ; l'app ne le dit pas.")
C.append("2. **Décompte de départ** (30 s, 10 s, grille, tour de formation) puis vert : seul `vFlagGreen` existe.")
C.append("3. **Qualif / Hyperpole commencées**, stands ouverts de qualif.")
C.append("4. **Damier « course terminée, rentrez » + merci**, **piste glissante**, **appels de phares excessifs**.")
C.append("")
C.append("## 5. Recommandation\n")
C.append("L'app couvre déjà l'essentiel du directeur LMU (drapeaux, FCY, bleu, limites, stand, pénalités, pluie), "
         "souvent mieux. Pour un alignement, ajouter en priorité les **annonces « voiture N »** et le **décompte de départ**.")
open(os.path.join(DOC, "COMPARAISON-LMU-VS-APP.md"), "w", encoding="utf-8").write("\n".join(C))
print("COMPARAISON rebuilt")

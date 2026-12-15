#!/usr/bin/env bash
# Objectif 150 passages du vocodeur pour chaque voix (Cris, 2026-12-15 : « Oui, prépare »).
# Époques = 150 × longueur moyenne des phrases / 8192 (arrondi au-dessus). Déjà à 150 : Derek fr et
# en, Felipe. Nina française tout de suite ; les dix autres la nuit, entre 20 h et 9 h : une voix ne
# démarre que si sa durée estimée tient avant 9 h, la carte graphique reste libre le jour.
# Relancer la file reprend où elle en était (voix finies : voice-train/out/.150/<voix>).
# Export précédent gardé en `<voix>-e<époques>.onnx` pour comparer à l'écoute.
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/queue-150.sh   Pause : pause.sh
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
DONE=$OUT/.150
mkdir -p "$DONE"
# nom | dossier | espeak | époques actuelles | époques visées | minutes estimées | jour ou nuit
JOBS=(
  "fr_FR-nina|voice-train/fr-femme|fr|600|765|80|jour"
  "es_ES-derek|voice-train/es|es|615|880|125|nuit"
  "de_DE-derek|voice-train/de|de|600|860|125|nuit"
  "it_IT-derek|voice-train/it|it|630|900|125|nuit"
  "pt_PT-derek|voice-train/pt-PT|pt|625|895|180|nuit"
  "en_US-nina|voice-train/en-nina|en-us|600|835|110|nuit"
  "es_ES-nina|voice-train/es-nina|es|600|945|160|nuit"
  "de_DE-nina|voice-train/de-nina|de|600|840|115|nuit"
  "it_IT-nina|voice-train/it-nina|it|600|895|140|nuit"
  "pt_PT-nina|voice-train/pt-PT-nina|pt|600|890|190|nuit"
  "pt_BR-nina|voice-train/pt-BR-nina|pt-br|600|1015|270|nuit"
)

# `--maintenant` : sans attendre la nuit, toutes les voix à la suite (Cris, 2026-12-15).
NOW=0
[ "${1:-}" = "--maintenant" ] && NOW=1

# Minutes restantes avant 9 h si on est dans la nuit (20 h – 9 h), sinon 0.
night_left() {
  local now=$(( 10#$(date +%H) * 60 + 10#$(date +%M) ))
  if [ "$now" -ge 1200 ]; then echo $(( 1440 - now + 540 ))
  elif [ "$now" -lt 540 ]; then echo $(( 540 - now ))
  else echo 0; fi
}

# Laisser finir l'entraînement en cours.
while pgrep -f "voice-train/(queue-nina-more|train)\.sh" >/dev/null; do sleep 20; done

for job in "${JOBS[@]}"; do
  IFS="|" read -r NAME DATA ESPEAK FROM EPOCHS MINUTES WHEN <<<"$job"
  [ -f "$DONE/$NAME" ] && continue
  if [ "$NOW" = 0 ] && [ "$WHEN" = nuit ] && [ "$(night_left)" -lt "$MINUTES" ]; then
    echo "== $(date '+%d/%m %T') $NAME attend la nuit (20 h)"
    until [ "$(night_left)" -ge "$MINUTES" ]; do sleep 60; done
  fi
  if [ -f "$OUT/$NAME.onnx" ] && [ ! -f "$OUT/$NAME-e$FROM.onnx" ]; then
    cp "$OUT/$NAME.onnx" "$OUT/$NAME-e$FROM.onnx"
    cp "$OUT/$NAME.onnx.json" "$OUT/$NAME-e$FROM.onnx.json"
  fi
  for try in 1 2 3; do
    echo "== $(date '+%d/%m %T') $NAME jusqu'à $EPOCHS époques (essai $try)"
    if bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak "$ESPEAK" --resume --epochs "$EPOCHS"; then
      echo "$EPOCHS" > "$DONE/$NAME"
      bash scripts/voice-train/menage.sh "$NAME"
      break
    fi
    sleep 30
  done
done
echo "== $(date '+%d/%m %T') objectif 150 : file terminée"

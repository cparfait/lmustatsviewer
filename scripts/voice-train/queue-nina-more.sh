#!/usr/bin/env bash
# Prolongation des Nina restées au premier jet (D-60, Cris 2026-12-14 : « Oui, ce soir ») :
# de 300 à 600 époques, comme Derek, en reprenant le dernier point de contrôle.
# L'export précédent est gardé en `<voix>-e300.onnx` pour comparer à l'écoute.
# Départ différé : `--at HH:MM` (attend l'heure, la carte graphique reste libre d'ici là).
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/queue-nina-more.sh --at 20:00
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
EPOCHS=600
if [ "$1" = "--at" ] && [ -n "$2" ]; then
  echo "== $(date +%T) départ prévu à $2"
  until [ "$(date +%H:%M)" = "$2" ]; do sleep 20; done
fi
# nom | dossier | espeak
JOBS=(
  "en_US-nina|voice-train/en-nina|en-us"
  "es_ES-nina|voice-train/es-nina|es"
  "de_DE-nina|voice-train/de-nina|de"
  "it_IT-nina|voice-train/it-nina|it"
  "pt_PT-nina|voice-train/pt-PT-nina|pt"
  "pt_BR-nina|voice-train/pt-BR-nina|pt-br"
)
# `--fr` : seulement Nina française, de 540 à 600 (Cris, 2026-12-15).
if [ "$1" = "--fr" ]; then JOBS=("fr_FR-nina|voice-train/fr-femme|fr"); fi
for job in "${JOBS[@]}"; do
  IFS="|" read -r NAME DATA ESPEAK <<<"$job"
  if [ "$NAME" != fr_FR-nina ] && [ -f "$OUT/$NAME.onnx" ] && [ ! -f "$OUT/$NAME-e300.onnx" ]; then
    cp "$OUT/$NAME.onnx" "$OUT/$NAME-e300.onnx"
    cp "$OUT/$NAME.onnx.json" "$OUT/$NAME-e300.onnx.json"
  fi
  for try in 1 2 3; do
    echo "== $(date +%T) $NAME jusqu'à $EPOCHS époques (essai $try)"
    if bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak "$ESPEAK" --resume --epochs "$EPOCHS"; then break; fi
    sleep 30
  done
done
echo "== $(date +%T) prolongation Nina terminée"

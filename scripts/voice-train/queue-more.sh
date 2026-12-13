#!/usr/bin/env bash
# Prolongation des voix les moins entraînées (2026-12-13, 10 h de calcul) : reprise du dernier
# point de contrôle jusqu'au nouveau total d'époques, puis export dans voice-train/out/.
# pt-PT et it avaient été arrêtés à 300 (≈ 50 passages du vocodeur), l'anglais à 540 (≈ 105).
# Les exports précédents sont gardés en `<voix>-e<époques>.onnx` pour comparer à l'écoute.
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
JOBS=(
  "pt_PT-derek|voice-train/pt-PT|pt|625"
  "it_IT-derek|voice-train/it|it|630"
  "en_US-derek|voice-train/en|en-us|770"
)
for job in "${JOBS[@]}"; do
  IFS="|" read -r NAME DATA ESPEAK EPOCHS <<<"$job"
  for try in 1 2 3; do
    echo "== $(date +%T) $NAME jusqu'à $EPOCHS époques (essai $try)"
    if bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak "$ESPEAK" --resume --epochs "$EPOCHS"; then break; fi
    sleep 30
  done
done
echo "== $(date +%T) prolongation terminée"

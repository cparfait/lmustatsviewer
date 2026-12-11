#!/usr/bin/env bash
# File d'attente des voix Derek : attend la fin du français, puis entraîne chaque langue
# l'une après l'autre. Une langue tombée (erreur GPU…) est reprise jusqu'à 3 fois.
# Une langue est finie quand son .onnx est exporté dans voice-train/out/.
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
# nom | dossier | espeak | base | époques (≈ 150 passages du vocodeur)
JOBS=(
  "fr_FR-derek|voice-train/fr|fr|fr/fr_FR/siwis/medium|760"
  "pt_BR-felipe|voice-train/pt-felipe|pt-br|pt/pt_BR/faber/medium|935"
  "en_US-derek|voice-train/en|en-us|en/en_US/ryan/medium|770"
  "de_DE-derek|voice-train/de|de|de/de_DE/thorsten/medium|860"
  "es_ES-derek|voice-train/es|es|es/es_ES/davefx/medium|880"
  "it_IT-derek|voice-train/it|it|it/it_IT/paola/medium|900"
  "pt_PT-derek|voice-train/pt-PT|pt|pt/pt_PT/tugão/medium|895"
)
while pgrep -f "train.sh --data voice-train/fr " >/dev/null; do sleep 60; done
for job in "${JOBS[@]}"; do
  IFS="|" read -r NAME DATA ESPEAK BASE EPOCHS <<<"$job"
  for try in 1 2 3 4; do
    # Fini seulement si l'export est plus récent que le dernier point de contrôle.
    LAST=$(ls -t ~/piper-train/runs/"$NAME"/lightning_logs/version_*/checkpoints/last.ckpt 2>/dev/null | head -1)
    if [ -f "$OUT/$NAME.onnx" ] && [ -n "$LAST" ] && [ "$OUT/$NAME.onnx" -nt "$LAST" ]; then break; fi
    echo "== $(date +%T) $NAME (essai $try)"
    if [ -n "$LAST" ]; then
      bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak "$ESPEAK" --resume --epochs "$EPOCHS"
    else
      bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak "$ESPEAK" --base "$BASE" --epochs "$EPOCHS"
    fi
    sleep 30
  done
done
echo "== $(date +%T) file terminée"

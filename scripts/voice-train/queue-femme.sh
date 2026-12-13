#!/usr/bin/env bash
# Nina, voix féminine française (Cartesia 90358bc7-…, 2026-12-13), en priorité : dès que les 1 300
# phrases sont dans voice-train/fr-femme, met en pause la prolongation (queue-more.sh, reprise
# au dernier point de contrôle), entraîne la voix depuis Siwis (voix de femme française) sur
# 540 époques (réglage de en/de/es), puis relance la prolongation.
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
DATA=voice-train/fr-femme
NAME=fr_FR-nina
WANT=$(grep -cv '^\s*$' scripts/voice-train/corpus/fr.txt)
until [ "$(ls "$DATA/wavs" 2>/dev/null | wc -l)" -ge "$WANT" ]; do
  echo "$(date +%T) en attente des phrases : $(ls "$DATA/wavs" 2>/dev/null | wc -l) / $WANT"
  sleep 120
done

# Pause de la prolongation : la boucle d'abord (sinon elle passerait à la langue suivante),
# puis train.sh (sinon il exporterait un modèle à mi-chemin), puis l'entraînement lui-même.
PAUSED=0
if pgrep -f "queue-more.sh" >/dev/null; then
  PAUSED=1
  echo "== $(date +%T) pause de la prolongation"
  pkill -f "queue-more.sh"
  pkill -f "scripts/voice-train/train.sh"
  pkill -INT -f "piper-train/venv/bin/python.* fit"
  while pgrep -f "piper-train/venv/bin/python.* fit" >/dev/null; do sleep 5; done
fi

for try in 1 2 3; do
  echo "== $(date +%T) $NAME (essai $try)"
  if ls ~/piper-train/runs/"$NAME"/lightning_logs/version_*/checkpoints/*.ckpt >/dev/null 2>&1; then
    bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak fr --resume --epochs 540 && break
  else
    bash scripts/voice-train/train.sh --data "$DATA" --name "$NAME" --espeak fr --base fr/fr_FR/siwis/medium --epochs 540 && break
  fi
  sleep 30
done
echo "== $(date +%T) voix féminine terminée"

if [ "$PAUSED" = 1 ]; then
  echo "== $(date +%T) reprise de la prolongation"
  bash scripts/voice-train/queue-more.sh
fi

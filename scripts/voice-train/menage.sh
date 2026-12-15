#!/usr/bin/env bash
# Rend la place des points de contrôle intermédiaires (845 Mo chacun, plusieurs par voix) : garde
# seulement le `last.ckpt` le plus récent de chaque voix, qui suffit à `--resume`. Sans cela le
# disque WSL grossit jusqu'à remplir D (panne du 2026-12-13).
# Usage : menage.sh <voix> [<voix>…] — jamais sur une voix en cours d'entraînement.
cd "$HOME/piper-train/runs" || exit 1
for run in "$@"; do
  keep=$(ls -t "$run"/lightning_logs/version_*/checkpoints/last.ckpt 2>/dev/null | head -1)
  [ -n "$keep" ] || { echo "!! $run : aucun last.ckpt, rien touché"; continue; }
  if pgrep -f "data.voice_name $run " >/dev/null; then echo "!! $run : en cours, rien touché"; continue; fi
  find "$run/lightning_logs" -name '*.ckpt' ! -path "$keep" -delete
  echo "$run : gardé $keep"
done

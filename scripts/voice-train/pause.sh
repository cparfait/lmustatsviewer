#!/usr/bin/env bash
# Pause propre de l'entraînement : la file d'abord (sinon elle passe à la voix suivante), puis
# train.sh (sinon il exporte un modèle à mi-chemin), puis l'entraînement. Relancer la même file
# pour reprendre au dernier point de contrôle.
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/pause.sh
pkill -f "scratchpad/relais\.sh"
pkill -f "scripts/voice-train/(queue-[a-z0-9-]+|nouvelles-voix|jusqua-850)\.sh"
pkill -f "scripts/voice-train/train\.sh"
pkill -INT -f "piper-train/venv/bin/python.* fit"
for i in $(seq 1 30); do pgrep -f "piper-train/venv/bin/python.* fit" >/dev/null || break; sleep 5; done
pkill -KILL -f "piper-train/venv/bin/python.* fit"
echo "restants : $(pgrep -fc 'voice-train/(queue-|train)|piper-train/venv/bin/python.* fit')"

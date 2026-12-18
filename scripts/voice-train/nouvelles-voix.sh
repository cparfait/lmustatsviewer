#!/usr/bin/env bash
# Création de voix en deux temps (Cris, 2026-12-16 : « la première passe doit être rapide, on
# optimise dans un second temps »). Les voix sont listées dans nouvelles-voix.txt.
#   1. Première passe : toutes les voix jusqu'à 200 époques (≈ 1 h 30 chacune), exportées en
#      `voice-train/out/<voix>-e200.onnx` pour les écouter tout de suite.
#   2. Optimisation : jusqu'à 150 passages du vocodeur (≈ 900 époques), au même endroit.
# Une nouvelle voix passe avant l'optimisation des anciennes : queue-150.sh est mise en pause au
# premier jeu prêt, et reprend entre les deux temps. Chaque voix attend ses enregistrements.
# Relancer reprend au dernier point de contrôle.
#
#   wsl.exe -d Ubuntu -e bash scripts/voice-train/nouvelles-voix.sh [--premiere]
#     --premiere   s'arrête après la première passe (le temps d'écouter)
#     --voix nl_   seulement les voix dont le nom commence ainsi (pour les passer devant)
#     --directe    sans première passe : chaque voix va d'une traite à son nombre d'époques
#   Sauter l'optimisation d'une voix déjà bonne : créer voice-train/out/.150/<voix>
#   Pause : pause.sh
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
DONE=$OUT/.150
FIRST=200
mkdir -p "$DONE"
mapfile -t JOBS < <(grep -vE '^\s*(#|$)' scripts/voice-train/nouvelles-voix.txt | tr -d '\r')
ONLY_FIRST=0 DIRECT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --premiere) ONLY_FIRST=1; shift ;;
    --directe) DIRECT=1; shift ;;
    --voix) mapfile -t JOBS < <(printf '%s\n' "${JOBS[@]}" | grep "^$2"); shift 2 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done

# Pause de queue-150.sh : la file d'abord, puis train.sh, puis l'entraînement (ordre de pause.sh).
PAUSED=0
make_room() {
  pgrep -f "voice-train/(queue-150|train)\.sh" >/dev/null || return 0
  echo "== $(date '+%d/%m %T') pause de la série en cours"
  PAUSED=1
  pkill -f "voice-train/queue-150\.sh"
  pkill -f "voice-train/train\.sh"
  pkill -INT -f "piper-train/venv/bin/python.* fit"
  for i in $(seq 1 30); do pgrep -f "piper-train/venv/bin/python.* fit" >/dev/null || break; sleep 5; done
  pkill -KILL -f "piper-train/venv/bin/python.* fit"
  return 0
}

# Jeu prêt : metadata.csv (écrit à la fin de la génération) et au moins 95 % des phrases.
ready() {
  local have want
  have=$(ls "$1/wavs" 2>/dev/null | wc -l)
  want=$(grep -cv '^\s*$' "scripts/voice-train/corpus/$2.txt")
  echo "$have / $want"
  [ -s "$1/metadata.csv" ] && [ $((have * 100)) -ge $((want * 95)) ]
}

# Époques pour 150 passages du vocodeur : 150 × longueur moyenne (échantillons) / 8192, au-dessus.
full_epochs() {
  local bytes n
  n=$(ls "$1/wavs" | wc -l)
  bytes=$(du -sb --apparent-size "$1/wavs" | cut -f1)
  echo $(( (150 * bytes / 2 / n + 8191) / 8192 ))
}

# Jeu ouvert : la carte graphique peut lâcher l'entraînement (CUDA 999, vu le 2026-12-16).
game_open() { /mnt/c/Windows/System32/tasklist.exe /FI "IMAGENAME eq Le Mans Ultimate.exe" 2>/dev/null | grep -q "Le Mans"; }

# $1 = premiere | optimisation
pass() {
  local job name data espeak base corpus target epochs mark state try start x
  for job in "${JOBS[@]}"; do
    IFS="|" read -r name data espeak base corpus target <<<"$job"
    mark=""
    [ "$1" = premiere ] && mark="-e$FIRST"
    { [ -f "$DONE/$name$mark" ] || [ -f "$DONE/$name" ]; } && continue
    until state=$(ready "$data" "$corpus"); do
      echo "$(date '+%d/%m %T') $name attend ses phrases : $state"
      sleep 60
    done
    make_room
    epochs=$FIRST
    [ "$1" = premiere ] || epochs=${target:-$(full_epochs "$data")}
    try=1
    while [ $try -le 3 ]; do
      echo "== $(date '+%d/%m %T') $name, $1, jusqu'à $epochs époques (essai $try)"
      start=(--base "$base")
      ls ~/piper-train/runs/"$name"/lightning_logs/version_*/checkpoints/*.ckpt >/dev/null 2>&1 && start=(--resume)
      if bash scripts/voice-train/train.sh --data "$data" --name "$name" --espeak "$espeak" "${start[@]}" --epochs "$epochs"; then
        for x in onnx onnx.json; do cp "$OUT/$name.$x" "$OUT/$name-e$epochs.$x"; done
        echo "$epochs" > "$DONE/$name$mark"
        bash scripts/voice-train/menage.sh "$name"
        break
      fi
      # Échec pendant une partie : attendre la fermeture du jeu, sans compter l'essai.
      if game_open; then
        echo "== $(date '+%d/%m %T') $name : échec avec le jeu ouvert, reprise à sa fermeture"
        while game_open; do sleep 60; done
      else
        try=$((try + 1))
      fi
      sleep 30
    done
    [ $try -gt 3 ] && echo "== $(date '+%d/%m %T') $name : ÉCHEC après 3 essais, voix suivante"
  done
}

if [ "$DIRECT" = 0 ]; then
  pass premiere
  echo "== $(date '+%d/%m %T') première passe finie : voix à écouter ($OUT/<voix>-e$FIRST.onnx)"
fi
if [ "$PAUSED" = 1 ]; then
  echo "== $(date '+%d/%m %T') reprise de la série en pause"
  bash scripts/voice-train/queue-150.sh --maintenant
fi
[ "$ONLY_FIRST" = 1 ] && exit 0
pass optimisation
echo "== $(date '+%d/%m %T') nouvelles voix : file terminée"

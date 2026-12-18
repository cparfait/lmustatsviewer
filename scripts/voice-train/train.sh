#!/usr/bin/env bash
# Voix locale entraînée (D-52) — étape 2 : affiner un modèle Piper sur un jeu de données
# (generate.mjs ou from-pack.mjs), puis l'exporter en ONNX pour l'app.
#
# À lancer dans WSL2 (Ubuntu) avec le pilote NVIDIA Windows à jour (CUDA passe par WSL) :
#   wsl bash scripts/voice-train/train.sh --data voice-train/pt --name pt_BR-derek --espeak pt-br \
#       --base pt/pt_BR/faber/medium
#
#   --data     dossier du jeu de données (metadata.csv + wavs/), chemin Windows ou WSL
#   --name     nom de la voix, forme <langue>_<PAYS>-<nom> (ex. pt_BR-derek, fr_FR-derek)
#   --espeak   voix espeak-ng de la phonétisation (pt-br, pt, fr-fr, en-us, es, de, it)
#   --base     point de départ dans rhasspy/piper-checkpoints (qualité medium seulement) :
#              pt/pt_BR/faber/medium, pt/pt_PT/tugão/medium, fr/fr_FR/upmc/medium…
#   --epochs   nombre total d'époques (défaut 2000 : affinage sur moins de 5 h d'audio)
#   --batch    taille de lot (défaut 32 ; 16 si la mémoire vidéo manque)
#   --resume   reprendre le dernier point de contrôle de ce --name (après une coupure)
#   --export   sans entraîner : exporter tout de suite le dernier point de contrôle (écoute
#              en cours de route, ou arrêt avant la fin des époques)
#
# Tout ce qui est lourd vit hors du dépôt, dans ~/piper-train (WSL) : environnement Python,
# piper1-gpl, points de contrôle, cache. Résultat : voice-train/out/<name>.onnx (+ .onnx.json).
set -euo pipefail

DATA="" NAME="" ESPEAK="" BASE="" EPOCHS=2000 BATCH=24 RESUME=0 EXPORT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --data) DATA="$2"; shift 2 ;;
    --name) NAME="$2"; shift 2 ;;
    --espeak) ESPEAK="$2"; shift 2 ;;
    --base) BASE="$2"; shift 2 ;;
    --epochs) EPOCHS="$2"; shift 2 ;;
    --batch) BATCH="$2"; shift 2 ;;
    --resume) RESUME=1; shift ;;
    --export) EXPORT=1; shift ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done
[ -n "$DATA" ] && [ -n "$NAME" ] && [ -n "$ESPEAK" ] || { echo "--data, --name et --espeak sont requis" >&2; exit 2; }
[ "$RESUME" = 1 ] || [ "$EXPORT" = 1 ] || [ -n "$BASE" ] || { echo "--base requis (sauf --resume)" >&2; exit 2; }
case "$DATA" in [A-Za-z]:\\*|[A-Za-z]:/*) DATA="$(wslpath -a "$DATA")" ;; esac
DATA="$(cd "$DATA" && pwd)"
[ -f "$DATA/metadata.csv" ] && [ -d "$DATA/wavs" ] || { echo "$DATA : metadata.csv ou wavs/ absent" >&2; exit 1; }

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$HOME/piper-train"
RUN="$WORK/runs/$NAME"
mkdir -p "$WORK" "$RUN"

# 1. Outils système (une fois).
if ! command -v cmake >/dev/null || ! command -v ninja >/dev/null || ! dpkg -s build-essential >/dev/null 2>&1 \
   || ! python3 -c "import venv" 2>/dev/null; then
  echo "== Paquets système (sudo)"
  sudo apt-get update -qq
  sudo apt-get install -y -qq build-essential cmake ninja-build python3-venv python3-dev git espeak-ng
fi
command -v nvidia-smi >/dev/null && nvidia-smi --query-gpu=name,memory.total --format=csv,noheader \
  || echo "!! nvidia-smi introuvable : l'entraînement tournerait sur le CPU (des jours)."

# 2. piper1-gpl + environnement d'entraînement (une fois).
if [ ! -d "$WORK/piper1-gpl" ]; then
  echo "== piper1-gpl"
  git clone --depth 1 https://github.com/OHF-Voice/piper1-gpl.git "$WORK/piper1-gpl"
fi
# Le venv en tête du PATH : build_monotonic_align.sh appelle cythonize sans chemin.
export PATH="$WORK/venv/bin:$PATH"
PIPER="$WORK/piper1-gpl"
if [ ! -x "$WORK/venv/bin/python" ]; then
  echo "== Environnement Python (PyTorch CUDA, ~5 Go)"
  python3 -m venv "$WORK/venv"
  "$WORK/venv/bin/pip" install -q --upgrade pip wheel setuptools
fi
if [ ! -f "$WORK/venv/.piper-installed" ]; then
  (cd "$PIPER" && "$WORK/venv/bin/pip" install -q -e '.[train]')
  touch "$WORK/venv/.piper-installed"
fi
if ! ls "$PIPER"/src/piper_tts/train/vits/monotonic_align/monotonic_align/core*.so >/dev/null 2>&1; then
  echo "== monotonic_align"
  (cd "$PIPER" && ./build_monotonic_align.sh)
fi
if ! ls "$PIPER"/src/piper_tts/espeakbridge*.so >/dev/null 2>&1; then
  echo "== espeakbridge"
  (cd "$PIPER" && "$WORK/venv/bin/python" setup.py build_ext --inplace)
fi
PY="$WORK/venv/bin/python"
"$PY" -c "import torch; print('torch', torch.__version__, 'cuda', torch.cuda.is_available())"
# UTMOS (mesure de qualité « val_mos ») demande torchaudio, absent pour les PyTorch récents.
# Sans lui, piper1-gpl ne publie pas « val_mos » et son point de contrôle sur cette mesure
# fait échouer l'entraînement à la fin de la première époque : on le retire alors (lanceur
# ci-dessous), et on coupe UTMOS (il télécharge du code depuis GitHub à chaque lancement).
MOS=1
"$PY" -c "import torchaudio" 2>/dev/null || { MOS=0; echo "   torchaudio absent : mesure UTMOS coupée"; }

# 3. Jeu de données copié dans WSL (lire /mnt/c pendant des heures est très lent).
echo "== Jeu de données"
mkdir -p "$RUN/data"
cp -u "$DATA/metadata.csv" "$RUN/data/metadata.csv"
rsync -a --update "$DATA/wavs/" "$RUN/data/wavs/" 2>/dev/null || cp -ru "$DATA/wavs/." "$RUN/data/wavs/"
N=$(grep -c . "$RUN/data/metadata.csv")
SECS=$("$PY" - "$RUN/data/wavs" <<'EOF'
import sys, wave, pathlib
t = 0.0
for f in pathlib.Path(sys.argv[1]).glob("*.wav"):
    with wave.open(str(f)) as w:
        t += w.getnframes() / w.getframerate()
print(int(t))
EOF
)
echo "   $N phrases, $((SECS / 60)) min d'audio"
[ "$SECS" -ge 1200 ] || echo "!! Moins de 20 min d'audio : la voix risque d'être instable."

# 4. Point de départ (medium) depuis rhasspy/piper-checkpoints.
ARGS=()
if [ "$EXPORT" = 1 ]; then
  :
elif [ "$RESUME" = 1 ]; then
  LAST=$(ls -t "$RUN"/lightning_logs/version_*/checkpoints/*.ckpt 2>/dev/null | head -1 || true)
  [ -n "$LAST" ] || { echo "aucun point de contrôle à reprendre dans $RUN" >&2; exit 1; }
  echo "== Reprise : $LAST"
  ARGS+=(--ckpt_path "$LAST")
else
  BASEDIR="$WORK/checkpoints/$BASE"
  if ! ls "$BASEDIR"/*.ckpt >/dev/null 2>&1; then
    echo "== Point de départ $BASE"
    "$PY" -m pip install -q huggingface_hub
    "$PY" - "$BASE" "$WORK/checkpoints" <<'EOF'
import sys
from huggingface_hub import snapshot_download
snapshot_download("rhasspy/piper-checkpoints", repo_type="dataset",
                  allow_patterns=[sys.argv[1].rstrip("/") + "/*"], local_dir=sys.argv[2])
EOF
  fi
  CKPT=$(ls "$BASEDIR"/*.ckpt | head -1)
  echo "   $CKPT"
  ARGS+=(--model.warmstart_ckpt "$CKPT")
fi

# 5. Entraînement (sauf --export).
if [ "$EXPORT" = 0 ]; then
echo "== Entraînement ($EPOCHS époques, lot $BATCH) — Ctrl+C puis --resume pour reprendre"
cd "$RUN"
# Lot de 24 et allocateur souple : à 32, la carte (24 Go) débordait d'1 Go dans la mémoire du PC
# et l'entraînement ralentissait de moitié (2026-12-11). 8 processus de chargement : avec 1,
# la carte attendait les données (58 % d'occupation).
export PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
[ "$MOS" = 1 ] || ARGS+=(--model.mos_metric none)
"$PY" - fit \
  --data.voice_name "$NAME" \
  --data.csv_path "$RUN/data/metadata.csv" \
  --data.audio_dir "$RUN/data/wavs" \
  --model.sample_rate 22050 \
  --data.espeak_voice "$ESPEAK" \
  --data.cache_dir "$RUN/cache" \
  --data.config_path "$RUN/config.json" \
  --data.batch_size "$BATCH" \
  --data.num_workers 8 \
  --trainer.max_epochs "$EPOCHS" \
  "${ARGS[@]}" <<'EOF'
import sys
import piper_tts.train.__main__ as m
if "none" in sys.argv:
    default = m._default_callbacks
    m._default_callbacks = lambda: [c for c in default() if getattr(c, "monitor", None) != "val_mos"]

# Reprise avec plus d'époques que la passe précédente : celle-ci a fini à 5 % du pas d'apprentissage
# de départ, et la suite repartirait de là (10 fois trop bas à 200 sur 850). Le pas est remis où il
# serait dans un entraînement fait d'une traite. Reprise au même nombre d'époques : rien ne change.
from piper_tts.train.vits.lightning import VitsModel
reassert = VitsModel._reassert_scheduler_gammas
def rescale(self):
    s = self.lr_schedulers()
    s = list(s) if isinstance(s, (list, tuple)) else [s] if s else []
    pairs = list(zip(s, self._resolved_gammas))
    longer = any(abs(x.gamma - g) > 1e-9 for x, g in pairs)
    reassert(self)
    if longer:
        for x, g in pairs:
            for group, base in zip(x.optimizer.param_groups, x.base_lrs):
                group["lr"] = base * g ** x.last_epoch
            x._last_lr = [group["lr"] for group in x.optimizer.param_groups]
            print(f"== Pas d'apprentissage remis à {x._last_lr[0]:.2e} (époque {x.last_epoch})", flush=True)
VitsModel._reassert_scheduler_gammas = rescale
m.main()
EOF
fi

# 6. Export ONNX pour l'app (même format que les voix Piper du catalogue).
LAST=$(ls -t "$RUN"/lightning_logs/version_*/checkpoints/*.ckpt | head -1)
OUT="$REPO_ROOT/voice-train/out"
mkdir -p "$OUT"
"$PY" -m piper_tts.train.export_onnx --checkpoint "$LAST" --output-file "$OUT/$NAME.onnx"
cp "$RUN/config.json" "$OUT/$NAME.onnx.json"
echo "== Fini : $OUT/$NAME.onnx (+ .onnx.json)"
echo "   Écoute : echo 'Box box box.' | $PY -m piper -m $OUT/$NAME.onnx -f /tmp/test.wav"

#!/usr/bin/env bash
# Nina dans les six autres langues (D-60, 2026-12-13) : chaque langue est entraînée dès que ses
# phrases Cartesia sont arrivées (nina-toutes.mjs), l'une après l'autre. Premier jet à 300 époques
# (comme it et pt-PT le 12/12), prolongé ensuite pour les voix qui en ont besoin (Cris, 2026-12-13). Point de départ : une voix de femme quand Piper en a une en qualité medium
# (en hfc_female, de kerstin, it paola), sinon celui de Derek (es davefx, pt-PT tugão, pt-BR faber).
# Une langue tombée (erreur GPU…) est reprise jusqu'à 3 fois.
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/queue-nina.sh
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
# nom | dossier | corpus | espeak | base
JOBS=(
  "en_US-nina|voice-train/en-nina|en.txt|en-us|en/en_US/hfc_female/medium"
  "es_ES-nina|voice-train/es-nina|es.txt|es|es/es_ES/davefx/medium"
  "de_DE-nina|voice-train/de-nina|de.txt|de|de/de_DE/kerstin/medium"
  "it_IT-nina|voice-train/it-nina|it.txt|it|it/it_IT/paola/medium"
  "pt_PT-nina|voice-train/pt-PT-nina|pt-PT.txt|pt|pt/pt_PT/tugão/medium"
  "pt_BR-nina|voice-train/pt-BR-nina|pt-BR.txt|pt-br|pt/pt_BR/faber/medium"
)
EPOCHS=300
for job in "${JOBS[@]}"; do
  IFS="|" read -r NAME DATA CORPUS ESPEAK BASE <<<"$job"
  # Phrases attendues : 99 % du corpus (quelques phrases refusées ne bloquent pas la file).
  WANT=$(( $(grep -cv '^\s*$' "scripts/voice-train/corpus/$CORPUS") * 99 / 100 ))
  until [ "$(ls "$DATA/wavs" 2>/dev/null | wc -l)" -ge "$WANT" ]; do
    echo "$(date +%T) $NAME en attente des phrases : $(ls "$DATA/wavs" 2>/dev/null | wc -l) / $WANT"
    sleep 300
  done
  sleep 60 # laisser generate.mjs écrire metadata.csv
  for try in 1 2 3 4; do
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
echo "== $(date +%T) file Nina terminée"

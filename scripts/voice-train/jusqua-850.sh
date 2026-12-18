#!/usr/bin/env bash
# Toutes les voix des langues déjà dans l'app à 850 époques au moins (Cris, 2026-12-16). Remplace
# queue-150.sh pour les deux Nina portugaises. Une voix déjà à 850 est sautée ; relancer reprend au
# dernier point de contrôle. L'export précédent est gardé en `<voix>-e<époques>.onnx`.
# Rien n'est publié : `assets.rs` garde les versions en ligne.
#   wsl.exe -d Ubuntu -e bash scripts/voice-train/jusqua-850.sh [--voix fr_] [--cible 1000]
#     --voix fr_    seulement les voix dont le nom commence ainsi
#     --cible 1000  autre nombre d'époques (essai au-delà de 850, Cris 2026-12-17)
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie" || exit 1
OUT=voice-train/out
DONE=$OUT/.150
GOAL=850 ONLY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --voix) ONLY="$2"; shift 2 ;;
    --cible) GOAL="$2"; shift 2 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done
# nom | dossier | espeak | époques de l'export actuel
JOBS=(
  "pt_PT-nina|voice-train/pt-PT-nina|pt|600"
  "pt_BR-nina|voice-train/pt-BR-nina|pt-br|600"
  "fr_FR-derek|voice-train/fr|fr|760"
  "en_US-derek|voice-train/en|en-us|770"
  "fr_FR-nina|voice-train/fr-femme|fr|765"
  "en_US-nina|voice-train/en-nina|en-us|835"
  "de_DE-nina|voice-train/de-nina|de|840"
  # Déjà à 850 ou plus : seulement pour --cible (essai à 1 000, Cris 2026-12-17).
  "de_DE-derek|voice-train/de|de|860"
  "es_ES-derek|voice-train/es|es|880"
  "es_ES-nina|voice-train/es-nina|es|945"
  "it_IT-derek|voice-train/it|it|900"
  "it_IT-nina|voice-train/it-nina|it|895"
  "pt_PT-derek|voice-train/pt-PT|pt|895"
  "pt_BR-felipe|voice-train/pt-felipe|pt-br|935"
  "nl_NL-derek|voice-train/nl|nl|850"
  "nl_NL-nina|voice-train/nl-nina|nl|850"
  "ru_RU-derek|voice-train/ru|ru|850"
  "ru_RU-nina|voice-train/ru-nina|ru|850"
  "pl_PL-derek|voice-train/pl|pl|850"
  "pl_PL-nina|voice-train/pl-nina|pl|850"
)
game_open() { /mnt/c/Windows/System32/tasklist.exe /FI "IMAGENAME eq Le Mans Ultimate.exe" 2>/dev/null | grep -q "Le Mans"; }

for job in "${JOBS[@]}"; do
  IFS="|" read -r name data espeak from <<<"$job"
  [[ "$name" == "$ONLY"* ]] || continue
  # Époques de l'export actuel : celles de la dernière passe finie, sinon la colonne.
  [ -s "$DONE/$name" ] && from=$(cat "$DONE/$name")
  [ "$from" -ge "$GOAL" ] && continue
  for x in onnx onnx.json; do [ -f "$OUT/$name-e$from.$x" ] || cp "$OUT/$name.$x" "$OUT/$name-e$from.$x"; done
  try=1
  while [ $try -le 3 ]; do
    echo "== $(date '+%d/%m %T') $name jusqu'à $GOAL époques (essai $try)"
    if bash scripts/voice-train/train.sh --data "$data" --name "$name" --espeak "$espeak" --resume --epochs "$GOAL"; then
      echo "$GOAL" > "$DONE/$name"
      bash scripts/voice-train/menage.sh "$name"
      break
    fi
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
echo "== $(date '+%d/%m %T') jusqu'à 850 : file terminée"

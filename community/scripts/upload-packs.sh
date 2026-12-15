#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Dépôt des paquets de voix préparée sur le VPS, DEPUIS LE PC (Git Bash).
#
#      bash community/scripts/upload-packs.sh                 tous les zips de voice-pack/
#      bash community/scripts/upload-packs.sh fr it           seulement ces langues
#      bash community/scripts/upload-packs.sh --piper         phrases Piper (piper-pack/, D-50)
#      bash community/scripts/upload-packs.sh --piper it      seulement cette voix (id de la voix)
#      bash community/scripts/upload-packs.sh --voices        voix de l'app (`TTS_VOICES`, assets.rs)
#      bash community/scripts/upload-packs.sh --voices fr_FR-nina   seulement cette voix
#
#  Les archives viennent de `node scripts/voice-pack/build.mjs --zip`
#  (voice-pack/voice-pack-<langue>-v<N>.zip, cf. PLAN-VOIX-PREPAREE.md). Elles sont
#  copiées dans <DEPLOY_DIR>/packs/ (monté en lecture seule dans le conteneur et
#  servi sous https://lmu.cparfait.ovh/packs/), en UNE connexion SSH, puis chaque
#  adresse publique est vérifiée (taille identique).
#
#  Une archive publiée n'est jamais remplacée : nouvelle version = nouveau nom
#  (--version N du script de génération), l'app vérifie taille et SHA-256.
#  Même cible SSH que deploy.sh : community/.deploy.env.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"   # community/
ROOT="$(cd "$HERE/.." && pwd)"             # racine du dépôt
SRC="$ROOT/voice-pack"
PREFIX="voice-pack"
# Phrases Piper pré-générées (`node scripts/piper-pack/build.mjs --zip`) : même dépôt, même dossier.
if [ "${1:-}" = "--piper" ]; then
  shift
  SRC="$ROOT/piper-pack"
  PREFIX="piper-pack"
fi
# Voix Piper de l'app : fichiers installés sur ce PC (`VOICES_DIR`), envoyés sous le nom que
# l'app demande (`voice-<id>-v<version>.onnx` + `.onnx.json`). Une voix dont l'empreinte
# diffère de celle d'`assets.rs` arrête tout : l'app refuserait de l'installer.
VOICES=0
if [ "${1:-}" = "--voices" ]; then
  shift
  VOICES=1
  VOICES_DIR="${VOICES_DIR:-$(cygpath -u "$APPDATA")/com.cparfait.lmustatsviewer/tts/voices}"
  SRC="$(mktemp -d)"
  trap 'rm -rf "$SRC"' EXIT
  while read -r id version sha; do
    [ $# -eq 0 ] || [[ " $* " == *" $id "* ]] || continue
    have="$(sha256sum < "$VOICES_DIR/$id.onnx" | cut -d' ' -f1)"
    [ "$have" = "$sha" ] || { echo "$id : empreinte différente de celle d'assets.rs" >&2; exit 1; }
    cp "$VOICES_DIR/$id.onnx" "$SRC/voice-$id-v$version.onnx"
    cp "$VOICES_DIR/$id.onnx.json" "$SRC/voice-$id-v$version.onnx.json"
  done < <(sed -nE 's/^ *TtsVoice \{ id: "([^"]+)".* version: ([0-9]+),.* sha256: "([0-9a-f]+)".*/\1 \2 \3/p' "$ROOT/src-tauri/src/commands/assets.rs")
fi

# shellcheck disable=SC1091
[ -f "$HERE/.deploy.env" ] && . "$HERE/.deploy.env"
: "${DEPLOY_TARGET:?DEPLOY_TARGET à définir dans community/.deploy.env (ex. debian@lmu.cparfait.ovh)}"
DEPLOY_PORT="${DEPLOY_PORT:-22}"
# Clé SSH au format OpenSSH (facultatif) : ssh ne lit pas les clés PuTTY (.ppk).
SSH_OPTS=(-p "$DEPLOY_PORT")
[ -n "${DEPLOY_SSH_KEY:-}" ] && SSH_OPTS+=(-i "$DEPLOY_SSH_KEY")
DEPLOY_DIR="${DEPLOY_DIR:-docker/lmustatsviewer}"
SITE_URL="${SITE_URL:-https://lmu.cparfait.ovh}"

cd "$SRC" 2>/dev/null || { echo "dossier introuvable : $SRC (lancer d'abord build.mjs --zip)" >&2; exit 1; }
FILES=()
if [ "$VOICES" = 1 ]; then
  for f in voice-*-v*.onnx voice-*-v*.onnx.json; do [ -f "$f" ] && FILES+=("$f"); done
elif [ $# -eq 0 ]; then
  for f in "$PREFIX"-*-v*.zip; do [ -f "$f" ] && FILES+=("$f"); done
else
  for l in "$@"; do
    for f in "$PREFIX-$l"-v*.zip; do [ -f "$f" ] && FILES+=("$f"); done
  done
fi
[ ${#FILES[@]} -gt 0 ] || { echo "aucune archive à envoyer dans $SRC" >&2; exit 1; }

printf '\n\033[1m▶ Envoi vers %s:%s/packs\033[0m\n' "$DEPLOY_TARGET" "$DEPLOY_DIR"
for f in "${FILES[@]}"; do printf '  %s (%s octets)\n' "$f" "$(wc -c < "$f" | tr -d ' ')"; done

# Une seule connexion : l'archive tar part sur l'entrée standard. `--skip-old-files` :
# un paquet déjà publié sous ce nom n'est jamais écrasé, il est ignoré sans erreur
# (avec `--keep-old-files`, les anciennes versions arrêtaient tout le dépôt).
tar -cf - "${FILES[@]}" | ssh "${SSH_OPTS[@]}" "$DEPLOY_TARGET" \
  "mkdir -p \"\$HOME/$DEPLOY_DIR/packs\" && tar -xf - --skip-old-files -C \"\$HOME/$DEPLOY_DIR/packs\" && find \"\$HOME/$DEPLOY_DIR/packs\" -type f -exec chmod 644 {} +"

printf '\n\033[1m▶ Vérification des adresses publiques\033[0m\n'
status=0
for f in "${FILES[@]}"; do
  want="$(wc -c < "$f" | tr -d ' ')"
  got="$(curl -sfI "$SITE_URL/packs/$f" | tr -d '\r' | awk 'tolower($1)=="content-length:"{print $2}')" || got=""
  if [ "$got" = "$want" ]; then
    printf '  \033[32m✓\033[0m %s/packs/%s\n' "$SITE_URL" "$f"
  else
    printf '  \033[31m✗\033[0m %s/packs/%s (taille %s, attendue %s)\n' "$SITE_URL" "$f" "${got:-?}" "$want"
    status=1
  fi
done
[ $status -eq 0 ] || echo "  (le service doit avoir été redéployé une fois avec le volume ./packs : deploy.cmd)"
exit $status

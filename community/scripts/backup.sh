#!/bin/sh
# Sauvegarde de la base à la demande, éventuellement chiffrée (le service `backup` du compose
# en fait déjà une par jour, cf. README.md).
# Usage : scripts/backup.sh            → backups/lmu-AAAAMMJJ-HHMMSS.sql.gz
# Variables : BACKUP_DIR (défaut ./backups), BACKUP_KEEP_DAYS (défaut 14),
#             BACKUP_AGE_RECIPIENT (clé publique age : chiffre la sauvegarde si défini).
# Au moindre échec : message, code de retour 1, et AUCUNE ancienne sauvegarde effacée.
set -eu
cd "$(dirname "$0")/.."
DEST="${BACKUP_DIR:-./backups}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$DEST"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$DEST/lmu-$STAMP.sql.gz"
RAW="$DEST/pending-$STAMP.sql"
TMP="$DEST/pending-$STAMP.gz"

fail() {
  echo "ÉCHEC : $1. Aucune ancienne sauvegarde n'a été effacée." >&2
  exit 1
}
# Fichiers provisoires retirés quoi qu'il arrive.
trap 'rm -f "$RAW" "$TMP" "$TMP.age"' EXIT
trap 'exit 1' INT TERM

# D'abord dans un fichier, pas dans un tube : `pg_dump | gzip` rendait le code de gzip, et un
# dump raté donnait un .gz de 20 octets, valide et vide.
docker compose exec -T db pg_dump -U lmu -d lmu --no-owner > "$RAW" || fail "pg_dump a échoué"
# Dernière ligne écrite par pg_dump : absente d'un dump coupé en route.
tail -c 1000 "$RAW" | grep -q 'PostgreSQL database dump complete' || fail "dump vide ou incomplet"
gzip -9 < "$RAW" > "$TMP" || fail "compression impossible (disque plein ?)"
gzip -t "$TMP" || fail "archive corrompue"
if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  age -r "$BACKUP_AGE_RECIPIENT" -o "$TMP.age" "$TMP" || fail "chiffrement age impossible"
  OUT="$OUT.age"
  mv "$TMP.age" "$OUT" || fail "écriture de $OUT impossible"
else
  mv "$TMP" "$OUT" || fail "écriture de $OUT impossible"
fi
find "$DEST" -name 'lmu-*.sql.gz*' -mtime +"$KEEP" -delete
echo "$OUT"

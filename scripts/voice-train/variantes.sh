#!/usr/bin/env bash
# Page d'écoute des réglages de lecture Piper : la phrase 01 de chaque voix exportée, un
# réglage changé à la fois (vitesse, pause entre phrases, expressivité, rythme).
# Résultat : voice-train/out/variantes.html (config « mockups », port 5180).
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/variantes.sh
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie/voice-train/out" || exit 1
PY=/home/cris/piper-train/venv/bin/python
# réglage | valeur affichée | option Piper ; les autres restent à leur valeur par défaut
VARIANTS=(
  "vitesse|×0,9|--length-scale 1.111"
  "vitesse|×1 (actuel)|--length-scale 1.0"
  "vitesse|×1,15|--length-scale 0.870"
  "pause|0 s (actuel)|--sentence-silence 0"
  "pause|0,3 s|--sentence-silence 0.3"
  "pause|0,6 s|--sentence-silence 0.6"
  "expressivité|basse 0,4|--noise-scale 0.4"
  "expressivité|0,667 (actuel)|--noise-scale 0.667"
  "expressivité|haute 0,9|--noise-scale 0.9"
  "rythme|régulier 0,5|--noise-w 0.5"
  "rythme|0,8 (actuel)|--noise-w 0.8"
  "rythme|libre 1,1|--noise-w 1.1"
)
for txt in tests/*.txt; do
  NAME=$(basename "$txt" .txt)
  [ -f "$NAME.onnx" ] || continue
  TEXT=$(head -1 "$txt" | cut -d"|" -f2-)
  mkdir -p "tests/variantes/$NAME"
  i=0
  for v in "${VARIANTS[@]}"; do
    IFS="|" read -r _ _ OPT <<<"$v"
    i=$((i + 1))
    # shellcheck disable=SC2086
    echo "$TEXT" | "$PY" -m piper -m "$NAME.onnx" $OPT -f "tests/variantes/$NAME/$i.wav" 2>/dev/null || echo "échec $NAME $i"
  done
  echo "== $(date +%T) $NAME : variantes générées"
done
printf '%s\n' "${VARIANTS[@]}" > tests/variantes/liste.txt
"$PY" - <<'EOF'
import html, os
langs = {"fr_FR-derek": "Français", "pt_BR-felipe": "Brésilien", "en_US-derek": "Anglais",
         "de_DE-derek": "Allemand", "es_ES-derek": "Espagnol", "it_IT-derek": "Italien",
         "pt_PT-derek": "Portugais (Portugal)"}
variants = [l.rstrip("\n").split("|") for l in open("tests/variantes/liste.txt", encoding="utf-8")]
groups = []
for i, (g, label, _) in enumerate(variants, 1):
    if not groups or groups[-1][0] != g:
        groups.append((g, []))
    groups[-1][1].append((i, label))
out = ['<!DOCTYPE html><meta charset="utf-8"><title>Réglages de lecture</title>'
       '<style>body{font:15px system-ui;margin:24px;max-width:1200px}td,th{padding:4px 8px;'
       'border-bottom:1px solid #ddd;text-align:left}audio{height:30px;width:190px}'
       'small{color:#666}</style>'
       '<p>Un seul réglage change par ligne ; les autres restent à leur valeur actuelle.</p>']
for name, lang in langs.items():
    d = f"tests/variantes/{name}"
    if not os.path.isdir(d):
        continue
    text = open(f"tests/{name}.txt", encoding="utf-8").readline().split("|", 1)[1].strip()
    out.append(f"<h2>{lang} <small>({name})</small></h2><p><i>{html.escape(text)}</i></p><table>")
    for g, items in groups:
        out.append(f"<tr><th>{g}</th>" + "".join(
            f'<td>{html.escape(label)}<br><audio controls preload="none" src="{d}/{i}.wav"></audio></td>'
            for i, label in items) + "</tr>")
    out.append("</table>")
open("variantes.html", "w", encoding="utf-8").write("\n".join(out))
print("== page prête : voice-train/out/variantes.html")
EOF

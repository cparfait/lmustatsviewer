#!/usr/bin/env bash
# Après la file (queue-all.sh) : dix phrases d'ingénieur par voix exportée, et une page
# d'écoute voice-train/out/ecoute.html (servie par la config « mockups », port 5180).
# Lancer : wsl.exe -d Ubuntu -e bash scripts/voice-train/ecoute-tout.sh
cd "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie/voice-train/out" || exit 1
PY=/home/cris/piper-train/venv/bin/python
while pgrep -f "bash scripts/voice-train/queue-all" >/dev/null; do sleep 120; done
for txt in tests/*.txt; do
  NAME=$(basename "$txt" .txt)
  [ -f "$NAME.onnx" ] || { echo "== $NAME : pas d'export, ignoré"; continue; }
  mkdir -p "tests/$NAME"
  while IFS="|" read -r n t; do
    echo "$t" | "$PY" -m piper -m "$NAME.onnx" -f "tests/$NAME/$n.wav" 2>/dev/null || echo "échec $NAME $n"
  done < "$txt"
  echo "== $(date +%T) $NAME : phrases générées"
done
"$PY" - <<'EOF'
import glob, html, os
langs = {"fr_FR-derek": "Français", "pt_BR-felipe": "Brésilien", "en_US-derek": "Anglais",
         "de_DE-derek": "Allemand", "es_ES-derek": "Espagnol", "it_IT-derek": "Italien",
         "pt_PT-derek": "Portugais (Portugal)"}
parts = ['<!DOCTYPE html><meta charset="utf-8"><title>Écoute des voix</title>'
         '<style>body{font:15px system-ui;margin:24px;max-width:1100px}td{padding:4px 8px;'
         'border-bottom:1px solid #ddd}th{text-align:left;padding:4px 8px}audio{height:32px}</style>']
extra = {"pt_BR-felipe": ("Époque 693", "tests-pt_BR/ancien-e693"),
         "en_US-derek": ("Époque 28", "tests-en_US/epoque-28")}
for name, label in langs.items():
    if not os.path.isdir(f"tests/{name}"):
        continue
    cols = [("Version finale", f"tests/{name}")] + ([extra[name]] if name in extra else [])
    parts.append(f"<h2>{label} ({name})</h2><table><tr><th>Phrase</th>"
                 + "".join(f"<th>{c}</th>" for c, _ in cols) + "</tr>")
    for line in open(f"tests/{name}.txt", encoding="utf-8"):
        n, t = line.rstrip("\n").split("|", 1)
        parts.append("<tr><td>" + html.escape(t) + "</td>" + "".join(
            f'<td><audio controls preload="none" src="{d}/{n}.wav"></audio></td>' for _, d in cols) + "</tr>")
    parts.append("</table>")
open("ecoute.html", "w", encoding="utf-8").write("\n".join(parts))
print("== page d'écoute prête : voice-train/out/ecoute.html")
EOF

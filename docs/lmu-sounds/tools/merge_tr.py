import json
out = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
free = {r["file"]: r["text"] for r in json.load(open(out + r"\transcripts-RaceDirector.json", encoding="utf-8"))}
grm = {r["file"]: r["text"] for r in json.load(open(out + r"\transcripts-engineer.json", encoding="utf-8"))}
merged = []
for f in sorted(free):
    txt = free[f]
    if f.startswith("engineer_") and f in grm:
        g = grm[f].strip()
        if g and g != "—" and "erreur" not in g and "ignoré" not in g:
            txt = g
    merged.append({"file": f, "text": txt})
json.dump(merged, open(out + r"\transcripts-RaceDirector.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
with open(out + r"\transcripts-RaceDirector.md", "w", encoding="utf-8") as fh:
    fh.write("| clip | texte prononcé (transcription Vosk hors ligne) |\n|---|---|\n")
    for r in merged:
        fh.write("| `%s` | %s |\n" % (r["file"], r["text"] or "—"))
print("merged", len(merged))

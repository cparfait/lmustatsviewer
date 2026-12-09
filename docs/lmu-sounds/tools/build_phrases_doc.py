import json, os, wave, struct, io, collections

RD = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\RaceDirector"
DOC = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds"

# ---------- durations ----------
def dur(p):
    try:
        with wave.open(p) as w:
            return w.getnframes() / float(w.getframerate()), w.getnchannels(), w.getsampwidth()*8, w.getframerate()
    except Exception:
        return None

wavs = sorted(f for f in os.listdir(RD) if f.lower().endswith('.wav'))
engineer = [f for f in wavs if f.startswith('engineer_')]
rd_moments = [f for f in wavs if not f.startswith('engineer_') and not f.startswith('numbers_') and not f.startswith('Reason_') and not f.startswith('0_')]
classes = [f for f in wavs if f.startswith('0_')]
numbers = [f for f in wavs if f.startswith('numbers_')]
reasons = [f for f in wavs if f.startswith('Reason_')]

def info(f):
    d = dur(os.path.join(RD, f))
    return d

sample = engineer[0]
print("sample engineer wav:", sample, info(sample))
print("counts: total", len(wavs), "engineer", len(engineer), "moments", len(rd_moments), "classes", len(classes), "numbers", len(numbers), "reasons", len(reasons))

# ---------- commentary.json events ----------
raw = open(os.path.join(RD, "Commentary.json"), "r", encoding="utf-8", errors="replace").read()
try:
    data = json.loads(raw)
    print("json parsed ok, events:", len(data))
except Exception as ex:
    print("json parse error:", ex)
    # attempt to salvage: trim to last complete object? just report
    data = None

lines = []
if data:
    for name, ev in data.items():
        if not isinstance(ev, dict):
            continue
        ntype = ev.get("notificationType", "")
        notif = ev.get("notification")
        fl = ev.get("file")
        seq = ev.get("sequence")
        parts = []
        if fl: parts.append(fl)
        if seq:
            for s in seq:
                if not isinstance(s, dict): continue
                if "file" in s and (isinstance(s["file"], str)): parts.append(s["file"])
                elif "event" in s: parts.append("<" + str(s["event"]) + ">")
                elif "pause" in s: parts.append("<pause>")
                elif "switch" in s: parts.append("<switch>")
                elif "probability" in s and "file" in s: parts.append(s["file"])
        lines.append((name, ntype, notif, parts))

print("\n--- events (spotter = raceEngineer, director = raceDirector) ---")
for name, ntype, notif, parts in lines:
    print(f"{ntype:14} | {name:32} | {(notif or '')[:90]!r} | {','.join(parts)[:100]}")

# ---------- write markdown summary ----------
import datetime
md = []
md.append("# Phrases du spotter et moments — extrait de `Core/RaceDirector/RaceDirector.mas` (LMU v1.5)\n")
md.append("Extraction vérifiée le 2026-12-08 depuis la copie locale du jeu. 149 fichiers extraits (WAV réels), "
          "plus `Commentary.json` qui décrit les moments.\n")
md.append("## 1. Phrases du spotter/ingénieur (`engineer_*`)\n")
md.append(f"{len(engineer)} clips, tous extraits en WAV.\n")
md.append("| Fichier | Durée (s) | Sens |")
md.append("|---|---|---|")
senses = {
 "engineer_clear.wav": "« Libre » (personne autour)",
 "engineer_clear_inside.wav": "« Libre à l'intérieur »",
 "engineer_clear_outside.wav": "« Libre à l'extérieur »",
 "engineer_car_inside.wav": "« Voiture à l'intérieur »",
 "engineer_car_outside.wav": "« Voiture à l'extérieur »",
 "engineer_cars_3_wide_in.wav": "« Trois de front » (côté intérieur)",
 "engineer_cars_3_wide_mid.wav": "« Trois de front » (au milieu)",
 "engineer_cars_3_wide_out.wav": "« Trois de front » (côté extérieur)",
 "engineer_lap_time.wav": "Annonce de chrono (variante A)",
 "engineer_lap_time_2a.wav": "Annonce de chrono (variante B)",
 "engineer_lap_time_2b.wav": "Annonce de chrono (variante C)",
 "engineer_point.wav": "« virgule » (pour les chronos)",
}
for f in engineer:
    d = info(f)
    dd = f"{d[0]:.2f}" if d else "?"
    md.append(f"| `{f}` | {dd} | {senses.get(f,'chiffre (décomposition du nombre)')} |")
md.append("")
md.append("## 2. Autres briques vocales\n")
md.append(f"- **Chiffres** (`numbers_*.WAV`, `engineer_numbers_*.wav`) : {len(numbers)+len([f for f in engineer if 'numbers' in f])} clips (0-19, dizaines, centaines, « and »).")
md.append(f"- **Classes de voiture** (`0_*.WAV`) : {len(classes)} clips — {', '.join(sorted(classes))}.")
md.append(f"- **Raisons de pénalité** (`Reason_*.WAV`) : {len(reasons)} clips.")
md.append("")
md.append("## 3. Moments (événements → fichiers joués), d'après `Commentary.json`\n")
md.append("| Événement du jeu | Type | Fichiers joués | Texte de notification |")
md.append("|---|---|---|---|")
for name, ntype, notif, parts in lines:
    md.append(f"| `{name}` | {ntype} | {', '.join('`'+p+'`' for p in parts) if parts else '—'} | {(notif or '').replace('|','/')[:120]} |")
md.append("")
md.append("## 4. Clips « moments » (directeur de course)\n")
for f in sorted(rd_moments):
    d = info(f)
    md.append(f"- `{f}` — {d[0]:.2f}s" if d else f"- `{f}`")

out = os.path.join(DOC, "PHRASES-ET-MOMENTS.md")
open(out, "w", encoding="utf-8").write("\n".join(md))
print("\nwrote", out)

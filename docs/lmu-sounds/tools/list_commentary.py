import os, wave, collections

D = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\legacy_commentary"
files = sorted(f for f in os.listdir(D) if f.lower().endswith('.wav'))
print("count:", len(files))

def info(p):
    try:
        with wave.open(p) as w:
            return w.getnframes() / float(w.getframerate()), w.getnchannels(), w.getsampwidth() * 8, w.getframerate()
    except Exception:
        return None

rows = []
for f in files:
    d = info(os.path.join(D, f))
    rows.append((f, d))

tot = sum(r[1][0] for r in rows if r[1])
print("total duration: %.1f s" % tot)
for f, d in rows:
    print(f"{f:34} {d[0]:7.2f}s {d[1]}ch {d[2]}bit {d[3]}Hz" if d else f"{f:34} ?")

# groups
groups = collections.Counter()
for f, _ in rows:
    n = f.lower()
    if 'car' in n:
        groups['car/'] += 1
    elif 'number' in n or n[0].isdigit():
        groups['chiffres'] += 1
    else:
        groups['autres'] += 1
print("\ngroups:", dict(groups))

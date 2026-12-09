import collections, math

p = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas"
data = open(p, 'rb').read()
n = len(data)
print("size", n)

def ent(bs):
    c = collections.Counter(bs); m = len(bs)
    return -sum(v/m*math.log2(v/m) for v in c.values())

chunk = 1 << 16
vals = []
for i in range(0, n, chunk):
    vals.append(ent(data[i:i+chunk]))
print("entropy chunks=%d min=%.3f max=%.3f mean=%.3f" % (len(vals), min(vals), max(vals), sum(vals)/len(vals)))
print("entropy profile (every 64th chunk):")
print(" ".join("%.2f" % v for v in vals[::64]))
print()

for k in [b'RIFF', b'OggS', b'MAS2', b'MAS3', b'MAS4', b'MAS ', b'\x1f\x8b', b'PK\x03\x04']:
    pos = data.find(k); hits = []
    while pos != -1 and len(hits) < 8:
        hits.append(pos); pos = data.find(k, pos+1)
    print(k, "->", hits)

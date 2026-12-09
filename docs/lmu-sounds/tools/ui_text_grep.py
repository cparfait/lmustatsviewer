import zipfile, re, sys

z = zipfile.ZipFile(r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Bin\UI.zip")
names = z.namelist()

TEXT_EXT = ('.js', '.json', '.html', '.htm', '.css', '.xml', '.txt', '.md', '.map', '.php', '.ini', '.svg')
cand = [n for n in names if n.lower().endswith(TEXT_EXT)]
print("text entries:", len(cand))

pat = re.compile(r'(?i)(spotter|race\s*director|racedirector|race control|racecontrol|engineer|radio|commentary)')
norm = lambda s: re.sub(r'\s+', ' ', s)

hits = {}
for n in cand:
    try:
        raw = z.read(n)
    except Exception as e:
        continue
    if raw[:2] == b'\x1f\x8b':
        import gzip; raw = gzip.decompress(raw)
    try:
        t = raw.decode('utf-8', 'ignore')
    except Exception:
        continue
    for m in pat.finditer(t):
        s = max(0, m.start()-120); e = min(len(t), m.end()+160)
        ctx = norm(t[s:e])
        hits.setdefault(n, []).append(ctx)

print("files with hits:", len(hits))
for n, lst in list(hits.items())[:40]:
    print("=" * 100)
    print(n, f"({len(lst)} hits)")
    seen = set()
    for c in lst:
        if c in seen: continue
        seen.add(c)
        print("  …", c[:280])
        if len(seen) >= 6: break

import struct, sys, os, re

OUT = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"

def parse(hdrpath, base_off=0x7C):
    hdr = open(hdrpath, 'rb').read()
    dummy, = struct.unpack_from('<I', hdr, 0)
    files, = struct.unpack_from('<Q', hdr, 4)
    pos = 12
    entries = []
    for i in range(files):
        if pos + 4 + 228 + 24 > len(hdr):
            print("  !! trunc at entry", i); break
        flags, = struct.unpack_from('<I', hdr, pos); pos += 4
        nf = hdr[pos:pos+228]; pos += 228
        off, = struct.unpack_from('<Q', hdr, pos); pos += 8
        size, = struct.unpack_from('<Q', hdr, pos); pos += 8
        zsize, = struct.unpack_from('<Q', hdr, pos); pos += 8
        name = nf.split(b'\x00', 1)[0].decode('latin1', 'replace')
        entries.append((i, flags, name, off, size, zsize))
    return entries

for fn in ['Default.mas', 'Ambient.mas', 'Secondary.mas', 'RaceDirector.mas', 'TMTires.mas']:
    p = os.path.join(OUT, fn + '.headerdec.bin')
    if not os.path.exists(p):
        print(fn, "missing"); continue
    e = parse(p)
    print("=" * 30, fn, "entries:", len(e))
    names = [x[2] for x in e]
    print("first 25:", names[:25])
    # categorise
    for kw in ['spot', 'voice', 'radio', 'comment', 'announc', 'director', 'engineer', 'crowd', 'speech', 'line']:
        hits = [n for n in names if kw in n.lower()]
        if hits:
            print(f"  [{kw}] {len(hits)} ex: {hits[:8]}")
    # extension tally
    from collections import Counter
    c = Counter(os.path.splitext(n)[1].lower() for n in names)
    print("  ext:", dict(c))

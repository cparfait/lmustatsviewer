import re, sys

exe = r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Le Mans Ultimate.exe"
data = open(exe, 'rb').read()

# 1) raw magic bytes
for name, seq in [
    ('magic-A', bytes.fromhex('6D 31 1F 21 5F 1F 3F 45')),
    ('magic-B', bytes.fromhex('CE FE F7 CB CA CA 28 1F')),
    ('MAS2', b'MAS2'), ('MAS3', b'MAS3'),
]:
    hits = [m.start() for m in re.finditer(re.escape(seq), data)]
    print(f"{name}: {len(hits)} hits {hits[:8]}")

# 2) targeted strings
strings = re.findall(rb'[\x20-\x7E]{6,}', data)
tok = re.compile(rb'(?i)(moddev|modding|unpack|masencrypt|masdecrypt|masfile|\.mft|\bmas encryption|key length|invalid mas|bad mas|mas header|content encryption|crypto key|cryptokey|decryption key|remote key|license key|\.rfcmp)')
seen = set()
for s in strings:
    if tok.search(s):
        t = s.decode('latin1')
        if t not in seen:
            seen.add(t)
            print(repr(t))
print("total strings", len(strings), "matches", len(seen))

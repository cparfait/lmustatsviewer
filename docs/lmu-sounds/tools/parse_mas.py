import struct, sys, zlib, json, os, re

MOD = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.mas.headerdec.bin"
mas = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas"
raw = open(mas, 'rb').read()
hdr = open(MOD, 'rb').read()
BASE_OFF = 0x7C

dummy, = struct.unpack_from('<I', hdr, 0)
files, = struct.unpack_from('<Q', hdr, 4)
print("hdr size", len(hdr), "dummy", dummy, "files", files)

pos = 12
entries = []
for i in range(files):
    flags, = struct.unpack_from('<I', hdr, pos); pos += 4
    namefield = hdr[pos:pos+228]; pos += 228
    off, = struct.unpack_from('<Q', hdr, pos); pos += 8
    size, = struct.unpack_from('<Q', hdr, pos); pos += 8
    zsize, = struct.unpack_from('<Q', hdr, pos); pos += 8
    n = namefield.split(b'\x00', 1)[0].decode('latin1', 'replace')
    entries.append((i, flags, n, off, size, zsize))
print("parsed", len(entries), "entries; pos", pos)

def show(e):
    i, flags, n, off, size, zsize = e
    print(f"{i:04d} flags=0x{flags:05x} off=0x{off:x} size={size:>12} zsize={zsize:>12}  {n}")

for e in entries[:20]:
    show(e)

# write names
with open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.mas.names.txt", 'w', encoding='utf-8') as f:
    for e in entries:
        f.write(f"{e[0]:04d}\t0x{e[1]:05x}\t{e[2]}\t{e[3]}\t{e[4]}\t{e[5]}\n")

# try zlib decompress a few entries (test if data is plain zlib or encrypted)
def try_decompress(e):
    i, flags, n, off, size, zsize = e
    if zsize == 0 or size == 0:
        return None
    start = BASE_OFF + off
    blob = raw[start:start+zsize]
    for wbits in (15, -15, 31, 47):
        try:
            d = zlib.decompress(blob, wbits)
            if len(d) >= max(1, size):
                return (wbits, len(d))
        except Exception:
            pass
    return None

ok = 0
for e in entries[:60]:
    r = try_decompress(e)
    i, flags, n, off, size, zsize = e
    if r:
        ok += 1
        print(f"zlib OK  {n}: wbits={r[0]} n={r[1]} (expect {size})")
    else:
        print(f"no zlib  {n}: size={size} zsize={zsize} first={raw[BASE_OFF+off:BASE_OFF+off+8].hex()}")
print("decompressed", ok, "/", min(60, len(entries)))

import importlib.util, os, struct, sys

exe = r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Le Mans Ultimate.exe"

for m in ['pefile','capstone','lief','Crypto','pycryptodome','unicorn']:
    print("mod", m, 'OK' if importlib.util.find_spec(m) else 'absent')

data = open(exe, 'rb').read()
print("size", len(data))

# --- minimal PE import directory walk ---
e_lfanew = struct.unpack_from('<I', data, 0x3C)[0]
pe = data[e_lfanew:]
if pe[:4] != b'PE\x00\x00':
    print("not PE"); sys.exit()
machine = struct.unpack_from('<H', pe, 4)[0]
opt_off = e_lfanew + 4 + 20
magic = struct.unpack_from('<H', data, opt_off)[0]
is64 = magic == 0x20b
print("machine %x pe32+ %s" % (machine, is64))
dd_off = opt_off + (112 if is64 else 96)
imp_rva, imp_size = struct.unpack_from('<II', data, dd_off + 8*1)  # data dir 1 = import
sec_cnt = struct.unpack_from('<H', data, e_lfanew + 4 + 2)[0]
opt_size = struct.unpack_from('<H', data, e_lfanew + 4 + 16)[0]
sec_off = opt_off + opt_size

def rva2off(rva):
    for i in range(sec_cnt):
        o = sec_off + 40*i
        vsize, vaddr, rsize, roff = struct.unpack_from('<IIII', data, o + 8)
        if vaddr <= rva < vaddr + max(vsize, rsize):
            return rva - vaddr + roff
    return None

def read_cstr(off):
    end = data.find(b'\x00', off)
    return data[off:end].decode('latin1')

print("\nimports:")
off = rva2off(imp_rva)
seen = set()
while off:
    ilt_rva, tds, fc, name_rva, iat_rva = struct.unpack_from('<IIIII', data, off)
    if name_rva == 0:
        break
    dll = read_cstr(rva2off(name_rva))
    seen.add(dll)
    off += 20
print(sorted(seen))

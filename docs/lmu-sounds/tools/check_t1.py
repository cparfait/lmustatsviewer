import os, struct, math, collections
out=r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
t1=open(out+r"\t1.bin","rb").read()
mas=open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas","rb").read()
hdr=open(out+r"\Default.mas.headerdec.bin","rb").read()
print("t1 header head:", t1[:16].hex(), " header file head:", mas[0x7C:0x7C+16].hex())
print("t1 == decrypted header? ", t1[:len(hdr)] == hdr)
def ent(b):
    c=collections.Counter(b); n=len(b)
    return -sum(v/n*math.log2(v/n) for v in c.values())
# entry0 blob stats in raw mas
files=struct.unpack_from('<I',hdr,4)[0]
po=12
for e in range(4):
    flags,=struct.unpack_from('<I',hdr,po); po+=4
    nf=hdr[po:po+228]; po+=228
    off,size,zsize=struct.unpack_from('<QQQ',hdr,po); po+=24
    name=nf.split(b'\0')[0].decode('latin1')
    blob=mas[0x7C+len(hdr)+off:0x7C+len(hdr)+off+zsize]
    print(name, "zsize",zsize, "entropy %.3f"%ent(blob), "first", blob[:8].hex())

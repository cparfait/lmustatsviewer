import zlib, struct
hdr=open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.mas.headerdec.bin","rb").read()
files=struct.unpack_from('<I',hdr,4)[0]
po=12; ents=[]
for e in range(files):
    flags,=struct.unpack_from('<I',hdr,po); po+=4
    nf=hdr[po:po+228]; po+=228
    off,size,zsize=struct.unpack_from('<QQQ',hdr,po); po+=24
    ents.append((nf.split(b'\0')[0].decode('latin1'), off, size, zsize))
hdrSize=struct.unpack_from('<I', hdr,0)  # dummy
for t in ('t1','t2','Default.data.whole'):
    p=r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\%s.bin"%t
    try: dec=open(p,'rb').read()
    except Exception as ex: print(t,"missing"); continue
    # offsets: for t1/t2 region starts at 0x7C so entry abs-off in region = dataStart-0x7C + off ; for whole it starts at dataStart => off
    base = (0x10D0C) if t in ('t1','t2') else 0
    ok=0
    for name,off,size,zsize in ents[:30]:
        blob=dec[base+off: base+off+zsize]
        for wb in (15,-15,31):
            try:
                d=zlib.decompress(blob,wb)
                if len(d)==size: ok+=1; break
            except Exception: pass
    print(t, "zlib ok", ok, "/30", "head0", dec[base:base+4].hex())

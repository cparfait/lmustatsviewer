import zlib, struct
mas_path=r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas"
hdr=open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.mas.headerdec.bin","rb").read()
dec=open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.data.whole.bin","rb").read()
files=struct.unpack_from('<I',hdr,4)[0]
pos=12; ok=0
for e in range(files):
    flags,=struct.unpack_from('<I',hdr,pos); pos+=4
    nf=hdr[pos:pos+228]; pos+=228
    off,size,zsize=struct.unpack_from('<QQQ',hdr,pos); pos+=24
    name=nf.split(b'\0')[0].decode('latin1')
    blob=dec[off:off+zsize]
    got=None
    for wb in (15,-15,31):
        try:
            d=zlib.decompress(blob,wb)
            if len(d)==size: got=(wb,d); break
        except Exception: pass
    if got:
        ok+=1
        if ok<=8: print("OK", name, "wbits",got[0],"len",len(got[1]),"head",got[1][:12])
    else:
        if e<8: print("no", name, "head", blob[:6].hex())
print("total ok", ok, "/", files)

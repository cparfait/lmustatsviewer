import zlib
mas = open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas", "rb").read()
hdr = open(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\Default.mas.headerdec.bin","rb").read()
BASE=0x7C; dataStart = BASE + len(hdr)
import struct
pos=12; files=struct.unpack_from('<I',hdr,4)[0]
for e in range(3):
    flags,=struct.unpack_from('<I',hdr,pos); pos+=4
    nf=hdr[pos:pos+228]; pos+=228
    off,size,zsize=struct.unpack_from('<QQQ',hdr,pos); pos+=24
    name=nf.split(b'\0')[0].decode('latin1')
    raw = mas[dataStart+off: dataStart+off+zsize]
    print(name, "raw head:", raw[:6].hex())
    for wb in (15,-15,31):
        try:
            d=zlib.decompress(raw, wb)
            print("   zlib OK wbits",wb,"len",len(d),"expect",size)
            break
        except Exception as ex:
            pass
    else:
        print("   no zlib")

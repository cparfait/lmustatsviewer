import pefile
d = pefile.PE(r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\dl\rfactor2dec\rfactor2dec.dll")
print("machine", hex(d.FILE_HEADER.Machine), "bits", 64 if d.FILE_HEADER.Machine == 0x8664 else 32)
if hasattr(d, 'DIRECTORY_ENTRY_EXPORT'):
    for e in d.DIRECTORY_ENTRY_EXPORT.symbols:
        print(hex(e.address) if e.address else None, e.name)

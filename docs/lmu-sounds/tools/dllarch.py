import pefile
d = pefile.PE(r"C:\tmp\__DEV__\_LMU_V3 - Copie\src-tauri\resources\stt\lib\libvosk.dll")
print("machine", hex(d.FILE_HEADER.Machine))

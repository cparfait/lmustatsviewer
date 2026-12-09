import json,os,re
RD=r"out/toolcheck/RaceDirector"
txt=open(r"out/RaceDirector/Commentary.json","r",encoding="utf-8-sig").read()
refs=set(os.path.basename(m.group(0)).lower() for m in re.finditer(r"[A-Za-z0-9_\-\./\\]+\.(?:wav|WAV)", txt))
have=sorted(f for f in os.listdir(RD) if f.lower().endswith(".wav"))
orph=[f for f in have if f.lower() not in refs]
print("orphans:",len(orph))
for f in orph: print("  ",f)

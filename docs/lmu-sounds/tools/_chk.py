import json,os,re
RD=r"out/toolcheck/RaceDirector"
txt=open(r"out/RaceDirector/Commentary.json","r",encoding="utf-8-sig").read()
refs=set(m.group(0) for m in re.finditer(r"[A-Za-z0-9_\-\./\\]+\.(?:wav|WAV)", txt))
have=set(f.lower() for f in os.listdir(RD))
miss=sorted(r for r in refs if os.path.basename(r).lower() not in have)
print("distinct .wav refs in json:",len(refs))
print("on disk:",len([f for f in have if f.endswith(".wav")]))
print("missing:",len(miss))
for m in miss: print("  ",m)
print("json events:",len(json.loads(txt)))

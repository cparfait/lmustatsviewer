import json,re,io,os
t=io.open("out/RaceDirector/Commentary.json",encoding="utf-8-sig").read()
r=sorted(set(os.path.basename(m.group(0)) for m in re.finditer(r"[A-Za-z0-9_\-\./\\]+\.(?:wav|WAV)",t)))
print(len(r)); print("\n".join(r))

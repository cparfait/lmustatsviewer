import os, shutil
RD = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\RaceDirector"
ENG = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out\engineer_only"
os.makedirs(ENG, exist_ok=True)
n = 0
for f in os.listdir(RD):
    if f.startswith('engineer_') and f.lower().endswith('.wav'):
        shutil.copyfile(os.path.join(RD, f), os.path.join(ENG, f)); n += 1
print("copied", n)

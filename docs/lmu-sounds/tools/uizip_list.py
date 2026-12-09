import zipfile, re, sys

zip_path = r"D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Bin\UI.zip"
z = zipfile.ZipFile(zip_path)
names = z.namelist()
print("entries:", len(names))

hits = [n for n in names if re.search(r'(?i)spot|radi|comment|engineer|voice', n)]
print("name hits:", len(hits))
for h in hits[:60]:
    print("  ", h)

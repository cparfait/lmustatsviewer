import io
p = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\PHRASES-ET-MOMENTS.md"
t = open(p, encoding="utf-8").read()
n = t.count("â€¦")
t = t.replace("â€¦", "…")
open(p, "w", encoding="utf-8").write(t)
print("fixed", n)

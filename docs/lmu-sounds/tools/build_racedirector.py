import json, os, sys, wave

OUT = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
DOC = r"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds"
RD = os.path.join(OUT, "RaceDirector")

sys.path.insert(0, os.path.join(DOC, "tools"))
import transcribe_vosk as T  # pour le parseur WAV float de secours

def dur(path):
    try:
        with wave.open(path) as w:
            return w.getnframes() / float(w.getframerate()), w.getnchannels(), w.getsampwidth() * 8, w.getframerate()
    except Exception:
        raw, rate = T._manual_wav(path)
        if raw is None or not rate:
            return None
        return len(raw) / 2.0 / rate, 1, 16, rate

def fmt_sec(s):
    return "—" if s is None else "%.2f s" % s

# --- inventaire depuis entries.txt (tool) ---
ent_file = os.path.join(OUT, "toolcheck", "RaceDirector", "entries.txt")
entries = {}
if os.path.exists(ent_file):
    for line in open(ent_file, encoding="utf-8"):
        p = line.rstrip("\n").split("\t")
        if len(p) >= 5:
            entries[p[0]] = {"flags": p[1], "off": int(p[2]), "size": int(p[3]), "zsize": int(p[4])}

tr = {r["file"]: r["text"] for r in json.load(open(os.path.join(OUT, "transcripts-RaceDirector.json"), encoding="utf-8"))}

inventory = []
for f in sorted(os.listdir(RD)):
    if not f.lower().endswith(".wav"):
        continue
    d = dur(os.path.join(RD, f))
    e = entries.get(f, {})
    inventory.append({
        "file": f,
        "size": e.get("size"),
        "zsize": e.get("zsize"),
        "flags": e.get("flags"),
        "duration_s": None if not d else round(d[0], 3),
        "rate": None if not d else d[3],
        "channels": None if not d else d[1],
        "bits": None if not d else d[2],
        "text": tr.get(f, ""),
    })
json.dump(inventory, open(os.path.join(DOC, "RaceDirector.inventory.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# --- événements Commentaire ---
raw = open(os.path.join(RD, "Commentary.json"), encoding="utf-8", errors="replace").read()
events = json.loads(raw)

def render_item(it, depth=0):
    if isinstance(it, str):
        return it
    if not isinstance(it, dict):
        return str(it)
    out = []
    if "file" in it:
        out.append(str(it["file"]))
    if "event" in it:
        out.append("<%s>" % it["event"])
    if "pause" in it:
        out.append("<pause %s>" % it["pause"])
    if "stops" in it:
        out.append("stop:%s" % it["stops"])
    if "probability" in it and "file" in it:
        out.append("%s%%" % int(float(it["probability"]) * 100))
    if "switch" in it:
        sw = it["switch"]
        cases = sw.get("cases", [])
        bits = []
        for c in cases:
            rng = c.get("range")
            val = c.get("value")
            cond = ("%s" % (rng,)) if rng else ("%s" % (val,))
            if "file" in c:
                bits.append("%s→%s" % (cond, c["file"]))
            elif "event" in c:
                bits.append("%s→<%s>" % (cond, c["event"]))
            elif "sequence" in c:
                subs = " ".join(render_item(x) for x in c["sequence"])
                bits.append("%s→[%s]" % (cond, subs))
            elif "switch" in c:
                bits.append("%s⇒" % cond)
        var = sw.get("var", "")
        out.append("switch(%s){%s}" % (var, ", ".join(bits)))
    if "sequence" in it and not it.get("switch"):
        out.append(" ".join(render_item(x) for x in it["sequence"]))
    return " ".join(out) if out else "{...}"

def short(v):
    if isinstance(v, dict):
        return "{" + ", ".join("%s:[%s]" % (k, ",".join(map(str, x))) if isinstance(x, list)
                               else "%s:%s" % (k, x) for k, x in v.items()) + "}"
    if isinstance(v, list):
        return "[" + ",".join(map(str, v)) + "]"
    return str(v)


def cut(s, n=170):
    if len(s) <= n:
        return s
    head = s[:n]
    for sep in ("; ", ", ", " "):
        i = head.rfind(sep)
        if i > n // 2:
            return head[:i] + "…"
    return head + "…"


def props(ev):
    keep = [(k, ev[k]) for k in ("notificationType", "notification", "detail", "spacing", "priority", "probability",
                                 "ttl", "timeout", "break", "volume", "random", "session", "input1",
                                 "audioVerbosity", "notificationVerbosity") if k in ev]
    return "; ".join("%s=%s" % (k, short(v)) for k, v in keep)

event_rows = []
for name, ev in events.items():
    if not isinstance(ev, dict):
        continue
    parts = []
    if "file" in ev:
        parts.append(str(ev["file"]))
    if "sequence" in ev and isinstance(ev["sequence"], list):
        parts.append(" ".join(render_item(x) for x in ev["sequence"]))
    if "switch" in ev:
        parts.append(render_item({"switch": ev["switch"]}))
    event_rows.append({"event": name, "type": ev.get("notificationType"), "props": props(ev),
                       "flow": parts, "notification": ev.get("notification"), "raw_keys": sorted(ev.keys())})
json.dump(event_rows, open(os.path.join(DOC, "RaceDirector.events.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# --- Markdown ---
total = sum(i["duration_s"] or 0 for i in inventory)
L = []
L.append("# RaceDirector.mas — contenu complet (LMU v1.5)")
L.append("")
L.append("Extrait de `Core\\RaceDirector\\RaceDirector.mas` (composant Studio 397 v1.0, 19 241 959 octets, "
         "format rF2 sans chiffrement par fichier → **149/149 entrées extraites**). "
         "149 entrées : **148 WAV** (8 kHz mono 16 bits pour la plupart, voix) + **`Commentary.json`** (les événements). "
         "Total voix : **%.1f s**." % total)
L.append("")
L.append("Fichiers : WAV extraits dans `tools/out/toolcheck/RaceDirector/`, JSON source dans `tools/out/RaceDirector/Commentary.json`.")
L.append("")
L.append("**Chiffrement** : l'**en-tête est chiffré** (comme tout MAS LMU/rF2 : magie `6D 31 1F 21 5F 1F 3F 45`, "
         "clés en 0x10/0x14, table des fichiers chiffrée à partir de 0x7C, taille d'en-tête en 0x78 → ici 38 156 o, "
         "données à 0x7C + 38 156 = 38 280) ; les **fichiers, non** : le digest de la table (0x38/0x3C) est égal à "
         "`sign(clé32, clé64)`, donc le moteur stocke de simples flux zlib. Vérifié : les 149 entrées se décompressent "
         "directement depuis l'archive (magie `78 DA`, tailles exactes) — contrairement à `Default.mas` "
         "(`sans-chiffrement-fichier=False`, octets `0E CE 89 F7…`, inflate impossible) et au pack legacy "
         "(`CommentaryEnglish-USA.mas`, chiffrement par fichier mais algorithme rF2 2008 résolu).")
L.append("")
L.append("## 1. Inventaire (nom · rôle · durée · texte prononcé)")
L.append("")
L.append("| fichier | durée | taille | texte prononcé |")
L.append("|---|---|---|---|")
for i in inventory:
    L.append("| `%s` | %s | %s | %s |" % (i["file"], fmt_sec(i["duration_s"]),
             ("%d o" % i["size"]) if i["size"] is not None else "—",
             (i["text"] or "—").replace("|", "/")))
L.append("")
L.append("## 2. Les événements de `Commentary.json`")
L.append("")
L.append("`notificationType` : **raceDirector** (directeur) ou **raceEngineer** (l'app « engineer » du jeu). "
         "`notification` = texte affiché ; la séquence liste ce qui est **prononcé** (fichiers) et les variables (`<event>`, `<pause>`, `switch`).")
L.append("")
L.append("| événement | type | propriétés | séquence / dit |")
L.append("|---|---|---|---|")
for r in event_rows:
    L.append("| `%s` | %s | %s | %s |" % (r["event"], r["type"] or "—",
             cut(r["props"] or "—", 190), cut(" ".join(r["flow"]) or "—", 220)))
L.append("")
L.append("## 3. Composition d'une annonce (mécanique)")
L.append("- **« Car N »** = `0_car.WAV` (« car ») + `numbers_*.WAV` (via `SayNumber`) + message ; "
         "`SayNumber` gère 0-999 : 0-19, dizaines (`numbers_20…90`), centaines (`numbers_100…900` + `_and`), `thousand`.")
L.append("- **Classe** = `SayVehClass` (valeur de classe → fichier) : 0→`0_hypercar`, **1→`todo.wav` (placeholder "
         "manquant)**, 2 et 3→`0_LMP2`, 4→`0_LMP3`, 5→`0_GTE`, 6→`0_LMGT3`, 7→`0_innovative_car`. "
         "`0_garage56.WAV` existe mais n'est mappé par aucun `switch`.")
L.append("- **Chronos** = `PlayerLaptime` → intro (`lap_time*`) + `LaptimeTenth`/`LaptimeHundredth` "
         "(minute/dizaine seconde + `point` + dixièmes/centièmes via `engineer_numbers_*`).")
L.append("- **Raisons de pénalité** = `SayPenaltyReason` → `Reason_1…12` (limites, procédure de départ, vitesse, "
         "contact, rejonction, énergie virtuelle, jaune, bleu, safety car, conduite dangereuse, unsafe release).")
L.append("- **Départ** : positions de grille (`8_grid_racestart`) → 30 s (`9`) → 10 s (`10`) → "
         "tour de formation (`11`,`12`) → vert (`13`).")
L.append("")
def collect_files(node, acc):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "file" and isinstance(v, str):
                acc.add(v)
            else:
                collect_files(v, acc)
    elif isinstance(node, list):
        for v in node:
            collect_files(v, acc)
    return acc

refs = collect_files(events, set())
have = {f.lower() for f in os.listdir(RD)}
missing = sorted(r for r in refs if os.path.basename(r).lower() not in have)
L.append("## 4. Événements sans fichier (texte HUD/serveur, pas de voix dans cette archive)")
L.append("")
noFile = [r for r in event_rows if not r["flow"] and not r["notification"]]
L.append("`" + "`, `".join(r["event"] for r in noFile) + "`" if noFile else "—")
L.append("")
L.append("## 5. Références de fichiers absentes de cette archive")
L.append("")
if missing:
    L.append("Le JSON cite des fichiers que l'archive ne contient pas — le moteur les cherche dans les autres archives "
             "(notamment le pack légacy) ou les ignore. Utile à connaître :")
    L.append("")
    for m in missing:
        L.append("- `%s`" % m)
else:
    L.append("— (toutes les références existent dans l'archive)")
L.append("")
refNames = {os.path.basename(r).lower() for r in refs}
orphans = sorted(f for f in os.listdir(RD) if f.lower().endswith(".wav") and f.lower() not in refNames)
L.append("## 6. Fichiers présents mais jamais cités par `Commentary.json`")
L.append("")
if orphans:
    L.append("%d WAV sont dans l'archive sans être référencés par le JSON : soit joués par du code natif du moteur, "
             "soit variantes/réserves. À vérifier au runtime (le JSON seul ne suffit pas à tout expliquer)." % len(orphans))
    L.append("")
    for f in orphans:
        L.append("- `%s`" % f)
else:
    L.append("— (tous les WAV sont référencés)")
L.append("")
open(os.path.join(DOC, "RACEDIRECTOR.md"), "w", encoding="utf-8").write("\n".join(L))
print("wrote RACEDIRECTOR.md, RaceDirector.inventory.json, RaceDirector.events.json")
print("inventory:", len(inventory), "events:", len(event_rows), "total s:", round(total, 1))

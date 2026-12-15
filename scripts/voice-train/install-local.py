"""Installe sur ce PC chaque voix Derek dès que son entraînement est exporté (D-58).

Surveille voice-train/out/ et copie chaque <nom>.onnx fini dans le dossier des voix de
l'app sous son nom du catalogue (`TTS_VOICES`, assets.rs), avec un .onnx.json nettoyé
comme au téléchargement (clés de phonèmes à plusieurs caractères retirées : l'ancien
piper.exe les refuse). Sert à essayer les voix avant leur mise en ligne ; les anciennes
copies « -essai » sont retirées.

    python scripts/voice-train/install-local.py          # surveille (toutes les 2 min)
    python scripts/voice-train/install-local.py --once   # un seul passage
    python scripts/voice-train/install-local.py --once de_DE-derek   # seulement cette voix

Sans nom, les 14 voix sont copiées : à éviter si l'app vient d'être installée à neuf pour un essai.
"""
import json, os, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "voice-train" / "out"
VOICES = Path(os.environ["APPDATA"]) / "com.cparfait.lmustatsviewer" / "tts" / "voices"
# Exports de la file (`queue-all.sh`) → libellé affiché.
NAMES = {
    "fr_FR-derek": "Derek",
    "pt_BR-felipe": "Felipe",
    "en_US-derek": "Derek",
    "de_DE-derek": "Derek",
    "es_ES-derek": "Derek",
    "it_IT-derek": "Derek",
    "pt_PT-derek": "Tiago",
    "fr_FR-nina": "Nina",
    "en_US-nina": "Nina",
    "es_ES-nina": "Nina",
    "de_DE-nina": "Nina",
    "it_IT-nina": "Nina",
    "pt_PT-nina": "Nina",
    "pt_BR-nina": "Nina",
}


def install(name: str, label: str) -> bool:
    src, src_json = OUT / f"{name}.onnx", OUT / f"{name}.onnx.json"
    if not (src.is_file() and src_json.is_file()):
        return False
    # Export fini : le .json est écrit après le .onnx, et plus rien ne bouge depuis 1 min.
    if src_json.stat().st_mtime < src.stat().st_mtime or time.time() - src_json.stat().st_mtime < 60:
        return False
    for old in (VOICES / f"{name}-essai.onnx", VOICES / f"{name}-essai.onnx.json"):
        old.unlink(missing_ok=True)
    dst = VOICES / f"{name}.onnx"
    if dst.is_file() and dst.stat().st_mtime >= src.stat().st_mtime:
        return False
    meta = json.loads(src_json.read_text(encoding="utf-8"))
    ids = meta["phoneme_id_map"]
    for k in [k for k in ids if len(k) > 1]:
        del ids[k]
    meta["dataset"] = label
    tmp = dst.with_suffix(".tmp")
    shutil.copy2(src, tmp)
    (VOICES / f"{name}.onnx.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, dst)
    print(time.strftime("%H:%M"), "installée :", dst.name, flush=True)
    return True


def main() -> None:
    once = "--once" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    if unknown := [a for a in only if a not in NAMES]:
        sys.exit(f"voix inconnue : {', '.join(unknown)}")
    names = {n: label for n, label in NAMES.items() if not only or n in only}
    print("Surveillance de", OUT, "→", VOICES, flush=True)
    while True:
        for name, label in names.items():
            install(name, label)
        if once or all((VOICES / f"{n}.onnx").is_file() for n in names):
            break
        time.sleep(120)
    print("Toutes les voix sont branchées." if not once else "Passage fait.", flush=True)


if __name__ == "__main__":
    main()

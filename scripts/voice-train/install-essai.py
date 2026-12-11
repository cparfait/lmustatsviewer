"""Branche dans l'app chaque voix Derek dès que son entraînement est exporté (essai, D-52).

Surveille voice-train/out/ et copie chaque <nom>.onnx fini dans le dossier des voix de
l'app sous le nom <nom>-essai.onnx, avec un .onnx.json nettoyé (clés de phonèmes à
plusieurs caractères retirées : l'ancien piper.exe les refuse). Le backend
(`tts.rs`, `trial_voice`) fait passer une voix « -essai » devant celle de sa langue.

    python scripts/voice-train/install-essai.py          # surveille (toutes les 2 min)
    python scripts/voice-train/install-essai.py --once   # un seul passage
"""
import json, os, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "voice-train" / "out"
VOICES = Path(os.environ["APPDATA"]) / "com.cparfait.lmustatsviewer" / "tts" / "voices"
# Exports de la file (`queue-all.sh`) → libellé affiché.
NAMES = {
    "fr_FR-derek": "Derek essai",
    "pt_BR-felipe": "Felipe essai",
    "en_US-derek": "Derek essai",
    "de_DE-derek": "Derek essai",
    "es_ES-derek": "Derek essai",
    "it_IT-derek": "Derek essai",
    "pt_PT-derek": "Tiago essai",
}


def install(name: str, label: str) -> bool:
    src, src_json = OUT / f"{name}.onnx", OUT / f"{name}.onnx.json"
    if not (src.is_file() and src_json.is_file()):
        return False
    # Export fini : le .json est écrit après le .onnx, et plus rien ne bouge depuis 1 min.
    if src_json.stat().st_mtime < src.stat().st_mtime or time.time() - src_json.stat().st_mtime < 60:
        return False
    dst = VOICES / f"{name}-essai.onnx"
    if dst.is_file() and dst.stat().st_mtime >= src.stat().st_mtime:
        return False
    meta = json.loads(src_json.read_text(encoding="utf-8"))
    ids = meta["phoneme_id_map"]
    for k in [k for k in ids if len(k) > 1]:
        del ids[k]
    meta["dataset"] = label
    tmp = dst.with_suffix(".tmp")
    shutil.copy2(src, tmp)
    (VOICES / f"{name}-essai.onnx.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, dst)
    print(time.strftime("%H:%M"), "branchée :", dst.name, flush=True)
    return True


def main() -> None:
    once = "--once" in sys.argv
    print("Surveillance de", OUT, "→", VOICES, flush=True)
    while True:
        for name, label in NAMES.items():
            install(name, label)
        if once or all((VOICES / f"{n}-essai.onnx").is_file() for n in NAMES):
            break
        time.sleep(120)
    print("Toutes les voix sont branchées." if not once else "Passage fait.", flush=True)


if __name__ == "__main__":
    main()

"""Banc Chatterbox Multilingual (PyTorch, GPU) : synthétise le corpus radio et mesure
latence et mémoire vidéo.

Usage (dans un environnement Python à part, avec torch CUDA et chatterbox-tts) :
  python -I chatterbox_bench.py <corpus.json> <dossier_sortie> [--ref fr=<voix.wav> ...]
         [--langs fr,en,es,de,it] [--tag idle] [--device cuda]

Voix testées :
  - « default » : la voix de référence livrée avec le modèle (anglaise) ;
  - « ref » : une voix clonée par langue à partir de `--ref <langue>=<wav>` (5 à 10 s).
Écrit les WAV (16 bits, 24 kHz) et un `chatterbox-<tag>.json` de mesures.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _boot  # noqa: E402,F401

import argparse  # noqa: E402
import json  # noqa: E402
import subprocess  # noqa: E402
import time  # noqa: E402
import wave  # noqa: E402

import numpy as np  # noqa: E402
import torch  # noqa: E402
from chatterbox.mtl_tts import ChatterboxMultilingualTTS  # noqa: E402


def write_wav(path, audio, sr):
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def gpu_used_mib():
    """Mémoire vidéo occupée sur la carte (tous processus), d'après nvidia-smi."""
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=10,
        ).stdout
        return int(out.strip().splitlines()[0])
    except Exception:
        return -1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("corpus")
    ap.add_argument("out")
    ap.add_argument("--ref", action="append", default=[], help="langue=chemin.wav (voix à cloner)")
    ap.add_argument("--ref-name", default="ref", help="nom de la voix clonée dans les WAV")
    ap.add_argument("--no-default", action="store_true", help="ne pas refaire la voix livrée")
    ap.add_argument("--langs", default="fr,en,es,de,it")
    ap.add_argument("--tag", default="idle")
    ap.add_argument("--device", default="cuda")
    ap.add_argument("--no-wav", action="store_true")
    args = ap.parse_args()

    corpus = json.load(open(args.corpus, encoding="utf-8"))
    refs = dict(r.split("=", 1) for r in args.ref)

    vram_before = gpu_used_mib()
    t0 = time.perf_counter()
    model = ChatterboxMultilingualTTS.from_pretrained(device=args.device)
    load_s = time.perf_counter() - t0
    if args.device == "cuda":
        torch.cuda.synchronize()
    vram_loaded = gpu_used_mib()
    default_conds = model.conds
    print(f"modèle chargé en {load_s:.1f} s, VRAM {vram_before} → {vram_loaded} Mio", flush=True)

    results = []
    for lang in args.langs.split(","):
        voices = ([] if args.no_default else [("default", None)]) + (
            [(args.ref_name, refs[lang])] if lang in refs else []
        )
        for voice, ref in voices:
            if ref:
                model.prepare_conditionals(ref)
            else:
                model.conds = default_conds
            # Échauffement (premier passage : compilation des noyaux, allocations).
            model.generate(corpus[lang][0]["text"], language_id=lang)
            for i, item in enumerate(corpus[lang]):
                if args.device == "cuda":
                    torch.cuda.synchronize()
                    torch.cuda.reset_peak_memory_stats()
                ts = time.perf_counter()
                wav = model.generate(item["text"], language_id=lang)
                if args.device == "cuda":
                    torch.cuda.synchronize()
                ms = (time.perf_counter() - ts) * 1000
                audio = wav.squeeze(0).numpy()
                dur = len(audio) / model.sr
                peak = torch.cuda.max_memory_allocated() / 2**20 if args.device == "cuda" else 0
                results.append({
                    "tag": args.tag, "engine": "chatterbox", "lang": lang, "voice": voice, "idx": i,
                    "key": item["key"], "text": item["text"], "infer_ms": round(ms, 1),
                    "audio_s": round(dur, 3), "rtf": round(ms / 1000 / dur, 3) if dur else None,
                    "torch_peak_mib": round(peak), "load_s": round(load_s, 1),
                    "vram_before_mib": vram_before, "vram_loaded_mib": vram_loaded,
                })
                if not args.no_wav:
                    d = os.path.join(args.out, lang)
                    os.makedirs(d, exist_ok=True)
                    write_wav(os.path.join(d, f"{i + 1:02d}_chatterbox-{voice}.wav"), audio, model.sr)
            mine = [r["infer_ms"] for r in results if r["lang"] == lang and r["voice"] == voice]
            print(f"{lang}/{voice} médiane {np.median(mine):.0f} ms", flush=True)

    vram_end = gpu_used_mib()
    for r in results:
        r["vram_end_mib"] = vram_end
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, f"chatterbox-{args.tag}.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    print(f"VRAM en fin de banc : {vram_end} Mio", flush=True)


if __name__ == "__main__":
    main()

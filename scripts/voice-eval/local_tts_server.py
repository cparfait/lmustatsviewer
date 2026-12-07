"""Serveur de voix local compatible avec l'API OpenAI, pour le fournisseur « Local (ce PC) »
de l'app (Config → Audio / Voix → Voix en ligne).

Moteur : Chatterbox Multilingual (23 langues, dont FR/EN/ES/DE/IT), sur carte graphique.

Usage (environnement Python à part, avec torch CUDA et chatterbox-tts) :
  python -I local_tts_server.py [--port 8880] [--voices <dossier de .wav>] [--device cuda]

Points d'accès (écoute sur 127.0.0.1 uniquement) :
  GET  /v1/audio/voices  → {"voices": ["default", <noms des .wav du dossier>]}
  POST /v1/audio/speech  ← {"input", "voice", "language", ...} → audio/wav (24 kHz, 16 bits)

Voix : « default » = voix livrée avec le modèle (anglaise) ; chaque fichier `<nom>.wav` du
dossier `--voices` (5 à 10 s de parole propre) devient une voix clonée appelée `<nom>`.
« auto » (ce qu'envoie l'app) = la voix de la langue demandée : `fr.wav`, sinon `*-fr.wav`.
`speed` et `model` sont acceptés et ignorés (Chatterbox ne règle pas la vitesse).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _boot  # noqa: E402,F401

import argparse  # noqa: E402
import io  # noqa: E402
import json  # noqa: E402
import re  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402
import wave  # noqa: E402
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer  # noqa: E402

import numpy as np  # noqa: E402
from chatterbox.mtl_tts import SUPPORTED_LANGUAGES, ChatterboxMultilingualTTS  # noqa: E402

MAX_BODY = 64 * 1024
MAX_TEXT = 6000

model = None
voices_dir = ""
default_conds = None
conds_cache = {}
gpu_lock = threading.Lock()


def voice_names():
    names = ["default"]
    if voices_dir and os.path.isdir(voices_dir):
        names += sorted(os.path.splitext(f)[0] for f in os.listdir(voices_dir) if f.lower().endswith(".wav"))
    return names


def voice_for_lang(lang):
    """Voix de la langue : `<langue>.wav`, sinon un fichier `*-<langue>.wav` du dossier."""
    names = voice_names()[1:]
    if lang in names:
        return lang
    return next((n for n in names if n.lower().endswith("-" + lang)), "default")


def use_voice(name, lang):
    """Charge la voix demandée (empreinte gardée en mémoire après le premier usage).
    « auto » (ou vide) : la voix de la langue demandée."""
    if name in ("", "auto"):
        name = voice_for_lang(lang)
    if name == "default" or name not in voice_names():
        model.conds = default_conds
        return
    if name not in conds_cache:
        model.prepare_conditionals(os.path.join(voices_dir, name + ".wav"))
        conds_cache[name] = model.conds
    model.conds = conds_cache[name]


def sentences(text, limit=220):
    """Phrases de longueur raisonnable : Chatterbox coupe au-delà d'environ 40 s d'audio
    et se trompe plus souvent sur un texte long. Les phrases trop longues sont coupées
    aux virgules."""
    out = []
    for part in re.split(r"(?<=[.!?…])\s+|\n+", text):
        part = part.strip()
        while len(part) > limit:
            cut = part.rfind(",", 0, limit)
            cut = cut if cut > 40 else part.rfind(" ", 0, limit)
            cut = cut if cut > 0 else limit
            out.append(part[: cut + 1].strip())
            part = part[cut + 1 :].strip()
        if part:
            out.append(part)
    return out or [text]


def to_wav(audio, sr):
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, code, msg):
        self._send(code, json.dumps({"error": {"message": msg}}).encode("utf-8"))

    def do_GET(self):
        if self.path.rstrip("/") == "/v1/audio/voices":
            self._send(200, json.dumps({"voices": voice_names()}).encode("utf-8"))
        else:
            self._error(404, "not found")

    def do_POST(self):
        if self.path.rstrip("/") != "/v1/audio/speech":
            return self._error(404, "not found")
        size = int(self.headers.get("Content-Length") or 0)
        if size <= 0 or size > MAX_BODY:
            return self._error(400, "body missing or too large")
        try:
            req = json.loads(self.rfile.read(size))
        except ValueError:
            return self._error(400, "invalid JSON")
        text = str(req.get("input") or "").strip()[:MAX_TEXT]
        if not text:
            return self._error(400, "empty input")
        lang = str(req.get("language") or "en")[:2].lower()
        if lang not in SUPPORTED_LANGUAGES:
            return self._error(400, f"unsupported language '{lang}'")
        t0 = time.perf_counter()
        with gpu_lock:
            use_voice(str(req.get("voice") or "auto"), lang)
            gap = np.zeros(int(model.sr * 0.25), dtype=np.float32)
            parts = []
            for sentence in sentences(text):
                parts += [model.generate(sentence, language_id=lang).squeeze(0).numpy(), gap]
            audio = np.concatenate(parts[:-1])
        ms = (time.perf_counter() - t0) * 1000
        print(f"[{lang}] {ms:.0f} ms · {len(audio) / model.sr:.1f} s · {text[:60]}", flush=True)
        self._send(200, to_wav(audio, model.sr), "audio/wav")

    def log_message(self, *a):
        pass


def main():
    global model, voices_dir, default_conds
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8880)
    ap.add_argument("--voices", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "voices"))
    ap.add_argument("--device", default="cuda")
    args = ap.parse_args()
    voices_dir = args.voices
    print("Chargement de Chatterbox Multilingual…", flush=True)
    model = ChatterboxMultilingualTTS.from_pretrained(device=args.device)
    default_conds = model.conds
    model.generate("Radio check, all good.", language_id="en")  # échauffement
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Prêt : http://127.0.0.1:{args.port} · voix : {', '.join(voice_names())}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()

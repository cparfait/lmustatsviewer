"""Essais « alerte » : « Box box box. » généré à part, plus vif, puis une pause, puis la suite
de la phrase au ton normal. Chaque voix exportée, plusieurs recettes, page voice-train/out/alerte.html.
Lancer : wsl.exe -d Ubuntu -e /home/cris/piper-train/venv/bin/python scripts/voice-train/alerte.py
"""
import html
import io
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

OUT = "/mnt/c/tmp/__DEV__/_LMU_V3 - Copie/voice-train/out"
os.chdir(OUT)
LANGS = {"fr_FR-derek": "Français", "pt_BR-felipe": "Brésilien", "en_US-derek": "Anglais",
         "de_DE-derek": "Allemand", "es_ES-derek": "Espagnol", "it_IT-derek": "Italien",
         "pt_PT-derek": "Portugais (Portugal)"}

# nom, description, réglages Piper de « Box box box. », pause (s), gain (dB), hauteur (demi-tons), radio
RECIPES = [
    ("A", "Référence : phrase d'un bloc, réglages actuels", None, 0, 0, 0, False),
    ("B", "Box ×1,2 plus vite, pause 0,3 s", dict(length=0.83), 0.3, 0, 0, False),
    ("C", "Box ×1,3, rythme serré, plus d'énergie, pause 0,25 s",
     dict(length=0.77, noise_w=0.4, noise=0.9), 0.25, 0, 0, False),
    ("D", "C + Box plus fort (+4 dB)", dict(length=0.77, noise_w=0.4, noise=0.9), 0.25, 4, 0, False),
    ("E", "D + Box un ton plus aigu", dict(length=0.85, noise_w=0.4, noise=0.9), 0.25, 4, 2, False),
    ("F", "D + filtre radio sur toute la phrase", dict(length=0.77, noise_w=0.4, noise=0.9), 0.25, 4, 0, True),
]


def synth(model, text, length=1.0, noise=0.667, noise_w=0.8):
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        r = subprocess.run(
            [sys.executable, "-m", "piper", "-m", model, "--length-scale", str(length),
             "--noise-scale", str(noise), "--noise-w", str(noise_w), "-f", tmp.name],
            input=text.encode(), capture_output=True)
        if r.returncode:
            raise RuntimeError(r.stderr.decode()[-500:])
        w = wave.open(io.BytesIO(open(tmp.name, "rb").read()))
    return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768, w.getframerate()


def trim(a, thr=0.01):
    """Silences de début et de fin retirés (la pause est posée à la main)."""
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(0, idx[0] - 200): idx[-1] + 800] if len(idx) else a


def pitch_up(a, semitones):
    """Plus aigu en rééchantillonnant (le débit accélère aussi : compensé par une vitesse plus lente)."""
    f = 2 ** (semitones / 12)
    x = np.arange(0, len(a) - 1, f)
    return np.interp(x, np.arange(len(a)), a).astype(np.float32)


def radio(a, sr):
    """Bande téléphone 300–3400 Hz et légère saturation."""
    spec = np.fft.rfft(a)
    freqs = np.fft.rfftfreq(len(a), 1 / sr)
    spec[(freqs < 300) | (freqs > 3400)] = 0
    b = np.fft.irfft(spec, len(a))
    b = np.tanh(b * 3) / np.tanh(3)
    return b.astype(np.float32)


def save(path, a, sr):
    a = a / max(1e-6, np.abs(a).max()) * 0.95
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((a * 32767).astype(np.int16).tobytes())


page = ['<!DOCTYPE html><meta charset="utf-8"><title>Essais alerte</title>'
        '<style>body{font:15px system-ui;margin:24px;max-width:1100px}td,th{padding:4px 8px;'
        'border-bottom:1px solid #ddd;text-align:left}audio{height:30px}small{color:#666}</style>'
        '<p>« Box box box. » généré à part en mode alerte, puis une pause, puis la suite au ton normal.</p>']
for name, lang in LANGS.items():
    if not os.path.exists(f"{name}.onnx") or not os.path.exists(f"tests/{name}.txt"):
        continue
    full = open(f"tests/{name}.txt", encoding="utf-8").readline().split("|", 1)[1].strip()
    head, rest = full.split(". ", 1)
    head += "."
    d = f"tests/alerte/{name}"
    os.makedirs(d, exist_ok=True)
    base_rest, sr = synth(f"{name}.onnx", rest)
    base_rest = trim(base_rest)
    page.append(f"<h2>{lang} <small>({name})</small></h2><p><i>{html.escape(full)}</i></p><table>")
    for key, desc, box, pause, gain, semi, rad in RECIPES:
        if box is None:
            a, sr = synth(f"{name}.onnx", full)
        else:
            b, sr = synth(f"{name}.onnx", head, **box)
            b = trim(b)
            if semi:
                b = pitch_up(b, semi)
            # niveau de la suite aligné sur celui de « Box », puis le gain voulu sur « Box »
            rms = lambda x: np.sqrt((x ** 2).mean())
            r = base_rest * (rms(b) / max(1e-6, rms(base_rest)))
            b = b * 10 ** (gain / 20)
            a = np.concatenate([b, np.zeros(int(pause * sr), np.float32), r])
        if rad:
            a = radio(a, sr)
        save(f"{d}/{key}.wav", a, sr)
        page.append(f'<tr><td><b>{key}</b></td><td>{html.escape(desc)}</td>'
                    f'<td><audio controls preload="none" src="{d}/{key}.wav"></audio></td></tr>')
    page.append("</table>")
    print(f"== {name} : essais alerte générés", flush=True)
open("alerte.html", "w", encoding="utf-8").write("\n".join(page))
print("== page prête : voice-train/out/alerte.html")

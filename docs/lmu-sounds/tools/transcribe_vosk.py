import ctypes, os, json, wave, struct, sys, math
from ctypes import c_char_p, c_float, c_int, c_void_p

RES = r"C:\tmp\__DEV__\_LMU_V3 - Copie\src-tauri\resources\stt"
LIB = os.path.join(RES, "lib")
MODEL = os.path.join(RES, "models", "en")

os.add_dll_directory(LIB)
v = ctypes.CDLL(os.path.join(LIB, "libvosk.dll"))

v.vosk_model_new.restype = c_void_p
v.vosk_model_new.argtypes = [c_char_p]
v.vosk_model_free.argtypes = [c_void_p]
v.vosk_recognizer_new.restype = c_void_p
v.vosk_recognizer_new.argtypes = [c_void_p, c_float]
v.vosk_recognizer_free.argtypes = [c_void_p]
v.vosk_recognizer_accept_waveform.argtypes = [c_void_p, c_char_p, c_int]
v.vosk_recognizer_final_result.restype = c_char_p
v.vosk_recognizer_final_result.argtypes = [c_void_p]

try:
    v.vosk_recognizer_new_grm.restype = c_void_p
    v.vosk_recognizer_new_grm.argtypes = [c_void_p, c_float, c_char_p]
except Exception:
    pass


def _manual_wav(path):
    """Lit un WAV sans le module wave (float32, etc.) et renvoie (pcm_int16_bytes, rate)."""
    data = open(path, 'rb').read()
    if data[:4] != b'RIFF' or data[8:12] != b'WAVE':
        return None, None
    pos = 12
    fmt = None
    pcm = None
    while pos + 8 <= len(data):
        cid = data[pos:pos + 4]
        sz = struct.unpack_from('<I', data, pos + 4)[0]
        body = data[pos + 8:pos + 8 + sz]
        if cid == b'fmt ':
            tag, ch, rate, _, _, bits = struct.unpack_from('<HHIIHH', body, 0)
            fmt = (tag, ch, rate, bits)
        elif cid == b'data':
            pcm = body
            break
        pos += 8 + sz + (sz & 1)
    if not fmt or pcm is None:
        return None, None
    tag, ch, rate, bits = fmt
    if tag == 3 and bits == 32:
        n = len(pcm) // 4
        vals = struct.unpack('<%df' % n, pcm[:n * 4])
        ints = [max(-32768, min(32767, int(x * 32767.0))) for x in vals]
    elif tag == 1 and bits == 16:
        n = len(pcm) // 2
        ints = list(struct.unpack('<%dh' % n, pcm[:n * 2]))
    else:
        return None, rate
    if ch == 2:
        ints = [(ints[2 * i] + ints[2 * i + 1]) // 2 for i in range(len(ints) // 2)]
    return struct.pack('<%dh' % len(ints), *ints), rate


def load_wav_int16(path, target=16000):
    try:
        with wave.open(path) as w:
            ch, sw, rate = w.getnchannels(), w.getsampwidth(), w.getframerate()
            raw = w.readframes(w.getnframes())
        if sw != 2:
            raise ValueError('sampwidth %d' % sw)
        if ch == 2:
            n = len(raw) // 4
            s = struct.unpack('<%dh' % (n * 2), raw[:n * 4])
            samples = [(s[2 * i] + s[2 * i + 1]) // 2 for i in range(n)]
        else:
            samples = list(struct.unpack('<%dh' % (len(raw) // 2), raw))
    except Exception:
        raw, rate = _manual_wav(path)
        if raw is None:
            return None
        samples = list(struct.unpack('<%dh' % (len(raw) // 2), raw))
    if rate != target and samples:
        out = []
        n_out = int(len(samples) * target / rate)
        for i in range(n_out):
            x = i * rate / target
            a = int(x)
            b = min(a + 1, len(samples) - 1)
            f = x - a
            out.append(int(samples[a] * (1 - f) + samples[b] * f))
        samples = out
    return struct.pack('<%dh' % len(samples), *samples)


def transcribe(model, path, grammar=None):
    data = load_wav_int16(path)
    if not data:
        return {"status": "skip", "text": ""}
    if grammar:
        rec = v.vosk_recognizer_new_grm(model, 16000.0, json.dumps(grammar).encode())
    else:
        rec = v.vosk_recognizer_new(model, 16000.0)
    try:
        v.vosk_recognizer_accept_waveform(rec, data, len(data))
        res = v.vosk_recognizer_final_result(rec)
        obj = json.loads(res.decode("utf-8", "replace"))
        return {"status": "ok", "text": obj.get("text", "")}
    finally:
        v.vosk_recognizer_free(rec)


def batch(srcdir, outjson, outmd, grammar=None):
    model = v.vosk_model_new(MODEL.encode())
    if not model:
        print("MODEL LOAD FAILED"); sys.exit(1)
    rows = []
    try:
        files = sorted(f for f in os.listdir(srcdir) if f.lower().endswith(".wav"))
        for f in files:
            try:
                r = transcribe(model, os.path.join(srcdir, f), grammar)
                txt = r.get("text", "")
                if r.get("status") != "ok":
                    txt = "[ignoré: " + str(r.get("status")) + "]"
            except Exception as ex:
                txt = "[erreur: " + str(ex)[:80] + "]"
            rows.append({"file": f, "text": txt})
            print(f, "->", txt, flush=True)
    finally:
        v.vosk_model_free(model)
    with open(outjson, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, ensure_ascii=False, indent=1)
    with open(outmd, "w", encoding="utf-8") as fh:
        fh.write("| clip | transcription (Vosk en-US small, hors ligne) |\n|---|---|\n")
        for r in rows:
            fh.write("| `%s` | %s |\n" % (r["file"], r["text"] or "—"))
    print("WROTE", outjson, outmd, len(rows))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "batch":
        batch(sys.argv[2], sys.argv[3], sys.argv[4])
    elif len(sys.argv) > 1 and sys.argv[1] == "grm":
        grm = ["clear", "clear inside", "clear outside", "inside", "outside",
               "car inside", "car outside", "cars inside", "cars outside",
               "three wide", "three wide inside", "three wide middle",
               "three wide outside", "middle", "left", "right", "behind",
               "point", "lap time", "best lap", "time", "still", "clear mate"]
        batch(sys.argv[2], sys.argv[3], sys.argv[4], grm)

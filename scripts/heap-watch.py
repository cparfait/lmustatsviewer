"""Lance l'app de dev sous surveillance mémoire, pour trouver un plantage 0xc0000374.

    python scripts/heap-watch.py            surveillance normale, commandes vocales comprises
    python scripts/heap-watch.py --strict   un bloc par page : plus précis, mais s'arrête sur
                                            Vosk (il lit trop loin) : sans commande vocale

Le script est un petit débogueur : Windows active alors ses contrôles du tas pour ce seul
processus, sans administrateur ni registre (à la différence de memcheck-on.ps1). À la première
écriture hors d'un bloc, ou dans un bloc déjà rendu, la pile de tous les fils est notée avec les
lignes du code. Le rapport ne contient ni mémoire ni clé d'accès.

Rapport : src-tauri/target/heap-watch/. Ctrl+C, ou fermer l'app, arrête tout.
Autres options : --seconds N (arrêt automatique), --exe CHEMIN [arguments…] (en dernier).
"""
import ctypes as C
import datetime
import os
import socket
import subprocess
import sys
import time
from ctypes import wintypes as W

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEAP_CHECKS = 0x70  # fin de bloc, bloc rendu, paramètres
PAGE_HEAP = 0x02000000
PTR, U64 = C.c_void_p, C.c_ulonglong

BREAKPOINT, HEAP_CORRUPTION, ACCESS_VIOLATION = 0x80000003, 0xC0000374, 0xC0000005
SERIOUS = {BREAKPOINT, HEAP_CORRUPTION, ACCESS_VIOLATION, 0xC0000409, 0xC0000008}
DBG_CONTINUE, DBG_NOT_HANDLED = 0x00010002, 0x80010001

k32 = C.WinDLL("kernel32", use_last_error=True)
ntdll = C.WinDLL("ntdll")
dbghelp = C.WinDLL("dbghelp", use_last_error=True)


class StartupInfo(C.Structure):
    _fields_ = [("cb", W.DWORD), ("_a", PTR * 3), ("_b", W.DWORD * 7), ("flags", W.DWORD), ("_c", W.DWORD), ("_d", PTR * 4)]


class ProcessInfo(C.Structure):
    _fields_ = [("process", PTR), ("thread", PTR), ("pid", W.DWORD), ("tid", W.DWORD)]


class ExceptionRecord(C.Structure):
    _fields_ = [("code", W.DWORD), ("flags", W.DWORD), ("record", PTR), ("address", PTR), ("count", W.DWORD), ("info", U64 * 15)]


class DebugEvent(C.Structure):
    _fields_ = [("code", W.DWORD), ("pid", W.DWORD), ("tid", W.DWORD), ("_pad", W.DWORD), ("data", C.c_ubyte * 176)]


class Address(C.Structure):
    _fields_ = [("offset", U64), ("segment", W.WORD), ("mode", W.DWORD)]


class StackFrame(C.Structure):
    _fields_ = [("pc", Address), ("ret", Address), ("frame", Address), ("stack", Address), ("_a", Address), ("_b", C.c_ubyte * 328)]


class Symbol(C.Structure):
    _fields_ = [("size", W.ULONG), ("_a", C.c_ubyte * 72), ("name_len", W.ULONG), ("max_name", W.ULONG), ("name", C.c_char * 1024)]


class SourceLine(C.Structure):
    _fields_ = [("size", W.DWORD), ("_key", PTR), ("line", W.DWORD), ("file", C.c_char_p), ("address", U64)]


for fn, args, res in [
    (k32.CreateProcessW, [W.LPCWSTR, W.LPWSTR, PTR, PTR, W.BOOL, W.DWORD, PTR, W.LPCWSTR, PTR, PTR], W.BOOL),
    (k32.WaitForDebugEvent, [PTR, W.DWORD], W.BOOL),
    (k32.ContinueDebugEvent, [W.DWORD, W.DWORD, W.DWORD], W.BOOL),
    (k32.ReadProcessMemory, [PTR, PTR, PTR, C.c_size_t, PTR], W.BOOL),
    (k32.WriteProcessMemory, [PTR, PTR, PTR, C.c_size_t, PTR], W.BOOL),
    (k32.OpenThread, [W.DWORD, W.BOOL, W.DWORD], PTR),
    (k32.GetThreadContext, [PTR, PTR], W.BOOL),
    (k32.CloseHandle, [PTR], W.BOOL),
    (k32.TerminateProcess, [PTR, W.UINT], W.BOOL),
    (k32.GetFinalPathNameByHandleW, [PTR, W.LPWSTR, W.DWORD, W.DWORD], W.DWORD),
    (k32.GetThreadDescription, [PTR, PTR], C.c_long),
    (ntdll.NtQueryInformationProcess, [PTR, C.c_int, PTR, W.ULONG, PTR], C.c_long),
    (dbghelp.SymInitializeW, [PTR, W.LPCWSTR, W.BOOL], W.BOOL),
    (dbghelp.SymRefreshModuleList, [PTR], W.BOOL),
    (dbghelp.StackWalk64, [W.DWORD] + [PTR] * 8, W.BOOL),
    (dbghelp.SymFromAddr, [PTR, U64, PTR, PTR], W.BOOL),
    (dbghelp.SymGetLineFromAddr64, [PTR, U64, PTR, PTR], W.BOOL),
]:
    fn.argtypes, fn.restype = args, res


class Watch:
    def __init__(self, command, report, strict, seconds):
        self.command, self.strict, self.seconds = command, strict, seconds
        self.report = open(report, "w", encoding="utf8", buffering=1)
        self.path, self.start = report, time.time()
        self.modules, self.threads, self.seen = {}, set(), {}
        self.faults, self.symbols = 0, False

    def say(self, text, screen=False):
        self.report.write(f"[{time.time() - self.start:8.2f}] {text}\n")
        if screen:
            print(text, flush=True)

    def read(self, address, size):
        buf, got = C.create_string_buffer(size), C.c_size_t()
        k32.ReadProcessMemory(self.process, address, buf, size, C.byref(got))
        return buf.raw[: got.value]

    def where(self, address):
        base = max((b for b in self.modules if b <= address), default=None)
        text = hex(address) if base is None else f"{os.path.basename(self.modules[base])}+0x{address - base:x}"
        sym = Symbol(size=88, max_name=1000)
        if dbghelp.SymFromAddr(self.process, address, C.byref(U64()), C.byref(sym)):
            text += f"  {sym.name.decode('utf8', 'replace')}"
        line = SourceLine(size=C.sizeof(SourceLine))
        if dbghelp.SymGetLineFromAddr64(self.process, address, C.byref(W.DWORD()), C.byref(line)) and line.file:
            text += f"  ({line.file.decode('utf8', 'replace')}:{line.line})"
        return text

    def stack(self, tid, depth):
        if self.symbols:
            dbghelp.SymRefreshModuleList(self.process)
        else:
            dbghelp.SymSetOptions(0x16)  # lignes, noms lisibles, chargement à la demande
            self.symbols = bool(dbghelp.SymInitializeW(self.process, os.path.dirname(self.command[0]), True))
        thread = k32.OpenThread(0x1FFFFF, False, tid)
        raw = C.create_string_buffer(1232 + 16)
        ctx = (C.addressof(raw) + 15) & ~15  # CONTEXT x64, aligné sur 16
        W.DWORD.from_address(ctx + 0x30).value = 0x10000B
        out, name = [], PTR()
        if k32.GetThreadDescription(thread, C.byref(name)) >= 0 and name.value and C.wstring_at(name.value):
            out.append(f"fil « {C.wstring_at(name.value)} »")
        if k32.GetThreadContext(thread, ctx):
            frame = StackFrame()
            for field, offset in ((frame.pc, 0xF8), (frame.stack, 0x98), (frame.frame, 0xA0)):
                field.offset, field.mode = U64.from_address(ctx + offset).value, 3
            table, module = C.cast(dbghelp.SymFunctionTableAccess64, PTR), C.cast(dbghelp.SymGetModuleBase64, PTR)
            while depth and dbghelp.StackWalk64(0x8664, self.process, thread, C.byref(frame), ctx, None, table, module, None):
                if not frame.pc.offset:
                    break
                out.append(self.where(frame.pc.offset))
                depth -= 1
        k32.CloseHandle(thread)
        return out

    def exception(self, tid, e, first_chance):
        key = (e.code, e.address)
        self.seen[key] = self.seen.get(key, 0) + 1
        if (e.code in SERIOUS or not first_chance) and self.seen[key] <= 3:
            self.faults += 1
            info = ", ".join(hex(e.info[i]) for i in range(min(e.count, 4)))
            self.say(f"!!! 0x{e.code:08x} ({'1re' if first_chance else '2e'} chance), fil {tid}, info [{info}]")
            for line in self.stack(tid, 60):
                self.say("      " + line)
            if e.code in (BREAKPOINT, HEAP_CORRUPTION):
                for other in sorted(self.threads - {tid}):
                    self.say(f"   -- fil {other}")
                    for line in self.stack(other, 16):
                        self.say("        " + line)
            print(f"!!! Faute mémoire n° {self.faults} (0x{e.code:08x}) : {self.path}", flush=True)
        return DBG_CONTINUE if e.code == BREAKPOINT else DBG_NOT_HANDLED

    def run(self):
        si, pi = StartupInfo(cb=C.sizeof(StartupInfo)), ProcessInfo()
        line = C.create_unicode_buffer(subprocess.list2cmdline(self.command))
        # DEBUG_ONLY_THIS_PROCESS : WebView2 et Piper ne sont pas surveillés.
        if not k32.CreateProcessW(None, line, None, None, False, 0x2, None, None, C.byref(si), C.byref(pi)):
            sys.exit(f"Lancement impossible (erreur {C.get_last_error()}) : {self.command[0]}")
        self.process, self.threads = pi.process, {pi.tid}
        basic = (U64 * 6)()
        ntdll.NtQueryInformationProcess(pi.process, 0, basic, 48, None)
        global_flag = basic[1] + 0xBC  # PEB.NtGlobalFlag
        if self.strict:
            flag = W.DWORD(PAGE_HEAP | HEAP_CHECKS)
            k32.WriteProcessMemory(pi.process, global_flag, C.byref(flag), 4, None)
        started, stopping, ev = False, False, DebugEvent()
        while True:
            if self.seconds and not stopping and time.time() - self.start > self.seconds:
                stopping = True
                k32.TerminateProcess(pi.process, 0)
            if not k32.WaitForDebugEvent(C.byref(ev), 500):
                continue
            data, answer = C.addressof(ev.data), DBG_CONTINUE
            if ev.code == 1:
                e = ExceptionRecord.from_address(data)
                if e.code == BREAKPOINT and not started:
                    started = True
                    checks = int.from_bytes(self.read(global_flag, 4), "little")
                    self.say(f"{self.command[0]} : contrôles 0x{checks:x}")
                    if not checks & (PAGE_HEAP | HEAP_CHECKS):
                        print("Attention : contrôles du tas inactifs.", flush=True)
                else:
                    first = W.DWORD.from_address(data + C.sizeof(ExceptionRecord)).value
                    answer = self.exception(ev.tid, e, bool(first))
            elif ev.code in (3, 6):  # programme, puis DLL chargées
                file, base = PTR.from_address(data).value, PTR.from_address(data + (24 if ev.code == 3 else 8)).value
                name = C.create_unicode_buffer(600)
                if file:
                    k32.GetFinalPathNameByHandleW(file, name, 600, 0)
                    k32.CloseHandle(file)
                self.modules[base] = name.value or "?"
            elif ev.code == 7:
                self.modules.pop(PTR.from_address(data).value, None)
            elif ev.code == 2:
                self.threads.add(ev.tid)
            elif ev.code == 4:
                self.threads.discard(ev.tid)
            elif ev.code == 8:
                wide, size = W.WORD.from_address(data + 8).value, W.WORD.from_address(data + 10).value
                text = self.read(PTR.from_address(data).value, size * (2 if wide else 1))
                text = text.decode("utf-16le" if wide else "cp1252", "replace").strip("\0\r\n ")
                if "HEAP" in text or "VERIFIER" in text:
                    self.say("Windows : " + text)
            elif ev.code == 5:
                code = W.DWORD.from_address(data).value
                k32.ContinueDebugEvent(ev.pid, ev.tid, DBG_CONTINUE)
                self.say(f"Fin : code 0x{code:08x}, {self.faults} faute(s). Rapport : {self.path}", screen=True)
                return 1 if self.faults else 0
            k32.ContinueDebugEvent(ev.pid, ev.tid, answer)


def dev_server():
    """La page de l'app de dev vient de Vite : lancé ici s'il ne tourne pas déjà."""
    for host in ("localhost", "127.0.0.1"):
        try:
            socket.create_connection((host, 5173), timeout=1).close()
            return None
        except OSError:
            pass
    print("Serveur de la page lancé (npm run dev)…", flush=True)
    server = subprocess.Popen("npm run dev", cwd=ROOT, shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(6)
    return server


def main():
    args = sys.argv[1:]
    if "-h" in args or "--help" in args:
        sys.exit(__doc__)
    custom = args[args.index("--exe") + 1 :] if "--exe" in args else None
    options = args[: args.index("--exe")] if custom else args
    exe = custom or [os.path.join(ROOT, "src-tauri", "target", "debug", "lmustatsviewer.exe")]
    if not os.path.isfile(exe[0]):
        sys.exit("App de dev pas encore compilée : cargo build --manifest-path src-tauri/Cargo.toml")
    seconds = float(options[options.index("--seconds") + 1]) if "--seconds" in options else 0
    folder = os.path.join(ROOT, "src-tauri", "target", "heap-watch")
    os.makedirs(folder, exist_ok=True)
    report = os.path.join(folder, f"heap-{datetime.datetime.now():%Y-%m-%d-%H%M%S}-{os.getpid()}.log")
    server = None if custom else dev_server()
    print(f"Surveillance mémoire active. Rapport : {report}", flush=True)
    try:
        return Watch(exe, report, "--strict" in options, seconds).run()
    except KeyboardInterrupt:
        return 130  # Windows ferme l'app avec son débogueur
    finally:
        if server:
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(server.pid)], capture_output=True)


if __name__ == "__main__":
    sys.exit(main())

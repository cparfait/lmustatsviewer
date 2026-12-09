<#
.SYNOPSIS
  mas-extract — déchiffre et extrait les archives .mas d'rFactor 2 / Le Mans Ultimate.

.DESCRIPTION
  Outil autonome (PowerShell 32 bits requis : la DLL de déchiffrement d'aluigi est x86).
  - Mode -List  : déchiffre l'en-tête seul et affiche la table des fichiers (nom, flags, taille, offsets).
                  40 entrées par défaut ; -All pour lister les 269/149 entrées complètes.
  - Mode -Extract : déchiffre l'en-tête, retrouve les clés de fichiers (base statique + PRNG),
                    déchiffre et décompresse (zlib) chaque entrée, et écrit les fichiers extraits.

  Dépendances (une seule fois) : le déchiffreur rFactor2 d'aluigi,
    rfactor2dec_dll.zip  -> rfactor2dec.dll (exporte 00475BD0/00476460/00476520)
    rfactor2.bms         -> tables (PRNG de clés) du script QuickBMS
  Les fichiers sont attendus par défaut dans <dossier de ce script>\dl\ ; surchargeables par -Dll et -Bms.

  Limites connues : les archives LMU « modernes » (variante 2.9x, ex. Default.mas) ont un chiffrement
  par fichier différent du chiffreur 2008 : leur en-tête se lit, leurs données non (la sortie liste
  alors les entrées avec « BAD »). Les archives sans chiffrement par fichier (ex. RaceDirector.mas)
  s'extraient intégralement. Les .mft / .rfcmp ne sont pas gérés.

.EXAMPLE
  & "$env:WINDIR\SysWOW64\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass `
      -File .\mas-extract.ps1 -Mas "D:\...\Le Mans Ultimate\Core\RaceDirector\RaceDirector.mas" -List -All

.EXAMPLE
  # extrait toutes les entrées vers un dossier, en écrivant aussi les noms
  & "$env:WINDIR\SysWOW64\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass `
      -File .\mas-extract.ps1 -Mas $mas -Extract -OutDir .\out\RaceDirector
#>
param(
    [Parameter(Mandatory = $true)]
    [string[]]$Mas,

    [switch]$List,

    [switch]$Extract,

    [switch]$All,

    [string]$OutDir,

    [string]$Dll,

    [string]$Bms
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($Dll)) { $Dll = Join-Path $PSScriptRoot 'dl\rfactor2dec\rfactor2dec.dll' }
if ([string]::IsNullOrWhiteSpace($Bms)) { $Bms = Join-Path $PSScriptRoot 'dl\rfactor2.bms' }

if (-not $List -and -not $Extract) { $List = $true }
if (-not (Test-Path $Dll)) { throw "DLL introuvable : $Dll (télécharger rfactor2dec_dll.zip d'aluigi)" }
if (-not (Test-Path $Bms)) { throw "Script BMS introuvable : $Bms (télécharger rfactor2.bms d'aluigi)" }
if ($Extract -and [string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = (Join-Path $PSScriptRoot 'out') }

$cs = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

public static class MasTool
{
    const int BASE = 0x7C;
    static string s_bms;

    [DllImport(@"__DLL__", EntryPoint = "rfactor2_00475BD0_dll@20", CallingConvention = CallingConvention.StdCall)]
    static extern byte HdrDec(IntPtr input, int size32, int size64, int key32, int key64);

    [DllImport(@"__DLL__", EntryPoint = "rfactor2_00476520_dll@16", CallingConvention = CallingConvention.StdCall)]
    static extern void SignFn(IntPtr input, int size, IntPtr output, int encrypt);

    [DllImport(@"__DLL__", EntryPoint = "rfactor2_00476460_dll@24", CallingConvention = CallingConvention.StdCall)]
    static extern byte FileDec(IntPtr self, IntPtr input, int size32, int size64, int key32, int key64);

    // ---- clés de fichiers (schéma rF2 : XOR de la paire stockée, validée par signature) ----
    static readonly uint[] DB32 = { 0xcfd9c9d0, 0xb95e9560, 0x28ae57a9, 0x45c3652f, 0x45213be9, 0x13dbe30d, 0x4d310d89, 0x47615f32 };
    static readonly uint[] DB64 = { 0x3cdf9c62, 0xfa9d3564, 0xf1bafd7c, 0x9f3e61b3, 0x69c6ca9f, 0x80cfc16f, 0xaa400e4a, 0xd8684b01 };

    static byte[] T5, T6, T7, T8, T9;

    public static void Init(string bmsPath)
    {
        s_bms = bmsPath;
        string txt = File.ReadAllText(bmsPath);
        T5 = Dec("MEMORY_FILE5", txt);
        T6 = Dec("MEMORY_FILE6", txt);
        T7 = Dec("MEMORY_FILE7", txt);
        T8 = Dec("MEMORY_FILE8", txt);
        T9 = Dec("MEMORY_FILE9", txt);
    }

    static byte[] Dec(string name, string txt)
    {
        Match m = Regex.Match(txt, "set " + name + " binary \"((?:\\\\x[0-9a-fA-F]{2})+)\"");
        if (!m.Success) throw new Exception("table BMS manquante : " + name);
        string s = m.Groups[1].Value;
        byte[] r = new byte[s.Length / 4];
        for (int i = 0; i < r.Length; i++) r[i] = Convert.ToByte(s.Substring(i * 4 + 2, 2), 16);
        return r;
    }

    static uint U32(byte[] b, int o) { return (uint)(b[o] | (b[o+1] << 8) | (b[o+2] << 16) | (b[o+3] << 24)); }
    static void W32(byte[] b, int o, uint v) { b[o] = (byte)v; b[o+1] = (byte)(v >> 8); b[o+2] = (byte)(v >> 16); b[o+3] = (byte)(v >> 24); }
    static ushort S16(byte[] b, int o) { return (ushort)(b[o] | (b[o+1] << 8)); }

    static uint Rnd(ref uint seed) { unchecked { seed = seed * 0x343FD + 0x269EC3; } return (seed >> 16) & 0x7FFF; }

    static void RndPair(ref uint seed, out uint k32, out uint k64)
    {
        uint r1 = Rnd(ref seed); uint a1 = (r1 >> 8) & 0xff, b1 = r1 & 0xff;
        uint r2 = Rnd(ref seed); uint a2 = (r2 >> 8) & 0xff, b2 = r2 & 0xff;
        uint v1 = T5[b1], v2 = T5[a2], v3 = T5[b2], v4 = T5[a1];
        if ((b2 & 1) != 0)
        {
            k64 = ((uint)S16(T6, (int)(v1 * 2)) << 16) | S16(T7, (int)(v4 * 2));
            k32 = ((uint)S16(T8, (int)(v3 * 2)) << 16) | S16(T9, (int)(v2 * 2));
        }
        else
        {
            k64 = ((uint)S16(T6, (int)(v3 * 2)) << 16) | S16(T7, (int)(v1 * 2));
            k32 = ((uint)S16(T8, (int)(v2 * 2)) << 16) | S16(T9, (int)(v4 * 2));
        }
    }

    static void Sign(uint k32, uint k64, out uint s32, out uint s64)
    {
        byte[] inb = new byte[8], outb = new byte[8];
        W32(inb, 0, k32); W32(inb, 4, k64);
        GCHandle h1 = GCHandle.Alloc(inb, GCHandleType.Pinned);
        GCHandle h2 = GCHandle.Alloc(outb, GCHandleType.Pinned);
        try { SignFn(h1.AddrOfPinnedObject(), 8, h2.AddrOfPinnedObject(), 0); }
        finally { h1.Free(); h2.Free(); }
        s32 = U32(outb, 0); s64 = U32(outb, 4);
    }

    static bool FindFileKeys(uint key32, uint key64, uint s32s, uint s64s, out uint fk32, out uint fk64, out int idx)
    {
        fk32 = 0; fk64 = 0; idx = -1;
        uint seed = 0; bool seeded = false;
        for (int i = 0; i <= 4000; i++)
        {
            uint t32, t64;
            if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
            else { if (!seeded) { seed = 0x9F731BC7; seeded = true; } RndPair(ref seed, out t32, out t64); }
            uint c32 = key32 ^ t32, c64 = key64 ^ t64;
            uint a32, a64; Sign(c32, c64, out a32, out a64);
            if (a32 == s32s && a64 == s64s) { fk32 = c32; fk64 = c64; idx = i; return true; }
        }
        return false;
    }

    static byte[] HdrDecrypt(byte[] mas, int size)
    {
        byte[] buf = new byte[size + 64];
        Buffer.BlockCopy(mas, BASE, buf, 16, size);
        GCHandle h = GCHandle.Alloc(buf, GCHandleType.Pinned);
        try
        {
            IntPtr p = (IntPtr)((long)h.AddrOfPinnedObject() + 16);
            HdrDec(p, size, 0, unchecked((int)U32(mas, 0x10)), unchecked((int)U32(mas, 0x14)));
        }
        finally { h.Free(); }
        byte[] o = new byte[size];
        Buffer.BlockCopy(buf, 16, o, 0, size);
        return o;
    }

    static byte[] FileDecrypt(byte[] data, int len, byte[] st, uint fileK32, uint fileK64)
    {
        byte[] buf = new byte[len + 128];
        Buffer.BlockCopy(data, 0, buf, 16, len);
        GCHandle hb = GCHandle.Alloc(buf, GCHandleType.Pinned);
        GCHandle hs = GCHandle.Alloc(st, GCHandleType.Pinned);
        try
        {
            IntPtr p = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            FileDec(hs.AddrOfPinnedObject(), p, len, 0, unchecked((int)fileK32), unchecked((int)fileK64));
        }
        finally { hb.Free(); hs.Free(); }
        byte[] o = new byte[len];
        Buffer.BlockCopy(buf, 16, o, 0, len);
        return o;
    }

    static byte[] Inflate(byte[] d, int expected)
    {
        for (int mode = 0; mode < 2; mode++)
        {
            try
            {
                if (mode == 0)
                {
                    if (d.Length <= 6 || d[0] != 0x78 || !(d[1] == 0x01 || d[1] == 0x5E || d[1] == 0x9C || d[1] == 0xDA)) continue;
                    using (MemoryStream ms = new MemoryStream(d, 2, d.Length - 6))
                    using (DeflateStream ds = new DeflateStream(ms, CompressionMode.Decompress))
                    {
                        MemoryStream o = new MemoryStream(expected > 0 ? expected : 1 << 20);
                        try { ds.CopyTo(o); } catch { continue; }
                        byte[] r = o.ToArray();
                        if (expected <= 0 || r.Length == expected) return r;
                    }
                }
                else
                {
                    using (MemoryStream ms = new MemoryStream(d, 0, d.Length))
                    using (DeflateStream ds = new DeflateStream(ms, CompressionMode.Decompress))
                    {
                        MemoryStream o = new MemoryStream(expected > 0 ? expected : 1 << 20);
                        try { ds.CopyTo(o); } catch { continue; }
                        byte[] r = o.ToArray();
                        if (expected <= 0 || r.Length == expected) return r;
                    }
                }
            }
            catch { }
        }
        return null;
    }

    sealed class Entry
    {
        public uint Flags; public string Name; public long Off, Size, Zsize;
        public string Head(byte[] mas, int dataStart)
        {
            int p = dataStart + (int)Off;
            return mas[p].ToString("X2") + mas[p+1].ToString("X2") + mas[p+2].ToString("X2") + mas[p+3].ToString("X2");
        }
    }

    static List<Entry> ParseHeader(byte[] hdr)
    {
        int files = (int)U32(hdr, 4);
        List<Entry> list = new List<Entry>();
        int pos = 12;
        for (int i = 0; i < files; i++)
        {
            Entry e = new Entry();
            if (pos + 4 + 228 + 24 > hdr.Length) { Console.WriteLine("  ! en-tête tronqué à l'entrée " + i); break; }
            e.Flags = U32(hdr, pos); pos += 4;
            int end = pos; while (end < pos + 228 && hdr[end] != 0) end++;
            e.Name = Encoding.ASCII.GetString(hdr, pos, end - pos); pos += 228;
            e.Off = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            e.Size = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            e.Zsize = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            list.Add(e);
        }
        return list;
    }

    static bool Load(string mas, bool full, out byte[] data, out int hdrSize, out List<Entry> entries, out string err)
    {
        data = null; hdrSize = 0; entries = null; err = null;
        try
        {
            long len = new FileInfo(mas).Length;
            byte[] probe = new byte[0x80];
            using (FileStream fs = File.OpenRead(mas))
            {
                int got = fs.Read(probe, 0, probe.Length);
                if (got < 0x7C) { err = "fichier trop court"; return false; }
                uint hsU = U32(probe, 0x78);
                int hs = (int)hsU;
                if (hs <= 0 || hs > 0x400000 || (long)BASE + hs > len) { err = "en-tête non rF2 classique (variante non prise en charge ?)"; return false; }
                int want = (int)(full ? len : Math.Min(len, (long)BASE + hs));
                data = new byte[want];
                fs.Position = 0;
                int off = 0;
                while (off < want)
                {
                    int n = fs.Read(data, off, want - off);
                    if (n <= 0) break;
                    off += n;
                }
                if (off < want) { err = "lecture incomplète"; return false; }
                byte[] hdr = HdrDecrypt(data, hs);
                entries = ParseHeader(hdr);
                hdrSize = hs;
                return true;
            }
        }
        catch (Exception ex) { err = ex.Message; return false; }
    }

    static void PrintEntry(Entry e, byte[] mas, int dataStart)
    {
        string head = "--";
        int p = dataStart + (int)e.Off;
        if (p >= 0 && p + 3 < mas.Length) head = e.Head(mas, dataStart);
        Console.WriteLine(string.Format("{0,-42} flags=0x{1:X4} off={2,-9} size={3,-9} zsize={4,-9} head={5}",
            e.Name, e.Flags, e.Off, e.Size, e.Zsize, head));
    }

    public static int List(string mas, int limit)
    {
        byte[] m; int hs; List<Entry> es; string err;
        if (!Load(mas, false, out m, out hs, out es, out err)) { Console.WriteLine("ERREUR " + err); return 2; }
        int flags10 = 0;
        foreach (Entry e in es) if ((e.Flags & 0x10) != 0) flags10++;
        uint s32s = U32(m, 0x38), s64s = U32(m, 0x3C);
        uint a32, a64; Sign(U32(m, 0x10), U32(m, 0x14), out a32, out a64);
        Console.WriteLine("# " + Path.GetFileName(mas) + "  taille=" + new FileInfo(mas).Length + "  en-tête=" + hs + "  fichiers=" + es.Count + " (zlib=" + flags10 + ")  sans-chiffrement-fichier=" + (a32 == s32s && a64 == s64s));
        int n = 0;
        foreach (Entry e in es) { PrintEntry(e, m, BASE + hs); if (limit > 0 && ++n >= limit) { Console.WriteLine("... (" + (es.Count - n) + " entrées de plus, relancer avec -All)"); break; } }
        return 0;
    }

    public static int Extract(string mas, string outDir)
    {
        byte[] m; int hs; List<Entry> es; string err;
        if (!Load(mas, true, out m, out hs, out es, out err)) { Console.WriteLine("ERREUR " + err); return 2; }

        uint key32 = U32(m, 0x10), key64 = U32(m, 0x14);
        uint s32s = U32(m, 0x38), s64s = U32(m, 0x3C);
        uint a32, a64; Sign(key32, key64, out a32, out a64);
        bool noenc = (a32 == s32s && a64 == s64s);

        uint fk32 = 0, fk64 = 0; int kidx = -1; bool hasKeys = noenc || FindFileKeys(key32, key64, s32s, s64s, out fk32, out fk64, out kidx);
        Console.WriteLine("# " + Path.GetFileName(mas) + "  fichiers=" + es.Count + "  sans-chiffrement-fichier=" + noenc + (hasKeys && !noenc ? "  clés-idx=" + kidx : ""));

        if (!hasKeys) { Console.WriteLine("ERREUR clés de fichiers introuvables (nouvelle variante ?)"); return 3; }

        byte[] st = new byte[0x60];
        W32(st, 0x14, 0xBAADF00D);
        W32(st, 0x24, 0xBAADF00D);
        byte low = (byte)(key32 & 0xff);
        if (low < 0x40) low = (byte)(low + 0x40);
        st[0x34] = low;
        W32(st, 0x38, key32); W32(st, 0x3C, key64);
        W32(st, 0x40, fk32); W32(st, 0x44, fk64);

        int dataStart = BASE + hs;
        Directory.CreateDirectory(outDir);
        int ok = 0, bad = 0;
        List<string> names = new List<string>();
        StringBuilder bads = new StringBuilder();
        foreach (Entry e in es)
        {
            names.Add(string.Format("{0}\t0x{1:X4}\t{2}\t{3}\t{4}", e.Name, e.Flags, e.Off, e.Size, e.Zsize));
            long abs = dataStart + e.Off;
            if (e.Zsize <= 0 || abs + e.Zsize > m.Length) { bad++; continue; }
            byte[] cipher = new byte[e.Zsize];
            Buffer.BlockCopy(m, (int)abs, cipher, 0, (int)e.Zsize);
            byte[] file = null;
            if ((e.Flags & 0x10) != 0)
                file = Inflate(noenc ? cipher : FileDecrypt(cipher, (int)e.Zsize, st, fk32, fk64), (int)e.Size);
            else if ((e.Flags & 0x10000) == 0 && e.Size == e.Zsize)
                file = noenc ? cipher : FileDecrypt(cipher, (int)e.Zsize, st, fk32, fk64);

            if (file != null)
            {
                ok++;
                File.WriteAllBytes(Path.Combine(outDir, Safe(e.Name)), file);
            }
            else
            {
                bad++;
                if (bads.Length < 400) bads.Append(e.Name).Append("  head=").Append(e.Head(m, dataStart)).Append('\n');
            }
        }
        File.WriteAllLines(Path.Combine(outDir, "entries.txt"), names.ToArray());
        Console.WriteLine("extraits=" + ok + "/" + es.Count + "  échecs=" + bad);
        if (bad > 0 && bads.Length > 0) { Console.WriteLine("premiers échecs :"); Console.WriteLine(bads.ToString()); }
        return ok == es.Count ? 0 : 1;
    }

    static string Safe(string name)
    {
        string s = name.Replace('\\', '_').Replace('/', '_').Replace(':', '_').Replace('*', '_').Replace('?', '_');
        s = s.Replace('"', '_').Replace('<', '_').Replace('>', '_').Replace('|', '_');
        return s;
    }
}
'@

$cs = $cs.Replace('__DLL__', $Dll)
try {
    Add-Type -TypeDefinition $cs -ErrorAction Stop
} catch {
    # déjà chargé dans la session : on continue
    if ($_.Exception.Message -notmatch 'existe déjà|already exists') { throw }
}

[MasTool]::Init($Bms)

foreach ($f in $Mas) {
    if (-not (Test-Path $f)) { Write-Warning "fichier introuvable : $f"; continue }
    Write-Host ("=" * 70)
    if ($List) { $lim = 40; if ($All) { $lim = 0 }; [void][MasTool]::List($f, $lim) }
    if ($Extract) {
        $dir = $OutDir
        if ($Mas.Count -gt 1) { $dir = Join-Path $OutDir ([IO.Path]::GetFileNameWithoutExtension($f)) }
        [void][MasTool]::Extract($f, $dir)
    }
}

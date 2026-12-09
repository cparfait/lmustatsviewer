using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

public static class MasCrack
{
    const string DLL = @"C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\dl\rfactor2dec\rfactor2dec.dll";
    const int BASE = 0x7C;

    [DllImport(DLL, EntryPoint = "rfactor2_00476520_dll@16", CallingConvention = CallingConvention.StdCall)]
    static extern void SignFn(IntPtr input, int size, IntPtr output, int encrypt);

    [DllImport(DLL, EntryPoint = "rfactor2_00476460_dll@24", CallingConvention = CallingConvention.StdCall)]
    static extern byte DecFn(IntPtr self, IntPtr input, int size32, int size64, int key32, int key64);

    static uint U32(byte[] b, int o) { return (uint)(b[o] | (b[o+1] << 8) | (b[o+2] << 16) | (b[o+3] << 24)); }
    static ushort S16(byte[] b, int o) { return (ushort)(b[o] | (b[o+1] << 8)); }

    static uint[] DB32 = { 0xcfd9c9d0, 0xb95e9560, 0x28ae57a9, 0x45c3652f, 0x45213be9, 0x13dbe30d, 0x4d310d89, 0x47615f32 };
    static uint[] DB64 = { 0x3cdf9c62, 0xfa9d3564, 0xf1bafd7c, 0x9f3e61b3, 0x69c6ca9f, 0x80cfc16f, 0xaa400e4a, 0xd8684b01 };

    static byte[] B5, B6, B7, B8, B9;

    static void LoadTables(string bmsPath)
    {
        string txt = File.ReadAllText(bmsPath);
        B5 = Dec("MEMORY_FILE5", txt);
        B6 = Dec("MEMORY_FILE6", txt);
        B7 = Dec("MEMORY_FILE7", txt);
        B8 = Dec("MEMORY_FILE8", txt);
        B9 = Dec("MEMORY_FILE9", txt);
    }

    static byte[] Dec(string name, string txt)
    {
        Match m = Regex.Match(txt, "set " + name + " binary \"((?:\\\\x[0-9a-fA-F]{2})+)\"");
        if (!m.Success) throw new Exception("table not found " + name);
        string s = m.Groups[1].Value;
        byte[] r = new byte[s.Length / 4];
        for (int i = 0; i < r.Length; i++) r[i] = Convert.ToByte(s.Substring(i * 4 + 2, 2), 16);
        return r;
    }

    static uint Rnd(ref uint seed)
    {
        unchecked { seed = seed * 0x343FD + 0x269EC3; }
        return (seed >> 16) & 0x7FFF;
    }

    static void RndPair(ref uint seed, out uint k32, out uint k64)
    {
        uint r1 = Rnd(ref seed);
        uint a1 = (r1 >> 8) & 0xff, b1 = r1 & 0xff;
        uint r2 = Rnd(ref seed);
        uint a2 = (r2 >> 8) & 0xff, b2 = r2 & 0xff;

        uint v1 = B5[b1], v2 = B5[a2], v3 = B5[b2], v4 = B5[a1];

        if ((b2 & 1) != 0)
        {
            k64 = ((uint)S16(B6, (int)(v1 * 2)) << 16) | S16(B7, (int)(v4 * 2));
            k32 = ((uint)S16(B8, (int)(v3 * 2)) << 16) | S16(B9, (int)(v2 * 2));
        }
        else
        {
            k64 = ((uint)S16(B6, (int)(v3 * 2)) << 16) | S16(B7, (int)(v1 * 2));
            k32 = ((uint)S16(B8, (int)(v2 * 2)) << 16) | S16(B9, (int)(v4 * 2));
        }
    }

    static void Sign(uint k32, uint k64, out uint s32, out uint s64)
    {
        byte[] inb = new byte[8];
        byte[] outb = new byte[8];
        W32(inb, 0, k32); W32(inb, 4, k64);
        GCHandle h1 = GCHandle.Alloc(inb, GCHandleType.Pinned);
        GCHandle h2 = GCHandle.Alloc(outb, GCHandleType.Pinned);
        try { SignFn(h1.AddrOfPinnedObject(), 8, h2.AddrOfPinnedObject(), 0); }
        finally { h1.Free(); h2.Free(); }
        s32 = U32(outb, 0); s64 = U32(outb, 4);
    }

    static byte[] DecryptBlock(byte[] data, int start, int len, uint key32, uint key64, uint fileK32, uint fileK64)
    {
        byte[] buf = new byte[len + 128];
        Buffer.BlockCopy(data, start, buf, 16, len);
        byte[] st = new byte[0x60];
        W32(st, 0x14, 0xBAADF00D);
        W32(st, 0x24, 0xBAADF00D);
        byte low = (byte)(key32 & 0xff);
        if (low < 0x40) low = (byte)(low + 0x40);
        st[0x34] = low;
        W32(st, 0x38, key32);
        W32(st, 0x3C, key64);
        W32(st, 0x40, fileK32);
        W32(st, 0x44, fileK64);

        GCHandle hb = GCHandle.Alloc(buf, GCHandleType.Pinned);
        GCHandle hs = GCHandle.Alloc(st, GCHandleType.Pinned);
        try
        {
            IntPtr pin = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            DecFn(hs.AddrOfPinnedObject(), pin, len, 0, unchecked((int)fileK32), unchecked((int)fileK64));
        }
        finally { hb.Free(); hs.Free(); }
        byte[] outp = new byte[len];
        Buffer.BlockCopy(buf, 16, outp, 0, len);
        return outp;
    }

    static void W32(byte[] b, int o, uint v)
    {
        b[o] = (byte)v; b[o+1] = (byte)(v >> 8); b[o+2] = (byte)(v >> 16); b[o+3] = (byte)(v >> 24);
    }

    static byte[] Inflate(byte[] d, int expected)
    {
        if (d.Length > 6 && d[0] == 0x78 && (d[1] == 0x01 || d[1] == 0x5E || d[1] == 0x9C || d[1] == 0xDA))
        {
            using (MemoryStream ms = new MemoryStream(d, 2, d.Length - 6))
            {
                using (DeflateStream ds = new DeflateStream(ms, CompressionMode.Decompress))
                {
                    MemoryStream outMs = new MemoryStream(expected > 0 ? expected : 1 << 20);
                    try { ds.CopyTo(outMs); } catch { return null; }
                    byte[] r = outMs.ToArray();
                    if (expected > 0 && r.Length != expected) { return null; }
                    return r;
                }
            }
        }
        return null;
    }

    public static int Run2(string masPath, string bmsPath, string hdrPath, string outDir)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        byte[] hdr = File.ReadAllBytes(hdrPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);
        uint x32, x64; Sign(key32, key64, out x32, out x64);
        bool noenc = (x32 == s32s && x64 == s64s);
        uint fk32 = 0, fk64 = 0; int idx = -1; bool found = false;
        if (!noenc)
        {
            uint seed = 0; bool seeded = false; uint t32, t64, a32, a64;
            for (int i = 0; i <= 4000; i++)
            {
                if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
                else { if (!seeded) { seed = 0x9F731BC7; seeded = true; } RndPair(ref seed, out t32, out t64); }
                uint c32 = key32 ^ t32, c64 = key64 ^ t64;
                Sign(c32, c64, out a32, out a64);
                if (a32 == s32s && a64 == s64s) { fk32 = c32; fk64 = c64; idx = i; found = true; break; }
            }
        }
        Console.WriteLine(string.Format("noenc={0} filekey={1} idx={2}", noenc, found, idx));
        if (!noenc && !found) { Console.WriteLine("no keys, abort"); return 2; }

        int files = (int)U32(hdr, 4);
        Console.WriteLine("files=" + files);
        int pos = 12; int dataStart = BASE + hdr.Length;
        int ok = 0, bad = 0;
        Directory.CreateDirectory(outDir);
        for (int e = 0; e < files; e++)
        {
            uint flags = U32(hdr, pos); pos += 4;
            string name = Clean(hdr, pos, 228); pos += 228;
            long off = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            long size = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            long zsize = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            long abs = (long)dataStart + off;
            if (zsize <= 0 || abs + zsize > mas.Length) { bad++; continue; }
            byte[] cipher = new byte[zsize];
            Buffer.BlockCopy(mas, (int)abs, cipher, 0, (int)zsize);
            byte[] file = null;
            if ((flags & 0x10) != 0)
            {
                if (noenc) file = InflateAny(cipher, (int)size);
                else
                {
                    byte[] dec = DecryptBlock(cipher, 0, (int)zsize, key32, key64, fk32, fk64);
                    file = InflateAny(dec, (int)size);
                }
            }
            else if ((flags & 0x10000) == 0 && size == zsize)
            {
                file = noenc ? cipher : DecryptBlock(cipher, 0, (int)zsize, key32, key64, fk32, fk64);
            }
            if (file != null)
            {
                ok++;
                File.WriteAllBytes(Path.Combine(outDir, SafeName(name)), file);
                if (ok <= 8) Console.WriteLine(string.Format("OK  {0,-45} {1,10}", name, size));
            }
            else
            {
                bad++;
                if (bad <= 8) Console.WriteLine(string.Format("BAD {0,-45} size={1} zsize={2} flags={3:X} head={4}", name, size, zsize, flags, Hex(cipher, 8)));
            }
        }
        Console.WriteLine("extracted " + ok + "/" + files + " bad=" + bad);
        return 0;
    }

    static byte[] InflateAny(byte[] d, int expected)
    {
        byte[] r = Inflate(d, expected);
        if (r != null) return r;
        try
        {
            using (MemoryStream ms = new MemoryStream(d, 0, d.Length))
            using (DeflateStream ds = new DeflateStream(ms, CompressionMode.Decompress))
            {
                MemoryStream o = new MemoryStream(expected > 0 ? expected : 1 << 20);
                try { ds.CopyTo(o); } catch { return null; }
                byte[] rr = o.ToArray();
                if (expected > 0 && rr.Length != expected) return null;
                return rr;
            }
        }
        catch { return null; }
    }

    public static int Info(string masPath, string bmsPath, string hdrPath)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        byte[] hdr = File.ReadAllBytes(hdrPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);
        uint x32, x64; Sign(key32, key64, out x32, out x64);
        bool noenc = (x32 == s32s && x64 == s64s);
        Console.WriteLine(string.Format("key32={0:X8} key64={1:X8} stored={2:X8}/{3:X8} sign(keys)={4:X8}/{5:X8} nofileenc={6}", key32, key64, s32s, s64s, x32, x64, noenc));
        int files = (int)U32(hdr, 4);
        Console.WriteLine("files=" + files + " hdr=" + hdr.Length);
        int pos = 12; int dataStart = BASE + hdr.Length;
        System.Collections.Generic.Dictionary<uint,int> flagcount = new System.Collections.Generic.Dictionary<uint,int>();
        for (int e = 0; e < files; e++)
        {
            uint flags = U32(hdr, pos); pos += 4;
            string name = Clean(hdr, pos, 228); pos += 228;
            long off = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            long size = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            long zsize = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos+4) << 32)); pos += 8;
            if (!flagcount.ContainsKey(flags)) flagcount[flags] = 0;
            flagcount[flags]++;
            if (e < 6)
            {
                byte[] h = mas; int hpos = dataStart + (int)off;
                string head = Hex(new byte[]{h[hpos],h[hpos+1],h[hpos+2],h[hpos+3]}, 4);
                Console.WriteLine(string.Format("{0,-40} flags={1:X} off={2} size={3} zsize={4} rawhead={5}", name, flags, off, size, zsize, head));
            }
        }
        foreach (var kv in flagcount) Console.WriteLine(string.Format("flags {0:X} x {1}", kv.Key, kv.Value));
        return 0;
    }

    public static int Run(string masPath, string bmsPath, string hdrPath, string outDir)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        byte[] hdr = File.ReadAllBytes(hdrPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);
        Console.WriteLine(string.Format("key32={0:X8} key64={1:X8} sign={2:X8}/{3:X8} hdr={4}", key32, key64, s32s, s64s, hdr.Length));

        bool found = false; uint fk32 = 0, fk64 = 0; int idx = -1;
        uint t32, t64, x32, x64;
        uint seed = 0; bool seeded = false;
        for (int i = 0; i <= 4000; i++)
        {
            if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
            else
            {
                if (!seeded) { seed = 0x9F731BC7; seeded = true; }
                RndPair(ref seed, out t32, out t64);
            }
            uint c32 = key32 ^ t32, c64 = key64 ^ t64;
            Sign(c32, c64, out x32, out x64);
            if (x32 == s32s && x64 == s64s) { fk32 = c32; fk64 = c64; idx = i; found = true; break; }
        }
        Console.WriteLine("file key " + (found ? "FOUND idx=" + idx : "NOT FOUND"));
        if (!found) return 2;
        Console.WriteLine(string.Format("fileKey32={0:X8} fileKey64={1:X8}", fk32, fk64));

        int files = (int)U32(hdr, 4);
        Console.WriteLine("files " + files);
        int pos = 12;
        int dataStart = BASE + hdr.Length;
        int ok = 0, bad = 0;
        Directory.CreateDirectory(outDir);
        for (int e = 0; e < files; e++)
        {
            if (pos + 4 + 228 + 24 > hdr.Length) { Console.WriteLine("hdr truncated at " + e); break; }
            uint flags = U32(hdr, pos); pos += 4;
            string name = Clean(hdr, pos, 228); pos += 228;
            long off = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos + 4) << 32)); pos += 8;
            long size = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos + 4) << 32)); pos += 8;
            long zsize = (long)(ulong)(U32(hdr, pos) | ((ulong)U32(hdr, pos + 4) << 32)); pos += 8;

            long abs = (long)dataStart + off;
            if (zsize <= 0 || abs + zsize > mas.Length) { bad++; if (bad <= 3) Console.WriteLine("BAD-RANGE " + name); continue; }
            byte[] dec = DecryptBlock(mas, (int)abs, (int)zsize, key32, key64, fk32, fk64);
            byte[] file = null;
            if ((flags & 0x10) != 0) file = Inflate(dec, (int)size);
            else if ((flags & 0x10000) == 0 && size == zsize) file = dec;
            if (file != null)
            {
                ok++;
                File.WriteAllBytes(Path.Combine(outDir, SafeName(name)), file);
                if (ok <= 6) Console.WriteLine(string.Format("OK  {0,-45} {1,10}", name, size));
            }
            else
            {
                bad++;
                if (bad <= 6) Console.WriteLine(string.Format("BAD {0,-45} size={1} zsize={2} flags={3:X} head={4}", name, size, zsize, flags, Hex(dec, 10)));
            }
        }
        Console.WriteLine("extracted " + ok + " / files=" + files + " bad=" + bad);
        return 0;
    }

    public static int DecryptRange(string masPath, string bmsPath, int start, bool useFileKeys, string outPath)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);
        uint fk32 = key32, fk64 = key64; int idx = -1;
        if (useFileKeys)
        {
            uint t32, t64, x32, x64, seed = 0; bool seeded = false; bool found = false;
            for (int i = 0; i <= 4000; i++)
            {
                if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
                else { if (!seeded) { seed = 0x9F731BC7; seeded = true; } RndPair(ref seed, out t32, out t64); }
                uint c32 = key32 ^ t32, c64 = key64 ^ t64;
                Sign(c32, c64, out x32, out x64);
                if (x32 == s32s && x64 == s64s) { fk32 = c32; fk64 = c64; idx = i; found = true; break; }
            }
            if (!found) { Console.WriteLine("file keys not found"); return 2; }
        }
        int len = mas.Length - start;
        Console.WriteLine(string.Format("range start={0} len={1} useFileKeys={2} idx={3} k32={4:X8} k64={5:X8}", start, len, useFileKeys, idx, fk32, fk64));
        byte[] enc = new byte[len + 128];
        Buffer.BlockCopy(mas, start, enc, 16, len);
        GCHandle hb = GCHandle.Alloc(enc, GCHandleType.Pinned);
        try
        {
            IntPtr pin = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            HdrFn(pin, len, 0, unchecked((int)fk32), unchecked((int)fk64));
        }
        finally { hb.Free(); }
        byte[] outp = new byte[len];
        Buffer.BlockCopy(enc, 16, outp, 0, len);
        File.WriteAllBytes(outPath, outp);
        Console.WriteLine("wrote " + outPath);
        return 0;
    }

    public static int DecryptWhole(string masPath, string bmsPath, string outPath)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);
        uint fk32 = 0, fk64 = 0; int idx = -1; bool found = false;
        uint seed = 0; bool seeded = false; uint t32, t64, x32, x64;
        for (int i = 0; i <= 4000; i++)
        {
            if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
            else { if (!seeded) { seed = 0x9F731BC7; seeded = true; } RndPair(ref seed, out t32, out t64); }
            uint c32 = key32 ^ t32, c64 = key64 ^ t64;
            Sign(c32, c64, out x32, out x64);
            if (x32 == s32s && x64 == s64s) { fk32 = c32; fk64 = c64; idx = i; found = true; break; }
        }
        Console.WriteLine("filekey idx=" + idx + " found=" + found + " fk32=" + fk32.ToString("X8") + " fk64=" + fk64.ToString("X8"));
        int hdrSize = (int)U32(mas, 0x78);
        long dataStart = BASE + hdrSize;
        int len = (int)(mas.Length - dataStart);
        Console.WriteLine("dataStart=" + dataStart + " len=" + len);
        byte[] enc = new byte[len + 128];
        Buffer.BlockCopy(mas, (int)dataStart, enc, 16, len);
        GCHandle hb = GCHandle.Alloc(enc, GCHandleType.Pinned);
        try
        {
            IntPtr pin = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            HdrFn(pin, len, 0, unchecked((int)fk32), unchecked((int)fk64));
        }
        finally { hb.Free(); }
        byte[] outp = new byte[len];
        Buffer.BlockCopy(enc, 16, outp, 0, len);
        File.WriteAllBytes(outPath, outp);
        Console.WriteLine("wrote " + outPath);
        return 0;
    }

    public static int Probe(string masPath, string bmsPath, string hdrPath, int entryIdx)
    {
        LoadTables(bmsPath);
        byte[] mas = File.ReadAllBytes(masPath);
        byte[] hdr = File.ReadAllBytes(hdrPath);
        uint key32 = U32(mas, 0x10), key64 = U32(mas, 0x14);
        uint s32s = U32(mas, 0x38), s64s = U32(mas, 0x3C);

        uint fk32 = 0, fk64 = 0; int idx = -1;
        uint seed = 0; bool seeded = false; bool found = false;
        uint t32, t64, x32, x64;
        for (int i = 0; i <= 4000; i++)
        {
            if (i < DB32.Length) { t32 = DB32[i]; t64 = DB64[i]; }
            else { if (!seeded) { seed = 0x9F731BC7; seeded = true; } RndPair(ref seed, out t32, out t64); }
            uint c32 = key32 ^ t32, c64 = key64 ^ t64;
            Sign(c32, c64, out x32, out x64);
            if (x32 == s32s && x64 == s64s) { fk32 = c32; fk64 = c64; idx = i; found = true; break; }
        }
        Console.WriteLine("filekey idx=" + idx + " found=" + found);

        // parse entry
        int pos = 12 + entryIdx * (4 + 228 + 24);
        uint flags = U32(hdr, pos);
        string name = Clean(hdr, pos + 4, 228);
        long off = (long)(ulong)(U32(hdr, pos + 232) | ((ulong)U32(hdr, pos + 236) << 32));
        long size = (long)(ulong)(U32(hdr, pos + 240) | ((ulong)U32(hdr, pos + 244) << 32));
        long zsize = (long)(ulong)(U32(hdr, pos + 248) | ((ulong)U32(hdr, pos + 252) << 32));
        int dataStart = BASE + hdr.Length;
        Console.WriteLine(string.Format("entry {0} flags={1:X} off={2} size={3} zsize={4}", name, flags, off, size, zsize));

        byte[] data = new byte[zsize];
        Buffer.BlockCopy(mas, dataStart + (int)off, data, 0, (int)zsize);

        TryAll("A 475BD0/filekeys", Dec500(data, (int)zsize, fk32, fk64), (int)size);
        TryAll("B 475BD0/headerkeys", Dec500(data, (int)zsize, key32, key64), (int)size);
        TryAll("C 476460/hdr+file", DecBlock(data, key32, key64, key32, key64, fk32, fk64), (int)size);
        TryAll("D 476460/hdr+hdr", DecBlock(data, key32, key64, key32, key64, key32, key64), (int)size);
        TryAll("E 476460/file+file", DecBlock(data, key32, key64, fk32, fk64, fk32, fk64), (int)size);
        TryAll("F 475BD0/filekeys sizeArg=size", Dec500(data, (int)size, fk32, fk64), (int)size);
        return 0;
    }

    static byte[] Dec500(byte[] data, int len, uint k32, uint k64)
    {
        byte[] buf = new byte[len + 128];
        Buffer.BlockCopy(data, 0, buf, 16, len);
        GCHandle hb = GCHandle.Alloc(buf, GCHandleType.Pinned);
        try
        {
            IntPtr pin = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            HdrFn(pin, len, 0, unchecked((int)k32), unchecked((int)k64));
        }
        finally { hb.Free(); }
        byte[] outp = new byte[len];
        Buffer.BlockCopy(buf, 16, outp, 0, len);
        return outp;
    }

    static byte[] DecBlock(byte[] data, uint key32, uint key64, uint hk32, uint hk64, uint fileK32, uint fileK64)
    {
        byte[] buf = new byte[data.Length + 128];
        Buffer.BlockCopy(data, 0, buf, 16, data.Length);
        byte[] st = new byte[0x60];
        W32(st, 0x14, 0xBAADF00D);
        W32(st, 0x24, 0xBAADF00D);
        byte low = (byte)(hk32 & 0xff);
        if (low < 0x40) low = (byte)(low + 0x40);
        st[0x34] = low;
        W32(st, 0x38, hk32);
        W32(st, 0x3C, hk64);
        W32(st, 0x40, fileK32);
        W32(st, 0x44, fileK64);
        GCHandle hb = GCHandle.Alloc(buf, GCHandleType.Pinned);
        GCHandle hs = GCHandle.Alloc(st, GCHandleType.Pinned);
        try
        {
            IntPtr pin = (IntPtr)((long)hb.AddrOfPinnedObject() + 16);
            DecFn(hs.AddrOfPinnedObject(), pin, data.Length, 0, unchecked((int)fileK32), unchecked((int)fileK64));
        }
        finally { hb.Free(); hs.Free(); }
        byte[] outp = new byte[data.Length];
        Buffer.BlockCopy(buf, 16, outp, 0, data.Length);
        return outp;
    }

    static void TryAll(string label, byte[] dec, int size)
    {
        Console.WriteLine("[" + label + "] head=" + Hex(dec, 8));
        byte[] inf = Inflate(dec, size);
        if (inf != null) Console.WriteLine("   >>> INFLATE OK len=" + inf.Length);
    }

    [DllImport(DLL, EntryPoint = "rfactor2_00475BD0_dll@20", CallingConvention = CallingConvention.StdCall)]
    static extern byte HdrFn(IntPtr input, int size32, int size64, int key32, int key64);

    static string Hex(byte[] b, int n)
    {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < Math.Min(n, b.Length); i++) sb.Append(b[i].ToString("X2"));
        return sb.ToString();
    }

    static string Clean(byte[] hdr, int pos, int n)
    {
        int end = pos;
        while (end < pos + n && hdr[end] != 0) end++;
        return Encoding.ASCII.GetString(hdr, pos, end - pos);
    }

    static string SafeName(string name)
    {
        string s = name.Replace('\\', '_').Replace('/', '_').Replace(':', '_').Replace('*', '_').Replace('?', '_');
        s = s.Replace('"', '_').Replace('<', '_').Replace('>', '_').Replace('|', '_');
        return s;
    }
}

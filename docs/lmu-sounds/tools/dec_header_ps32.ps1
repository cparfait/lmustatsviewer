param(
    [Parameter(Mandatory=$true)][string]$Mas,
    [int]$DumpBytes = 512
)
$ErrorActionPreference = 'Stop'
$dll = 'C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\dl\rfactor2dec\rfactor2dec.dll'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RF2 {
    [DllImport(@"$dll", EntryPoint="rfactor2_00475BD0_dll@20", CallingConvention=CallingConvention.StdCall)]
    public static extern byte DecryptHeader(IntPtr input, int size32, int size64, int key32, int key64);
}
"@

$bytes = [System.IO.File]::ReadAllBytes($Mas)
"file: $Mas  size=$($bytes.Length)"
$u32k32 = [BitConverter]::ToUInt32($bytes, 0x10)
$u32k64 = [BitConverter]::ToUInt32($bytes, 0x14)
$k32 = [BitConverter]::ToInt32($bytes, 0x10)
$k64 = [BitConverter]::ToInt32($bytes, 0x14)
$size = [BitConverter]::ToInt32($bytes, 0x78)
"KEY32=0x{0:X8} KEY64=0x{1:X8} SIZE=0x{2:X} ({3})" -f $u32k32,$u32k64,([uint32]([int64]$size -band 0xFFFFFFFF)),$size
if ($size -le 0 -or $size -gt $bytes.Length) { "SIZE invraisemblable ($size)"; exit 2 }
if (0x7C + $size -gt $bytes.Length) { "SIZE depasse le fichier"; exit 3 }

$enc = New-Object byte[] $size
[Array]::Copy($bytes, 0x7C, $enc, 0, $size)
$h = [System.Runtime.InteropServices.GCHandle]::Alloc($enc, 'Pinned')
try {
    $ptr = $h.AddrOfPinnedObject()
    $ret = [RF2]::DecryptHeader($ptr, $size, 0, $k32, $k64)
    "DecryptHeader ret=$ret"
} finally { $h.Free() }

"--- first $DumpBytes bytes after decrypt ---"
$n = [Math]::Min($DumpBytes, $size)
for ($i = 0; $i -lt $n; $i += 16) {
    $end = [Math]::Min($i+15, $n-1)
    $hx = (($i..$end | ForEach-Object { $enc[$_].ToString('X2') }) -join ' ')
    $asc = -join ($i..$end | ForEach-Object { $c=$enc[$_]; if ($c -ge 32 -and $c -lt 127) {[char]$c} else {'.'} })
    "{0:X4}  {1,-48}  {2}" -f $i,$hx,$asc
}
$outDir = "C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\out"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null; $outPath = (Join-Path $outDir ((Split-Path $Mas -Leaf) + ".headerdec.bin")); [System.IO.File]::WriteAllBytes($outPath, $enc)
"wrote $outPath"


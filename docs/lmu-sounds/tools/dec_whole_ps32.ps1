param(
    [Parameter(Mandatory=$true)][string]$Mas,
    [Parameter(Mandatory=$true)][string]$Out
)
$ErrorActionPreference = 'Stop'
$dll = 'C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools\dl\rfactor2dec\rfactor2dec.dll'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RF2B {
    [DllImport(@"$dll", EntryPoint="rfactor2_00475BD0_dll@20", CallingConvention=CallingConvention.StdCall)]
    public static extern byte Dec(IntPtr input, int size32, int size64, int key32, int key64);
}
"@
$mas = [System.IO.File]::ReadAllBytes($Mas)
$hdrSize = [BitConverter]::ToInt32($mas, 0x78)
$dataStart = 0x7C + $hdrSize
$len = $mas.Length - $dataStart
$key32 = [BitConverter]::ToInt32($mas, 0x10)
$key64 = [BitConverter]::ToInt32($mas, 0x14)
# file keys (verified: idx 50 / static dbs) - passed via params
"--- mas=$Mas len=$($mas.Length) dataStart=$dataStart len=$len ---"

$enc = New-Object byte[] $len
[Array]::Copy($mas, $dataStart, $enc, 0, $len)
foreach ($pair in $script:Pairs) {
    [Array]::Copy($enc, 0, $script:work, 0, $len)  # not used, keep simple
}

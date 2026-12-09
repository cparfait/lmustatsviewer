param(
    [Parameter(Mandatory=$true)][string]$Mas,
    [Parameter(Mandatory=$true)][string]$Hdr,
    [Parameter(Mandatory=$true)][string]$Out
)
$ErrorActionPreference = 'Stop'
$tools = 'C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools'
$cs = Join-Path $tools 'mas_crack.cs'
$bms = Join-Path $tools 'dl\rfactor2.bms'
Add-Type -Path $cs
[void][MasCrack]::Run($Mas, $bms, $Hdr, $Out)

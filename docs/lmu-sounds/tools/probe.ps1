$ErrorActionPreference='Stop'
$tools='C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools'
Add-Type -Path (Join-Path $tools 'mas_crack.cs')
[void][MasCrack]::Probe(
 'C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas',
 (Join-Path $tools 'dl\rfactor2.bms'),
 (Join-Path $tools 'out\Default.mas.headerdec.bin'),
 0)
